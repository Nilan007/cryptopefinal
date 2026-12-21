import { ethers } from 'ethers';
import { adapter } from '../chains';
import { config } from '../config';
import { one } from '../lib/db';
import { badRequest, forbidden } from '../lib/errors';
import { assetHuman, assetUnits } from '../lib/assets';
import { verifyPin } from './auth';
import { getTransaction, resolveRecipient } from './payments';
import { getLinkedWalletMap, WalletSlot } from './wallet';

const ERC20_ABI = [
  'function approve(address spender, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function balanceOf(address owner) view returns (uint256)',
  'function transferFrom(address from, address to, uint256 amount) returns (bool)',
];

const erc20Iface = new ethers.Interface(ERC20_ABI);

function getRelayerSigner(): ethers.Wallet | null {
  const pk = config.BSC_RELAYER_PRIVATE_KEY.trim().replace(/^['"]|['"]$/g, '').trim();
  if (!pk) return null;
  try {
    const bsc = adapter('BSC') as any;
    const normalized = pk.startsWith('0x') ? pk : `0x${pk}`;
    return new ethers.Wallet(normalized, bsc.provider);
  } catch {
    return null;
  }
}

export async function getInstantUsdtStatus(userId: string, walletSlot?: WalletSlot) {
  const relayer = getRelayerSigner();
  const linked = await getLinkedWalletMap(userId, walletSlot);
  const userBsc = linked.BSC?.address ?? null;

  if (!relayer) {
    return {
      configured: false,
      relayerAddress: null,
      relayerBnbBalance: '0',
      userAddress: userBsc,
      walletProvider: linked.BSC?.walletProvider ?? null,
      allowanceUsdt: '0',
      balanceUsdt: '0',
      enabled: false,
    };
  }

  const bsc = adapter('BSC') as any;
  const usdt = new ethers.Contract(config.BSC_USDT_CONTRACT, ERC20_ABI, bsc.provider);

  let relayerBnb = '0';
  let allowanceUsdt = '0';
  let balanceUsdt = '0';

  try {
    const tasks: Promise<any>[] = [bsc.provider.getBalance(relayer.address)];
    if (userBsc) {
      tasks.push(usdt.allowance(userBsc, relayer.address), usdt.balanceOf(userBsc));
    }
    const results = await Promise.race([
      Promise.all(tasks),
      new Promise<null>((r) => setTimeout(() => r(null), 3000)),
    ]);
    if (results) {
      relayerBnb = Number(ethers.formatEther(results[0] as bigint)).toFixed(5);
      if (userBsc && results[1] !== undefined) {
        allowanceUsdt = assetHuman('USDT', results[1] as bigint);
        balanceUsdt = assetHuman('USDT', results[2] as bigint);
      }
    }
  } catch {
    /* ignore transient RPC issue */
  }

  return {
    configured: true,
    relayerAddress: relayer.address,
    relayerBnbBalance: relayerBnb,
    userAddress: userBsc,
    walletProvider: linked.BSC?.walletProvider ?? null,
    allowanceUsdt,
    balanceUsdt,
    enabled: Number(allowanceUsdt) > 0,
  };
}

/**
 * Prepares a ONE-TIME BEP-20 USDT `approve(relayerAddress, capUsdt)` transaction
 * for the user to sign once in their connected wallet (Binance Web3 / Trust / MetaMask).
 * Passing capUsdt = 0 revokes the allowance back to 0.
 */
export async function prepareUsdtApproval(userId: string, capUsdt: number, walletSlot?: WalletSlot) {
  const relayer = getRelayerSigner();
  if (!relayer) {
    throw badRequest(
      'RELAYER_NOT_CONFIGURED',
      '1-Tap Instant USDT relayer is not configured on the server yet. Add BSC_RELAYER_PRIVATE_KEY in Render Environment Variables.',
    );
  }
  if (!Number.isFinite(capUsdt) || capUsdt < 0 || capUsdt > 100_000) {
    throw badRequest('INVALID_CAP', 'Choose a spending limit between $0 (revoke) and $100,000 USDT.');
  }

  const linked = await getLinkedWalletMap(userId, walletSlot);
  const sender = linked.BSC;
  if (!sender) {
    throw badRequest('WALLET_NOT_LINKED', 'Connect a BSC (BEP-20) wallet first.');
  }

  const capUnits = capUsdt === 0 ? 0n : assetUnits('USDT', capUsdt.toFixed(6));
  const data = erc20Iface.encodeFunctionData('approve', [relayer.address, capUnits]);
  const caip2 = `eip155:${config.BSC_CHAIN_ID}`;

  return {
    relayerAddress: relayer.address,
    capUsdt,
    senderWallet: {
      address: sender.address,
      walletProvider: sender.walletProvider,
      walletSlot: sender.walletSlot,
    },
    walletRequest: {
      kind: 'evm' as const,
      chain: 'BSC' as const,
      caip2,
      tx: {
        from: sender.address,
        to: config.BSC_USDT_CONTRACT,
        value: '0x0',
        data,
      },
      deepLinks: {
        trust: '',
        metamask: '',
      },
    },
  };
}

/**
 * Executes an INSTANT 1-Tap BEP-20 USDT transfer directly on BSC via `transferFrom(user, recipient, amount)`
 * using the user's pre-approved allowance — ZERO external wallet popup!
 */
export async function executeInstantUsdtTransfer(
  userId: string,
  input: {
    to: string;
    amount: string;
    note?: string;
    pin?: string;
    walletSlot?: WalletSlot;
    idempotencyKey?: string;
  },
) {
  const relayer = getRelayerSigner();
  if (!relayer) {
    throw badRequest('RELAYER_NOT_CONFIGURED', '1-Tap Instant USDT relayer is not configured on server.');
  }

  // Require 6-digit PIN if the user has one set
  const uRow = await one<{ has_pin: boolean }>('SELECT (pin_hash IS NOT NULL) AS has_pin FROM users WHERE id = $1', [userId]);
  if (uRow?.has_pin) {
    if (!input.pin) throw forbidden('PIN_REQUIRED', 'Enter your 6-digit PIN to authorize instant USDT transfer.');
    await verifyPin(userId, input.pin);
  }

  if (input.idempotencyKey) {
    const existing = await one<{ id: string }>(
      'SELECT id FROM transactions WHERE from_user_id = $1 AND idempotency_key = $2',
      [userId, input.idempotencyKey],
    );
    if (existing) return getTransaction(userId, existing.id);
  }

  const amountUnits = assetUnits('USDT', input.amount);
  if (amountUnits <= 0n) throw badRequest('INVALID_AMOUNT', 'Amount must be greater than 0.');

  const linked = await getLinkedWalletMap(userId, input.walletSlot);
  const sender = linked.BSC;
  if (!sender) throw badRequest('WALLET_NOT_LINKED', 'No BSC wallet linked.');

  // Resolve recipient (CryptoPe user or raw 0x address)
  const rec = await resolveRecipient(input.to, userId);
  let toUserId: string | null = null;
  let toAddress: string | null = null;
  if (rec.kind === 'user') {
    toUserId = rec.userId;
    toAddress = rec.addresses.BSC ?? null;
    if (!toAddress) throw badRequest('RECIPIENT_NO_BSC', `${rec.name || rec.payId} has not linked a BSC (BEP-20) wallet yet.`);
  } else {
    if (!ethers.isAddress(rec.address)) {
      throw badRequest('INVALID_BSC_ADDRESS', 'Recipient address is not a valid BSC (0x...) address.');
    }
    toAddress = rec.address;
  }

  const usdt = new ethers.Contract(config.BSC_USDT_CONTRACT, ERC20_ABI, relayer);
  const [allowRaw, balRaw]: [bigint, bigint] = await Promise.all([
    usdt.allowance(sender.address, relayer.address),
    usdt.balanceOf(sender.address),
  ]);

  if (allowRaw < amountUnits) {
    throw badRequest(
      'INSUFFICIENT_ALLOWANCE',
      `Approved 1-Tap limit is ${assetHuman('USDT', allowRaw)} USDT. Increase your 1-Tap limit in Wallets.`,
    );
  }
  if (balRaw < amountUnits) {
    throw badRequest(
      'INSUFFICIENT_BALANCE',
      `Wallet balance is ${assetHuman('USDT', balRaw)} USDT, which is less than ${input.amount} USDT.`,
    );
  }

  // Execute on-chain transferFrom (Relayer pays ~$0.03 BNB gas; USDT moves directly user -> recipient)
  let txHash: string;
  try {
    const txResp = await usdt.transferFrom(sender.address, toAddress, amountUnits);
    txHash = txResp.hash;
  } catch (e: any) {
    throw badRequest('RELAY_FAILED', e?.shortMessage || e?.message || 'On-chain instant USDT transfer failed.');
  }

  const note = input.note?.trim().slice(0, 100) || null;
  const row = await one<{ id: string }>(
    `INSERT INTO transactions (type, status, asset, chain, amount, fee, from_user_id, to_user_id, to_address, from_address, tx_hash, note, idempotency_key)
     VALUES ('DIRECT', 'BROADCAST', 'USDT', 'BSC', $1, 0, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      amountUnits.toString(),
      userId,
      toUserId,
      toAddress,
      sender.address,
      txHash,
      note,
      input.idempotencyKey || null,
    ],
  );

  return getTransaction(userId, row!.id);
}

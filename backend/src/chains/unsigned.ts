import { Connection, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { ethers } from 'ethers';
import { TronWeb } from 'tronweb';
import { config } from '../config';
import { Asset, Chain, assetHuman } from '../lib/assets';

const ERC20_IFACE = new ethers.Interface(['function transfer(address to, uint256 amount) returns (bool)']);

export type UnsignedWalletRequest =
  | {
      kind: 'evm';
      chain: 'BSC';
      chainId: number;
      caip2: string;
      method: 'eth_sendTransaction';
      tx: { from: string; to: string; value: string; data: string };
      deepLinks: { trust: string; metamask: string };
    }
  | {
      kind: 'solana';
      chain: 'SOL';
      caip2: string;
      method: 'solana_signAndSendTransaction';
      from: string;
      to: string;
      lamports: string;
      transaction: string; // base64 serialized unsigned tx
      deepLinks: { phantom: string; trust: string };
    }
  | {
      kind: 'tron';
      chain: 'TRON';
      caip2: string;
      method: 'tron_signTransaction';
      from: string;
      to: string;
      contractAddress: string;
      amountUnits: string;
      unsignedTx: Record<string, unknown> | null;
      deepLinks: { trust: string };
    }
  | {
      kind: 'bitcoin';
      chain: 'BTC';
      method: 'bip21_deeplink';
      to: string;
      amountBtc: string;
      bip21Uri: string;
      deepLinks: { bitcoin: string; trust: string };
    };

/**
 * Build an unsigned on-chain transaction payload that the mobile app sends
 * directly to the user's connected wallet (Trust Wallet, MetaMask, Phantom, etc.)
 * for 1-tap approval. No private keys ever touch the backend.
 */
export async function buildUnsignedTransfer(params: {
  chain: Chain;
  asset: Asset;
  fromAddress: string;
  toAddress: string;
  amount: bigint;
  note?: string;
}): Promise<UnsignedWalletRequest> {
  const { chain, asset, fromAddress, toAddress, amount, note } = params;

  if (chain === 'BSC') {
    const scale = 10n ** BigInt(config.BSC_USDT_DECIMALS - 6);
    const to = ethers.getAddress(toAddress);
    const from = ethers.getAddress(fromAddress);
    const caip2 = `eip155:${config.BSC_CHAIN_ID}`;

    if (asset === 'BNB') {
      const valueHex = '0x' + amount.toString(16);
      const amountHuman = assetHuman('BNB', amount);
      return {
        kind: 'evm',
        chain: 'BSC',
        chainId: config.BSC_CHAIN_ID,
        caip2,
        method: 'eth_sendTransaction',
        tx: { from, to, value: valueHex, data: '0x' },
        deepLinks: {
          trust: `https://link.trustwallet.com/send?coin=20000714&address=${encodeURIComponent(to)}&amount=${encodeURIComponent(amountHuman)}`,
          metamask: `https://metamask.app.link/send/${to}@${config.BSC_CHAIN_ID}?value=${amount.toString()}`,
        },
      };
    }

    if (asset === 'USDT') {
      const chainAmount = amount * scale;
      const data = ERC20_IFACE.encodeFunctionData('transfer', [to, chainAmount]);
      const amountHuman = assetHuman('USDT', amount);
      const contract = ethers.getAddress(config.BSC_USDT_CONTRACT);
      return {
        kind: 'evm',
        chain: 'BSC',
        chainId: config.BSC_CHAIN_ID,
        caip2,
        method: 'eth_sendTransaction',
        tx: { from, to: contract, value: '0x0', data },
        deepLinks: {
          trust: `https://link.trustwallet.com/send?asset=c20000714_t${contract}&address=${encodeURIComponent(to)}&amount=${encodeURIComponent(amountHuman)}`,
          metamask: `https://metamask.app.link/send/${contract}@${config.BSC_CHAIN_ID}/transfer?address=${to}&uint256=${chainAmount.toString()}`,
        },
      };
    }
    throw new Error(`BSC does not support ${asset}`);
  }

  if (chain === 'SOL') {
    if (asset !== 'SOL') throw new Error(`SOL chain does not support ${asset}`);
    const conn = new Connection(config.SOL_RPC_URL, 'confirmed');
    const fromPub = new PublicKey(fromAddress);
    const toPub = new PublicKey(toAddress);
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: fromPub,
        toPubkey: toPub,
        lamports: Number(amount),
      }),
    );
    tx.feePayer = fromPub;
    try {
      const { blockhash } = await conn.getLatestBlockhash('confirmed');
      tx.recentBlockhash = blockhash;
    } catch {
      // Fallback placeholder blockhash if RPC is momentarily unreachable; wallet can refresh it
      tx.recentBlockhash = '11111111111111111111111111111111';
    }
    const serialized = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
    const amountHuman = assetHuman('SOL', amount);
    // CAIP-2 for Solana mainnet / devnet
    const caip2 =
      config.NETWORK === 'mainnet'
        ? 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'
        : 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1';
    return {
      kind: 'solana',
      chain: 'SOL',
      caip2,
      method: 'solana_signAndSendTransaction',
      from: fromAddress,
      to: toAddress,
      lamports: amount.toString(),
      transaction: serialized,
      deepLinks: {
        phantom: `https://phantom.app/ul/v1/transfer?recipient=${encodeURIComponent(toAddress)}&amount=${encodeURIComponent(amountHuman)}`,
        trust: `https://link.trustwallet.com/send?coin=501&address=${encodeURIComponent(toAddress)}&amount=${encodeURIComponent(amountHuman)}`,
      },
    };
  }

  if (chain === 'TRON') {
    if (asset !== 'USDT') throw new Error(`TRON only supports USDT`);
    const tronWeb = new TronWeb({
      fullHost: config.TRON_API_URL,
      headers: config.TRON_API_KEY ? { 'TRON-PRO-API-KEY': config.TRON_API_KEY } : undefined,
    });
    let unsignedTx: Record<string, unknown> | null = null;
    try {
      const res = await tronWeb.transactionBuilder.triggerSmartContract(
        config.TRON_USDT_CONTRACT,
        'transfer(address,uint256)',
        { feeLimit: config.TRON_FEE_LIMIT_SUN, callValue: 0 },
        [
          { type: 'address', value: toAddress },
          { type: 'uint256', value: amount.toString() },
        ],
        fromAddress,
      );
      if (res?.transaction) unsignedTx = res.transaction as unknown as Record<string, unknown>;
    } catch {
      unsignedTx = null;
    }
    const amountHuman = assetHuman('USDT', amount);
    const caip2 = config.NETWORK === 'mainnet' ? 'tron:0x2b6653dc' : 'tron:0xcd8690dc';
    return {
      kind: 'tron',
      chain: 'TRON',
      caip2,
      method: 'tron_signTransaction',
      from: fromAddress,
      to: toAddress,
      contractAddress: config.TRON_USDT_CONTRACT,
      amountUnits: amount.toString(),
      unsignedTx,
      deepLinks: {
        trust: `https://link.trustwallet.com/send?asset=c195_t${config.TRON_USDT_CONTRACT}&address=${encodeURIComponent(toAddress)}&amount=${encodeURIComponent(amountHuman)}`,
      },
    };
  }

  if (chain === 'BTC') {
    if (asset !== 'BTC') throw new Error(`BTC chain only supports BTC`);
    const amountBtc = assetHuman('BTC', amount);
    const q = new URLSearchParams({ amount: amountBtc });
    if (note) q.set('message', note);
    const bip21Uri = `bitcoin:${toAddress}?${q.toString()}`;
    return {
      kind: 'bitcoin',
      chain: 'BTC',
      method: 'bip21_deeplink',
      to: toAddress,
      amountBtc,
      bip21Uri,
      deepLinks: {
        bitcoin: bip21Uri,
        trust: `https://link.trustwallet.com/send?coin=0&address=${encodeURIComponent(toAddress)}&amount=${encodeURIComponent(amountBtc)}`,
      },
    };
  }

  throw new Error(`Unsupported chain ${chain}`);
}

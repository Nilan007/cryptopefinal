import { ethers } from 'ethers';
import { config } from '../config';
import { Asset } from '../lib/assets';
import { logger } from '../lib/logger';
import { keys, paths, HOT_INDEX } from './keys';
import { ChainAdapter, DepositEvent, SignedTx, TxStatus } from './types';

const ERC20_ABI = [
  'function transfer(address to, uint256 amount) returns (bool)',
  'function balanceOf(address owner) view returns (uint256)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
];
const TRANSFER_TOPIC = ethers.id('Transfer(address,address,uint256)');

/** BNB Smart Chain: native BNB + USDT (BEP-20) */
export class BscAdapter implements ChainAdapter {
  readonly chain = 'BSC' as const;
  readonly assets: Asset[] = ['BNB', 'USDT'];
  readonly provider: ethers.JsonRpcProvider;
  private readonly usdt: ethers.Contract;
  private readonly iface = new ethers.Interface(ERC20_ABI);
  private readonly usdtScale: bigint; // chain units per internal unit
  private readonly addrCache = new Map<number, string>();

  constructor() {
    this.provider = new ethers.JsonRpcProvider(config.BSC_RPC_URL, config.BSC_CHAIN_ID, { staticNetwork: true });
    this.usdt = new ethers.Contract(config.BSC_USDT_CONTRACT, ERC20_ABI, this.provider);
    if (config.BSC_USDT_DECIMALS < 6) throw new Error('BSC_USDT_DECIMALS must be >= 6');
    this.usdtScale = 10n ** BigInt(config.BSC_USDT_DECIMALS - 6);
  }

  private wallet(index: number) {
    return new ethers.Wallet('0x' + keys.secp256k1PrivateKey(paths.evm(index)).toString('hex'), this.provider);
  }

  addressAt(index: number): string {
    let a = this.addrCache.get(index);
    if (!a) {
      a = this.wallet(index).address;
      this.addrCache.set(index, a);
    }
    return a;
  }

  hotAddress() {
    return this.addressAt(HOT_INDEX);
  }

  isValidAddress(address: string) {
    return ethers.isAddress(address);
  }

  normalizeAddress(address: string) {
    return ethers.getAddress(address);
  }

  usdtToChain(internal: bigint) {
    return internal * this.usdtScale;
  }
  usdtFromChain(chainUnits: bigint) {
    return chainUnits / this.usdtScale; // dust below 1e-6 USDT is ignored
  }

  async gasPrice(): Promise<bigint> {
    const fee = await this.provider.getFeeData();
    return fee.gasPrice ?? ethers.parseUnits('3', 'gwei');
  }

  async signTransfer(asset: Asset, to: string, amount: bigint, fromIndex: number): Promise<SignedTx> {
    const w = this.wallet(fromIndex);
    const nonce = await this.provider.getTransactionCount(w.address, 'pending');
    const gasPrice = await this.gasPrice();
    let req: ethers.TransactionRequest;
    if (asset === 'BNB') {
      req = { to: this.normalizeAddress(to), value: amount, gasLimit: 21000n, gasPrice, nonce, chainId: config.BSC_CHAIN_ID, type: 0 };
    } else if (asset === 'USDT') {
      const data = this.iface.encodeFunctionData('transfer', [this.normalizeAddress(to), this.usdtToChain(amount)]);
      const est = await this.provider.estimateGas({ from: w.address, to: config.BSC_USDT_CONTRACT, data }).catch(() => 80000n);
      req = { to: config.BSC_USDT_CONTRACT, data, value: 0n, gasLimit: (est * 12n) / 10n, gasPrice, nonce, chainId: config.BSC_CHAIN_ID, type: 0 };
    } else throw new Error(`BSC does not support ${asset}`);

    const raw = await w.signTransaction(req);
    return { txHash: ethers.Transaction.from(raw).hash!, raw };
  }

  async broadcast(signed: SignedTx) {
    try {
      await this.provider.broadcastTransaction(signed.raw);
    } catch (err: any) {
      const msg = String(err?.message ?? err).toLowerCase();
      if (msg.includes('already known') || msg.includes('nonce too low') || msg.includes('already imported')) {
        logger.warn({ tx: signed.txHash }, 'BSC broadcast: tx already known');
        return;
      }
      throw err;
    }
  }

  async getTxStatus(signed: SignedTx): Promise<TxStatus> {
    const receipt = await this.provider.getTransactionReceipt(signed.txHash);
    if (!receipt) {
      // Not mined. Re-broadcast the same signed tx (idempotent: same nonce/hash).
      await this.broadcast(signed).catch((err) => logger.warn({ err, tx: signed.txHash }, 'BSC rebroadcast failed'));
      return 'pending';
    }
    const latest = await this.provider.getBlockNumber();
    if (latest - receipt.blockNumber + 1 < config.BSC_CONFIRMATIONS) return 'pending';
    return receipt.status === 1 ? 'confirmed' : 'failed';
  }

  async getBalance(address: string, asset: Asset): Promise<bigint> {
    if (asset === 'BNB') return this.provider.getBalance(address);
    if (asset === 'USDT') return this.usdtFromChain(await this.usdt.balanceOf(address));
    throw new Error(`BSC does not support ${asset}`);
  }

  async safeHead(): Promise<number> {
    return (await this.provider.getBlockNumber()) - config.BSC_CONFIRMATIONS;
  }

  /**
   * Scan confirmed blocks [from, to] for deposits to `watched` (lower-cased address -> true).
   * Ignores BNB sent from our hot wallet (gas top-ups).
   */
  async scan(from: number, to: number, watched: Set<string>): Promise<DepositEvent[]> {
    const out: DepositEvent[] = [];
    if (watched.size === 0) return out;
    const hot = this.hotAddress().toLowerCase();

    // 1. USDT Transfer logs, filtered by recipient topic (chunks of 200 addresses)
    const list = [...watched];
    for (let i = 0; i < list.length; i += 200) {
      const toTopics = list.slice(i, i + 200).map((a) => ethers.zeroPadValue(a, 32));
      const logs = await this.provider.getLogs({
        address: config.BSC_USDT_CONTRACT,
        topics: [TRANSFER_TOPIC, null, toTopics],
        fromBlock: from,
        toBlock: to,
      });
      for (const log of logs) {
        if (log.removed) continue;
        const parsed = this.iface.parseLog(log);
        if (!parsed) continue;
        const recipient = (parsed.args[1] as string).toLowerCase();
        const sender = (parsed.args[0] as string).toLowerCase();
        if (!watched.has(recipient) || sender === hot) continue;
        const amount = this.usdtFromChain(parsed.args[2] as bigint);
        if (amount <= 0n) continue;
        out.push({ chain: 'BSC', txHash: log.transactionHash, outputIndex: log.index, address: ethers.getAddress(recipient), asset: 'USDT', amount });
      }
    }

    // 2. Native BNB transfers (direct sends; internal contract transfers are not detected)
    for (let n = from; n <= to; n++) {
      const block = await this.provider.getBlock(n, true);
      if (!block) continue;
      for (const t of block.prefetchedTransactions) {
        if (!t.to || t.value === 0n) continue;
        const recipient = t.to.toLowerCase();
        if (!watched.has(recipient) || t.from.toLowerCase() === hot) continue;
        const receipt = await this.provider.getTransactionReceipt(t.hash);
        if (receipt?.status !== 1) continue;
        out.push({ chain: 'BSC', txHash: t.hash, outputIndex: -1, address: ethers.getAddress(recipient), asset: 'BNB', amount: t.value });
      }
    }
    return out;
  }
}

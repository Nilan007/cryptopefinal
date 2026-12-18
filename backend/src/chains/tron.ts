import { TronWeb } from 'tronweb';
import { config } from '../config';
import { Asset } from '../lib/assets';
import { logger } from '../lib/logger';
import { keys, paths, HOT_INDEX } from './keys';
import { ChainAdapter, DepositEvent, SignedTx, TxStatus } from './types';

/** TRON: USDT (TRC-20). TRX is used only for gas/energy and is not a user-facing asset. */
export class TronAdapter implements ChainAdapter {
  readonly chain = 'TRON' as const;
  readonly assets: Asset[] = ['USDT'];
  readonly tw: TronWeb;
  private readonly addrCache = new Map<number, string>();
  private readonly usdtHex: string;

  constructor() {
    const headers: Record<string, string> = {};
    if (config.TRON_API_KEY) headers['TRON-PRO-API-KEY'] = config.TRON_API_KEY;
    this.tw = new TronWeb({ fullHost: config.TRON_API_URL, headers });
    this.usdtHex = TronWeb.address.toHex(config.TRON_USDT_CONTRACT).toLowerCase();
    // Public owner address required by TronWeb for constant (read-only) calls — no private key needed
    this.tw.setAddress(config.TREASURY_TRON_ADDRESS);
  }

  private pk(index: number) {
    return keys.secp256k1PrivateKey(paths.tron(index)).toString('hex');
  }

  addressAt(index: number): string {
    let a = this.addrCache.get(index);
    if (!a) {
      const addr = TronWeb.address.fromPrivateKey(this.pk(index));
      if (!addr) throw new Error('TRON address derivation failed');
      a = addr;
      this.addrCache.set(index, a);
    }
    return a;
  }

  hotAddress() {
    return this.addressAt(HOT_INDEX);
  }

  isValidAddress(address: string) {
    return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address) && TronWeb.isAddress(address);
  }

  normalizeAddress(address: string) {
    return address.startsWith('41') ? TronWeb.address.fromHex(address) : address;
  }

  toHex(address: string) {
    return TronWeb.address.toHex(address).toLowerCase();
  }

  private async http<T = any>(path: string, body: unknown): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (config.TRON_API_KEY) headers['TRON-PRO-API-KEY'] = config.TRON_API_KEY;
    const res = await fetch(`${config.TRON_API_URL}${path}`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`TRON ${path} -> ${res.status}`);
    return (await res.json()) as T;
  }

  async signTransfer(asset: Asset, to: string, amount: bigint, fromIndex: number): Promise<SignedTx> {
    const from = this.addressAt(fromIndex);
    if (asset !== 'USDT') throw new Error(`TRON does not support ${asset}`);
    const res = await this.tw.transactionBuilder.triggerSmartContract(
      config.TRON_USDT_CONTRACT,
      'transfer(address,uint256)',
      { feeLimit: config.TRON_FEE_LIMIT_SUN, callValue: 0 },
      [
        { type: 'address', value: to },
        { type: 'uint256', value: amount.toString() },
      ],
      from,
    );
    if (!res?.result?.result || !res.transaction) throw new Error(`TRON build failed: ${JSON.stringify(res?.result)}`);
    const signed = await this.tw.trx.sign(res.transaction, this.pk(fromIndex));
    return { txHash: signed.txID, raw: JSON.stringify(signed) };
  }

  /** TRX transfer (used only for gas top-ups to deposit addresses). amount in SUN. */
  async signTrx(to: string, sun: bigint, fromIndex: number): Promise<SignedTx> {
    const tx = await this.tw.transactionBuilder.sendTrx(to, Number(sun), this.addressAt(fromIndex));
    const signed = await this.tw.trx.sign(tx, this.pk(fromIndex));
    return { txHash: signed.txID, raw: JSON.stringify(signed) };
  }

  async broadcast(signed: SignedTx) {
    const res: any = await this.tw.trx.sendRawTransaction(JSON.parse(signed.raw));
    if (res?.result) return;
    if (res?.code === 'DUP_TRANSACTION_ERROR') {
      logger.warn({ tx: signed.txHash }, 'TRON broadcast: duplicate');
      return;
    }
    const msg = res?.message ? Buffer.from(res.message, 'hex').toString() : '';
    throw new Error(`TRON broadcast failed: ${res?.code} ${msg}`);
  }

  async getTxStatus(signed: SignedTx): Promise<TxStatus> {
    // gettransactioninfobyid on the solidity node => only returns once the block is irreversible
    const info: any = await this.http('/walletsolidity/gettransactioninfobyid', { value: signed.txHash });
    if (!info || !info.id) {
      const tx = JSON.parse(signed.raw);
      const expiration = Number(tx?.raw_data?.expiration ?? 0);
      // An unconfirmed TRON tx past its expiration (+ 2 min margin for solidity lag) can never be included.
      if (expiration && Date.now() > expiration + 120_000) {
        // double-check it is not merely waiting for solidification
        const full: any = await this.http('/wallet/gettransactioninfobyid', { value: signed.txHash });
        if (full?.id) return 'pending';
        return 'dropped';
      }
      await this.broadcast(signed).catch(() => undefined);
      return 'pending';
    }
    if (info.result === 'FAILED') return 'failed';
    if (info.receipt?.result && info.receipt.result !== 'SUCCESS') return 'failed';
    return 'confirmed';
  }

  async getBalance(address: string, asset: Asset): Promise<bigint> {
    if (asset !== 'USDT') throw new Error(`TRON does not support ${asset}`);
    const res: any = await this.tw.transactionBuilder.triggerConstantContract(
      config.TRON_USDT_CONTRACT,
      'balanceOf(address)',
      {},
      [{ type: 'address', value: address }],
      this.hotAddress(),
    );
    const hex = res?.constant_result?.[0];
    return hex ? BigInt('0x' + hex) : 0n;
  }

  async getTrxBalance(address: string): Promise<bigint> {
    return BigInt(await this.tw.trx.getBalance(address));
  }

  async solidHead(): Promise<number> {
    const b: any = await this.http('/walletsolidity/getnowblock', {});
    return Number(b.block_header.raw_data.number);
  }

  /** Scan solidified blocks [from, to] for USDT transfers to watched addresses (keyed by lower-case HEX 41...). */
  async scan(from: number, to: number, watchedHex: Map<string, string>): Promise<DepositEvent[]> {
    const out: DepositEvent[] = [];
    if (watchedHex.size === 0) return out;
    const hotHex = this.toHex(this.hotAddress());

    for (let start = from; start <= to; start += 50) {
      const end = Math.min(start + 50, to + 1); // endNum is exclusive
      const res: any = await this.http('/wallet/getblockbylimitnext', { startNum: start, endNum: end });
      for (const block of res.block ?? []) {
        for (const t of block.transactions ?? []) {
          if (t.ret?.[0]?.contractRet !== 'SUCCESS') continue;
          const c = t.raw_data?.contract?.[0];
          if (c?.type !== 'TriggerSmartContract') continue;
          const v = c.parameter?.value;
          if (String(v?.contract_address).toLowerCase() !== this.usdtHex) continue;
          const data: string = v.data ?? '';
          if (!data.startsWith('a9059cbb') || data.length < 136) continue; // transfer(address,uint256)
          const toHex = ('41' + data.slice(8 + 24, 8 + 64)).toLowerCase();
          const base58 = watchedHex.get(toHex);
          if (!base58) continue;
          if (String(v.owner_address).toLowerCase() === hotHex) continue;
          const amount = BigInt('0x' + data.slice(72, 136));
          if (amount <= 0n) continue;
          out.push({ chain: 'TRON', txHash: t.txID, outputIndex: 0, address: base58, asset: 'USDT', amount });
        }
      }
    }
    return out;
  }
}

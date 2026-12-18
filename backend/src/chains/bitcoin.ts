import * as bitcoin from 'bitcoinjs-lib';
import * as ecc from '@bitcoinerlab/secp256k1';
import { ECPairFactory } from 'ecpair';
import { config } from '../config';
import { Asset } from '../lib/assets';
import { logger } from '../lib/logger';
import { keys, paths, HOT_INDEX } from './keys';
import { ChainAdapter, DepositEvent, SignedTx, TxStatus } from './types';

const ECPair = ECPairFactory(ecc);
const DUST = 546;

interface Utxo {
  txid: string;
  vout: number;
  value: number;
  status: { confirmed: boolean; block_height?: number };
}

/** Bitcoin (native SegWit P2WPKH) via an Esplora API (Blockstream / mempool.space / self-hosted electrs). */
export class BitcoinAdapter implements ChainAdapter {
  readonly chain = 'BTC' as const;
  readonly assets: Asset[] = ['BTC'];
  private readonly network = config.NETWORK === 'mainnet' ? bitcoin.networks.bitcoin : bitcoin.networks.testnet;
  private readonly addrCache = new Map<number, string>();

  private keyPair(index: number) {
    return ECPair.fromPrivateKey(keys.secp256k1PrivateKey(paths.btc(index)), { network: this.network });
  }

  private payment(index: number) {
    return bitcoin.payments.p2wpkh({ pubkey: Buffer.from(this.keyPair(index).publicKey), network: this.network });
  }

  addressAt(index: number) {
    let a = this.addrCache.get(index);
    if (!a) {
      a = this.payment(index).address!;
      this.addrCache.set(index, a);
    }
    return a;
  }

  hotAddress() {
    return this.addressAt(HOT_INDEX);
  }

  isValidAddress(address: string) {
    try {
      bitcoin.address.toOutputScript(address, this.network);
      return true;
    } catch {
      return false;
    }
  }

  normalizeAddress(address: string) {
    return address.startsWith('bc1') || address.startsWith('tb1') ? address.toLowerCase() : address;
  }

  private async get<T = any>(path: string): Promise<T> {
    const res = await fetch(`${config.BTC_ESPLORA_URL}${path}`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`esplora ${path} -> ${res.status}`);
    const text = await res.text();
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }

  async tipHeight(): Promise<number> {
    return Number(await this.get('/blocks/tip/height'));
  }

  async feeRate(): Promise<number> {
    try {
      const est = await this.get<Record<string, number>>('/fee-estimates');
      return Math.max(2, Math.ceil(est['3'] ?? est['6'] ?? 5));
    } catch {
      return 5;
    }
  }

  private vsize(inputs: number, outputs: number) {
    return Math.ceil(10.5 + inputs * 68 + outputs * 31);
  }

  /**
   * Build + sign a P2WPKH tx spending confirmed UTXOs of `fromIndex`.
   * If `to`/`amount` are omitted => sweep everything to the hot wallet.
   */
  private async build(fromIndex: number, to: string | null, amount: bigint | null): Promise<SignedTx> {
    const from = this.addressAt(fromIndex);
    const pay = this.payment(fromIndex);
    const kp = this.keyPair(fromIndex);
    const utxos = (await this.get<Utxo[]>(`/address/${from}/utxo`)).filter((u) => u.status.confirmed).sort((a, b) => b.value - a.value);
    if (utxos.length === 0) throw new Error('no confirmed UTXOs');
    const rate = await this.feeRate();

    const psbt = new bitcoin.Psbt({ network: this.network });
    let inputSum = 0;
    let fee = 0;
    const selected: Utxo[] = [];

    if (to === null || amount === null) {
      selected.push(...utxos);
      inputSum = utxos.reduce((s, u) => s + u.value, 0);
      fee = this.vsize(selected.length, 1) * rate;
      const out = inputSum - fee;
      if (out <= DUST) throw new Error('sweep amount below dust after fee');
      selected.forEach((u) => psbt.addInput({ hash: u.txid, index: u.vout, witnessUtxo: { script: pay.output!, value: u.value } }));
      psbt.addOutput({ address: this.hotAddress(), value: out });
    } else {
      const target = Number(amount);
      for (const u of utxos) {
        selected.push(u);
        inputSum += u.value;
        fee = this.vsize(selected.length, 2) * rate;
        if (inputSum >= target + fee) break;
      }
      if (inputSum < target + fee) throw new Error(`insufficient hot wallet BTC (have ${inputSum}, need ${target + fee})`);
      selected.forEach((u) => psbt.addInput({ hash: u.txid, index: u.vout, witnessUtxo: { script: pay.output!, value: u.value } }));
      psbt.addOutput({ address: to, value: target });
      const change = inputSum - target - fee;
      if (change > DUST) psbt.addOutput({ address: from, value: change });
    }

    const signer = { publicKey: Buffer.from(kp.publicKey), sign: (h: Buffer) => Buffer.from(kp.sign(h)) };
    psbt.signAllInputs(signer);
    psbt.finalizeAllInputs();
    const txObj = psbt.extractTransaction();
    return { txHash: txObj.getId(), raw: txObj.toHex() };
  }

  async signTransfer(asset: Asset, to: string, amount: bigint, fromIndex: number): Promise<SignedTx> {
    if (asset !== 'BTC') throw new Error(`BTC adapter does not support ${asset}`);
    return this.build(fromIndex, to, amount);
  }

  async signSweep(fromIndex: number): Promise<SignedTx> {
    return this.build(fromIndex, null, null);
  }

  async broadcast(signed: SignedTx) {
    const res = await fetch(`${config.BTC_ESPLORA_URL}/tx`, { method: 'POST', body: signed.raw, signal: AbortSignal.timeout(20000) });
    if (res.ok) return;
    const text = await res.text();
    if (/already in block chain|txn-already-known|txn-already-in-mempool|Transaction already in/i.test(text)) return;
    throw new Error(`BTC broadcast failed: ${text}`);
  }

  async getTxStatus(signed: SignedTx): Promise<TxStatus> {
    const res = await fetch(`${config.BTC_ESPLORA_URL}/tx/${signed.txHash}/status`, { signal: AbortSignal.timeout(20000) });
    if (res.status === 404) {
      await this.broadcast(signed).catch((err) => logger.warn({ err }, 'BTC rebroadcast failed'));
      return 'pending';
    }
    const st = (await res.json()) as { confirmed: boolean; block_height?: number };
    if (!st.confirmed || !st.block_height) return 'pending';
    const tip = await this.tipHeight();
    return tip - st.block_height + 1 >= config.BTC_CONFIRMATIONS ? 'confirmed' : 'pending';
  }

  async getBalance(address: string, asset: Asset): Promise<bigint> {
    if (asset !== 'BTC') throw new Error(`BTC adapter does not support ${asset}`);
    const utxos = await this.get<Utxo[]>(`/address/${address}/utxo`);
    return BigInt(utxos.filter((u) => u.status.confirmed).reduce((s, u) => s + u.value, 0));
  }

  /** Confirmed incoming outputs to `address` with enough confirmations (dedupe happens in DB). */
  async scanAddress(address: string, tip: number): Promise<DepositEvent[]> {
    const txs = await this.get<any[]>(`/address/${address}/txs/chain`);
    const out: DepositEvent[] = [];
    for (const t of txs) {
      if (!t.status?.confirmed) continue;
      if (tip - t.status.block_height + 1 < config.BTC_CONFIRMATIONS) continue;
      // skip our own outgoing txs (sweeps spend from this address)
      if ((t.vin ?? []).some((i: any) => i.prevout?.scriptpubkey_address === address)) continue;
      (t.vout ?? []).forEach((o: any, n: number) => {
        if (o.scriptpubkey_address === address && o.value > 0) {
          out.push({ chain: 'BTC', txHash: t.txid, outputIndex: n, address, asset: 'BTC', amount: BigInt(o.value) });
        }
      });
    }
    return out;
  }
}

import { Connection, Keypair, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { config } from '../config';
import { Asset } from '../lib/assets';
import { logger } from '../lib/logger';
import { keys, paths, HOT_INDEX } from './keys';
import { ChainAdapter, DepositEvent, SignedTx, TxStatus } from './types';

export const SOL_TX_FEE = 5000n; // lamports per signature

/** Solana: native SOL */
export class SolanaAdapter implements ChainAdapter {
  readonly chain = 'SOL' as const;
  readonly assets: Asset[] = ['SOL'];
  readonly conn: Connection;
  private readonly kpCache = new Map<number, Keypair>();

  constructor() {
    this.conn = new Connection(config.SOL_RPC_URL, 'confirmed');
  }

  private keypair(index: number): Keypair {
    let kp = this.kpCache.get(index);
    if (!kp) {
      kp = Keypair.fromSeed(keys.ed25519Seed(paths.sol(index)));
      this.kpCache.set(index, kp);
    }
    return kp;
  }

  addressAt(index: number) {
    return this.keypair(index).publicKey.toBase58();
  }

  hotAddress() {
    return this.addressAt(HOT_INDEX);
  }

  isValidAddress(address: string) {
    try {
      const pk = new PublicKey(address);
      return PublicKey.isOnCurve(pk.toBytes()); // reject PDAs / program accounts for plain transfers
    } catch {
      return false;
    }
  }

  normalizeAddress(address: string) {
    return new PublicKey(address).toBase58();
  }

  async signTransfer(asset: Asset, to: string, amount: bigint, fromIndex: number): Promise<SignedTx> {
    if (asset !== 'SOL') throw new Error(`Solana adapter does not support ${asset}`);
    const kp = this.keypair(fromIndex);
    const { blockhash, lastValidBlockHeight } = await this.conn.getLatestBlockhash('finalized');
    const tx = new Transaction({ feePayer: kp.publicKey, blockhash, lastValidBlockHeight }).add(
      SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: new PublicKey(to), lamports: amount }),
    );
    tx.sign(kp);
    const sig = bs58.encode(tx.signature!);
    return { txHash: sig, raw: JSON.stringify({ tx: tx.serialize().toString('base64'), lastValidBlockHeight }) };
  }

  async broadcast(signed: SignedTx) {
    const { tx } = JSON.parse(signed.raw);
    try {
      await this.conn.sendRawTransaction(Buffer.from(tx, 'base64'), { skipPreflight: false, maxRetries: 5 });
    } catch (err: any) {
      const msg = String(err?.message ?? err);
      if (msg.includes('already been processed')) return;
      throw err;
    }
  }

  async getTxStatus(signed: SignedTx): Promise<TxStatus> {
    const { lastValidBlockHeight } = JSON.parse(signed.raw);
    const st = await this.conn.getSignatureStatus(signed.txHash, { searchTransactionHistory: true });
    const v = st.value;
    if (!v) {
      const height = await this.conn.getBlockHeight('finalized');
      if (height > lastValidBlockHeight) return 'dropped'; // blockhash expired, can never land
      await this.broadcast(signed).catch((err) => logger.warn({ err }, 'SOL rebroadcast failed'));
      return 'pending';
    }
    if (v.err) return 'failed';
    return v.confirmationStatus === 'finalized' ? 'confirmed' : 'pending';
  }

  async getBalance(address: string, asset: Asset): Promise<bigint> {
    if (asset !== 'SOL') throw new Error(`Solana adapter does not support ${asset}`);
    return BigInt(await this.conn.getBalance(new PublicKey(address), 'finalized'));
  }

  /**
   * Check one deposit address for new finalized incoming SOL.
   * Returns deposits and the new cursor (newest signature seen).
   */
  async scanAddress(address: string, cursor: string | null): Promise<{ deposits: DepositEvent[]; cursor: string | null }> {
    const pk = new PublicKey(address);
    const sigs = await this.conn.getSignaturesForAddress(pk, { until: cursor ?? undefined, limit: 100 }, 'finalized');
    if (sigs.length === 0) return { deposits: [], cursor };
    const deposits: DepositEvent[] = [];
    for (const s of [...sigs].reverse()) {
      if (s.err) continue;
      const tx = await this.conn.getParsedTransaction(s.signature, { commitment: 'finalized', maxSupportedTransactionVersion: 0 });
      if (!tx?.meta) continue;
      const keysList = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58());
      const idx = keysList.indexOf(address);
      if (idx < 0) continue;
      if (keysList[0] === address) continue; // we paid the fee => outgoing (sweep)
      const delta = BigInt(tx.meta.postBalances[idx]) - BigInt(tx.meta.preBalances[idx]);
      if (delta <= 0n) continue;
      deposits.push({ chain: 'SOL', txHash: s.signature, outputIndex: 0, address, asset: 'SOL', amount: delta });
    }
    return { deposits, cursor: sigs[0].signature };
  }
}

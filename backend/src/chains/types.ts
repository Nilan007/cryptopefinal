import { Asset, Chain } from '../lib/assets';

export interface SignedTx {
  txHash: string;
  /** Serialized signed transaction, stored in DB BEFORE broadcast so a crash can't cause a double-spend. */
  raw: string;
}

/**
 * pending   - not final yet (or unknown but may still land) -> keep waiting / re-broadcast
 * confirmed - final and successful
 * failed    - final and reverted (fees may have been burned, value did NOT move)
 * dropped   - can provably never land (expired) -> safe to release user funds
 */
export type TxStatus = 'pending' | 'confirmed' | 'failed' | 'dropped';

export interface DepositEvent {
  chain: Chain;
  txHash: string;
  outputIndex: number;
  address: string;
  asset: Asset;
  /** amount in INTERNAL ledger units */
  amount: bigint;
}

export interface ChainAdapter {
  readonly chain: Chain;
  readonly assets: Asset[];
  addressAt(index: number): string;
  hotAddress(): string;
  isValidAddress(address: string): boolean;
  normalizeAddress(address: string): string;
  /** Build + sign a transfer FROM the address at `fromIndex`. amount in internal units. */
  signTransfer(asset: Asset, to: string, amount: bigint, fromIndex: number): Promise<SignedTx>;
  broadcast(signed: SignedTx): Promise<void>;
  getTxStatus(signed: SignedTx): Promise<TxStatus>;
  /** On-chain balance in INTERNAL units */
  getBalance(address: string, asset: Asset): Promise<bigint>;
}

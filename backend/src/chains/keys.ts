import * as bip39 from 'bip39';
import { BIP32Factory } from 'bip32';
import * as ecc from '@bitcoinerlab/secp256k1';
import { derivePath } from 'ed25519-hd-key';
import { config } from '../config';

/**
 * Key provider for the custodial wallets.
 *
 *   index 0      -> HOT WALLET (pays withdrawals, receives sweeps, funds gas)
 *   index >= 1   -> per-user deposit addresses (users.hd_index)
 *
 * ⚠️ PRODUCTION: do NOT keep MASTER_MNEMONIC in an env file on an internet-facing server.
 * Replace this class with one backed by an HSM / cloud KMS / MPC provider (Fireblocks, Turnkey, AWS KMS with
 * secp256k1 keys, etc.). Every adapter asks for keys only through this interface, so it is a drop-in swap.
 */
export interface KeyProvider {
  secp256k1PrivateKey(path: string): Buffer;
  ed25519Seed(path: string): Buffer;
}

const bip32 = BIP32Factory(ecc);

class LocalHdKeyProvider implements KeyProvider {
  private readonly seed: Buffer;
  private readonly root;

  constructor(mnemonic: string) {
    if (!bip39.validateMnemonic(mnemonic.trim())) throw new Error('MASTER_MNEMONIC is not a valid BIP-39 mnemonic');
    this.seed = bip39.mnemonicToSeedSync(mnemonic.trim());
    this.root = bip32.fromSeed(this.seed);
  }

  secp256k1PrivateKey(path: string): Buffer {
    const node = this.root.derivePath(path);
    if (!node.privateKey) throw new Error('no private key');
    return Buffer.from(node.privateKey);
  }

  ed25519Seed(path: string): Buffer {
    return derivePath(path, this.seed.toString('hex')).key;
  }
}

let _keys: KeyProvider | null = null;
function getKeys(): KeyProvider {
  if (!_keys) {
    if (!config.MASTER_MNEMONIC) {
      throw new Error('MASTER_MNEMONIC is not configured (non-custodial mode does not hold private keys)');
    }
    _keys = new LocalHdKeyProvider(config.MASTER_MNEMONIC);
  }
  return _keys;
}

export const keys: KeyProvider = {
  secp256k1PrivateKey: (path: string) => getKeys().secp256k1PrivateKey(path),
  ed25519Seed: (path: string) => getKeys().ed25519Seed(path),
};

const coin = (mainnet: number) => (config.NETWORK === 'mainnet' ? mainnet : 1);

export const paths = {
  evm: (i: number) => `m/44'/60'/0'/0/${i}`,
  tron: (i: number) => `m/44'/195'/0'/0/${i}`,
  sol: (i: number) => `m/44'/501'/${i}'/0'`,
  btc: (i: number) => `m/84'/${coin(0)}'/0'/0/${i}`,
};

export const HOT_INDEX = 0;

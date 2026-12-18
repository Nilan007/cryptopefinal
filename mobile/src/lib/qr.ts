import type { Asset, Network } from './api';

/**
 * CryptoPay QR format (UPI style):
 *   cpay://pay?pa=<payId>&am=<amount>&cu=<asset>&tn=<note>
 *
 * The scanner also understands standard wallet QR codes:
 *   bitcoin:<addr>?amount=0.01
 *   ethereum:<addr>@56            (BSC)
 *   solana:<addr>?amount=1
 *   tron:<addr>
 *   plain addresses and plain Pay IDs
 */
export interface PayIntent {
  to: string;
  amount?: string;
  asset?: Asset;
  network?: Network;
  note?: string;
}

export function buildPayQr(payId: string, amount?: string, asset?: Asset, note?: string) {
  const p = new URLSearchParams({ pa: payId });
  if (amount) p.set('am', amount);
  if (asset) p.set('cu', asset);
  if (note) p.set('tn', note);
  return `cpay://pay?${p.toString()}`;
}

const ASSETS: Asset[] = ['BTC', 'BNB', 'SOL', 'USDT'];
const asAsset = (v: string | null) => (v && ASSETS.includes(v.toUpperCase() as Asset) ? (v.toUpperCase() as Asset) : undefined);
const cleanAmount = (v: string | null) => (v && /^\d+(\.\d+)?$/.test(v) ? v : undefined);

function query(s: string) {
  const i = s.indexOf('?');
  return new URLSearchParams(i >= 0 ? s.slice(i + 1) : '');
}

export function parseQr(raw: string): PayIntent | null {
  const s = raw.trim();
  if (!s) return null;
  const lower = s.toLowerCase();

  if (lower.startsWith('cpay://pay') || lower.startsWith('https://cpay.app/pay')) {
    const q = query(s);
    const pa = q.get('pa');
    if (!pa) return null;
    return { to: pa, amount: cleanAmount(q.get('am')), asset: asAsset(q.get('cu')), note: q.get('tn') ?? undefined };
  }

  if (lower.startsWith('bitcoin:')) {
    const addr = s.slice(8).split('?')[0];
    return { to: addr, asset: 'BTC', network: 'BTC', amount: cleanAmount(query(s).get('amount')) };
  }

  if (lower.startsWith('ethereum:')) {
    // EIP-681: ethereum:<addr>[@chainId][/transfer?address=<to>&uint256=<amt>]
    const body = s.slice(9);
    const [target] = body.split(/[/?]/);
    const [addr] = target.split('@');
    if (body.includes('/transfer')) {
      const to = query(s).get('address');
      if (to) return { to, asset: 'USDT', network: 'BSC' };
    }
    return { to: addr, network: 'BSC' };
  }

  if (lower.startsWith('solana:')) {
    const addr = s.slice(7).split('?')[0];
    return { to: addr, asset: 'SOL', network: 'SOL', amount: cleanAmount(query(s).get('amount')) };
  }

  if (lower.startsWith('tron:')) {
    const addr = s.slice(5).split('?')[0];
    return { to: addr, asset: 'USDT', network: 'TRON', amount: cleanAmount(query(s).get('amount')) };
  }

  // Plain address or Pay ID
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return { to: s, network: 'BSC' };
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s)) return { to: s, asset: 'USDT', network: 'TRON' };
  if (/^(bc1|tb1)[0-9a-z]{20,90}$/i.test(s) || /^[13mn2][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(s)) return { to: s, asset: 'BTC', network: 'BTC' };
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return { to: s, asset: 'SOL', network: 'SOL' };
  if (/^[a-z0-9._]{3,20}(@[a-z0-9]+)?$/i.test(s)) return { to: s };
  return null;
}

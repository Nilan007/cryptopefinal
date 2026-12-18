import type { Tx } from './api';

export function txTitle(t: Tx) {
  if (t.counterparty.kind === 'user') return t.counterparty.name ?? t.counterparty.payId ?? 'CryptoPay user';
  if (t.type === 'DEPOSIT') return `Received on ${t.network}`;
  const a = t.counterparty.address ?? '';
  return `To ${a.slice(0, 6)}…${a.slice(-4)}`;
}

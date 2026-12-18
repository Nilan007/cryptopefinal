/**
 * End-to-end API test for non-custodial PhonePe-style wallet-linked CryptoPay.
 *   1. npm run migrate && npm run dev   (with DEV_EXPOSE_OTP=true)
 *   2. API_URL=http://localhost:4100 npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { pool } from '../src/lib/db';
import { redis } from '../src/lib/redis';

const API = process.env.API_URL ?? 'http://localhost:4000';

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json: any = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function signup(phone: string, handle: string, name: string) {
  await redis.del(`otp:rl:phone:+91${phone}`);
  const otp = await call('POST', '/v1/auth/otp/request', { phone });
  assert.equal(otp.status, 200, JSON.stringify(otp.json));
  const login = await call('POST', '/v1/auth/otp/verify', {
    phone,
    code: otp.json.devOtp,
    deviceId: randomUUID(),
    deviceName: 'test',
  });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  const token = login.json.accessToken as string;
  assert.equal((await call('PATCH', '/v1/me', { name }, token)).status, 200);
  const pid = await call('POST', '/v1/me/payid', { payId: handle }, token);
  assert.equal(pid.status, 200, JSON.stringify(pid.json));
  assert.equal((await call('POST', '/v1/me/pin', { pin: '482915' }, token)).status, 200);
  return { token, refresh: login.json.refreshToken as string };
}

test('non-custodial wallet-linked payment flow', async () => {
  const suffix = String(Math.floor(100000 + Math.random() * 899999));
  const alice = await signup(`98${suffix}01`, `alice${suffix}`, 'Alice Sharma');
  const bob = await signup(`97${suffix}02`, `bob${suffix}`, 'Bob Verma');

  // 1. Link Alice's and Bob's own external wallet addresses (Trust Wallet / MetaMask / Phantom)
  const aliceBsc = '0x1111111111111111111111111111111111111111';
  const bobBsc = '0x2222222222222222222222222222222222222222';
  const bobSol = '11111111111111111111111111111111';

  const linkA = await call(
    'POST',
    '/v1/wallets/link',
    { wallets: [{ chain: 'BSC', address: aliceBsc, walletProvider: 'trust', label: 'Trust Wallet' }] },
    alice.token,
  );
  assert.equal(linkA.status, 200, JSON.stringify(linkA.json));
  assert.equal(linkA.json.wallets.length, 1);

  const linkB = await call(
    'POST',
    '/v1/wallets/link',
    {
      wallets: [
        { chain: 'BSC', address: bobBsc, walletProvider: 'metamask', label: 'MetaMask' },
        { chain: 'SOL', address: bobSol, walletProvider: 'phantom', label: 'Phantom' },
      ],
    },
    bob.token,
  );
  assert.equal(linkB.status, 200, JSON.stringify(linkB.json));
  assert.equal(linkB.json.wallets.length, 2);

  // 2. Resolve Bob by Pay ID -> returns Bob's linked on-chain addresses
  const res = await call('POST', '/v1/resolve', { to: `bob${suffix}@cpay` }, alice.token);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.kind, 'user');
  assert.equal(res.json.addresses.BSC, bobBsc);

  // 3. Prepare unsigned BSC USDT transfer for Alice's Trust Wallet popup
  const prep = await call(
    'POST',
    '/v1/pay/prepare',
    { to: `bob${suffix}@cpay`, asset: 'USDT', network: 'BSC', amount: '12.5', note: 'coffee' },
    alice.token,
  );
  assert.equal(prep.status, 200, JSON.stringify(prep.json));
  assert.equal(prep.json.walletRequest.kind, 'evm');
  assert.equal(prep.json.walletRequest.method, 'eth_sendTransaction');
  assert.equal(prep.json.walletRequest.tx.from, aliceBsc);
  assert.ok(prep.json.walletRequest.deepLinks.trust.includes('link.trustwallet.com'));

  // 4. Record the txHash returned after Alice taps Approve in Trust Wallet
  const fakeHash = '0x' + 'a'.repeat(64);
  const rec = await call(
    'POST',
    '/v1/pay/record',
    {
      to: `bob${suffix}@cpay`,
      asset: 'USDT',
      network: 'BSC',
      amount: '12.5',
      note: 'coffee',
      txHash: fakeHash,
      fromAddress: aliceBsc,
      toAddress: bobBsc,
      idempotencyKey: randomUUID(),
    },
    alice.token,
  );
  assert.equal(rec.status, 201, JSON.stringify(rec.json));
  assert.equal(rec.json.type, 'DIRECT');
  assert.equal(rec.json.txHash, fakeHash);

  // 5. Verify both Alice (OUT) and Bob (IN) see the payment in history
  const histA = await call('GET', '/v1/transactions', undefined, alice.token);
  const histB = await call('GET', '/v1/transactions', undefined, bob.token);
  assert.equal(histA.json.items[0].direction, 'OUT');
  assert.equal(histB.json.items[0].direction, 'IN');
  assert.equal(histB.json.items[0].counterparty.payId, `alice${suffix}@cpay`);

  await pool.end();
  redis.disconnect();
});

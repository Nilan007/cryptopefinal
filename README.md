# CryptoPay — UPI-style crypto payments (BTC · BNB · SOL · USDT TRC-20 / BEP-20)

Anyone can register with their phone number, get a **Pay ID** (`name@cpay`) and pay anyone by **scanning a QR**, typing a **Pay ID / phone number**, or pasting a **wallet address**.

```
cpay/
├── backend/          Node.js + TypeScript API, ledger, blockchain workers
│   ├── migrations/   PostgreSQL schema
│   ├── src/
│   │   ├── chains/   BTC, BSC (BNB + USDT-BEP20), TRON (USDT-TRC20), Solana adapters + key derivation
│   │   ├── services/ auth (OTP, sessions, PIN), users (Pay ID), payments, wallet
│   │   ├── workers/  deposit scanner, sweeper, withdrawal processor
│   │   ├── ledger.ts double-entry ledger (row-locked)
│   │   ├── server.ts API process
│   │   └── worker.ts background worker process
│   └── test/         end-to-end API test
├── mobile/           Expo (React Native) Android app → APK
│   └── src/app/      login, setup, home, scan, pay, confirm, result, receive, history, settings
└── docker-compose.yml
```

---

## 1. How it works

**Custodial ledger model (like Paytm Wallet / Binance Pay):**

| Action | What happens |
|---|---|
| **Sign up** | Phone OTP → name → Pay ID → 6-digit PIN. A deposit address is derived for the user on every chain (HD wallet index = user number). |
| **Deposit** | User sends crypto to their deposit address → worker sees it after confirmations → ledger credits the user → sweeper later moves funds to the hot wallet. |
| **Pay a CryptoPay user** (Pay ID / phone / QR / even their deposit address) | Pure database ledger transfer: **instant, free**, no blockchain tx. |
| **Pay an external wallet** | Funds locked in ledger → worker signs from the **hot wallet** → saves signed tx → broadcasts → waits for confirmations → settles (or refunds if it fails). |
| **Balance** | Comes from the `balances` table (ledger), **not** from the blockchain. |

Safety properties built in:
- Double-entry ledger, every journal sums to zero; balance rows updated under `SELECT … FOR UPDATE` (no race-condition double spends).
- **Idempotency keys** on every payment — a retried request can never pay twice.
- Withdrawals: signed tx is **stored before broadcast**, so a crash re-broadcasts the same tx instead of paying again.
- Funds only released back to the user when a tx is provably dead (reverted / expired).
- PIN: argon2 hashed, 5 wrong tries → locked 1 hour. OTP: hashed, 5 tries, rate-limited per phone and IP.
- New device → external withdrawals blocked 24h (SIM-swap protection). Daily withdrawal limits per asset.
- Wrong-network protection: the server refuses to send an asset to an address on a chain that can't receive it.
- Only one worker can run (Postgres advisory lock) so hot-wallet nonces/UTXOs never collide.

---

## 2. Run the backend (local, testnet)

Requirements: Node 20+, Docker (for Postgres + Redis).

```bash
cd backend
cp .env.example .env
npm install
npm run gen-mnemonic          # copy the 24 words into MASTER_MNEMONIC in .env
openssl rand -hex 32          # put into JWT_SECRET in .env

cd .. && docker compose up -d postgres redis && cd backend
npm run migrate
npm run dev                   # API on http://localhost:4000
npm run dev:worker            # second terminal: chain scanners + withdrawals + sweeps
```

Or everything in Docker: `docker compose up --build` (after creating `backend/.env`).

Run the end-to-end test (server must be running, `DEV_EXPOSE_OTP=true`):
```bash
npm test
```

### Fund the hot wallet (needed to test withdrawals to external wallets)
```bash
npm run hot-wallet            # prints hot wallet address + balance on each chain
```
Get free testnet coins from faucets and send them to those addresses:
- **BSC testnet BNB**: BNB Chain testnet faucet (search "BNB testnet faucet")
- **TRON Nile TRX + test USDT**: Nile faucet (search "TRON Nile faucet")
- **Solana devnet SOL**: `solana airdrop 2 <address> --url devnet` or the Solana faucet site
- **Bitcoin testnet4**: any "testnet4 faucet"

> The test USDT contract addresses in `.env.example` are testnet tokens — verify them on the testnet explorers or deploy your own ERC-20/TRC-20 test token and put its address in `.env`.

### Test deposits
Open the app → **Receive** → pick a network → send testnet coins to that address from any testnet wallet. It is credited after confirmations (BSC ~45s, TRON ~1 min, SOL ~15s, BTC 2 blocks).

---

## 3. Run the Android app

```bash
cd mobile
npm install
cp .env.example .env
# EXPO_PUBLIC_API_URL = http://<YOUR-PC-LAN-IP>:4000   (phone and PC on the same Wi-Fi)
# Android emulator: http://10.0.2.2:4000
npx expo start               # scan with Expo Go, or press "a" for emulator
```

Find your LAN IP: Windows `ipconfig`, Mac/Linux `ifconfig` / `ip a`. Allow port 4000 in your firewall.

---

## 4. Build the APK

### Option A — EAS cloud build (easiest, no Android Studio)
```bash
cd mobile
npm install -g eas-cli
eas login                     # free Expo account
eas build:configure           # first time only
# edit eas.json → build.preview.env.EXPO_PUBLIC_API_URL = your backend URL
eas build -p android --profile preview
```
When it finishes (~10–15 min) you get a download link / QR for the **.apk**. Install it on your phone (allow "Install unknown apps").

### Option B — build locally
Requirements: Android Studio (SDK + platform tools), JDK 17.
```bash
cd mobile
npx expo prebuild -p android --clean
cd android
./gradlew assembleRelease          # Windows: gradlew.bat assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```
For Play Store, create your own release keystore and configure signing (see Expo "app signing" docs), and build an `.aab` with `eas build -p android --profile production`.

---

## 5. Open in Google Antigravity

1. **File → Open Folder** → select the `cpay` folder.
2. Ask the agent: *"Read README.md, start Postgres and Redis with docker compose, set up backend/.env, run migrations, start the API and worker, then run npm test."*
3. Then: *"In mobile/, set EXPO_PUBLIC_API_URL to my LAN IP and start Expo."*
4. To build the APK: *"Run eas build -p android --profile preview in mobile/."*

---

## 6. API reference

All authenticated routes need `Authorization: Bearer <accessToken>`.

| Method | Path | Body / notes |
|---|---|---|
| POST | `/v1/auth/otp/request` | `{ phone }` |
| POST | `/v1/auth/otp/verify` | `{ phone, code, deviceId, deviceName }` → tokens |
| POST | `/v1/auth/refresh` | `{ refreshToken }` (rotating) |
| POST | `/v1/auth/logout` | |
| GET | `/v1/me` | profile |
| PATCH | `/v1/me` | `{ name }` |
| GET | `/v1/payid/available?id=alice` | |
| POST | `/v1/me/payid` | `{ payId }` |
| POST | `/v1/me/pin` | `{ pin, currentPin? }` |
| POST | `/v1/me/pin/verify` | `{ pin }` |
| GET | `/v1/assets` | assets, networks, fees, minimums |
| GET | `/v1/wallet/balances` | balances + INR value |
| GET | `/v1/wallet/receive` | deposit addresses |
| POST | `/v1/resolve` | `{ to }` Pay ID / phone / address → recipient |
| POST | `/v1/pay/quote` | `{ to, asset, amount, network? }` |
| POST | `/v1/pay` | `{ to, asset, amount, network?, note?, pin, idempotencyKey }` |
| GET | `/v1/transactions?before=&limit=` | history |
| GET | `/v1/transactions/:id` | detail |

QR format (UPI-like): `cpay://pay?pa=alice@cpay&am=10&cu=USDT&tn=lunch`. The scanner also reads `bitcoin:`, `ethereum:…@56`, `solana:`, `tron:` URIs and plain addresses.

---

## 7. Before going live with real money (mandatory)

This codebase is built to production patterns, but **a custodial wallet must not hold real funds until these are done**:

**Custody & security**
- [ ] Replace `LocalHdKeyProvider` (`src/chains/keys.ts`) with an **MPC / HSM / KMS** signer (Fireblocks, Turnkey, AWS KMS). The mnemonic must never sit in a `.env` on a server.
- [ ] Keep only a small float in the hot wallet; move the rest to **cold storage** (multi-sig). Add alerts when the hot wallet runs low (worker logs `ALERT:`).
- [ ] Independent **security audit + penetration test** of backend and app.
- [ ] A **daily reconciliation job**: sum of user balances vs on-chain hot + cold + deposit addresses.
- [ ] Admin panel: freeze users, review large withdrawals (manual approval above a threshold), view audit log.

**Infrastructure**
- [ ] HTTPS only (TLS at a load balancer); then set `usesCleartextTraffic: false` in `mobile/app.json`.
- [ ] Paid RPC providers or own nodes (BSC: NodeReal/QuickNode, TRON: TronGrid key, SOL: Helius, BTC: own bitcoind + electrs). Public endpoints rate-limit.
- [ ] Managed Postgres with backups + point-in-time recovery; Redis with persistence.
- [ ] Monitoring (Sentry, Grafana) and on-call alerts.
- [ ] TRON: use an **energy rental** service instead of burning TRX for USDT sweeps (much cheaper).
- [ ] Scale BTC/SOL deposit detection with webhooks/indexers (current version polls each address).

**Compliance (India)**
- [ ] Register with **FIU-IND** as a VDA service provider before onboarding users; appoint a Principal Officer.
- [ ] Integrate **KYC** (PAN + Aadhaar/DigiLocker + liveness via HyperVerge / IDfy / Digio), then set `REQUIRE_KYC_FOR_WITHDRAWAL=true`.
- [ ] Wallet screening (Chainalysis / TRM / Elliptic) on deposits and withdrawals, Travel Rule, STR reporting, record retention.
- [ ] 1% TDS / tax reporting. Take advice from a crypto-specialist law firm.

**App**
- [ ] Your own app icon, splash, name; Play Integrity / root detection; certificate pinning.
- [ ] Real SMS provider (`SMS_PROVIDER=msg91` with DLT-registered template) and `NODE_ENV=production`.

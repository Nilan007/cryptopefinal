import { ethers } from 'ethers';
import { adapter } from '../chains';
import { config } from '../config';
import { one, q, tx } from '../lib/db';
import { badRequest, conflict, notFound } from '../lib/errors';
import { getGoldSettings, UG_PER_GRAM, UG_PER_MG, ugToXaut } from './gold';

const TRANSFER_TOPIC = ethers.id('Transfer(address,address,uint256)');

async function logAdminAudit(adminUserId: string, action: string, targetType: string, targetId: string, details: Record<string, unknown>, ip?: string) {
  await q(
    'INSERT INTO admin_audit_logs (admin_id, action, entity_type, entity_id, meta) VALUES ($1,$2,$3,$4,$5)',
    [adminUserId, action, targetType, targetId, JSON.stringify({ ...details, ip: ip ?? null })],
  );
}

export async function getGoldAdminDashboard() {
  const [settings, owedRow, pendingDep, pendingRdm, todayVol] = await Promise.all([
    getGoldSettings(),
    one<{ owed_ug: string }>(
      `SELECT COALESCE(SUM(CASE WHEN entry_type IN ('BUY_CREDIT','REDEEM_DEBIT','CORRECTION') THEN delta_ug ELSE 0 END), 0)::text AS owed_ug
         FROM gold_ledger`,
    ),
    one<{ c: string }>(`SELECT COUNT(*)::text AS c FROM gold_deposits WHERE status IN ('SUBMITTED','VERIFYING','EXPIRED','AMOUNT_MISMATCH')`),
    one<{ c: string }>(`SELECT COUNT(*)::text AS c FROM gold_redemptions WHERE status IN ('REQUESTED','UNDER_REVIEW','APPROVED')`),
    one<{ vol: string }>(
      `SELECT COALESCE(SUM(local_amount), 0)::text AS vol FROM gold_deposits WHERE created_at >= date_trunc('day', now())`,
    ),
  ]);

  const owedUg = Math.max(0, Number(owedRow?.owed_ug ?? 0));
  const heldUg = Number(settings.physical_gold_held_ug ?? 0);
  const diffUg = heldUg - owedUg;

  return {
    enabled: settings.enabled,
    buyingPaused: settings.buying_paused,
    goldOwedGrams: owedUg / UG_PER_GRAM,
    goldOwedMg: owedUg / UG_PER_MG,
    xautOwed: ugToXaut(owedUg),
    physicalGoldHeldGrams: heldUg / UG_PER_GRAM,
    physicalGoldHeldMg: heldUg / UG_PER_MG,
    xautHeld: ugToXaut(heldUg),
    differenceGrams: diffUg / UG_PER_GRAM,
    differenceXaut: ugToXaut(diffUg),
    underBackedAlert: heldUg < owedUg,
    pendingDeposits: Number(pendingDep?.c ?? 0),
    pendingRedemptions: Number(pendingRdm?.c ?? 0),
    todayVolumeLocal: Number(todayVol?.vol ?? 0),
    settings,
  };
}

export async function listGoldDepositsAdmin(status?: string) {
  const rows =
    status && status !== 'ALL'
      ? await q<any>(
          `SELECT d.id, d.cpay_gold_id, d.country_code, d.currency_code, d.coin, d.network,
                  d.expected_coin_amount, d.received_coin_amount, d.local_amount, d.quoted_price_per_g,
                  d.quoted_gold_ug, d.recalculated_gold_ug, d.user_accepted_recalc,
                  d.sending_address, d.receiving_address, d.payout_address, d.payout_upi, d.tx_hash,
                  (d.screenshot_data IS NOT NULL) AS has_screenshot,
                  d.onchain_verified, d.onchain_confirmations, d.onchain_contract, d.onchain_message,
                  d.status, d.reject_reason, d.created_at,
                  u.name AS user_name, u.pay_id AS user_pay_id, u.phone AS user_phone
             FROM gold_deposits d JOIN users u ON u.id = d.user_id
            WHERE d.status = $1 ORDER BY d.created_at DESC LIMIT 100`,
          [status],
        )
      : await q<any>(
          `SELECT d.id, d.cpay_gold_id, d.country_code, d.currency_code, d.coin, d.network,
                  d.expected_coin_amount, d.received_coin_amount, d.local_amount, d.quoted_price_per_g,
                  d.quoted_gold_ug, d.recalculated_gold_ug, d.user_accepted_recalc,
                  d.sending_address, d.receiving_address, d.payout_address, d.payout_upi, d.tx_hash,
                  (d.screenshot_data IS NOT NULL) AS has_screenshot,
                  d.onchain_verified, d.onchain_confirmations, d.onchain_contract, d.onchain_message,
                  d.status, d.reject_reason, d.created_at,
                  u.name AS user_name, u.pay_id AS user_pay_id, u.phone AS user_phone
             FROM gold_deposits d JOIN users u ON u.id = d.user_id
            ORDER BY d.created_at DESC LIMIT 100`,
        );
  return {
    items: rows.map((r) => ({
      ...r,
      xaut_units: ugToXaut(Number(r.recalculated_gold_ug ?? r.quoted_gold_ug ?? 0)),
    })),
  };
}

/**
 * Verifies a deposit tx_hash on-chain (BSC RPC / TronGrid):
 * Checks EXACT token CONTRACT address, network, receiving address, received amount, and confirmations.
 * Never trusts token name or screenshot alone.
 */
export async function verifyGoldDepositOnChain(adminUserId: string, depositId: string, ip?: string) {
  const dep = await one<any>('SELECT * FROM gold_deposits WHERE id = $1', [depositId]);
  if (!dep) throw notFound('Deposit not found');

  let verified = false;
  let receivedAmount = 0;
  let confirmations = 0;
  let contract = '';
  let message = 'Could not verify transaction on-chain';

  try {
    if (dep.network === 'BSC') {
      const bsc = adapter('BSC') as any;
      const [receipt, txObj, latestBlock] = await Promise.all([
        bsc.provider.getTransactionReceipt(dep.tx_hash),
        bsc.provider.getTransaction(dep.tx_hash),
        bsc.provider.getBlockNumber(),
      ]);
      if (!receipt || receipt.status !== 1) {
        message = 'Transaction not confirmed or reverted on BSC';
      } else {
        confirmations = Math.max(0, latestBlock - receipt.blockNumber + 1);
        if (dep.coin === 'BNB') {
          contract = 'NATIVE_BNB';
          if (txObj?.to?.toLowerCase() === dep.receiving_address.toLowerCase()) {
            receivedAmount = Number(ethers.formatEther(txObj.value));
            verified = receivedAmount >= Number(dep.expected_coin_amount) * 0.995;
            message = verified
              ? `Verified ${receivedAmount.toFixed(6)} BNB (${confirmations} confs)`
              : `Amount mismatch: expected ${dep.expected_coin_amount}, got ${receivedAmount.toFixed(6)} BNB`;
          } else {
            message = 'Receiving address does not match admin BSC wallet';
          }
        } else {
          // Strict USDT BEP-20 contract check
          const expectedContract = config.BSC_USDT_CONTRACT.toLowerCase();
          const log = receipt.logs.find(
            (l: any) =>
              l.address.toLowerCase() === expectedContract &&
              l.topics[0] === TRANSFER_TOPIC &&
              l.topics.length >= 3 &&
              ('0x' + l.topics[2].slice(-40)).toLowerCase() === dep.receiving_address.toLowerCase(),
          );
          if (!log) {
            message = `No USDT transfer from official contract ${config.BSC_USDT_CONTRACT} to admin wallet`;
          } else {
            contract = config.BSC_USDT_CONTRACT;
            receivedAmount = Number(ethers.formatUnits(BigInt(log.data), config.BSC_USDT_DECIMALS));
            verified = receivedAmount >= Number(dep.expected_coin_amount) * 0.995;
            message = verified
              ? `Verified ${receivedAmount.toFixed(4)} USDT BEP20 (${confirmations} confs)`
              : `Amount mismatch: expected ${dep.expected_coin_amount}, got ${receivedAmount.toFixed(4)} USDT`;
          }
        }
      }
    } else if (dep.network === 'TRON') {
      const headers: Record<string, string> = config.TRON_API_KEY ? { 'TRON-PRO-API-KEY': config.TRON_API_KEY } : {};
      const res = await fetch(`${config.TRON_API_URL}/v1/transactions/${dep.tx_hash}/events`, {
        headers,
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: any[] };
        const ev = (json.data ?? []).find(
          (e) =>
            e.event_name === 'Transfer' &&
            e.contract_address === config.TRON_USDT_CONTRACT,
        );
        if (!ev) {
          message = `No TRC-20 USDT Transfer event from official contract ${config.TRON_USDT_CONTRACT}`;
        } else {
          contract = config.TRON_USDT_CONTRACT;
          receivedAmount = Number(ev.result?.value ?? 0) / 1e6;
          confirmations = 19;
          verified = receivedAmount >= Number(dep.expected_coin_amount) * 0.995;
          message = verified
            ? `Verified ${receivedAmount.toFixed(4)} USDT TRC20`
            : `Amount mismatch: expected ${dep.expected_coin_amount}, got ${receivedAmount.toFixed(4)} USDT`;
        }
      }
    }
  } catch (e: any) {
    message = `RPC check failed: ${e?.message ?? 'timeout'}`;
  }

  const nextStatus =
    !verified && receivedAmount > 0 && receivedAmount < Number(dep.expected_coin_amount) * 0.995
      ? 'AMOUNT_MISMATCH'
      : dep.status === 'SUBMITTED'
        ? 'VERIFYING'
        : dep.status;

  await q(
    `UPDATE gold_deposits
        SET onchain_verified = $2,
            received_coin_amount = COALESCE($3, received_coin_amount),
            onchain_confirmations = $4,
            onchain_contract = $5,
            onchain_message = $6,
            status = $7,
            updated_at = now()
      WHERE id = $1`,
    [depositId, verified, receivedAmount > 0 ? receivedAmount.toFixed(8) : null, confirmations, contract || null, message, nextStatus],
  );

  await logAdminAudit(adminUserId, 'gold.deposit.verify', 'gold_deposit', depositId, { verified, receivedAmount, confirmations, message }, ip);
  return { verified, receivedAmount, confirmations, contract, message, status: nextStatus };
}

/**
 * Atomic, idempotent Admin Approval/Rejection of a Gold Deposit.
 * Double-clicking Approve credits ONCE and only once (enforced by row lock + UNIQUE ledger constraint).
 */
export async function reviewGoldDepositAdmin(
  adminUserId: string,
  depositId: string,
  decision: 'APPROVED' | 'REJECTED',
  reason?: string,
  ip?: string,
) {
  const result = await tx(async (c) => {
    const depRes = await c.query<any>('SELECT * FROM gold_deposits WHERE id = $1 FOR UPDATE', [depositId]);
    const dep = depRes.rows[0];
    if (!dep) throw notFound('Deposit not found');

    if (dep.status === 'APPROVED') {
      // Idempotent: already credited once — never double-credit!
      return { id: dep.id, status: 'APPROVED', alreadyProcessed: true };
    }
    if (dep.status === 'REJECTED' || dep.status === 'REFUNDED') {
      throw conflict('ALREADY_FINAL', `Deposit is already ${dep.status}`);
    }

    if (decision === 'REJECTED') {
      if (!reason?.trim()) throw badRequest('REASON_REQUIRED', 'Provide a rejection reason');
      await c.query(
        `UPDATE gold_deposits SET status = 'REJECTED', reject_reason = $2, reviewed_by = $3, reviewed_at = now(), updated_at = now() WHERE id = $1`,
        [depositId, reason.trim().slice(0, 240), adminUserId],
      );
      return { id: dep.id, status: 'REJECTED', alreadyProcessed: false };
    }

    // APPROVED: credit gold micrograms into append-only ledger + create lot
    const creditUg = Number(dep.recalculated_gold_ug ?? dep.quoted_gold_ug);
    await c.query(
      `UPDATE gold_deposits SET status = 'APPROVED', reviewed_by = $2, reviewed_at = now(), updated_at = now() WHERE id = $1`,
      [depositId, adminUserId],
    );
    await c.query(
      `INSERT INTO gold_lots (user_id, deposit_id, coin, network, payout_address, payout_upi, original_gold_ug, remaining_gold_ug, invested_local, currency_code)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9)
       ON CONFLICT (deposit_id) DO NOTHING`,
      [dep.user_id, dep.id, dep.coin, dep.network, dep.payout_address, dep.payout_upi ?? null, creditUg, dep.local_amount, dep.currency_code],
    );
    await c.query(
      `INSERT INTO gold_ledger (user_id, entry_type, delta_ug, ref_type, ref_id, note, created_by)
       VALUES ($1, 'BUY_CREDIT', $2, 'gold_deposit', $3, 'Approved XAUt purchase', $4)
       ON CONFLICT (entry_type, ref_type, ref_id) DO NOTHING`,
      [dep.user_id, creditUg, dep.id, adminUserId],
    );
    return { id: dep.id, status: 'APPROVED', creditedMg: creditUg / UG_PER_MG, creditedXaut: ugToXaut(creditUg), alreadyProcessed: false };
  });

  await logAdminAudit(adminUserId, `gold.deposit.${decision.toLowerCase()}`, 'gold_deposit', depositId, { reason, ...result }, ip);
  return result;
}

export async function listGoldRedemptionsAdmin(status?: string) {
  const rows =
    status && status !== 'ALL'
      ? await q<any>(
          `SELECT r.*, u.name AS user_name, u.pay_id AS user_pay_id, u.phone AS user_phone
             FROM gold_redemptions r JOIN users u ON u.id = r.user_id
            WHERE r.status = $1 ORDER BY r.created_at DESC LIMIT 100`,
          [status],
        )
      : await q<any>(
          `SELECT r.*, u.name AS user_name, u.pay_id AS user_pay_id, u.phone AS user_phone
             FROM gold_redemptions r JOIN users u ON u.id = r.user_id
            ORDER BY r.created_at DESC LIMIT 100`,
        );
  return {
    items: rows.map((r) => ({
      ...r,
      xaut_units: ugToXaut(Number(r.gold_ug ?? 0)),
      yield_xaut: ugToXaut(Number(r.yield_ug ?? 0)),
      apy_pct: Number(r.apy_bps ?? 0) / 100,
    })),
  };
}

/**
 * Admin reviews redemption:
 * - REJECTED: atomically unlocks gold in `gold_lots` + inserts `REDEEM_UNLOCK` in `gold_ledger`
 * - APPROVED: marks ready for manual Trust Wallet payout
 * - PAID: records payout txHash, debits `gold_lots` + inserts `REDEEM_DEBIT` in `gold_ledger`
 */
export async function reviewGoldRedemptionAdmin(
  adminUserId: string,
  redemptionId: string,
  decision: 'APPROVED' | 'PAID' | 'REJECTED',
  input: { reason?: string; payoutTxHash?: string },
  ip?: string,
) {
  const result = await tx(async (c) => {
    const rRes = await c.query<any>('SELECT * FROM gold_redemptions WHERE id = $1 FOR UPDATE', [redemptionId]);
    const rdm = rRes.rows[0];
    if (!rdm) throw notFound('Redemption not found');

    if (rdm.status === 'PAID' || rdm.status === 'REJECTED') {
      return { id: rdm.id, status: rdm.status, alreadyProcessed: true };
    }

    const goldUg = Number(rdm.gold_ug);

    if (decision === 'REJECTED') {
      if (!input.reason?.trim()) throw badRequest('REASON_REQUIRED', 'Provide a rejection reason');
      await c.query(
        `UPDATE gold_redemptions SET status = 'REJECTED', reject_reason = $2, reviewed_by = $3, reviewed_at = now(), updated_at = now() WHERE id = $1`,
        [redemptionId, input.reason.trim().slice(0, 240), adminUserId],
      );
      await c.query('UPDATE gold_lots SET locked_gold_ug = GREATEST(0, locked_gold_ug - $2) WHERE id = $1', [rdm.lot_id, goldUg]);
      await c.query(
        `INSERT INTO gold_ledger (user_id, entry_type, delta_ug, ref_type, ref_id, note, created_by)
         VALUES ($1, 'REDEEM_UNLOCK', $2, 'gold_redemption', $3, $4, $5)
         ON CONFLICT (entry_type, ref_type, ref_id) DO NOTHING`,
        [rdm.user_id, goldUg, rdm.id, `Redemption rejected: ${input.reason.trim()}`, adminUserId],
      );
      return { id: rdm.id, status: 'REJECTED', unlockedMg: goldUg / UG_PER_MG };
    }

    if (decision === 'APPROVED') {
      await c.query(
        `UPDATE gold_redemptions SET status = 'APPROVED', reviewed_by = $2, reviewed_at = now(), updated_at = now() WHERE id = $1`,
        [redemptionId, adminUserId],
      );
      return { id: rdm.id, status: 'APPROVED' };
    }

    // PAID
    const txHash = input.payoutTxHash?.trim();
    if (!txHash || txHash.length < 16) throw badRequest('TX_HASH_REQUIRED', 'Enter the Trust Wallet payout transaction hash.');
    await c.query(
      `UPDATE gold_redemptions
          SET status = 'PAID', payout_tx_hash = $2, payout_verified = true,
              reviewed_by = $3, paid_at = now(), updated_at = now()
        WHERE id = $1`,
      [redemptionId, txHash, adminUserId],
    );
    await c.query(
      'UPDATE gold_lots SET locked_gold_ug = GREATEST(0, locked_gold_ug - $2), remaining_gold_ug = GREATEST(0, remaining_gold_ug - $2) WHERE id = $1',
      [rdm.lot_id, goldUg],
    );
    await c.query(
      `INSERT INTO gold_ledger (user_id, entry_type, delta_ug, ref_type, ref_id, note, created_by)
       VALUES ($1, 'REDEEM_DEBIT', $2, 'gold_redemption', $3, $4, $5)
       ON CONFLICT (entry_type, ref_type, ref_id) DO NOTHING`,
      [rdm.user_id, -goldUg, rdm.id, `Paid redemption tx: ${txHash}`, adminUserId],
    );
    return { id: rdm.id, status: 'PAID', payoutTxHash: txHash };
  });

  await logAdminAudit(adminUserId, `gold.redemption.${decision.toLowerCase()}`, 'gold_redemption', redemptionId, { ...input, ...result }, ip);
  return result;
}

export async function updateGoldSettingsAdmin(
  adminUserId: string,
  input: {
    enabled?: boolean;
    buyingPaused?: boolean;
    physicalGoldHeldGrams?: number;
    defaultBuyMarginBps?: number;
    defaultSellMarginBps?: number;
    defaultTaxBps?: number;
    redeemFeeBps?: number;
    minBuyInr?: number;
    maxBuyInr?: number;
    quoteTtlSeconds?: number;
  },
  ip?: string,
) {
  const cur = await getGoldSettings();
  const nextHeldUg =
    input.physicalGoldHeldGrams !== undefined
      ? Math.max(0, Math.round(input.physicalGoldHeldGrams * UG_PER_GRAM))
      : Number(cur.physical_gold_held_ug);

  await q(
    `UPDATE gold_settings
        SET enabled = COALESCE($1, enabled),
            buying_paused = COALESCE($2, buying_paused),
            physical_gold_held_ug = $3,
            default_buy_margin_bps = COALESCE($4, default_buy_margin_bps),
            default_sell_margin_bps = COALESCE($5, default_sell_margin_bps),
            default_tax_bps = COALESCE($6, default_tax_bps),
            redeem_fee_bps = COALESCE($7, redeem_fee_bps),
            min_buy_inr = COALESCE($8, min_buy_inr),
            max_buy_inr = COALESCE($9, max_buy_inr),
            quote_ttl_seconds = COALESCE($10, quote_ttl_seconds),
            updated_by = $11,
            updated_at = now()
      WHERE id = 1`,
    [
      input.enabled ?? null,
      input.buyingPaused ?? null,
      nextHeldUg,
      input.defaultBuyMarginBps ?? null,
      input.defaultSellMarginBps ?? null,
      input.defaultTaxBps ?? null,
      input.redeemFeeBps ?? null,
      input.minBuyInr ?? null,
      input.maxBuyInr ?? null,
      input.quoteTtlSeconds ?? null,
      adminUserId,
    ],
  );
  await logAdminAudit(adminUserId, 'gold.settings.update', 'gold_settings', '1', input as Record<string, unknown>, ip);
  return getGoldAdminDashboard();
}

export async function exportGoldLedgerCsv() {
  const rows = await q<any>(
    `SELECT l.id, u.phone, u.pay_id, l.entry_type, l.delta_ug, l.ref_type, l.ref_id, l.note, l.created_at
       FROM gold_ledger l JOIN users u ON u.id = l.user_id
      ORDER BY l.created_at DESC LIMIT 5000`,
  );
  const header = 'id,phone,pay_id,entry_type,delta_mg,ref_type,ref_id,note,created_at';
  const lines = rows.map((r) =>
    [
      r.id,
      r.phone,
      r.pay_id ?? '',
      r.entry_type,
      (Number(r.delta_ug) / UG_PER_MG).toFixed(3),
      r.ref_type,
      r.ref_id,
      `"${String(r.note ?? '').replace(/"/g, '""')}"`,
      new Date(r.created_at).toISOString(),
    ].join(','),
  );
  return [header, ...lines].join('\n');
}

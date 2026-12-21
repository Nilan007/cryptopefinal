import { decryptField, encryptField } from '../lib/cryptoBox';
import { one, q } from '../lib/db';
import { badRequest, notFound } from '../lib/errors';

export interface PayoutMethod {
  id: string;
  countryCode: string;
  currencyCode: string;
  methodType: string;
  accountHolder: string;
  upiId: string | null;
  upiQrData: string | null;
  bankName: string | null;
  accountNumber: string | null;
  routingCode: string | null;
  isDefault: boolean;
  createdAt: string;
}

function view(r: any): PayoutMethod {
  return {
    id: r.id,
    countryCode: r.country_code,
    currencyCode: r.currency_code,
    methodType: r.method_type,
    accountHolder: r.account_holder,
    upiId: decryptField(r.upi_id),
    upiQrData: decryptField(r.upi_qr_data),
    bankName: r.bank_name,
    accountNumber: decryptField(r.account_number),
    routingCode: decryptField(r.routing_code),
    isDefault: Boolean(r.is_default),
    createdAt: r.created_at,
  };
}

export async function listPayoutMethods(userId: string): Promise<PayoutMethod[]> {
  const rows = await q('SELECT * FROM payout_methods WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC', [userId]);
  return rows.map(view);
}

export const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export async function addPayoutMethod(
  userId: string,
  input: {
    countryCode: string;
    currencyCode: string;
    methodType: string;
    accountHolder: string;
    upiId?: string;
    upiQrData?: string;
    bankName?: string;
    accountNumber?: string;
    routingCode?: string;
    isDefault?: boolean;
  },
): Promise<PayoutMethod> {
  const holder = input.accountHolder.trim();
  if (holder.length < 2) throw badRequest('INVALID_HOLDER', 'Enter account holder name');

  if (input.methodType === 'UPI' && !input.upiId?.trim() && !input.upiQrData?.trim()) {
    throw badRequest('INVALID_UPI', 'Enter a UPI ID or scan a UPI QR code');
  }
  if (input.methodType === 'UPI' && input.upiId?.trim() && !UPI_ID_REGEX.test(input.upiId.trim())) {
    throw badRequest('INVALID_UPI_FORMAT', 'Enter a valid UPI ID (e.g. name@okaxis or mobile@ybl)');
  }
  if (input.methodType !== 'UPI' && !input.accountNumber?.trim() && !input.routingCode?.trim()) {
    throw badRequest('INVALID_BANK', 'Enter your bank account / IBAN details');
  }

  if (input.isDefault) {
    await q('UPDATE payout_methods SET is_default = false WHERE user_id = $1', [userId]);
  }

  const row = await one(
    `INSERT INTO payout_methods (
      user_id, country_code, currency_code, method_type, account_holder,
      upi_id, upi_qr_data, bank_name, account_number, routing_code, is_default
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [
      userId,
      input.countryCode.toUpperCase().slice(0, 4),
      input.currencyCode.toUpperCase().slice(0, 5),
      input.methodType.toUpperCase().slice(0, 12),
      holder.slice(0, 80),
      encryptField(input.upiId?.trim().slice(0, 80)),
      encryptField(input.upiQrData?.trim().slice(0, 300)),
      input.bankName?.trim().slice(0, 80) || null,
      encryptField(input.accountNumber?.trim().slice(0, 60)),
      encryptField(input.routingCode?.trim().slice(0, 60)),
      Boolean(input.isDefault),
    ],
  );
  return view(row);
}

export async function deletePayoutMethod(userId: string, id: string): Promise<void> {
  const row = await one('DELETE FROM payout_methods WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);
  if (!row) throw notFound('Payout method not found');
}

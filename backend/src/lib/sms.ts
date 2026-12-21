import { config } from '../config';
import { badRequest } from './errors';
import { logger } from './logger';

function twilioAuthHeader(): string {
  return 'Basic ' + Buffer.from(`${config.TWILIO_ACCOUNT_SID}:${config.TWILIO_AUTH_TOKEN}`).toString('base64');
}

export function isTwilioVerifyEnabled(): boolean {
  return Boolean(
    config.SMS_PROVIDER === 'twilio' &&
      config.TWILIO_ACCOUNT_SID &&
      config.TWILIO_AUTH_TOKEN &&
      config.TWILIO_VERIFY_SERVICE_SID,
  );
}

/** Sends a real SMS OTP via Twilio Verify (no Twilio phone number needed). */
export async function sendTwilioVerifyOtp(phone: string): Promise<void> {
  const res = await fetch(`https://verify.twilio.com/v2/Services/${config.TWILIO_VERIFY_SERVICE_SID}/Verifications`, {
    method: 'POST',
    headers: {
      Authorization: twilioAuthHeader(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: phone, Channel: 'sms' }),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({} as any));
    logger.error({ status: res.status, errBody, phone }, 'Twilio Verify send failed');
    throw badRequest('SMS_FAILED', errBody?.message ?? `Could not send SMS OTP (${res.status})`);
  }
}

/** Verifies a 6-digit OTP code via Twilio Verify. */
export async function checkTwilioVerifyOtp(phone: string, code: string): Promise<boolean> {
  const res = await fetch(`https://verify.twilio.com/v2/Services/${config.TWILIO_VERIFY_SERVICE_SID}/VerificationCheck`, {
    method: 'POST',
    headers: {
      Authorization: twilioAuthHeader(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: phone, Code: code }),
  });
  if (!res.ok) return false;
  const data = (await res.json().catch(() => ({}))) as { status?: string };
  return data.status === 'approved';
}

/** Send an OTP SMS (console / msg91 / twilio programmable SMS). */
export async function sendOtpSms(phone: string, otp: string): Promise<void> {
  switch (config.SMS_PROVIDER) {
    case 'console':
      logger.warn({ phone }, `[DEV SMS] OTP for ${phone}: ${otp}`);
      return;

    case 'msg91': {
      const res = await fetch('https://control.msg91.com/api/v5/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authkey: config.MSG91_AUTH_KEY ?? '' },
        body: JSON.stringify({
          template_id: config.MSG91_TEMPLATE_ID,
          mobile: phone.replace('+', ''),
          otp,
        }),
      });
      if (!res.ok) throw new Error(`MSG91 error ${res.status}`);
      return;
    }

    case 'twilio': {
      if (isTwilioVerifyEnabled()) {
        await sendTwilioVerifyOtp(phone);
        return;
      }
      const body = new URLSearchParams({
        To: phone,
        From: config.TWILIO_FROM ?? '',
        Body: `Your CryptoPe verification code is ${otp}. Do not share it with anyone.`,
      });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.TWILIO_ACCOUNT_SID}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: twilioAuthHeader(), 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      if (!res.ok) throw new Error(`Twilio error ${res.status}`);
      return;
    }
  }
}

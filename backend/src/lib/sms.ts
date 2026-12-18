import { config } from '../config';
import { logger } from './logger';

/** Send an OTP SMS. Plug in your provider here (MSG91 is common in India; DLT template registration required). */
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
      const auth = Buffer.from(`${config.TWILIO_ACCOUNT_SID}:${config.TWILIO_AUTH_TOKEN}`).toString('base64');
      const body = new URLSearchParams({
        To: phone,
        From: config.TWILIO_FROM ?? '',
        Body: `Your CryptoPay code is ${otp}. Do not share it with anyone.`,
      });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.TWILIO_ACCOUNT_SID}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      if (!res.ok) throw new Error(`Twilio error ${res.status}`);
      return;
    }
  }
}

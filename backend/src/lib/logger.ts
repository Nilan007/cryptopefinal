import pino from 'pino';
import { config } from '../config';

function hasPretty() {
  try {
    require.resolve('pino-pretty');
    return true;
  } catch {
    return false;
  }
}

export const logger = pino({
  level: config.NODE_ENV === 'production' ? 'info' : 'debug',
  redact: ['req.headers.authorization', '*.pin', '*.otp', '*.code', '*.refreshToken', '*.privateKey'],
  transport: config.NODE_ENV === 'development' && hasPretty() ? { target: 'pino-pretty', options: { colorize: true } } : undefined,
});

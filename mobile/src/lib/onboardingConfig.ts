/**
 * Single source of truth for country -> dial code -> phone validation -> default currency ->
 * valid government ID types -> ID validation regex & auto-formatter.
 * Add new countries here without changing any onboarding screen code.
 */

export type GovIdKey =
  | 'AADHAAR'
  | 'PAN'
  | 'IN_PASSPORT'
  | 'VOTER_ID'
  | 'IN_DL'
  | 'SSN'
  | 'EMIRATES_ID'
  | 'PASSPORT'
  | 'DRIVERS_LICENSE'
  | 'STATE_ID'
  | 'UK_NIN'
  | 'NATIONAL_ID';

export interface GovIdRule {
  key: GovIdKey;
  label: string;
  placeholder: string;
  helper: string;
  keyboard: 'default' | 'number-pad';
  maxLength: number;
  format: (raw: string) => string;
  validate: (formatted: string) => string | null;
}

export interface OnboardingCountry {
  iso: string;
  name: string;
  flag: string;
  dialCode: string;
  phoneMin: number;
  phoneMax: number;
  phonePlaceholder: string;
  defaultCurrency: string;
  idTypes: GovIdKey[];
}

export interface CurrencyOption {
  code: string;
  symbol: string;
  name: string;
  flag: string;
}

export const GOV_ID_RULES: Record<GovIdKey, GovIdRule> = {
  AADHAAR: {
    key: 'AADHAAR',
    label: 'Aadhaar',
    placeholder: '2345 6789 0123',
    helper: '12 digits, cannot start with 0 or 1',
    keyboard: 'number-pad',
    maxLength: 14,
    format: (raw) => {
      const d = raw.replace(/\D/g, '').slice(0, 12);
      return d.replace(/(\d{4})(?=\d)/g, '$1 ');
    },
    validate: (val) => {
      const d = val.replace(/\D/g, '');
      if (!/^[2-9]\d{11}$/.test(d)) return 'Enter a valid 12-digit Aadhaar (cannot start with 0 or 1)';
      return null;
    },
  },
  PAN: {
    key: 'PAN',
    label: 'PAN',
    placeholder: 'ABCDE1234F',
    helper: '10 characters, e.g. ABCDE1234F',
    keyboard: 'default',
    maxLength: 10,
    format: (raw) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10),
    validate: (val) => (/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(val.trim().toUpperCase()) ? null : 'Format must be 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F)'),
  },
  IN_PASSPORT: {
    key: 'IN_PASSPORT',
    label: 'Passport',
    placeholder: 'A1234567',
    helper: '1 letter followed by 7 digits',
    keyboard: 'default',
    maxLength: 8,
    format: (raw) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8),
    validate: (val) => (/^[A-Z][0-9]{7}$/.test(val.trim().toUpperCase()) ? null : 'Enter a valid Indian Passport number (e.g. A1234567)'),
  },
  VOTER_ID: {
    key: 'VOTER_ID',
    label: 'Voter ID',
    placeholder: 'ABC1234567',
    helper: '3 letters followed by 7 digits',
    keyboard: 'default',
    maxLength: 10,
    format: (raw) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10),
    validate: (val) => (/^[A-Z]{3}[0-9]{7}$/.test(val.trim().toUpperCase()) ? null : 'Enter a valid Voter ID (3 letters + 7 digits)'),
  },
  IN_DL: {
    key: 'IN_DL',
    label: 'Driving Licence',
    placeholder: 'TN0120200012345',
    helper: '15–16 letters and digits',
    keyboard: 'default',
    maxLength: 16,
    format: (raw) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16),
    validate: (val) => (/^[A-Z0-9]{15,16}$/.test(val.trim().toUpperCase()) ? null : 'Enter a valid 15–16 character Driving Licence number'),
  },
  SSN: {
    key: 'SSN',
    label: 'SSN',
    placeholder: '123-45-6789',
    helper: 'Format: ###-##-####',
    keyboard: 'number-pad',
    maxLength: 11,
    format: (raw) => {
      const d = raw.replace(/\D/g, '').slice(0, 9);
      if (d.length <= 3) return d;
      if (d.length <= 5) return `${d.slice(0, 3)}-${d.slice(3)}`;
      return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`;
    },
    validate: (val) => (/^\d{3}-\d{2}-\d{4}$/.test(val.trim()) ? null : 'Enter a valid SSN (###-##-####)'),
  },
  EMIRATES_ID: {
    key: 'EMIRATES_ID',
    label: 'Emirates ID',
    placeholder: '784-1990-1234567-1',
    helper: 'Format: 784-XXXX-XXXXXXX-X',
    keyboard: 'number-pad',
    maxLength: 18,
    format: (raw) => {
      const d = raw.replace(/\D/g, '').slice(0, 15);
      if (d.length <= 3) return d;
      if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
      if (d.length <= 14) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
      return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7, 14)}-${d.slice(14)}`;
    },
    validate: (val) => (/^784-\d{4}-\d{7}-\d$/.test(val.trim()) ? null : 'Enter a valid Emirates ID (784-XXXX-XXXXXXX-X)'),
  },
  PASSPORT: {
    key: 'PASSPORT',
    label: 'Passport',
    placeholder: 'PA1234567',
    helper: '5–20 letters and numbers',
    keyboard: 'default',
    maxLength: 20,
    format: (raw) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20),
    validate: (val) => (/^[A-Z0-9]{5,20}$/.test(val.trim().toUpperCase()) ? null : 'Enter 5–20 letters or numbers'),
  },
  DRIVERS_LICENSE: {
    key: 'DRIVERS_LICENSE',
    label: "Driver's License",
    placeholder: 'D12345678',
    helper: '5–20 letters and numbers',
    keyboard: 'default',
    maxLength: 20,
    format: (raw) => raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20),
    validate: (val) => (/^[A-Z0-9]{5,20}$/.test(val.replace(/-/g, '').trim().toUpperCase()) ? null : 'Enter 5–20 letters or numbers'),
  },
  STATE_ID: {
    key: 'STATE_ID',
    label: 'State ID',
    placeholder: 'S12345678',
    helper: '5–20 letters and numbers',
    keyboard: 'default',
    maxLength: 20,
    format: (raw) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20),
    validate: (val) => (/^[A-Z0-9]{5,20}$/.test(val.trim().toUpperCase()) ? null : 'Enter 5–20 letters or numbers'),
  },
  UK_NIN: {
    key: 'UK_NIN',
    label: 'National Insurance Number',
    placeholder: 'QQ123456C',
    helper: '5–20 letters and numbers',
    keyboard: 'default',
    maxLength: 20,
    format: (raw) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20),
    validate: (val) => (/^[A-Z0-9]{5,20}$/.test(val.trim().toUpperCase()) ? null : 'Enter a valid National Insurance Number'),
  },
  NATIONAL_ID: {
    key: 'NATIONAL_ID',
    label: 'National ID',
    placeholder: 'ID12345678',
    helper: '5–20 letters and numbers',
    keyboard: 'default',
    maxLength: 20,
    format: (raw) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20),
    validate: (val) => (/^[A-Z0-9]{5,20}$/.test(val.trim().toUpperCase()) ? null : 'Enter 5–20 letters or numbers'),
  },
};

export const ONBOARDING_COUNTRIES: OnboardingCountry[] = [
  { iso: 'IN', name: 'India', flag: '🇮🇳', dialCode: '+91', phoneMin: 10, phoneMax: 10, phonePlaceholder: '98765 43210', defaultCurrency: 'INR', idTypes: ['AADHAAR', 'PAN', 'IN_PASSPORT', 'VOTER_ID', 'IN_DL'] },
  { iso: 'US', name: 'United States', flag: '🇺🇸', dialCode: '+1', phoneMin: 10, phoneMax: 10, phonePlaceholder: '415 555 0198', defaultCurrency: 'USD', idTypes: ['PASSPORT', 'DRIVERS_LICENSE', 'STATE_ID', 'SSN'] },
  { iso: 'GB', name: 'United Kingdom', flag: '🇬🇧', dialCode: '+44', phoneMin: 10, phoneMax: 10, phonePlaceholder: '7700 900077', defaultCurrency: 'GBP', idTypes: ['PASSPORT', 'DRIVERS_LICENSE', 'UK_NIN'] },
  { iso: 'AE', name: 'United Arab Emirates', flag: '🇦🇪', dialCode: '+971', phoneMin: 9, phoneMax: 9, phonePlaceholder: '50 123 4567', defaultCurrency: 'AED', idTypes: ['EMIRATES_ID', 'PASSPORT'] },
  { iso: 'SG', name: 'Singapore', flag: '🇸🇬', dialCode: '+65', phoneMin: 8, phoneMax: 8, phonePlaceholder: '9123 4567', defaultCurrency: 'SGD', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'DE', name: 'Germany', flag: '🇩🇪', dialCode: '+49', phoneMin: 10, phoneMax: 11, phonePlaceholder: '151 23456789', defaultCurrency: 'EUR', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'FR', name: 'France', flag: '🇫🇷', dialCode: '+33', phoneMin: 9, phoneMax: 9, phonePlaceholder: '6 12 34 56 78', defaultCurrency: 'EUR', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'CA', name: 'Canada', flag: '🇨🇦', dialCode: '+1', phoneMin: 10, phoneMax: 10, phonePlaceholder: '416 555 0199', defaultCurrency: 'CAD', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'AU', name: 'Australia', flag: '🇦🇺', dialCode: '+61', phoneMin: 9, phoneMax: 9, phonePlaceholder: '412 345 678', defaultCurrency: 'AUD', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'SA', name: 'Saudi Arabia', flag: '🇸🇦', dialCode: '+966', phoneMin: 9, phoneMax: 9, phonePlaceholder: '50 123 4567', defaultCurrency: 'SAR', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'QA', name: 'Qatar', flag: '🇶🇦', dialCode: '+974', phoneMin: 8, phoneMax: 8, phonePlaceholder: '5512 3456', defaultCurrency: 'QAR', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'JP', name: 'Japan', flag: '🇯🇵', dialCode: '+81', phoneMin: 10, phoneMax: 10, phonePlaceholder: '90 1234 5678', defaultCurrency: 'JPY', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'MY', name: 'Malaysia', flag: '🇲🇾', dialCode: '+60', phoneMin: 9, phoneMax: 10, phonePlaceholder: '12 345 6789', defaultCurrency: 'MYR', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'TH', name: 'Thailand', flag: '🇹🇭', dialCode: '+66', phoneMin: 9, phoneMax: 9, phonePlaceholder: '81 234 5678', defaultCurrency: 'THB', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'PH', name: 'Philippines', flag: '🇵🇭', dialCode: '+63', phoneMin: 10, phoneMax: 10, phonePlaceholder: '917 123 4567', defaultCurrency: 'PHP', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'ID', name: 'Indonesia', flag: '🇮🇩', dialCode: '+62', phoneMin: 9, phoneMax: 12, phonePlaceholder: '812 3456 7890', defaultCurrency: 'IDR', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'KR', name: 'South Korea', flag: '🇰🇷', dialCode: '+82', phoneMin: 9, phoneMax: 10, phonePlaceholder: '10 1234 5678', defaultCurrency: 'KRW', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'BR', name: 'Brazil', flag: '🇧🇷', dialCode: '+55', phoneMin: 10, phoneMax: 11, phonePlaceholder: '11 91234 5678', defaultCurrency: 'BRL', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'ZA', name: 'South Africa', flag: '🇿🇦', dialCode: '+27', phoneMin: 9, phoneMax: 9, phonePlaceholder: '82 123 4567', defaultCurrency: 'ZAR', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'CH', name: 'Switzerland', flag: '🇨🇭', dialCode: '+41', phoneMin: 9, phoneMax: 9, phonePlaceholder: '79 123 45 67', defaultCurrency: 'CHF', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'NL', name: 'Netherlands', flag: '🇳🇱', dialCode: '+31', phoneMin: 9, phoneMax: 9, phonePlaceholder: '6 12345678', defaultCurrency: 'EUR', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'ES', name: 'Spain', flag: '🇪🇸', dialCode: '+34', phoneMin: 9, phoneMax: 9, phonePlaceholder: '612 34 56 78', defaultCurrency: 'EUR', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
  { iso: 'IT', name: 'Italy', flag: '🇮🇹', dialCode: '+39', phoneMin: 9, phoneMax: 10, phonePlaceholder: '312 345 6789', defaultCurrency: 'EUR', idTypes: ['PASSPORT', 'NATIONAL_ID'] },
];

export const CURRENCY_OPTIONS: CurrencyOption[] = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', flag: '🇮🇳' },
  { code: 'USD', symbol: '$', name: 'US Dollar', flag: '🇺🇸' },
  { code: 'GBP', symbol: '£', name: 'British Pound', flag: '🇬🇧' },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', flag: '🇦🇪' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', flag: '🇸🇬' },
  { code: 'EUR', symbol: '€', name: 'Euro', flag: '🇪🇺' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', flag: '🇨🇦' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', flag: '🇦🇺' },
  { code: 'SAR', symbol: '﷼', name: 'Saudi Riyal', flag: '🇸🇦' },
  { code: 'QAR', symbol: '﷼', name: 'Qatari Riyal', flag: '🇶🇦' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', flag: '🇯🇵' },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', flag: '🇲🇾' },
  { code: 'THB', symbol: '฿', name: 'Thai Baht', flag: '🇹🇭' },
  { code: 'PHP', symbol: '₱', name: 'Philippine Peso', flag: '🇵🇭' },
  { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah', flag: '🇮🇩' },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won', flag: '🇰🇷' },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian Real', flag: '🇧🇷' },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand', flag: '🇿🇦' },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', flag: '🇨🇭' },
];

export function getOnboardingCountry(iso?: string | null): OnboardingCountry {
  const code = (iso ?? 'IN').toUpperCase();
  return ONBOARDING_COUNTRIES.find((c) => c.iso === code) ?? ONBOARDING_COUNTRIES[0];
}

export function getCurrencyOption(code?: string | null): CurrencyOption {
  const c = (code ?? 'INR').toUpperCase();
  return CURRENCY_OPTIONS.find((x) => x.code === c) ?? CURRENCY_OPTIONS[0];
}

export function validatePhoneForCountry(localDigits: string, country: OnboardingCountry): string | null {
  const d = localDigits.replace(/\D/g, '');
  if (d.length < country.phoneMin || d.length > country.phoneMax) {
    return country.phoneMin === country.phoneMax
      ? `Enter a valid ${country.phoneMin}-digit mobile number for ${country.name}`
      : `Enter ${country.phoneMin}–${country.phoneMax} digits for ${country.name}`;
  }
  if (country.iso === 'IN' && !/^[6-9]\d{9}$/.test(d)) {
    return 'Indian mobile numbers must start with 6, 7, 8, or 9';
  }
  return null;
}

export function maskGovId(val?: string | null): string {
  if (!val) return '—';
  const clean = val.replace(/\s+/g, '');
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export const LOGIN_COUNTRY_KEY = 'cpay_login_country_iso';
export const ONBOARDING_DRAFT_KEY = 'cpay_onboarding_draft_v1';

export interface CountryConfig {
  code: string;
  name: string;
  flag: string;
  dialCode: string;
  phonePlaceholder: string;
  currencyCode: string;
  currencySymbol: string;
  idProofType: string;
  idProofPlaceholder: string;
}

export const COUNTRIES: CountryConfig[] = [
  { code: 'IN', name: 'India', flag: '🇮🇳', dialCode: '+91', phonePlaceholder: '98765 43210', currencyCode: 'INR', currencySymbol: '₹', idProofType: 'Aadhaar / PAN', idProofPlaceholder: 'ABCDE1234F or 12-digit Aadhaar' },
  { code: 'AE', name: 'UAE', flag: '🇦🇪', dialCode: '+971', phonePlaceholder: '50 123 4567', currencyCode: 'AED', currencySymbol: 'د.إ', idProofType: 'Emirates ID', idProofPlaceholder: '784-1990-1234567-1' },
  { code: 'US', name: 'United States', flag: '🇺🇸', dialCode: '+1', phonePlaceholder: '(415) 555-0198', currencyCode: 'USD', currencySymbol: '$', idProofType: 'SSN / Driver License', idProofPlaceholder: 'Last 4 SSN or DL Number' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧', dialCode: '+44', phonePlaceholder: '7700 900077', currencyCode: 'GBP', currencySymbol: '£', idProofType: 'UK Passport / NIN', idProofPlaceholder: 'QQ 12 34 56 C' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪', dialCode: '+49', phonePlaceholder: '151 23456789', currencyCode: 'EUR', currencySymbol: '€', idProofType: 'Personalausweis', idProofPlaceholder: 'L01X00T47' },
  { code: 'FR', name: 'France', flag: '🇫🇷', dialCode: '+33', phonePlaceholder: '6 12 34 56 78', currencyCode: 'EUR', currencySymbol: '€', idProofType: 'Carte Nationale / Passport', idProofPlaceholder: 'ID Number' },
  { code: 'SG', name: 'Singapore', flag: '🇸🇬', dialCode: '+65', phonePlaceholder: '9123 4567', currencyCode: 'SGD', currencySymbol: 'S$', idProofType: 'NRIC / FIN', idProofPlaceholder: 'S1234567A' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺', dialCode: '+61', phonePlaceholder: '412 345 678', currencyCode: 'AUD', currencySymbol: 'A$', idProofType: 'Passport / Driver Licence', idProofPlaceholder: 'PA1234567' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦', dialCode: '+1', phonePlaceholder: '416 555 0199', currencyCode: 'CAD', currencySymbol: 'C$', idProofType: 'SIN / Passport', idProofPlaceholder: 'ID Number' },
  { code: 'SA', name: 'Saudi Arabia', flag: '🇸🇦', dialCode: '+966', phonePlaceholder: '50 123 4567', currencyCode: 'SAR', currencySymbol: '﷼', idProofType: 'National ID / Iqama', idProofPlaceholder: '10-digit ID / Iqama' },
  { code: 'QA', name: 'Qatar', flag: '🇶🇦', dialCode: '+974', phonePlaceholder: '5512 3456', currencyCode: 'QAR', currencySymbol: '﷼', idProofType: 'QID', idProofPlaceholder: '11-digit QID' },
  { code: 'JP', name: 'Japan', flag: '🇯🇵', dialCode: '+81', phonePlaceholder: '90-1234-5678', currencyCode: 'JPY', currencySymbol: '¥', idProofType: 'My Number / Passport', idProofPlaceholder: '12-digit My Number' },
  { code: 'MY', name: 'Malaysia', flag: '🇲🇾', dialCode: '+60', phonePlaceholder: '12-345 6789', currencyCode: 'MYR', currencySymbol: 'RM', idProofType: 'MyKad', idProofPlaceholder: '900101-14-5678' },
  { code: 'TH', name: 'Thailand', flag: '🇹🇭', dialCode: '+66', phonePlaceholder: '81 234 5678', currencyCode: 'THB', currencySymbol: '฿', idProofType: 'Thai National ID', idProofPlaceholder: '13-digit National ID' },
  { code: 'PH', name: 'Philippines', flag: '🇵🇭', dialCode: '+63', phonePlaceholder: '917 123 4567', currencyCode: 'PHP', currencySymbol: '₱', idProofType: 'PhilSys ID / Passport', idProofPlaceholder: 'PSN / Passport No.' },
  { code: 'ID', name: 'Indonesia', flag: '🇮🇩', dialCode: '+62', phonePlaceholder: '812-3456-7890', currencyCode: 'IDR', currencySymbol: 'Rp', idProofType: 'KTP (NIK)', idProofPlaceholder: '16-digit NIK' },
  { code: 'KR', name: 'South Korea', flag: '🇰🇷', dialCode: '+82', phonePlaceholder: '10-1234-5678', currencyCode: 'KRW', currencySymbol: '₩', idProofType: 'Resident ID / Passport', idProofPlaceholder: 'ID Number' },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷', dialCode: '+55', phonePlaceholder: '11 91234-5678', currencyCode: 'BRL', currencySymbol: 'R$', idProofType: 'CPF', idProofPlaceholder: '000.000.000-00' },
  { code: 'ZA', name: 'South Africa', flag: '🇿🇦', dialCode: '+27', phonePlaceholder: '82 123 4567', currencyCode: 'ZAR', currencySymbol: 'R', idProofType: 'SA ID Number', idProofPlaceholder: '13-digit SA ID' },
  { code: 'CH', name: 'Switzerland', flag: '🇨🇭', dialCode: '+41', phonePlaceholder: '79 123 45 67', currencyCode: 'CHF', currencySymbol: 'CHF', idProofType: 'Swiss ID / Passport', idProofPlaceholder: 'ID Number' },
];

export function getCountry(code?: string | null): CountryConfig {
  const c = (code ?? 'IN').toUpperCase();
  return COUNTRIES.find((x) => x.code === c) ?? COUNTRIES[0];
}

export function countryFlag(code?: string | null): string {
  return getCountry(code).flag;
}

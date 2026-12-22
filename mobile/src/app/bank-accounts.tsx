import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button, C, Card, Chip, ErrorText, Field, Screen } from '../components/ui';
import { api, PayoutMethod } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

interface CountrySpec {
  code: string;
  flag: string;
  name: string;
  currency: string;
  supportsUpi?: boolean;
  routingLabel: string;
  routingPlaceholder: string;
  accountLabel: string;
  accountPlaceholder: string;
}

const COUNTRIES: CountrySpec[] = [
  { code: 'IN', flag: '🇮🇳', name: 'India', currency: 'INR', supportsUpi: true, routingLabel: 'IFSC Code', routingPlaceholder: 'HDFC0001234', accountLabel: 'Account Number', accountPlaceholder: '50100123456789' },
  { code: 'AE', flag: '🇦🇪', name: 'UAE', currency: 'AED', routingLabel: 'IBAN / SWIFT', routingPlaceholder: 'AE07 0331 2345 6789 0123 456', accountLabel: 'Account Number', accountPlaceholder: 'Optional if IBAN entered' },
  { code: 'US', flag: '🇺🇸', name: 'USA', currency: 'USD', routingLabel: 'ABA Routing Number', routingPlaceholder: '021000021', accountLabel: 'Checking / Savings Account', accountPlaceholder: '1234567890' },
  { code: 'GB', flag: '🇬🇧', name: 'UK', currency: 'GBP', routingLabel: 'Sort Code', routingPlaceholder: '20-00-00', accountLabel: 'Account Number (8 digits)', accountPlaceholder: '12345678' },
  { code: 'EU', flag: '🇪🇺', name: 'Europe (SEPA)', currency: 'EUR', routingLabel: 'IBAN', routingPlaceholder: 'DE89 3704 0044 0532 0130 00', accountLabel: 'BIC / SWIFT', accountPlaceholder: 'COBADEFFXXX' },
  { code: 'SG', flag: '🇸🇬', name: 'Singapore', currency: 'SGD', routingLabel: 'Bank / SWIFT Code', routingPlaceholder: 'DBSSSGSG', accountLabel: 'Account / PayNow', accountPlaceholder: '123-456789-0' },
  { code: 'AU', flag: '🇦🇺', name: 'Australia', currency: 'AUD', routingLabel: 'BSB Code', routingPlaceholder: '062-000', accountLabel: 'Account Number', accountPlaceholder: '12345678' },
  { code: 'SA', flag: '🇸🇦', name: 'Saudi Arabia', currency: 'SAR', routingLabel: 'IBAN', routingPlaceholder: 'SA03 8000 0000 6080 1016 7519', accountLabel: 'SWIFT Code', accountPlaceholder: 'RJHISARI' },
  { code: 'CA', flag: '🇨🇦', name: 'Canada', currency: 'CAD', routingLabel: 'Transit + Institution No.', routingPlaceholder: '12345-003', accountLabel: 'Account Number', accountPlaceholder: '1234567' },
  { code: 'MY', flag: '🇲🇾', name: 'Malaysia', currency: 'MYR', routingLabel: 'SWIFT / DuitNow', routingPlaceholder: 'MBBEMYKL', accountLabel: 'Account Number', accountPlaceholder: '112233445566' },
];

export default function BankAccounts() {
  const { profile, reloadProfile } = useAuth();
  const { colors, isLight } = useTheme();
  const [items, setItems] = useState<PayoutMethod[]>([]);
  const [country, setCountry] = useState<CountrySpec>(COUNTRIES[0]);
  const [methodType, setMethodType] = useState<'UPI' | 'BANK'>('UPI');
  const [holder, setHolder] = useState('');
  const [upiId, setUpiId] = useState('');
  const [upiQr, setUpiQr] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [routingCode, setRoutingCode] = useState('');
  const [pin, setPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await api.get<{ items: PayoutMethod[] }>('/v1/payout-methods');
    setItems(res.items);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => undefined);
    }, [load]),
  );

  const onSave = async () => {
    setError(null);
    setNotice(null);
    const activeMethod = country.supportsUpi ? methodType : 'BANK';
    if (activeMethod === 'UPI' && upiId.trim() && !UPI_REGEX.test(upiId.trim())) {
      setError('Enter a valid UPI ID (e.g. name@okaxis or mobile@ybl)');
      return;
    }
    if (profile?.hasPin && pin.length !== 6) {
      setError('Enter your 6-digit PIN to confirm UPI / Bank changes.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/v1/payout-methods', {
        countryCode: country.code,
        currencyCode: country.currency,
        methodType: activeMethod,
        accountHolder: holder,
        upiId: activeMethod === 'UPI' ? upiId.trim() : undefined,
        upiQrData: activeMethod === 'UPI' ? upiQr : undefined,
        bankName: activeMethod === 'BANK' ? bankName : undefined,
        accountNumber: activeMethod === 'BANK' ? accountNumber : undefined,
        routingCode: activeMethod === 'BANK' ? routingCode : undefined,
        isDefault: items.length === 0,
        ...(profile?.hasPin ? { pin } : {}),
      });
      setHolder('');
      setUpiId('');
      setUpiQr('');
      setBankName('');
      setAccountNumber('');
      setRoutingCode('');
      setPin('');
      setNotice(`Saved ${country.name} ${activeMethod} account — synced to Profile automatically!`);
      await Promise.all([load(), reloadProfile()]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const onDelete = (item: PayoutMethod) => {
    Alert.alert('Remove payout account?', `${item.accountHolder} (${item.upiId || item.bankName || item.countryCode})`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await api.delete(`/v1/payout-methods/${item.id}`);
          await Promise.all([load(), reloadProfile()]);
        },
      },
    ]);
  };

  const showUpiForm = Boolean(country.supportsUpi && methodType === 'UPI');

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: colors.navy }}>
        <View style={s.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} style={[s.backBtn, isLight && { backgroundColor: 'rgba(255,255,255,0.14)' }]}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontSize: 19, fontWeight: '900' }}>Bank Accounts & UPI</Text>
            <Text style={{ color: '#CBD5E1', fontSize: 11 }}>Country-specific details for receiving swap payouts</Text>
          </View>
        </View>
      </SafeAreaView>

      <Screen>
        {notice ? (
          <Card style={{ backgroundColor: isLight ? '#F0FDF4' : 'rgba(34, 197, 94, 0.14)', borderColor: isLight ? '#BBF7D0' : 'rgba(34, 197, 94, 0.35)' }}>
            <Text style={{ color: colors.success, fontWeight: '700' }}>{notice}</Text>
          </Card>
        ) : null}
        <ErrorText>{error}</ErrorText>

        {/* Saved Accounts */}
        <Text style={[s.section, { color: colors.text }]}>Saved Payout Methods ({items.length})</Text>
        <Card style={{ paddingVertical: 4 }}>
          {items.length === 0 ? <Text style={{ color: colors.muted, padding: 12 }}>No bank account or UPI saved yet</Text> : null}
          {items.map((pm, i) => (
            <View key={pm.id} style={[{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12 }, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
              <View style={[s.iconBox, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name={pm.methodType === 'UPI' ? 'qr-code' : 'business'} size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontWeight: '800', color: colors.text }}>
                  {pm.accountHolder} · {pm.countryCode} ({pm.currencyCode})
                </Text>
                <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>
                  {pm.methodType === 'UPI'
                    ? pm.upiId || 'Saved UPI QR'
                    : `${pm.bankName ?? 'Bank'} · ${pm.accountNumber ?? ''} · ${pm.routingCode ?? ''}`}
                </Text>
              </View>
              <Pressable onPress={() => onDelete(pm)} hitSlop={8}>
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
              </Pressable>
            </View>
          ))}
        </Card>

        {/* Add New Country-Based Account */}
        <Text style={[s.section, { color: colors.text }]}>Add New Bank / UPI Account</Text>
        <Card>
          <Text style={{ fontWeight: '700', color: colors.muted, fontSize: 12, marginBottom: 8 }}>Select Country</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 14 }}>
            {COUNTRIES.map((c) => {
              const active = c.code === country.code;
              return (
                <Pressable
                  key={c.code}
                  onPress={() => {
                    setCountry(c);
                    setMethodType(c.supportsUpi ? 'UPI' : 'BANK');
                  }}
                  style={[
                    s.countryPill,
                    isLight && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' },
                    active && { backgroundColor: colors.primary, borderColor: colors.primary },
                  ]}
                >
                  <Text style={{ fontSize: 15 }}>{c.flag}</Text>
                  <Text style={{ fontWeight: '800', fontSize: 12, color: active ? '#fff' : colors.text, marginLeft: 5 }}>{c.name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {country.supportsUpi ? (
            <View style={{ flexDirection: 'row', marginBottom: 10 }}>
              <Chip label="UPI ID / UPI QR" active={methodType === 'UPI'} onPress={() => setMethodType('UPI')} />
              <Chip label="Bank Account (IFSC)" active={methodType === 'BANK'} onPress={() => setMethodType('BANK')} />
            </View>
          ) : null}

          <Field label="Account Holder Full Name" value={holder} onChangeText={setHolder} placeholder="As per bank records" />

          {showUpiForm ? (
            <>
              <Field label="UPI ID" value={upiId} onChangeText={setUpiId} placeholder="yourname@okaxis / yourname@ybl" autoCapitalize="none" />
              <Field label="UPI QR Payload / Link (optional)" value={upiQr} onChangeText={setUpiQr} placeholder="upi://pay?pa=..." autoCapitalize="none" />
            </>
          ) : (
            <>
              <Field label="Bank Name" value={bankName} onChangeText={setBankName} placeholder={`e.g. ${country.code === 'IN' ? 'HDFC / Axis / SBI' : 'Emirates NBD / Chase / Barclays'}`} />
              <Field label={country.accountLabel} value={accountNumber} onChangeText={setAccountNumber} placeholder={country.accountPlaceholder} autoCapitalize="none" />
              <Field label={country.routingLabel} value={routingCode} onChangeText={setRoutingCode} placeholder={country.routingPlaceholder} autoCapitalize="characters" />
            </>
          )}

          {profile?.hasPin ? (
            <Field
              label="6-digit Security PIN (required to save UPI/Bank)"
              value={pin}
              onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              placeholder="••••••"
            />
          ) : null}

          <Button
            title={`Save ${country.flag} ${country.name} Payout Account`}
            onPress={onSave}
            loading={saving}
            disabled={holder.trim().length < 2 || (Boolean(profile?.hasPin) && pin.length !== 6)}
          />
        </Card>
      </Screen>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14 },
  backBtn: { width: 36, height: 36, borderRadius: 11, backgroundColor: C.navyCard, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  section: { fontSize: 15, fontWeight: '800', color: C.text, marginBottom: 8 },
  iconBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  countryPill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border },
  countryPillActive: { backgroundColor: C.navy, borderColor: C.navy },
});

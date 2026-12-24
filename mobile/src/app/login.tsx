import { useState } from 'react';
import {
  FlatList,
  ImageBackground,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, C, CpLogo, ErrorText, Field, WaveBackground } from '../components/ui';
import { useAuth } from '../lib/auth';
import {
  LOGIN_COUNTRY_KEY,
  ONBOARDING_COUNTRIES,
  OnboardingCountry,
  validatePhoneForCountry,
} from '../lib/onboardingConfig';

const ONBOARD_WALLET = require('../../assets/onboarding-wallet.jpg');
const ONBOARD_COINS = require('../../assets/onboarding-coins.jpg');

export default function Login() {
  const { height: screenH } = useWindowDimensions();
  const { requestOtp, verifyOtp } = useAuth();
  const [stage, setStage] = useState<'slide1' | 'slide2' | 'phone' | 'otp'>('slide1');
  const [country, setCountry] = useState<OnboardingCountry>(ONBOARDING_COUNTRIES[0]); // Default India (+91)
  const [pickerOpen, setPickerOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devHint, setDevHint] = useState<string | null>(null);

  const localDigits = phone.replace(/\D/g, '');
  const fullPhone = `${country.dialCode}${localDigits}`;
  const phoneErr = localDigits.length > 0 ? validatePhoneForCountry(localDigits, country) : null;

  const filteredCountries = ONBOARDING_COUNTRIES.filter((c) => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.dialCode.includes(q) || c.iso.toLowerCase().includes(q);
  });

  const sendOtp = async () => {
    const vErr = validatePhoneForCountry(localDigits, country);
    if (vErr) {
      setError(vErr);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await AsyncStorage.setItem(LOGIN_COUNTRY_KEY, JSON.stringify({ iso: country.iso, dialCode: country.dialCode })).catch(() => undefined);
      const res = await requestOtp(fullPhone);
      setDevHint(res.devOtp ? `Test mode OTP: ${res.devOtp}` : null);
      setStage('otp');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setError(null);
    setBusy(true);
    try {
      const p = await verifyOtp(fullPhone, code);
      if (!p?.onboardingCompleted) {
        router.replace('/onboarding');
      } else if (!p?.hasPin) {
        router.replace('/mpin-lock?mode=setup' as any);
      } else {
        router.replace('/home');
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (stage === 'slide1' || stage === 'slide2') {
    const isSlide1 = stage === 'slide1';
    return (
      <View style={s.full}>
        <ImageBackground
          source={isSlide1 ? ONBOARD_WALLET : ONBOARD_COINS}
          style={s.heroBg}
          resizeMode="cover"
        >
          {/* Top Status + Pagination Dots + Skip */}
          <SafeAreaView edges={['top']} style={s.topOverlay}>
            <View style={s.topBar}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <CpLogo size={28} />
                <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800', letterSpacing: 0.3 }}>CryptoPe</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={s.dotsRow}>
                  <View style={[s.dot, isSlide1 && s.dotActive]} />
                  <View style={[s.dot, !isSlide1 && s.dotActive]} />
                  <View style={s.dot} />
                </View>
                <Pressable onPress={() => setStage('phone')} hitSlop={10}>
                  <Text style={{ color: '#C4B5FD', fontSize: 12, fontWeight: '700' }}>Skip</Text>
                </Pressable>
              </View>
            </View>
          </SafeAreaView>

          {/* Bottom Frosted Violet Glass Card (100% matched to Screenshot 3) */}
          <View style={[s.bottomCardWrap, { minHeight: Math.min(300, Math.max(240, screenH * 0.34)) }]}>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 360 320">
                <Defs>
                  <LinearGradient id="onboardCardGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <Stop offset="0%" stopColor="#3B1D8A" stopOpacity="0.96" />
                    <Stop offset="55%" stopColor="#221052" stopOpacity="0.98" />
                    <Stop offset="100%" stopColor="#130833" stopOpacity="1" />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="360" height="320" fill="url(#onboardCardGrad)" />
              </Svg>
            </View>

            <SafeAreaView edges={['bottom']} style={s.bottomCardInner}>
              <Text style={s.onboardTitle}>
                {isSlide1 ? 'The Best Way To\nManage Your Money' : 'Buy And Sell Crypto'}
              </Text>
              <Text style={s.onboardSub}>
                {isSlide1
                  ? 'See your balance, track activity and manage your finances in one place.'
                  : 'Trade and transfer crypto in seconds with just a few taps.'}
              </Text>
              <Button
                title={isSlide1 ? 'Start' : 'Next'}
                onPress={() => setStage(isSlide1 ? 'slide2' : 'phone')}
                style={{ marginTop: 22 }}
              />
            </SafeAreaView>
          </View>
        </ImageBackground>
      </View>
    );
  }

  return (
    <View style={s.full}>
      <WaveBackground />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={s.authScroll} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 30 }}>
              <Pressable onPress={() => setStage(stage === 'otp' ? 'phone' : 'slide2')} style={s.backBtn} hitSlop={10}>
                <Ionicons name="chevron-back" size={20} color="#E9D5FF" />
              </Pressable>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <CpLogo size={32} />
                <Text style={{ fontSize: 20, fontWeight: '900', color: '#FFFFFF' }}>CryptoPe</Text>
              </View>
              <View style={{ width: 38 }} />
            </View>

            <View style={s.authCard}>
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 340 360">
                  <Defs>
                    <LinearGradient id="authGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <Stop offset="0%" stopColor="#2A165E" stopOpacity="0.92" />
                      <Stop offset="100%" stopColor="#120B26" stopOpacity="0.96" />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="340" height="360" fill="url(#authGrad)" />
                </Svg>
              </View>

              <View style={{ padding: 22 }}>
                {stage === 'phone' ? (
                  <>
                    <Text style={s.authTitle}>Sign in with Mobile</Text>
                    <Text style={s.authSub}>We’ll send a 6-digit verification code via SMS to secure your self-custody account.</Text>
                    <Text style={s.phoneLabel}>Mobile number</Text>
                    <View style={s.phoneRow}>
                      <Pressable onPress={() => setPickerOpen(true)} style={s.dialBtn}>
                        <Text style={{ fontSize: 18 }}>{country.flag}</Text>
                        <Text style={{ color: C.text, fontWeight: '700', fontSize: 15, marginLeft: 6 }}>{country.dialCode}</Text>
                        <Ionicons name="chevron-down" size={14} color={C.muted} style={{ marginLeft: 4 }} />
                      </Pressable>
                      <TextInput
                        value={phone}
                        onChangeText={(t) => {
                          setPhone(t.replace(/[^\d\s-]/g, ''));
                          setError(null);
                        }}
                        keyboardType="phone-pad"
                        placeholder={country.phonePlaceholder}
                        placeholderTextColor={C.muted}
                        maxLength={country.phoneMax + 4}
                        autoFocus
                        style={[s.phoneInput, (error || phoneErr) ? { borderColor: C.danger } : null]}
                      />
                    </View>
                    <ErrorText>{error ?? phoneErr}</ErrorText>
                    <Button
                      title="Send OTP"
                      onPress={sendOtp}
                      loading={busy}
                      disabled={localDigits.length < country.phoneMin || Boolean(phoneErr)}
                      style={{ marginTop: 6 }}
                    />
                  </>
                ) : (
                  <>
                    <Text style={s.authTitle}>Verify OTP</Text>
                    <Text style={s.authSub}>Enter the 6-digit code sent to {country.dialCode} {phone}</Text>
                    {devHint ? <Text style={{ color: C.warning, marginBottom: 12, fontWeight: '700' }}>{devHint}</Text> : null}
                    <Field
                      label="6-digit OTP code"
                      value={code}
                      onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
                      keyboardType="number-pad"
                      placeholder="••••••"
                      maxLength={6}
                      autoFocus
                      style={{ fontSize: 22, letterSpacing: 6, textAlign: 'center', fontWeight: '800' }}
                    />
                    <ErrorText>{error}</ErrorText>
                    <Button title="Verify & Continue" onPress={verify} loading={busy} disabled={code.length !== 6} />
                    <View style={{ height: 12 }} />
                    <Button title="Change Number" variant="secondary" onPress={() => setStage('phone')} />
                  </>
                )}
              </View>
            </View>

            <Text style={{ color: C.muted, fontSize: 12, marginTop: 26, textAlign: 'center', lineHeight: 18 }}>
              Self-custody protected · Your private keys never leave your wallet.
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* Searchable Country-Code Picker Modal (reuses existing theme tokens) */}
      <Modal visible={pickerOpen} transparent animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalSheet}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <Text style={{ color: C.text, fontSize: 17, fontWeight: '800' }}>Select Country Code</Text>
              <Pressable onPress={() => setPickerOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={C.muted} />
              </Pressable>
            </View>
            <Field
              value={countrySearch}
              onChangeText={setCountrySearch}
              placeholder="Search country or dial code (e.g. India, +1)"
              autoCapitalize="none"
            />
            <FlatList
              data={filteredCountries}
              keyExtractor={(item) => item.iso}
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: 360 }}
              renderItem={({ item }) => {
                const selected = item.iso === country.iso;
                return (
                  <Pressable
                    onPress={() => {
                      setCountry(item);
                      setPickerOpen(false);
                      setCountrySearch('');
                      setError(null);
                    }}
                    style={[s.countryItem, selected && { backgroundColor: C.primaryLight, borderColor: C.primary }]}
                  >
                    <Text style={{ fontSize: 20, marginRight: 10 }}>{item.flag}</Text>
                    <Text style={{ color: C.text, fontWeight: '700', fontSize: 14, flex: 1 }}>{item.name}</Text>
                    <Text style={{ color: C.muted, fontWeight: '700', fontSize: 14 }}>{item.dialCode}</Text>
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  full: { flex: 1, backgroundColor: '#06050B' },
  heroBg: { flex: 1, justifyContent: 'space-between' },
  topOverlay: { paddingHorizontal: 20, paddingTop: 10 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dotsRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.32)' },
  dotActive: { width: 16, backgroundColor: '#FFFFFF' },
  bottomCardWrap: {
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    overflow: 'hidden',
    borderTopWidth: 1,
    borderColor: 'rgba(196, 181, 253, 0.25)',
  },
  bottomCardInner: { paddingHorizontal: 24, paddingTop: 28, paddingBottom: 24 },
  onboardTitle: { fontSize: 30, fontWeight: '800', color: '#FFFFFF', lineHeight: 36, letterSpacing: -0.3 },
  onboardSub: { fontSize: 14, color: '#C4B5FD', marginTop: 12, lineHeight: 21 },
  authScroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 32, justifyContent: 'center' },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(139, 92, 246, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.32)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  authCard: {
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.28)',
  },
  authTitle: { fontSize: 26, fontWeight: '800', color: '#FFFFFF', marginBottom: 6 },
  authSub: { fontSize: 13, color: '#B4AECB', marginBottom: 20, lineHeight: 19 },
  phoneLabel: { fontSize: 13, fontWeight: '600', color: C.muted, marginBottom: 6 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  dialBtn: {
    height: 52,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.navyCard,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneInput: {
    flex: 1,
    height: 52,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 16,
    backgroundColor: C.navyCard,
    color: C.text,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 5, 11, 0.82)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: C.card,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 20,
    borderTopWidth: 1,
    borderColor: C.border,
  },
  countryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'transparent',
    marginBottom: 4,
  },
});

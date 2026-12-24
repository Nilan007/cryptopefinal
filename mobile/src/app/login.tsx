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
import { useTheme } from '../lib/theme';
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
  const { colors, isLight } = useTheme();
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
    <View style={[s.full, { backgroundColor: colors.bg }]}>
      {!isLight ? <WaveBackground /> : null}
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* Pinned Top Bar — Back button cleanly aligned at top-left */}
        <View style={s.topNav}>
          <Pressable
            onPress={() => {
              setError(null);
              setStage(stage === 'otp' ? 'phone' : 'slide2');
            }}
            style={[
              s.backBtn,
              isLight && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' },
            ]}
            hitSlop={10}
          >
            <Ionicons name="arrow-back" size={19} color={isLight ? colors.navy : '#E9D5FF'} />
          </Pressable>
          <View
            style={{
              paddingHorizontal: 12,
              paddingVertical: 5,
              borderRadius: 999,
              backgroundColor: isLight ? '#FFF7ED' : 'rgba(139, 92, 246, 0.16)',
              borderWidth: 1,
              borderColor: isLight ? '#FDBA74' : 'rgba(167, 139, 250, 0.3)',
            }}
          >
            <Text style={{ color: isLight ? '#EA580C' : '#C4B5FD', fontSize: 11, fontWeight: '800' }}>
              {stage === 'phone' ? 'Step 1 of 2 · Mobile' : 'Step 2 of 2 · Verify OTP'}
            </Text>
          </View>
          <View style={{ width: 40 }} />
        </View>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={s.authScroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* Properly Centered Brand Logo & Emblem (Crisp on both White & Dark backgrounds) */}
            <View style={s.brandHero}>
              <View
                style={[
                  s.logoFrame,
                  isLight
                    ? {
                        backgroundColor: '#071033',
                        borderColor: '#E2E8F0',
                        shadowColor: '#0F1E3D',
                        shadowOpacity: 0.16,
                        shadowRadius: 14,
                        shadowOffset: { width: 0, height: 6 },
                        elevation: 6,
                      }
                    : {
                        backgroundColor: '#071033',
                        borderColor: 'rgba(167, 139, 250, 0.45)',
                        shadowColor: '#8B5CF6',
                        shadowOpacity: 0.45,
                        shadowRadius: 18,
                        shadowOffset: { width: 0, height: 6 },
                        elevation: 8,
                      },
                ]}
              >
                <CpLogo size={64} />
              </View>
              <Text style={[s.brandWordmark, { color: colors.text }]}>CryptoPe</Text>
              <Text style={[s.brandTagline, { color: isLight ? '#64748B' : '#A78BFA' }]}>
                SELF-CUSTODY CRYPTO UPI
              </Text>
            </View>

            {/* Elevated Sign-in / OTP Card */}
            <View
              style={[
                s.authCard,
                isLight && {
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E2E8F0',
                  shadowColor: '#0F1E3D',
                  shadowOpacity: 0.08,
                  shadowRadius: 18,
                  shadowOffset: { width: 0, height: 6 },
                  elevation: 4,
                },
              ]}
            >
              {!isLight ? (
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
              ) : null}

              <View style={{ padding: 22 }}>
                {stage === 'phone' ? (
                  <>
                    <Text style={[s.authTitle, { color: colors.text }]}>Sign in with Mobile</Text>
                    <Text style={[s.authSub, { color: colors.muted }]}>
                      Enter your mobile number to receive a 6-digit SMS verification code. Next time, unlock instantly with your MPIN.
                    </Text>

                    <Text style={[s.phoneLabel, { color: isLight ? '#334155' : '#C4B5FD' }]}>Mobile number</Text>
                    <View style={s.phoneRow}>
                      <Pressable
                        onPress={() => setPickerOpen(true)}
                        style={[
                          s.dialBtn,
                          isLight && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' },
                        ]}
                      >
                        <Text style={{ fontSize: 18 }}>{country.flag}</Text>
                        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15, marginLeft: 6 }}>
                          {country.dialCode}
                        </Text>
                        <Ionicons name="chevron-down" size={14} color={colors.muted} style={{ marginLeft: 4 }} />
                      </Pressable>
                      <TextInput
                        value={phone}
                        onChangeText={(t) => {
                          setPhone(t.replace(/[^\d\s-]/g, ''));
                          setError(null);
                        }}
                        keyboardType="phone-pad"
                        placeholder={country.phonePlaceholder}
                        placeholderTextColor={isLight ? '#94A3B8' : C.muted}
                        maxLength={country.phoneMax + 4}
                        autoFocus
                        style={[
                          s.phoneInput,
                          isLight && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: colors.text },
                          (error || phoneErr) ? { borderColor: colors.danger } : null,
                        ]}
                      />
                    </View>
                    <ErrorText>{error ?? phoneErr}</ErrorText>
                    <Button
                      title="Send OTP"
                      onPress={sendOtp}
                      loading={busy}
                      disabled={localDigits.length < country.phoneMin || Boolean(phoneErr)}
                      style={{ marginTop: 8 }}
                    />
                  </>
                ) : (
                  <>
                    <Text style={[s.authTitle, { color: colors.text }]}>Verify OTP</Text>
                    <Text style={[s.authSub, { color: colors.muted, marginBottom: 12 }]}>
                      Enter the 6-digit verification code sent via SMS to:
                    </Text>

                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        backgroundColor: isLight ? '#F8FAFC' : 'rgba(255,255,255,0.06)',
                        borderWidth: 1,
                        borderColor: colors.border,
                        borderRadius: 12,
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                        marginBottom: 16,
                      }}
                    >
                      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>
                        {country.flag} {country.dialCode} {phone}
                      </Text>
                      <Pressable onPress={() => { setStage('phone'); setCode(''); setError(null); }} hitSlop={8}>
                        <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12 }}>Edit</Text>
                      </Pressable>
                    </View>

                    {devHint ? (
                      <Text style={{ color: colors.warning, marginBottom: 12, fontWeight: '700', textAlign: 'center' }}>
                        {devHint}
                      </Text>
                    ) : null}

                    <Field
                      label="6-digit OTP code"
                      value={code}
                      onChangeText={(t) => {
                        setCode(t.replace(/\D/g, '').slice(0, 6));
                        setError(null);
                      }}
                      keyboardType="number-pad"
                      placeholder="• • • • • •"
                      maxLength={6}
                      autoFocus
                      style={{ fontSize: 24, letterSpacing: 8, textAlign: 'center', fontWeight: '900', height: 56 }}
                    />

                    <ErrorText>{error}</ErrorText>
                    <Button title="Verify & Continue" onPress={verify} loading={busy} disabled={code.length !== 6} />

                    <Pressable onPress={sendOtp} disabled={busy} hitSlop={10} style={{ alignItems: 'center', marginTop: 14 }}>
                      <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '800' }}>
                        Didn’t receive code? Resend OTP
                      </Text>
                    </Pressable>
                  </>
                )}
              </View>
            </View>

            {/* Security Trust Footer */}
            <View style={s.trustFooter}>
              <Ionicons name="shield-checkmark" size={15} color={colors.success} />
              <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '600', marginLeft: 6 }}>
                Self-custody protected · Keys never leave your wallet
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* Searchable Country-Code Picker Modal (Theme-aware) */}
      <Modal visible={pickerOpen} transparent animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <View style={s.modalBackdrop}>
          <View style={[s.modalSheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>Select Country Code</Text>
              <Pressable onPress={() => setPickerOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.muted} />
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
                    style={[
                      s.countryItem,
                      selected && { backgroundColor: colors.primaryLight, borderColor: colors.primary },
                    ]}
                  >
                    <Text style={{ fontSize: 20, marginRight: 10 }}>{item.flag}</Text>
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14, flex: 1 }}>{item.name}</Text>
                    <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 14 }}>{item.dialCode}</Text>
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
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
  },
  authScroll: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 32,
  },
  brandHero: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  logoFrame: {
    width: 76,
    height: 76,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  brandWordmark: {
    fontSize: 24,
    fontWeight: '900',
    marginTop: 12,
    letterSpacing: 0.3,
  },
  brandTagline: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 2.6,
    marginTop: 4,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(139, 92, 246, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.32)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trustFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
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

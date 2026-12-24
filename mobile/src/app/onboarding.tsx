import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Button, C, Card, Chip, CpLogo, ErrorText, Field, Sub, Title, WaveBackground } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  CURRENCY_OPTIONS,
  getCurrencyOption,
  getOnboardingCountry,
  GOV_ID_RULES,
  GovIdKey,
  LOGIN_COUNTRY_KEY,
  maskGovId,
  ONBOARDING_COUNTRIES,
  ONBOARDING_DRAFT_KEY,
} from '../lib/onboardingConfig';

interface DraftState {
  step: number;
  fullName: string;
  upiHandle: string;
  countryIso: string;
  dialCode: string;
  currency: string;
  govIdType: GovIdKey | null;
  govIdNumber: string;
  email: string;
  gender: 'male' | 'female' | null;
}

const TOTAL_STEPS = 10;

export default function Onboarding() {
  const { profile, reloadProfile } = useAuth();
  const [hydrated, setHydrated] = useState(false);
  const [draft, setDraft] = useState<DraftState>({
    step: 1,
    fullName: '',
    upiHandle: '',
    countryIso: 'IN',
    dialCode: '+91',
    currency: 'INR',
    govIdType: null,
    govIdNumber: '',
    email: '',
    gender: null,
  });

  // Navigation & transition state
  const [returnToReview, setReturnToReview] = useState(false);
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [idDocUploaded, setIdDocUploaded] = useState(false);
  const [uploadingIdDoc, setUploadingIdDoc] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Screen 2 (UPI ID) live check state
  const [upiStatus, setUpiStatus] = useState<'idle' | 'checking' | 'available' | 'unavailable' | 'error'>('idle');
  const [upiSuggestions, setUpiSuggestions] = useState<string[]>([]);
  const [upiRetryTick, setUpiRetryTick] = useState(0);

  // Search filters for Country (Screen 3) & Currency (Screen 4)
  const [countrySearch, setCountrySearch] = useState('');
  const [showCurrencyList, setShowCurrencyList] = useState(false);
  const [currencySearch, setCurrencySearch] = useState('');

  // Slide transition animation
  const slideX = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const animateStep = (nextStep: number, direction: 1 | -1) => {
    setError(null);
    setHighlightKey(null);
    slideX.setValue(direction * 36);
    fadeAnim.setValue(0.15);
    setDraft((prev) => ({ ...prev, step: nextStep }));
    Animated.parallel([
      Animated.timing(slideX, { toValue: 0, duration: 220, useNativeDriver: true }),
      Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
  };

  // Hydrate draft from local AsyncStorage + Step 0 country + backend profile
  useEffect(() => {
    (async () => {
      try {
        const [rawDraft, rawLoginCountry] = await Promise.all([
          AsyncStorage.getItem(ONBOARDING_DRAFT_KEY),
          AsyncStorage.getItem(LOGIN_COUNTRY_KEY),
        ]);
        const saved: Partial<DraftState> = rawDraft ? JSON.parse(rawDraft) : {};
        const loginCountry: { iso?: string; dialCode?: string } = rawLoginCountry ? JSON.parse(rawLoginCountry) : {};

        const countryIso = saved.countryIso ?? loginCountry.iso ?? profile?.countryCode ?? 'IN';
        const cCfg = getOnboardingCountry(countryIso);
        const dialCode = saved.dialCode ?? loginCountry.dialCode ?? profile?.countryDialCode ?? cCfg.dialCode;
        const currency = saved.currency ?? profile?.currencyCode ?? cCfg.defaultCurrency;
        const existingHandle = profile?.payId ? profile.payId.split('@')[0] : '';

        const resumeStep = Math.min(Math.max(saved.step ?? profile?.onboardingStep ?? 1, 1), 9);

        setDraft({
          step: resumeStep,
          fullName: saved.fullName ?? profile?.name ?? '',
          upiHandle: saved.upiHandle ?? existingHandle,
          countryIso: cCfg.iso,
          dialCode,
          currency,
          govIdType: saved.govIdType ?? ((profile?.idProofType as GovIdKey) || null),
          govIdNumber: saved.govIdNumber ?? '',
          email: saved.email ?? profile?.email ?? '',
          gender: saved.gender ?? (profile?.gender === 'female' ? 'female' : profile?.gender === 'male' ? 'male' : null),
        });
      } finally {
        setHydrated(true);
      }
    })();
  }, [profile]);

  // Persist local draft on every change
  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(draft)).catch(() => undefined);
  }, [draft, hydrated]);

  // Screen 2: Live UPI ID availability check (500ms debounce)
  const upiValidFormat = /^[a-z0-9][a-z0-9._-]{2,29}$/.test(draft.upiHandle);
  useEffect(() => {
    if (draft.step !== 2) return;
    if (!upiValidFormat) {
      setUpiStatus('idle');
      setUpiSuggestions([]);
      return;
    }
    setUpiStatus('checking');
    setUpiSuggestions([]);
    const handle = draft.upiHandle;
    const timer = setTimeout(async () => {
      try {
        const res = await api.get<{ available: boolean; suggestions?: string[] }>(
          `/upi/check?id=${encodeURIComponent(handle)}`,
        );
        setUpiStatus(res.available ? 'available' : 'unavailable');
        setUpiSuggestions(res.suggestions ?? []);
      } catch {
        setUpiStatus('error');
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [draft.step, draft.upiHandle, upiValidFormat, upiRetryTick]);

  const saveBackendDraft = async (patch: Record<string, unknown>) => {
    await api.patch('/v1/onboarding/draft', patch).catch(() => undefined);
  };

  const goNext = (nextStep: number, patch?: Record<string, unknown>) => {
    const target = returnToReview ? 9 : nextStep;
    if (returnToReview) setReturnToReview(false);
    if (patch) saveBackendDraft({ ...patch, onboardingStep: target });
    animateStep(target, 1);
  };

  const goBack = () => {
    if (returnToReview) {
      setReturnToReview(false);
      animateStep(9, -1);
      return;
    }
    if (draft.step > 1 && draft.step < 10) {
      animateStep(draft.step - 1, -1);
    }
  };

  const tapAutoAdvance = (key: string, action: () => void) => {
    Haptics.selectionAsync().catch(() => undefined);
    setHighlightKey(key);
    setTimeout(() => {
      action();
    }, 300);
  };

  // Country selection with cascade reset if country changed
  const selectCountry = (iso: string) => {
    const nextCountry = getOnboardingCountry(iso);
    const changed = nextCountry.iso !== draft.countryIso;
    const nextCurrency = changed ? nextCountry.defaultCurrency : draft.currency;
    const nextIdType = changed ? null : draft.govIdType;
    const nextIdNum = changed ? '' : draft.govIdNumber;

    setDraft((prev) => ({
      ...prev,
      countryIso: nextCountry.iso,
      currency: nextCurrency,
      govIdType: nextIdType,
      govIdNumber: nextIdNum,
    }));
    setCountrySearch('');

    // If country changed while editing from Review, user must pick a valid ID for the new country too
    if (returnToReview && changed) {
      setReturnToReview(false);
      saveBackendDraft({
        countryOfResidence: nextCountry.iso,
        currency: nextCurrency,
        govIdType: '',
        onboardingStep: 4,
      });
      animateStep(4, 1);
      return;
    }

    goNext(4, {
      countryOfResidence: nextCountry.iso,
      countryDialCode: draft.dialCode,
      currency: nextCurrency,
    });
  };

  // Screen 1: Validate & Next (Name)
  const cleanName = draft.fullName.trim().replace(/\s+/g, ' ');
  const nameValid = cleanName.length >= 2 && cleanName.length <= 50 && /^[\p{L} .'-]+$/u.test(cleanName);
  const submitStep1 = () => {
    if (!nameValid) {
      setError('Enter 2–50 characters using letters, spaces, dot, apostrophe, or hyphen.');
      return;
    }
    setDraft((prev) => ({ ...prev, fullName: cleanName }));
    goNext(2, { fullName: cleanName, countryDialCode: draft.dialCode });
  };

  // Screen 2: Atomic UPI Reserve & Next
  const submitStep2 = async () => {
    if (!upiValidFormat || upiStatus !== 'available') return;
    setError(null);
    setBusy(true);
    try {
      await api.post('/upi/reserve', { id: draft.upiHandle });
      goNext(3);
    } catch (e: any) {
      setUpiStatus('unavailable');
      setError(e.message || 'Unavailable');
    } finally {
      setBusy(false);
    }
  };

  // Screen 6: Validate Gov ID & Next
  const activeCountry = getOnboardingCountry(draft.countryIso);
  const activeCurrency = getCurrencyOption(draft.currency);
  const activeIdRule = draft.govIdType ? GOV_ID_RULES[draft.govIdType] : GOV_ID_RULES[activeCountry.idTypes[0]];
  const govIdErr = draft.govIdNumber.length > 0 ? activeIdRule.validate(draft.govIdNumber) : null;
  const govIdValid = draft.govIdNumber.length > 0 && !govIdErr;

  const uploadIdProofPhoto = async (source: 'camera' | 'gallery') => {
    setError(null);
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError(`Please allow ${source} permission to upload your ID proof.`);
      return;
    }
    const res =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.75 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.75 });
    if (res.canceled || !res.assets[0]) return;
    setUploadingIdDoc(true);
    try {
      const m = await ImageManipulator.manipulateAsync(
        res.assets[0].uri,
        [{ resize: { width: 1200 } }],
        { compress: 0.78, format: ImageManipulator.SaveFormat.JPEG, base64: true },
      );
      if (!m.base64) throw new Error('Could not process ID photo');
      await api.post('/v1/me/id-proof-doc', { imageBase64: `data:image/jpeg;base64,${m.base64}` });
      setIdDocUploaded(true);
    } catch (e: any) {
      setError(e?.message || 'Failed to upload ID proof photo');
    } finally {
      setUploadingIdDoc(false);
    }
  };

  const submitStep6 = () => {
    const vErr = activeIdRule.validate(draft.govIdNumber);
    if (vErr) {
      setError(vErr);
      return;
    }
    goNext(7, { govIdType: activeIdRule.key, govIdNumber: draft.govIdNumber.trim() });
  };

  // Screen 7: Validate Email & Backend Uniqueness
  const cleanEmail = draft.email.trim().toLowerCase();
  const emailFormatValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
  const submitStep7 = async () => {
    if (!emailFormatValid) {
      setError('Enter a valid email address.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await api.get<{ available: boolean }>(`/v1/onboarding/email-check?email=${encodeURIComponent(cleanEmail)}`);
      if (!res.available) {
        setError('This email is already registered.');
        return;
      }
      setDraft((prev) => ({ ...prev, email: cleanEmail }));
      goNext(8, { email: cleanEmail });
    } catch (e: any) {
      setError(e.message || 'Could not verify email. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // Screen 9: Final Submit
  const submitAll = async () => {
    setError(null);
    setBusy(true);
    try {
      await api.post('/v1/onboarding/complete', {
        fullName: draft.fullName.trim(),
        countryDialCode: draft.dialCode,
        countryOfResidence: draft.countryIso,
        currency: draft.currency,
        govIdType: activeIdRule.key,
        govIdNumber: draft.govIdNumber.trim() || undefined,
        email: draft.email.trim().toLowerCase(),
        gender: draft.gender ?? 'male',
        onboardingStep: 10,
      });
      await AsyncStorage.removeItem(ONBOARDING_DRAFT_KEY).catch(() => undefined);
      await reloadProfile();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      animateStep(10, 1);
    } catch (e: any) {
      setError(e.message || 'Could not save your profile. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  // Filtered lists for Screens 3 & 4
  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    const list = ONBOARDING_COUNTRIES.filter(
      (c) => !q || c.name.toLowerCase().includes(q) || c.dialCode.includes(q) || c.iso.toLowerCase().includes(q),
    );
    // Keep pre-selected country at top when not searching
    if (!q) {
      const top = list.find((c) => c.iso === draft.countryIso);
      return top ? [top, ...list.filter((c) => c.iso !== top.iso)] : list;
    }
    return list;
  }, [countrySearch, draft.countryIso]);

  const filteredCurrencies = useMemo(() => {
    const q = currencySearch.trim().toLowerCase();
    return CURRENCY_OPTIONS.filter(
      (c) => !q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q) || c.symbol.includes(q),
    );
  }, [currencySearch]);

  if (!hydrated) {
    return (
      <View style={s.full}>
        <WaveBackground />
        <ActivityIndicator color={C.primary} size="large" />
      </View>
    );
  }

  const progressPct = Math.round((draft.step / TOTAL_STEPS) * 100);

  return (
    <View style={s.full}>
      <WaveBackground />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {/* Top Bar: Back + Step X of 10 + Progress Bar */}
          {draft.step < 10 ? (
            <View style={s.header}>
              <View style={s.headerRow}>
                {draft.step > 1 || returnToReview ? (
                  <Pressable onPress={goBack} style={s.backBtn} hitSlop={10}>
                    <Ionicons name="chevron-back" size={20} color={C.text} />
                  </Pressable>
                ) : (
                  <View style={{ width: 38 }} />
                )}
                <Text style={s.stepLabel}>
                  Step {draft.step} of {TOTAL_STEPS}
                </Text>
                <View style={{ width: 38 }} />
              </View>
              <View style={s.progressTrack}>
                <View style={[s.progressFill, { width: `${progressPct}%` }]} />
              </View>
            </View>
          ) : null}

          <Animated.View style={{ flex: 1, transform: [{ translateX: slideX }], opacity: fadeAnim }}>
            <ScrollView
              contentContainerStyle={s.body}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* SCREEN 1 — Full Name [TYPE-IN] */}
              {draft.step === 1 ? (
                <View>
                  <Title>What’s your full name?</Title>
                  <Sub>Use your legal name as it appears on your government ID.</Sub>
                  <Field
                    label="Full name"
                    value={draft.fullName}
                    onChangeText={(t) => {
                      setDraft((prev) => ({ ...prev, fullName: t }));
                      setError(null);
                    }}
                    placeholder="e.g. Rahul Sharma"
                    autoCapitalize="words"
                    autoFocus
                    maxLength={50}
                    returnKeyType="next"
                    onSubmitEditing={submitStep1}
                    error={error}
                  />
                  <Button title={returnToReview ? 'Save & Return' : 'Next'} onPress={submitStep1} disabled={!nameValid} />
                </View>
              ) : null}

              {/* SCREEN 2 — Choose your UPI ID [TYPE-IN + LIVE CHECK] */}
              {draft.step === 2 ? (
                <View>
                  <Title>Choose your UPI ID</Title>
                  <Sub>Friends and merchants can pay you instantly using this unique CryptoPe ID.</Sub>
                  <Text style={s.fieldLabel}>CryptoPe UPI ID</Text>
                  <View style={s.upiInputWrap}>
                    <TextInput
                      value={draft.upiHandle}
                      onChangeText={(t) => {
                        const clean = t.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 30);
                        setDraft((prev) => ({ ...prev, upiHandle: clean }));
                        setError(null);
                      }}
                      placeholder="rahul123"
                      placeholderTextColor={C.muted}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoFocus
                      maxLength={30}
                      returnKeyType="next"
                      onSubmitEditing={submitStep2}
                      style={s.upiInput}
                    />
                    <Text style={s.upiSuffix}>@cpay</Text>
                  </View>

                  <View style={{ minHeight: 28, marginBottom: 12 }}>
                    {upiStatus === 'checking' ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <ActivityIndicator size="small" color={C.primary} />
                        <Text style={{ color: C.muted, fontSize: 13, fontWeight: '600' }}>Checking…</Text>
                      </View>
                    ) : null}
                    {upiStatus === 'available' ? (
                      <Text style={{ color: C.success, fontSize: 13, fontWeight: '700' }}>✓ Available</Text>
                    ) : null}
                    {upiStatus === 'unavailable' ? (
                      <Text style={{ color: C.danger, fontSize: 13, fontWeight: '700' }}>✗ Unavailable</Text>
                    ) : null}
                    {upiStatus === 'error' ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <Text style={{ color: C.danger, fontSize: 13 }}>Couldn’t check, try again</Text>
                        <Pressable onPress={() => setUpiRetryTick((n) => n + 1)}>
                          <Text style={{ color: C.primary, fontWeight: '800', fontSize: 13 }}>Retry</Text>
                        </Pressable>
                      </View>
                    ) : null}
                    {draft.upiHandle.length > 0 && !upiValidFormat ? (
                      <Text style={{ color: C.muted, fontSize: 12 }}>
                        Use 3–30 lowercase letters, numbers, dot, hyphen, or underscore.
                      </Text>
                    ) : null}
                  </View>

                  {upiStatus === 'unavailable' && upiSuggestions.length > 0 ? (
                    <View style={{ marginBottom: 14 }}>
                      <Text style={{ color: C.muted, fontSize: 12, fontWeight: '600', marginBottom: 8 }}>
                        Try one of these available IDs:
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                        {upiSuggestions.map((sug) => (
                          <Chip
                            key={sug}
                            label={`${sug}@cpay`}
                            active={false}
                            onPress={() => setDraft((prev) => ({ ...prev, upiHandle: sug }))}
                          />
                        ))}
                      </View>
                    </View>
                  ) : null}

                  <ErrorText>{error}</ErrorText>
                  <Button
                    title={returnToReview ? 'Save & Return' : 'Next'}
                    onPress={submitStep2}
                    loading={busy}
                    disabled={!upiValidFormat || upiStatus !== 'available'}
                  />
                </View>
              ) : null}

              {/* SCREEN 3 — Which country do you live in? [TAP-TO-SELECT] */}
              {draft.step === 3 ? (
                <View>
                  <Title>Which country do you live in?</Title>
                  <Sub>We’ll set your default currency and local ID verification options.</Sub>

                  <Button
                    title={`Continue with ${activeCountry.flag} ${activeCountry.name}`}
                    onPress={() => tapAutoAdvance(`c-${activeCountry.iso}`, () => selectCountry(activeCountry.iso))}
                    style={{ marginBottom: 16 }}
                  />

                  <Field
                    value={countrySearch}
                    onChangeText={setCountrySearch}
                    placeholder="Search country…"
                    autoCapitalize="none"
                  />

                  {filteredCountries.map((c) => {
                    const selected = highlightKey === `c-${c.iso}` || (!highlightKey && c.iso === draft.countryIso);
                    return (
                      <Pressable
                        key={c.iso}
                        onPress={() => tapAutoAdvance(`c-${c.iso}`, () => selectCountry(c.iso))}
                        style={[s.optionCard, selected && s.optionCardActive]}
                      >
                        <Text style={{ fontSize: 22, marginRight: 12 }}>{c.flag}</Text>
                        <Text style={{ color: C.text, fontWeight: '700', fontSize: 15, flex: 1 }}>{c.name}</Text>
                        <Text style={{ color: C.muted, fontWeight: '600', fontSize: 13 }}>{c.dialCode}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}

              {/* SCREEN 4 — Your currency [TAP-TO-SELECT] */}
              {draft.step === 4 ? (
                <View>
                  <Title>Your currency</Title>
                  <Sub>Balances and live crypto prices will display in your preferred currency.</Sub>

                  <Card style={s.featuredChoice}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
                      <Text style={{ fontSize: 28, marginRight: 12 }}>{activeCurrency.flag}</Text>
                      <View>
                        <Text style={{ color: C.text, fontSize: 18, fontWeight: '800' }}>
                          {activeCurrency.code} {activeCurrency.symbol}
                        </Text>
                        <Text style={{ color: C.muted, fontSize: 13 }}>{activeCurrency.name}</Text>
                      </View>
                    </View>
                    <Button
                      title={`Continue with ${activeCurrency.code} ${activeCurrency.symbol}`}
                      onPress={() =>
                        tapAutoAdvance(`cur-${activeCurrency.code}`, () =>
                          goNext(5, { currency: activeCurrency.code }),
                        )
                      }
                    />
                  </Card>

                  <Pressable
                    onPress={() => setShowCurrencyList((v) => !v)}
                    style={{ alignItems: 'center', paddingVertical: 10, marginBottom: 8 }}
                  >
                    <Text style={{ color: C.primary, fontWeight: '800', fontSize: 14 }}>
                      {showCurrencyList ? 'Hide currencies' : 'Change currency'}
                    </Text>
                  </Pressable>

                  {showCurrencyList ? (
                    <View>
                      <Field
                        value={currencySearch}
                        onChangeText={setCurrencySearch}
                        placeholder="Search currency (e.g. USD, EUR, AED)…"
                        autoCapitalize="none"
                      />
                      {filteredCurrencies.map((cur) => {
                        const selected = highlightKey === `cur-${cur.code}` || (!highlightKey && cur.code === draft.currency);
                        return (
                          <Pressable
                            key={cur.code}
                            onPress={() =>
                              tapAutoAdvance(`cur-${cur.code}`, () => {
                                setDraft((prev) => ({ ...prev, currency: cur.code }));
                                setShowCurrencyList(false);
                                setCurrencySearch('');
                                goNext(5, { currency: cur.code });
                              })
                            }
                            style={[s.optionCard, selected && s.optionCardActive]}
                          >
                            <Text style={{ fontSize: 20, marginRight: 12 }}>{cur.flag}</Text>
                            <View style={{ flex: 1 }}>
                              <Text style={{ color: C.text, fontWeight: '700', fontSize: 15 }}>{cur.code}</Text>
                              <Text style={{ color: C.muted, fontSize: 12 }}>{cur.name}</Text>
                            </View>
                            <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>{cur.symbol}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* SCREEN 5 — Select a government ID [TAP-TO-SELECT] */}
              {draft.step === 5 ? (
                <View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
                    <Text style={{ color: C.muted, fontSize: 13, fontWeight: '600' }}>
                      Country: {activeCountry.flag} {activeCountry.name} ·{' '}
                    </Text>
                    <Pressable onPress={() => animateStep(3, -1)} hitSlop={8}>
                      <Text style={{ color: C.primary, fontSize: 13, fontWeight: '800' }}>Change</Text>
                    </Pressable>
                  </View>
                  <Title>Select a government ID</Title>
                  <Sub>Choose any valid ID issued in {activeCountry.name}.</Sub>

                  {activeCountry.idTypes.map((idKey) => {
                    const rule = GOV_ID_RULES[idKey];
                    const selected = highlightKey === `id-${idKey}` || (!highlightKey && draft.govIdType === idKey);
                    return (
                      <Pressable
                        key={idKey}
                        onPress={() =>
                          tapAutoAdvance(`id-${idKey}`, () => {
                            const changed = draft.govIdType !== idKey;
                            setDraft((prev) => ({
                              ...prev,
                              govIdType: idKey,
                              govIdNumber: changed ? '' : prev.govIdNumber,
                            }));
                            // If ID type changed while editing from Review, user must enter the new ID number
                            if (returnToReview && changed) {
                              setReturnToReview(false);
                              saveBackendDraft({ govIdType: idKey, onboardingStep: 6 });
                              animateStep(6, 1);
                              return;
                            }
                            goNext(6, { govIdType: idKey });
                          })
                        }
                        style={[s.optionCard, selected && s.optionCardActive]}
                      >
                        <Ionicons name="card-outline" size={20} color={C.primary} style={{ marginRight: 12 }} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: C.text, fontWeight: '700', fontSize: 15 }}>{rule.label}</Text>
                          <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{rule.helper}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={C.muted} />
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}

              {/* SCREEN 6 — Enter your <ID type> number [TYPE-IN] */}
              {draft.step === 6 ? (
                <View>
                  <Title>Enter your {activeIdRule.label} number</Title>
                  <Sub>Encrypted with AES-256-GCM. Only the last 4 digits are ever shown after saving.</Sub>
                  <Field
                    label={activeIdRule.label}
                    value={draft.govIdNumber}
                    onChangeText={(t) => {
                      setDraft((prev) => ({ ...prev, govIdNumber: activeIdRule.format(t) }));
                      setError(null);
                    }}
                    placeholder={activeIdRule.placeholder}
                    keyboardType={activeIdRule.keyboard}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    autoFocus
                    maxLength={activeIdRule.maxLength}
                    returnKeyType="next"
                    onSubmitEditing={submitStep6}
                    error={error ?? govIdErr}
                  />
                  <View style={{ marginBottom: 14 }}>
                    <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', marginBottom: 8 }}>
                      Upload {activeIdRule.label} Photo (Aadhaar / PAN / Driving Licence)
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <Pressable
                        onPress={() => uploadIdProofPhoto('camera')}
                        disabled={uploadingIdDoc}
                        style={[s.optionCard, { flex: 1, marginBottom: 0, justifyContent: 'center', paddingVertical: 12 }]}
                      >
                        <Ionicons name="camera-outline" size={18} color={C.primary} style={{ marginRight: 6 }} />
                        <Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }}>Camera</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => uploadIdProofPhoto('gallery')}
                        disabled={uploadingIdDoc}
                        style={[s.optionCard, { flex: 1, marginBottom: 0, justifyContent: 'center', paddingVertical: 12 }]}
                      >
                        <Ionicons name="images-outline" size={18} color={C.primary} style={{ marginRight: 6 }} />
                        <Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }}>Gallery</Text>
                      </Pressable>
                    </View>
                    {uploadingIdDoc ? (
                      <Text style={{ color: C.primary, fontSize: 12, marginTop: 6, fontWeight: '700' }}>Uploading secured ID proof…</Text>
                    ) : idDocUploaded ? (
                      <Text style={{ color: C.success, fontSize: 12, marginTop: 6, fontWeight: '700' }}>✓ ID proof photo uploaded & secured</Text>
                    ) : (
                      <Text style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>
                        Upload any 1 government ID proof (JPG/PNG/WebP up to 5 MB, location metadata stripped).
                      </Text>
                    )}
                  </View>

                  <Button
                    title={returnToReview ? 'Save & Return' : 'Next'}
                    onPress={submitStep6}
                    disabled={!govIdValid || uploadingIdDoc}
                  />
                </View>
              ) : null}

              {/* SCREEN 7 — Email address [TYPE-IN] */}
              {draft.step === 7 ? (
                <View>
                  <Title>What’s your email address?</Title>
                  <Sub>Used for receipts and account recovery. Stored encrypted.</Sub>
                  <Field
                    label="Email address"
                    value={draft.email}
                    onChangeText={(t) => {
                      setDraft((prev) => ({ ...prev, email: t }));
                      setError(null);
                    }}
                    placeholder="you@example.com"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoFocus
                    returnKeyType="next"
                    onSubmitEditing={submitStep7}
                    error={error}
                  />
                  <Button
                    title={returnToReview ? 'Save & Return' : 'Next'}
                    onPress={submitStep7}
                    loading={busy}
                    disabled={!emailFormatValid}
                  />
                </View>
              ) : null}

              {/* SCREEN 8 — Select your gender [TAP-TO-SELECT] */}
              {draft.step === 8 ? (
                <View>
                  <Title>Select your gender</Title>
                  <Sub>Used to personalize your CryptoPe profile avatar.</Sub>
                  <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
                    {(['male', 'female'] as const).map((g) => {
                      const selected = highlightKey === `g-${g}` || (!highlightKey && draft.gender === g);
                      return (
                        <Pressable
                          key={g}
                          onPress={() =>
                            tapAutoAdvance(`g-${g}`, () => {
                              setDraft((prev) => ({ ...prev, gender: g }));
                              goNext(9, { gender: g });
                            })
                          }
                          style={[s.genderCard, selected && s.optionCardActive]}
                        >
                          <Ionicons
                            name={g === 'male' ? 'male' : 'female'}
                            size={34}
                            color={selected ? C.text : C.primary}
                          />
                          <Text style={{ color: C.text, fontSize: 17, fontWeight: '800', marginTop: 10 }}>
                            {g === 'male' ? 'Male' : 'Female'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {/* SCREEN 9 — Review your details */}
              {draft.step === 9 ? (
                <View>
                  <Title>Review your details</Title>
                  <Sub>Check everything below before completing your setup.</Sub>

                  <Card>
                    <ReviewRow
                      label="Full name"
                      value={draft.fullName || '—'}
                      onEdit={() => {
                        setReturnToReview(true);
                        animateStep(1, -1);
                      }}
                    />
                    <ReviewRow
                      label="UPI ID"
                      value={draft.upiHandle ? `${draft.upiHandle}@cpay` : '—'}
                      onEdit={() => {
                        setReturnToReview(true);
                        animateStep(2, -1);
                      }}
                    />
                    <ReviewRow label="Mobile" value={profile?.phone ?? `${draft.dialCode}`} />
                    <ReviewRow
                      label="Country"
                      value={`${activeCountry.flag} ${activeCountry.name}`}
                      onEdit={() => {
                        setReturnToReview(true);
                        animateStep(3, -1);
                      }}
                    />
                    <ReviewRow
                      label="Currency"
                      value={`${activeCurrency.code} ${activeCurrency.symbol}`}
                      onEdit={() => {
                        setReturnToReview(true);
                        animateStep(4, -1);
                      }}
                    />
                    <ReviewRow
                      label="Government ID"
                      value={`${activeIdRule.label} · ${maskGovId(draft.govIdNumber)}`}
                      onEdit={() => {
                        setReturnToReview(true);
                        animateStep(5, -1);
                      }}
                    />
                    <ReviewRow
                      label="Email"
                      value={draft.email || '—'}
                      onEdit={() => {
                        setReturnToReview(true);
                        animateStep(7, -1);
                      }}
                    />
                    <ReviewRow
                      label="Gender"
                      value={draft.gender === 'female' ? 'Female' : 'Male'}
                      isLast
                      onEdit={() => {
                        setReturnToReview(true);
                        animateStep(8, -1);
                      }}
                    />
                  </Card>

                  <ErrorText>{error}</ErrorText>
                  <Button title="Submit" onPress={submitAll} loading={busy} />
                </View>
              ) : null}

              {/* SCREEN 10 — Success */}
              {draft.step === 10 ? (
                <View style={s.successWrap}>
                  <CpLogo size={64} />
                  <View style={s.successIcon}>
                    <Ionicons name="checkmark" size={34} color={C.text} />
                  </View>
                  <Title>You’re all set!</Title>
                  <Sub style={{ textAlign: 'center' }}>
                    Your CryptoPe account ({draft.upiHandle}@cpay) is verified and encrypted. Ready to send, receive, and swap crypto.
                  </Sub>
                  <Button
                    title="Go to Dashboard"
                    onPress={() => router.replace(profile?.hasPin ? '/home' : ('/mpin-lock?mode=setup' as any))}
                    style={{ width: '100%', marginTop: 12 }}
                  />
                </View>
              ) : null}
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

function ReviewRow({
  label,
  value,
  onEdit,
  isLast,
}: {
  label: string;
  value: string;
  onEdit?: () => void;
  isLast?: boolean;
}) {
  return (
    <View style={[s.reviewRow, !isLast && { borderBottomWidth: 1, borderBottomColor: C.border }]}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.muted, fontSize: 11, fontWeight: '600' }}>{label}</Text>
        <Text style={{ color: C.text, fontSize: 14, fontWeight: '700', marginTop: 2 }}>{value}</Text>
      </View>
      {onEdit ? (
        <Pressable onPress={onEdit} hitSlop={8}>
          <Text style={{ color: C.primary, fontWeight: '800', fontSize: 13 }}>Edit</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  full: { flex: 1, backgroundColor: C.bg },
  header: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: C.primaryLight,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: { color: C.muted, fontSize: 13, fontWeight: '700' },
  progressTrack: {
    height: 5,
    borderRadius: 999,
    backgroundColor: C.primaryLight,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: C.primary,
  },
  body: { padding: 20, paddingBottom: 48, flexGrow: 1 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: C.muted, marginBottom: 6 },
  upiInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 54,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    backgroundColor: C.navyCard,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  upiInput: { flex: 1, fontSize: 16, color: C.text, fontWeight: '700' },
  upiSuffix: { color: C.primary, fontSize: 15, fontWeight: '800', marginLeft: 6 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 15,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  optionCardActive: {
    backgroundColor: C.primaryLight,
    borderColor: C.primary,
  },
  featuredChoice: { marginBottom: 8 },
  genderCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    borderRadius: 20,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  successWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 48,
    gap: 12,
  },
  successIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: C.success,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
});

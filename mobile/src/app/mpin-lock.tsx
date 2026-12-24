import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { CpLogo, ErrorText, PinPad, ProfileAvatar, WaveBackground } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { getPinWithBiometric, isBiometricEnabled } from '../lib/storage';
import { useTheme } from '../lib/theme';

export default function MpinLockScreen() {
  const { mode, from } = useLocalSearchParams<{ mode?: string; from?: string }>();
  const { profile, reloadProfile, logout } = useAuth();
  const { colors, isLight } = useTheme();

  const isSetup = mode === 'setup' || !profile?.hasPin;
  const fromSettings = from === 'settings';
  const [setupStep, setSetupStep] = useState<'enter' | 'confirm'>('enter');
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [bioReady, setBioReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSetup) {
      isBiometricEnabled().then(setBioReady).catch(() => setBioReady(false));
    }
  }, [isSetup]);

  const verifyAndUnlock = async (enteredPin: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.post('/v1/me/pin/verify', { pin: enteredPin });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      router.replace('/home');
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setError(e?.message || 'Incorrect MPIN. Please try again.');
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const handleBiometric = async () => {
    if (busy || isSetup) return;
    try {
      const savedPin = await getPinWithBiometric();
      if (savedPin && savedPin.length === 6) {
        await verifyAndUnlock(savedPin);
      }
    } catch {
      /* user cancelled biometric */
    }
  };

  // Auto-trigger on 6th digit
  useEffect(() => {
    if (pin.length !== 6 || busy) return;

    if (!isSetup) {
      verifyAndUnlock(pin);
      return;
    }

    if (setupStep === 'enter') {
      setFirstPin(pin);
      setPin('');
      setError(null);
      setSetupStep('confirm');
      return;
    }

    if (pin !== firstPin) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setError("MPINs don't match. Please enter again.");
      setPin('');
      setFirstPin('');
      setSetupStep('enter');
      return;
    }

    (async () => {
      setBusy(true);
      setError(null);
      try {
        await api.post('/v1/me/pin', { pin, reset: true });
        await reloadProfile();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        if (fromSettings) {
          Alert.alert('MPIN Saved ✓', 'Your 6-digit MPIN is updated and will be used to unlock CryptoPe and approve payments.');
          router.back();
        } else {
          router.replace('/home');
        }
      } catch (e: any) {
        setError(e?.message || 'Could not save MPIN. Try again.');
        setPin('');
        setFirstPin('');
        setSetupStep('enter');
      } finally {
        setBusy(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin]);

  const handleUseOtp = () => {
    Alert.alert(
      'Login with OTP?',
      'You will be signed out of this device and asked to verify your mobile number via OTP.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Use OTP Login',
          style: 'destructive',
          onPress: async () => {
            await logout();
            router.replace('/login');
          },
        },
      ],
    );
  };

  const maskedPhone = profile?.phone
    ? profile.phone.length > 6
      ? `${profile.phone.slice(0, 3)} ••••• ${profile.phone.slice(-4)}`
      : profile.phone
    : '';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {!isLight ? <WaveBackground /> : null}
      <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
        {/* Top Brand + User Identity */}
        <View style={s.topSection}>
          {fromSettings ? (
            <Pressable
              onPress={() => router.back()}
              hitSlop={10}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: colors.cardSoft,
                borderWidth: 1,
                borderColor: colors.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="arrow-back" size={19} color={colors.text} />
            </Pressable>
          ) : null}
          <View style={s.brandRow}>
            <CpLogo size={34} />
            <Text style={[s.brandTitle, { color: colors.text }]}>CryptoPe</Text>
          </View>

          {!isSetup && profile ? (
            <View style={s.userRow}>
              <ProfileAvatar avatarUrl={profile.avatarUrl} gender={profile.gender} name={profile.name} size={52} />
              <Text style={[s.userName, { color: colors.text }]} numberOfLines={1}>
                {profile.name || 'Welcome back'}
              </Text>
              {maskedPhone ? <Text style={[s.userPhone, { color: colors.muted }]}>{maskedPhone}</Text> : null}
            </View>
          ) : (
            <View style={[s.lockBadge, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}>
              <Ionicons name="keypad" size={26} color={colors.primary} />
            </View>
          )}

          <Text style={[s.heading, { color: colors.text }]}>
            {!isSetup
              ? 'Enter 6-digit MPIN'
              : setupStep === 'enter'
                ? 'Set your 6-digit MPIN'
                : 'Confirm your 6-digit MPIN'}
          </Text>
          <Text style={[s.sub, { color: colors.muted }]}>
            {!isSetup
              ? 'Unlock CryptoPe instantly — no OTP needed on this device.'
              : setupStep === 'enter'
                ? 'Next time you open CryptoPe, log in quickly with this MPIN instead of OTP.'
                : 'Re-enter your 6-digit MPIN to confirm.'}
          </Text>

          <ErrorText>{error}</ErrorText>
          {busy ? <ActivityIndicator color={colors.primary} style={{ marginTop: 4 }} /> : null}
        </View>

        {/* Bottom PinPad + Switch/Forgot OTP Link */}
        <View style={s.padWrap}>
          <PinPad
            value={pin}
            onChange={(v) => {
              if (!busy) {
                setError(null);
                setPin(v);
              }
            }}
            onBiometric={!isSetup && bioReady ? handleBiometric : undefined}
          />

          {!isSetup ? (
            <Pressable onPress={handleUseOtp} hitSlop={10} style={s.otpLink}>
              <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '800' }}>
                Forgot MPIN or Switch Account? Login with OTP
              </Text>
            </Pressable>
          ) : null}
        </View>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14 },
  topSection: { alignItems: 'center', marginTop: 10 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 18 },
  brandTitle: { fontSize: 20, fontWeight: '900', letterSpacing: 0.3 },
  userRow: { alignItems: 'center', marginBottom: 14 },
  userName: { fontSize: 18, fontWeight: '900', marginTop: 8 },
  userPhone: { fontSize: 12.5, fontWeight: '600', marginTop: 2 },
  lockBadge: {
    width: 58,
    height: 58,
    borderRadius: 20,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  heading: { fontSize: 21, fontWeight: '900', textAlign: 'center' },
  sub: { fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 18, paddingHorizontal: 12 },
  padWrap: { paddingBottom: 8 },
  otpLink: { alignItems: 'center', paddingVertical: 12, marginTop: 4 },
});

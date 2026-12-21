import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as LocalAuthentication from 'expo-local-authentication';
import { Button, C, Card, Chip, ErrorText, Field, ProfileAvatar, Screen } from '../components/ui';
import { api, API_URL } from '../lib/api';
import { useAuth } from '../lib/auth';
import { COUNTRIES, getCountry } from '../lib/countries';
import { TOP_20_LANGUAGES, useT } from '../lib/i18n';
import { disableBiometricPin, enableBiometricPin, isBiometricEnabled } from '../lib/storage';

export default function Settings() {
  const { profile, reloadProfile, logout } = useAuth();
  const { lang, setLang } = useT();

  const [countryCode, setCountryCode] = useState(profile?.countryCode ?? 'IN');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>(profile?.gender ?? 'male');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl ?? '');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [idProofNumber, setIdProofNumber] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  const checkAppUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateMsg(null);
    try {
      const cur = Constants.expoConfig?.version ?? '1.0.0';
      const info = await api.get<{ latestVersion: string; releaseNotes: string; downloadUrl: string }>('/v1/app/version');
      if (info.latestVersion && info.latestVersion !== cur) {
        Alert.alert(
          `Update Available (v${info.latestVersion})`,
          info.releaseNotes || 'A new version of CryptoPe is ready.',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Update Now', onPress: () => Linking.openURL(info.downloadUrl).catch(() => undefined) },
          ],
        );
      } else {
        setUpdateMsg(`CryptoPe v${cur} is up to date ✓`);
      }
    } catch {
      setUpdateMsg('Could not check updates right now.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const [bio, setBio] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [askPin, setAskPin] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile?.countryCode) setCountryCode(profile.countryCode);
    if (profile?.gender) setGender(profile.gender);
    if (profile?.avatarUrl !== undefined) setAvatarUrl(profile.avatarUrl ?? '');
    if (profile?.email !== undefined) setEmail(profile.email ?? '');
    if (profile?.language) setLang(profile.language);
  }, [profile, setLang]);

  useEffect(() => {
    isBiometricEnabled().then(setBio);
    (async () => setBioAvailable((await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync())))();
  }, []);

  const selectedCountry = getCountry(countryCode);

  const saveProfileDetails = async () => {
    setSavingProfile(true);
    setProfileNotice(null);
    setError(null);
    try {
      await api.patch('/v1/me', {
        gender,
        avatarUrl: avatarUrl.trim() || null,
        countryCode: selectedCountry.code,
        currencyCode: selectedCountry.currencyCode,
        email: email.trim(),
        idProofType: selectedCountry.idProofType,
        ...(idProofNumber.trim() ? { idProofNumber: idProofNumber.trim() } : {}),
      });
      setIdProofNumber('');
      await reloadProfile();
      setProfileNotice(`Saved! Encrypted with AES-256 · Wallet set to ${selectedCountry.flag} ${selectedCountry.currencyCode}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const changeLanguage = async (code: string) => {
    setLang(code);
    await api.patch('/v1/me', { language: code }).catch(() => undefined);
  };

  const toggleBio = async (on: boolean) => {
    if (!on) {
      await disableBiometricPin();
      setBio(false);
      return;
    }
    setAskPin(true);
  };

  const confirmEnable = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post('/v1/me/pin/verify', { pin });
      await enableBiometricPin(pin);
      setBio(true);
      setAskPin(false);
      setPin('');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      {/* Profile, 2D Animated Avatar, Country, Email & Encrypted ID Proof */}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
          <ProfileAvatar avatarUrl={avatarUrl || null} gender={gender} size={60} />
          <View style={{ marginLeft: 14, flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: '900', color: C.text }}>
              {selectedCountry.flag} {profile?.name}
            </Text>
            <Text style={{ color: C.primary, fontWeight: '700', marginTop: 2 }}>{profile?.payId}</Text>
            <Text style={{ color: C.muted, marginTop: 2, fontSize: 12 }}>
              {profile?.phone} · KYC: {profile?.kycStatus}
            </Text>
          </View>
        </View>

        <Text style={{ fontWeight: '700', color: C.muted, fontSize: 12, marginBottom: 8 }}>2D Animated Avatar (Gender)</Text>
        <View style={{ flexDirection: 'row', marginBottom: 10 }}>
          <Chip label="Male Avatar" active={gender === 'male'} onPress={() => setGender('male')} />
          <Chip label="Female Avatar" active={gender === 'female'} onPress={() => setGender('female')} />
        </View>

        <Field
          label="Custom Profile Photo URL (optional)"
          value={avatarUrl}
          onChangeText={setAvatarUrl}
          placeholder="https://... (leave empty for 2D animated avatar)"
          autoCapitalize="none"
          autoCorrect={false}
        />

        <Text style={{ fontWeight: '700', color: C.muted, fontSize: 12, marginBottom: 8 }}>
          Country (Sets Local Currency, Flag & ID Proof Format)
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 14 }}>
          {COUNTRIES.map((c) => {
            const active = c.code === selectedCountry.code;
            return (
              <Pressable
                key={c.code}
                onPress={() => setCountryCode(c.code)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 12,
                  backgroundColor: active ? C.navy : C.bg,
                  borderWidth: 1,
                  borderColor: active ? C.navy : C.border,
                }}
              >
                <Text style={{ fontSize: 15 }}>{c.flag}</Text>
                <Text style={{ fontWeight: '800', fontSize: 12, color: active ? '#fff' : C.text, marginLeft: 5 }}>
                  {c.name} ({c.currencyCode})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Field
          label="Email ID (AES-256 Encrypted)"
          value={email}
          onChangeText={setEmail}
          placeholder="name@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
        />

        <Field
          label={`${selectedCountry.flag} ${selectedCountry.idProofType} (AES-256 Encrypted)`}
          value={idProofNumber}
          onChangeText={setIdProofNumber}
          placeholder={profile?.idProofMasked ? `Saved: ${profile.idProofMasked} (enter to update)` : selectedCountry.idProofPlaceholder}
          autoCapitalize="characters"
        />

        <ErrorText>{error}</ErrorText>
        {profileNotice ? <Text style={{ color: C.success, fontWeight: '700', fontSize: 12, marginBottom: 10 }}>{profileNotice}</Text> : null}
        <Button title="Save Encrypted Profile" onPress={saveProfileDetails} loading={savingProfile} />
      </Card>

      {/* Multi-Language Selector (Top 20 Languages) */}
      <Card>
        <Text style={{ fontWeight: '900', color: C.text, fontSize: 15, marginBottom: 4 }}>🌐 App Language (Top 20 Languages)</Text>
        <Text style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>
          Switch CryptoPe immediately to English, Tamil, Arabic, Hindi, German, French & 14 more languages.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {TOP_20_LANGUAGES.map((l) => (
            <Chip key={l.code} label={`${l.native}`} active={lang === l.code} onPress={() => changeLanguage(l.code)} />
          ))}
        </View>
      </Card>

      {profile?.isAdmin ? (
        <Card style={{ backgroundColor: '#071033', borderColor: '#0284C7' }}>
          <Text style={{ fontWeight: '900', color: '#fff', fontSize: 15 }}>🛡️ Admin Control Center</Text>
          <Text style={{ color: '#94A3B8', fontSize: 12, marginTop: 4, marginBottom: 12 }}>
            View total users, verify Treasury wallet swap receipts on-chain, and confirm or fail payouts.
          </Text>
          <Button title="Open Admin Panel" onPress={() => router.push('/admin')} />
        </Card>
      ) : null}

      <Card>
        <Text style={{ fontWeight: '800', color: C.text, fontSize: 15 }}>Bank Accounts & UPI</Text>
        <Text style={{ color: C.muted, fontSize: 12, marginTop: 4, marginBottom: 12 }}>
          Add country-specific bank details, IBAN, UPI ID, or UPI QR for receiving swap payouts.
        </Text>
        <Button title="Manage Bank & UPI Accounts" variant="secondary" onPress={() => router.push('/bank-accounts')} />
      </Card>

      <Card>
        <Text style={{ fontWeight: '800', color: C.text, fontSize: 15 }}>App Updates (v{Constants.expoConfig?.version ?? '1.0.0'})</Text>
        <Text style={{ color: C.muted, fontSize: 12, marginTop: 4, marginBottom: 12 }}>
          CryptoPe checks automatically for new updates on launch. Tap below to check now.
        </Text>
        {updateMsg ? <Text style={{ color: C.success, fontWeight: '700', fontSize: 12, marginBottom: 10 }}>{updateMsg}</Text> : null}
        <Button title="Check for Updates" variant="secondary" onPress={checkAppUpdate} loading={checkingUpdate} />
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: C.text }}>App biometric lock</Text>
            <Text style={{ color: C.muted, fontSize: 12 }}>{bioAvailable ? 'Use biometrics for quick verification' : 'No biometrics enrolled on this device'}</Text>
          </View>
          <Switch value={bio} onValueChange={toggleBio} disabled={!bioAvailable} />
        </View>
        {askPin ? (
          <View style={{ marginTop: 14 }}>
            <Field label="Enter your PIN to enable" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, ''))} keyboardType="number-pad" secureTextEntry maxLength={6} />
            <Button title="Enable" onPress={confirmEnable} loading={busy} disabled={pin.length !== 6} />
          </View>
        ) : null}
      </Card>

      <Text style={{ color: C.muted, fontSize: 11, marginBottom: 16 }}>CryptoPe Mainnet · Server: {API_URL}</Text>
      <Button
        title="Log out"
        variant="danger"
        onPress={() =>
          Alert.alert('Log out?', 'You will need to verify your phone again.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Log out',
              style: 'destructive',
              onPress: async () => {
                await logout();
                router.replace('/login');
              },
            },
          ])
        }
      />
    </Screen>
  );
}

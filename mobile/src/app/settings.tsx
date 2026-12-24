import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Linking, Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as LocalAuthentication from 'expo-local-authentication';
import { Ionicons } from '@expo/vector-icons';
import { Button, C, Card, Chip, ErrorText, Field, ProfileAvatar, Screen } from '../components/ui';
import { LanguagePicker } from '../components/LanguagePicker';
import { triggerInAppUpdateCheck } from '../components/UpdateModal';
import { getSoundEffectsEnabled, setSoundEffectsEnabled } from '../lib/sound';
import { useTheme } from '../lib/theme';
import { api, API_URL } from '../lib/api';
import { useAuth } from '../lib/auth';
import { COUNTRIES, getCountry } from '../lib/countries';
import { useT } from '../lib/i18n';
import { disableBiometricPin, enableBiometricPin, isBiometricEnabled } from '../lib/storage';

export default function Settings() {
  const { profile, reloadProfile, logout } = useAuth();
  const { lang, setLang, t } = useT();
  const { mode, setMode, colors } = useTheme();

  const [countryCode, setCountryCode] = useState(profile?.countryCode ?? 'IN');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>(profile?.gender ?? 'male');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [idProofNumber, setIdProofNumber] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [previewBase64, setPreviewBase64] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [soundEffects, setSoundEffects] = useState(true);

  useFocusEffect(
    useCallback(() => {
      reloadProfile().catch(() => undefined);
      getSoundEffectsEnabled().then(setSoundEffects);
    }, [reloadProfile]),
  );

  const pickPhoto = async (source: 'camera' | 'gallery') => {
    setError(null);
    try {
      const perm =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setError(`Please allow ${source} permission to upload a profile photo.`);
        return;
      }
      const res =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.85 })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              allowsEditing: true,
              aspect: [1, 1],
              quality: 0.85,
            });
      if (res.canceled || !res.assets?.[0]?.uri) return;

      // Compress & resize to 512x512 JPEG (strips EXIF/GPS metadata on device too)
      const manipulated = await ImageManipulator.manipulateAsync(
        res.assets[0].uri,
        [{ resize: { width: 512, height: 512 } }],
        { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true },
      );
      if (!manipulated.base64) throw new Error('Could not read image data');
      setPreviewUri(manipulated.uri);
      setPreviewBase64(manipulated.base64);
    } catch (e: any) {
      setError(e?.message || 'Could not select photo');
    }
  };

  const confirmUploadPhoto = async () => {
    if (!previewBase64) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      await api.post('/v1/me/avatar', { imageBase64: previewBase64 });
      setPreviewUri(null);
      setPreviewBase64(null);
      await reloadProfile();
      setProfileNotice('Profile photo updated!');
    } catch (e: any) {
      setError(e?.message || 'Photo upload failed');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const removePhoto = () => {
    Alert.alert('Remove profile photo?', 'Your initials will be displayed instead.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setUploadingPhoto(true);
          try {
            await api.delete('/v1/me/avatar');
            await reloadProfile();
            setProfileNotice('Profile photo removed.');
          } catch (e: any) {
            setError(e?.message || 'Could not remove photo');
          } finally {
            setUploadingPhoto(false);
          }
        },
      },
    ]);
  };

  const checkAppUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateMsg(null);
    try {
      const cur = Constants.expoConfig?.version ?? '1.0.0';
      const status = await triggerInAppUpdateCheck();
      if (status === 'up-to-date') {
        setUpdateMsg(`CryptoPe v${cur} is up to date ✓`);
      } else if (status === 'error') {
        setUpdateMsg('Could not check updates right now. Please try again.');
      }
      // If status === 'updating', the native 1% -> 100% UpdateModal is already open on screen!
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
      {/* Profile, Photo Upload (Camera/Gallery/Crop/Replace/Remove), Country, Email & Encrypted ID Proof */}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
          <ProfileAvatar avatarUrl={profile?.avatarUrl} gender={gender} name={profile?.name} size={64} />
          <View style={{ marginLeft: 14, flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: '900', color: colors.text }}>
              {selectedCountry.flag} {profile?.name}
            </Text>
            <Text style={{ color: colors.primary, fontWeight: '700', marginTop: 2 }}>{profile?.payId}</Text>
            <Text style={{ color: colors.muted, marginTop: 2, fontSize: 12 }}>
              {profile?.phone} · KYC: {profile?.kycStatus}
            </Text>
          </View>
        </View>

        {/* Photo Upload Controls (No manual URL input) */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          <Pressable
            onPress={() => pickPhoto('camera')}
            disabled={uploadingPhoto}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: colors.primaryLight,
              borderWidth: 1,
              borderColor: colors.border,
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              gap: 6,
            }}
          >
            <Ionicons name="camera-outline" size={16} color={colors.primary} />
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>Camera</Text>
          </Pressable>
          <Pressable
            onPress={() => pickPhoto('gallery')}
            disabled={uploadingPhoto}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: colors.primaryLight,
              borderWidth: 1,
              borderColor: colors.border,
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              gap: 6,
            }}
          >
            <Ionicons name="images-outline" size={16} color={colors.primary} />
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>
              {profile?.avatarUrl ? t('replacePhoto') : t('uploadPhoto')}
            </Text>
          </Pressable>
          {profile?.avatarUrl ? (
            <Pressable
              onPress={removePhoto}
              disabled={uploadingPhoto}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: 'rgba(239, 68, 68, 0.14)',
                borderWidth: 1,
                borderColor: 'rgba(239, 68, 68, 0.35)',
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 999,
                gap: 6,
              }}
            >
              <Ionicons name="trash-outline" size={15} color={C.danger} />
              <Text style={{ color: C.danger, fontWeight: '700', fontSize: 12 }}>{t('removePhoto')}</Text>
            </Pressable>
          ) : null}
        </View>

        <Text style={{ fontWeight: '700', color: C.muted, fontSize: 12, marginBottom: 8 }}>Gender</Text>
        <View style={{ flexDirection: 'row', marginBottom: 10 }}>
          <Chip label="Male" active={gender === 'male'} onPress={() => setGender('male')} />
          <Chip label="Female" active={gender === 'female'} onPress={() => setGender('female')} />
        </View>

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

      {/* Live Synced UPI & Bank Details (Single Source of Truth from Bank section) */}
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <Text style={{ fontWeight: '800', color: C.text, fontSize: 15 }}>{t('syncedUpiBank')}</Text>
          <Pressable onPress={() => router.push('/bank-accounts')}>
            <Text style={{ color: C.primary, fontWeight: '800', fontSize: 12 }}>Edit →</Text>
          </Pressable>
        </View>
        {profile?.defaultPayout ? (
          <View style={{ backgroundColor: C.navyCard, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border, marginBottom: 10 }}>
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 14 }}>
              {profile.defaultPayout.methodType === 'UPI'
                ? `UPI: ${profile.defaultPayout.upiId || 'UPI QR Saved'}`
                : `${profile.defaultPayout.bankName || 'Bank'} · ${profile.defaultPayout.accountNumber || ''}`}
            </Text>
            <Text style={{ color: C.muted, fontSize: 12, marginTop: 3 }}>
              {profile.defaultPayout.accountHolder} · {profile.defaultPayout.countryCode} ({profile.defaultPayout.currencyCode})
              {(profile.payoutMethods?.length ?? 0) > 1 ? ` · +${(profile.payoutMethods?.length ?? 1) - 1} more` : ''}
            </Text>
          </View>
        ) : (
          <Text style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>
            No UPI or bank account saved yet. Save one in Bank & UPI and it syncs here automatically.
          </Text>
        )}
        <Button title={t('manageInBank')} variant="secondary" onPress={() => router.push('/bank-accounts')} />
      </Card>

      {/* Searchable App Language Dropdown (Native Names + Arabic RTL) */}
      <Card>
        <Text style={{ fontWeight: '900', color: C.text, fontSize: 15, marginBottom: 4 }}>{t('appLanguage')}</Text>
        <Text style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>
          English, தமிழ், हिन्दी, తెలుగు, മലയാളം, ಕನ್ನಡ, العربية (RTL), Español, Français & more.
        </Text>
        <LanguagePicker value={lang} onSelect={changeLanguage} />
      </Card>

      {/* App Theme Switcher: Dark Obsidian vs White · Orange · Navy */}
      <Card>
        <Text style={{ fontWeight: '900', color: C.text, fontSize: 15, marginBottom: 4 }}>App Theme</Text>
        <Text style={{ color: C.muted, fontSize: 12, marginBottom: 12 }}>
          Switch instantly between Dark Obsidian-Violet and Crisp White · Orange · Navy.
        </Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            onPress={() => setMode('dark')}
            style={{
              flex: 1,
              padding: 12,
              borderRadius: 14,
              backgroundColor: '#0B081A',
              borderWidth: 2,
              borderColor: mode === 'dark' ? '#8B5CF6' : 'rgba(139,92,246,0.25)',
              alignItems: 'center',
            }}
          >
            <View style={{ flexDirection: 'row', gap: 4, marginBottom: 6 }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#070510', borderWidth: 1, borderColor: '#fff' }} />
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#8B5CF6' }} />
            </View>
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>Dark Obsidian</Text>
            {mode === 'dark' ? <Text style={{ color: '#A78BFA', fontSize: 10, fontWeight: '800', marginTop: 2 }}>Active ✓</Text> : null}
          </Pressable>

          <Pressable
            onPress={() => setMode('light')}
            style={{
              flex: 1,
              padding: 12,
              borderRadius: 14,
              backgroundColor: '#FFFFFF',
              borderWidth: 2,
              borderColor: mode === 'light' ? '#F97316' : '#CBD5E1',
              alignItems: 'center',
            }}
          >
            <View style={{ flexDirection: 'row', gap: 4, marginBottom: 6 }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#F97316' }} />
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#0F1E3D' }} />
            </View>
            <Text style={{ color: '#0F1E3D', fontWeight: '800', fontSize: 12 }}>White · Orange · Navy</Text>
            {mode === 'light' ? <Text style={{ color: '#F97316', fontSize: 10, fontWeight: '800', marginTop: 2 }}>Active ✓</Text> : null}
          </Pressable>
        </View>
      </Card>

      {/* Photo Preview & Confirm Modal */}
      <Modal visible={Boolean(previewUri)} transparent animationType="fade" onRequestClose={() => setPreviewUri(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(6, 5, 11, 0.86)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Card style={{ width: '100%', maxWidth: 340, alignItems: 'center', padding: 20 }}>
            <Text style={{ color: C.text, fontSize: 17, fontWeight: '800', marginBottom: 14 }}>Preview Profile Photo</Text>
            {previewUri ? (
              <Image
                source={{ uri: previewUri }}
                style={{ width: 160, height: 160, borderRadius: 80, borderWidth: 2, borderColor: C.primary, marginBottom: 18 }}
              />
            ) : null}
            <Button title="Save Photo" onPress={confirmUploadPhoto} loading={uploadingPhoto} style={{ width: '100%', marginBottom: 10 }} />
            <Button
              title="Cancel"
              variant="secondary"
              onPress={() => {
                setPreviewUri(null);
                setPreviewBase64(null);
              }}
              style={{ width: '100%' }}
            />
          </Card>
        </View>
      </Modal>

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
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>Login & Payment MPIN</Text>
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
              {profile?.hasPin
                ? '6-digit MPIN is active — used to unlock CryptoPe (no OTP) and approve payments.'
                : 'Set a 6-digit MPIN so you can unlock CryptoPe quickly without OTP.'}
            </Text>
          </View>
          <View
            style={{
              backgroundColor: profile?.hasPin ? 'rgba(22,163,74,0.16)' : 'rgba(245,158,11,0.16)',
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 999,
            }}
          >
            <Text style={{ color: profile?.hasPin ? colors.success : colors.warning, fontSize: 10.5, fontWeight: '800' }}>
              {profile?.hasPin ? '● ACTIVE' : '○ NOT SET'}
            </Text>
          </View>
        </View>
        <Button
          title={profile?.hasPin ? 'Change / Reset 6-digit MPIN' : 'Set 6-digit MPIN'}
          onPress={() => router.push('/mpin-lock?mode=setup&from=settings' as any)}
        />
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>Sound effects</Text>
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
              Play CryptoPe signature sound on launch (respects silent mode)
            </Text>
          </View>
          <Switch
            value={soundEffects}
            onValueChange={async (v) => {
              setSoundEffects(v);
              await setSoundEffectsEnabled(v);
            }}
          />
        </View>
      </Card>

      <Card>
        <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>Bank Accounts & UPI</Text>
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4, marginBottom: 12 }}>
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

import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, C, ErrorText, Field, PinPad, Screen, Sub, Title } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

export default function Setup() {
  const { profile, reloadProfile } = useAuth();
  const [step, setStep] = useState<'profile' | 'pin' | 'confirm'>('profile');
  const [name, setName] = useState(profile?.name ?? '');
  const [handle, setHandle] = useState('');
  const [available, setAvailable] = useState<boolean | null>(null);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.payId && profile?.name && !profile.hasPin) setStep('pin');
  }, [profile]);

  // Live Pay ID availability check
  useEffect(() => {
    setAvailable(null);
    if (!/^[a-z0-9._]{3,20}$/.test(handle)) return;
    const t = setTimeout(async () => {
      try {
        const r = await api.get<{ available: boolean }>(`/v1/payid/available?id=${encodeURIComponent(handle)}`);
        setAvailable(r.available);
      } catch {
        /* ignore */
      }
    }, 400);
    return () => clearTimeout(t);
  }, [handle]);

  const saveProfile = async () => {
    setError(null);
    setBusy(true);
    try {
      await api.patch('/v1/me', { name });
      if (!profile?.payId) await api.post('/v1/me/payid', { payId: handle });
      await reloadProfile();
      setStep('pin');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (step === 'pin' && pin.length === 6) setStep('confirm');
  }, [pin, step]);

  useEffect(() => {
    if (step !== 'confirm' || pin2.length !== 6) return;
    if (pin2 !== pin) {
      setError("PINs don't match. Try again.");
      setPin('');
      setPin2('');
      setStep('pin');
      return;
    }
    (async () => {
      setBusy(true);
      setError(null);
      try {
        await api.post('/v1/me/pin', { pin });
        await reloadProfile();
        router.replace('/home');
      } catch (e: any) {
        setError(e.message);
        setPin('');
        setPin2('');
        setStep('pin');
      } finally {
        setBusy(false);
      }
    })();
  }, [pin2, pin, step, reloadProfile]);

  if (step === 'profile') {
    return (
      <Screen>
        <Title>Create your Pay ID</Title>
        <Sub>People can pay you with your Pay ID, phone number or QR code.</Sub>
        <Field label="Full name" value={name} onChangeText={setName} placeholder="As on your PAN card" autoCapitalize="words" />
        {!profile?.payId ? (
          <>
            <Field
              label="Pay ID"
              value={handle}
              onChangeText={(t) => setHandle(t.toLowerCase().replace(/[^a-z0-9._]/g, ''))}
              placeholder="yourname"
              autoCapitalize="none"
              maxLength={20}
            />
            <View style={{ marginTop: -8, marginBottom: 16 }}>
              {handle.length >= 3 ? (
                <Text style={{ color: available === false ? C.danger : available ? C.success : C.muted }}>
                  {handle}@cpay {available === null ? '' : available ? '✓ available' : '✗ taken'}
                </Text>
              ) : null}
            </View>
          </>
        ) : (
          <Text style={{ marginBottom: 16, color: C.muted }}>Pay ID: {profile.payId}</Text>
        )}
        <ErrorText>{error}</ErrorText>
        <Button title="Continue" onPress={saveProfile} loading={busy} disabled={name.trim().length < 2 || (!profile?.payId && !available)} />
      </Screen>
    );
  }

  return (
    <Screen scroll={false}>
      <Title>{step === 'pin' ? 'Set a 6-digit payment PIN' : 'Confirm your PIN'}</Title>
      <Sub>You'll enter this PIN for every payment. Never share it with anyone.</Sub>
      <ErrorText>{error}</ErrorText>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        {step === 'pin' ? <PinPad value={pin} onChange={setPin} /> : <PinPad value={pin2} onChange={setPin2} />}
        {busy ? <Text style={{ textAlign: 'center', color: C.muted }}>Saving…</Text> : null}
      </View>
    </Screen>
  );
}

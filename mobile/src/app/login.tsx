import { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, C, CpLogo, ErrorText, Field, Screen, Sub, Title } from '../components/ui';
import { useAuth } from '../lib/auth';

export default function Login() {
  const { requestOtp, verifyOtp } = useAuth();
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devHint, setDevHint] = useState<string | null>(null);

  const sendOtp = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await requestOtp(phone);
      setDevHint(res.devOtp ? `Test mode OTP: ${res.devOtp}` : null);
      setStep('otp');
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
      await verifyOtp(phone, code);
      router.replace('/');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen style={{ paddingTop: 80 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 28 }}>
        <CpLogo size={48} />
        <View style={{ marginLeft: 12 }}>
          <Text style={{ fontSize: 30, fontWeight: '900', color: C.primary }}>CryptoPe</Text>
          <Text style={{ fontSize: 12, color: C.muted, fontWeight: '600' }}>Global Self-Custody Crypto Payments</Text>
        </View>
      </View>
      {step === 'phone' ? (
        <>
          <Title>Enter your mobile number</Title>
          <Sub>We'll send you a one-time code to verify it.</Sub>
          <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="98765 43210" maxLength={15} autoFocus />
          <ErrorText>{error}</ErrorText>
          <Button title="Send OTP" onPress={sendOtp} loading={busy} disabled={phone.replace(/\D/g, '').length < 10} />
        </>
      ) : (
        <>
          <Title>Enter OTP</Title>
          <Sub>Sent to {phone}</Sub>
          {devHint ? <Text style={{ color: C.warning, marginBottom: 12 }}>{devHint}</Text> : null}
          <Field label="6-digit code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} autoFocus />
          <ErrorText>{error}</ErrorText>
          <Button title="Verify & continue" onPress={verify} loading={busy} disabled={code.length !== 6} />
          <View style={{ height: 12 }} />
          <Button title="Change number" variant="secondary" onPress={() => setStep('phone')} />
        </>
      )}
      <Text style={{ color: C.muted, fontSize: 12, marginTop: 30, textAlign: 'center' }}>
        By continuing you agree to the Terms of Service and Privacy Policy.
      </Text>
    </Screen>
  );
}

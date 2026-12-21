import { useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Button, ErrorText, Field, Screen, Sub, Title } from '../components/ui';
import { parseQr } from '../lib/qr';

export default function Scan() {
  const [permission, requestPermission] = useCameraPermissions();
  const [manualInput, setManualInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  if (Platform.OS === 'web') {
    const onSubmit = () => {
      setError(null);
      const raw = manualInput.trim();
      if (!raw) return;
      const intent = parseQr(raw);
      router.replace({
        pathname: '/pay',
        params: intent
          ? {
              to: intent.to,
              ...(intent.amount ? { amount: intent.amount } : {}),
              ...(intent.asset ? { asset: intent.asset } : {}),
              ...(intent.network ? { network: intent.network } : {}),
              ...(intent.note ? { note: intent.note } : {}),
            }
          : { to: raw },
      });
    };
    return (
      <Screen>
        <Title>Scan & Pay</Title>
        <Sub>Paste a CryptoPe QR link, Pay ID, phone number, or blockchain wallet address to pay.</Sub>
        <Field
          label="Pay ID, QR link, or wallet address"
          value={manualInput}
          onChangeText={setManualInput}
          placeholder="name@cpay or 0x... / T..."
          autoCapitalize="none"
          autoCorrect={false}
        />
        <ErrorText>{error}</ErrorText>
        <Button title="Continue to Pay" onPress={onSubmit} disabled={manualInput.trim().length < 3} />
      </Screen>
    );
  }

  if (!permission) return <View style={{ flex: 1, backgroundColor: '#000' }} />;

  if (!permission.granted) {
    return (
      <Screen>
        <Title>Camera access needed</Title>
        <Sub>Allow camera access to scan payment QR codes.</Sub>
        <Button title="Allow camera" onPress={requestPermission} />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (handled.current) return;
          const intent = parseQr(data);
          if (!intent) {
            setError('Not a valid payment QR code');
            return;
          }
          handled.current = true;
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
          router.replace({
            pathname: '/pay',
            params: {
              to: intent.to,
              ...(intent.amount ? { amount: intent.amount } : {}),
              ...(intent.asset ? { asset: intent.asset } : {}),
              ...(intent.network ? { network: intent.network } : {}),
              ...(intent.note ? { note: intent.note } : {}),
            },
          });
        }}
      />
      <View style={s.overlay} pointerEvents="none">
        <View style={s.frame} />
        <Text style={s.hint}>Point at a CryptoPe or wallet QR code</Text>
        {error ? <Text style={[s.hint, { color: '#FCA5A5' }]}>{error}</Text> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 250, height: 250, borderWidth: 3, borderColor: '#fff', borderRadius: 24 },
  hint: { color: '#fff', marginTop: 24, fontSize: 15, fontWeight: '600', backgroundColor: 'rgba(0,0,0,0.5)', padding: 8, borderRadius: 8, overflow: 'hidden' },
});

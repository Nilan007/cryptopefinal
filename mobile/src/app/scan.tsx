import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Button, Screen, Sub, Title } from '../components/ui';
import { parseQr } from '../lib/qr';

export default function Scan() {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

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
        <Text style={s.hint}>Point at a CryptoPay or wallet QR code</Text>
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


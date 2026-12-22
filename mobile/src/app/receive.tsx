import { useCallback, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { Button, C, Card, Chip, CpLogo, Screen } from '../components/ui';
import { api, ReceiveInfo } from '../lib/api';
import { useAuth } from '../lib/auth';
import { buildPayQr } from '../lib/qr';
import { useTheme } from '../lib/theme';

export default function Receive() {
  const { profile } = useAuth();
  const { colors, isLight } = useTheme();
  const [info, setInfo] = useState<ReceiveInfo | null>(null);
  const [tab, setTab] = useState<'payid' | number>('payid');
  const [copied, setCopied] = useState(false);

  useFocusEffect(
    useCallback(() => {
      api.get<ReceiveInfo>('/v1/wallet/receive').then(setInfo).catch(() => undefined);
    }, []),
  );

  const payQr = profile?.payId ? buildPayQr(profile.payId) : '';
  const addr = typeof tab === 'number' ? info?.addresses[tab] : null;
  const qrValue = addr ? addr.address : payQr;

  const copy = async (v: string) => {
    await Clipboard.setStringAsync(v);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <Screen>
      {info && !info.hasLinkedWallet ? (
        <Card style={{ backgroundColor: 'rgba(139, 92, 246, 0.16)', borderColor: 'rgba(167, 139, 250, 0.42)' }}>
          <Text style={{ fontWeight: '800', color: '#E9D5FF', fontSize: 15 }}>Link a wallet to receive crypto</Text>
          <Text style={{ color: '#C4B5FD', fontSize: 13, marginTop: 4, marginBottom: 12, lineHeight: 19 }}>
            Connect Trust Wallet, MetaMask, or Phantom so payments to {profile?.payId} go directly into your wallet.
          </Text>
          <Button title="Link Wallet" onPress={() => router.push('/wallets')} />
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
        <Chip label="My Pay QR" active={tab === 'payid'} onPress={() => setTab('payid')} />
        {info?.addresses.map((a, i) => (
          <Chip
            key={`${a.network}-${a.asset}`}
            label={a.asset === 'USDT' ? `USDT ${a.network === 'TRON' ? 'TRC20' : 'BEP20'}` : a.asset}
            active={tab === i}
            onPress={() => setTab(i)}
          />
        ))}
      </View>

      {/* PhonePe MY QR Centered Card */}
      <Text style={[s.watermark, { color: isLight ? 'rgba(15, 30, 61, 0.25)' : 'rgba(196, 181, 253, 0.55)' }]}>MY QR</Text>
      <Card style={s.qrCard}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
          <CpLogo size={26} />
          <Text style={{ fontWeight: '800', fontSize: 15, color: colors.text, marginLeft: 8 }}>
            {addr ? addr.label : `${profile?.name ?? 'CryptoPe'} · Self-Custody`}
          </Text>
        </View>

        <View style={[s.qrWrap, isLight && { borderWidth: 1, borderColor: '#E2E8F0' }]}>
          {qrValue ? <QRCode value={qrValue} size={220} /> : null}
          <View style={s.qrCenterLogo}>
            <CpLogo size={42} />
          </View>
        </View>

        <Pressable
          onPress={() => copy(addr ? addr.address : profile?.payId ?? '')}
          style={{ flexDirection: 'row', alignItems: 'center', marginTop: 18 }}
        >
          <Text selectable style={{ color: colors.muted, fontWeight: '700', fontSize: 14, textAlign: 'center' }}>
            {addr ? addr.address : `CryptoPe ID: ${profile?.payId ?? ''}`}
          </Text>
          <Text style={{ marginLeft: 6, color: colors.primary, fontWeight: '800' }}>{copied ? '✓' : '📋'}</Text>
        </Pressable>

        {/* Side-by-side Copy & Share buttons */}
        <View style={s.btnRow}>
          <Pressable
            onPress={() => copy(addr ? addr.address : profile?.payId ?? '')}
            style={({ pressed }) => [
              s.outlineBtn,
              isLight && { backgroundColor: '#FFF7ED', borderColor: '#FDBA74' },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name={copied ? 'checkmark-circle' : 'copy-outline'} size={17} color={isLight ? '#EA580C' : '#E9D5FF'} />
            <Text style={[s.outlineBtnText, isLight && { color: '#EA580C' }]}>{copied ? 'Copied' : 'Copy'}</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              Share.share({
                message: addr
                  ? `My ${addr.label} address: ${addr.address}`
                  : `Pay me on CryptoPe: ${profile?.payId}\n${payQr}`,
              })
            }
            style={({ pressed }) => [
              s.outlineBtn,
              s.shareBtn,
              isLight && { backgroundColor: '#F97316', borderColor: '#EA580C' },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Ionicons name="share-social-outline" size={17} color="#FFFFFF" />
            <Text style={[s.outlineBtnText, { color: '#FFFFFF' }]}>Share</Text>
          </Pressable>
        </View>
      </Card>

      {addr ? (
        <Card style={{ backgroundColor: isLight ? '#FEF2F2' : 'rgba(239, 68, 68, 0.14)', borderColor: isLight ? '#FECACA' : 'rgba(239, 68, 68, 0.38)' }}>
          <Text style={{ color: colors.danger, fontWeight: '700' }}>Send only {addr.asset} on {addr.label}</Text>
          <Text style={{ color: colors.text, marginTop: 4, fontSize: 12 }}>
            Funds arrive directly in your own {addr.walletProvider} wallet on-chain.
          </Text>
        </Card>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  watermark: {
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '900',
    color: 'rgba(196, 181, 253, 0.55)',
    letterSpacing: 4,
    marginBottom: 8,
    marginTop: 4,
  },
  qrCard: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
  },
  qrWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center', padding: 10, backgroundColor: '#fff', borderRadius: 12 },
  qrCenterLogo: {
    position: 'absolute',
    backgroundColor: '#fff',
    padding: 4,
    borderRadius: 12,
  },
  btnRow: { flexDirection: 'row', gap: 12, marginTop: 20, width: '100%' },
  outlineBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.45)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: 'rgba(139, 92, 246, 0.2)',
  },
  shareBtn: {
    backgroundColor: C.primary,
    borderColor: '#A78BFA',
  },
  outlineBtnText: { fontWeight: '800', color: '#FFFFFF', fontSize: 14 },
});

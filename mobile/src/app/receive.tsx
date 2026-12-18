import { useCallback, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import { Button, C, Card, Chip, CpLogo, Screen } from '../components/ui';
import { api, ReceiveInfo } from '../lib/api';
import { useAuth } from '../lib/auth';
import { buildPayQr } from '../lib/qr';

export default function Receive() {
  const { profile } = useAuth();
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
        <Card style={{ backgroundColor: '#F3ECFF', borderColor: '#D8B4FE' }}>
          <Text style={{ fontWeight: '800', color: C.primary }}>Link a wallet to receive crypto</Text>
          <Text style={{ color: C.text, fontSize: 13, marginTop: 4, marginBottom: 12 }}>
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
      <Text style={s.watermark}>MY QR</Text>
      <Card style={s.qrCard}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
          <CpLogo size={26} />
          <Text style={{ fontWeight: '800', fontSize: 15, color: C.text, marginLeft: 8 }}>
            {addr ? addr.label : `${profile?.name ?? 'CryptoPe'} · Self-Custody`}
          </Text>
        </View>

        <View style={s.qrWrap}>
          {qrValue ? <QRCode value={qrValue} size={220} /> : null}
          <View style={s.qrCenterLogo}>
            <CpLogo size={42} />
          </View>
        </View>

        <Pressable
          onPress={() => copy(addr ? addr.address : profile?.payId ?? '')}
          style={{ flexDirection: 'row', alignItems: 'center', marginTop: 18 }}
        >
          <Text selectable style={{ color: C.muted, fontWeight: '700', fontSize: 14, textAlign: 'center' }}>
            {addr ? addr.address : `CryptoPe ID: ${profile?.payId ?? ''}`}
          </Text>
          <Text style={{ marginLeft: 6, color: C.primary, fontWeight: '800' }}>{copied ? '✓' : '📋'}</Text>
        </Pressable>

        {/* Side-by-side Copy & Share buttons (PhonePe style) */}
        <View style={s.btnRow}>
          <Pressable
            onPress={() => copy(addr ? addr.address : profile?.payId ?? '')}
            style={s.outlineBtn}
          >
            <Text style={s.outlineBtnText}>{copied ? '✓ Copied' : '📋 Copy'}</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              Share.share({
                message: addr
                  ? `My ${addr.label} address: ${addr.address}`
                  : `Pay me on CryptoPay: ${profile?.payId}\n${payQr}`,
              })
            }
            style={s.outlineBtn}
          >
            <Text style={s.outlineBtnText}>↗ Share</Text>
          </Pressable>
        </View>
      </Card>

      {addr ? (
        <Card style={{ backgroundColor: '#FEF2F2', borderColor: '#FECACA' }}>
          <Text style={{ color: C.danger, fontWeight: '700' }}>Send only {addr.asset} on {addr.label}</Text>
          <Text style={{ color: C.text, marginTop: 4, fontSize: 12 }}>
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
    fontSize: 28,
    fontWeight: '900',
    color: '#E5E0F0',
    letterSpacing: 3,
    marginBottom: -10,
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
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  outlineBtnText: { fontWeight: '700', color: C.text, fontSize: 14 },
});

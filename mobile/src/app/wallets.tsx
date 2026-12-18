import { useCallback, useMemo, useState } from 'react';
import { Alert, Image, Pressable, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BottomNav, Button, C, Card, Chip, ErrorText, Field, Screen, shortAddr, Sub, Title } from '../components/ui';
import { api, LinkedWallet, Network } from '../lib/api';
import {
  connectWallet,
  disconnectWalletConnect,
  getActiveSession,
  hasWalletConnectProjectId,
  WALLET_APPS,
  WalletProviderId,
} from '../lib/walletConnect';

const CHAINS: { id: Network; label: string; placeholder: string }[] = [
  { id: 'BSC', label: 'BSC (BNB / USDT)', placeholder: '0x...' },
  { id: 'TRON', label: 'TRON (USDT)', placeholder: 'T...' },
  { id: 'SOL', label: 'Solana (SOL)', placeholder: 'Solana address...' },
  { id: 'BTC', label: 'Bitcoin (BTC)', placeholder: 'bc1... or tb1...' },
];

function WalletLogo({ logo, badge, color, size = 40 }: { logo?: string; badge: string; color: string; size?: number }) {
  const [err, setErr] = useState(false);
  if (logo && !err) {
    return (
      <Image
        source={{ uri: logo }}
        onError={() => setErr(true)}
        style={{ width: size, height: size, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: C.border, marginRight: 12 }}
        resizeMode="contain"
      />
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: 12, backgroundColor: color, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
      <Text style={{ color: '#fff', fontWeight: '900', fontSize: 13 }}>{badge}</Text>
    </View>
  );
}

export default function Wallets() {
  const [wallets, setWallets] = useState<LinkedWallet[]>([]);
  const [wcConnected, setWcConnected] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<WalletProviderId | null>(null);
  const [walletSearch, setWalletSearch] = useState('');
  const [chain, setChain] = useState<Network>('BSC');
  const [manualAddr, setManualAddr] = useState('');
  const [manualProvider, setManualProvider] = useState<WalletProviderId>('trust');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [res, session] = await Promise.all([api.get<{ wallets: LinkedWallet[] }>('/v1/wallets'), getActiveSession()]);
      setWallets(res.wallets);
      setWcConnected(session?.peer?.metadata?.name ?? null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const filteredWallets = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    if (!q) return WALLET_APPS;
    return WALLET_APPS.filter((w) => w.name.toLowerCase().includes(q) || w.subtitle.toLowerCase().includes(q));
  }, [walletSearch]);

  const onConnect = async (provider: WalletProviderId) => {
    setError(null);
    setNotice(null);
    setConnecting(provider);
    try {
      const { accounts, walletName } = await connectWallet(provider);
      const res = await api.post<{ wallets: LinkedWallet[] }>('/v1/wallets/link', {
        wallets: accounts.map((a) => ({ ...a, label: walletName })),
      });
      setWallets(res.wallets);
      setWcConnected(walletName);
      setNotice(`Connected ${walletName} (${accounts.map((a) => a.chain).join(', ')})`);
    } catch (e: any) {
      setError(e.message ?? 'Could not connect wallet');
    } finally {
      setConnecting(null);
    }
  };

  const onSaveManual = async () => {
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const appName = WALLET_APPS.find((w) => w.id === manualProvider)?.name ?? 'Wallet';
      const res = await api.post<{ wallets: LinkedWallet[] }>('/v1/wallets/link', {
        wallets: [{ chain, address: manualAddr.trim(), walletProvider: manualProvider, label: appName }],
      });
      setWallets(res.wallets);
      setManualAddr('');
      setNotice(`Linked ${chain} address from ${appName}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const onUnlink = (w: LinkedWallet) => {
    Alert.alert(`Unlink ${w.chain} wallet?`, `Remove ${shortAddr(w.address)} from your Pay ID?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unlink',
        style: 'destructive',
        onPress: async () => {
          try {
            const res = await api.delete<{ wallets: LinkedWallet[] }>(`/v1/wallets/${w.chain}`);
            setWallets(res.wallets);
          } catch (e: any) {
            setError(e.message);
          }
        },
      },
    ]);
  };

  const onDisconnectWc = async () => {
    await disconnectWalletConnect().catch(() => undefined);
    setWcConnected(null);
  };

  const selectedChain = CHAINS.find((c) => c.id === chain) ?? CHAINS[0];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen>
        <Title>Connect Any Crypto Wallet</Title>
        <Sub>
          Connect any wallet via WalletConnect v2. Your keys stay inside your wallet — every payment pops up your wallet for 1-tap approval.
        </Sub>

        {notice ? (
          <Card style={{ backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }}>
            <Text style={{ color: C.success, fontWeight: '700' }}>{notice}</Text>
          </Card>
        ) : null}
        <ErrorText>{error}</ErrorText>

        {/* Linked to Pay ID */}
        <Text style={{ fontWeight: '800', fontSize: 15, color: C.text, marginBottom: 8 }}>Linked to Your Pay ID</Text>
        <Card>
          {wallets.length === 0 ? (
            <Text style={{ color: C.muted }}>No wallet linked yet. Pick any wallet below to connect.</Text>
          ) : (
            wallets.map((w, i) => {
              const app = WALLET_APPS.find((a) => a.id === w.walletProvider);
              return (
                <View
                  key={w.chain}
                  style={[
                    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
                    i > 0 && { borderTopWidth: 1, borderTopColor: C.border },
                  ]}
                >
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 11,
                      backgroundColor: app?.color ?? C.primary,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: 10,
                    }}
                  >
                    <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>{app?.badge ?? w.chain}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: C.text }}>
                      {w.chain} · {w.label || w.walletProvider}
                    </Text>
                    <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{shortAddr(w.address)}</Text>
                  </View>
                  <Pressable onPress={() => onUnlink(w)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={18} color={C.danger} />
                  </Pressable>
                </View>
              );
            })
          )}
          {wcConnected ? (
            <View style={{ borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10, marginTop: 6, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: C.success, fontWeight: '700', fontSize: 12 }}>● Live WalletConnect: {wcConnected}</Text>
              <Pressable onPress={onDisconnectWc}>
                <Text style={{ color: C.muted, fontWeight: '700', fontSize: 12 }}>Disconnect</Text>
              </Pressable>
            </View>
          ) : null}
        </Card>

        {/* All Market Wallets via WalletConnect v2 */}
        <Text style={{ fontWeight: '800', fontSize: 15, color: C.text, marginBottom: 8 }}>
          All Wallets ({WALLET_APPS.length}+ via WalletConnect)
        </Text>
        {!hasWalletConnectProjectId() ? (
          <Card style={{ backgroundColor: '#FFFBEB', borderColor: '#FCD34D' }}>
            <Text style={{ fontWeight: '700', color: C.text }}>Add WalletConnect Project ID for 1-Tap Pairing</Text>
            <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>
              Set EXPO_PUBLIC_WC_PROJECT_ID (free at cloud.reown.com) in mobile/.env, or link your public wallet address below.
            </Text>
          </Card>
        ) : null}

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: '#fff',
            borderRadius: 14,
            paddingHorizontal: 12,
            borderWidth: 1,
            borderColor: C.border,
            marginBottom: 12,
          }}
        >
          <Ionicons name="search" size={18} color={C.muted} style={{ marginRight: 8 }} />
          <TextInput
            value={walletSearch}
            onChangeText={setWalletSearch}
            placeholder="Search Trust, MetaMask, Phantom, OKX, Ledger..."
            placeholderTextColor="#94A3B8"
            style={{ flex: 1, height: 44, fontSize: 14, color: C.text }}
          />
        </View>

        <Card style={{ paddingVertical: 4 }}>
          {filteredWallets.map((app, i) => (
            <Pressable
              key={app.id}
              onPress={() => onConnect(app.id)}
              disabled={connecting !== null}
              style={[
                { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
                i > 0 && { borderTopWidth: 1, borderTopColor: C.border },
              ]}
            >
              <WalletLogo logo={app.logo} badge={app.badge} color={app.color} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', fontSize: 14, color: C.text }}>{app.name}</Text>
                <Text style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>{app.subtitle}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ color: C.primary, fontWeight: '800', fontSize: 12 }}>
                  {connecting === app.id ? 'Opening…' : 'Connect'}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={C.primary} style={{ marginLeft: 2 }} />
              </View>
            </Pressable>
          ))}
        </Card>

        {/* Manual public address linking */}
        <Text style={{ fontWeight: '800', fontSize: 15, color: C.text, marginBottom: 8 }}>Or Link Public Wallet Address</Text>
        <Card>
          <Text style={{ fontWeight: '600', color: C.muted, marginBottom: 8, fontSize: 12 }}>Network</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
            {CHAINS.map((c) => (
              <Chip key={c.id} label={c.label} active={chain === c.id} onPress={() => setChain(c.id)} />
            ))}
          </View>

          <Text style={{ fontWeight: '600', color: C.muted, marginBottom: 8, fontSize: 12 }}>Preferred Wallet App</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
            {(['trust', 'metamask', 'phantom', 'coinbase', 'okx', 'bitget'] as WalletProviderId[]).map((p) => (
              <Chip
                key={p}
                label={WALLET_APPS.find((w) => w.id === p)?.name ?? p}
                active={manualProvider === p}
                onPress={() => setManualProvider(p)}
              />
            ))}
          </View>

          <Field
            label={`${selectedChain.label} Public Address`}
            value={manualAddr}
            onChangeText={setManualAddr}
            placeholder={selectedChain.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Button title={`Link ${chain} Address`} onPress={onSaveManual} loading={saving} disabled={manualAddr.trim().length < 20} />
        </Card>
      </Screen>
      <BottomNav active="wallets" />
    </View>
  );
}

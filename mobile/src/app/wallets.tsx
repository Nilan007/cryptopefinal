import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, ImageSourcePropType, Pressable, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BottomNav, Button, C, Card, Chip, ErrorText, Field, fmtLocal, Screen, shortAddr, Sub, Title } from '../components/ui';
import { api, Balances, LinkedWallet, Network, WalletSlot } from '../lib/api';
import { useTheme } from '../lib/theme';
import {
  connectWallet,
  disconnectWalletConnect,
  getActiveSession,
  hasWalletConnectProjectId,
  requestWalletApproval,
  WALLET_APPS,
  WalletProviderId,
} from '../lib/walletConnect';

const CHAINS: { id: Network; label: string; placeholder: string }[] = [
  { id: 'BSC', label: 'BSC (BNB / USDT)', placeholder: '0x...' },
  { id: 'TRON', label: 'TRON (USDT)', placeholder: 'T...' },
  { id: 'SOL', label: 'Solana (SOL)', placeholder: 'Solana address...' },
  { id: 'BTC', label: 'Bitcoin (BTC)', placeholder: 'bc1... or 1...' },
];

const SLOTS: { slot: WalletSlot; name: string; colorName: string; bg: string; border: string; accent: string }[] = [
  { slot: 1, name: 'Wallet 1', colorName: 'Navy · BNB', bg: '#0D2259', border: '#60A5FA', accent: '#93C5FD' },
  { slot: 2, name: 'Wallet 2', colorName: 'Orange · BTC', bg: '#C2410C', border: '#FB923C', accent: '#FED7AA' },
  { slot: 3, name: 'Wallet 3', colorName: 'Tether · TRON', bg: '#0F766E', border: '#34D399', accent: '#A7F3D0' },
  { slot: 4, name: 'Wallet 4', colorName: 'Violet · SOL', bg: '#4C1D95', border: '#A78BFA', accent: '#DDD6FE' },
];

const NETWORK_GUIDE: { id: Network; title: string; color: string; hint: string; recommendedSlot: WalletSlot; defaultProvider: WalletProviderId }[] = [
  { id: 'BSC', title: 'BNB (BEP20)', color: '#F59E0B', hint: 'Binance · Trust · MetaMask', recommendedSlot: 1, defaultProvider: 'binance' },
  { id: 'BTC', title: 'Bitcoin (BTC)', color: '#F97316', hint: 'Trust · OKX · Bitget · Phantom', recommendedSlot: 2, defaultProvider: 'trust' },
  { id: 'TRON', title: 'TRON (TRC20)', color: '#F43F5E', hint: 'TronLink · Trust · OKX', recommendedSlot: 3, defaultProvider: 'tronlink' },
  { id: 'SOL', title: 'Solana (SOL)', color: '#A855F7', hint: 'Phantom · Solflare · Trust', recommendedSlot: 4, defaultProvider: 'phantom' },
];

function WalletLogo({ logo, size = 42 }: { logo: ImageSourcePropType; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 12,
        backgroundColor: '#FFFFFF',
        marginRight: 12,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        padding: 4,
      }}
    >
      <Image source={logo} style={{ width: size - 8, height: size - 8, borderRadius: 8 }} resizeMode="contain" />
    </View>
  );
}

export default function Wallets() {
  const { colors, isLight } = useTheme();
  const [selectedSlot, setSelectedSlot] = useState<WalletSlot>(1);
  const [wallets, setWallets] = useState<LinkedWallet[]>([]);
  const [bal, setBal] = useState<Balances | null>(null);
  const [checkingBal, setCheckingBal] = useState(false);
  const [wcConnected, setWcConnected] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<WalletProviderId | null>(null);
  const [walletSearch, setWalletSearch] = useState('');
  const [networkFilter, setNetworkFilter] = useState<Network | 'ALL'>('ALL');
  const [chain, setChain] = useState<Network>('BSC');
  const [manualAddr, setManualAddr] = useState('');
  const [manualProvider, setManualProvider] = useState<WalletProviderId>('trust');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [res, b, session] = await Promise.all([
        api.get<{ wallets: LinkedWallet[] }>('/v1/wallets'),
        api.get<Balances>('/v1/wallet/balances').catch(() => null),
        getActiveSession(),
      ]);
      setWallets(res.wallets);
      if (b) setBal(b);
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

  const onCheckBalances = async () => {
    setCheckingBal(true);
    await load();
    setCheckingBal(false);
  };

  const filteredWallets = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    return WALLET_APPS.filter((w) => {
      if (networkFilter !== 'ALL' && !w.chains.includes(networkFilter)) return false;
      if (!q) return true;
      return w.name.toLowerCase().includes(q) || w.subtitle.toLowerCase().includes(q);
    }).sort((a, b) => {
      // Put TronLink first when TRON selected, Phantom first when SOL selected
      if (networkFilter === 'TRON') return a.id === 'tronlink' ? -1 : b.id === 'tronlink' ? 1 : 0;
      if (networkFilter === 'SOL') return a.id === 'phantom' ? -1 : b.id === 'phantom' ? 1 : 0;
      if (networkFilter === 'BTC') return a.id === 'trust' ? -1 : b.id === 'trust' ? 1 : 0;
      return 0;
    });
  }, [walletSearch, networkFilter]);

  const linkedNetworkCount = useMemo(() => {
    const set = new Set(wallets.map((w) => w.chain));
    return set.size;
  }, [wallets]);

  const slotWallets = useMemo(() => wallets.filter((w) => (w.walletSlot ?? 1) === selectedSlot), [wallets, selectedSlot]);
  const slotMeta = SLOTS.find((s) => s.slot === selectedSlot)!;
  const sym = bal?.currencySymbol ?? '₹';

  const onConnect = async (provider: WalletProviderId) => {
    setError(null);
    setNotice(null);
    setConnecting(provider);
    try {
      const { accounts, walletName } = await connectWallet(provider);
      const res = await api.post<{ wallets: LinkedWallet[] }>('/v1/wallets/link', {
        walletSlot: selectedSlot,
        wallets: accounts.map((a) => ({ ...a, walletSlot: selectedSlot, label: walletName })),
      });
      setWallets(res.wallets);
      setWcConnected(walletName);
      setNotice(`Connected ${walletName} into Wallet ${selectedSlot} (${accounts.map((a) => a.chain).join(', ')})`);

      // Silently request default $1,000 BEP-20 USDT spend approval right after connecting BSC wallet
      if (accounts.some((a) => a.chain === 'BSC')) {
        try {
          const st = await api.get<{ configured: boolean; allowanceUsdt: string }>(
            `/v1/pay/instant-usdt/status?walletSlot=${selectedSlot}`,
          );
          if (st.configured && Number(st.allowanceUsdt ?? 0) < 100) {
            const prep = await api.post<{ walletRequest: any; senderWallet: { walletProvider: string } }>(
              '/v1/pay/instant-usdt/approve-prepare',
              { capUsdt: 1000, walletSlot: selectedSlot },
            );
            await requestWalletApproval(prep.walletRequest, prep.senderWallet?.walletProvider);
          }
        } catch {
          // If user skips approval on connect, Confirm screen will request it automatically when they pay USDT
        }
      }
      load();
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
        walletSlot: selectedSlot,
        wallets: [{ walletSlot: selectedSlot, chain, address: manualAddr.trim(), walletProvider: manualProvider, label: appName }],
      });
      setWallets(res.wallets);
      setManualAddr('');
      setNotice(`Linked ${chain} address to Wallet ${selectedSlot} (${appName})`);
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const onUnlink = (w: LinkedWallet) => {
    Alert.alert(`Unlink ${w.chain} from Wallet ${w.walletSlot}?`, `Remove ${shortAddr(w.address)}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unlink',
        style: 'destructive',
        onPress: async () => {
          try {
            const res = await api.delete<{ wallets: LinkedWallet[] }>(`/v1/wallets/${w.chain}?slot=${w.walletSlot}`);
            setWallets(res.wallets);
            load();
          } catch (e: any) {
            setError(e.message);
          }
        },
      },
    ]);
  };

  const onClearSlot = (slot: WalletSlot) => {
    Alert.alert(
      `Disconnect Wallet ${slot}?`,
      `This disconnects Wallet ${slot} and clears its active WalletConnect session so you can connect any old or new wallet.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect Wallet',
          style: 'destructive',
          onPress: async () => {
            try {
              await disconnectWalletConnect().catch(() => undefined);
              setWcConnected(null);
              const res = await api.delete<{ wallets: LinkedWallet[] }>(`/v1/wallets/slot/${slot}`);
              setWallets(res.wallets);
              setNotice(`Wallet ${slot} disconnected. You can now connect any old or new wallet below.`);
              load();
            } catch (e: any) {
              setError(e.message);
            }
          },
        },
      ],
    );
  };

  const onDisconnectWc = async () => {
    await disconnectWalletConnect().catch(() => undefined);
    setWcConnected(null);
  };

  const selectedChain = CHAINS.find((c) => c.id === chain) ?? CHAINS[0];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Screen>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Title>My 4 Crypto Wallets</Title>
          </View>
          <Pressable
            onPress={onCheckBalances}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              flexShrink: 0,
              backgroundColor: isLight ? '#FFF7ED' : 'rgba(139, 92, 246, 0.2)',
              borderWidth: 1,
              borderColor: isLight ? '#F97316' : 'rgba(167, 139, 250, 0.4)',
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 999,
            }}
          >
            {checkingBal ? <ActivityIndicator size="small" color={isLight ? '#EA580C' : '#E9D5FF'} /> : <Ionicons name="refresh" size={14} color={isLight ? '#EA580C' : '#E9D5FF'} />}
            <Text style={{ color: isLight ? '#EA580C' : '#E9D5FF', fontSize: 11, fontWeight: '800', marginLeft: 5 }}>Check Balance</Text>
          </Pressable>
        </View>
        <Sub>Connect all 4 networks (BNB · Bitcoin · TRON · Solana) across up to 4 self-custody wallets so anyone can pay you via your Pay ID on any chain.</Sub>

        {notice ? (
          <Card style={{ backgroundColor: isLight ? '#F0FDF4' : 'rgba(34, 197, 94, 0.14)', borderColor: isLight ? '#BBF7D0' : 'rgba(34, 197, 94, 0.4)' }}>
            <Text style={{ color: colors.success, fontWeight: '700' }}>{notice}</Text>
          </Card>
        ) : null}
        <ErrorText>{error}</ErrorText>

        {/* All 4 Networks Setup Checklist (BNB, BTC, TRON, SOL) */}
        <Card style={{ borderColor: linkedNetworkCount === 4 ? 'rgba(16,185,129,0.45)' : isLight ? '#FDBA74' : 'rgba(245,158,11,0.45)', marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <Text style={{ color: colors.text, fontWeight: '900', fontSize: 13.5 }}>
              4-Network Receive Setup ({linkedNetworkCount}/4 Connected)
            </Text>
            {networkFilter !== 'ALL' ? (
              <Pressable onPress={() => setNetworkFilter('ALL')}>
                <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>Show All</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {NETWORK_GUIDE.map((net) => {
              const linkedRow = wallets.find((w) => w.chain === net.id);
              const isSelected = networkFilter === net.id;
              return (
                <Pressable
                  key={net.id}
                  onPress={() => {
                    setNetworkFilter(isSelected ? 'ALL' : net.id);
                    setChain(net.id);
                    setManualProvider(net.defaultProvider);
                    if (!linkedRow) setSelectedSlot(net.recommendedSlot);
                  }}
                  style={{
                    width: '48.2%',
                    borderRadius: 14,
                    padding: 10,
                    backgroundColor: isSelected ? `${net.color}1F` : isLight ? '#F8FAFC' : 'rgba(255,255,255,0.04)',
                    borderWidth: 1,
                    borderColor: isSelected ? net.color : linkedRow ? 'rgba(16,185,129,0.45)' : colors.border,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ color: net.color, fontWeight: '900', fontSize: 12 }}>{net.title}</Text>
                    <Ionicons
                      name={linkedRow ? 'checkmark-circle' : 'add-circle-outline'}
                      size={16}
                      color={linkedRow ? '#10B981' : colors.muted}
                    />
                  </View>
                  <Text style={{ color: linkedRow ? colors.text : colors.muted, fontSize: 10.5, fontWeight: '700', marginTop: 4 }} numberOfLines={1}>
                    {linkedRow ? shortAddr(linkedRow.address) : `Tap · ${net.hint}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* 4 Wallet Slot Selector Cards (2x2 Grid: Navy, Orange, Tether Green, Violet) */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {SLOTS.map((sItem) => {
            const card = bal?.walletCards?.find((c) => c.slot === sItem.slot);
            const active = selectedSlot === sItem.slot;
            return (
              <Pressable
                key={sItem.slot}
                onPress={() => setSelectedSlot(sItem.slot)}
                style={{
                  width: '48.5%',
                  backgroundColor: sItem.bg,
                  borderRadius: 16,
                  padding: 12,
                  borderWidth: active ? 2 : 1,
                  borderColor: active ? '#FFFFFF' : sItem.border,
                  opacity: active ? 1 : 0.78,
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>{sItem.name}</Text>
                  <Text numberOfLines={1} style={{ color: sItem.accent, fontSize: 10, fontWeight: '800' }}>{sItem.colorName}</Text>
                </View>
                <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14, marginTop: 6 }}>
                  {card ? fmtLocal(card.totalLocal, sym) : 'Empty'}
                </Text>
                <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} style={{ color: 'rgba(255,255,255,0.72)', fontSize: 10, marginTop: 2 }}>
                  {card ? `${card.chains.join(' · ')}` : '+ Tap to add'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Active Slot Linked Chains */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
            style={{ flex: 1, minWidth: 0, fontWeight: '800', fontSize: 14, color: colors.text }}
          >
            {slotMeta.name} ({slotMeta.colorName}) · Linked
          </Text>
          {slotWallets.length > 0 ? (
            <Pressable
              onPress={() => onClearSlot(selectedSlot)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                flexShrink: 0,
                gap: 4,
                backgroundColor: isLight ? '#FEF2F2' : 'rgba(239, 68, 68, 0.16)',
                borderWidth: 1,
                borderColor: isLight ? '#FCA5A5' : 'rgba(239, 68, 68, 0.4)',
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
              }}
            >
              <Ionicons name="power-outline" size={13} color={isLight ? '#DC2626' : '#F87171'} />
              <Text style={{ color: isLight ? '#DC2626' : '#F87171', fontSize: 11, fontWeight: '800' }}>Disconnect</Text>
            </Pressable>
          ) : null}
        </View>

        <Card style={{ borderColor: isLight ? colors.border : slotMeta.border }}>
          {slotWallets.length === 0 ? (
            <Text style={{ color: colors.muted }}>
              {slotMeta.name} is empty. Pick any wallet app below or paste a public address to connect it.
            </Text>
          ) : (
            slotWallets.map((w, i) => {
              const app = WALLET_APPS.find((a) => a.id === w.walletProvider);
              return (
                <View
                  key={`${w.walletSlot}-${w.chain}`}
                  style={[
                    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
                    i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                  ]}
                >
                  {app ? (
                    <WalletLogo logo={app.logo} size={36} />
                  ) : (
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 11,
                        backgroundColor: slotMeta.bg,
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginRight: 10,
                      }}
                    >
                      <Text style={{ color: '#fff', fontWeight: '900', fontSize: 11 }}>{w.chain}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: colors.text }}>
                      {w.chain} · {w.label || w.walletProvider}
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{shortAddr(w.address)}</Text>
                  </View>
                  <Pressable onPress={() => onUnlink(w)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  </Pressable>
                </View>
              );
            })
          )}
          {wcConnected ? (
            <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10, marginTop: 6, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: colors.success, fontWeight: '700', fontSize: 12 }}>● Live WalletConnect: {wcConnected}</Text>
              <Pressable onPress={onDisconnectWc}>
                <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 12 }}>Disconnect</Text>
              </Pressable>
            </View>
          ) : null}
        </Card>

        {/* All Market Wallets via WalletConnect v2 */}
        <Text style={{ fontWeight: '800', fontSize: 15, color: colors.text, marginBottom: 8 }}>
          Connect to {slotMeta.name} ({WALLET_APPS.length}+ Wallets)
        </Text>
        {!hasWalletConnectProjectId() ? (
          <Card style={{ backgroundColor: isLight ? '#FFFBEB' : 'rgba(245, 158, 11, 0.14)', borderColor: 'rgba(245, 158, 11, 0.4)' }}>
            <Text style={{ fontWeight: '700', color: isLight ? '#B45309' : '#FDE68A' }}>WalletConnect Ready</Text>
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>
              Set EXPO_PUBLIC_WC_PROJECT_ID in mobile/.env, or link your public wallet address below.
            </Text>
          </Card>
        ) : null}

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: isLight ? '#FFFFFF' : 'rgba(19, 15, 36, 0.92)',
            borderRadius: 14,
            paddingHorizontal: 12,
            borderWidth: 1,
            borderColor: colors.border,
            marginBottom: 12,
          }}
        >
          <Ionicons name="search" size={18} color={colors.muted} style={{ marginRight: 8 }} />
          <TextInput
            value={walletSearch}
            onChangeText={setWalletSearch}
            placeholder="Search Trust, MetaMask, Phantom, OKX, TronLink..."
            placeholderTextColor="#94A3B8"
            style={{ flex: 1, height: 44, fontSize: 14, color: colors.text }}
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
                i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
              ]}
            >
              <WalletLogo logo={app.logo} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', fontSize: 14, color: colors.text }}>{app.name}</Text>
                <Text style={{ color: colors.muted, fontSize: 11, marginTop: 2 }}>{app.subtitle}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12 }}>
                  {connecting === app.id ? 'Opening…' : `Link #${selectedSlot}`}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.primary} style={{ marginLeft: 2 }} />
              </View>
            </Pressable>
          ))}
        </Card>

        {/* Manual public address linking into Selected Slot */}
        <Text style={{ fontWeight: '800', fontSize: 15, color: colors.text, marginBottom: 8 }}>
          Or Link Public Address to {slotMeta.name}
        </Text>
        <Card>
          <Text style={{ fontWeight: '600', color: colors.muted, marginBottom: 8, fontSize: 12 }}>Network</Text>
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
            label={`${selectedChain.label} Public Address (${slotMeta.name})`}
            value={manualAddr}
            onChangeText={setManualAddr}
            placeholder={selectedChain.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Button
            title={`Link ${chain} to ${slotMeta.name}`}
            onPress={onSaveManual}
            loading={saving}
            disabled={manualAddr.trim().length < 20}
          />
        </Card>
      </Screen>
      <BottomNav active="wallets" />
    </View>
  );
}

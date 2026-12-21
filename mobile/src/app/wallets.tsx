import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, ImageSourcePropType, Pressable, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BottomNav, Button, C, Card, Chip, ErrorText, Field, fmtLocal, Screen, shortAddr, Sub, Title } from '../components/ui';
import { api, Balances, LinkedWallet, Network, WalletSlot } from '../lib/api';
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
  { slot: 1, name: 'Wallet 1', colorName: 'Navy', bg: '#0D2259', border: '#60A5FA', accent: '#93C5FD' },
  { slot: 2, name: 'Wallet 2', colorName: 'Orange', bg: '#C2410C', border: '#FB923C', accent: '#FED7AA' },
  { slot: 3, name: 'Wallet 3', colorName: 'Tether Green', bg: '#0F766E', border: '#34D399', accent: '#A7F3D0' },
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
  const [selectedSlot, setSelectedSlot] = useState<WalletSlot>(1);
  const [wallets, setWallets] = useState<LinkedWallet[]>([]);
  const [bal, setBal] = useState<Balances | null>(null);
  const [checkingBal, setCheckingBal] = useState(false);
  const [wcConnected, setWcConnected] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<WalletProviderId | null>(null);
  const [walletSearch, setWalletSearch] = useState('');
  const [chain, setChain] = useState<Network>('BSC');
  const [manualAddr, setManualAddr] = useState('');
  const [manualProvider, setManualProvider] = useState<WalletProviderId>('trust');
  const [saving, setSaving] = useState(false);
  const [instantStatus, setInstantStatus] = useState<{
    configured: boolean;
    relayerAddress: string | null;
    allowanceUsdt: string;
    balanceUsdt: string;
    enabled: boolean;
  } | null>(null);
  const [capUsdt, setCapUsdt] = useState<number>(500);
  const [approvingInstant, setApprovingInstant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [res, b, session, instRes] = await Promise.all([
        api.get<{ wallets: LinkedWallet[] }>('/v1/wallets'),
        api.get<Balances>('/v1/wallet/balances').catch(() => null),
        getActiveSession(),
        api.get<any>(`/v1/pay/instant-usdt/status?walletSlot=${selectedSlot}`).catch(() => null),
      ]);
      setWallets(res.wallets);
      if (b) setBal(b);
      if (instRes) setInstantStatus(instRes);
      setWcConnected(session?.peer?.metadata?.name ?? null);
    } catch (e: any) {
      setError(e.message);
    }
  }, [selectedSlot]);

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

  const onApproveInstantUsdt = async (targetCap: number) => {
    setApprovingInstant(true);
    setError(null);
    setNotice(null);
    try {
      const prep = await api.post<{
        walletRequest: any;
        senderWallet: { walletProvider: string };
      }>('/v1/pay/instant-usdt/approve-prepare', { capUsdt: targetCap, walletSlot: selectedSlot });
      const res = await requestWalletApproval(prep.walletRequest, prep.senderWallet?.walletProvider);
      if (res.txHash) {
        setNotice(
          targetCap === 0
            ? '1-Tap USDT spending approval revoked (tx submitted).'
            : `1-Tap Instant USDT approved up to $${targetCap} USDT! Future BEP-20 USDT transfers will complete with 1 tap (no wallet popup).`,
        );
        setTimeout(() => load(), 4000);
      }
    } catch (e: any) {
      setError(e?.message || 'Approval cancelled or failed');
    } finally {
      setApprovingInstant(false);
    }
  };

  const filteredWallets = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    if (!q) return WALLET_APPS;
    return WALLET_APPS.filter((w) => w.name.toLowerCase().includes(q) || w.subtitle.toLowerCase().includes(q));
  }, [walletSearch]);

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
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <Title>My 3 Crypto Wallets</Title>
          <Pressable
            onPress={onCheckBalances}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: 'rgba(139, 92, 246, 0.2)',
              borderWidth: 1,
              borderColor: 'rgba(167, 139, 250, 0.4)',
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 999,
            }}
          >
            {checkingBal ? <ActivityIndicator size="small" color="#E9D5FF" /> : <Ionicons name="refresh" size={14} color="#E9D5FF" />}
            <Text style={{ color: '#E9D5FF', fontSize: 11, fontWeight: '700', marginLeft: 5 }}>Check Balance</Text>
          </Pressable>
        </View>
        <Sub>Connect up to 3 self-custody wallets (Navy · Orange · Tether Green), check live balances, and pick any wallet when paying.</Sub>

        {notice ? (
          <Card style={{ backgroundColor: 'rgba(34, 197, 94, 0.14)', borderColor: 'rgba(34, 197, 94, 0.4)' }}>
            <Text style={{ color: '#4ADE80', fontWeight: '700' }}>{notice}</Text>
          </Card>
        ) : null}
        <ErrorText>{error}</ErrorText>

        {/* 3 Wallet Slot Selector Cards (Wallet 1 Navy, Wallet 2 Orange, Wallet 3 Tether Green) */}
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
          {SLOTS.map((sItem) => {
            const card = bal?.walletCards?.find((c) => c.slot === sItem.slot);
            const active = selectedSlot === sItem.slot;
            return (
              <Pressable
                key={sItem.slot}
                onPress={() => setSelectedSlot(sItem.slot)}
                style={{
                  flex: 1,
                  backgroundColor: sItem.bg,
                  borderRadius: 16,
                  padding: 12,
                  borderWidth: active ? 2 : 1,
                  borderColor: active ? '#FFFFFF' : sItem.border,
                  opacity: active ? 1 : 0.72,
                }}
              >
                <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>{sItem.name}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} style={{ color: sItem.accent, fontSize: 10, fontWeight: '700', marginTop: 2 }}>{sItem.colorName}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13, marginTop: 8 }}>
                  {card ? fmtLocal(card.totalLocal, sym) : 'Empty'}
                </Text>
                <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} style={{ color: 'rgba(255,255,255,0.72)', fontSize: 10, marginTop: 2 }}>
                  {card ? `${card.chains.length} chain${card.chains.length > 1 ? 's' : ''}` : '+ Tap to add'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Active Slot Linked Chains */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <Text style={{ fontWeight: '800', fontSize: 15, color: C.text }}>
            {slotMeta.name} ({slotMeta.colorName}) · Linked Networks
          </Text>
          {slotWallets.length > 0 ? (
            <Pressable
              onPress={() => onClearSlot(selectedSlot)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                backgroundColor: 'rgba(239, 68, 68, 0.16)',
                borderWidth: 1,
                borderColor: 'rgba(239, 68, 68, 0.4)',
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
              }}
            >
              <Ionicons name="power-outline" size={13} color="#F87171" />
              <Text style={{ color: '#F87171', fontSize: 11, fontWeight: '800' }}>Disconnect Wallet</Text>
            </Pressable>
          ) : null}
        </View>

        <Card style={{ borderColor: slotMeta.border }}>
          {slotWallets.length === 0 ? (
            <Text style={{ color: C.muted }}>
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
                    i > 0 && { borderTopWidth: 1, borderTopColor: C.border },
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
                    <Text style={{ fontWeight: '800', color: C.text }}>
                      {w.chain} · {w.label || w.walletProvider}
                    </Text>
                    <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{shortAddr(w.address)}</Text>
                  </View>
                  <Pressable onPress={() => onUnlink(w)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={18} color="#F87171" />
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

        {/* ⚡ 1-Tap Instant USDT (BEP-20) Spend Approval Card */}
        {slotWallets.some((w) => w.chain === 'BSC') ? (
          <Card style={{ borderColor: 'rgba(34, 197, 94, 0.4)', backgroundColor: 'rgba(10, 28, 22, 0.85)' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="flash" size={18} color={C.success} />
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 14 }}>1-Tap Instant USDT (BEP-20)</Text>
              </View>
              <View
                style={{
                  backgroundColor: instantStatus?.enabled ? 'rgba(34,197,94,0.2)' : 'rgba(251,191,36,0.2)',
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 999,
                }}
              >
                <Text style={{ color: instantStatus?.enabled ? C.success : '#FDE047', fontSize: 10, fontWeight: '900' }}>
                  {instantStatus?.enabled ? `ACTIVE · $${Number(instantStatus.allowanceUsdt).toFixed(2)}` : 'NOT ENABLED'}
                </Text>
              </View>
            </View>
            <Text style={{ color: C.muted, fontSize: 12, marginTop: 6 }}>
              Approve a spending limit ONCE in your wallet. After that, send BEP-20 USDT anytime inside CryptoPe with just your PIN — zero wallet popup!
            </Text>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, marginBottom: 12 }}>
              {[100, 500, 1000].map((amt) => (
                <Chip key={amt} label={`$${amt} USDT`} active={capUsdt === amt} onPress={() => setCapUsdt(amt)} />
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 2 }}>
                <Button
                  title={
                    approvingInstant
                      ? 'Confirm in Wallet…'
                      : instantStatus?.enabled
                        ? `Update Limit ($${capUsdt})`
                        : `Enable 1-Tap ($${capUsdt})`
                  }
                  onPress={() => onApproveInstantUsdt(capUsdt)}
                  loading={approvingInstant}
                  disabled={!instantStatus?.configured}
                />
              </View>
              {instantStatus?.enabled ? (
                <View style={{ flex: 1 }}>
                  <Button
                    title="Revoke"
                    variant="secondary"
                    onPress={() => onApproveInstantUsdt(0)}
                    disabled={approvingInstant}
                  />
                </View>
              ) : null}
            </View>
            {instantStatus && !instantStatus.configured ? (
              <Text style={{ color: '#FDE68A', fontSize: 11, marginTop: 8 }}>
                Admin setup pending: add BSC_RELAYER_PRIVATE_KEY in Render Environment Variables to activate 1-Tap transfers.
              </Text>
            ) : null}
          </Card>
        ) : null}

        {/* All Market Wallets via WalletConnect v2 */}
        <Text style={{ fontWeight: '800', fontSize: 15, color: C.text, marginBottom: 8 }}>
          Connect to {slotMeta.name} ({WALLET_APPS.length}+ Wallets)
        </Text>
        {!hasWalletConnectProjectId() ? (
          <Card style={{ backgroundColor: 'rgba(245, 158, 11, 0.14)', borderColor: 'rgba(245, 158, 11, 0.4)' }}>
            <Text style={{ fontWeight: '700', color: '#FDE68A' }}>WalletConnect Ready</Text>
            <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>
              Set EXPO_PUBLIC_WC_PROJECT_ID in mobile/.env, or link your public wallet address below.
            </Text>
          </Card>
        ) : null}

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: 'rgba(19, 15, 36, 0.92)',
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
            placeholderTextColor="#7E7899"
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
              <WalletLogo logo={app.logo} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', fontSize: 14, color: C.text }}>{app.name}</Text>
                <Text style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>{app.subtitle}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ color: '#C4B5FD', fontWeight: '800', fontSize: 12 }}>
                  {connecting === app.id ? 'Opening…' : `Link #${selectedSlot}`}
                </Text>
                <Ionicons name="chevron-forward" size={16} color="#C4B5FD" style={{ marginLeft: 2 }} />
              </View>
            </Pressable>
          ))}
        </Card>

        {/* Manual public address linking into Selected Slot */}
        <Text style={{ fontWeight: '800', fontSize: 15, color: C.text, marginBottom: 8 }}>
          Or Link Public Address to {slotMeta.name}
        </Text>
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

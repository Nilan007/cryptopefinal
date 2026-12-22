import { useCallback, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AssetIcon, BottomNav, Button, C, Card, Chip, ErrorText, Field, Screen, shortAddr } from '../components/ui';
import { api, Asset, FiatCurrency, Network, PayoutMethod, PreparedSwap, SwapRecord, TickerItem } from '../lib/api';
import { requestWalletApproval } from '../lib/walletConnect';
import { useTheme } from '../lib/theme';

const ASSET_NETWORKS: Record<Asset, Network[]> = {
  USDT: ['BSC', 'TRON'],
  BNB: ['BSC'],
  BTC: ['BTC'],
  SOL: ['SOL'],
};

type SwapRoute = 'cryptopay' | 'onramp' | 'transak' | 'moonpay';

const ROUTES: { id: SwapRoute; name: string; desc: string; feePct: number; badge: string }[] = [
  { id: 'cryptopay', name: 'CryptoPe Direct (Treasury)', desc: '0% fee · Instant spend approval to Treasury · Admin verified payout', feePct: 0, badge: 'RECOMMENDED' },
  { id: 'onramp', name: 'Onramp.money (India UPI)', desc: 'Instant UPI / IMPS aggregator · FIU-registered partner', feePct: 0.5, badge: 'AGGREGATOR' },
  { id: 'transak', name: 'Transak', desc: 'Global crypto ↔ fiat aggregator', feePct: 1.0, badge: 'AGGREGATOR' },
  { id: 'moonpay', name: 'MoonPay', desc: 'Bank & card conversion aggregator', feePct: 1.5, badge: 'AGGREGATOR' },
];

export default function Swap() {
  const { colors, isLight } = useTheme();
  const [currencies, setCurrencies] = useState<FiatCurrency[]>([]);
  const [assets, setAssets] = useState<TickerItem[]>([]);
  const [treasury, setTreasury] = useState<Record<string, string>>({});
  const [mySwaps, setMySwaps] = useState<SwapRecord[]>([]);
  const [savedPayouts, setSavedPayouts] = useState<PayoutMethod[]>([]);

  const [route, setRoute] = useState<SwapRoute>('cryptopay');
  const [asset, setAsset] = useState<Asset>('USDT');
  const [network, setNetwork] = useState<Network>('BSC');
  const [fiat, setFiat] = useState('INR');
  const [fiatSearch, setFiatSearch] = useState('');
  const [amount, setAmount] = useState('100');
  const [payoutDetails, setPayoutDetails] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingPrep, setPendingPrep] = useState<PreparedSwap | null>(null);
  const [manualTxHash, setManualTxHash] = useState('');

  const load = useCallback(async () => {
    try {
      const [cfg, sw, pm] = await Promise.all([
        api.get<{ currencies: FiatCurrency[]; assets: TickerItem[]; treasury: Record<string, string> }>('/v1/swaps/currencies'),
        api.get<{ items: SwapRecord[] }>('/v1/swaps'),
        api.get<{ items: PayoutMethod[] }>('/v1/payout-methods').catch(() => ({ items: [] })),
      ]);
      setCurrencies(cfg.currencies);
      setAssets(cfg.assets);
      setTreasury(cfg.treasury);
      setMySwaps(sw.items);
      setSavedPayouts(pm.items);
      if (pm.items.length && !payoutDetails) {
        const def = pm.items[0];
        setPayoutDetails(def.upiId || `${def.bankName ?? ''} ${def.accountNumber ?? ''} ${def.routingCode ?? ''}`.trim());
      }
    } catch (e: any) {
      setError(e.message);
    }
  }, [payoutDetails]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const networkOptions = ASSET_NETWORKS[asset];
  const activeNetwork = networkOptions.includes(network) ? network : networkOptions[0];
  const activeCurrency = currencies.find((c) => c.code === fiat) ?? { code: 'INR', name: 'Indian Rupee', symbol: '₹', flag: '🇮🇳', perUsd: 86.8 };
  const assetTicker = assets.find((a) => a.asset === asset);
  const liveRate =
    activeCurrency.code === 'INR' && assetTicker?.inr
      ? assetTicker.inr
      : (assetTicker?.usd ?? (asset === 'USDT' ? 1 : 0)) * activeCurrency.perUsd;

  const selectedRoute = ROUTES.find((r) => r.id === route) ?? ROUTES[0];
  const num = Number(amount) || 0;
  const grossFiat = num * liveRate;
  const feeFiat = grossFiat * (selectedRoute.feePct / 100);
  const receiveFiat = Math.max(0, grossFiat - feeFiat);
  const treasuryAddr = treasury[activeNetwork] ?? '';

  const filteredCurrencies = useMemo(() => {
    const q = fiatSearch.trim().toLowerCase();
    if (!q) return currencies;
    return currencies.filter((c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));
  }, [currencies, fiatSearch]);

  const submitToBackend = async (prep: PreparedSwap, txHash?: string) => {
    const rec = await api.post<SwapRecord>('/v1/swaps/submit', {
      asset: prep.quote.asset,
      network: prep.quote.network,
      amount: prep.quote.amount,
      fiatCurrency: prep.quote.fiatCurrency,
      payoutDetails: payoutDetails.trim() || undefined,
      txHash: txHash?.trim() || undefined,
      fromAddress: prep.senderWallet?.address,
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    setPendingPrep(null);
    setManualTxHash('');
    setNotice(
      rec.treasuryVerified
        ? `Swap ${rec.cpaySwapId} verified on-chain! Admin will confirm payout.`
        : `Swap ${rec.cpaySwapId} submitted to Admin Panel for treasury verification.`,
    );
    await load();
  };

  const executeSwap = async () => {
    setError(null);
    setNotice(null);

    // Aggregator route (Onramp / Transak / MoonPay)
    if (route !== 'cryptopay') {
      let url = '';
      if (route === 'onramp') {
        url = `https://onramp.money/main/sell/?coinCode=${asset.toLowerCase()}&fiatAmount=${Math.round(receiveFiat)}`;
      } else if (route === 'transak') {
        url = `https://global.transak.com/?productsAvailed=SELL&cryptoCurrencyCode=${asset}&fiatCurrency=${activeCurrency.code}`;
      } else {
        url = `https://www.moonpay.com/sell/${asset.toLowerCase()}`;
      }
      Linking.openURL(url);
      return;
    }

    // CryptoPay Direct (Treasury Wallet via Wallet Spend Approval)
    setBusy(true);
    try {
      const prep = await api.post<PreparedSwap>('/v1/swaps/prepare', {
        asset,
        network: activeNetwork,
        amount,
        fiatCurrency: activeCurrency.code,
        payoutDetails: payoutDetails.trim() || undefined,
      });
      const approval = await requestWalletApproval(prep.walletRequest, prep.senderWallet?.walletProvider);
      if (approval.mode === 'walletconnect' && approval.txHash) {
        await submitToBackend(prep, approval.txHash);
        return;
      }
      setPendingPrep(prep);
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setError(e?.message || 'Swap approval cancelled or failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: colors.navy }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
            hitSlop={10}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: 'rgba(255,255,255,0.12)',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.22)',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Ionicons name="arrow-back" size={19} color="#FFFFFF" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900' }} numberOfLines={1}>
              Swap Crypto ↔ Money
            </Text>
            <Text style={{ color: '#CBD5E1', fontSize: 11.5, marginTop: 2 }} numberOfLines={1}>
              25 Global Currencies · CryptoPe Direct (0% Fee) or Aggregators
            </Text>
          </View>
        </View>
      </SafeAreaView>

      <Screen>
        {notice ? (
          <Card style={{ backgroundColor: isLight ? '#F0FDF4' : 'rgba(34, 197, 94, 0.14)', borderColor: isLight ? '#BBF7D0' : 'rgba(34, 197, 94, 0.35)' }}>
            <Text style={{ color: colors.success, fontWeight: '700' }}>{notice}</Text>
          </Card>
        ) : null}
        <ErrorText>{error}</ErrorText>

        {/* Crypto & Currency Selection */}
        <Card>
          <Text style={[s.sectionLabel, { color: colors.text }]}>1. Select Crypto & Network</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
            {(['USDT', 'BNB', 'BTC', 'SOL'] as Asset[]).map((a) => (
              <Chip
                key={a}
                label={a}
                active={asset === a}
                onPress={() => {
                  setAsset(a);
                  setNetwork(ASSET_NETWORKS[a][0]);
                }}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
            {networkOptions.map((n) => (
              <Chip key={n} label={n} active={activeNetwork === n} onPress={() => setNetwork(n)} />
            ))}
          </View>

          <Field
            label={`Amount to swap (${asset})`}
            value={amount}
            onChangeText={(t) => setAmount(t.replace(',', '.').replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            style={{ fontSize: 24, fontWeight: '900', height: 56 }}
          />

          <Text style={[s.sectionLabel, { color: colors.text }]}>2. Receive Currency (Top 25 Currencies)</Text>
          <View style={[s.searchBox, isLight && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' }]}>
            <Ionicons name="search" size={16} color={colors.muted} style={{ marginRight: 6 }} />
            <TextInput
              value={fiatSearch}
              onChangeText={setFiatSearch}
              placeholder="Search INR, AED, USD, EUR, GBP, SGD, SAR..."
              placeholderTextColor="#94A3B8"
              style={{ flex: 1, height: 38, fontSize: 13, color: colors.text }}
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 8, gap: 8 }}>
            {filteredCurrencies.map((c) => {
              const active = c.code === activeCurrency.code;
              return (
                <Pressable
                  key={c.code}
                  onPress={() => setFiat(c.code)}
                  style={[
                    s.fiatPill,
                    isLight && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' },
                    active && { backgroundColor: colors.primary, borderColor: colors.primary },
                  ]}
                >
                  <Text style={{ fontSize: 14 }}>{c.flag}</Text>
                  <Text style={{ fontWeight: '800', fontSize: 13, color: active ? '#fff' : colors.text, marginLeft: 5 }}>{c.code}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={[s.payoutBox, isLight && { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 12, color: colors.muted, fontWeight: '700' }}>
                You receive ({activeCurrency.flag} {activeCurrency.name})
              </Text>
              <AssetIcon asset={asset} size={22} logo={assetTicker?.logo} />
            </View>
            <Text style={{ fontSize: 28, fontWeight: '900', color: colors.success, marginTop: 4 }}>
              {activeCurrency.symbol}
              {receiveFiat.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })} {activeCurrency.code}
            </Text>
            <Text style={{ fontSize: 11, color: colors.muted, marginTop: 4 }}>
              1 {asset} ≈ {activeCurrency.symbol}
              {liveRate.toLocaleString('en-IN', { maximumFractionDigits: 2 })} {activeCurrency.code} · Fee ({selectedRoute.feePct}%): {activeCurrency.symbol}
              {feeFiat.toFixed(2)}
            </Text>
          </View>

          {/* Saved Bank / UPI Payout Accounts */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <Text style={[s.sectionLabel, { color: colors.text }]}>3. Payout Bank / UPI</Text>
            <Pressable onPress={() => router.push('/bank-accounts')}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>+ Manage Bank / UPI</Text>
            </Pressable>
          </View>
          {savedPayouts.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 10 }}>
              {savedPayouts.map((pm) => {
                const val = pm.upiId || `${pm.bankName ?? ''} ${pm.accountNumber ?? ''} ${pm.routingCode ?? ''}`.trim();
                return (
                  <Chip key={pm.id} label={`${pm.countryCode} · ${pm.methodType} (${pm.upiId ?? pm.bankName ?? pm.accountHolder})`} active={payoutDetails === val} onPress={() => setPayoutDetails(val)} />
                );
              })}
            </ScrollView>
          ) : null}

          <Field
            value={payoutDetails}
            onChangeText={setPayoutDetails}
            placeholder={activeCurrency.code === 'INR' ? 'yourname@upi or Bank A/C + IFSC' : 'IBAN / SWIFT / Bank account details'}
            autoCapitalize="none"
          />
        </Card>

        {/* Conversion Method: CryptoPay Direct OR Aggregators */}
        <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text, marginBottom: 8 }}>4. Choose Swap Provider (CryptoPe or Aggregator)</Text>
        <Card style={{ paddingVertical: 4 }}>
          {ROUTES.map((r, i) => (
            <Pressable
              key={r.id}
              onPress={() => setRoute(r.id)}
              style={[s.provRow, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}
            >
              <Ionicons
                name={route === r.id ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={route === r.id ? colors.primary : colors.muted}
              />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontWeight: '800', color: colors.text }}>{r.name}</Text>
                  <View style={{ backgroundColor: r.id === 'cryptopay' ? 'rgba(34, 197, 94, 0.2)' : colors.primaryLight, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                    <Text style={{ fontSize: 9, fontWeight: '800', color: r.id === 'cryptopay' ? colors.success : colors.primary }}>{r.badge}</Text>
                  </View>
                </View>
                <Text style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{r.desc}</Text>
              </View>
              <Text style={{ fontSize: 12, fontWeight: '800', color: r.feePct === 0 ? C.success : C.primary }}>
                {r.feePct === 0 ? '0% Fee' : `${r.feePct}%`}
              </Text>
            </Pressable>
          ))}
        </Card>

        {route === 'cryptopay' ? (
          <View style={s.treasuryBox}>
            <Text style={{ fontSize: 11, fontWeight: '800', color: C.navy }}>🏦 CryptoPe Treasury Wallet ({activeNetwork})</Text>
            <Text style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
              {treasuryAddr ? shortAddr(treasuryAddr) : `Not configured for ${activeNetwork} yet`}
            </Text>
          </View>
        ) : null}

        <Button
          title={
            route === 'cryptopay'
              ? busy
                ? 'Waiting for Wallet Approval…'
                : `Approve & Swap via CryptoPe (${amount || '0'} ${asset} → ${activeCurrency.code})`
              : `Continue via ${selectedRoute.name}`
          }
          onPress={executeSwap}
          loading={busy}
          disabled={num <= 0 || (route === 'cryptopay' && !treasuryAddr)}
        />

        {pendingPrep ? (
          <Card style={{ borderColor: C.primary, borderWidth: 1.5, marginTop: 14 }}>
            <Text style={{ fontWeight: '800', fontSize: 15, color: C.text }}>Confirm Treasury Transfer</Text>
            <Text style={{ color: C.muted, fontSize: 12, marginTop: 4, marginBottom: 10 }}>
              Paste the transaction hash after approving in your wallet so CryptoPay verifies receipt on-chain immediately.
            </Text>
            <Field label="Transaction Hash" value={manualTxHash} onChangeText={setManualTxHash} placeholder="0x... or txid" autoCapitalize="none" autoCorrect={false} />
            <Button
              title="Submit & Verify On-Chain"
              onPress={async () => {
                setBusy(true);
                try {
                  await submitToBackend(pendingPrep, manualTxHash);
                } catch (e: any) {
                  setError(e.message);
                } finally {
                  setBusy(false);
                }
              }}
              loading={busy}
            />
          </Card>
        ) : null}

        {/* User's Swap History */}
        <Text style={{ fontSize: 15, fontWeight: '800', color: C.text, marginTop: 16, marginBottom: 8 }}>Your CryptoPe Swaps</Text>
        <Card style={{ paddingVertical: 4 }}>
          {mySwaps.length === 0 ? <Text style={{ color: C.muted, padding: 12 }}>No swap requests yet</Text> : null}
          {mySwaps.map((sw, i) => (
            <View key={sw.id} style={[{ paddingVertical: 12 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.border }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontWeight: '800', color: C.text }}>
                  {sw.cryptoAmount} {sw.asset} → {sw.fiatSymbol}
                  {sw.fiatAmount.toLocaleString('en-IN')} {sw.fiatCurrency}
                </Text>
                <Text style={{ fontSize: 11, fontWeight: '800', color: sw.status === 'COMPLETED' ? C.success : sw.status === 'FAILED' ? C.danger : C.primary }}>
                  {sw.status}
                </Text>
              </View>
              <Text style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>
                {sw.cpaySwapId} · {sw.network} · {sw.treasuryVerified ? 'Treasury Verified ✓' : sw.verifyMessage || 'Pending verification'}
              </Text>
            </View>
          ))}
        </Card>
      </Screen>
      <BottomNav active="swap" />
    </View>
  );
}

const s = StyleSheet.create({
  sectionLabel: { fontWeight: '800', color: C.text, fontSize: 13, marginBottom: 8 },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.bg, borderRadius: 12, paddingHorizontal: 10, borderWidth: 1, borderColor: C.border },
  fiatPill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.border },
  fiatPillActive: { backgroundColor: C.navy, borderColor: C.navy },
  payoutBox: { backgroundColor: 'rgba(34, 197, 94, 0.14)', borderRadius: 14, padding: 14, marginTop: 6, marginBottom: 14, borderWidth: 1, borderColor: 'rgba(34, 197, 94, 0.35)' },
  treasuryBox: { backgroundColor: C.card, borderRadius: 12, padding: 10, marginBottom: 12, borderWidth: 1, borderColor: C.border },
  provRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
});

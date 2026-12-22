import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import QRCode from 'react-native-qrcode-svg';
import { Button, C, ErrorText, shortAddr, WaveBackground } from '../components/ui';
import { api, Balances } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';
import { requestWalletApproval } from '../lib/walletConnect';

type CoinOpt = { coin: 'USDT' | 'BNB'; network: 'BSC' | 'TRON'; label: string; enabled: boolean };
type ActiveTab = 'buy' | 'redeem';

function statusColor(status: string) {
  const s = (status || '').toUpperCase();
  if (s === 'APPROVED' || s === 'PAID') return '#10B981';
  if (s === 'REJECTED' || s === 'EXPIRED' || s === 'AMOUNT_MISMATCH') return '#F43F5E';
  return '#F59E0B';
}

export default function XautInvestmentPage() {
  const { profile } = useAuth();
  const { colors, isLight } = useTheme();
  const [tab, setTab] = useState<ActiveTab>('buy');
  const [overview, setOverview] = useState<any>(null);
  const [wallet, setWallet] = useState<any>(null);
  const [balances, setBalances] = useState<Balances | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Buy state
  const [amountInput, setAmountInput] = useState('');
  const [selectedCoin, setSelectedCoin] = useState<{ coin: 'USDT' | 'BNB'; network: 'BSC' | 'TRON' }>({
    coin: 'USDT',
    network: 'BSC',
  });
  const [quote, setQuote] = useState<any>(null);
  const [countdown, setCountdown] = useState(0);
  const [txHash, setTxHash] = useState('');
  const [sendingAddr, setSendingAddr] = useState('');
  const [payoutAddr, setPayoutAddr] = useState('');
  const [payoutUpi, setPayoutUpi] = useState('');
  const [screenshotBase64, setScreenshotBase64] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [walletPaying, setWalletPaying] = useState(false);

  // Redeem state
  const [selectedLotId, setSelectedLotId] = useState<string | null>(null);
  const [redeemXautInput, setRedeemXautInput] = useState('');
  const [redeemCryptoAddr, setRedeemCryptoAddr] = useState('');
  const [redeemUpi, setRedeemUpi] = useState('');
  const [redeemPin, setRedeemPin] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  const load = useCallback(async () => {
    try {
      const [ov, wl, bal] = await Promise.all([
        api.get<any>('/v1/gold/overview'),
        api.get<any>('/v1/gold/wallet').catch(() => null),
        api.get<Balances>('/v1/wallet/balances').catch(() => null),
      ]);
      setOverview(ov);
      if (wl) setWallet(wl);
      if (bal) setBalances(bal);

      const defaultAddr =
        bal?.linkedWallets?.find((w) => w.chain === 'BSC')?.address ??
        bal?.linkedWallets?.[0]?.address ??
        '';
      const defaultUpi =
        profile?.defaultPayout?.upiId ??
        profile?.payoutMethods?.find((m) => m.upiId)?.upiId ??
        profile?.payId ??
        '';

      if (defaultAddr) {
        setSendingAddr((prev) => prev || defaultAddr);
        setPayoutAddr((prev) => prev || defaultAddr);
        setRedeemCryptoAddr((prev) => prev || defaultAddr);
      }
      if (defaultUpi) {
        setPayoutUpi((prev) => prev || defaultUpi);
        setRedeemUpi((prev) => prev || defaultUpi);
      }
      if (wl?.lots?.length && !selectedLotId) {
        const first = wl.lots[0];
        setSelectedLotId(first.id);
        if (first.payoutAddress) setRedeemCryptoAddr((prev) => prev || first.payoutAddress);
        if (first.payoutUpi) setRedeemUpi((prev) => prev || first.payoutUpi);
      }
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, [profile?.defaultPayout?.upiId, profile?.payId, profile?.payoutMethods, selectedLotId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Quote countdown timer
  useEffect(() => {
    if (!quote?.expiresAt) {
      setCountdown(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.floor((new Date(quote.expiresAt).getTime() - Date.now()) / 1000));
      setCountdown(left);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [quote?.expiresAt]);

  const sym = overview?.currencySymbol ?? '₹';
  const xautBuyPrice = Number(overview?.xautBuyPriceLocal ?? 0);
  const xautSellPrice = Number(overview?.xautSellPriceLocal ?? 0);
  const xautUsd = Number(overview?.xautUsd ?? 0);
  const chg = Number(overview?.xautChange1h ?? overview?.xautChange24h ?? 0);
  const chgUp = chg >= 0;

  // Live preview of XAUt units to be allotted
  const previewXaut = useMemo(() => {
    const amt = Number(amountInput);
    if (!Number.isFinite(amt) || amt <= 0 || xautBuyPrice <= 0) return 0;
    const taxMult = 1 + Number(overview?.taxPct ?? 0) / 100;
    const preTax = amt / taxMult;
    return Math.floor((preTax / xautBuyPrice) * 1e6) / 1e6;
  }, [amountInput, xautBuyPrice, overview?.taxPct]);

  // Combined Recent 5 Transactions ONLY (hide > 5 as requested)
  const recentFive = useMemo(() => {
    const deps = (wallet?.deposits ?? []).map((d: any) => ({
      id: `dep-${d.id}`,
      kind: 'BUY' as const,
      ref: d.cpay_gold_id,
      xaut: Number(d.xaut_units ?? 0),
      yieldXaut: 0,
      localAmt: Number(d.local_amount ?? 0),
      coin: `${d.coin} · ${d.network}`,
      status: d.status,
      createdAt: d.created_at,
    }));
    const rdms = (wallet?.redemptions ?? []).map((r: any) => ({
      id: `rdm-${r.id}`,
      kind: 'REDEEM' as const,
      ref: r.cpay_redeem_id,
      xaut: Number(r.xaut_units ?? 0),
      yieldXaut: Number(r.yield_xaut ?? 0),
      localAmt: Number(r.net_local ?? 0),
      coin: `${r.coin} · ${r.network}`,
      status: r.status,
      createdAt: r.created_at,
    }));
    return [...deps, ...rdms]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 5);
  }, [wallet?.deposits, wallet?.redemptions]);

  const totalTxCount = (wallet?.deposits?.length ?? 0) + (wallet?.redemptions?.length ?? 0);

  const handleLockQuote = async () => {
    setError(null);
    const amt = Number(amountInput);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError(`Enter an investment amount (min ${sym}${overview?.minLocal ?? 10})`);
      return;
    }
    if (!payoutAddr.trim() || payoutAddr.trim().length < 16) {
      setError('Enter your Crypto Wallet Address for refunds/payouts.');
      return;
    }
    if (!payoutUpi.trim() || !payoutUpi.includes('@')) {
      setError('Enter your valid UPI ID (e.g. name@upi) so admin can record it against your investment.');
      return;
    }
    setBusy(true);
    try {
      if (!overview?.termsAccepted) {
        await api.post('/v1/gold/terms/accept', {});
      }
      const qRes = await api.post<any>('/v1/gold/quote', {
        countryCode: overview?.countryCode,
        coin: selectedCoin.coin,
        network: selectedCoin.network,
        localAmount: amt,
      });
      setQuote(qRes);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handlePayWithConnectedWallet = async () => {
    if (!quote) return;
    setWalletPaying(true);
    setError(null);
    try {
      const prepared = await api.post<any>('/v1/pay/prepare', {
        to: quote.receivingAddress,
        asset: quote.coin,
        network: quote.network,
        amount: String(quote.coinAmount),
        note: `XAUt Investment ${Number(quote.xautUnits ?? 0).toFixed(6)} XAUt`,
      });
      const res = await requestWalletApproval(prepared.walletRequest);
      if (res.txHash) {
        setTxHash(res.txHash);
        Alert.alert(
          'Payment Broadcast ✓',
          'Your transaction hash has been filled automatically. Tap "Submit for Admin Approval" below to complete your XAUt allotment!',
        );
      }
    } catch (e: any) {
      Alert.alert('Wallet Payment', e.message || 'You can also send manually to the Treasury address and paste the Tx Hash below.');
    } finally {
      setWalletPaying(false);
    }
  };

  const handlePickScreenshot = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.6,
      base64: true,
    });
    if (!res.canceled && res.assets[0]?.base64) {
      setScreenshotBase64(`data:image/jpeg;base64,${res.assets[0].base64}`);
    }
  };

  const handleSubmitDeposit = async () => {
    if (!quote) return;
    setError(null);
    if (txHash.trim().length < 16) {
      setError('Enter the blockchain transaction hash after sending funds to the Treasury Wallet.');
      return;
    }
    if (sendingAddr.trim().length < 16 || payoutAddr.trim().length < 16) {
      setError('Enter valid Sending & Crypto Payout addresses.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<any>('/v1/gold/deposits', {
        quoteId: quote.quoteId,
        txHash: txHash.trim(),
        sendingAddress: sendingAddr.trim(),
        payoutAddress: payoutAddr.trim(),
        payoutUpi: payoutUpi.trim() || undefined,
        screenshotBase64: screenshotBase64 ?? undefined,
        idempotencyKey: `xaut-dep-${quote.quoteId}`,
      });
      Alert.alert(
        'XAUt Purchase Submitted ✓',
        `${res.cpayGoldId}\n\nAllotted (Pending Approval): ${Number(res.xautUnits ?? quote.xautUnits ?? 0).toFixed(6)} XAUt\n\nAll purchases are backed 1:1 with real XAUt on our Treasury Wallet. Admin verification & approval takes up to 24 hours.`,
      );
      setQuote(null);
      setAmountInput('');
      setTxHash('');
      setScreenshotBase64(null);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const selectedLot = (wallet?.lots ?? []).find((l: any) => l.id === selectedLotId) ?? wallet?.lots?.[0] ?? null;

  const handleRequestRedeem = async () => {
    if (!selectedLot) {
      setError('No active XAUt holdings available to redeem.');
      return;
    }
    const units = Number(redeemXautInput);
    if (!Number.isFinite(units) || units <= 0 || units > Number(selectedLot.availableXaut ?? 0) + 1e-6) {
      setError(`Enter a valid XAUt amount up to ${Number(selectedLot.availableXaut ?? 0).toFixed(6)} XAUt.`);
      return;
    }
    if (profile?.hasPin && redeemPin.trim().length < 4) {
      setError('Enter your 6-digit PIN to confirm redemption.');
      return;
    }
    setRedeeming(true);
    setError(null);
    try {
      const res = await api.post<any>('/v1/gold/redeem', {
        lotId: selectedLot.id,
        xautUnits: units,
        payoutAddress: redeemCryptoAddr.trim() || selectedLot.payoutAddress,
        payoutUpi: redeemUpi.trim() || selectedLot.payoutUpi || undefined,
        pin: redeemPin.trim() || undefined,
        idempotencyKey: `xaut-rdm-${selectedLot.id}-${Date.now()}`,
      });
      Alert.alert(
        'Redemption Requested ✓',
        `${res.cpayRedeemId}\n\nPrincipal: ${Number(res.xautUnits ?? units).toFixed(6)} XAUt\nAPY Yield (${res.apyPct ?? 0}% · ${res.daysHeld ?? 0}d): +${Number(res.yieldXaut ?? 0).toFixed(6)} XAUt\nEst. Payout: ${sym}${Number(res.netLocal ?? 0).toLocaleString('en-IN')}\n\nAdmin verification & manual payout takes up to 24 hours.`,
      );
      setRedeemXautInput('');
      setRedeemPin('');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRedeeming(false);
    }
  };

  const cardBg = isLight ? '#FFFFFF' : 'rgba(18, 15, 34, 0.92)';
  const cardBorder = isLight ? '#E2E8F0' : 'rgba(245, 158, 11, 0.28)';
  const subCardBg = isLight ? '#F8FAFC' : 'rgba(255, 255, 255, 0.05)';
  const inputBg = isLight ? '#F8FAFC' : 'rgba(10, 8, 22, 0.85)';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {!isLight ? <WaveBackground /> : null}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Header with Back Button */}
        <View style={s.header}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
            hitSlop={10}
            style={[s.circleBtn, { backgroundColor: subCardBg, borderColor: colors.border }]}
          >
            <Ionicons name="arrow-back" size={19} color={colors.text} />
          </Pressable>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '900' }}>XAUt Investment</Text>
            <Text style={{ color: '#F59E0B', fontSize: 11, fontWeight: '700' }}>
              Tether Gold · Up to 8.99% APY Daily
            </Text>
          </View>
          <Pressable
            onPress={load}
            hitSlop={10}
            style={[s.circleBtn, { backgroundColor: subCardBg, borderColor: colors.border }]}
          >
            <Ionicons name="refresh" size={17} color="#F59E0B" />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 42 }}
          refreshControl={
            <RefreshControl
              tintColor="#F59E0B"
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }
        >
          <ErrorText>{error}</ErrorText>

          {/* 1. Live XAUt Price & User Holdings Hero Card */}
          <View style={[s.heroCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={s.xautIconWrap}>
                  {overview?.xautLogo ? (
                    <Image source={{ uri: overview.xautLogo }} style={{ width: 32, height: 32, borderRadius: 16 }} />
                  ) : (
                    <Ionicons name="logo-bitcoin" size={22} color="#F59E0B" />
                  )}
                </View>
                <View>
                  <Text style={{ color: colors.text, fontSize: 15, fontWeight: '900' }}>Tether Gold (XAUt)</Text>
                  <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '700' }}>
                    1 XAUt = 1 Troy Oz (31.10g 24K)
                  </Text>
                </View>
              </View>
              <View
                style={{
                  backgroundColor: chgUp ? 'rgba(16,185,129,0.16)' : 'rgba(244,63,94,0.16)',
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 999,
                }}
              >
                <Text style={{ color: chgUp ? '#10B981' : '#F43F5E', fontSize: 10.5, fontWeight: '900' }}>
                  {chgUp ? '▲' : '▼'} {Math.abs(chg).toFixed(2)}%
                </Text>
              </View>
            </View>

            {/* Live XAUt Rate */}
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 14 }}>
              <View>
                <Text style={{ color: colors.muted, fontSize: 10.5, fontWeight: '700' }}>LIVE 1 XAUt RATE</Text>
                <Text style={{ color: colors.text, fontSize: 26, fontWeight: '900', marginTop: 2 }}>
                  {xautBuyPrice > 0 ? `${sym}${xautBuyPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : 'Loading...'}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: colors.muted, fontSize: 10.5, fontWeight: '700' }}>USD SPOT</Text>
                <Text style={{ color: '#F59E0B', fontSize: 15, fontWeight: '900', marginTop: 2 }}>
                  {xautUsd > 0 ? `$${xautUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : '--'}
                </Text>
              </View>
            </View>

            {/* User Holdings Summary Strip */}
            <View style={[s.holdingsBox, { backgroundColor: subCardBg, borderColor: colors.border }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View>
                  <Text style={{ color: colors.muted, fontSize: 10.5, fontWeight: '700' }}>MY XAUt HOLDINGS</Text>
                  <Text style={{ color: '#F59E0B', fontSize: 22, fontWeight: '900', marginTop: 2 }}>
                    {Number(wallet?.totalXaut ?? 0).toFixed(6)} XAUt
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: colors.muted, fontSize: 10.5, fontWeight: '700' }}>CURRENT VALUE</Text>
                  <Text style={{ color: colors.text, fontSize: 18, fontWeight: '900', marginTop: 2 }}>
                    {sym}
                    {Number(wallet?.currentValueLocal ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
                <View>
                  <Text style={{ color: colors.muted, fontSize: 10, fontWeight: '700' }}>Principal</Text>
                  <Text style={{ color: colors.text, fontSize: 12, fontWeight: '800', marginTop: 1 }}>
                    {Number(wallet?.principalXaut ?? 0).toFixed(6)} XAUt
                  </Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ color: '#10B981', fontSize: 10, fontWeight: '700' }}>Daily APY Earned</Text>
                  <Text style={{ color: '#10B981', fontSize: 12, fontWeight: '900', marginTop: 1 }}>
                    +{Number(wallet?.accruedYieldXaut ?? 0).toFixed(6)} XAUt
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: '#F59E0B', fontSize: 10, fontWeight: '700' }}>Pending Approval</Text>
                  <Text style={{ color: '#F59E0B', fontSize: 12, fontWeight: '800', marginTop: 1 }}>
                    {Number(wallet?.pendingXaut ?? 0).toFixed(6)} XAUt
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* 2. Treasury Backing & 24-Hour Verification Trust Banner */}
          <View style={[s.trustBanner, { backgroundColor: isLight ? '#FFFBEB' : 'rgba(245, 158, 11, 0.10)', borderColor: 'rgba(245, 158, 11, 0.35)' }]}>
            <Ionicons name="shield-checkmark" size={20} color="#F59E0B" style={{ marginTop: 1 }} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={{ color: isLight ? '#92400E' : '#FDE68A', fontSize: 12, fontWeight: '900' }}>
                100% Backed by Real XAUt on Treasury Wallet
              </Text>
              <Text style={{ color: isLight ? '#78350F' : '#CBD5E1', fontSize: 11, lineHeight: 16, marginTop: 2 }}>
                Every purchase is backed with real XAUt held in our Treasury Wallet. All deposits & redemptions require admin verification and approval (takes up to 24 hours).
              </Text>
            </View>
          </View>

          {/* 3. Tiered Daily APY Yield Card (Up to 8.99% APY) */}
          <View style={[s.card, { backgroundColor: cardBg, borderColor: colors.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '900' }}>
                Daily APY Yield Tiers (Up to 8.99%)
              </Text>
              <View style={{ backgroundColor: 'rgba(16,185,129,0.16)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 }}>
                <Text style={{ color: '#10B981', fontSize: 10, fontWeight: '900' }}>Updated Daily</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={[s.tierBox, { backgroundColor: subCardBg, borderColor: colors.border }]}>
                <Text style={{ color: colors.muted, fontSize: 10, fontWeight: '800' }}>{'< 60 Days'}</Text>
                <Text style={{ color: '#F43F5E', fontSize: 16, fontWeight: '900', marginTop: 2 }}>0% APY</Text>
                <Text style={{ color: colors.muted, fontSize: 9.5, marginTop: 2, textAlign: 'center' }}>Principal only</Text>
              </View>
              <View style={[s.tierBox, { backgroundColor: subCardBg, borderColor: 'rgba(245,158,11,0.4)' }]}>
                <Text style={{ color: '#F59E0B', fontSize: 10, fontWeight: '800' }}>60 – 359 Days</Text>
                <Text style={{ color: '#F59E0B', fontSize: 16, fontWeight: '900', marginTop: 2 }}>4.99%</Text>
                <Text style={{ color: colors.muted, fontSize: 9.5, marginTop: 2, textAlign: 'center' }}>Daily XAUt yield</Text>
              </View>
              <View style={[s.tierBox, { backgroundColor: 'rgba(16,185,129,0.10)', borderColor: 'rgba(16,185,129,0.45)' }]}>
                <Text style={{ color: '#10B981', fontSize: 10, fontWeight: '800' }}>360+ Days</Text>
                <Text style={{ color: '#10B981', fontSize: 16, fontWeight: '900', marginTop: 2 }}>8.99%</Text>
                <Text style={{ color: colors.muted, fontSize: 9.5, marginTop: 2, textAlign: 'center' }}>Max daily yield</Text>
              </View>
            </View>
          </View>

          {/* 4. Buy / Redeem Segmented Switcher */}
          <View style={[s.tabBar, { backgroundColor: subCardBg, borderColor: colors.border }]}>
            <Pressable
              onPress={() => {
                setTab('buy');
                setError(null);
              }}
              style={[s.tabBtn, tab === 'buy' && { backgroundColor: '#F59E0B' }]}
            >
              <Ionicons name="add-circle" size={16} color={tab === 'buy' ? '#0F172A' : colors.muted} />
              <Text style={[s.tabText, { color: tab === 'buy' ? '#0F172A' : colors.muted }]}>Buy XAUt</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setTab('redeem');
                setError(null);
              }}
              style={[s.tabBtn, tab === 'redeem' && { backgroundColor: colors.primary }]}
            >
              <Ionicons name="cash-outline" size={16} color={tab === 'redeem' ? '#FFFFFF' : colors.muted} />
              <Text style={[s.tabText, { color: tab === 'redeem' ? '#FFFFFF' : colors.muted }]}>Redeem XAUt</Text>
            </Pressable>
          </View>

          {/* 5A. BUY XAUt FLOW */}
          {tab === 'buy' ? (
            <View style={[s.card, { backgroundColor: cardBg, borderColor: colors.border }]}>
              {!quote ? (
                <>
                  <Text style={[s.label, { color: colors.muted }]}>INVESTMENT AMOUNT ({overview?.currencyCode ?? 'INR'})</Text>
                  <View style={[s.inputWrap, { backgroundColor: inputBg, borderColor: colors.border }]}>
                    <Text style={{ color: '#F59E0B', fontSize: 20, fontWeight: '900', marginRight: 8 }}>{sym}</Text>
                    <TextInput
                      value={amountInput}
                      onChangeText={setAmountInput}
                      keyboardType="decimal-pad"
                      placeholder="1000"
                      placeholderTextColor={colors.muted}
                      style={{ flex: 1, color: colors.text, fontSize: 20, fontWeight: '900', height: 46 }}
                    />
                  </View>

                  {/* Quick Presets */}
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    {(overview?.quickAmounts ?? [500, 1000, 5000, 10000]).map((amt: number) => (
                      <Pressable
                        key={amt}
                        onPress={() => setAmountInput(String(amt))}
                        style={[s.chip, { backgroundColor: subCardBg, borderColor: colors.border }]}
                      >
                        <Text style={{ color: colors.text, fontSize: 11.5, fontWeight: '800' }}>
                          {sym}
                          {amt.toLocaleString('en-IN')}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  {/* Live XAUt Unit Allotment Preview */}
                  <View style={[s.previewRow, { backgroundColor: 'rgba(245,158,11,0.10)', borderColor: 'rgba(245,158,11,0.3)' }]}>
                    <Text style={{ color: colors.muted, fontSize: 11.5, fontWeight: '700' }}>Estimated Allotment</Text>
                    <Text style={{ color: '#F59E0B', fontSize: 15, fontWeight: '900' }}>
                      {previewXaut.toFixed(6)} XAUt
                    </Text>
                  </View>

                  {/* Payment Coin & Network */}
                  <Text style={[s.label, { color: colors.muted, marginTop: 14 }]}>PAY WITH CRYPTO</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                    {((overview?.coins ?? [
                      { coin: 'USDT', network: 'BSC', label: 'USDT (BEP20)', enabled: true },
                      { coin: 'USDT', network: 'TRON', label: 'USDT (TRC20)', enabled: true },
                      { coin: 'BNB', network: 'BSC', label: 'BNB (BEP20)', enabled: true },
                    ]) as CoinOpt[]).map((c) => {
                      const active = selectedCoin.coin === c.coin && selectedCoin.network === c.network;
                      return (
                        <Pressable
                          key={`${c.coin}-${c.network}`}
                          onPress={() => setSelectedCoin({ coin: c.coin, network: c.network })}
                          style={[
                            s.coinPill,
                            {
                              backgroundColor: active ? 'rgba(245,158,11,0.18)' : subCardBg,
                              borderColor: active ? '#F59E0B' : colors.border,
                            },
                          ]}
                        >
                          <Text style={{ color: active ? '#F59E0B' : colors.text, fontSize: 11, fontWeight: '800' }}>
                            {c.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Collect Crypto Address & UPI ID (saved to Admin Panel against user) */}
                  <Text style={[s.label, { color: colors.muted, marginTop: 14 }]}>YOUR CRYPTO ADDRESS (FOR PAYOUT / REFUND)</Text>
                  <TextInput
                    value={payoutAddr}
                    onChangeText={setPayoutAddr}
                    placeholder="0x... or T... wallet address"
                    placeholderTextColor={colors.muted}
                    autoCapitalize="none"
                    style={[s.textInput, { backgroundColor: inputBg, borderColor: colors.border, color: colors.text }]}
                  />

                  <Text style={[s.label, { color: colors.muted, marginTop: 12 }]}>YOUR UPI ID (RECORDED FOR ADMIN PAYOUTS)</Text>
                  <TextInput
                    value={payoutUpi}
                    onChangeText={setPayoutUpi}
                    placeholder="yourname@upi"
                    placeholderTextColor={colors.muted}
                    autoCapitalize="none"
                    style={[s.textInput, { backgroundColor: inputBg, borderColor: colors.border, color: colors.text }]}
                  />

                  <View style={{ marginTop: 16 }}>
                    <Button
                      title={busy ? 'Locking Live XAUt Rate...' : 'Lock Quote & Proceed to Pay'}
                      loading={busy}
                      onPress={handleLockQuote}
                    />
                  </View>
                </>
              ) : (
                /* Active Locked Quote Payment View */
                <>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <Text style={{ color: '#F59E0B', fontSize: 14, fontWeight: '900' }}>Locked XAUt Quote</Text>
                    <View style={{ backgroundColor: 'rgba(245,158,11,0.16)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}>
                      <Text style={{ color: '#F59E0B', fontSize: 11.5, fontWeight: '900' }}>
                        {Math.floor(countdown / 60)}:{String(countdown % 60).padStart(2, '0')} left
                      </Text>
                    </View>
                  </View>

                  <View style={[s.quoteSummary, { backgroundColor: subCardBg, borderColor: colors.border }]}>
                    <View style={s.qRow}>
                      <Text style={{ color: colors.muted, fontSize: 12 }}>XAUt Units Allotted</Text>
                      <Text style={{ color: '#F59E0B', fontSize: 14, fontWeight: '900' }}>
                        {Number(quote.xautUnits ?? 0).toFixed(6)} XAUt
                      </Text>
                    </View>
                    <View style={s.qRow}>
                      <Text style={{ color: colors.muted, fontSize: 12 }}>Amount to Send</Text>
                      <Text style={{ color: colors.text, fontSize: 14, fontWeight: '900' }}>
                        {quote.coinAmount} {quote.coin} ({quote.network})
                      </Text>
                    </View>
                    <View style={s.qRow}>
                      <Text style={{ color: colors.muted, fontSize: 12 }}>Recorded UPI ID</Text>
                      <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>{payoutUpi}</Text>
                    </View>
                  </View>

                  {/* 1-Tap Connected Wallet Payment */}
                  <View style={{ marginTop: 12 }}>
                    <Button
                      title={walletPaying ? 'Opening Connected Wallet...' : `Pay ${quote.coinAmount} ${quote.coin} via Connected Wallet`}
                      loading={walletPaying}
                      onPress={handlePayWithConnectedWallet}
                    />
                  </View>

                  {/* Treasury Receiving Address + QR */}
                  <View style={{ alignItems: 'center', marginTop: 14, padding: 12, borderRadius: 16, backgroundColor: '#FFFFFF' }}>
                    <QRCode value={quote.receivingAddress} size={132} />
                  </View>
                  <Pressable
                    onPress={async () => {
                      await Clipboard.setStringAsync(quote.receivingAddress);
                      Alert.alert('Copied ✓', 'Treasury Wallet address copied to clipboard.');
                    }}
                    style={[s.copyRow, { backgroundColor: subCardBg, borderColor: colors.border }]}
                  >
                    <Text style={{ color: colors.text, fontSize: 11.5, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                      {quote.receivingAddress}
                    </Text>
                    <Ionicons name="copy-outline" size={16} color="#F59E0B" />
                  </Pressable>
                  <Text style={{ color: '#F43F5E', fontSize: 10.5, fontWeight: '700', textAlign: 'center', marginTop: 6 }}>
                    Send ONLY {quote.coin} on {quote.network} network. Units credit after Admin Approval (up to 24h).
                  </Text>

                  <Text style={[s.label, { color: colors.muted, marginTop: 14 }]}>TRANSACTION HASH *</Text>
                  <TextInput
                    value={txHash}
                    onChangeText={setTxHash}
                    placeholder="Paste blockchain Tx Hash (0x...)"
                    placeholderTextColor={colors.muted}
                    autoCapitalize="none"
                    style={[s.textInput, { backgroundColor: inputBg, borderColor: colors.border, color: colors.text }]}
                  />

                  <Text style={[s.label, { color: colors.muted, marginTop: 10 }]}>SENDING WALLET ADDRESS *</Text>
                  <TextInput
                    value={sendingAddr}
                    onChangeText={setSendingAddr}
                    placeholder="Address you sent from"
                    placeholderTextColor={colors.muted}
                    autoCapitalize="none"
                    style={[s.textInput, { backgroundColor: inputBg, borderColor: colors.border, color: colors.text }]}
                  />

                  <Pressable onPress={handlePickScreenshot} style={[s.uploadBtn, { borderColor: colors.border }]}>
                    <Ionicons name="image-outline" size={16} color="#F59E0B" />
                    <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700', marginLeft: 8 }}>
                      {screenshotBase64 ? 'Payment Screenshot Attached ✓' : 'Attach Payment Screenshot (Optional)'}
                    </Text>
                  </Pressable>

                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                    <View style={{ flex: 1 }}>
                      <Button title="Cancel" variant="secondary" onPress={() => setQuote(null)} />
                    </View>
                    <View style={{ flex: 2 }}>
                      <Button
                        title={busy ? 'Submitting...' : 'Submit for Admin Approval'}
                        loading={busy}
                        onPress={handleSubmitDeposit}
                      />
                    </View>
                  </View>
                </>
              )}
            </View>
          ) : (
            /* 5B. REDEEM XAUt FLOW */
            <View style={[s.card, { backgroundColor: cardBg, borderColor: colors.border }]}>
              <Text style={[s.label, { color: colors.muted }]}>SELECT XAUt HOLDING LOT TO REDEEM</Text>
              {!(wallet?.lots?.length > 0) ? (
                <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                  <Ionicons name="cube-outline" size={32} color={colors.muted} />
                  <Text style={{ color: colors.muted, fontSize: 13, marginTop: 8, textAlign: 'center' }}>
                    No approved XAUt holdings yet. Buy XAUt first — units appear here once Admin approves your deposit.
                  </Text>
                </View>
              ) : (
                <>
                  {wallet.lots.map((lot: any) => {
                    const active = selectedLot?.id === lot.id;
                    const tierColor = lot.apyPct >= 8.99 ? '#10B981' : lot.apyPct >= 4.99 ? '#F59E0B' : '#F43F5E';
                    return (
                      <Pressable
                        key={lot.id}
                        onPress={() => {
                          setSelectedLotId(lot.id);
                          if (lot.payoutAddress) setRedeemCryptoAddr(lot.payoutAddress);
                          if (lot.payoutUpi) setRedeemUpi(lot.payoutUpi);
                        }}
                        style={[
                          s.lotCard,
                          {
                            backgroundColor: active ? 'rgba(245,158,11,0.12)' : subCardBg,
                            borderColor: active ? '#F59E0B' : colors.border,
                          },
                        ]}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={{ color: colors.text, fontSize: 14, fontWeight: '900' }}>
                            {Number(lot.availableXaut ?? 0).toFixed(6)} XAUt
                          </Text>
                          <View style={{ backgroundColor: `${tierColor}22`, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 }}>
                            <Text style={{ color: tierColor, fontSize: 10, fontWeight: '900' }}>
                              {lot.daysHeld}d · {lot.apyPct}% APY
                            </Text>
                          </View>
                        </View>
                        <Text style={{ color: '#10B981', fontSize: 11, fontWeight: '700', marginTop: 4 }}>
                          Earned Yield: +{Number(lot.yieldXaut ?? 0).toFixed(6)} XAUt · Total: {Number(lot.totalXaut ?? 0).toFixed(6)} XAUt
                        </Text>
                        <Text style={{ color: colors.muted, fontSize: 10.5, marginTop: 2 }}>
                          {lot.daysHeld < 60
                            ? `${lot.nextTierDays} days left to unlock 4.99% APY (redeeming now = 0% interest)`
                            : lot.daysHeld < 360
                              ? `${lot.nextTierDays} days left to unlock 8.99% APY`
                              : 'Max 8.99% APY tier unlocked!'}
                        </Text>
                      </Pressable>
                    );
                  })}

                  {selectedLot ? (
                    <>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
                        <Text style={[s.label, { color: colors.muted, marginBottom: 0 }]}>XAUt UNITS TO REDEEM</Text>
                        <Pressable onPress={() => setRedeemXautInput(String(selectedLot.availableXaut))}>
                          <Text style={{ color: '#F59E0B', fontSize: 11.5, fontWeight: '900' }}>MAX</Text>
                        </Pressable>
                      </View>
                      <TextInput
                        value={redeemXautInput}
                        onChangeText={setRedeemXautInput}
                        keyboardType="decimal-pad"
                        placeholder={`Up to ${Number(selectedLot.availableXaut ?? 0).toFixed(6)}`}
                        placeholderTextColor={colors.muted}
                        style={[s.textInput, { backgroundColor: inputBg, borderColor: colors.border, color: colors.text }]}
                      />

                      <Text style={[s.label, { color: colors.muted, marginTop: 12 }]}>PAYOUT CRYPTO ADDRESS</Text>
                      <TextInput
                        value={redeemCryptoAddr}
                        onChangeText={setRedeemCryptoAddr}
                        placeholder="0x... or T..."
                        placeholderTextColor={colors.muted}
                        autoCapitalize="none"
                        style={[s.textInput, { backgroundColor: inputBg, borderColor: colors.border, color: colors.text }]}
                      />

                      <Text style={[s.label, { color: colors.muted, marginTop: 10 }]}>PAYOUT UPI ID</Text>
                      <TextInput
                        value={redeemUpi}
                        onChangeText={setRedeemUpi}
                        placeholder="yourname@upi"
                        placeholderTextColor={colors.muted}
                        autoCapitalize="none"
                        style={[s.textInput, { backgroundColor: inputBg, borderColor: colors.border, color: colors.text }]}
                      />

                      {profile?.hasPin ? (
                        <>
                          <Text style={[s.label, { color: colors.muted, marginTop: 10 }]}>6-DIGIT SECURITY PIN</Text>
                          <TextInput
                            value={redeemPin}
                            onChangeText={setRedeemPin}
                            keyboardType="number-pad"
                            secureTextEntry
                            maxLength={6}
                            placeholder="Enter PIN"
                            placeholderTextColor={colors.muted}
                            style={[s.textInput, { backgroundColor: inputBg, borderColor: colors.border, color: colors.text }]}
                          />
                        </>
                      ) : null}

                      <View style={{ marginTop: 16 }}>
                        <Button
                          title={redeeming ? 'Submitting Redemption...' : 'Request Redemption (Admin Approval)'}
                          loading={redeeming}
                          onPress={handleRequestRedeem}
                        />
                      </View>
                    </>
                  ) : null}
                </>
              )}
            </View>
          )}

          {/* 6. Recent Transactions — STRICTLY Recent 5 Only (Hide > 5) */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 10 }}>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '900' }}>
              Recent Transactions ({recentFive.length})
            </Text>
            {totalTxCount > 5 ? (
              <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '700' }}>
                Showing latest 5 of {totalTxCount}
              </Text>
            ) : null}
          </View>

          <View style={[s.card, { backgroundColor: cardBg, borderColor: colors.border, paddingVertical: 6 }]}>
            {recentFive.length === 0 ? (
              <Text style={{ color: colors.muted, fontSize: 12.5, textAlign: 'center', paddingVertical: 14 }}>
                No XAUt transactions yet — start investing above!
              </Text>
            ) : (
              recentFive.map((txItem, idx) => (
                <View
                  key={txItem.id}
                  style={[
                    s.txRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                  ]}
                >
                  <View
                    style={[
                      s.txIcon,
                      {
                        backgroundColor:
                          txItem.kind === 'BUY' ? 'rgba(245,158,11,0.16)' : 'rgba(139,92,246,0.18)',
                      },
                    ]}
                  >
                    <Ionicons
                      name={txItem.kind === 'BUY' ? 'arrow-down' : 'arrow-up'}
                      size={16}
                      color={txItem.kind === 'BUY' ? '#F59E0B' : colors.primary}
                    />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800' }}>
                      {txItem.kind === 'BUY' ? 'Buy XAUt' : 'Redeem XAUt'} · {txItem.ref}
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 11, marginTop: 1 }}>
                      {txItem.coin} · {new Date(txItem.createdAt).toLocaleDateString('en-IN')}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ color: colors.text, fontSize: 13, fontWeight: '900' }}>
                      {txItem.kind === 'BUY' ? '+' : '-'}
                      {txItem.xaut.toFixed(6)} XAUt
                    </Text>
                    <Text style={{ color: statusColor(txItem.status), fontSize: 10.5, fontWeight: '800', marginTop: 2 }}>
                      {txItem.status}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: { borderRadius: 22, padding: 16, borderWidth: 1.2 },
  xautIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: 'rgba(245,158,11,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdingsBox: { marginTop: 14, borderRadius: 16, padding: 12, borderWidth: 1 },
  trustBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    marginTop: 12,
  },
  card: { borderRadius: 20, padding: 14, borderWidth: 1, marginTop: 12 },
  tierBox: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderWidth: 1,
    alignItems: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    borderRadius: 16,
    padding: 4,
    borderWidth: 1,
    marginTop: 14,
    gap: 6,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
  },
  tabText: { fontSize: 13, fontWeight: '900' },
  label: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5, marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  textInput: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
    fontWeight: '700',
  },
  chip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  coinPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  quoteSummary: { borderRadius: 14, padding: 12, borderWidth: 1, gap: 6 },
  qRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  copyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingVertical: 11,
    marginTop: 12,
  },
  lotCard: { borderRadius: 14, padding: 12, borderWidth: 1, marginBottom: 8 },
  txRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  txIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});

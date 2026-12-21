import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Path } from 'react-native-svg';
import { Button, C, Card, Chip, ErrorText, Field, WaveBackground } from '../components/ui';
import { api, PreparedPayment } from '../lib/api';
import { requestWalletApproval } from '../lib/walletConnect';
import { COUNTRIES, getCountry } from '../lib/countries';
import { useAuth } from '../lib/auth';
import { useT } from '../lib/i18n';

interface GoldOverview {
  enabled: boolean;
  buyingAvailable: boolean;
  pauseReason: string | null;
  countryCode: string;
  currencyCode: string;
  currencySymbol: string;
  fxRate: number;
  stale: boolean;
  lastUpdatedAt: string | null;
  priceSource: string;
  xauUsdPerOz: number | null;
  buyPricePerGramLocal: number | null;
  buyPricePerMgLocal: number | null;
  sellPricePerGramLocal: number | null;
  sellPricePerMgLocal: number | null;
  buyMarginPct: number;
  sellMarginPct: number;
  taxPct: number;
  redeemFeePct: number;
  minLocal: number;
  maxLocal: number;
  quickAmounts: number[];
  quoteTtlSeconds: number;
  termsAccepted: boolean;
  coins: Array<{ coin: 'BNB' | 'USDT'; network: 'BSC' | 'TRON'; label: string; enabled: boolean }>;
  chart: Array<{ time: string; pricePerGram: number }>;
}

interface GoldQuote {
  quoteId: string;
  countryCode: string;
  currencyCode: string;
  currencySymbol: string;
  coin: 'BNB' | 'USDT';
  network: 'BSC' | 'TRON';
  localAmount: number;
  taxLocal: number;
  taxPct: number;
  marginPct: number;
  pricePerGramLocal: number;
  goldUg: number;
  goldMg: number;
  goldGrams: number;
  coinAmount: string;
  estNetworkFeeUsd: number;
  highFeeWarning: boolean;
  receivingAddress: string;
  expiresAt: string;
  ttlSeconds: number;
}

function MiniPriceChart({ points }: { points: Array<{ time: string; pricePerGram: number }> }) {
  if (points.length < 2) {
    return (
      <Text style={{ color: C.muted, fontSize: 11, marginTop: 8 }}>
        Price chart builds automatically as live feed updates arrive.
      </Text>
    );
  }
  const vals = points.map((p) => p.pricePerGram);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(max - min, 0.01);
  const w = 300;
  const h = 64;
  const d = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - 6 - ((p.pricePerGram - min) / span) * (h - 12);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <View style={{ marginTop: 10 }}>
      <Svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`}>
        <Path d={d} stroke="#FBBF24" strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

export default function GoldScreen() {
  const { profile } = useAuth();
  const { t } = useT();
  const [countryCode, setCountryCode] = useState(profile?.countryCode ?? 'IN');
  const [countryModal, setCountryModal] = useState(false);
  const [overview, setOverview] = useState<GoldOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Terms modal
  const [termsModal, setTermsModal] = useState(false);
  const [acceptingTerms, setAcceptingTerms] = useState(false);

  // Buy input state
  const [inputMode, setInputMode] = useState<'amount' | 'mg'>('amount');
  const [amountInput, setAmountInput] = useState('');
  const [selectedCoinIdx, setSelectedCoinIdx] = useState(0);
  const [quoting, setQuoting] = useState(false);
  const [quote, setQuote] = useState<GoldQuote | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  // Deposit submission state
  const [txHash, setTxHash] = useState('');
  const [sendingAddress, setSendingAddress] = useState('');
  const [payoutAddress, setPayoutAddress] = useState('');
  const [payoutTouched, setPayoutTouched] = useState(false);
  const [screenshotBase64, setScreenshotBase64] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [payingWallet, setPayingWallet] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api.get<GoldOverview>(`/v1/gold/overview?country=${encodeURIComponent(countryCode)}`);
      setOverview(data);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [countryCode]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Pre-fill sending address from user's first linked wallet matching the quote network
  useEffect(() => {
    if (!quote || sendingAddress) return;
    api
      .get<{ linkedWallets?: Array<{ chain: string; address: string }> }>('/v1/wallet/balances')
      .then((b) => {
        const match = b.linkedWallets?.find((w) => w.chain === quote.network);
        if (match) {
          setSendingAddress(match.address);
          if (!payoutTouched) setPayoutAddress(match.address);
        }
      })
      .catch(() => undefined);
  }, [quote, sendingAddress, payoutTouched]);

  // Countdown timer for locked quote
  useEffect(() => {
    if (!quote) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.floor((new Date(quote.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(left);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [quote]);

  const activeCoin = useMemo(
    () => overview?.coins?.[selectedCoinIdx] ?? { coin: 'USDT' as const, network: 'BSC' as const, label: 'USDT (BEP20)', enabled: true },
    [overview, selectedCoinIdx],
  );

  const acceptTerms = async () => {
    setAcceptingTerms(true);
    try {
      await api.post('/v1/gold/terms/accept', {});
      setTermsModal(false);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setAcceptingTerms(false);
    }
  };

  const requestQuote = async () => {
    if (!overview) return;
    if (!overview.termsAccepted) {
      setTermsModal(true);
      return;
    }
    const num = Number(amountInput);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid amount or milligrams.');
      return;
    }
    setError(null);
    setQuoting(true);
    try {
      const qRes = await api.post<GoldQuote>('/v1/gold/quote', {
        countryCode,
        coin: activeCoin.coin,
        network: activeCoin.network,
        localAmount: inputMode === 'amount' ? num : undefined,
        milligrams: inputMode === 'mg' ? num : undefined,
      });
      setQuote(qRes);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setQuoting(false);
    }
  };

  const pickScreenshot = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission required', 'Please allow photo access to attach a payment screenshot.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
    });
    if (res.canceled || !res.assets[0]) return;
    const manipulated = await ImageManipulator.manipulateAsync(
      res.assets[0].uri,
      [{ resize: { width: 1080 } }],
      { compress: 0.75, format: ImageManipulator.SaveFormat.JPEG, base64: true },
    );
    if (manipulated.base64) {
      setScreenshotBase64(`data:image/jpeg;base64,${manipulated.base64}`);
    }
  };

  const payQuoteWithConnectedWallet = async () => {
    if (!quote) return;
    setError(null);
    setPayingWallet(true);
    try {
      const prep = await api.post<PreparedPayment>('/v1/pay/prepare', {
        to: quote.receivingAddress,
        asset: quote.coin,
        network: quote.network,
        amount: quote.coinAmount,
        note: `24K Gold ${quote.goldMg.toFixed(2)}mg`,
      });
      const res = await requestWalletApproval(prep.walletRequest, prep.senderWallet?.walletProvider);
      if (res.txHash) {
        const fromAddr = prep.senderWallet?.address || sendingAddress;
        setTxHash(res.txHash);
        if (fromAddr) {
          setSendingAddress(fromAddr);
          if (!payoutTouched) setPayoutAddress(fromAddr);
        }
        const depRes = await api.post<{ cpayGoldId: string; status: string; message: string }>('/v1/gold/deposits', {
          quoteId: quote.quoteId,
          txHash: res.txHash,
          sendingAddress: fromAddr || quote.receivingAddress,
          payoutAddress: (payoutTouched && payoutAddress ? payoutAddress : fromAddr) || quote.receivingAddress,
          idempotencyKey: `dep-${quote.quoteId}`,
        });
        Alert.alert(`Gold Payment Submitted (${depRes.cpayGoldId})`, depRes.message, [
          { text: 'View Gold Wallet', onPress: () => router.replace('/gold-wallet') },
        ]);
        setQuote(null);
      }
    } catch (e: any) {
      setError(e?.message || 'Wallet payment cancelled or failed.');
    } finally {
      setPayingWallet(false);
    }
  };

  const submitDeposit = async () => {
    if (!quote) return;
    if (txHash.trim().length < 16) {
      setError('Enter the blockchain transaction hash.');
      return;
    }
    if (sendingAddress.trim().length < 16 || payoutAddress.trim().length < 16) {
      setError('Enter both sending address and confirmed refund/payout address.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.post<{ cpayGoldId: string; status: string; message: string }>('/v1/gold/deposits', {
        quoteId: quote.quoteId,
        txHash: txHash.trim(),
        sendingAddress: sendingAddress.trim(),
        payoutAddress: payoutAddress.trim(),
        screenshotBase64: screenshotBase64 ?? undefined,
        idempotencyKey: `dep-${quote.quoteId}`,
      });
      Alert.alert(`Submitted (${res.cpayGoldId})`, res.message, [
        { text: 'View Gold Wallet', onPress: () => router.replace('/gold-wallet') },
      ]);
      setQuote(null);
      setTxHash('');
      setScreenshotBase64(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const countryInfo = getCountry(countryCode);
  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <WaveBackground />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={s.header}>
          <Pressable onPress={() => router.back()} style={s.backBtn} hitSlop={10}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </Pressable>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={s.title}>{t('gold')}</Text>
            <Text style={s.subtitle}>24K · 999.9 Purity · Verified On-Chain</Text>
          </View>
          <Pressable onPress={() => setCountryModal(true)} style={s.countryBtn}>
            <Text style={{ fontSize: 15 }}>{countryInfo.flag}</Text>
            <Text style={s.countryBtnText}>{overview?.currencyCode ?? countryInfo.currencyCode}</Text>
            <Ionicons name="chevron-down" size={14} color="#C4B5FD" />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          refreshControl={
            <RefreshControl
              tintColor="#FBBF24"
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }
        >
          {loading ? (
            <ActivityIndicator color="#FBBF24" style={{ marginTop: 40 }} />
          ) : (
            <>
              <ErrorText>{error}</ErrorText>

              {/* Live Price Card */}
              <Card style={s.priceCard}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={s.goldEyebrow}>LIVE 24K GOLD RATE ({countryInfo.name})</Text>
                  <Pressable onPress={() => router.push('/gold-wallet')}>
                    <Text style={{ color: '#FDE047', fontWeight: '800', fontSize: 12 }}>{t('goldWallet')} ›</Text>
                  </Pressable>
                </View>

                {overview?.buyPricePerGramLocal !== null && overview?.buyPricePerGramLocal !== undefined ? (
                  <>
                    <View style={{ flexDirection: 'row', gap: 12, marginTop: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={s.rateLabel}>Buy 24K / gram</Text>
                        <Text style={s.rateVal}>
                          {overview.currencySymbol}
                          {overview.buyPricePerGramLocal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </Text>
                        <Text style={{ color: '#FDE047', fontSize: 11, fontWeight: '700', marginTop: 2 }}>
                          {overview.currencySymbol}{overview.buyPricePerMgLocal?.toFixed(4)} / mg
                        </Text>
                      </View>
                      <View style={{ flex: 1, borderLeftWidth: 1, borderLeftColor: 'rgba(251,191,36,0.2)', paddingLeft: 12 }}>
                        <Text style={s.rateLabel}>Sell 24K / gram</Text>
                        <Text style={[s.rateValSmall, { color: '#34D399', marginTop: 2 }]}>
                          {overview.currencySymbol}
                          {(overview.sellPricePerGramLocal ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </Text>
                        <Text style={{ color: '#6EE7B7', fontSize: 11, fontWeight: '700', marginTop: 2 }}>
                          {overview.currencySymbol}{(overview.sellPricePerMgLocal ?? 0).toFixed(4)} / mg
                        </Text>
                      </View>
                    </View>
                    <Text style={s.updatedText}>
                      Updated: {overview.lastUpdatedAt ? new Date(overview.lastUpdatedAt).toLocaleTimeString() : '—'} ·
                      Margin {overview.buyMarginPct}% · Tax {overview.taxPct}%
                    </Text>
                    <MiniPriceChart points={overview.chart ?? []} />
                  </>
                ) : (
                  <View style={s.pauseBox}>
                    <Ionicons name="warning-outline" size={20} color="#FBBF24" />
                    <Text style={s.pauseText}>{overview?.pauseReason ?? 'Live gold price feed is stale or unavailable. Buying is paused.'}</Text>
                  </View>
                )}

                {overview?.pauseReason && overview.buyPricePerGramLocal !== null ? (
                  <View style={s.pauseBox}>
                    <Ionicons name="pause-circle-outline" size={18} color="#FBBF24" />
                    <Text style={s.pauseText}>{overview.pauseReason}</Text>
                  </View>
                ) : null}
              </Card>

              {/* Buy / Sell Quick Mode Switcher */}
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                <Pressable style={[s.modeTab, s.modeTabActive]}>
                  <Text style={{ color: '#fff', fontWeight: '900', fontSize: 13 }}>Buy 24K Gold</Text>
                </Pressable>
                <Pressable onPress={() => router.push('/gold-wallet')} style={s.modeTab}>
                  <Text style={{ color: '#FDE047', fontWeight: '800', fontSize: 13 }}>Sell / Redeem Gold ›</Text>
                </Pressable>
              </View>

              {/* Step 1: Build Quote */}
              {!quote ? (
                <Card>
                  <Text style={s.sectionTitle}>{t('buyGold')}</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, marginBottom: 12 }}>
                    <Chip
                      label={`By ${overview?.currencyCode ?? 'Amount'}`}
                      active={inputMode === 'amount'}
                      onPress={() => setInputMode('amount')}
                    />
                    <Chip
                      label="By Milligrams (mg)"
                      active={inputMode === 'mg'}
                      onPress={() => setInputMode('mg')}
                    />
                  </View>

                  <Field
                    label={
                      inputMode === 'amount'
                        ? `Amount (${overview?.currencySymbol ?? ''} · Min ${overview?.currencySymbol ?? ''}${overview?.minLocal ?? 10})`
                        : 'Gold weight (mg)'
                    }
                    value={amountInput}
                    onChangeText={setAmountInput}
                    keyboardType="decimal-pad"
                    placeholder={inputMode === 'amount' ? String(overview?.quickAmounts?.[0] ?? 10) : '10'}
                  />

                  {inputMode === 'amount' && overview?.quickAmounts?.length ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                      {overview.quickAmounts.map((amt) => (
                        <Chip
                          key={amt}
                          label={`${overview.currencySymbol}${amt}`}
                          active={Number(amountInput) === amt}
                          onPress={() => setAmountInput(String(amt))}
                        />
                      ))}
                    </View>
                  ) : null}

                  <Text style={s.fieldLabel}>Pay with Coin & Network</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                    {(overview?.coins ?? []).map((c, idx) => (
                      <Chip
                        key={`${c.coin}-${c.network}`}
                        label={c.label}
                        active={selectedCoinIdx === idx}
                        onPress={() => setSelectedCoinIdx(idx)}
                      />
                    ))}
                  </View>

                  {!overview?.termsAccepted ? (
                    <Pressable onPress={() => setTermsModal(true)} style={s.termsBanner}>
                      <Ionicons name="document-text-outline" size={18} color="#FDE047" />
                      <Text style={{ color: '#FDE047', fontSize: 12, fontWeight: '700', flex: 1 }}>
                        Read & accept Gold Risk, Fees & Terms before your first purchase
                      </Text>
                      <Ionicons name="chevron-forward" size={16} color="#FDE047" />
                    </Pressable>
                  ) : null}

                  <Button
                    title={overview?.termsAccepted ? 'Lock 15-Minute Quote' : 'Review Terms & Continue'}
                    onPress={requestQuote}
                    loading={quoting}
                    disabled={!overview?.buyingAvailable}
                  />
                </Card>
              ) : (
                /* Step 2: Locked Quote + Trust Wallet QR + Deposit Proof */
                <>
                  <Card style={s.quoteCard}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={s.sectionTitle}>Locked Quote</Text>
                      <View style={[s.timerBadge, secondsLeft === 0 && { backgroundColor: 'rgba(239,68,68,0.2)' }]}>
                        <Ionicons name="time-outline" size={14} color={secondsLeft === 0 ? C.danger : '#FDE047'} />
                        <Text style={{ color: secondsLeft === 0 ? C.danger : '#FDE047', fontWeight: '900', fontSize: 12 }}>
                          {secondsLeft === 0 ? 'EXPIRED' : `${mins}:${secs}`}
                        </Text>
                      </View>
                    </View>

                    <View style={s.breakdownRow}>
                      <Text style={s.bkLabel}>24K Gold</Text>
                      <Text style={s.bkVal}>{quote.goldMg.toFixed(3)} mg ({quote.goldGrams.toFixed(6)} g)</Text>
                    </View>
                    <View style={s.breakdownRow}>
                      <Text style={s.bkLabel}>Buy Price / g (incl. {quote.marginPct}% margin)</Text>
                      <Text style={s.bkVal}>{quote.currencySymbol}{quote.pricePerGramLocal.toFixed(2)}</Text>
                    </View>
                    <View style={s.breakdownRow}>
                      <Text style={s.bkLabel}>Tax ({quote.taxPct}%)</Text>
                      <Text style={s.bkVal}>{quote.currencySymbol}{quote.taxLocal.toFixed(2)}</Text>
                    </View>
                    <View style={s.breakdownRow}>
                      <Text style={s.bkLabel}>Est. Network Fee</Text>
                      <Text style={s.bkVal}>~${quote.estNetworkFeeUsd.toFixed(2)} USD</Text>
                    </View>
                    <View style={[s.breakdownRow, { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10, marginTop: 6 }]}>
                      <Text style={[s.bkLabel, { color: '#fff', fontWeight: '800' }]}>Exact Crypto to Send</Text>
                      <Text style={[s.bkVal, { color: '#FDE047', fontSize: 16 }]}>
                        {quote.coinAmount} {quote.coin} ({quote.network === 'BSC' ? 'BEP20' : 'TRC20'})
                      </Text>
                    </View>

                    {quote.highFeeWarning ? (
                      <View style={s.pauseBox}>
                        <Ionicons name="alert-circle-outline" size={18} color="#FBBF24" />
                        <Text style={s.pauseText}>
                          Network gas fee is high relative to this purchase amount. Consider a larger amount or BSC (BEP20).
                        </Text>
                      </View>
                    ) : null}

                    {/* 1-Tap Pay Directly from Connected Wallet */}
                    <View style={{ marginTop: 14 }}>
                      <Button
                        title={payingWallet ? 'Waiting for Connected Wallet…' : `Pay ${quote.coinAmount} ${quote.coin} with Connected Wallet`}
                        onPress={payQuoteWithConnectedWallet}
                        loading={payingWallet}
                      />
                    </View>

                    {/* Trust Wallet Receiving Address + QR */}
                    <View style={s.qrBox}>
                      <View style={s.qrWhite}>
                        <QRCode value={quote.receivingAddress} size={156} />
                      </View>
                      <Text style={s.warnRed}>
                        Send ONLY {quote.coin} on {quote.network === 'BSC' ? 'BNB Smart Chain (BEP20)' : 'TRON (TRC20)'}
                      </Text>
                      <Text style={s.addrText} selectable>{quote.receivingAddress}</Text>
                      <Pressable
                        onPress={async () => {
                          await Clipboard.setStringAsync(quote.receivingAddress);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1800);
                        }}
                        style={s.copyBtn}
                      >
                        <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color="#fff" />
                        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>
                          {copied ? 'Address Copied' : 'Copy Trust Wallet Address'}
                        </Text>
                      </Pressable>
                    </View>
                  </Card>

                  <Card>
                    <Text style={s.sectionTitle}>Submit Payment Proof</Text>
                    <Text style={{ color: C.muted, fontSize: 12, marginTop: 4, marginBottom: 12 }}>
                      Gold is credited only after our admin verifies your transaction on-chain.
                    </Text>

                    <Field
                      label="Blockchain Transaction Hash (TxHash)"
                      value={txHash}
                      onChangeText={setTxHash}
                      placeholder="0x... or TRON tx hash"
                      autoCapitalize="none"
                    />
                    <Field
                      label="Your Sending Wallet Address"
                      value={sendingAddress}
                      onChangeText={(v) => {
                        setSendingAddress(v);
                        if (!payoutTouched) setPayoutAddress(v);
                      }}
                      placeholder="Wallet address you sent from"
                      autoCapitalize="none"
                    />
                    <Field
                      label="Confirmed Refund / Payout Address (You Control)"
                      value={payoutAddress}
                      onChangeText={(v) => {
                        setPayoutTouched(true);
                        setPayoutAddress(v);
                      }}
                      placeholder="Self-custody address for redemptions / refunds"
                      autoCapitalize="none"
                    />
                    <View style={s.exchangeWarn}>
                      <Ionicons name="shield-half-outline" size={16} color="#FBBF24" />
                      <Text style={{ color: '#FDE68A', fontSize: 11, flex: 1 }}>
                        If you sent from an exchange, that sending address may not belong to you. Enter a self-custody address you control.
                      </Text>
                    </View>

                    <Pressable onPress={pickScreenshot} style={s.uploadBtn}>
                      <Ionicons name="image-outline" size={18} color="#C4B5FD" />
                      <Text style={{ color: '#E9D5FF', fontWeight: '700', fontSize: 13 }}>
                        {screenshotBase64 ? 'Screenshot Attached ✓ (Tap to Replace)' : 'Attach Payment Screenshot (Optional)'}
                      </Text>
                    </Pressable>

                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Button title="Cancel" variant="secondary" onPress={() => setQuote(null)} />
                      </View>
                      <View style={{ flex: 2 }}>
                        <Button title="Submit Deposit" onPress={submitDeposit} loading={submitting} />
                      </View>
                    </View>
                  </Card>
                </>
              )}
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      {/* Country Selector Modal */}
      <Modal visible={countryModal} transparent animationType="slide" onRequestClose={() => setCountryModal(false)}>
        <View style={s.modalBg}>
          <View style={s.modalSheet}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={s.sectionTitle}>Select Country</Text>
              <Pressable onPress={() => setCountryModal(false)}>
                <Ionicons name="close" size={22} color="#fff" />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 380 }}>
              {COUNTRIES.map((c) => (
                <Pressable
                  key={c.code}
                  onPress={() => {
                    setCountryCode(c.code);
                    setCountryModal(false);
                    setQuote(null);
                  }}
                  style={s.countryRow}
                >
                  <Text style={{ fontSize: 20 }}>{c.flag}</Text>
                  <Text style={{ color: '#fff', fontWeight: '700', flex: 1, marginLeft: 10 }}>{c.name}</Text>
                  <Text style={{ color: C.muted, fontWeight: '700' }}>{c.currencyCode}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Gold Risk, Fees & Terms Modal */}
      <Modal visible={termsModal} transparent animationType="fade" onRequestClose={() => setTermsModal(false)}>
        <View style={s.modalBg}>
          <View style={s.modalSheet}>
            <Text style={s.sectionTitle}>24K Gold Risk, Fees & Terms</Text>
            <ScrollView style={{ maxHeight: 280, marginVertical: 12 }}>
              <Text style={s.termsBody}>
                • Market Risk: 24K gold prices fluctuate with international XAU spot rates and local FX rates.{'\n\n'}
                • Verification & Credit: Gold is credited strictly after on-chain verification and admin approval. Duplicate or mismatched hashes are never auto-credited.{'\n\n'}
                • Fees & Taxes: Buy margin ({overview?.buyMarginPct ?? 1.5}%), sell spread ({overview?.sellMarginPct ?? 1.5}%), redemption fee ({overview?.redeemFeePct ?? 1}%), and applicable local tax ({overview?.taxPct ?? 3}%) apply.{'\n\n'}
                • Payout Security: Redemptions are paid in the same coin & network to your confirmed self-custody address. Changing your payout address triggers a 24-hour security hold and admin review.{'\n\n'}
                • Self-Custody: CryptoPe never asks for your private key or seed phrase.
              </Text>
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Button title="Cancel" variant="secondary" onPress={() => setTermsModal(false)} />
              </View>
              <View style={{ flex: 2 }}>
                <Button title="I Accept Terms" onPress={acceptTerms} loading={acceptingTerms} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 19, fontWeight: '900' },
  subtitle: { color: C.muted, fontSize: 11, marginTop: 2 },
  countryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(139,92,246,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(139,92,246,0.35)',
  },
  countryBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  priceCard: { borderColor: 'rgba(251,191,36,0.38)', backgroundColor: 'rgba(28,20,10,0.88)' },
  goldEyebrow: { color: '#FBBF24', fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  rateLabel: { color: C.muted, fontSize: 11 },
  rateVal: { color: '#fff', fontSize: 24, fontWeight: '900', marginTop: 2 },
  rateValSmall: { color: '#FDE047', fontSize: 18, fontWeight: '800', marginTop: 5 },
  updatedText: { color: C.muted, fontSize: 11, marginTop: 8 },
  pauseBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(245,158,11,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
  },
  pauseText: { color: '#FDE68A', fontSize: 12, flex: 1, fontWeight: '600' },
  sectionTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  fieldLabel: { color: C.muted, fontSize: 12, fontWeight: '700', marginBottom: 8 },
  termsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(217,119,6,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.35)',
    marginBottom: 12,
  },
  quoteCard: { borderColor: 'rgba(251,191,36,0.4)' },
  timerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(251,191,36,0.16)',
  },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  bkLabel: { color: C.muted, fontSize: 12 },
  bkVal: { color: '#fff', fontSize: 13, fontWeight: '800' },
  qrBox: { alignItems: 'center', marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: C.border },
  qrWhite: { padding: 12, backgroundColor: '#fff', borderRadius: 14 },
  warnRed: { color: '#FCA5A5', fontSize: 12, fontWeight: '800', marginTop: 10, textAlign: 'center' },
  addrText: { color: '#E9D5FF', fontSize: 11, fontFamily: 'monospace', marginTop: 6, textAlign: 'center' },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: C.primary,
  },
  exchangeWarn: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(245,158,11,0.12)',
    marginBottom: 12,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(139,92,246,0.45)',
    marginBottom: 14,
  },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'center', padding: 20 },
  modalSheet: { backgroundColor: '#130D24', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: C.border },
  countryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  termsBody: { color: '#E2E8F0', fontSize: 13, lineHeight: 20 },
  modeTab: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(251,191,36,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.3)',
  },
  modeTabActive: {
    backgroundColor: '#D97706',
    borderColor: '#F59E0B',
  },
});

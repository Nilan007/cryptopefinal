import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button, C, Card, Chip, ErrorText, Field, WaveBackground } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useT } from '../lib/i18n';

interface GoldLot {
  id: string;
  coin: 'BNB' | 'USDT';
  network: 'BSC' | 'TRON';
  payoutAddress: string;
  originalMg: number;
  remainingMg: number;
  lockedMg: number;
  availableMg: number;
  createdAt: string;
}

interface GoldWalletData {
  currencyCode: string;
  currencySymbol: string;
  sellPricePerGramLocal: number | null;
  totalMg: number;
  totalGrams: number;
  availableMg: number;
  lockedMg: number;
  pendingMg: number;
  investedLocal: number;
  currentValueLocal: number;
  pnlLocal: number;
  lots: GoldLot[];
  deposits: any[];
  redemptions: any[];
}

export default function GoldWalletScreen() {
  const { profile } = useAuth();
  const { t } = useT();
  const [data, setData] = useState<GoldWalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'ALL' | 'DEPOSITS' | 'REDEMPTIONS'>('ALL');
  const [showRedeem, setShowRedeem] = useState(false);
  const [selectedLotId, setSelectedLotId] = useState<string | null>(null);
  const [redeemMg, setRedeemMg] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPayoutForm, setShowPayoutForm] = useState(false);
  const [newPayoutAddr, setNewPayoutAddr] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<GoldWalletData>('/v1/gold/wallet');
      setData(res);
      if (!selectedLotId && res.lots.length > 0) setSelectedLotId(res.lots[0].id);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [selectedLotId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const selectedLot = data?.lots.find((l) => l.id === selectedLotId) ?? data?.lots[0] ?? null;

  const submitRedeem = async () => {
    if (!selectedLot) return;
    const mg = Number(redeemMg);
    if (!Number.isFinite(mg) || mg <= 0 || mg > selectedLot.availableMg) {
      setError(`Enter between 0.001 and ${selectedLot.availableMg.toFixed(3)} mg.`);
      return;
    }
    if (profile?.hasPin && pin.trim().length !== 6) {
      setError('Enter your 6-digit PIN to confirm redemption.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await api.post<{ cpayRedeemId: string; status: string; payableCoinAmount: string; coin: string }>(
        '/v1/gold/redeem',
        {
          lotId: selectedLot.id,
          milligrams: mg,
          pin: pin.trim() || undefined,
          idempotencyKey: `rdm-${selectedLot.id}-${Date.now()}`,
        },
      );
      Alert.alert(
        `Redemption Requested (${res.cpayRedeemId})`,
        `Gold locked. Payable: ${res.payableCoinAmount} ${res.coin} to ${selectedLot.payoutAddress}`,
      );
      setShowRedeem(false);
      setRedeemMg('');
      setPin('');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const requestPayoutChange = async () => {
    if (newPayoutAddr.trim().length < 20) {
      setError('Enter a valid wallet address.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ message: string }>('/v1/gold/payout-address', {
        newAddress: newPayoutAddr.trim(),
        pin: pin.trim() || undefined,
      });
      Alert.alert('Security Hold Active', res.message);
      setShowPayoutForm(false);
      setNewPayoutAddr('');
      setPin('');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const respondRecalc = async (depositId: string, accept: boolean) => {
    try {
      await api.post(`/v1/gold/deposits/${depositId}/accept-recalc`, { accept });
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const shareReceipt = async (title: string, lines: string[]) => {
    await Share.share({ message: `CryptoPe 24K Gold Receipt\n${title}\n${lines.join('\n')}` });
  };

  const sym = data?.currencySymbol ?? '';
  const pnlUp = (data?.pnlLocal ?? 0) >= 0;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <WaveBackground />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={s.header}>
          <Pressable onPress={() => router.back()} style={s.backBtn} hitSlop={10}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </Pressable>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={s.title}>{t('goldWallet')}</Text>
            <Text style={s.subtitle}>24K Vault · Append-Only Audited Ledger</Text>
          </View>
          <Pressable onPress={() => router.push('/gold')} style={s.buyPill}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>+ {t('buyGold')}</Text>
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

              {/* Premium Gold Vault Hero Card */}
              <Card style={s.vaultCard}>
                <Text style={s.eyebrow}>TOTAL 24K GOLD HOLDINGS</Text>
                <Text style={s.bigGold}>{(data?.totalMg ?? 0).toFixed(3)} mg</Text>
                <Text style={s.subGrams}>{(data?.totalGrams ?? 0).toFixed(6)} grams</Text>

                <View style={s.metricsGrid}>
                  <View style={s.metricBox}>
                    <Text style={s.mLabel}>Current Value</Text>
                    <Text style={s.mVal}>{sym}{(data?.currentValueLocal ?? 0).toFixed(2)}</Text>
                  </View>
                  <View style={s.metricBox}>
                    <Text style={s.mLabel}>Invested</Text>
                    <Text style={s.mVal}>{sym}{(data?.investedLocal ?? 0).toFixed(2)}</Text>
                  </View>
                  <View style={s.metricBox}>
                    <Text style={s.mLabel}>Profit / Loss</Text>
                    <Text style={[s.mVal, { color: pnlUp ? C.success : C.danger }]}>
                      {pnlUp ? '+' : ''}{sym}{(data?.pnlLocal ?? 0).toFixed(2)}
                    </Text>
                  </View>
                  <View style={s.metricBox}>
                    <Text style={s.mLabel}>Pending / Locked</Text>
                    <Text style={s.mVal}>
                      {(data?.pendingMg ?? 0).toFixed(1)} / {(data?.lockedMg ?? 0).toFixed(1)} mg
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                  <View style={{ flex: 1 }}>
                    <Button title={t('buyGold')} onPress={() => router.push('/gold')} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      title={t('redeemGold')}
                      variant="secondary"
                      disabled={(data?.availableMg ?? 0) <= 0}
                      onPress={() => setShowRedeem((v) => !v)}
                    />
                  </View>
                </View>
              </Card>

              {/* Lot-Based Redeem Panel */}
              {showRedeem && data && data.lots.length > 0 ? (
                <Card style={{ borderColor: 'rgba(251,191,36,0.4)' }}>
                  <Text style={s.sectionTitle}>Redeem 24K Gold</Text>
                  <Text style={s.hint}>Select which purchase lot to redeem (paid in the same coin & network):</Text>

                  <View style={{ gap: 8, marginVertical: 10 }}>
                    {data.lots.map((lot) => (
                      <Pressable
                        key={lot.id}
                        onPress={() => setSelectedLotId(lot.id)}
                        style={[s.lotRow, selectedLot?.id === lot.id && s.lotRowActive]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>
                            {lot.coin} ({lot.network === 'BSC' ? 'BEP20' : 'TRC20'}) · {lot.availableMg.toFixed(3)} mg avail
                          </Text>
                          <Text style={{ color: C.muted, fontSize: 11, marginTop: 2 }} numberOfLines={1}>
                            Payout: {lot.payoutAddress}
                          </Text>
                        </View>
                        {selectedLot?.id === lot.id ? <Ionicons name="checkmark-circle" size={18} color="#FDE047" /> : null}
                      </Pressable>
                    ))}
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Field
                        label="Milligrams to redeem (mg)"
                        value={redeemMg}
                        onChangeText={setRedeemMg}
                        keyboardType="decimal-pad"
                        placeholder="e.g. 10"
                      />
                    </View>
                    <Pressable
                      onPress={() => selectedLot && setRedeemMg(selectedLot.availableMg.toFixed(3))}
                      style={s.maxBtn}
                    >
                      <Text style={{ color: '#FDE047', fontWeight: '900', fontSize: 12 }}>MAX</Text>
                    </Pressable>
                  </View>

                  {data.sellPricePerGramLocal && Number(redeemMg) > 0 ? (
                    <Text style={{ color: '#FDE047', fontSize: 12, fontWeight: '700', marginBottom: 10 }}>
                      Est. value at {sym}{data.sellPricePerGramLocal.toFixed(2)}/g: {sym}
                      {((Number(redeemMg) / 1000) * data.sellPricePerGramLocal).toFixed(2)} (before fee)
                    </Text>
                  ) : null}

                  {profile?.hasPin ? (
                    <Field
                      label="Confirm 6-digit PIN"
                      value={pin}
                      onChangeText={setPin}
                      keyboardType="number-pad"
                      secureTextEntry
                      maxLength={6}
                      placeholder="••••••"
                    />
                  ) : null}

                  <Button title="Confirm Redemption" onPress={submitRedeem} loading={busy} />

                  <Pressable onPress={() => setShowPayoutForm((v) => !v)} style={{ marginTop: 12, alignItems: 'center' }}>
                    <Text style={{ color: '#C4B5FD', fontSize: 12, fontWeight: '700' }}>
                      Change Payout Address (24h security hold)
                    </Text>
                  </Pressable>

                  {showPayoutForm ? (
                    <View style={{ marginTop: 12 }}>
                      <Field
                        label="New Self-Custody Payout Address"
                        value={newPayoutAddr}
                        onChangeText={setNewPayoutAddr}
                        autoCapitalize="none"
                        placeholder="0x... or T..."
                      />
                      <Button title="Request Payout Address Change" variant="secondary" onPress={requestPayoutChange} loading={busy} />
                    </View>
                  ) : null}
                </Card>
              ) : null}

              {/* Filter Tabs */}
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                <Chip label="All" active={tab === 'ALL'} onPress={() => setTab('ALL')} />
                <Chip label={`Buys (${data?.deposits.length ?? 0})`} active={tab === 'DEPOSITS'} onPress={() => setTab('DEPOSITS')} />
                <Chip label={`Redeems (${data?.redemptions.length ?? 0})`} active={tab === 'REDEMPTIONS'} onPress={() => setTab('REDEMPTIONS')} />
              </View>

              {/* Deposits List */}
              {(tab === 'ALL' || tab === 'DEPOSITS') &&
                (data?.deposits ?? []).map((d) => (
                  <Card key={d.id}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>
                        BUY · {d.cpay_gold_id}
                      </Text>
                      <Text style={s.statusPill}>{d.status}</Text>
                    </View>
                    <Text style={{ color: '#FDE047', fontWeight: '800', fontSize: 15, marginTop: 6 }}>
                      {(Number(d.quoted_gold_ug) / 1000).toFixed(3)} mg · {d.expected_coin_amount} {d.coin} ({d.network})
                    </Text>
                    <Text style={s.meta} numberOfLines={1}>Tx: {d.tx_hash}</Text>
                    {d.reject_reason ? <Text style={{ color: C.danger, fontSize: 11, marginTop: 4 }}>Reason: {d.reject_reason}</Text> : null}

                    {(d.status === 'EXPIRED' || d.status === 'AMOUNT_MISMATCH') && d.user_accepted_recalc === null ? (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                        <Pressable onPress={() => respondRecalc(d.id, true)} style={s.acceptBtn}>
                          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 11 }}>Accept Recalculated Gold</Text>
                        </Pressable>
                        <Pressable onPress={() => respondRecalc(d.id, false)} style={s.refundBtn}>
                          <Text style={{ color: '#FCA5A5', fontWeight: '800', fontSize: 11 }}>Request Refund</Text>
                        </Pressable>
                      </View>
                    ) : null}

                    <Pressable
                      onPress={() =>
                        shareReceipt(`Gold Purchase ${d.cpay_gold_id}`, [
                          `Status: ${d.status}`,
                          `Gold: ${(Number(d.quoted_gold_ug) / 1000).toFixed(3)} mg`,
                          `Paid: ${d.expected_coin_amount} ${d.coin} (${d.network})`,
                          `TxHash: ${d.tx_hash}`,
                        ])
                      }
                      style={s.receiptLink}
                    >
                      <Ionicons name="share-outline" size={14} color="#C4B5FD" />
                      <Text style={{ color: '#C4B5FD', fontSize: 12, fontWeight: '700' }}>Share Receipt</Text>
                    </Pressable>
                  </Card>
                ))}

              {/* Redemptions List */}
              {(tab === 'ALL' || tab === 'REDEMPTIONS') &&
                (data?.redemptions ?? []).map((r) => (
                  <Card key={r.id}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>
                        REDEEM · {r.cpay_redeem_id}
                      </Text>
                      <Text style={s.statusPill}>{r.status}</Text>
                    </View>
                    <Text style={{ color: '#34D399', fontWeight: '800', fontSize: 15, marginTop: 6 }}>
                      {(Number(r.gold_ug) / 1000).toFixed(3)} mg → {r.payable_coin_amount} {r.coin} ({r.network})
                    </Text>
                    <Text style={s.meta} numberOfLines={1}>To: {r.payout_address}</Text>
                    {r.payout_tx_hash ? <Text style={s.meta} numberOfLines={1}>Payout Tx: {r.payout_tx_hash}</Text> : null}
                    {r.reject_reason ? <Text style={{ color: C.danger, fontSize: 11, marginTop: 4 }}>Reason: {r.reject_reason}</Text> : null}
                  </Card>
                ))}

              {(data?.deposits.length ?? 0) === 0 && (data?.redemptions.length ?? 0) === 0 ? (
                <Card>
                  <Text style={{ color: C.muted, textAlign: 'center', fontSize: 13 }}>
                    No gold transactions yet. Tap Buy 24K Gold to start from ₹10 equivalent.
                  </Text>
                </Card>
              ) : null}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 19, fontWeight: '900' },
  subtitle: { color: C.muted, fontSize: 11, marginTop: 2 },
  buyPill: { backgroundColor: '#D97706', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  vaultCard: { borderColor: 'rgba(251,191,36,0.45)', backgroundColor: 'rgba(30,22,10,0.92)' },
  eyebrow: { color: '#FBBF24', fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  bigGold: { color: '#fff', fontSize: 32, fontWeight: '900', marginTop: 6 },
  subGrams: { color: '#FDE047', fontSize: 13, fontWeight: '700' },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  metricBox: { width: '47%', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, padding: 10 },
  mLabel: { color: C.muted, fontSize: 11 },
  mVal: { color: '#fff', fontSize: 14, fontWeight: '800', marginTop: 3 },
  sectionTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  hint: { color: C.muted, fontSize: 12, marginTop: 4 },
  lotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: C.border,
  },
  lotRowActive: { borderColor: '#FBBF24', backgroundColor: 'rgba(251,191,36,0.12)' },
  maxBtn: {
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(251,191,36,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.4)',
  },
  statusPill: {
    color: '#FDE047',
    fontSize: 10,
    fontWeight: '900',
    backgroundColor: 'rgba(251,191,36,0.16)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  meta: { color: C.muted, fontSize: 11, marginTop: 4 },
  acceptBtn: { flex: 1, backgroundColor: C.success, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  refundBtn: { flex: 1, backgroundColor: 'rgba(239,68,68,0.18)', paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  receiptLink: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10 },
});

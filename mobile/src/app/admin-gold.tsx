import { useCallback, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button, C, Card, ErrorText, Field, shortAddr } from '../components/ui';
import { api, API_URL } from '../lib/api';
import { useAuth } from '../lib/auth';

type GoldAdminTab = 'deposits' | 'redemptions' | 'settings';

export default function AdminGoldPanel() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<GoldAdminTab>('deposits');
  const [dash, setDash] = useState<any>(null);
  const [deposits, setDeposits] = useState<any[]>([]);
  const [redemptions, setRedemptions] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [payoutHashes, setPayoutHashes] = useState<Record<string, string>>({});
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  // Settings form state
  const [enabled, setEnabled] = useState(false);
  const [buyingPaused, setBuyingPaused] = useState(false);
  const [heldGrams, setHeldGrams] = useState('0');
  const [buyMarginBps, setBuyMarginBps] = useState('150');
  const [sellMarginBps, setSellMarginBps] = useState('150');
  const [taxBps, setTaxBps] = useState('300');
  const [redeemFeeBps, setRedeemFeeBps] = useState('100');
  const [minBuyInr, setMinBuyInr] = useState('10');
  const [maxBuyInr, setMaxBuyInr] = useState('500000');
  const [savingSettings, setSavingSettings] = useState(false);

  const load = useCallback(async () => {
    try {
      const [d, deps, rdms] = await Promise.all([
        api.get<any>('/v1/admin/gold/dashboard'),
        api.get<{ items: any[] }>('/v1/admin/gold/deposits'),
        api.get<{ items: any[] }>('/v1/admin/gold/redemptions'),
      ]);
      setDash(d);
      setDeposits(deps.items);
      setRedemptions(rdms.items);
      setEnabled(Boolean(d.enabled));
      setBuyingPaused(Boolean(d.buyingPaused));
      setHeldGrams(String(d.physicalGoldHeldGrams ?? 0));
      if (d.settings) {
        setBuyMarginBps(String(d.settings.default_buy_margin_bps ?? 150));
        setSellMarginBps(String(d.settings.default_sell_margin_bps ?? 150));
        setTaxBps(String(d.settings.default_tax_bps ?? 300));
        setRedeemFeeBps(String(d.settings.redeem_fee_bps ?? 100));
        setMinBuyInr(String(d.settings.min_buy_inr ?? 10));
        setMaxBuyInr(String(d.settings.max_buy_inr ?? 500000));
      }
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!profile?.isAdmin) return;
      load();
    }, [profile?.isAdmin, load]),
  );

  if (!profile?.isAdmin) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: C.navy, padding: 24 }}>
        <Ionicons name="lock-closed" size={44} color={C.danger} />
        <Text style={{ color: '#fff', fontSize: 18, fontWeight: '900', marginTop: 12 }}>Admin Only</Text>
      </View>
    );
  }

  const verifyDeposit = async (id: string) => {
    setBusyId(id);
    try {
      const res = await api.post<{ verified: boolean; message: string }>(`/v1/admin/gold/deposits/${id}/verify`, {});
      Alert.alert(res.verified ? 'On-Chain Verified ✓' : 'Verification Notice', res.message);
      await load();
    } catch (e: any) {
      Alert.alert('Verify Failed', e.message);
    } finally {
      setBusyId(null);
    }
  };

  const reviewDeposit = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setBusyId(id);
    try {
      await api.post(`/v1/admin/gold/deposits/${id}/review`, {
        decision,
        reason: rejectReasons[id] || undefined,
      });
      await load();
    } catch (e: any) {
      Alert.alert('Review Error', e.message);
    } finally {
      setBusyId(null);
    }
  };

  const reviewRedemption = async (id: string, decision: 'APPROVED' | 'PAID' | 'REJECTED') => {
    if (decision === 'PAID' && !(payoutHashes[id]?.trim().length >= 16)) {
      Alert.alert('Payout Hash Required', 'Enter the Trust Wallet payout transaction hash before marking Paid.');
      return;
    }
    setBusyId(id);
    try {
      await api.post(`/v1/admin/gold/redemptions/${id}/review`, {
        decision,
        payoutTxHash: payoutHashes[id]?.trim() || undefined,
        reason: rejectReasons[id] || undefined,
      });
      await load();
    } catch (e: any) {
      Alert.alert('Redemption Error', e.message);
    } finally {
      setBusyId(null);
    }
  };

  const saveSettings = async () => {
    setSavingSettings(true);
    try {
      await api.patch('/v1/admin/gold/settings', {
        enabled,
        buyingPaused,
        physicalGoldHeldGrams: Number(heldGrams) || 0,
        defaultBuyMarginBps: Number(buyMarginBps) || 150,
        defaultSellMarginBps: Number(sellMarginBps) || 150,
        defaultTaxBps: Number(taxBps) || 300,
        redeemFeeBps: Number(redeemFeeBps) || 100,
        minBuyInr: Number(minBuyInr) || 10,
        maxBuyInr: Number(maxBuyInr) || 500000,
      });
      Alert.alert('Saved', 'Gold settings updated.');
      await load();
    } catch (e: any) {
      Alert.alert('Save Error', e.message);
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: C.navy }}>
        <View style={s.header}>
          <Pressable onPress={() => router.back()} style={s.backBtn} hitSlop={10}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </Pressable>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={{ color: '#fff', fontSize: 17, fontWeight: '900' }}>Admin · XAUt Investment</Text>
            <Text style={{ color: '#FDE047', fontSize: 11, fontWeight: '700' }}>
              {dash?.enabled ? '● XAUt LIVE' : '○ XAUt OFF'} · {dash?.buyingPaused ? 'BUY PAUSED' : 'BUY OPEN'}
            </Text>
          </View>
          <Pressable onPress={() => Linking.openURL(`${API_URL}/v1/admin/gold/export.csv`)} style={s.csvBtn}>
            <Ionicons name="download-outline" size={16} color="#FDE047" />
            <Text style={{ color: '#FDE047', fontSize: 11, fontWeight: '800' }}>CSV</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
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

        {/* Under-backed physical gold alert */}
        {dash?.underBackedAlert ? (
          <View style={s.alertBanner}>
            <Ionicons name="warning" size={20} color="#FCA5A5" />
            <Text style={{ color: '#FCA5A5', fontWeight: '800', fontSize: 12, flex: 1 }}>
              RESERVE ALERT: Physical gold held ({dash.physicalGoldHeldGrams.toFixed(4)} g) is LESS than gold owed to users (
              {dash.goldOwedGrams.toFixed(4)} g)!
            </Text>
          </View>
        ) : null}

        {/* Dashboard KPIs */}
        <View style={s.kpiGrid}>
          <View style={s.kpi}>
            <Text style={s.kpiLabel}>XAUt Owed</Text>
            <Text style={s.kpiVal}>{Number(dash?.xautOwed ?? 0).toFixed(6)} XAUt</Text>
          </View>
          <View style={s.kpi}>
            <Text style={s.kpiLabel}>Treasury XAUt Held</Text>
            <Text style={s.kpiVal}>{Number(dash?.xautHeld ?? 0).toFixed(6)} XAUt</Text>
          </View>
          <View style={s.kpi}>
            <Text style={s.kpiLabel}>Difference</Text>
            <Text style={[s.kpiVal, { color: (dash?.differenceXaut ?? 0) >= 0 ? C.success : C.danger }]}>
              {(dash?.differenceXaut ?? 0) >= 0 ? '+' : ''}
              {Number(dash?.differenceXaut ?? 0).toFixed(6)} XAUt
            </Text>
          </View>
          <View style={s.kpi}>
            <Text style={s.kpiLabel}>Pending Dep / Rdm</Text>
            <Text style={s.kpiVal}>
              {dash?.pendingDeposits ?? 0} / {dash?.pendingRedemptions ?? 0}
            </Text>
          </View>
        </View>

        {/* Tabs */}
        <View style={s.tabBar}>
          {(['deposits', 'redemptions', 'settings'] as GoldAdminTab[]).map((k) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[s.tabBtn, tab === k && s.tabBtnActive]}>
              <Text style={[s.tabText, tab === k && { color: '#fff' }]}>
                {k === 'deposits' ? `Deposits (${deposits.length})` : k === 'redemptions' ? `Redemptions (${redemptions.length})` : 'Settings'}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Deposits Tab */}
        {tab === 'deposits' &&
          deposits.map((d) => (
            <Card key={d.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 13 }}>
                  {d.cpay_gold_id} · {d.user_name} ({d.user_phone})
                </Text>
                <Text style={s.statusPill}>{d.status}</Text>
              </View>
              <Text style={{ color: '#FDE047', fontWeight: '800', marginTop: 6 }}>
                {Number(d.xaut_units ?? Number(d.quoted_gold_ug) / 31_103_476.8).toFixed(6)} XAUt · {d.expected_coin_amount} {d.coin} ({d.network}) ·{' '}
                {d.currency_code} {d.local_amount}
              </Text>
              <Text style={s.meta}>From: {shortAddr(d.sending_address)} → To: {shortAddr(d.receiving_address)}</Text>
              <Text style={s.meta} selectable>User Crypto Addr: {d.payout_address}</Text>
              {d.payout_upi ? (
                <Text style={[s.meta, { color: '#38BDF8', fontWeight: '700' }]} selectable>
                  User UPI ID: {d.payout_upi}
                </Text>
              ) : null}
              <Text style={s.meta} selectable>TxHash: {d.tx_hash}</Text>
              {d.onchain_message ? (
                <Text style={{ color: d.onchain_verified ? C.success : '#FBBF24', fontSize: 11, marginTop: 4, fontWeight: '700' }}>
                  On-Chain: {d.onchain_message}
                </Text>
              ) : null}

              {!['APPROVED', 'REJECTED'].includes(d.status) ? (
                <>
                  <TextInput
                    placeholder="Optional reject reason..."
                    placeholderTextColor={C.muted}
                    value={rejectReasons[d.id] ?? ''}
                    onChangeText={(v) => setRejectReasons((prev) => ({ ...prev, [d.id]: v }))}
                    style={s.miniInput}
                  />
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    <Pressable onPress={() => verifyDeposit(d.id)} disabled={busyId === d.id} style={s.btnVerify}>
                      <Text style={s.btnText}>Verify On-Chain</Text>
                    </Pressable>
                    <Pressable onPress={() => reviewDeposit(d.id, 'APPROVED')} disabled={busyId === d.id} style={s.btnApprove}>
                      <Text style={s.btnText}>Approve</Text>
                    </Pressable>
                    <Pressable onPress={() => reviewDeposit(d.id, 'REJECTED')} disabled={busyId === d.id} style={s.btnReject}>
                      <Text style={s.btnText}>Reject</Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
            </Card>
          ))}

        {/* Redemptions Tab */}
        {tab === 'redemptions' &&
          redemptions.map((r) => (
            <Card key={r.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 13 }}>
                  {r.cpay_redeem_id} · {r.user_name} ({r.user_phone})
                </Text>
                <Text style={s.statusPill}>{r.status}</Text>
              </View>
              <Text style={{ color: '#34D399', fontWeight: '800', marginTop: 6 }}>
                {Number(r.xaut_units ?? Number(r.gold_ug) / 31_103_476.8).toFixed(6)} XAUt (+{Number(r.yield_xaut ?? 0).toFixed(6)} Yield) → {r.payable_coin_amount} {r.coin} ({r.network})
              </Text>
              <Text style={[s.meta, { color: '#FDE047', fontWeight: '700' }]}>
                Held: {r.days_held ?? 0} days · Tier APY: {Number(r.apy_pct ?? Number(r.apy_bps ?? 0) / 100).toFixed(2)}% · Net: {r.currency_code} {r.net_local}
              </Text>
              <Text style={s.meta} selectable>Payout Crypto Addr: {r.payout_address}</Text>
              {r.payout_upi ? (
                <Text style={[s.meta, { color: '#38BDF8', fontWeight: '700' }]} selectable>
                  Payout UPI ID: {r.payout_upi}
                </Text>
              ) : null}
              {r.payout_tx_hash ? <Text style={s.meta}>Paid Tx: {r.payout_tx_hash}</Text> : null}

              {!['PAID', 'REJECTED'].includes(r.status) ? (
                <>
                  <TextInput
                    placeholder="Trust Wallet Payout TxHash (required for Mark Paid)"
                    placeholderTextColor={C.muted}
                    value={payoutHashes[r.id] ?? ''}
                    onChangeText={(v) => setPayoutHashes((prev) => ({ ...prev, [r.id]: v }))}
                    style={s.miniInput}
                  />
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    {r.status === 'REQUESTED' ? (
                      <Pressable onPress={() => reviewRedemption(r.id, 'APPROVED')} disabled={busyId === r.id} style={s.btnVerify}>
                        <Text style={s.btnText}>Approve</Text>
                      </Pressable>
                    ) : null}
                    <Pressable onPress={() => reviewRedemption(r.id, 'PAID')} disabled={busyId === r.id} style={s.btnApprove}>
                      <Text style={s.btnText}>Mark Paid</Text>
                    </Pressable>
                    <Pressable onPress={() => reviewRedemption(r.id, 'REJECTED')} disabled={busyId === r.id} style={s.btnReject}>
                      <Text style={s.btnText}>Reject</Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
            </Card>
          ))}

        {/* Settings Tab */}
        {tab === 'settings' && (
          <Card>
            <View style={s.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>Enable Gold Investment</Text>
                <Text style={{ color: C.muted, fontSize: 11 }}>Master Admin On/Off Switch</Text>
              </View>
              <Switch value={enabled} onValueChange={setEnabled} trackColor={{ true: '#D97706' }} />
            </View>
            <View style={s.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>Pause Buying</Text>
                <Text style={{ color: C.muted, fontSize: 11 }}>Keep wallet & redemptions open while pausing new buys</Text>
              </View>
              <Switch value={buyingPaused} onValueChange={setBuyingPaused} trackColor={{ true: C.danger }} />
            </View>

            <Field label="Physical Gold Held (grams)" value={heldGrams} onChangeText={setHeldGrams} keyboardType="decimal-pad" />
            <Field label="Buy Margin (bps, 150 = 1.5%)" value={buyMarginBps} onChangeText={setBuyMarginBps} keyboardType="number-pad" />
            <Field label="Sell Margin (bps, 150 = 1.5%)" value={sellMarginBps} onChangeText={setSellMarginBps} keyboardType="number-pad" />
            <Field label="Default Tax (bps, 300 = 3%)" value={taxBps} onChangeText={setTaxBps} keyboardType="number-pad" />
            <Field label="Redeem Fee (bps, 100 = 1%)" value={redeemFeeBps} onChangeText={setRedeemFeeBps} keyboardType="number-pad" />
            <Field label="Minimum Buy (INR equivalent)" value={minBuyInr} onChangeText={setMinBuyInr} keyboardType="decimal-pad" />
            <Field label="Maximum Buy (INR equivalent)" value={maxBuyInr} onChangeText={setMaxBuyInr} keyboardType="decimal-pad" />

            <Button title="Save Gold Settings" onPress={saveSettings} loading={savingSettings} />
          </Card>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  csvBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(251,191,36,0.16)',
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(239,68,68,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.45)',
    marginBottom: 12,
  },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  kpi: {
    width: '48%',
    backgroundColor: C.card,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  kpiLabel: { color: C.muted, fontSize: 11 },
  kpiVal: { color: '#fff', fontSize: 17, fontWeight: '900', marginTop: 4 },
  tabBar: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  tabBtnActive: { backgroundColor: '#D97706' },
  tabText: { color: C.muted, fontWeight: '800', fontSize: 12 },
  statusPill: {
    color: '#FDE047',
    fontSize: 10,
    fontWeight: '900',
    backgroundColor: 'rgba(251,191,36,0.16)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  meta: { color: C.muted, fontSize: 11, marginTop: 3 },
  miniInput: {
    marginTop: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: '#fff',
    fontSize: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  btnVerify: { flex: 1, backgroundColor: '#4F46E5', paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  btnApprove: { flex: 1, backgroundColor: '#059669', paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  btnReject: { flex: 1, backgroundColor: '#DC2626', paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 11 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
    marginBottom: 10,
  },
});

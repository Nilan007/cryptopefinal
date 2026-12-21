import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { C, Card, Chip, CpLogo, ErrorText, shortAddr } from '../components/ui';
import { AdminOverview, AdminUser, api, SwapRecord } from '../lib/api';
import { countryFlag } from '../lib/countries';
import { useAuth } from '../lib/auth';

type AdminTab = 'swaps' | 'users' | 'treasury';
type SwapFilter = 'ALL' | 'PENDING_VERIFY' | 'VERIFIED' | 'COMPLETED' | 'FAILED';

export default function AdminPanel() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<AdminTab>('swaps');
  const [filter, setFilter] = useState<SwapFilter>('ALL');
  const [userSearch, setUserSearch] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [userTotalPages, setUserTotalPages] = useState(1);
  const [userTotal, setUserTotal] = useState(0);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [swaps, setSwaps] = useState<SwapRecord[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [ov, sw, us] = await Promise.all([
        api.get<AdminOverview>('/v1/admin/overview'),
        api.get<{ items: SwapRecord[] }>(`/v1/admin/swaps${filter !== 'ALL' ? `?status=${filter}` : ''}`),
        api.get<{ users: AdminUser[]; total?: number; totalPages?: number }>(
          `/v1/admin/users?page=${userPage}&limit=50${userSearch ? `&q=${encodeURIComponent(userSearch)}` : ''}`,
        ),
      ]);
      setOverview(ov);
      setSwaps(sw.items);
      setUsers(us.users);
      setUserTotal(us.total ?? us.users.length);
      setUserTotalPages(us.totalPages ?? 1);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, [filter, userSearch, userPage]);

  useFocusEffect(
    useCallback(() => {
      if (!profile?.isAdmin) return;
      load();
    }, [profile?.isAdmin, load]),
  );

  // Strict client-side guard (backend also enforces 403 ADMIN_ONLY)
  if (!profile?.isAdmin) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: C.navy, padding: 24 }}>
        <Ionicons name="lock-closed" size={48} color={C.danger} />
        <Text style={{ color: '#fff', fontSize: 18, fontWeight: '900', marginTop: 12 }}>Admin Access Restricted</Text>
        <Text style={{ color: '#94A3B8', textAlign: 'center', marginTop: 6 }}>
          Only the authorized administrator can access the CryptoPay Control Center.
        </Text>
        <Pressable onPress={() => router.replace('/home')} style={{ marginTop: 20, backgroundColor: C.primary, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 }}>
          <Text style={{ color: '#fff', fontWeight: '800' }}>Return Home</Text>
        </Pressable>
      </View>
    );
  }

  const copy = async (key: string, val: string) => {
    await Clipboard.setStringAsync(val);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  const verifyOnChain = async (swapId: string) => {
    setBusyId(swapId);
    try {
      await api.post(`/v1/admin/swaps/${swapId}/verify`);
      await load();
    } catch (e: any) {
      Alert.alert('Verification Error', e.message);
    } finally {
      setBusyId(null);
    }
  };

  const reviewSwap = (sw: SwapRecord, decision: 'COMPLETED' | 'FAILED') => {
    Alert.alert(
      decision === 'COMPLETED' ? 'Confirm Swap Success?' : 'Mark Swap Failed?',
      `${sw.user.name} · ${sw.cryptoAmount} ${sw.asset} → ${sw.fiatSymbol}${sw.fiatAmount} ${sw.fiatCurrency}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: decision === 'COMPLETED' ? 'Confirm Success' : 'Mark Failed',
          style: decision === 'FAILED' ? 'destructive' : 'default',
          onPress: async () => {
            setBusyId(sw.id);
            try {
              await api.post(`/v1/admin/swaps/${sw.id}/review`, {
                decision,
                adminNote: decision === 'COMPLETED' ? 'Confirmed by Admin' : 'Rejected by Admin',
              });
              await load();
            } catch (e: any) {
              Alert.alert('Error', e.message);
            } finally {
              setBusyId(null);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* Executive Dark Navy Header */}
      <SafeAreaView edges={['top']} style={{ backgroundColor: C.navy }}>
        <View style={s.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} style={s.backBtn}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </Pressable>
          <CpLogo size={32} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={{ color: '#fff', fontSize: 17, fontWeight: '900' }}>Admin Control Center</Text>
            <Text style={{ color: C.cyanGlow, fontSize: 11, fontWeight: '700' }}>● Authorized: {profile.phone}</Text>
          </View>
          <Pressable onPress={load} style={s.backBtn}>
            <Ionicons name="refresh" size={18} color={C.cyanGlow} />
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

        {/* Executive KPI Grid */}
        <View style={s.kpiGrid}>
          <KpiCard icon="people" color="#0284C7" label="Total Users" value={String(overview?.totalUsers ?? '—')} />
          <KpiCard icon="wallet" color="#4F46E5" label="Linked Wallets" value={String(overview?.totalLinkedWallets ?? '—')} />
          <KpiCard icon="swap-horizontal" color="#059669" label="Total Swaps" value={String(overview?.swaps.total ?? '—')} />
          <KpiCard
            icon="time"
            color="#D97706"
            label="Pending / Verified"
            value={`${overview?.swaps.pending ?? 0} / ${overview?.swaps.verified ?? 0}`}
          />
        </View>

        {/* Gold Admin Control Entry */}
        <Pressable
          onPress={() => router.push('/admin-gold')}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'rgba(217, 119, 6, 0.16)',
            borderWidth: 1,
            borderColor: 'rgba(251, 191, 36, 0.4)',
            borderRadius: 14,
            padding: 14,
            marginBottom: 14,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <Ionicons name="sparkles" size={22} color="#FDE047" />
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontWeight: '900', fontSize: 15 }}>24K Gold Management</Text>
              <Text style={{ color: '#FDE68A', fontSize: 11, marginTop: 2 }}>
                Master On/Off Switch · Reserves · Deposits · Redemptions · CSV
              </Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#FDE047" />
        </Pressable>

        {/* Section Tabs */}
        <View style={s.tabBar}>
          {(
            [
              ['swaps', 'Crypto Swaps', 'swap-horizontal'],
              ['users', 'All Users', 'people'],
              ['treasury', 'Treasury', 'shield-checkmark'],
            ] as [AdminTab, string, keyof typeof Ionicons.glyphMap][]
          ).map(([k, lbl, icon]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[s.tabBtn, tab === k && s.tabActive]}>
              <Ionicons name={icon} size={15} color={tab === k ? '#fff' : C.muted} />
              <Text style={[s.tabText, tab === k && { color: '#fff' }]}>{lbl}</Text>
            </Pressable>
          ))}
        </View>

        {/* TAB 1: CRYPTO -> FIAT SWAPS */}
        {tab === 'swaps' ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
              {(
                [
                  ['ALL', 'All'],
                  ['PENDING_VERIFY', 'Pending'],
                  ['VERIFIED', 'Verified'],
                  ['COMPLETED', 'Success'],
                  ['FAILED', 'Failed'],
                ] as [SwapFilter, string][]
              ).map(([k, lbl]) => (
                <Chip key={k} label={lbl} active={filter === k} onPress={() => setFilter(k)} />
              ))}
            </View>

            {swaps.length === 0 ? (
              <Card>
                <Text style={{ color: C.muted, textAlign: 'center', paddingVertical: 16 }}>No swap requests in this filter</Text>
              </Card>
            ) : null}

            {swaps.map((sw) => (
              <Card key={sw.id} style={{ padding: 14 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={{ fontWeight: '900', fontSize: 15, color: C.text }}>{sw.user.name}</Text>
                    <Text style={{ fontSize: 11, color: C.muted }}>
                      {sw.user.payId} · {sw.user.phone}
                    </Text>
                  </View>
                  <StatusTag status={sw.status} />
                </View>

                <View style={s.swapAmountBox}>
                  <View>
                    <Text style={{ fontSize: 11, color: C.muted }}>User Sent</Text>
                    <Text style={{ fontSize: 16, fontWeight: '900', color: C.navy }}>
                      {sw.cryptoAmount} {sw.asset} ({sw.network})
                    </Text>
                  </View>
                  <Ionicons name="arrow-forward" size={18} color={C.primary} />
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 11, color: C.muted }}>Fiat Payout</Text>
                    <Text style={{ fontSize: 16, fontWeight: '900', color: C.success }}>
                      {sw.fiatSymbol}
                      {sw.fiatAmount.toLocaleString('en-IN')} {sw.fiatCurrency}
                    </Text>
                  </View>
                </View>

                {/* Treasury Verification Status */}
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: sw.treasuryVerified ? 'rgba(34, 197, 94, 0.16)' : 'rgba(245, 158, 11, 0.16)',
                    padding: 8,
                    borderRadius: 10,
                    marginBottom: 8,
                  }}
                >
                  <Ionicons
                    name={sw.treasuryVerified ? 'checkmark-circle' : 'alert-circle'}
                    size={16}
                    color={sw.treasuryVerified ? C.success : C.warning}
                  />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: sw.treasuryVerified ? C.success : C.warning, marginLeft: 6, flex: 1 }}>
                    {sw.treasuryVerified ? 'Treasury Wallet Confirmed Receipt' : sw.verifyMessage || 'Not yet verified on-chain'}
                  </Text>
                </View>

                <MetaRow label="Swap ID" value={sw.cpaySwapId} />
                {sw.payoutDetails ? <MetaRow label="Payout UPI / Bank" value={sw.payoutDetails} /> : null}
                <MetaRow label="Treasury Wallet" value={shortAddr(sw.treasuryAddress)} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                  <Text style={{ fontSize: 11, color: C.muted }}>Tx Hash: {sw.txHash ? shortAddr(sw.txHash) : 'Not submitted'}</Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {sw.txHash ? (
                      <Pressable onPress={() => copy(sw.id, sw.txHash!)}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: C.primary }}>{copied === sw.id ? 'Copied ✓' : 'Copy Hash'}</Text>
                      </Pressable>
                    ) : null}
                    {sw.explorerUrl ? (
                      <Pressable onPress={() => Linking.openURL(sw.explorerUrl!)}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: C.indigo }}>Explorer ↗</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                {/* Admin Action Buttons */}
                <View style={s.actionRow}>
                  <Pressable
                    onPress={() => verifyOnChain(sw.id)}
                    disabled={busyId === sw.id}
                    style={[s.adminBtn, { backgroundColor: C.primaryLight }]}
                  >
                    <Text style={{ color: C.primary, fontWeight: '800', fontSize: 12 }}>
                      {busyId === sw.id ? 'Checking…' : 'Verify On-Chain'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => reviewSwap(sw, 'COMPLETED')}
                    disabled={busyId === sw.id || sw.status === 'COMPLETED'}
                    style={[s.adminBtn, { backgroundColor: C.success, opacity: sw.status === 'COMPLETED' ? 0.45 : 1 }]}
                  >
                    <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>Confirm Success</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => reviewSwap(sw, 'FAILED')}
                    disabled={busyId === sw.id || sw.status === 'FAILED'}
                    style={[s.adminBtn, { backgroundColor: C.danger, opacity: sw.status === 'FAILED' ? 0.45 : 1 }]}
                  >
                    <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>Fail</Text>
                  </Pressable>
                </View>
              </Card>
            ))}
          </>
        ) : null}

        {/* TAB 2: ALL USERS (Paginated & Detailed for 1,000s of users) */}
        {tab === 'users' ? (
          <>
            <View style={s.searchBox}>
              <Ionicons name="search" size={16} color={C.muted} style={{ marginRight: 8 }} />
              <TextInput
                value={userSearch}
                onChangeText={(v) => {
                  setUserSearch(v);
                  setUserPage(1);
                }}
                placeholder="Search by name, Pay ID, phone, or country..."
                placeholderTextColor="#94A3B8"
                style={{ flex: 1, height: 42, fontSize: 14, color: C.text }}
              />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ color: C.muted, fontSize: 11, fontWeight: '700' }}>
                Showing {users.length} of {userTotal} users (Page {userPage}/{userTotalPages})
              </Text>
              {userTotalPages > 1 ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    disabled={userPage <= 1}
                    onPress={() => setUserPage((p) => Math.max(1, p - 1))}
                    style={{ opacity: userPage <= 1 ? 0.4 : 1, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: C.card }}
                  >
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>‹ Prev</Text>
                  </Pressable>
                  <Pressable
                    disabled={userPage >= userTotalPages}
                    onPress={() => setUserPage((p) => Math.min(userTotalPages, p + 1))}
                    style={{ opacity: userPage >= userTotalPages ? 0.4 : 1, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: C.card }}
                  >
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>Next ›</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
            <Card style={{ paddingVertical: 4 }}>
              {users.map((u, i) => (
                <View key={u.id} style={[{ paddingVertical: 12 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.border }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '800', fontSize: 14, color: C.text }}>
                        {countryFlag(u.countryCode)} {u.name} {u.gender ? `(${u.gender})` : ''}
                      </Text>
                      <Text style={{ fontSize: 12, color: C.primary, fontWeight: '600' }}>{u.payId ?? 'No Pay ID'}</Text>
                      <Text style={{ fontSize: 11, color: C.muted }}>{u.phone} · {u.currencyCode ?? 'INR'}</Text>
                      <Text style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>
                        ID: {u.idProofType ? `${u.idProofType} ${u.idProofMasked ?? ''}` : 'Pending'} ·{' '}
                        {u.hasIdProofDoc ? 'Doc Uploaded ✓' : 'No Doc'} · KYC: {u.kycStatus}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: C.text }}>
                        {u.walletCount} Wallets · {u.swapCount} Swaps
                      </Text>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#FDE047', marginTop: 2 }}>
                        Gold: {(u.goldHoldingsMg ?? 0).toFixed(2)} mg
                      </Text>
                      <Text style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>
                        {new Date(u.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                      </Text>
                    </View>
                  </View>
                </View>
              ))}
            </Card>
          </>
        ) : null}

        {/* TAB 3: TREASURY WALLETS WITH LIVE ON-CHAIN BALANCES */}
        {tab === 'treasury' ? (
          <Card>
            <Text style={{ fontWeight: '900', fontSize: 15, color: C.text, marginBottom: 10 }}>
              Treasury Wallets · Live On-Chain Balances
            </Text>
            {(overview?.treasuryWallets ?? []).map((tw, i) => (
              <View key={`${tw.chain}-${tw.asset}`} style={[{ paddingVertical: 12 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.border }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontWeight: '800', color: C.text, flex: 1 }}>{tw.label}</Text>
                  <Text style={{ fontWeight: '900', color: C.success, fontSize: 14, marginRight: 10 }}>
                    {tw.balance ?? '—'} {tw.asset}
                  </Text>
                  <Pressable onPress={() => copy(`tw-${i}`, tw.address)}>
                    <Text style={{ color: C.primary, fontWeight: '800', fontSize: 12 }}>{copied === `tw-${i}` ? 'Copied ✓' : 'Copy'}</Text>
                  </Pressable>
                </View>
                <Text selectable style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>
                  {tw.address}
                </Text>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}

function KpiCard({ icon, color, label, value }: { icon: keyof typeof Ionicons.glyphMap; color: string; label: string; value: string }) {
  return (
    <View style={s.kpiCard}>
      <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: color + '18', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={17} color={color} />
      </View>
      <Text style={{ fontSize: 22, fontWeight: '900', color: C.text, marginTop: 8 }}>{value}</Text>
      <Text style={{ fontSize: 11, color: C.muted, fontWeight: '600', marginTop: 2 }}>{label}</Text>
    </View>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 3 }}>
      <Text style={{ fontSize: 11, color: C.muted }}>{label}</Text>
      <Text style={{ fontSize: 11, fontWeight: '700', color: C.text }}>{value}</Text>
    </View>
  );
}

function StatusTag({ status }: { status: SwapRecord['status'] }) {
  const map: Record<string, { bg: string; fg: string; label: string }> = {
    COMPLETED: { bg: 'rgba(34, 197, 94, 0.2)', fg: '#4ADE80', label: 'SUCCESS' },
    VERIFIED: { bg: 'rgba(56, 189, 248, 0.2)', fg: '#7DD3FC', label: 'VERIFIED' },
    FAILED: { bg: 'rgba(239, 68, 68, 0.2)', fg: '#F87171', label: 'FAILED' },
    PENDING_VERIFY: { bg: 'rgba(245, 158, 11, 0.2)', fg: '#FCD34D', label: 'PENDING' },
  };
  const m = map[status] ?? map.PENDING_VERIFY;
  return (
    <View style={{ backgroundColor: m.bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}>
      <Text style={{ color: m.fg, fontSize: 10, fontWeight: '900' }}>{m.label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: C.navyCard,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 14 },
  kpiCard: {
    width: '48.5%',
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  tabBar: { flexDirection: 'row', backgroundColor: C.card, borderRadius: 14, padding: 4, marginBottom: 14, borderWidth: 1, borderColor: C.border },
  tabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: 11, gap: 5 },
  tabActive: { backgroundColor: C.navy },
  tabText: { fontSize: 12, fontWeight: '800', color: C.muted },
  swapAmountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: C.bg,
    borderRadius: 12,
    padding: 10,
    marginVertical: 10,
  },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  adminBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 10,
  },
});

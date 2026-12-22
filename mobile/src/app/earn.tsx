import { useCallback, useMemo, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { C, Card, Chip } from '../components/ui';
import { api, YieldPool } from '../lib/api';
import { useTheme } from '../lib/theme';

type EarnFilter = 'ALL' | 'STABLE' | 'LOW_RISK' | 'SOL' | 'BSC' | 'ETH';

function fmtTvl(n: number) {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n.toLocaleString('en-US')}`;
}

export default function Earn() {
  const { colors, isLight } = useTheme();
  const [pools, setPools] = useState<YieldPool[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [filter, setFilter] = useState<EarnFilter>('ALL');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const res = await api.get<{ updatedAt: string; items: YieldPool[] }>('/v1/earn');
    setPools(res.items);
    setUpdatedAt(res.updatedAt);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => undefined);
    }, [load]),
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pools.filter((p) => {
      if (filter === 'STABLE' && !p.stablecoin) return false;
      if (filter === 'LOW_RISK' && p.risk !== 'Low') return false;
      if (filter === 'SOL' && !p.chain.toLowerCase().includes('solana')) return false;
      if (filter === 'BSC' && !p.chain.toLowerCase().includes('bsc') && !p.chain.toLowerCase().includes('binance')) return false;
      if (filter === 'ETH' && !p.chain.toLowerCase().includes('ethereum')) return false;
      if (!q) return true;
      return `${p.platform} ${p.symbol} ${p.chain}`.toLowerCase().includes(q);
    });
  }, [pools, filter, search]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: colors.navy }}>
        <View style={s.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} style={[s.backBtn, isLight && { backgroundColor: 'rgba(255,255,255,0.14)' }]}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900' }}>Earn · Top 25 Yields</Text>
            <Text style={{ color: isLight ? '#FDBA74' : C.cyanGlow, fontSize: 11, fontWeight: '700', marginTop: 2 }}>
              ● Auto-refreshes every 3 hours {updatedAt ? `· Updated ${new Date(updatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}
            </Text>
          </View>
        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            tintColor={colors.primary}
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load().catch(() => undefined);
              setRefreshing(false);
            }}
          />
        }
      >
        <View style={[s.searchBox, isLight && { backgroundColor: '#FFFFFF', borderColor: '#CBD5E1' }]}>
          <Ionicons name="search" size={16} color={colors.muted} style={{ marginRight: 8 }} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search Aave, Lido, Jito, Kamino, Venus, USDT..."
            placeholderTextColor="#94A3B8"
            style={{ flex: 1, height: 42, fontSize: 14, color: colors.text }}
          />
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
          {(
            [
              ['ALL', 'Top 25'],
              ['STABLE', 'Stablecoins'],
              ['LOW_RISK', 'Low Risk'],
              ['SOL', 'Solana'],
              ['BSC', 'BSC'],
              ['ETH', 'Ethereum'],
            ] as [EarnFilter, string][]
          ).map(([k, lbl]) => (
            <Chip key={k} label={lbl} active={filter === k} onPress={() => setFilter(k)} />
          ))}
        </View>

        {filtered.map((p, idx) => (
          <Card key={p.id} style={{ padding: 14, marginBottom: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                <View style={s.rankBadge}>
                  <Text style={{ color: C.primary, fontWeight: '900', fontSize: 12 }}>#{idx + 1}</Text>
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={{ fontSize: 15, fontWeight: '900', color: C.text }}>{p.platform}</Text>
                  <Text style={{ fontSize: 12, color: C.muted, marginTop: 1 }}>
                    {p.symbol} · {p.chain} · TVL {fmtTvl(p.tvlUsd)}
                  </Text>
                </View>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 20, fontWeight: '900', color: C.success }}>{p.apy.toFixed(2)}%</Text>
                <Text style={{ fontSize: 10, color: C.muted, fontWeight: '700' }}>APY</Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.border }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <View style={{ backgroundColor: p.risk === 'Low' ? '#ECFDF5' : p.risk === 'Medium' ? '#FFFBEB' : '#FEF2F2', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 }}>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: p.risk === 'Low' ? C.success : p.risk === 'Medium' ? C.warning : C.danger }}>
                    {p.risk} Risk
                  </Text>
                </View>
                {p.stablecoin ? (
                  <View style={{ backgroundColor: C.primaryLight, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 }}>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: C.primary }}>Stablecoin</Text>
                  </View>
                ) : null}
              </View>

              <Pressable onPress={() => Linking.openURL(p.url)} style={s.investBtn}>
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>Invest ↗</Text>
              </Pressable>
            </View>
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14 },
  backBtn: { width: 36, height: 36, borderRadius: 11, backgroundColor: C.navyCard, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: C.border, marginBottom: 10 },
  rankBadge: { width: 34, height: 34, borderRadius: 10, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  investBtn: { backgroundColor: C.navy, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10 },
});

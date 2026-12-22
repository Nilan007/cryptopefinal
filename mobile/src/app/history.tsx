import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BottomNav, C, Chip, fmtInr, StatusBadge } from '../components/ui';
import { api, Tx } from '../lib/api';
import { countryFlag } from '../lib/countries';
import { txTitle } from '../lib/format';

type Filter = 'ALL' | 'OUT' | 'IN' | 'PROCESSING' | 'FAILED';

export default function History() {
  const [items, setItems] = useState<Tx[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('ALL');

  const load = useCallback(async (before?: string) => {
    const r = await api.get<{ items: Tx[]; nextCursor: string | null }>(`/v1/transactions?limit=40${before ? `&before=${encodeURIComponent(before)}` : ''}`);
    setItems((prev) => (before ? [...prev, ...r.items] : r.items));
    setCursor(r.nextCursor);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => undefined);
    }, [load]),
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((t) => {
      if (filter === 'OUT' && t.direction !== 'OUT') return false;
      if (filter === 'IN' && t.direction !== 'IN') return false;
      if (filter === 'PROCESSING' && t.status !== 'PROCESSING' && t.status !== 'PENDING' && t.status !== 'TRANSFERRED') return false;
      if (filter === 'FAILED' && t.status !== 'FAILED') return false;
      if (!q) return true;
      const hay = [
        txTitle(t),
        t.cpayTxId,
        t.asset,
        t.network ?? '',
        t.txHash ?? '',
        t.from?.payId ?? '',
        t.to?.payId ?? '',
        t.note ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, search, filter]);

  const monthLabel = useMemo(() => {
    if (!filtered.length) return '';
    return new Date(filtered[0].createdAt).toLocaleString('en-IN', { month: 'short', year: 'numeric' }).toUpperCase();
  }, [filtered]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: C.navy }}>
        <View style={s.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 }}>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
              hitSlop={10}
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: 'rgba(255,255,255,0.08)',
                borderWidth: 1,
                borderColor: 'rgba(167,139,250,0.28)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="arrow-back" size={19} color="#FFFFFF" />
            </Pressable>
            <Text style={[s.title, { marginBottom: 0 }]}>History</Text>
          </View>
          <View style={s.searchBox}>
            <Text style={{ fontSize: 16, marginRight: 8 }}>🔍</Text>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search name, Pay ID, tx hash, coin..."
              placeholderTextColor="#9CA3AF"
              style={{ flex: 1, fontSize: 14, color: C.text, height: 42 }}
            />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
            {(
              [
                ['ALL', 'All'],
                ['OUT', 'Paid'],
                ['IN', 'Received'],
                ['PROCESSING', 'Processing'],
                ['FAILED', 'Failed'],
              ] as [Filter, string][]
            ).map(([k, lbl]) => (
              <Chip key={k} label={lbl} active={filter === k} onPress={() => setFilter(k)} />
            ))}
          </View>
        </View>
      </SafeAreaView>

      <FlatList
        data={filtered}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load().catch(() => undefined);
              setRefreshing(false);
            }}
          />
        }
        onEndReached={() => (cursor && filtered.length >= 30 ? load(cursor).catch(() => undefined) : undefined)}
        ListHeaderComponent={
          monthLabel ? (
            <Text style={{ fontSize: 12, fontWeight: '800', color: C.muted, letterSpacing: 0.8, marginBottom: 8 }}>{monthLabel}</Text>
          ) : undefined
        }
        ListEmptyComponent={
          <Text style={{ textAlign: 'center', color: C.muted, marginTop: 48 }}>No matching transactions yet</Text>
        }
        renderItem={({ item: t }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/result', params: { id: t.id } })}
            style={s.row}
          >
            <View style={s.dirCircle}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: C.text }}>{t.direction === 'IN' ? '↙' : '↗'}</Text>
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ fontSize: 11, color: C.muted }}>{t.direction === 'IN' ? 'Received from' : 'Paid to'}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Text style={{ fontSize: 13 }}>{countryFlag(t.direction === 'IN' ? t.from?.countryCode : t.to?.countryCode)}</Text>
                <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }} numberOfLines={1}>
                  {txTitle(t)}
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                {new Date(t.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: t.direction === 'IN' ? C.success : C.text }}>
                {t.direction === 'IN' ? '+ ' : ''}
                {t.amount} {t.asset}
              </Text>
              {t.inrValue !== null && t.inrValue !== undefined ? (
                <Text style={{ fontSize: 11, color: C.muted, marginTop: 1 }}>{fmtInr(t.inrValue)}</Text>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 6 }}>
                <Text style={{ fontSize: 11, color: C.muted }}>
                  {t.direction === 'IN' ? 'Credited' : 'Debited'} · {t.network ?? 'CPay'}
                </Text>
                <StatusBadge status={t.status} />
              </View>
            </View>
          </Pressable>
        )}
      />
      <BottomNav active="history" />
    </View>
  );
}

const s = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, backgroundColor: C.navy },
  title: { fontSize: 24, fontWeight: '900', color: C.text, marginBottom: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3EFFA',
    borderRadius: 999,
    paddingHorizontal: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  dirCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F4F2F8',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BottomNav, C } from '../components/ui';
import { api, DirectoryUser } from '../lib/api';
import { countryFlag } from '../lib/countries';

const AVATAR_COLORS = ['#0284C7', '#4F46E5', '#059669', '#D97706', '#0891B2', '#7C3AED'];

export default function Contacts() {
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (q = '') => {
    const r = await api.get<{ users: DirectoryUser[] }>(`/v1/users${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    setUsers(r.users);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(search).catch(() => undefined);
    }, [load, search]),
  );

  useEffect(() => {
    const t = setTimeout(() => load(search).catch(() => undefined), 250);
    return () => clearTimeout(t);
  }, [search, load]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: C.navy }}>
        <View style={s.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.title} numberOfLines={1}>Send Money</Text>
              <Text style={{ fontSize: 12, color: C.muted }} numberOfLines={2}>
                Pick a CryptoPe user or search by Pay ID / phone
              </Text>
            </View>
            <Pressable onPress={() => router.push('/pay')} style={[s.newPayBtn, { flexShrink: 0 }]}>
              <Ionicons name="wallet-outline" size={15} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12, marginLeft: 5 }} numberOfLines={1}>
                Pay Addr
              </Text>
            </Pressable>
          </View>
          <View style={s.searchBox}>
            <Ionicons name="search" size={18} color={C.muted} style={{ marginRight: 8 }} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search name, Pay ID, or phone number..."
              placeholderTextColor="#94A3B8"
              style={{ flex: 1, height: 44, fontSize: 14, color: C.text }}
            />
            {search ? (
              <Pressable onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={18} color={C.muted} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </SafeAreaView>

      <FlatList
        data={users}
        keyExtractor={(u) => u.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load(search).catch(() => undefined);
              setRefreshing(false);
            }}
          />
        }
        ListHeaderComponent={
          <Text style={{ fontSize: 11, fontWeight: '800', color: C.muted, letterSpacing: 0.8, marginBottom: 10 }}>
            AVAILABLE CRYPTOPE USERS ({users.length})
          </Text>
        }
        ListEmptyComponent={
          <View style={{ alignItems: 'center', marginTop: 48 }}>
            <Ionicons name="people-outline" size={44} color={C.muted} />
            <Text style={{ color: C.muted, marginTop: 10 }}>No matching users found</Text>
          </View>
        }
        renderItem={({ item: u, index }) => {
          const color = AVATAR_COLORS[index % AVATAR_COLORS.length];
          const nets = Array.isArray(u.networks) ? u.networks : [];
          return (
            <Pressable
              onPress={() => router.push({ pathname: '/chat', params: { userId: u.id } })}
              style={s.card}
            >
              <View style={[s.avatar, { backgroundColor: color }]}>
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>{u.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: C.text }}>
                  {countryFlag((u as any).countryCode)} {u.name}
                </Text>
                <Text style={{ fontSize: 12, color: C.primary, fontWeight: '600', marginTop: 1 }}>{u.payId}</Text>
                <Text style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{u.phoneMasked}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                {nets.length > 0 ? (
                  <View style={s.netPill}>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: C.success }}>{nets.join(' · ')}</Text>
                  </View>
                ) : (
                  <Text style={{ fontSize: 10, color: C.muted }}>No wallet linked</Text>
                )}
                <Ionicons name="chevron-forward" size={18} color={C.muted} style={{ marginTop: 4 }} />
              </View>
            </Pressable>
          );
        }}
      />
      <BottomNav active="contacts" />
    </View>
  );
}

const s = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14, backgroundColor: C.navy, borderBottomWidth: 1, borderBottomColor: C.border },
  title: { fontSize: 22, fontWeight: '900', color: C.text },
  newPayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.bg,
    borderRadius: 14,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    padding: 14,
    borderRadius: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  avatar: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  netPill: { backgroundColor: 'rgba(34, 197, 94, 0.16)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
});

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BottomNav, Button, C, shortAddr } from '../components/ui';
import { api, DirectoryUser, Tx } from '../lib/api';
import { countryFlag } from '../lib/countries';
import {
  contactKeyForAddress,
  contactKeyForUser,
  ContactPrefMap,
  getContactPrefs,
  setContactPref,
} from '../lib/contactPrefs';
import { useTheme } from '../lib/theme';

const AVATAR_COLORS = ['#0284C7', '#4F46E5', '#059669', '#D97706', '#0891B2', '#7C3AED'];

const NETWORK_BADGES: Record<string, { label: string; color: string; bg: string }> = {
  BSC: { label: 'BNB · BEP20', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.16)' },
  BNB: { label: 'BNB · BEP20', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.16)' },
  TRON: { label: 'TRON · TRC20', color: '#F43F5E', bg: 'rgba(244, 63, 94, 0.16)' },
  SOL: { label: 'SOL · Solana', color: '#A855F7', bg: 'rgba(168, 85, 247, 0.18)' },
  BTC: { label: 'BTC · Bitcoin', color: '#F97316', bg: 'rgba(249, 115, 22, 0.18)' },
};

const WALLET_TAG_OPTIONS = ['Binance', 'Trust Wallet', 'MetaMask', 'Phantom', 'OKX', 'Coinbase', 'Other'];

function inferNetworkFromAddress(addr?: string): string {
  if (!addr) return 'BSC';
  const a = addr.trim();
  if (/^0x[a-fA-F0-9]{40}$/.test(a)) return 'BSC';
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)) return 'TRON';
  if (/^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}$/.test(a)) return 'BTC';
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) return 'SOL';
  return 'BSC';
}

function formatWalletProvider(raw?: string | null): string | null {
  if (!raw) return null;
  const k = raw.toLowerCase();
  if (k.includes('binance')) return 'Binance';
  if (k.includes('trust')) return 'Trust Wallet';
  if (k.includes('metamask')) return 'MetaMask';
  if (k.includes('phantom')) return 'Phantom';
  if (k.includes('okx')) return 'OKX';
  if (k.includes('coinbase')) return 'Coinbase';
  return raw;
}

interface ContactEntry {
  key: string;
  kind: 'user' | 'address';
  userId?: string;
  address?: string;
  defaultName: string;
  subtitle: string;
  meta: string;
  countryCode?: string | null;
  networks: string[];
  detectedWallet?: string | null;
  lastTxAt?: string;
  lastAmountText?: string;
}

export default function Contacts() {
  const { colors, isLight } = useTheme();
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [txs, setTxs] = useState<Tx[]>([]);
  const [prefs, setPrefs] = useState<ContactPrefMap>({});
  const [search, setSearch] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Rename & Wallet Tag modal state
  const [renameTarget, setRenameTarget] = useState<ContactEntry | null>(null);
  const [renameText, setRenameText] = useState('');
  const [walletTagText, setWalletTagText] = useState('');

  const load = useCallback(async (q = '') => {
    const [uRes, txRes, prefMap] = await Promise.all([
      api.get<{ users: DirectoryUser[] }>(`/v1/users${q ? `?q=${encodeURIComponent(q)}` : ''}`).catch(() => ({ users: [] })),
      api.get<{ items: Tx[] }>('/v1/transactions?limit=100').catch(() => ({ items: [] })),
      getContactPrefs(),
    ]);
    setUsers(uRes.users);
    setTxs(txRes.items);
    setPrefs(prefMap);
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

  const allContacts = useMemo<ContactEntry[]>(() => {
    const map = new Map<string, ContactEntry>();

    // 1. Add all CryptoPe users from directory
    const userByPayId = new Map<string, string>();
    for (const u of users) {
      const key = contactKeyForUser(u.id);
      if (u.payId) userByPayId.set(u.payId.toLowerCase(), key);
      map.set(key, {
        key,
        kind: 'user',
        userId: u.id,
        defaultName: u.name,
        subtitle: u.payId ?? u.phoneMasked,
        meta: u.phoneMasked,
        countryCode: (u as any).countryCode,
        networks: Array.isArray(u.networks) ? u.networks : [],
        detectedWallet: formatWalletProvider((u as any).walletProvider),
      });
    }

    // 2. Auto-add every paid/received recipient (both CryptoPe users AND direct external wallet addresses!)
    for (const tx of txs) {
      const peer = tx.direction === 'OUT' ? tx.to : tx.from;
      const amtText = `${tx.direction === 'IN' ? '+' : '-'}${tx.amount} ${tx.asset}`;
      const matchedUserKey = peer?.payId ? userByPayId.get(peer.payId.toLowerCase()) : undefined;

      if (matchedUserKey && map.has(matchedUserKey)) {
        const existing = map.get(matchedUserKey)!;
        if (!existing.lastTxAt || tx.createdAt > existing.lastTxAt) {
          existing.lastTxAt = tx.createdAt;
          existing.lastAmountText = amtText;
        }
        continue;
      }

      const rawAddr = peer?.address?.trim();
      if (rawAddr && rawAddr.length >= 16) {
        const key = contactKeyForAddress(rawAddr);
        const existing = map.get(key);
        if (existing) {
          if (!existing.lastTxAt || tx.createdAt > existing.lastTxAt) {
            existing.lastTxAt = tx.createdAt;
            existing.lastAmountText = amtText;
          }
          if (tx.network && !existing.networks.includes(tx.network)) {
            existing.networks.push(tx.network);
          }
        } else {
          map.set(key, {
            key,
            kind: 'address',
            address: rawAddr,
            defaultName: peer?.name || shortAddr(rawAddr),
            subtitle: peer?.payId || shortAddr(rawAddr),
            meta: `Wallet Contact`,
            countryCode: peer?.countryCode,
            networks: [tx.network || inferNetworkFromAddress(rawAddr)],
            lastTxAt: tx.createdAt,
            lastAmountText: amtText,
          });
        }
      }
    }

    const q = search.trim().toLowerCase();
    const list = Array.from(map.values()).filter((c) => {
      const pref = prefs[c.key];
      if (!showHidden && pref?.hidden) return false;
      if (showHidden && !pref?.hidden) return false;
      if (!q) return true;
      const nick = pref?.nickname?.toLowerCase() ?? '';
      return (
        nick.includes(q) ||
        c.defaultName.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q) ||
        (c.address?.toLowerCase().includes(q) ?? false)
      );
    });

    // Sort: most recently paid contacts first, then alphabetical
    list.sort((a, b) => {
      if (a.lastTxAt && b.lastTxAt) return b.lastTxAt.localeCompare(a.lastTxAt);
      if (a.lastTxAt) return -1;
      if (b.lastTxAt) return 1;
      return a.defaultName.localeCompare(b.defaultName);
    });
    return list;
  }, [users, txs, prefs, search, showHidden]);

  const hiddenCount = useMemo(
    () => Object.values(prefs).filter((p) => p.hidden).length,
    [prefs],
  );

  const openMenu = (entry: ContactEntry) => {
    const pref = prefs[entry.key];
    const displayName = pref?.nickname?.trim() || entry.defaultName;
    Alert.alert(displayName, entry.address || entry.subtitle, [
      {
        text: 'Rename / Tag Wallet',
        onPress: () => {
          setRenameTarget(entry);
          setRenameText(pref?.nickname ?? (entry.kind === 'address' ? '' : entry.defaultName));
          setWalletTagText(pref?.walletTag ?? entry.detectedWallet ?? '');
        },
      },
      {
        text: pref?.hidden ? 'Unhide Contact' : 'Hide from List',
        style: pref?.hidden ? 'default' : 'destructive',
        onPress: async () => {
          const next = await setContactPref(entry.key, { hidden: !pref?.hidden });
          setPrefs(next);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const saveRename = async () => {
    if (!renameTarget) return;
    const next = await setContactPref(renameTarget.key, {
      nickname: renameText.trim() || undefined,
      walletTag: walletTagText.trim() || undefined,
    });
    setPrefs(next);
    setRenameTarget(null);
    setRenameText('');
    setWalletTagText('');
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: colors.navy }}>
        <View style={[s.header, { backgroundColor: colors.navy, borderBottomColor: colors.border }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 10 }}>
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
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.title, { color: '#FFFFFF' }]} numberOfLines={1}>Send Money</Text>
              <Text style={{ fontSize: 12, color: '#CBD5E1' }} numberOfLines={2}>
                Paid addresses auto-save here · Tap to chat & view details
              </Text>
            </View>
            <Pressable onPress={() => router.push('/pay')} style={[s.newPayBtn, { backgroundColor: colors.primary, flexShrink: 0 }]}>
              <Ionicons name="wallet-outline" size={15} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12, marginLeft: 5 }} numberOfLines={1}>
                Pay Addr
              </Text>
            </Pressable>
          </View>
          <View style={[s.searchBox, { backgroundColor: isLight ? '#FFFFFF' : C.bg, borderColor: isLight ? '#E2E8F0' : C.border }]}>
            <Ionicons name="search" size={18} color={colors.muted} style={{ marginRight: 8 }} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search name, nickname, Pay ID, or wallet..."
              placeholderTextColor="#94A3B8"
              style={{ flex: 1, height: 44, fontSize: 14, color: colors.text }}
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
        data={allContacts}
        keyExtractor={(c) => c.key}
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
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <Text style={{ fontSize: 11, fontWeight: '800', color: C.muted, letterSpacing: 0.8 }}>
              {showHidden ? `HIDDEN CONTACTS (${allContacts.length})` : `CONTACTS & PAID WALLETS (${allContacts.length})`}
            </Text>
            {hiddenCount > 0 ? (
              <Pressable onPress={() => setShowHidden((v) => !v)} style={s.hiddenChip}>
                <Ionicons name={showHidden ? 'eye-outline' : 'eye-off-outline'} size={13} color="#C4B5FD" />
                <Text style={{ color: '#C4B5FD', fontSize: 11, fontWeight: '700', marginLeft: 4 }}>
                  {showHidden ? 'Show Active' : `Hidden (${hiddenCount})`}
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View style={{ alignItems: 'center', marginTop: 48 }}>
            <Ionicons name="people-outline" size={44} color={C.muted} />
            <Text style={{ color: C.muted, marginTop: 10 }}>
              {showHidden ? 'No hidden contacts' : 'No contacts yet — pay anyone to save them here'}
            </Text>
          </View>
        }
        renderItem={({ item: c, index }) => {
          const pref = prefs[c.key];
          const displayName = pref?.nickname?.trim() || c.defaultName;
          const walletLabel = pref?.walletTag?.trim() || c.detectedWallet || null;
          const primaryNet = c.networks[0] ?? inferNetworkFromAddress(c.address);
          const netBadge = NETWORK_BADGES[primaryNet] ?? { label: primaryNet, color: C.success, bg: 'rgba(16,185,129,0.16)' };
          const color = AVATAR_COLORS[index % AVATAR_COLORS.length];
          return (
            <Pressable
              onPress={() =>
                c.kind === 'user'
                  ? router.push({ pathname: '/chat', params: { userId: c.userId! } })
                  : router.push({
                      pathname: '/chat',
                      params: { address: c.address!, network: primaryNet },
                    })
              }
              onLongPress={() => openMenu(c)}
              style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={[s.avatar, { backgroundColor: color }]}>
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 17 }}>
                  {displayName.replace(/^0x/i, '').charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                  {c.countryCode ? `${countryFlag(c.countryCode)} ` : ''}
                  {displayName}
                </Text>
                <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '600', marginTop: 1 }} numberOfLines={1}>
                  {c.subtitle}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 }}>
                  <View style={[s.netPill, { backgroundColor: netBadge.bg }]}>
                    <Text style={{ fontSize: 9.5, fontWeight: '900', color: netBadge.color }}>{netBadge.label}</Text>
                  </View>
                  {walletLabel ? (
                    <View style={[s.netPill, { backgroundColor: 'rgba(56, 189, 248, 0.16)' }]}>
                      <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#38BDF8' }}>{walletLabel}</Text>
                    </View>
                  ) : null}
                  {c.lastAmountText ? (
                    <Text style={{ fontSize: 10.5, color: C.muted, fontWeight: '700' }} numberOfLines={1}>
                      {c.lastAmountText}
                    </Text>
                  ) : null}
                </View>
              </View>
              <View style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
                <Pressable onPress={() => openMenu(c)} hitSlop={10} style={s.moreBtn}>
                  <Ionicons name="ellipsis-vertical" size={16} color={C.muted} />
                </Pressable>
              </View>
            </Pressable>
          );
        }}
      />

      {/* Rename & Wallet Tag Modal (Permanently Saved to Account) */}
      <Modal visible={Boolean(renameTarget)} transparent animationType="fade" onRequestClose={() => setRenameTarget(null)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={{ color: '#fff', fontSize: 16, fontWeight: '900', marginBottom: 4 }}>
              Name & Tag Wallet
            </Text>
            <Text style={{ color: C.muted, fontSize: 12, marginBottom: 12 }} numberOfLines={1}>
              {renameTarget?.address || renameTarget?.subtitle}
            </Text>
            <TextInput
              value={renameText}
              onChangeText={setRenameText}
              placeholder="e.g. Mom, Office Wallet, Rahul..."
              placeholderTextColor={C.muted}
              autoFocus
              style={s.modalInput}
            />
            <Text style={{ color: C.muted, fontSize: 11, fontWeight: '800', marginTop: 12, marginBottom: 6 }}>
              RECEIVING WALLET APP (OPTIONAL)
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {WALLET_TAG_OPTIONS.map((tag) => {
                const active = walletTagText === tag;
                return (
                  <Pressable
                    key={tag}
                    onPress={() => setWalletTagText(active ? '' : tag)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 999,
                      backgroundColor: active ? 'rgba(139,92,246,0.28)' : 'rgba(255,255,255,0.06)',
                      borderWidth: 1,
                      borderColor: active ? '#A78BFA' : C.border,
                    }}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : C.muted, fontSize: 11, fontWeight: '800' }}>{tag}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <View style={{ flex: 1 }}>
                <Button title="Cancel" variant="secondary" onPress={() => setRenameTarget(null)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="Save Permanently" onPress={saveRename} />
              </View>
            </View>
          </View>
        </View>
      </Modal>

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
  hiddenChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(139,92,246,0.16)',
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
  moreBtn: { padding: 4 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 22 },
  modalCard: { backgroundColor: '#130D24', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: C.border },
  modalInput: {
    backgroundColor: C.bg,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
    color: '#fff',
    borderWidth: 1,
    borderColor: C.border,
    fontSize: 14,
  },
});

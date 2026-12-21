import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button, C, fmtInr, shortAddr } from '../components/ui';
import { api, Asset, Balances, Network, PeerThread, Tx, WalletCard } from '../lib/api';
import {
  contactKeyForAddress,
  contactKeyForUser,
  getContactPrefs,
  setContactPref,
} from '../lib/contactPrefs';

const ASSET_NETWORKS: Record<Asset, Network[]> = { USDT: ['BSC', 'TRON'], BNB: ['BSC'], SOL: ['SOL'], BTC: ['BTC'] };

function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const diffDays = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { month: 'long', day: 'numeric', year: 'numeric' });
}

export default function ChatThread() {
  const { userId, address, network } = useLocalSearchParams<{ userId?: string; address?: string; network?: string }>();
  const [thread, setThread] = useState<PeerThread | null>(null);
  const [nickname, setNickname] = useState<string>('');
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [asset, setAsset] = useState<Asset>('USDT');
  const [selectedNetwork, setSelectedNetwork] = useState<Network>('BSC');
  const [walletCards, setWalletCards] = useState<WalletCard[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<number | undefined>(undefined);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<any>(null);

  const prefKey = userId ? contactKeyForUser(userId) : address ? contactKeyForAddress(address) : '';

  const load = useCallback(async () => {
    try {
      const [prefs, balRes] = await Promise.all([
        getContactPrefs(),
        api.get<Balances>('/v1/wallet/balances').catch(() => null),
      ]);
      if (balRes?.walletCards?.length) {
        setWalletCards(balRes.walletCards);
        setSelectedSlot((prev) => prev ?? balRes.walletCards![0].slot);
      }
      if (prefKey && prefs[prefKey]?.nickname) {
        setNickname(prefs[prefKey].nickname!);
      }

      if (userId) {
        const data = await api.get<PeerThread>(`/v1/transactions/with/${userId}`);
        setThread(data);
        setError(null);
        return;
      }

      if (address) {
        const target = address.trim().toLowerCase();
        const res = await api.get<{ items: Tx[] }>('/v1/transactions?limit=100');
        const matched = res.items
          .filter(
            (t) =>
              t.to?.address?.toLowerCase() === target ||
              t.from?.address?.toLowerCase() === target,
          )
          .reverse();
        const inferredNet = (network as Network) || (matched[0]?.network as Network) || (address.startsWith('T') ? 'TRON' : 'BSC');
        setThread({
          peer: {
            id: target,
            name: shortAddr(address),
            payId: address,
            phoneMasked: `Direct Wallet · ${inferredNet}`,
            networks: [inferredNet],
            addresses: { [inferredNet]: address },
          },
          items: matched,
        });
        setError(null);
      }
    } catch (e: any) {
      setError(e.message);
    }
  }, [userId, address, network, prefKey]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const peer = thread?.peer;
  const displayName = nickname.trim() || peer?.name || 'Contact';
  const ALL_ASSETS: Asset[] = ['USDT', 'BNB', 'SOL', 'BTC'];
  const assetNets = ASSET_NETWORKS[asset];
  const activeNetwork: Network = assetNets.includes(selectedNetwork) ? selectedNetwork : assetNets[0];

  const quickPay = () => {
    const dest = address || peer?.payId;
    if (!dest || !amount || Number(amount) <= 0) return;
    router.push({
      pathname: '/confirm',
      params: {
        to: dest,
        asset,
        amount,
        network: activeNetwork,
        walletSlot: selectedSlot ? String(selectedSlot) : '',
        note: '',
      },
    });
  };

  const saveRename = async () => {
    if (!prefKey) return;
    await setContactPref(prefKey, { nickname: renameDraft.trim() || undefined });
    setNickname(renameDraft.trim());
    setRenameOpen(false);
  };

  if (!thread) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: C.bg }}>
        {error ? <Text style={{ color: C.danger }}>{error}</Text> : <ActivityIndicator color={C.primary} size="large" />}
      </View>
    );
  }

  // Group messages by date
  const grouped: { date: string; items: Tx[] }[] = [];
  for (const item of thread.items) {
    const label = dayLabel(item.createdAt);
    const last = grouped[grouped.length - 1];
    if (last && last.date === label) last.items.push(item);
    else grouped.push({ date: label, items: [item] });
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: C.navy, borderBottomWidth: 1, borderBottomColor: C.border }}>
        <View style={s.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} style={{ marginRight: 10 }}>
            <Ionicons name="arrow-back" size={24} color={C.text} />
          </Pressable>
          <View style={s.avatar}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 17 }}>
              {displayName.replace(/^0x/i, '').charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: C.text }} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={{ fontSize: 11, color: C.muted }} numberOfLines={1}>
              {address ? shortAddr(address) : `${peer!.payId} · ${peer!.phoneMasked}`}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setRenameDraft(nickname || (address ? '' : peer!.name));
              setRenameOpen(true);
            }}
            hitSlop={10}
            style={{ padding: 6, marginRight: 4 }}
          >
            <Ionicons name="pencil-outline" size={18} color="#C4B5FD" />
          </Pressable>
          {peer!.networks.length > 0 ? (
            <View style={{ backgroundColor: 'rgba(34, 197, 94, 0.16)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 }}>
              <Text style={{ fontSize: 10, fontWeight: '800', color: C.success }}>{peer!.networks.join(' · ')}</Text>
            </View>
          ) : null}
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        >
          {grouped.length === 0 ? (
            <View style={{ alignItems: 'center', marginTop: 60 }}>
              <View style={{ width: 58, height: 58, borderRadius: 20, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="chatbubble-ellipses-outline" size={28} color={C.primary} />
              </View>
              <Text style={{ fontWeight: '800', fontSize: 15, color: C.text, marginTop: 12 }}>No payments with {displayName} yet</Text>
              <Text style={{ color: C.muted, fontSize: 13, marginTop: 4, textAlign: 'center' }}>
                Enter an amount below to send directly from your linked wallet.
              </Text>
            </View>
          ) : null}

          {grouped.map((g) => (
            <View key={g.date}>
              <Text style={s.dateDivider}>{g.date}</Text>
              {g.items.map((t) => {
                const isOut = t.direction === 'OUT';
                const statusColor =
                  t.status === 'COMPLETED' ? C.success : t.status === 'FAILED' ? C.danger : C.warning;
                const statusText =
                  t.status === 'COMPLETED'
                    ? isOut
                      ? 'PAID'
                      : 'RECEIVED'
                    : t.status === 'FAILED'
                      ? 'FAILED'
                      : 'PROCESSING';
                const time = new Date(t.createdAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });

                return (
                  <View key={t.id} style={[s.bubbleRow, isOut ? { justifyContent: 'flex-end' } : { justifyContent: 'flex-start' }]}>
                    <Pressable
                      onPress={() => router.push({ pathname: '/result', params: { id: t.id } })}
                      style={[s.bubble, isOut ? s.bubbleOut : s.bubbleIn]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <View>
                          <Text style={{ fontSize: 22, fontWeight: '900', color: isOut ? '#fff' : C.text }}>
                            {t.amount} {t.asset}
                          </Text>
                          {t.inrValue !== null ? (
                            <Text style={{ fontSize: 12, color: isOut ? '#BAE6FD' : C.muted, marginTop: 1 }}>
                              ≈ {fmtInr(t.inrValue)}
                            </Text>
                          ) : null}
                        </View>
                        <View style={[s.arrowBtn, isOut ? { backgroundColor: 'rgba(255,255,255,0.18)' } : { backgroundColor: C.bg }]}>
                          <Ionicons name="arrow-forward" size={16} color={isOut ? '#fff' : C.primary} />
                        </View>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <Ionicons
                            name={t.status === 'COMPLETED' ? 'checkmark-circle' : t.status === 'FAILED' ? 'close-circle' : 'time'}
                            size={14}
                            color={isOut ? '#6EE7B7' : statusColor}
                          />
                          <Text style={{ fontSize: 11, fontWeight: '800', color: isOut ? '#E0F2FE' : statusColor, marginLeft: 4 }}>
                            {statusText} · {t.network ?? 'CPay'}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 10, color: isOut ? '#CBD5E1' : C.muted }}>{time}</Text>
                      </View>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ))}
        </ScrollView>

        {/* Bottom Quick-Pay Bar: Wallet Selector + All 4 Coins (USDT, BNB, SOL, BTC) + Network */}
        <SafeAreaView edges={['bottom']} style={s.composerWrap}>
          {walletCards.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 6, gap: 6 }}
            >
              {walletCards.map((w) => {
                const active = selectedSlot === w.slot;
                const dotColor = w.theme === 'navy' ? '#60A5FA' : w.theme === 'orange' ? '#FB923C' : '#34D399';
                return (
                  <Pressable
                    key={w.slot}
                    onPress={() => setSelectedSlot(w.slot)}
                    style={[
                      s.assetPill,
                      { flexDirection: 'row', alignItems: 'center', gap: 5 },
                      active && { backgroundColor: 'rgba(139,92,246,0.28)', borderColor: C.primary },
                    ]}
                  >
                    <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dotColor }} />
                    <Text style={{ fontSize: 11, fontWeight: '800', color: active ? '#fff' : C.muted }}>
                      {w.name} ({w.label})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 8, gap: 6 }}
          >
            {ALL_ASSETS.map((a) => (
              <Pressable
                key={a}
                onPress={() => {
                  setAsset(a);
                  setSelectedNetwork(ASSET_NETWORKS[a][0]);
                }}
                style={[s.assetPill, asset === a && { backgroundColor: C.primary, borderColor: C.primary }]}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: asset === a ? '#fff' : C.text }}>{a}</Text>
              </Pressable>
            ))}
            {assetNets.length > 1 ? (
              assetNets.map((net) => (
                <Pressable
                  key={net}
                  onPress={() => setSelectedNetwork(net)}
                  style={[
                    s.assetPill,
                    activeNetwork === net && { backgroundColor: 'rgba(34,197,94,0.22)', borderColor: C.success },
                  ]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '800', color: activeNetwork === net ? C.success : C.muted }}>
                    {net}
                  </Text>
                </Pressable>
              ))
            ) : (
              <View style={[s.assetPill, { borderColor: 'rgba(255,255,255,0.12)' }]}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: C.muted }}>{activeNetwork}</Text>
              </View>
            )}
          </ScrollView>

          <View style={s.composerRow}>
            <TextInput
              value={amount}
              onChangeText={(t) => setAmount(t.replace(',', '.').replace(/[^0-9.]/g, ''))}
              placeholder={`Enter ${asset} (${activeNetwork}) amount to pay`}
              placeholderTextColor="#94A3B8"
              keyboardType="decimal-pad"
              style={s.composerInput}
            />
            <Pressable
              onPress={quickPay}
              disabled={!amount || Number(amount) <= 0}
              style={[
                s.sendBtn,
                (!amount || Number(amount) <= 0) && { opacity: 0.45 },
              ]}
            >
              <Ionicons name="send" size={18} color="#fff" />
            </Pressable>
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>

      {/* Rename Modal */}
      <Modal visible={renameOpen} transparent animationType="fade" onRequestClose={() => setRenameOpen(false)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={{ color: '#fff', fontSize: 16, fontWeight: '900', marginBottom: 8 }}>Name This Contact</Text>
            <TextInput
              value={renameDraft}
              onChangeText={setRenameDraft}
              placeholder="Enter custom contact name..."
              placeholderTextColor={C.muted}
              autoFocus
              style={s.modalInput}
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <View style={{ flex: 1 }}>
                <Button title="Cancel" variant="secondary" onPress={() => setRenameOpen(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="Save" onPress={saveRename} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 },
  avatar: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  dateDivider: { textAlign: 'center', fontSize: 12, color: C.muted, fontWeight: '600', marginVertical: 12 },
  bubbleRow: { flexDirection: 'row', marginBottom: 12 },
  bubble: { width: '78%', borderRadius: 20, padding: 16 },
  bubbleOut: { backgroundColor: C.navy, borderBottomRightRadius: 6 },
  bubbleIn: { backgroundColor: C.card, borderBottomLeftRadius: 6, borderWidth: 1, borderColor: C.border },
  arrowBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  composerWrap: { backgroundColor: C.navy, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 },
  assetPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg },
  composerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingBottom: 10, gap: 10 },
  composerInput: {
    flex: 1,
    height: 46,
    backgroundColor: C.bg,
    borderRadius: 14,
    paddingHorizontal: 14,
    color: C.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: C.border,
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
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

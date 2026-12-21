import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { C, fmtInr } from '../components/ui';
import { api, Asset, Network, PeerThread, Tx } from '../lib/api';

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
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const [thread, setThread] = useState<PeerThread | null>(null);
  const [asset, setAsset] = useState<Asset>('USDT');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<any>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const data = await api.get<PeerThread>(`/v1/transactions/with/${userId}`);
      setThread(data);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const peer = thread?.peer;
  const availableAssets: Asset[] = peer?.networks.length
    ? (['USDT', 'BNB', 'SOL', 'BTC'] as Asset[]).filter((a) => ASSET_NETWORKS[a].some((n) => peer.networks.includes(n)))
    : ['USDT', 'BNB', 'SOL', 'BTC'];

  const activeAsset = availableAssets.includes(asset) ? asset : availableAssets[0];
  const chosenNetwork = peer ? ASSET_NETWORKS[activeAsset].find((n) => peer.networks.includes(n)) : undefined;

  const quickPay = () => {
    if (!peer?.payId || !amount || Number(amount) <= 0) return;
    router.push({
      pathname: '/confirm',
      params: {
        to: peer.payId,
        asset: activeAsset,
        amount,
        network: chosenNetwork ?? '',
        note: '',
      },
    });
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
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 17 }}>{peer!.name.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: C.text }} numberOfLines={1}>
              {peer!.name}
            </Text>
            <Text style={{ fontSize: 12, color: C.muted }}>
              {peer!.payId} · {peer!.phoneMasked}
            </Text>
          </View>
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
              <Text style={{ fontWeight: '800', fontSize: 15, color: C.text, marginTop: 12 }}>No payments with {peer!.name} yet</Text>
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

        {/* Bottom Quick-Pay Bar (Screenshot 1) */}
        <SafeAreaView edges={['bottom']} style={s.composerWrap}>
          {peer!.networks.length === 0 ? (
            <Text style={{ color: C.danger, fontSize: 12, paddingHorizontal: 14, paddingBottom: 6 }}>
              {peer!.name} hasn't linked a crypto wallet yet.
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 8, gap: 6 }}>
              {availableAssets.map((a) => (
                <Pressable
                  key={a}
                  onPress={() => setAsset(a)}
                  style={[s.assetPill, activeAsset === a && { backgroundColor: C.primary, borderColor: C.primary }]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '800', color: activeAsset === a ? '#fff' : C.text }}>{a}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          <View style={s.composerRow}>
            <TextInput
              value={amount}
              onChangeText={(t) => setAmount(t.replace(',', '.').replace(/[^0-9.]/g, ''))}
              placeholder={`Enter ${activeAsset} amount to pay`}
              placeholderTextColor="#94A3B8"
              keyboardType="decimal-pad"
              style={s.composerInput}
            />
            <Pressable
              onPress={quickPay}
              disabled={peer!.networks.length === 0 || !amount || Number(amount) <= 0}
              style={[
                s.sendBtn,
                (peer!.networks.length === 0 || !amount || Number(amount) <= 0) && { opacity: 0.45 },
              ]}
            >
              <Ionicons name="send" size={18} color="#fff" />
            </Pressable>
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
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
    fontSize: 15,
    fontWeight: '700',
    color: C.text,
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
});

import { useCallback, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { C, Card } from '../components/ui';
import { api, NewsArticle } from '../lib/api';
import { useTheme } from '../lib/theme';

export default function News() {
  const { colors, isLight } = useTheme();
  const [items, setItems] = useState<NewsArticle[]>([]);
  const [aiPulse, setAiPulse] = useState('');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const res = await api.get<{ updatedAt: string; aiPulse: string; items: NewsArticle[] }>('/v1/ai/news');
    setItems(res.items);
    setAiPulse(res.aiPulse);
    setUpdatedAt(res.updatedAt);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => undefined);
    }, [load]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: colors.navy }}>
        <View style={s.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} style={[s.backBtn, isLight && { backgroundColor: 'rgba(255,255,255,0.14)' }]}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </Pressable>
          <View style={[s.aiBadge, { backgroundColor: colors.primary }]}>
            <Ionicons name="sparkles" size={18} color="#fff" />
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={{ color: '#fff', fontSize: 19, fontWeight: '900' }}>CryptoPe AI · Top 10 News</Text>
            <Text style={{ color: isLight ? '#FDBA74' : C.cyanGlow, fontSize: 11, fontWeight: '700' }}>
              ● Fresh daily briefing · Refreshes every 24h {updatedAt ? `(${new Date(updatedAt).toLocaleDateString('en-IN')})` : ''}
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
        {aiPulse ? (
          <Card style={{ backgroundColor: colors.navy, borderColor: isLight ? '#F97316' : '#0284C7' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
              <Ionicons name="hardware-chip" size={16} color={isLight ? '#FDBA74' : C.cyanGlow} />
              <Text style={{ color: isLight ? '#FDBA74' : C.cyanGlow, fontWeight: '900', fontSize: 12, marginLeft: 6 }}>AI EXECUTIVE BRIEF</Text>
            </View>
            <Text style={{ color: '#E2E8F0', fontSize: 13, lineHeight: 19 }}>{aiPulse}</Text>
          </Card>
        ) : null}

        {items.map((n, idx) => (
          <Pressable key={n.id} onPress={() => Linking.openURL(n.url)}>
            <Card style={{ padding: 14, marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={[s.numPill, { backgroundColor: colors.primaryLight }]}>
                    <Text style={{ color: colors.primary, fontWeight: '900', fontSize: 11 }}>#{idx + 1}</Text>
                  </View>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>{n.category}</Text>
                </View>
                <Text style={{ fontSize: 11, color: colors.muted }}>{n.source}</Text>
              </View>
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, lineHeight: 21 }}>{n.title}</Text>
              <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6, lineHeight: 17 }} numberOfLines={3}>
                {n.summary}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
                <Text style={{ fontSize: 11, color: colors.muted }}>
                  {new Date(n.publishedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary }}>Read full story ↗</Text>
              </View>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14 },
  backBtn: { width: 36, height: 36, borderRadius: 11, backgroundColor: C.navyCard, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  aiBadge: { width: 34, height: 34, borderRadius: 11, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  numPill: { backgroundColor: C.primaryLight, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
});

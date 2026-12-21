import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BottomNav, C, Card, WaveBackground } from '../components/ui';
import { Icon2D } from '../components/Icons2D';
import { api } from '../lib/api';
import { useT } from '../lib/i18n';

interface GoldSummary {
  enabled: boolean;
  buyingAvailable: boolean;
  pauseReason: string | null;
  currencySymbol: string;
  currencyCode: string;
  buyPricePerGramLocal: number | null;
  minLocal: number;
}

export default function InvestmentHub() {
  const { t } = useT();
  const [gold, setGold] = useState<GoldSummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get<GoldSummary>('/v1/gold/overview');
      setGold(res);
    } catch {
      setGold(null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <WaveBackground />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={s.header}>
          <Pressable onPress={() => router.back()} style={s.backBtn} hitSlop={10}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </Pressable>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={s.title}>{t('investment')}</Text>
            <Text style={s.subtitle}>24K Digital Gold & Crypto Yield</Text>
          </View>
          <Pressable onPress={() => router.push('/gold-wallet')} style={s.walletChip}>
            <Ionicons name="wallet-outline" size={14} color="#FDE047" />
            <Text style={s.walletChipText}>{t('goldWallet')}</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={
            <RefreshControl
              tintColor="#A78BFA"
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }
        >
          {/* Product 1: 24K Digital Gold */}
          <Pressable onPress={() => router.push('/gold')}>
            <Card style={s.goldCard}>
              <View style={s.row}>
                <Icon2D name="gold" size={50} />
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={s.productTitle}>{t('gold')}</Text>
                    <View
                      style={[
                        s.badge,
                        { backgroundColor: gold?.buyingAvailable ? 'rgba(34,197,94,0.18)' : 'rgba(245,158,11,0.18)' },
                      ]}
                    >
                      <Text
                        style={{
                          color: gold?.buyingAvailable ? C.success : '#FBBF24',
                          fontSize: 10,
                          fontWeight: '800',
                        }}
                      >
                        {gold?.buyingAvailable ? 'LIVE' : gold?.enabled === false ? 'ADMIN OFF' : 'PAUSED'}
                      </Text>
                    </View>
                  </View>
                  <Text style={s.productSub}>999.9 Pure 24K Gold · Buy from ₹10 eq · Redeem anytime</Text>
                  {gold?.buyPricePerGramLocal ? (
                    <Text style={s.priceLine}>
                      {t('liveGoldPrice')}: {gold.currencySymbol}
                      {gold.buyPricePerGramLocal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}/g · Min{' '}
                      {gold.currencySymbol}
                      {gold.minLocal}
                    </Text>
                  ) : (
                    <Text style={s.mutedLine}>
                      {gold?.pauseReason ?? 'Tap to view live 24K gold rates & vault'}
                    </Text>
                  )}
                </View>
                <Ionicons name="chevron-forward" size={20} color="#FDE047" />
              </View>

              <View style={s.goldActions}>
                <Pressable onPress={() => router.push('/gold')} style={s.goldBtnPrimary}>
                  <Text style={s.goldBtnPrimaryText}>{t('buyGold')}</Text>
                </Pressable>
                <Pressable onPress={() => router.push('/gold-wallet')} style={s.goldBtnSecondary}>
                  <Text style={s.goldBtnSecondaryText}>{t('goldWallet')}</Text>
                </Pressable>
              </View>
            </Card>
          </Pressable>

          {/* Product 2: Existing Crypto Yield / Earn */}
          <Pressable onPress={() => router.push('/earn')}>
            <Card>
              <View style={s.row}>
                <Icon2D name="invest" size={48} />
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <Text style={s.productTitle}>Crypto Yield · Top 25 Platforms</Text>
                  <Text style={s.productSub}>Live DeFi & staking APYs refreshed every 3 hours</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={C.muted} />
              </View>
            </Card>
          </Pressable>

          {/* Extensible future products */}
          <Card style={{ opacity: 0.72 }}>
            <View style={s.row}>
              <View style={s.soonIcon}>
                <Ionicons name="sparkles-outline" size={22} color="#C4B5FD" />
              </View>
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Text style={s.productTitle}>More Products Coming Soon</Text>
                <Text style={s.productSub}>Digital Silver, Blue-Chip Crypto Baskets & Global Bonds</Text>
              </View>
            </View>
          </Card>
        </ScrollView>
      </SafeAreaView>
      <BottomNav active="home" />
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: '#fff', fontSize: 20, fontWeight: '900' },
  subtitle: { color: C.muted, fontSize: 12, marginTop: 2 },
  walletChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(217,119,6,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.35)',
  },
  walletChipText: { color: '#FDE047', fontSize: 12, fontWeight: '800' },
  goldCard: {
    borderColor: 'rgba(251, 191, 36, 0.35)',
    backgroundColor: 'rgba(30, 22, 12, 0.85)',
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  productTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  productSub: { color: C.muted, fontSize: 12, marginTop: 3 },
  priceLine: { color: '#FDE047', fontSize: 12, fontWeight: '700', marginTop: 6 },
  mutedLine: { color: '#FBBF24', fontSize: 11, marginTop: 6 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  goldActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  goldBtnPrimary: {
    flex: 1,
    backgroundColor: '#D97706',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  goldBtnPrimaryText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  goldBtnSecondary: {
    flex: 1,
    backgroundColor: 'rgba(253,224,71,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.3)',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  goldBtnSecondaryText: { color: '#FDE047', fontWeight: '800', fontSize: 13 },
  soonIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(139,92,246,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

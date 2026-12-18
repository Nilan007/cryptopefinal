import { useCallback, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  AssetIcon,
  BottomNav,
  C,
  Card,
  CpLogo,
  fmtLocal,
  ProfileAvatar,
  RunningTicker,
  StatusBadge,
} from '../components/ui';
import { api, Balances, TickerItem, Tx } from '../lib/api';
import { countryFlag, getCountry } from '../lib/countries';
import { txTitle } from '../lib/format';
import { useAuth } from '../lib/auth';
import { useT } from '../lib/i18n';
import { WALLET_APPS } from '../lib/walletConnect';

function QuickTile({
  icon,
  label,
  tint,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  tint: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={s.tile}>
      <View style={[s.tileBox, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={22} color="#fff" />
      </View>
      <Text style={s.tileLabel}>{label}</Text>
    </Pressable>
  );
}

export default function Home() {
  const { profile, reloadProfile } = useAuth();
  const { t, setLang } = useT();
  const [bal, setBal] = useState<Balances | null>(null);
  const [ticker, setTicker] = useState<TickerItem[]>([]);
  const [aiPulse, setAiPulse] = useState<string | null>(null);
  const [recent, setRecent] = useState<Tx[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [b, txRes, mk, newsRes] = await Promise.all([
        api.get<Balances>('/v1/wallet/balances'),
        api.get<{ items: Tx[] }>('/v1/transactions?limit=5'),
        api.get<{ items: TickerItem[] }>('/v1/market/ticker').catch(() => ({ items: [] })),
        api.get<{ aiPulse: string }>('/v1/ai/news').catch(() => null),
      ]);
      setBal(b);
      setRecent(txRes.items);
      if (mk.items.length) setTicker(mk.items);
      if (newsRes?.aiPulse) setAiPulse(newsRes.aiPulse);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      reloadProfile()
        .then((p) => {
          if (p?.language) setLang(p.language);
        })
        .catch(() => undefined);
      load();
      const id = setInterval(load, 25000);
      return () => clearInterval(id);
    }, [load, reloadProfile, setLang]),
  );

  const country = getCountry(bal?.countryCode ?? profile?.countryCode);
  const sym = bal?.currencySymbol ?? country.currencySymbol;
  const totalBalance = bal?.totalLocal ?? bal?.totalInr ?? 0;
  const logoByAsset = Object.fromEntries(ticker.map((item) => [item.asset, item.logo]));
  const featuredWallets = WALLET_APPS.slice(0, 5);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <SafeAreaView style={{ backgroundColor: C.navy }} edges={['top']} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 24 }}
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
        {/* Ultra-Clean Executive Midnight-Navy Header */}
        <View style={s.hero}>
          <View style={s.topRow}>
            <Pressable onPress={() => router.push('/settings')} hitSlop={8}>
              <ProfileAvatar avatarUrl={profile?.avatarUrl} gender={profile?.gender} size={40} />
            </Pressable>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <CpLogo size={30} />
              <Text style={{ color: '#fff', fontSize: 19, fontWeight: '900', letterSpacing: 0.4 }}>CryptoPe</Text>
            </View>

            <Pressable onPress={() => router.push('/wallets')} hitSlop={10} style={s.iconBtn}>
              <Ionicons name="wallet-outline" size={20} color={C.cyanGlow} />
            </Pressable>
          </View>

          {/* Local-Currency Wallet Card with Country Flag */}
          <View style={s.balanceCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 16 }}>{country.flag}</Text>
                <Text style={{ color: '#CBD5E1', fontSize: 12, fontWeight: '700' }}>
                  {profile?.payId} · {country.currencyCode}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {profile?.isAdmin ? (
                  <Pressable onPress={() => router.push('/admin')} style={s.adminPill}>
                    <Ionicons name="shield-checkmark" size={12} color="#fff" />
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800', marginLeft: 3 }}>Admin</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => router.push('/wallets')} style={s.walletPill}>
                  <Ionicons name="link-outline" size={12} color={C.cyanGlow} />
                  <Text style={{ color: C.cyanGlow, fontSize: 11, fontWeight: '800', marginLeft: 3 }}>
                    {bal?.hasLinkedWallet ? `${bal.linkedWallets.length} Linked` : 'Link'}
                  </Text>
                </Pressable>
              </View>
            </View>

            <Text style={{ color: '#fff', fontSize: 34, fontWeight: '900', marginTop: 10 }}>
              {bal ? fmtLocal(totalBalance, sym) : '—'}
            </Text>

            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
              <Ionicons name="shield-checkmark" size={14} color="#34D399" />
              <Text style={{ color: '#CBD5E1', fontSize: 11, fontWeight: '600', marginLeft: 5 }}>{t('selfCustody')}</Text>
            </View>
          </View>
        </View>

        {/* Continuous Right-to-Left Running Live Crypto Ticker in Local Currency */}
        {ticker.length > 0 ? (
          <View style={{ marginTop: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={s.liveDot} />
                <Text style={{ fontSize: 11, fontWeight: '800', color: C.text, letterSpacing: 0.6 }}>
                  {t('liveMarket')} · {country.flag} {country.currencyCode}
                </Text>
              </View>
              <Pressable onPress={() => router.push('/swap')}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.primary }}>{t('swap')} →</Text>
              </Pressable>
            </View>
            <RunningTicker items={ticker} onPressItem={() => router.push('/swap')} />
          </View>
        ) : null}

        <View style={{ padding: 16 }}>
          {error ? <Text style={{ color: C.danger, marginBottom: 10 }}>{error}</Text> : null}

          {/* Quick Actions Card */}
          <Card style={{ paddingVertical: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: C.text }}>{t('quickActions')}</Text>
              <Pressable onPress={() => router.push('/receive')}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.primary }}>My QR →</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <QuickTile icon="people" label={t('payPeople')} tint="#0284C7" onPress={() => router.push('/contacts')} />
              <QuickTile icon="trending-up" label={t('earnTop25')} tint="#059669" onPress={() => router.push('/earn')} />
              <QuickTile icon="business" label={t('bankUpi')} tint="#4F46E5" onPress={() => router.push('/bank-accounts')} />
              <QuickTile icon="swap-horizontal" label={t('swapFiat')} tint="#0891B2" onPress={() => router.push('/swap')} />
            </View>
          </Card>

          {/* Compact Icon-Based Connect Wallet Strip */}
          <Card style={{ paddingVertical: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="wallet" size={16} color={C.primary} />
                <Text style={{ fontSize: 14, fontWeight: '800', color: C.text }}>{t('connectWallet')}</Text>
              </View>
              <Pressable onPress={() => router.push('/wallets')}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.primary }}>300+ Wallets →</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {featuredWallets.map((w) => (
                <Pressable key={w.id} onPress={() => router.push('/wallets')} style={{ alignItems: 'center', width: '18%' }}>
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 13,
                      backgroundColor: w.color,
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    <Text style={{ color: '#fff', fontWeight: '900', fontSize: 13 }}>{w.badge}</Text>
                    <Image
                      source={{ uri: w.logo }}
                      style={{ position: 'absolute', width: 44, height: 44, borderRadius: 13 }}
                      resizeMode="contain"
                    />
                  </View>
                  <Text style={{ fontSize: 10, fontWeight: '700', color: C.muted, marginTop: 5 }} numberOfLines={1}>
                    {w.name.split(' ')[0]}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Card>

          {/* CryptoPe AI Pulse with AI Icon + Top 10 Fresh News (24h) */}
          <Pressable onPress={() => router.push('/news')}>
            <Card style={{ backgroundColor: '#F0F9FF', borderColor: '#BAE6FD', paddingVertical: 13 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={s.aiIconBox}>
                    <Ionicons name="hardware-chip" size={15} color="#fff" />
                  </View>
                  <Text style={{ fontSize: 12, fontWeight: '900', color: C.navy, marginLeft: 8 }}>{t('aiPulse')}</Text>
                </View>
                <Text style={{ fontSize: 12, fontWeight: '800', color: C.primary }}>{t('top10News')}</Text>
              </View>
              <Text style={{ fontSize: 12, color: C.text, lineHeight: 18 }} numberOfLines={2}>
                {aiPulse ?? 'Tap to read today’s Top 10 fresh crypto news headlines (updated every 24h).'}
              </Text>
            </Card>
          </Pressable>

          {/* Live On-Chain Assets in Local Currency */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={s.section}>{t('onChainAssets')}</Text>
            <Pressable onPress={() => router.push('/wallets')}>
              <Text style={{ color: C.primary, fontWeight: '700', fontSize: 13 }}>Wallets →</Text>
            </Pressable>
          </View>
          <Card style={{ paddingVertical: 4 }}>
            {(bal?.assets ?? []).map((a, i) => (
              <Pressable
                key={a.asset}
                onPress={() => router.push('/wallets')}
                style={[s.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.border }]}
              >
                <AssetIcon asset={a.asset} logo={logoByAsset[a.asset]} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={s.rowTitle}>{a.asset}</Text>
                  <Text style={s.rowSub}>{a.linked ? a.name : 'Tap to link wallet'}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={s.rowTitle}>{a.linked ? a.available : '—'}</Text>
                  <Text style={s.rowSub}>{a.linked ? fmtLocal(a.localValue ?? a.inrValue, sym) : 'Unlinked'}</Text>
                </View>
              </Pressable>
            ))}
          </Card>

          {/* Recent Activity with Small Country Flag */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={s.section}>{t('recentActivity')}</Text>
            <Pressable onPress={() => router.push('/history')}>
              <Text style={{ color: C.primary, fontWeight: '700', fontSize: 13 }}>{t('seeAll')}</Text>
            </Pressable>
          </View>
          <Card style={{ paddingVertical: 4 }}>
            {recent.length === 0 ? <Text style={{ color: C.muted, padding: 12 }}>No transactions yet</Text> : null}
            {recent.map((txItem, i) => {
              const peerFlag = countryFlag(txItem.direction === 'IN' ? txItem.from?.countryCode : txItem.to?.countryCode);
              return (
                <Pressable
                  key={txItem.id}
                  onPress={() => router.push({ pathname: '/result', params: { id: txItem.id } })}
                  style={[s.row, i > 0 && { borderTopWidth: 1, borderTopColor: C.border }]}
                >
                  <View style={[s.dirCircle, { backgroundColor: txItem.direction === 'IN' ? '#ECFDF5' : C.primaryLight }]}>
                    <Ionicons
                      name={txItem.direction === 'IN' ? 'arrow-down' : 'arrow-up'}
                      size={17}
                      color={txItem.direction === 'IN' ? C.success : C.primary}
                    />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={{ fontSize: 11, color: C.muted }}>{txItem.direction === 'IN' ? 'Received from' : 'Paid to'}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Text style={{ fontSize: 13 }}>{peerFlag}</Text>
                      <Text style={s.rowTitle} numberOfLines={1}>
                        {txTitle(txItem)}
                      </Text>
                    </View>
                    <Text style={s.rowSub}>{new Date(txItem.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[s.rowTitle, { color: txItem.direction === 'IN' ? C.success : C.text }]}>
                      {txItem.direction === 'IN' ? '+ ' : ''}
                      {txItem.amount} {txItem.asset}
                    </Text>
                    <StatusBadge status={txItem.status} />
                  </View>
                </Pressable>
              );
            })}
          </Card>
        </View>
      </ScrollView>
      <BottomNav active="home" />
    </View>
  );
}

const s = StyleSheet.create({
  hero: {
    backgroundColor: C.navy,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 20,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: C.navyCard,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
  },
  balanceCard: {
    marginTop: 16,
    backgroundColor: C.navyCard,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.2)',
  },
  adminPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.success, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  walletPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(2, 132, 199, 0.22)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.success, marginRight: 6 },
  aiIconBox: { width: 26, height: 26, borderRadius: 8, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  tile: { alignItems: 'center', width: '24%' },
  tileBox: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  tileLabel: { fontSize: 11, fontWeight: '700', color: C.text, textAlign: 'center', lineHeight: 15 },
  section: { fontSize: 16, fontWeight: '800', color: C.text },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  rowTitle: { fontSize: 14, fontWeight: '700', color: C.text },
  rowSub: { fontSize: 11, color: C.muted, marginTop: 2 },
  dirCircle: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});

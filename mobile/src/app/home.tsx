import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  AssetIcon,
  BottomNav,
  C,
  fmtLocal,
  ProfileAvatar,
  RunningTicker,
  shortAddr,
  StatusBadge,
  WaveBackground,
} from '../components/ui';
import { Icon2D, Icon2DName } from '../components/Icons2D';
import { api, Balances, TickerItem, Tx, WalletCard } from '../lib/api';
import { countryFlag, getCountry } from '../lib/countries';
import { txTitle } from '../lib/format';
import { useAuth } from '../lib/auth';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { getActiveSession, WALLET_APPS } from '../lib/walletConnect';

const CARD_HORIZONTAL_PAD = 16;

const WALLET_THEME_GRADIENTS: Record<
  'navy' | 'orange' | 'tether',
  { c1: string; c2: string; c3: string; glow: string; border: string; badgeBg: string; accent: string; label: string }
> = {
  navy: {
    c1: '#0F1B4C',
    c2: '#0A102B',
    c3: '#050816',
    glow: '#38BDF8',
    border: 'rgba(125, 211, 252, 0.34)',
    badgeBg: 'rgba(56, 189, 248, 0.16)',
    accent: '#7DD3FC',
    label: 'Sapphire',
  },
  orange: {
    c1: '#9A3412',
    c2: '#431407',
    c3: '#1C0A04',
    glow: '#FB923C',
    border: 'rgba(251, 146, 60, 0.42)',
    badgeBg: 'rgba(251, 146, 60, 0.18)',
    accent: '#FED7AA',
    label: 'Copper',
  },
  tether: {
    c1: '#115E59',
    c2: '#0A2E2B',
    c3: '#041413',
    glow: '#34D399',
    border: 'rgba(52, 211, 153, 0.4)',
    badgeBg: 'rgba(52, 211, 153, 0.18)',
    accent: '#A7F3D0',
    label: 'Emerald',
  },
};

function ActionPill({
  icon2d,
  label,
  onPress,
}: {
  icon2d: Icon2DName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.actionCard, pressed && { transform: [{ scale: 0.96 }], opacity: 0.9 }]}>
      <Icon2D name={icon2d} size={42} />
      <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} style={s.actionPillText}>
        {label}
      </Text>
    </Pressable>
  );
}

function WalletBalanceCard({
  card,
  sym,
  countryFlagStr,
  currencyCode,
  checking,
  onCheckBalance,
  onPayFromWallet,
  width,
}: {
  card: WalletCard;
  sym: string;
  countryFlagStr: string;
  currencyCode: string;
  checking: boolean;
  onCheckBalance: () => void;
  onPayFromWallet: () => void;
  width: number;
}) {
  const { colors, isLight } = useTheme();
  const providerApp = WALLET_APPS.find((w) => w.id === card.provider);
  const whole = Math.floor(card.totalLocal).toLocaleString('en-IN');
  const frac = (card.totalLocal % 1).toFixed(2).slice(1);

  return (
    <View style={{ width, paddingHorizontal: 6, paddingTop: 4, paddingBottom: 8 }}>
      {/* Floating Header Strip (No heavy box!) */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View
            style={{
              width: 30,
              height: 30,
              borderRadius: 10,
              backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.94)',
              borderWidth: isLight ? 1 : 0,
              borderColor: '#E2E8F0',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 3,
            }}
          >
            {providerApp?.logo ? (
              <Image source={providerApp.logo} style={{ width: 22, height: 22, borderRadius: 5 }} resizeMode="contain" />
            ) : (
              <Ionicons name="wallet" size={16} color="#0F1E3D" />
            )}
          </View>
          <View>
            <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '900' }}>
              {providerApp?.name ?? card.label}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 10.5, fontWeight: '700' }}>
              {card.name} · {shortAddr(card.primaryAddress)}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={onCheckBalance}
          hitSlop={8}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
            borderWidth: 1,
            borderColor: colors.border,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 999,
          }}
        >
          {checking ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name="sync" size={13} color={colors.primary} />
          )}
          <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>Refresh</Text>
        </Pressable>
      </View>

      {/* Floating Segmented Semi-Circle Arc Gauge (Screenshot 2 Style — Zero Box!) */}
      <View style={{ alignItems: 'center', justifyContent: 'center', marginTop: 10, height: 158 }}>
        <Svg width={254} height={144} viewBox="0 0 260 148">
          {/* Segment 1: Vibrant Orange (left-to-top arc) */}
          <Path
            d="M 28 134 A 102 102 0 0 1 142 29"
            stroke={colors.gauge1}
            strokeWidth={22}
            strokeLinecap="round"
            fill="none"
          />
          {/* Segment 2: Deep Navy / Electric Violet (top-right arc) */}
          <Path
            d="M 164 34 A 102 102 0 0 1 215 74"
            stroke={colors.gauge2}
            strokeWidth={22}
            strokeLinecap="round"
            fill="none"
          />
          {/* Segment 3: Cool Slate / Cyan (right arc) */}
          <Path
            d="M 225 95 A 102 102 0 0 1 232 134"
            stroke={colors.gauge3}
            strokeWidth={22}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>

        {/* Centered Hero Balance inside the floating arc */}
        <View style={{ position: 'absolute', bottom: 14, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.2}
              style={{ color: colors.text, fontSize: 34, fontWeight: '900', letterSpacing: -0.8 }}
            >
              {sym}
              {whole}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 18, fontWeight: '800' }}>{frac}</Text>
          </View>
          <Text style={{ color: colors.muted, fontSize: 11.5, fontWeight: '700', marginTop: 2 }}>
            Total Balance · {countryFlagStr} {currencyCode}
          </Text>
        </View>
      </View>

      {/* Floating 3-Column Metrics Strip (Screenshot 2 Style) */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 6,
          paddingTop: 12,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ color: colors.muted, fontSize: 10.5, fontWeight: '700' }}>Crypto</Text>
          <Text style={{ color: colors.text, fontSize: 14, fontWeight: '900', marginTop: 2 }}>
            {card.usdtEquivalent.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT
          </Text>
          <View style={{ width: 22, height: 3, borderRadius: 99, backgroundColor: colors.gauge1, marginTop: 5 }} />
        </View>

        <View style={{ width: 1, height: 32, backgroundColor: colors.border }} />

        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ color: colors.muted, fontSize: 10.5, fontWeight: '700' }}>Network</Text>
          <Text style={{ color: colors.text, fontSize: 14, fontWeight: '900', marginTop: 2 }}>
            {card.chains.join(' · ')}
          </Text>
          <View style={{ width: 22, height: 3, borderRadius: 99, backgroundColor: colors.gauge2, marginTop: 5 }} />
        </View>

        <View style={{ width: 1, height: 32, backgroundColor: colors.border }} />

        <View style={{ flex: 1, alignItems: 'center' }}>
          <Pressable
            onPress={onPayFromWallet}
            style={({ pressed }) => [
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                backgroundColor: colors.primary,
                paddingHorizontal: 16,
                paddingVertical: 9,
                borderRadius: 999,
              },
              pressed && { opacity: 0.85, transform: [{ scale: 0.96 }] },
            ]}
          >
            <Ionicons name="paper-plane" size={12} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '900' }}>Pay</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export default function Home() {
  const { width: screenW } = useWindowDimensions();
  const effectiveW = Math.min(screenW, 460);
  const CARD_WIDTH = Math.max(280, effectiveW - CARD_HORIZONTAL_PAD * 2);
  const { profile, reloadProfile } = useAuth();
  const { t, setLang } = useT();
  const { colors, isLight, toggleMode } = useTheme();
  const [bal, setBal] = useState<Balances | null>(null);
  const [ticker, setTicker] = useState<TickerItem[]>([]);
  const [aiPulse, setAiPulse] = useState<string | null>(null);
  const [recent, setRecent] = useState<Tx[]>([]);
  const [goldSummary, setGoldSummary] = useState<{
    enabled: boolean;
    buyingAvailable: boolean;
    currencySymbol: string;
    buyPricePerGramLocal: number | null;
    sellPricePerGramLocal: number | null;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [checkingBal, setCheckingBal] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const HOME_CACHE_KEY = 'cpay_home_cache_v1';

  // Instantly hydrate cached wallet balance & recent transactions so Home never starts blank
  useEffect(() => {
    // Pre-warm WalletConnect relay in background so payments open wallet instantaneously
    getActiveSession().catch(() => undefined);
    AsyncStorage.getItem(HOME_CACHE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as { bal?: Balances; recent?: Tx[]; ticker?: TickerItem[] };
        if (parsed.bal) setBal((prev) => prev ?? parsed.bal!);
        if (parsed.recent?.length) setRecent((prev) => (prev.length ? prev : parsed.recent!));
        if (parsed.ticker?.length) setTicker((prev) => (prev.length ? prev : parsed.ticker!));
      })
      .catch(() => undefined);
  }, []);

  const load = useCallback(async (attempt = 0) => {
    try {
      const [b, txRes, mk, newsRes, goldRes] = await Promise.all([
        api.get<Balances>('/v1/wallet/balances'),
        api.get<{ items: Tx[] }>('/v1/transactions?limit=5'),
        api.get<{ items: TickerItem[] }>('/v1/market/ticker').catch(() => ({ items: [] })),
        api.get<{ aiPulse: string }>('/v1/ai/news').catch(() => null),
        api.get<any>('/v1/gold/overview').catch(() => null),
      ]);
      setBal(b);
      setRecent(txRes.items);
      if (mk.items.length) setTicker(mk.items);
      if (newsRes?.aiPulse) setAiPulse(newsRes.aiPulse);
      if (goldRes) setGoldSummary(goldRes);
      setError(null);
      AsyncStorage.setItem(HOME_CACHE_KEY, JSON.stringify({ bal: b, recent: txRes.items, ticker: mk.items })).catch(
        () => undefined,
      );
    } catch (e: any) {
      // Auto-retry silently up to 3 times (handles Render cold start / token hydration without manual pull-to-refresh)
      if (attempt < 3) {
        if (retryRef.current) clearTimeout(retryRef.current);
        retryRef.current = setTimeout(() => {
          load(attempt + 1);
        }, 2200);
      } else {
        setError(e.message);
      }
    }
  }, []);

  const checkBalancesNow = async () => {
    setCheckingBal(true);
    await load(0);
    setCheckingBal(false);
  };

  // Auto-load immediately when profile hydrates or app returns to foreground
  useEffect(() => {
    if (profile?.id) load(0);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load(0);
    });
    return () => {
      sub.remove();
      if (retryRef.current) clearTimeout(retryRef.current);
    };
  }, [profile?.id, load]);

  useFocusEffect(
    useCallback(() => {
      reloadProfile()
        .then((p) => {
          if (p?.language) setLang(p.language);
        })
        .catch(() => undefined);
      load(0);
      const id = setInterval(() => load(0), 20000);
      return () => clearInterval(id);
    }, [load, reloadProfile, setLang]),
  );

  const country = getCountry(bal?.countryCode ?? profile?.countryCode);
  const sym = bal?.currencySymbol ?? country.currencySymbol;
  const totalBalance = bal?.totalLocal ?? bal?.totalInr ?? 0;
  const totalUsdt = bal?.totalUsdt ?? 0;
  const walletCards = bal?.walletCards ?? [];
  const canSlide = walletCards.length > 1;
  const logoByAsset = Object.fromEntries(ticker.map((item) => [item.asset, item.logo]));
  const featuredWallets = WALLET_APPS.slice(0, 5);

  const onCarouselScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / (CARD_WIDTH + 12));
    if (idx !== activeSlide) setActiveSlide(idx);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {!isLight ? <WaveBackground /> : null}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 26 }}
          refreshControl={
            <RefreshControl
              tintColor={colors.primary}
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }
        >
          {/* Top Bar: Avatar + Pill Search + Theme Toggle (Dark / White-Orange-Navy) + Icons */}
          <View style={s.topBar}>
            <Pressable onPress={() => router.push('/settings')} hitSlop={8}>
              <ProfileAvatar avatarUrl={profile?.avatarUrl} gender={profile?.gender} name={profile?.name} size={38} />
            </Pressable>

            <Pressable
              onPress={() => router.push('/contacts')}
              style={[s.searchPill, isLight && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' }]}
            >
              <Ionicons name="search" size={15} color={colors.muted} />
              <Text numberOfLines={1} ellipsizeMode="tail" maxFontSizeMultiplier={1.1} style={[s.searchPlaceholder, { color: colors.muted }]}>
                Search Pay ID...
              </Text>
            </Pressable>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pressable
                onPress={toggleMode}
                style={[
                  s.circleIcon,
                  isLight && { backgroundColor: '#FFFFFF', borderColor: '#F97316' },
                ]}
                hitSlop={6}
              >
                <Ionicons name={isLight ? 'moon' : 'sunny'} size={17} color={isLight ? '#F97316' : '#FDE047'} />
              </Pressable>
              {profile?.isAdmin ? (
                <Pressable
                  onPress={() => router.push('/admin')}
                  style={[s.circleIcon, { borderColor: colors.success }, isLight && { backgroundColor: '#FFFFFF' }]}
                  hitSlop={6}
                >
                  <Ionicons name="shield-checkmark" size={17} color={colors.success} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => router.push('/news')}
                style={[s.circleIcon, isLight && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' }]}
                hitSlop={6}
              >
                <Ionicons name="notifications-outline" size={17} color={isLight ? '#0F1E3D' : '#E9D5FF'} />
              </Pressable>
            </View>
          </View>

          {/* Multi-Wallet Balance Section (Conditional Slider: 1 wallet = single card, 2-3 wallets = slideable Navy/Orange/Tether Green) */}
          <View style={{ marginTop: 18 }}>
            {walletCards.length === 0 ? (
              <View style={{ paddingHorizontal: CARD_HORIZONTAL_PAD }}>
                <View style={s.emptyBalanceHeader}>
                  <View>
                    <Text style={{ color: '#9B95B5', fontSize: 13 }}>
                      Current balance · {country.flag} {country.currencyCode}
                    </Text>
                    <Text style={{ color: '#FFFFFF', fontSize: 38, fontWeight: '900', marginTop: 4 }}>
                      {fmtLocal(totalBalance, sym)}
                    </Text>
                  </View>
                  <Pressable onPress={checkBalancesNow} style={s.checkBtnDark}>
                    {checkingBal ? <ActivityIndicator size="small" color="#C4B5FD" /> : <Ionicons name="refresh" size={14} color="#C4B5FD" />}
                    <Text style={{ color: '#E9D5FF', fontSize: 11, fontWeight: '700', marginLeft: 5 }}>Check Balance</Text>
                  </Pressable>
                </View>

                <View style={{ flexDirection: 'row', gap: 28, marginTop: 12 }}>
                  <View>
                    <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }}>{fmtLocal(totalBalance, sym)}</Text>
                    <Text style={{ color: '#7E7899', fontSize: 12 }}>Reference balance</Text>
                  </View>
                  <View>
                    <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }}>{totalUsdt.toFixed(2)} USDT</Text>
                    <Text style={{ color: '#7E7899', fontSize: 12 }}>Crypto balance</Text>
                  </View>
                </View>

                <Pressable onPress={() => router.push('/wallets')} style={s.addWalletPrompt}>
                  <Ionicons name="add-circle-outline" size={18} color="#C4B5FD" />
                  <Text style={{ color: '#E9D5FF', fontSize: 13, fontWeight: '700', marginLeft: 8, flex: 1 }}>
                    Connect up to 3 Wallets (Navy · Orange · Tether Green)
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color="#A78BFA" />
                </Pressable>
              </View>
            ) : canSlide ? (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={CARD_WIDTH + 12}
                  decelerationRate="fast"
                  contentContainerStyle={{ paddingHorizontal: CARD_HORIZONTAL_PAD, gap: 12 }}
                  onMomentumScrollEnd={onCarouselScroll}
                >
                  {walletCards.map((card) => (
                    <WalletBalanceCard
                      key={card.slot}
                      card={card}
                      sym={sym}
                      countryFlagStr={country.flag}
                      currencyCode={country.currencyCode}
                      checking={checkingBal}
                      onCheckBalance={checkBalancesNow}
                      onPayFromWallet={() => router.push({ pathname: '/pay', params: { walletSlot: String(card.slot) } })}
                      width={CARD_WIDTH}
                    />
                  ))}
                </ScrollView>
                {/* Exact Screenshot 4 Slider Indicator Dots (only shown when > 1 wallet) */}
                <View style={s.sliderDots}>
                  {walletCards.map((card, i) => (
                    <View
                      key={card.slot}
                      style={[
                        s.sliderDot,
                        i === activeSlide && s.sliderDotActive,
                      ]}
                    />
                  ))}
                </View>
              </>
            ) : (
              <View style={{ paddingHorizontal: CARD_HORIZONTAL_PAD }}>
                <WalletBalanceCard
                  card={walletCards[0]}
                  sym={sym}
                  countryFlagStr={country.flag}
                  currencyCode={country.currencyCode}
                  checking={checkingBal}
                  onCheckBalance={checkBalancesNow}
                  onPayFromWallet={() => router.push({ pathname: '/pay', params: { walletSlot: String(walletCards[0].slot) } })}
                  width={CARD_WIDTH}
                />
              </View>
            )}
          </View>

          {/* Rich 2D Medallion Action Hub (Adapts to Dark & White-Orange-Navy Light theme) */}
          <View
            style={[
              s.actionHub,
              isLight && {
                backgroundColor: '#FFFFFF',
                borderColor: '#E2E8F0',
                shadowColor: '#0F1E3D',
                shadowOpacity: 0.06,
                shadowRadius: 12,
                shadowOffset: { width: 0, height: 4 },
                elevation: 2,
              },
            ]}
          >
            <View style={s.subActionRow}>
              <Pressable onPress={() => router.push('/contacts')} style={({ pressed }) => [s.subTile, isLight && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }, pressed && { opacity: 0.85 }]}>
                <Icon2D name="send" size={40} />
                <Text style={[s.subTileText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>{t('pay')}</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/swap')} style={({ pressed }) => [s.subTile, isLight && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }, pressed && { opacity: 0.85 }]}>
                <Icon2D name="exchange" size={40} />
                <Text style={[s.subTileText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>Exchange</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/gold')} style={({ pressed }) => [s.subTile, isLight && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }, pressed && { opacity: 0.85 }]}>
                <Icon2D name="gold" size={40} />
                <Text style={[s.subTileText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>24K Gold</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/earn')} style={({ pressed }) => [s.subTile, isLight && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }, pressed && { opacity: 0.85 }]}>
                <Icon2D name="invest" size={40} />
                <Text style={[s.subTileText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>Yield</Text>
              </Pressable>
            </View>

            <View style={s.subActionRow}>
              <Pressable onPress={() => router.push('/bank-accounts')} style={({ pressed }) => [s.subTile, isLight && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }, pressed && { opacity: 0.85 }]}>
                <Icon2D name="bank" size={38} />
                <Text style={[s.subTileText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>Bank/UPI</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/receive')} style={({ pressed }) => [s.subTile, isLight && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }, pressed && { opacity: 0.85 }]}>
                <Icon2D name="qr" size={38} />
                <Text style={[s.subTileText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>My QR</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/news')} style={({ pressed }) => [s.subTile, isLight && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }, pressed && { opacity: 0.85 }]}>
                <Icon2D name="ai" size={38} />
                <Text style={[s.subTileText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>AI Pulse</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/wallets')} style={({ pressed }) => [s.subTile, isLight && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }, pressed && { opacity: 0.85 }]}>
                <Icon2D name="wallets" size={38} />
                <Text style={[s.subTileText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>{walletCards.length}/3 Wallets</Text>
              </Pressable>
            </View>
          </View>

          {/* Continuous Right-to-Left Live Market Ticker */}
          {ticker.length > 0 ? (
            <View style={{ marginTop: 14 }}>
              <RunningTicker items={ticker} onPressItem={() => router.push('/swap')} />
            </View>
          ) : null}

          <View style={{ paddingHorizontal: CARD_HORIZONTAL_PAD, marginTop: 18 }}>
            {error ? <Text style={{ color: '#F87171', marginBottom: 10 }}>{error}</Text> : null}

            {/* Last Transactions */}
            <View style={s.sectionHead}>
              <Text style={[s.sectionTitle, { color: colors.text }]}>Last transactions</Text>
              <Pressable onPress={() => router.push('/history')}>
                <Text style={[s.sectionLink, { color: isLight ? colors.primary : '#9B95B5' }]}>See all ›</Text>
              </Pressable>
            </View>

            <View style={[s.glassCard, isLight && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' }]}>
              {recent.length === 0 ? (
                <Text style={{ color: C.muted, paddingVertical: 8, textAlign: 'center', fontSize: 13 }}>
                  No transactions yet — tap Send to pay any CryptoPe user
                </Text>
              ) : (
                recent.map((txItem, i) => {
                  const peerFlag = countryFlag(txItem.direction === 'IN' ? txItem.from?.countryCode : txItem.to?.countryCode);
                  const isIn = txItem.direction === 'IN';
                  return (
                    <Pressable
                      key={txItem.id}
                      onPress={() => router.push({ pathname: '/result', params: { id: txItem.id } })}
                      style={[s.txRow, i > 0 && { borderTopWidth: 1, borderTopColor: 'rgba(139, 92, 246, 0.14)' }]}
                    >
                      <View style={[s.txAvatar, { backgroundColor: isIn ? 'rgba(34, 197, 94, 0.18)' : 'rgba(139, 92, 246, 0.2)' }]}>
                        <Ionicons name={isIn ? 'arrow-down' : 'arrow-up'} size={17} color={isIn ? C.success : '#C4B5FD'} />
                      </View>
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <Text style={{ fontSize: 13 }}>{peerFlag}</Text>
                          <Text style={s.txName} numberOfLines={1}>
                            {txTitle(txItem)}
                          </Text>
                        </View>
                        <Text style={s.txSub}>
                          {isIn ? 'Received' : 'Transfer'} · {txItem.network ?? 'Mainnet'}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[s.txAmt, { color: isIn ? C.success : '#FFFFFF' }]}>
                          {isIn ? '+' : '-'}
                          {txItem.amount} {txItem.asset}
                        </Text>
                        <StatusBadge status={txItem.status} />
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>

            {/* Pro-Grade "My investments" Portfolio Allocation Bar + Sparkline & Bar-Chart Cards */}
            <View style={[s.sectionHead, { marginTop: 18 }]}>
              <Text style={[s.sectionTitle, { color: colors.text }]}>My investments</Text>
              <Pressable onPress={() => router.push('/wallets')}>
                <Text style={[s.sectionLink, { color: isLight ? colors.primary : '#9B95B5' }]}>Portfolio ›</Text>
              </Pressable>
            </View>

            {/* Segmented Portfolio Allocation Bar */}
            {(() => {
              const ASSET_COLORS: Record<string, string> = {
                BTC: '#F59E0B',
                BNB: '#EAB308',
                SOL: '#A855F7',
                USDT: '#10B981',
              };
              const list = bal?.assets ?? [];
              const totalVal = list.reduce((sum, item) => sum + (item.localValue ?? item.inrValue ?? 0), 0);
              if (totalVal <= 0) return null;
              return (
                <View style={[s.glassCard, { marginBottom: 12, paddingVertical: 12 }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <Text style={{ color: '#C4B5FD', fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>
                      PORTFOLIO ALLOCATION
                    </Text>
                    <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '900' }}>{fmtLocal(totalVal, sym)}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', height: 8, borderRadius: 999, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)', gap: 2 }}>
                    {list.map((item) => {
                      const val = item.localValue ?? item.inrValue ?? 0;
                      const pct = totalVal > 0 ? (val / totalVal) * 100 : 0;
                      if (pct < 0.5) return null;
                      return (
                        <View
                          key={item.asset}
                          style={{
                            width: `${pct}%`,
                            backgroundColor: ASSET_COLORS[item.asset] ?? C.primary,
                            borderRadius: 999,
                          }}
                        />
                      );
                    })}
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 }}>
                    {list.map((item) => {
                      const val = item.localValue ?? item.inrValue ?? 0;
                      const pct = totalVal > 0 ? (val / totalVal) * 100 : 0;
                      if (pct < 0.5) return null;
                      return (
                        <View key={item.asset} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: ASSET_COLORS[item.asset] ?? C.primary }} />
                          <Text style={{ color: '#E2DCF5', fontSize: 10.5, fontWeight: '700' }}>
                            {item.asset} {pct.toFixed(0)}%
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              );
            })()}

            <View style={s.investGrid}>
              {(bal?.assets ?? []).map((a) => {
                const mk = ticker.find((item) => item.asset === a.asset);
                const chg = mk?.change24h ?? 0;
                const up = chg >= 0;
                const lineColor = up ? '#34D399' : '#FB7185';
                const price = mk?.localPrice ?? a.localPrice ?? a.inrPrice ?? 0;
                const valLocal = a.localValue ?? a.inrValue ?? 0;
                const totalPort = (bal?.assets ?? []).reduce((s0, x) => s0 + (x.localValue ?? x.inrValue ?? 0), 0);
                const sharePct = totalPort > 0 ? Math.round((valLocal / totalPort) * 100) : 0;
                const qtyNum = Number(a.available ?? 0);
                const qtyFmt =
                  qtyNum >= 100
                    ? qtyNum.toFixed(2)
                    : qtyNum >= 1
                      ? qtyNum.toFixed(3)
                      : qtyNum > 0
                        ? qtyNum.toFixed(4)
                        : '0';

                // Deterministic meaningful sparkline + volume bar heights driven by 24h trend
                const seed = a.asset.charCodeAt(0) % 5;
                const pts = up
                  ? [30 - seed, 27, 29, 22 + seed, 24, 16, 18, 10, 12, 6]
                  : [8 + seed, 12, 10, 17, 15, 22, 19, 26, 24, 30];
                const barHeights = [8, 13, 10, 16, 12, 18, 14, 20, 15, 19].map((h, idx) => ((h + seed * 2 + idx) % 18) + 5);
                const wSvg = 150;
                const hSvg = 38;
                const lineD = pts
                  .map((y, i) => `${i === 0 ? 'M' : 'L'} ${((i / (pts.length - 1)) * wSvg).toFixed(1)} ${y.toFixed(1)}`)
                  .join(' ');
                const areaD = `${lineD} L ${wSvg} ${hSvg} L 0 ${hSvg} Z`;

                return (
                  <Pressable
                    key={a.asset}
                    onPress={() => router.push('/wallets')}
                    style={[
                      s.investCard,
                      { padding: 12 },
                      isLight && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' },
                    ]}
                  >
                    {!isLight ? (
                      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                        <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 180 175">
                          <Defs>
                            <LinearGradient id={`inv-${a.asset}`} x1="0%" y1="0%" x2="100%" y2="100%">
                              <Stop offset="0%" stopColor="#261A52" stopOpacity="0.9" />
                              <Stop offset="100%" stopColor="#0E0A1D" stopOpacity="0.98" />
                            </LinearGradient>
                          </Defs>
                          <Rect x="0" y="0" width="180" height="175" fill={`url(#inv-${a.asset})`} />
                        </Svg>
                      </View>
                    ) : null}

                    {/* Top Row: Logo + Name + 24h Badge */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                        <AssetIcon asset={a.asset} size={24} logo={logoByAsset[a.asset]} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: colors.text, fontSize: 12.5, fontWeight: '800' }} numberOfLines={1}>
                            {a.asset}
                          </Text>
                          <Text style={{ color: colors.muted, fontSize: 9.5, fontWeight: '600' }} numberOfLines={1}>
                            {a.name}
                          </Text>
                        </View>
                      </View>
                      <View
                        style={{
                          backgroundColor: up ? 'rgba(52,211,153,0.16)' : 'rgba(251,113,133,0.16)',
                          paddingHorizontal: 6,
                          paddingVertical: 2,
                          borderRadius: 999,
                        }}
                      >
                        <Text style={{ color: lineColor, fontSize: 9.5, fontWeight: '900' }}>
                          {up ? '▲' : '▼'} {Math.abs(chg).toFixed(1)}%
                        </Text>
                      </View>
                    </View>

                    {/* Holdings Value + Clean Quantity */}
                    <View style={{ marginTop: 10 }}>
                      <Text style={{ color: colors.text, fontSize: 17, fontWeight: '900' }} numberOfLines={1}>
                        {a.linked && qtyNum > 0
                          ? fmtLocal(valLocal, sym)
                          : `${sym}${price.toLocaleString('en-IN', { maximumFractionDigits: price < 200 ? 2 : 0 })}`}
                      </Text>
                      <Text style={{ color: colors.muted, fontSize: 10.5, fontWeight: '700', marginTop: 1 }} numberOfLines={1}>
                        {a.linked && qtyNum > 0
                          ? `${qtyFmt} ${a.asset}`
                          : `1 ${a.asset} · Market`}
                      </Text>
                    </View>

                    {/* Mini Sparkline Area + Volume Bar Chart */}
                    <View style={{ marginTop: 8 }}>
                      <Svg width="100%" height={hSvg} viewBox={`0 0 ${wSvg} ${hSvg}`}>
                        <Defs>
                          <LinearGradient id={`spark-${a.asset}`} x1="0" y1="0" x2="0" y2="1">
                            <Stop offset="0%" stopColor={lineColor} stopOpacity="0.32" />
                            <Stop offset="100%" stopColor={lineColor} stopOpacity="0" />
                          </LinearGradient>
                        </Defs>
                        {barHeights.map((bh, idx) => (
                          <Rect
                            key={idx}
                            x={idx * 15 + 2}
                            y={hSvg - bh}
                            width={7}
                            height={bh}
                            rx={2}
                            fill={lineColor}
                            opacity={0.18}
                          />
                        ))}
                        <Path d={areaD} fill={`url(#spark-${a.asset})`} />
                        <Path d={lineD} stroke={lineColor} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                      </Svg>
                    </View>

                    {/* Bottom Portfolio Share / Action Bar */}
                    <View style={{ marginTop: 6 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ color: '#8E88A8', fontSize: 9.5, fontWeight: '700' }}>
                          {a.linked && qtyNum > 0 ? `${sharePct}% of wallet` : 'Not linked'}
                        </Text>
                        <Text style={{ color: '#C4B5FD', fontSize: 9.5, fontWeight: '800' }}>
                          {a.linked ? 'Manage ›' : 'Link ›'}
                        </Text>
                      </View>
                      <View style={{ height: 3, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)', marginTop: 4, overflow: 'hidden' }}>
                        <View style={{ width: `${Math.max(sharePct, a.linked ? 6 : 0)}%`, height: '100%', backgroundColor: lineColor, borderRadius: 999 }} />
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {/* Connect Wallet Strip (5 Bundled Official Wallet PNG Icons) */}
            <View style={[s.sectionHead, { marginTop: 20 }]}>
              <Text style={s.sectionTitle}>{t('connectWallet')}</Text>
              <Pressable onPress={() => router.push('/wallets')}>
                <Text style={s.sectionLink}>300+ Wallets ›</Text>
              </Pressable>
            </View>
            <View style={s.glassCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                {featuredWallets.map((w) => (
                  <Pressable key={w.id} onPress={() => router.push('/wallets')} style={{ alignItems: 'center', width: '18.5%' }}>
                    <View style={s.walletLogoBox}>
                      <Image source={w.logo} style={{ width: 36, height: 36, borderRadius: 10 }} resizeMode="contain" />
                    </View>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#B4AECB', marginTop: 6 }} numberOfLines={1}>
                      {w.name.split(' ')[0]}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {/* AI Pulse Compact Banner */}
            <Pressable onPress={() => router.push('/news')} style={[s.glassCard, { marginTop: 14, borderColor: 'rgba(167, 139, 250, 0.35)' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={s.aiBadge}>
                    <Ionicons name="sparkles" size={13} color="#FFFFFF" />
                  </View>
                  <Text style={{ color: '#E9D5FF', fontSize: 12, fontWeight: '800' }}>{t('aiPulse')}</Text>
                </View>
                <Text style={{ color: '#A78BFA', fontSize: 11, fontWeight: '700' }}>Top 10 News ›</Text>
              </View>
              <Text style={{ color: '#C4B5FD', fontSize: 12, lineHeight: 18 }} numberOfLines={2}>
                {aiPulse ?? 'Tap to read today’s Top 10 fresh crypto news headlines (updated every 24h).'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
      <BottomNav active="home" />
    </View>
  );
}

const s = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: CARD_HORIZONTAL_PAD,
    paddingTop: 10,
    gap: 10,
  },
  searchPill: {
    flex: 1,
    minWidth: 0,
    height: 38,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.22)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 6,
  },
  searchPlaceholder: { color: '#C4BDD9', fontSize: 13, fontWeight: '500', flex: 1 },
  circleIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(17, 14, 31, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBalanceHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  checkBtnDark: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(139, 92, 246, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.4)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
  },
  addWalletPrompt: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(139, 92, 246, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.32)',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  walletCard: {
    borderRadius: 24,
    padding: 18,
    overflow: 'hidden',
    borderWidth: 1.2,
  },
  walletCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  slotBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  checkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  cardPayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  netChip: {
    backgroundColor: 'rgba(0,0,0,0.28)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  sliderDots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 12 },
  sliderDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255, 255, 255, 0.25)' },
  sliderDotActive: { width: 22, backgroundColor: '#FFFFFF' },
  actionHub: {
    marginHorizontal: CARD_HORIZONTAL_PAD,
    marginTop: 18,
    padding: 14,
    borderRadius: 24,
    backgroundColor: 'rgba(22, 16, 44, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.36)',
  },
  actionPillRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  actionCard: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 18,
    backgroundColor: 'rgba(36, 25, 72, 0.94)',
    borderWidth: 1.2,
    borderColor: 'rgba(196, 181, 253, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  actionPillText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800', textAlign: 'center' },
  subActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    gap: 8,
  },
  subTile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 16,
    backgroundColor: 'rgba(14, 11, 28, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.28)',
    gap: 6,
  },
  subTileText: { color: '#F3EEFF', fontSize: 10.5, fontWeight: '800', textAlign: 'center' },
  goldHomeCard: {
    borderRadius: 18,
    padding: 14,
    backgroundColor: 'rgba(34, 24, 12, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.38)',
  },
  goldHomeBuyBtn: {
    flex: 1,
    backgroundColor: '#D97706',
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  goldHomeSellBtn: {
    flex: 1,
    backgroundColor: 'rgba(253, 224, 71, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.32)',
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  sectionTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  sectionLink: { color: '#9B95B5', fontSize: 13, fontWeight: '600' },
  glassCard: {
    backgroundColor: 'rgba(17, 14, 31, 0.88)',
    borderRadius: 22,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.24)',
  },
  txRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  txAvatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  txName: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  txSub: { color: '#8E88A8', fontSize: 11, marginTop: 2 },
  txAmt: { fontSize: 14, fontWeight: '800', marginBottom: 3 },
  investGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  investCard: {
    width: '48.3%',
    borderRadius: 20,
    padding: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.28)',
  },
  walletLogoBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    padding: 4,
  },
  aiBadge: {
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

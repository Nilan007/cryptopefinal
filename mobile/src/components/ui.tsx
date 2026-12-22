import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useT } from '../lib/i18n';
import { resolveAvatarUrl } from '../lib/api';
import { useTheme } from '../lib/theme';

export const CP_LOGO = require('../../assets/cp-logo.jpg');

/** CryptoPe Obsidian-Violet Luxury Dark Theme (matched 100% to reference design) */
export const C = {
  primary: '#8B5CF6',                 // Electric Violet accent
  indigo: '#7C3AED',                  // Deep Luminous Violet
  pink: '#E07AA8',                    // Pink-Coral gradient start (CTA)
  primaryLight: 'rgba(139, 92, 246, 0.16)',
  indigoLight: 'rgba(124, 58, 237, 0.22)',
  navy: '#0A0714',                    // Deep Obsidian-Violet Header
  navyCard: '#130F24',                // Elevated Glass Surface
  cyanGlow: '#A78BFA',                // Soft Lavender Glow
  bg: '#06050B',                      // Obsidian Black Base
  card: '#110E1E',                    // Dark Glass Card
  text: '#FFFFFF',                    // Pure White Ink
  muted: '#9B95B5',                   // Soft Lavender-Slate Muted
  border: 'rgba(148, 120, 255, 0.18)',
  success: '#22C55E',                 // Crisp Emerald
  danger: '#EF4444',
  warning: '#F59E0B',
  info: '#38BDF8',
};

export const ASSET_COLORS: Record<string, string> = {
  BTC: '#F7931A',
  BNB: '#F0B90B',
  SOL: '#9945FF',
  USDT: '#26A17B',
};

export function CpLogo({ size = 40 }: { size?: number }) {
  return (
    <Image
      source={CP_LOGO}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.26,
        backgroundColor: C.navy,
      }}
      resizeMode="cover"
    />
  );
}

/**
 * Subtle luminous curved wave ribbons in the background (Screenshot 2 reference).
 * Purely decorative with pointerEvents="none" and low opacity so it never disturbs content.
 */
export function WaveBackground({ topGlow = true }: { topGlow?: boolean }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <RadialGradient id="topVioletGlow" cx="50%" cy="0%" rx="78%" ry="28%">
            <Stop offset="0%" stopColor="#7C3AED" stopOpacity="0.58" />
            <Stop offset="45%" stopColor="#4C1D95" stopOpacity="0.22" />
            <Stop offset="100%" stopColor="#06050B" stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="waveRibbonA" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#38BDF8" stopOpacity="0.24" />
            <Stop offset="50%" stopColor="#A855F7" stopOpacity="0.28" />
            <Stop offset="100%" stopColor="#EC4899" stopOpacity="0.22" />
          </LinearGradient>
          <LinearGradient id="waveRibbonB" x1="100%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#818CF8" stopOpacity="0.22" />
            <Stop offset="50%" stopColor="#C084FC" stopOpacity="0.18" />
            <Stop offset="100%" stopColor="#38BDF8" stopOpacity="0.14" />
          </LinearGradient>
          <LinearGradient id="waveFill" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor="#38BDF8" stopOpacity="0.06" />
            <Stop offset="55%" stopColor="#A855F7" stopOpacity="0.11" />
            <Stop offset="100%" stopColor="#EC4899" stopOpacity="0.07" />
          </LinearGradient>
        </Defs>

        {topGlow ? <Rect x="0" y="0" width="400" height="320" fill="url(#topVioletGlow)" /> : null}

        {/* Flowing luminous silk wave ribbons across mid-lower background */}
        <Path
          d="M -30 430 C 70 310, 185 330, 275 410 C 335 462, 385 450, 430 390 L 430 475 C 360 520, 285 505, 200 455 C 120 408, 40 445, -30 515 Z"
          fill="url(#waveFill)"
        />
        <Path
          d="M -30 432 C 70 312, 185 332, 275 412 C 335 464, 385 452, 430 392"
          stroke="url(#waveRibbonA)"
          strokeWidth="2.2"
          fill="none"
        />
        <Path
          d="M -30 452 C 78 338, 190 362, 280 432 C 340 478, 390 468, 430 416"
          stroke="url(#waveRibbonB)"
          strokeWidth="1.4"
          fill="none"
        />
        <Path
          d="M -30 505 C 65 425, 165 420, 255 478 C 325 524, 380 515, 430 470"
          stroke="url(#waveRibbonA)"
          strokeWidth="1.6"
          fill="none"
        />

        {/* Lower subtle accent curve */}
        <Path
          d="M -20 715 C 100 650, 230 765, 420 680"
          stroke="url(#waveRibbonB)"
          strokeWidth="1.4"
          fill="none"
        />
        <Path
          d="M -20 738 C 110 676, 240 788, 420 704"
          stroke="url(#waveRibbonA)"
          strokeWidth="1.1"
          fill="none"
        />
      </Svg>
    </View>
  );
}

export function Screen({
  children,
  scroll = true,
  style,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  style?: ViewStyle;
}) {
  const { colors, isLight } = useTheme();
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[s.screen, style]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[s.screen, { flex: 1 }, style]}>{children}</View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom', 'left', 'right']}>
      {!isLight ? <WaveBackground /> : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {body}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Sleek Floating Bottom Dock (adapts cleanly to Dark Obsidian & White-Orange-Navy Light theme) */
export function BottomNav({ active }: { active: 'home' | 'contacts' | 'swap' | 'history' | 'wallets' }) {
  const { t } = useT();
  const { colors } = useTheme();
  const go = (path: '/home' | '/wallets' | '/scan' | '/swap' | '/history') => {
    Haptics.selectionAsync().catch(() => undefined);
    if (path === '/scan') router.push('/scan');
    else router.replace(path);
  };

  return (
    <SafeAreaView edges={['bottom']} style={[s.navWrap, { backgroundColor: colors.navBg, borderTopColor: colors.border }]}>
      <View style={s.nav}>
        <NavItem icon={active === 'home' ? 'home' : 'home-outline'} label={t('home')} active={active === 'home'} onPress={() => go('/home')} />
        <NavItem icon={active === 'wallets' ? 'wallet' : 'wallet-outline'} label="Wallets" active={active === 'wallets'} onPress={() => go('/wallets')} />
        <NavItem icon="qr-code-outline" label="Scan QR" active={false} highlight onPress={() => go('/scan')} />
        <NavItem icon={active === 'swap' ? 'swap-horizontal' : 'swap-horizontal-outline'} label={t('swap')} active={active === 'swap'} onPress={() => go('/swap')} />
        <NavItem icon={active === 'history' ? 'grid' : 'grid-outline'} label={t('history')} active={active === 'history'} onPress={() => go('/history')} />
      </View>
    </SafeAreaView>
  );
}

function NavItem({
  icon,
  label,
  active,
  highlight,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active: boolean;
  highlight?: boolean;
  onPress: () => void;
}) {
  const { colors, isLight } = useTheme();
  const activeColor = isLight ? colors.primary : '#FFFFFF';
  const inactiveColor = isLight ? '#64748B' : '#7E7899';
  return (
    <Pressable onPress={onPress} style={s.navItem}>
      {active ? <View style={[s.navActiveGlow, { backgroundColor: colors.navActiveBg }]} /> : null}
      <View
        style={
          highlight
            ? {
                width: 40,
                height: 34,
                borderRadius: 12,
                backgroundColor: isLight ? colors.primary : 'rgba(139, 92, 246, 0.22)',
                borderWidth: 1,
                borderColor: isLight ? colors.primary : 'rgba(167, 139, 250, 0.45)',
                alignItems: 'center',
                justifyContent: 'center',
              }
            : undefined
        }
      >
        <Ionicons name={icon} size={highlight ? 20 : 22} color={highlight ? '#FFFFFF' : active ? activeColor : inactiveColor} />
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.15}
        style={[
          s.navLabel,
          { color: inactiveColor },
          (active || highlight) && { color: isLight ? (highlight ? colors.navy : colors.primary) : '#FFFFFF', fontWeight: '700' },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Title({ children, style }: { children: React.ReactNode; style?: any }) {
  const { colors } = useTheme();
  return <Text style={[s.title, { color: colors.text }, style]}>{children}</Text>;
}
export function Sub({ children, style }: { children: React.ReactNode; style?: any }) {
  const { colors } = useTheme();
  return <Text style={[s.sub, { color: colors.muted }, style]}>{children}</Text>;
}

/** Adaptive Primary Gradient Pill Button: Vibrant Orange-Coral in Light Mode, Violet-Pink in Dark Mode */
export function Button({
  title,
  onPress,
  loading,
  disabled,
  variant = 'primary',
  style,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  style?: ViewStyle;
}) {
  const { isLight, colors } = useTheme();
  const isPrimary = variant === 'primary';
  const bg =
    variant === 'danger'
      ? colors.danger
      : isLight
        ? '#FFFFFF'
        : 'rgba(139, 92, 246, 0.16)';
  const fg =
    variant === 'secondary'
      ? isLight
        ? colors.navy
        : '#E9D5FF'
      : '#FFFFFF';
  const gradId = isLight ? 'ctaGradLight' : 'ctaGradDark';

  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => undefined);
        onPress();
      }}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        isPrimary &&
          isLight && {
            shadowColor: '#F97316',
            shadowOpacity: 0.3,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 4 },
            elevation: 3,
          },
        !isPrimary && {
          backgroundColor: bg,
          borderWidth: 1.2,
          borderColor:
            variant === 'danger'
              ? colors.danger
              : isLight
                ? '#CBD5E1'
                : 'rgba(167, 139, 250, 0.35)',
        },
        { opacity: disabled ? 0.45 : pressed ? 0.88 : 1, overflow: 'hidden' },
        style,
      ]}
    >
      {isPrimary ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 300 54">
            <Defs>
              {isLight ? (
                <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <Stop offset="0%" stopColor="#FB923C" />
                  <Stop offset="50%" stopColor="#F97316" />
                  <Stop offset="100%" stopColor="#EA580C" />
                </LinearGradient>
              ) : (
                <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <Stop offset="0%" stopColor="#E07AA8" />
                  <Stop offset="48%" stopColor="#A855F7" />
                  <Stop offset="100%" stopColor="#7C1BFF" />
                </LinearGradient>
              )}
            </Defs>
            <Rect x="0" y="0" width="300" height="54" fill={`url(#${gradId})`} />
          </Svg>
        </View>
      ) : null}
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={[s.btnText, { color: fg }]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label?: string; error?: string | null }) {
  const { isLight, colors } = useTheme();
  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Text style={[s.label, { color: isLight ? '#334155' : '#B4AECB' }]}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={isLight ? '#94A3B8' : '#6E678A'}
        {...props}
        style={[
          s.input,
          isLight && {
            backgroundColor: '#FFFFFF',
            borderColor: '#CBD5E1',
            color: colors.text,
          },
          error ? { borderColor: colors.danger } : null,
          props.style,
        ]}
      />
      {error ? <Text style={[s.error, { color: colors.danger }]}>{error}</Text> : null}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { isLight, colors } = useTheme();
  return (
    <View
      style={[
        s.card,
        isLight && {
          backgroundColor: colors.card,
          borderColor: colors.border,
          shadowColor: '#0F1E3D',
          shadowOpacity: 0.06,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 3 },
          elevation: 2,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function ErrorText({ children }: { children?: string | null }) {
  const { colors } = useTheme();
  if (!children) return null;
  return <Text style={[s.error, { color: colors.danger, marginBottom: 12, fontSize: 14, fontWeight: '600' }]}>{children}</Text>;
}

export const LOCAL_ASSET_LOGOS: Record<string, any> = {
  BTC: require('../../assets/coins/btc.png'),
  BNB: require('../../assets/coins/bnb.png'),
  SOL: require('../../assets/coins/sol.png'),
  USDT: require('../../assets/coins/usdt.png'),
};

export const ASSET_LOGOS: Record<string, string> = {
  BTC: 'https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png',
  BNB: 'https://coin-images.coingecko.com/coins/images/825/large/bnb-icon2_2x.png',
  SOL: 'https://coin-images.coingecko.com/coins/images/4128/large/solana.png',
  USDT: 'https://coin-images.coingecko.com/coins/images/325/large/Tether.png',
};

export function AssetIcon({ asset, size = 40, logo }: { asset: string; size?: number; logo?: string }) {
  const [imgErr, setImgErr] = useState(false);
  const localSrc = LOCAL_ASSET_LOGOS[asset.toUpperCase()];
  if (localSrc) {
    return (
      <Image
        source={localSrc}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        resizeMode="contain"
      />
    );
  }
  const uri = logo || ASSET_LOGOS[asset];
  if (uri && !imgErr) {
    return (
      <Image
        source={{ uri }}
        onError={() => setImgErr(true)}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#1E1B32' }}
        resizeMode="contain"
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: ASSET_COLORS[asset] ?? C.primary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.32 }}>{asset.slice(0, asset === 'USDT' ? 1 : 3)}</Text>
    </View>
  );
}

/** 2D Animated Male & Female Illustrated Profile Avatar (or custom uploaded photo) */
export function ProfileAvatar({
  avatarUrl,
  gender = 'male',
  name,
  size = 40,
}: {
  avatarUrl?: string | null;
  gender?: 'male' | 'female' | 'other';
  name?: string | null;
  size?: number;
}) {
  const [err, setErr] = useState(false);
  const floatAnim = useRef(new Animated.Value(0)).current;
  const resolved = resolveAvatarUrl(avatarUrl);

  useEffect(() => {
    setErr(false);
  }, [resolved]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: -2, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(floatAnim, { toValue: 1.5, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [floatAnim]);

  if (resolved && !err) {
    return (
      <Image
        source={{ uri: resolved }}
        onError={() => setErr(true)}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 1.5,
          borderColor: C.cyanGlow,
        }}
      />
    );
  }

  // Show user initials cleanly when name is provided and no photo is uploaded
  if (name && name.trim().length > 0) {
    const parts = name.trim().split(/\s+/);
    const initials = (parts.length >= 2 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)).toUpperCase();
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: C.indigoLight,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1.5,
          borderColor: C.cyanGlow,
        }}
      >
        <Text style={{ color: C.text, fontWeight: '900', fontSize: Math.round(size * 0.36) }}>{initials}</Text>
      </View>
    );
  }

  const isFemale = gender === 'female';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: isFemale ? '#3B184E' : '#1E1A3E',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        borderWidth: 1.5,
        borderColor: isFemale ? '#F472B6' : '#A78BFA',
      }}
    >
      <Animated.View style={{ transform: [{ translateY: floatAnim }] }}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          {isFemale ? (
            <>
              <Path d="M14 34 C14 14 50 14 50 34 L52 46 C44 48 20 48 12 46 Z" fill="#4C1D95" />
              <Circle cx="32" cy="30" r="13" fill="#FDE68A" />
              <Path d="M19 26 C22 16 42 16 45 26 C40 22 24 22 19 26 Z" fill="#4C1D95" />
              <Circle cx="27" cy="30" r="1.8" fill="#1E293B" />
              <Circle cx="37" cy="30" r="1.8" fill="#1E293B" />
              <Path d="M28 36 Q32 39 36 36" stroke="#BE185D" strokeWidth="2" fill="none" strokeLinecap="round" />
              <Path d="M16 62 C16 48 48 48 48 62 Z" fill="#EC4899" />
            </>
          ) : (
            <>
              <Circle cx="32" cy="30" r="13" fill="#FDE68A" />
              <Path d="M19 26 C19 14 45 14 45 26 C41 21 23 21 19 26 Z" fill="#0F172A" />
              <Circle cx="27" cy="30" r="1.8" fill="#0F172A" />
              <Circle cx="37" cy="30" r="1.8" fill="#0F172A" />
              <Path d="M28 36 Q32 39 36 36" stroke="#0F172A" strokeWidth="2" fill="none" strokeLinecap="round" />
              <Path d="M16 62 C16 48 48 48 48 62 Z" fill="#7C3AED" />
              <Rect x="29" y="49" width="6" height="12" rx="2" fill="#A78BFA" />
            </>
          )}
        </Svg>
      </Animated.View>
    </View>
  );
}

/** Continuous right-to-left running marquee ticker in dark glass style */
export function RunningTicker({
  items,
  onPressItem,
}: {
  items: { asset: string; inr: number; localPrice?: number; currencySymbol?: string; change24h: number; logo?: string }[];
  onPressItem?: () => void;
}) {
  const { colors, isLight } = useTheme();
  const translateX = useRef(new Animated.Value(0)).current;
  const [contentWidth, setContentWidth] = useState(0);

  useEffect(() => {
    if (!contentWidth) return;
    translateX.setValue(0);
    const anim = Animated.loop(
      Animated.timing(translateX, {
        toValue: -contentWidth,
        duration: Math.max(12000, contentWidth * 22),
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [contentWidth, translateX]);

  if (!items.length) return null;

  const renderGroup = (keyPrefix: string) => (
    <View
      style={{ flexDirection: 'row', alignItems: 'center' }}
      onLayout={keyPrefix === 'a' ? (e) => setContentWidth(e.nativeEvent.layout.width) : undefined}
    >
      {items.map((item) => {
        const up = item.change24h >= 0;
        const price = item.localPrice ?? item.inr;
        const sym = item.currencySymbol ?? '₹';
        return (
          <Pressable
            key={`${keyPrefix}-${item.asset}`}
            onPress={onPressItem}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: isLight ? '#FFFFFF' : 'rgba(22, 18, 40, 0.92)',
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: isLight ? '#E2E8F0' : 'rgba(139, 92, 246, 0.25)',
              marginRight: 10,
            }}
          >
            <AssetIcon asset={item.asset} size={22} logo={item.logo} />
            <Text style={{ fontWeight: '800', fontSize: 12, color: colors.text, marginLeft: 7 }}>{item.asset}</Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: isLight ? colors.navy : '#C4B5FD', marginLeft: 6 }}>
              {sym}
              {price.toLocaleString('en-IN', { maximumFractionDigits: price < 200 ? 2 : 0 })}
            </Text>
            <Text style={{ fontSize: 11, fontWeight: '800', color: up ? colors.success : colors.danger, marginLeft: 6 }}>
              {up ? '▲' : '▼'} {Math.abs(item.change24h).toFixed(2)}%
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View style={{ overflow: 'hidden', width: '100%' }}>
      <Animated.View style={{ flexDirection: 'row', transform: [{ translateX }] }}>
        {renderGroup('a')}
        {renderGroup('b')}
      </Animated.View>
    </View>
  );
}

export function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { isLight, colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[
        s.chip,
        isLight && {
          backgroundColor: '#FFFFFF',
          borderColor: '#CBD5E1',
        },
        active && {
          backgroundColor: colors.primary,
          borderColor: isLight ? '#EA580C' : '#A78BFA',
        },
      ]}
    >
      <Text
        style={{
          color: active ? '#FFFFFF' : isLight ? colors.navy : '#CBD5E1',
          fontWeight: '700',
          fontSize: 13,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function PinPad({ value, onChange, onBiometric }: { value: string; onChange: (v: string) => void; onBiometric?: () => void }) {
  const { colors, isLight } = useTheme();
  const press = (k: string) => {
    Haptics.selectionAsync().catch(() => undefined);
    if (k === 'del') onChange(value.slice(0, -1));
    else if (k === 'bio') onBiometric?.();
    else if (value.length < 6) onChange(value + k);
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', onBiometric ? 'bio' : '', '0', 'del'];
  return (
    <View>
      <View style={s.dots}>
        {Array.from({ length: 6 }).map((_, i) => (
          <View
            key={i}
            style={[
              s.dot,
              isLight && { borderColor: '#CBD5E1' },
              i < value.length && { backgroundColor: colors.primary, borderColor: colors.primary },
            ]}
          />
        ))}
      </View>
      <View style={s.pad}>
        {keys.map((k, i) => (
          <Pressable key={i} disabled={!k} onPress={() => press(k)} style={({ pressed }) => [s.key, pressed && k ? { backgroundColor: colors.primaryLight } : null]}>
            <Text style={[s.keyText, { color: colors.text }]}>{k === 'del' ? '⌫' : k === 'bio' ? '👆' : k}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { color: string; label: string }> = {
    COMPLETED: { color: C.success, label: 'Successful' },
    TRANSFERRED: { color: C.info, label: 'Transferred' },
    PROCESSING: { color: C.warning, label: 'Processing' },
    PENDING: { color: C.warning, label: 'Pending' },
    FAILED: { color: C.danger, label: 'Failed' },
  };
  const { color, label } = map[status] ?? { color: C.warning, label: status };
  return (
    <View style={{ backgroundColor: color + '22', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, alignSelf: 'flex-start' }}>
      <Text style={{ color, fontWeight: '700', fontSize: 11 }}>{label}</Text>
    </View>
  );
}

export const fmtInr = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export const fmtLocal = (n: number, sym = '₹') => sym + n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export const shortAddr = (a?: string | null) => (a ? (a.length > 18 ? `${a.slice(0, 8)}…${a.slice(-6)}` : a) : '');

const s = StyleSheet.create({
  screen: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 23, fontWeight: '800', color: C.text, marginBottom: 6 },
  sub: { fontSize: 14, color: C.muted, marginBottom: 18, lineHeight: 20 },
  btn: { height: 52, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  btnText: { fontSize: 16, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '600', color: '#B4AECB', marginBottom: 6 },
  input: {
    height: 52,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.28)',
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 16,
    backgroundColor: 'rgba(19, 15, 36, 0.9)',
    color: '#FFFFFF',
  },
  error: { color: '#F87171', fontSize: 13, marginTop: 4 },
  card: {
    backgroundColor: 'rgba(17, 14, 31, 0.90)',
    borderRadius: 22,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.22)',
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.28)',
    backgroundColor: 'rgba(20, 16, 38, 0.9)',
    marginRight: 8,
    marginBottom: 8,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', marginVertical: 20 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: 'rgba(167, 139, 250, 0.4)', marginHorizontal: 8 },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  key: { width: '31%', height: 64, alignItems: 'center', justifyContent: 'center', borderRadius: 14, marginBottom: 8 },
  keyText: { fontSize: 26, fontWeight: '600', color: '#FFFFFF' },
  navWrap: {
    backgroundColor: '#0A0814',
    borderTopWidth: 1,
    borderTopColor: 'rgba(139, 92, 246, 0.2)',
  },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', height: 66, paddingHorizontal: 8 },
  navItem: { alignItems: 'center', justifyContent: 'center', flex: 1, height: '100%', position: 'relative' },
  navActiveGlow: {
    position: 'absolute',
    top: 4,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(139, 92, 246, 0.24)',
  },
  navLabel: { fontSize: 10, color: '#7E7899', marginTop: 4, fontWeight: '600' },
});

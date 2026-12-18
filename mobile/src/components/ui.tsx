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
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useT } from '../lib/i18n';

export const CP_LOGO = require('../../assets/cp-logo.jpg');

/** Fresh, unique CryptoPay Midnight-Ocean & Electric Cyan-Indigo palette (matched to CP logo) */
export const C = {
  primary: '#0284C7',       // Electric Ocean-Cyan (fresh & unique)
  indigo: '#4F46E5',        // Crisp Indigo accent
  primaryLight: '#E0F2FE',  // Soft sky-cyan tint
  indigoLight: '#EEF2FF',   // Soft indigo tint
  navy: '#071033',          // CP logo deep midnight navy
  navyCard: '#0F1D4A',      // Elevated navy surface
  cyanGlow: '#38BDF8',      // Bright cyan highlight
  bg: '#F1F5F9',            // Crisp slate-ice background
  card: '#FFFFFF',
  text: '#0F172A',          // Deep slate ink
  muted: '#64748B',
  border: '#E2E8F0',
  success: '#059669',       // Emerald green
  danger: '#DC2626',
  warning: '#D97706',
  info: '#2563EB',
};

export const ASSET_COLORS: Record<string, string> = {
  BTC: '#F7931A',
  BNB: '#F0B90B',
  SOL: '#8B5CF6',
  USDT: '#10B981',
};

export function CpLogo({ size = 40 }: { size?: number }) {
  return (
    <Image
      source={CP_LOGO}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        backgroundColor: C.navy,
      }}
      resizeMode="cover"
    />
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
  const body = scroll ? (
    <ScrollView contentContainerStyle={[s.screen, style]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={[s.screen, { flex: 1 }, style]}>{children}</View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {body}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Crisp vector-icon 5-slot bottom navigation bar with centered QR Scan FAB */
export function BottomNav({ active }: { active: 'home' | 'contacts' | 'swap' | 'history' | 'wallets' }) {
  const { t } = useT();
  const go = (path: '/home' | '/contacts' | '/scan' | '/swap' | '/history') => {
    Haptics.selectionAsync().catch(() => undefined);
    if (path === '/scan') router.push('/scan');
    else router.replace(path);
  };

  return (
    <SafeAreaView edges={['bottom']} style={s.navWrap}>
      <View style={s.nav}>
        <NavItem icon={active === 'home' ? 'home' : 'home-outline'} label={t('home')} active={active === 'home'} onPress={() => go('/home')} />
        <NavItem icon={active === 'contacts' ? 'people' : 'people-outline'} label={t('pay')} active={active === 'contacts'} onPress={() => go('/contacts')} />
        <View style={s.fabSlot}>
          <Pressable
            onPress={() => go('/scan')}
            style={({ pressed }) => [s.fab, pressed && { transform: [{ scale: 0.94 }] }]}
          >
            <Ionicons name="qr-code-outline" size={26} color="#fff" />
          </Pressable>
        </View>
        <NavItem icon={active === 'swap' ? 'swap-horizontal' : 'swap-horizontal-outline'} label={t('swap')} active={active === 'swap'} onPress={() => go('/swap')} />
        <NavItem icon={active === 'history' ? 'receipt' : 'receipt-outline'} label={t('history')} active={active === 'history'} onPress={() => go('/history')} />
      </View>
    </SafeAreaView>
  );
}

function NavItem({
  icon,
  label,
  active,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={s.navItem}>
      <Ionicons name={icon} size={22} color={active ? C.primary : C.muted} />
      <Text style={[s.navLabel, active && { color: C.primary, fontWeight: '800' }]}>{label}</Text>
    </Pressable>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={s.title}>{children}</Text>;
}
export function Sub({ children, style }: { children: React.ReactNode; style?: any }) {
  return <Text style={[s.sub, style]}>{children}</Text>;
}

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
  const bg = variant === 'primary' ? C.primary : variant === 'danger' ? C.danger : C.primaryLight;
  const fg = variant === 'secondary' ? C.primary : '#fff';
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => undefined);
        onPress();
      }}
      disabled={disabled || loading}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label?: string; error?: string | null }) {
  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput placeholderTextColor="#94A3B8" {...props} style={[s.input, error ? { borderColor: C.danger } : null, props.style]} />
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function ErrorText({ children }: { children?: string | null }) {
  if (!children) return null;
  return <Text style={[s.error, { marginBottom: 12, fontSize: 14 }]}>{children}</Text>;
}

export const ASSET_LOGOS: Record<string, string> = {
  BTC: 'https://assets.coingecko.com/coins/images/1/large/bitcoin.png',
  BNB: 'https://assets.coingecko.com/coins/images/825/large/bnb-icon2_2x.png',
  SOL: 'https://assets.coingecko.com/coins/images/4128/large/solana.png',
  USDT: 'https://assets.coingecko.com/coins/images/325/large/Tether.png',
};

export function AssetIcon({ asset, size = 40, logo }: { asset: string; size?: number; logo?: string }) {
  const [imgErr, setImgErr] = useState(false);
  const uri = logo || ASSET_LOGOS[asset];
  if (uri && !imgErr) {
    return (
      <Image
        source={{ uri }}
        onError={() => setImgErr(true)}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#fff' }}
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
  size = 40,
}: {
  avatarUrl?: string | null;
  gender?: 'male' | 'female' | 'other';
  size?: number;
}) {
  const [err, setErr] = useState(false);
  const floatAnim = useRef(new Animated.Value(0)).current;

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

  if (avatarUrl && !err) {
    return (
      <Image
        source={{ uri: avatarUrl }}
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

  const isFemale = gender === 'female';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: isFemale ? '#FCE7F3' : '#DBEAFE',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        borderWidth: 1.5,
        borderColor: isFemale ? '#F472B6' : C.cyanGlow,
      }}
    >
      <Animated.View style={{ transform: [{ translateY: floatAnim }] }}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          {isFemale ? (
            <>
              {/* 2D Illustrated Female Character */}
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
              {/* 2D Illustrated Male Character */}
              <Circle cx="32" cy="30" r="13" fill="#FDE68A" />
              <Path d="M19 26 C19 14 45 14 45 26 C41 21 23 21 19 26 Z" fill="#0F172A" />
              <Circle cx="27" cy="30" r="1.8" fill="#0F172A" />
              <Circle cx="37" cy="30" r="1.8" fill="#0F172A" />
              <Path d="M28 36 Q32 39 36 36" stroke="#0F172A" strokeWidth="2" fill="none" strokeLinecap="round" />
              <Path d="M16 62 C16 48 48 48 48 62 Z" fill="#0284C7" />
              <Rect x="29" y="49" width="6" height="12" rx="2" fill="#38BDF8" />
            </>
          )}
        </Svg>
      </Animated.View>
    </View>
  );
}

/** Continuous right-to-left running marquee ticker in the user's selected local currency */
export function RunningTicker({
  items,
  onPressItem,
}: {
  items: { asset: string; inr: number; localPrice?: number; currencySymbol?: string; change24h: number; logo?: string }[];
  onPressItem?: () => void;
}) {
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
              backgroundColor: '#fff',
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: C.border,
              marginRight: 10,
            }}
          >
            <AssetIcon asset={item.asset} size={24} logo={item.logo} />
            <Text style={{ fontWeight: '800', fontSize: 13, color: C.text, marginLeft: 7 }}>{item.asset}</Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: C.muted, marginLeft: 6 }}>
              {sym}
              {price.toLocaleString('en-IN', { maximumFractionDigits: price < 200 ? 2 : 0 })}
            </Text>
            <Text style={{ fontSize: 11, fontWeight: '800', color: up ? C.success : C.danger, marginLeft: 6 }}>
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
  return (
    <Pressable onPress={onPress} style={[s.chip, active && { backgroundColor: C.primary, borderColor: C.primary }]}>
      <Text style={{ color: active ? '#fff' : C.text, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export function PinPad({ value, onChange, onBiometric }: { value: string; onChange: (v: string) => void; onBiometric?: () => void }) {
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
          <View key={i} style={[s.dot, i < value.length && { backgroundColor: C.primary, borderColor: C.primary }]} />
        ))}
      </View>
      <View style={s.pad}>
        {keys.map((k, i) => (
          <Pressable key={i} disabled={!k} onPress={() => press(k)} style={({ pressed }) => [s.key, pressed && k ? { backgroundColor: C.primaryLight } : null]}>
            <Text style={s.keyText}>{k === 'del' ? '⌫' : k === 'bio' ? '👆' : k}</Text>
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
    <View style={{ backgroundColor: color + '18', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, alignSelf: 'flex-start' }}>
      <Text style={{ color, fontWeight: '700', fontSize: 11 }}>{label}</Text>
    </View>
  );
}

export const fmtInr = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export const fmtLocal = (n: number, sym = '₹') => sym + n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export const shortAddr = (a?: string | null) => (a ? (a.length > 18 ? `${a.slice(0, 8)}…${a.slice(-6)}` : a) : '');

const s = StyleSheet.create({
  screen: { padding: 18, paddingBottom: 40 },
  title: { fontSize: 23, fontWeight: '800', color: C.text, marginBottom: 6 },
  sub: { fontSize: 14, color: C.muted, marginBottom: 18, lineHeight: 20 },
  btn: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  btnText: { fontSize: 16, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '600', color: C.muted, marginBottom: 6 },
  input: { height: 52, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 14, fontSize: 16, backgroundColor: '#fff', color: C.text },
  error: { color: C.danger, fontSize: 13, marginTop: 4 },
  card: { backgroundColor: C.card, borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: C.border },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.border, backgroundColor: '#fff', marginRight: 8, marginBottom: 8 },
  dots: { flexDirection: 'row', justifyContent: 'center', marginVertical: 20 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: C.border, marginHorizontal: 8 },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  key: { width: '31%', height: 64, alignItems: 'center', justifyContent: 'center', borderRadius: 14, marginBottom: 8 },
  keyText: { fontSize: 26, fontWeight: '600', color: C.text },
  navWrap: { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.border },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', height: 64, paddingHorizontal: 6 },
  navItem: { alignItems: 'center', justifyContent: 'center', flex: 1, height: '100%' },
  navLabel: { fontSize: 11, color: C.muted, marginTop: 3, fontWeight: '600' },
  fabSlot: { alignItems: 'center', justifyContent: 'center', width: 68 },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: C.navy,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -24,
    elevation: 8,
    shadowColor: C.primary,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    borderWidth: 3,
    borderColor: C.cyanGlow,
  },
});

import React from 'react';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';

export type Icon2DName = 'send' | 'exchange' | 'invest' | 'bank' | 'qr' | 'ai' | 'wallets' | 'gold';

const PALETTE: Record<Icon2DName, { top: string; mid: string; bot: string; base: string; glow: string }> = {
  send: { top: '#C084FC', mid: '#7C3AED', bot: '#4C1D95', base: '#2E1065', glow: '#8B5CF6' },
  exchange: { top: '#67E8F9', mid: '#0284C7', bot: '#0C4A6E', base: '#082F49', glow: '#0EA5E9' },
  gold: { top: '#FEF08A', mid: '#F59E0B', bot: '#B45309', base: '#78350F', glow: '#F59E0B' },
  invest: { top: '#6EE7B7', mid: '#10B981', bot: '#047857', base: '#064E3B', glow: '#10B981' },
  bank: { top: '#A5B4FC', mid: '#4F46E5', bot: '#312E81', base: '#1E1B4B', glow: '#6366F1' },
  qr: { top: '#F9A8D4', mid: '#EC4899', bot: '#9D174D', base: '#500724', glow: '#EC4899' },
  ai: { top: '#FDBA74', mid: '#F97316', bot: '#C2410C', base: '#7C2D12', glow: '#F97316' },
  wallets: { top: '#5EEAD4', mid: '#14B8A6', bot: '#0F766E', base: '#134E4A', glow: '#14B8A6' },
};

/**
 * Floating 3D Glossy Squircle Icons with ambient floor shadow,
 * extruded 3D thickness base, specular glass sheen, and elevated glyphs.
 */
export function Icon2D({ name, size = 54 }: { name: Icon2DName; size?: number }) {
  const pal = PALETTE[name];
  const uid = `${name}-${size}`;

  return (
    <Svg width={size} height={size} viewBox="0 0 72 72">
      <Defs>
        <LinearGradient id={`face-${uid}`} x1="12%" y1="4%" x2="88%" y2="96%">
          <Stop offset="0%" stopColor={pal.top} />
          <Stop offset="48%" stopColor={pal.mid} />
          <Stop offset="100%" stopColor={pal.bot} />
        </LinearGradient>
        <LinearGradient id={`sheen-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.46" />
          <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.0" />
        </LinearGradient>
        <RadialGradient id={`shadow-${uid}`} cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor={pal.glow} stopOpacity="0.45" />
          <Stop offset="100%" stopColor={pal.glow} stopOpacity="0" />
        </RadialGradient>
        <ClipPath id={`clip-${uid}`}>
          <Rect x="7" y="4" width="58" height="56" rx="18" />
        </ClipPath>
      </Defs>

      {/* Soft 3D ambient floor glow underneath */}
      <Ellipse cx="36" cy="65.5" rx="24" ry="5.5" fill={`url(#shadow-${uid})`} />

      {/* 3D Extruded thickness base */}
      <Rect x="7" y="9" width="58" height="56" rx="18" fill={pal.base} />

      {/* Main 3D glossy squircle body */}
      <G clipPath={`url(#clip-${uid})`}>
        <Rect x="7" y="4" width="58" height="56" rx="18" fill={`url(#face-${uid})`} />

        {/* Curved top glass specular highlight */}
        <Ellipse cx="36" cy="10" rx="28" ry="15" fill={`url(#sheen-${uid})`} />

        {/* Subtle bottom bounce rim light */}
        <Rect x="10" y="55" width="52" height="4" rx="2" fill="#FFFFFF" opacity="0.16" />

        {/* Elevated 3D Glyphs (with subtle drop-shadow layer beneath each glyph) */}
        {name === 'send' ? (
          <G>
            <Polygon points="20,33 50,20 40,49 33,39" fill={pal.base} opacity="0.45" transform="translate(0, 2.5)" />
            <Polygon points="20,32 50,19 40,48 33,38" fill="#FFFFFF" />
            <Polygon points="33,38 50,19 36,43" fill="#E9D5FF" />
            <Polygon points="33,38 36,43 32,47" fill="#C4B5FD" />
          </G>
        ) : null}

        {name === 'exchange' ? (
          <G>
            <G opacity="0.4" transform="translate(0, 2.5)">
              <Path d="M21 26 H46 L40 20 M46 26 L40 32" stroke={pal.base} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Path d="M51 40 H26 L32 34 M26 40 L32 46" stroke={pal.base} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </G>
            <Path d="M21 25 H46 L40 19 M46 25 L40 31" stroke="#FFFFFF" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <Path d="M51 39 H26 L32 33 M26 39 L32 45" stroke="#E0F2FE" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </G>
        ) : null}

        {name === 'invest' ? (
          <G>
            <G opacity="0.4" transform="translate(0, 2.5)">
              <Rect x="20" y="36" width="6.5" height="11" rx="2.2" fill={pal.base} />
              <Rect x="30" y="29" width="6.5" height="18" rx="2.2" fill={pal.base} />
              <Rect x="40" y="22" width="6.5" height="25" rx="2.2" fill={pal.base} />
            </G>
            <Rect x="20" y="36" width="6.5" height="11" rx="2.2" fill="#D1FAE5" />
            <Rect x="30" y="29" width="6.5" height="18" rx="2.2" fill="#FFFFFF" />
            <Rect x="40" y="22" width="6.5" height="25" rx="2.2" fill="#FFFFFF" />
            <Path d="M20 30 L32 21 L39 24 L50 15" stroke="#FEF08A" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <Circle cx="50" cy="15" r="3" fill="#FEF08A" />
          </G>
        ) : null}

        {name === 'bank' ? (
          <G>
            <G opacity="0.42" transform="translate(0, 2.5)">
              <Polygon points="36,15 53,25 19,25" fill={pal.base} />
              <Rect x="18" y="43" width="36" height="4.8" rx="2" fill={pal.base} />
            </G>
            <Polygon points="36,14 53,24 19,24" fill="#FFFFFF" />
            <Rect x="22" y="27" width="4.6" height="14.5" rx="1.5" fill="#E0E7FF" />
            <Rect x="30" y="27" width="4.6" height="14.5" rx="1.5" fill="#FFFFFF" />
            <Rect x="38" y="27" width="4.6" height="14.5" rx="1.5" fill="#FFFFFF" />
            <Rect x="46" y="27" width="4.6" height="14.5" rx="1.5" fill="#E0E7FF" />
            <Rect x="18" y="43" width="36" height="4.8" rx="2.2" fill="#FFFFFF" />
          </G>
        ) : null}

        {name === 'qr' ? (
          <G>
            <G opacity="0.38" transform="translate(0, 2.5)">
              <Rect x="20" y="17" width="12.5" height="12.5" rx="3" stroke={pal.base} strokeWidth="3.2" fill="none" />
              <Rect x="39" y="17" width="12.5" height="12.5" rx="3" stroke={pal.base} strokeWidth="3.2" fill="none" />
              <Rect x="20" y="36" width="12.5" height="12.5" rx="3" stroke={pal.base} strokeWidth="3.2" fill="none" />
            </G>
            <Rect x="20" y="16" width="12.5" height="12.5" rx="3" stroke="#FFFFFF" strokeWidth="3.2" fill="none" />
            <Rect x="24" y="20" width="4.5" height="4.5" rx="1.2" fill="#FFFFFF" />
            <Rect x="39" y="16" width="12.5" height="12.5" rx="3" stroke="#FFFFFF" strokeWidth="3.2" fill="none" />
            <Rect x="43" y="20" width="4.5" height="4.5" rx="1.2" fill="#FFFFFF" />
            <Rect x="20" y="35" width="12.5" height="12.5" rx="3" stroke="#FFFFFF" strokeWidth="3.2" fill="none" />
            <Rect x="24" y="39" width="4.5" height="4.5" rx="1.2" fill="#FFFFFF" />
            <Rect x="39" y="35" width="5.5" height="5.5" rx="1.5" fill="#FCE7F3" />
            <Rect x="46" y="42" width="5.5" height="5.5" rx="1.5" fill="#FFFFFF" />
            <Rect x="39" y="42" width="5.5" height="5.5" rx="1.5" fill="#FFFFFF" />
          </G>
        ) : null}

        {name === 'ai' ? (
          <G>
            <Path d="M34 15 L38.5 27.5 L51 32 L38.5 36.5 L34 49 L29.5 36.5 L17 32 L29.5 27.5 Z" fill={pal.base} opacity="0.42" transform="translate(0, 2.5)" />
            <Path d="M34 14 L38.5 26.5 L51 31 L38.5 35.5 L34 48 L29.5 35.5 L17 31 L29.5 26.5 Z" fill="#FFFFFF" />
            <Path d="M50 37 L52 42 L57 44 L52 46 L50 51 L48 46 L43 44 L48 42 Z" fill="#FEF3C7" />
          </G>
        ) : null}

        {name === 'wallets' ? (
          <G>
            <Rect x="19" y="21" width="34" height="25" rx="6" fill={pal.base} opacity="0.42" transform="translate(0, 2.5)" />
            <Rect x="19" y="20" width="34" height="25" rx="6" fill="#FFFFFF" />
            <Rect x="19" y="20" width="34" height="7.5" rx="3.5" fill="#CCFBF1" />
            <Rect x="39" y="29" width="15" height="9.5" rx="4.5" fill="#0F766E" />
            <Circle cx="44" cy="33.7" r="2.3" fill="#5EEAD4" />
            <Line x1="24" y1="39.5" x2="33" y2="39.5" stroke="#5EEAD4" strokeWidth="2.8" strokeLinecap="round" />
          </G>
        ) : null}

        {name === 'gold' ? (
          <G>
            <G opacity="0.42" transform="translate(0, 2.5)">
              <Polygon points="27,20 45,20 49,30 23,30" fill={pal.base} />
              <Polygon points="17,34 34,34 36,45 15,45" fill={pal.base} />
              <Polygon points="38,34 55,34 57,45 36,45" fill={pal.base} />
            </G>
            {/* Top 24K gold ingot */}
            <Polygon points="27,19 45,19 49,29 23,29" fill="#FEF9C3" />
            <Polygon points="23,29 49,29 47,32 25,32" fill="#D97706" />
            {/* Bottom 24K gold ingots */}
            <Polygon points="17,34 34,34 36,44 15,44" fill="#FDE047" />
            <Polygon points="15,44 36,44 35,47 16,47" fill="#B45309" />
            <Polygon points="38,34 55,34 57,44 36,44" fill="#FEF08A" />
            <Polygon points="36,44 57,44 56,47 37,47" fill="#B45309" />
            <Path d="M30 22.5 L42 22.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" opacity="0.9" />
          </G>
        ) : null}
      </G>

      {/* Crisp 3D top-edge glass bevel border */}
      <Rect
        x="7.75"
        y="4.75"
        width="56.5"
        height="54.5"
        rx="17.25"
        stroke="#FFFFFF"
        strokeOpacity="0.34"
        strokeWidth="1.5"
        fill="none"
      />
    </Svg>
  );
}

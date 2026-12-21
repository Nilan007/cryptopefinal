import React from 'react';
import Svg, { Circle, ClipPath, Defs, G, Line, Path, Polygon, Rect } from 'react-native-svg';

export type Icon2DName = 'send' | 'exchange' | 'invest' | 'bank' | 'qr' | 'ai' | 'wallets' | 'gold';

/**
 * 2D Flat-Design Circular Medallion Icons with diagonal long-shadow,
 * tailored to CryptoPe's dark obsidian-violet luxury palette.
 */
export function Icon2D({ name, size = 44 }: { name: Icon2DName; size?: number }) {
  const clipId = `clip-${name}-${size}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <ClipPath id={clipId}>
          <Circle cx="32" cy="32" r="30" />
        </ClipPath>
      </Defs>

      {name === 'send' ? (
        <G clipPath={`url(#${clipId})`}>
          <Circle cx="32" cy="32" r="30" fill="#7C3AED" />
          {/* Diagonal 2D flat long shadow */}
          <Polygon points="48,18 64,34 48,64 26,64 16,32" fill="#5B21B6" opacity="0.65" />
          {/* Paper plane */}
          <Polygon points="15,31 47,17 37,48 29,37" fill="#FFFFFF" />
          <Polygon points="29,37 47,17 33,42" fill="#DDD6FE" />
          <Polygon points="29,37 33,42 29,47" fill="#C4B5FD" />
        </G>
      ) : null}

      {name === 'exchange' ? (
        <G clipPath={`url(#${clipId})`}>
          <Circle cx="32" cy="32" r="30" fill="#0EA5E9" />
          <Polygon points="44,18 64,38 50,64 26,64 18,44" fill="#0369A1" opacity="0.6" />
          {/* Top right arrow */}
          <Path d="M18 25 H42 L36 19" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Path d="M42 25 L36 31" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          {/* Bottom left arrow */}
          <Path d="M46 39 H22 L28 33" stroke="#E0F2FE" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Path d="M22 39 L28 45" stroke="#E0F2FE" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </G>
      ) : null}

      {name === 'invest' ? (
        <G clipPath={`url(#${clipId})`}>
          <Circle cx="32" cy="32" r="30" fill="#10B981" />
          <Polygon points="47,19 64,36 52,64 22,64 16,45" fill="#047857" opacity="0.65" />
          {/* Bar chart + rising line */}
          <Rect x="17" y="36" width="6" height="11" rx="2" fill="#D1FAE5" />
          <Rect x="27" y="30" width="6" height="17" rx="2" fill="#FFFFFF" />
          <Rect x="37" y="23" width="6" height="24" rx="2" fill="#FFFFFF" />
          <Path d="M17 31 L29 22 L36 25 L47 16" stroke="#FEF08A" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Circle cx="47" cy="16" r="2.8" fill="#FEF08A" />
        </G>
      ) : null}

      {name === 'bank' ? (
        <G clipPath={`url(#${clipId})`}>
          <Circle cx="32" cy="32" r="30" fill="#4F46E5" />
          <Polygon points="32,14 64,46 52,64 22,64 15,46" fill="#3730A3" opacity="0.65" />
          <Polygon points="32,14 49,24 15,24" fill="#FFFFFF" />
          <Rect x="18" y="27" width="4.5" height="15" rx="1.2" fill="#E0E7FF" />
          <Rect x="26" y="27" width="4.5" height="15" rx="1.2" fill="#FFFFFF" />
          <Rect x="34" y="27" width="4.5" height="15" rx="1.2" fill="#FFFFFF" />
          <Rect x="42" y="27" width="4.5" height="15" rx="1.2" fill="#E0E7FF" />
          <Rect x="14" y="43" width="36" height="4.5" rx="2" fill="#FFFFFF" />
        </G>
      ) : null}

      {name === 'qr' ? (
        <G clipPath={`url(#${clipId})`}>
          <Circle cx="32" cy="32" r="30" fill="#EC4899" />
          <Polygon points="47,17 64,34 50,64 24,64 17,47" fill="#9D174D" opacity="0.62" />
          <Rect x="17" y="17" width="12" height="12" rx="2.5" stroke="#FFFFFF" strokeWidth="3.2" fill="none" />
          <Rect x="21" y="21" width="4" height="4" rx="1" fill="#FFFFFF" />
          <Rect x="35" y="17" width="12" height="12" rx="2.5" stroke="#FFFFFF" strokeWidth="3.2" fill="none" />
          <Rect x="39" y="21" width="4" height="4" rx="1" fill="#FFFFFF" />
          <Rect x="17" y="35" width="12" height="12" rx="2.5" stroke="#FFFFFF" strokeWidth="3.2" fill="none" />
          <Rect x="21" y="39" width="4" height="4" rx="1" fill="#FFFFFF" />
          <Rect x="35" y="35" width="5" height="5" rx="1" fill="#FCE7F3" />
          <Rect x="42" y="42" width="5" height="5" rx="1" fill="#FFFFFF" />
          <Rect x="35" y="42" width="5" height="5" rx="1" fill="#FFFFFF" />
        </G>
      ) : null}

      {name === 'ai' ? (
        <G clipPath={`url(#${clipId})`}>
          <Circle cx="32" cy="32" r="30" fill="#F59E0B" />
          <Polygon points="44,17 64,37 50,64 24,64 19,44" fill="#B45309" opacity="0.62" />
          {/* 4-point AI star + small sparkle */}
          <Path d="M30 14 L34 26 L46 30 L34 34 L30 46 L26 34 L14 30 L26 26 Z" fill="#FFFFFF" />
          <Path d="M46 36 L48 41 L53 43 L48 45 L46 50 L44 45 L39 43 L44 41 Z" fill="#FEF3C7" />
        </G>
      ) : null}

      {name === 'wallets' ? (
        <G clipPath={`url(#${clipId})`}>
          <Circle cx="32" cy="32" r="30" fill="#14B8A6" />
          <Polygon points="47,20 64,37 52,64 24,64 16,45" fill="#0F766E" opacity="0.65" />
          <Rect x="16" y="20" width="32" height="25" rx="5" fill="#FFFFFF" />
          <Rect x="16" y="20" width="32" height="7" rx="3" fill="#CCFBF1" />
          <Rect x="35" y="29" width="14" height="9" rx="4" fill="#0F766E" />
          <Circle cx="40" cy="33.5" r="2.2" fill="#5EEAD4" />
          <Line x1="21" y1="39" x2="29" y2="39" stroke="#99F6E4" strokeWidth="2.5" strokeLinecap="round" />
        </G>
      ) : null}

      {name === 'gold' ? (
        <G clipPath={`url(#${clipId})`}>
          <Circle cx="32" cy="32" r="30" fill="#D97706" />
          <Polygon points="48,22 64,38 52,64 22,64 14,44" fill="#92400E" opacity="0.65" />
          {/* Top gold bar */}
          <Polygon points="24,20 40,20 44,29 20,29" fill="#FEF08A" />
          <Polygon points="20,29 44,29 42,32 22,32" fill="#F59E0B" />
          {/* Bottom left & right gold bars */}
          <Polygon points="15,34 30,34 32,44 13,44" fill="#FDE047" />
          <Polygon points="34,34 49,34 51,44 32,44" fill="#FEF08A" />
          <Path d="M27 23 L37 23" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
        </G>
      ) : null}
    </Svg>
  );
}

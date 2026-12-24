import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CpLogo } from '../components/ui';
import { CACHED_USER_NAME_KEY, useAuth } from '../lib/auth';
import { getSoundEffectsEnabled } from '../lib/sound';

const SPLASH_AUDIO = require('../../assets/audio/splash_signature.m4a');
const AUDIO_HIT_OFFSET_MS = 1200; // Main hit lands at exactly 1.20s inside splash_signature.m4a
const LETTER_ANIM_MS = 280;

/**
 * Splits a full name into 1 line (auto-fitted 26px -> 15px) or wraps cleanly
 * at a space onto 2 centered lines if it still exceeds available width. Never truncates with "...".
 */
function layoutFullName(rawName: string, maxWidth: number): { lines: string[]; fontSize: number } {
  const clean = rawName.trim().replace(/\s+/g, ' ');
  if (!clean) return { lines: [], fontSize: 22 };
  const safeW = Math.max(220, maxWidth - 48);

  // Try single line from 26px down to 15px
  for (let fs = 26; fs >= 15; fs--) {
    const estWidth = clean.length * (fs * 0.62);
    if (estWidth <= safeW) {
      return { lines: [clean], fontSize: fs };
    }
  }

  // Still wider than 1 line at 15px -> wrap at the space nearest the midpoint onto 2 centered lines
  const mid = Math.floor(clean.length / 2);
  let splitIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === ' ') {
      const dist = Math.abs(i - mid);
      if (dist < bestDist) {
        bestDist = dist;
        splitIdx = i;
      }
    }
  }
  if (splitIdx > 0) {
    const line1 = clean.slice(0, splitIdx).trim();
    const line2 = clean.slice(splitIdx + 1).trim();
    const longest = Math.max(line1.length, line2.length);
    let fs = 22;
    while (fs > 15 && longest * (fs * 0.62) > safeW) fs--;
    return { lines: [line1, line2], fontSize: fs };
  }

  return { lines: [clean], fontSize: 15 };
}

/** Single letter with 3D flag-wave settle (rotateY + translateY + opacity) */
function FlagLetter({
  char,
  progress,
  style,
}: {
  char: string;
  progress: Animated.Value;
  style: any;
}) {
  const rotateY = progress.interpolate({
    inputRange: [0, 0.6, 1],
    outputRange: ['-68deg', '10deg', '0deg'],
  });
  const translateY = progress.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [10, -2, 0],
  });
  return (
    <Animated.Text
      style={[
        style,
        {
          opacity: progress,
          transform: [{ perspective: 500 }, { rotateY }, { translateY }],
        },
      ]}
    >
      {char}
    </Animated.Text>
  );
}

export default function BrandedSplash() {
  const { loading, loggedIn, profile } = useAuth();
  const { width: screenW } = useWindowDimensions();

  const [reduceMotion, setReduceMotion] = useState(false);
  const [arrowVisible, setArrowVisible] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [cachedName, setCachedName] = useState<string | null>(null);
  const [nameHydrated, setNameHydrated] = useState(false);

  // Immediately hydrate that specific user's cached full name (<5ms) so Splash always shows THEIR name
  useEffect(() => {
    AsyncStorage.getItem(CACHED_USER_NAME_KEY)
      .then((n) => {
        if (n?.trim()) setCachedName(n.trim());
      })
      .catch(() => undefined)
      .finally(() => setNameHydrated(true));
  }, []);

  const loadingRef = useRef(loading);
  const loggedInRef = useRef(loggedIn);
  const profileRef = useRef(profile);
  const navigatedRef = useRef(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  loadingRef.current = loading;
  loggedInRef.current = loggedIn;
  profileRef.current = profile;

  const brandLetters = useMemo(() => 'CryptoPe'.split(''), []);
  const welcomeLetters = useMemo(() => 'WELCOME BACK'.split(''), []);

  // Unique per-user full name (from live profile or <5ms AsyncStorage cache for that logged-in user)
  const displayName = useMemo(() => {
    const live = profile?.name?.trim();
    if (live) return live;
    if (cachedName) return cachedName;
    return '';
  }, [profile?.name, cachedName]);

  const nameLayout = useMemo(() => layoutFullName(displayName, screenW), [displayName, screenW]);
  const flatNameChars = useMemo(
    () => nameLayout.lines.flatMap((line, lineIdx) => line.split('').map((ch, idx) => ({ ch, lineIdx, idx }))),
    [nameLayout.lines],
  );

  // Animated values
  const rootOpacity = useRef(new Animated.Value(1)).current;
  const logoScale = useRef(new Animated.Value(0.82)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const arrowOpacity = useRef(new Animated.Value(0)).current;
  const arrowSlideX = useRef(new Animated.Value(-28)).current;
  const arrowNudgeX = useRef(new Animated.Value(0)).current;

  const brandAnims = useRef(brandLetters.map(() => new Animated.Value(0))).current;
  const welcomeAnims = useRef(welcomeLetters.map(() => new Animated.Value(0))).current;
  const nameAnims = useMemo(() => flatNameChars.map(() => new Animated.Value(0)), [flatNameChars]);

  const clearTimers = () => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current = [];
  };

  const goNext = useCallback(() => {
    if (navigatedRef.current) return;
    navigatedRef.current = true;
    setExiting(true);
    clearTimers();

    const dest = !loggedInRef.current
      ? '/login'
      : !profileRef.current?.onboardingCompleted
        ? '/onboarding'
        : !profileRef.current?.hasPin
          ? '/mpin-lock?mode=setup'
          : '/mpin-lock';

    // Layer 7: 300ms smooth cross-fade into destination
    Animated.timing(rootOpacity, {
      toValue: 0,
      duration: 300,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      router.replace(dest as any);
    });
  }, [rootOpacity]);

  useEffect(() => {
    if (!nameHydrated) return;
    let player: ReturnType<typeof createAudioPlayer> | null = null;
    let cancelled = false;
    let nudgeLoop: Animated.CompositeAnimation | null = null;

    (async () => {
      const [rm, soundOn] = await Promise.all([
        AccessibilityInfo.isReduceMotionEnabled().catch(() => false),
        getSoundEffectsEnabled(),
      ]);
      if (cancelled) return;
      setReduceMotion(rm);

      // Preload ONE signature audio asset before animation starts (respects silent mode & ducks music)
      if (soundOn) {
        try {
          await setAudioModeAsync({
            playsInSilentMode: false,
            interruptionMode: 'duckOthers',
            shouldPlayInBackground: false,
          });
          player = createAudioPlayer(SPLASH_AUDIO);
        } catch {
          player = null;
        }
      }
      if (cancelled) {
        player?.remove();
        return;
      }

      const playSoundOnce = () => {
        try {
          if (player && !cancelled) {
            player.seekTo(0);
            player.play();
          }
        } catch {
          /* ignore */
        }
      };

      const startArrowNudge = () => {
        nudgeLoop = Animated.loop(
          Animated.sequence([
            Animated.timing(arrowNudgeX, {
              toValue: 6,
              duration: 600,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(arrowNudgeX, {
              toValue: 0,
              duration: 600,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ]),
        );
        nudgeLoop.start();
      };

      // Reduced motion: immediately show final frame and play the signature sound once
      if (rm) {
        logoOpacity.setValue(1);
        logoScale.setValue(1);
        taglineOpacity.setValue(1);
        brandAnims.forEach((v) => v.setValue(1));
        welcomeAnims.forEach((v) => v.setValue(1));
        nameAnims.forEach((v) => v.setValue(1));
        arrowOpacity.setValue(1);
        arrowSlideX.setValue(0);
        setArrowVisible(true);
        playSoundOnce();
        timersRef.current.push(setTimeout(() => goNext(), 1400));
        return;
      }

      // === Exact Timeline Computation ===
      // Layers 1-5: Logo + Brand ("CryptoPe") + Tagline
      const brandStartMs = 140;
      const brandStepMs = 55;
      const taglineStartMs = brandStartMs + brandLetters.length * brandStepMs + 140;

      // Layer 6a: "WELCOME BACK" starts 150ms after tagline appears, 50ms per letter
      const welcomeStartMs = taglineStartMs + 150;
      const welcomeStepMs = 50;
      const welcomeEndMs = welcomeStartMs + welcomeLetters.length * welcomeStepMs;

      // Layer 6b: User's Full Name right after "WELCOME BACK"
      // Letter delay = clamp(900 / letters, 45, 85) ms
      const nonSpaceCount = Math.max(1, flatNameChars.filter((c) => c.ch !== ' ').length);
      const nameStepMs = Math.max(45, Math.min(85, Math.round(900 / nonSpaceCount)));
      const nameStartMs = welcomeEndMs + 110;
      const lastLetterStartMs = nameStartMs + Math.max(0, flatNameChars.length - 1) * nameStepMs;
      const lastLetterSettleMs = lastLetterStartMs + LETTER_ANIM_MS;

      // Layer 6c: Arrow slides in with bounce 250ms after name settles
      const arrowStartMs = lastLetterSettleMs + 250;

      // Sound Sync: starts 1.20s BEFORE the last letter of the user's name settles
      const soundStartMs = Math.max(0, lastLetterSettleMs - AUDIO_HIT_OFFSET_MS);

      // 1. Trigger Signature Sound synced to land hit on exact last-letter settle
      timersRef.current.push(setTimeout(() => playSoundOnce(), soundStartMs));

      // 2. Single light haptic tap EXACTLY on the hit (last letter settle)
      timersRef.current.push(
        setTimeout(() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        }, lastLetterSettleMs),
      );

      // 3. Logo entrance
      Animated.parallel([
        Animated.timing(logoOpacity, { toValue: 1, duration: 420, useNativeDriver: true }),
        Animated.spring(logoScale, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }),
      ]).start();

      // 4. Brand "CryptoPe" letter-by-letter 3D flag wave
      brandAnims.forEach((val, idx) => {
        timersRef.current.push(
          setTimeout(() => {
            Animated.timing(val, {
              toValue: 1,
              duration: LETTER_ANIM_MS,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }).start();
          }, brandStartMs + idx * brandStepMs),
        );
      });

      // 5. Tagline fade-in
      timersRef.current.push(
        setTimeout(() => {
          Animated.timing(taglineOpacity, { toValue: 1, duration: 300, useNativeDriver: true }).start();
        }, taglineStartMs),
      );

      // 6a. "WELCOME BACK" letter-by-letter 3D flag wave (50ms between letters)
      welcomeAnims.forEach((val, idx) => {
        timersRef.current.push(
          setTimeout(() => {
            Animated.timing(val, {
              toValue: 1,
              duration: LETTER_ANIM_MS,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }).start();
          }, welcomeStartMs + idx * welcomeStepMs),
        );
      });

      // 6b. Full Name letter-by-letter 3D flag wave
      nameAnims.forEach((val, idx) => {
        timersRef.current.push(
          setTimeout(() => {
            Animated.timing(val, {
              toValue: 1,
              duration: LETTER_ANIM_MS,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }).start();
          }, nameStartMs + idx * nameStepMs),
        );
      });

      // 6c. Arrow slides in from left with bounce 250ms after name settles, then nudges 6px on 1.2s loop
      timersRef.current.push(
        setTimeout(() => {
          setArrowVisible(true);
          Animated.parallel([
            Animated.timing(arrowOpacity, { toValue: 1, duration: 240, useNativeDriver: true }),
            Animated.spring(arrowSlideX, { toValue: 0, friction: 5, tension: 75, useNativeDriver: true }),
          ]).start(() => startArrowNudge());
        }, arrowStartMs),
      );

      // Layer 7: Go to Home 800ms after arrow appears (if still loading, wait up to 2s extra max)
      timersRef.current.push(
        setTimeout(() => {
          if (!loadingRef.current) {
            goNext();
            return;
          }
          const startedWait = Date.now();
          const poll = () => {
            if (cancelled || navigatedRef.current) return;
            if (!loadingRef.current || Date.now() - startedWait >= 2000) {
              goNext();
            } else {
              timersRef.current.push(setTimeout(poll, 120));
            }
          };
          poll();
        }, arrowStartMs + 800),
      );
    })();

    return () => {
      cancelled = true;
      clearTimers();
      nudgeLoop?.stop();
      try {
        player?.remove();
      } catch {
        /* ignore */
      }
    };
  }, [
    arrowNudgeX,
    arrowOpacity,
    arrowSlideX,
    brandAnims,
    brandLetters.length,
    flatNameChars,
    goNext,
    logoOpacity,
    logoScale,
    nameAnims,
    nameHydrated,
    taglineOpacity,
    welcomeAnims,
    welcomeLetters.length,
  ]);

  let flatCursor = 0;

  return (
    <Pressable
      onPress={goNext}
      disabled={exiting}
      accessibilityRole="button"
      accessibilityLabel="Continue to home"
      style={{ flex: 1, backgroundColor: '#0B061C' }}
    >
      <Animated.View style={[s.root, { opacity: rootOpacity }]}>
        {/* Deep Royal Purple Ambient Radial Aura */}
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
            <Defs>
              <RadialGradient id="splashAura" cx="50%" cy="38%" rx="72%" ry="46%">
                <Stop offset="0%" stopColor="#6D28D9" stopOpacity="0.48" />
                <Stop offset="48%" stopColor="#3B0764" stopOpacity="0.22" />
                <Stop offset="100%" stopColor="#0B061C" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="400" height="860" fill="#0B061C" />
            <Rect x="0" y="0" width="400" height="860" fill="url(#splashAura)" />
          </Svg>
        </View>

        {/* Center Brand Hero (Logo + CryptoPe 3D Flag Wave + Tagline) */}
        <View style={s.centerHero}>
          <Animated.View style={[s.logoHalo, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}>
            <CpLogo size={84} />
          </Animated.View>

          <View style={s.flagRow}>
            {brandLetters.map((ch, idx) => (
              <FlagLetter
                key={`b-${idx}`}
                char={ch}
                progress={brandAnims[idx]}
                style={s.brandLetter}
              />
            ))}
          </View>

          <Animated.Text style={[s.tagline, { opacity: taglineOpacity }]}>
            SELF-CUSTODY CRYPTO UPI
          </Animated.Text>
        </View>

        {/* Layer 6: Floating Welcome Text — NO card, NO avatar, NO box, centered 78px above bottom */}
        {displayName ? (
          <View style={s.welcomeWrap}>
            {/* 6a) "WELCOME BACK": 13px, letter-spacing 5px, lavender #A78BFA */}
            <View style={s.flagRow}>
              {welcomeLetters.map((ch, idx) => (
                <FlagLetter
                  key={`w-${idx}`}
                  char={ch}
                  progress={welcomeAnims[idx]}
                  style={s.welcomeLetter}
                />
              ))}
            </View>

            {/* 6b) User's FULL NAME: white, bold, 8px below, auto-fit 26px->15px or 2 centered lines, never "..." */}
            <View style={{ marginTop: 8, alignItems: 'center' }}>
              {nameLayout.lines.map((line, lIdx) => {
                const chars = line.split('');
                return (
                  <View key={`nl-${lIdx}`} style={s.flagRow}>
                    {chars.map((ch, cIdx) => {
                      const anim = nameAnims[flatCursor++] ?? new Animated.Value(1);
                      return (
                        <FlagLetter
                          key={`n-${lIdx}-${cIdx}`}
                          char={ch}
                          progress={anim}
                          style={[
                            s.nameLetter,
                            {
                              fontSize: nameLayout.fontSize,
                              lineHeight: Math.round(nameLayout.fontSize * 1.24),
                            },
                          ]}
                        />
                      );
                    })}
                  </View>
                );
              })}
            </View>

            {/* 6c) ARROW: 44px circle, thin lavender border, right-arrow icon, 18px below name */}
            <Animated.View
              style={{
                marginTop: 18,
                opacity: arrowOpacity,
                transform: [{ translateX: reduceMotion ? 0 : Animated.add(arrowSlideX, arrowNudgeX) }],
              }}
            >
              <Pressable
                onPress={goNext}
                accessibilityRole="button"
                accessibilityLabel="Continue to home"
                hitSlop={14}
                style={({ pressed }) => [s.arrowCircle, pressed && { opacity: 0.75, transform: [{ scale: 0.94 }] }]}
              >
                <Ionicons name="arrow-forward" size={20} color="#E9D5FF" />
              </Pressable>
            </Animated.View>
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B061C' },
  centerHero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 150,
  },
  logoHalo: {
    padding: 10,
    borderRadius: 30,
    backgroundColor: 'rgba(139, 92, 246, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.34)',
    shadowColor: '#8B5CF6',
    shadowOpacity: 0.55,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
    marginBottom: 20,
  },
  flagRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLetter: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  tagline: {
    color: 'rgba(196, 181, 253, 0.78)',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 3.4,
    marginTop: 8,
  },
  welcomeWrap: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 78,
    alignItems: 'center',
  },
  welcomeLetter: {
    color: '#A78BFA',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 5,
  },
  nameLetter: {
    color: '#FFFFFF',
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  arrowCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.2,
    borderColor: 'rgba(167, 139, 250, 0.65)',
    backgroundColor: 'rgba(167, 139, 250, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

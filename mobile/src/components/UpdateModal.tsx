import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { Button, C, CpLogo } from './ui';
import { API_URL } from '../lib/api';

interface VersionInfo {
  latestVersion: string;
  minVersion: string;
  releaseNotes: string;
  downloadUrl: string;
  publishedAt: string;
}

/** Returns > 0 if a > b, 0 if equal, < 0 if a < b */
function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function UpdateModal() {
  const currentVersion = Constants.expoConfig?.version ?? '1.0.0';
  const [updateInfo, setUpdateInfo] = useState<VersionInfo | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);

  const checkForUpdate = useCallback(async () => {
    if (Platform.OS === 'web') return;
    try {
      const res = await fetch(`${API_URL}/v1/app/version`);
      if (!res.ok) return;
      const data = (await res.json()) as VersionInfo;
      if (data.latestVersion && compareSemver(data.latestVersion, currentVersion) > 0) {
        setUpdateInfo(data);
      } else {
        setUpdateInfo(null);
      }
    } catch {
      /* ignore transient network errors */
    }
  }, [currentVersion]);

  useEffect(() => {
    checkForUpdate();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkForUpdate();
    });
    return () => sub.remove();
  }, [checkForUpdate]);

  if (!updateInfo) return null;

  const forceUpdate = compareSemver(updateInfo.minVersion || '1.0.0', currentVersion) > 0;
  const visible = forceUpdate || dismissedVersion !== updateInfo.latestVersion;

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!forceUpdate) setDismissedVersion(updateInfo.latestVersion);
      }}
    >
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.badgeRow}>
            <CpLogo size={40} />
            <View style={{ marginLeft: 12, flex: 1 }}>
              <Text style={s.tag}>NEW UPDATE AVAILABLE</Text>
              <Text style={s.title}>CryptoPe v{updateInfo.latestVersion}</Text>
            </View>
            <View style={s.iconCircle}>
              <Ionicons name="cloud-download-outline" size={20} color="#C4B5FD" />
            </View>
          </View>

          <Text style={s.currentText}>
            Installed: v{currentVersion}  →  Latest: v{updateInfo.latestVersion}
          </Text>

          <View style={s.notesBox}>
            <Text style={s.notesLabel}>What’s New</Text>
            <Text style={s.notesText}>{updateInfo.releaseNotes}</Text>
          </View>

          <Button
            title="Update Now"
            onPress={() => {
              if (updateInfo.downloadUrl) Linking.openURL(updateInfo.downloadUrl).catch(() => undefined);
            }}
          />

          {!forceUpdate ? (
            <Pressable
              onPress={() => setDismissedVersion(updateInfo.latestVersion)}
              style={s.laterBtn}
            >
              <Text style={s.laterText}>Remind me later</Text>
            </Pressable>
          ) : (
            <Text style={s.forceText}>This update is required to continue using CryptoPe safely.</Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 3, 10, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  sheet: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#130E26',
    borderRadius: 26,
    padding: 22,
    borderWidth: 1.2,
    borderColor: 'rgba(167, 139, 250, 0.42)',
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center' },
  tag: { color: '#A78BFA', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', marginTop: 2 },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(139, 92, 246, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentText: { color: C.muted, fontSize: 12, fontWeight: '600', marginTop: 12 },
  notesBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.2)',
  },
  notesLabel: { color: '#E9D5FF', fontSize: 12, fontWeight: '800', marginBottom: 4 },
  notesText: { color: '#C4B5FD', fontSize: 13, lineHeight: 19 },
  laterBtn: { alignItems: 'center', paddingTop: 14, paddingBottom: 4 },
  laterText: { color: C.muted, fontSize: 13, fontWeight: '700' },
  forceText: { color: '#FDE68A', fontSize: 11, textAlign: 'center', marginTop: 12, fontWeight: '600' },
});

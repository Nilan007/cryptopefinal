import { config } from '../config';
import { redis } from '../lib/redis';

const CACHE_KEY = 'app:version:latest:v2';

// Always-available fallback matching the latest published APK release
const BUILTIN_LATEST_VERSION = '1.0.25';
const BUILTIN_RELEASE_NOTES =
  '• Full High-White · Vibrant Orange · Deep Navy Light Theme across all screens\n• Branded animated Splash with 3D flag welcome & synced signature sound\n• 4 Crypto Wallets + 4-Network Receive Setup (BNB, BTC, TRON, SOL)\n• XAUt Investment with live Tether Gold pricing & daily APY up to 8.99%';

export interface AppVersionInfo {
  latestVersion: string;
  minVersion: string;
  releaseNotes: string;
  downloadUrl: string;
  publishedAt: string;
  source: 'github' | 'env';
}

function cleanVersion(tag: string): string {
  return tag.trim().replace(/^v/i, '').split('-')[0] || BUILTIN_LATEST_VERSION;
}

/**
 * Checks the latest GitHub Release of `GITHUB_REPO` (cached 2 minutes in Redis).
 * Uses GitHub's zero-rate-limit web redirect as primary fallback when api.github.com
 * hits shared cloud IP rate limits, and never caches empty/stale 1.0.0 fallbacks.
 */
export async function getLatestAppVersion(): Promise<AppVersionInfo> {
  const cached = await redis.get(CACHE_KEY).catch(() => null);
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as AppVersionInfo;
      if (parsed.downloadUrl?.toLowerCase().endsWith('.apk')) return parsed;
    } catch {
      /* ignore corrupt cache */
    }
  }

  const repo = config.GITHUB_REPO || 'Nilan007/cryptopefinal';
  const safeEnvApk = config.APP_APK_URL?.toLowerCase().endsWith('.apk')
    ? config.APP_APK_URL
    : `https://github.com/${repo}/releases/download/v${BUILTIN_LATEST_VERSION}/CryptoPe-release.apk`;

  const envLatest = cleanVersion(config.APP_LATEST_VERSION);
  const effectiveFallbackVersion = envLatest !== '1.0.0' ? envLatest : BUILTIN_LATEST_VERSION;

  const fallback: AppVersionInfo = {
    latestVersion: effectiveFallbackVersion,
    minVersion: cleanVersion(config.APP_MIN_VERSION),
    releaseNotes: config.APP_RELEASE_NOTES && envLatest !== '1.0.0' ? config.APP_RELEASE_NOTES : BUILTIN_RELEASE_NOTES,
    downloadUrl: safeEnvApk,
    publishedAt: new Date().toISOString(),
    source: 'env',
  };

  // 1. Try GitHub API first (returns release notes + exact asset URL)
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'CryptoPe-Backend',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        tag_name?: string;
        body?: string;
        published_at?: string;
        assets?: { name: string; browser_download_url: string }[];
      };
      const apkAsset = data.assets?.find((a) => a.name.toLowerCase().endsWith('.apk'));
      if (apkAsset?.browser_download_url) {
        const info: AppVersionInfo = {
          latestVersion: cleanVersion(data.tag_name ?? effectiveFallbackVersion),
          minVersion: cleanVersion(config.APP_MIN_VERSION),
          releaseNotes: (data.body?.trim() || BUILTIN_RELEASE_NOTES).slice(0, 600),
          downloadUrl: apkAsset.browser_download_url,
          publishedAt: data.published_at || new Date().toISOString(),
          source: 'github',
        };
        await redis.set(CACHE_KEY, JSON.stringify(info), 'EX', 120).catch(() => undefined);
        return info;
      }
    }
  } catch {
    /* fall through to zero-rate-limit redirect */
  }

  // 2. Zero-rate-limit fallback: GitHub /releases/latest HTTP 302 Location header -> /releases/tag/vX.Y.Z
  try {
    const redir = await fetch(`https://github.com/${repo}/releases/latest`, {
      method: 'HEAD',
      redirect: 'manual',
      headers: { 'User-Agent': 'CryptoPe-Backend' },
      signal: AbortSignal.timeout(4500),
    });
    const loc = redir.headers.get('location') || '';
    const m = loc.match(/\/releases\/tag\/(v?[\d.]+)$/i);
    if (m?.[1]) {
      const tag = m[1];
      const info: AppVersionInfo = {
        latestVersion: cleanVersion(tag),
        minVersion: cleanVersion(config.APP_MIN_VERSION),
        releaseNotes: BUILTIN_RELEASE_NOTES,
        downloadUrl: `https://github.com/${repo}/releases/download/${tag}/CryptoPe-release.apk`,
        publishedAt: new Date().toISOString(),
        source: 'github',
      };
      await redis.set(CACHE_KEY, JSON.stringify(info), 'EX', 120).catch(() => undefined);
      return info;
    }
  } catch {
    /* fall through to built-in fallback */
  }

  return fallback;
}

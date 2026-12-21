import { config } from '../config';
import { redis } from '../lib/redis';

const CACHE_KEY = 'app:version:latest';

export interface AppVersionInfo {
  latestVersion: string;
  minVersion: string;
  releaseNotes: string;
  downloadUrl: string;
  publishedAt: string;
  source: 'github' | 'env';
}

function cleanVersion(tag: string): string {
  return tag.trim().replace(/^v/i, '').split('-')[0] || '1.0.0';
}

/**
 * Checks the latest GitHub Release of `GITHUB_REPO` (cached 5 minutes in Redis)
 * so every new GitHub Release automatically prompts all CryptoPe users to update in-app.
 */
export async function getLatestAppVersion(): Promise<AppVersionInfo> {
  const cached = await redis.get(CACHE_KEY).catch(() => null);
  if (cached) {
    try {
      return JSON.parse(cached) as AppVersionInfo;
    } catch {
      /* ignore corrupt cache */
    }
  }

  const safeEnvApk = config.APP_APK_URL?.toLowerCase().endsWith('.apk') ? config.APP_APK_URL : '';
  const fallback: AppVersionInfo = {
    latestVersion: cleanVersion(config.APP_LATEST_VERSION),
    minVersion: cleanVersion(config.APP_MIN_VERSION),
    releaseNotes: config.APP_RELEASE_NOTES,
    downloadUrl: safeEnvApk,
    publishedAt: new Date().toISOString(),
    source: 'env',
  };

  if (!config.GITHUB_REPO) return fallback;

  try {
    const res = await fetch(`https://api.github.com/repos/${config.GITHUB_REPO}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'CryptoPe-Backend',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) {
      await redis.set(CACHE_KEY, JSON.stringify(fallback), 'EX', 180).catch(() => undefined);
      return fallback;
    }
    const data = (await res.json()) as {
      tag_name?: string;
      body?: string;
      html_url?: string;
      published_at?: string;
      assets?: { name: string; browser_download_url: string }[];
    };

    const apkAsset = data.assets?.find((a) => a.name.toLowerCase().endsWith('.apk'));
    // Never return the GitHub HTML release page (which shows source code zips); wait until direct APK asset is attached
    if (!apkAsset?.browser_download_url) {
      return fallback;
    }
    const info: AppVersionInfo = {
      latestVersion: cleanVersion(data.tag_name ?? config.APP_LATEST_VERSION),
      minVersion: cleanVersion(config.APP_MIN_VERSION),
      releaseNotes: (data.body?.trim() || config.APP_RELEASE_NOTES).slice(0, 600),
      downloadUrl: apkAsset.browser_download_url,
      publishedAt: data.published_at || new Date().toISOString(),
      source: 'github',
    };
    await redis.set(CACHE_KEY, JSON.stringify(info), 'EX', 120).catch(() => undefined);
    return info;
  } catch {
    return fallback;
  }
}

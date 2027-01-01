import { isTauri } from '../utils/env';

/**
 * Checks GitHub Releases via Tauri's cryptographically signed updater plugin.
 * Returns `{ available: false }` when offline, running in browser/PWA, or already up to date.
 */
export async function checkForSignedUpdate() {
  if (!isTauri()) {
    return { supported: false, available: false, update: null };
  }

  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check();
    if (!update) {
      return { supported: true, available: false, update: null };
    }
    return {
      supported: true,
      available: true,
      version: update.version,
      currentVersion: update.currentVersion,
      date: update.date || null,
      body: update.body || '',
      update,
    };
  } catch (err) {
    // Offline churches or transient network errors should fail silently on startup
    return {
      supported: true,
      available: false,
      update: null,
      error: err instanceof Error ? err.message : 'Unable to check for updates.',
    };
  }
}

/**
 * Downloads (verifying the Ed25519 signature), installs, and relaunches Presenter.
 */
export async function downloadInstallAndRelaunch(update, onProgress) {
  if (!update) throw new Error('No update object available.');

  let downloaded = 0;
  let contentLength = 0;

  await update.downloadAndInstall((event) => {
    if (event.event === 'Started') {
      contentLength = Number(event.data?.contentLength || 0);
      if (onProgress) onProgress({ phase: 'downloading', percent: 0 });
    } else if (event.event === 'Progress') {
      downloaded += Number(event.data?.chunkLength || 0);
      const percent =
        contentLength > 0 ? Math.min(99, Math.round((downloaded / contentLength) * 100)) : null;
      if (onProgress) onProgress({ phase: 'downloading', percent });
    } else if (event.event === 'Finished') {
      if (onProgress) onProgress({ phase: 'installing', percent: 100 });
    }
  });

  const { relaunch } = await import('@tauri-apps/plugin-process');
  await relaunch();
}

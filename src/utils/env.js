export const isTauri = () => {
  if (typeof window === 'undefined') return false;
  return (
    !!window.isTauri ||
    !!window.__TAURI_INTERNALS__ ||
    !!window.__TAURI__ ||
    typeof window.__TAURI_INTERNALS__?.invoke === 'function'
  );
};

export const openExternalUrl = async (url) => {
  if (typeof url !== 'string' || !url.trim()) return;
  let safeUrl;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return;
    }
    safeUrl = parsed.href;
  } catch {
    return;
  }
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_external_url', { url: safeUrl });
      return;
    } catch (err) {
      console.error('Failed to open external URL via Tauri:', err);
    }
  }
  if (typeof window !== 'undefined') {
    window.open(safeUrl, '_blank', 'noopener,noreferrer');
  }
};

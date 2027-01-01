import { useEffect, useState } from 'react';
import { Download, RefreshCw, X, ShieldCheck, AlertCircle } from 'lucide-react';
import { isTauri } from '../utils/env';
import { checkForSignedUpdate, downloadInstallAndRelaunch } from '../services/updaterService';

export default function UpdateBanner({ externalUpdate, onDismissExternal }) {
  const [updateInfo, setUpdateInfo] = useState(null);
  const [dismissed, setDismissed] = useState(false);
  const [status, setStatus] = useState('idle'); // 'idle' | 'downloading' | 'installing' | 'error'
  const [progress, setProgress] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Silent startup check (desktop only, after 4s so startup stays instant)
  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const res = await checkForSignedUpdate();
      if (!cancelled && res.available && res.update) {
        setUpdateInfo(res);
      }
    }, 4000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  // Allow Settings manual check to trigger this banner
  useEffect(() => {
    if (externalUpdate?.available && externalUpdate?.update) {
      setUpdateInfo(externalUpdate);
      setDismissed(false);
      setStatus('idle');
      setErrorMsg('');
    }
  }, [externalUpdate]);

  if (!updateInfo || dismissed) return null;

  const handleInstall = async () => {
    setStatus('downloading');
    setProgress(0);
    setErrorMsg('');
    try {
      await downloadInstallAndRelaunch(updateInfo.update, ({ phase, percent }) => {
        setStatus(phase);
        if (typeof percent === 'number') setProgress(percent);
      });
    } catch (err) {
      setStatus('error');
      setErrorMsg(err instanceof Error ? err.message : 'Update failed. Please try again.');
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    if (onDismissExternal) onDismissExternal();
  };

  const isBusy = status === 'downloading' || status === 'installing';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[9999] w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl border border-[#E2D9C8] bg-[#FAF6F0] text-[#1C355E] shadow-2xl p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#1C355E] text-white flex items-center justify-center shrink-0">
            {isBusy ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
          </div>
          <div>
            <div className="text-sm font-bold leading-tight">
              Presenter v{updateInfo.version} Available
            </div>
            <div className="text-[11px] text-[#1C355E]/70 flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Signed &amp; verified security release</span>
            </div>
          </div>
        </div>
        {!isBusy && (
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss update notification"
            className="p-1 rounded-lg text-[#1C355E]/50 hover:text-[#1C355E] hover:bg-[#1C355E]/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {updateInfo.body && status === 'idle' && (
        <p className="mt-2.5 text-xs text-[#1C355E]/80 line-clamp-2 whitespace-pre-line">
          {updateInfo.body}
        </p>
      )}

      {isBusy && (
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs font-medium mb-1">
            <span>
              {status === 'installing'
                ? 'Installing update & restarting...'
                : 'Downloading signed update...'}
            </span>
            {typeof progress === 'number' && <span>{progress}%</span>}
          </div>
          <div className="w-full h-2 rounded-full bg-[#E2D9C8] overflow-hidden">
            <div
              className="h-full bg-[#7A502A] transition-all duration-200"
              style={{ width: `${typeof progress === 'number' ? progress : 50}%` }}
            />
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="mt-2.5 flex items-start gap-1.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!isBusy && (
        <div className="mt-3.5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleDismiss}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#1C355E]/75 hover:bg-[#1C355E]/10 transition-colors"
          >
            Later
          </button>
          <button
            type="button"
            onClick={handleInstall}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#7A502A] hover:bg-[#653F1E] text-white shadow-sm transition-colors flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Update &amp; Restart</span>
          </button>
        </div>
      )}
    </div>
  );
}

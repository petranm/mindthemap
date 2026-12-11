import React, { useState } from 'react';
import { Download, MonitorDown, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'card' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Verberg zodra de app al als losse desktop-/beginscherm-app draait
  if (isInstalled) {
    return null;
  }

  const buttonLabel = isIOS ? 'Zet op beginscherm (iPad)' : 'Op bureaublad plaatsen';

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          variant === 'compact'
            ? 'min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2 transition-colors cursor-pointer'
            : 'w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-950/50 text-sm font-medium text-blue-700 dark:text-blue-300 flex items-center justify-between gap-3 transition-colors cursor-pointer'
        }
      >
        <span className="flex items-center gap-2.5">
          <img
            src="/pwa-192x192.png"
            alt="DenkVeld icoon"
            className={variant === 'compact' ? 'w-5 h-5 rounded-md' : 'w-6 h-6 rounded-md'}
          />
          <span>{buttonLabel}</span>
        </span>
        {isInstallable ? (
          <Download className="w-4 h-4 shrink-0" />
        ) : (
          <MonitorDown className="w-4 h-4 shrink-0" />
        )}
      </button>

      {showGuide && (
        <div
          onClick={() => setShowGuide(false)}
          className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="DenkVeld app-icoon"
                  className="w-12 h-12 rounded-xl shadow-sm"
                />
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    DenkVeld op bureaublad of beginscherm
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Met eigen DenkVeld-icoon als losse app openen
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Sluiten"
                className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <p className="flex items-start gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">1.</span>
                  <span>
                    Tik in Safari rechtsboven op de <strong>Deelknop</strong>{' '}
                    <Share className="inline w-4 h-4 -mt-0.5 text-blue-600" />.
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">2.</span>
                  <span>
                    Kies <strong>Zet op beginscherm</strong> en tik op <strong>Voeg toe</strong>.
                  </span>
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <p>
                  <strong>Windows 11 (Edge of Chrome):</strong> klik rechtsboven in de adresbalk op het installatie-icoon of open het browsermenu (⋯) → <strong>Apps</strong> → <strong>Deze site als app installeren</strong> (of <strong>Opslaan en delen → Snelkoppeling maken</strong>) en vink <strong>Bureaublad</strong> aan.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tip: op iPad Pro kiest u in Safari de Deelknop → <strong>Zet op beginscherm</strong>.
                </p>
              </div>
            )}

            <div className="mt-5 space-y-2.5">
              {!isIOS && (
                <a
                  href="/favicon.ico"
                  download="DenkVeld.ico"
                  className="w-full min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Windows-icoon downloaden (.ico)</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                Sluiten
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

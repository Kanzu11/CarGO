"use client";

import { Download, X } from "lucide-react";
import { useEffect, useState } from "react";
import { BrandMark } from "@/components/brand/Wordmark";
import { Icon } from "@/components/ui/Icon";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { getStrings } from "@/lib/i18n";
import { useFleetStore } from "@/store/useFleetStore";

/**
 * Floating iPhone Liquid Glass PWA app download prompt shown cleanly below TopBar
 * without blocking bottom map booking controls.
 */
export function PwaInstallPrompt() {
  const locale = useFleetStore((s) => s.locale);
  const s = getStrings(locale);

  const { canPrompt, isInstalled, isIosSafari, dismissed, triggerInstall, dismissPrompt } =
    usePwaInstall();

  const [readyToShow, setReadyToShow] = useState(false);
  const [showManualHint, setShowManualHint] = useState(false);

  useEffect(() => {
    if (isInstalled || dismissed) return undefined;
    const timer = window.setTimeout(() => setReadyToShow(true), 1400);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isInstalled, dismissed]);

  if (!readyToShow || isInstalled || dismissed) return null;

  const handleInstallClick = async () => {
    if (canPrompt) {
      const outcome = await triggerInstall();
      if (outcome === "accepted") {
        dismissPrompt();
      }
      return;
    }
    setShowManualHint((prev) => !prev);
  };

  return (
    <div
      role="region"
      aria-label={s.installAppTitle}
      className="pointer-events-none fixed inset-x-2.5 top-[68px] z-30 md:right-auto md:left-3 md:w-[400px]"
    >
      <div className="liquid-glass-strong pointer-events-auto animate-toast-in rounded-2xl p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark size={28} />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-ink">{s.installAppTitle}</p>
              <p className="truncate text-[11px] text-muted">{s.installAppSubtitle}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleInstallClick}
              className="liquid-glass-dark inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-[12px] font-medium text-white transition-opacity hover:opacity-90"
            >
              <Icon icon={Download} size={13} />
              <span>{s.installAppBtn}</span>
            </button>
            <button
              type="button"
              onClick={dismissPrompt}
              aria-label="Dismiss app install prompt"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-muted hover:bg-black/5 hover:text-ink"
            >
              <Icon icon={X} size={14} />
            </button>
          </div>
        </div>

        {(showManualHint || isIosSafari) && !canPrompt && showManualHint && (
          <p className="mt-2 border-t border-black/10 pt-1.5 text-[11px] leading-4 text-ink">
            {s.iosInstallHint}
          </p>
        )}
      </div>
    </div>
  );
}

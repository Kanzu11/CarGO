"use client";

import { useCallback, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_KEY = "cargo-pwa-prompt-dismissed";

interface PwaSnapshot {
  canPrompt: boolean;
  isInstalled: boolean;
  isIosSafari: boolean;
  dismissed: boolean;
}

const SERVER_SNAPSHOT: PwaSnapshot = {
  canPrompt: false,
  isInstalled: false,
  isIosSafari: false,
  dismissed: false,
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let listenersAttached = false;
const subscribers = new Set<() => void>();
let cachedSnapshot: PwaSnapshot | null = null;

function computeSnapshot(): PwaSnapshot {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || Boolean(nav.standalone);
  const ua = nav.userAgent || "";
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isWebKit = /WebKit/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  let dismissed = false;
  try {
    dismissed = window.sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    dismissed = false;
  }
  return {
    canPrompt: Boolean(deferredPrompt),
    isInstalled: standalone,
    isIosSafari: isIos && isWebKit,
    dismissed,
  };
}

function getClientSnapshot(): PwaSnapshot {
  const next = computeSnapshot();
  if (
    cachedSnapshot &&
    cachedSnapshot.canPrompt === next.canPrompt &&
    cachedSnapshot.isInstalled === next.isInstalled &&
    cachedSnapshot.isIosSafari === next.isIosSafari &&
    cachedSnapshot.dismissed === next.dismissed
  ) {
    return cachedSnapshot;
  }
  cachedSnapshot = next;
  return next;
}

function notifySubscribers(): void {
  cachedSnapshot = null;
  for (const fn of subscribers) fn();
}

function ensureGlobalListeners(): void {
  if (typeof window === "undefined" || listenersAttached) return;
  listenersAttached = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notifySubscribers();
  });
}

export interface UsePwaInstallResult extends PwaSnapshot {
  triggerInstall: () => Promise<"accepted" | "dismissed" | "manual">;
  dismissPrompt: () => void;
}

/**
 * Hydration-safe PWA install hook capturing Chromium `beforeinstallprompt`
 * alongside iOS Safari & standalone detection.
 */
export function usePwaInstall(): UsePwaInstallResult {
  const snapshot = useSyncExternalStore(
    (onStoreChange) => {
      ensureGlobalListeners();
      subscribers.add(onStoreChange);
      return () => {
        subscribers.delete(onStoreChange);
      };
    },
    getClientSnapshot,
    () => SERVER_SNAPSHOT,
  );

  const dismissPrompt = useCallback(() => {
    try {
      window.sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore storage failures
    }
    notifySubscribers();
  }, []);

  const triggerInstall = useCallback(async (): Promise<"accepted" | "dismissed" | "manual"> => {
    if (!deferredPrompt) {
      return "manual";
    }
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    notifySubscribers();
    try {
      await promptEvent.prompt();
      const result = await promptEvent.userChoice;
      return result.outcome;
    } catch {
      return "dismissed";
    }
  }, []);

  return {
    ...snapshot,
    triggerInstall,
    dismissPrompt,
  };
}

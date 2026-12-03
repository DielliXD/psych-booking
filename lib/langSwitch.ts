"use client";

import { useSyncExternalStore } from "react";

// Hand-off for a language switch. Changing locale re-creates the [locale] layout,
// so state is lost. The switcher leaves a short note in sessionStorage; the new
// Header reads it on first render to keep the drawer open and fade the page in.
const KEY = "shprehu:lang-switch";
const MAX_AGE_MS = 8000; // ignore stale notes (e.g. a tab closed mid-switch)

export type SwitchSource = "menu" | "page";

export function markLanguageSwitch(source: SwitchSource) {
  try {
    sessionStorage.setItem(KEY, `${source}:${Date.now()}`);
  } catch {}
}

export function readLanguageSwitch(): SwitchSource | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const [source, at] = raw.split(":");
    if (Date.now() - Number(at) > MAX_AGE_MS) return null;
    return source === "menu" || source === "page" ? source : null;
  } catch {
    return null;
  }
}

export function clearLanguageSwitch() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
}

const noSubscribe = () => () => {};

/** The pending switch on the first client render. Null during SSR and hydration, so no mismatch. */
export function usePendingLanguageSwitch(): SwitchSource | null {
  return useSyncExternalStore(noSubscribe, readLanguageSwitch, () => null);
}

/** true in the browser after hydration; true immediately on client-side remounts. */
export function useIsClient(): boolean {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

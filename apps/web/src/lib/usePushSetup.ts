import { useEffect, useState } from "react";
import { api, getToken } from "./api";
import type { PushConfig, PushProvider } from "./types";

/** What is in place for push notifications, step by step (shared by the sidebar badge and the push page guide). */
export interface PushSetup {
  /** Every key the registered phones need is saved (Firebase, APNs or Expo). */
  key: boolean;
  /** Providers used by registered phones whose key is missing: nothing reaches those phones. */
  missing: PushProvider[];
  /** Phones registered by the app (the SDK is in the app). */
  devices: number;
  /** Devices tied to a contact (needed for segments, tags and automations). */
  linked: number;
}

export function pushSetupOf(c: PushConfig): PushSetup {
  const byProvider = c.devices.by_provider ?? { fcm: 0, apns: 0, expo: 0 };
  const missing = (["fcm", "apns"] as const).filter((p) => (byProvider[p] ?? 0) > 0 && !c[p].configured);
  // Expo works without a key, so on its own it only counts once Expo phones are registered.
  const anyKey = c.fcm.configured || c.apns.configured || (byProvider.expo ?? 0) > 0;
  return { key: c.devices.total > 0 ? missing.length === 0 : anyKey, missing, devices: c.devices.total, linked: c.devices.linked };
}

export const pushSetupDone = (s: PushSetup) => s.key && s.devices > 0 && s.linked > 0;

let cache: { token: string | null; value?: PushSetup; promise: Promise<PushSetup | undefined> } | null = null;
const listeners = new Set<(s: PushSetup | undefined) => void>();

function load() {
  const token = getToken();
  if (!cache || cache.token !== token) {
    const entry: NonNullable<typeof cache> = { token, promise: Promise.resolve(undefined) };
    entry.promise = api.push
      .config()
      .then(pushSetupOf)
      .catch(() => undefined)
      .then((s) => {
        if (s) entry.value = s;
        return s;
      });
    cache = entry;
  }
  return cache;
}

/** Called by the push page whenever it (re)loads its config, so the sidebar badge follows without a reload. */
export function publishPushSetup(c: PushConfig) {
  const s = pushSetupOf(c);
  cache = { token: getToken(), value: s, promise: Promise.resolve(s) };
  listeners.forEach((fn) => fn(s));
}

/** `undefined` while checking (or if it could not be read). */
export function usePushSetup(): PushSetup | undefined {
  const [setup, setSetup] = useState<PushSetup | undefined>(() => load().value);
  useEffect(() => {
    let alive = true;
    void load().promise.then((s) => alive && setSetup(s));
    listeners.add(setSetup);
    return () => {
      alive = false;
      listeners.delete(setSetup);
    };
  }, []);
  return setup;
}

import Storage from 'expo-sqlite/kv-store';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

import { createKeyVault } from './keyVault';
import { readJson, type KvStore } from './kv';
import { normalizeBaseUrl, PROVIDERS } from './providers';
import { PROVIDER_IDS, type ProviderConnection, type ProviderId } from './types';

/**
 * The AI uses the person's own key (bring your own key): the phone calls the provider directly, the key stays in the
 * Keychain/Keystore, and no server of ours sees the medicines or the chat. Open source, so nothing to pay us for.
 */
export interface AiSettings {
  provider: ProviderId | null;
  models: Partial<Record<ProviderId, string>>;
  customBaseUrl: string;
  keySaved: Partial<Record<ProviderId, true>>;
  /** The person agreed that medicine names, the plan and chat text go to the chosen provider. */
  consent: boolean;
}

const KEY = 'wlob.ai.settings';
const DEFAULTS: AiSettings = { provider: null, models: {}, customBaseUrl: '', keySaved: {}, consent: false };

const kv: KvStore = {
  getItem: (k) => Storage.getItemSync(k),
  setItem: (k, v) => Storage.setItemSync(k, v),
  removeItem: (k) => Storage.removeItemSync(k),
};

export const keyVault = createKeyVault(SecureStore);

const isSettings = (v: unknown): v is AiSettings =>
  typeof v === 'object' && v !== null && 'keySaved' in v && (((v as AiSettings).provider === null) || (PROVIDER_IDS as readonly string[]).includes(String((v as AiSettings).provider)));

let current: AiSettings = { ...DEFAULTS, ...readJson(kv, KEY, DEFAULTS, isSettings) };
const listeners = new Set<() => void>();

export function getAiSettings(): AiSettings {
  return current;
}

export function updateAiSettings(patch: Partial<AiSettings>): void {
  current = { ...current, ...patch };
  try {
    kv.setItem(KEY, JSON.stringify(current));
  } catch {
    // Kept for this session.
  }
  for (const l of listeners) l();
}

export function useAiSettings(): AiSettings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getAiSettings,
    getAiSettings,
  );
}

export function modelFor(settings: AiSettings, provider: ProviderId): string {
  return settings.models[provider] || PROVIDERS[provider].defaultModel;
}

export function baseUrlFor(settings: AiSettings, provider: ProviderId): string | null {
  return PROVIDERS[provider].customUrl ? normalizeBaseUrl(settings.customBaseUrl) : PROVIDERS[provider].baseUrl;
}

export type AiReadiness = { ok: true; provider: ProviderId; conn: ProviderConnection } | { ok: false; reason: 'noProvider' | 'noKey' | 'noConsent' | 'badUrl' };

/** Everything a call needs, or why it cannot be made (nothing is sent then). */
export async function connection(): Promise<AiReadiness> {
  const s = current;
  if (!s.provider) return { ok: false, reason: 'noProvider' };
  if (!s.consent) return { ok: false, reason: 'noConsent' };
  const baseUrl = baseUrlFor(s, s.provider);
  if (!baseUrl) return { ok: false, reason: 'badUrl' };
  const apiKey = await keyVault.get(s.provider);
  if (!apiKey) return { ok: false, reason: 'noKey' };
  return { ok: true, provider: s.provider, conn: { baseUrl, apiKey, model: modelFor(s, s.provider) } };
}

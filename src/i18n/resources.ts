import idCommon from './locales/id/common.json';
import idToday from './locales/id/today.json';
import idMeds from './locales/id/meds.json';
import idChat from './locales/id/chat.json';
import idSettings from './locales/id/settings.json';
import idAuth from './locales/id/auth.json';
import enCommon from './locales/en/common.json';
import enToday from './locales/en/today.json';
import enMeds from './locales/en/meds.json';
import enChat from './locales/en/chat.json';
import enSettings from './locales/en/settings.json';
import enAuth from './locales/en/auth.json';

/** Indonesian is the source: its JSON shapes the key types. */
const id = { common: idCommon, today: idToday, meds: idMeds, chat: idChat, settings: idSettings, auth: idAuth };

/** English is typed as `typeof id`: the typecheck fails on a missing or extra key. */
const en: typeof id = { common: enCommon, today: enToday, meds: enMeds, chat: enChat, settings: enSettings, auth: enAuth };

export const resources = { id, en };
export type Resources = typeof id;
export const NAMESPACES = ['common', 'today', 'meds', 'chat', 'settings', 'auth'] as const;
export type Namespace = (typeof NAMESPACES)[number];
export const DEFAULT_NAMESPACE = 'common' as const;

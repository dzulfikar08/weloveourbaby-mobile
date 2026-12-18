import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string };

/**
 * The WeLoveOurBaby server (apps/app in the weloveourbaby repo): sign-in under `/api/auth`, families and medicine sync under `/api`.
 * `EXPO_PUBLIC_WLOB_API_URL` or `expo.extra.apiUrl` override it for a local server.
 */
export const API_URL = (process.env.EXPO_PUBLIC_WLOB_API_URL || extra.apiUrl || 'https://app.weloveourbaby.com').trim().replace(/\/+$/, '');

export const SCHEME = typeof Constants.expoConfig?.scheme === 'string' ? Constants.expoConfig.scheme : 'weloveourbaby';

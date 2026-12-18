import { expoClient } from '@better-auth/expo/client';
import { emailOTPClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';

import { API_URL, SCHEME } from './config';

/** better-auth client. The session cookies live in the Keychain / Keystore (expo-secure-store, keys `wlob_cookie`, `wlob_session_data`). */
export const authClient = createAuthClient({
  baseURL: API_URL,
  plugins: [expoClient({ scheme: SCHEME, storagePrefix: 'wlob', storage: SecureStore }), emailOTPClient()],
});

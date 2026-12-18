import * as Linking from 'expo-linking';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import { unregisterPush } from '@/features/push/push';
import { forgetFamily } from '@/features/sync/engine';

import { authClient } from './client';

export interface Account {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

interface AuthValue {
  /** Still reading the stored session: draw nothing yet. */
  pending: boolean;
  account: Account | null;
  /** Google in the browser (the system sheet), back to the app through `weloveourbaby://`. Throws with the server's message. */
  signInGoogle(): Promise<void>;
  sendEmailCode(email: string): Promise<void>;
  signInEmail(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

function fail(result: { error?: { message?: string; code?: string } | null }): void {
  if (result.error) throw new Error(result.error.message || result.error.code || 'sign-in failed');
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const session = authClient.useSession();
  const user = session.data?.user;

  const signInGoogle = useCallback(async () => {
    fail(await authClient.signIn.social({ provider: 'google', callbackURL: Linking.createURL('/') }));
    await session.refetch();
  }, [session]);

  const sendEmailCode = useCallback(async (email: string) => {
    fail(await authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type: 'sign-in' }));
  }, []);

  const signInEmail = useCallback(
    async (email: string, code: string) => {
      fail(await authClient.signIn.emailOtp({ email: email.trim(), otp: code.trim() }));
      await session.refetch();
    },
    [session],
  );

  const signOut = useCallback(async () => {
    await unregisterPush().catch(() => undefined);
    await forgetFamily(db);
    await authClient.signOut().catch(() => undefined);
    await session.refetch();
  }, [db, session]);

  const value = useMemo<AuthValue>(
    () => ({
      pending: session.isPending && !session.data,
      account: user ? { id: user.id, name: user.name, email: user.email, image: user.image ?? null } : null,
      signInGoogle,
      sendEmailCode,
      signInEmail,
      signOut,
    }),
    [session.isPending, session.data, user, signInGoogle, sendEmailCode, signInEmail, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth needs an AuthProvider above it.');
  return value;
}

import { getLocale } from '@/i18n';

import { authClient } from './client';
import { API_URL } from './config';

export class NotSignedInError extends Error {
  constructor() {
    super('not signed in');
  }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
  }
}

const TIMEOUT_MS = 20_000;

/** A JSON call to the WeLoveOurBaby server with the stored session cookie. */
export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const cookie = authClient.getCookie();
  if (!cookie) throw new NotSignedInError();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Cookie: cookie,
        Accept: 'application/json',
        'x-locale': getLocale(),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      signal: controller.signal,
    });
    const text = await res.text();
    const json: unknown = text ? JSON.parse(text) : null;
    if (res.status === 401) throw new NotSignedInError();
    if (!res.ok) {
      const code = typeof json === 'object' && json && 'error' in json ? String((json as { error: unknown }).error) : 'HTTP_ERROR';
      throw new ApiError(res.status, code);
    }
    return json as T;
  } finally {
    clearTimeout(timer);
  }
}

export interface Family {
  id: string;
  name: string;
  ownerUserId: string;
}

export interface FamilyMember {
  id: string;
  familyId: string;
  userId: string;
  role: 'owner' | 'parent' | 'caregiver';
  createdAt?: string | number;
  name?: string;
  email?: string;
}

export interface Me {
  user: { id: string; name: string; email: string; image?: string | null } | null;
  families: Family[];
  roles: FamilyMember[];
}

export const getMe = () => api<Me>('GET', '/api/me');
export const createFamily = (name: string) => api<{ family: Family }>('POST', '/api/families', { name, country: 'ID' });
export const createInvite = (familyId: string) => api<{ url: string; expiresInSec: number }>('POST', `/api/families/${familyId}/invites`, { role: 'parent' });
export const joinFamily = (token: string) => api<{ member: FamilyMember; already?: boolean }>('POST', '/api/families/join', { token });
export const listMembers = (familyId: string) => api<{ members: FamilyMember[] }>('GET', `/api/families/${familyId}/members`);

/** The token from an invite link (`https://app.weloveourbaby.com/join?token=…`), or the pasted token itself. */
export function inviteToken(input: string): string | null {
  const text = input.trim();
  const match = /[?&]token=([0-9a-zA-Z-]+)/.exec(text);
  if (match) return match[1];
  return /^[0-9a-zA-Z-]{16,}$/.test(text) ? text : null;
}

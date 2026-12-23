// SPDX-License-Identifier: AGPL-3.0-only
import { queryOptions } from '@tanstack/react-query';
import { apiGet, apiSend } from './client.ts';
import { queryClient } from './query-client.ts';

// The admin onboarding wizard (PLANO 15.1, apps/api/src/api/onboarding.ts): its checks and its
// progress. The tutorial's state lives in tutorial/state.ts.

export type CheckId = 'discord' | 'email' | 'sfu' | 'turn' | 'd1' | 'r2';
export const CHECK_IDS: readonly CheckId[] = ['discord', 'email', 'sfu', 'turn', 'd1', 'r2'];

export interface CheckResult {
  id: CheckId;
  status: 'ok' | 'missing' | 'error';
  code:
    | 'configured'
    | 'secret_missing'
    | 'auth_failed'
    | 'unreachable'
    | 'unexpected_response'
    | 'binding_failed';
  /** Names of the secrets that are not set. */
  missing?: string[];
}

export const checksQuery = queryOptions({
  queryKey: ['admin', 'checks'],
  queryFn: async () => (await apiGet<{ checks: CheckResult[] }>('/api/admin/checks')).checks,
  staleTime: 0,
});

export const ONBOARDING_STEPS = 7;

export interface Onboarding {
  /** The step to resume at, 1–7. */
  step: number;
  completedAt: number | null;
  skippedAt: number | null;
}

export type OnboardingState = 'in_progress' | 'skipped' | 'completed';

export const onboardingQuery = queryOptions({
  queryKey: ['admin', 'onboarding'],
  queryFn: async () =>
    (await apiGet<{ onboarding: Onboarding }>('/api/admin/onboarding')).onboarding,
});

export async function saveOnboarding(step: number, state: OnboardingState): Promise<Onboarding> {
  const saved = (
    await apiSend<{ onboarding: Onboarding }>('PUT', '/api/admin/onboarding', { step, state })
  ).onboarding;
  queryClient.setQueryData(onboardingQuery.queryKey, saved);
  return saved;
}

// The provider credentials the onboarding stores on a Deploy to Cloudflare button instance
// (apps/api/src/api/credentials.ts, ADR 0058).

export type CredentialItem =
  'sfu' | 'turn' | 'turnstile' | 'analytics' | 'email' | 'discord' | 'push';
export const CREDENTIAL_ITEMS: readonly CredentialItem[] = [
  'sfu',
  'turn',
  'turnstile',
  'analytics',
  'email',
  'discord',
  'push',
];

export interface CredentialsStatus {
  /** `key_missing`: no CREDENTIALS_KEY, so only Worker secrets count (setup instances). */
  state: 'empty' | 'ok' | 'key_missing' | 'unreadable';
  items: Record<CredentialItem, 'env' | 'stored' | 'none'>;
  origin: string | null;
  discordRedirect: string | null;
}

export interface CredentialsInput {
  cloudflare?: { token: string; accountId?: string };
  analytics?: { token: string; accountId?: string } | null;
  resend?: { apiKey: string; from: string } | null;
  discord?: { clientId: string; clientSecret: string } | null;
  /** The contents of the two files from the Firebase console. */
  firebase?: { serviceAccount: string; googleServices: string } | null;
}

export interface CredentialResult {
  id: CredentialItem;
  outcome: 'created' | 'kept' | 'saved' | 'removed' | 'failed';
  code?:
    | 'auth_failed'
    | 'unreachable'
    | 'unexpected_response'
    | 'account_ambiguous'
    | 'service_account_invalid'
    | 'google_services_invalid'
    | 'project_mismatch';
}

export const credentialsQuery = queryOptions({
  queryKey: ['admin', 'credentials'],
  queryFn: () => apiGet<CredentialsStatus>('/api/admin/credentials'),
});

export async function saveCredentials(input: CredentialsInput): Promise<CredentialResult[]> {
  const { results } = await apiSend<{ results: CredentialResult[] }>(
    'PUT',
    '/api/admin/credentials',
    input,
  );
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: credentialsQuery.queryKey }),
    queryClient.invalidateQueries({ queryKey: checksQuery.queryKey }),
    queryClient.invalidateQueries({ queryKey: ['auth', 'policy'] }),
  ]);
  return results;
}

/** What became of a test notification to the admin's own phones (apps/api/src/api/push.ts). */
export interface TestPush {
  /** The caller's phones with notifications on. */
  devices: number;
  /** Those Google took the message for. */
  sent: number;
  code?: 'not_configured' | 'auth_failed' | 'unreachable';
}

export const sendTestPush = () => apiSend<TestPush>('POST', '/api/admin/push/test');

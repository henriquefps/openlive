// SPDX-License-Identifier: AGPL-3.0-only

// The screens of the platform page (/admin/<screen>) and of the platform settings
// (/admin/settings/<screen>), and where the old one-page links (#anchors, ?section=) go now. Pure,
// so the router's guards and the pages share them (components/settings/screens.ts).

export const PLATFORM_SCREENS = [
  'usage',
  'how-it-works',
  'breaker',
  'limits-brake',
  'limits',
  'status',
  'spaces',
] as const;
export type PlatformScreen = (typeof PLATFORM_SCREENS)[number];

/** What /admin shows next to the list from 1024 px when the URL names no screen. */
export const DEFAULT_PLATFORM_SCREEN: PlatformScreen = 'usage';

/** The one-page overview's section ids (and a few likely names) → its screen now. */
export const PLATFORM_LEGACY: Readonly<Record<string, PlatformScreen>> = {
  summary: 'usage',
  overview: 'usage',
  'admin-spaces': 'spaces',
  brake: 'limits-brake',
  'cloudflare-limits': 'limits',
  'admin-status': 'status',
  'cost-protection': 'how-it-works',
  protection: 'how-it-works',
  'circuit-breaker': 'breaker',
};

/** The old "Accounts in no space" section, now the filtered users page. */
export const PLATFORM_UNATTACHED_ANCHOR = 'admin-unattached';

export const ADMIN_SETTINGS_SCREENS = [
  'identity',
  'streams',
  'av1',
  'voice',
  'budget',
  'cycle',
  'viewers',
  'access',
  'notifications',
  'cloudflare',
  'estimate',
] as const;
export type SettingsScreenId = (typeof ADMIN_SETTINGS_SCREENS)[number];

export const DEFAULT_ADMIN_SETTINGS_SCREEN: SettingsScreenId = 'streams';

/**
 * The one-page settings' anchors were `#settings-<section>` with the sections streams, av1, voice,
 * budget, access and cloudflare: those are screen ids still (legacyScreen drops the `settings-`).
 * The rest are other names a link may use.
 */
export const ADMIN_SETTINGS_LEGACY: Readonly<Record<string, SettingsScreenId>> = {
  quality: 'streams',
  limits: 'budget',
  quota: 'budget',
  capabilities: 'voice',
  camera: 'voice',
  brakes: 'viewers',
  'workers-plan': 'cloudflare',
  plan: 'cloudflare',
  calculator: 'estimate',
};

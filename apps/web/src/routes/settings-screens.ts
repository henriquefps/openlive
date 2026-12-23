// SPDX-License-Identifier: AGPL-3.0-only
// The screens of /settings, one URL each (/settings/<screen>). Kept apart from SettingsPage so the
// router's guards load with the app and the page keeps its own chunk.

/** In the order of the list. */
export const SETTINGS_SCREENS = [
  'profile',
  'sessions',
  'language',
  'appearance',
  'pointer',
  'voice',
  'notifications',
  'devices',
  'mobile-app',
  'web-app',
] as const;
export type SettingsScreenId = (typeof SETTINGS_SCREENS)[number];

/** What the right column shows from 1024 px on /settings itself. */
export const DEFAULT_SETTINGS_SCREEN: SettingsScreenId = 'profile';

/**
 * Old names of the one-page settings' sections (anchors, ?section=) → the screen that holds them
 * now. The screens' own ids work too (/settings#devices).
 */
export const LEGACY_SETTINGS: Readonly<Record<string, SettingsScreenId>> = {
  account: 'profile',
  name: 'profile',
  photo: 'profile',
  avatar: 'profile',
  'display-name': 'profile',
  session: 'sessions',
  'signed-in': 'sessions',
  locale: 'language',
  lang: 'language',
  theme: 'appearance',
  palette: 'appearance',
  colors: 'appearance',
  'visual-clicks': 'pointer',
  pings: 'pointer',
  microphone: 'voice',
  mic: 'voice',
  speakers: 'voice',
  'push-to-talk': 'voice',
  ducking: 'voice',
  notices: 'notifications',
  sounds: 'notifications',
  helpers: 'devices',
  helper: 'devices',
  'paired-devices': 'devices',
  mobile: 'mobile-app',
  app: 'mobile-app',
  'mobile-app': 'mobile-app',
  qr: 'mobile-app',
  install: 'web-app',
};

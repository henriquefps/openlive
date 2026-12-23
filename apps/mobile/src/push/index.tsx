// SPDX-License-Identifier: AGPL-3.0-only
import { requireOptionalNativeModule } from 'expo';
import * as Crypto from 'expo-crypto';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { useApi } from '../hooks.ts';
import i18n from '../i18n/index.ts';
import { base64url } from '../lib/base64url.ts';
import { customIcon, serverLabel } from '../lib/host.ts';
import type { SavedInstance } from '../lib/storage.ts';
import { useInstances } from '../state.tsx';
import { androidPermissions } from '../voice-native/native.ts';
import { type NativePush, type PushChoice, type PushLook, PushRegistry } from './registry.ts';

export const push = new PushRegistry({
  native:
    Platform.OS === 'android' ? requireOptionalNativeModule<NativePush>('OpenlivePush') : null,
  permitted: async (ask) => {
    if (ask) return (await androidPermissions.requestNotifications()) === 'granted';
    // Before Android 13 notifications need no permission.
    if (Number(Platform.Version) < 33) return true;
    return PermissionsAndroid.check('android.permission.POST_NOTIFICATIONS');
  },
  newKey: () => `olp_${base64url(Crypto.getRandomBytes(32))}`,
});

/** The words PushService.kt fills in: it reads `{{name}}`, `{{room}}`, `{{space}}` itself. */
function setTexts(): void {
  const names = { name: '{{name}}', room: '{{room}}', space: '{{space}}' };
  push.setTexts({
    'openlive-mentions-name': i18n.t('push.channels.mentions'),
    'openlive-streams-name': i18n.t('push.channels.streams'),
    mentionTitle: i18n.t('push.mention.title', names),
    mentionPlain: i18n.t('push.mention.plain'),
    streamTitle: i18n.t('push.stream.title', names),
    streamBody: i18n.t('push.stream.body', names),
    streamPlain: i18n.t('push.stream.plain'),
    testPlain: i18n.t('push.test'),
  });
}
setTexts();
i18n.on('languageChanged', setTexts);

/** Keeps this phone registered with every signed-in server; mount once, near the root. */
export function PushRegistration() {
  const { instances } = useInstances();
  return instances
    .filter((i) => i.user)
    .map((i) => <ServerPush key={`${i.origin}/${i.user?.userId}`} server={i} />);
}

function usePushLook(server: SavedInstance): PushLook {
  const { instances } = useInstances();
  return {
    name: serverLabel(server, instances),
    iconUrl: customIcon(server.origin, server.iconUrl),
  };
}

function ServerPush({ server }: { server: SavedInstance }) {
  const { origin } = server;
  const { name, iconUrl } = usePushLook(server);
  const api = useApi(origin);
  useEffect(() => {
    if (!api) return;
    void push.sync(origin, { name, iconUrl }, api);
    // Back from Android's settings, or with a network again.
    const subscription = AppState.addEventListener('change', (state) => {
      const { status } = push.view(origin);
      if (state === 'active' && (status === 'blocked' || status === 'error')) {
        void push.sync(origin, { name, iconUrl }, api);
      }
    });
    return () => subscription.remove();
  }, [api, origin, name, iconUrl]);
  return null;
}

/** One server's notifications for the settings: their state, and the switches. */
export function usePush(server: SavedInstance) {
  const { origin } = server;
  const look = usePushLook(server);
  const api = useApi(origin);
  const view = useSyncExternalStore(push.subscribe, () => push.view(origin));
  return {
    ...view,
    choose: (patch: Partial<PushChoice>) => {
      if (api) void push.choose(origin, look, api, patch);
    },
  };
}

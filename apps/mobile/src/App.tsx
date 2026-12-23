// SPDX-License-Identifier: AGPL-3.0-only
import './i18n/index.ts';
import type { JoinByCodeResult } from '@openlive/client';
import { useIsRestoring } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { getLinkingURL } from 'expo-linking';
import * as NavigationBar from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BUSTER, persister, queryClient, wireQueryEnvironment } from './cache/client.ts';
import { MAX_AGE_MS, pruneUnknown } from './lib/cache.ts';
import { parseAppLink, type AppLink } from './lib/deeplink.ts';
import {
  addRoute,
  back as backInStack,
  INITIAL_STACK,
  instanceRemoved,
  instanceRoute,
  openRoom,
  pop as popStack,
  push as pushStack,
  reset as resetStack,
  roomRoute,
  type Route,
  settingsRoute,
  sessionLost,
  spaceRoute,
  type Stack,
  top,
  withSection,
  withSettingsPage,
} from './lib/navigation.ts';
import { AddInstanceScreen } from './screens/AddInstanceScreen.tsx';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { InstanceScreen } from './screens/InstanceScreen.tsx';
import { KitGalleryScreen } from './screens/KitGalleryScreen.tsx';
import { RoomScreen } from './screens/RoomScreen.tsx';
import { ScanScreen } from './screens/ScanScreen.tsx';
import { SettingsScreen } from './screens/SettingsScreen.tsx';
import { SpaceScreen } from './screens/SpaceScreen.tsx';
import { VoiceDebugScreen } from './screens/VoiceDebugScreen.tsx';
import { Notices } from './notices/watchers.tsx';
import { ToastHost } from './notices/ToastHost.tsx';
import { setRoomOpener } from './notices/notify.ts';
import { SummarySheet } from './summary/SummarySheet.tsx';
import { useAwaySummary } from './summary/useAwaySummary.ts';
import { InstancesProvider, useInstances } from './state.tsx';
import { settingsReady } from './settings.ts';
import { useTheme } from './theme.ts';
import { MiniPlayer } from './player/MiniPlayer.tsx';
import { watchHost } from './player/host.ts';
import { SwitchDialog } from './voice/ui/SwitchDialog.tsx';
import { useVoiceNotice } from './voice/notice.ts';
import { PushRegistration } from './push/index.tsx';
import { ServerInfoRefresh } from './server-info.tsx';

wireQueryEnvironment();

export default function App() {
  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister, maxAge: MAX_AGE_MS, buster: BUSTER }}
      >
        <InstancesProvider>
          <Navigator />
        </InstancesProvider>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}

/** A small stack: the instance list at the bottom, Android's back button pops. */
const ADD: Route = { name: 'add' };
const SCAN: Route = { name: 'scan' };
const VOICE_DEBUG: Route = { name: 'voice-debug' };
/** The kit's pieces on a phone, in development builds. */
const KIT_GALLERY: Route = { name: 'kit-gallery' };
const KIT_GALLERY_URL = 'openlive://debug/kit';

function Navigator() {
  const { dark, colors } = useTheme();
  const { ready, instances } = useInstances();
  const [stack, setStack] = useState<Stack>(INITIAL_STACK);
  // The saved theme and language are applied before the first screen, so nothing flashes.
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  useEffect(() => {
    void settingsReady.then(() => setSettingsLoaded(true));
  }, []);
  // The system bars and the window behind the app follow the resolved mode and palette.
  useEffect(() => {
    // 'auto' follows the color scheme, which settings.ts forces to the chosen mode.
    NavigationBar.setStyle('auto');
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);
  // Bumped when a room closes: the space behind it reads its unread counts again.
  const [roomsClosed, setRoomsClosed] = useState(0);
  const route = top(stack);
  useVoiceNotice();
  const { summary, dismiss: dismissSummary } = useAwaySummary();

  // What the phone saved is only used for servers and users that are signed in now.
  const restoring = useIsRestoring();
  useEffect(() => {
    if (restoring || !ready) return;
    pruneUnknown(
      queryClient,
      instances.flatMap((i) => (i.user ? [{ origin: i.origin, userId: i.user.userId }] : [])),
    );
  }, [restoring, ready, instances]);

  // Signed out of its server, or the server removed: the stream goes with it.
  useEffect(() => {
    const origin = watchHost.getSession()?.target.origin;
    if (origin && !instances.some((i) => i.origin === origin && i.user)) watchHost.close();
  }, [instances]);

  const push = useCallback((next: Route) => setStack((s) => pushStack(s, next)), []);
  const pop = useCallback(() => {
    setStack((s) => popStack(s));
    setRoomsClosed((n) => n + 1);
  }, []);
  const back = useCallback(() => {
    setStack(backInStack);
    setRoomsClosed((n) => n + 1);
  }, []);
  // A tapped toast opens its room.
  useEffect(() => {
    setRoomOpener((room) =>
      setStack((s) =>
        pushStack(s, roomRoute(room.origin, room.spaceId, room.roomId, room.roomName)),
      ),
    );
    return () => setRoomOpener(null);
  }, []);
  /** A room joined by its code opens at once, above the screen that asked. */
  const openJoined = useCallback(
    (origin: string, joined: JoinByCodeResult) => {
      push(roomRoute(origin, joined.room.spaceId, joined.room.id, joined.room.name));
    },
    [push],
  );
  const reset = useCallback((next: Route) => setStack(resetStack(next)), []);

  // A session that ended (401, revoked) closes the instance's spaces and rooms.
  const settled = instances.reduce(
    (s, instance) => (instance.user ? s : sessionLost(s, instance.origin)),
    stack,
  );
  if (settled !== stack) setStack(settled);

  const open = useCallback(
    (origin: string, invite?: string) => {
      reset(instanceRoute(origin, invite));
    },
    [reset],
  );

  /** An openlive://join link or a scanned code: straight to the instance if it is known. */
  const follow = useCallback(
    (link: Extract<AppLink, { kind: 'join' }>) => {
      if (instances.some((i) => i.origin === link.instance)) open(link.instance, link.invite);
      else reset(addRoute(link.instance, link.invite));
    },
    [instances, open, reset],
  );

  /** A tapped notification: its room, or its server when signed out there. */
  const openNotice = useCallback(
    ({ instance: origin, room }: Extract<AppLink, { kind: 'open' }>) => {
      const instance = instances.find((i) => i.origin === origin);
      if (!instance) return;
      if (!instance.user || !room) return open(origin);
      setStack((s) => openRoom(s, roomRoute(origin, room.spaceId, room.roomId, room.name)));
    },
    [instances, open],
  );

  const followRef = useRef({ follow, openNotice });
  useEffect(() => {
    followRef.current = { follow, openNotice };
  }, [follow, openNotice]);

  // Links wait for the saved instances, to know whether the instance is already there.
  useEffect(() => {
    if (!ready) return;
    const handle = (url: string | null | undefined) => {
      if (__DEV__ && url === KIT_GALLERY_URL) return setStack(resetStack(KIT_GALLERY));
      const link = url ? parseAppLink(url) : null;
      if (link?.kind === 'join') followRef.current.follow(link);
      if (link?.kind === 'open') followRef.current.openNotice(link);
    };
    // Not React Native's getInitialURL: when Android had ended the process in the background, a tapped
    // notification brings the activity back with the intent of its first start, and the link apart.
    handle(getLinkingURL());
    const subscription = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => subscription.remove();
  }, [ready]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length <= 1) return false;
      back();
      return true;
    });
    return () => subscription.remove();
  }, [stack, back]);

  const removed = (origin: string) => {
    setStack((s) => instanceRemoved(s, origin));
  };

  if (!ready || !settingsLoaded) return null;

  let screen;
  switch (route.name) {
    case 'home':
      screen = (
        <HomeScreen
          onOpen={open}
          onAdd={() => push(ADD)}
          onSettings={() => push(settingsRoute())}
          onScan={() => push(SCAN)}
          onJoinedRoom={openJoined}
        />
      );
      break;
    case 'add':
      screen = (
        <AddInstanceScreen
          key={route.origin ?? 'typed'}
          initialOrigin={route.origin}
          onBack={pop}
          onScan={() => push(SCAN)}
          onReady={(origin) => open(origin, route.invite)}
        />
      );
      break;
    case 'scan':
      screen = <ScanScreen onBack={pop} onResult={follow} />;
      break;
    case 'voice-debug':
      screen = <VoiceDebugScreen onBack={pop} />;
      break;
    case 'kit-gallery':
      screen = <KitGalleryScreen onBack={pop} />;
      break;
    case 'settings':
      screen = (
        <SettingsScreen
          key={route.origin ?? 'app'}
          origin={route.origin}
          page={route.page}
          onPage={(page) => setStack((s) => withSettingsPage(s, page))}
          onBack={back}
          onVoiceDebug={() => push(VOICE_DEBUG)}
          // Signing out on purpose: back to the server's screen before its session ends.
          onSignedOut={(origin) => reset(instanceRoute(origin))}
          onRemoved={removed}
        />
      );
      break;
    case 'instance':
      screen = (
        <InstanceScreen
          key={route.origin}
          origin={route.origin}
          invite={route.invite}
          expired={route.expired === true}
          onBack={pop}
          onRemoved={removed}
          onInviteDone={() => reset(instanceRoute(route.origin))}
          onOpenSpace={(space) => push(spaceRoute(route.origin, space.id, space.name))}
          onOpenRoom={(joined) => openJoined(route.origin, joined)}
          onSettings={() => push(settingsRoute(route.origin))}
        />
      );
      break;
    case 'space':
      screen = (
        <SpaceScreen
          key={`${route.origin}/${route.spaceId}`}
          origin={route.origin}
          spaceId={route.spaceId}
          spaceName={route.spaceName}
          section={route.section}
          onSection={(section) => setStack((s) => withSection(s, section))}
          refreshKey={roomsClosed}
          onBack={back}
          onLeft={pop}
          onOpenRoom={(roomId, roomName) =>
            push(roomRoute(route.origin, route.spaceId, roomId, roomName))
          }
        />
      );
      break;
    case 'room': {
      const instance = instances.find((i) => i.origin === route.origin);
      if (!instance) return null;
      screen = (
        <RoomScreen
          key={`${route.origin}/${route.roomId}`}
          instance={instance}
          spaceId={route.spaceId}
          roomId={route.roomId}
          roomName={route.roomName}
          onBack={pop}
        />
      );
      break;
    }
  }
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {/* A provider of its own: over the mini player the screen no longer touches the bottom edge,
          and must not leave room for the system bar there. */}
      <SafeAreaProvider style={{ backgroundColor: colors.background }}>{screen}</SafeAreaProvider>
      <MiniPlayer
        onOpenRoom={(room) =>
          push(roomRoute(room.origin, room.spaceId, room.roomId, room.roomName))
        }
      />
      <SwitchDialog />
      <Notices />
      <PushRegistration />
      <ServerInfoRefresh />
      <ToastHost />
      <SummarySheet
        summary={summary}
        onClose={dismissSummary}
        onOpenRoom={(origin, item) => {
          dismissSummary();
          push(roomRoute(origin, item.spaceId, item.roomId, item.roomName));
        }}
      />
    </>
  );
}

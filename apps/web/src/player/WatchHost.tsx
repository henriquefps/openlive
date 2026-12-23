// SPDX-License-Identifier: AGPL-3.0-only
import { useQuery } from '@tanstack/react-query';
import {
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { useSidebar } from '@/components/ui/sidebar';
import { meQuery } from '../api/auth.ts';
import { usePhoneScreen } from '../hooks/use-phone.ts';
import type { RoomWatchView } from '../routes/room/RoomStreams.tsx';
import { useVoiceSessions } from '../voice/use-voice-session.ts';
import {
  type MiniLook,
  useAwayWatch,
  useWatchHost,
  WatchHost,
  WatchHostContext,
  type WatchTarget,
} from './watch-host.ts';

// The React side of watch-host.ts: the player drawn once for the whole app, the place the room's
// stage gives it, and the places it has everywhere else.

const WatchView = lazy(() => import('./WatchView.tsx'));

export function WatchHostProvider({ children }: { children: ReactNode }) {
  const [host] = useState(() => new WatchHost());
  return <WatchHostContext value={host}>{children}</WatchHostContext>;
}

/** Draws the player into the element that moves. Once, in the shell. */
export function WatchOutlet() {
  const host = useWatchHost();
  const sessions = useVoiceSessions();
  const { target, room, look } = useSyncExternalStore(host.subscribe, host.getState);
  const session = target?.session;
  // The room stays connected without its page, as it does for the voice.
  useEffect(() => (session ? sessions.hold(session) : undefined), [sessions, session]);
  const me = useQuery(meQuery);
  const signedOut = me.data === null;
  useEffect(() => {
    if (signedOut) host.stop();
  }, [host, signedOut]);
  const parking = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    host.setParking(parking.current);
    return () => host.setParking(null);
  }, [host]);
  return (
    <>
      <div hidden ref={parking} />
      {target &&
        createPortal(
          <Suspense>
            <WatchView
              key={`${target.session.roomId}/${target.streamId}`}
              target={target}
              room={room}
              look={look}
            />
          </Suspense>,
          host.node,
        )}
    </>
  );
}

/** The player's place on the room's stage. */
export function WatchStage({ target, view }: { target: WatchTarget; view: RoomWatchView }) {
  const host = useWatchHost();
  const place = useRef<HTMLDivElement>(null);
  const { session, streamId } = target;
  useLayoutEffect(() => {
    host.open(target);
    // `target` is described by its session and stream.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, session, streamId]);
  useLayoutEffect(() => {
    host.setStage(place.current);
    return () => host.setStage(null);
  }, [host]);
  useLayoutEffect(() => host.show(view));
  return <div ref={place} className="contents" />;
}

/** Whether the mini player is a row at the bottom; else it is a card in the open sidebar. */
export function useMiniDocked(): boolean {
  const { isMobile, state } = useSidebar();
  // A phone turned sideways is wide enough for the sidebar, not tall enough for a card in it.
  const { phone } = usePhoneScreen();
  return isMobile || phone || state === 'collapsed';
}

/** The mini player's place, while its room is not on screen. */
export function MiniPlayer({ card = false }: { card?: boolean }) {
  return useAwayWatch() ? <MiniPlace card={card} /> : null;
}

function MiniPlace({ card }: { card: boolean }) {
  const look: MiniLook = card ? 'card' : 'row';
  const host = useWatchHost();
  const shown = useMiniDocked() !== card;
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () => (shown && place.current ? host.addMini(place.current, look) : undefined),
    [host, shown, look],
  );
  return shown ? <div ref={place} className="contents" /> : null;
}

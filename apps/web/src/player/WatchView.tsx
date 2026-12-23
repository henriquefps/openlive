// SPDX-License-Identifier: AGPL-3.0-only
import { useSyncExternalStore } from 'react';
import { useSidebar } from '@/components/ui/sidebar';
import { type RoomWatchView, WatchPanel } from '../routes/room/RoomStreams.tsx';
import { useActiveVoice } from '../voice/use-voice-session.ts';
import { VoiceConnected } from '../voice/VoiceConnected.tsx';
import { MicButton } from '../voice/VoiceDock.tsx';
import { MediaFactoryContext } from './media.ts';
import { type MiniLook, useWatchHost, type WatchTarget } from './watch-host.ts';

/** The watch view of the stream the app watches: as the room's page wants it, or small. */
export default function WatchView({
  target,
  room,
  look,
}: {
  target: WatchTarget;
  room: RoomWatchView | null;
  look: MiniLook;
}) {
  const host = useWatchHost();
  const { session, streamId, actions, factory } = target;
  const { connection } = session.parts;
  const state = useSyncExternalStore(connection.subscribe, connection.getState);
  const { isMobile, state: sidebar } = useSidebar();
  const active = useActiveVoice();
  const voice = active?.session === session ? active : null;
  const link = session.link ?? {
    to: '/rooms/$roomId' as const,
    params: { roomId: session.roomId },
  };
  return (
    <MediaFactoryContext value={factory}>
      <WatchPanel
        roomId={session.roomId}
        state={state}
        streamId={streamId}
        actions={actions}
        {...(room ?? {
          theater: false,
          onTheaterChange: () => undefined,
          onClose: () => host.stop(),
          mini: {
            look,
            room: session.name,
            link: { ...link, search: { watch: streamId } },
            // One row for both when the voice is in the same room: the microphone on a phone, all
            // of the voice's controls where there is room. The open sidebar has them under the card.
            voice:
              voice === null ? null : isMobile ? (
                <MicButton client={voice.session.parts.voice} state={voice.voice} />
              ) : sidebar === 'collapsed' ? (
                <VoiceConnected variant="header" />
              ) : null,
            joined: voice !== null,
            divided: isMobile && active !== null && voice === null,
            // On a phone the row keeps to what fits.
            sound: !isMobile || active === null,
          },
        })}
      />
    </MediaFactoryContext>
  );
}

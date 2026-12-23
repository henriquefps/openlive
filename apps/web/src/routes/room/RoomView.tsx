// SPDX-License-Identifier: AGPL-3.0-only
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  ArchiveIcon,
  BroadcastIcon,
  ChatCircleIcon,
  ChatsIcon,
  type Icon,
  MicrophoneIcon,
  PlugsIcon,
  ProhibitIcon,
  SignOutIcon,
  WifiSlashIcon,
} from '@phosphor-icons/react';
import type { RoomCapabilities, You } from '@openlive/protocol';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { meQuery } from '../../api/auth.ts';
import { errorBodyOf } from '../../api/client.ts';
import { canManageRoom, isManager } from '@openlive/client';
import { type Room, roomQuery, type Space, spaceKeys, useArchiveRoom } from '../../api/spaces.ts';
import { BottomSheet } from '../../components/BottomSheet.tsx';
import { parentOf, roomTrail } from '../../components/breadcrumbs.ts';
import { useHoldFullPage } from '../../components/full-page.ts';
import { Page } from '../../components/Page.tsx';
import { QueryError } from '../../components/QueryError.tsx';
import { translateError } from '../../i18n/errors.ts';
import { capabilitiesOf } from '../../lib/capabilities.ts';
import { fakeMediaEnabled, prepullEnabled } from '../../lib/flags.ts';
import { fakeMediaFactory } from '../../player/media.ts';
import { VideoButton } from '../../player/PhoneControls.tsx';
import { useAwayWatch, useWatchHost, useWatchTarget } from '../../player/watch-host.ts';
import { MiniPlayer, WatchStage } from '../../player/WatchHost.tsx';
import { markWatchStart } from '../../player/ttff.ts';
import type { RoomState } from '../../room/connection.ts';
import { unreadLabel } from '../../chat/api.ts';
import { ChatPanel } from '../../chat/ChatPanel.tsx';
import { useChat } from '../../chat/use-chat.ts';
import { useViewing } from '../../push/use-viewing.ts';
import { useBreakpoint } from '../../hooks/use-breakpoint.ts';
import { useKeyboard, usePhoneScreen } from '../../hooks/use-phone.ts';
import { useActiveVoice, useRoomSession, useVoiceSessions } from '../../voice/use-voice-session.ts';
import type { RoomLink } from '../../voice/session.ts';
import { type CameraBarProps, JoinVoiceButton, VoiceBar } from '../../voice/VoiceBar.tsx';
import { VoiceConnected } from '../../voice/VoiceConnected.tsx';
import {
  MicButton,
  VoiceDock,
  type VoiceDockProps,
  VoiceNotes,
  VoiceOptions,
  VoiceVideoButtons,
} from '../../voice/VoiceDock.tsx';
import type { VoicePeopleProps } from '../../voice/VoicePeople.tsx';
import { rtcMediaFactory } from '../../rtc/media.ts';
import { canHover, deferUnwatch, PrePuller } from '../../rtc/prepull.ts';
import { quickCode } from '../space/RoomsTab.tsx';
import { Countdown } from './Countdown.tsx';
import { RoomCode } from './RoomCode.tsx';
import { RoomAccessDialog } from './RoomAccessDialog.tsx';
import { RoomFeaturesDialog } from './RoomFeaturesDialog.tsx';
import { ChatSlideOver, PresenceButton, RoomTitleActions } from './RoomPanels.tsx';
import { ChatLine, JoinDock, MenuButton, PhoneHeader } from './PhoneRoom.tsx';
import {
  AskSheet,
  MenuSheet,
  PeopleSheet,
  PersonSheet,
  type PhoneSheet,
  StreamsSheet,
} from './PhoneSheets.tsx';
import { type PhoneStageProps, RoomStage } from './RoomStage.tsx';
import { type PhoneWatch, streamCards } from './RoomStreams.tsx';
import { useElementSize } from './use-stage-size.ts';
import { useTutorialScreen } from '../../tutorial/context.ts';
import { GoLiveArea, useLiveHere } from '../../golive/GoLive.tsx';
import { browserContextOf } from '../../golive/browser-context.ts';

/**
 * A room: who is here (live), the stream grid and the room's actions (PLANO 10), laid out by what
 * the room has (PLANO-VOZ-TEXTO-E-CAMERA.md 0): the stream grid only with stream, voice and text
 * as panels beside it, or as the whole page in a voice or text channel.
 */
export function RoomView({ roomId, space }: { roomId: string; space: Space | null }) {
  const { t } = useTranslation();
  const room = useQuery(roomQuery(roomId));
  const me = useQuery(meQuery);
  // The room's session (voice/session.ts): the app's, when it is in voice here, so coming back to
  // the room reuses its socket and voice; else this page's own. The SFU session connects before
  // any click once the room has streams or voice (ADR 0025); voice and cameras ride on it
  // (PLANO-VOZ-TEXTO-E-CAMERA.md 4), and turning the room's voice off stops them, which leaves.
  const { session, state, rtcStatus, voice, camera, joinVoice } = useRoomSession(roomId, {
    settings: room.data?.effectiveSettings ?? null,
    name: room.data?.name ?? null,
    link: roomLink(space, room.data, roomId),
  });
  const away = useAwayWatch();
  const { actions, moderation, chat: chatSocket, pointer } = session.parts.socket;
  useViewing(session.parts.connection);
  // Streaming from the browser (ADR 0055) announces on this room's socket.
  const sessions = useVoiceSessions();
  const activeVoice = useActiveVoice();
  const browserContext = useMemo(() => browserContextOf(session, sessions), [session, sessions]);
  const reconnect = () => session.parts.connection.reconnect();
  // The text chat (PLANO-VOZ-TEXTO-E-CAMERA.md 11); a mention while it is out of sight is a toast.
  const chat = useChat(roomId, chatSocket, (message) =>
    toast(t('chat.mentionToast', { name: message.authorName })),
  );
  // The socket's settings follow room.updated; until it opens, the REST answer.
  const known = state.settings ?? room.data?.effectiveSettings;
  const capabilities = capabilitiesOf(known);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { watch: watchParam } = useSearch({ strict: false });
  // The app watches (player/watch-host.ts); the address names the stream, for a reload. Back here
  // without it, the stream in the mini player takes the stage again.
  const watchHost = useWatchHost();
  const watchTarget = useWatchTarget();
  const held = watchTarget?.session === session ? watchTarget.streamId : undefined;
  const stale = watchParam !== undefined && watchHost.isStopped(watchParam);
  const wanted = stale ? undefined : (watchParam ?? held);
  const watch = capabilities.stream ? wanted : undefined;
  useEffect(() => {
    if (wanted === watchParam) return;
    void navigate({ to: '.', search: (prev) => ({ ...prev, watch: wanted }), replace: true });
  }, [navigate, wanted, watchParam]);
  const [theater, setTheater] = useState(false);
  // Development builds can use fake media instead of the SFU.
  const [fake] = useState(fakeMediaEnabled);
  const rtc = { session: session.parts.rtc, status: rtcStatus };
  const layout = useBreakpoint();
  // The phone's room: the whole screen, in one order (the stage, the people, the chat, the voice).
  const { phone, wide } = usePhoneScreen();
  const keyboard = useKeyboard();
  useHoldFullPage(phone);
  const [frame, frameSize] = useElementSize();
  const [sheet, setSheet] = useState<PhoneSheet | null>(null);
  const closeSheet = () => setSheet(null);
  const open = {
    streams: () => setSheet({ kind: 'streams' }),
    menu: () => setSheet({ kind: 'menu' }),
    voice: () => setSheet({ kind: 'voice' }),
    people: () => setSheet({ kind: 'people' }),
    person: (userId: string) => setSheet({ kind: 'person', userId }),
    queue: (streamId: string) => setSheet({ kind: 'queue', streamId }),
  };
  // What the person chose for the chat, by what the stage shows; else each has its default.
  const [chatChoice, setChatChoice] = useState<Partial<Record<StageMoment, boolean>>>({});
  // A full stream picked in the switcher: join its queue as soon as the room says it is full.
  const queueFor = useRef<string | null>(null);
  const { joinQueue } = actions;
  useEffect(() => {
    const id = queueFor.current;
    const access = id === null ? undefined : state.access[id];
    if (id === null || !access || access.kind === 'requesting') return;
    queueFor.current = null;
    if (access.kind === 'full' && access.queue === null) joinQueue(id);
  }, [state.access, joinQueue]);
  // The chat slide-over below 1024 px; the chat side panel on desktop (shown by default).
  const [chatOpen, setChatOpen] = useState(false);
  const [chatShown, setChatShown] = useState(true);
  // The Go live panel, opened from the control bar and brought into view.
  const [goLiveOpen, setGoLiveOpen] = useState(false);
  const goLiveRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (goLiveOpen) goLiveRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [goLiveOpen]);
  const liveNow = useLiveHere(roomId);
  // Pull on hover (rtc/prepull.ts): behind the `prepull` flag, desktop pointers only.
  const [prepull] = useState(() => !fake && prepullEnabled() && canHover());
  const { watch: watchSlot, unwatch: unwatchSlot } = actions;
  const prepuller = useMemo(
    () => (prepull ? new PrePuller(rtc.session, { watch: watchSlot, unwatch: unwatchSlot }) : null),
    [prepull, rtc.session, watchSlot, unwatchSlot],
  );
  useEffect(() => () => prepuller?.dispose(), [prepuller]);
  // The watch view may take over a slot that is already granted (a pre-pull): see deferUnwatch.
  const watchActions = useMemo(
    () => (prepull ? deferUnwatch(actions) : actions),
    [prepull, actions],
  );
  useEffect(() => prepuller?.sync(state.access), [prepuller, state.access]);
  const mediaFactory = useMemo(
    () => (fake ? fakeMediaFactory : rtcMediaFactory(rtc.session, prepuller)),
    [fake, rtc.session, prepuller],
  );
  const hoverStream = (streamId: string, hovering: boolean) => {
    if (!prepuller || streamId === watch) return;
    const stream = state.streams.find((s) => s.streamId === streamId);
    if (!hovering) prepuller.leave(streamId);
    else if (stream) prepuller.hover(stream, state.access[streamId]);
  };
  const openStream = (streamId: string | null) => {
    if (streamId === null) watchHost.stop();
    else {
      watchHost.choose();
      markWatchStart(streamId);
      prepuller?.claim(streamId);
    }
    void navigate({
      to: '.',
      search: (prev) => ({ ...prev, watch: streamId ?? undefined }),
      // Back leaves the room, and the stream goes on (ADR 0067).
      replace: true,
    });
  };
  useTutorialScreen('room', room.isSuccess);
  usePhoneSurroundings(phone, watch !== undefined);

  // Kicked or closed: what the REST lists show changed too.
  useEffect(() => {
    if (state.ended?.kind === 'kicked' || state.ended?.kind === 'closed') {
      void queryClient.invalidateQueries({ queryKey: ['space'] });
      void queryClient.invalidateQueries({ queryKey: spaceKeys.room(roomId) });
      void queryClient.invalidateQueries({ queryKey: meQuery.queryKey });
    }
  }, [state.ended, queryClient, roomId]);

  // Spaces › <Space> › <Room>. A member who opened the room by id still gets the space from their
  // memberships.
  const trailSpace =
    space ?? me.data?.memberships.find((m) => m.spaceId === room.data?.spaceId) ?? null;
  const trail = roomTrail(t, trailSpace, { name: state.room?.name ?? room.data?.name });
  const parent = parentOf(trail);
  if (room.isPending) {
    const title = state.room?.name ?? t('room.loading');
    return (
      <Page
        title={title}
        breadcrumbs={trail}
        {...(phone ? { phoneHeader: <PhoneHeader title={title} parent={parent} /> } : {})}
      >
        <Skeleton className={cn('h-40', phone ? 'mx-2' : 'w-full')} />
      </Page>
    );
  }
  if (room.isError && !state.room) {
    return (
      <Page
        title={t('room.loading')}
        breadcrumbs={trail}
        {...(phone ? PHONE_ERROR : {})}
        {...(phone
          ? { phoneHeader: <PhoneHeader title={t('room.loading')} parent={parent} /> }
          : {})}
      >
        <QueryError error={room.error} onRetry={() => void room.refetch()} />
      </Page>
    );
  }
  const info = room.data;
  const name = state.room?.name ?? info?.name ?? '';
  const selfId = me.data?.user.id ?? '';
  const role = state.you?.role ?? space?.role ?? null;
  const manage = info && state.status !== 'ended' ? canManageRoom(role, selfId, info) : false;
  const expiresAt = state.expiresAt ?? info?.expiresAt ?? null;
  const people: VoicePeopleProps = {
    participants: state.voice.participants,
    members: state.members,
    selfId,
    client: voice.client,
    state: voice.state,
    moderator: state.you?.permissions.canModerate ? { role } : null,
    moderation,
  };
  const canJoinVoice = state.status === 'open' && canJoinVoiceOf(state.you);
  const cameraBar: CameraBarProps | null =
    capabilities.voice && capabilities.camera
      ? {
          client: camera.client,
          state: camera.state,
          allowed: state.you?.permissions.canUseCamera === true,
        }
      : null;
  const chatProps = {
    client: chat.client,
    state: chat.state,
    you: state.you,
    members: state.members,
    settings: known ?? null,
    quick: info?.kind === 'quick',
    online: state.status === 'open',
  };
  // The chat beside the stage: a panel on the right on desktop (open by default, the chat button
  // hides it), a slide-over below 1024 px. A text-only room's page is the chat.
  const sideChat = capabilities.text && (capabilities.stream || capabilities.voice);
  const chatPanelShown =
    sideChat && !phone && layout === 'desktop' && chatShown && !(watch && theater);
  const hasStage = capabilities.stream || capabilities.voice;
  const canGoLive = capabilities.stream && state.status === 'open' && !liveNow;
  const joined = voice.state.phase === 'joined';
  const titleActions = (
    <RoomTitleActions
      goLive={canGoLive ? () => setGoLiveOpen(true) : null}
      quiet={state.streams.length > 0}
      chat={
        sideChat
          ? {
              unread: chat.state.unread,
              open: layout === 'desktop' ? chatPanelShown : chatOpen,
              onToggle: () =>
                layout === 'desktop' ? setChatShown((shown) => !shown) : setChatOpen(true),
            }
          : null
      }
      tourChat={!chatPanelShown}
    />
  );
  const phoneJoin = {
    className: 'h-auto min-h-11 max-w-[60%] shrink-0 px-4 text-[0.9375rem]',
    variant: state.streams.length > 0 ? ('outline' as const) : ('default' as const),
  };
  // Out of voice, Join voice: in the empty stage, else under the tiles. Once in, the app's
  // "Voice connected" panel (the sidebar's footer, the bottom bar on phones) has the controls.
  const join =
    capabilities.voice && !joined ? (
      <JoinVoiceButton
        client={voice.client}
        state={voice.state}
        canJoin={canJoinVoice}
        onJoin={joinVoice}
        {...(phone ? phoneJoin : {})}
      />
    ) : null;
  const streams = capabilities.stream ? streamCards(state, t('player.someone')) : [];
  const stageEmpty =
    streams.length === 0 && (!capabilities.voice || people.participants.length === 0);

  // ---- The phone's room ----
  const typing = phone && keyboard !== null;
  const cameraOn = camera.state.preview !== null || Object.keys(camera.state.remote).length > 0;
  // Voice with cameras and nobody streaming: the faces are the content, the chat is one line.
  const moment: StageMoment = watch
    ? wide
      ? 'watchWide'
      : 'watch'
    : cameraOn && streams.length === 0
      ? 'faces'
      : 'room';
  const phoneChat =
    phone && sideChat && (typing || ((chatChoice[moment] ?? CHAT_DEFAULT[moment]) && !goLiveOpen));
  const showChat = (shown: boolean) => {
    if (shown) setGoLiveOpen(false);
    setChatChoice((choice) => ({ ...choice, [moment]: shown }));
  };
  // Short of space: the chat's title goes first, then the strip becomes a row of photos.
  const rem = frameSize.height / rootFontSize() + (watch ? 0 : HEADER_REM);
  const short = (limit: number) =>
    phone && !wide && !typing && streams.length > 0 && frameSize.height > 0 && rem < limit;
  const inVoiceHere = capabilities.voice && voice.state.phase !== 'idle' && voice.client !== null;
  const phonePeople: PhoneStageProps['people'] = typing
    ? 'none'
    : wide
      ? watch && !phoneChat
        ? 'none'
        : watch
          ? 'strip'
          : 'grid'
      : !phoneChat
        ? 'grid'
        : // Out of voice, who is in it is in the row at the bottom.
          !inVoiceHere && !cameraOn
          ? 'none'
          : // A face made large stays, in a lower strip.
            short(STRIP_MIN_REM) && camera.state.enlarged === null
            ? 'photos'
            : 'strip';
  const watched = streams.find((s) => s.id === watch);
  const others = watch ? streams.filter((s) => s.id !== watch).length : 0;
  // Leaving costs something only with a slot that others want.
  const costly =
    watched !== undefined &&
    state.access[watched.id]?.kind === 'granted' &&
    (watched.viewers.used >= watched.viewers.limit || (watched.queueLength ?? 0) > 0);
  const leaveRoom = () => parent?.link && void navigate(parent.link);
  const stopWatching = () => (costly ? setSheet({ kind: 'stop' }) : openStream(null));
  // An offered slot has the line to itself: it is held for 30 s.
  const offered = watch !== undefined && state.access[watch]?.kind === 'offer';
  const moreStreams = others > 0 && !offered && (
    <Button
      variant="outline"
      className={cn(
        'h-auto min-h-11 shrink-0 rounded-full px-3 [&_svg]:size-4.5!',
        wide ? 'border-transparent bg-player/60' : 'bg-card',
      )}
      onClick={open.streams}
      aria-haspopup="dialog"
      aria-label={t('room.phone.moreLive', { count: others })}
      data-testid="more-streams"
    >
      <BroadcastIcon aria-hidden />
      {/* With larger letters the number alone, so the streamer's name keeps its place. */}
      {rootFontSize() > 18 ? others : t('room.phone.more', { count: others })}
    </Button>
  );
  // Sideways the chat opens beside the stage, from the video or from the header.
  const chatButton = wide && sideChat && !phoneChat && (
    <VideoButton
      onClick={() => showChat(true)}
      aria-label={
        chat.state.unread > 0
          ? `${t('chat.open')} (${t('chat.unread', { count: chat.state.unread })})`
          : t('chat.open')
      }
      data-testid="chat-toggle"
    >
      <ChatCircleIcon />
      {chat.state.unread > 0 && (
        <Badge variant="secondary" className="absolute top-0.5 -right-1 h-5 px-1.5">
          {unreadLabel(chat.state.unread)}
        </Badge>
      )}
    </VideoButton>
  );
  const phoneMenu = <MenuButton onClick={open.menu} />;
  const voiceDock = inVoiceHere && voice.client && (
    <VoiceDock
      client={voice.client}
      state={voice.state}
      camera={cameraBar}
      roomName={name}
      onOptions={open.voice}
      onLeave={() => sessions.leave()}
    />
  );
  // In voice in another room, that room's controls: over the video there is no other place.
  const elsewhere = activeVoice !== null && activeVoice.session.roomId !== roomId;
  const talking: VoiceDockProps | null =
    inVoiceHere && voice.client
      ? { client: voice.client, state: voice.state, camera: cameraBar }
      : elsewhere
        ? {
            client: activeVoice.session.parts.voice,
            state: activeVoice.voice,
            camera: activeVoice.camera && {
              client: activeVoice.session.parts.camera,
              state: activeVoice.camera,
              allowed: activeVoice.room.you?.permissions.canUseCamera === true,
            },
          }
        : null;
  const voiceOverVideo = talking && <VoiceVideoButtons {...talking} onOptions={open.voice} />;
  const phoneWatch: PhoneWatch | undefined = phone
    ? {
        wide,
        room: name,
        back: (
          <VideoButton
            onClick={leaveRoom}
            aria-label={
              parent?.label === undefined
                ? t('app.breadcrumb.back')
                : t('app.breadcrumb.backTo', { name: parent.label })
            }
            data-testid="leave-room"
          >
            <ArrowLeftIcon />
          </VideoButton>
        ),
        actions: typing ? null : (
          <>
            {moreStreams}
            {chatButton}
          </>
        ),
        // With the chat open they sit under the video, beside the people of this room's voice.
        voice: phoneChat && inVoiceHere ? null : voiceOverVideo,
        onStop: stopWatching,
        height:
          typing && !wide
            ? // 202 px of a 360 px phone, down to 120 when the keyboard leaves little.
              `max(120px, min(56.25vw, ${keyboard.height - 250}px))`
            : undefined,
        line:
          wide || typing ? null : (
            <>
              {moreStreams}
              {phoneMenu}
            </>
          ),
      }
    : undefined;
  const phoneStage: PhoneStageProps | null = phone
    ? {
        wide,
        compact: short(TITLE_MIN_REM),
        streams: capabilities.stream && !typing,
        idle: moment !== 'faces' && phoneChat,
        beside: wide && watch && phoneChat && inVoiceHere ? voiceOverVideo : null,
        people: phonePeople,
        // Your own tile has nothing to set but your voice.
        onPerson: (userId) =>
          userId !== selfId ? open.person(userId) : inVoiceHere && open.voice(),
        onPeople: open.people,
      }
    : null;
  const codeOf = state.status !== 'ended' ? (info?.code ?? null) : null;
  const phoneHeader = !phone ? undefined : watch || typing ? null : (
    <PhoneHeader
      title={name}
      subtitle={
        expiresAt !== null ? <Countdown expiresAt={expiresAt} /> : (trailSpace?.name ?? null)
      }
      parent={parent}
      here={state.members.length}
      actions={chatButton}
      onPeople={open.people}
      onMenu={open.menu}
    />
  );

  // In voice in another room, that room's bar shows above this one's way in.
  const phoneBottom = (
    <div className="shrink-0 pb-[env(safe-area-inset-bottom)] empty:pb-2" data-testid="room-bottom">
      <MiniPlayer />
      {elsewhere && !away?.withVoice && <VoiceConnected variant="bar" />}
      {voiceDock ||
        (capabilities.voice && (
          <>
            <VoiceNotes client={voice.client} state={voice.state} camera={cameraBar} />
            <JoinDock people={people} onPeople={open.people}>
              {(canJoinVoice || state.status !== 'open') && join}
            </JoinDock>
          </>
        ))}
    </div>
  );
  const manageRoom = info && manage ? info : null;
  const phoneSheets = (
    <>
      <StreamsSheet
        open={sheet?.kind === 'streams'}
        onClose={closeSheet}
        room={name}
        streams={streams}
        watching={watch ?? null}
        onSwitch={(streamId) => {
          closeSheet();
          openStream(streamId);
        }}
        onQueue={open.queue}
      />
      <AskSheet
        open={sheet?.kind === 'stop'}
        onClose={closeSheet}
        title={t('room.phone.stopTitle')}
        body={
          watched?.queueLength
            ? t('room.phone.stopWaiting', { count: watched.queueLength })
            : t('room.phone.stopFull')
        }
        stay={t('player.stillWatching.continue')}
        go={t('player.stillWatching.stop')}
        destructive
        onGo={() => {
          closeSheet();
          openStream(null);
        }}
      />
      <AskSheet
        open={sheet?.kind === 'queue'}
        onClose={closeSheet}
        title={t('room.phone.queueTitle')}
        body={t('room.phone.queueBody', { name: watched?.name ?? t('player.someone') })}
        stay={t('player.stillWatching.continue')}
        go={t('player.queue.join')}
        onGo={() => {
          closeSheet();
          if (sheet?.kind !== 'queue') return;
          queueFor.current = sheet.streamId;
          openStream(sheet.streamId);
        }}
      />
      <PeopleSheet
        open={sheet?.kind === 'people'}
        onClose={closeSheet}
        members={state.members}
        people={capabilities.voice ? people : null}
        streamers={new Set(state.streams.map((s) => s.userId))}
        onPerson={open.person}
      />
      <PersonSheet
        open={sheet?.kind === 'person'}
        onClose={closeSheet}
        userId={sheet?.kind === 'person' ? sheet.userId : ''}
        people={people}
        cameras={cameraBar ? { client: camera.client, state: camera.state } : null}
      />
      <MenuSheet
        open={sheet?.kind === 'menu'}
        onClose={closeSheet}
        title={name}
        subtitle={trailSpace?.name ?? null}
        here={state.members.length}
        code={codeOf}
        onPeople={open.people}
        onGoLive={
          canGoLive
            ? () => {
                closeSheet();
                setGoLiveOpen(true);
              }
            : null
        }
        features={
          manageRoom && isManager(role)
            ? (row) => (
                <RoomFeaturesDialog
                  key={JSON.stringify(manageRoom.settings.capabilities)}
                  room={manageRoom}
                  space={space}
                  liveStreams={state.streams.length}
                  trigger={row}
                />
              )
            : null
        }
        access={
          manageRoom?.visibility === 'restricted'
            ? (row) => <RoomAccessDialog room={manageRoom} trigger={row} />
            : null
        }
        archive={
          manageRoom && {
            label: t(`room.${manageRoom.kind === 'quick' ? 'end' : 'archive'}.action`),
            dialog: (row) => <ArchiveRoomButton room={manageRoom} space={space} trigger={row} />,
          }
        }
      />
      <BottomSheet
        open={sheet?.kind === 'voice' && talking !== null}
        onOpenChange={(open) => !open && closeSheet()}
        title={
          elsewhere
            ? t('voice.session.label', { room: activeVoice.session.name })
            : t('voice.options.title')
        }
      >
        {/* Sideways there is no row to say what is wrong with the microphone or the camera. */}
        {wide && (
          <div className="-mx-4 empty:hidden">
            {talking && <VoiceNotes client={null} state={talking.state} camera={talking.camera} />}
          </div>
        )}
        {talking && (
          <VoiceOptions
            {...talking}
            leave={
              wide
                ? () => {
                    closeSheet();
                    sessions.leave();
                  }
                : null
            }
          />
        )}
      </BottomSheet>
    </>
  );

  return (
    <Page
      title={name}
      titleActions={titleActions}
      breadcrumbs={trail}
      fill
      {...(phoneHeader !== undefined ? { phoneHeader, bodyRef: frame } : {})}
      description={
        info?.kind === 'quick'
          ? t('room.quickIntro', { code: quickCode(info) })
          : capabilities.stream
            ? t('room.intro')
            : t(`room.layout.${channelKind(capabilities)}.description`)
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <PresenceButton state={state} selfId={selfId} />
          {info?.code && state.status !== 'ended' && <RoomCode code={info.code} />}
          {expiresAt !== null && (
            <Badge variant="outline">
              <Countdown expiresAt={expiresAt} />
            </Badge>
          )}
          {info && manage && isManager(role) && (
            <RoomFeaturesDialog
              key={JSON.stringify(info.settings.capabilities)}
              room={info}
              space={space}
              liveStreams={state.streams.length}
            />
          )}
          {info && manage && info.visibility === 'restricted' && <RoomAccessDialog room={info} />}
          {info && manage && <ArchiveRoomButton room={info} space={space} />}
        </div>
      }
    >
      <div className={phone ? 'px-2 *:mb-2 empty:hidden' : 'contents'}>
        <ConnectionBanner state={state} reconnect={reconnect} space={space} />
      </div>
      {/* The stage (streams and people as tiles, or the one being watched big) on the left and
          the chat on the right on desktop; one column below 1024 px. The page is as tall as the
          screen: the stage scrolls inside its column and the chat's messages inside the chat, so
          the page itself never grows. The main column and the player in it keep their place in
          the tree at every width, so a resize or a phone turned sideways does not reconnect the
          stream. */}
      <div
        className={cn(
          phone
            ? cn('flex min-h-0 flex-1', wide ? 'flex-row' : 'flex-col')
            : cn(
                'grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-6',
                chatPanelShown && 'grid-cols-[minmax(0,1fr)_22.5rem]',
              ),
        )}
        data-layout={layout}
        data-testid="room-body"
      >
        <div
          className={cn(
            'flex min-h-0 min-w-0 flex-col',
            !phone && 'gap-3',
            // Upright, the chat takes what the stage leaves; alone, the stage takes it all.
            phone && (wide ? !typing && 'flex-1' : !phoneChat && 'flex-1'),
            phone && wide && watch && 'dark bg-player text-player-foreground',
            phone && wide && watch && phoneChat && 'pl-[env(safe-area-inset-left)]',
          )}
          // Typing sideways: the video as wide as the keyboard leaves it tall.
          style={
            typing && wide ? { width: `min(55%, ${(keyboard.height * 16) / 9}px)` } : undefined
          }
          data-testid="room-main"
          data-rtc={fake ? 'fake' : rtc.status}
        >
          <div
            className={
              phone
                ? cn('flex min-h-0 flex-col overflow-y-auto', (wide || !phoneChat) && 'flex-1')
                : '-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 pb-1'
            }
            data-testid="room-scroll"
          >
            {hasStage ? (
              <RoomStage
                streams={streams}
                people={capabilities.voice ? people : null}
                cameras={cameraBar ? { client: camera.client, state: camera.state } : null}
                focusId={watch ?? null}
                focus={
                  watch ? (
                    <WatchStage
                      target={{
                        session,
                        streamId: watch,
                        actions: watchActions,
                        factory: mediaFactory,
                      }}
                      view={{
                        theater,
                        onTheaterChange: setTheater,
                        onClose: () => openStream(null),
                        pointer,
                        phone: phoneWatch,
                      }}
                    />
                  ) : null
                }
                large={!capabilities.stream}
                onWatch={openStream}
                onHover={prepuller ? hoverStream : undefined}
                empty={
                  capabilities.stream
                    ? {
                        title: t('room.empty.title'),
                        description: t(
                          capabilities.voice && !phone
                            ? 'room.stage.emptyBoth'
                            : 'room.empty.description',
                        ),
                      }
                    : { title: t('room.stage.emptyVoice'), description: t('room.stage.joinHint') }
                }
                emptyAction={stageEmpty && !phone ? join : null}
                phone={phoneStage}
              />
            ) : capabilities.text ? (
              <ChatPanel
                {...chatProps}
                variant="page"
                className={cn('h-auto min-h-0 flex-1', phone && 'mx-2')}
                phone={phone ? { title: !typing } : undefined}
              />
            ) : (
              <ChannelLayout kind={channelKind(capabilities)} state={state} />
            )}
            {/* The Go live panel opens from the header; while live, the live controls. */}
            {capabilities.stream && state.status === 'open' && (
              <div
                ref={goLiveRef}
                className={cn(
                  'empty:hidden',
                  phone && 'px-2 pb-2',
                  (typing || (phone && wide && watch)) && 'hidden',
                )}
              >
                <GoLiveArea
                  roomId={roomId}
                  settings={state.settings}
                  canStream={state.you?.permissions.canStream ?? false}
                  open={goLiveOpen}
                  onOpenChange={setGoLiveOpen}
                  pings={{ streams: state.streams, selfId: state.you?.userId ?? '', pointer }}
                  browser={browserContext}
                />
              </div>
            )}
          </div>
          {/* Join voice under the tiles, always in sight. */}
          {join && !stageEmpty && !phone && (
            <div className="flex shrink-0 justify-center">{join}</div>
          )}
          {/* What is going on in voice: the status line, "you're on camera", the notices. */}
          {capabilities.voice && !phone && (
            <VoiceBar
              client={voice.client}
              state={voice.state}
              canJoin={canJoinVoice}
              camera={cameraBar}
              onJoin={joinVoice}
              docked
              panel
              className="max-h-[40%] shrink-0 overflow-y-auto"
            />
          )}
          {phone && wide && !watch && phoneBottom}
        </div>
        {phoneChat && (
          <aside
            className={cn(
              'flex min-h-0 min-w-0 flex-col',
              wide
                ? cn(
                    'pr-[env(safe-area-inset-right)]',
                    typing ? 'flex-1' : 'w-[35%] min-w-66 shrink-0',
                  )
                : cn('flex-[1_0_8rem] px-2', typing && 'py-1.5'),
            )}
            aria-label={t('chat.title')}
          >
            <ChatPanel
              {...chatProps}
              variant="panel"
              className={cn(
                'h-auto min-h-0 flex-1',
                wide && 'rounded-none border-y-0 border-r-0 pb-[env(safe-area-inset-bottom)]',
              )}
              {...(wide && !typing ? { onClose: () => showChat(false) } : {})}
              phone={{
                title: !typing && !short(TITLE_MIN_REM),
                ...(wide ? {} : { onCollapse: () => showChat(false) }),
                lead:
                  typing && talking ? (
                    <MicButton client={talking.client} state={talking.state} surface="video" />
                  ) : null,
              }}
            />
          </aside>
        )}
        {phone && !wide && sideChat && !phoneChat && (
          <ChatLine state={chat.state} members={state.members} onOpen={() => showChat(true)} />
        )}
        {chatPanelShown && (
          <aside className="flex min-h-0 min-w-0 flex-col" aria-label={t('chat.title')}>
            <ChatPanel
              {...chatProps}
              variant="panel"
              className="h-auto min-h-0 flex-1"
              onClose={() => setChatShown(false)}
            />
          </aside>
        )}
      </div>
      {phone && !wide && !typing && phoneBottom}
      {phone && phoneSheets}
      {sideChat && !phone && layout !== 'desktop' && (
        <ChatSlideOver open={chatOpen} onOpenChange={setChatOpen}>
          <ChatPanel {...chatProps} variant="sheet" onClose={() => setChatOpen(false)} />
        </ChatSlideOver>
      )}
    </Page>
  );
}

const PHONE_ERROR = { bodyClassName: 'px-2' };

/** What the phone's stage shows, for whether the chat starts open. */
type StageMoment = 'watch' | 'watchWide' | 'faces' | 'room';
const CHAT_DEFAULT: Record<StageMoment, boolean> = {
  watch: true,
  watchWide: false,
  faces: false,
  room: true,
};

// How tall the room must be (in rem, so larger letters count) to keep the chat's title and the
// strip of cameras, from the top of the header to the end of the voice row. 46 rem is 736 px: an installed app on a 360 x 800 phone has 756, a browser tab
// with its address bar about 700.
const TITLE_MIN_REM = 46;
const STRIP_MIN_REM = 45;
const HEADER_REM = 3.5;
const rootFontSize = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

/**
 * What lies outside the phone's room: the system bar above it (black over the video, the page's own
 * colour otherwise), where the toasts show, and fullscreen, which ends with the video.
 */
function usePhoneSurroundings(phone: boolean, watching: boolean): void {
  useEffect(() => {
    if (!phone || !watching) return;
    const root = document.documentElement;
    root.style.setProperty('--phone-toast-top', 'calc(56.25vw + 0.5rem)');
    return () => {
      root.style.removeProperty('--phone-toast-top');
      if (document.fullscreenElement === root)
        void document.exitFullscreen().catch(() => undefined);
    };
  }, [phone, watching]);
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!phone || !meta) return;
    const before = meta.content;
    meta.content = watching ? '#000000' : getComputedStyle(document.body).backgroundColor;
    return () => {
      meta.content = before;
    };
  }, [phone, watching]);
}

/** The room's page: by slugs in its space, else by id. */
function roomLink(space: Space | null, room: Room | undefined, roomId: string): RoomLink {
  return space && room
    ? { to: '/s/$spaceSlug/r/$roomSlug', params: { spaceSlug: space.slug, roomSlug: room.slug } }
    : { to: '/rooms/$roomId', params: { roomId } };
}

type ChannelKind = 'voice' | 'text' | 'none';
const VOICE = 'voice';
const TEXT = 'text';

/** What a room without stream or voice shows: the chat, else nothing usable. */
const channelKind = (c: RoomCapabilities): ChannelKind =>
  c.voice ? VOICE : c.text ? TEXT : 'none';

const PANEL_ICONS: Record<ChannelKind, Icon> = {
  voice: MicrophoneIcon,
  text: ChatsIcon,
  none: ProhibitIcon,
};

/** Permissions.canJoinVoice (protocol 1.10); an older server leaves it out. */
const canJoinVoiceOf = (you: You | null): boolean =>
  you !== null && you.permissions.canJoinVoice !== false;

/**
 * When the space or the platform no longer allows anything the room has: an explanation.
 */
function ChannelLayout({ kind }: { kind: ChannelKind; state: RoomState }) {
  const { t } = useTranslation();
  const LayoutIcon = PANEL_ICONS[kind];
  return (
    <section
      className="flex min-h-64 flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-6 text-center"
      aria-labelledby="room-channel"
      data-testid={`room-layout-${kind}`}
    >
      <LayoutIcon className="size-8 text-muted-foreground" aria-hidden />
      <div className="flex flex-col items-center gap-1">
        <h2 id="room-channel" className="flex items-center gap-2 text-lg font-semibold">
          {t(`room.layout.${kind}.title`)}
        </h2>
        <p className="max-w-prose text-[0.9375rem] text-muted-foreground">
          {t(`room.layout.${kind}.description`)}
        </p>
      </div>
    </section>
  );
}

/** Connecting, reconnecting and every way the connection can end (PROTOCOL 5, PLANO 10). */
function ConnectionBanner({
  state,
  reconnect,
  space,
}: {
  state: RoomState;
  reconnect: () => void;
  space: Space | null;
}) {
  const { t } = useTranslation();
  if (state.status === 'connecting') {
    return (
      <Alert>
        <Spinner aria-hidden />
        <AlertTitle>{t('room.connection.connecting')}</AlertTitle>
      </Alert>
    );
  }
  if (state.status === 'reconnecting') {
    return (
      <Alert>
        <WifiSlashIcon />
        <AlertTitle>
          {state.quotaBrake
            ? t('room.connection.quotaBrake')
            : state.quotaExceeded
              ? t('room.connection.quotaExceeded')
              : t('room.connection.reconnecting')}
        </AlertTitle>
        <AlertDescription>
          {state.quotaBrake
            ? t('room.connection.quotaBrakeHint')
            : state.quotaExceeded
              ? t('room.connection.quotaExceededHint')
              : t('room.connection.reconnectingHint')}
        </AlertDescription>
        <AlertAction>
          <Button variant="outline" onClick={reconnect}>
            {t('room.connection.retryNow')}
          </Button>
        </AlertAction>
      </Alert>
    );
  }
  if (state.status !== 'ended' || !state.ended) return null;
  const ended = state.ended;
  const toSpaces = (
    <Button variant="outline" asChild>
      <Link to="/spaces">{t('invite.toSpaces')}</Link>
    </Button>
  );
  const back = space ? (
    <Button variant="outline" asChild>
      <Link to="/s/$spaceSlug" params={{ spaceSlug: space.slug }}>
        {t('room.backToSpace', { space: space.name })}
      </Link>
    </Button>
  ) : (
    toSpaces
  );
  switch (ended.kind) {
    case 'replaced':
      return (
        <Alert>
          <PlugsIcon />
          <AlertTitle>{t('room.connection.replaced')}</AlertTitle>
          <AlertDescription>{t('room.connection.replacedHint')}</AlertDescription>
          <AlertAction>
            <Button variant="outline" onClick={reconnect}>
              {t('room.connection.useHere')}
            </Button>
          </AlertAction>
        </Alert>
      );
    case 'reload':
      return (
        <Alert variant="destructive">
          <ArrowClockwiseIcon />
          <AlertTitle>{t('room.connection.reload')}</AlertTitle>
          <AlertDescription>{t('errors.protocol_unsupported')}</AlertDescription>
          <AlertAction>
            <Button variant="outline" onClick={() => window.location.reload()}>
              {t('room.connection.reloadAction')}
            </Button>
          </AlertAction>
        </Alert>
      );
    case 'kicked':
      return (
        <Alert variant="destructive">
          <SignOutIcon />
          <AlertTitle>{t('room.connection.kicked')}</AlertTitle>
          <AlertDescription>{t(`room.kickReason.${ended.reason}`)}</AlertDescription>
          {/* The space may be out of reach now (removed, banned). */}
          <AlertAction>{toSpaces}</AlertAction>
        </Alert>
      );
    case 'closed':
      return (
        <Alert>
          <ArchiveIcon />
          <AlertTitle>{t('room.connection.closed')}</AlertTitle>
          <AlertDescription>{t(`room.closeReason.${ended.reason}`)}</AlertDescription>
          <AlertAction>{back}</AlertAction>
        </Alert>
      );
    case 'forbidden':
    case 'unauthenticated':
      return (
        <Alert variant="destructive">
          <SignOutIcon />
          <AlertTitle>{t('room.connection.noAccess')}</AlertTitle>
          <AlertDescription>
            {t(ended.kind === 'forbidden' ? 'errors.forbidden' : 'errors.unauthenticated')}
          </AlertDescription>
          <AlertAction>{back}</AlertAction>
        </Alert>
      );
  }
}

function ArchiveRoomButton({
  room,
  space,
  trigger,
}: {
  room: Room;
  space: Space | null;
  /** What opens it (the phone's room menu has a row); a button by default. */
  trigger?: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const archive = useArchiveRoom(room);
  const kind = room.kind === 'quick' ? 'end' : 'archive';
  const leave = () =>
    void navigate(
      space ? { to: '/s/$spaceSlug', params: { spaceSlug: space.slug } } : { to: '/spaces' },
    );
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline">
            <ArchiveIcon data-icon="inline-start" />
            {t(`room.${kind}.action`)}
          </Button>
        )}
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{t(`room.${kind}.title`, { name: room.name })}</AlertDialogTitle>
          <AlertDialogDescription>{t(`room.${kind}.description`)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() =>
              archive.mutate(undefined, {
                onSuccess: leave,
                onError: (error) => toast.error(translateError(errorBodyOf(error), t)),
              })
            }
          >
            {t(`room.${kind}.action`)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// SPDX-License-Identifier: AGPL-3.0-only
import { capabilitiesOf, unreadLabel } from '@openlive/client';
import { CaretDown, ChatCircle, SlidersHorizontal, Users, X } from 'phosphor-react-native';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AppState,
  BackHandler,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatPanel, ChatPeek, createDraft } from '../components/ChatPanel.tsx';
import { OfflineHint } from '../components/OfflineHint.tsx';
import { Avatar, AvatarSourceProvider, Banner, Body, Button } from '../components/ui.tsx';
import { Badge, IconButton, Sheet, SheetClearContext, TopBar } from '../components/ui/index.ts';
import { useApi, useAuthHeaders, useRoom } from '../hooks.ts';
import i18n from '../i18n/index.ts';
import { fitRoom } from '../lib/room-layout.ts';
import { endedText, roomNotice, streamCards } from '../lib/room-view.ts';
import type { SavedInstance } from '../lib/storage.ts';
import { setChatOpen } from '../notices/notify.ts';
import { useRoomNotices } from '../notices/watchers.tsx';
import { VIDEO } from '../player/colors.ts';
import type { WatchSnapshot } from '../player/controller.ts';
import { useWatchSession, useWatchSnapshot, watchHost } from '../player/host.ts';
import { QualitySheet } from '../player/QualitySheet.tsx';
import type { RnSource } from '../player/rtc.ts';
import { stopCosts } from '../player/view.ts';
import { WatchStage } from '../player/WatchStage.tsx';
import { useSpace } from '../space-queries.ts';
import { useInstances } from '../state.tsx';
import { font, useTheme } from '../theme.ts';
import { useRoomVoice } from '../voice/hooks.ts';
import { CallStage, useStageSize } from '../voice/ui/CallStage.tsx';
import { PeoplePhotos, PeopleStrip } from '../voice/ui/PeopleStrip.tsx';
import { PersonSheet } from '../voice/ui/PersonSheet.tsx';
import {
  CameraButton,
  MicButton,
  NoteLine,
  useVoiceUi,
  VoiceDock,
} from '../voice/ui/VoiceDock.tsx';
import { VoiceOptionsSheet } from '../voice/ui/VoiceOptionsSheet.tsx';
import { PeopleSheet, usePersonStatus } from './room/PeopleSheet.tsx';
import { RoomMenu } from './room/RoomMenu.tsx';
import {
  MoreButton,
  MoreStreams,
  NobodyLive,
  previewOf,
  StreamHero,
  StreamsSheet,
} from './room/Streams.tsx';

const NO_TOUCH = 'none';
const TOP_BAR = 56;
/** The chat's column in landscape, and what stays under the video beside it. */
const SIDE_CHAT = 280;
const SIDE_STRIP = 72;
/** Clear of the gesture area and the rounded corners, where the phone reports nothing. */
const EDGE = 20;

type RoomSheet = 'people' | 'streams' | 'quality' | 'stop' | 'voice' | { person: string } | null;

/** How much of the bottom of the window the keyboard covers; 0 while closed. */
function useKeyboard(): number {
  const { height } = useWindowDimensions();
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setTop(e.endCoordinates.screenY));
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      setTop(null);
      // Back closes the keyboard and leaves the field focused: it looks as if still typing.
      Keyboard.dismiss();
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return top === null ? 0 : Math.max(0, height - top);
}

/**
 * A room, in one vertical order whatever is going on: the stage on top (a live stream, or the
 * faces), the people in voice in a strip, the chat, and the voice bar under the thumb. In
 * landscape the video fills the screen and the chat opens beside it. Watching is the app's
 * (player/host.ts) and so is voice (voice/host.ts); this screen decides who gets the space.
 */
export function RoomScreen({
  instance,
  spaceId,
  roomId,
  roomName,
  onBack,
}: {
  instance: SavedInstance;
  spaceId: string;
  roomId: string;
  roomName: string;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { origin } = instance;
  const { expired } = useInstances();
  const api = useApi(origin);
  const { connection, chat, room, chatState, roomStale } = useRoom(api, origin, roomId);
  // The room's voice: its own socket and SFU session, held while this screen shows the room and
  // after it (the call goes on; see voice/host.ts).
  const voice = useRoomVoice(
    roomId,
    { origin, spaceId, roomName, serverName: instance.name },
    room.settings,
  );
  const ui = useVoiceUi(voice);
  const headers = useAuthHeaders(api);
  const space = useSpace(origin, spaceId);
  const [sheet, setSheet] = useState<RoomSheet>(null);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (s) => setForeground(s === 'active'));
    return () => subscription.remove();
  }, []);

  // The stream being watched, when it is one of this room's.
  const active = useWatchSession();
  const session =
    active?.target.origin === origin && active.target.roomId === roomId ? active : null;
  const watch = useWatchSnapshot(session);
  const open = (streamId: string, joinQueue = false) => {
    setSheet(null);
    watchHost.open({ origin, roomId, streamId, joinQueue }, (o) => void expired(o));
  };
  // Leaving the room stops the stream, until the mini player takes it over: then this goes.
  useEffect(() => () => watchHost.close(), []);
  // Touches and typing anywhere in the room are activity for "Still watching?" (ADR 0060).
  const onActivity = useCallback(() => session?.controller.activity(), [session]);

  const cards = useMemo(
    () => streamCards(room.streams, room.members, room.viewers),
    [room.streams, room.viewers, room.members],
  );
  const streamers = useMemo(() => new Set(room.streams.map((s) => s.userId)), [room.streams]);
  const statusOf = usePersonStatus(voice, streamers);

  // What shows. `chatChoice`: the chat opened or folded by hand, while in voice.
  const [chatChoice, setChatChoice] = useState<'open' | 'folded' | null>(null);
  const [sideChat, setSideChat] = useState(false);
  const [draft] = useState(createDraft);
  const keyboard = useKeyboard();
  const online = room.status === 'open';
  const watching = session !== null && watch !== null;
  const landscape = watching && window.width > window.height;
  // Until the room answers, its saved settings tell; without them, a chat that is loading.
  const hasChat =
    chat !== null &&
    (online ? chatState.status !== 'off' : !room.settings || capabilitiesOf(room.settings).text);
  const participants = voice.room.voice.participants;
  const cameras =
    voice.hasCamera &&
    (voice.camera.preview !== null || Object.keys(voice.camera.remote).length > 0);
  // The faces are the content while nobody streams; the chat folds to one line.
  const folded =
    voice.inVoice &&
    keyboard === 0 &&
    (chatChoice ? chatChoice === 'folded' : cameras && cards.length === 0 && !watching);
  const chatShown = hasChat && (landscape ? sideChat : !folded);
  const typing = keyboard > 0 && chatShown;
  // Android usually closes the keyboard itself, but the first Back after opening it can come
  // through to the app, which would leave the room.
  useEffect(() => {
    if (!typing) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      Keyboard.dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [typing]);
  const faces = !landscape && !chatShown && voice.hasVoice && participants.length > 0;
  // The empty stage is one line, and none while people talk or where nobody can stream.
  const nobodyLive =
    !watching && cards.length === 0 && !voice.inVoice && capabilitiesOf(room.settings).stream;
  const dock = voice.hasVoice && (online || voice.inVoice);

  // Messages count as read while the chat is in front of the reader, and its mentions need no
  // toast then.
  const reading = chatShown && foreground;
  useEffect(() => {
    chat?.setActive(reading);
    return () => chat?.setActive(false);
  }, [chat, reading]);
  useEffect(() => {
    if (!reading) return;
    setChatOpen(roomId);
    return () => setChatOpen(null);
  }, [roomId, reading]);

  // The room's cues and toasts (streams, viewers, slots) from this screen's socket; a room with
  // voice has its voice socket's watcher already.
  const target = useMemo(
    () => ({ origin, spaceId, roomId, roomName }),
    [origin, spaceId, roomId, roomName],
  );
  useRoomNotices(connection, !voice.hasVoice, target, t);

  const [stateHeight, setStateHeight] = useState(0);
  const [onStage, stage] = useStageSize();
  // The bar of a voice in another room (App.tsx) sits under this screen and takes from it. While
  // the phone turns, the last measure is of the other orientation: the window stands in.
  const [onArea, area] = useStageSize();
  const measured = Math.abs(area.width - window.width) < 2;
  const areaHeight = measured ? area.height : window.height;
  const bottom = Math.max(
    0,
    (typing ? keyboard : insets.bottom) - Math.round(window.height - areaHeight),
  );
  const fit = fitRoom({
    height: areaHeight - insets.top - bottom - (watching ? 0 : TOP_BAR),
    width: window.width,
    fontScale: window.fontScale,
    stage: watching ? 'video' : cards.length > 0 ? 'preview' : nobodyLive ? 'line' : 'none',
    stateHeight,
    typing,
    chat: chatShown,
    people: voice.inVoice,
    moreStreams: !watching && cards.length > 1,
    dock,
    // "Connecting" lasts a moment: it takes from the messages, and the strip does not jump.
    note: ui.note !== null && !ui.note.busy,
  });
  // The video's box. Landscape: the whole screen, or what the chat's column leaves.
  const free = window.width - insets.left;
  const sideHeight = areaHeight - bottom;
  const video = !landscape
    ? { width: window.width, height: fit.stage }
    : !chatShown
      ? { width: window.width, height: areaHeight }
      : typing
        ? { width: Math.min(free * 0.5, (sideHeight * 16) / 9), height: sideHeight }
        : {
            width: free - SIDE_CHAT - insets.right,
            height: Math.min(
              ((free - SIDE_CHAT - insets.right) * 9) / 16,
              areaHeight - (voice.inVoice ? SIDE_STRIP + EDGE : 0),
            ),
          };
  const full = landscape && !chatShown;
  const edges = full
    ? {
        top: Math.max(insets.top, 8),
        bottom: Math.max(insets.bottom, EDGE),
        left: Math.max(insets.left + 4, EDGE),
        right: Math.max(insets.right + 4, EDGE),
      }
    : { top: 2, bottom: 2, left: 4, right: 4 };

  const title = room.room?.name ?? roomName;
  const spaceName = space.data?.name;
  const previews = { origin, headers };
  const current = session?.target.streamId;
  // While a slot is held for 30 s, nothing competes with taking it.
  const others = watch?.access?.kind === 'offer' ? [] : cards.filter((c) => c.streamId !== current);
  const onPerson = (person: string) => {
    if (voice.inVoice) setSheet({ person });
  };
  const closeSheet = () => setSheet(null);
  const showPeople = () => setSheet('people');
  const showVoice = () => setSheet('voice');
  const showStreams = () => setSheet('streams');
  const showQuality = () => setSheet('quality');
  const foldChat = () => setChatChoice('folded');
  const openChat = () => setChatChoice('open');
  // The X asks only when coming back would mean the queue.
  const stop = () => (watch && stopCosts(watch) ? setSheet('stop') : watchHost.close());
  const menu = (size: 48 | 44) => (
    <RoomMenu
      origin={origin}
      spaceId={spaceId}
      roomId={roomId}
      title={title}
      spaceName={spaceName}
      here={room.members.length}
      role={room.you?.role}
      ended={room.status === 'ended'}
      liveStreams={room.streams.length}
      size={size}
      onPeople={showPeople}
      onClosed={onBack}
    />
  );
  const voiceOverVideo = (
    <>
      <MicButton ui={ui} onVideo />
      <CameraButton ui={ui} onVideo />
      <IconButton
        icon={SlidersHorizontal}
        label={t('mobile.voice.optionsLandscape')}
        color={VIDEO.foreground}
        onPress={showVoice}
      />
    </>
  );
  const strip = (background: string) => (
    <PeopleStrip v={voice} background={background} onPerson={onPerson} />
  );

  return (
    <AvatarSourceProvider origin={origin} headers={headers}>
      <SheetClearContext.Provider
        value={landscape ? window.height : watching ? insets.top + fit.stage : 0}
      >
        <View
          onTouchStart={onActivity}
          onLayout={onArea}
          style={[
            styles.fill,
            {
              flexDirection: landscape ? 'row' : 'column',
              backgroundColor: landscape ? VIDEO.background : colors.background,
              paddingBottom: landscape && !typing ? 0 : bottom,
            },
          ]}
        >
          {/* The stage and the chat keep their place in the tree, so turning the phone redraws
              neither the video nor what is being written. */}
          {watching ? (
            <View
              key="stage"
              style={[
                styles.stage,
                full ? null : landscape ? { paddingLeft: insets.left } : { paddingTop: insets.top },
              ]}
            >
              <WatchStage
                session={session}
                snapshot={watch}
                width={video.width}
                height={video.height}
                landscape={landscape}
                edges={edges}
                bare={typing}
                preview={previewOf(
                  cards.find((c) => c.streamId === current),
                  previews,
                )}
                top={
                  full ? (
                    <LandscapeTitle watch={watch} roomName={title}>
                      <MoreButton onVideo count={others.length} onPress={showStreams} />
                      {hasChat ? (
                        <View>
                          <IconButton
                            icon={ChatCircle}
                            label={
                              chatState.unread > 0
                                ? `${t('mobile.chat.open')}, ${t('chat.unread', { count: chatState.unread })}`
                                : t('mobile.chat.open')
                            }
                            color={VIDEO.foreground}
                            onPress={() => setSideChat(true)}
                          />
                          {chatState.unread > 0 ? (
                            <View style={styles.unread} pointerEvents={NO_TOUCH}>
                              <Badge label={unreadLabel(chatState.unread)} tone="muted" />
                            </View>
                          ) : null}
                        </View>
                      ) : null}
                      <View style={styles.apart} />
                    </LandscapeTitle>
                  ) : undefined
                }
                voice={full && voice.inVoice ? voiceOverVideo : undefined}
                note={full && voice.inVoice && ui.note ? <NoteLine onVideo note={ui.note} /> : null}
                onStateHeight={setStateHeight}
                onBack={onBack}
                onStop={stop}
                onClose={() => watchHost.close()}
                onQuality={showQuality}
              />
              {landscape && chatShown && !typing && voice.inVoice ? (
                <View style={[styles.sideStrip, { width: video.width }]}>
                  <View style={styles.fill}>{strip(VIDEO.background)}</View>
                  {voiceOverVideo}
                </View>
              ) : null}
            </View>
          ) : (
            <View key="header" style={{ paddingTop: insets.top }}>
              <TopBar
                title={title}
                subtitle={spaceName}
                onBack={onBack}
                backTo={spaceName}
                actions={
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('room.present.title', { count: room.members.length })}
                      onPress={showPeople}
                      style={styles.here}
                    >
                      <Users size={20} color={colors.foreground} />
                      <Text style={[styles.hereText, { color: colors.foreground }]}>
                        {room.members.length}
                      </Text>
                    </Pressable>
                    {menu(48)}
                  </>
                }
              />
            </View>
          )}

          {!landscape && !typing ? (
            <View key="middle">
              {watching ? (
                <WatchLine watch={watch} roomName={title}>
                  <MoreButton count={others.length} onPress={showStreams} />
                  {menu(44)}
                </WatchLine>
              ) : null}
              <RoomBanners
                room={room}
                stale={roomStale || room.you !== null}
                onUseHere={() => connection?.reconnect()}
              />
              {watching ? null : cards[0] ? (
                <>
                  <StreamHero
                    card={cards[0]}
                    previews={previews}
                    width={window.width}
                    height={fit.stage}
                    onWatch={() => cards[0] && open(cards[0].streamId)}
                  />
                  {cards.length > 1 ? (
                    <MoreStreams
                      cards={cards.slice(1)}
                      previews={previews}
                      onWatch={(card) => open(card.streamId)}
                    />
                  ) : null}
                </>
              ) : nobodyLive ? (
                <NobodyLive online={online} />
              ) : null}
              {voice.inVoice && !faces ? (
                fit.people === 'strip' || voice.camera.enlarged !== null ? (
                  strip(colors.background)
                ) : (
                  <PeoplePhotos v={voice} onOpen={showPeople} />
                )
              ) : null}
            </View>
          ) : null}

          {faces ? (
            <View key="faces" style={styles.faces} onLayout={onStage}>
              {stage.width > 0 ? (
                <CallStage
                  participants={participants}
                  members={voice.room.members}
                  selfId={voice.room.voice.selfId ?? ''}
                  speaking={voice.voice.speaking}
                  cameras={
                    voice.hasCamera && voice.inVoice
                      ? { client: voice.session.parts.camera, state: voice.camera }
                      : null
                  }
                  width={stage.width}
                  height={stage.height}
                  onPerson={onPerson}
                />
              ) : null}
            </View>
          ) : !hasChat && !landscape ? (
            <View key="faces" style={styles.fill} />
          ) : null}

          {chatShown && chat ? (
            <View
              key="chat"
              style={[
                styles.fill,
                typing && !landscape && styles.typing,
                landscape && {
                  backgroundColor: colors.card,
                  paddingRight: insets.right,
                  paddingBottom: typing ? 0 : Math.max(insets.bottom, EDGE),
                },
              ]}
            >
              <ChatPanel
                chat={chat}
                state={chatState}
                you={room.you}
                members={room.members}
                online={online}
                quick={room.room?.kind === 'quick'}
                retentionDays={room.settings?.chatRetentionDays}
                locale={i18n.language}
                side={landscape}
                title={landscape ? !typing : fit.chatTitle}
                titleAction={
                  landscape ? (
                    <IconButton
                      icon={X}
                      size={44}
                      label={t('chat.close')}
                      onPress={() => setSideChat(false)}
                    />
                  ) : voice.inVoice ? (
                    <IconButton
                      icon={CaretDown}
                      size={44}
                      label={t('mobile.chat.fold')}
                      onPress={foldChat}
                    />
                  ) : null
                }
                besideField={typing && voice.inVoice ? <MicButton ui={ui} /> : null}
                draft={draft}
                onActivity={onActivity}
              />
            </View>
          ) : hasChat && !landscape ? (
            <ChatPeek key="peek" state={chatState} members={room.members} onOpen={openChat} />
          ) : null}

          {landscape || typing ? null : dock ? (
            <VoiceDock
              key="dock"
              ui={ui}
              primary={cards.length === 0 && !watching}
              onOptions={showVoice}
            />
          ) : (
            <View key="dock" style={styles.apart} />
          )}
        </View>

        {sheet === 'people' ? (
          <PeopleSheet
            v={voice}
            members={room.members}
            streamers={streamers}
            selfId={room.you?.userId ?? null}
            onPerson={onPerson}
            onClose={closeSheet}
          />
        ) : null}
        {sheet === 'voice' && voice.inVoice ? (
          <VoiceOptionsSheet v={voice} withCall={landscape} onClose={closeSheet} />
        ) : null}
        {sheet !== null && typeof sheet === 'object' ? (
          <PersonSheet
            v={voice}
            userId={sheet.person}
            status={[
              t('mobile.voice.voiceOnly'),
              ...participants
                .filter((p) => p.userId === sheet.person)
                .map((p) => statusOf(p).toLowerCase()),
            ]
              .filter(Boolean)
              .join(', ')}
            onClose={closeSheet}
          />
        ) : null}
        {sheet === 'quality' && session && watch ? (
          <QualitySheet
            snapshot={watch}
            onPick={(quality) => session.controller.setQuality(quality)}
            onClose={closeSheet}
          />
        ) : null}
        {sheet === 'streams' && current ? (
          <StreamsSheet
            cards={cards}
            previews={previews}
            current={current}
            roomName={title}
            onSwitch={open}
            onClose={closeSheet}
          />
        ) : null}
        <Sheet
          open={sheet === 'stop' && watching}
          grouped
          onClose={closeSheet}
          title={t('mobile.room.stopTitle')}
        >
          <Body>
            {watch?.viewers && watch.viewers.queueLength > 0
              ? t('mobile.room.stopWaiting', { count: watch.viewers.queueLength })
              : t('mobile.room.stopFull')}
          </Body>
          <View style={styles.confirm}>
            <Button
              label={t('player.stillWatching.continue')}
              variant="outline"
              onPress={closeSheet}
            />
            <Button
              label={t('player.stillWatching.stop')}
              variant="destructive"
              onPress={() => {
                closeSheet();
                watchHost.close();
              }}
            />
          </View>
        </Sheet>
      </SheetClearContext.Provider>
    </AvatarSourceProvider>
  );
}

/** Who streams, in which room and how full it is; the slot held during a queue offer. */
function useWatchText(watch: WatchSnapshot<RnSource>, roomName: string) {
  const { t } = useTranslation();
  const { viewers } = watch;
  return {
    name: watch.ownerName ?? t('player.someone'),
    line: [
      roomName,
      watch.access?.kind === 'offer'
        ? t('mobile.room.slotHeld')
        : viewers
          ? t('mobile.room.slots', { used: viewers.used, limit: viewers.limit })
          : '',
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

/** The line under the video: the room's header folds into it while watching. */
function WatchLine({
  watch,
  roomName,
  children,
}: {
  watch: WatchSnapshot<RnSource>;
  roomName: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { name, line } = useWatchText(watch, roomName);
  return (
    <View style={styles.line}>
      <Avatar name={name} url={watch.ownerAvatar} size={32} />
      <View style={styles.fill}>
        <View style={styles.nameRow}>
          <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={1}>
            {name}
          </Text>
          {watch.stream ? (
            <Badge
              label={t(watch.stream.paused ? 'mobile.room.paused' : 'mobile.space.live')}
              tone={watch.stream.paused ? 'muted' : 'live'}
            />
          ) : null}
        </View>
        <Text style={[styles.meta, { color: colors.mutedForeground }]} numberOfLines={1}>
          {line}
        </Text>
      </View>
      {children}
    </View>
  );
}

/** The same over the video in landscape. */
function LandscapeTitle({
  watch,
  roomName,
  children,
}: {
  watch: WatchSnapshot<RnSource>;
  roomName: string;
  children: ReactNode;
}) {
  const { name, line } = useWatchText(watch, roomName);
  return (
    <>
      <View style={styles.landscapeTitle} pointerEvents={NO_TOUCH}>
        <Text style={[styles.name, styles.onVideo]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.meta, styles.onVideo]} numberOfLines={1}>
          {line}
        </Text>
      </View>
      {children}
    </>
  );
}

/** Why the room is not live right now, and what can be done about it. */
function RoomBanners({
  room,
  stale,
  onUseHere,
}: {
  room: ReturnType<typeof useRoom>['room'];
  /** There is saved data on screen. */
  stale: boolean;
  onUseHere: () => void;
}) {
  const { t } = useTranslation();
  const notice = roomNotice(room);
  return (
    <View style={styles.banners}>
      <OfflineHint hasData={stale} />
      {notice ? (
        <Banner tone={notice.kind === 'ended' ? 'destructive' : 'warning'}>
          {notice.kind === 'connecting'
            ? t('room.connection.connecting')
            : notice.kind === 'reconnecting'
              ? notice.brake
                ? t('room.connection.quotaBrake')
                : notice.quota
                  ? t('room.connection.quotaExceeded')
                  : t('room.connection.reconnecting')
              : t(endedText(notice.end).key)}
        </Banner>
      ) : null}
      {notice?.kind === 'ended' && endedText(notice.end).retry ? (
        <Button label={t('room.connection.useHere')} variant="outline" onPress={onUseHere} />
      ) : null}
      {room.error && room.status === 'open' ? (
        <Banner tone="destructive">
          {t(`errors.${room.error.code}`, {
            defaultValue: t('errors.generic', { code: room.error.code }),
          })}
        </Banner>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  stage: { backgroundColor: VIDEO.background },
  faces: { flex: 1, marginHorizontal: 8, marginBottom: 8 },
  typing: { paddingVertical: 8 },
  here: {
    minHeight: 48,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hereText: { fontFamily: font.medium, fontSize: 14 },
  line: {
    minHeight: 56,
    paddingLeft: 12,
    paddingRight: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, fontFamily: font.semibold, fontSize: 15, lineHeight: 20 },
  meta: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  onVideo: { color: VIDEO.foreground },
  landscapeTitle: { flex: 1, paddingLeft: 12, paddingRight: 8 },
  unread: { position: 'absolute', top: 0, right: 0 },
  apart: { width: 16, height: 8 },
  sideStrip: { flexDirection: 'row', alignItems: 'center', paddingTop: 4, gap: 2 },
  banners: { paddingHorizontal: 8, gap: 8 },
  confirm: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
});

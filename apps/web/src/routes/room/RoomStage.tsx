// SPDX-License-Identifier: AGPL-3.0-only
import type { Preset } from '@openlive/protocol';
import { ArrowsInIcon, PlayIcon, UsersIcon } from '@phosphor-icons/react';
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { EmptyState } from '../../components/EmptyState.tsx';
import { BrowserPill, type StreamCardProps } from '../../components/StreamCard.tsx';
import { STATUS_DOT, type StatusTone } from '../../components/StatusBadge.tsx';
import type { CameraClient, CameraClientState } from '../../voice/camera.ts';
import { CameraVideo } from '../../voice/CameraStrip.tsx';
import type { VoiceParticipant } from '../../voice/contract.ts';
import {
  PersonMenu,
  StateIcons,
  VoiceAvatar,
  type VoicePeopleProps,
  useWho,
} from '../../voice/VoicePeople.tsx';
import {
  GAP,
  type LayoutTile,
  STRIP_TILE_WIDTH,
  type StageLayout,
  mainTileWidths,
  stageLayout,
  tileWidths,
} from './stage-layout.ts';
import {
  IdleLine,
  OtherStreams,
  PeoplePhotos,
  PeopleStrip,
  type PhonePerson,
  PhoneTile,
  StreamHero,
  stripOrder,
} from './PhoneStage.tsx';
import { useElementSize, useHighLayers } from './use-stage-size.ts';

// The room's stage, laid out like a video call (stage-layout.ts): the live streams (LIVE, who
// streams, Watch) and everyone in voice (their camera, or their avatar with the speaking ring)
// fill the stage as large tiles, each camera cropped to fill its tile. Video comes first: beside
// cameras or streams, the voice-only people sit in a compact strip. In a 1:1 call your own tile
// floats in a corner. Enlarging someone's camera is the spotlight: that one big, the others in a
// filmstrip (beside it on a wide stage).
// Watching a stream is the focus mode: the player on top and every tile in a strip below; the
// player keeps its place in the tree at every width (CSS only), so it never remounts on a resize.

export type StageStream = StreamCardProps & {
  id: string;
  avatarUrl?: string | undefined;
  /** People waiting for a slot. */
  queueLength?: number;
  preset?: Preset;
};

export interface StageCameras {
  client: CameraClient | null;
  state: CameraClientState;
}

type Variant = 'tile' | 'compact' | 'side' | 'spotlight' | 'pip' | 'row';
const TILE: Variant = 'tile';
const COMPACT: Variant = 'compact';
const SIDE: Variant = 'side';
const SPOTLIGHT: Variant = 'spotlight';
const PIP: Variant = 'pip';
/** Under the streams: as tall as the row, as wide as a face needs. */
const ROW: Variant = 'row';
const ENLARGED_TEST_ID = 'camera-enlarged';

type Item = { kind: 'stream'; id: string; stream: StageStream } | PersonItem;
interface PersonItem {
  kind: 'person';
  id: string;
  participant: VoiceParticipant;
  video: boolean;
  self: boolean;
}
const isPerson = (item: Item): item is PersonItem => item.kind === 'person';
const small = (variant: Variant) =>
  variant === 'compact' || variant === 'side' || variant === 'pip';

/** What the phone's room wants of the stage (RoomView.tsx decides by the space there is). */
export interface PhoneStageProps {
  wide: boolean;
  /** A short screen. */
  compact: boolean;
  /** The live streams to watch show (not while typing). */
  streams: boolean;
  /** "No one is live" shows even with people on the stage. */
  idle: boolean;
  /** Everyone in voice: a strip, one row of photos, large tiles, or not at all. */
  people: 'strip' | 'photos' | 'grid' | 'none';
  /** At the end of the strip (the voice buttons, sideways with the chat open). */
  beside: ReactNode;
  onPerson: (userId: string) => unknown;
  onPeople: () => void;
}

export function RoomStage({
  streams,
  people,
  cameras,
  focusId,
  focus,
  onWatch,
  onHover,
  empty,
  emptyAction = null,
  large = false,
  phone = null,
}: {
  /** The live streams (rooms with stream), oldest first. */
  streams: readonly StageStream[];
  /** Who is in voice (rooms with voice). */
  people: VoicePeopleProps | null;
  /** Their cameras (rooms with cameras). */
  cameras: StageCameras | null;
  /** The stream being watched, shown as `focus`. */
  focusId: string | null;
  /** The watch view (the player) of `focusId`. */
  focus: ReactNode;
  onWatch: (streamId: string) => void;
  /** Pull on hover (rtc/prepull.ts): desktop pointers only. */
  onHover?: ((streamId: string, hovering: boolean) => void) | undefined;
  /** What an empty stage says. */
  empty: { title: string; description: string };
  /** A button in the empty stage (Join voice). */
  emptyAction?: ReactNode;
  /** A voice channel, where the people are the page: larger voice-only tiles. */
  large?: boolean;
  /** The room on a phone; null elsewhere. */
  phone?: PhoneStageProps | null;
}) {
  const { t } = useTranslation();
  const watching = focus !== null;
  const enlarged = watching ? null : (cameras?.state.enlarged ?? null);
  const who = useWho(people?.members ?? []);
  const participants = people?.participants ?? [];
  const trackOf = (userId: string) =>
    cameras
      ? userId === people?.selfId
        ? cameras.state.preview
        : (cameras.state.remote[userId] ?? null)
      : null;

  const items: Item[] = [
    ...streams
      .filter((s) => s.id !== focusId)
      .map((stream): Item => ({ kind: 'stream', id: `s:${stream.id}`, stream })),
    ...(people
      ? participants.map((p): Item => ({
          kind: 'person',
          id: `p:${p.userId}`,
          participant: p,
          video: trackOf(p.userId) !== null,
          self: p.userId === people.selfId,
        }))
      : []),
  ];
  // Streams with people around them: the streams take the stage, the people a row under it.
  const inStage = phone?.people === 'grid' && !phone.wide ? items.filter(isPerson) : items;
  const pinned =
    enlarged !== null && cameras?.state.remote[enlarged] !== undefined ? `p:${enlarged}` : null;
  const split =
    !watching &&
    pinned === null &&
    (phone === null || phone.wide) &&
    streams.length > 0 &&
    (participants.length > 0 || (phone !== null && streams.length > 1));
  const staged = split ? inStage.filter((item) => !isPerson(item)) : inStage;
  // Sideways there is height for one stream; the others are cards beside the people.
  if (split && phone) staged.splice(1);
  const layoutTiles: LayoutTile[] = staged.map((item) =>
    item.kind === 'stream'
      ? { id: item.id, video: true, stream: true }
      : { id: item.id, video: item.video, self: item.self },
  );
  const [areaRef, size] = useElementSize();
  // Cheap (a few tiles): computed on every render from the measured size.
  const layout = stageLayout({
    tiles: layoutTiles,
    width: size.width,
    height: size.height,
    pinned,
    large,
  });

  // The video quality follows the tile size: large camera tiles ask for the high layer.
  const remoteCameras = items.flatMap((item) =>
    item.kind === 'person' && item.video && !item.self ? [item.id] : [],
  );
  const measuredTiles = phone ? phone.people === 'grid' && !split : !watching && !split;
  const byTile = !measuredTiles
    ? new Map(remoteCameras.map((id) => [id, STRIP_TILE_WIDTH]))
    : size.width === 0
      ? null
      : tileWidths(layout, remoteCameras);
  const widths = byTile && new Map([...byTile].map(([id, width]) => [id.slice(2), width]));
  useHighLayers(cameras?.client, widths);

  const phonePerson = (item: PersonItem): PhonePerson => {
    const person = who(item.participant.userId);
    return {
      participant: item.participant,
      self: item.self,
      // As on the desktop: a voice room without cameras names you, on the large tiles.
      label: !item.self
        ? person.name
        : cameras || phone?.people !== 'grid'
          ? t('voice.camera.you')
          : `${person.name} ${t('space.members.you')}`,
      name: person.name,
      avatarUrl: person.avatarUrl,
      track: trackOf(item.participant.userId),
      mirror: item.self && cameras?.state.facing === 'user',
      speaking: people?.state.speaking[item.participant.userId] === true,
      enlarged: cameras?.state.enlarged === item.participant.userId,
    };
  };
  const openPerson = (item: PersonItem) =>
    cameras?.state.enlarged === item.participant.userId
      ? cameras.client?.enlarge(null)
      : phone?.onPerson(item.participant.userId);

  const render = (item: Item, variant: Variant, style?: CSSProperties) => {
    if (item.kind === 'stream') {
      return (
        <StreamTile
          key={item.id}
          stream={item.stream}
          variant={variant}
          style={style}
          onWatch={() => onWatch(item.stream.id)}
          onHover={onHover}
        />
      );
    }
    const p = item.participant;
    const person = who(p.userId);
    if (phone) {
      return (
        <PhoneTile
          key={item.id}
          person={phonePerson(item)}
          full
          className={cn(!style && (small(variant) ? 'h-15 w-20' : 'aspect-video w-full max-w-sm'))}
          style={style}
          onOpen={() => openPerson(item)}
        />
      );
    }
    return (
      <PersonTile
        key={item.id}
        participant={p}
        // `people` is set whenever there are person items.
        people={people as VoicePeopleProps}
        cameras={cameras}
        track={trackOf(p.userId)}
        name={item.self && cameras ? t('voice.camera.you') : person.name}
        avatarName={person.name}
        avatarUrl={person.avatarUrl}
        role={person.role}
        variant={variant}
        style={style}
      />
    );
  };

  const listProps = {
    role: 'list',
    'data-testid': people ? 'in-voice' : undefined,
    'aria-label': people ? t('voice.inVoice', { count: participants.length }) : t('room.streams'),
  } as const;

  const gallery = (
    <div
      ref={areaRef}
      className={cn('relative min-h-0 flex-1', phone && 'mx-2 min-h-30')}
      data-testid="stage-area"
    >
      <Gallery
        layout={layout}
        items={staged}
        render={render}
        measured={size.width > 0}
        {...listProps}
      />
    </div>
  );

  let body: ReactNode;
  if (phone && !(phone.wide && !watching)) {
    const persons = items.filter(isPerson);
    const [first, ...others] = streams;
    const showPeople = persons.length > 0;
    body = (
      <>
        {!watching && phone.streams && first && (
          <div role="list" aria-label={t('room.streams')} className="flex shrink-0 flex-col">
            <StreamHero stream={first} compact={phone.compact} onWatch={() => onWatch(first.id)} />
            <OtherStreams streams={others} onWatch={onWatch} />
          </div>
        )}
        {!watching && phone.streams && streams.length === 0 && !(showPeople && !phone.idle) && (
          <IdleLine title={empty.title} description={empty.description} />
        )}
        {showPeople && phone.people === 'photos' && (
          <PeoplePhotos people={stripOrder(persons.map(phonePerson))} onOpen={phone.onPeople} />
        )}
        {showPeople && phone.people === 'strip' && (
          <div className={cn('flex shrink-0 items-center', phone.wide && 'pt-1')}>
            <div {...listProps} className="min-w-0 flex-1">
              <PeopleStrip
                compact={phone.compact}
                people={stripOrder(persons.map(phonePerson))}
                onOpen={(p) =>
                  p.enlarged ? cameras?.client?.enlarge(null) : phone.onPerson(p.participant.userId)
                }
              />
            </div>
            {phone.beside}
          </div>
        )}
        {showPeople && phone.people === 'grid' && gallery}
      </>
    );
  } else if (items.length === 0) {
    body = !watching && (
      <EmptyState icon={UsersIcon} title={empty.title} description={empty.description}>
        {emptyAction}
      </EmptyState>
    );
  } else if (watching) {
    // Watching a stream: every tile in a strip under the player.
    body = (
      <div {...listProps} className="flex gap-2 overflow-x-auto pb-1">
        {items.map((item) => render(item, COMPACT))}
      </div>
    );
  } else if (split) {
    // The streams large, everyone in voice in one row below them.
    body = (
      <>
        <div
          ref={areaRef}
          className={cn('relative min-h-0 flex-1', phone && 'mx-2')}
          data-testid="stage-area"
        >
          <Gallery
            layout={layout}
            items={staged}
            render={render}
            measured={size.width > 0}
            role="list"
            aria-label={t('room.streams')}
            data-testid={undefined}
          />
        </div>
        {phone ? (
          <div className="flex shrink-0 pt-2">
            {streams.length > 1 && (
              <div
                role="list"
                aria-label={t('room.streams')}
                className={cn(
                  'min-w-0 shrink-0',
                  participants.length > 0 ? 'max-w-3/5' : 'max-w-full',
                )}
              >
                <OtherStreams streams={streams.slice(1)} onWatch={onWatch} />
              </div>
            )}
            {participants.length > 0 && (
              <div {...listProps} className="min-w-0 flex-1">
                <PeopleStrip
                  people={stripOrder(items.filter(isPerson).map(phonePerson))}
                  onOpen={(p) => phone.onPerson(p.participant.userId)}
                />
              </div>
            )}
          </div>
        ) : (
          <div
            {...listProps}
            className="flex h-[clamp(7rem,22%,12rem)] shrink-0 gap-2 overflow-x-auto pb-1"
          >
            {items.filter(isPerson).map((item) => render(item, ROW))}
          </div>
        )}
      </>
    );
  } else {
    body = gallery;
  }

  const mode = watching ? 'focus' : layout.mode === 'spotlight' ? 'focus' : 'grid';
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col',
        !phone && 'gap-3',
        phone
          ? (phone.wide || phone.people === 'grid') && 'min-h-0 flex-1'
          : !watching && items.length > 0 && 'min-h-48 flex-1',
      )}
      aria-label={t('room.stage.label')}
      data-testid="room-stage"
      data-tour="room-streams"
      data-mode={mode}
      data-layout={watching ? 'watch' : layout.mode}
    >
      {focus}
      {body}
    </section>
  );
}

/** The stage's tiles placed as stage-layout.ts says: main grid, strip, filmstrip, PiP. */
function Gallery({
  layout,
  items,
  render,
  measured,
  ...listProps
}: {
  layout: StageLayout;
  items: readonly Item[];
  render: (item: Item, variant: Variant, style?: CSSProperties) => ReactNode;
  measured: boolean;
  role: 'list';
  'data-testid': string | undefined;
  'aria-label': string;
}) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const pick = (ids: readonly string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const main = pick(layout.main);
  const strip = pick(layout.strip);
  const pip = layout.pip ? byId.get(layout.pip) : undefined;
  const side = layout.stripSide === 'side';
  const spotlight = layout.mode === 'spotlight';
  // Before the first measure (and in tests) the tiles take a plain responsive size. Measured,
  // each row is its own centred line, so a last row that is not full can have wider tiles.
  const widths = mainTileWidths(layout);
  const styleOf = (index: number): CSSProperties | undefined =>
    measured
      ? {
          width: Math.floor(widths[index] ?? layout.tileWidth),
          height: Math.floor(layout.tileHeight),
        }
      : undefined;
  const rows: Item[][] = [];
  const perRow = measured ? Math.max(1, layout.columns) : main.length;
  for (let index = 0; index < main.length; index += perRow) {
    rows.push(main.slice(index, index + perRow));
  }

  return (
    <div
      {...listProps}
      className={cn('absolute inset-0 flex gap-2', side ? 'flex-row' : 'flex-col')}
      data-columns={layout.columns}
      data-rows={layout.rows}
    >
      <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center">
        <div className={cn('relative flex flex-col gap-2', !measured && 'w-full')}>
          {rows.map((row, r) => (
            <div
              key={r}
              className={cn('flex justify-center gap-2', !measured && 'flex-wrap')}
              // Rows group the list items visually only.
              role="presentation"
            >
              {row.map((item, i) =>
                render(item, spotlight ? SPOTLIGHT : TILE, styleOf(r * perRow + i)),
              )}
            </div>
          ))}
          {pip && (
            <PipFrame width={layout.pipWidth} height={layout.pipHeight}>
              {render(pip, PIP)}
            </PipFrame>
          )}
        </div>
      </div>
      {strip.length > 0 && (
        <div
          className={cn(
            'flex shrink-0 gap-2',
            side
              ? 'flex-col overflow-y-auto'
              : 'items-start overflow-x-auto pb-1 *:first:ml-auto *:last:mr-auto',
          )}
          style={side ? { width: layout.stripSize - GAP } : { height: layout.stripSize - GAP }}
          data-testid="stage-strip"
        >
          {strip.map((item) => render(item, side ? SIDE : COMPACT))}
        </div>
      )}
    </div>
  );
}

type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
const CORNER_CLASS: Record<Corner, string> = {
  'top-left': 'top-2 left-2',
  'top-right': 'top-2 right-2',
  'bottom-left': 'bottom-2 left-2',
  'bottom-right': 'bottom-2 right-2',
};

/** Your own tile floating over the other person's (1:1); drag it to another corner. */
function PipFrame({
  width,
  height,
  children,
}: {
  width: number;
  height: number;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [corner, setCorner] = useState<Corner>('bottom-right');
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
    start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const s = start.current;
    if (!s || s.id !== event.pointerId) return;
    setOffset({ x: event.clientX - s.x, y: event.clientY - s.y });
  };
  const onPointerUp = () => {
    const s = start.current;
    start.current = null;
    setOffset(null);
    const parent = frame.current?.parentElement;
    if (!s || !parent || !frame.current) return;
    // Snap to the corner nearest to where it was dropped.
    const box = parent.getBoundingClientRect();
    const rect = frame.current.getBoundingClientRect();
    const x = rect.left + rect.width / 2 < box.left + box.width / 2 ? 'left' : 'right';
    const y = rect.top + rect.height / 2 < box.top + box.height / 2 ? 'top' : 'bottom';
    setCorner(`${y}-${x}`);
  };
  return (
    <div
      ref={frame}
      className={cn(
        'absolute z-10 cursor-grab touch-none rounded-xl shadow-md active:cursor-grabbing',
        CORNER_CLASS[corner],
      )}
      style={{
        width,
        height,
        ...(offset ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : {}),
      }}
      title={t('room.stage.pip')}
      data-testid="stage-pip"
      data-corner={corner}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {children}
    </div>
  );
}

const STATUS_TONE: Record<StageStream['status'], StatusTone> = {
  live: 'live',
  paused: 'warning',
  failed: 'failed',
};

/** A label on the always-black tile (player exception: dark overlay in any theme). */
function Pill({ tone, label }: { tone: StatusTone; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-player/70 px-2 py-0.5 text-xs font-medium text-player-foreground">
      <span aria-hidden className={cn('size-1.5 rounded-full', STATUS_DOT[tone])} />
      {label}
    </span>
  );
}

/** The outer size of a tile: set by the layout (tile, spotlight), fixed (strip) or its frame. */
const itemClass = (variant: Variant) =>
  cn(
    'relative shrink-0 list-none',
    variant === 'compact' && 'aspect-video w-40',
    variant === 'side' && 'aspect-video w-full',
    variant === 'pip' && 'size-full',
    variant === 'row' && 'h-full',
  );

/** Before the layout is measured, a main tile is a plain card. */
const unmeasured = (variant: Variant, style: CSSProperties | undefined) =>
  !style && (variant === 'tile' || variant === 'spotlight') && 'aspect-video w-full max-w-xl';

/**
 * The speaking ring and the pinned outline: drawn inside the tile on top of the video, so no
 * scroll container or neighbour clips them and nothing moves when they come and go.
 */
function TileRing({ speaking }: { speaking: boolean }) {
  if (!speaking) return null;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 z-[1] rounded-[inherit] ring-2 ring-primary ring-inset"
    />
  );
}

function StreamTile({
  stream,
  variant,
  style,
  onWatch,
  onHover,
}: {
  stream: StageStream;
  variant: Variant;
  style?: CSSProperties | undefined;
  onWatch: () => void;
  onHover?: ((streamId: string, hovering: boolean) => void) | undefined;
}) {
  const { t } = useTranslation();
  const full = stream.viewers.used >= stream.viewers.limit;
  const compact = variant === 'compact' || variant === 'side';
  return (
    <div
      role="listitem"
      className={cn(itemClass(variant), unmeasured(variant, style))}
      style={style}
      data-stream={stream.id}
      {...(onHover
        ? {
            onPointerEnter: () => onHover(stream.id, true),
            onPointerLeave: () => onHover(stream.id, false),
          }
        : {})}
    >
      {/* `dark` scopes the dark tokens: the video area is black in both themes. */}
      <div className="dark relative size-full overflow-hidden rounded-xl border bg-player text-player-foreground transition-shadow hover:shadow-md">
        {stream.thumbnailUrl && (
          <img src={stream.thumbnailUrl} alt="" className="size-full object-contain" />
        )}
        <div className="absolute top-2 left-2 flex flex-wrap gap-1.5">
          <Pill tone={STATUS_TONE[stream.status]} label={t(`stream.status.${stream.status}`)} />
          {full && <Pill tone="warning" label={t('stream.status.full')} />}
          {stream.economy && !compact && <Pill tone="warning" label={t('stream.economy')} />}
          {stream.browser && !compact && <BrowserPill />}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-linear-to-t from-player/90 to-transparent p-2 pt-6">
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-[0.9375rem] font-medium">
              {compact ? stream.name : t('room.live.streaming', { name: stream.name })}
            </span>
            {!compact && (
              <span className="flex items-center gap-1 text-[0.8125rem] text-player-foreground/80 tabular-nums">
                {stream.source && <span className="truncate">{stream.source} ·</span>}
                <UsersIcon aria-hidden />
                <span aria-hidden>{t('stream.slots', stream.viewers)}</span>
                <span className="sr-only">{t('stream.slotsLabel', stream.viewers)}</span>
              </span>
            )}
          </div>
          {/* Stretched over the tile: a click anywhere watches. */}
          <Button
            size={compact ? 'sm' : 'default'}
            onClick={onWatch}
            aria-label={t('stream.watch', { name: stream.name })}
            className="shrink-0 after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
          >
            <PlayIcon data-icon="inline-start" />
            {t('room.live.watch')}
          </Button>
        </div>
      </div>
    </div>
  );
}

function PersonTile({
  participant: p,
  people,
  cameras,
  track,
  name,
  avatarName,
  avatarUrl,
  role,
  variant,
  style,
}: {
  participant: VoiceParticipant;
  people: VoicePeopleProps;
  cameras: StageCameras | null;
  track: MediaStreamTrack | null;
  /** The label ("You" for yourself in a room with cameras). */
  name: string;
  /** Their display name, for the avatar's initial. */
  avatarName: string;
  avatarUrl: string | undefined;
  role: Parameters<typeof PersonMenu>[0]['role'];
  variant: Variant;
  style?: CSSProperties | undefined;
}) {
  const { t } = useTranslation();
  const self = p.userId === people.selfId;
  const speaking = people.state.speaking[p.userId] === true;
  const enlarged = cameras?.state.enlarged === p.userId;
  const compact = small(variant) || variant === ROW;
  const width = typeof style?.width === 'number' ? style.width : 0;
  return (
    <div
      role="listitem"
      className={cn(
        itemClass(variant),
        unmeasured(variant, style),
        variant === 'row' && (track ? 'aspect-[5/4]' : 'aspect-[3/4]'),
      )}
      style={style}
      data-voice-user={p.userId}
      data-voice-tile={p.userId}
      data-speaking={speaking ? 'true' : 'false'}
      data-testid={cameras ? 'camera-tile' : undefined}
      data-user={p.userId}
      data-variant={variant}
    >
      <div
        className="relative size-full overflow-hidden rounded-xl border bg-muted"
        {...(variant === 'spotlight'
          ? { 'data-testid': ENLARGED_TEST_ID, 'data-user': p.userId }
          : {})}
      >
        {track ? (
          <CameraVideo track={track} mirror={self && cameras?.state.facing === 'user'} />
        ) : (
          <span className="flex size-full items-center justify-center">
            <VoiceAvatar
              name={avatarName}
              avatarUrl={avatarUrl}
              speaking={speaking}
              large={!compact && (width === 0 || width >= 200)}
            />
          </span>
        )}
        {track && !self && (
          // Stretched over the tile: a click enlarges the camera (the spotlight), or closes it.
          <button
            type="button"
            className="absolute inset-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            aria-label={t('voice.camera.enlarge', { name })}
            aria-pressed={enlarged}
            onClick={() => cameras?.client?.enlarge(enlarged ? null : p.userId)}
          />
        )}
        <TileRing speaking={speaking} />
        <span
          className={cn(
            'absolute flex items-center gap-1 rounded-md bg-background/85',
            compact
              ? 'bottom-1 left-1 max-w-[calc(100%-0.5rem)] px-1 text-xs'
              : 'bottom-2 left-2 max-w-[calc(100%-1rem)] px-1.5 py-0.5 text-[0.8125rem]',
          )}
        >
          <span className="truncate">
            {name}
            {self && !cameras && (
              <span className="text-muted-foreground"> {t('space.members.you')}</span>
            )}
          </span>
          <StateIcons participant={p} />
          {speaking && <span className="sr-only">{t('voice.state.speaking')}</span>}
        </span>
        <div className="absolute top-1 right-1 flex items-center gap-1">
          {variant === 'spotlight' && (
            <Button
              variant="secondary"
              size="icon-sm"
              aria-label={t('voice.camera.shrink')}
              onClick={() => cameras?.client?.enlarge(null)}
            >
              <ArrowsInIcon />
            </Button>
          )}
          <div className="rounded-md bg-background/70 empty:hidden">
            <PersonMenu {...people} participant={p} name={name} role={role} />
          </div>
        </div>
      </div>
    </div>
  );
}

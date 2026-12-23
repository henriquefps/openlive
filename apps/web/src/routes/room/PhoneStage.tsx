// SPDX-License-Identifier: AGPL-3.0-only
import { BroadcastIcon, PlayIcon, UsersIcon } from '@phosphor-icons/react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { STATUS_DOT, type StatusTone } from '../../components/StatusBadge.tsx';
import { CameraVideo } from '../../voice/CameraStrip.tsx';
import type { VoiceParticipant } from '../../voice/contract.ts';
import { StateIcons } from '../../voice/VoicePeople.tsx';
import { MemberAvatar } from '../space/MembersTab.tsx';
import type { StageStream } from './RoomStage.tsx';

// The room's stage on a phone held upright (RoomStage.tsx lays the pieces out): a live stream
// across the screen with the others in a row that scrolls sideways, and the people in one row of
// small tiles, or of photos when the screen is short.

export interface PhonePerson {
  participant: VoiceParticipant;
  self: boolean;
  /** Their display name ("You" for yourself). */
  label: string;
  /** Their display name, for the photo's initial. */
  name: string;
  avatarUrl: string | undefined;
  track: MediaStreamTrack | null;
  mirror: boolean;
  speaking: boolean;
  /** Their camera shown large, from their sheet. */
  enlarged: boolean;
}

/** A face made large, you, the cameras, then the photos; each group in the order they joined. */
export function stripOrder<T extends { self: boolean; track: unknown; enlarged: boolean }>(
  people: readonly T[],
): T[] {
  const rank = (p: T) => (p.enlarged ? 0 : p.self ? 1 : p.track ? 2 : 3);
  return [...people].sort((a, b) => rank(a) - rank(b));
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

const TONE: Record<StageStream['status'], StatusTone> = {
  live: 'live',
  paused: 'warning',
  failed: 'failed',
};

const PILL =
  'inline-flex min-h-6 items-center gap-1.5 rounded-full bg-player/75 px-2.5 text-xs font-medium text-player-foreground';

/** The stream across the whole width: its picture, who streams what, and Watch. */
export function StreamHero({
  stream,
  compact,
  onWatch,
}: {
  stream: StageStream;
  /** A short screen: a lower picture. */
  compact: boolean;
  onWatch: () => void;
}) {
  const { t } = useTranslation();
  const full = stream.viewers.used >= stream.viewers.limit;
  return (
    <div role="listitem" className="flex shrink-0 flex-col px-2" data-stream={stream.id}>
      <div
        className={cn(
          'dark relative w-full overflow-hidden rounded-xl bg-player',
          compact ? 'aspect-[5/2]' : 'aspect-video',
        )}
      >
        {stream.thumbnailUrl ? (
          <img src={stream.thumbnailUrl} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-player-foreground/60">
            <BroadcastIcon aria-hidden className="size-8" />
          </span>
        )}
        <div className="absolute inset-x-2 top-2 flex items-start justify-between gap-2">
          <span className={PILL}>
            <span
              aria-hidden
              className={cn('size-1.5 rounded-full', STATUS_DOT[TONE[stream.status]])}
            />
            {t(`stream.status.${stream.status}`)}
          </span>
          <span className={cn(PILL, 'tabular-nums')}>
            <UsersIcon aria-hidden className="size-3.5" />
            <span aria-hidden>{t('room.phone.slots', stream.viewers)}</span>
            <span className="sr-only">{t('stream.slotsLabel', stream.viewers)}</span>
            {full && ` · ${t('stream.status.full')}`}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-2.5 px-1 pt-2.5 pb-3">
        <MemberAvatar name={stream.name} avatarUrl={stream.avatarUrl} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="truncate text-[0.9375rem] font-semibold">
            {t('room.live.streaming', { name: stream.name })}
          </h2>
          <p className="truncate text-[0.8125rem] text-muted-foreground">
            {[
              stream.source,
              stream.preset && t(`presets.${stream.preset}`),
              stream.browser && t('stream.browser'),
              stream.economy && t('stream.economy'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <Button
          className="h-11 px-4 text-[0.9375rem]"
          onClick={onWatch}
          aria-label={t('stream.watch', { name: stream.name })}
        >
          <PlayIcon data-icon="inline-start" weight="fill" />
          {t('room.live.watch')}
        </Button>
      </div>
    </div>
  );
}

/** The other live streams, in one row whatever their number. */
export function OtherStreams({
  streams,
  onWatch,
}: {
  streams: readonly StageStream[];
  onWatch: (streamId: string) => void;
}) {
  const { t } = useTranslation();
  if (streams.length === 0) return null;
  return (
    <div className="flex shrink-0 gap-2 overflow-x-auto px-2 pb-2" role="presentation">
      {streams.map((stream) => (
        <div
          key={stream.id}
          role="listitem"
          data-stream={stream.id}
          className={cn('min-w-0 shrink-0', streams.length === 1 ? 'w-full' : 'w-[16.5rem]')}
        >
          <button
            type="button"
            className="flex min-h-15 w-full items-center gap-2.5 rounded-lg border bg-card py-1.5 pr-3.5 pl-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label={t('stream.watch', { name: stream.name })}
            onClick={() => onWatch(stream.id)}
          >
            <StreamPicture url={stream.thumbnailUrl} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[0.9375rem] font-semibold">{stream.name}</span>
              <span className="truncate text-[0.8125rem] text-muted-foreground tabular-nums">
                {t('room.phone.slots', stream.viewers)}
              </span>
            </span>
            <span className="text-sm font-medium">{t('room.live.watch')}</span>
          </button>
        </div>
      ))}
    </div>
  );
}

/** A stream's small picture, in a row. */
export function StreamPicture({ url }: { url: string | undefined }) {
  return (
    <span className="flex h-[2.8125rem] w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-player text-player-foreground/60">
      {url ? (
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <BroadcastIcon aria-hidden className="size-5!" />
      )}
    </span>
  );
}

/** One person: their camera or their photo, their first name. A tap opens their sheet. */
export function PhoneTile({
  person: p,
  full = false,
  className,
  style,
  onOpen,
}: {
  person: PhonePerson;
  /** A large tile has room for the whole name. */
  full?: boolean;
  className?: string;
  style?: CSSProperties | undefined;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="listitem"
      className={cn('relative shrink-0', className)}
      style={style}
      data-testid="camera-tile"
      data-user={p.participant.userId}
      data-voice-user={p.participant.userId}
      data-voice-tile={p.participant.userId}
      data-speaking={p.speaking ? 'true' : 'false'}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={
          p.enlarged ? t('voice.camera.shrink') : t('voice.personMenu', { name: p.label })
        }
        className="relative flex size-full items-center justify-center overflow-hidden rounded-[0.625rem] border bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {p.track ? (
          <CameraVideo track={p.track} mirror={p.mirror} />
        ) : (
          <span className="pb-3.5">
            <MemberAvatar name={p.name} avatarUrl={p.avatarUrl} size={full ? 'lg' : 'default'} />
          </span>
        )}
        {p.speaking && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[inherit] ring-2 ring-primary ring-inset"
          />
        )}
        {/* `dark`: white on a dark label over any picture, in both themes. */}
        <span className="dark absolute bottom-1 left-1 flex max-w-[calc(100%-0.5rem)] items-center gap-1 rounded-md bg-player/70 px-1.5 text-xs leading-5 font-medium text-player-foreground">
          <span className="truncate">{full ? p.label : firstName(p.label)}</span>
          <span className="[&_[aria-label]]:text-player-foreground [&_span]:gap-0.5 [&_svg]:size-3">
            <StateIcons participant={{ ...p.participant, camera: false }} />
          </span>
        </span>
      </button>
      {p.speaking && <span className="sr-only">{t('voice.state.speaking')}</span>}
    </div>
  );
}

/** Everyone in voice in one row. Whoever speaks out of sight waits at the right edge. */
export function PeopleStrip({
  people,
  compact = false,
  onOpen,
}: {
  people: readonly PhonePerson[];
  /** A short screen: a face made large is not as large. */
  compact?: boolean;
  onOpen: (person: PhonePerson) => void;
}) {
  const { t } = useTranslation();
  const row = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const speaking = people
    .filter((p) => p.speaking)
    .map((p) => p.participant.userId)
    .join(' ');
  const order = people.map((p) => p.participant.userId).join(' ');
  const look = () => {
    const box = row.current;
    if (!box) return;
    const away = (id: string) => {
      const tile = box.querySelector<HTMLElement>(`[data-user="${CSS.escape(id)}"]`);
      if (!tile) return false;
      const middle = tile.offsetLeft + tile.offsetWidth / 2;
      return middle < box.scrollLeft || middle > box.scrollLeft + box.clientWidth;
    };
    setHidden(speaking.split(' ').find((id) => id !== '' && away(id)) ?? null);
  };
  useEffect(look, [speaking, order]);
  const large = people.some((p) => p.enlarged);
  useEffect(() => {
    if (large && row.current) row.current.scrollLeft = 0;
  }, [large]);
  const speaker = people.find((p) => p.participant.userId === hidden);
  return (
    <div className="relative shrink-0" role="presentation">
      <div
        ref={row}
        role="presentation"
        className="relative flex gap-1.5 overflow-x-auto px-2 pb-2"
        onScroll={look}
        data-testid="phone-strip"
      >
        {people.map((p) => (
          <PhoneTile
            key={p.participant.userId}
            person={p}
            className={
              !p.enlarged ? 'h-15 w-20' : compact ? 'h-24 w-[10.625rem]' : 'h-38 w-[16.875rem]'
            }
            onOpen={() => onOpen(p)}
          />
        ))}
      </div>
      {speaker && (
        <button
          type="button"
          className="absolute inset-y-0 right-0 bottom-2 flex w-21 items-center justify-end bg-linear-to-r from-transparent to-background to-45% pr-2 outline-none"
          aria-label={t('room.phone.speaking', { name: speaker.label })}
          onClick={() =>
            row.current
              ?.querySelector(`[data-user="${CSS.escape(speaker.participant.userId)}"]`)
              ?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
          }
        >
          <Photo person={speaker} />
        </button>
      )}
    </div>
  );
}

function Photo({ person }: { person: PhonePerson }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full border-2 p-px',
        person.speaking ? 'border-primary' : 'border-transparent',
      )}
      data-voice-tile={person.participant.userId}
      data-speaking={person.speaking ? 'true' : 'false'}
    >
      <MemberAvatar name={person.name} avatarUrl={person.avatarUrl} />
    </span>
  );
}

/** On a short screen the strip is one row of photos, which opens the People sheet. */
export function PeoplePhotos({
  people,
  onOpen,
}: {
  people: readonly PhonePerson[];
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className="flex min-h-12 w-full shrink-0 items-center gap-2 px-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      aria-label={t('voice.inVoice', { count: people.length })}
      onClick={onOpen}
      data-testid="phone-photos"
    >
      <span aria-hidden className="flex min-w-0 flex-1 gap-1.5 overflow-hidden">
        {people.map((p) => (
          <Photo key={p.participant.userId} person={p} />
        ))}
      </span>
      <span aria-hidden className="text-[0.8125rem] text-muted-foreground tabular-nums">
        {people.length}
      </span>
    </button>
  );
}

/** Nothing on the stage: one line, so the chat gets the space. */
export function IdleLine({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex shrink-0 items-center gap-3.5 px-5 pt-3 pb-4">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <BroadcastIcon aria-hidden className="size-5.5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[0.9375rem] font-semibold">{title}</h2>
        <p className="text-[0.8125rem] text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

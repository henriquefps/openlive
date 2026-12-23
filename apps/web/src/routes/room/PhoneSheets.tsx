// SPDX-License-Identifier: AGPL-3.0-only
import {
  ArchiveIcon,
  BroadcastIcon,
  CopyIcon,
  CornersInIcon,
  CornersOutIcon,
  KeyIcon,
  LinkIcon,
  MicrophoneSlashIcon,
  SlidersHorizontalIcon,
  UserMinusIcon,
  UsersIcon,
  VideoCameraIcon,
  VideoCameraSlashIcon,
} from '@phosphor-icons/react';
import { canActOn } from '@openlive/client';
import type { Member } from '@openlive/protocol';
import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { BottomSheet, SheetGroup, SheetRow } from '../../components/BottomSheet.tsx';
import type { VoiceParticipant } from '../../voice/contract.ts';
import { DEFAULT_PERSON_VOLUME, MAX_PERSON_VOLUME } from '../../voice/prefs.ts';
import {
  BoostWarning,
  useWho,
  VoiceAvatar,
  type VoicePeopleProps,
} from '../../voice/VoicePeople.tsx';
import type { StageCameras, StageStream } from './RoomStage.tsx';
import { useCopy } from './RoomCode.tsx';
import { StreamPicture } from './PhoneStage.tsx';

// The phone room's sheets: one at a time, opened from the room (RoomView.tsx).

export type PhoneSheet =
  | { kind: 'streams' }
  /** Leaving a stream that is full or has a queue: what to do once confirmed. */
  | { kind: 'stop'; then: 'close' | 'leave' }
  | { kind: 'queue'; streamId: string }
  | { kind: 'people' }
  | { kind: 'person'; userId: string }
  | { kind: 'menu' }
  | { kind: 'voice' };

interface SheetProps {
  open: boolean;
  onClose: () => void;
}
const closing = (onClose: () => void) => (open: boolean) => {
  if (!open) onClose();
};

/** Every live stream in the room, with its slots, to switch from one to another. */
export function StreamsSheet({
  open,
  onClose,
  room,
  streams,
  watching,
  onSwitch,
  onQueue,
}: SheetProps & {
  room: string;
  streams: readonly StageStream[];
  watching: string | null;
  onSwitch: (streamId: string) => void;
  /** The stream is full: asks before leaving this one to wait in line. */
  onQueue: (streamId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <BottomSheet
      open={open}
      onOpenChange={closing(onClose)}
      title={t('room.phone.liveIn', { room })}
      description={t('room.phone.switchHint')}
    >
      <SheetGroup>
        {streams.map((s) => {
          const here = s.id === watching;
          const full = s.viewers.used >= s.viewers.limit;
          return (
            <SheetRow
              key={s.id}
              className="min-h-17"
              icon={<StreamPicture url={s.thumbnailUrl} />}
              aria-current={here || undefined}
              hint={
                full
                  ? s.queueLength
                    ? `${t('stream.status.full')} · ${t('player.queue.waiting', { count: s.queueLength })}`
                    : t('stream.status.full')
                  : t('room.phone.slotsTaken', s.viewers)
              }
              value={
                <span className={here ? 'text-primary' : 'font-medium text-foreground'}>
                  {here
                    ? t('room.phone.watching')
                    : full
                      ? t('room.phone.queue')
                      : t('room.live.watch')}
                </span>
              }
              onClick={() => (here ? onClose() : full ? onQueue(s.id) : onSwitch(s.id))}
            >
              {s.name}
            </SheetRow>
          );
        })}
      </SheetGroup>
    </BottomSheet>
  );
}

/** A question with two answers; the buttons stack when they do not fit side by side. */
export function AskSheet({
  open,
  onClose,
  title,
  body,
  stay,
  go,
  destructive = false,
  onGo,
}: SheetProps & {
  title: string;
  body: string;
  stay: string;
  go: string;
  destructive?: boolean;
  onGo: () => void;
}) {
  return (
    <BottomSheet open={open} onOpenChange={closing(onClose)} title={title}>
      <p className="text-[0.9375rem]">{body}</p>
      <div className="flex flex-wrap justify-end gap-2 pb-2 *:h-auto *:min-h-11 *:px-4 *:text-[0.9375rem]">
        <Button variant="outline" className="bg-card" onClick={onClose}>
          {stay}
        </Button>
        <Button
          className={
            destructive
              ? 'bg-destructive text-white hover:bg-destructive/85 dark:text-background'
              : undefined
          }
          onClick={onGo}
        >
          {go}
        </Button>
      </div>
    </BottomSheet>
  );
}

/** Who is in the room: those in voice with their state, then the others with their role. */
export function PeopleSheet({
  open,
  onClose,
  members,
  people,
  streamers,
  onPerson,
}: SheetProps & {
  members: readonly Member[];
  /** Rooms with voice. */
  people: VoicePeopleProps | null;
  /** The user ids of who is streaming now. */
  streamers: ReadonlySet<string>;
  onPerson: (userId: string) => void;
}) {
  const { t } = useTranslation();
  const who = useWho(members);
  const self = people?.selfId;
  // You first, as in the strip.
  const inVoice = [...(people?.participants ?? [])].sort(
    (a, b) => Number(b.userId === self) - Number(a.userId === self),
  );
  const voiceIds = new Set(inVoice.map((p) => p.userId));
  const others = members.filter((m) => !voiceIds.has(m.userId));
  const stateOf = (p: VoiceParticipant) =>
    [
      people?.state.speaking[p.userId] && t('voice.state.speaking'),
      streamers.has(p.userId) && t('room.phone.streaming'),
      p.serverMuted
        ? t('voice.state.serverMuted')
        : p.deafened
          ? t('voice.state.deafened')
          : p.muted && t('voice.state.muted'),
      p.camera && t('voice.state.camera'),
    ]
      .filter(Boolean)
      .join(', ')
      .toLocaleLowerCase();
  return (
    <BottomSheet
      open={open}
      onOpenChange={closing(onClose)}
      title={t('room.phone.people')}
      description={[
        t('room.present.title', { count: members.length }),
        people && t('room.phone.inVoice', { count: inVoice.length }),
      ]
        .filter(Boolean)
        .join(', ')}
    >
      {inVoice.length > 0 && (
        <SheetGroup label={t('room.phone.voiceGroup')}>
          {inVoice.map((p) => {
            const person = who(p.userId);
            const own = p.userId === self;
            return (
              <SheetRow
                key={p.userId}
                icon={
                  <VoiceAvatar
                    name={person.name}
                    avatarUrl={person.avatarUrl}
                    speaking={people?.state.speaking[p.userId] === true}
                  />
                }
                hint={<span className="inline-block first-letter:uppercase">{stateOf(p)}</span>}
                value={
                  <span aria-hidden className="flex gap-2 [&_svg]:size-4.5">
                    {streamers.has(p.userId) && <BroadcastIcon />}
                    {p.camera && <VideoCameraIcon />}
                    {(p.muted || p.serverMuted) && <MicrophoneSlashIcon />}
                  </span>
                }
                disabled={own}
                className="disabled:opacity-100"
                onClick={() => onPerson(p.userId)}
              >
                {own ? t('voice.camera.you') : person.name}
              </SheetRow>
            );
          })}
        </SheetGroup>
      )}
      {others.length > 0 && (
        <SheetGroup {...(people ? { label: t('room.phone.notInVoice') } : {})}>
          {others.map((m) => (
            <div key={m.userId} className="flex min-h-12 items-center gap-3 px-3.5 py-2">
              <VoiceAvatar name={m.displayName} avatarUrl={m.avatarUrl} speaking={false} />
              <span className="flex min-w-0 flex-1 flex-col text-[0.9375rem]">
                <span className="truncate">{m.displayName}</span>
                <span className="text-[0.8125rem] text-muted-foreground">
                  {t(`roles.${m.role}`)}
                  {m.role === 'guest' && m.canStream && ` · ${t('room.present.canStream')}`}
                </span>
              </span>
            </div>
          ))}
        </SheetGroup>
      )}
    </BottomSheet>
  );
}

/** Someone in voice: their volume for you, their camera large, and what a moderator may do. */
export function PersonSheet({
  open,
  onClose,
  userId,
  people,
  cameras,
}: SheetProps & {
  userId: string;
  people: VoicePeopleProps;
  cameras: StageCameras | null;
}) {
  const { t } = useTranslation();
  const volumeId = useId();
  const participant = people.participants.find((p) => p.userId === userId);
  const person = useWho(people.members)(userId);
  const self = userId === people.selfId;
  const moderate =
    !self &&
    people.moderator !== null &&
    canActOn(people.moderator.role, people.selfId, { userId, role: person.role });
  const volume = people.state.volumes[userId] ?? DEFAULT_PERSON_VOLUME;
  const percent = Math.round(volume * 100);
  const large = cameras?.state.enlarged === userId;
  const act = (run: () => void) => () => {
    run();
    onClose();
  };
  return (
    <BottomSheet
      open={open && participant !== undefined}
      onOpenChange={closing(onClose)}
      title={self ? t('voice.camera.you') : person.name}
      description={participant?.camera ? t('room.phone.voiceCamera') : t('room.phone.voiceGroup')}
    >
      {!self && (
        <SheetGroup note={t('room.phone.volumeHint', { max: MAX_PERSON_VOLUME * 100 })}>
          <div className="flex flex-col px-3.5 pt-2.5 pb-1">
            <span id={volumeId} className="flex justify-between gap-3 text-[0.9375rem]">
              {t('room.phone.volume')}
              <span className="text-muted-foreground tabular-nums">
                {t('voice.percent', { value: percent })}
              </span>
            </span>
            <Slider
              className="h-11"
              value={[percent]}
              min={0}
              max={MAX_PERSON_VOLUME * 100}
              step={5}
              disabled={!people.client}
              aria-labelledby={volumeId}
              onValueChange={([value]) => people.client?.setVolume(userId, (value ?? 100) / 100)}
            />
            {volume > 1 && (
              <BoostWarning id={`${volumeId}-w`} volume={volume} outputId={people.state.outputId} />
            )}
          </div>
        </SheetGroup>
      )}
      {!self && cameras?.state.remote[userId] !== undefined && (
        <SheetGroup>
          <SheetRow
            icon={large ? <CornersInIcon /> : <CornersOutIcon />}
            onClick={act(() => cameras.client?.enlarge(large ? null : userId))}
          >
            {large ? t('voice.camera.shrink') : t('room.phone.cameraLarge')}
          </SheetRow>
        </SheetGroup>
      )}
      {moderate && participant && (
        <>
          <SheetGroup>
            <SheetRow
              icon={<MicrophoneSlashIcon />}
              onClick={act(() => people.moderation.serverMute(userId, !participant.serverMuted))}
            >
              {participant.serverMuted ? t('voice.serverUnmute') : t('voice.serverMute')}
            </SheetRow>
            {participant.camera && (
              <SheetRow
                icon={<VideoCameraSlashIcon />}
                onClick={act(() => people.moderation.cameraOff(userId))}
              >
                {t('voice.cameraOff')}
              </SheetRow>
            )}
          </SheetGroup>
          <SheetGroup>
            <SheetRow
              icon={<UserMinusIcon />}
              destructive
              onClick={act(() => people.moderation.kick(userId))}
            >
              {t('voice.kick')}
            </SheetRow>
          </SheetGroup>
        </>
      )}
    </BottomSheet>
  );
}

/** The room's menu: who is here, Go live, its code, and what its owner may change. */
export function MenuSheet({
  open,
  onClose,
  title,
  subtitle,
  here,
  code,
  onPeople,
  onGoLive,
  features,
  access,
  archive,
}: SheetProps & {
  title: string;
  subtitle: ReactNode;
  here: number;
  /** A quick room's code. */
  code: string | null;
  onPeople: () => void;
  /** Null while live, without stream or offline. */
  onGoLive: (() => void) | null;
  /** The dialogs of the room's owners and admins, each around the row that opens it. */
  features: ((row: ReactNode) => ReactNode) | null;
  access: ((row: ReactNode) => ReactNode) | null;
  archive: { label: string; dialog: (row: ReactNode) => ReactNode } | null;
}) {
  const { t } = useTranslation();
  const copy = useCopy();
  return (
    <BottomSheet
      open={open}
      onOpenChange={closing(onClose)}
      title={title}
      {...(subtitle ? { description: subtitle } : {})}
    >
      <SheetGroup>
        <SheetRow
          icon={<UsersIcon />}
          value={t('room.present.title', { count: here })}
          leads
          onClick={onPeople}
        >
          {t('room.phone.people')}
        </SheetRow>
        {onGoLive && (
          <SheetRow icon={<BroadcastIcon />} leads onClick={onGoLive} data-testid="go-live">
            {t('golive.action')}
          </SheetRow>
        )}
        {features?.(
          <SheetRow icon={<SlidersHorizontalIcon />} leads>
            {t('room.features.title')}
          </SheetRow>,
        )}
        {access?.(
          <SheetRow icon={<KeyIcon />} leads>
            {t('room.access.action')}
          </SheetRow>,
        )}
      </SheetGroup>
      {code !== null && (
        <SheetGroup>
          <SheetRow icon={<CopyIcon />} value={code} onClick={() => copy.code(code)}>
            {t('room.code.copy')}
          </SheetRow>
          <SheetRow icon={<LinkIcon />} onClick={() => copy.link(code)}>
            {t('room.code.copyLink')}
          </SheetRow>
        </SheetGroup>
      )}
      {archive && (
        <SheetGroup>
          {archive.dialog(
            <SheetRow icon={<ArchiveIcon />} destructive>
              {archive.label}
            </SheetRow>,
          )}
        </SheetGroup>
      )}
    </BottomSheet>
  );
}

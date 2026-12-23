// SPDX-License-Identifier: AGPL-3.0-only
import { SpeakerHighIcon, SpeakerXIcon, XIcon } from '@phosphor-icons/react';
import type { ScreenKind } from '@openlive/client';
import { Link, type LinkOptions } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useNow } from '../hooks/use-now.ts';
import { usePhoneScreen } from '../hooks/use-phone.ts';
import type { WatchAccess } from '../room/connection.ts';
import { AskSheet } from '../routes/room/PhoneSheets.tsx';
import type { MiniLook } from './watch-host.ts';

// What the mini player says and offers beside the picture (ADR 0067): who and where, or the state
// in words, and the few buttons that answer it. The same states and rules as the app's row
// (apps/mobile/src/player/MiniPlayer.tsx).

export interface MiniPlayerProps {
  look: MiniLook;
  /** The room's name and page. */
  room: string;
  link: LinkOptions;
  /** The voice's controls, when it is in the same room and this is where they are. */
  voice: ReactNode;
  /** In voice in the same room: the card joins the voice panel under it. */
  joined: boolean;
  /** A row with the voice's bar under it. */
  divided: boolean;
  /** Whether the stream's sound has a button. */
  sound: boolean;
  /** "Still watching?": until when. */
  asking: number | null;
  onKeep: () => void;
  onStop: () => void;
  /** Nothing is held and nothing comes any more; with why, when it happened here. */
  onOver: (why: string | null) => void;
  poster: string | undefined;
}

/** Giving up this stream costs a slot, or a place in line, that others want. */
function stopCosts(
  access: WatchAccess | null,
  viewers: { used: number; limit: number; queueLength: number } | null,
): boolean {
  const held = access?.kind === 'granted' || (access?.kind === 'full' && access.queue !== null);
  return held && viewers !== null && (viewers.used >= viewers.limit || viewers.queueLength > 0);
}

export function MiniRow({
  mini,
  name,
  kind,
  playing,
  access,
  viewers,
  sound,
  onAccept,
}: {
  mini: MiniPlayerProps;
  name: string;
  kind: ScreenKind;
  playing: boolean;
  access: WatchAccess | null;
  viewers: { used: number; limit: number; queueLength: number } | null;
  /** Null without sound to play. */
  sound: { muted: boolean; toggle: () => void } | null;
  onAccept: () => void;
}) {
  const { t } = useTranslation();
  const { phone } = usePhoneScreen();
  const [confirming, setConfirming] = useState(false);
  const { room, asking } = mini;
  const where = t('player.mini.where', { name, room });
  const offer = access?.kind === 'offer' ? access : null;
  const queue = access?.kind === 'full' ? access.queue : null;
  const [title, sub]: [ReactNode, ReactNode] =
    asking !== null
      ? [t('player.stillWatching.title'), <Left key="s" until={asking} />]
      : offer
        ? [<Left key="o" slot until={offer.expiresAt} />, where]
        : playing
          ? [name, room]
          : [
              queue === 'joining'
                ? t('player.queue.joining')
                : queue
                  ? t('player.mini.inLine', { position: queue.position, length: queue.length })
                  : t(`player.screen.${kind as Exclude<ScreenKind, 'live' | 'unstable'>}.title`, {
                      name,
                    }),
              where,
            ];
  const stop = () => (stopCosts(access, viewers) ? setConfirming(true) : mini.onStop());
  const card = mini.look === 'card';
  const icon = cn('relative rounded-full', !card && 'size-11 [&_svg]:size-5!');
  const x = (label: string, onClick: () => void) => (
    <Button
      variant="ghost"
      size="icon"
      className={icon}
      aria-label={label}
      title={label}
      onClick={onClick}
      data-testid="mini-stop"
    >
      <XIcon />
    </Button>
  );
  const waiting = viewers?.queueLength ?? 0;
  const ask = {
    title: t('room.phone.stopTitle'),
    body: waiting ? t('room.phone.stopWaiting', { count: waiting }) : t('room.phone.stopFull'),
    stay: t('player.stillWatching.continue'),
    go: t('player.stillWatching.stop'),
  };
  return (
    <div className={cn('flex min-w-0 flex-1 items-center gap-1', card && 'py-1.5 pr-1.5 pl-3')}>
      {/* The link covers the picture too; the buttons are above it. */}
      <Link
        {...mini.link}
        className={cn(
          'flex min-w-0 flex-1 flex-col justify-center rounded-md outline-none after:absolute after:inset-0 focus-visible:after:rounded-md focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset',
          !card && 'min-h-12',
        )}
        data-testid="mini-open"
      >
        {/* The countdown itself would be read out every second. */}
        {offer && (
          <span role="alert" className="sr-only">
            {t('player.queue.offer')}
          </span>
        )}
        <span
          role={offer ? undefined : 'status'}
          className={cn(
            'text-[0.9375rem] leading-5 font-semibold tabular-nums',
            card ? 'line-clamp-2' : 'truncate',
          )}
        >
          {title}
        </span>
        <span className="truncate text-[0.8125rem] leading-[1.125rem] text-muted-foreground tabular-nums">
          {sub}
        </span>
        <span className="sr-only">{t('voice.session.goTo', { room })}</span>
      </Link>
      {asking !== null ? (
        <>
          <Button className={cn('relative', !card && 'h-11 px-4')} onClick={mini.onKeep}>
            {t('player.mini.keep')}
          </Button>
          {x(t('player.stillWatching.stop'), mini.onStop)}
        </>
      ) : offer ? (
        <>
          <Button className={cn('relative', !card && 'h-11 px-4')} onClick={onAccept}>
            {t('room.live.watch')}
          </Button>
          {x(t('player.queue.decline'), mini.onStop)}
        </>
      ) : (
        <>
          {mini.sound && playing && sound && (
            <Button
              variant="ghost"
              size="icon"
              className={icon}
              aria-label={t(sound.muted ? 'player.mini.unmute' : 'player.mini.mute')}
              title={t(sound.muted ? 'player.mini.unmute' : 'player.mini.mute')}
              onClick={sound.toggle}
            >
              {sound.muted ? <SpeakerXIcon /> : <SpeakerHighIcon />}
            </Button>
          )}
          {mini.voice && (
            // Where the stream's sound is beside it, a line keeps the voice's own speaker apart.
            <div className={cn('relative flex min-w-0', mini.sound && 'ml-1 border-l pl-3')}>
              {mini.voice}
            </div>
          )}
          {x(t(queue ? 'player.queue.leave' : 'player.stillWatching.stop'), stop)}
        </>
      )}
      {phone ? (
        <AskSheet
          open={confirming}
          onClose={() => setConfirming(false)}
          {...ask}
          destructive
          onGo={mini.onStop}
        />
      ) : (
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{ask.title}</AlertDialogTitle>
              <AlertDialogDescription>{ask.body}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{ask.stay}</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={mini.onStop}>
                {ask.go}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

/** The seconds left, counting down: before watching stops, or of an offered slot. */
function Left({ until, slot = false }: { until: number; slot?: boolean }) {
  const { t } = useTranslation();
  const seconds = Math.max(0, Math.ceil((until - useNow(250)) / 1000));
  return t(slot ? 'player.mini.slotFree' : 'player.mini.stopsIn', { seconds });
}

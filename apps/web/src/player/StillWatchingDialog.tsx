// SPDX-License-Identifier: AGPL-3.0-only
import { EyeIcon } from '@phosphor-icons/react';
import { useId } from 'react';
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
import { useNow } from '../hooks/use-now.ts';
import type { IdleState } from './brakes.ts';
import { STATE_BUTTONS } from './StateScreen.tsx';

/** Brake 6 (PLANO 15): "Still watching?", with the seconds left before watching stops. */
export function StillWatchingDialog({
  idle,
  onContinue,
  onStop,
}: {
  idle: IdleState;
  onContinue: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AlertDialog
      open={idle.kind === 'asking'}
      onOpenChange={(open) => {
        // Escape or a click outside is an answer too: someone is there.
        if (!open) onContinue();
      }}
    >
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('player.stillWatching.title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {idle.kind === 'asking' && <Countdown deadline={idle.deadline} />}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onStop}>{t('player.stillWatching.stop')}</AlertDialogCancel>
          <AlertDialogAction onClick={onContinue}>
            {t('player.stillWatching.continue')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * The same question inside the phone's player, over the picture, so the chat stays in use: any
 * touch or key on the page answers it too (brakes.ts).
 */
export function StillWatchingPanel({
  deadline,
  onContinue,
  onStop,
}: {
  deadline: number;
  onContinue: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div
      role="alertdialog"
      aria-labelledby={id}
      aria-describedby={`${id}-d`}
      data-testid="still-watching"
      className="relative z-10 flex flex-1 flex-col items-center justify-center gap-1.5 bg-player/80 px-5 py-3 text-center"
    >
      <EyeIcon aria-hidden className="size-7" />
      <h3 id={id} className="text-base leading-tight font-semibold">
        {t('player.stillWatching.title')}
      </h3>
      <p id={`${id}-d`} className="text-[0.8125rem] text-player-foreground/80">
        <Countdown deadline={deadline} short />
      </p>
      <div className={STATE_BUTTONS}>
        <Button autoFocus onClick={onContinue}>
          {t('player.stillWatching.continue')}
        </Button>
        <Button variant="outline" onClick={onStop}>
          {t('player.stillWatching.stop')}
        </Button>
      </div>
    </div>
  );
}

/** Ticks only while the question is open. */
function Countdown({ deadline, short = false }: { deadline: number; short?: boolean }) {
  const { t } = useTranslation();
  const now = useNow(1000);
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return short
    ? t('player.stillWatching.short', { seconds })
    : t('player.stillWatching.description', { seconds });
}

// SPDX-License-Identifier: AGPL-3.0-only
import {
  ArrowLeftIcon,
  ChartBarIcon,
  CornersInIcon,
  CornersOutIcon,
  CursorClickIcon,
  GearSixIcon,
  PictureInPictureIcon,
  XIcon,
} from '@phosphor-icons/react';
import type { Layer, Rid } from '@openlive/client';
import { type ComponentProps, type ReactNode, type Ref, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';
import { BottomSheet, ChoiceRow, SheetGroup, SheetRow } from '../components/BottomSheet.tsx';
import { isIos } from '../lib/tips.ts';
import type { Quality } from './hooks.ts';
import type { PhonePlayer } from './Player.tsx';
import { type StatsProps, useStatsRows } from './StatsOverlay.tsx';

// The player's controls in the phone's room: 48 px icons that fit 360 px. Back and stop are alone
// in their corners; sound, quality, picture in picture and fullscreen are at the bottom. The stats
// live behind the quality.

const AUTO: Quality = 'auto';

/** A round 48 px button over the video. */
export function VideoButton({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        'relative flex size-[48px] shrink-0 items-center justify-center rounded-full outline-none hover:bg-player-foreground/15 focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-55 aria-pressed:bg-player-foreground/20 [&_svg]:size-[24px]',
        className,
      )}
      {...props}
    />
  );
}

export function PhoneControls({
  phone,
  playing,
  visible,
  volume,
  mute,
  click,
  clickRef,
  onQuality,
  pip,
  fullscreen,
}: {
  phone: PhonePlayer;
  playing: boolean;
  visible: boolean;
  /** Null without sound. */
  volume: { percent: number; set: (percent: number) => void } | null;
  mute: { icon: ReactNode; label: string; toggle: () => void };
  /** Visual clicks on the streamer's screen, where they allow them. */
  click: { on: boolean; toggle: () => void } | null;
  clickRef: Ref<HTMLButtonElement>;
  onQuality: () => void;
  pip: { on: boolean; toggle: () => void } | null;
  fullscreen: { on: boolean; toggle: () => void } | null;
}) {
  const { t } = useTranslation();
  // iPhone and iPad ignore a page's volume: only the sound button there.
  const [ios] = useState(() => isIos());
  const { wide } = phone;
  const band = cn(
    'absolute inset-x-0 flex items-center transition-opacity',
    wide
      ? 'pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))]'
      : 'px-1',
    visible ? 'opacity-100' : 'pointer-events-none opacity-0',
  );
  return (
    <div data-slot="player-controls" className="contents" data-visible={visible || undefined}>
      <div
        // Hidden controls are out of the way of a screen reader's focus only when it moves on.
        className={cn(
          band,
          'top-0 gap-1 pt-1 pb-6',
          playing && 'bg-linear-to-b from-player/75 to-transparent',
        )}
      >
        {wide ? <div className="min-w-0 flex-1 pl-3">{phone.heading}</div> : phone.back}
        {!wide && <span className="flex-1" />}
        {wide && phone.actions}
        {phone.onStop && (
          <VideoButton
            className={wide ? 'ml-3' : undefined}
            onClick={phone.onStop}
            aria-label={t('player.stillWatching.stop')}
            data-testid="stop-watching"
          >
            <XIcon />
          </VideoButton>
        )}
      </div>
      {(playing || wide) && (
        <div
          className={cn(
            band,
            'bottom-0 pt-6',
            wide ? 'pb-[max(0.5rem,env(safe-area-inset-bottom))]' : 'pb-1',
            playing && 'bg-linear-to-t from-player/90 to-transparent',
          )}
        >
          {playing && (
            <>
              <VideoButton
                onClick={mute.toggle}
                disabled={volume === null}
                aria-label={mute.label}
                aria-keyshortcuts="M"
              >
                {mute.icon}
              </VideoButton>
              {volume === null ? (
                <span className="truncate text-xs">{t('player.noAudio')}</span>
              ) : (
                !ios && (
                  <Slider
                    className="h-11 w-30 min-w-12 shrink [&_[data-slot=slider-range]]:bg-player-foreground [&_[data-slot=slider-thumb]]:border-player-foreground [&_[data-slot=slider-track]]:bg-player-foreground/55"
                    min={0}
                    max={100}
                    step={5}
                    value={[volume.percent]}
                    onValueChange={([value = 0]) => volume.set(value)}
                    aria-label={t('player.volume')}
                  />
                )
              )}
            </>
          )}
          <span className="min-w-1 flex-1" />
          {wide && phone.voice && (
            <>
              {phone.voice}
              <span aria-hidden className="mx-1.5 h-6 w-px shrink-0 bg-player-foreground/40" />
            </>
          )}
          {click && (
            <VideoButton
              ref={clickRef}
              onClick={click.toggle}
              aria-pressed={click.on}
              aria-label={click.on ? t('pointer.leave') : t('pointer.enter')}
              data-testid="player-click-mode"
            >
              <CursorClickIcon />
            </VideoButton>
          )}
          {playing && (
            <VideoButton
              onClick={onQuality}
              aria-label={t('player.quality.andStats')}
              aria-haspopup="dialog"
            >
              <GearSixIcon />
            </VideoButton>
          )}
          {playing && pip && (
            <VideoButton onClick={pip.toggle} aria-pressed={pip.on} aria-label={t('player.pip')}>
              <PictureInPictureIcon />
            </VideoButton>
          )}
          {fullscreen && (
            <VideoButton
              onClick={fullscreen.toggle}
              aria-label={fullscreen.on ? t('player.fullscreenExit') : t('player.fullscreen')}
              aria-keyshortcuts="F"
            >
              {fullscreen.on ? <CornersInIcon /> : <CornersOutIcon />}
            </VideoButton>
          )}
        </div>
      )}
    </div>
  );
}

/** The quality to receive and, one row further, the stats. */
export function QualitySheet({
  name,
  open,
  onOpenChange,
  showStats,
  onStats,
  quality,
  onQuality,
  layers,
  layerLabel,
  stats,
}: {
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  showStats: boolean;
  onStats: (show: boolean) => void;
  quality: Quality;
  onQuality: (quality: Quality) => void;
  layers: readonly Layer[];
  layerLabel: (layer: Layer | undefined) => string;
  stats: StatsProps;
}) {
  const { t } = useTranslation();
  const rows = useStatsRows(stats);
  const now = layerLabel(stats.layer);
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={showStats ? t('player.stats.title') : t('player.quality.label')}
      description={t('player.label', { name })}
    >
      {showStats ? (
        <>
          {rows.length === 0 ? (
            <p className="text-[0.9375rem] text-muted-foreground">{t('player.stats.waiting')}</p>
          ) : (
            <dl className="flex flex-col divide-y rounded-lg border bg-card text-[0.9375rem]">
              {rows.map(([label, value]) => (
                <div
                  key={label}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 px-3.5 py-2"
                >
                  <dt>{label}</dt>
                  <dd className="ml-auto text-right text-sm text-muted-foreground tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <SheetGroup>
            <SheetRow icon={<ArrowLeftIcon />} onClick={() => onStats(false)}>
              {t('player.quality.label')}
            </SheetRow>
          </SheetGroup>
        </>
      ) : (
        <>
          {layers.length > 1 && (
            <SheetGroup role="radiogroup" note={t('player.quality.cellular')}>
              <ChoiceRow
                checked={quality === AUTO}
                onSelect={() => onQuality(AUTO)}
                hint={now ? t('player.quality.autoNow', { layer: now }) : undefined}
              >
                {t('player.quality.auto')}
              </ChoiceRow>
              {layers.map((layer) => (
                <ChoiceRow
                  key={layer.rid}
                  checked={quality === layer.rid}
                  onSelect={() => onQuality(layer.rid as Rid)}
                >
                  {layerLabel(layer)}
                </ChoiceRow>
              ))}
            </SheetGroup>
          )}
          <SheetGroup>
            <SheetRow icon={<ChartBarIcon />} leads onClick={() => onStats(true)}>
              {t('player.stats.title')}
            </SheetRow>
          </SheetGroup>
        </>
      )}
    </BottomSheet>
  );
}

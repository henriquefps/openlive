// SPDX-License-Identifier: AGPL-3.0-only
import type { Quality } from '@openlive/client';
import { ChartBar } from 'phosphor-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChoiceRow, Group, ListRow, Sheet } from '../components/ui/index.ts';
import type { WatchSnapshot } from './controller.ts';
import { layerLabel, layerOf, qualityOptions, statsLines } from './format.ts';
import type { RnSource } from './rtc.ts';

const RADIOS = 'radiogroup';
const AUTO: { value: Quality; label: null } = { value: 'auto', label: null };

/** The quality of the stream, and its stats as a second step of the same sheet. */
export function QualitySheet({
  snapshot,
  onPick,
  onClose,
}: {
  snapshot: WatchSnapshot<RnSource>;
  onPick: (quality: Quality) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [stats, setStats] = useState(false);
  const description = t('player.label', { name: snapshot.ownerName ?? t('player.someone') });
  const layer = layerOf(snapshot.layers, snapshot.layer);
  if (stats) {
    const { sample } = snapshot;
    const lines = statsLines(sample, {
      layer: layer ? layerLabel(layer) : null,
      ttffMs: snapshot.ttffMs,
      codec: snapshot.codec,
    });
    return (
      <Sheet
        open
        grouped
        onClose={onClose}
        onBack={() => setStats(false)}
        title={t('player.stats.title')}
        description={description}
      >
        <Group>
          {lines.length === 0 ? <ListRow title={t('player.stats.waiting')} /> : null}
          {lines.map((line) => (
            <ListRow key={line.key} title={t(`player.stats.${line.key}`)} value={line.value} />
          ))}
          {sample ? (
            <ListRow
              title={t('player.stats.frames')}
              description={t('player.stats.framesValue', {
                decoded: sample.framesDecoded,
                freezes: sample.freezeCount,
                lost: sample.packetsLost,
              })}
            />
          ) : null}
        </Group>
      </Sheet>
    );
  }
  const options = qualityOptions(snapshot.layers);
  return (
    <Sheet
      open
      grouped
      onClose={onClose}
      title={t('mobile.player.quality')}
      description={description}
    >
      <Group accessibilityRole={RADIOS} footnote={t('mobile.player.cellularHint')}>
        {(options.length > 0 ? options : [AUTO]).map((option) => (
          <ChoiceRow
            key={option.value}
            title={option.label ?? t('player.quality.auto')}
            description={
              option.value !== 'auto'
                ? undefined
                : layer && snapshot.quality === 'auto'
                  ? t('mobile.player.autoNow', { layer: layerLabel(layer) })
                  : t('mobile.player.autoHint')
            }
            selected={snapshot.quality === option.value}
            onSelect={() => onPick(option.value)}
          />
        ))}
      </Group>
      <Group>
        <ListRow
          icon={ChartBar}
          title={t('player.stats.title')}
          chevron
          onPress={() => setStats(true)}
        />
      </Group>
    </Sheet>
  );
}

// SPDX-License-Identifier: AGPL-3.0-only
import type { Space } from '@openlive/client';
import { ArrowClockwise, WarningCircle } from 'phosphor-react-native';
import { type ComponentProps, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';
import { Group, type GroupedPage, ListRow } from '../../components/ui/index.ts';
import { errorText } from '../../i18n/errors.ts';
import { isUnauthenticated } from '../../lib/api.ts';
import { toast } from '../../notices/notify.ts';
import { font, useTheme } from '../../theme.ts';

/** What every section of a space gets. */
export interface SectionProps {
  origin: string;
  space: Space;
  /** The caller's user id on this server. */
  selfId: string;
  /** The page's title, its way back and pull to refresh: a section is a GroupedPage of its own. */
  page: Omit<ComponentProps<typeof GroupedPage>, 'children'>;
}

/** A failed read: the message in the screen's language and a retry. */
export function QueryFailure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <Group>
      <ListRow
        icon={WarningCircle}
        title={isUnauthenticated(error) ? t('errors.unauthenticated') : errorText(t, error)}
      />
      <ListRow icon={ArrowClockwise} title={t('common.retry')} tone="strong" onPress={onRetry} />
    </Group>
  );
}

/** The error of a change as a toast (the web's `toast.error(translateError(...))`). */
export function useErrorToast(): (error: unknown) => void {
  const { t } = useTranslation();
  return useCallback((error: unknown) => toast(errorText(t, error), { kind: 'warning' }), [t]);
}

/** The time now, read again every `every` ms (countdowns). */
export function useNow(every = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(id);
  }, [every]);
  return now;
}

/** A line of small muted text. */
export function Hint({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text style={[styles.hint, { color: colors.mutedForeground }]}>{children}</Text>;
}

export function ErrorLine({ error }: { error: unknown }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (!error) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: colors.destructive }]}>
      {errorText(t, error)}
    </Text>
  );
}

const styles = StyleSheet.create({
  hint: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
});

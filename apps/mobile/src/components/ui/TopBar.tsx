// SPDX-License-Identifier: AGPL-3.0-only
import { ArrowLeft } from 'phosphor-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { font, useTheme } from '../../theme.ts';
import { IconButton } from './IconButton.tsx';
import { Skeleton } from './Skeleton.tsx';

/** The 56 px header of a page: back, the title with an optional line under it, and IconButtons. */
export function TopBar({
  title,
  leading,
  subtitle,
  onBack,
  backTo,
  actions,
}: {
  /** Undefined while it loads: a skeleton. */
  title: string | undefined;
  /** Before the title: the icon of the server the page is about. */
  leading?: ReactNode;
  subtitle?: string | undefined;
  /** Absent on the top level (the server list). */
  onBack?: (() => void) | undefined;
  /** The name of the page that back opens, for screen readers. */
  backTo?: string | undefined;
  actions?: ReactNode;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <View style={styles.bar}>
      {onBack ? (
        <IconButton
          icon={ArrowLeft}
          label={backTo ? t('mobile.nav.backTo', { name: backTo }) : t('common.back')}
          onPress={onBack}
        />
      ) : null}
      {leading}
      <View
        style={[styles.text, leading ? styles.afterLeading : undefined, !onBack && styles.first]}
      >
        {title === undefined ? (
          <Skeleton width={160} height={22} />
        ) : (
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.foreground }]}
            numberOfLines={1}
          >
            {title}
          </Text>
        )}
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.mutedForeground }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actions}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 56,
    paddingHorizontal: 4,
    // Only shows with large text, when two lines are taller than the bar.
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
  },
  text: { flex: 1 },
  afterLeading: { paddingLeft: 10 },
  first: { paddingLeft: 16 },
  title: { fontFamily: font.semibold, fontSize: 18, lineHeight: 22 },
  subtitle: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
});

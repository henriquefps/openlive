// SPDX-License-Identifier: AGPL-3.0-only
import type { ComponentProps, ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { font, type Palette, useTheme } from '../../theme.ts';
import { TopBar } from './TopBar.tsx';

/** Pull to refresh in the theme's colors, for a ScrollView's `refreshControl`. */
export function refreshControl(
  colors: Palette,
  onRefresh: (() => void) | undefined,
  refreshing = false,
) {
  return onRefresh ? (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={colors.primary}
      colors={[colors.primary]}
      progressBackgroundColor={colors.card}
    />
  ) : undefined;
}

/**
 * A page made of Groups: the TopBar, one line saying what the page covers, then the groups in one
 * scrolling column on the background.
 */
export function GroupedPage({
  intro,
  refreshing,
  onRefresh,
  children,
  ...bar
}: ComponentProps<typeof TopBar> & {
  intro?: string | undefined;
  /** Pull to refresh. */
  refreshing?: boolean | undefined;
  onRefresh?: (() => void) | undefined;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]}>
      <TopBar {...bar} />
      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl(colors, onRefresh, refreshing)}
      >
        {intro ? (
          <Text style={[styles.intro, { color: colors.mutedForeground }]}>{intro}</Text>
        ) : null}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  body: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 16,
    gap: 16,
  },
  intro: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
});

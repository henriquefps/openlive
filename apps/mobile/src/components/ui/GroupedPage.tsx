// SPDX-License-Identifier: AGPL-3.0-only
import type { ComponentProps, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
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
  footer,
  children,
  ...bar
}: ComponentProps<typeof TopBar> & {
  intro?: string | undefined;
  /** Pull to refresh. */
  refreshing?: boolean | undefined;
  onRefresh?: (() => void) | undefined;
  /** Pinned under the page: the buttons of a form with unsaved changes. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]}>
      <TopBar {...bar} />
      {/* The app draws edge to edge, so Android does not make room for the keyboard by itself. */}
      <KeyboardAvoidingView behavior="padding" style={styles.page}>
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
        {footer ? (
          <View style={[styles.footer, { borderColor: colors.border }]}>{footer}</View>
        ) : null}
      </KeyboardAvoidingView>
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
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 8,
  },
  intro: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
});

// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import { font, useTheme } from '../../theme.ts';

/** The small label above a group: the only uppercase, letter-spaced text of the app. */
export function Eyebrow({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.text, { color: colors.mutedForeground }]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    fontFamily: font.medium,
    fontSize: 12,
    letterSpacing: 0.96,
    textTransform: 'uppercase',
  },
});

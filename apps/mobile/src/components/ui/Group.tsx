// SPDX-License-Identifier: AGPL-3.0-only
import { createContext, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { font, radius, useTheme } from '../../theme.ts';
import { Eyebrow } from './Eyebrow.tsx';

/** The side padding of a row, which the group's title and footnote align with. */
export const ROW_PADDING = 14;

/** The width every row of the group gives to its icon or picture, so the texts line up. */
export const LeadingSizeContext = createContext<number>(20);

/**
 * A card of rows (ListRow, ChoiceRow, SwitchRow) on the page's or the sheet's background, with an
 * eyebrow title above and a footnote below. The rows draw the hairlines between them.
 */
export function Group({
  title,
  titleLeading,
  footnote,
  leadingSize = 20,
  accessibilityRole,
  children,
}: {
  title?: string | undefined;
  /** A 20 px picture before the title: the icon of the server the rows are about. */
  titleLeading?: ReactNode;
  /** What does not fit in one line under a row: what the choice changes, what is removed. */
  footnote?: string | undefined;
  /**
   * 36 when a row starts with a picture (`leading`), 80 for a stream's preview; its rows with an
   * icon center it in the same width.
   */
  leadingSize?: 20 | 36 | 80;
  /** `radiogroup` for a group of ChoiceRow. */
  accessibilityRole?: 'radiogroup';
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const card = (
    <View
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityRole && title}
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      <LeadingSizeContext.Provider value={leadingSize}>{children}</LeadingSizeContext.Provider>
    </View>
  );
  if (!title && !footnote) return card;
  return (
    <View style={styles.group}>
      {title ? (
        <View style={[styles.aligned, styles.title]}>
          {titleLeading}
          <Eyebrow>{title}</Eyebrow>
        </View>
      ) : null}
      {card}
      {footnote ? (
        <Text style={[styles.aligned, styles.footnote, { color: colors.mutedForeground }]}>
          {footnote}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 6 },
  // Clips the hairline of the first row (see ListRow).
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  aligned: { paddingHorizontal: ROW_PADDING },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  footnote: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
});

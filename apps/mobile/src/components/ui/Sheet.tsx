// SPDX-License-Identifier: AGPL-3.0-only
import { createContext, type ReactNode, useContext, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dialogs } from '../../lib/dialogs.ts';
import { font, radius, useTheme } from '../../theme.ts';

const SLIDE = 'slide';
const BOTTOM = ['bottom'] as const;

/**
 * How much of the top of the screen the sheets below this point neither darken nor cover: the
 * video being watched. 0 for the rest of the app.
 */
export const SheetClearContext = createContext(0);

/**
 * The web's ResponsiveDialog on a phone: from the bottom, a title, a description and a scrolling
 * body. Tapping outside or the system back closes it. New sheets are `grouped`: a handle, and
 * Groups on the background color, as a page. Without it, the card of the older forms.
 */
export function Sheet({
  open,
  onClose,
  onBack,
  title,
  description,
  grouped = false,
  leading,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** The system back, when it does not close: a step of the sheet returns to the one before. */
  onBack?: (() => void) | undefined;
  title: string;
  description?: string | undefined;
  /** The body is made of Groups. */
  grouped?: boolean;
  /** At the left of the title: the Avatar of the person it is about. */
  leading?: ReactNode;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const clear = useContext(SheetClearContext);
  const { height } = useWindowDimensions();
  useEffect(() => (open ? dialogs.opened() : undefined), [open]);
  // A video that fills the screen (landscape) cannot stay uncovered: the sheet goes over it.
  const maxHeight = clear > 0 && clear < height * 0.6 ? height - clear : height * 0.9;
  return (
    <Modal
      visible={open}
      transparent
      animationType={SLIDE}
      onRequestClose={onBack ?? onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <Pressable
          style={styles.fill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
        >
          <View style={[styles.backdrop, { top: clear }, grouped && styles.groupedBackdrop]} />
        </Pressable>
        <SafeAreaView
          edges={BOTTOM}
          style={[
            styles.sheet,
            { maxHeight },
            grouped
              ? [styles.groupedSheet, { backgroundColor: colors.background }]
              : { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          {grouped ? (
            <View style={[styles.handle, { backgroundColor: colors.mutedForeground }]} />
          ) : null}
          <View style={[styles.header, grouped && styles.groupedHeader]}>
            {leading}
            <View style={[styles.headerText, grouped && styles.groupedHeaderText]}>
              <Text
                accessibilityRole="header"
                style={[styles.title, grouped && styles.groupedTitle, { color: colors.foreground }]}
              >
                {title}
              </Text>
              {description ? (
                <Text
                  style={[
                    styles.description,
                    grouped && styles.groupedDescription,
                    { color: colors.mutedForeground },
                  ]}
                >
                  {description}
                </Text>
              ) : null}
            </View>
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    borderTopLeftRadius: radius.card + 4,
    borderTopRightRadius: radius.card + 4,
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerText: { flex: 1, gap: 4 },
  title: { fontFamily: font.semibold, fontSize: 18 },
  description: { fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  body: { padding: 16, gap: 16 },
  groupedBackdrop: { backgroundColor: 'rgba(0,0,0,0.55)' },
  groupedSheet: {
    borderWidth: 0,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    // Over the end of the backdrop, so its rounded corners show the dimmed page.
    marginTop: -(radius.card + 4),
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    opacity: 0.5,
    alignSelf: 'center',
    marginTop: 8,
  },
  groupedHeader: { paddingTop: 12 },
  groupedHeaderText: { gap: 0 },
  groupedTitle: { fontSize: 17, lineHeight: 22 },
  groupedDescription: { fontSize: 13, lineHeight: 18 },
});

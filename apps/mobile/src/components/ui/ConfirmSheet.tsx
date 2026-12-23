// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { font, useTheme } from '../../theme.ts';
import { Button } from './Button.tsx';
import { Sheet } from './Sheet.tsx';

/** A question asked before something that is hard to undo. */
export interface Confirmation {
  title: string;
  /** What happens, and what stays. */
  message: string;
  /** The verb of the button, never "OK". */
  action: string;
  /** The other button, when it is not "Cancel". */
  cancel?: string;
  /** Default true: the button is red. */
  destructive?: boolean;
  onConfirm: () => void;
  /** Answered no, or closed without an answer. */
  onCancel?: () => void;
}

/** The kit's confirm dialog: a grouped sheet, cancel first. `null` closes it. */
export function ConfirmSheet({
  confirmation,
  onClose,
}: {
  confirmation: Confirmation | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (!confirmation) return null;
  const { title, message, action, destructive = true, onConfirm } = confirmation;
  const cancel = () => {
    onClose();
    confirmation.onCancel?.();
  };
  return (
    <Sheet grouped open onClose={cancel} title={title}>
      <Text style={[styles.message, { color: colors.foreground }]}>{message}</Text>
      <View style={styles.actions}>
        <Button
          label={confirmation.cancel ?? t('common.cancel')}
          variant="outline"
          onPress={cancel}
        />
        <Button
          label={action}
          variant={destructive ? 'destructive' : 'default'}
          onPress={() => {
            onClose();
            onConfirm();
          }}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  message: { fontFamily: font.regular, fontSize: 15, lineHeight: 21 },
  // Wraps instead of cutting a label when the text is large.
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
});

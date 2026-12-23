// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Body, Button } from '../../components/ui.tsx';
import { Sheet } from '../../components/ui/index.ts';
import { voiceSessions } from '../host.ts';
import { useVoiceSessionsState } from '../hooks.ts';

const cancel = () => voiceSessions.cancelSwitch();

/** "Switch to <room>?": joining voice here leaves the other room's voice. */
export function SwitchDialog() {
  const { t } = useTranslation();
  const { pendingSwitch } = useVoiceSessionsState();
  if (!pendingSwitch) return null;
  return (
    <Sheet
      open
      grouped
      onClose={cancel}
      title={t('voice.session.switchTitle', { room: pendingSwitch.to.name })}
    >
      <Body>{t('voice.session.switchBody', { room: pendingSwitch.from.name })}</Body>
      <View style={styles.confirm}>
        <Button label={t('common.cancel')} variant="outline" onPress={cancel} />
        <Button label={t('voice.session.switch')} onPress={() => voiceSessions.confirmSwitch()} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  confirm: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
});

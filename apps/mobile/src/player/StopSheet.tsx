// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Body, Button } from '../components/ui.tsx';
import { Sheet } from '../components/ui/index.ts';
import { watchHost } from './host.ts';

/** The X of a stream others want: stopping means the end of the queue. */
export function StopSheet({
  waiting,
  onClose,
}: {
  /** People in line for a slot; 0 when it is only full. */
  waiting: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet open grouped onClose={onClose} title={t('mobile.room.stopTitle')}>
      <Body>
        {waiting > 0 ? t('mobile.room.stopWaiting', { count: waiting }) : t('mobile.room.stopFull')}
      </Body>
      <View style={styles.confirm}>
        <Button label={t('player.stillWatching.continue')} variant="outline" onPress={onClose} />
        <Button
          label={t('player.stillWatching.stop')}
          variant="destructive"
          onPress={() => {
            onClose();
            watchHost.close();
          }}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  confirm: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
});

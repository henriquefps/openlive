// SPDX-License-Identifier: AGPL-3.0-only
import { type BarcodeSettings, CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button } from '../components/ui.tsx';
import { TopBar } from '../components/ui/index.ts';
import { type AppLink, parseScanned } from '../lib/deeplink.ts';
import { font, radius, useTheme } from '../theme.ts';

const QR_ONLY: BarcodeSettings = { barcodeTypes: ['qr'] };

/** Reads the QR code of an instance address or an invite. */
export function ScanScreen({
  onBack,
  onResult,
}: {
  onBack: () => void;
  onResult: (link: Extract<AppLink, { kind: 'join' }>) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [unknown, setUnknown] = useState(false);
  const done = useRef(false);

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]}>
      <TopBar title={t('scan.title')} onBack={onBack} />
      <View style={styles.body}>
        {permission?.granted ? (
          <>
            <Text style={[styles.intro, { color: colors.mutedForeground }]}>{t('scan.hint')}</Text>
            <View style={styles.frame}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={QR_ONLY}
                onBarcodeScanned={({ data }) => {
                  if (done.current) return;
                  const link = parseScanned(data);
                  if (link.kind === 'join') {
                    done.current = true;
                    onResult(link);
                  } else {
                    setUnknown(true);
                  }
                }}
              />
            </View>
            {unknown ? <Body tone="destructive">{t('scan.unknown')}</Body> : null}
          </>
        ) : (
          <>
            <Text style={[styles.intro, { color: colors.mutedForeground }]}>
              {t('scan.permission')}
            </Text>
            <Button label={t('scan.grant')} onPress={() => void requestPermission()} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  body: {
    flex: 1,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 16,
    gap: 16,
  },
  // As a GroupedPage's; this one does not scroll, so that the camera takes the height left.
  intro: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
  frame: { flex: 1, maxHeight: 420, borderRadius: radius.card, overflow: 'hidden' },
});

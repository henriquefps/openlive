// SPDX-License-Identifier: AGPL-3.0-only
import {
  DeviceMobileIcon,
  DownloadSimpleIcon,
  ExportIcon,
  type Icon,
  PlusSquareIcon,
  SquaresFourIcon,
  XIcon,
} from '@phosphor-icons/react';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAppName } from '../api/instance.ts';
import { isIos, markTipSeen, tipSeen } from '../lib/tips.ts';
import { isInstalled, useInstallPrompt } from './install.ts';

const STEPS: [step: 'share' | 'add' | 'open', icon: Icon][] = [
  ['share', ExportIcon],
  ['add', PlusSquareIcon],
  ['open', SquaresFourIcon],
];

/** An iPhone has no install button: the way is Share, then Add to Home Screen. */
export function IosInstallGuide() {
  const { t } = useTranslation();
  const name = useAppName();
  return (
    <ol className="flex max-w-lg flex-col gap-3" data-testid="ios-install-guide">
      {STEPS.map(([step, StepIcon], index) => (
        <li key={step} className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-muted/50">
            <StepIcon className="size-5" aria-hidden />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-[0.9375rem] font-medium">
              {`${index + 1}. ${t(`install.ios.${step}.title`, { name })}`}
            </span>
            <span className="text-sm text-muted-foreground">{t(`install.ios.${step}.body`)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Settings > Install the web app: the way for this browser. */
export function InstallSettings() {
  const { t } = useTranslation();
  const install = useInstallPrompt();
  const name = useAppName();
  if (isInstalled()) return <p className="text-[0.9375rem]">{t('install.done')}</p>;
  if (isIos()) return <IosInstallGuide />;
  if (!install) return <p className="max-w-lg text-[0.9375rem]">{t('install.menu')}</p>;
  return (
    <Button className="self-start" onClick={install}>
      <DownloadSimpleIcon data-icon="inline-start" />
      {t('install.action', { name })}
    </Button>
  );
}

const HINT = 'install-ios';

/** On an iPhone, in the browser: that there is a Home Screen version. Dismissed for good. */
export function InstallHint() {
  const { t } = useTranslation();
  const [show, setShow] = useState(() => isIos() && !isInstalled() && !tipSeen(HINT));
  if (!show) return null;
  return (
    <Alert className="max-w-lg pr-12" data-testid="install-hint">
      <DeviceMobileIcon />
      <AlertTitle>{t('install.hint.title')}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-2">
        <span>{t('install.hint.body')}</span>
        <Button asChild size="sm" variant="outline" className="text-foreground no-underline!">
          <Link to="/settings/$screen" params={{ screen: 'web-app' }}>
            {t('install.hint.how')}
          </Link>
        </Button>
      </AlertDescription>
      <Button
        variant="ghost"
        size="icon-sm"
        className="absolute top-1.5 right-1.5 max-md:size-11"
        aria-label={t('install.hint.dismiss')}
        onClick={() => {
          markTipSeen(HINT);
          setShow(false);
        }}
      >
        <XIcon />
      </Button>
    </Alert>
  );
}

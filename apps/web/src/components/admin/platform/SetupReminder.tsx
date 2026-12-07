// SPDX-License-Identifier: AGPL-3.0-only
import { RocketLaunchIcon, XIcon } from '@phosphor-icons/react';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { type Onboarding, ONBOARDING_STEPS } from '../../../api/onboarding.ts';

const REMINDER_KEY = 'openlive.setupReminder.dismissed';

function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(REMINDER_KEY) === '1';
  } catch {
    return false;
  }
}

/** A skipped wizard: a reminder until it is completed, dismissible for this browser session. */
export function SetupReminder({ onboarding }: { onboarding: Onboarding }) {
  const { t } = useTranslation();
  const [dismissed, setDismissed] = useState(readDismissed);
  if (dismissed) return null;
  const dismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(REMINDER_KEY, '1');
    } catch {
      // Then it comes back on the next visit to this page.
    }
  };
  return (
    <Alert>
      <RocketLaunchIcon />
      <AlertTitle>{t('admin.setup.reminder.title')}</AlertTitle>
      <AlertDescription>
        {t('admin.setup.reminder.body', { step: onboarding.step, total: ONBOARDING_STEPS })}
      </AlertDescription>
      <AlertAction className="flex items-center gap-1">
        <Button asChild variant="outline">
          <Link to="/admin/setup">{t('admin.setup.reminder.resume')}</Link>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('admin.setup.reminder.dismiss')}
          onClick={dismiss}
        >
          <XIcon />
        </Button>
      </AlertAction>
    </Alert>
  );
}

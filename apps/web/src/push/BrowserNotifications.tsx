// SPDX-License-Identifier: AGPL-3.0-only
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { meQuery } from '../api/auth.ts';
import { ApiError, errorBodyOf } from '../api/client.ts';
import { QueryError } from '../components/QueryError.tsx';
import { translateError } from '../i18n/errors.ts';
import { isIos } from '../lib/tips.ts';
import { browserPushQuery, type PushChoice, pushSupport, savePush, stopPush } from './browser.ts';
import { IosInstallGuide } from './InstallApp.tsx';

const KINDS = ['mentions', 'streams'] as const;

/** What turning them on starts with. */
const EVERYTHING: PushChoice = { mentions: true, streams: true };

/** Settings > Notifications, first part: what reaches this browser with Openlive closed. */
export function BrowserNotifications() {
  const { t } = useTranslation();
  // Read again after the browser's question, which may end in "blocked".
  const [support, setSupport] = useState(pushSupport);
  const content: Record<typeof support, () => ReactNode> = {
    'ios-install': () => (
      <>
        <FieldDescription>{t('push.iosInstall')}</FieldDescription>
        <IosInstallGuide />
      </>
    ),
    unsupported: () => (
      <FieldDescription>{t(isIos() ? 'push.iosOld' : 'push.unsupported')}</FieldDescription>
    ),
    blocked: () => (
      <FieldDescription>{t(isIos() ? 'push.iosBlocked' : 'push.blocked')}</FieldDescription>
    ),
    ready: () => <PushSwitches onAsked={() => setSupport(pushSupport())} />,
  };
  return (
    <FieldSet data-testid="browser-notifications" data-state={support}>
      <FieldLegend variant="label">{t('push.title')}</FieldLegend>
      {content[support]()}
    </FieldSet>
  );
}

function PushSwitches({ onAsked }: { onAsked: () => void }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const me = useQuery(meQuery);
  const push = useQuery(browserPushQuery);
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const save = useMutation({
    mutationFn: async (choice: PushChoice | null) => {
      if (!choice) return stopPush();
      await savePush(me.data?.user.id ?? '', push.data?.publicKey ?? '', choice, locale);
    },
    onSettled: () => {
      onAsked();
      return queryClient.invalidateQueries({ queryKey: browserPushQuery.queryKey });
    },
  });
  if (push.isPending || !me.data) return <Skeleton className="h-14 w-full" />;
  if (push.isError) return <QueryError error={push.error} onRetry={() => void push.refetch()} />;
  if (!push.data.publicKey) return <FieldDescription>{t('push.unavailable')}</FieldDescription>;
  const { choice } = push.data;
  return (
    <FieldGroup>
      <PushSwitch
        label={t('push.on')}
        hint={t('push.onHint')}
        checked={choice !== null}
        disabled={save.isPending}
        onChange={(on) => save.mutate(on ? EVERYTHING : null)}
      />
      {choice &&
        KINDS.map((kind) => (
          <PushSwitch
            key={kind}
            label={t(`push.kinds.${kind}`)}
            hint={t(`push.hints.${kind}`)}
            checked={choice[kind]}
            disabled={save.isPending}
            onChange={(on) => save.mutate({ ...choice, [kind]: on })}
          />
        ))}
      {save.isError && (
        <p className="text-sm text-destructive" role="alert">
          {save.error instanceof ApiError
            ? translateError(errorBodyOf(save.error), t)
            : t('push.failed')}
        </p>
      )}
    </FieldGroup>
  );
}

function PushSwitch(props: {
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <Field orientation="horizontal">
      <Switch
        id={id}
        checked={props.checked}
        disabled={props.disabled}
        onCheckedChange={props.onChange}
      />
      <FieldContent>
        <FieldLabel htmlFor={id}>{props.label}</FieldLabel>
        <FieldDescription>{props.hint}</FieldDescription>
      </FieldContent>
    </Field>
  );
}

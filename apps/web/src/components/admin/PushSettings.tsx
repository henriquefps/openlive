// SPDX-License-Identifier: AGPL-3.0-only
import { ArrowSquareOutIcon, FileIcon } from '@phosphor-icons/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { errorBodyOf } from '../../api/client.ts';
import { credentialsQuery, saveCredentials, sendTestPush } from '../../api/onboarding.ts';
import { translateError } from '../../i18n/errors.ts';
import { StatusBadge } from '../StatusBadge.tsx';

// Platform settings > Notifications: the instance's own Firebase project, which carries the
// Android app's push notifications (ADR 0063). Its two files are stored encrypted like the other
// provider credentials (ADR 0058) and never shown again.

const GUIDE = 'https://github.com/henriquefps/openlive/blob/main/docs/push-notifications.md';
const FILES = ['googleServices', 'serviceAccount'] as const;
const EMPTY = { googleServices: '', serviceAccount: '' };

export function PushSettings() {
  const { t } = useTranslation();
  const status = useQuery(credentialsQuery);
  const [draft, setDraft] = useState(EMPTY);
  const save = useMutation({
    mutationFn: saveCredentials,
    onSuccess: ([result]) => {
      if (result?.outcome !== 'failed') setDraft(EMPTY);
    },
  });
  const test = useMutation({ mutationFn: sendTestPush });
  if (status.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{translateError(errorBodyOf(status.error), t)}</AlertDescription>
      </Alert>
    );
  }
  if (!status.data) return <Skeleton className="h-40 w-full" />;

  const source = status.data.items.push;
  const locked = status.data.state === 'key_missing';
  const problem = save.data?.[0]?.code;
  const ready = draft.googleServices.trim() !== '' && draft.serviceAccount.trim() !== '';
  const guide = (
    <a
      href={GUIDE}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 self-start text-sm underline underline-offset-4"
    >
      {t('admin.push.guide')}
      <ArrowSquareOutIcon aria-hidden />
    </a>
  );

  return (
    <div className="flex flex-col gap-6" data-testid="section-notifications">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge tone={source === 'none' ? 'warning' : 'ok'}>
          {t(`admin.push.source.${source}`)}
        </StatusBadge>
        {source !== 'none' && (
          <Button variant="outline" disabled={test.isPending} onClick={() => test.mutate()}>
            {test.isPending && <Spinner data-icon="inline-start" />}
            {t('admin.push.test')}
          </Button>
        )}
        {source === 'stored' && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" disabled={save.isPending}>
                {t('admin.push.remove')}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('admin.push.removeTitle')}</AlertDialogTitle>
                <AlertDialogDescription>{t('admin.push.removeBody')}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => save.mutate({ firebase: null })}
                >
                  {t('admin.push.remove')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      {test.isError && <FieldError>{translateError(errorBodyOf(test.error), t)}</FieldError>}
      {test.data && (
        <p className="text-sm text-muted-foreground" role="status">
          {test.data.code
            ? t(`admin.push.codes.${test.data.code}`)
            : test.data.devices === 0
              ? t('admin.push.noDevice')
              : t('admin.push.sent', { count: test.data.devices, sent: test.data.sent })}
        </p>
      )}

      {source === 'env' ? null : locked ? (
        <>
          <p className="text-sm text-muted-foreground">{t('admin.push.secretsOnly')}</p>
          {guide}
        </>
      ) : (
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate({
              firebase: {
                googleServices: draft.googleServices.trim(),
                serviceAccount: draft.serviceAccount.trim(),
              },
            });
          }}
        >
          {guide}
          <FieldGroup>
            {FILES.map((key) => (
              <FileField
                key={key}
                label={t(`admin.push.${key}`)}
                hint={t(`admin.push.${key}Hint`)}
                value={draft[key]}
                onChange={(value) => setDraft((d) => ({ ...d, [key]: value }))}
              />
            ))}
          </FieldGroup>
          {save.isError && <FieldError>{translateError(errorBodyOf(save.error), t)}</FieldError>}
          {problem && <FieldError>{t(`admin.push.codes.${problem}`)}</FieldError>}
          <div>
            <Button type="submit" disabled={!ready || save.isPending}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              {t(source === 'stored' ? 'admin.push.replace' : 'admin.push.save')}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** The contents of a file from the Firebase console, pasted or read from the file. */
function FileField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const picker = useRef<HTMLInputElement>(null);
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <FieldDescription>{hint}</FieldDescription>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        spellCheck={false}
        className="max-h-40 font-mono"
      />
      <input
        ref={picker}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void file.text().then(onChange);
        }}
      />
      <div>
        <Button type="button" variant="outline" onClick={() => picker.current?.click()}>
          <FileIcon data-icon="inline-start" />
          {t('admin.push.choose')}
          <span className="sr-only">: {label}</span>
        </Button>
      </div>
    </Field>
  );
}

// SPDX-License-Identifier: AGPL-3.0-only
import { useMutation, useQuery } from '@tanstack/react-query';
import { type FormEvent, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  identityQuery,
  INSTANCE_NAME_MAX,
  removeInstanceIcon,
  saveInstanceName,
  uploadInstanceIcon,
} from '../../api/admin.ts';
import { errorBodyOf } from '../../api/client.ts';
import { translateError } from '../../i18n/errors.ts';
import { AVATAR_INPUT_TYPES, avatarFileProblem, loadImage } from '../../lib/avatar-image.ts';
import { renderInstanceIcon } from '../../lib/instance-icon.ts';

const DEFAULT_ICON = '/icon-192.png';

/**
 * Platform settings > Name and icon (ADR 0064, 0069): how the apps show this instance. Each is saved by
 * its own button, and goes back to the default (the address, the Openlive logo) the same way.
 */
export function IdentitySettings() {
  const { t } = useTranslation();
  const identity = useQuery(identityQuery);
  if (identity.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{translateError(errorBodyOf(identity.error), t)}</AlertDescription>
      </Alert>
    );
  }
  if (!identity.data) return <Skeleton className="h-40 w-full" />;
  return (
    <div data-testid="section-identity">
      <FieldGroup>
        <NameField key={identity.data.name ?? ''} saved={identity.data.name} />
        <FieldSeparator />
        <IconField iconUrl={identity.data.iconUrl} />
      </FieldGroup>
    </div>
  );
}

function NameField({ saved }: { saved: string | null }) {
  const { t } = useTranslation();
  const id = useId();
  const [value, setValue] = useState(saved ?? '');
  const save = useMutation({ mutationFn: saveInstanceName });
  const name = value.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(name);
  };
  return (
    <form onSubmit={submit}>
      <Field>
        <FieldLabel htmlFor={id}>{t('admin.identity.name')}</FieldLabel>
        <FieldDescription>
          {t('admin.identity.nameHint', { host: window.location.host })}
        </FieldDescription>
        <Input
          id={id}
          value={value}
          placeholder={window.location.host}
          maxLength={INSTANCE_NAME_MAX}
          autoComplete="off"
          onChange={(event) => setValue(event.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!name || name === saved || save.isPending}>
            {t('common.save')}
          </Button>
          {saved !== null && (
            <Button
              type="button"
              variant="outline"
              disabled={save.isPending}
              onClick={() => save.mutate(null)}
            >
              {t('admin.identity.useAddress')}
            </Button>
          )}
        </div>
        {save.isError && <FieldError>{translateError(errorBodyOf(save.error), t)}</FieldError>}
      </Field>
    </form>
  );
}

function IconField({ iconUrl }: { iconUrl: string | null }) {
  const { t } = useTranslation();
  const picker = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<'badType' | 'tooBig' | 'unreadable' | null>(null);
  const upload = useMutation({ mutationFn: uploadInstanceIcon });
  const remove = useMutation({ mutationFn: removeInstanceIcon });
  const pending = upload.isPending || remove.isPending;
  const failed = upload.error ?? remove.error;

  const choose = async (file: File) => {
    upload.reset();
    remove.reset();
    const wrong = avatarFileProblem(file);
    setProblem(wrong && (wrong === 'type' ? 'badType' : 'tooBig'));
    if (wrong) return;
    try {
      upload.mutate(await renderInstanceIcon(await loadImage(file)));
    } catch {
      setProblem('unreadable');
    }
  };

  return (
    <Field>
      <FieldLabel>{t('admin.identity.icon')}</FieldLabel>
      <FieldDescription>{t('admin.identity.iconHint')}</FieldDescription>
      <input
        ref={picker}
        type="file"
        accept={AVATAR_INPUT_TYPES.join(',')}
        hidden
        data-testid="icon-file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void choose(file);
        }}
      />
      <div className="flex flex-wrap items-center gap-4">
        <img
          src={iconUrl ?? DEFAULT_ICON}
          alt={t(iconUrl ? 'admin.identity.iconAlt' : 'admin.identity.defaultAlt')}
          className="size-16 rounded-2xl border object-cover"
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={pending} onClick={() => picker.current?.click()}>
            {t(iconUrl ? 'admin.identity.changeIcon' : 'admin.identity.chooseIcon')}
          </Button>
          {iconUrl && (
            <Button variant="outline" disabled={pending} onClick={() => remove.mutate()}>
              {t('admin.identity.useLogo')}
            </Button>
          )}
        </div>
      </div>
      {problem && <FieldError>{t(`settings.profile.photo.${problem}`)}</FieldError>}
      {failed && <FieldError>{translateError(errorBodyOf(failed), t)}</FieldError>}
    </Field>
  );
}

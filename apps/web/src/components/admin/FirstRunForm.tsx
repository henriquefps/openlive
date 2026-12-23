// SPDX-License-Identifier: AGPL-3.0-only
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { firstRun } from '../../api/admin.ts';
import { DISPLAY_NAME_MAX } from '../../api/auth.ts';
import { errorBodyOf } from '../../api/client.ts';
import { translateError } from '../../i18n/errors.ts';

/**
 * The first run of an instance with no login method yet (ADR 0058, a Deploy to Cloudflare button
 * instance): the install code creates the admin's account, then the onboarding sets the rest up.
 */
export function FirstRunForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const ids = { code: useId(), email: useId(), name: useId(), error: useId() };
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const run = useMutation({
    mutationFn: firstRun,
    onSuccess: () => void navigate({ to: '/admin/setup' }),
  });
  const invalid = run.isError || undefined;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run.mutate({ code: code.trim(), email: email.trim(), displayName: displayName.trim() });
      }}
    >
      <Alert>
        <AlertTitle>{t('home.firstRun.title')}</AlertTitle>
        <AlertDescription>{t('home.firstRun.intro')}</AlertDescription>
      </Alert>
      <Field data-invalid={invalid}>
        <FieldLabel htmlFor={ids.code}>{t('admin.claim.code')}</FieldLabel>
        <FieldDescription>{t('home.firstRun.codeHint')}</FieldDescription>
        <Input
          id={ids.code}
          required
          autoComplete="off"
          spellCheck={false}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={run.isError ? ids.error : undefined}
          className="font-mono"
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={ids.email}>{t('home.firstRun.email')}</FieldLabel>
        <FieldDescription>{t('home.firstRun.emailHint')}</FieldDescription>
        <Input
          id={ids.email}
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={ids.name}>{t('home.firstRun.name')}</FieldLabel>
        <Input
          id={ids.name}
          required
          autoComplete="nickname"
          maxLength={DISPLAY_NAME_MAX}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
      </Field>
      {run.isError && (
        <FieldError id={ids.error}>{translateError(errorBodyOf(run.error), t)}</FieldError>
      )}
      <div>
        <Button
          type="submit"
          disabled={run.isPending || !code.trim() || !email.trim() || !displayName.trim()}
        >
          {run.isPending ? t('admin.claim.submitting') : t('home.firstRun.submit')}
        </Button>
      </div>
    </form>
  );
}

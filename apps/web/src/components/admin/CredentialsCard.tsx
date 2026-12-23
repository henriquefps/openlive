// SPDX-License-Identifier: AGPL-3.0-only
import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { errorBodyOf } from '../../api/client.ts';
import {
  type CredentialItem,
  type CredentialsInput,
  credentialsQuery,
  saveCredentials,
} from '../../api/onboarding.ts';
import { translateError } from '../../i18n/errors.ts';
import { StatusBadge } from '../StatusBadge.tsx';

// The onboarding's provider screen on a Deploy to Cloudflare button instance (ADR 0058): a
// Cloudflare API token creates the Realtime app, the TURN key and the Turnstile widget; the
// analytics token and the login providers are stored as pasted. Values are never shown again.

const EMPTY = {
  token: '',
  accountId: '',
  analytics: '',
  resendKey: '',
  resendFrom: '',
  discordId: '',
  discordSecret: '',
};
type Draft = typeof EMPTY;

/** The form's sections: the items each one sets, and its fields (label `<key>`). */
const SECTIONS: readonly {
  id: 'cloudflare' | 'analytics' | 'email' | 'discord';
  items: readonly CredentialItem[];
  fields: readonly {
    key: keyof Draft;
    secret?: true;
    hint?: 'tokenHint' | 'accountIdHint' | 'analyticsHint' | 'resendFromHint';
  }[];
}[] = [
  {
    id: 'cloudflare',
    items: ['sfu', 'turn', 'turnstile'],
    fields: [
      { key: 'token', secret: true, hint: 'tokenHint' },
      { key: 'accountId', hint: 'accountIdHint' },
    ],
  },
  {
    id: 'analytics',
    items: ['analytics'],
    fields: [{ key: 'analytics', secret: true, hint: 'analyticsHint' }],
  },
  {
    id: 'email',
    items: ['email'],
    fields: [
      { key: 'resendKey', secret: true },
      { key: 'resendFrom', hint: 'resendFromHint' },
    ],
  },
  {
    id: 'discord',
    items: ['discord'],
    fields: [{ key: 'discordId' }, { key: 'discordSecret', secret: true }],
  },
];

function inputOf(d: Draft): CredentialsInput {
  const accountId = d.accountId.trim() || undefined;
  const out: CredentialsInput = {};
  if (d.token.trim()) out.cloudflare = { token: d.token.trim(), ...(accountId && { accountId }) };
  if (d.analytics.trim()) {
    out.analytics = { token: d.analytics.trim(), ...(accountId && { accountId }) };
  }
  if (d.resendKey.trim()) out.resend = { apiKey: d.resendKey.trim(), from: d.resendFrom.trim() };
  if (d.discordId.trim()) {
    out.discord = { clientId: d.discordId.trim(), clientSecret: d.discordSecret.trim() };
  }
  return out;
}

/** Shown in the checks step; renders nothing on an instance without CREDENTIALS_KEY. */
export function CredentialsCard() {
  const { t } = useTranslation();
  const id = useId();
  const status = useQuery(credentialsQuery);
  const [draft, setDraft] = useState(EMPTY);
  const save = useMutation({
    mutationFn: saveCredentials,
    onSuccess: () => setDraft(EMPTY),
  });
  if (!status.data || status.data.state === 'key_missing') return null;
  const { items, discordRedirect, state } = status.data;
  const input = inputOf(draft);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('admin.setup.credentials.title')}</CardTitle>
        <CardDescription>{t('admin.setup.credentials.intro')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(input);
          }}
        >
          {state === 'unreadable' && (
            <Alert variant="destructive">
              <AlertDescription>{t('admin.setup.credentials.unreadable')}</AlertDescription>
            </Alert>
          )}
          {SECTIONS.map((section, i) => (
            <FieldSet key={section.id}>
              {i > 0 && <FieldSeparator />}
              <FieldLegend>{t(`admin.setup.credentials.sections.${section.id}`)}</FieldLegend>
              <div className="flex flex-wrap gap-3 text-[0.8125rem]">
                {section.items.map((item) => (
                  <span key={item} className="inline-flex items-center gap-1">
                    {t(`admin.setup.credentials.items.${item}`)}
                    <StatusBadge tone={items[item] === 'none' ? 'warning' : 'ok'}>
                      {t(`admin.setup.credentials.source.${items[item]}`)}
                    </StatusBadge>
                  </span>
                ))}
              </div>
              {section.id === 'email' && (
                <FieldDescription>{t('admin.setup.credentials.emailHint')}</FieldDescription>
              )}
              {section.id === 'discord' && discordRedirect && (
                <FieldDescription>
                  {t('admin.setup.credentials.discordHint')}{' '}
                  <span className="font-mono break-all">{discordRedirect}</span>
                </FieldDescription>
              )}
              <FieldGroup>
                {section.fields.map(({ key, secret, hint }) => (
                  <Field key={key}>
                    <FieldLabel htmlFor={`${id}-${key}`}>
                      {t(`admin.setup.credentials.${key}`)}
                    </FieldLabel>
                    {hint && (
                      <FieldDescription>{t(`admin.setup.credentials.${hint}`)}</FieldDescription>
                    )}
                    <Input
                      id={`${id}-${key}`}
                      type={secret ? 'password' : 'text'}
                      autoComplete="off"
                      spellCheck={false}
                      value={draft[key]}
                      onChange={(event) => setDraft((d) => ({ ...d, [key]: event.target.value }))}
                      className="font-mono"
                    />
                  </Field>
                ))}
              </FieldGroup>
            </FieldSet>
          ))}
          {save.isError && <FieldError>{translateError(errorBodyOf(save.error), t)}</FieldError>}
          {save.data && save.data.length > 0 && (
            <ul className="flex flex-col gap-1 text-[0.8125rem]" aria-live="polite">
              {save.data.map((r) => (
                <li key={r.id} className="flex items-center gap-2">
                  <StatusBadge tone={r.outcome === 'failed' ? 'failed' : 'ok'}>
                    {t(`admin.setup.credentials.outcome.${r.outcome}`)}
                  </StatusBadge>
                  {t(`admin.setup.credentials.items.${r.id}`)}
                  {r.code && (
                    <span className="text-muted-foreground">
                      {t(`admin.setup.credentials.codes.${r.code}`)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div>
            <Button type="submit" disabled={save.isPending || Object.keys(input).length === 0}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              {t('admin.setup.credentials.save')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

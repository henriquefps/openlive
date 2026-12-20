// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../theme/theme.ts';

// Cloudflare Turnstile, on the e-mail login of instances that turn it on (GET /api/auth/policy
// gives the site key). The script loads only then, from the origin the CSP allows for it
// (apps/api/src/security/headers.ts), and renders explicitly into this component.

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface RenderOptions {
  sitekey: string;
  language: string;
  theme: 'auto' | 'light' | 'dark';
  callback: (token: string) => void;
  'expired-callback': () => void;
  'error-callback': () => void;
}

export interface TurnstileApi {
  render: (container: HTMLElement, options: RenderOptions) => string | undefined;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile'));
    script.onerror = () => reject(new Error('turnstile did not load'));
    document.head.append(script);
  }).catch((err: unknown) => {
    loading = null;
    throw err;
  });
  return loading;
}

/**
 * The challenge. `onToken` (a stable function, such as a state setter) gets the token once solved
 * and null when it expires or fails. A new `resetKey` (or a new language or theme) renders a fresh
 * widget, so a used token is never sent twice.
 */
export function Turnstile({
  siteKey,
  resetKey,
  onToken,
}: {
  siteKey: string;
  resetKey: number;
  onToken: (token: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const language = i18n.resolvedLanguage ?? i18n.language;

  useEffect(() => {
    let widgetId: string | undefined;
    let api: TurnstileApi | undefined;
    let cancelled = false;
    onToken(null);
    loadTurnstile().then(
      (loaded) => {
        if (cancelled || !container.current) return;
        setFailed(false);
        api = loaded;
        widgetId = loaded.render(container.current, {
          sitekey: siteKey,
          language,
          theme: theme === 'system' ? 'auto' : theme,
          callback: (token) => onToken(token),
          'expired-callback': () => onToken(null),
          'error-callback': () => onToken(null),
        });
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
      if (api && widgetId !== undefined) api.remove(widgetId);
    };
  }, [siteKey, language, theme, resetKey, onToken]);

  return (
    <>
      <div ref={container} />
      {failed && (
        <p className="text-destructive text-sm" role="alert">
          {t('auth.email.challengeUnavailable')}
        </p>
      )}
    </>
  );
}

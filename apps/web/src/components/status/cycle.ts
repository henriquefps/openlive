// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next';
import type { CycleSource } from '../../api/status.ts';

// The billing cycle as the limits brake, the Cloudflare limits and the platform settings show it
// (docs/adr/0054): its dates and where they came from.

/** "Billing cycle 11 Nov – 11 Dec: detected from your Workers Paid subscription" (end exclusive). */
export function useCycleLine() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return (cycle: { start: string; end: string; source: CycleSource }) =>
    t(`admin.limits.cycle.${cycle.source}`, {
      start: date.format(new Date(`${cycle.start}T00:00:00Z`)),
      end: date.format(new Date(`${cycle.end}T00:00:00Z`)),
    });
}

/** The cycle's dates, short ("11 Nov" and "11 Dec"), for a row's value. */
export function useCycleDates() {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (cycle: { start: string; end: string }) => ({
    start: date.format(new Date(`${cycle.start}T00:00:00Z`)),
    end: date.format(new Date(`${cycle.end}T00:00:00Z`)),
  });
}

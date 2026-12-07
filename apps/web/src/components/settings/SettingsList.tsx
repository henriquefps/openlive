// SPDX-License-Identifier: AGPL-3.0-only
import { ArrowUpRightIcon, CaretRightIcon } from '@phosphor-icons/react';
import { Link, type LinkOptions } from '@tanstack/react-router';
import { Children, type ReactNode, useId } from 'react';
import { cn } from '@/lib/utils';

// The list of a settings page: grouped cards of rows under eyebrow headings, like a phone's
// Settings app. API: ./index.ts.

/** The whole list: a navigation landmark named `label`. */
export function SettingsList({
  label,
  header,
  children,
  className,
}: {
  label: string;
  /** Above the groups (who is signed in, a summary). */
  header?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={cn('flex flex-col gap-6', className)}
      data-slot="settings-list"
    >
      {header}
      {children}
    </nav>
  );
}

/**
 * A card of rows, under an eyebrow heading when it has a `label`. Rows are plain children, so an
 * admin-only row is `{admin && <SettingsRow … />}`; a group whose rows are all absent is not drawn.
 */
export function SettingsGroup({
  label,
  children,
  testId,
}: {
  label?: string;
  children: ReactNode;
  testId?: string;
}) {
  const headingId = useId();
  const rows = Children.toArray(children);
  if (rows.length === 0) return null;
  return (
    <section
      className="flex flex-col gap-2"
      aria-labelledby={label ? headingId : undefined}
      data-slot="settings-group"
      data-testid={testId}
    >
      {label && (
        <h2 id={headingId} className="eyebrow px-1">
          {label}
        </h2>
      )}
      <ul className="flex flex-col divide-y overflow-hidden rounded-lg border bg-card">{rows}</ul>
    </section>
  );
}

/** Where a row leads: a screen or page of the app, a page outside it, or an action here. */
export type SettingsRowTarget =
  /** A screen or page of the app (chevron). `current` marks the screen shown next to the list. */
  | { link: LinkOptions; current?: boolean; href?: never; onClick?: never }
  /** A page outside the app, or a mailto: (arrow up-right); opens in a new tab when `newTab`. */
  | { href: string; newTab?: boolean; link?: never; onClick?: never }
  /** Something done right here (no mark): replay a tutorial, sign out. */
  | { onClick: () => void; link?: never; href?: never };

export type SettingsRowProps = SettingsRowTarget & {
  /** A Phosphor icon element, drawn muted at 20 px. */
  icon: ReactNode;
  /** The label. */
  children: ReactNode;
  /** A second, muted line under the label. */
  hint?: ReactNode;
  /** The current value, muted on the right ("Dark", "English", "3 paired"). */
  value?: ReactNode;
  /** A status badge on the right, before the value (`<SettingsBadge>`). */
  badge?: ReactNode;
  /** `destructive`: red text and icon, for sign out or delete (alone in the last group). */
  tone?: 'default' | 'destructive';
  disabled?: boolean;
  testId?: string;
};

const ROW = cn(
  '@container/row flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-[0.9375rem] outline-none transition-colors',
  'hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
  'disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50',
  '[&>svg:first-child]:size-5 [&>svg:first-child]:shrink-0 [&>svg:first-child]:text-muted-foreground',
);
/**
 * The label (and hint) and the badge and value. A row narrower than 20rem (the list column next to
 * a screen) puts the badge and value on a line under the label, so the label is never cut to a
 * letter; a wider one keeps them on the right, the badge over the value.
 */
const TEXT =
  'flex min-w-0 flex-1 flex-col gap-1 @xs/row:flex-row @xs/row:items-center @xs/row:gap-3';
const TRAILING = cn(
  'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1',
  '@xs/row:max-w-[45%] @xs/row:shrink-0 @xs/row:flex-col @xs/row:flex-nowrap @xs/row:items-end',
);
/** Opens outside the app in a new tab, without giving it this page. */
const NEW_TAB = { target: '_blank', rel: 'noreferrer' } as const;
const CURRENT = 'bg-muted font-medium hover:bg-muted [&>svg:first-child]:text-foreground';
const DESTRUCTIVE = 'text-destructive [&>svg:first-child]:text-destructive';

/** One row of a `SettingsGroup`. */
export function SettingsRow(props: SettingsRowProps) {
  const { icon, children, hint, value, badge, tone = 'default', disabled, testId } = props;
  const shown = value !== undefined && value !== null && value !== '';
  const mark = props.link ? (
    <CaretRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
  ) : props.href !== undefined ? (
    <ArrowUpRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
  ) : null;
  const inner = (
    <>
      {icon}
      <span className={TEXT}>
        <span className="flex min-w-0 flex-col @xs/row:flex-1">
          <span className="truncate" data-slot="settings-row-label">
            {children}
          </span>
          {hint && (
            <span className="line-clamp-2 text-[0.8125rem] font-normal text-muted-foreground">
              {hint}
            </span>
          )}
        </span>
        {(badge || shown) && (
          <span className={TRAILING}>
            {badge}
            {shown && (
              <span
                className="max-w-full min-w-0 truncate text-sm font-normal text-muted-foreground"
                data-slot="settings-row-value"
              >
                {value}
              </span>
            )}
          </span>
        )}
      </span>
      {mark}
    </>
  );
  const className = cn(ROW, tone === 'destructive' && DESTRUCTIVE);
  let body: ReactNode;
  if (props.link) {
    const current = props.current === true;
    const ariaCurrent = current ? ('page' as const) : undefined;
    body = (
      <Link
        {...props.link}
        // The row marks itself current (the screen shown next to the list, also the default one
        // when the URL names none); the router's own active state must not add to it.
        activeOptions={{ exact: true, includeSearch: true }}
        activeProps={{}}
        aria-current={ariaCurrent}
        aria-disabled={disabled ? true : undefined}
        tabIndex={disabled ? -1 : undefined}
        data-current={current ? 'true' : undefined}
        className={cn(className, current && CURRENT)}
        data-testid={testId}
      >
        {inner}
      </Link>
    );
  } else if (props.href !== undefined) {
    body = (
      <a
        href={props.href}
        className={className}
        data-testid={testId}
        aria-disabled={disabled ? true : undefined}
        {...(props.newTab ? NEW_TAB : {})}
      >
        {inner}
      </a>
    );
  } else {
    body = (
      <button
        type="button"
        onClick={props.onClick}
        disabled={disabled}
        className={className}
        data-testid={testId}
      >
        {inner}
      </button>
    );
  }
  return <li data-slot="settings-row">{body}</li>;
}

const BADGE_TONES = {
  neutral: 'border-border text-muted-foreground',
  ok: 'border-transparent bg-primary/10 text-primary dark:bg-primary/20',
  warning: 'border-warning/40 bg-warning/10 text-warning',
  danger: 'border-transparent bg-destructive/10 text-destructive dark:bg-destructive/20',
} as const;

/** A small status badge for a row (`badge` prop): "Admin", "On", "Over limit". */
export function SettingsBadge({
  tone = 'neutral',
  children,
}: {
  tone?: keyof typeof BADGE_TONES;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center gap-1 rounded-full border px-2 text-xs font-medium whitespace-nowrap [&>svg]:size-3',
        BADGE_TONES[tone],
      )}
      data-slot="settings-badge"
      data-tone={tone}
    >
      {children}
    </span>
  );
}

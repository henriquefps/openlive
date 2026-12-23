// SPDX-License-Identifier: AGPL-3.0-only
import { ArrowLeftIcon } from '@phosphor-icons/react';
import { Link } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { Fragment, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { type Crumb, parentOf } from './breadcrumbs.ts';

/**
 * A page inside the card surface: a header (breadcrumb, back button, title, description, actions)
 * and a body. Pages below the top level pass their `breadcrumbs`; the back button goes to the
 * parent level of the trail, not back in history. A `fill` page (the room) is exactly as tall as
 * the screen below the top bar: its body does not grow the page, its parts scroll inside.
 */
export function Page({
  title,
  titleActions,
  description,
  actions,
  breadcrumbs,
  fill = false,
  titleRef,
  bodyClassName,
  phoneHeader,
  bodyRef,
  children,
}: {
  title: string;
  /** Buttons right after the title (the room's Go live and chat). */
  titleActions?: ReactNode;
  description?: string | undefined;
  actions?: ReactNode;
  breadcrumbs?: Crumb[];
  fill?: boolean;
  /** Makes the title focusable from script (tabIndex -1), to move focus to it on navigation. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** Extra classes for the body (a master-detail page drops the padding). */
  bodyClassName?: string;
  /**
   * The room on a phone: the page is the whole screen (full-page.ts) and this is its header (null
   * while the video is at the top). The body keeps its place in the tree, so a phone turned or a
   * window resized does not reconnect the stream.
   */
  phoneHeader?: ReactNode;
  bodyRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const parent = breadcrumbs && parentOf(breadcrumbs);
  const phone = phoneHeader !== undefined;
  return (
    <div
      className={cn(
        'flex flex-1 flex-col',
        // The inset card's bottom margin (0.5rem) and its border (2px) are outside the page, and
        // so is the shell's bottom bar (BottomBars.tsx).
        fill &&
          (phone
            ? 'min-h-0'
            : 'h-[calc(100dvh-var(--header-height)-0.5rem-2px-var(--shell-bottom,0px))] min-h-0 flex-none'),
      )}
      data-fill={fill ? 'true' : undefined}
    >
      {phone ? (
        phoneHeader
      ) : (
        <header className="flex shrink-0 flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b px-4 py-4 md:px-6">
          <div className="flex min-w-0 flex-col gap-1">
            {breadcrumbs && <PageBreadcrumb trail={breadcrumbs} />}
            <div className="flex min-w-0 items-center gap-1">
              {parent?.link && (
                // Below 768 px the collapsed breadcrumb ("← Parent") is the back control.
                <Button variant="ghost" size="icon" className="-ml-2 hidden md:inline-flex" asChild>
                  <Link {...parent.link} activeOptions={ANCESTOR} aria-label={backLabel(t, parent)}>
                    <ArrowLeftIcon />
                  </Link>
                </Button>
              )}
              <h1
                ref={titleRef}
                tabIndex={titleRef ? -1 : undefined}
                className="min-w-0 truncate text-lg font-semibold outline-none"
              >
                {title}
              </h1>
              {titleActions && (
                <div className="ml-1 flex shrink-0 items-center gap-1">{titleActions}</div>
              )}
            </div>
            {description && <p className="text-[0.9375rem] text-muted-foreground">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div
        ref={bodyRef}
        className={cn(
          phone
            ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
            : cn(
                'flex flex-1 flex-col gap-6 px-4 py-4 md:px-6 md:py-6',
                fill && 'min-h-0 gap-3 overflow-hidden pb-3 md:pb-4',
              ),
          bodyClassName,
        )}
      >
        {children}
      </div>
    </div>
  );
}

// A crumb links to an ancestor of the current page, which TanStack would otherwise mark active
// (aria-current="page") by prefix; only the last crumb is the current page.
const ANCESTOR = { exact: true, includeSearch: true };

const backLabel = (t: TFunction, parent: Crumb) =>
  parent.label === undefined
    ? t('app.breadcrumb.back')
    : t('app.breadcrumb.backTo', { name: parent.label });

/** The full trail from 768 px; below it, only "← <parent>". */
function PageBreadcrumb({ trail }: { trail: Crumb[] }) {
  const { t } = useTranslation();
  const parent = parentOf(trail);
  return (
    <Breadcrumb aria-label={t('app.breadcrumb.label')}>
      {parent?.link && (
        <Link
          {...parent.link}
          activeOptions={ANCESTOR}
          aria-label={backLabel(t, parent)}
          data-slot="breadcrumb-back"
          className="-ml-1 inline-flex max-w-full items-center gap-1.5 rounded-md px-1 py-0.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 md:hidden"
        >
          <ArrowLeftIcon aria-hidden className="shrink-0" />
          <CrumbLabel label={parent.label} />
        </Link>
      )}
      <BreadcrumbList className="hidden md:flex">
        {trail.map((crumb, index) => {
          const current = index === trail.length - 1;
          return (
            <Fragment key={index}>
              {index > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem className="min-w-0">
                {current ? (
                  <BreadcrumbPage>
                    <CrumbLabel label={crumb.label} />
                  </BreadcrumbPage>
                ) : !crumb.link ? (
                  <CrumbLabel label={crumb.label} />
                ) : (
                  <BreadcrumbLink asChild>
                    <Link
                      {...crumb.link}
                      activeOptions={ANCESTOR}
                      className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <CrumbLabel label={crumb.label} />
                    </Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function CrumbLabel({ label }: { label: string | undefined }) {
  if (label === undefined) {
    return (
      <Skeleton data-slot="breadcrumb-skeleton" className="inline-block h-4 w-20 align-middle" />
    );
  }
  return <span className="block max-w-56 truncate">{label}</span>;
}

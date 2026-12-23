// SPDX-License-Identifier: AGPL-3.0-only
import type { LinkOptions } from '@tanstack/react-router';
import {
  createContext,
  type ReactNode,
  type RefObject,
  type UIEvent,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';
import { cn } from '@/lib/utils';
import { useBreakpoint } from '../../hooks/use-breakpoint.ts';
import { BottomBars } from '../BottomBars.tsx';
import type { Crumb } from '../breadcrumbs.ts';
import { Page } from '../Page.tsx';

// The page around a settings list and its screens: one page per screen below 1024 px, the list
// and the screen side by side from 1024 px (master-detail). API: ./index.ts.

/** One screen of a settings page: its title, the line under it, and its content. */
export interface SettingsScreen {
  title: string;
  description?: string | undefined;
  render: () => ReactNode;
}

type Mode = 'split' | 'page';
const ModeContext = createContext<Mode>('page');

/** `split` inside the master-detail layout (from 1024 px), else `page`. */
export const useSettingsMode = () => useContext(ModeContext);

/** The page body of the master-detail layout: the two columns fill it, edge to edge. */
const SPLIT_BODY = 'flex-row gap-0 p-0 pb-0 md:p-0 md:pb-0';

/** Where each list was scrolled when one of its screens opened (below 1024 px), by list path. */
const listScroll = new Map<string, number>();

export function SettingsLayout<Id extends string>({
  title,
  description,
  trail,
  listLink,
  screen,
  defaultScreen,
  screens,
  list,
}: {
  /** The page's title (the list's), and the first crumb of each screen below 1024 px. */
  title: string;
  /** The line under the title, on the list's own page (below 1024 px). */
  description?: string | undefined;
  /**
   * The levels above the list, when it sits below another page (Platform › Platform settings):
   * the list's page then has that breadcrumb and back arrow, and each screen's trail starts there.
   */
  trail?: Crumb[] | undefined;
  /** The list's own URL: the back arrow of a screen below 1024 px. */
  listLink: LinkOptions & { to: string };
  /** The screen the URL names, or null on the list's own URL. */
  screen: Id | null;
  /** What the right column shows from 1024 px when the URL names no screen. */
  defaultScreen: Id;
  screens: Record<Id, SettingsScreen>;
  /** Renders the list; `current` is the screen shown next to it (null below 1024 px on the list). */
  list: (current: Id | null) => ReactNode;
}) {
  const split = useBreakpoint() === 'desktop';
  const titleRef = useRef<HTMLHeadingElement>(null);
  const detailTitleId = useId();
  const onList = screen === null;
  // Only a list below another page has a breadcrumb (`breadcrumbs` takes no undefined).
  const listTrail = trail ? { breadcrumbs: [...trail, { label: title }] } : {};
  useFocusOnNavigate(titleRef, screen, !(split && onList), !split);
  useListScroll(listLink.to, !split && onList, !split);

  if (split) {
    const shown = screen ?? defaultScreen;
    const current = screens[shown];
    return (
      <ModeContext.Provider value="split">
        <Page title={title} {...listTrail} fill bodyClassName={SPLIT_BODY}>
          <div
            className="scroll-quiet relative w-72 shrink-0 overflow-y-auto overscroll-contain border-r px-4 py-5 xl:w-80"
            data-testid="settings-list-column"
            onScroll={markScrolling}
          >
            {list(shown)}
          </div>
          {/*
            Keyed by screen: a new screen is a new scroller, so it opens at its top. Both columns
            are positioned so what is absolutely placed inside (a switch's hidden native input)
            scrolls with them instead of stretching the window.
          */}
          <section
            key={shown}
            aria-labelledby={detailTitleId}
            className="scroll-quiet relative flex min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain"
            data-testid="settings-detail"
            data-screen={shown}
            onScroll={markScrolling}
          >
            <div className="flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-5">
              <ScreenHeading
                id={detailTitleId}
                titleRef={titleRef}
                title={current.title}
                description={current.description}
              />
              {current.render()}
            </div>
          </section>
        </Page>
      </ModeContext.Provider>
    );
  }

  if (onList) {
    return (
      <Page title={title} description={description} {...listTrail} titleRef={titleRef}>
        <div className="w-full max-w-xl" data-testid="settings-list-page">
          {list(null)}
        </div>
      </Page>
    );
  }

  const current = screens[screen];
  return (
    <Page
      title={current.title}
      description={current.description}
      titleRef={titleRef}
      breadcrumbs={[...(trail ?? []), { label: title, link: listLink }, { label: current.title }]}
    >
      <div
        className="flex w-full max-w-2xl flex-col gap-6"
        data-testid="settings-screen"
        data-screen={screen}
      >
        {current.render()}
      </div>
    </Page>
  );
}

/** How long the thumb of a quiet scroller stays visible after its last scroll event. */
const SCROLLING_MS = 900;
const scrollTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>();

/**
 * Marks a column as scrolling (`data-scrolling`) for a moment after each scroll event, so its
 * thumb (the `scroll-quiet` utility, index.css) shows while it moves, also with no pointer over it
 * (a trackpad's momentum, keys, touch). Set on the element directly: no re-render per event.
 */
function markScrolling(event: UIEvent<HTMLElement>) {
  const el = event.currentTarget;
  el.dataset['scrolling'] = '';
  clearTimeout(scrollTimers.get(el));
  scrollTimers.set(
    el,
    setTimeout(() => delete el.dataset['scrolling'], SCROLLING_MS),
  );
}

function ScreenHeading({
  id,
  titleRef,
  title,
  description,
}: {
  id: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  title: string;
  description: string | undefined;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h2 id={id} ref={titleRef} tabIndex={-1} className="text-lg font-semibold outline-none">
        {title}
      </h2>
      {description && (
        <p className="text-[0.9375rem] text-pretty text-muted-foreground">{description}</p>
      )}
    </div>
  );
}

/**
 * Focus moves to the title of what opened (WCAG 2.4.3), so screen readers announce it: each time
 * the screen changes inside the page (keyed on the screen the route resolved, not the pathname,
 * which changes before the new screen renders), never on its first render (the app's load, or
 * arriving from another page). `when` false skips it (the list's own URL from 1024 px, where the
 * right column already shows the default screen). Below 1024 px the window scroll is
 * useListScroll's, so focus must not scroll.
 */
function useFocusOnNavigate(
  title: RefObject<HTMLHeadingElement | null>,
  screen: string | null,
  when: boolean,
  preventScroll: boolean,
) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (when) title.current?.focus({ preventScroll });
    // Only a change of screen moves focus; `when` and the scroll rule are read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);
}

/**
 * Below 1024 px the window scrolls: a screen opens at its top, and back on the list it is where it
 * was (like a phone's Settings). The list's place is taken when something on the page is clicked
 * (a row, before the router scrolls to the top for the new screen), and set again on return, once
 * more on the next frame because the router resets the scroll after it renders a navigation.
 */
function useListScroll(key: string, onList: boolean, active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    if (!onList) {
      window.scrollTo(0, 0);
      return;
    }
    const saved = listScroll.get(key) ?? 0;
    window.scrollTo(0, saved);
    const frame = requestAnimationFrame(() => {
      if (saved > 0 && window.scrollY !== saved) window.scrollTo(0, saved);
    });
    const keep = () => listScroll.set(key, window.scrollY);
    document.addEventListener('click', keep, { capture: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('click', keep, { capture: true });
    };
  }, [key, onList, active]);
}

/**
 * The bar of a screen that saves on request (Save / Discard, a cost confirmation): pinned to the
 * bottom of the screen's column from 1024 px, and to the bottom of the screen below it (over the
 * voice bar's place, like any page's own bottom bar).
 */
export function SettingsScreenFooter({
  children,
  className,
  testId,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  const mode = useSettingsMode();
  const bar = (
    <div
      className={cn('flex flex-wrap items-center justify-end gap-2', className)}
      data-slot="settings-screen-footer"
      data-testid={testId}
    >
      {children}
    </div>
  );
  if (mode === 'split') {
    return (
      <div className="sticky bottom-[var(--shell-bottom,0px)] -mx-6 mt-auto -mb-5 border-t bg-card/95 px-6 py-3 supports-backdrop-filter:backdrop-blur-sm">
        {bar}
      </div>
    );
  }
  return (
    <BottomBars>
      <div className="px-4 py-3">{bar}</div>
    </BottomBars>
  );
}

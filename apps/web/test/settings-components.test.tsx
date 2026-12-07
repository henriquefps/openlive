// SPDX-License-Identifier: AGPL-3.0-only
import { BellIcon, GearSixIcon, PaletteIcon, SignOutIcon } from '@phosphor-icons/react';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type LinkOptions,
  Outlet,
  redirect,
  RouterProvider,
  useParams,
} from '@tanstack/react-router';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/i18n/index.ts';
import {
  isScreen,
  legacyScreen,
  screenOf,
  SettingsBadge,
  SettingsGroup,
  SettingsLayout,
  SettingsList,
  SettingsRow,
  SettingsScreenFooter,
  useSettingsMode,
} from '../src/components/settings/index.ts';

// The shared settings list and master-detail layout (components/settings), on a small route tree
// of their own: /s is the list, /s/<screen> a screen, as /settings and /admin/settings use them.

const IDS = ['general', 'look', 'alerts'] as const;
type Id = (typeof IDS)[number];
const LEGACY: Record<string, Id> = { theme: 'look', notices: 'alerts' };

/** Pretends the window is `width` px wide for the (max-width) queries of the layout. */
function atWidth(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query);
    return {
      matches: max ? width <= Number(max[1]) : false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    } as unknown as MediaQueryList;
  });
}

// The app's router types every link; these routes exist only here.
const link = (to: string, params?: Record<string, string>) =>
  ({ to, params }) as unknown as LinkOptions & { to: string };

afterEach(() => {
  vi.unstubAllGlobals();
});

function ModeProbe() {
  return <p data-testid="mode">{useSettingsMode()}</p>;
}

function TestSettings() {
  const params = useParams({ strict: false }) as { screen?: string };
  const current = screenOf(IDS, params.screen);
  return (
    <SettingsLayout<Id>
      title="Preferences"
      description="Everything you can change."
      listLink={link('/s')}
      screen={current}
      defaultScreen="general"
      screens={{
        general: { title: 'General', description: 'The basics.', render: () => <ModeProbe /> },
        look: { title: 'Look', render: () => <p>Look body</p> },
        alerts: {
          title: 'Alerts',
          render: () => (
            <>
              <p>Alerts body</p>
              <SettingsScreenFooter testId="footer">
                <button type="button">Save</button>
              </SettingsScreenFooter>
            </>
          ),
        },
      }}
      list={(shown) => (
        <SettingsList label="Preferences sections">
          <SettingsGroup label="Main">
            {IDS.map((id) => (
              <SettingsRow
                key={id}
                icon={<GearSixIcon />}
                link={link('/s/$screen', { screen: id })}
                current={shown === id}
                testId={`row-${id}`}
              >
                {`Row ${id}`}
              </SettingsRow>
            ))}
          </SettingsGroup>
        </SettingsList>
      )}
    />
  );
}

function renderSettings(path: string) {
  const root = createRootRoute({ component: () => <Outlet /> });
  const list = createRoute({ getParentRoute: () => root, path: '/s', component: TestSettings });
  const index = createRoute({
    getParentRoute: () => list,
    path: '/',
    beforeLoad: ({ location }) => {
      const target = legacyScreen(IDS, LEGACY, location);
      if (target) throw redirect({ ...link('/s/$screen', { screen: target }), replace: true });
    },
  });
  const detail = createRoute({
    getParentRoute: () => list,
    path: '/$screen',
    beforeLoad: ({ params }) => {
      if (!isScreen(IDS, params.screen)) throw redirect({ ...link('/s'), replace: true });
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([list.addChildren([index, detail])]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router} />);
  return router;
}

describe('screen URLs', () => {
  it('screenOf accepts only the known screens', () => {
    expect(screenOf(IDS, 'look')).toBe('look');
    expect(screenOf(IDS, 'nope')).toBeNull();
    expect(screenOf(IDS, undefined)).toBeNull();
  });

  it('legacyScreen maps old anchors and queries, ignoring case, # and a settings- prefix', () => {
    expect(legacyScreen(IDS, LEGACY, { hash: 'theme' })).toBe('look');
    expect(legacyScreen(IDS, LEGACY, { hash: '#Settings-Notices' })).toBe('alerts');
    expect(legacyScreen(IDS, LEGACY, { hash: 'alerts' })).toBe('alerts');
    expect(legacyScreen(IDS, LEGACY, { search: { section: 'theme' } })).toBe('look');
    expect(legacyScreen(IDS, LEGACY, { search: { tab: 'general' } })).toBe('general');
    expect(legacyScreen(IDS, LEGACY, { hash: '', search: { section: 7 } })).toBeNull();
    expect(legacyScreen(IDS, LEGACY, { hash: 'constructor' })).toBeNull();
  });
});

describe('SettingsRow', () => {
  function renderRows() {
    const root = createRootRoute({
      component: () => (
        <SettingsList label="All settings">
          <SettingsGroup label="Group A" testId="group-a">
            <SettingsRow
              icon={<PaletteIcon />}
              link={{ to: '/' }}
              value="Dark"
              hint="Theme and palette"
              current
            >
              Appearance
            </SettingsRow>
            <SettingsRow icon={<BellIcon />} href="https://example.com/help" newTab>
              Help
            </SettingsRow>
            <SettingsRow
              icon={<GearSixIcon />}
              onClick={onAction}
              badge={<SettingsBadge tone="warning">Admin</SettingsBadge>}
            >
              Replay
            </SettingsRow>
          </SettingsGroup>
          <SettingsGroup label="Empty" testId="group-empty">
            {false}
            {null}
          </SettingsGroup>
          <SettingsGroup>
            <SettingsRow icon={<SignOutIcon />} onClick={onAction} tone="destructive">
              Sign out
            </SettingsRow>
          </SettingsGroup>
        </SettingsList>
      ),
    });
    const router = createRouter({
      routeTree: root,
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    render(<RouterProvider router={router} />);
  }
  const onAction = vi.fn();

  it('draws a chevron link, an external link, an action and a destructive action', async () => {
    renderRows();
    const nav = await screen.findByRole('navigation', { name: 'All settings' });
    const group = within(nav).getByRole('region', { name: 'Group A' });
    const appearance = within(group).getByRole('link', { name: /Appearance/ });
    expect(appearance).toHaveAttribute('aria-current', 'page');
    expect(appearance).toHaveTextContent('Theme and palette');
    expect(appearance).toHaveTextContent('Dark');
    const help = within(group).getByRole('link', { name: /Help/ });
    expect(help).toHaveAttribute('href', 'https://example.com/help');
    expect(help).toHaveAttribute('target', '_blank');
    const replay = within(group).getByRole('button', { name: /Replay/ });
    expect(replay).toHaveTextContent('Admin');
    await userEvent.click(replay);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveClass('text-destructive');
    // A group whose rows are all absent is not drawn.
    expect(screen.queryByTestId('group-empty')).not.toBeInTheDocument();
  });
});

describe('SettingsLayout from 1024 px (master-detail)', () => {
  it('shows the list and the default screen on the list URL, without moving focus', async () => {
    renderSettings('/s');
    const detail = await screen.findByTestId('settings-detail');
    expect(detail).toHaveAttribute('data-screen', 'general');
    expect(within(detail).getByRole('heading', { name: 'General' })).toBeInTheDocument();
    expect(within(detail).getByTestId('mode')).toHaveTextContent('split');
    expect(screen.getByTestId('row-general')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('settings-list-column')).toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);
  });

  it('opens a screen next to the list, marks its row and focuses its title', async () => {
    const router = renderSettings('/s');
    await screen.findByTestId('settings-detail');
    await userEvent.click(screen.getByTestId('row-look'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/s/look'));
    const detail = screen.getByTestId('settings-detail');
    expect(detail).toHaveAttribute('data-screen', 'look');
    const title = within(detail).getByRole('heading', { name: 'Look' });
    await waitFor(() => expect(title).toHaveFocus());
    expect(title).toHaveAttribute('tabindex', '-1');
    expect(screen.getByTestId('row-look')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('row-general')).not.toHaveAttribute('aria-current');
    // The detail is a region named by its title.
    expect(screen.getByRole('region', { name: 'Look' })).toBe(detail);
  });

  it('pins a screen footer to the bottom of the detail column', async () => {
    renderSettings('/s/alerts');
    const footer = await screen.findByTestId('footer');
    expect(within(screen.getByTestId('settings-detail')).getByTestId('footer')).toBe(footer);
    expect(footer.parentElement).toHaveClass('sticky');
  });
});

describe('SettingsLayout below 1024 px (one page per screen)', () => {
  it('shows only the list on the list URL', async () => {
    atWidth(390);
    renderSettings('/s');
    await screen.findByTestId('settings-list-page');
    expect(screen.getByRole('heading', { level: 1, name: 'Preferences' })).toBeInTheDocument();
    expect(screen.getByText('Everything you can change.')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-detail')).not.toBeInTheDocument();
    expect(screen.getByTestId('row-general')).not.toHaveAttribute('aria-current');
  });

  it('opens a screen as its own page with a back link to the list, title focused', async () => {
    atWidth(390);
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    const router = renderSettings('/s');
    await screen.findByTestId('settings-list-page');
    await userEvent.click(screen.getByTestId('row-look'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/s/look'));
    const title = screen.getByRole('heading', { level: 1, name: 'Look' });
    await waitFor(() => expect(title).toHaveFocus());
    expect(screen.queryByTestId('settings-list-page')).not.toBeInTheDocument();
    // The screen opens at its top.
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    const [back] = screen.getAllByRole('link', { name: 'Back to Preferences' });
    expect(back).toHaveAttribute('href', '/s');
    if (back) await userEvent.click(back);
    await waitFor(() => expect(router.state.location.pathname).toBe('/s'));
    expect(await screen.findByTestId('settings-list-page')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Preferences' })).toHaveFocus(),
    );
  });

  it('puts a screen footer in the bottom bars', async () => {
    atWidth(390);
    renderSettings('/s/alerts');
    const footer = await screen.findByTestId('footer');
    expect(within(screen.getByTestId('bottom-bars')).getByTestId('footer')).toBe(footer);
  });

  it('is a single page between 768 and 1023 px too', async () => {
    atWidth(900);
    renderSettings('/s/look');
    expect(await screen.findByTestId('settings-screen')).toHaveAttribute('data-screen', 'look');
  });
});

describe('legacy and unknown URLs', () => {
  it('sends an old anchor to the screen that holds it now, replacing the entry', async () => {
    const router = renderSettings('/s#theme');
    await waitFor(() => expect(router.state.location.pathname).toBe('/s/look'));
    expect(await screen.findByTestId('settings-detail')).toHaveAttribute('data-screen', 'look');
  });

  it('sends an old ?section= link to its screen', async () => {
    const router = renderSettings('/s?section=notices');
    await waitFor(() => expect(router.state.location.pathname).toBe('/s/alerts'));
  });

  it('keeps the list for an unknown anchor, and sends an unknown screen to the list', async () => {
    const router = renderSettings('/s#whatever');
    await screen.findByTestId('settings-detail');
    expect(router.state.location.pathname).toBe('/s');
    await act(() => router.navigate(link('/s/$screen', { screen: 'nope' })));
    await waitFor(() => expect(router.state.location.pathname).toBe('/s'));
  });
});

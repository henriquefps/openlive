// SPDX-License-Identifier: AGPL-3.0-only
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SETTINGS_SCREENS } from '../src/routes/settings-screens.ts';
import { fakeApi, renderApp, signedIn } from './app-helpers.tsx';

// /settings: the list of rows and one screen per URL (routes/SettingsPage.tsx). The shared list and
// layout have their own tests (settings-components.test.tsx); this covers the personal settings.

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
  vi.stubGlobal('scrollTo', () => undefined);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const DEVICE = {
  deviceId: 'd_1',
  name: 'Desk',
  os: 'linux',
  arch: 'amd64',
  helperVersion: '0.1.0',
  createdAt: Date.UTC(2026, 9, 1),
};

function api() {
  return fakeApi({
    'GET /api/me': signedIn(),
    'GET /api/me/sessions': () => Response.json({ sessions: [] }),
    'GET /api/me/devices': () => Response.json({ devices: [DEVICE] }),
    'GET /api/me/tutorial': () => Response.json({ tutorial: { seen: [], disabled: true } }),
    'POST /api/auth/logout': () => new Response(null, { status: 204 }),
    'GET /api/auth/policy': () => Response.json({ email: true, discord: false }),
  });
}

/** Every screen: its title as the list names it, and a sentence of its description. */
const SCREENS = {
  profile: ['Profile', /Your name and photo/],
  sessions: ['Sessions', /Where your account is signed in now/],
  language: ['Language', /The language Openlive uses with you/],
  appearance: ['Appearance', /How Openlive looks on this browser/],
  pointer: ['Pointer', /How your visual clicks look/],
  voice: ['Voice', /Your microphone, speakers and push-to-talk/],
  notifications: ['Notifications', /What tells you about your rooms/],
  devices: ['Paired devices', /Computers running the Openlive helper/],
  'mobile-app': ['Use the mobile app', /scan this code/],
  'web-app': ['Install the web app', /its own icon and window/],
} as const;

describe('/settings from 1024 px', () => {
  it('lists the groups and shows Profile next to the list', async () => {
    api();
    renderApp('/settings');
    const nav = await screen.findByRole('navigation', { name: 'Settings sections' });
    for (const group of [
      'Account',
      'Preferences',
      'Voice and sounds',
      'Devices and apps',
      'Help',
    ]) {
      expect(within(nav).getByRole('region', { name: group })).toBeInTheDocument();
    }
    const detail = screen.getByTestId('settings-detail');
    expect(detail).toHaveAttribute('data-screen', 'profile');
    expect(within(detail).getByRole('heading', { name: 'Profile' })).toBeInTheDocument();
    expect(await within(detail).findByLabelText('Display name')).toHaveValue('Ana');
    const profile = screen.getByTestId('settings-row-profile');
    expect(profile).toHaveAttribute('aria-current', 'page');
    // Rows show the current value.
    expect(profile).toHaveTextContent('Ana');
    expect(screen.getByTestId('settings-row-appearance')).toHaveTextContent('System');
    expect(screen.getByTestId('settings-row-language')).toHaveTextContent('English');
    await waitFor(() =>
      expect(screen.getByTestId('settings-row-devices')).toHaveTextContent('1 paired'),
    );
    // Sign out sits alone at the end, in red.
    const signOut = screen.getByTestId('settings-sign-out');
    expect(signOut).toHaveClass('text-destructive');
    expect(signOut.closest('ul')?.children).toHaveLength(1);
  });

  it.each(SETTINGS_SCREENS)(
    'opens %s at its own URL, with its title and description',
    async (id) => {
      api();
      renderApp(`/settings/${id}`);
      const detail = await screen.findByTestId('settings-detail');
      expect(detail).toHaveAttribute('data-screen', id);
      const [title, description] = SCREENS[id];
      expect(within(detail).getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
      expect(within(detail).getByText(description)).toBeInTheDocument();
      expect(screen.getByTestId(`settings-row-${id}`)).toHaveAttribute('aria-current', 'page');
    },
  );

  it('opens a screen from its row and focuses its title', async () => {
    api();
    const router = renderApp('/settings');
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('settings-row-voice'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/voice'));
    const title = await within(screen.getByTestId('settings-detail')).findByRole('heading', {
      name: 'Voice',
    });
    await waitFor(() => expect(title).toHaveFocus());
    expect(screen.getByTestId('voice-settings')).toBeInTheDocument();
  });

  it('every control of a screen says what it changes', async () => {
    api();
    renderApp('/settings/voice');
    const voice = await screen.findByTestId('voice-settings');
    for (const text of [
      /The microphone people in your voice hear/,
      /Where you hear the people in your voice/,
      /your microphone sends only while you hold the key/,
      /The key to hold for push to talk/,
      /How much quieter the stream gets/,
    ]) {
      expect(within(voice).getByText(text)).toBeInTheDocument();
    }
  });

  it('signs out from the last row', async () => {
    const calls = api();
    const router = renderApp('/settings');
    await userEvent.click(await screen.findByTestId('settings-sign-out'));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path === '/api/auth/logout')).toBe(true),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});

describe('/settings below 1024 px', () => {
  it('is the list; a row opens its screen as a page with a back link', async () => {
    atWidth(390);
    api();
    const router = renderApp('/settings');
    const user = userEvent.setup();
    await screen.findByTestId('settings-list-page');
    expect(screen.queryByTestId('settings-detail')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('settings-row-notifications'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/notifications'));
    expect(await screen.findByTestId('notification-settings')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Notifications' })).toBeInTheDocument();
    const [back] = screen.getAllByRole('link', { name: 'Back to Settings' });
    expect(back).toHaveAttribute('href', '/settings');
  });
});

describe('old and unknown /settings URLs', () => {
  it.each([
    ['/settings#devices', '/settings/devices'],
    ['/settings#theme', '/settings/appearance'],
    ['/settings#palette', '/settings/appearance'],
    ['/settings#push-to-talk', '/settings/voice'],
    ['/settings?section=sessions', '/settings/sessions'],
    ['/settings/nope', '/settings'],
  ])('%s opens %s', async (from, to) => {
    api();
    const router = renderApp(from);
    await waitFor(() => expect(router.state.location.pathname).toBe(to));
    expect(await screen.findByTestId('settings-detail')).toBeInTheDocument();
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, renderApp, signedIn } from './app-helpers.tsx';

// Notifications on this browser (ADR 0066) and installing the web app, through the settings screen
// and the pages, with a stand-in for the browser's push and an in-memory server.

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ' +
  'Version/18.5 Mobile/15E148 Safari/604.1';
const PUBLIC_KEY = btoa('instance-key').replace(/=+$/, '');

interface Registration {
  endpoint: string;
  mentions: boolean;
  streams: boolean;
  locale: string;
}
/** What the server knows of this browser. */
let registered: Registration | null;

function server(publicKey: string | null = PUBLIC_KEY) {
  return fakeApi({
    'GET /api/me': signedIn(),
    'GET /api/spaces': () => Response.json({ spaces: [] }),
    'GET /api/me/tutorial': () => Response.json({ tutorial: { seen: [], disabled: true } }),
    'GET /api/push/web': () => Response.json({ publicKey, browser: registered }),
    'PUT /api/push/web': ({ body }) => {
      registered = body as Registration;
      return new Response(null, { status: 204 });
    },
    'DELETE /api/push/web': () => {
      registered = null;
      return new Response(null, { status: 204 });
    },
    'POST /api/auth/logout': () => {
      registered = null;
      return new Response(null, { status: 204 });
    },
  });
}

let addresses = 0;
/** A browser with push; `answer` is what the person says when asked. */
function pushBrowser(answer: NotificationPermission = 'granted') {
  let subscription: object | null = null;
  const pushManager = {
    getSubscription: async () => subscription,
    subscribe: vi.fn(async ({ applicationServerKey }: { applicationServerKey: string }) => {
      const endpoint = `https://push.example.com/${++addresses}`;
      const key = Uint8Array.from(atob(applicationServerKey), (ch) => ch.charCodeAt(0));
      return (subscription = {
        endpoint,
        options: { applicationServerKey: key.buffer },
        toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
        unsubscribe: async () => {
          subscription = null;
          return true;
        },
      });
    }),
  };
  const registration = { pushManager };
  const worker = Object.assign(new EventTarget(), {
    register: async () => registration,
    getRegistration: async () => registration,
    ready: Promise.resolve(registration),
    startMessages: () => undefined,
  });
  const notification = {
    permission: 'default' as NotificationPermission,
    requestPermission: vi.fn(async () => (notification.permission = answer)),
  };
  Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true });
  vi.stubGlobal('PushManager', vi.fn());
  vi.stubGlobal('Notification', notification);
  return {
    pushManager,
    notification,
    worker,
    /** The browser's address changed, or its storage was cleaned. */
    lose: () => (subscription = null),
  };
}

function iphone({ installed }: { installed: boolean }) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
  Object.defineProperty(navigator, 'standalone', { value: installed, configurable: true });
}

beforeEach(() => {
  registered = null;
  vi.stubGlobal('scrollTo', () => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const key of ['serviceWorker', 'standalone', 'setAppBadge', 'clearAppBadge']) {
    Reflect.deleteProperty(navigator, key);
  }
});

const section = () => screen.findByTestId('browser-notifications');
const master = 'Notifications on this browser';

describe('Settings > Notifications, with Openlive closed', () => {
  it('asks only from the tap, then has a switch for each kind and one for all', async () => {
    const calls = server();
    const { notification } = pushBrowser();
    const user = userEvent.setup();
    renderApp('/settings/notifications');
    const on = await within(await section()).findByRole('switch', { name: master });
    expect(on).not.toBeChecked();
    expect(notification.requestPermission).not.toHaveBeenCalled();
    expect(screen.queryByRole('switch', { name: 'A stream starts' })).toBeNull();

    await user.click(on);
    const streams = await screen.findByRole('switch', { name: 'A stream starts' });
    expect(notification.requestPermission).toHaveBeenCalled();
    expect(registered).toMatchObject({ mentions: true, streams: true, locale: 'en' });
    await user.click(streams);
    await waitFor(() => expect(registered).toMatchObject({ mentions: true, streams: false }));
    await waitFor(() => expect(screen.getByRole('switch', { name: master })).toBeEnabled());

    await user.click(screen.getByRole('switch', { name: master }));
    await waitFor(() => expect(registered).toBeNull());
    await waitFor(() =>
      expect(screen.queryByRole('switch', { name: 'A stream starts' })).toBeNull(),
    );
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
  });

  it('says it is blocked, also right after the person refuses', async () => {
    server();
    pushBrowser('denied');
    const user = userEvent.setup();
    renderApp('/settings/notifications');
    await user.click(await within(await section()).findByRole('switch', { name: master }));
    expect(await screen.findByText(/Notifications from this site are blocked/)).toBeVisible();
    expect(registered).toBeNull();
  });

  it('says when the browser cannot, when the server cannot, and when turning on failed', async () => {
    server();
    renderApp('/settings/notifications');
    expect(await section()).toHaveTextContent('This browser cannot get notifications');
    cleanup();

    server(null);
    const { pushManager } = pushBrowser();
    renderApp('/settings/notifications');
    expect(await screen.findByText(/This server cannot send notifications/)).toBeVisible();
    cleanup();

    server();
    pushManager.subscribe.mockRejectedValue(new DOMException('push service error', 'AbortError'));
    renderApp('/settings/notifications');
    await userEvent.click(await screen.findByRole('switch', { name: master }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not turn them on');
  });

  it('on an iPhone shows how to install first, and the switch once installed', async () => {
    server();
    iphone({ installed: false });
    renderApp('/settings/notifications');
    const guide = await within(await section()).findByTestId('ios-install-guide');
    expect(guide).toHaveTextContent(/Tap Share.*Tap Add to Home Screen/);
    cleanup();

    iphone({ installed: true });
    pushBrowser();
    renderApp('/settings/notifications');
    expect(await screen.findByRole('switch', { name: master })).toBeVisible();
  });
});

describe('a browser with notifications on', () => {
  async function turnedOn() {
    server();
    const browser = pushBrowser();
    renderApp('/settings/notifications');
    await userEvent.click(await screen.findByRole('switch', { name: master }));
    const streams = await screen.findByRole('switch', { name: 'A stream starts' });
    await userEvent.click(streams);
    await waitFor(() => expect(registered?.streams).toBe(false));
    cleanup();
    return browser;
  }

  it('registers again with the same choice when its address was lost', async () => {
    const { lose } = await turnedOn();
    const before = registered?.endpoint;
    lose();
    renderApp('/spaces');
    await waitFor(() => expect(registered?.endpoint).not.toBe(before));
    expect(registered).toMatchObject({ mentions: true, streams: false });
  });

  it('is off after signing out, and stays off for the next person', async () => {
    const { pushManager } = await turnedOn();
    renderApp('/settings');
    await userEvent.click(await screen.findByTestId('settings-sign-out'));
    await waitFor(async () => expect(await pushManager.getSubscription()).toBeNull());
    cleanup();
    renderApp('/settings/notifications');
    expect(await screen.findByRole('switch', { name: master })).not.toBeChecked();
  });

  it('opens the room of a tapped notification in the open tab', async () => {
    server();
    const { worker } = pushBrowser();
    const router = renderApp('/spaces');
    await screen.findByRole('heading', { name: 'Spaces' });
    act(() => {
      worker.dispatchEvent(
        new MessageEvent('message', { data: { type: 'open', path: '/s/friends/r/games' } }),
      );
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/s/friends/r/games'));
  });
});

it('puts the unread mentions of every space on the icon', async () => {
  const badge = vi.fn(async () => undefined);
  Object.assign(navigator, { setAppBadge: badge, clearAppBadge: vi.fn() });
  vi.stubGlobal('caches', { open: async () => ({ put: async () => undefined }) });
  const spaces = ['s1', 's2'].map((id) => ({
    spaceId: id,
    slug: id,
    name: id,
    role: 'member',
    suspended: false,
  }));
  fakeApi({
    'GET /api/me': async () =>
      Response.json({ ...(await signedIn()().json()), memberships: spaces }),
    'GET /api/spaces': () => Response.json({ spaces: [] }),
    'GET /api/me/tutorial': () => Response.json({ tutorial: { seen: [], disabled: true } }),
    'GET /api/spaces/s1/chat/unread': () =>
      Response.json({ rooms: { r1: 9, r2: 1 }, mentions: { r1: 2 } }),
    'GET /api/spaces/s2/chat/unread': () =>
      Response.json({ rooms: { r3: 1 }, mentions: { r3: 1 } }),
  });
  renderApp('/spaces');
  await waitFor(() => expect(badge).toHaveBeenLastCalledWith(3));
});

describe('installing', () => {
  it('hints on an iPhone until dismissed, for good; the settings keep the guide', async () => {
    server();
    iphone({ installed: false });
    renderApp('/spaces');
    await userEvent.click(await screen.findByRole('button', { name: 'Do not show this again' }));
    expect(screen.queryByTestId('install-hint')).toBeNull();
    cleanup();
    renderApp('/spaces');
    await screen.findByRole('heading', { name: 'Spaces' });
    expect(screen.queryByTestId('install-hint')).toBeNull();
    cleanup();
    renderApp('/settings/web-app');
    expect(await screen.findByTestId('ios-install-guide')).toBeVisible();
  });

  it('has a button where the browser offers to install', async () => {
    server();
    renderApp('/settings/web-app');
    expect(await screen.findByText(/look in the browser's menu/)).toBeVisible();
    const prompt = vi.fn(async () => ({ outcome: 'accepted' }));
    act(() => {
      window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt }));
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Install Openlive' }));
    expect(prompt).toHaveBeenCalledTimes(1);
  });
});

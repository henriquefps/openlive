// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PlatformSettings } from '../src/api/admin.ts';
import i18n from '../src/i18n/index.ts';
import { fakeApi, renderApp, USER } from './app-helpers.tsx';

// The settings form is large (many fields typed with userEvent): ~1 s on an idle machine, which can
// pass the 5 s default on a loaded CI runner.
vi.setConfig({ testTimeout: 20_000 });

// /admin/settings: the screens and their URLs, the unsaved-changes footer shared by every screen,
// and the estimate that follows the draft (unsaved edits included) and the scenario. The math
// itself is tested in packages/usage.

afterEach(async () => {
  vi.unstubAllGlobals();
  await i18n.changeLanguage('en');
});

beforeAll(() => {
  // jsdom lacks what Radix Select and Slider call.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const plain = (text: string | null | undefined) => text?.replace(/[\u00a0\u202f]/g, ' ');

const SETTINGS: PlatformSettings = {
  maxResolution: '1440p',
  maxFps: 60,
  maxBitrateKbps: 12_000,
  maxViewersPerStream: 6,
  maxStreamsPerRoom: 5,
  maxCamerasPerRoom: 6,
  budget: { kind: 'free' },
  quotaMode: 'block',
  autoEconomy: true,
  backgroundPause: true,
  idleCheck: true,
  cycleResetDay: 1,
  overheads: false,
  signup: 'invite_only',
  spaceCreation: 'admin_only',
  capabilities: { stream: true, voice: true, camera: true, text: true },
  allowAv1: false,
  presetCodecs: {},
  maxLiveStreams: null,
};

const limits = (setting: 'detect' | 'free' | 'paid', detected: 'free' | 'paid' | null) => () =>
  Response.json({
    plan: {
      setting,
      detected,
      detection: null,
      effective: setting === 'detect' ? detected : setting,
    },
  });

function setup(extra: Parameters<typeof fakeApi>[0] = {}, path = '/admin/settings') {
  const puts: { path: string; body: unknown }[] = [];
  fakeApi({
    'GET /api/me': () =>
      Response.json({ user: { ...USER, isPlatformAdmin: true }, memberships: [] }),
    'GET /api/admin/settings': () => Response.json({ settings: SETTINGS }),
    'PUT /api/admin/settings': ({ body }) => {
      puts.push({ path: '/api/admin/settings', body });
      return Response.json({ settings: body });
    },
    'PUT /api/admin/workers-plan': ({ body }) => {
      puts.push({ path: '/api/admin/workers-plan', body });
      return Response.json({ ok: true });
    },
    ...extra,
  });
  const router = renderApp(path);
  return { user: userEvent.setup(), puts, router };
}

/** Pretends the window is `width` px wide for the layout's (max-width) queries. */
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

const total = () => plain(screen.getByTestId('estimate-total').textContent);
/** The month the footer's estimate summary shows ("542 GB a month"). */
const summary = () => plain(screen.getByTestId('estimate-summary').firstElementChild?.textContent);
/** The GB of one source in the breakdown. */
const source = (key: string) =>
  plain(screen.getByTestId(`estimate-${key}`).querySelector('.tabular-nums')?.textContent);
const detail = () => within(screen.getByTestId('settings-detail'));
/** The breadcrumb's "Platform" (the app's sidebar has a link of that name too). */
const platformCrumb = () =>
  within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByRole('link', {
    name: 'Platform',
  });

describe('/admin/settings layout', () => {
  it('lists the screens in groups with their values, and shows the default screen beside it', async () => {
    setup({ 'GET /api/admin/limits': limits('detect', 'free') });
    await screen.findByTestId('row-streams');
    const nav = screen.getByRole('navigation', { name: 'Platform settings sections' });
    expect(
      within(nav)
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent),
    ).toEqual([
      'This instance',
      'Live quality',
      'Cost protection',
      'Access and notifications',
      'Cloudflare',
      'Estimate',
    ]);
    const screens = [
      'identity',
      'streams',
      'av1',
      'voice',
      'budget',
      'cycle',
      'viewers',
      'access',
      'notifications',
      'cloudflare',
      'estimate',
    ];
    for (const id of screens) {
      expect(screen.getByTestId(`row-${id}`)).toHaveAttribute('href', `/admin/settings/${id}`);
    }
    const value = (id: string) =>
      plain(
        screen.getByTestId(`row-${id}`).querySelector('[data-slot="settings-row-value"]')
          ?.textContent,
      );
    expect(value('streams')).toBe('1440p60 · 12 Mbps');
    expect(value('av1')).toBe('Off');
    expect(value('voice')).toBe('6 cameras');
    expect(value('budget')).toBe('1,000 GB');
    expect(value('cycle')).toBe('Day 1');
    expect(value('viewers')).toBe('2 of 2 on');
    expect(value('access')).toBe('Invite only');
    expect(
      await screen.findByText('Detect automatically', {
        selector: '[data-slot="settings-row-value"]',
      }),
    ).toBeInTheDocument();
    expect(value('estimate')).toBe('542 GB a month');
    // The limits brake and the explanation live on the platform page.
    expect(screen.getByTestId('row-limits-brake')).toHaveAttribute('href', '/admin/limits-brake');
    expect(screen.getByTestId('row-how-it-works')).toHaveAttribute('href', '/admin/how-it-works');
    // From 1024 px the first screen is shown, titled and described, its row marked.
    expect(screen.getByTestId('settings-detail')).toHaveAttribute('data-screen', 'streams');
    expect(detail().getByRole('heading', { name: 'Streams and quality' })).toBeInTheDocument();
    expect(
      detail().getByText(/Together they set the most one stream can cost/),
    ).toBeInTheDocument();
    expect(screen.getByTestId('row-streams')).toHaveAttribute('aria-current', 'page');
    // Each control says what changing it does.
    expect(detail().getByText(/the rest wait in line for a slot/)).toBeInTheDocument();
    // Platform › Platform settings.
    expect(platformCrumb()).toHaveAttribute('href', '/admin');
  });

  it('sends the one-page anchors and sections to their screen, and an unknown screen to the list', async () => {
    const cases: [string, string][] = [
      ['/admin/settings#settings-streams', '/admin/settings/streams'],
      ['/admin/settings#settings-av1', '/admin/settings/av1'],
      ['/admin/settings#settings-voice', '/admin/settings/voice'],
      ['/admin/settings#settings-budget', '/admin/settings/budget'],
      ['/admin/settings#settings-access', '/admin/settings/access'],
      ['/admin/settings#settings-cloudflare', '/admin/settings/cloudflare'],
      ['/admin/settings?section=brakes', '/admin/settings/viewers'],
      ['/admin/settings/nope', '/admin/settings'],
    ];
    for (const [from, to] of cases) {
      const { router } = setup({}, from);
      await waitFor(() => expect(router.state.location.pathname).toBe(to));
      cleanup();
    }
  });

  it('keeps non-admins out of every screen', async () => {
    fakeApi({
      'GET /api/me': () => Response.json({ user: USER, memberships: [], adminClaimable: false }),
    });
    const router = renderApp('/admin/settings/budget');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('below 1024 px: the list is a page, each screen a page with a way back', async () => {
    atWidth(390);
    const { user } = setup();
    expect(await screen.findByTestId('settings-list-page')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-detail')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('row-budget'));
    const page = await screen.findByTestId('settings-screen');
    expect(page).toHaveAttribute('data-screen', 'budget');
    expect(screen.getByRole('heading', { level: 1, name: 'Monthly limit' })).toBeInTheDocument();
    for (const back of screen.getAllByRole('link', { name: 'Back to Platform settings' })) {
      expect(back).toHaveAttribute('href', '/admin/settings');
    }
    // The estimate's summary is in the screen's bottom bar.
    expect(summary()).toBe('542 GB a month');
  });

  it('opens the full estimate in a sheet from the footer, and as a screen of its own', async () => {
    const { user } = setup();
    await user.click(await screen.findByTestId('estimate-bar'));
    const sheet = await screen.findByRole('dialog', { name: 'Monthly estimate' });
    expect(plain(within(sheet).getByTestId('estimate-total').textContent)).toBe('542 GB');
    // The sheet, the footer and the estimate screen share the scenario.
    const friends = within(sheet).getByLabelText('Friends watching');
    await user.clear(friends);
    await user.type(friends, '2');
    expect(plain(within(sheet).getByTestId('estimate-total').textContent)).toBe('277 GB');
    await user.keyboard('{Escape}');
    expect(summary()).toBe('277 GB a month');
    await user.click(screen.getByTestId('row-estimate'));
    expect(await screen.findByTestId('estimate-total')).toHaveTextContent('277 GB');
    // No footer on the estimate screen without edits: nothing to save there.
    expect(screen.queryByTestId('settings-dock')).not.toBeInTheDocument();
  });
});

describe('/admin/settings unsaved changes', () => {
  it('keeps edits across screens; Save and Discard only with edits; Discard restores', async () => {
    const { user, puts } = setup({}, '/admin/settings/streams');
    await screen.findByTestId('estimate-summary');
    expect(screen.queryByTestId('unsaved-bar')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();

    const streams = screen.getByLabelText('Streams per room');
    await user.clear(streams);
    await user.type(streams, '3');
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(screen.getByTestId('row-streams')).toHaveTextContent('Unsaved');
    // Typing the saved value back is no change.
    await user.clear(streams);
    await user.type(streams, '5');
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
    expect(screen.getByTestId('row-streams')).not.toHaveTextContent('Unsaved');

    await user.click(screen.getByTestId('row-cycle'));
    await user.click(await screen.findByRole('switch', { name: 'Include measured overheads' }));
    expect(summary()).not.toBe('542 GB a month');
    // Another screen still has the edit, and its footer the Save.
    await user.click(screen.getByTestId('row-access'));
    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();
    expect(screen.getByTestId('row-cycle')).toHaveTextContent('Unsaved');
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('row-cycle'));
    expect(
      await screen.findByRole('switch', { name: 'Include measured overheads' }),
    ).not.toBeChecked();
    expect(summary()).toBe('542 GB a month');
    expect(puts).toEqual([]);
  });

  it('after saving, the saved settings are the new baseline', async () => {
    const { user, puts } = setup({}, '/admin/settings/access');
    await user.click(await screen.findByRole('switch', { name: 'Invite-only sign-up' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(puts).toEqual([{ path: '/api/admin/settings', body: { ...SETTINGS, signup: 'open' } }]);
    expect(screen.getByTestId('row-access')).toHaveTextContent('Open sign-up');
    // Discarding a later edit goes back to what was saved, not to what was loaded.
    await user.click(
      screen.getByRole('switch', { name: 'Only the platform admin creates spaces' }),
    );
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByRole('switch', { name: 'Invite-only sign-up' })).not.toBeChecked();
  });

  it('asks before leaving the settings with unsaved changes', async () => {
    const { user, router } = setup({}, '/admin/settings/viewers');
    await user.click(await screen.findByRole('switch', { name: 'Pause hidden tabs' }));
    await user.click(platformCrumb());
    const dialog = await screen.findByRole('alertdialog', { name: 'Leave without saving?' });
    await user.click(within(dialog).getByRole('button', { name: 'Stay' }));
    expect(router.state.location.pathname).toBe('/admin/settings/viewers');
    expect(screen.getByRole('switch', { name: 'Pause hidden tabs' })).not.toBeChecked();
    await user.click(platformCrumb());
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Discard and leave',
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).not.toMatch(/^\/admin\/settings/));
  });
});

describe('/admin/settings estimate', () => {
  it('splits streams between H.264 and AV1 by the share that decodes it, per preset mode', async () => {
    const { user } = setup({}, '/admin/settings/estimate');
    await screen.findByTestId('estimate-total');
    expect(source('streamsAv1GB')).toBe('0 GB');
    expect(screen.queryByTestId('estimate-av1-share')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('row-av1'));
    await user.click(await screen.findByRole('switch', { name: 'Allow AV1' }));
    await user.click(screen.getByTestId('row-estimate'));
    // 70 % of the 4 friends on AV1 save data (65 % of 7.4 Mb/s).
    expect(await screen.findByTestId('estimate-av1-share')).toHaveTextContent('70 %');
    expect(source('streamsH264GB')).toBe('159.2 GB');
    expect(source('streamsAv1GB')).toBe('241.5 GB');
    expect(total()).toBe('412 GB');
    // Game on H.264 only: no AV1 track.
    await user.click(screen.getByTestId('row-av1'));
    await user.click(within(await screen.findByTestId('av1-game')).getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: 'H.264 only' }));
    await user.click(screen.getByTestId('row-estimate'));
    await screen.findByTestId('estimate-total');
    expect(source('streamsAv1GB')).toBe('0 GB');
    expect(total()).toBe('542 GB');
  });

  it('plays with the scenario: friends, hours, cameras and the preset the settings allow', async () => {
    const { user } = setup({}, '/admin/settings/estimate');
    await screen.findByTestId('estimate-total');
    const hours = detail().getByLabelText('Hours a day');
    await user.clear(hours);
    await user.type(hours, '4');
    // Twice the hours, twice the month: over the 1,000 GB free limit, economy mode near the end.
    expect(total()).toBe('1,085 GB');
    expect(screen.getByTestId('estimate-fit')).toHaveTextContent('Over your 1,000 GB limit');
    expect(screen.getByTestId('estimate-fit')).toHaveTextContent('Up to 3.7 hours a day');
    expect(screen.getByTestId('estimate-economy')).toBeInTheDocument();
    expect(plain(screen.getByTestId('estimate-cost').textContent)).toBe('$4.23');

    await user.type(detail().getByLabelText('Cameras on'), '{selectall}3');
    // 3 cameras × 4 others at 150 kbps, 4 h, 20 days.
    expect(source('camerasGB')).toBe('64.8 GB');

    // 1080p allows Text and Game only; the scenario keeps a preset the settings allow.
    await user.click(detail().getByRole('combobox', { name: 'Preset' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Text and code',
      'Game',
      'Max',
    ]);
    await user.click(screen.getByRole('option', { name: 'Max' }));
    await user.click(screen.getByTestId('row-streams'));
    await user.click(await screen.findByRole('combobox', { name: 'Maximum resolution' }));
    await user.click(screen.getByRole('option', { name: '1080p' }));
    await user.click(screen.getByTestId('row-estimate'));
    expect(
      await screen.findByText('Game is the highest preset your settings allow.'),
    ).toBeInTheDocument();

    await user.click(detail().getByRole('button', { name: 'Reset' }));
    // The scenario resets; the unsaved 1080p stays (Game was already the scenario's preset).
    expect(total()).toBe('542 GB');
  });

  it('follows the capabilities: no voice, no voice or cameras in the estimate', async () => {
    const { user } = setup({}, '/admin/settings/estimate');
    await screen.findByTestId('estimate-total');
    expect(source('voiceGB')).toBe('11.5 GB');
    await user.click(screen.getByTestId('row-voice'));
    await user.click(await screen.findByRole('switch', { name: /^Voice/ }));
    await user.click(screen.getByTestId('row-estimate'));
    await screen.findByTestId('estimate-total');
    expect(source('voiceGB')).toBe('0 GB');
    expect(screen.getByText('Voice is off for rooms.')).toBeInTheDocument();
  });

  it('checks Durable Objects against the Workers plan, which saves with the rest', async () => {
    const { user, puts } = setup(
      { 'GET /api/admin/limits': limits('detect', 'free') },
      '/admin/settings/estimate',
    );
    expect(await screen.findByTestId('estimate-workers')).toHaveTextContent(
      'Workers Free: about 1,094 Durable Object rows written and 1,458 requests a day, 1.5% of a daily cap.',
    );
    await user.click(screen.getByTestId('row-cloudflare'));
    expect(
      await screen.findByText('Detected: Workers Free. The estimate uses it.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Cloudflare Workers plan' }));
    await user.click(screen.getByRole('option', { name: 'Workers Paid' }));
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(screen.getByTestId('row-cloudflare')).toHaveTextContent('Unsaved');
    // Saved from the estimate screen, which has no form of its own.
    await user.click(screen.getByTestId('row-estimate'));
    expect(await screen.findByTestId('estimate-workers')).toHaveTextContent(/^Workers Paid: /);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    await waitFor(() =>
      expect(puts.map((p) => p.path)).toEqual(['/api/admin/settings', '/api/admin/workers-plan']),
    );
    expect(puts[1]?.body).toEqual({ plan: 'paid' });
  });

  it('leaves the Workers note out while the plan is unknown', async () => {
    const { user } = setup(
      { 'GET /api/admin/limits': limits('detect', null) },
      '/admin/settings/cloudflare',
    );
    expect(await screen.findByText(/^Not detected yet/)).toBeInTheDocument();
    await user.click(screen.getByTestId('row-estimate'));
    await screen.findByTestId('estimate-total');
    expect(screen.queryByTestId('estimate-workers')).not.toBeInTheDocument();
  });

  it('formats per locale', async () => {
    await i18n.changeLanguage('pt-BR');
    setup({}, '/admin/settings/estimate');
    expect(plain((await screen.findByTestId('estimate-total')).textContent)).toBe('542 GB');
    expect(screen.getByTestId('estimate-fit')).toHaveTextContent('Cabe no seu limite de 1.000 GB');
    expect(screen.getByTestId('row-streams')).toHaveTextContent('Transmissões e qualidade');
    expect(screen.getByTestId('row-estimate')).toHaveTextContent('542 GB por mês');
  });
});

describe('/admin/settings/streams: the live-stream cap', () => {
  const cap = () => within(screen.getByTestId('live-stream-cap'));
  const rowValue = (id: string) =>
    plain(
      screen.getByTestId(`row-${id}`).querySelector('[data-slot="settings-row-value"]')
        ?.textContent,
    );

  it('is off by default; turning it on sends a number, and a bad one blocks saving', async () => {
    const { user, puts } = setup({}, '/admin/settings/streams');
    await screen.findByTestId('live-stream-cap');
    expect(cap().getByText('Maximum live streams across the instance')).toBeInTheDocument();
    expect(cap().getByText(/Streams already live are never stopped by this/)).toBeInTheDocument();
    expect(cap().getByTestId('live-stream-cap-off')).toHaveTextContent('No limit');
    expect(rowValue('live-streams')).toBe('No limit');
    expect(screen.getByTestId('row-live-streams')).toHaveAttribute(
      'href',
      '/admin/settings/streams',
    );

    await user.click(
      cap().getByRole('switch', { name: 'Maximum live streams across the instance' }),
    );
    const input = cap().getByRole('spinbutton', { name: 'Live streams at once' });
    expect(input).toHaveValue(5);
    expect(cap().getByText('From 1 to 10,000.')).toBeInTheDocument();
    // The list marks the screen as edited and shows the drafted cap.
    expect(screen.getByTestId('row-streams')).toHaveTextContent('Unsaved');
    expect(rowValue('live-streams')).toBe('At most 5 live');

    await user.clear(input);
    await user.type(input, '0');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.clear(input);
    await user.type(input, '10001');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();

    await user.clear(input);
    await user.type(input, '3');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]?.body).toMatchObject({ maxLiveStreams: 3 });
  });

  it('sends null when turned off, and shows the live streams against the saved cap', async () => {
    const { user, puts } = setup(
      {
        'GET /api/admin/settings': () =>
          Response.json({ settings: { ...SETTINGS, maxLiveStreams: 4 } }),
        'GET /api/admin/overview': () => Response.json({ liveStreams: { count: 2, limit: 4 } }),
      },
      '/admin/settings/streams',
    );
    expect(await screen.findByTestId('live-stream-count')).toHaveTextContent('Now: 2 of 4 live.');
    expect(rowValue('live-streams')).toBe('2 of 4 live');
    expect(cap().getByRole('spinbutton', { name: 'Live streams at once' })).toHaveValue(4);

    await user.click(
      cap().getByRole('switch', { name: 'Maximum live streams across the instance' }),
    );
    expect(cap().getByTestId('live-stream-cap-off')).toHaveTextContent('No limit');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]?.body).toMatchObject({ maxLiveStreams: null });
  });

  it('is translated', async () => {
    await i18n.changeLanguage('pt-BR');
    setup({}, '/admin/settings/streams');
    await screen.findByTestId('live-stream-cap');
    expect(cap().getByText('Máximo de transmissões ao vivo na instância')).toBeInTheDocument();
    expect(cap().getByTestId('live-stream-cap-off')).toHaveTextContent('Sem limite');
  });
});

describe('/admin/settings: the billing cycle and what the monthly limit covers', () => {
  const overview = (source: 'detected' | 'manual' | 'calendar') => () =>
    Response.json({
      cycle: { start: '2026-11-11', end: '2026-12-11', daysLeft: 8, source },
      liveStreams: { count: null, limit: null },
    });

  it('shows the detected cycle, and that the reset day is only the fallback', async () => {
    setup({ 'GET /api/admin/overview': overview('detected') }, '/admin/settings/cycle');
    const now = await screen.findByTestId('cycle-now');
    expect(now).toHaveTextContent('Current billing cycle');
    expect(now).toHaveTextContent(
      'Billing cycle Nov 11, 2026 – Dec 11, 2026: detected from your Workers Paid subscription',
    );
    expect(
      detail().getByText(
        /Used only when the billing cycle cannot be read from your Cloudflare account \(Workers Paid with Billing Read\)\. Not in use now/,
      ),
    ).toBeInTheDocument();
    expect(
      plain(
        screen.getByTestId('row-cycle').querySelector('[data-slot="settings-row-value"]')
          ?.textContent,
      ),
    ).toBe('Nov 11 – Dec 11');
  });

  it('says when the reset day is in use', async () => {
    setup({ 'GET /api/admin/overview': overview('manual') }, '/admin/settings/cycle');
    expect(await screen.findByTestId('cycle-now')).toHaveTextContent(
      'from the reset day in settings (the subscription could not be read: give the token Billing Read)',
    );
    expect(
      detail().getByText(/In use now: the subscription could not be read\./),
    ).toBeInTheDocument();
    expect(
      plain(
        screen.getByTestId('row-cycle').querySelector('[data-slot="settings-row-value"]')
          ?.textContent,
      ),
    ).toBe('Day 1');
  });

  it('tells the monthly limit apart from the limits brake', async () => {
    setup({}, '/admin/settings/budget');
    const scope = await screen.findByTestId('budget-scope');
    expect(scope).toHaveTextContent(
      "This one is Realtime bandwidth, billed per GB, not covered by Cloudflare's spend caps.",
    );
    expect(within(scope).getByRole('link', { name: 'Open the limits brake' })).toHaveAttribute(
      'href',
      '/admin/limits-brake',
    );
  });
});

describe('Android notifications', () => {
  const credentials = (state: string, push: string) => () =>
    Response.json({ state, items: { push }, origin: null, discordRedirect: null });

  it('stores the two files of the Firebase project and says what is wrong with them', async () => {
    let stored = 'none';
    const sent: unknown[] = [];
    const { user } = setup(
      {
        'GET /api/admin/credentials': () => credentials('empty', stored)(),
        'PUT /api/admin/credentials': ({ body }) => {
          sent.push(body);
          if (sent.length === 1) {
            const failed = { id: 'push', outcome: 'failed', code: 'project_mismatch' };
            return Response.json({ results: [failed] });
          }
          stored = 'stored';
          return Response.json({ results: [{ id: 'push', outcome: 'saved' }] });
        },
        'POST /api/admin/push/test': () => Response.json({ devices: 0, sent: 0 }),
      },
      '/admin/settings/notifications',
    );
    await user.click(await screen.findByLabelText('google-services.json'));
    await user.paste('{"a":1}');
    expect(screen.queryByRole('button', { name: 'Send me a test notification' })).toBeNull();
    await user.click(screen.getByLabelText('Service account key'));
    await user.paste('{"b":2}');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('The two files are from different Firebase projects.');
    // What was pasted is still there to correct.
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const test = await screen.findByRole('button', { name: 'Send me a test notification' });
    expect(sent[1]).toEqual({
      firebase: { googleServices: '{"a":1}', serviceAccount: '{"b":2}' },
    });
    expect(screen.getByLabelText('Service account key')).toHaveProperty('value', '');
    await user.click(test);
    await screen.findByText(/None of your phones is registered/);
  });

  it('names the Worker secrets on an instance that stores no keys', async () => {
    setup(
      { 'GET /api/admin/credentials': credentials('key_missing', 'none') },
      '/admin/settings/notifications',
    );
    await screen.findByText(/FIREBASE_SERVICE_ACCOUNT/);
    expect(screen.queryByLabelText('Service account key')).toBeNull();
  });
});

describe('name and icon', () => {
  it('saves a name, goes back to the address, and refuses a file that is not a picture', async () => {
    let identity = { name: null as string | null, iconUrl: null };
    const { user } = setup(
      {
        'GET /api/admin/identity': () => Response.json(identity),
        'PUT /api/admin/identity': ({ body }) => {
          identity = { ...identity, name: (body as { name: string | null }).name };
          return Response.json(identity);
        },
      },
      '/admin/settings/identity',
    );
    await user.type(await screen.findByLabelText('Name'), ' Movie club ');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('button', { name: 'Use the address' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Use the address' })).toBeNull(),
    );
    expect(identity.name).toBeNull();
    expect(screen.getByLabelText('Name')).toHaveProperty('value', '');

    const svg = new File(['<svg/>'], 'icon.svg', { type: 'image/svg+xml' });
    await userEvent.setup({ applyAccept: false }).upload(screen.getByTestId('icon-file'), svg);
    await screen.findByText('Choose a PNG, JPEG or WebP image.');
  });
});

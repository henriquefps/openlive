// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Overview, PlatformSettings } from '../src/api/admin.ts';
import type { BrakeView } from '../src/api/status.ts';
import i18n from '../src/i18n/index.ts';
import { fakeApi, renderApp, USER } from './app-helpers.tsx';

// /admin: the platform page as a list of screens (components/settings). The cost protection
// group, where each layer's row says its state now; the "How cost protection works" and circuit
// breaker screens; the limits brake's screen and its footer; where the one-page overview's
// anchors go now. The panels' own figures are tested in admin.test.tsx.

vi.setConfig({ testTimeout: 20_000 });

afterEach(async () => {
  vi.unstubAllGlobals();
  await i18n.changeLanguage('en');
});

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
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

const OVERVIEW: Overview = {
  cycle: { start: '2026-10-01', end: '2026-11-01', daysLeft: 5 },
  quota: {
    budget: 'free',
    quotaGB: 1000,
    freeTierGB: 1000,
    mode: 'block',
    autoEconomy: true,
    level: 'ok',
    usedGB: 412,
    usedFraction: 0.412,
    source: 'estimate',
    freeTierExceeded: false,
    economyMode: false,
    blockNewStreams: false,
    cost: { gbAboveFree: 0, usd: 0 },
    projection: { projectedGB: 492, cappedAtLimit: false, cost: { gbAboveFree: 0, usd: 0 } },
  },
  usage: { estimatedGB: 412, realGB: null, viewerMinutes: 0, streamMinutes: 0 },
  spaces: [
    {
      id: 's_1',
      name: 'Friends',
      slug: 'friends',
      createdAt: 0,
      suspendedAt: null,
      members: 5,
      estimatedGB: 412,
      viewerMinutes: 0,
      streamMinutes: 0,
    },
  ],
  liveStreams: { count: null, limit: null },
};

const NOW = Date.UTC(2026, 10, 28, 12);
const SHARES = {
  doRowsWritten: 0.34,
  doRowsRead: 0.01,
  doRequests: 0.12,
  doDuration: null,
  d1RowsWritten: 0.02,
  d1RowsRead: 0,
  workerRequests: 0.05,
};

const SNAPSHOT: NonNullable<BrakeView['snapshot']> = {
  fetchedAt: NOW,
  day: '2026-11-28',
  plan: 'free',
  today: {} as never,
  month: null,
  shares: SHARES,
};

const brake = (over: Partial<BrakeView> = {}): BrakeView => ({
  setting: { enabled: true, percent: 80, paid: { includedShare: true, usdPerDay: null } },
  state: { engaged: null, releasedUntil: null },
  snapshot: SNAPSHOT,
  alertLevels: [50, 70],
  alertsSentToday: [],
  bounds: { percentMin: 50, percentMax: 95, usdPerDayMax: 1000 },
  now: NOW,
  ...over,
});

const SUMMARY = {
  streamsEnded: 0,
  streamsDropped: 0,
  dropRate: null,
  viewerMinutes: 0,
  freezesPerHour: null,
  reconnects: 0,
  decodeErrors: 0,
  ttff: {
    count: 0,
    medianMs: null,
    p90Ms: null,
    click: { count: 0, medianMs: null, p90Ms: null },
    prepull: { count: 0, medianMs: null, p90Ms: null },
  },
  helper: {
    minutes: 0,
    sentFps: null,
    capturedFps: null,
    sentKbps: null,
    cpuPct: null,
    keyframeRequestsPerHour: null,
    idrMaxBytes: null,
  },
  topErrors: [],
};

const status =
  (trips: { object: string; cause: string; count: number }[] = []) =>
  () =>
    Response.json({
      range: '24h',
      available: true,
      summary: { ...SUMMARY, breakerTrips: trips },
      spaces: [],
    });

const LIMITS_PLAN = (effective: 'free' | 'paid' | null) => () =>
  Response.json({
    plan: {
      setting: 'detect',
      detected: effective,
      detection: effective ? null : { reason: 'permission', permission: 'Billing Read' },
      effective,
    },
  });

function setup(
  path: string,
  extra: Parameters<typeof fakeApi>[0] = {},
  {
    onboarding = { step: 7, completedAt: 1, skippedAt: null },
  }: { onboarding?: { step: number; completedAt: number | null; skippedAt: number | null } } = {},
) {
  const calls = fakeApi({
    'GET /api/me': () =>
      Response.json({ user: { ...USER, isPlatformAdmin: true }, memberships: [] }),
    'GET /api/admin/onboarding': () => Response.json({ onboarding }),
    'GET /api/admin/overview': () => Response.json(OVERVIEW),
    'GET /api/admin/settings': () => Response.json({ settings: SETTINGS }),
    'GET /api/admin/limits/brake': () => Response.json(brake()),
    'GET /api/admin/status': status(),
    'GET /api/admin/limits': LIMITS_PLAN('free'),
    ...extra,
  });
  const router = renderApp(path);
  return { calls, router, user: userEvent.setup() };
}

const row = (id: string) => screen.getByTestId(`row-${id}`);
const badgeOf = (id: string) => row(id).querySelector('[data-slot="settings-badge"]');
const valueOf = (id: string) =>
  plain(row(id).querySelector('[data-slot="settings-row-value"]')?.textContent);
const detail = () => within(screen.getByTestId('settings-detail'));

describe('/admin list', () => {
  it('groups the platform in rows, each layer of cost protection with its state now', async () => {
    setup('/admin');
    await waitFor(() => expect(badgeOf('limits-brake')).not.toBeNull());
    const nav = screen.getByRole('navigation', { name: 'Platform sections' });
    expect(
      within(nav)
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent),
    ).toEqual([
      'Usage',
      'Cost protection',
      'Cloudflare',
      'Status',
      'Spaces',
      'Accounts',
      'Setup',
      'Settings',
    ]);
    const protection = within(screen.getByTestId('group-protection'));
    expect(
      protection
        .getAllByRole('link')
        .map((a) => a.querySelector('[data-slot="settings-row-label"]')?.textContent),
    ).toEqual([
      'How cost protection works',
      'Viewers per stream',
      'Live streams across the instance',
      'Viewer brakes',
      'Monthly bandwidth limit',
      'At the limit',
      'Circuit breaker',
      'Limits brake',
      'Workers plan',
      'Cloudflare spending limits',
    ]);
    await waitFor(() => expect(badgeOf('breaker')).not.toBeNull());
    expect(valueOf('viewer-ceiling')).toBe('6 at most');
    // The live-stream cap is off by default: no count is kept, nothing to warn about.
    expect(valueOf('live-streams')).toBe('No limit');
    expect(badgeOf('live-streams')).toBeNull();
    expect(row('live-streams')).toHaveAttribute('href', '/admin/settings/streams');
    expect(valueOf('viewer-brakes')).toBe('2 of 2 on');
    expect(valueOf('budget')).toBe('1,000 GB');
    expect(badgeOf('budget')).toHaveTextContent('41% used');
    expect(valueOf('at-limit')).toBe('Blocks new streams');
    expect(row('at-limit')).toHaveTextContent('Economy mode near the limit');
    expect(valueOf('breaker')).toBe('Always on');
    expect(badgeOf('breaker')).toHaveTextContent('Working');
    expect(badgeOf('breaker')).toHaveAttribute('data-tone', 'ok');
    expect(badgeOf('limits-brake')).toHaveTextContent('Armed');
    expect(valueOf('limits-brake')).toBe('Daily, at 80%');
    expect(valueOf('workers-plan')).toBe('Workers Free');
    expect(row('workers-plan')).toHaveTextContent('Detected');
    // Cloudflare's own caps are outside the app: an external link, in a new tab.
    expect(row('spend')).toHaveAttribute(
      'href',
      'https://dash.cloudflare.com/?to=/:account/billing',
    );
    expect(row('spend')).toHaveAttribute('target', '_blank');
    // The Cloudflare limits row reads the brake's stored snapshot: no Cloudflare query.
    expect(valueOf('limits')).toBe('Highest: 34%');
    expect(valueOf('spaces')).toBe('1 space');
    expect(badgeOf('setup')).toHaveTextContent('Done');
    expect(row('settings')).toHaveAttribute('href', '/admin/settings');
    // The default screen from 1024 px: this cycle's usage.
    expect(screen.getByTestId('settings-detail')).toHaveAttribute('data-screen', 'usage');
    expect(row('usage')).toHaveAttribute('aria-current', 'page');
  });

  it('says when a layer is engaged, off, tripped, or has no data', async () => {
    setup('/admin', {
      'GET /api/admin/limits/brake': () =>
        Response.json(
          brake({
            state: {
              engaged: {
                since: NOW - 60_000,
                metric: 'doRowsWritten',
                share: 0.81,
                window: 'day',
                until: Date.UTC(2026, 10, 29),
                by: 'monitor',
              },
              releasedUntil: null,
            },
          }),
        ),
      'GET /api/admin/status': status([{ object: 'RoomDO', cause: 'alarm', count: 2 }]),
      'GET /api/admin/settings': () =>
        Response.json({ settings: { ...SETTINGS, backgroundPause: false, idleCheck: false } }),
      'GET /api/admin/overview': () =>
        Response.json({
          ...OVERVIEW,
          quota: { ...OVERVIEW.quota, mode: 'alerts_only', level: 'warn_100', usedFraction: 1.02 },
        }),
      'GET /api/admin/limits': LIMITS_PLAN(null),
    });
    await waitFor(() => expect(badgeOf('breaker')).toHaveTextContent('2 trips in 24 h'));
    expect(badgeOf('breaker')).toHaveAttribute('data-tone', 'warning');
    expect(badgeOf('limits-brake')).toHaveTextContent('Engaged');
    expect(badgeOf('limits-brake')).toHaveAttribute('data-tone', 'danger');
    expect(valueOf('limits-brake')).toMatch(/^Until /);
    expect(badgeOf('viewer-brakes')).toHaveTextContent('Off');
    expect(badgeOf('budget')).toHaveTextContent('Limit reached');
    expect(badgeOf('at-limit')).toHaveTextContent('Alerts only');
    expect(badgeOf('workers-plan')).toHaveTextContent('Unknown');
  });

  it('says the brake is off, or armed without figures, and the breaker not configured', async () => {
    setup('/admin', {
      'GET /api/admin/limits/brake': () => Response.json(brake({ snapshot: null })),
      'GET /api/admin/status': () =>
        Response.json({
          range: '24h',
          available: false,
          reason: 'not_configured',
          missing: ['CLOUDFLARE_API_TOKEN'],
        }),
    });
    await waitFor(() => expect(badgeOf('limits-brake')).toHaveTextContent('No data'));
    expect(row('limits-brake')).toHaveTextContent(/No figures stored yet/);
    expect(badgeOf('breaker')).toHaveTextContent('Trips not tracked');
    expect(badgeOf('limits')).toHaveTextContent('No data');
    cleanup();

    setup('/admin', {
      'GET /api/admin/limits/brake': () =>
        Response.json(
          brake({
            setting: {
              enabled: false,
              percent: 80,
              paid: { includedShare: true, usdPerDay: null },
            },
          }),
        ),
    });
    await waitFor(() => expect(badgeOf('limits-brake')).toHaveTextContent('Off'));
    expect(badgeOf('limits-brake')).toHaveAttribute('data-tone', 'warning');
  });

  it('shows the live streams against the cap, and Full at the cap', async () => {
    setup('/admin', {
      'GET /api/admin/settings': () =>
        Response.json({ settings: { ...SETTINGS, maxLiveStreams: 4 } }),
      'GET /api/admin/overview': () =>
        Response.json({ ...OVERVIEW, liveStreams: { count: 2, limit: 4 } }),
    });
    await waitFor(() => expect(valueOf('live-streams')).toBe('2 of 4 live'));
    expect(badgeOf('live-streams')).toBeNull();
    cleanup();

    setup('/admin', {
      'GET /api/admin/settings': () =>
        Response.json({ settings: { ...SETTINGS, maxLiveStreams: 1200 } }),
      'GET /api/admin/overview': () =>
        Response.json({ ...OVERVIEW, liveStreams: { count: 1200, limit: 1200 } }),
    });
    await waitFor(() => expect(badgeOf('live-streams')).toHaveTextContent('Full'));
    expect(badgeOf('live-streams')).toHaveAttribute('data-tone', 'warning');
    expect(valueOf('live-streams')).toBe('1,200 of 1,200 live');
  });

  it('on Workers Paid shows the brake budget: the cycle share and the daily cap', async () => {
    setup('/admin', {
      'GET /api/admin/limits/brake': () =>
        Response.json(
          brake({
            setting: { enabled: true, percent: 80, paid: { includedShare: true, usdPerDay: 5 } },
            snapshot: { ...SNAPSHOT, plan: 'paid' },
          }),
        ),
      'GET /api/admin/limits': LIMITS_PLAN('paid'),
    });
    await waitFor(() =>
      expect(valueOf('limits-brake')).toBe('Per cycle, at 80% · $5.00 a day cap'),
    );
  });

  it('opens the setup wizard until it is completed or skipped, and reminds after a skip', async () => {
    const first = setup(
      '/admin',
      {},
      { onboarding: { step: 3, completedAt: null, skippedAt: null } },
    );
    await waitFor(() => expect(first.router.state.location.pathname).toBe('/admin/setup'));
    cleanup();
    setup('/admin', {}, { onboarding: { step: 3, completedAt: null, skippedAt: 1 } });
    expect(await screen.findByText('Setup is not finished')).toBeInTheDocument();
    await waitFor(() => expect(badgeOf('setup')).toHaveTextContent('Step 3 of 7'));
    expect(valueOf('setup')).toBe('Skipped');
  });

  it('keeps non-admins out of every screen', async () => {
    fakeApi({
      'GET /api/me': () => Response.json({ user: USER, memberships: [], adminClaimable: false }),
    });
    const router = renderApp('/admin/limits-brake');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});

describe('/admin URLs', () => {
  it('sends the one-page overview anchors to their screen, and an unknown screen to the list', async () => {
    const cases: [string, string][] = [
      ['/admin#limits-brake', '/admin/limits-brake'],
      ['/admin#cloudflare-limits', '/admin/limits'],
      ['/admin#admin-status', '/admin/status'],
      ['/admin#admin-spaces', '/admin/spaces'],
      ['/admin?section=cost-protection', '/admin/how-it-works'],
      ['/admin/nope', '/admin'],
    ];
    for (const [from, to] of cases) {
      const { router } = setup(from);
      await waitFor(() => expect(router.state.location.pathname).toBe(to));
      cleanup();
    }
  });

  it('below 1024 px the list is a page and each screen a page back to it', async () => {
    vi.stubGlobal('matchMedia', (query: string) => {
      const max = /max-width:\s*(\d+)px/.exec(query);
      return {
        matches: max ? 390 <= Number(max[1]) : false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      } as unknown as MediaQueryList;
    });
    const { user } = setup('/admin');
    expect(await screen.findByTestId('settings-list-page')).toBeInTheDocument();
    await user.click(row('breaker'));
    expect(await screen.findByTestId('settings-screen')).toHaveAttribute('data-screen', 'breaker');
    for (const back of screen.getAllByRole('link', { name: 'Back to Platform' })) {
      expect(back).toHaveAttribute('href', '/admin');
    }
  });
});

describe('/admin/how-it-works', () => {
  it('explains the layers in order, each with its state and its screen', async () => {
    setup('/admin/how-it-works');
    const layers = await screen.findByTestId('protection-layers');
    const items = within(layers).getAllByRole('listitem');
    expect(items.map((li) => li.dataset['layer'])).toEqual([
      'viewerCeiling',
      'liveStreams',
      'viewerBrakes',
      'budget',
      'breaker',
      'limitsBrake',
      'workersPlan',
      'spend',
    ]);
    const layer = (id: string) => {
      const item = items.find((li) => li.dataset['layer'] === id);
      if (!item) throw new Error(`no layer ${id}`);
      return within(item);
    };
    expect(layer('budget').getByText(/Cloudflare never stops it on its own/)).toBeInTheDocument();
    expect(layer('budget').getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/admin/settings/budget',
    );
    expect(layer('breaker').getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/admin/breaker',
    );
    expect(layer('limitsBrake').getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/admin/limits-brake',
    );
    await waitFor(() => expect(layer('limitsBrake').getByText('Armed')).toBeInTheDocument());
    expect(
      layer('liveStreams').getByText(/Streams already live are never stopped/),
    ).toBeInTheDocument();
    expect(layer('liveStreams').getByTestId('layer-value-liveStreams')).toHaveTextContent(
      'No limit',
    );
    expect(layer('liveStreams').getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/admin/settings/streams',
    );
    // Spend Management: whole account, Workers and Durable Objects only; outside the app.
    expect(layer('spend').getByText(/only Workers and Durable Objects/)).toBeInTheDocument();
    expect(layer('spend').getByText(/for the whole account/)).toBeInTheDocument();
    expect(
      layer('spend').getByRole('link', { name: "Open Cloudflare's dashboard" }),
    ).toHaveAttribute('target', '_blank');
    expect(detail().getByRole('heading', { name: 'How they relate' })).toBeInTheDocument();
  });

  it('is translated', async () => {
    await i18n.changeLanguage('pt-BR');
    setup('/admin/how-it-works');
    expect(
      await screen.findByRole('heading', { name: 'Como funciona a proteção de custo' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Limites de gasto da Cloudflare', { selector: 'h3' }),
    ).toBeInTheDocument();
  });
});

describe('/admin/breaker', () => {
  it('is always on, and lists the trips the status metrics recorded', async () => {
    setup('/admin/breaker', {
      'GET /api/admin/status': status([
        { object: 'RoomDO', cause: 'alarm', count: 3 },
        { object: 'UserHubDO', cause: 'socket', count: 1 },
      ]),
    });
    const trips = await screen.findByTestId('breaker-trips');
    expect(
      within(trips)
        .getAllByRole('listitem')
        .map((li) => plain(li.textContent)),
    ).toEqual(['RoomDO · alarm3', 'UserHubDO · socket1']);
    expect(
      detail().getByText('Always on', { selector: '[data-slot="settings-badge"]' }),
    ).toBeInTheDocument();
    expect(detail().getByText(/More than 120 alarms in a minute/)).toBeInTheDocument();
  });

  it('says when nothing tripped', async () => {
    setup('/admin/breaker');
    expect(await screen.findByTestId('breaker-no-trips')).toHaveTextContent(
      'No object was stopped in this period.',
    );
  });
});

describe('/admin/limits-brake', () => {
  it('saves the setting from the screen footer, only with changes', async () => {
    let saved: unknown;
    const { user } = setup('/admin/limits-brake', {
      'PUT /api/admin/limits/brake': ({ body }) => {
        saved = body;
        return Response.json(brake({ setting: body as BrakeView['setting'] }));
      },
    });
    const percent = await screen.findByLabelText('Engage at (% of a limit)');
    expect(screen.queryByTestId('brake-footer')).not.toBeInTheDocument();
    await user.clear(percent);
    await user.type(percent, '70');
    const footer = screen.getByTestId('brake-footer');
    expect(footer).toHaveTextContent('Unsaved brake changes');
    await user.click(within(footer).getByRole('button', { name: 'Discard' }));
    expect(screen.getByLabelText('Engage at (% of a limit)')).toHaveValue(80);
    expect(screen.queryByTestId('brake-footer')).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText('Engage at (% of a limit)'));
    await user.type(screen.getByLabelText('Engage at (% of a limit)'), '70');
    await user.click(screen.getByRole('button', { name: 'Save brake' }));
    expect(await screen.findByText('Brake saved.')).toBeInTheDocument();
    expect(saved).toEqual({
      enabled: true,
      percent: 70,
      paid: { includedShare: true, usdPerDay: null, usdPerCycle: null },
    });
  });

  it('asks before turning the brake off', async () => {
    const { user } = setup('/admin/limits-brake');
    await user.click(await screen.findByRole('switch', { name: 'Limits brake' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Turn the limits brake off?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Turn off' }));
    expect(screen.getByRole('switch', { name: 'Limits brake' })).not.toBeChecked();
    expect(screen.getByTestId('brake-footer')).toHaveTextContent('Unsaved brake changes');
  });
});

describe('/admin/limits-brake on Workers Paid (billing cycle, per-cycle cap, partial release)', () => {
  const PAID_SNAPSHOT: NonNullable<BrakeView['snapshot']> = {
    ...SNAPSHOT,
    plan: 'paid',
    cycle: { start: '2026-11-11', end: '2026-12-11', source: 'detected' },
    month: {
      start: '2026-11-11',
      end: '2026-12-11',
      figures: {} as never,
      overageUsd: 0.4,
      todayUsd: 0.02,
    },
    shares: { ...SHARES, workerCpuMs: 0.21 },
  };

  it('says what it covers, against the monthly limit', async () => {
    setup('/admin/limits-brake');
    const scope = await screen.findByTestId('brake-scope');
    expect(scope).toHaveTextContent(
      "This one is Workers and Durable Objects requests (and D1), what Cloudflare's spend caps cover",
    );
    expect(within(scope).getByRole('link', { name: 'Open the monthly limit' })).toHaveAttribute(
      'href',
      '/admin/settings/budget',
    );
  });

  it('shows the detected cycle and the CPU time, and saves the per-cycle cap next to the daily one', async () => {
    let saved: unknown;
    const { user } = setup('/admin/limits-brake', {
      'GET /api/admin/limits/brake': () =>
        Response.json(
          brake({
            setting: {
              enabled: true,
              percent: 80,
              paid: { includedShare: true, usdPerDay: 0.05, usdPerCycle: null },
            },
            snapshot: PAID_SNAPSHOT,
            bounds: { percentMin: 50, percentMax: 95, usdPerDayMax: 1000, usdPerCycleMax: 100_000 },
          }),
        ),
      'PUT /api/admin/limits/brake': ({ body }) => {
        saved = body;
        return Response.json(brake({ setting: body as BrakeView['setting'] }));
      },
    });
    expect(await screen.findByTestId('brake-cycle')).toHaveTextContent(
      /^Billing cycle Nov 11, 2026 – Dec 11, 2026: detected from your Workers Paid subscription$/,
    );
    const snapshot = within(screen.getByTestId('brake-snapshot'));
    expect(snapshot.getByText('Worker CPU time (ms)')).toBeInTheDocument();
    expect(snapshot.getByText(/this billing cycle: \$0\.40/)).toBeInTheDocument();
    expect(
      screen.getByText("Workers Paid: the billing cycle's included amounts"),
    ).toBeInTheDocument();

    const cycle = screen.getByLabelText('Workers Paid: overage per billing cycle (USD)');
    expect(cycle).toHaveValue(null);
    expect(
      screen.getByText(/Keep it below your smallest Cloudflare spend cap/),
    ).toBeInTheDocument();
    await user.type(cycle, '100001');
    expect(cycle).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Save brake' })).toBeDisabled();
    await user.clear(cycle);
    await user.type(cycle, '1.5');
    await user.click(screen.getByRole('button', { name: 'Save brake' }));
    expect(await screen.findByText('Brake saved.')).toBeInTheDocument();
    expect(saved).toEqual({
      enabled: true,
      percent: 80,
      paid: { includedShare: true, usdPerDay: 0.05, usdPerCycle: 1.5 },
    });
  });

  it('names the per-cycle cap when it engaged, and the release holds back only that trigger', async () => {
    const setting = {
      enabled: true,
      percent: 80,
      paid: { includedShare: true, usdPerDay: null, usdPerCycle: 1.5 },
    };
    const engaged = brake({
      setting,
      state: {
        engaged: {
          since: NOW - 60_000,
          metric: 'paidUsdPerCycle',
          share: null,
          window: 'month',
          until: Date.UTC(2026, 11, 11),
          by: 'monitor',
        },
        releasedUntil: null,
      },
      snapshot: PAID_SNAPSHOT,
    });
    const released = brake({
      setting,
      state: {
        engaged: null,
        releasedUntil: Date.UTC(2026, 10, 29),
        released: [{ metric: 'paidUsdPerCycle', window: 'month' }],
      },
      snapshot: PAID_SNAPSHOT,
    });
    let view = engaged;
    const { user } = setup('/admin/limits-brake', {
      'GET /api/admin/limits/brake': () => Response.json(view),
      'POST /api/admin/limits/brake/release': () => {
        view = released;
        return Response.json(released);
      },
    });
    const state = await screen.findByTestId('brake-state');
    expect(state).toHaveTextContent("by this billing cycle's overage reaching $1.50");
    await user.click(within(state).getByRole('button', { name: 'Release' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      "This billing cycle's overage (USD) will not pause it again until",
    );
    expect(dialog).toHaveTextContent('anything else still can');
    await user.click(within(dialog).getByRole('button', { name: 'Release' }));
    await waitFor(() =>
      expect(screen.getByTestId('brake-state')).toHaveTextContent(
        /Released until .*: This billing cycle's overage \(USD\) will not pause it again today; anything else still can\./,
      ),
    );
  });

  it('a release of a by-hand engagement holds nothing back', async () => {
    const { user } = setup('/admin/limits-brake', {
      'GET /api/admin/limits/brake': () =>
        Response.json(
          brake({
            state: {
              engaged: {
                since: NOW - 60_000,
                metric: null,
                share: null,
                window: 'day',
                until: Date.UTC(2026, 10, 29),
                by: 'admin',
              },
              releasedUntil: null,
            },
          }),
        ),
    });
    await user.click(await screen.findByRole('button', { name: 'Release' }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('nothing is held back');
  });

  it('explains a blind monitor, and the No data badge of the platform row opens it', async () => {
    const blind = brake({
      snapshot: { ...SNAPSHOT, noDataSince: NOW - 40 * 60_000, blindRuns: 8 },
    });
    setup('/admin', { 'GET /api/admin/limits/brake': () => Response.json(blind) });
    await waitFor(() => expect(badgeOf('limits-brake')).toHaveTextContent('No data'));
    expect(row('limits-brake')).toHaveAttribute('href', '/admin/limits-brake#no-data');
    expect(row('limits-brake')).toHaveTextContent(/No figures since/);
    cleanup();

    setup('/admin/limits-brake', { 'GET /api/admin/limits/brake': () => Response.json(blind) });
    const note = await screen.findByTestId('brake-no-data');
    expect(note).toHaveAttribute('id', 'no-data');
    expect(note).toHaveTextContent(
      /No figures from Cloudflare since .* \(8 runs\): the brake cannot engage by itself\. Check the token's Account Analytics: Read\./,
    );
    expect(note).toHaveTextContent('After 6 runs in a row without figures (30 minutes)');
  });

  it('shows the per-cycle cap and what a release holds back on the platform row', async () => {
    setup('/admin', {
      'GET /api/admin/limits/brake': () =>
        Response.json(
          brake({
            setting: {
              enabled: true,
              percent: 80,
              paid: { includedShare: true, usdPerDay: 0.05, usdPerCycle: 1.5 },
            },
            snapshot: PAID_SNAPSHOT,
          }),
        ),
      'GET /api/admin/limits': LIMITS_PLAN('paid'),
    });
    await waitFor(() =>
      expect(valueOf('limits-brake')).toBe(
        'Per cycle, at 80% · $0.05 a day cap · $1.50 a cycle cap',
      ),
    );
    cleanup();

    setup('/admin', {
      'GET /api/admin/limits/brake': () =>
        Response.json(
          brake({
            state: {
              engaged: null,
              releasedUntil: Date.UTC(2026, 10, 29),
              released: [{ metric: 'd1RowsWritten', window: 'day' }],
            },
          }),
        ),
    });
    await waitFor(() => expect(badgeOf('limits-brake')).toHaveTextContent('Released'));
    expect(row('limits-brake')).toHaveTextContent(/D1 rows written held back until/);
  });
});

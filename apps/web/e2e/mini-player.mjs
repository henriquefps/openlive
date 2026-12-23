// SPDX-License-Identifier: AGPL-3.0-only
// Local end-to-end run of the mini player (ADR 0067) with a real stream: Bruno's helper streams one
// layer into "Movie night" and Ana watches it. She leaves the room by every way there is (the
// arrow, the breadcrumb, the sidebar, a link, the browser's back), on a desktop with the sidebar
// open and folded and on a phone, and comes back by the mini player and by the sidebar. The whole
// time it is one <video>, one subscription, one room socket and one viewer slot, and frames keep
// arriving. Then X stops it and gives the slot back.
//
// It brings up its own stack with the screenshot tooling (scripts/screenshots) on
// SHOTS_API_PORT/SHOTS_WEB_PORT (default 8807/5197) and builds the helper (Go, GStreamer). Live
// media needs the dev Realtime credentials, which wrangler reads with --env-file
// (OPENLIVE_DEV_VARS or the main checkout's .dev.vars; never read here).
//
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core CHROME=/usr/bin/google-chrome-stable \
//   [SCREENSHOTS=/some/dir] node apps/web/e2e/mini-player.mjs

/* global window, document */
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.SHOTS_API_PORT ??= '8807';
process.env.SHOTS_WEB_PORT ??= '5197';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const load = (file) => import(path.join(repo, 'scripts/screenshots/src', file));
const { start, startStack, tempDir, WEB } = await load('stack.ts');
const { loadAssets } = await load('assets.ts');
const { seed, setTutorial, USERS } = await load('seed.ts');
const { buildHelper, pairHelper } = await load('helpers.ts');
const require = createRequire(path.join(repo, 'scripts/screenshots/package.json'));
const { chromium } = require(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const SCREENSHOTS = process.env.SCREENSHOTS ?? null;
/**
 * The longest wait between two frames on screen while the next page is drawn. The development build
 * takes up to about 650 ms for the room; a production build stayed under 200 ms.
 */
const MAX_GAP_MS = 1_000;

const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(condition, message) {
  if (!condition) throw new Error(`FAILED: ${message}`);
  log('ok:', message);
}

/** Keeps the page's RTCPeerConnections, to read what they received. */
function recordPeers() {
  const Native = window.RTCPeerConnection;
  window.__peers = [];
  window.RTCPeerConnection = class extends Native {
    constructor(...args) {
      super(...args);
      window.__peers.push(this);
    }
  };
}

async function person(browser, user, viewport, phone = false) {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport,
    isMobile: phone,
    hasTouch: phone,
    reducedMotion: 'reduce',
  });
  await context.addCookies([{ name: 'openlive_dev_user', value: USERS[user].id, url: WEB }]);
  await context.addInitScript(recordPeers);
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const seen = { requests: 0, releases: 0, used: [], subscribes: 0, sockets: 0 };
  page.on('websocket', (ws) => {
    if (!ws.url().includes('/ws/rooms/')) return;
    ws.on('framesent', ({ payload }) => {
      const text = String(payload);
      if (text.includes('"slot.request"')) seen.requests += 1;
      if (text.includes('"slot.release"')) seen.releases += 1;
    });
    ws.on('framereceived', ({ payload }) => {
      const text = String(payload);
      if (!text.includes('"viewers"')) return;
      const message = JSON.parse(text);
      if (message.type === 'viewers') seen.used.push(message.payload.used);
    });
  });
  page.on('request', (r) => {
    if (r.url().includes('/api/rtc/') && r.url().endsWith('/subscribe')) seen.subscribes += 1;
  });
  page.on('pageerror', (e) => log(user, 'page error', e.message));
  return { page, context, seen };
}

async function watch(p, room) {
  const { page } = p;
  await page.locator('[data-rtc="connected"]').waitFor({ timeout: 30_000 });
  await page
    .getByRole('button', { name: /^Watch / })
    .first()
    .click();
  await page.locator('[data-ttff-ms]').waitFor({ timeout: 20_000 });
  // One element for as long as the watch lasts: mark it, and time every frame it presents.
  await page.evaluate(() => {
    const video = document.querySelector('[data-screen] video');
    window.__video = video;
    window.__gap = 0;
    let last = null;
    const frame = (now) => {
      if (last !== null) window.__gap = Math.max(window.__gap, now - last);
      last = now;
      video.requestVideoFrameCallback(frame);
    };
    video.requestVideoFrameCallback(frame);
  });
  await sleep(500);
  const { requests, releases, subscribes } = p.seen;
  p.seen.start = { counts: [requests, releases, subscribes], room: room.seen.used.length };
}

const stats = (page) =>
  page.evaluate(async () => {
    let received = 0;
    let decoded = 0;
    const carrying = new Set();
    for (const pc of window.__peers) {
      if (pc.connectionState === 'closed') continue;
      (await pc.getStats()).forEach((s) => {
        if (s.type !== 'inbound-rtp' || s.kind !== 'video') return;
        received += s.framesReceived ?? 0;
        decoded += s.framesDecoded ?? 0;
        if (s.framesReceived) carrying.add(pc);
      });
    }
    const video = document.querySelector('[data-screen] video');
    return {
      at: performance.now(),
      received,
      decoded,
      gap: Math.round(window.__gap),
      same: video === window.__video,
      paused: video?.paused ?? true,
      // (Another room's page opens a session of its own; it carries no video.)
      peers: carrying.size,
    };
  });

/** Does `step`, and checks that the stream did not notice. */
async function unbroken(p, name, step) {
  const { page } = p;
  await page.evaluate(() => (window.__gap = 0));
  const before = await stats(page);
  await step();
  await sleep(1_200);
  const after = await stats(page);
  const fps = ((after.received - before.received) * 1000) / (after.at - before.at);
  check(
    after.same && !after.paused && after.gap < MAX_GAP_MS && fps > 20,
    `${name}: ${before.received} -> ${after.received} frames received (${fps.toFixed(1)} fps), ` +
      `${after.decoded - before.decoded} decoded, longest wait ${after.gap} ms, same video element`,
  );
  check(after.peers === 1, `${name}: the video comes on one connection`);
}

/**
 * Since the first frame: nothing asked for again, nothing given back, and the count the others in
 * the room see did not move. (Before it, a development build mounts twice: it may ask twice.)
 */
function oneSlot({ seen }, room, name) {
  const { requests, releases, subscribes } = seen;
  check(
    [requests, releases, subscribes].join() === seen.start.counts.join(),
    `${name}: no slot asked for or given back since the first frame, no new subscription`,
  );
  const counts = room.seen.used.slice(seen.start.room);
  check(
    room.seen.used.at(-1) === 1 && counts.every((used) => used === 1),
    `${name}: for the others in the room it was 1 viewer the whole time`,
  );
}

async function shot({ page }, name) {
  if (SCREENSHOTS) await page.screenshot({ path: path.join(SCREENSHOTS, `${name}.png`) });
}

const stack = await startStack(repo);
let browser;
try {
  if (!stack.live) throw new Error('no dev Realtime credentials: no live stream to watch');
  const seeded = await seed(stack, await loadAssets());
  for (const user of ['ana', 'bruno']) await setTutorial(user, false);
  const { bin, common } = await pairHelper(
    buildHelper(repo, tempDir('bin')),
    'bruno',
    'bruno-desktop',
  );
  const helper = start(
    bin,
    ['test-stream', ...common, '--room', seeded.rooms.movies, '--preset', '1080p30'].concat([
      '--layers',
      'q',
      '--duration',
      '3m',
    ]),
    { cwd: tmpdir(), onLine: (l) => process.env.VERBOSE && console.log('[helper]', l) },
  );
  browser = await chromium.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });

  // Carla only looks at the room: what it counts.
  const carla = await person(browser, 'carla', { width: 1280, height: 800 });
  await carla.page.goto(`${WEB}/s/friends/r/movie-night`);
  await carla.page.locator('[data-rtc="connected"]').waitFor({ timeout: 30_000 });
  const freed = async (what) => {
    for (let i = 0; i < 50 && carla.seen.used.at(-1) !== 0; i++) await sleep(100);
    check(carla.seen.used.at(-1) === 0, `${what}: the room counts 0 viewers`);
    carla.seen.used.length = 0;
  };

  // --- Desktop ---
  const ana = await person(browser, 'ana', { width: 1280, height: 800 });
  const { page } = ana;
  const mini = page.getByTestId('mini-player');
  const sidebarRoom = (name) => page.getByTestId('sidebar-room').getByRole('link', { name });
  const home = page.getByRole('heading', { name: 'Movie night', level: 1 });
  const back = async () => {
    await page.getByTestId('mini-open').click();
    await home.waitFor();
    await mini.waitFor({ state: 'detached' });
  };
  await page.goto(`${WEB}/s/friends`);
  await sidebarRoom('Movie night').click();
  await watch(ana, carla);
  await unbroken(ana, 'watching in the room', () => Promise.resolve());

  await unbroken(ana, 'the arrow', async () => {
    await page.getByRole('link', { name: 'Back to Friends' }).filter({ visible: true }).click();
    await mini.waitFor();
  });
  await shot(ana, 'mini-card');
  await unbroken(ana, 'back by the mini player', back);
  await unbroken(ana, 'the breadcrumb', async () => {
    await page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'Spaces' })
      .click();
    await mini.waitFor();
  });
  await unbroken(ana, "the browser's back, to the room", async () => {
    await page.goBack();
    await home.waitFor();
    await mini.waitFor({ state: 'detached' });
  });
  await unbroken(ana, 'another room, by the sidebar', async () => {
    await sidebarRoom('Hangout').click();
    await page.getByRole('heading', { name: 'Hangout' }).waitFor();
    await mini.waitFor();
  });
  await unbroken(ana, 'back by the sidebar', async () => {
    await sidebarRoom('Movie night').click();
    await home.waitFor();
    await mini.waitFor({ state: 'detached' });
  });
  await unbroken(ana, 'a link to Settings, with the sidebar folded there', async () => {
    await page.getByRole('link', { name: 'Settings' }).click();
    await mini.waitFor();
    await page.getByRole('button', { name: 'Toggle the sidebar' }).click();
    await page.getByTestId('shell-bottom-bars').getByTestId('mini-player').waitFor();
  });
  await shot(ana, 'mini-row');
  await unbroken(ana, 'back from the row, by the keyboard', async () => {
    await page.getByTestId('mini-open').focus();
    await page.keyboard.press('Enter');
    await home.waitFor();
  });
  await unbroken(ana, "the browser's back, out of the room", async () => {
    await page.goBack();
    await mini.waitFor();
  });
  oneSlot(ana, carla, 'desktop');

  await page.getByTestId('mini-stop').click();
  await mini.waitFor({ state: 'detached' });
  await freed('X in the mini player');
  await page.goForward();
  await home.waitFor();
  await page.getByRole('button', { name: /^Watch / }).waitFor();
  check(
    ana.seen.requests === ana.seen.start.counts[0],
    'going back to the room in the history does not watch again',
  );
  await ana.context.close();

  // --- Phone ---
  const phone = await person(browser, 'ana', { width: 360, height: 800 }, true);
  const row = phone.page.getByTestId('mini-player');
  await phone.page.goto(`${WEB}/s/friends`);
  await phone.page.getByRole('link', { name: 'Movie night' }).first().click();
  await watch(phone, carla);
  await unbroken(phone, 'phone, the arrow on the video', async () => {
    await phone.page.getByTestId('leave-room').click();
    await row.waitFor();
  });
  await shot(phone, 'mini-phone');
  await unbroken(phone, 'phone, back by a tap', async () => {
    await phone.page.getByTestId('mini-open').click();
    await row.waitFor({ state: 'detached' });
  });
  await unbroken(phone, "phone, the browser's back", async () => {
    await phone.page.goBack();
    await row.waitFor();
  });
  oneSlot(phone, carla, 'phone');
  // The stream ends while its room is not on screen.
  helper.kill('SIGINT');
  await phone.page.getByText(/Bruno stopped streaming|Bruno's helper/).waitFor({ timeout: 15_000 });
  await row.waitFor({ state: 'detached' });
  check(true, 'the stream ended: a toast says why and the row goes');
  log('PASSED');
} finally {
  await browser?.close();
  stack.cleanup();
}

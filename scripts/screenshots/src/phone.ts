// SPDX-License-Identifier: AGPL-3.0-only
// `ONLY=phone pnpm screenshots`: the room on a phone in every state, for reviewing a change to it
// (not committed). One phone (Carla's) goes from state to state in a room the others keep busy.
// What a real room would take long to reach (a full stream, a queue, a guest, a room without
// chat) comes from editing the room socket's messages on their way to the page.
//
// PHONE=<regular expression> takes only the matching states, SIZES and THEMES narrow the rest:
//   ONLY=phone PHONE='^watch' SIZES=360x640 THEMES=dark OUT=/tmp/shots pnpm screenshots

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, WebSocketRoute } from 'playwright-core';
import { type Assets, camDataUrl } from './assets.ts';
import { fakeMedia, inVoice, launch, optimize, say, speak, waitForThumbnails } from './capture.ts';
import { setTutorial, USERS, type UserKey } from './seed.ts';
import { log, sleep, WEB } from './stack.ts';

type Size = '360x800' | '800x360' | '360x640';
type Theme = 'dark' | 'light';
type Json = Record<string, unknown>;
/** Changes a message for the page; false drops it. */
type Edit = (type: string, payload: Json) => unknown;

const LONG_NAME = 'Maria Fernanda Albuquerque';
const KEYBOARD: Record<Size, number> = { '360x800': 336, '360x640': 336, '800x360': 194 };

interface Ctx {
  page: Page;
  size: Size;
  /** Opens a room, its messages edited by `edit`, optionally in voice with the camera on. */
  open(slug: string, how?: { edit?: Edit; voice?: boolean }): Promise<void>;
  /** Sends the page a message as the room would. */
  send(type: string, payload: Json): void;
  /** The live stream's id (Bruno's). */
  stream(): string;
  watch(): Promise<void>;
  /** Shows the player's controls, or waits until they hide. */
  controls(shown: boolean): Promise<void>;
  keyboard(open: boolean): Promise<void>;
  shot(): Promise<void>;
}

interface State {
  name: string;
  sizes?: Size[];
  lang?: 'pt-BR';
  /** Larger letters, as a percentage. */
  letters?: number;
  run(c: Ctx): Promise<void>;
}

const upright: Size[] = ['360x800', '360x640'];
const tall: Size[] = ['360x800'];
const sideways: Size[] = ['800x360'];

const caps = (patch: Json) => (type: string, payload: Json) => {
  if (type !== 'welcome' && type !== 'room.updated') return;
  const settings = payload['settings'] as Json;
  settings['capabilities'] = { ...(settings['capabilities'] as Json), ...patch };
};
const allow = (patch: Json) => (type: string, payload: Json) => {
  if (type !== 'welcome') return;
  const you = payload['you'] as Json;
  you['permissions'] = { ...(you['permissions'] as Json), ...patch };
};
/** The room's owner sees everything in its menu. */
const asOwner: Edit = (type, payload) => {
  if (type === 'welcome') (payload['you'] as Json)['role'] = 'owner';
};
const noStreams = (type: string, payload: Json) => {
  if (type === 'welcome') payload['streams'] = [];
  return !type.startsWith('stream.');
};
const longName = (type: string, payload: Json) => {
  if (type !== 'welcome') return;
  for (const m of payload['members'] as Json[]) {
    if (m['userId'] === USERS.bruno.id) m['displayName'] = LONG_NAME;
  }
};

const extra = (userId: string, id: string, viewers: number) => ({
  stream: {
    streamId: id,
    userId,
    source: { kind: 'window', label: 'Game window' },
    preset: 'game',
    hasAudio: true,
    paused: false,
    startedAt: Date.now(),
    viewerLimit: 6,
    viewerCount: viewers,
    thumbnailAt: 1,
  },
});
const threeStreams = (c: Ctx) => {
  c.send('stream.started', extra(USERS.ana.id, 'st_extra_ana', 1));
  c.send('stream.started', extra(USERS.felipe.id, 'st_extra_felipe', 6));
  c.send('viewers', {
    streamId: 'st_extra_felipe',
    viewerUserIds: [],
    used: 6,
    limit: 6,
    queueLength: 2,
  });
};
const viewers = (c: Ctx, used: number, queueLength: number) =>
  c.send('viewers', {
    streamId: c.stream(),
    viewerUserIds: [USERS.carla.id],
    used,
    limit: 6,
    queueLength,
  });
const press = (c: Ctx, name: string | RegExp) =>
  c.page
    .getByRole('button', { name, exact: typeof name === 'string' })
    .first()
    .click();
const menu = (c: Ctx) => c.page.getByTestId('room-menu').click();
const watching = async (c: Ctx, edit?: Edit) => {
  await c.open('movie-night', { voice: true, ...(edit ? { edit } : {}) });
  threeStreams(c);
  await c.watch();
};
const type = async (c: Ctx, text = 'This scene is great') => {
  await c.page.getByRole('combobox').fill(text);
  await c.keyboard(true);
};
const STATES: State[] = [
  // 1. Before watching.
  { name: 'idle', run: (c) => c.open('movie-night', { edit: noStreams }) },
  { name: 'live', run: (c) => c.open('movie-night') },
  { name: 'voice-live', run: (c) => c.open('movie-night', { voice: true }) },
  {
    name: 'three-streams',
    run: async (c) => {
      await c.open('movie-night');
      threeStreams(c);
    },
  },
  {
    name: 'guest',
    sizes: upright,
    run: async (c) => {
      await c.open('movie-night', {
        edit: allow({ canJoinVoice: false, canWriteChat: false, canUseCamera: false }),
      });
      await c.watch();
    },
  },
  {
    name: 'no-chat',
    run: async (c) => {
      await c.open('movie-night', { voice: true, edit: caps({ text: false }) });
      await c.watch();
    },
  },
  {
    name: 'no-voice',
    run: async (c) => {
      await c.open('movie-night', { edit: caps({ voice: false, camera: false }) });
      await c.watch();
    },
  },
  // 2. Watching.
  {
    name: 'watch',
    run: async (c) => {
      await watching(c);
      await c.controls(true);
    },
  },
  {
    name: 'watch-long-name',
    sizes: upright,
    run: async (c) => {
      await watching(c, longName);
      await c.controls(false);
    },
  },
  {
    name: 'streams',
    run: async (c) => {
      await watching(c);
      await c.controls(true);
      await c.page.getByTestId('more-streams').click();
    },
  },
  {
    name: 'stop',
    run: async (c) => {
      await watching(c);
      viewers(c, 6, 2);
      await c.controls(true);
      await c.page.getByTestId('stop-watching').click();
    },
  },
  {
    name: 'large-face',
    sizes: upright,
    run: async (c) => {
      await watching(c);
      if (c.size === '360x640') {
        await c.page.getByTestId('phone-photos').click();
        await press(c, /^Diego/);
      } else await press(c, 'Voice options for Diego');
      await c.page.getByRole('button', { name: 'Show camera large' }).click();
    },
  },
  {
    name: 'person',
    sizes: tall,
    run: async (c) => {
      await watching(c);
      await press(c, 'Voice options for Diego');
    },
  },
  {
    name: 'speaker-out-of-sight',
    sizes: tall,
    run: async (c) => {
      await c.open('movie-night', { voice: true });
      await c.watch();
      await c.page.getByTestId('phone-strip').evaluate((el) => {
        el.scrollLeft = 0;
        for (const tile of el.querySelectorAll<HTMLElement>('[data-user="u_diego"]')) {
          tile.style.order = '9';
        }
        el.dispatchEvent(new Event('scroll', { bubbles: true }));
      });
    },
  },
  // 3 and 4. Typing, and the chat beside the video.
  {
    name: 'typing',
    run: async (c) => {
      await watching(c);
      if (c.size === '800x360') {
        await c.controls(true);
        await c.page.getByTestId('chat-toggle').click();
      }
      await type(c);
    },
  },
  {
    name: 'watch-chat',
    sizes: sideways,
    run: async (c) => {
      await watching(c);
      await c.controls(true);
      await c.page.getByTestId('chat-toggle').click();
      await c.controls(false);
    },
  },
  // 5. Faces.
  { name: 'faces', run: (c) => c.open('hangout', { voice: true, edit: caps({ text: true }) }) },
  {
    name: 'faces-chat',
    sizes: upright,
    run: async (c) => {
      await c.open('movie-night', { voice: true, edit: noStreams });
      await c.page.getByTestId('chat-toggle').click();
    },
  },
  // 6. The voice row.
  {
    name: 'dock-muted',
    sizes: tall,
    run: async (c) => {
      await c.open('movie-night', { voice: true });
      await press(c, 'Turn camera off');
      await press(c, 'Mute');
    },
  },
  {
    name: 'dock-deafened',
    sizes: tall,
    run: async (c) => {
      await c.open('movie-night', { voice: true });
      await press(c, 'Deafen');
    },
  },
  {
    name: 'dock-hold',
    run: async (c) => {
      await watching(c);
      if (c.size === '800x360') await c.controls(true);
      await press(c, 'Voice options');
      await c.page.getByRole('radio', { name: 'Push to talk' }).click();
      await c.page.keyboard.press('Escape');
      if (c.size === '800x360') await c.controls(true);
      else await type(c, '');
      if (c.size === '360x800') await c.keyboard(false);
    },
  },
  {
    name: 'dock-muted-by-moderator',
    sizes: tall,
    run: async (c) => {
      await c.open('movie-night', { voice: true });
      c.send('voice.updated', {
        participant: {
          userId: USERS.carla.id,
          muted: false,
          deafened: false,
          serverMuted: true,
          camera: true,
          joinedAt: Date.now(),
        },
      });
    },
  },
  {
    name: 'dock-no-microphone',
    sizes: tall,
    lang: 'pt-BR',
    run: async (c) => {
      await c.page.addInitScript(() => {
        const media = navigator.mediaDevices;
        media.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
      });
      await c.open('movie-night', { voice: true });
    },
  },
  {
    name: 'dock-no-camera',
    sizes: tall,
    run: async (c) => {
      await c.open('movie-night', { voice: true, edit: allow({ canUseCamera: false }) });
      await c.page.getByTestId('camera-toggle').click();
    },
  },
  // 7. The sheets.
  {
    name: 'quality',
    run: async (c) => {
      await watching(c);
      await c.controls(true);
      await press(c, 'Quality and stats');
    },
  },
  {
    name: 'stats',
    run: async (c) => {
      await watching(c);
      await c.controls(true);
      await press(c, 'Quality and stats');
      await press(c, 'Stats for nerds');
      await sleep(1_500);
    },
  },
  {
    name: 'voice-options',
    run: async (c) => {
      await watching(c);
      await c.controls(true);
      await press(c, 'Voice options');
    },
  },
  {
    name: 'people',
    sizes: tall,
    run: async (c) => {
      await watching(c, longName);
      await menu(c);
      await press(c, /^People/);
    },
  },
  {
    name: 'menu',
    sizes: tall,
    run: async (c) => {
      await watching(c, asOwner);
      await menu(c);
    },
  },
  {
    name: 'message',
    sizes: tall,
    run: async (c) => {
      await watching(c);
      await c.page
        .getByTestId('chat-message')
        .filter({ hasText: 'Popcorn' })
        .dispatchEvent('contextmenu');
    },
  },
  // 8. The player's states.
  ...(['full', 'queue', 'offer'] as const).map((kind): State => ({
    name: `state-${kind}`,
    run: async (c) => {
      await watching(c);
      viewers(c, 6, kind === 'queue' ? 3 : 0);
      const streamId = c.stream();
      c.send('slot.released', { streamId, slotId: 'any', reason: 'expired' });
      if (kind === 'queue') c.send('queue.position', { streamId, position: 2, length: 3 });
      if (kind === 'offer') {
        c.send('queue.offer', { streamId, offerId: 'of_1', expiresAt: Date.now() + 26_000 });
      }
    },
  })),
  {
    name: 'state-offer-pt',
    lang: 'pt-BR',
    sizes: upright,
    run: async (c) => {
      await watching(c);
      viewers(c, 6, 0);
      c.send('queue.offer', {
        streamId: c.stream(),
        offerId: 'of_1',
        expiresAt: Date.now() + 26_000,
      });
    },
  },
  {
    name: 'state-paused',
    run: async (c) => {
      await watching(c);
      c.send('stream.updated', {
        stream: { ...streamOf(c), paused: true, pauseReason: 'streamer' },
      });
    },
  },
  {
    name: 'state-ended',
    run: async (c) => {
      await watching(c);
      c.send('stream.ended', { streamId: c.stream(), reason: 'ended_by_streamer' });
    },
  },
  {
    name: 'state-still-watching',
    run: async (c) => {
      await c.page.addInitScript(quickIdle);
      await watching(c);
      await c.page.getByTestId('still-watching').waitFor({ timeout: 10_000 });
    },
  },
  {
    name: 'state-still-watching-pt',
    lang: 'pt-BR',
    sizes: upright,
    run: async (c) => {
      await c.page.addInitScript(quickIdle);
      await watching(c);
      await c.page.getByTestId('still-watching').waitFor({ timeout: 10_000 });
    },
  },
  {
    name: 'state-still-watching-large-letters',
    sizes: tall,
    letters: 130,
    run: async (c) => {
      await c.page.addInitScript(quickIdle);
      await watching(c);
      await c.page.getByTestId('still-watching').waitFor({ timeout: 10_000 });
    },
  },
  // Portuguese in the states with the most words.
  { name: 'live-pt', lang: 'pt-BR', run: (c) => c.open('movie-night') },
  {
    name: 'watch-pt',
    lang: 'pt-BR',
    run: async (c) => {
      await watching(c);
      await c.controls(true);
    },
  },
  {
    name: 'streams-pt',
    lang: 'pt-BR',
    sizes: upright,
    run: async (c) => {
      await watching(c);
      await c.page.getByTestId('more-streams').click();
    },
  },
  {
    name: 'stop-pt',
    lang: 'pt-BR',
    sizes: tall,
    run: async (c) => {
      await watching(c);
      viewers(c, 6, 2);
      await c.controls(true);
      await c.page.getByTestId('stop-watching').click();
    },
  },
  {
    name: 'menu-pt',
    lang: 'pt-BR',
    sizes: tall,
    run: async (c) => {
      await c.open('movie-night', { edit: asOwner });
      await menu(c);
    },
  },
];

let streams: Json[] = [];
const streamOf = (c: Ctx): Json => streams.find((s) => s['streamId'] === c.stream()) ?? {};

/** The two hours without a touch before "Still watching?" become three seconds. */
function quickIdle(): void {
  const real = window.setTimeout.bind(window);
  window.setTimeout = ((run: TimerHandler, ms?: number, ...args: unknown[]) =>
    real(run, ms === 7_200_000 ? 3_000 : ms, ...args)) as typeof window.setTimeout;
}

/** An on-screen keyboard: headless Chrome has none, so the page is told of one and sees a band. */
function fakeKeyboard(): void {
  const real = window.visualViewport;
  if (!real) return;
  const events = new EventTarget();
  let taken = 0;
  real.addEventListener('resize', () => events.dispatchEvent(new Event('resize')));
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    value: {
      get height() {
        return real.height - taken;
      },
      get width() {
        return real.width;
      },
      scale: 1,
      offsetTop: 0,
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
    },
  });
  (window as unknown as { __keyboard: (height: number) => void }).__keyboard = (height) => {
    taken = height;
    document.getElementById('shots-keyboard')?.remove();
    if (height > 0) {
      const band = document.createElement('div');
      band.id = 'shots-keyboard';
      band.style.cssText = `position:fixed;inset:auto 0 0 0;height:${height}px;z-index:99;background:light-dark(#dfe0da,#1b1b17)`;
      document.body.append(band);
    }
    events.dispatchEvent(new Event('resize'));
  };
}

/**
 * What a person would notice as broken: something past the screen's edge, a control smaller than
 * 44 px, or words cut without an ellipsis.
 */
function audit(): string[] {
  const found: string[] = [];
  const label = (el: Element) =>
    `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`;
  const seen = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight) return null;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    const top = document.elementFromPoint(
      Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1),
      Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1),
    );
    return top && (el.contains(top) || top.contains(el)) ? r : null;
  };
  const scrolls = (el: Element | null): boolean =>
    el !== null &&
    (/(auto|scroll|hidden)/.test(getComputedStyle(el).overflowX) || scrolls(el.parentElement));
  if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls sideways');
  for (const el of document.querySelectorAll(
    'button, a[href]:not([href="#content"]), [role="slider"], textarea',
  )) {
    const r = seen(el);
    if (!r) continue;
    if (el.getAttribute('role') !== 'slider' && (r.width < 43.5 || r.height < 43.5)) {
      // A button may stretch over a larger parent (after:inset-0).
      const after = getComputedStyle(el, '::after');
      if (after.position !== 'absolute')
        found.push(`${label(el)} is ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    if ((r.right > innerWidth + 1 || r.left < -1) && !scrolls(el.parentElement))
      found.push(`${label(el)} leaves the screen`);
  }
  for (const el of document.querySelectorAll('body *')) {
    if (el.children.length > 0 || !el.textContent?.trim() || el.closest('.sr-only')) continue;
    const r = seen(el);
    if (!r) continue;
    const css = getComputedStyle(el);
    if (
      el.scrollWidth > el.clientWidth + 1 &&
      css.display !== 'inline' &&
      css.textOverflow !== 'ellipsis'
    )
      found.push(`${label(el)} is cut`);
    if (parseFloat(css.fontSize) < 12) found.push(`${label(el)} has ${css.fontSize} text`);
  }
  return [...new Set(found)];
}

export async function capturePhone({ out, assets }: { out: string; assets: Assets }) {
  const studio = await phoneStudio({ out, assets });
  try {
    await studio.take({
      only: process.env['PHONE'] ?? '.',
      sizes: (process.env['SIZES']?.split(',') ?? ['360x800', '360x640', '800x360']) as Size[],
      themes: (process.env['THEMES']?.split(',') ?? ['dark', 'light']) as Theme[],
    });
  } finally {
    await studio.close();
  }
}

/** The others in their room; `take` can run again and again while they stay. */
export async function phoneStudio({ out, assets }: { out: string; assets: Assets }) {
  mkdirSync(out, { recursive: true });
  const browser = await launch();
  for (const user of Object.keys(USERS) as UserKey[]) await setTutorial(user, false);
  const person = async (user: UserKey, phone = false) => {
    const context = await browser.newContext({
      viewport: phone ? { width: 360, height: 800 } : { width: 1100, height: 700 },
      deviceScaleFactor: phone ? 2 : 1,
      isMobile: phone,
      hasTouch: phone,
      colorScheme: 'dark',
      locale: 'en-US',
      reducedMotion: 'reduce',
    });
    await context.grantPermissions(['microphone', 'camera'], { origin: WEB });
    await context.addCookies([{ name: 'openlive_dev_user', value: USERS[user].id, url: WEB }]);
    await context.addInitScript(fakeMedia, await camDataUrl(assets.cam[user]));
    return context;
  };
  const others = {} as Record<Exclude<UserKey, 'carla'>, Page>;
  for (const user of ['bruno', 'diego', 'eva', 'felipe', 'ana'] as const) {
    others[user] = await (await person(user)).newPage();
    await inVoice(others[user], 'movie-night', user !== 'felipe' && user !== 'ana');
  }
  await others.felipe.getByRole('button', { name: 'Mute', exact: true }).first().click();
  await speak(others.diego, true);
  if ((await others.bruno.getByTestId('chat-message').count()) === 0) {
    await say(others.bruno, 'Starting in 5 minutes, grab your snacks');
    await say(others.eva, 'Popcorn is ready, saving the good seat');
    await say(others.diego, '@Bruno can you turn the volume up a little?');
    await say(others.felipe, 'Joining from the couch, camera off today');
    await say(others.ana, 'That opening shot looks great');
    await say(others.bruno, 'Better now?');
    await say(others.eva, 'Much better, thanks');
  }

  let moved = false;
  async function take(what: { only: string; sizes: Size[]; themes: Theme[] }) {
    const only = new RegExp(what.only);
    const { sizes, themes } = what;
    const states = STATES.filter((s) => only.test(s.name));
    const inTurn = [
      ...states.filter((s) => s.name !== 'faces'),
      ...states.filter((s) => s.name === 'faces'),
    ];
    for (const state of inTurn) {
      if (state.name === 'faces' && !moved) {
        moved = true;
        for (const user of ['bruno', 'diego', 'eva', 'felipe', 'ana'] as const) {
          await inVoice(others[user], 'hangout', user !== 'ana');
        }
        await speak(others.diego, true);
      }
      for (const size of (state.sizes ?? (['360x800', '360x640', '800x360'] as Size[])).filter(
        (s) => sizes.includes(s),
      )) {
        const context = await person('carla', true);
        try {
          await one(await context.newPage(), state, size);
        } catch (error) {
          log(`${state.name} ${size}: ${String(error).split('\n')[0]}`);
        } finally {
          await context.close();
        }
      }
    }

    async function one(page: Page, state: State, size: Size) {
      const [width, height] = size.split('x').map(Number) as [number, number];
      await page.setViewportSize({ width, height });
      page.on('pageerror', (e) => log(`${state.name}: page error`, e.message));
      await page.addInitScript(fakeKeyboard);
      await page.addInitScript((lang) => {
        localStorage.setItem('openlive.language', lang);
        // The one-time tips are for the first visit.
        localStorage.setItem(
          'openlive.tips',
          JSON.stringify({ 'voice-mic-on': true, 'voice-ios-background': true }),
        );
      }, state.lang ?? 'en');
      let socket: WebSocketRoute | null = null;
      let edit: Edit | undefined;
      const refused = /^state-(full|queue|offer)/.test(state.name);
      await page.routeWebSocket(/\/ws\/rooms\//, (ws) => {
        const server = ws.connectToServer();
        socket = ws;
        ws.onMessage((raw) => {
          const message = JSON.parse(String(raw)) as { type: string; id?: string };
          if (!refused || !message.type.startsWith('slot.')) return server.send(raw);
          // Every slot is taken.
          ws.send(
            JSON.stringify({
              type: 'error',
              id: message.id,
              payload: { code: 'viewer_limit_reached' },
            }),
          );
        });
        server.onMessage((raw) => {
          const message = JSON.parse(String(raw)) as { type: string; payload: Json };
          if (message.type === 'welcome') streams = message.payload['streams'] as Json[];
          if (edit?.(message.type, message.payload) === false) return;
          ws.send(JSON.stringify(message));
        });
      });
      // The language saved in the profile wins over the browser's.
      await page.route(
        (url) => url.pathname === '/api/me',
        async (route) => {
          const response = await route.fetch();
          const me = (await response.json()) as { user?: Json };
          if (me.user) me.user['locale'] = state.lang ?? 'en';
          await route.fulfill({ response, json: me });
        },
      );
      await page.route('**/api/streams/st_extra_*/thumbnail*', (route) =>
        route.fulfill({ path: assets.stream.game, contentType: 'image/jpeg' }),
      );
      const c: Ctx = {
        page,
        size,
        async open(slug, how = {}) {
          edit = how.edit;
          await page.goto(`${WEB}/s/friends/r/${slug}`);
          if (state.letters) {
            await page.addStyleTag({ content: `html{font-size:${state.letters}%}` });
          }
          // The notices of the streams that are made up here would cover what the shot shows.
          await page.addStyleTag({ content: '[data-sonner-toaster]{display:none}' });
          await page.locator('[data-rtc="connected"]').waitFor({ timeout: 30_000 });
          if (how.voice)
            await enter(
              page,
              state.name === 'dock-no-camera' || state.name === 'dock-no-microphone',
            );
          if (slug === 'movie-night' && edit !== noStreams) await waitForThumbnails(page, 1);
        },
        send: (type, payload) => socket?.send(JSON.stringify({ type, payload })),
        stream: () => String(streams[0]?.['streamId']),
        async watch() {
          await page.locator(`[data-stream="${c.stream()}"] button`).last().click();
          if (refused) await page.locator('[data-queue]').waitFor();
          else await page.locator('[data-ttff-ms]').waitFor({ timeout: 20_000 });
          await sleep(600);
        },
        async controls(shown) {
          const player = page.locator('[data-ttff-ms]');
          if (shown) await player.dispatchEvent('pointermove');
          else await sleep(3_200);
        },
        async keyboard(open) {
          await page.evaluate(
            (h) => (window as unknown as { __keyboard: (h: number) => void }).__keyboard(h),
            open ? KEYBOARD[size] : 0,
          );
        },
        async shot() {
          await page.evaluate(() => document.fonts.ready);
          await sleep(500);
          for (const theme of themes) {
            await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
            await page
              .locator('[data-ttff-ms]')
              .dispatchEvent('pointermove', undefined, { timeout: 50 })
              .catch(() => undefined);
            await sleep(250);
            const file = `${state.name}-${size}-${theme}.png`;
            await optimize(await page.screenshot({ caret: 'hide' }), join(out, file));
          }
          const problems = await page.evaluate(audit);
          log(`${state.name} ${size}${problems.length ? `: ${problems.join('; ')}` : ''}`);
        },
      };
      await state.run(c);
      await c.shot();
    }
  }
  return { take, close: () => browser.close() };
}

/** Joins the voice on the phone, with the camera on unless it cannot be. */
async function enter(page: Page, withoutCamera: boolean): Promise<void> {
  await page.getByTestId('join-voice').click();
  await page
    .locator('[data-testid="voice-connected-bar"], [data-testid="room-main"] [role="toolbar"]')
    .first()
    .waitFor({ timeout: 20_000 });
  await page.locator('[data-tour="voice-mute"]').first().waitFor({ timeout: 20_000 });
  const tip = page.getByTestId('voice-tip').getByRole('button');
  await tip
    .waitFor({ timeout: 1_500 })
    .then(() => tip.click())
    .catch(() => undefined);
  if (withoutCamera) return;
  await page.getByTestId('camera-toggle').first().click();
  await page
    .getByTestId('camera-on-air')
    .first()
    .waitFor({ state: 'attached', timeout: 20_000 })
    .catch(() => undefined);
  // The others' cameras arrive a moment later.
  await sleep(3_000);
}

// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '../src/i18n/index.ts';
import { anonymous, fakeApi, health, renderApp, signedIn } from './app-helpers.tsx';

afterEach(async () => {
  vi.unstubAllGlobals();
  await i18n.changeLanguage('en');
});

// As in index.html.
document.head.append(
  Object.assign(document.createElement('link'), { rel: 'icon', href: '/icon.svg' }),
);

describe('HomePage', () => {
  it('shows the pt-BR text and the server version when the language is pt-BR', async () => {
    await i18n.changeLanguage('pt-BR');
    fakeApi({ 'GET /api/health': health, 'GET /api/me': anonymous });
    renderApp('/');
    expect(
      await screen.findByText('Compartilhe sua tela em salas privadas com seus amigos.'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Versão do servidor 0.1.0 (c820e1f)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continuar com o Discord' })).toHaveAttribute(
      'href',
      '/api/auth/discord/start',
    );
  });

  it('says which server this is: its name and icon with the address, for a signed-out person', async () => {
    const instance = (name: string, icon: string) => () =>
      Response.json({ name, iconUrl: `https://live.example.com${icon}` });
    const routes = { 'GET /api/health': health, 'GET /api/me': anonymous };
    fakeApi({
      ...routes,
      'GET /.well-known/openlive.json': instance('Book club', '/api/instance/icon/v1'),
    });
    renderApp('/');
    const header = await screen.findByTestId('instance');
    expect(header).toHaveTextContent('Book club');
    expect(header).toHaveTextContent(window.location.host);
    expect(header.querySelector('img')).toHaveAttribute('src', '/api/instance/icon/v1');
    // The top bar stays Openlive's: the page itself says it, with the address.
    expect(screen.getByRole('link', { name: 'Openlive home' })).toHaveTextContent('Openlive');
    cleanup();
    localStorage.clear();

    // The defaults (the host and the Openlive logo): the page as it always was.
    const plain = fakeApi({
      ...routes,
      'GET /.well-known/openlive.json': instance('live.example.com', '/icon-512.png'),
    });
    renderApp('/');
    await waitFor(() => expect(plain.some((c) => c.path.includes('openlive.json'))).toBe(true));
    await screen.findByRole('link', { name: 'Continue with Discord' });
    expect(screen.queryByTestId('instance')).not.toBeInTheDocument();
  });

  it('shows a translated error when the API fails', async () => {
    fakeApi({
      'GET /api/health': () =>
        Response.json({ code: 'rate_limited', retryAfterMs: 3000 }, { status: 429 }),
      'GET /api/me': anonymous,
    });
    renderApp('/');
    expect(await screen.findByText('Too many requests. Try again in 3 sec.')).toBeInTheDocument();
  });

  it('sends a magic link and shows "check your inbox"', async () => {
    const calls = fakeApi({
      'GET /api/health': health,
      'GET /api/me': anonymous,
      'POST /api/auth/email/start': () => Response.json({ sent: true }, { status: 202 }),
    });
    renderApp('/');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('E-mail'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Send sign-in link' }));
    expect(await screen.findByText('Check your inbox')).toBeInTheDocument();
    expect(screen.getByText(/We sent a sign-in link to ana@example.com/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      email: 'ana@example.com',
      locale: 'en',
    });
    await user.click(screen.getByRole('button', { name: 'Use another e-mail' }));
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument();
  });

  it('translates an e-mail error code', async () => {
    fakeApi({
      'GET /api/health': health,
      'GET /api/me': anonymous,
      'POST /api/auth/email/start': () =>
        Response.json({ code: 'rate_limited', retryAfterMs: 60_000 }, { status: 429 }),
    });
    renderApp('/');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('E-mail'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Send sign-in link' }));
    expect(await screen.findByText('Too many requests. Try again in 1 min.')).toBeInTheDocument();
  });

  it('shows the login error the API redirected with', async () => {
    fakeApi({ 'GET /api/health': health, 'GET /api/me': anonymous });
    renderApp('/?authError=magic_link_invalid');
    expect(
      await screen.findByText(
        'This sign-in link has expired or was already used. Request a new one.',
      ),
    ).toBeInTheDocument();
  });

  it('offers to link a Discord account by e-mail', async () => {
    const calls = fakeApi({
      'GET /api/health': health,
      'GET /api/me': anonymous,
      'POST /api/auth/email/start': () => Response.json({ sent: true }, { status: 202 }),
    });
    renderApp('/?auth=link_offer');
    const user = userEvent.setup();
    expect(await screen.findByText('You already have an account')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send the link' }));
    expect(await screen.findByText('Check your inbox')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ link: true, locale: 'en' });
  });

  it('greets a signed-in user instead of the sign-in buttons', async () => {
    fakeApi({ 'GET /api/health': health, 'GET /api/me': signedIn() });
    renderApp('/');
    expect(await screen.findByText('Signed in as Ana.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Continue with Discord' })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Account menu for Ana' })).toBeInTheDocument(),
    );
  });

  it('shows the name and icon in the top bar and the tab to a signed-in person, and at once on the next visit', async () => {
    const tab = () => [
      document.title,
      ...[...document.querySelectorAll('link[rel="icon"]')].map((l) => l.getAttribute('href')),
    ];
    const routes = { 'GET /api/health': health, 'GET /api/me': signedIn() };
    const identity = (name: string, icon: string) => ({
      'GET /.well-known/openlive.json': () =>
        Response.json({ name, iconUrl: `https://live.example.com${icon}` }),
    });
    fakeApi({ ...routes, ...identity('Movie club', '/api/instance/icon/v1') });
    renderApp('/');
    const home = await screen.findByRole('link', { name: 'Movie club home' });
    expect(home.querySelector('img')).toHaveAttribute('src', '/api/instance/icon/v1');
    expect(tab()).toEqual(['Movie club', '/api/instance/icon/v1']);
    cleanup();

    const again = fakeApi(routes);
    renderApp('/');
    expect(await screen.findByRole('link', { name: 'Movie club home' })).toBeInTheDocument();
    expect(again.some((c) => c.path.includes('openlive.json'))).toBe(false);
    cleanup();
    localStorage.clear();

    // Back to the defaults.
    fakeApi({ ...routes, ...identity('live.example.com', '/icon-512.png') });
    renderApp('/');
    await waitFor(() => expect(tab()).toEqual(['Openlive', '/icon.svg']));
    expect(screen.getByRole('link', { name: 'Openlive home' }).querySelector('img')).toBeNull();
  });

  it('says the server is invite-only, and that no e-mail may come without an invite', async () => {
    fakeApi({
      'GET /api/health': health,
      'GET /api/me': anonymous,
      'GET /api/auth/policy': () => Response.json({ signup: 'invite_only' }),
      'POST /api/auth/email/start': () => Response.json({ sent: true }, { status: 202 }),
    });
    renderApp('/');
    expect(
      await screen.findByText(/This server is invite-only: to create an account, ask for an/),
    ).toBeInTheDocument();
    expect(screen.queryByText('No account yet? Signing in creates one.')).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('E-mail'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Send sign-in link' }));
    expect(
      await screen.findByText(/new addresses get a link only when they come from an invite/),
    ).toBeInTheDocument();
  });

  it('carries the invite of the page that sent the visitor here into both logins', async () => {
    const token = 'a'.repeat(43);
    const calls = fakeApi({
      'GET /api/health': health,
      'GET /api/me': anonymous,
      'GET /api/auth/policy': () => Response.json({ signup: 'invite_only' }),
      'POST /api/auth/email/start': () => Response.json({ sent: true }, { status: 202 }),
    });
    renderApp(`/?returnTo=${encodeURIComponent(`/invite/${token}`)}`);
    expect(await screen.findByText(/Sign in to accept your invite/)).toBeInTheDocument();
    expect(screen.queryByText(/ask for an invite link/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue with Discord' })).toHaveAttribute(
      'href',
      `/api/auth/discord/start?returnTo=%2Finvite%2F${token}&invite=${token}`,
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('E-mail'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Send sign-in link' }));
    await screen.findByText('Check your inbox');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      email: 'ana@example.com',
      locale: 'en',
      returnTo: `/invite/${token}`,
      invite: token,
    });
  });

  it('carries the quick room code of /join/:code', async () => {
    fakeApi({
      'GET /api/health': health,
      'GET /api/me': anonymous,
      'GET /api/auth/policy': () => Response.json({ signup: 'invite_only' }),
    });
    renderApp(`/?returnTo=${encodeURIComponent('/join/OL-1234-5678')}`);
    expect(await screen.findByText(/Sign in to join the room/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue with Discord' })).toHaveAttribute(
      'href',
      '/api/auth/discord/start?returnTo=%2Fjoin%2FOL-1234-5678&code=OL-1234-5678',
    );
  });

  it('carries the invite of the mobile app authorization into both logins', async () => {
    const token = 'b'.repeat(43);
    const returnTo = `/app/authorize?client=openlive-mobile&state=s&invite=${token}`;
    fakeApi({
      'GET /api/health': health,
      'GET /api/me': anonymous,
      'GET /api/auth/policy': () => Response.json({ signup: 'invite_only' }),
    });
    renderApp(`/?returnTo=${encodeURIComponent(returnTo)}`);
    expect(await screen.findByText(/Sign in to accept your invite/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue with Discord' })).toHaveAttribute(
      'href',
      `/api/auth/discord/start?${new URLSearchParams({ returnTo, invite: token })}`,
    );
  });

  it('ignores a malformed invite on the app authorization', async () => {
    const returnTo = '/app/authorize?client=openlive-mobile&state=s&invite=nope';
    fakeApi({
      'GET /api/health': health,
      'GET /api/me': anonymous,
      'GET /api/auth/policy': () => Response.json({ signup: 'invite_only' }),
    });
    renderApp(`/?returnTo=${encodeURIComponent(returnTo)}`);
    expect(await screen.findByRole('link', { name: 'Continue with Discord' })).toHaveAttribute(
      'href',
      `/api/auth/discord/start?${new URLSearchParams({ returnTo })}`,
    );
  });

  it('translates signup_invite_required from the login redirect', async () => {
    fakeApi({ 'GET /api/health': health, 'GET /api/me': anonymous });
    renderApp('/?authError=signup_invite_required');
    expect(
      await screen.findByText(/open the invite link or room link you were sent/),
    ).toBeInTheDocument();
  });
});

describe('e-mail login with Turnstile', () => {
  /** A stand-in for Cloudflare's script, already loaded: records each widget it renders. */
  function fakeTurnstile() {
    const widgets: { options: Record<string, unknown>; removed: boolean }[] = [];
    vi.stubGlobal('turnstile', {
      render: (_el: HTMLElement, options: Record<string, unknown>) => {
        widgets.push({ options, removed: false });
        return String(widgets.length - 1);
      },
      remove: (id: string) => {
        const widget = widgets[Number(id)];
        if (widget) widget.removed = true;
      },
    });
    const solve = (token: string) =>
      act(() => (widgets.at(-1)?.options['callback'] as (t: string) => void)(token));
    return { widgets, solve };
  }

  it('renders no challenge when the instance has no site key', async () => {
    const { widgets } = fakeTurnstile();
    fakeApi({
      'GET /api/health': health,
      'GET /api/me': anonymous,
      'GET /api/auth/policy': () => Response.json({ signup: 'open' }),
    });
    renderApp('/');
    expect(await screen.findByRole('button', { name: 'Send sign-in link' })).toBeEnabled();
    expect(widgets).toHaveLength(0);
  });

  it('waits for the challenge, sends its token, and renders a fresh one after an error', async () => {
    const { widgets, solve } = fakeTurnstile();
    let answer = () => Response.json({ code: 'captcha_failed' }, { status: 400 });
    const calls = fakeApi({
      'GET /api/health': health,
      'GET /api/me': anonymous,
      'GET /api/auth/policy': () => Response.json({ signup: 'open', turnstileSiteKey: 'site-key' }),
      'POST /api/auth/email/start': () => answer(),
    });
    renderApp('/');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('E-mail'), 'ana@example.com');
    await waitFor(() => expect(widgets).toHaveLength(1));
    expect(widgets[0]?.options).toMatchObject({
      sitekey: 'site-key',
      language: 'en',
      theme: 'auto',
    });
    const submit = screen.getByRole('button', { name: 'Send sign-in link' });
    expect(submit).toBeDisabled();

    await solve('token-1');
    expect(submit).toBeEnabled();
    await user.click(submit);
    expect(
      await screen.findByText('The anti-bot check failed. Solve it again and resend.'),
    ).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({
      email: 'ana@example.com',
      turnstileToken: 'token-1',
    });
    // The used token is gone and a new challenge replaced the old one.
    await waitFor(() => expect(widgets).toHaveLength(2));
    expect(widgets[0]?.removed).toBe(true);
    expect(screen.getByRole('button', { name: 'Send sign-in link' })).toBeDisabled();

    answer = () => Response.json({ sent: true }, { status: 202 });
    await solve('token-2');
    await user.click(screen.getByRole('button', { name: 'Send sign-in link' }));
    expect(await screen.findByText('Check your inbox')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST').at(-1)?.body).toMatchObject({
      turnstileToken: 'token-2',
    });
    // "Use another e-mail" starts with a new challenge too.
    await user.click(screen.getByRole('button', { name: 'Use another e-mail' }));
    await waitFor(() => expect(widgets).toHaveLength(3));
    expect(screen.getByRole('button', { name: 'Send sign-in link' })).toBeDisabled();
  });
});

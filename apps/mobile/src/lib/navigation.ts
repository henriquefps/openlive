// SPDX-License-Identifier: AGPL-3.0-only

// The app's screens as a stack of routes: the instance list at the bottom, an instance above it,
// then its space, then a room. Pure, so the rules (what back does, what a lost session does) are
// tested without a device.

import type { SpaceSection } from './space-view.ts';

/** One screen per subject, opened from the settings' list. */
export type SettingsPage =
  | 'profile'
  | 'sessions'
  | 'language'
  | 'appearance'
  | 'voice'
  | 'player'
  | 'notifications'
  | 'devices'
  | 'about';

export type Route =
  | { name: 'home' }
  | { name: 'add'; origin?: string; invite?: string }
  | { name: 'scan' }
  | { name: 'voice-debug' }
  | { name: 'kit-gallery' }
  /**
   * The settings of the app, with the account on `origin` when opened from a server. `page`: the
   * screen open over the list.
   */
  | { name: 'settings'; origin?: string; page?: SettingsPage }
  | { name: 'instance'; origin: string; invite?: string; expired?: true }
  | {
      name: 'space';
      origin: string;
      spaceId: string;
      spaceName: string;
      /** The section on screen (absent: Rooms), kept when a room is opened and closed. */
      section?: SpaceSection;
    }
  | { name: 'room'; origin: string; spaceId: string; roomId: string; roomName: string };

export type Stack = readonly Route[];

export const HOME: Route = { name: 'home' };
export const INITIAL_STACK: Stack = [HOME];

export function instanceRoute(origin: string, invite?: string): Route {
  return invite ? { name: 'instance', origin, invite } : { name: 'instance', origin };
}

export function addRoute(origin: string, invite?: string): Route {
  return invite ? { name: 'add', origin, invite } : { name: 'add', origin };
}

export function spaceRoute(origin: string, spaceId: string, spaceName: string): Route {
  return { name: 'space', origin, spaceId, spaceName };
}

/** The top space screen shows `section` (Rooms, the space itself, is the absence of one). */
export function withSection(stack: Stack, section: SpaceSection): Stack {
  const route = top(stack);
  if (route.name !== 'space') return stack;
  const next: Route =
    section === 'rooms'
      ? { name: 'space', origin: route.origin, spaceId: route.spaceId, spaceName: route.spaceName }
      : { ...route, section };
  return [...stack.slice(0, -1), next];
}

export function roomRoute(
  origin: string,
  spaceId: string,
  roomId: string,
  roomName: string,
): Extract<Route, { name: 'room' }> {
  return { name: 'room', origin, spaceId, roomId, roomName };
}

export function settingsRoute(origin?: string): Route {
  return origin ? { name: 'settings', origin } : { name: 'settings' };
}

/** The top settings screen opens one of its pages. */
export function withSettingsPage(stack: Stack, page: SettingsPage): Stack {
  const route = top(stack);
  return route.name === 'settings' ? [...stack.slice(0, -1), { ...route, page }] : stack;
}

export const top = (stack: Stack): Route => stack[stack.length - 1] ?? HOME;

export const push = (stack: Stack, route: Route): Stack => [...stack, route];

/** One screen down; the bottom one stays. */
export const pop = (stack: Stack): Stack => (stack.length > 1 ? stack.slice(0, -1) : stack);

/**
 * The back arrow and Android's back: from a section of a space to the space, from a page of the
 * settings to their list, else one screen down.
 */
export function back(stack: Stack): Stack {
  const route = top(stack);
  if (route.name === 'space' && route.section) return withSection(stack, 'rooms');
  if (route.name === 'settings' && route.page) {
    return [...stack.slice(0, -1), settingsRoute(route.origin)];
  }
  return pop(stack);
}

/** The home screen with `route` above it (a deep link, an instance picked from the list). */
export const reset = (route: Route): Stack => [HOME, route];

/** A tapped notification: its room over its server, or as it is when already on screen. */
export function openRoom(stack: Stack, room: Extract<Route, { name: 'room' }>): Stack {
  const now = top(stack);
  if (now.name === 'room' && now.origin === room.origin && now.roomId === room.roomId) return stack;
  return [HOME, instanceRoute(room.origin), room];
}

/** The origin a route belongs to, when it belongs to one. */
export function originOf(route: Route): string | undefined {
  return 'origin' in route ? route.origin : undefined;
}

/**
 * The session on `origin` ended (a 401, a sign-out): the spaces, rooms and settings of that
 * instance cannot stay open, so the stack goes back to its instance screen, which asks to sign in again.
 * A stack with none of its screens open is returned as it is.
 */
export function sessionLost(stack: Stack, origin: string): Stack {
  const at = stack.findIndex(
    (r) =>
      (r.name === 'space' || r.name === 'room' || r.name === 'settings') && r.origin === origin,
  );
  if (at === -1) return stack;
  const kept = stack.slice(0, at);
  const last = kept[kept.length - 1];
  const lost: Route = { name: 'instance', origin, expired: true };
  return last?.name === 'instance' && last.origin === origin
    ? [...kept.slice(0, -1), lost]
    : [...kept, lost];
}

/** The instance was removed from the phone: everything that belonged to it goes. */
export function instanceRemoved(stack: Stack, origin: string): Stack {
  const kept = stack.filter((r) => originOf(r) !== origin);
  return kept.length > 0 ? kept : INITIAL_STACK;
}

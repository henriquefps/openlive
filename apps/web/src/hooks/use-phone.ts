// SPDX-License-Identifier: AGPL-3.0-only
import { useSyncExternalStore } from 'react';

// Whether the room uses its phone layout, and the space it has there. A phone turned sideways is
// about 800 px wide, so width alone would call it a tablet: a short touch screen counts too.

const PHONE = '(max-width: 767px), (max-height: 500px) and (pointer: coarse)';
const SIDEWAYS = '(min-width: 560px) and (max-height: 500px) and (pointer: coarse)';

export interface PhoneScreen {
  phone: boolean;
  /** Sideways, or the page is in fullscreen: the video fills the screen, the chat goes beside it. */
  wide: boolean;
}

const NOT_A_PHONE: PhoneScreen = { phone: false, wide: false };
let screenNow = NOT_A_PHONE;

function readScreen(): PhoneScreen {
  const phone = window.matchMedia(PHONE).matches;
  const wide =
    phone &&
    (window.matchMedia(SIDEWAYS).matches ||
      // Not `=== documentElement` alone: jsdom has no fullscreenElement at all.
      (document.fullscreenElement ?? null) === document.documentElement);
  if (screenNow.phone !== phone || screenNow.wide !== wide) screenNow = { phone, wide };
  return screenNow;
}

function subscribeScreen(onChange: () => void): () => void {
  const queries = [PHONE, SIDEWAYS].map((q) => window.matchMedia(q));
  for (const mql of queries) mql.addEventListener('change', onChange);
  document.addEventListener('fullscreenchange', onChange);
  return () => {
    for (const mql of queries) mql.removeEventListener('change', onChange);
    document.removeEventListener('fullscreenchange', onChange);
  };
}

export function usePhoneScreen(): PhoneScreen {
  return useSyncExternalStore(subscribeScreen, readScreen, () => NOT_A_PHONE);
}

export interface Keyboard {
  /** What is visible above the on-screen keyboard, in CSS pixels. */
  height: number;
  /** How far the browser scrolled the page up to show the field (iPhone). */
  top: number;
}

/** A smaller change is the browser's address bar, not a keyboard. */
const KEYBOARD_MIN = 120;

/**
 * The keyboard from three heights: what is visible now, the tallest seen at this width and the
 * page's. iPhone and Chrome only shrink the visual viewport; Firefox for Android shrinks the page.
 */
export function keyboardOf(visible: number, tallest: number, page: number): boolean {
  return Math.max(tallest, page) - visible > KEYBOARD_MIN;
}

let keyboardNow: Keyboard | null = null;
let seen = { width: 0, tallest: 0 };

function readKeyboard(): Keyboard | null {
  const viewport = window.visualViewport;
  if (!viewport) return null;
  // Pinch zoom shrinks the visual viewport too.
  const visible = Math.round(viewport.height * viewport.scale);
  if (seen.width !== window.innerWidth) seen = { width: window.innerWidth, tallest: 0 };
  seen.tallest = Math.max(seen.tallest, visible);
  const typing = document.activeElement?.matches('input, textarea') === true;
  if (!typing || !keyboardOf(visible, seen.tallest, window.innerHeight)) keyboardNow = null;
  else {
    const top = Math.round(viewport.offsetTop);
    if (keyboardNow?.height !== visible || keyboardNow.top !== top) {
      keyboardNow = { height: visible, top };
    }
  }
  return keyboardNow;
}

function subscribeKeyboard(onChange: () => void): () => void {
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', onChange);
  viewport?.addEventListener('scroll', onChange);
  document.addEventListener('focusin', onChange);
  document.addEventListener('focusout', onChange);
  return () => {
    viewport?.removeEventListener('resize', onChange);
    viewport?.removeEventListener('scroll', onChange);
    document.removeEventListener('focusin', onChange);
    document.removeEventListener('focusout', onChange);
  };
}

/** The on-screen keyboard while someone types with it, else null. */
export function useKeyboard(): Keyboard | null {
  return useSyncExternalStore(subscribeKeyboard, readKeyboard, () => null);
}

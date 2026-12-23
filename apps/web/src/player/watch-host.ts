// SPDX-License-Identifier: AGPL-3.0-only
import { createContext, use, useSyncExternalStore } from 'react';
import type { WatchActions } from '../room/socket-api.ts';
import type { RoomWatchView } from '../routes/room/RoomStreams.tsx';
import { type AppRoomSession, useVoiceSessionsState } from '../voice/use-voice-session.ts';
import type { MediaFactory } from './media.ts';

// The stream this tab watches, at most one: the shell's, not a page's (ADR 0067), as the voice is
// (voice/session.ts). The player is drawn once, into `node`, and that element moves: into the
// room's stage while its page is on screen, else into the mini player. The <video> and everything
// behind it (the slot, the pull, the brakes) stay the same, so nothing reconnects.

export interface WatchTarget {
  session: AppRoomSession;
  streamId: string;
  /** From the room's page that opened it, for as long as the watch lasts. */
  actions: WatchActions;
  factory: MediaFactory | null;
}

/** A row docked at the bottom, or a card in the sidebar. */
export type MiniLook = 'row' | 'card';

export interface WatchState {
  target: WatchTarget | null;
  /** What the room's page puts around the player; null while no page shows it. */
  room: RoomWatchView | null;
  look: MiniLook;
}

export class WatchHost {
  readonly node = document.createElement('div');
  private state: WatchState = { target: null, room: null, look: 'row' };
  private stage: HTMLElement | null = null;
  private readonly minis: { element: HTMLElement; look: MiniLook }[] = [];
  private parking: HTMLElement | null = null;
  private stopped: string | null = null;
  private readonly listeners = new Set<() => void>();

  constructor() {
    this.node.className = 'contents';
  }

  getState = (): WatchState => this.state;
  getTarget = (): WatchTarget | null => this.state.target;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Watches a stream; the one watched before stops. The same one again changes nothing. */
  open(target: WatchTarget): void {
    const now = this.state.target;
    if (now?.session === target.session && now.streamId === target.streamId) return;
    this.stopped = null;
    this.set({ target });
  }

  /** The only way a watch ends: X, "Still watching?" without an answer, or the stream's end. */
  stop(): void {
    const { target } = this.state;
    if (!target) return;
    this.stopped = target.streamId;
    this.set({ target: null });
  }

  /** Stopped since: a page in the history that still names it must not start it again. */
  isStopped = (streamId: string): boolean => this.stopped === streamId;
  /** The viewer chose a stream. */
  choose(): void {
    this.stopped = null;
  }

  /** The room's stage; while there is one the player is there. */
  setStage(element: HTMLElement | null): void {
    this.stage = element;
    this.settle();
    if (!element) this.set({ room: null });
  }

  show(room: RoomWatchView): void {
    this.set({ room });
  }

  addMini(element: HTMLElement, look: MiniLook): () => void {
    const mini = { element, look };
    this.minis.push(mini);
    this.settle();
    return () => {
      this.minis.splice(this.minis.indexOf(mini), 1);
      this.settle();
    };
  }

  /** Where the player waits, hidden, between two places. */
  setParking(element: HTMLElement | null): void {
    this.parking = element;
    this.settle();
  }

  private settle(): void {
    const mini = this.minis.at(-1);
    const place = this.stage ?? mini?.element ?? this.parking;
    // Moved in one step: a <video> taken out of the page and not put back at once would pause.
    if (place && this.node.parentElement !== place) place.append(this.node);
    if (mini && mini.look !== this.state.look) this.set({ look: mini.look });
  }

  private set(patch: Partial<WatchState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of [...this.listeners]) listener();
  }
}

export const WatchHostContext = createContext<WatchHost | null>(null);

export function useWatchHost(): WatchHost {
  const host = use(WatchHostContext);
  if (!host) throw new Error('useWatchHost must be used inside the app shell');
  return host;
}

const never = () => () => undefined;
const nothing = () => null;

/** The stream being watched, wherever it shows; null outside the shell. */
export function useWatchTarget(): WatchTarget | null {
  const host = use(WatchHostContext);
  return useSyncExternalStore(host?.subscribe ?? never, host?.getTarget ?? nothing);
}

/**
 * The stream in the mini player: watched while no page shows its room. `withVoice`: this tab is in
 * voice in that same room, so the two read as one.
 */
export function useAwayWatch(): { target: WatchTarget; withVoice: boolean } | null {
  const target = useWatchTarget();
  const { active, viewing } = useVoiceSessionsState();
  if (!target || viewing.includes(target.session.roomId)) return null;
  return { target, withVoice: active === target.session };
}

// SPDX-License-Identifier: AGPL-3.0-only

// setTimeout and setInterval that go on while the app is not in front. React Native stops its
// timers there (they run on the display's frame callback), and with them everything that waits on
// one: the viewer slot's renewal and brakes, the sockets' pings and reconnection, and every fetch,
// whose answer arrives through a setTimeout. While something needs time to pass (`hold`: a stream
// being watched, a voice call) a native alarm runs the same callbacks. In front, or with nothing
// held, these are React Native's own timers.

/** The native alarm: one at a time, negative cancels. */
export interface Alarm {
  wakeIn(ms: number): void;
}

export interface Timers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
}

/** A platform tick this much before its time is a leftover, not jitter. */
const EARLY_MS = 50;

interface Entry {
  due: number;
  /** An interval's period; null for a timeout. */
  every: number | null;
  run: () => void;
}

export class BackgroundClock {
  private readonly entries = new Map<unknown, Entry>();
  private readonly holders = new Set<string>();
  private away = false;

  constructor(
    private readonly base: Timers,
    private readonly alarm: Alarm,
    private readonly now: () => number = Date.now,
    private readonly onError: (error: unknown) => void = (error) => console.error(error),
  ) {}

  private get running(): boolean {
    return this.away && this.holders.size > 0;
  }

  /** The app left the front (true) or came back. */
  setAway(away: boolean): void {
    if (away === this.away) return;
    this.away = away;
    this.arm();
  }

  /** Timers go on in the background while anyone holds. */
  hold(who: string, on: boolean): void {
    if (on === this.holders.has(who)) return;
    if (on) this.holders.add(who);
    else this.holders.delete(who);
    this.arm();
  }

  setTimeout = (callback: (...args: unknown[]) => void, ms = 0, ...args: unknown[]): unknown => {
    const id = this.base.setTimeout(() => {
      this.entries.delete(id);
      callback(...args);
    }, ms);
    this.add(id, { due: this.now() + ms, every: null, run: () => callback(...args) });
    return id;
  };

  clearTimeout = (id: unknown): void => {
    this.entries.delete(id);
    this.base.clearTimeout(id);
  };

  setInterval = (callback: (...args: unknown[]) => void, ms = 0, ...args: unknown[]): unknown => {
    const entry: Entry = { due: this.now() + ms, every: ms, run: () => callback(...args) };
    const id = this.base.setInterval(() => {
      // Just run by the alarm: the platform's own tick for it comes as the app returns.
      if (this.now() < entry.due - EARLY_MS) return;
      entry.due = this.now() + ms;
      callback(...args);
    }, ms);
    this.add(id, entry);
    return id;
  };

  clearInterval = (id: unknown): void => {
    this.entries.delete(id);
    this.base.clearInterval(id);
  };

  /** The alarm rang. */
  wake = (): void => {
    if (!this.running) return;
    const now = this.now();
    for (const [id, entry] of [...this.entries]) {
      // One of the callbacks before it may have cleared this one.
      if (entry.due > now || !this.entries.has(id)) continue;
      if (entry.every === null) this.clearTimeout(id);
      else entry.due = now + entry.every;
      try {
        entry.run();
      } catch (error) {
        this.onError(error);
      }
    }
    this.arm();
  };

  private add(id: unknown, entry: Entry): void {
    this.entries.set(id, entry);
    this.arm();
  }

  private arm(): void {
    if (!this.running) {
      if (this.armed) this.alarm.wakeIn(-1);
      this.armed = false;
      return;
    }
    let due = Infinity;
    for (const entry of this.entries.values()) due = Math.min(due, entry.due);
    if (due === Infinity) return;
    this.armed = true;
    this.alarm.wakeIn(Math.max(0, due - this.now()));
  }

  private armed = false;
}

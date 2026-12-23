// SPDX-License-Identifier: AGPL-3.0-only
import {
  type ApiClient,
  type FirebaseSettings,
  pushInfo,
  registerPush,
  unregisterPush,
  without,
} from '@openlive/client';

// Push notifications from each server's own Firebase project (ADR 0063): what this phone wants
// from each server, and its registration there. Pure: the native module and the permission come
// in, so the rules are tested without a device. The state is one JSON that the native side reads
// when a message arrives with the app closed (modules/openlive-push, PushFile.kt).

export interface PushChoice {
  /** The one switch for the whole server. */
  on: boolean;
  mentions: boolean;
  streams: boolean;
}

export const DEFAULT_CHOICE: PushChoice = { on: true, mentions: true, streams: true };

interface Device {
  id: string;
  key: string;
  token: string;
  /** Read by PushService.kt too: only this project's messages count for the server. */
  senderId: string;
  project: FirebaseSettings;
  mentions: boolean;
  streams: boolean;
}

/** How the server's notifications present it. */
export interface PushLook {
  name: string;
  /** Its admin's own icon; absent for the Openlive logo. */
  iconUrl?: string | undefined;
}

interface ServerEntry extends PushLook {
  choice: PushChoice;
  device?: Device;
}

interface PushState {
  /** The words of the notifications, in the app's language. */
  texts: Record<string, string>;
  servers: Record<string, ServerEntry>;
  /** The permission was asked for once; from then on only a switch asks. */
  asked?: true;
}

/**
 * `none`: the server sends no notifications; `unavailable`: no Google Play services here;
 * `blocked`: Android does not let the app notify; `error`: it could not register now.
 */
export type PushStatus = 'checking' | 'on' | 'off' | 'none' | 'unavailable' | 'blocked' | 'error';

export interface PushView {
  status: PushStatus;
  choice: PushChoice;
}

export interface NativePush {
  available(): boolean;
  token(project: FirebaseSettings): Promise<string>;
  deleteToken(project: FirebaseSettings): Promise<void>;
  load(): string | null;
  save(json: string): void;
  clearRoom(origin: string, roomId: string): void;
}

export interface PushHost {
  native: NativePush | null;
  /** Whether the app may notify; with `ask`, after asking the person if it still can. */
  permitted(ask: boolean): Promise<boolean>;
  newKey(): string;
}

const CHECKING: PushView = { status: 'checking', choice: DEFAULT_CHOICE };

export class PushRegistry {
  private state: PushState;
  private readonly views = new Map<string, PushView>();
  private readonly listeners = new Set<() => void>();
  /** One thing at a time per phone: a switch flipped twice registers in order. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly host: PushHost) {
    this.state = read(host.native?.load() ?? null);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  view(origin: string): PushView {
    return this.views.get(origin) ?? CHECKING;
  }

  setTexts(texts: Record<string, string>): void {
    this.state = { ...this.state, texts };
    this.save();
  }

  /** Brings the server and Google in line with what this phone wants. Runs at every start. */
  sync(origin: string, look: PushLook, api: ApiClient): Promise<void> {
    return this.enqueue(() => this.run(origin, look, api, !this.state.asked));
  }

  /** A switch in the settings. */
  choose(
    origin: string,
    look: PushLook,
    api: ApiClient,
    patch: Partial<PushChoice>,
  ): Promise<void> {
    const choice = { ...this.choice(origin), ...patch };
    this.put(origin, { ...this.state.servers[origin], ...look, choice });
    // The switch moves at once; the status follows when the server has answered.
    this.show(origin, this.view(origin).status);
    return this.enqueue(() => this.run(origin, look, api, patch.on === true));
  }

  /** Signed out of the server (`removed`: it left the phone, and its choices go too). */
  forget(origin: string, removed = false): Promise<void> {
    return this.enqueue(async () => {
      await this.dropDevice(origin);
      if (removed) {
        this.state = { ...this.state, servers: without(this.state.servers, origin) };
        this.save();
      }
      this.views.delete(origin);
      this.emit();
    });
  }

  /** The room is on screen: what its notifications said has been seen. */
  roomSeen(origin: string, roomId: string): void {
    this.host.native?.clearRoom(origin, roomId);
  }

  private async run(origin: string, look: PushLook, api: ApiClient, ask: boolean): Promise<void> {
    try {
      this.show(origin, await this.register(origin, look, api, ask));
    } catch {
      // Already registered: the notifications go on, and the next start tries again.
      this.show(origin, this.state.servers[origin]?.device ? 'on' : 'error');
    }
  }

  private async register(
    origin: string,
    look: PushLook,
    api: ApiClient,
    ask: boolean,
  ): Promise<PushStatus> {
    const { native } = this.host;
    if (!native) return 'unavailable';
    const { firebase, device: registered } = await pushInfo(api);
    if (!firebase) {
      await this.dropDevice(origin);
      return 'none';
    }
    const choice = this.choice(origin);
    if (!choice.on) {
      if (registered) await unregisterPush(api);
      await this.dropDevice(origin);
      return 'off';
    }
    if (!native.available()) return 'unavailable';
    if (ask) {
      this.state = { ...this.state, asked: true };
      this.save();
    }
    if (!(await this.host.permitted(ask))) return 'blocked';

    let saved = this.state.servers[origin]?.device;
    if (saved && saved.project.appId !== firebase.appId) {
      // The admin moved to another Firebase project.
      await this.dropDevice(origin);
      saved = undefined;
    }
    // Google changes a token now and then, and tells only the app's built-in project.
    const token = await native.token(firebase);
    const { mentions, streams } = choice;
    const current =
      saved !== undefined &&
      registered?.id === saved.id &&
      saved.token === token &&
      saved.mentions === mentions &&
      saved.streams === streams;
    let device = saved;
    if (!current) {
      const key = saved?.key ?? this.host.newKey();
      const { projectId, senderId } = firebase;
      const { id } = await registerPush(api, { projectId, token, key, mentions, streams });
      device = { id, key, token, senderId, project: firebase, mentions, streams };
    }
    this.put(origin, { ...look, choice: this.choice(origin), ...(device ? { device } : {}) });
    return 'on';
  }

  /** Forgets the registration here, and the token at Google unless another server uses it. */
  private async dropDevice(origin: string): Promise<void> {
    const entry = this.state.servers[origin];
    if (!entry?.device) return;
    const { device, ...rest } = entry;
    this.put(origin, rest);
    const shared = Object.values(this.state.servers).some(
      (other) => other.device?.project.appId === device.project.appId,
    );
    if (!shared) await this.host.native?.deleteToken(device.project).catch(() => undefined);
  }

  private choice(origin: string): PushChoice {
    return this.state.servers[origin]?.choice ?? DEFAULT_CHOICE;
  }

  private put(origin: string, entry: ServerEntry): void {
    this.state = { ...this.state, servers: { ...this.state.servers, [origin]: entry } };
    this.save();
  }

  private save(): void {
    this.host.native?.save(JSON.stringify(this.state));
  }

  private show(origin: string, status: PushStatus): void {
    this.views.set(origin, { status, choice: this.choice(origin) });
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  private enqueue(job: () => Promise<void>): Promise<void> {
    const next = this.queue.then(job);
    this.queue = next.catch(() => undefined);
    return next;
  }
}

function read(json: string | null): PushState {
  try {
    const state = JSON.parse(json ?? '') as PushState | null;
    if (state && typeof state.servers === 'object' && state.servers) return state;
  } catch {
    // Nothing saved yet, or cut short: start over; the server gets a new key.
  }
  return { texts: {}, servers: {} };
}

// SPDX-License-Identifier: AGPL-3.0-only
import type { ApiClient } from './client.ts';

// Push notifications of the mobile app (docs/PROTOCOL.md 11.8, ADR 0063).

/** The public settings of the instance's own Firebase project. */
export interface FirebaseSettings {
  projectId: string;
  appId: string;
  apiKey: string;
  senderId: string;
}

export interface PushInfo {
  /** Null: this instance sends no notifications. */
  firebase: FirebaseSettings | null;
  /** This app's registration there. */
  device: { id: string } | null;
}

export interface PushDevice {
  projectId: string;
  token: string;
  key: string;
  mentions: boolean;
  streams: boolean;
}

/** GET /api/push. A server from before push has no such route: it sends none. */
export async function pushInfo(api: ApiClient): Promise<PushInfo> {
  try {
    return await api.get<PushInfo>('/api/push');
  } catch (error) {
    if ((error as { status?: number }).status === 404) return { firebase: null, device: null };
    throw error;
  }
}

export const registerPush = (api: ApiClient, device: PushDevice) =>
  api.send<{ id: string }>('PUT', '/api/push/device', device);

export const unregisterPush = (api: ApiClient) => api.send('DELETE', '/api/push/device');

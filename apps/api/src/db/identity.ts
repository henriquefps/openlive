// SPDX-License-Identifier: AGPL-3.0-only
import { auditStatement } from './audit';
import { parseJsonObject } from './util';

// The instance's own name and icon (ADR 0064), announced in /.well-known/openlive.json. One
// platform_settings row; the icon's bytes are in the private bucket, under its version.

const IDENTITY_KEY = 'identity';

export interface Identity {
  /** Null: the instance goes by its host. */
  name: string | null;
  /** The version of the uploaded icon; null: the Openlive logo. */
  icon: string | null;
}

export const iconKey = (version: string): string => `instance/icon-${version}`;
/** Where the icon is served. The version is in the address, so a new icon is a new address. */
export const iconPath = (version: string): string => `/api/instance/icon/${version}`;

export async function readIdentity(db: D1Database): Promise<Identity> {
  const row = await db
    .prepare('SELECT value_json FROM platform_settings WHERE key = ?')
    .bind(IDENTITY_KEY)
    .first<{ value_json: string }>();
  const { name, icon } = parseJsonObject(row?.value_json ?? '{}');
  return {
    name: typeof name === 'string' && name ? name : null,
    icon: typeof icon === 'string' && icon ? icon : null,
  };
}

export async function saveIdentity(
  db: D1Database,
  identity: Identity,
  actorId: string,
  now: number,
): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO platform_settings (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json,
           updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      )
      .bind(IDENTITY_KEY, JSON.stringify(identity), actorId, now),
    auditStatement(
      db,
      {
        spaceId: null,
        actorId,
        action: 'platform.settings.update',
        target: null,
        data: { identity },
      },
      now,
    ),
  ]);
}

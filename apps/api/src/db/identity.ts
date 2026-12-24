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
  /** Whether that icon came with the shapes a phone wants; one from before ADR 0069 did not. */
  shapes: boolean;
  /** What each stored picture is, for the manifest; null for an icon from before this was kept. */
  files: IconFiles | null;
}

/** A picture's type, and its `<width>x<height>` when its first bytes say it. */
export interface IconFile {
  type: string;
  sizes?: string | undefined;
}
export type IconFiles = { icon: IconFile } & Partial<Record<IconShape, IconFile>>;

/**
 * Made from the icon by the browser that uploads it (apps/web/src/lib/instance-icon.ts), both PNG
 * and opaque: `touch` for an iPhone, `maskable` for Android, which cuts a circle out of it.
 */
export const ICON_SHAPES = ['touch', 'maskable'] as const;
export type IconShape = (typeof ICON_SHAPES)[number];

export const iconKey = (version: string, shape?: IconShape): string =>
  `instance/icon-${version}${shape ? `-${shape}` : ''}`;
/** Where the icon is served. The version is in the address, so a new icon is a new address. */
export const iconPath = (version: string, shape?: IconShape): string =>
  `/api/instance/icon/${version}${shape ? `/${shape}` : ''}`;

export async function readIdentity(db: D1Database): Promise<Identity> {
  const row = await db
    .prepare('SELECT value_json FROM platform_settings WHERE key = ?')
    .bind(IDENTITY_KEY)
    .first<{ value_json: string }>();
  const { name, icon, shapes, files } = parseJsonObject(row?.value_json ?? '{}');
  return {
    name: typeof name === 'string' && name ? name : null,
    icon: typeof icon === 'string' && icon ? icon : null,
    shapes: shapes === true,
    files: files ? (files as IconFiles) : null,
  };
}

/** Adds what was missing about this icon, unless the admin has changed it meanwhile. */
export async function saveIconFiles(
  db: D1Database,
  version: string,
  files: IconFiles,
): Promise<void> {
  await db
    .prepare(
      `UPDATE platform_settings SET value_json = json_set(value_json, '$.files', json(?))
       WHERE key = ? AND json_extract(value_json, '$.icon') = ?`,
    )
    .bind(JSON.stringify(files), IDENTITY_KEY, version)
    .run();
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

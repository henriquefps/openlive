// SPDX-License-Identifier: AGPL-3.0-only
import { Hono } from 'hono';
import { admin } from './admin';
import { app } from './app';
import { adminUsers } from './admin-users';
import { auth } from './auth';
import { avatars } from './avatars';
import { chat } from './chat';
import { credentials } from './credentials';
import type { AppEnv } from './context';
import { devices } from './devices';
import { helper } from './helper';
import { identity } from './identity';
import { invites } from './invites';
import { joinRequests } from './join-requests';
import { limitsBrake } from './limits-brake';
import { me } from './me';
import { members } from './members';
import { metrics } from './metrics';
import { onboarding } from './onboarding';
import { push } from './push';
import { recent } from './recent';
import { rooms } from './rooms';
import { rtc } from './rtc';
import { spaces } from './spaces';
import { thumbnails } from './thumbnails';

/** The REST API (PLANO 11), mounted under /api. Each route authenticates itself. */
export const api = new Hono<AppEnv>()
  .route('/', auth)
  .route('/', admin)
  .route('/', adminUsers)
  .route('/', onboarding)
  .route('/', credentials)
  .route('/', me)
  .route('/', avatars)
  .route('/', spaces)
  .route('/', members)
  .route('/', rooms)
  .route('/', chat)
  .route('/', recent)
  .route('/', invites)
  .route('/', joinRequests)
  .route('/', devices)
  .route('/', app)
  .route('/', push)
  .route('/', identity)
  .route('/', rtc)
  .route('/', thumbnails)
  .route('/', helper)
  .route('/', metrics)
  .route('/', limitsBrake);

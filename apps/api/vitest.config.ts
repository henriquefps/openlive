// SPDX-License-Identifier: AGPL-3.0-only
import { generateKeyPairSync } from 'node:crypto';
import path from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// Push notifications (test/push.test.ts): a made-up Firebase project whose key is new every run.
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const SERVICE_ACCOUNT = {
  type: 'service_account',
  project_id: 'test-project',
  client_email: 'push@test-project.example.com',
  private_key: privateKey,
};
const GOOGLE_SERVICES = {
  project_info: { project_id: 'test-project', project_number: '1234567890' },
  client: [
    {
      client_info: {
        mobilesdk_app_id: '1:1234567890:android:abc',
        android_client_info: { package_name: 'dev.hfps.openlive' },
      },
      api_key: [{ current_key: 'test-api-key' }],
    },
  ],
};

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          // Development identity for the REST and WebSocket tests (src/room/identity.ts); the
          // tests call http://localhost so it applies.
          DEV_AUTH: '1',
          // Login (test/auth.test.ts). Test-only values: Discord and Resend are never called,
          // the tests replace fetch and the e-mail sender.
          APP_ORIGIN: 'https://openlive.example',
          SESSION_SECRET: 'test-session-secret',
          DISCORD_CLIENT_ID: 'test-client-id',
          DISCORD_CLIENT_SECRET: 'test-client-secret',
          INSTALL_CODE: 'test-install-code',
          // SFU proxy (test/rtc.test.ts). Test-only values: Realtime is never called, the tests
          // replace fetch with a fake SFU.
          REALTIME_APP_ID: 'test-app',
          REALTIME_APP_TOKEN: 'test-app-token',
          TURN_KEY_ID: 'test-turn-key',
          TURN_KEY_TOKEN: 'test-turn-token',
          // Google is never called: the tests replace fetch, and without a registered device
          // nothing is sent.
          FIREBASE_SERVICE_ACCOUNT: JSON.stringify(SERVICE_ACCOUNT),
          FIREBASE_GOOGLE_SERVICES: JSON.stringify(GOOGLE_SERVICES),
          TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, 'migrations')),
        },
      },
    })),
  ],
  test: {
    globalSetup: ['./test/global-setup.ts'],
  },
});

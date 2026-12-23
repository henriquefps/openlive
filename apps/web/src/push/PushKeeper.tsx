// SPDX-License-Identifier: AGPL-3.0-only
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { refreshUnread, useTotalMentions } from '../chat/api.ts';
import { showBadge, syncPush } from './browser.ts';

/**
 * In the shell while signed in: keeps this browser registered, shows the unread mentions on the
 * app's icon, and opens the room of a notification tapped while a tab was open (public/sw.js).
 */
export function PushKeeper({ userId }: { userId: string }) {
  const { i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  useEffect(() => {
    // Tried again on the next visit.
    syncPush(userId, locale).catch(() => undefined);
  }, [userId, locale]);

  const mentions = useTotalMentions();
  // The service worker counted a mention by itself: this tab knows the real number.
  const [recount, setRecount] = useState(0);
  useEffect(() => {
    if (mentions !== null) void showBadge(mentions);
  }, [mentions, recount]);

  useEffect(() => {
    const worker = navigator.serviceWorker;
    if (!worker) return;
    const onMessage = ({ data }: MessageEvent<{ type?: string; path?: string }>) => {
      if (data.type === 'open' && data.path?.startsWith('/')) router.history.push(data.path);
      if (data.type === 'mention') {
        void refreshUnread(queryClient).then(() => setRecount((n) => n + 1));
      }
    };
    worker.addEventListener('message', onMessage);
    // Messages sent before the page finished loading wait for this.
    worker.startMessages();
    return () => worker.removeEventListener('message', onMessage);
  }, [router, queryClient]);
  return null;
}

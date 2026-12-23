// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { fetchInstanceInfo } from './lib/api.ts';
import { useInstances } from './state.tsx';

/** Coming back to the app again and again reads a server's name and icon at most this often. */
const REFRESH_MS = 60_000;

/** Keeps the name and icon of every server on the phone as its admin has them; mount once. */
export function ServerInfoRefresh() {
  const { instances } = useInstances();
  return instances.map((i) => <Refresh key={i.origin} origin={i.origin} />);
}

function Refresh({ origin }: { origin: string }) {
  const { refresh } = useInstances();
  useEffect(() => {
    let last = 0;
    const run = () => {
      if (Date.now() - last < REFRESH_MS) return;
      last = Date.now();
      // Without a network what is saved stays, and the next opening asks again.
      fetchInstanceInfo(origin).then(
        (info) => refresh(origin, info),
        () => (last = 0),
      );
    };
    run();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => subscription.remove();
  }, [origin, refresh]);
  return null;
}

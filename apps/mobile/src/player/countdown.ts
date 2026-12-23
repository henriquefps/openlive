// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
import { secondsLeft } from './view.ts';

/** How long a queue offer lasts (PROTOCOL 7.3). */
export const OFFER_MS = 30_000;

/** Seconds until `deadline`, ticking while mounted. */
export function useSecondsLeft(deadline: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  return secondsLeft(deadline, now);
}

/** Of a queue offer: never more than it lasts, whatever the phone's clock says. */
export function useOfferSeconds(expiresAt: number): number {
  const [shown] = useState(Date.now);
  return useSecondsLeft(Math.min(expiresAt, shown + OFFER_MS));
}

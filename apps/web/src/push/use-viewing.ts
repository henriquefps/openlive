// SPDX-License-Identifier: AGPL-3.0-only
import type { RoomConnection } from '@openlive/client';
import { useEffect } from 'react';

/** Tells the room while it is on screen here, so it sends this browser no notification (11.10). */
export function useViewing(connection: Pick<RoomConnection, 'setViewing'>): void {
  useEffect(() => {
    const update = () => connection.setViewing(document.visibilityState === 'visible');
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      connection.setViewing(false);
    };
  }, [connection]);
}

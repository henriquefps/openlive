// SPDX-License-Identifier: AGPL-3.0-only

// How many sheets and dialogs are open: Android's window does not open over one, it would cover
// the picture.

let open = 0;
const listeners = new Set<() => void>();
const change = (by: 1 | -1) => {
  open += by;
  for (const listener of [...listeners]) listener();
};

export const dialogs = {
  isOpen: (): boolean => open > 0,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** A dialog opened; the answer closes it. */
  opened: (): (() => void) => {
    change(1);
    let closed = false;
    return () => {
      if (!closed) change(-1);
      closed = true;
    };
  },
};

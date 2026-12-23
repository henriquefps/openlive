// SPDX-License-Identifier: AGPL-3.0-only
import type { Confirmation } from '../components/ui/index.ts';

// The question about the microphone that is waiting for an answer. Joining voice asks it
// (voice-native/native.ts); the screen that joins shows it (ui/MicQuestion.tsx).

let current: Confirmation | null = null;
const listeners = new Set<() => void>();

const set = (next: Confirmation | null) => {
  current = next;
  for (const listener of [...listeners]) listener();
};

export const micQuestion = {
  get: (): Confirmation | null => current,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  ask: (question: Confirmation): void => set(question),
  close: (): void => set(null),
};

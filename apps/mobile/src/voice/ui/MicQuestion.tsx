// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useSyncExternalStore } from 'react';
import { ConfirmSheet } from '../../components/ui/index.ts';
import { micQuestion } from '../mic-question.ts';

/**
 * Why the microphone is needed, or where to unblock it. On the screens that join voice, so the
 * sheet leaves the video uncovered; a screen that goes away answers no, and the join does not hang.
 */
export function MicQuestion() {
  const question = useSyncExternalStore(micQuestion.subscribe, micQuestion.get);
  useEffect(
    () => () => {
      const open = micQuestion.get();
      micQuestion.close();
      open?.onCancel?.();
    },
    [],
  );
  return <ConfirmSheet confirmation={question} onClose={micQuestion.close} />;
}

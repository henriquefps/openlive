// SPDX-License-Identifier: AGPL-3.0-only
import type { CameraClientState, VoiceParticipant } from '@openlive/client';
import type { PhoneVoiceState } from './phone-voice.ts';

// What the voice controls show for a voice state, as pure functions of it (the web's VoiceBar
// rules, for a phone): which status line, whether mute and the talk button work, and how a
// participant's icons read.

export type VoiceStatus =
  'connecting' | 'listening' | 'deafened' | 'serverMuted' | 'muted' | 'pushToTalk' | 'sending';

export interface VoiceControls {
  /** In voice (joined) with the microphone usable. */
  canMute: boolean;
  status: VoiceStatus;
  /** The big hold-to-talk button replaces the mute toggle. */
  showTalkButton: boolean;
  /** The hold-to-talk button is being held (the microphone is open). */
  talking: boolean;
  /** Mute and deafen are available: only while joined. */
  joined: boolean;
}

export function voiceControls(state: PhoneVoiceState): VoiceControls {
  const joined = state.phase === 'joined';
  const canMute = state.micError === null && !state.serverMuted && state.error === null;
  let status: VoiceStatus;
  if (!joined) status = 'connecting';
  else if (state.micError !== null || state.error !== null) status = 'listening';
  else if (state.deafened) status = 'deafened';
  else if (state.serverMuted) status = 'serverMuted';
  else if (state.muted) status = 'muted';
  else if (state.pushToTalk) status = 'pushToTalk';
  else status = 'sending';
  return {
    canMute,
    status,
    // Push-to-talk is a mode: muted or deafened, the button still shows but cannot open the mic.
    showTalkButton: joined && state.pushToTalk && canMute,
    talking: state.pttPressed && state.transmitting,
    joined,
  };
}

/** The icons next to a person's name: server mute wins over mute; deafened hides plain mute. */
export function stateIcons(
  p: VoiceParticipant,
): ('serverMuted' | 'muted' | 'deafened' | 'camera')[] {
  const icons: ('serverMuted' | 'muted' | 'deafened' | 'camera')[] = [];
  if (p.serverMuted) icons.push('serverMuted');
  else if (p.muted && !p.deafened) icons.push('muted');
  if (p.deafened) icons.push('deafened');
  if (p.camera) icons.push('camera');
  return icons;
}

/** The text key (mobile.voice.* or voice.*) for why the microphone is not there. */
export function micProblem(state: PhoneVoiceState): string | null {
  if (state.micBlocked) return 'mobile.voice.micBlocked';
  if (state.micError !== null) return `mobile.voice.micError.${state.micError}`;
  return null;
}

export interface VoiceNote {
  /** A text key, or an error code of the server (`errors.<code>`). */
  text: { key: string } | { code: string };
  /** A spinner: it is on its way. */
  busy?: boolean;
  /** What fixes it: the app's page in the phone's settings. */
  settings?: boolean;
}

const note = (key: string, more: Omit<VoiceNote, 'text'> = {}): VoiceNote => ({
  text: { key },
  ...more,
});

/**
 * The one line above the voice bar, only when something is wrong or on its way: what matters most
 * first (are you in, can they hear you), then the camera, then the connection.
 */
export function voiceNote(
  state: PhoneVoiceState,
  camera: Pick<CameraClientState, 'error' | 'refused' | 'stopped' | 'network'> | null,
): VoiceNote | null {
  if (state.phase === 'idle' && !state.preparing) {
    if (state.joinFailure) return note('mobile.voice.startFailed');
    if (state.removed) return note(`voice.removed.${state.removed}`);
    return state.error ? { text: { code: state.error.code } } : null;
  }
  if (state.error) return { text: { code: state.error.code } };
  if (state.phase !== 'joined') return note('voice.session.connecting', { busy: true });
  if (state.serverMuted) return note('voice.status.serverMuted');
  const problem = micProblem(state);
  if (problem) return note(problem, { settings: state.micBlocked });
  if (!camera) return null;
  if (camera.error) return note(`voice.camera.error.${camera.error}`);
  if (camera.refused) return { text: { code: camera.refused.code } };
  if (camera.stopped) return note(`voice.camera.stopped.${camera.stopped}`);
  if (camera.network === 'bad') return note('mobile.voice.networkWeak');
  if (camera.network === 'poor') return note('voice.camera.lowQuality');
  return null;
}

/** The strip's order: you, then cameras, then photos; each as they came in. */
export function peopleOrder(
  participants: readonly VoiceParticipant[],
  selfId: string,
  hasVideo: (userId: string) => boolean,
): VoiceParticipant[] {
  const rank = (p: VoiceParticipant) => (p.userId === selfId ? 0 : hasVideo(p.userId) ? 1 : 2);
  return [...participants].sort((a, b) => rank(a) - rank(b));
}

/**
 * Who is speaking out of sight in a scrolling strip, given each tile's place in it: at least half
 * of the tile is outside. Never you.
 */
export function speakerOffScreen(
  tiles: readonly { id: string; x: number; width: number }[],
  speaking: Readonly<Record<string, boolean>>,
  selfId: string,
  offset: number,
  viewWidth: number,
): string | null {
  const hidden = tiles.find(
    ({ id, x, width }) =>
      id !== selfId &&
      speaking[id] === true &&
      (x + width / 2 > offset + viewWidth || x + width / 2 < offset),
  );
  return hidden?.id ?? null;
}

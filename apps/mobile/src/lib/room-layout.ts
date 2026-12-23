// SPDX-License-Identifier: AGPL-3.0-only

// Who gets the height of a room in portrait: the stage on top, the people, the chat, the voice bar.
// When the messages do not fit, what gives way, in this order: the chat's title, the strip of
// people (a row of photos), then the picture before watching; with the keyboard open, the video.
// The estimates grow with the phone's text size.

export interface RoomSpace {
  /** Under the status bar (and the top bar, before watching), down to the system's own area or the keyboard. */
  height: number;
  width: number;
  /** The phone's text size, 1 as designed. */
  fontScale: number;
  /** The video, the preview of a live stream not watched yet, one line saying nobody is live. */
  stage: 'video' | 'preview' | 'line' | 'none';
  /** What the video's current state needs to show its words. */
  stateHeight: number;
  /** The keyboard is open: only the video and the chat stay. */
  typing: boolean;
  chat: boolean;
  /** In voice: the strip of people. */
  people: boolean;
  /** More live streams, in a row under the preview. */
  moreStreams: boolean;
  /** The voice bar, and the line above it. */
  dock: boolean;
  note: boolean;
}

export interface RoomFit {
  /** The height of the video, or of the preview's picture. */
  stage: number;
  chatTitle: boolean;
  people: 'strip' | 'photos';
}

/** About three short messages. */
const MESSAGES = 160;
/** About two, with the keyboard open. */
const MESSAGES_TYPING = 112;
export const MIN_VIDEO = 120;
const STRIP = 68;
const PHOTOS = 48;
const MARGIN = 8;

export function fitRoom(room: RoomSpace): RoomFit {
  const { stage, chat } = room;
  const scale = Math.max(1, room.fontScale);
  const full =
    stage === 'video'
      ? Math.max((room.width * 9) / 16, room.stateHeight)
      : stage === 'preview'
        ? ((room.width - 2 * MARGIN) * 9) / 16
        : 0;
  const composer = 14 + Math.max(44, 20 * scale + 22);
  const shrink = (left: number, wanted: number, smallest: number) =>
    Math.round(Math.min(full, Math.max(smallest, full - Math.max(0, wanted - left))));

  if (room.typing) {
    const left = room.height - full - composer - 2 * MARGIN;
    return {
      stage: shrink(left, MESSAGES_TYPING * scale, Math.max(MIN_VIDEO, room.stateHeight)),
      chatTitle: false,
      people: 'photos',
    };
  }
  if (!chat) return { stage: Math.round(full), chatTitle: false, people: 'strip' };

  const title = Math.max(44, 20 * scale + 24);
  const used =
    full +
    composer +
    title +
    // The line under the video, who streams under the preview, or nobody live.
    { video: 38 * scale + 18, preview: 66 * scale, line: 40 * scale + 34, none: 0 }[stage] +
    (room.moreStreams ? STRIP : 0) +
    (room.people ? STRIP : 0) +
    (room.dock ? 64 : MARGIN) +
    (room.note ? 36 * scale + 20 : 0);
  const wanted = MESSAGES * scale;
  let left = room.height - used;
  const chatTitle = left >= wanted;
  if (!chatTitle) left += title;
  const people = !room.people || left >= wanted ? 'strip' : 'photos';
  if (people === 'photos') left += STRIP - PHOTOS;
  return {
    stage: stage === 'preview' ? shrink(left, wanted, MIN_VIDEO) : Math.round(full),
    chatTitle,
    people,
  };
}

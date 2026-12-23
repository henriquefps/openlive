// SPDX-License-Identifier: AGPL-3.0-only
import { MediaStream, type MediaStreamTrack } from 'react-native-webrtc';

const streams = new WeakMap<MediaStreamTrack, MediaStream>();

/**
 * react-native-webrtc's RTCView plays a MediaStream: one per track, made once. Not a stream whose
 * tracks change: the native side cannot take out a track whose connection is closed (a
 * reconnection), and the view keeps showing that one.
 */
export function streamOf(track: MediaStreamTrack): MediaStream {
  let stream = streams.get(track);
  if (!stream) {
    stream = new MediaStream([track]);
    streams.set(track, stream);
  }
  return stream;
}

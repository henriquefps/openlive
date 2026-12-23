// SPDX-License-Identifier: AGPL-3.0-only
import type { VoiceClient } from '@openlive/client';
import {
  EarSlash,
  Headphones,
  type Icon,
  type IconWeight,
  Microphone,
  MicrophoneSlash,
  PhoneDisconnect,
  SlidersHorizontal,
  VideoCamera,
  VideoCameraSlash,
  WarningCircle,
} from 'phosphor-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar, Button } from '../../components/ui.tsx';
import { IconButton } from '../../components/ui/index.ts';
import { withAlpha } from '../../lib/color.ts';
import { useVideoTheme, VIDEO } from '../../player/colors.ts';
import { font, radius, useTheme } from '../../theme.ts';
import { openAppSettings, voice as nativeVoice } from '../../voice-native/index.ts';
import type { RoomVoice } from '../hooks.ts';
import { requestCamera } from '../../voice-native/native.ts';
import { voiceSessions } from '../host.ts';
import type { PhoneVoiceState } from '../phone-voice.ts';
import { pttPressed, type PttEvent } from '../rules.ts';
import { type VoiceControls, voiceControls, type VoiceNote, voiceNote } from '../view.ts';

// The voice controls of the room: the bar at the bottom (under the thumb, in every state), the
// line above it when something is wrong, and the microphone and camera buttons that go along where
// the bar does not fit: next to the message field while typing, and over the video in landscape.

const DOWN: PttEvent = 'down';
const UP: PttEvent = 'up';
const HOLD_MARGIN = { top: 400, bottom: 400, left: 400, right: 400 };
const NOT_ALLOWED_MS = 6_000;
const NOTICE_MS = 12_000;
const MAX_FACES = 3;
const UNSUPPORTED: VoiceNote = { text: { key: 'mobile.voice.unsupported' } };

export interface VoiceUi {
  v: RoomVoice;
  c: VoiceControls;
  note: VoiceNote | null;
  camera: { on: boolean; disabled: boolean; toggle: () => void } | null;
}

/** What every voice control of the room shows, once for the screen. */
export function useVoiceUi(v: RoomVoice): VoiceUi {
  const { voice, camera, room, session } = v;
  const c = voiceControls(voice);
  // "Cameras are off for you": said when the camera is tapped, for a while.
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    if (!refused) return;
    const timer = setTimeout(() => setRefused(false), NOT_ALLOWED_MS);
    return () => clearTimeout(timer);
  }, [refused]);
  // What happened to the camera is said for a while too: nothing in the room undoes it.
  const { error, refused: denied, stopped } = camera;
  const cameraClient = session.parts.camera;
  useEffect(() => {
    if (!error && !denied && !stopped) return;
    const timer = setTimeout(() => cameraClient.dismiss(), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [cameraClient, error, denied, stopped]);
  const allowed = room.you?.permissions.canUseCamera === true;
  return {
    v,
    c,
    note:
      voiceNote(voice, v.hasCamera ? camera : null) ??
      (refused ? { text: { key: 'voice.camera.notAllowed' } } : null),
    camera: v.hasCamera
      ? {
          on: camera.phase !== 'off',
          disabled: !c.joined || camera.phase === 'starting',
          toggle: () => {
            if (!allowed) setRefused(true);
            else if (camera.phase !== 'off') cameraClient.turnOff();
            else void requestCamera().then(() => cameraClient.turnOn());
          },
        }
      : null,
  };
}

/** The bar at the bottom of the room: who is in voice and Join, or the call's controls. */
export function VoiceDock({
  ui,
  primary,
  onOptions,
}: {
  ui: VoiceUi;
  /** Join voice is the one accent of the screen (nobody is live). */
  primary: boolean;
  onOptions: () => void;
}) {
  const { t } = useTranslation();
  const { v, c } = ui;
  const { voice } = v;
  if (!v.inVoice) {
    return (
      <View>
        <NoteLine note={nativeVoice.supported ? ui.note : UNSUPPORTED} />
        <JoinBar v={v} primary={primary} />
      </View>
    );
  }
  return (
    <View>
      <NoteLine note={ui.note} />
      <View
        style={styles.dock}
        accessibilityRole="toolbar"
        accessibilityLabel={t('voice.controls')}
      >
        <MicButton voice={voice} client={v.session.parts.client} wide />
        <DockButton
          icon={voice.deafened ? EarSlash : Headphones}
          label={t(voice.deafened ? 'voice.undeafen' : 'voice.deafen')}
          off={voice.deafened}
          disabled={!c.joined}
          onPress={() => v.session.parts.client.setDeafened(!voice.deafened)}
        />
        <CameraButton ui={ui} />
        <DockButton
          icon={SlidersHorizontal}
          label={t('mobile.voice.options')}
          disabled={!c.joined}
          onPress={onOptions}
        />
        <DockButton
          icon={PhoneDisconnect}
          weight="fill"
          label={t('mobile.voice.leaveVoice')}
          leave
          onPress={() => voiceSessions.leave()}
        />
      </View>
    </View>
  );
}

function JoinBar({ v, primary }: { v: RoomVoice; primary: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { room } = v;
  const { participants } = room.voice;
  const allowed = room.you?.permissions.canJoinVoice !== false;
  const people = participants.map((p) => {
    const member = room.members.find((m) => m.userId === p.userId);
    return {
      id: p.userId,
      name: member?.displayName ?? t('mobile.voice.someone'),
      url: member?.avatarUrl,
    };
  });
  return (
    <View style={styles.dock}>
      <View
        accessible
        accessibilityLabel={`${t('voice.inVoice', { count: people.length })}: ${people
          .map((p) => p.name)
          .join(', ')}`}
        style={styles.present}
      >
        {people.length > 0 ? (
          <View style={styles.faces}>
            {people.slice(0, MAX_FACES).map((p, i) => (
              <View
                key={p.id}
                style={[styles.face, { borderColor: colors.background }, i > 0 && styles.overlap]}
              >
                <Avatar name={p.name} url={p.url} size={32} />
              </View>
            ))}
          </View>
        ) : null}
        <Text style={[styles.count, { color: colors.mutedForeground }]}>
          {people.length > 0
            ? t('mobile.voice.countInVoice', { count: people.length })
            : t('mobile.voice.nobody')}
        </Text>
      </View>
      {allowed ? (
        <Button
          label={t('voice.join')}
          variant={primary ? 'default' : 'outline'}
          disabled={room.status !== 'open' || room.you === null}
          icon={
            <Microphone size={18} color={primary ? colors.primaryForeground : colors.foreground} />
          }
          onPress={() => v.join()}
        />
      ) : null}
    </View>
  );
}

/** The line above the bar; over the video in landscape. */
export function NoteLine({ note, onVideo = false }: { note: VoiceNote | null; onVideo?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const video = useVideoTheme();
  if (!note) return null;
  const { text } = note;
  const color = onVideo ? VIDEO.foreground : colors.foreground;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.note, onVideo && styles.noteOnVideo]}>
      {note.busy ? (
        <ActivityIndicator size={20} color={color} />
      ) : (
        <WarningCircle size={20} color={onVideo ? video.warning : colors.warning} />
      )}
      <Text style={[styles.noteText, { color }]}>
        {'key' in text
          ? t(text.key)
          : t(`errors.${text.code}`, {
              defaultValue: t('errors.generic', { code: text.code }),
            })}
      </Text>
      {note.settings ? (
        <Button
          label={t('mobile.voice.settingsAction')}
          size="sm"
          variant="outline"
          onPress={openAppSettings}
        />
      ) : null}
    </View>
  );
}

/**
 * Your microphone: mute and unmute, or hold to talk in push-to-talk. In the bar it is a round
 * button (`wide`: the hold button takes the free width); elsewhere an icon in a 44 px target.
 */
export function MicButton({
  voice,
  client,
  wide = false,
  round = false,
  onVideo = false,
}: {
  voice: PhoneVoiceState;
  client: VoiceClient;
  wide?: boolean;
  /** The bar's round button, also for hold to talk: in the mini player. */
  round?: boolean;
  onVideo?: boolean;
}) {
  const { t } = useTranslation();
  const c = voiceControls(voice);
  // Muted (from the notification, or by deafen) in push-to-talk: a tap to be able to talk again.
  if (c.showTalkButton && !voice.muted) {
    return (
      <HoldButton
        client={client}
        state={voice}
        wide={wide}
        large={round || onVideo}
        onVideo={onVideo}
      />
    );
  }
  const off = voice.muted || (c.joined && !c.canMute);
  const icon = off ? MicrophoneSlash : Microphone;
  const label = t(voice.muted ? 'voice.unmute' : 'voice.mute');
  const disabled = !c.joined || !c.canMute;
  const toggle = () => client.setMuted(!voice.muted);
  if (wide || round) {
    return <DockButton icon={icon} label={label} off={off} disabled={disabled} onPress={toggle} />;
  }
  return (
    <IconButton
      icon={icon}
      weight={off ? 'fill' : 'regular'}
      label={label}
      size={onVideo ? 48 : 44}
      disabled={disabled}
      {...(onVideo ? { color: VIDEO.foreground } : {})}
      onPress={toggle}
    />
  );
}

/** Your camera; nothing in a room without cameras. */
export function CameraButton({ ui, onVideo = false }: { ui: VoiceUi; onVideo?: boolean }) {
  const { t } = useTranslation();
  const { camera } = ui;
  if (!camera) return null;
  const props = {
    icon: camera.on ? VideoCamera : VideoCameraSlash,
    weight: camera.on ? 'fill' : 'regular',
    label: t(camera.on ? 'voice.camera.turnOff' : 'voice.camera.turnOn'),
    disabled: camera.disabled,
    onPress: camera.toggle,
  } as const;
  return onVideo ? <IconButton {...props} color={VIDEO.foreground} /> : <DockButton {...props} />;
}

export function DockButton({
  icon: Glyph,
  weight = 'regular',
  label,
  onPress,
  off = false,
  leave = false,
  disabled = false,
}: {
  icon: Icon;
  weight?: IconWeight;
  label: string;
  onPress: () => void;
  /** Muted, deafened: the button inverts and its icon is filled. */
  off?: boolean;
  leave?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const look = off
    ? { bg: colors.foreground, fg: colors.background, border: 'transparent' }
    : leave
      ? {
          bg: withAlpha(colors.destructive, 0.14),
          fg: colors.destructive,
          border: 'transparent',
        }
      : { bg: colors.card, fg: colors.foreground, border: colors.border };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: off }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: look.bg, borderColor: look.border },
        (pressed || disabled) && { opacity: 0.55 },
      ]}
    >
      <Glyph size={24} weight={off ? 'fill' : weight} color={look.fg} />
    </Pressable>
  );
}

/** Hold to talk: the microphone is open while the finger is down, wherever it drifts. */
function HoldButton({
  client,
  state,
  wide,
  large,
  onVideo,
}: {
  client: VoiceClient;
  state: PhoneVoiceState;
  wide: boolean;
  large: boolean;
  onVideo: boolean;
}) {
  const { t } = useTranslation();
  const app = useTheme().colors;
  const video = useVideoTheme();
  const colors = onVideo ? video : app;
  const send = (event: PttEvent) => client.setPttPressed(pttPressed(event));
  // Going to the background with the finger down (a call, the home gesture): the mic closes.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (s) => {
      if (s !== 'active') send('cancel');
    });
    return () => {
      subscription.remove();
      send('cancel');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);
  const open = state.pttPressed && state.transmitting;
  const color = open ? colors.primaryForeground : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('mobile.voice.talk')}
      accessibilityState={{ selected: open }}
      pressRetentionOffset={HOLD_MARGIN}
      onPressIn={() => send(DOWN)}
      onPressOut={() => send(UP)}
      style={[
        styles.hold,
        wide ? styles.holdWide : large ? styles.holdLarge : styles.holdRound,
        onVideo && styles.holdOnVideo,
        {
          backgroundColor: open ? colors.primary : onVideo ? VIDEO.scrim : colors.card,
          borderColor: colors.primary,
        },
      ]}
    >
      <Microphone size={22} weight="fill" color={color} />
      {wide ? (
        <Text style={[styles.holdText, { color }]} numberOfLines={1}>
          {t(open ? 'mobile.voice.talking' : 'mobile.voice.hold')}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dock: {
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  button: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hold: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  holdWide: { flex: 1, minHeight: 52, borderRadius: 26, flexDirection: 'row', gap: 8 },
  holdLarge: { width: 48, height: 48, borderRadius: 24 },
  holdOnVideo: { marginRight: 8 },
  holdRound: { width: 44, height: 44, borderRadius: 22 },
  holdText: { fontFamily: font.medium, fontSize: 15 },
  present: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  faces: { flexDirection: 'row' },
  face: { borderWidth: 2, borderRadius: 18 },
  overlap: { marginLeft: -12 },
  count: { flexShrink: 1, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  note: {
    marginHorizontal: 8,
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  noteOnVideo: { marginHorizontal: 0, borderRadius: radius.card, backgroundColor: VIDEO.scrim },
  noteText: { flexShrink: 1, flexGrow: 1, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
});

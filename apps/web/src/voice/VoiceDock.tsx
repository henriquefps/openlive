// SPDX-License-Identifier: AGPL-3.0-only
import {
  CameraRotateIcon,
  EarSlashIcon,
  HeadphonesIcon,
  type Icon,
  MicrophoneIcon,
  MicrophoneSlashIcon,
  PhoneDisconnectIcon,
  SlidersHorizontalIcon,
  VideoCameraIcon,
  VideoCameraSlashIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react';
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { ChoiceRow, SheetGroup, SheetRow } from '../components/BottomSheet.tsx';
import { translateError } from '../i18n/errors.ts';
import { isIos, useTip } from '../lib/tips.ts';
import { useTutorialScreen } from '../tutorial/context.ts';
import type { VoiceClient, VoiceClientState } from './client.ts';
import type { CameraBarProps } from './VoiceBar.tsx';
import { EchoWarning } from './VoiceConnected.tsx';

// The room's voice controls on a phone: a row of round buttons at the bottom, the same buttons
// over the video when the phone is sideways, and the microphone beside the chat's field while
// typing. Words show above the row only when something is wrong or connecting (and the one-time
// tips). Everywhere else the controls are the "Voice connected" panel's (VoiceConnected.tsx).

export interface VoiceDockProps {
  client: VoiceClient;
  state: VoiceClientState;
  camera: CameraBarProps | null;
}

/** On the page (a bordered circle) or over the video (the icon alone). */
type Surface = 'dock' | 'video';

const canMuteOf = (state: VoiceClientState) =>
  state.phase === 'joined' && state.micError === null && !state.serverMuted && state.error === null;

function RoundButton({
  surface,
  off = false,
  className,
  ...props
}: ComponentProps<'button'> & {
  surface: Surface;
  /** Muted or deafened: the button inverts. */
  off?: boolean;
}) {
  return (
    <button
      type="button"
      // The keyboard stays open while typing: the field keeps the focus.
      onMouseDown={(event) => event.preventDefault()}
      className={cn(
        // In px: they hold no words, and five must fit 360 px whatever the letters' size.
        'flex size-[48px] shrink-0 items-center justify-center rounded-full border outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-55 [&_svg]:size-[24px]',
        surface === 'dock' ? 'bg-card' : 'border-transparent hover:bg-player-foreground/15',
        off && 'border-transparent bg-foreground text-background hover:bg-foreground',
        className,
      )}
      {...props}
    />
  );
}

/** Mute, or with push to talk a button to hold. */
export function MicButton({
  client,
  state,
  surface = 'dock',
  wide = false,
}: {
  client: VoiceClient;
  state: VoiceClientState;
  surface?: Surface;
  /** With push to talk: a pill that says "Hold" (the row at the bottom). */
  wide?: boolean;
}) {
  const { t } = useTranslation();
  const canMute = canMuteOf(state);
  // Let go when the button leaves the screen while held (the phone turned, the chat opened).
  useEffect(() => () => client.setPttPressed(false), [client]);
  if (state.pushToTalk && canMute) {
    const release = () => client.setPttPressed(false);
    return (
      <RoundButton
        surface={surface}
        aria-label={t('voice.holdToTalkShort')}
        aria-pressed={state.pttPressed}
        className={cn(
          'touch-none border-2 border-primary text-primary select-none',
          wide && 'w-auto min-w-24 flex-1 gap-2 px-3 text-[0.9375rem] font-medium',
          state.pttPressed && 'bg-primary text-primary-foreground hover:bg-primary',
        )}
        data-tour="voice-mute"
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={() => client.setPttPressed(true)}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        onKeyDown={(event) => {
          if (event.key === ' ' || event.key === 'Enter') client.setPttPressed(true);
        }}
        onKeyUp={release}
        onBlur={release}
      >
        <MicrophoneIcon weight="fill" />
        {wide && <span className="truncate">{t('voice.hold')}</span>}
      </RoundButton>
    );
  }
  const joining = state.phase !== 'joined';
  const off = state.muted || (!canMute && !joining);
  return (
    <RoundButton
      surface={surface}
      off={off}
      disabled={!canMute}
      aria-label={state.muted ? t('voice.unmute') : t('voice.mute')}
      aria-pressed={off}
      data-tour="voice-mute"
      onClick={() => client.setMuted(!state.muted)}
    >
      {off ? <MicrophoneSlashIcon weight="fill" /> : <MicrophoneIcon />}
    </RoundButton>
  );
}

function DeafenButton({ client, state }: { client: VoiceClient; state: VoiceClientState }) {
  const { t } = useTranslation();
  return (
    <RoundButton
      surface="dock"
      off={state.deafened}
      disabled={state.phase !== 'joined'}
      aria-label={state.deafened ? t('voice.undeafen') : t('voice.deafen')}
      aria-pressed={state.deafened}
      data-tour="voice-deafen"
      onClick={() => client.setDeafened(!state.deafened)}
    >
      {state.deafened ? <EarSlashIcon weight="fill" /> : <HeadphonesIcon />}
    </RoundButton>
  );
}

function CameraButton({
  camera,
  joined,
  surface,
  onRefused,
}: {
  camera: CameraBarProps;
  joined: boolean;
  surface: Surface;
  /** Tapped without the permission: say why. */
  onRefused: () => void;
}) {
  const { t } = useTranslation();
  const { phase } = camera.state;
  const on = phase !== 'off';
  return (
    <RoundButton
      surface={surface}
      disabled={!camera.client || !joined || phase === 'starting'}
      aria-label={
        !camera.allowed
          ? t('voice.camera.notAllowed')
          : phase === 'starting'
            ? t('voice.camera.starting')
            : on
              ? t('voice.camera.turnOff')
              : t('voice.camera.turnOn')
      }
      aria-pressed={on}
      data-testid="camera-toggle"
      data-tour="voice-camera"
      onClick={() => (camera.allowed ? void camera.client?.toggle() : onRefused())}
    >
      {phase === 'starting' ? (
        <Spinner aria-hidden />
      ) : on ? (
        <VideoCameraIcon weight="fill" />
      ) : (
        <VideoCameraSlashIcon />
      )}
    </RoundButton>
  );
}

function OptionsButton({
  surface,
  joined,
  onOpen,
}: {
  surface: Surface;
  joined: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  return (
    <RoundButton
      surface={surface}
      disabled={!joined}
      aria-label={t('voice.options.title')}
      aria-haspopup="dialog"
      data-tour="voice-devices"
      onClick={onOpen}
    >
      <SlidersHorizontalIcon />
    </RoundButton>
  );
}

/** "Cameras are off for you here", for a few seconds after a tap on the camera. */
function useCameraRefused(): [boolean, () => void] {
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    if (at === null) return;
    const timer = setTimeout(() => setAt(null), 6_000);
    return () => clearTimeout(timer);
  }, [at]);
  return [at !== null, () => setAt(Date.now())];
}

/** The row at the bottom of the room, while in its voice. */
export function VoiceDock({
  client,
  state,
  camera,
  roomName,
  onOptions,
  onLeave,
}: VoiceDockProps & { roomName: string; onOptions: () => void; onLeave: () => void }) {
  const { t } = useTranslation();
  const joined = state.phase === 'joined';
  useTutorialScreen('voice', joined);
  const [cameraRefused, refuseCamera] = useCameraRefused();
  return (
    <section
      aria-label={t('voice.session.label', { room: roomName })}
      data-testid="voice-connected-bar"
      data-phase={state.phase}
      data-tour="voice-connected"
      className="flex flex-col"
    >
      <VoiceNotes client={client} state={state} camera={camera} cameraRefused={cameraRefused} />
      <div
        role="toolbar"
        aria-label={t('voice.controls')}
        className="flex min-h-16 items-center justify-between gap-1.5 px-[14px]"
      >
        <MicButton client={client} state={state} wide />
        <DeafenButton client={client} state={state} />
        {camera && (
          <CameraButton camera={camera} joined={joined} surface="dock" onRefused={refuseCamera} />
        )}
        <OptionsButton surface="dock" joined={joined} onOpen={onOptions} />
        <RoundButton
          surface="dock"
          aria-label={t('voice.session.disconnect')}
          className="border-transparent bg-destructive/15 text-destructive"
          onClick={onLeave}
        >
          <PhoneDisconnectIcon weight="fill" />
        </RoundButton>
      </div>
    </section>
  );
}

/** Microphone, camera and voice options over the video (deafen and leave are in the options). */
export function VoiceVideoButtons({
  client,
  state,
  camera,
  onOptions,
}: VoiceDockProps & { onOptions: () => void }) {
  const { t } = useTranslation();
  const joined = state.phase === 'joined';
  const [cameraRefused, refuseCamera] = useCameraRefused();
  return (
    <div role="toolbar" aria-label={t('voice.controls')} className="flex shrink-0 items-center">
      {cameraRefused && (
        <span role="status" className="max-w-48 pr-2 text-xs">
          {t('voice.camera.notAllowed')}
        </span>
      )}
      <MicButton client={client} state={state} surface="video" />
      {camera && (
        <CameraButton camera={camera} joined={joined} surface="video" onRefused={refuseCamera} />
      )}
      <OptionsButton surface="video" joined={joined} onOpen={onOptions} />
    </div>
  );
}

function Note({
  icon: NoteIcon = WarningCircleIcon,
  onDismiss,
  children,
}: {
  icon?: Icon | null;
  onDismiss?: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="flex min-h-10 items-center gap-2.5 px-5 text-[0.8125rem] leading-snug"
      data-testid="voice-note"
    >
      {NoteIcon ? (
        <NoteIcon aria-hidden className="size-5 shrink-0 text-warning" />
      ) : (
        <Spinner aria-hidden className="size-5 shrink-0" />
      )}
      <p role="status" className="min-w-0 flex-1 py-1.5">
        {children}
      </p>
      {onDismiss && (
        <Button
          variant="ghost"
          size="icon"
          className="-mr-3 size-11"
          aria-label={t('voice.camera.dismiss')}
          onClick={onDismiss}
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}

/** Why the microphone or the camera is off, in words; out of voice, why it ended or was refused. */
export function VoiceNotes({
  client,
  state,
  camera,
  cameraRefused = false,
}: {
  client: VoiceClient | null;
  state: VoiceClientState;
  camera: CameraBarProps | null;
  cameraRefused?: boolean;
}) {
  const { t } = useTranslation();
  const joined = state.phase === 'joined';
  const problems: ReactNode[] = [];
  if (state.phase === 'joining') {
    problems.push(
      <Note key="joining" icon={null}>
        {t('voice.session.connecting')}
      </Note>,
    );
  }
  if (state.removed)
    problems.push(<Note key="removed">{t(`voice.removed.${state.removed}`)}</Note>);
  if (state.serverMuted) problems.push(<Note key="muted">{t('voice.status.serverMuted')}</Note>);
  if (state.error) problems.push(<Note key="error">{translateError(state.error, t)}</Note>);
  if (state.phase !== 'idle' && state.micError) {
    problems.push(
      <Note key="mic" icon={MicrophoneSlashIcon}>
        {t(`voice.micError.${state.micError}`)}
      </Note>,
    );
  }
  if (cameraRefused) {
    problems.push(<Note key="cameraRefused">{t('voice.camera.notAllowed')}</Note>);
  }
  const cam = camera?.state;
  const cameraText = cam?.refused
    ? translateError(cam.refused, t)
    : cam?.stopped
      ? t(`voice.camera.stopped.${cam.stopped}`)
      : cam?.error
        ? t(`voice.camera.error.${cam.error}`)
        : null;
  if (cameraText !== null) {
    problems.push(
      <Note key="camera" icon={VideoCameraSlashIcon} onDismiss={() => camera?.client?.dismiss()}>
        {cameraText}
      </Note>,
    );
  }
  if (joined && cam && cam.network !== 'good') {
    problems.push(
      <Note key="network">
        {cam.network === 'bad' ? t('voice.camera.paused') : t('voice.camera.lowQuality')}
      </Note>,
    );
  }
  return (
    <>
      {problems}
      {joined && <EchoWarning />}
      {cam?.phase === 'on' && (
        <p role="status" className="sr-only" data-testid="camera-on-air">
          {t('voice.camera.onAir')}
        </p>
      )}
      {joined && client && problems.length === 0 && <VoiceTips client={client} state={state} />}
    </>
  );
}

/** The one-time tips, one at a time: headphones, "your microphone is on", the iPhone's. */
function VoiceTips({ client, state }: { client: VoiceClient; state: VoiceClientState }) {
  const { t } = useTranslation();
  const [ios] = useState(() => isIos());
  const [headphones, setHeadphones] = useState(() => !client.prefsSnapshot.headphonesHintDismissed);
  const mic = useTip('voice-mic-on', !headphones && state.transmitting);
  const phone = useTip('voice-ios-background', ios && !headphones && !mic.show);
  const [text, label, dismiss] = headphones
    ? [
        t('voice.headphones.tip'),
        t('voice.headphones.dismiss'),
        () => {
          client.dismissHeadphonesHint();
          setHeadphones(false);
        },
      ]
    : mic.show
      ? [t('voice.status.sending'), t('voice.tips.dismiss'), mic.dismiss]
      : phone.show
        ? [t('voice.tips.ios'), t('voice.tips.dismiss'), phone.dismiss]
        : [null, '', () => undefined];
  if (text === null) return null;
  return (
    <div
      className="flex items-center gap-2 px-5 text-[0.8125rem] leading-snug text-muted-foreground"
      data-testid="voice-tip"
    >
      <p className="min-w-0 flex-1 py-1.5">{text}</p>
      <Button
        variant="ghost"
        className="-mr-3 h-auto min-h-11 max-w-[45%] text-[0.8125rem] whitespace-normal"
        onClick={dismiss}
      >
        {label}
      </Button>
    </div>
  );
}

/** What the voice options sheet holds: devices, how the microphone opens, the camera. */
export function VoiceOptions({
  client,
  state,
  camera,
  leave,
}: VoiceDockProps & {
  /** Sideways the row at the bottom is gone: deafen and leave are here. */
  leave: (() => void) | null;
}) {
  const { t } = useTranslation();
  const cameraClient = camera?.allowed ? camera.client : null;
  useEffect(() => {
    void client.refreshDevices();
    void cameraClient?.refreshDevices();
  }, [client, cameraClient]);
  const devices = (
    list: VoiceClientState['inputs'],
    current: string,
    pick: (id: string) => void,
    first: string = t('voice.systemDefault'),
  ) => (
    <>
      <ChoiceRow checked={current === ''} onSelect={() => pick('')}>
        {first}
      </ChoiceRow>
      {list.map((d) => (
        <ChoiceRow
          key={d.deviceId}
          checked={current === d.deviceId}
          onSelect={() => pick(d.deviceId)}
        >
          {d.label}
        </ChoiceRow>
      ))}
    </>
  );
  return (
    <>
      {state.canPickOutput ? (
        <SheetGroup label={t('voice.options.output')} role="radiogroup">
          {devices(state.outputs, state.outputId, (id) => void client.setOutput(id))}
        </SheetGroup>
      ) : (
        <p className="px-3.5 text-[0.8125rem] text-muted-foreground">
          {t('voice.outputUnsupported')}
        </p>
      )}
      <SheetGroup label={t('voice.input')} role="radiogroup">
        <ChoiceRow checked={!state.pushToTalk} onSelect={() => client.setPushToTalk(false)}>
          {t('voice.options.openMic')}
        </ChoiceRow>
        <ChoiceRow checked={state.pushToTalk} onSelect={() => client.setPushToTalk(true)}>
          {t('voice.pushToTalk')}
        </ChoiceRow>
      </SheetGroup>
      {state.inputs.length > 1 && (
        <SheetGroup label={t('voice.options.inputDevice')} role="radiogroup">
          {devices(state.inputs, state.inputId, (id) => void client.setInput(id))}
        </SheetGroup>
      )}
      {camera && cameraClient && (
        <SheetGroup>
          <SheetRow icon={<CameraRotateIcon />} onClick={() => void cameraClient.flip()}>
            {t('voice.camera.flip')}
          </SheetRow>
        </SheetGroup>
      )}
      {leave && (
        <SheetGroup>
          <SheetRow
            icon={state.deafened ? <HeadphonesIcon /> : <EarSlashIcon />}
            onClick={() => client.setDeafened(!state.deafened)}
          >
            {state.deafened ? t('voice.undeafen') : t('voice.deafen')}
          </SheetRow>
          <SheetRow icon={<PhoneDisconnectIcon />} destructive onClick={leave}>
            {t('voice.options.leave')}
          </SheetRow>
        </SheetGroup>
      )}
    </>
  );
}

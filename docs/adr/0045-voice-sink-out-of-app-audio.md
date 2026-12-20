# 0045. Voice plays into a helper voice sink that app-audio capture leaves out

- Status: Accepted
- Date: 2026-10-28
- Source: Task A3 (a problem found in real use); refines ADR 0008 and ADR 0029; PROTOCOL 1.16

## Context

On Linux, sharing a browser window with its audio (`--audio-app window`, ADR 0029) captures every
playback stream of that browser's process tree. When the streamer is also in an Openlive voice
channel in the same browser, the browser plays the others' voices too, so they go into the
stream and the people in voice hear themselves, a few seconds late. A PWA does not help: it is
the same browser process. The capture cannot tell a video tab's stream from the voice by the
process alone.

## Decision

1. **A voice sink.** While it runs, the Linux helper keeps a virtual speaker, "Openlive – voice"
   (pt-BR "Openlive – voz"), made with `pw-loopback`: its capture side is an `Audio/Sink`
   (`node.name=openlive-voice`), its playback side a stream that plays on the default output, or
   on the speakers the web names (`helper.setVoiceOutput`, applied as `target.object` in the
   default metadata, the way a mixer moves a stream). Both nodes carry `openlive.voice-sink=true`
   and `openlive.helper-pid`. It is a child process, like the capture tools of ADR 0029: its
   nodes go when it ends, the kernel ends it with the helper (`PR_SET_PDEATHSIG`), a check every
   2 s starts it again after a PipeWire restart, and leftovers whose helper is gone are ended. A
   second helper (another instance, ADR 0018) uses the sink that is already there.
2. **Capture leaves voice out.** A playback stream that plays into a voice sink (by its links;
   by `target.object`/`node.target` while it has no links yet), and the voice sink's own output,
   are never linked into the capture node; links already there are removed (`Graph.PlaysVoice`).
3. **The web plays voice into it.** The helper reports the sink in `helper.status.voiceSink`.
   The tab in voice finds the output with that label (`enumerateDevices`, once the microphone was
   allowed) and plays the voices and the notice sounds there with `setSinkId`
   (`HTMLMediaElement` and `AudioContext`); the stream the user watches stays on the normal
   output. The output picked in Settings > Voice becomes the sink's speakers
   (`helper.setVoiceOutput { label }`) instead of the tab's own output, and the sink is not
   listed as an output to pick.
4. **A warning otherwise.** `HelperStreamStatus.audioApp` says whose audio the stream captures
   (window class, binary, pid and, for a browser, its family). When that is this browser (same
   family; same product where both sides know it: Brave, Edge, Opera, Vivaldi) and the voice is
   not in the sink (no helper sink, a browser without `setSinkId`, the label not found), the Go
   live panel (before the start and while live) and the "Voice connected" panel say: "People in
   voice will hear themselves in your stream. The stream captures this browser's audio. Use
   another browser for the window you share, or share without audio."

## Consequences

- PROTOCOL 1.16: `helper.status.voiceSink` (`VoiceSink`), `HelperStreamStatus.audioApp`
  (`HelperAudioApp`, `BrowserFamily`) and the command `helper.setVoiceOutput`, sent only to
  helpers of 1.16 or later.
- Firefox has `HTMLMediaElement.setSinkId` but no `AudioContext.setSinkId`: voice above 100 %
  (the WebAudio boost) and the notice sounds stay on the default output there; Safari has
  neither. Those cases are not "routed", so the warning shows.
- The sink's speakers are matched by the browser's label against the sinks' descriptions; a
  label the helper does not know (a placeholder for a device without a label) falls back to the
  default output. With helpers on several computers, each matches the label against its own
  sinks.
- The browser's echo cancellation now has voice playing through a virtual device that loops to
  the speakers. Whether it still cancels the voice played that way is not verified; the "use
  headphones" hint stays, and Henrique validates with real audio.
- ADR 0029's warning about a null sink stalling the graph was about GStreamer's PipeWire
  elements; `pw-loopback` is PipeWire's own module in its own process. The local check below ran
  on a desktop graph (KWin, browsers, Discord) with no stall seen, but with no screencast
  running; a real stream with the sink is still to be checked.
- The browser detection is a heuristic for a warning only: Chrome and Chromium, or Firefox and
  its forks, count as the same browser.

## Evidence

`go test -tags integration -run TestVoiceSink -v ./internal/audio/` (helper/, PipeWire 1.6.10,
WirePlumber): the sink appears with its label and plays on a real sink, follows the chosen one
and then the default again; with one process playing a tone into the voice sink (through
PulseAudio, like a browser) and, 5 s later, another tone to the speakers, the capture of that
process links 0 streams and reads silence (peak 0) while only the voice plays, then exactly the
app's stream (peak 100, the tone's amplitude); after `Close` no voice node is left, and a
leftover of a dead helper is ended on start.

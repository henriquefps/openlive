---
marp: true
theme: hfps
paginate: true
size: 16:9
---

<style>
/* A deck that is read alone as well as presented: more text per slide than a talk, so a
   smaller base size and a few extra layouts. Colors repeat the theme's tokens. */
section { padding: 60px 80px 56px; font-size: 24px; }
h2 { font-size: 40px; margin: 0 0 22px; }
.eyebrow { margin-bottom: 12px; }
.intro { font-size: 23px; color: oklch(0.42 0.02 107); max-width: 62ch; margin: 0 0 22px; }
.note { font-size: 20px; color: oklch(0.5 0.02 107.3); margin: 18px 0 0; max-width: 74ch; line-height: 1.5; }
.note b { color: oklch(0.153 0.006 107.1); }

.grid { display: grid; gap: 16px; }
.grid.g3 { grid-template-columns: repeat(3, 1fr); }
.grid.g2 { grid-template-columns: repeat(2, 1fr); }
.tile { background: oklch(1 0 0); border: 1px solid oklch(0.85 0.012 106.5); border-radius: 16px; padding: 18px 22px; }
.tile h4 { margin: 0 0 6px; font-size: 21px; color: oklch(0.153 0.006 107.1); line-height: 1.25; }
.tile p { margin: 0; font-size: 18px; color: oklch(0.5 0.02 107.3); line-height: 1.45; }
.tile.key { background: oklch(0.93 0.045 135); border-color: oklch(0.72 0.08 135); }
.tile.key h4 { color: oklch(0.5 0.09 135); }

.fig { margin: 0; }
.fig img { display: block; height: auto; background: oklch(1 0 0); padding: 14px; border-radius: 16px; border: 1px solid oklch(0.85 0.012 106.5); }

.cols .card { padding: 22px 30px; }
.cols .card p { font-size: 20px; margin: 0; line-height: 1.5; }
.cols .card ul { padding-left: 22px; }
.cols .card li { font-size: 20px; margin: 8px 0; }
.step { padding: 22px 22px 24px; }
.step .t { font-size: 20px; }
.step .d { display: block; margin-top: 8px; font-size: 17px; color: oklch(0.5 0.02 107.3); line-height: 1.45; }
.stat { padding: 26px 30px; }
.stat .num { font-size: 60px; }
.stat .lbl { font-size: 19px; }

table { width: 100%; border-collapse: collapse; font-size: 18px; display: table; }
th { text-align: left; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: oklch(0.5 0.02 107.3); background: oklch(0.966 0.005 106.5); padding: 9px 14px; border: none; border-bottom: 1px solid oklch(0.85 0.012 106.5); }
td { padding: 8px 14px; border: none; border-bottom: 1px solid oklch(0.85 0.012 106.5); vertical-align: top; line-height: 1.35; background: oklch(1 0 0); color: oklch(0.42 0.02 107); }
tr:nth-child(2n) td { background: oklch(1 0 0); }
td:first-child { font-weight: 700; color: oklch(0.153 0.006 107.1); width: 30%; }
.ok { color: oklch(0.5 0.09 135); font-weight: 700; }
.no { color: oklch(0.5 0.02 107.3); }
section.lead .deck { max-width: 44ch; font-size: 27px; }
section.lead .ask { font-size: 30px; font-weight: 700; max-width: 36ch; margin-top: 28px; line-height: 1.3; color: oklch(0.153 0.006 107.1); }
</style>

<!-- _class: lead -->
<!-- _paginate: false -->

<span class="eyebrow">Architecture · October 2026</span>

# How Openlive Works

<p class="deck">A private alternative to Discord for a group of friends: screen streams at 60 fps about 100 ms behind, voice, text and cameras, on the group's own Cloudflare account.</p>

---

<span class="eyebrow">What it is</span>

## A private alternative to Discord for a group of friends

<p class="intro">Rooms with screen streams, voice, text and cameras, on a server the group owns, for people who were invited.</p>

<div class="steps">
  <div class="step"><span class="n">1</span><span class="t">Sign in and join a space</span><span class="d">Discord or an e-mail link, by invite only.</span></div>
  <div class="step"><span class="n">2</span><span class="t">Open a room</span><span class="d">A grid of who is live, with a thumbnail per stream.</span></div>
  <div class="step"><span class="n">3</span><span class="t">Go live from the web</span><span class="d">The native helper captures and encodes on the GPU.</span></div>
  <div class="step key"><span class="n">4</span><span class="t">Watch and talk</span><span class="d">1080p or 1440p at 60 fps in any browser, with voice, cameras and chat.</span></div>
</div>

---

<span class="eyebrow">Why it exists</span>

## Privacy, ownership, and quality without a subscription

<div class="grid g3">
  <div class="tile key"><h4>Privacy</h4><p>Accounts, rooms, chat and usage live in the group's own Cloudflare account. Nothing recorded, no ads, no content scanning.</p></div>
  <div class="tile"><h4>Ownership and control</h4><p>Invite-only sign-up, the group's own roles, rules and bans. No platform decides what the group can do or whether it exists. AGPL-3.0, self-hosted.</p></div>
  <div class="tile"><h4>Quality, no subscription</h4><p>1080p60 to 1440p60 (120 fps opt-in) at about 100 ms. Discord's public Go Live tiers list HD streaming as a Nitro perk.</p></div>
</div>

<p class="note"><b>Limits:</b> "free" means Cloudflare's free tier, 1,000 GB of egress a month; above it Cloudflare bills and the app warns and brakes at the admin's limit. Cloudflare is the infrastructure, but the account, code and data are the group's. Not there yet: direct messages, bots, push, a native mobile app (the PWA covers phones). Made for private groups, not large public communities.</p>

---

<span class="eyebrow">In the room</span>

## Each room picks streams, voice, text, or any mix

<div class="grid g3">
  <div class="tile key"><h4>Voice (V1)</h4><p>Mic over the same SFU. Mute, deafen, push-to-talk, devices, volume per person, a speaking ring. Server mute and kick. 12 people by default.</p></div>
  <div class="tile"><h4>Cameras (V2)</h4><p>In voice, off by default. Two simulcast layers, 360p30 at ~500 kbps and 180p30 at ~150 kbps. A strip, click to enlarge, 6 per room.</p></div>
  <div class="tile"><h4>Text (T1)</h4><p>Stored in the room's Durable Object. Mentions, edit and delete, unread counts. History kept none, 7, 30 or 90 days.</p></div>
</div>

<p class="note">Voice is metered at 32 kbps per pulled microphone and never blocked by the quota brake; at 100&nbsp;% new cameras are blocked and voice keeps working. Next (V3): the stream ducks under voice, and join and leave sounds.</p>

---

<span class="eyebrow">Why it looks like this</span>

## Six rules shaped every decision

<div class="grid g3">
  <div class="tile key"><h4>Quality first</h4><p>60 fps minimum, sharp text, under 300 ms from screen to screen.</p></div>
  <div class="tile"><h4>Watch on the web</h4><p>Any browser watches. Streaming needs the native helper.</p></div>
  <div class="tile"><h4>Private by default</h4><p>Closed rooms, invites, nothing recorded, nothing public.</p></div>
  <div class="tile"><h4>Self-host first</h4><p>Each group runs it in its own Cloudflare account and free quota.</p></div>
  <div class="tile"><h4>Cheap to run</h4><p>Fits the free tier in normal use, with brakes built in.</p></div>
  <div class="tile"><h4>Ready to grow</h4><p>Multi-tenant from day one: every row belongs to a space.</p></div>
</div>

---

<span class="eyebrow">The big picture</span>

## One Worker in front of everything; media goes around it

<div class="fig"><img src="slides-assets/big-picture.png" alt="The Go helper captures through the portal and PipeWire, encodes on the GPU and publishes three simulcast layers with pion to the Realtime SFU. The Worker serves the web app and API, talks to RoomDO, UserHubDO, D1, R2 and Analytics Engine, and is the only client of the SFU API. Viewers pull one layer." style="width: 1040px; margin: 0 auto;" /></div>

---

<span class="eyebrow">The pieces</span>

## Each part has one job

<div class="grid g3">
  <div class="tile key"><h4>Worker (Hono)</h4><p>Serves the SPA, the REST API and the WebSockets. Holds the SFU secret and checks <code>can()</code> before every SFU call.</p></div>
  <div class="tile"><h4>RoomDO</h4><p>One per room. Presence, live streams, viewer slots and the queue, one event at a time.</p></div>
  <div class="tile"><h4>UserHubDO</h4><p>One per user. Relays commands from the web to the helper, and stats back.</p></div>
  <div class="tile"><h4>D1 and R2</h4><p>Users, spaces, rooms and invites in D1. Thumbnails in a private R2 bucket.</p></div>
  <div class="tile"><h4>Realtime SFU and TURN</h4><p>Cloudflare forwards the media. It knows nothing about rooms or people.</p></div>
  <div class="tile"><h4>Helper (Go + pion)</h4><p>Capture, GPU encode, simulcast publish, tray icon. No local port, only outbound connections.</p></div>
</div>

---

<span class="eyebrow">The helper</span>

## A native helper does what the browser can't

<div class="cols">
  <div class="card">
    <h3>Linux today</h3>
    <ul>
      <li>Portal + PipeWire DMA-BUF, then GPU scale and convert</li>
      <li>NVENC, then VA-API, then x264 as a last resort</li>
      <li>Audio of <b>one app only</b>, through libpipewire</li>
      <li>Capture starts in <b>0.27 s</b> on a 3440x1440 monitor</li>
    </ul>
  </div>
  <div class="card native">
    <h3>Why Go and pion</h3>
    <ul>
      <li>pion: pure-Go WebRTC with RTP control and simulcast</li>
      <li>Live bitrate changes and a keyframe on demand</li>
      <li>One <code>MediaBackend</code> interface per OS</li>
      <li>Controlled from the web, through the cloud</li>
    </ul>
  </div>
</div>

<p class="note">libwebrtc was ruled out: it would give about the browser's own result, and the point of the helper is to beat it with hardware encoders and per-app audio.</p>

---

<span class="eyebrow">A stream's life</span>

## Seven steps, and the slow ones happen before the click

<div class="fig"><img src="slides-assets/stream-lifecycle.png" alt="1 pair once with a device code; 2 go live from the web through the user hub; 3 publish one simulcast track; 4 the viewer pre-connects; 5 a 150 ms hover takes a slot and pulls the q layer; 6 the click switches to f and the SFU's PLI makes the helper send a keyframe; 7 leave with close and sendBeacon." style="width: 1040px; margin: 0 auto;" /></div>

---

<span class="eyebrow">Pairing and going live</span>

## The helper is paired once, then driven from the web page

<div class="steps">
  <div class="step"><span class="n">1</span><span class="t">A code on screen</span><span class="d">The helper asks for a code, like <code>gh auth login</code> (RFC 8628).</span></div>
  <div class="step"><span class="n">2</span><span class="t">Confirmed in the browser</span><span class="d">The signed-in person approves "this PC".</span></div>
  <div class="step"><span class="n">3</span><span class="t">A device token</span><span class="d">In the OS keychain. The server keeps only its SHA-256.</span></div>
  <div class="step key"><span class="n">4</span><span class="t">Go live</span><span class="d">Web → UserHubDO → helper: list sources, start, stop, preset.</span></div>
</div>

<p class="note">No local port, so no website can talk to the helper, and the stream can be stopped from another device, like a phone. Source-picker thumbnails reach only the person's own tabs and are never stored.</p>

---

<span class="eyebrow">Publishing</span>

## One track, three layers, and the viewer picks one

<table>
  <thead><tr><th>Layer</th><th>Resolution and fps</th><th>Bitrate</th></tr></thead>
  <tbody>
    <tr><td><code>f</code>, high</td><td>As the preset, up to 1440p60</td><td>As the preset (13 Mbps platform default ceiling)</td></tr>
    <tr><td><code>h</code>, medium</td><td>720p60</td><td>3–5 Mbps</td></tr>
    <tr><td><code>q</code>, low</td><td>480p30</td><td>0.8–1.5 Mbps</td></tr>
  </tbody>
</table>

<p class="note"><b>One <code>tracks/new</code> with three encodings.</b> "Automatic" runs in the viewer from <code>getStats()</code>, starts on the high layer and switches with <code>tracks/update</code>: a median of <b>311 ms</b>, no renegotiation, no visible freeze. The SFU's own switching started viewers on the low layer for 20–40 s, so it is not used. Only the layer received is billed.</p>

---

<span class="eyebrow">First frame</span>

## Connect before the click, pull on hover

<div class="stats">
  <div class="stat"><span class="num">2.19 s</span><span class="lbl">click, then connect, from the edge (Phase 0)</span></div>
  <div class="stat"><span class="num">0.96 s</span><span class="lbl">session already connected, pull on click (local)</span></div>
  <div class="stat key"><span class="num">0.36 s</span><span class="lbl">pull on hover, click to first frame (local)</span></div>
</div>

<p class="note"><b>Why:</b> the SFU's API alone cost about 1.1 s of the 2.19 s. The room page now connects one SFU session per viewer while the grid shows, and a 150 ms hover pulls the 480p layer, so the click only switches layers. Medians of 20 runs with a 2 s hover; the ~350 ms floor is the cold dev page itself.</p>

---

<span class="eyebrow">Slots and the queue</span>

## Watching takes a slot, and slots are leases

<div class="grid g2">
  <div class="tile key"><h4>A lease, not a counter</h4><p><code>slot.request</code> → <code>slot.granted</code>, renewed every 10 s, 30 s lease. A vanished viewer frees it within 30 s.</p></div>
  <div class="tile"><h4>Checked before the SFU</h4><p>The <code>slotId</code> travels with <code>subscribe</code>. The RoomDO counts one event at a time, so no races.</p></div>
  <div class="tile"><h4>A queue when full</h4><p>Members before guests, then first come. An offered slot waits 30 s for the next person.</p></div>
  <div class="tile"><h4>A clean exit</h4><p><code>pagehide</code> closes the connection and sends a beacon, so the Worker closes the tracks. Without it, ~10–15 s more is billed.</p></div>
</div>

<p class="note">A hover holds a real slot too, released 5 s after the pointer leaves (20 s at most), so the worst case stays slots × bitrate × time.</p>

---

<span class="eyebrow">Keyframes</span>

## Every PLI gets an IDR, so joining never waits for a GOP

<div class="stats">
  <div class="stat"><span class="num">3.4 s</span><span class="lbl">media part of first frame when waiting for the next GOP</span></div>
  <div class="stat key"><span class="num">0.14 s</span><span class="lbl">with an IDR forced on every PLI</span></div>
  <div class="stat"><span class="num">13 ms</span><span class="lbl">from the request to the IDR leaving NVENC (median)</span></div>
</div>

<p class="note">The SFU does not ask for a keyframe on its own when someone joins: it relays the viewer's PLI, about one per second per track. The helper rate-limits and coalesces them. Keyframe size is bounded by the VBV: 64 KB at 1080p60 in the helper's doctor, up to ~200 KB on noise with a 250 ms VBV.</p>

---

<span class="eyebrow">Identity and access</span>

## Reaching the site gives access to nothing

<div class="fig"><img src="slides-assets/access-layers.png" alt="Discord or a 15-minute magic link create a session stored as a SHA-256 in D1, then a platform ban check; then space membership by invite, the role, the room rules, and can() on every action in the Worker and the RoomDO." style="width: 1120px; margin: 0 auto;" /></div>

<p class="note">Sign-up is invite-only by default. A banned identity is kept only as a SHA-256, so the same Discord account or e-mail cannot sign up again.</p>

---

<span class="eyebrow">Roles</span>

## One <code>can()</code> function, tested against the matrix

<table>
  <thead><tr><th>Action</th><th>Owner</th><th>Admin</th><th>Member</th><th>Guest</th></tr></thead>
  <tbody>
    <tr><td>Watch</td><td class="ok">Yes</td><td class="ok">Yes</td><td class="ok">Yes</td><td class="ok">Rooms granted</td></tr>
    <tr><td>Stream</td><td class="ok">Yes</td><td class="ok">Yes</td><td class="ok">Yes</td><td class="no">Only when granted</td></tr>
    <tr><td>Create a quick room</td><td class="ok">Yes</td><td class="ok">Yes</td><td class="ok">Yes</td><td class="no">No</td></tr>
    <tr><td>Create a fixed room</td><td class="ok">Yes</td><td class="ok">Yes</td><td class="no">No</td><td class="no">No</td></tr>
    <tr><td>Invite members</td><td class="ok">Yes</td><td class="ok">Yes</td><td class="no">No</td><td class="no">No</td></tr>
    <tr><td>Change roles</td><td class="ok">Yes</td><td class="ok">Up to member</td><td class="no">No</td><td class="no">No</td></tr>
    <tr><td>Delete the space</td><td class="ok">Yes</td><td class="no">No</td><td class="no">No</td><td class="no">No</td></tr>
  </tbody>
</table>

<p class="note">Above the spaces sits the <b>platform admin</b>: the ceilings, every space's usage, and a platform-wide ban. Nobody grants a permission they don't have, and every change goes to the audit log.</p>

---

<span class="eyebrow">Media, measured</span>

## About 100 ms behind the streamer's screen

<div class="stats">
  <div class="stat key"><span class="num">102 ms</span><span class="lbl">glass to glass, median, 1080p60 (p95 115 ms; 1440p60: 91 ms)</span></div>
  <div class="stat"><span class="num">60.0 fps</span><span class="lbl">at 1080p and 1440p, 0 frames dropped, 0 packets lost</span></div>
  <div class="stat"><span class="num">96.3</span><span class="lbl">VMAF for code and text at 1080p60, 8 Mbit/s (98.3 at 1440p60, 12 Mbit/s)</span></div>
</div>

<p class="note">Phase 0, one machine (RTX 4080, KDE Wayland) on a home link in Brazil. 1080p60 used 14 % of one CPU core and 7 % of NVENC. With lip sync on, 166 ms. <b>Weak spot:</b> fast full-screen motion with fine texture scores 50–57, soft at these bitrates.</p>

---

<span class="eyebrow">Costs</span>

## Egress is the only bill that grows

<div class="stats">
  <div class="stat"><span class="num">1,000 GB</span><span class="lbl">free each month, SFU and TURN together; uploads are free</span></div>
  <div class="stat"><span class="num">$0.05</span><span class="lbl">per GB above it. Cloudflare bills and never blocks</span></div>
  <div class="stat key"><span class="num">~20 h</span><span class="lbl">of a full stream in the free tier: 6 viewers at 12 Mbit/s</span></div>
</div>

<p class="note"><b>The model:</b> billed egress ran 1.4–1.6× what Chrome counts, and each short viewer session cost ~17.6 MB. Until that is explained, the calculator and the meter use <b>1.5× the layer bitrate plus ~15 MB per join</b>, and reconcile with Cloudflare's per-minute usage data (~2 minutes behind).</p>

---

<span class="eyebrow">Brakes</span>

## The app brakes before the bill does

<div class="fig"><img src="slides-assets/cost-brakes.png" alt="Monthly limit bar: warning at 70 percent, economy mode at 90 percent, new streams blocked at 100 percent. Per-viewer brakes: viewer slots, hidden tab stops media after 60 s, idle viewer asked after 2 h, thumbnails instead of video." style="width: 1120px; margin: 0 auto;" /></div>

<p class="note">The admin picks the monthly limit: the free 1,000 GB, 1,500, 2,000, 5,000, a custom number, or unlimited.</p>

---

<span class="eyebrow">Security and privacy</span>

## Secrets stay in the Worker, and nothing is recorded

<div class="grid g3">
  <div class="tile key"><h4>Secrets in one place</h4><p>SFU and TURN secrets only in the Worker. TURN credentials are short-lived.</p></div>
  <div class="tile"><h4>Hashes, not tokens</h4><p>Sessions, device tokens, invites and banned identities are stored as SHA-256.</p></div>
  <div class="tile"><h4>Private thumbnails</h4><p>Private R2, served after <code>can()</code> on every request, deleted on pause and at the end.</p></div>
  <div class="tile"><h4>Dev login stays local</h4><p><code>DEV_AUTH</code> works only on localhost, and the setup refuses to deploy it.</p></div>
  <div class="tile"><h4>CSRF and audit</h4><p>Writes must come from the app's origin. Role and permission changes are audited.</p></div>
  <div class="tile"><h4>LGPD deletion</h4><p>Personal rows deleted, the user row a tombstone, audit rows anonymized.</p></div>
</div>

---

<span class="eyebrow">Self-hosting</span>

## One command builds an instance in your own account

<div class="steps">
  <div class="step"><span class="n">1</span><span class="t">Accounts</span><span class="d">Cloudflare (R2 asks for a card, $0 in its free tier), plus Discord or Resend.</span></div>
  <div class="step"><span class="n">2</span><span class="t"><code>pnpm run setup</code></span><span class="d">Your domain or workers.dev. <code>--check</code> and <code>--dry-run</code> first.</span></div>
  <div class="step"><span class="n">3</span><span class="t">Claim it</span><span class="d">First login plus the install code makes you the platform admin.</span></div>
  <div class="step key"><span class="n">4</span><span class="t">Onboarding</span><span class="d">Quality, slots and the limit with a live cost calculator, then invites.</span></div>
</div>

<p class="note">The setup creates D1, R2, the Realtime app, the TURN key and the secrets, applies migrations and deploys. It is safe to run again. Everything that makes the instance yours lives in git-ignored files. Guide: <code>docs/self-host.md</code>.</p>

---

<span class="eyebrow">What's next</span>

## Planned next

<div class="grid g3">
  <div class="tile key"><h4>macOS, then Windows</h4><p>ScreenCaptureKit through a Swift sidecar; Windows last, one more backend.</p></div>
  <div class="tile"><h4>Open source</h4><p>AGPL-3.0, a public repository, signed helper releases.</p></div>
  <div class="tile"><h4>Voice polish (V3)</h4><p>Voice, text and cameras are in. Next: ducking the stream under voice, join and leave sounds.</p></div>
  <div class="tile"><h4>Measure 120 fps</h4><p>Game 120 and Max 120 are in, off by default. Real-stream tuning is next.</p></div>
  <div class="tile"><h4>Remote control</h4><p>Mouse, optionally keyboard, with consent per person and a panic shortcut.</p></div>
  <div class="tile"><h4>A mobile app, maybe</h4><p>If built: React Native with <code>react-native-webrtc</code>.</p></div>
</div>

---

<span class="eyebrow">Honest limits</span>

## What is not proven yet

<table>
  <thead><tr><th>Limit</th><th>Where it stands</th></tr></thead>
  <tbody>
    <tr><td>macOS and Windows</td><td>No capture code yet. Windows is deliberately last.</td></tr>
    <tr><td>AMD and Intel GPUs</td><td>The VA-API encoder is written but untested on that hardware.</td></tr>
    <tr><td>iPhone</td><td>WebKit's autoplay needed a "Tap to unmute" fallback; an intermittent keyframe loop was seen on one device.</td></tr>
    <tr><td>SFU API latency</td><td>~1.1 s per click-then-connect, measured from one region (GRU). Hover hides it.</td></tr>
    <tr><td>Congestion control</td><td>pion's estimate froze under a 200 ms queue with NACK. Needs a real-link test.</td></tr>
    <tr><td>Billing overheads</td><td>1.4–1.6× and ~17.6 MB per join are measured, not explained.</td></tr>
    <tr><td>Not a full Discord</td><td>No direct messages, bots, push or native mobile app yet; no side-by-side test against Discord.</td></tr>
  </tbody>
</table>

---

<!-- _class: lead closing -->
<!-- _paginate: false -->

<span class="eyebrow">AGPL-3.0 · Cloudflare Realtime · Go</span>

# Openlive

<p class="deck">Every number in this deck has its source in <code>docs/architecture/evidence.md</code>.</p>

<p class="ask">Which part would you take on first: macOS capture, AMD testing, or the egress overheads?</p>

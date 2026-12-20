# 0007. End-to-end encryption: a later, optional per-room feature

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 7; §14 "Criptografia"

## Context

WebRTC always encrypts in transit (DTLS-SRTP), and HTTPS/WSS cover the rest. But an SFU decrypts
and forwards media, so Cloudflare can see the content.

## Decision

End-to-end encryption comes in a **later phase**, **optional per room**. Frames would be encrypted
by the sender and decrypted by the receiver (Insertable Streams / SFrame), with the SFU forwarding
the payload without understanding it. For quick rooms the key travels in the link fragment
(`#k=...`), which browsers never send to the server; the helper receives it through the local
`openlive://` scheme. For fixed rooms, key management between members is harder; MLS is to be
evaluated later.

## Consequences

- v1 relies on transport encryption only.
- Encrypted frames rule out some server-side features, and the CPU cost must be measured before
  turning it on.

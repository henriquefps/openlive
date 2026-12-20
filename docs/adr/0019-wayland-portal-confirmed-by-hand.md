# 0019. Wayland tests: the portal dialog is confirmed by hand during development

- Status: Accepted
- Date: 2026-10-25
- Source: PLANO.md §26 decision 19; §9.3

## Context

On Wayland, the xdg-desktop-portal shows a source picker that needs a click on the machine itself.
The Linux test machine is reached over SSH, where nobody can click.

## Decision

**During development**, Henrique confirms the portal dialog on the machine when a test asks for it.
**Later**, the portal restore token avoids asking again (where the compositor supports it), and a
virtual graphical session runs automated tests in CI.

## Consequences

- Linux capture tests are not fully automated until the CI session exists.

## Evidence

Phase 0 P4 ([report §2](../phase0-report.md#p4-wayland-capture-nvenc-and-per-app-audio)): on KDE the restore token works (no dialog, Start in 4–13 ms)
and rotates on every Start, but it can silently restore a different output if the original is gone.
The report proposes saving the rotated token after every Start and always showing what is being
shared (report §3, change 7; §4, risk 4).

# Script Wars 2026 — Chintan Mange

Five pure-vanilla HTML/CSS/JavaScript builds (no libraries, no frameworks, no build step),
one per official Script Wars 2026 mission. Open the [landing page](index.html) or jump
straight to a mission below.

| # | Mission | Live demo | What it does |
|---|---------|-----------|--------------|
| 01 | CadenceLock (Lite) — 100 pts | `01-cadence-lock/` | Keystroke-dynamics auth: `performance.now()` rhythm profile enrolled 3×, verified against a tolerance slider with live expected-vs-actual bars. Paste blocked, key-repeat ignored, Backspace-safe. |
| 02 | PixelReplay — 100 pts | `02-pixel-replay/` | 16×16 DOM-grid pixel studio: delegation drag-painting, stroke-grouped Undo/Redo (redo branch cleared on edit), Ctrl+Z/Y, time-lapse Replay at 1×/2×/4×, autosaves to `localStorage`. |
| 03 | PortalTab (2-Window) | `03-portal-tab/` | One ball shared between two browser windows via `BroadcastChannel`. Click **Open 2nd window**, place windows side by side edge-to-edge, flick the ball through the glowing portal edge — vertical position + velocity preserved, heartbeat fallback to a solid wall. |
| 04 | LogStream 50K (Lite) | `04-logstream-50k/` | Virtualized log inspector: 50,000 generated logs + live stream, never more than ~60 DOM rows (live counter in the header). Pause, level filters, keyword search with Prev/Next match jumps, sticky-bottom + Jump to Latest. |
| 05 | GateCraft (Lite) — 400 pts | `05-gatecraft/` | SVG logic simulator: AND/OR/NOT/XOR + Toggle + LED, drag/snap, pin-to-pin wiring, double-buffered tick engine (feedback settles without recursion), Play/Single-step/speed, Half Adder + SR-Latch (NOR) presets, JSON save/load. |

## Run locally

Any static server works, e.g. from this folder:

```
python -m http.server 8767
# then open http://127.0.0.1:8767/
```

## Notes

- All state is client-side (`localStorage`, distinct key per app) — no backend, no tracking.
- PortalTab needs two windows of the same browser on the same origin (`BroadcastChannel`);
  a single window shows clear "waiting for second window" guidance and wall bounces.
- LogStream renders exclusively via `textContent` (XSS-safe).

Built solo for Script Wars 2026 by Chintan Mange (DJSCE, Mumbai).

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

## Task #05 GateCraft — README questions (from the official brief)

Screenshot: `.playwright-mcp/gatecraft-goa.png` in the workspace (Half Adder preset loaded,
toolbar in the GoaBuilds style, board with AND/LED path visible).

**Q1 — Walk through two ticks of the SR-Latch in `stepSimulation` terms; what breaks without a second buffer?**
GateCraft's engine is `step()` in `05-gatecraft/app.js`. Every tick it (1) computes a fresh
`next = {}` object: for each component it reads inputs via `inputValue(comp, pin)`, which follows
the wire to `outValue(fromId)` — i.e. each gate reads the **previous tick's committed `c.out`** —
and writes the new result into `next[c.id]`; then (2) commits all values at once
(`state.comps.forEach(c => c.out = next[c.id])`). Toggles keep their own `c.out`.
Example (NOR SR-Latch preset, after pulsing S=1): tick 1 computes `o2.next = OR(s.out=1, n1.out=0) = 1`,
`n2.next = NOT(o2.out=0) = 1` (Qbar still 1 — transient), `n1.next = NOT(o1.out=1) = 0`; tick 2 then
reads those committed values: `o1.next = OR(r.out=0, n2.out=1) = 1`, `n1.next = NOT(o1.out=1) = 0`,
`o2.next = OR(1, n1.out=0) = 1`, `n2.next = NOT(o2.out=1) = 0` → Q=1, Qbar=0, settled.
If gates updated `c.out` in place, later gates in the same tick would read **new** values while
earlier ones read old values — the result would depend on iteration order, the cross-coupled pair
would race/collapse (both outputs snapping to the same state during Hold), and a naive recursive
`getOutput()` version would loop forever on the feedback wires and overflow the stack. The
double buffer gives every gate simultaneous, previous-tick semantics, so feedback settles over
ticks instead of recursing.

**Q2 — Deleting a gate with 3 wires: what is cleaned up? How do imported IDs not clash?**
`deleteSelected()` handles both kinds of selection. For a component it (a) removes it from
`state.comps`, (b) removes **every** wire touching it — both as source (`w.from.comp === id`) and
as target (`w.to.comp === id`) — so no dangling SVG paths remain, (c) clears `selected`, then
`saveLocal()` + `render()` redraws wires/components from state, so state and screen stay in sync.
Components and wires get IDs from one monotonic counter: `addComp`/`addWire` use `"c" + state.seq++`
/ `"w" + state.seq++`. `serialize()` persists `seq` alongside comps/wires, and `loadData()`
restores `state.seq = d.seq || 100` after replacing the board — so the next placed component
continues past every imported ID instead of reusing one. `loadData` also validates the shape
(`comps`/`wires` arrays) before applying anything.

## Task #02 PixelReplay — README questions (from the official brief)

**Q1 — What exactly is pushed to the undo stack for a 5-cell drag, and how is the original color protected if the pointer revisits a cell?**
Nothing per-cell is pushed mid-drag. During the drag, changes collect in a `Map` keyed by cell
index: the first time a cell is touched we record its `before` color once; later touches of the
same cell only update `after`. On pointer-up the whole Map is committed as **one** action
(`{changes: [{index, before, after}, …]}`) onto `undoStack` (with `redoStack = []`), so one Undo
reverses the entire stroke and revisiting a cell can never overwrite its original color.

**Q2 — Does Replay read `undoStack` or a separate log? What happens if speed changes or Clear is hit mid-replay?**
Replay snapshots the current `undoStack` action list at playback start (a separate playback
queue derived from it), clears the board, then re-applies each recorded action's `after` values
in order using `setTimeout` at `600ms ÷ speed`. Speed is read when the replay starts; all editing
controls are disabled and grid input is locked during playback, and the handlers also guard on
the playing flag — so Clear (and any other edit) cannot occur mid-replay, and the queue cannot be
mutated under the player. When playback finishes, controls re-enable with the final board intact.

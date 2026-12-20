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

![GateCraft — Half Adder preset loaded](screenshots/gatecraft.png)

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

![PixelReplay — GoaBuilds tracks-card style](screenshots/pixelreplay.png)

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

**Optional stories also implemented (all tasks):** CadenceLock — Normalized Rhythm Mode toggle (interval ratios vs strict ms) + last-5 Attempt History in `localStorage`. PixelReplay — Export PNG **and Export Replay Video** (`canvas.captureStream` + `MediaRecorder`, records the stroke sequence to `.webm` — the motion the PNG can't keep). PortalTab — vertical (top/bottom) handoffs for stacked windows, plus clean `beforeunload` teardown. LogStream — `.* Regex` search mode with compiled-pattern caching and invalid-pattern handling. GateCraft — Clock Pulse component (4-tick square wave) alongside the presets.

## Task #01 CadenceLock — README questions (from the official brief)

![CadenceLock — enroll/verify screen](screenshots/cadence-lock.png)

**Q1 — Type 5 letters, Backspace twice, then hold Shift for a capital: how do timestamps stay synced?**
All capture goes through one listener, `els.capture.addEventListener('keydown', …)` in
`01-cadence-lock/app.js`. Held-key repeats are dropped first (`if (e.repeat) { e.preventDefault(); return; }`),
as are Ctrl/Meta/Alt chords. Backspace never reaches the recording path: it calls
`popLastTiming()`, which pops `chars`, `timestamps`, **and** `intervals` together — so the next
keypress measures its interval from the new last timestamp, with no off-by-one. Only
`e.key.length === 1` events are recorded: `now = performance.now()`, push
`now - timestamps[timestamps.length-1]` to `intervals`, then push `now`/`e.key`.
The Shift keydown itself has `e.key === "Shift"` (length > 1), so it is ignored and **does not
move the clock**; the capital letter arrives as its own single-char keydown (`"A"`) and is timed
normally. Paste is blocked on the `paste` event. Finally, `saveEnrollAttempt()`/`verifyAttempt()`
reject any attempt where `intervals.length !== text.length - 1 || chars.join('') !== text`, so a
desynced attempt can never be scored.

**Q2 — Saved gap 200ms, typed 300ms: exact score? What does the tolerance slider change?**
In `verifyAttempt()` each interval is scored independently:
`relPct = |act - exp| / max(exp,1) × 100` → `|300-200|/200×100 = 50` → the per-interval
`score = max(0, 100 - relPct) = 50`. The headline similarity is the mean of all interval scores.
Grant requires the text to match **and** `similarity >= threshold` where
`threshold = 100 - tolerance`. The slider's `input` listener updates the `tolerance` variable and
both labels live (±% and the numeric threshold); the same tolerance also drives the per-interval
`within` flags (green/red bars). So dragging ±35% → threshold 65 denies a 50; dragging to ±50%
→ threshold 50 grants it (text still must match exactly).

## Task #03 PortalTab — README questions (from the official brief)

![PortalTab — waiting-for-second-window HUD](screenshots/portal-tab.png)

**Q1 — Exact BroadcastChannel values on crossing; how is Y adjusted when Window B sits lower?**
Two message types. Heartbeat (every 400ms): `{type:"bounds", bounds:{id, born, active, x:screenX,
y:screenY, w:outerWidth, h:outerHeight, ts}}`. Handoff (once): `{type:"transfer", to:<peerId>,
ball:{y, vx, vy, fromRight}}`. The Y math is screen-space both ways: the sender computes its
global screen Y, `gy = ball.y + chromeTop()` (`chromeTop() = outerHeight - innerHeight`), and
sends `y = gy - peer.y` (peer `screenY` from its bounds) — that is the ball's Y in the receiver's
outer-window coordinate space, so a lower Window B (larger `screenY`) correctly receives a smaller
offset. The receiver converts back to canvas space in `channel.onmessage`:
`ball.y = clamp(d.ball.y - chromeTop(), R, canvas.height - R)`, enters at the opposite edge
(`R+2` or `width-R-2`), and copies `vx`/`vy` unchanged. Peer adjacency is checked from bounds:
vertical overlap ≥ 60px and the peer's edge within 90px of mine, with heartbeats older than
1.5s expired (portal reverts to a solid wall).

**Q2 — The exact portal frame: how are duplicate handoffs/balls prevented?**
Physics runs in one `requestAnimationFrame` `frame()` loop, gated on this window owning the ball
(`active`). On the crossing frame (`ball.x > width - R` with a live right neighbour, delivery
elsewhere symmetric), the code posts the single `transfer` message and **immediately** calls
`loseBall()` → `active = false`. Because the whole physics block is `if (active && …)`, the
crossing condition cannot fire again next frame — exactly one message, and the sender draws no
ball ("ball is in the other window") instead of respawning a clone. The receiver only activates on
a message addressed to its own ID (`d.to === ID`) and sets a 0.25s spawn cooldown. Two-owner
starts are prevented by the born-timestamp yield: a younger window that hears an elder's bounds
cedes ownership. If the owner later closes, the eldest surviving inactive window reclaims after
1.6s with no peer claiming `active` — or instantly via the **Reset / Spawn ball** button.

## Task #04 LogStream 50K — README questions (from the official brief)

![LogStream — 50K logs, virtualized rows](screenshots/logstream.png)

**Q1 — How are `.log-row` elements updated on scroll; why can the count never exceed 60?**
It re-renders the visible slice (no fixed pool): `render()` is rAF-throttled, computes
`start = max(0, floor(scrollTop / ROW_H) - OVERSCAN)` and
`end = min(filtered.length, start + MAX_ROWS)` with `MAX_ROWS = 56`, plus a hard clamp
(`if (end - start > MAX_ROWS) end = start + MAX_ROWS`). It builds that slice in a
`DocumentFragment` (rows are built with `textContent` only) and swaps it in with
`rowsEl.replaceChildren(frag)`. The DOM therefore holds `end - start ≤ 56` rows by construction —
zooming out grows `clientHeight` (fewer start rows) but `end` is still capped 56 past `start`, so
`document.querySelectorAll('.log-row').length` can never pass 60 (the header shows this live
counter; typical value ~26). The spacer div keeps full `filtered.length × ROW_H` scrollbar height.

**Q2 — Sticky scroll vs. user scroll-up; how does Next Match land exactly under a filter?**
One boolean, `state.pinned`, arbitrates. The stream interval (5 logs / 200ms = 25/s) appends,
grows the spacer, and only `if (state.pinned)` sets `vp.scrollTop = vp.scrollHeight`. The scroll
listener recomputes `atBottom = scrollTop + clientHeight >= scrollHeight - 4` on every scroll
event: the programmatic jump lands exactly at the bottom, so `atBottom` stays true and the pin
survives; a genuine user scroll-up makes it false, which unpins and reveals **Jump to Latest ↓**.
`Pause` stops the interval from generating at all (not just rendering). Filtering: `matches(log)`
applies level **and** keyword together — `rebuildFiltered()` filters the full history through it,
and live arrivals are pushed only if they still match. `findMatches()` collects matching indices
**in the filtered array**, and `jump()` sets `scrollTop = matchIdx × ROW_H - clientHeight/2`;
since the spacer height is `filtered.length × ROW_H`, a filtered index maps directly to pixels,
so Next/Prev land on the exact row with the highlight rendered from `state.matchIdx`.

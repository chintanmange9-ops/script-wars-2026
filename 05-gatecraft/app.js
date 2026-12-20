// GateCraft — fixed-grid digital logic simulator (vanilla JS + SVG).
// Tick engine: every tick computes ALL next values from the previous tick's snapshot
// (double-buffered), so feedback loops like an SR-Latch settle iteratively — no recursion, no stack overflow.
(function () {
  "use strict";
  var GRID = 32, W = 960, H = 600;
  var DEFS = {
    AND:    {ins: ["A", "B"], label: "AND"},
    OR:     {ins: ["A", "B"], label: "OR"},
    NOT:    {ins: ["A"], label: "NOT"},
    XOR:    {ins: ["A", "B"], label: "XOR"},
    TOGGLE: {ins: [], label: "INPUT"},
    CLOCK: {ins: [], label: "CLOCK"},
    LED:    {ins: ["in"], label: "LED"}
  };
  var state = {comps: [], wires: [], seq: 1, tick: 0, playing: false, speed: 8, timer: null};
  var selected = null;   // {kind:'comp'|'wire', id}
  var wiring = null;     // {fromId, x, y} temp wire start

  var board = document.getElementById("board");
  var wiresG = document.getElementById("wires");
  var compsG = document.getElementById("comps");
  var NS = "http://www.w3.org/2000/svg";
  function el(tag, attrs) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  function compById(id) { return state.comps.find(function (c) { return c.id === id; }); }
  function snap(v) { return Math.round(v / GRID) * GRID; }
  function outValue(compId) { var c = compById(compId); return c ? c.out : 0; }
  function inputValue(comp, pin) {
    var w = state.wires.find(function (x) { return x.to.comp === comp.id && x.to.pin === pin; });
    return w ? outValue(w.from.comp) : 0;
  }
  function pinPos(comp, pin) {
    if (pin === "out") return {x: comp.x + 88, y: comp.y + 30};
    var idx = DEFS[comp.type].ins.indexOf(pin);
    return {x: comp.x, y: comp.y + 18 + idx * 24};
  }

  // ---------- simulation tick ----------
  function step() {
    var next = {};
    state.comps.forEach(function (c) {
      var a = DEFS[c.type].ins.length > 0 ? inputValue(c, DEFS[c.type].ins[0]) : 0;
      var b = DEFS[c.type].ins.length > 1 ? inputValue(c, DEFS[c.type].ins[1]) : 0;
      switch (c.type) {
        case "AND": next[c.id] = a & b; break;
        case "OR": next[c.id] = a | b; break;
        case "NOT": next[c.id] = a ^ 1; break;
        case "XOR": next[c.id] = a ^ b; break;
        case "TOGGLE": next[c.id] = c.out; break;
        case "CLOCK": next[c.id] = (state.tick % 4) < 2 ? 1 : 0; break;   // 4-tick square wave: 2 HIGH, 2 LOW
        case "LED": next[c.id] = a; break;
      }
    });
    state.comps.forEach(function (c) { c.out = next[c.id] || 0; });   // commit all at once (double buffer)
    state.tick++;
    document.getElementById("tickCount").textContent = "tick " + state.tick;
    render();
  }

  // ---------- rendering ----------
  function wirePath(w, tempEnd) {
    var from = compById(w.from.comp);
    var to = compById(w.to.comp);
    if (!from || !to) return "";
    var p1 = pinPos(from, "out"), p2 = tempEnd || pinPos(to, w.to.pin);
    var dx = Math.max(40, Math.abs(p2.x - p1.x) / 2);
    return "M " + p1.x + " " + p1.y + " C " + (p1.x + dx) + " " + p1.y + ", " + (p2.x - dx) + " " + p2.y + ", " + p2.x + " " + p2.y;
  }
  function render() {
    wiresG.innerHTML = "";
    state.wires.forEach(function (w) {
      var p = el("path", {d: wirePath(w), class: "wire" + (selected && selected.kind === "wire" && selected.id === w.id ? " sel" : ""),
        stroke: outValue(w.from.comp) ? "#3ddc97" : "#5b6b82"});
      p.addEventListener("pointerdown", function (ev) { ev.stopPropagation(); select({kind: "wire", id: w.id}); });
      p.addEventListener("dblclick", function (ev) { ev.stopPropagation(); state.wires = state.wires.filter(function (x) { return x.id !== w.id; }); selected = null; saveLocal(); render(); });
      wiresG.appendChild(p);
    });
    if (wiring) {
      var tmp = el("path", {d: wirePath({from: {comp: wiring.fromId}, to: {comp: wiring.fromId, pin: wiring.pin}}, wiring.cur), class: "wire temp", stroke: "#f5b544"});
      wiresG.appendChild(tmp);
    }
    compsG.innerHTML = "";
    state.comps.forEach(function (c) {
      var g = el("g", {class: "comp" + (selected && selected.kind === "comp" && selected.id === c.id ? " sel" : "")});
      g.dataset.id = c.id;
      var body = el("rect", {x: c.x, y: c.y, width: 88, height: 60, rx: 9, class: "comp-body"});
      g.appendChild(body);
      var label = el("text", {x: c.x + 44, y: c.y + 36, "text-anchor": "middle"});
      label.textContent = DEFS[c.type].label;
      g.appendChild(label);
      DEFS[c.type].ins.forEach(function (pin, i) {
        var p = pinPos(c, pin);
        var circ = el("circle", {cx: p.x, cy: p.y, r: 6, class: "pin", fill: "#9fb4d0"});
        circ.dataset.pin = pin; circ.dataset.comp = c.id; circ.dataset.kind = "in";
        g.appendChild(circ);
      });
      var op = pinPos(c, "out");
      var outCirc = el("circle", {cx: op.x, cy: op.y, r: 6, class: "pin", fill: c.out ? "#3ddc97" : "#5b6b82"});
      outCirc.dataset.pin = "out"; outCirc.dataset.comp = c.id; outCirc.dataset.kind = "out";
      g.appendChild(outCirc);
      if (c.type === "LED") {
        var lamp = el("circle", {cx: c.x + 44, cy: c.y + 34, r: 10, class: c.out ? "led-on" : "led-off", stroke: "#0b0f14", "stroke-width": "1.5", "pointer-events": "none"});
        lamp.style.transformBox = "fill-box"; lamp.style.transformOrigin = "center";
        if (c.out) { lamp.style.filter = "drop-shadow(0 0 10px #4ade80)"; }
        g.appendChild(lamp);
        label.setAttribute("y", c.y + 56);
      }
      if (c.type === "CLOCK") {
        var ct = el("text", {x: c.x + 44, y: c.y + 52, "text-anchor": "middle", "font-size": "11"});
        ct.textContent = c.out ? "1 · HI" : "0 · LO"; ct.style.fill = c.out ? "#4ade80" : "#9fb4d0";
        g.appendChild(ct);
      }
      if (c.type === "TOGGLE") {
        // Dedicated click target: a pill switch (flips on press, never starts a drag).
        label.setAttribute("y", c.y + 20);
        var sw = el("rect", {x: c.x + 24, y: c.y + 27, width: 40, height: 16, rx: 8, class: "toggle-switch",
          fill: c.out ? "#22c55e" : "#7d8aa0", stroke: "#050505", "stroke-width": "1.5"});
        sw.dataset.comp = c.id;
        g.appendChild(sw);
        var knob = el("circle", {cx: c.out ? c.x + 55 : c.x + 33, cy: c.y + 35, r: 6, class: "toggle-knob",
          fill: "#ffffff", stroke: "#050505", "stroke-width": "1.5", "pointer-events": "none"});
        g.appendChild(knob);
        var t = el("text", {x: c.x + 44, y: c.y + 57, "text-anchor": "middle", "font-size": "10"});
        t.textContent = c.out ? "1 · ON" : "0 · OFF"; t.style.fill = c.out ? "#4ade80" : "#9fb4d0";
        g.appendChild(t);
      }
      compsG.appendChild(g);
    });
  }
  function select(sel) { selected = sel; render(); }

  // ---------- pointer interactions ----------
  function svgPoint(ev) {
    var r = board.getBoundingClientRect();
    return {x: (ev.clientX - r.left) * W / r.width, y: (ev.clientY - r.top) * H / r.height};
  }
  var drag = null;
  board.addEventListener("pointerdown", function (ev) {
    var swEl = ev.target.closest ? ev.target.closest(".toggle-switch") : null;
    if (swEl) {
      ev.preventDefault();
      var tc = compById(swEl.dataset.comp);
      if (tc) { tc.out = tc.out ? 0 : 1; saveLocal(); render(); }
      return;
    }
    var pin = ev.target.closest ? ev.target.closest(".pin") : null;
    if (pin) {
      ev.preventDefault();
      if (pin.dataset.kind === "out") {
        var c = compById(pin.dataset.comp);
        wiring = {fromId: c.id, pin: "out", cur: pinPos(c, "out")};
        render();
      }
      return;
    }
    var gComp = ev.target.closest ? ev.target.closest(".comp") : null;
    if (gComp) {
      var comp = compById(gComp.dataset.id);
      select({kind: "comp", id: comp.id});
      if (comp.type === "TOGGLE" && !drag) { /* click handled below on pointerup without move */ }
      drag = {id: comp.id, moved: false, start: svgPoint(ev), ox: comp.x, oy: comp.y};
      try { board.setPointerCapture(ev.pointerId); } catch (e) {}
    } else {
      select(null);
    }
  });
  board.addEventListener("pointermove", function (ev) {
    var pt = svgPoint(ev);
    if (wiring) { wiring.cur = pt; render(); return; }
    if (drag) {
      var c = compById(drag.id);
      c.x = Math.max(0, Math.min(W - 88, snap(drag.ox + pt.x - drag.start.x)));
      c.y = Math.max(0, Math.min(H - 60, snap(drag.oy + pt.y - drag.start.y)));
      if (Math.hypot(pt.x - drag.start.x, pt.y - drag.start.y) > 6) drag.moved = true;
      render();
    }
  });
  board.addEventListener("pointerup", function (ev) {
    if (wiring) {
      var pinEl = document.elementFromPoint(ev.clientX, ev.clientY);
      var pin = pinEl && pinEl.closest ? pinEl.closest(".pin") : null;
      if (pin && pin.dataset.kind === "in" && pin.dataset.comp !== wiring.fromId) {
        addWire(wiring.fromId, pin.dataset.comp, pin.dataset.pin);
      }
      wiring = null; render(); saveLocal(); drag = null; return;
    }
    if (drag && !drag.moved) {
      var c = compById(drag.id);
      if (c && c.type === "TOGGLE") { c.out = c.out ? 0 : 1; saveLocal(); render(); }
    }
    drag = null; saveLocal();
  });

  function addWire(fromId, toId, toPin) {
    state.wires = state.wires.filter(function (w) { return !(w.to.comp === toId && w.to.pin === toPin); });
    state.wires.push({id: "w" + (state.seq++), from: {comp: fromId}, to: {comp: toId, pin: toPin}});
  }
  function addComp(type, gridX, gridY) {
    var c = {id: "c" + (state.seq++), type: type, x: snap(gridX), y: snap(gridY), out: 0};
    state.comps.push(c);
    return c;
  }
  document.querySelectorAll(".add").forEach(function (b) {
    b.onclick = function () {
      var used = state.comps.length;
      addComp(b.dataset.add, 96 + (used % 6) * 128, 64 + Math.floor(used / 6) * 128);
      saveLocal(); render();
    };
  });

  // ---------- controls ----------
  var playBtn = document.getElementById("playBtn");
  function setPlaying(on) {
    state.playing = on;
    playBtn.textContent = on ? "⏸ Pause" : "▶ Play";
    clearInterval(state.timer);
    if (on) state.timer = setInterval(step, 1000 / state.speed);
  }
  playBtn.onclick = function () { setPlaying(!state.playing); };
  document.getElementById("stepBtn").onclick = function () { setPlaying(false); step(); };
  var speedEl = document.getElementById("speed");
  speedEl.oninput = function () {
    state.speed = +speedEl.value;
    document.getElementById("speedVal").textContent = speedEl.value;
    if (state.playing) { clearInterval(state.timer); state.timer = setInterval(step, 1000 / state.speed); }
  };
  document.getElementById("deleteBtn").onclick = deleteSelected;
  function deleteSelected() {
    if (!selected) return;
    if (selected.kind === "comp") {
      state.comps = state.comps.filter(function (c) { return c.id !== selected.id; });
      state.wires = state.wires.filter(function (w) { return w.from.comp !== selected.id && w.to.comp !== selected.id; });
    } else {
      state.wires = state.wires.filter(function (w) { return w.id !== selected.id; });
    }
    selected = null; saveLocal(); render();
  }
  document.addEventListener("keydown", function (e) {
    if ((e.key === "Delete" || e.key === "Backspace") && selected && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      e.preventDefault(); deleteSelected();
    }
  });
  document.getElementById("clearBtn").onclick = function () {
    if (!confirm("Clear the whole board?")) return;
    state.comps = []; state.wires = []; state.tick = 0; selected = null;
    document.getElementById("tickCount").textContent = "tick 0";
    saveLocal(); render();
  };

  // ---------- save / load ----------
  function serialize() { return {comps: state.comps, wires: state.wires, seq: state.seq}; }
  function loadData(d) {
    // Validate everything BEFORE touching state, so a bad file can never
    // replace (and persist) a working board — the reporter's crash-loop case.
    if (!d || !Array.isArray(d.comps) || !Array.isArray(d.wires)) throw new Error("bad circuit file");
    var seen = {};
    d.comps.forEach(function (c) {
      if (!c || typeof c.id !== "string" || seen[c.id] || !DEFS[c.type] ||
          !isFinite(c.x) || !isFinite(c.y)) throw new Error("bad component in circuit file");
      seen[c.id] = true;
      c.x = snap(c.x); c.y = snap(c.y); c.out = c.out ? 1 : 0;
    });
    d.wires.forEach(function (w) {
      var to = w && w.to && d.comps.find(function (c) { return c.id === w.to.comp; });
      if (!w || !w.from || !seen[w.from.comp] || !to || DEFS[to.type].ins.indexOf(w.to.pin) < 0)
        throw new Error("bad wire in circuit file");
    });
    var maxId = 0;
    d.comps.concat(d.wires).forEach(function (x) {
      var m = x && typeof x.id === "string" && x.id.match(/(\d+)$/);
      if (m) maxId = Math.max(maxId, parseInt(m[1], 10));
    });
    state.comps = d.comps; state.wires = d.wires;
    state.seq = (Number.isSafeInteger(d.seq) && d.seq > maxId) ? d.seq : maxId + 1;
    selected = null; wiring = null; saveLocal(); render();
  }
  function saveLocal() {
    try {
      localStorage.setItem("gatecraft-board", JSON.stringify(serialize()));
      document.getElementById("status").textContent = "Auto-saved ✓";
    } catch (e) {
      document.getElementById("status").textContent = "Auto-save failed: " + e.message;
    }
  }
  document.getElementById("saveBtn").onclick = function () {
    var blob = new Blob([JSON.stringify(serialize(), null, 2)], {type: "application/json"});
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "gatecraft-circuit.json"; a.click();
    URL.revokeObjectURL(a.href);
    document.getElementById("status").textContent = "Saved gatecraft-circuit.json ✓ — check your Downloads folder";
  };
  function readFileText(f) {
    if (f.text) return f.text();
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result)); };
      r.onerror = function () { rej(r.error); };
      r.readAsText(f);
    });
  }
  document.getElementById("loadFile").onchange = function (e) {
    var input = e.target;
    var f = input.files && input.files[0]; if (!f) return;
    if (f.size > 2000000) {
      document.getElementById("status").textContent = "Load failed: file too large (max 2 MB)";
      input.value = "";
      return;
    }
    readFileText(f).then(function (t) {
      try {
        var d = JSON.parse(t);
        loadData(d);
        board.classList.remove("loaded");
        void board.getBoundingClientRect();   // restart the flash animation
        board.classList.add("loaded");
        document.getElementById("status").textContent =
          "Loaded ✓ " + f.name + " — " + state.comps.length + " components, " + state.wires.length + " wires";
      }
      catch (err) { document.getElementById("status").textContent = "Load failed: " + err.message; }
      input.value = "";   // allow re-selecting the same file later (change fires again)
    }).catch(function (err) {
      document.getElementById("status").textContent = "Load failed: " + (err && err.message ? err.message : err);
      input.value = "";
    });
  };

  // ---------- presets ----------
  document.getElementById("presetHalf").onclick = function () {
    state.comps = []; state.wires = []; state.tick = 0;
    var a = addComp("TOGGLE", 64, 160), b = addComp("TOGGLE", 64, 320);
    var xor = addComp("XOR", 320, 160), and = addComp("AND", 320, 320);
    var sum = addComp("LED", 640, 160), carry = addComp("LED", 640, 320);
    addWire(a.id, xor.id, "A"); addWire(b.id, xor.id, "B");
    addWire(a.id, and.id, "A"); addWire(b.id, and.id, "B");
    addWire(xor.id, sum.id, "in"); addWire(and.id, carry.id, "in");
    saveLocal(); render();
    document.getElementById("status").textContent = "Half Adder loaded — flip A/B, press Play or Single step.";
  };
  document.getElementById("presetLatch").onclick = function () {
    // SR-Latch from NOR pairs (active-high): Q = NOR(R, Qbar), Qbar = NOR(S, Q).
    // Top toggle = S, bottom toggle = R; top LED = Q, bottom LED = Qbar.
    state.comps = []; state.wires = []; state.tick = 0;
    var s = addComp("TOGGLE", 64, 128), r = addComp("TOGGLE", 64, 320);
    var o1 = addComp("OR", 256, 96), n1 = addComp("NOT", 416, 96);         // Q = NOT(OR(R, Qbar))
    var o2 = addComp("OR", 256, 288), n2 = addComp("NOT", 416, 288);       // Qbar = NOT(OR(S, Q))
    var q = addComp("LED", 640, 96), qb = addComp("LED", 640, 288);
    addWire(r.id, o1.id, "A"); addWire(n2.id, o1.id, "B"); addWire(o1.id, n1.id, "A");
    addWire(s.id, o2.id, "A"); addWire(n1.id, o2.id, "B"); addWire(o2.id, n2.id, "A");
    addWire(n1.id, q.id, "in"); addWire(n2.id, qb.id, "in");
    // Consistent power-on state (Q=0, Qbar=1) so idle Hold is stable from tick 1.
    o1.out = 1; o2.out = 0; n1.out = 0; n2.out = 1; q.out = 0; qb.out = 1;
    saveLocal(); render();
    document.getElementById("status").textContent = "SR-Latch (NOR, active-high) loaded — top toggle S pulses Q=1, bottom toggle R pulses Q=0, both 0 = Hold. Avoid S=R=1. Press Play or Single-step.";
  };

  // ---------- init ----------
  try {
    var savedBoard = JSON.parse(localStorage.getItem("gatecraft-board") || "null");
    if (savedBoard && savedBoard.comps && savedBoard.comps.length) loadData(savedBoard);
    else document.getElementById("presetHalf").click();   // welcome state: a working half adder
  } catch (e) {}
  render();
})();

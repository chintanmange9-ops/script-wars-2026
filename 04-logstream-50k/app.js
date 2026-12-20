// LogStream 50K — virtualized log inspector. Pure vanilla JS.
// Invariant: document.querySelectorAll('.log-row').length <= 60 at all times.
(function () {
  "use strict";
  var ROW_H = 24, MAX_ROWS = 56, OVERSCAN = 8;
  var LEVELS = ["INFO", "INFO", "INFO", "INFO", "DEBUG", "DEBUG", "WARN", "ERROR"];
  var SERVICES = ["api-gateway", "auth-service", "payments", "orders", "inventory", "cache", "worker", "scheduler"];
  var MSGS = {
    INFO: ["request completed", "user signed in", "job dispatched", "cache warmed", "config reloaded", "health check passed"],
    DEBUG: ["cache lookup hit", "retry budget consumed", "gc pause 12ms", "payload validated", "trace span closed"],
    WARN: ["slow query 812ms", "rate limit approaching", "connection pool at 80%", "retrying upstream call"],
    ERROR: ["upstream 502 from orders", "payment declined: insufficient funds", "failed to write audit log", "timeout after 3000ms"]
  };
  var seq = 0;
  function makeLog(ts) {
    var level = LEVELS[Math.floor(Math.random() * LEVELS.length)];
    var svc = SERVICES[Math.floor(Math.random() * SERVICES.length)];
    var msg = MSGS[level][Math.floor(Math.random() * MSGS[level].length)];
    return {id: seq++, ts: ts, level: level, svc: svc, msg: msg + " #" + seq};
  }

  // ---- data: 50,000 initial logs (generated in slices to avoid jank) ----
  var all = [], filtered = [];
  var state = {paused: false, pinned: true, level: "ALL", keyword: "", matchIdx: -1, matches: [], regex: false, re: null, reErr: false};
  var vp = document.getElementById("viewport");
  var spacer = document.getElementById("spacer");
  var rowsEl = document.getElementById("rows");

  // Optional (brief USER_STORIES): regex mode with invalid-pattern handling.
  // The pattern is compiled once per search change and cached in state.re.
  function compileRegex() {
    state.reErr = false;
    if (!state.regex || !state.keyword) { state.re = null; return; }
    try { state.re = new RegExp(state.keyword, "i"); }
    catch (e) { state.re = null; state.reErr = true; }
  }
  function textHit(log) {
    if (!state.keyword) return false;
    if (state.regex) return state.re ? state.re.test(log.msg + " " + log.svc) : false;
    return (log.msg + " " + log.svc).toLowerCase().indexOf(state.keyword) !== -1;
  }
  function updateMatchInfo() {
    if (!state.keyword) { $("#matchInfo").textContent = ""; return; }
    if (state.regex && state.reErr) { $("#matchInfo").textContent = "Invalid regex pattern"; return; }
    $("#matchInfo").textContent = state.matches.length + " match(es) — Next ↓ to jump";
  }
  function matches(log) {
    if (state.level !== "ALL" && log.level !== state.level) return false;
    if (state.keyword && !textHit(log)) return false;
    return true;
  }
  function rebuildFiltered() {
    filtered = (state.level === "ALL" && !state.keyword) ? all : all.filter(matches);
    state.matches = [];
    state.matchIdx = -1;
    $("#matchInfo").textContent = "";
    spacer.style.height = filtered.length * ROW_H + "px";
    render(true);
  }

  // ---- virtual rendering: only the visible slice (+overscan) ever exists in the DOM ----
  var rafQueued = false;
  function render(force) {
    if (rafQueued && !force) return;
    rafQueued = true;
    requestAnimationFrame(function () {
      rafQueued = false;
      var st = vp.scrollTop, vh = vp.clientHeight;
      var start = Math.max(0, Math.floor(st / ROW_H) - OVERSCAN);
      var end = Math.min(filtered.length, start + MAX_ROWS);
      if (end - start > MAX_ROWS) end = start + MAX_ROWS;
      var frag = document.createDocumentFragment();
      for (var i = start; i < end; i++) {
        var log = filtered[i];
        var row = document.createElement("div");
        var isHit = textHit(log);
        row.className = "log-row" + (i === state.matchIdx || isHit ? " match" : "");
        row.style.transform = "translateY(" + i * ROW_H + "px)";
        row.style.position = "absolute"; row.style.left = "0"; row.style.right = "0"; row.style.top = "0";
        var ts = document.createElement("span"); ts.className = "ts";
        ts.textContent = new Date(log.ts).toTimeString().slice(0, 8);
        var badge = document.createElement("span"); badge.className = "badge b-" + log.level; badge.textContent = log.level;
        var svc = document.createElement("span"); svc.className = "svc"; svc.textContent = log.svc;
        var msg = document.createElement("span"); msg.className = "msg"; msg.textContent = log.msg;   // textContent only — XSS-safe
        row.appendChild(ts); row.appendChild(badge); row.appendChild(svc); row.appendChild(msg);
        frag.appendChild(row);
      }
      rowsEl.replaceChildren(frag);
      updateStats();
    });
  }
  function updateStats() {
    $("#statTotal").textContent = all.length.toLocaleString();
    $("#statFiltered").textContent = filtered.length.toLocaleString();
    $("#statNodes").textContent = document.querySelectorAll(".log-row").length;
  }

  // ---- scroll: sticky bottom + virtual window ----
  vp.addEventListener("scroll", function () {
    var atBottom = vp.scrollTop + vp.clientHeight >= vp.scrollHeight - 4;
    if (!atBottom && state.pinned) { state.pinned = false; $("#jumpLatest").classList.remove("hidden"); }
    if (atBottom && !state.pinned) { state.pinned = true; $("#jumpLatest").classList.add("hidden"); }
    render();
  });
  $("#jumpLatest").onclick = function () {
    state.pinned = true;
    vp.scrollTop = vp.scrollHeight;
    $("#jumpLatest").classList.add("hidden");
    render();
  };

  // ---- controls ----
  $("#pauseBtn").onclick = function () {
    state.paused = !state.paused;
    this.textContent = state.paused ? "▶ Resume stream" : "⏸ Pause stream";
    var s = $("#streamState");
    s.textContent = state.paused ? "● PAUSED" : "● LIVE";
    s.className = state.paused ? "paused" : "live";
  };
  $("#levelFilters").addEventListener("click", function (e) {
    var b = e.target.closest("[data-level]"); if (!b) return;
    this.querySelectorAll(".lvl").forEach(function (x) { x.classList.toggle("active", x === b); });
    state.level = b.dataset.level;
    rebuildFiltered();
    findMatches();
    updateMatchInfo();
    if (state.pinned) vp.scrollTop = vp.scrollHeight;
  });
  $("#search").addEventListener("input", function () {
    state.keyword = this.value.trim().toLowerCase();
    compileRegex();
    rebuildFiltered();
    findMatches();
    updateMatchInfo();
    if (state.pinned) vp.scrollTop = vp.scrollHeight;
  });
  $("#regexBtn").onclick = function () {
    state.regex = !state.regex;
    this.classList.toggle("active", state.regex);
    this.setAttribute("aria-pressed", String(state.regex));
    compileRegex();
    rebuildFiltered();
    findMatches();
    updateMatchInfo();
    if (state.pinned) vp.scrollTop = vp.scrollHeight;
  };
  function findMatches() {
    state.matches = [];
    if (!state.keyword) return;
    for (var i = 0; i < filtered.length; i++) {
      if (textHit(filtered[i])) state.matches.push(i);
    }
  }
  function jump(dir) {
    findMatches();
    if (!state.matches.length){ $("#matchInfo").textContent = "no matches"; return; }
    state.matchIdx = dir > 0
      ? (state.matches.find(m => m > state.matchIdx) ?? state.matches[0])
      : ([...state.matches].reverse().find(m => m < state.matchIdx) ?? state.matches[state.matches.length - 1]);
    state.pinned = false; $("#jumpLatest").classList.remove("hidden");
    vp.scrollTop = state.matchIdx * ROW_H - vp.clientHeight / 2;
    $("#matchInfo").textContent = `match ${state.matches.indexOf(state.matchIdx) + 1}/${state.matches.length} · row ${state.matchIdx + 1}`;
    render(true);
  }
  $("#nextMatch").onclick = function () { jump(1); };
  $("#prevMatch").onclick = function () { jump(-1); };

  // ---- generation + live stream (25 logs/sec, batched) ----
  function seedInitial(n) {
    var now = Date.now();
    for (var i = 0; i < n; i++) all.push(makeLog(now - (n - i) * 40));
    filtered = all;
    spacer.style.height = filtered.length * ROW_H + "px";
    vp.scrollTop = vp.scrollHeight;
    render(true);
  }
  setInterval(function () {
    if (state.paused) return;
    for (var i = 0; i < 5; i++) {
      var log = makeLog(Date.now());
      all.push(log);
      if (matches(log)) filtered.push(log);
    }
    spacer.style.height = filtered.length * ROW_H + "px";
    if (state.pinned) vp.scrollTop = vp.scrollHeight;
    render();
  }, 200);

  function $ (s) { return document.querySelector(s); }
  seedInitial(50000);
})();

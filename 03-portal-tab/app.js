// PortalTab — two-window physics sandbox (BroadcastChannel).
// Checkpoint 1: bouncing ball + click-and-flick launching + peer discovery HUD.
// Checkpoint 2: side-by-side windows hand ONE ball through the shared edge
//               (vertical position + velocity preserved); glowing portal edges;
//               heartbeat timeout (~1.5s) reverts an edge to a solid wall.
// Single-ball ownership: only the owning window draws/simulates the ball.
// After a transfer the sender hides its ball until it comes back, the peer
// window closes (heartbeat expiry -> reclaim), or a younger window yields
// to the elder window that already owns the ball.
(function () {
  "use strict";
  var canvas = document.getElementById("stage");
  var ctx = canvas.getContext("2d");
  var ID = Math.random().toString(36).slice(2, 8);
  var BORN = Date.now();
  var R = 16;
  var ball = {x: 0, y: 0, vx: 180, vy: 120};
  var active = true;          // this window owns/simulates the ball
  var everReceived = false;   // became owner via a transfer at least once
  var inactiveSince = null;   // performance.now() when ownership was lost
  var drag = null;
  var peers = {};   // id -> {b, last}
  var channel = ("BroadcastChannel" in window) ? new BroadcastChannel("portaltab-sync") : null;
  var force = new URLSearchParams(location.search).get("force"); // ?force=right|left — demo/test aid

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    ball.x = Math.min(Math.max(ball.x, R), canvas.width - R);
    ball.y = Math.min(Math.max(ball.y, R), canvas.height - R);
    broadcast();
  }
  function chromeTop() { return Math.max(0, window.outerHeight - window.innerHeight); }
  function chromeLeft() { return Math.max(0, window.outerWidth - window.innerWidth); }
  function bounds() {
    return {id: ID, born: BORN, active: active, x: window.screenX, y: window.screenY, w: window.outerWidth, h: window.outerHeight, ts: Date.now()};
  }
  function broadcast() { if (channel) channel.postMessage({type: "bounds", bounds: bounds()}); }

  function peerList() {
    var now = Date.now();
    return Object.keys(peers).filter(function (id) { return now - peers[id].last < 1500; })
      .map(function (id) { return {id: id, b: peers[id].b}; });
  }
  function neighbour(side) {
    var list = peerList();
    if (force) {
      var f = list.find(function () { return true; });
      return (f && force === side) ? f : null;
    }
    var me = bounds();
    for (var i = 0; i < list.length; i++) {
      var p = list[i].b;
      var vOverlap = Math.min(me.y + me.h, p.y + p.h) - Math.max(me.y, p.y);
      var hOverlap = Math.min(me.x + me.w, p.x + p.w) - Math.max(me.x, p.x);
      if (side === "right" && vOverlap >= 60 && Math.abs(p.x - (me.x + me.w)) < 90) return list[i];
      if (side === "left" && vOverlap >= 60 && Math.abs((p.x + p.w) - me.x) < 90) return list[i];
      if (side === "bottom" && hOverlap >= 60 && Math.abs(p.y - (me.y + me.h)) < 90) return list[i];
      if (side === "top" && hOverlap >= 60 && Math.abs((p.y + p.h) - me.y) < 90) return list[i];
    }
    return null;
  }
  function loseBall() {
    active = false;
    inactiveSince = performance.now();
    drag = null;
  }

  if (channel) {
    channel.onmessage = function (e) {
      var d = e.data || {};
      if (d.type === "bounds" && d.bounds && d.bounds.id !== ID) {
        peers[d.bounds.id] = {b: d.bounds, last: Date.now()};
        // Younger window yields the ball to an elder window that already owns it,
        // so opening a second window never duplicates the ball.
        if (active && !everReceived && d.bounds.born &&
            (d.bounds.born < BORN || (d.bounds.born === BORN && d.bounds.id < ID))) {
          loseBall();
        }
      } else if (d.type === "transfer" && d.to === ID) {
        // enter from the opposite edge, preserving vertical position + velocity
        active = true; everReceived = true; inactiveSince = null;
        if (d.ball.through === "top" || d.ball.through === "bottom") {
          // Vertical handoff: x was sent in receiver outer-window coords; enter
          // from the bottom edge (through "top") or the top edge ("bottom").
          ball.x = Math.min(Math.max(d.ball.x - chromeLeft(), R), canvas.width - R);
          ball.y = d.ball.through === "top" ? canvas.height - R - 2 : R + 2;
        } else {
          ball.x = d.ball.fromRight ? canvas.width - R - 2 : R + 2;
          ball.y = Math.min(Math.max(d.ball.y - chromeTop(), R), canvas.height - R);
        }
        ball.vx = d.ball.vx; ball.vy = d.ball.vy;
        spawnCooldown = 0.25;
      } else if (d.type === "hello" && d.id !== ID) {
        broadcast();
      } else if (d.type === "bye" && d.id !== ID) {
        delete peers[d.id];   // peer closed cleanly: drop heartbeat now, edge becomes a wall
      }
    };
    channel.postMessage({type: "hello", id: ID});
  }
  setInterval(broadcast, 400);
  window.addEventListener("resize", resize);
  // Clean teardown: closing this window ends its heartbeat immediately,
  // so the peer's portal reverts to a wall without waiting for expiry.
  window.addEventListener("beforeunload", function () {
    if (channel) { channel.postMessage({type: "bye", id: ID}); channel.close(); }
  });

  // ---- "Open 2nd window" (must stay inside the click handler for popup blockers) ----
  document.getElementById("openPeer").onclick = function () {
    window.open(location.href.split("?")[0], "_blank");
  };
  // Reset / Spawn Ball: claim ownership here and respawn at centre (brief user story).
  document.getElementById("spawnBtn").onclick = function () {
    active = true; everReceived = true; inactiveSince = null; drag = null;
    ball.x = canvas.width / 2; ball.y = canvas.height / 2;
    ball.vx = 220; ball.vy = 140;
    broadcast(); hud();
  };

  // ---- pointer: drag-and-flick (owner window only) ----
  canvas.addEventListener("pointerdown", function (e) {
    if (!active) return;
    var rect = canvas.getBoundingClientRect();
    var x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (Math.hypot(x - ball.x, y - ball.y) < R + 26) {
      drag = {x: x, y: y, t: performance.now()};
      canvas.setPointerCapture(e.pointerId);
    }
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var rect = canvas.getBoundingClientRect();
    drag.x = e.clientX - rect.left; drag.y = e.clientY - rect.top;
    ball.x = Math.min(Math.max(drag.x, R), canvas.width - R);
    ball.y = Math.min(Math.max(drag.y, R), canvas.height - R);
  });
  canvas.addEventListener("pointerup", function (e) {
    if (!drag) return;
    var dt = Math.max((performance.now() - drag.t) / 1000, 0.016);
    var rect = canvas.getBoundingClientRect();
    var x = e.clientX - rect.left, y = e.clientY - rect.top;
    ball.vx = (x - ball.x) / dt * 0.35;
    ball.vy = (y - ball.y) / dt * 0.35;
    var sp = Math.hypot(ball.vx, ball.vy);
    if (sp < 60) { ball.vx = 220; ball.vy = 140; }
    if (sp > 1400) { ball.vx *= 1400 / sp; ball.vy *= 1400 / sp; }
    drag = null;
  });

  var last = performance.now();
  var spawnCooldown = 0;
  function frame(now) {
    var dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (spawnCooldown > 0) spawnCooldown -= dt;
    var rightN = neighbour("right"), leftN = neighbour("left");
    var topN = neighbour("top"), botN = neighbour("bottom");

    // Reclaim: owner window closed (no heartbeat claims the ball any more) ->
    // the eldest surviving window respawns it, so the demo never stays empty.
    if (!active && inactiveSince !== null && now - inactiveSince > 1600) {
      var livePeers = peerList();
      var someoneActive = livePeers.some(function (p) { return p.b.active; });
      var eldest = livePeers.every(function (p) { return !p.b.born || p.b.born > BORN || (p.b.born === BORN && p.id > ID); });
      if (!someoneActive && eldest) {
        active = true; inactiveSince = null;
        ball.x = canvas.width / 2; ball.y = canvas.height / 2;
        ball.vx = 220; ball.vy = 140;
      }
    }

    if (active && !drag && spawnCooldown <= 0) {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      // top/bottom edges: portal handoff when a stacked peer is there, else solid wall
      if (ball.y < R) {
        if (topN) {
          channel && channel.postMessage({type: "transfer", to: topN.id, ball: {x: ball.x + chromeLeft() - topN.b.x, vx: ball.vx, vy: ball.vy, through: "top"}});
          loseBall();
        } else { ball.y = R; ball.vy = Math.abs(ball.vy); }
      }
      if (active && ball.y > canvas.height - R) {
        if (botN) {
          channel && channel.postMessage({type: "transfer", to: botN.id, ball: {x: ball.x + chromeLeft() - botN.b.x, vx: ball.vx, vy: ball.vy, through: "bottom"}});
          loseBall();
        } else { ball.y = canvas.height - R; ball.vy = -Math.abs(ball.vy); }
      }
      // right edge
      if (ball.x > canvas.width - R) {
        if (rightN) {
          var gy = ball.y + chromeTop();
          var p = rightN.b;
          channel && channel.postMessage({type: "transfer", to: rightN.id, ball: {y: gy - p.y, vx: ball.vx, vy: ball.vy, fromRight: false}});
          loseBall();   // sender stops simulating — exactly one ball exists
        } else { ball.x = canvas.width - R; ball.vx = -Math.abs(ball.vx); }
      }
      if (active && ball.x < R) {
        if (leftN) {
          var gy2 = ball.y + chromeTop();
          var p2 = leftN.b;
          channel && channel.postMessage({type: "transfer", to: leftN.id, ball: {y: gy2 - p2.y, vx: ball.vx, vy: ball.vy, fromRight: true}});
          loseBall();
        } else { ball.x = R; ball.vx = Math.abs(ball.vx); }
      }
    }
    draw(rightN, leftN, topN, botN);
    requestAnimationFrame(frame);
  }
  function draw(rightN, leftN, topN, botN) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#0b0f14"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#1b2940"; ctx.lineWidth = 1;
    for (var gx = 0; gx <= canvas.width; gx += 48) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, canvas.height); ctx.stroke(); }
    for (var gy = 0; gy <= canvas.height; gy += 48) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(canvas.width, gy); ctx.stroke(); }
    if (rightN) portalEdge(canvas.width - 5, true);
    if (leftN) portalEdge(0, false);
    if (topN) portalEdgeH(true);
    if (botN) portalEdgeH(false);
    if (active) {
      ctx.beginPath(); ctx.arc(ball.x, ball.y, R, 0, Math.PI * 2);
      ctx.fillStyle = "#3ddc97"; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = "#0b3d28"; ctx.stroke();
      ctx.beginPath(); ctx.arc(ball.x - 5, ball.y - 5, 5, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fill();
    } else {
      ctx.fillStyle = "#7dd3a8";
      ctx.font = "600 15px system-ui";
      ctx.textAlign = "center";
      ctx.fillText("◎  The ball is in the other window", canvas.width / 2, canvas.height / 2);
      ctx.textAlign = "left";
    }
  }
  function portalEdgeH(isTop) {
    var y = isTop ? 0 : canvas.height - 26;
    var g = ctx.createLinearGradient(0, isTop ? y : y + 26, 0, isTop ? y + 26 : y);
    g.addColorStop(0, "rgba(61,220,151,0)"); g.addColorStop(1, "rgba(61,220,151,.85)");
    ctx.fillStyle = g;
    ctx.fillRect(0, y, canvas.width, 26);
    ctx.fillStyle = "#3ddc97";
    ctx.font = "600 13px system-ui";
    ctx.fillText(isTop ? "↑ PORTAL" : "PORTAL ↓", 12, isTop ? 40 : canvas.height - 32);
  }
  function portalEdge(x, isRight) {
    var g = ctx.createLinearGradient(isRight ? x - 26 : x, 0, isRight ? x : x + 26, 0);
    g.addColorStop(0, "rgba(61,220,151,0)"); g.addColorStop(1, "rgba(61,220,151,.85)");
    ctx.fillStyle = g;
    ctx.fillRect(isRight ? x - 26 : x, 0, 26, canvas.height);
    ctx.fillStyle = "#3ddc97";
    ctx.font = "600 13px system-ui";
    ctx.fillText(isRight ? "PORTAL →" : "← PORTAL", isRight ? x - 78 : x + 10, 22);
  }

  function hud() {
    var list = peerList();
    var r = neighbour("right"), l = neighbour("left");
    var t = neighbour("top"), b = neighbour("bottom");
    document.getElementById("hudStatus").textContent = list.length
      ? `● Connected: ${list.length} peer window(s) — right ${r ? "OPEN" : "wall"} · left ${l ? "OPEN" : "wall"} · top ${t ? "OPEN" : "wall"} · bottom ${b ? "OPEN" : "wall"}`
      : "● Waiting for second window — click “Open 2nd window” below";
    document.getElementById("hudInfo").textContent =
      `id ${ID} · screen (${window.screenX},${window.screenY}) ${window.outerWidth}×${window.outerHeight}` +
      ` · ball: ${active ? "HERE" : "in other window"}` +
      (list.length ? " · peers: " + list.map(p => p.id).join(", ") : "");
  }
  setInterval(hud, 500);

  resize();
  ball.x = canvas.width / 2; ball.y = canvas.height / 2;
  hud();
  requestAnimationFrame(frame);
})();

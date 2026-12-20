'use strict';

/* CadenceLock Lite — keystroke dynamics with performance.now() only. */

var STORAGE_KEY = 'cadenceLockLite.profile.v1';
var HISTORY_KEY = 'cadenceLockLite.history.v1';
var ENROLL_ATTEMPTS = 3;
var MIN_LENGTH = 4;

var els = {
  tabEnroll: document.getElementById('tab-enroll'),
  tabVerify: document.getElementById('tab-verify'),
  tolerance: document.getElementById('tolerance'),
  toleranceValue: document.getElementById('tolerance-value'),
  thresholdValue: document.getElementById('threshold-value'),
  status: document.getElementById('status'),
  enrollProgress: document.getElementById('enroll-progress'),
  progressLabel: document.getElementById('progress-label'),
  captureLabel: document.getElementById('capture-label'),
  capture: document.getElementById('capture'),
  primaryAction: document.getElementById('primary-action'),
  clearAttempt: document.getElementById('clear-attempt'),
  resetProfile: document.getElementById('reset-profile'),
  liveStats: document.getElementById('live-stats'),
  barsSubtitle: document.getElementById('bars-subtitle'),
  bars: document.getElementById('bars'),
  result: document.getElementById('result'),
  resultTitle: document.getElementById('result-title'),
  resultScore: document.getElementById('result-score'),
  resultDetail: document.getElementById('result-detail'),
  resultRows: document.getElementById('result-rows'),
  profileSummary: document.getElementById('profile-summary'),
  profileMeta: document.getElementById('profile-meta'),
  profileRows: document.getElementById('profile-rows')
};

/* ---- state ---- */
var mode = 'enroll';
var profile = loadProfile();
var enrollAttempts = []; /* [{ text, intervals }] */
var chars = [];          /* accepted characters, in order */
var timestamps = [];     /* performance.now() per accepted character */
var intervals = [];      /* gap before each character after the first */
var tolerance = Number(els.tolerance.value);
var rhythmMode = 'strict'; /* 'strict' (absolute ms) | 'normalized' (ratios to mean interval) */

if (profile) mode = 'verify';

/* ---- storage ---- */
function loadProfile() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    var p = JSON.parse(raw);
    if (!p || typeof p.passphrase !== 'string' || !Array.isArray(p.avgIntervals)) return null;
    return p;
  } catch (err) {
    return null;
  }
}

function saveProfile(p) {
  profile = p;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch (err) { /* storage unavailable: profile still works for this session */ }
}

/* ---- helpers ---- */
function averageOf(list) {
  if (!list.length) return [];
  var len = list[0].length;
  var out = [];
  for (var i = 0; i < len; i++) {
    var sum = 0;
    for (var j = 0; j < list.length; j++) sum += list[j][i] || 0;
    out.push(sum / list.length);
  }
  return out;
}

function expectedIntervals() {
  if (mode === 'verify') return profile ? profile.avgIntervals : null;
  if (!enrollAttempts.length) return null;
  return averageOf(enrollAttempts.map(function (a) { return a.intervals; }));
}

function fmtChar(c) {
  if (c === ' ') return '␣';
  return c || '?';
}

function pairLabel(i, source) {
  return (i + 1) + '. ' + fmtChar(source[i]) + ' → ' + fmtChar(source[i + 1]);
}

function setStatus(msg, kind) {
  els.status.textContent = msg;
  els.status.className = 'status ' + (kind || 'info');
}

/* ---- rendering ---- */
function renderAll() {
  var isEnroll = mode === 'enroll';

  els.tabEnroll.classList.toggle('active', isEnroll);
  els.tabVerify.classList.toggle('active', !isEnroll);
  els.tabEnroll.setAttribute('aria-selected', String(isEnroll));
  els.tabVerify.setAttribute('aria-selected', String(!isEnroll));
  els.tabVerify.disabled = !profile;
  els.resetProfile.disabled = !profile;
  els.primaryAction.disabled = !isEnroll && !profile;

  els.enrollProgress.style.display = isEnroll ? '' : 'none';
  var dots = els.enrollProgress.querySelectorAll('.dot');
  for (var d = 0; d < dots.length; d++) {
    dots[d].classList.toggle('filled', d < enrollAttempts.length);
  }
  els.progressLabel.textContent = isEnroll
    ? 'Attempt ' + enrollAttempts.length + ' of ' + ENROLL_ATTEMPTS + ' saved'
    : 'Enrolled profile stored in this browser';

  els.captureLabel.textContent = isEnroll
    ? 'Enroll — type your passphrase (attempt ' + Math.min(enrollAttempts.length + 1, ENROLL_ATTEMPTS) + ' of ' + ENROLL_ATTEMPTS + ')'
    : 'Verify — retype your enrolled passphrase';
  els.capture.placeholder = isEnroll
    ? 'Type the passphrase, then press Enter / Save attempt — paste is blocked'
    : 'Retype the passphrase, then press Enter / Verify cadence — paste is blocked';

  els.primaryAction.textContent = isEnroll
    ? 'Save attempt ' + Math.min(enrollAttempts.length + 1, ENROLL_ATTEMPTS) + ' of ' + ENROLL_ATTEMPTS
    : 'Verify cadence';

  renderProfileSummary();
  renderLive();
}

function renderProfileSummary() {
  if (!profile) {
    els.profileSummary.classList.add('hidden');
    return;
  }
  els.profileSummary.classList.remove('hidden');
  var nAttempts = Array.isArray(profile.attempts) ? profile.attempts.length : ENROLL_ATTEMPTS;
  els.profileMeta.textContent =
    'Passphrase length ' + profile.passphrase.length + ' · ' +
    profile.avgIntervals.length + ' intervals · averaged over ' + nAttempts + ' attempts';

  els.profileRows.replaceChildren();
  for (var i = 0; i < profile.avgIntervals.length; i++) {
    var row = document.createElement('div');
    row.className = 'profile-row';
    row.textContent = pairLabel(i, profile.passphrase) + ' — ' + Math.round(profile.avgIntervals[i]) + ' ms avg';
    els.profileRows.appendChild(row);
  }
}

function renderLive() {
  renderBars();
  renderStats();
}

function renderStats() {
  var text = chars.length + ' characters · ' + intervals.length + ' intervals';
  if (intervals.length) {
    var last = Math.round(intervals[intervals.length - 1]);
    var sum = intervals.reduce(function (a, b) { return a + b; }, 0);
    text += ' · last ' + last + ' ms · avg so far ' + Math.round(sum / intervals.length) + ' ms';
  }
  els.liveStats.textContent = text;
}

function makeTrackRow(fillClass, widthPct, valueText) {
  var row = document.createElement('div');
  row.className = 'track-row';

  var track = document.createElement('div');
  track.className = 'track';
  var fill = document.createElement('div');
  fill.className = fillClass;
  fill.style.width = widthPct + '%';
  track.appendChild(fill);

  var val = document.createElement('span');
  val.className = 'bar-val';
  val.textContent = valueText;

  row.appendChild(track);
  row.appendChild(val);
  return row;
}

function renderBars() {
  var expected = expectedIntervals();
  els.barsSubtitle.textContent = mode === 'verify'
    ? 'Expected (grey) = enrolled average · Actual = your live interval — green within ±' + tolerance + '%, red outside.'
    : (expected
      ? 'Expected (grey) = average of your saved attempts · Actual = this attempt — green within ±' + tolerance + '%, red outside.'
      : 'No expected profile yet — the blue bars are your live intervals. On attempts 2–3 they are compared with your earlier attempts.');

  els.bars.replaceChildren();

  if (!intervals.length) {
    var empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = mode === 'verify'
      ? 'Retype your passphrase — expected vs actual bars appear per character.'
      : 'Start typing — one bar per character transition appears here.';
    els.bars.appendChild(empty);
    return;
  }

  var scaleMax = 50;
  intervals.forEach(function (v) { scaleMax = Math.max(scaleMax, v); });
  if (expected) expected.forEach(function (v) { scaleMax = Math.max(scaleMax, v); });

  for (var i = 0; i < intervals.length; i++) {
    var row = document.createElement('div');
    row.className = 'bar-row';

    var pair = document.createElement('span');
    pair.className = 'bar-pair';
    pair.textContent = pairLabel(i, chars);
    row.appendChild(pair);

    var wrap = document.createElement('div');

    var hasExpected = expected && i < expected.length;
    if (hasExpected) {
      wrap.appendChild(makeTrackRow(
        'fill expected',
        (expected[i] / scaleMax) * 100,
        Math.round(expected[i]) + ' ms expected'
      ));
    }

    var actualClass = 'fill actual';
    if (hasExpected) {
      var rel = Math.abs(intervals[i] - expected[i]) / Math.max(expected[i], 1) * 100;
      actualClass += rel <= tolerance ? ' within' : ' outside';
    }
    wrap.appendChild(makeTrackRow(
      actualClass,
      (intervals[i] / scaleMax) * 100,
      Math.round(intervals[i]) + ' ms'
    ));

    row.appendChild(wrap);
    els.bars.appendChild(row);
  }
}

function hideResult() {
  els.result.classList.add('hidden');
  els.result.classList.remove('granted', 'denied');
}

function showResult(granted, title, scoreText, detail, details) {
  els.result.classList.remove('hidden', 'granted', 'denied');
  els.result.classList.add(granted ? 'granted' : 'denied');
  els.resultTitle.textContent = title;
  els.resultScore.textContent = scoreText;
  els.resultDetail.textContent = detail;

  els.resultRows.replaceChildren();
  if (details) {
    details.forEach(function (d) {
      var row = document.createElement('div');
      row.className = 'result-row' + (d.within ? '' : ' outside');
      row.textContent =
        pairLabel(d.index, profile.passphrase) +
        ' — actual ' + Math.round(d.actual) + ' ms · expected ' + Math.round(d.expected) +
        ' ms · score ' + Math.round(d.score) + (d.within ? ' · within ±' + tolerance + '%' : ' · outside ±' + tolerance + '%');
      els.resultRows.appendChild(row);
    });
  }
}

/* ---- capture hygiene + timing ---- */
function clearAttempt() {
  els.capture.value = '';
  chars = [];
  timestamps = [];
  intervals = [];
  renderAll();
  els.capture.focus();
}

/* Backspace removes the last character AND its timing entry, so the next
   keypress is measured from the new last timestamp. */
function popLastTiming() {
  if (!chars.length) return;
  chars.pop();
  timestamps.pop();
  if (intervals.length) intervals.pop();
}

els.capture.addEventListener('keydown', function (e) {
  /* Ignore held-key repeats entirely; preventDefault stops the repeat char too. */
  if (e.repeat) {
    e.preventDefault();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  if (e.key === 'Backspace') {
    popLastTiming();
    renderLive();
    return;
  }

  if (e.key === 'Enter') {
    e.preventDefault();
    primaryAction();
    return;
  }

  if (e.key.length === 1) {
    var now = performance.now();
    if (timestamps.length) {
      intervals.push(now - timestamps[timestamps.length - 1]);
    }
    timestamps.push(now);
    chars.push(e.key);
    renderLive();
  }
  /* All other keys (Shift, arrows, …) are not recorded and do not move the clock. */
});

els.capture.addEventListener('paste', function (e) {
  e.preventDefault();
  setStatus('Paste is blocked — type each character so its timing is recorded.', 'warn');
});

/* ---- actions ---- */
function primaryAction() {
  if (mode === 'enroll') saveEnrollAttempt();
  else verifyAttempt();
}

function saveEnrollAttempt() {
  var text = els.capture.value;

  if (text.length < MIN_LENGTH) {
    setStatus('Passphrase needs at least ' + MIN_LENGTH + ' characters (currently ' + text.length + ').', 'warn');
    return;
  }
  if (intervals.length !== text.length - 1 || chars.join('') !== text) {
    setStatus('Typing looks incomplete or out of order (timings do not line up with the text). Clear the attempt and retype from empty.', 'warn');
    clearAttempt();
    setStatus('Attempt cleared — retype the whole passphrase.', 'warn');
    return;
  }
  if (enrollAttempts.length && text !== enrollAttempts[0].text) {
    setStatus('That passphrase differs from the earlier attempts. All 3 attempts must be identical — retype the same passphrase.', 'warn');
    clearAttempt();
    setStatus('Attempt discarded. ' + enrollAttempts.length + ' of ' + ENROLL_ATTEMPTS + ' attempts kept — retype the same passphrase.', 'warn');
    return;
  }

  enrollAttempts.push({ text: text, intervals: intervals.slice() });

  if (enrollAttempts.length < ENROLL_ATTEMPTS) {
    var saved = enrollAttempts.length;
    clearAttempt();
    setStatus('Attempt ' + saved + ' of ' + ENROLL_ATTEMPTS + ' saved. Retype exactly the same passphrase.', 'success');
    return;
  }

  var newProfile = {
    passphrase: text,
    avgIntervals: averageOf(enrollAttempts.map(function (a) { return a.intervals; })),
    attempts: enrollAttempts.map(function (a) { return a.intervals.slice(); })
  };
  enrollAttempts = [];
  saveProfile(newProfile);
  clearAttempt();
  setMode('verify');
  setStatus('Enrollment complete — averaged profile saved to localStorage. Now verify by retyping the passphrase.', 'success');
}

/* ---- attempt history (optional brief story: last 5 verify attempts) ---- */
function loadHistory() {
  try {
    var h = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(h) ? h.slice(0, 5) : [];
  } catch (e) { return []; }
}
function recordHistory(score, granted) {
  try {
    var h = loadHistory();
    h.unshift({ t: Date.now(), score: score == null ? null : Math.round(score * 10) / 10, granted: !!granted, mode: rhythmMode });
    localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, 5)));
  } catch (e) { /* storage unavailable: history is best-effort */ }
  renderHistory();
}
function renderHistory() {
  var box = document.getElementById('history-list');
  if (!box) return;
  box.textContent = '';
  var h = loadHistory();
  if (!h.length) {
    var p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'No verify attempts yet — enroll, then try to beat your own rhythm.';
    box.appendChild(p);
    return;
  }
  h.forEach(function (x) {
    var row = document.createElement('div');
    row.className = 'result-row';
    row.textContent = new Date(x.t).toLocaleTimeString() + ' — ' + (x.granted ? 'Granted ✓' : 'Denied') +
      ' · ' + (x.score == null ? 'not scored' : 'similarity ' + x.score + '/100') + ' · ' + (x.mode || 'strict');
    box.appendChild(row);
  });
}
function setRhythmMode(m) {
  rhythmMode = m;
  document.getElementById('mode-strict').classList.toggle('active', m === 'strict');
  document.getElementById('mode-normalized').classList.toggle('active', m === 'normalized');
  setStatus(m === 'normalized'
    ? 'Normalized rhythm mode: overall typing speed cancels out — relative gaps are compared.'
    : 'Strict millisecond mode: absolute gaps are compared.', 'info');
  renderLive();
}

function verifyAttempt() {
  if (!profile) {
    setStatus('No enrolled profile yet — enroll first (3 attempts).', 'warn');
    return;
  }
  var text = els.capture.value;
  var threshold = 100 - tolerance;

  if (text !== profile.passphrase) {
    showResult(false, 'Access denied', 'Similarity — / 100',
      'The typed text does not match the enrolled passphrase, so cadence was not scored.', null);
    recordHistory(null, false);
    setStatus('Verification denied — passphrase text mismatch.', 'error');
    return;
  }
  if (intervals.length !== profile.avgIntervals.length || chars.join('') !== text) {
    showResult(false, 'Access denied', 'Similarity — / 100',
      'Typing was incomplete or out of order. Clear the attempt and retype the whole passphrase.', null);
    recordHistory(null, false);
    setStatus('Verification denied — incomplete typing. Clear and retype.', 'error');
    return;
  }

  var meanExp = profile.avgIntervals.reduce(function (a, b) { return a + b; }, 0) / profile.avgIntervals.length;
  var meanAct = intervals.reduce(function (a, b) { return a + b; }, 0) / intervals.length;
  var normalized = rhythmMode === 'normalized';
  var details = profile.avgIntervals.map(function (exp, i) {
    var act = intervals[i];
    var eN = normalized ? exp / meanExp : exp;
    var aN = normalized ? act / meanAct : act;
    var relPct = Math.abs(aN - eN) / Math.max(eN, normalized ? 0.0001 : 1) * 100;
    return {
      index: i,
      expected: exp,
      actual: act,
      score: Math.max(0, 100 - relPct),
      within: relPct <= tolerance
    };
  });
  var similarity = details.reduce(function (a, d) { return a + d.score; }, 0) / details.length;
  var withinCount = details.filter(function (d) { return d.within; }).length;
  var granted = similarity >= threshold;
  recordHistory(similarity, granted);

  showResult(
    granted,
    granted ? 'Access granted ✓' : 'Access denied',
    'Similarity ' + similarity.toFixed(1) + ' / 100',
    'Needed ≥ ' + threshold + ' (100 − tolerance ±' + tolerance + '%) · ' +
      withinCount + ' of ' + details.length + ' intervals within tolerance' +
      (granted ? ' · your rhythm matches the enrolled profile.' : ' · your rhythm is too far from the enrolled profile.'),
    details
  );
  setStatus(
    granted ? 'Verification passed — similarity ' + similarity.toFixed(1) + '/100.' : 'Verification denied — similarity ' + similarity.toFixed(1) + '/100, below ' + threshold + '.',
    granted ? 'success' : 'error'
  );
}

function setMode(next) {
  if (next === 'verify' && !profile) {
    setStatus('Enroll first — type the passphrase 3 times to create a profile.', 'warn');
    return;
  }
  mode = next;
  hideResult();
  clearAttempt();
}

/* ---- wiring ---- */
els.tabEnroll.addEventListener('click', function () { setMode('enroll'); });
els.tabVerify.addEventListener('click', function () { setMode('verify'); });
els.primaryAction.addEventListener('click', primaryAction);

els.clearAttempt.addEventListener('click', function () {
  clearAttempt();
  setStatus('Attempt cleared — start typing again.', 'info');
});

els.resetProfile.addEventListener('click', function () {
  profile = null;
  enrollAttempts = [];
  try { localStorage.removeItem(STORAGE_KEY); } catch (err) { /* ignore */ }
  try { localStorage.removeItem(HISTORY_KEY); } catch (err) { /* ignore */ }
  renderHistory();
  hideResult();
  mode = 'enroll';
  clearAttempt();
  setStatus('Stored profile removed. Enroll again with 3 attempts.', 'info');
});

document.getElementById('mode-strict').addEventListener('click', function () { setRhythmMode('strict'); });
document.getElementById('mode-normalized').addEventListener('click', function () { setRhythmMode('normalized'); });

els.tolerance.addEventListener('input', function () {
  tolerance = Number(els.tolerance.value);
  els.toleranceValue.textContent = '±' + tolerance + '%';
  els.thresholdValue.textContent = String(100 - tolerance);
  renderLive();
});

/* ---- init ---- */
els.toleranceValue.textContent = '±' + tolerance + '%';
els.thresholdValue.textContent = String(100 - tolerance);
renderAll();
renderHistory();
setStatus(
  profile
    ? 'Enrolled profile found in localStorage — switch to Enroll to replace it, or verify now.'
    : 'No profile yet — enroll by typing your passphrase 3 times.',
  'info'
);
els.capture.focus();

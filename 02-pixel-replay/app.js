'use strict';

var SIZE = 16;
var CELL_COUNT = SIZE * SIZE;
var STORAGE_KEY = 'pixel-replay-state-v1';
var BASE_REPLAY_DELAY_MS = 600;

var grid = document.getElementById('grid');
var statusEl = document.getElementById('status');
var customColorInput = document.getElementById('customColor');
var eraserBtn = document.getElementById('eraserBtn');
var undoBtn = document.getElementById('undoBtn');
var redoBtn = document.getElementById('redoBtn');
var clearBtn = document.getElementById('clearBtn');
var replayBtn = document.getElementById('replayBtn');
var exportBtn = document.getElementById('exportBtn');
var videoBtn = document.getElementById('videoBtn');
var speedSelect = document.getElementById('speedSelect');
var swatchButtons = Array.prototype.slice.call(document.querySelectorAll('.swatch'));

// cells[i] is a CSS color string, or '' for an empty cell.
// An action is { type, changes: [{ index, before, after }, ...] }.
var cells = new Array(CELL_COUNT).fill('');
var undoStack = [];
var redoStack = [];
var currentColor = '#111827';
var tool = 'brush'; // 'brush' | 'eraser'
var isDrawing = false;
var isPlaying = false;
var activeStroke = null; // Map<index, change> for the stroke in progress
var cellEls = [];

function buildGrid() {
  var fragment = document.createDocumentFragment();
  for (var i = 0; i < CELL_COUNT; i++) {
    var cell = document.createElement('div');
    cell.className = 'cell';
    cell.dataset.index = String(i);
    fragment.appendChild(cell);
  }
  grid.appendChild(fragment);
  cellEls = Array.prototype.slice.call(grid.children);
}

function renderCell(index) {
  cellEls[index].style.backgroundColor = cells[index];
}

function render() {
  for (var i = 0; i < CELL_COUNT; i++) {
    renderCell(i);
  }
}

function setStatus(message) {
  statusEl.textContent = message;
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      cells: cells,
      undoStack: undoStack,
      redoStack: redoStack,
      currentColor: currentColor,
      tool: tool
    }));
  } catch (err) {
    // Storage may be unavailable (private mode / quota); the board still works in memory.
  }
}

function loadState() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    var data = JSON.parse(raw);
    if (data && Array.isArray(data.cells) && data.cells.length === CELL_COUNT) {
      cells = data.cells.map(function (c) { return typeof c === 'string' ? c : ''; });
    }
    if (data && Array.isArray(data.undoStack)) undoStack = data.undoStack;
    if (data && Array.isArray(data.redoStack)) redoStack = data.redoStack;
    if (data && typeof data.currentColor === 'string' && data.currentColor) currentColor = data.currentColor;
    if (data && (data.tool === 'eraser' || data.tool === 'brush')) tool = data.tool;
  } catch (err) {
    // Corrupted saved state: start with a fresh board.
  }
}

function refreshToolUI() {
  swatchButtons.forEach(function (btn) {
    var selected = tool === 'brush' && btn.dataset.color === currentColor;
    btn.classList.toggle('selected', selected);
  });
  eraserBtn.classList.toggle('active', tool === 'eraser');
  eraserBtn.setAttribute('aria-pressed', String(tool === 'eraser'));
  if (/^#[0-9a-f]{6}$/i.test(currentColor)) {
    customColorInput.value = currentColor;
  }
}

function refreshControls() {
  var playing = isPlaying;
  swatchButtons.forEach(function (btn) { btn.disabled = playing; });
  eraserBtn.disabled = playing;
  customColorInput.disabled = playing;
  speedSelect.disabled = playing;
  replayBtn.disabled = playing || undoStack.length === 0;
  undoBtn.disabled = playing || undoStack.length === 0;
  redoBtn.disabled = playing || redoStack.length === 0;
  clearBtn.disabled = playing || !cells.some(Boolean);
  exportBtn.disabled = playing || !cells.some(Boolean);
  videoBtn.disabled = playing || undoStack.length === 0;
  grid.classList.toggle('is-playing', playing);
}

// --- Painting: pointer events are delegated to the grid container only ---
// No listeners are ever attached to individual cells.

function cellIndexFromEvent(event) {
  var cell = event.target && event.target.closest ? event.target.closest('.cell') : null;
  if (!cell || !grid.contains(cell)) return -1;
  var index = Number(cell.dataset.index);
  return Number.isInteger(index) && index >= 0 && index < CELL_COUNT ? index : -1;
}

function applyToCell(index) {
  var color = tool === 'eraser' ? '' : currentColor;
  if (!activeStroke.has(index)) {
    activeStroke.set(index, { index: index, before: cells[index], after: color });
  } else {
    activeStroke.get(index).after = color;
  }
  cells[index] = color;
  renderCell(index);
}

function commitStroke() {
  if (!activeStroke) return;
  var changes = Array.from(activeStroke.values())
    .filter(function (change) { return change.before !== change.after; });
  activeStroke = null;
  if (changes.length === 0) return;
  undoStack.push({ type: 'stroke', changes: changes });
  redoStack = []; // a new edit clears the redo branch
  saveState();
  refreshControls();
}

function onPointerDown(event) {
  if (isPlaying) return;
  if (typeof event.button === 'number' && event.button > 0) return;
  var index = cellIndexFromEvent(event);
  if (index < 0) return;
  event.preventDefault();
  isDrawing = true;
  activeStroke = new Map();
  try {
    grid.setPointerCapture(event.pointerId);
  } catch (err) {
    // Pointer capture is a progressive enhancement only.
  }
  applyToCell(index);
}

function onPointerMove(event) {
  if (!isDrawing || isPlaying) return;
  var index = cellIndexFromEvent(event);
  if (index < 0) return;
  applyToCell(index);
}

function onPointerUp() {
  if (!isDrawing) return;
  isDrawing = false;
  commitStroke();
}

grid.addEventListener('pointerdown', onPointerDown);
grid.addEventListener('pointermove', onPointerMove);
grid.addEventListener('pointerup', onPointerUp);
grid.addEventListener('pointercancel', onPointerUp);

// --- Undo / Redo ---

function applyAction(action, direction) {
  action.changes.forEach(function (change) {
    cells[change.index] = direction === 'undo' ? change.before : change.after;
    renderCell(change.index);
  });
}

function undo() {
  if (isPlaying || undoStack.length === 0) return;
  var action = undoStack.pop();
  applyAction(action, 'undo');
  redoStack.push(action);
  saveState();
  refreshControls();
  setStatus('Undid last action.');
}

function redo() {
  if (isPlaying || redoStack.length === 0) return;
  var action = redoStack.pop();
  applyAction(action, 'redo');
  undoStack.push(action);
  saveState();
  refreshControls();
  setStatus('Redid action.');
}

// --- Clear board (recorded as one undoable action) ---

function clearBoard() {
  if (isPlaying) return;
  var changes = [];
  cells.forEach(function (color, index) {
    if (color) changes.push({ index: index, before: color, after: '' });
  });
  if (changes.length === 0) return;
  changes.forEach(function (change) {
    cells[change.index] = '';
    renderCell(change.index);
  });
  undoStack.push({ type: 'clear', changes: changes });
  redoStack = [];
  saveState();
  refreshControls();
  setStatus('Board cleared. Ctrl+Z brings it back.');
}

// --- Time-Lapse Replay ---

function wait(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

async function replay() {
  if (isPlaying) return;
  var actions = undoStack.slice(); // recorded actions, in order
  if (actions.length === 0) {
    setStatus('Nothing to replay yet — paint something first.');
    return;
  }
  var speed = Number(speedSelect.value) || 1;
  var delay = BASE_REPLAY_DELAY_MS / speed;

  isPlaying = true;
  refreshControls(); // disables every edit control during playback
  setStatus('Replaying ' + actions.length + ' action(s) at ' + speed + 'x…');

  cells = new Array(CELL_COUNT).fill('');
  render();
  await wait(delay);

  for (var i = 0; i < actions.length; i++) {
    applyAction(actions[i], 'redo');
    await wait(delay);
  }

  isPlaying = false;
  saveState();
  refreshControls();
  setStatus('Replay finished.');
}

// --- Tool wiring ---

swatchButtons.forEach(function (btn) {
  btn.addEventListener('click', function () {
    if (isPlaying) return;
    tool = 'brush';
    currentColor = btn.dataset.color;
    refreshToolUI();
    saveState();
  });
});

customColorInput.addEventListener('input', function (event) {
  if (isPlaying) return;
  tool = 'brush';
  currentColor = event.target.value;
  refreshToolUI();
});

customColorInput.addEventListener('change', function () {
  saveState();
});

eraserBtn.addEventListener('click', function () {
  if (isPlaying) return;
  tool = 'eraser';
  refreshToolUI();
  saveState();
});

undoBtn.addEventListener('click', undo);
redoBtn.addEventListener('click', redo);
// Optional (brief USER_STORIES): Export PNG — rasterise the DOM grid on demand.
function exportPNG() {
  if (isPlaying) return;
  var scale = 32;
  var cv = document.createElement('canvas');
  cv.width = SIZE * scale; cv.height = SIZE * scale;
  var cx = cv.getContext('2d');
  cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cv.width, cv.height);
  for (var i = 0; i < CELL_COUNT; i++) {
    if (!cells[i]) continue;
    cx.fillStyle = cells[i];
    cx.fillRect((i % SIZE) * scale, Math.floor(i / SIZE) * scale, scale, scale);
  }
  function save(url) { var a = document.createElement('a'); a.href = url; a.download = 'pixelreplay.png'; a.click(); }
  if (cv.toBlob) cv.toBlob(function (b) { save(URL.createObjectURL(b)); }, 'image/png');
  else save(cv.toDataURL('image/png'));
  setStatus('Exported pixelreplay.png ✓');
}
exportBtn.addEventListener('click', exportPNG);
// Export Replay Video: captureStream + MediaRecorder record the time-lapse
// sequence itself (strokes appearing in order) — the motion PNG cannot keep.
function exportReplayVideo() {
  if (isPlaying || !undoStack.length) return;
  var scale = 32;
  var cv = document.createElement('canvas');
  cv.width = SIZE * scale; cv.height = SIZE * scale;
  var cx = cv.getContext('2d');
  cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cv.width, cv.height);
  var mime = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find(function (m) {
    return window.MediaRecorder && MediaRecorder.isTypeSupported(m);
  });
  if (!mime || !cv.captureStream) {
    setStatus('Video export is not supported in this browser — use Export PNG instead.');
    return;
  }
  var stream = cv.captureStream(30);
  var rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4000000 });
  var chunks = [];
  rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
  rec.onstop = function () {
    var ext = mime.indexOf('mp4') !== -1 ? 'mp4' : 'webm';
    var url = URL.createObjectURL(new Blob(chunks, { type: mime }));
    var a = document.createElement('a'); a.href = url; a.download = 'pixelreplay-replay.' + ext; a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    setStatus('Exported pixelreplay-replay.' + ext + ' ✓ (' + undoStack.length + ' strokes)');
  };
  var actions = undoStack.slice();
  var speed = Number(speedSelect.value) || 1;
  var delay = BASE_REPLAY_DELAY_MS / speed;
  setStatus('Recording replay video at ' + speed + 'x…');
  rec.start(200);
  var i = 0;
  (function nextStroke() {
    if (i < actions.length) {
      actions[i].changes.forEach(function (ch) {
        cx.fillStyle = ch.after || '#ffffff';
        cx.fillRect((ch.index % SIZE) * scale, Math.floor(ch.index / SIZE) * scale, scale, scale);
      });
      i++;
      setTimeout(nextStroke, delay);
    } else {
      setTimeout(function () { rec.stop(); }, 450);
    }
  })();
}
videoBtn.addEventListener('click', exportReplayVideo);
clearBtn.addEventListener('click', clearBoard);
replayBtn.addEventListener('click', replay);

document.addEventListener('keydown', function (event) {
  if (!(event.ctrlKey || event.metaKey)) return;
  var key = String(event.key).toLowerCase();
  if (key === 'z' && !event.shiftKey) {
    event.preventDefault();
    undo();
  } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
    event.preventDefault();
    redo();
  }
});

// --- Boot ---

buildGrid();
loadState();
render();
refreshToolUI();
refreshControls();

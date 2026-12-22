import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildRoomScene, ROOM } from './roomBuilder.js';
import { createExhibitionManager, getArtworkSpecForType } from './exhibitionManager.js';
import { openPrintableSetupSheet } from './setupSheetExporter.js';
import { hydrateLucideIcons, createLucideIcon } from './icons.js';

// Hydrate all static Lucide SVG icons before wiring controls
hydrateLucideIcons(document);

const viewportShell = document.querySelector('.viewport-shell');
const host = document.getElementById('canvas-host');

// Scene & Camera
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe6ecf3);
scene.fog = new THREE.Fog(0xe6ecf3, 38, 95);

const camera = new THREE.PerspectiveCamera(
  46,
  Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
  0.1,
  140
);

// Camera Presets
const CAMERA_PRESETS = {
  cutaway: {
    pos: new THREE.Vector3(12.2, 8.8, 9.2),
    target: new THREE.Vector3(1.1, 1.1, -2.1),
    fov: 46,
  },
  interior: {
    // Matches Photo 2 perspective (standing front-right looking toward back-left corner)
    pos: new THREE.Vector3(1.85, 1.62, 3.35),
    target: new THREE.Vector3(-0.55, 1.32, -4.4),
    fov: 58,
  },
  tornos: {
    // Looking through the 230 cm glass window seeing the ENTIRE TORNOS + FOX HE 1000e + Bar Feeder
    pos: new THREE.Vector3(0.15, 1.48, -2.45),
    target: new THREE.Vector3(0.32, 0.96, -7.7),
    fov: 56,
  },
  left: {
    // Straight-on view of Left wall clear bay (556 cm between pillars + 2 square windows)
    pos: new THREE.Vector3(2.2, 1.55, -1.3),
    target: new THREE.Vector3(-2.7, 1.48, -1.3),
    fov: 56,
  },
  back: {
    // Straight-on view of Back wall with 230 cm horizontal glass window (Photo 3)
    pos: new THREE.Vector3(0.05, 1.52, 2.25),
    target: new THREE.Vector3(0.05, 1.45, -4.485),
    fov: 54,
  },
  right: {
    // Inside looking out at Right glass wall + double sliding entrance door (Photo 5)
    pos: new THREE.Vector3(-2.1, 1.55, 0.85),
    target: new THREE.Vector3(2.7, 1.45, 0.85),
    fov: 58,
  },
  exterior: {
    // Outside looking in at exterior glass wall + sliding entrance door (Photo 6)
    pos: new THREE.Vector3(10.6, 2.2, 0.6),
    target: new THREE.Vector3(0.8, 1.4, -1.0),
    fov: 48,
  },
  top: {
    // Top-down architectural floorplan view showing meeting room + L-shaped CNC room & veranda
    pos: new THREE.Vector3(1.6, 20.5, -2.1),
    target: new THREE.Vector3(1.6, 0, -2.2),
    fov: 46,
  },
};

function getAdaptivePreset(presetKey) {
  const base = CAMERA_PRESETS[presetKey];
  if (!base) return null;
  const aspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight);
  const pos = base.pos.clone();
  let fov = base.fov;
  // Pull exterior/overview presets slightly back on narrow portrait mobile screens so the full room fits
  if (aspect < 0.85 && (presetKey === 'cutaway' || presetKey === 'top' || presetKey === 'exterior')) {
    const dir = pos.clone().sub(base.target);
    const scale = Math.min(1.65, 1.08 / Math.max(0.45, aspect));
    pos.copy(base.target).addScaledVector(dir, scale);
    fov = Math.min(58, base.fov + 6);
  }
  return { pos, target: base.target.clone(), fov };
}

// Renderer (preserveDrawingBuffer ensures crisp synchronous & async PNG captures across browsers)
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
host.appendChild(renderer.domElement);

// Soft studio environment map (dispose RoomEnvironment & PMREMGenerator immediately after baking)
const roomEnv = new RoomEnvironment();
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
scene.environment = envTex;
scene.environmentIntensity = 0.55;
roomEnv.dispose();
pmrem.dispose();

// Lighting Rig
const hemiLight = new THREE.HemisphereLight(0xf8fbff, 0xcbd5e1, 0.85);
scene.add(hemiLight);

// Natural daylight streaming from Right (+X) glass facade
const sunLight = new THREE.DirectionalLight(0xfffaf0, 1.75);
sunLight.position.set(11.5, 9.5, 3.2);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 32;
sunLight.shadow.camera.left = -9;
sunLight.shadow.camera.right = 9;
sunLight.shadow.camera.top = 9;
sunLight.shadow.camera.bottom = -9;
sunLight.shadow.bias = -0.0004;
sunLight.shadow.normalBias = 0.025;
scene.add(sunLight);

// Soft fill light from interior
const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.45);
fillLight.position.set(-7, 6, -5);
scene.add(fillLight);

// Interior ceiling illumination (boosted in Evening mode)
const indoorLights = [];
for (const zPos of [-2.4, 0.0, 2.4]) {
  const pt = new THREE.PointLight(0xfff4df, 0.9, 10, 1.5);
  pt.position.set(0, ROOM.H - 0.25, zPos);
  scene.add(pt);
  indoorLights.push(pt);
}

// Build Architectural 3D Room
const roomObj = buildRoomScene();
scene.add(roomObj.root);
const initialCncLightIntensities = roomObj.cncLights.map((l) => l.intensity);

// OrbitControls tuned for silky desktop mouse + mobile touch
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.78;
controls.panSpeed = 0.8;
controls.zoomSpeed = 0.9;
controls.minDistance = 0.8;
controls.maxDistance = 38;
controls.maxPolarAngle = Math.PI * 0.495; // Keep above floor plane
controls.screenSpacePanning = true;
controls.touches = {
  ONE: THREE.TOUCH.ROTATE,
  TWO: THREE.TOUCH.DOLLY_PAN,
};
controls.target.set(0, 1.25, 0);
controls.update();

// App View State
const state = {
  autoCutaway: true,
  showCeilingInside: true,
  showCncRoom: true,
  doorOpen: false,
  lightMode: 'day',
};

let activeTransition = null;

function startCameraTransition(pos, target, fov, duration = 720) {
  activeTransition = {
    startPos: camera.position.clone(),
    endPos: pos.clone(),
    startTarget: controls.target.clone(),
    endTarget: target.clone(),
    startFov: camera.fov,
    endFov: fov,
    startTime: performance.now(),
    duration,
  };
}

function transitionCamera(presetKey) {
  const preset = getAdaptivePreset(presetKey);
  if (!preset) return;
  startCameraTransition(preset.pos, preset.target, preset.fov, 720);
}

// Apply initial adaptive framing (fits whole room on both desktop & portrait mobile)
const initialPreset = getAdaptivePreset('cutaway');
if (initialPreset) {
  camera.position.copy(initialPreset.pos);
  controls.target.copy(initialPreset.target);
  camera.fov = initialPreset.fov;
  camera.updateProjectionMatrix();
  controls.update();
}

// Cancel animated camera transition & clear active camera preset pill when user manually orbits/pans
controls.addEventListener('start', () => {
  activeTransition = null;
  document.querySelectorAll('[data-cam].is-active').forEach((b) => b.classList.remove('is-active'));
  const hint = document.getElementById('gesture-hint');
  if (hint && !hint.classList.contains('is-hidden')) {
    hint.classList.add('is-hidden');
  }
});

// Smart Auto-Cutaway: hides outer walls & ceiling blocking the view when orbiting outside
function updateSmartCutaway() {
  const { leftWall, backWall, rightWall, frontWall, ceiling, cncCeiling, cncWalls } = roomObj.groups;

  const halfW = ROOM.W / 2; // 2.70
  const halfL = ROOM.L / 2; // 4.30
  const camX = camera.position.x;
  const camY = camera.position.y;
  const camZ = camera.position.z;

  const isInsideMeeting =
    Math.abs(camX) < halfW - 0.12 &&
    Math.abs(camZ) < halfL - 0.12 &&
    camY > 0.05 &&
    camY < ROOM.H - 0.05;

  const isInsideCnc =
    state.showCncRoom &&
    camX > -halfW + 0.1 &&
    camX < halfW + 4.3 &&
    camZ < -halfL - 0.1 &&
    camZ > -9.66 &&
    camY > 0.05 &&
    camY < ROOM.H - 0.05;

  const setCncWallsVisible = (l, b, r) => {
    if (!cncWalls) return;
    if (cncWalls.left) cncWalls.left.visible = l;
    if (cncWalls.back) cncWalls.back.visible = b;
    if (cncWalls.right) cncWalls.right.visible = r;
  };

  if (!state.autoCutaway) {
    leftWall.visible = true;
    backWall.visible = true;
    rightWall.visible = true;
    frontWall.visible = true;
    setCncWallsVisible(true, true, true);
    ceiling.visible = state.showCeilingInside;
    cncCeiling.visible = state.showCeilingInside;
    return;
  }

  if (isInsideMeeting || isInsideCnc) {
    leftWall.visible = true;
    backWall.visible = true;
    rightWall.visible = true;
    frontWall.visible = true;
    setCncWallsVisible(true, true, true);
    ceiling.visible = state.showCeilingInside;
    cncCeiling.visible = state.showCeilingInside;
    return;
  }

  // Outside orbit: hide ceilings when camera is above roof level
  const showCeil = state.showCeilingInside && camY < ROOM.H - 0.15;
  ceiling.visible = showCeil;
  cncCeiling.visible = showCeil;

  // Hide outer solid walls sitting directly between outside camera and interior
  frontWall.visible = camZ <= halfL + 0.35;
  backWall.visible = state.showCncRoom ? true : camZ >= -halfL - 0.35;
  leftWall.visible = camX >= -halfW - 0.35;
  rightWall.visible = true;

  // Apply smart cutaway to CNC lab outer walls (xLeft = -2.70, zBack = -9.66, xRight = +7.00)
  setCncWallsVisible(
    camX >= -halfW - 0.35,
    camZ >= -9.66 - 0.35,
    camX <= 7.0 + 0.35
  );
}

// Lighting Mode Switcher
function applyLightingMode(mode) {
  state.lightMode = mode;
  if (mode === 'evening') {
    scene.background.setHex(0x162033);
    scene.fog.color.setHex(0x162033);
    hemiLight.intensity = 0.25;
    sunLight.intensity = 0.18;
    sunLight.color.setHex(0x93c5fd);
    fillLight.intensity = 0.15;
    scene.environmentIntensity = 0.22;
    indoorLights.forEach((l) => {
      l.intensity = 2.6;
    });
    roomObj.cncLights.forEach((l) => {
      l.intensity = 2.4;
    });
    roomObj.materials.ledEmissive.emissiveIntensity = 3.2;
    roomObj.materials.cncPanelLed.emissiveIntensity = 3.2;
  } else {
    scene.background.setHex(0xe6ecf3);
    scene.fog.color.setHex(0xe6ecf3);
    hemiLight.intensity = 0.85;
    sunLight.intensity = 1.75;
    sunLight.color.setHex(0xfffaf0);
    fillLight.intensity = 0.45;
    scene.environmentIntensity = 0.55;
    indoorLights.forEach((l) => {
      l.intensity = 0.9;
    });
    roomObj.cncLights.forEach((l, idx) => {
      l.intensity = initialCncLightIntensities[idx] ?? 1.25;
    });
    roomObj.materials.ledEmissive.emissiveIntensity = 1.6;
    roomObj.materials.cncPanelLed.emissiveIntensity = 1.9;
  }
}

// =========================================================================
// Toast Feedback Helper
// =========================================================================
const appToast = document.getElementById('app-toast');
let toastTimer = null;

function showToast(message, variant = 'default', durationMs = 2600) {
  if (!appToast) return;
  appToast.textContent = message;
  appToast.classList.remove('is-error', 'is-success');
  if (variant === 'error') appToast.classList.add('is-error');
  if (variant === 'success') appToast.classList.add('is-success');
  appToast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    appToast.hidden = true;
  }, durationMs);
}

// =========================================================================
// Floating Panels, Clean Mode & Mobile Mini-Inspector
// =========================================================================
const specsPanel = document.getElementById('specs-popover');
const controlsPanel = document.getElementById('controls-drawer');
const exhibitionPanel = document.getElementById('exhibition-drawer');
const capturePanel = document.getElementById('capture-popover');

const btnInfo = document.getElementById('btn-info');
const btnControls = document.getElementById('btn-controls-toggle');
const btnExhibition = document.getElementById('btn-exhibition');
const btnCaptureToggle = document.getElementById('btn-capture-toggle');
const btnCleanMode = document.getElementById('btn-clean-mode');
const btnExitCleanMode = document.getElementById('btn-exit-clean-mode');

const mobileMiniInspector = document.getElementById('mobile-mini-inspector');
const miniInspName = document.getElementById('mini-insp-name');
const miniInspInfo = document.getElementById('mini-insp-info');
const btnMiniCollapse = document.getElementById('btn-mini-collapse');
const btnMiniLock = document.getElementById('btn-mini-lock');
const btnMiniExpand = document.getElementById('btn-mini-expand');
const btnMiniDone = document.getElementById('btn-mini-done');

let isCleanMode = false;
let isMiniInspectorActive = false;

const PANEL_MAP = [
  [specsPanel, btnInfo],
  [controlsPanel, btnControls],
  [exhibitionPanel, btnExhibition],
  [capturePanel, btnCaptureToggle],
];

function setPanelOpen(panel, triggerBtn, open) {
  panel.hidden = !open;
  if (triggerBtn) {
    triggerBtn.setAttribute('aria-expanded', String(open));
  }
}

function closeAllPanels() {
  for (const [panel, btn] of PANEL_MAP) {
    setPanelOpen(panel, btn, false);
  }
}

function setMiniInspectorActive(active) {
  isMiniInspectorActive = Boolean(active);
  mobileMiniInspector.hidden = !isMiniInspectorActive;
  viewportShell.classList.toggle('is-mini-inspector', isMiniInspectorActive);
}

function togglePanelExclusive(targetPanel, targetBtn) {
  const willOpen = targetPanel.hidden;
  closeAllPanels();
  if (willOpen) {
    setMiniInspectorActive(false);
  }
  setPanelOpen(targetPanel, targetBtn, willOpen);
}

btnExhibition.addEventListener('click', () => togglePanelExclusive(exhibitionPanel, btnExhibition));
btnInfo.addEventListener('click', () => togglePanelExclusive(specsPanel, btnInfo));
btnControls.addEventListener('click', () => togglePanelExclusive(controlsPanel, btnControls));
btnCaptureToggle.addEventListener('click', () => togglePanelExclusive(capturePanel, btnCaptureToggle));

document.querySelectorAll('[data-close-panel]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.getAttribute('data-close-panel');
    for (const [panel, trigger] of PANEL_MAP) {
      if (panel.id === id) setPanelOpen(panel, trigger, false);
    }
  });
});

function setCleanMode(active) {
  isCleanMode = Boolean(active);
  viewportShell.classList.toggle('is-clean-mode', isCleanMode);
  btnExitCleanMode.hidden = !isCleanMode;
  if (isCleanMode) {
    closeAllPanels();
    setMiniInspectorActive(false);
  }
}

btnCleanMode.addEventListener('click', () => setCleanMode(true));
btnExitCleanMode.addEventListener('click', () => setCleanMode(false));

// =========================================================================
// Exhibition Mockup Manager, Inspector, Upload & Cloud Version UI Wiring
// =========================================================================
const exActiveVerBadge = document.getElementById('ex-active-ver-badge');
const exDirtyDot = document.getElementById('ex-dirty-dot');
const exActiveVerText = document.getElementById('ex-active-ver-text');

const exSelectedBox = document.getElementById('ex-selected-box');
const exSelName = document.getElementById('ex-sel-name');
const exSelCoords = document.getElementById('ex-sel-coords');
const exRotSlider = document.getElementById('ex-rot-slider');
const exRotVal = document.getElementById('ex-rot-val');
const exRenameRow = document.getElementById('ex-rename-row');
const exSelRenameInput = document.getElementById('ex-sel-rename-input');
const btnExRenameSave = document.getElementById('btn-ex-rename-save');
const btnSelQuickUnlock = document.getElementById('btn-sel-quick-unlock');
const exSelDistances = document.getElementById('ex-sel-distances');
const exSelWarnings = document.getElementById('ex-sel-warnings');
const exRoomWarnings = document.getElementById('ex-room-warnings');

const exItemCount = document.getElementById('ex-item-count');
const exItemsList = document.getElementById('ex-items-list');
const exVerNameInput = document.getElementById('ex-ver-name');
const btnExSaveVer = document.getElementById('btn-ex-save-ver');
const btnExOverwriteVer = document.getElementById('btn-ex-overwrite-ver');
const btnExOverwriteLabel = document.getElementById('btn-ex-overwrite-label');
const exVersionsList = document.getElementById('ex-versions-list');

const exAbFlipBox = document.getElementById('ex-ab-flip-box');
const abSelectA = document.getElementById('ab-select-a');
const abSelectB = document.getElementById('ab-select-b');
const btnAbFlip = document.getElementById('btn-ab-flip');
const btnAbFlipLabel = document.getElementById('btn-ab-flip-label');

const btnLockAll = document.getElementById('btn-lock-all');
const btnLockAllLabel = document.getElementById('btn-lock-all-label');
const btnExLockToggle = document.getElementById('btn-ex-lock-toggle');
const exLockStatus = document.getElementById('ex-lock-status');
const exLockSub = document.getElementById('ex-lock-sub');
const btnExLockItem = document.getElementById('btn-ex-lock-item');
const btnExLockItemLabel = document.getElementById('btn-ex-lock-item-label');

const btnExUndo = document.getElementById('btn-ex-undo');
const btnExRedo = document.getElementById('btn-ex-redo');
const btnPrintSetupSheet = document.getElementById('btn-print-setup-sheet');
const btnToggleSnap = document.getElementById('btn-toggle-snap');
const btnToggleBadges = document.getElementById('btn-toggle-badges');
const btnToggleVip = document.getElementById('btn-toggle-vip');

const exUploadFeedback = document.getElementById('ex-upload-feedback');
const toggleDraftCrop = document.getElementById('toggle-draft-crop');
const btnBatchRollup = document.getElementById('btn-batch-rollup');
const exBatchRollupInput = document.getElementById('ex-batch-rollup-input');

const exSyncPill = document.getElementById('ex-sync-pill');
const exSyncText = document.getElementById('ex-sync-text');
const exLogCount = document.getElementById('ex-log-count');
const exLogsList = document.getElementById('ex-logs-list');

const exBmCount = document.getElementById('ex-bm-count');
const btnBmAdd = document.getElementById('btn-bm-add');
const exBookmarksList = document.getElementById('ex-bookmarks-list');

// Drag & Drop Upload Card elements (Per-Item Dynamic Tabs)
let activeUploadItemId = null;
let prevUploadItemId = null;
let lastSelectedId = null;
let lastSyncedVersionId = null;
let customBookmarks = [];
let nudgeStepCm = 10;
let abPlanA = '';
let abPlanB = '';
let latestSummary = null;

const exSlotTabs = document.getElementById('ex-slot-tabs');
const exDzNoItems = document.getElementById('ex-dz-no-items');
const exDropzone = document.getElementById('ex-dropzone');
const exDropzoneInput = document.getElementById('ex-dropzone-input');
const exDzEmpty = document.getElementById('ex-dz-empty');
const exDzSpec = document.getElementById('ex-dz-spec');
const exDzPreview = document.getElementById('ex-dz-preview');
const exDzPreviewImg = document.getElementById('ex-dz-preview-img');
const exDzPreviewName = document.getElementById('ex-dz-preview-name');
const exDzPreviewDims = document.getElementById('ex-dz-preview-dims');
const btnDzChange = document.getElementById('btn-dz-change');
const btnDzReset = document.getElementById('btn-dz-reset');

function setLockIcons(btnEl, locked) {
  if (!btnEl) return;
  const openSvg = btnEl.querySelector('.icon-unlocked');
  const closedSvg = btnEl.querySelector('.icon-locked');
  if (openSvg) openSvg.toggleAttribute('hidden', locked);
  if (closedSvg) closedSvg.toggleAttribute('hidden', !locked);
  btnEl.classList.toggle('is-locked', locked);
  btnEl.setAttribute('aria-pressed', String(locked));
}

function renderWarningPills(containerEl, warnings) {
  if (!containerEl) return;
  const list = Array.isArray(warnings) ? warnings : [];
  if (list.length === 0) {
    containerEl.hidden = true;
    containerEl.innerHTML = '';
    return;
  }
  containerEl.hidden = false;
  containerEl.innerHTML = '';
  for (const msg of list) {
    const pill = document.createElement('div');
    pill.className = 'ex-warn-pill';
    const icon = createLucideIcon('alert-triangle', 13, 2.2);
    if (icon) pill.appendChild(icon);
    const span = document.createElement('span');
    span.textContent = msg;
    pill.appendChild(span);
    containerEl.appendChild(pill);
  }
}

// Fast-path transform readout updater (zero full DOM rebuild during 60fps drag or slider scrub!)
function updateSelectedFastUI(sel) {
  if (!sel) return;
  const isFixed = Boolean(sel.fixed);
  if (isFixed) {
    exSelCoords.textContent = 'ปูเต็มพื้นห้องประชุม (ไม่ต้องปรับมุม)';
    exSelDistances.hidden = true;
    exSelWarnings.hidden = true;
  } else {
    const cmX = Math.round(sel.x * 100);
    const cmZ = Math.round(sel.z * 100);
    exSelCoords.textContent = `X: ${cmX} · Z: ${cmZ} ซม.`;
    exRotSlider.value = String(sel.rotDeg);
    exRotVal.textContent = `${sel.rotDeg}°`;

    if (sel.distances) {
      const { leftCm, backCm, rightCm, frontCm } = sel.distances;
      exSelDistances.textContent = `ห่างผนังซ้าย ${leftCm} ซม. · หลัง ${backCm} ซม. (ขวา ${rightCm} · หน้า ${frontCm})`;
      exSelDistances.hidden = false;
    } else {
      exSelDistances.hidden = true;
    }

    renderWarningPills(exSelWarnings, sel.warnings);
  }

  // Update mobile floating mini-inspector readout if active
  if (isMiniInspectorActive) {
    miniInspName.textContent = sel.label;
    if (isFixed) {
      miniInspInfo.textContent = 'พรมแดงติดพื้นเต็มห้อง';
    } else if (sel.distances) {
      miniInspInfo.textContent = `${sel.rotDeg}° · ซ้าย ${sel.distances.leftCm} · หลัง ${sel.distances.backCm} ซม.`;
    } else {
      miniInspInfo.textContent = `${sel.rotDeg}°`;
    }
  }
}

const exhibition = createExhibitionManager({
  scene,
  camera,
  renderer,
  controls,
  onChange: renderExhibitionUI,
  onTransformChange: (selSummary) => {
    updateSelectedFastUI(selSummary);
    if (Array.isArray(selSummary?.roomWarnings)) {
      renderWarningPills(exRoomWarnings, selSummary.roomWarnings);
    }
  },
});

function renderBookmarksUI() {
  exBmCount.textContent = String(customBookmarks.length);
  btnBmAdd.disabled = customBookmarks.length >= 3;
  exBookmarksList.innerHTML = '';

  if (customBookmarks.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'ex-empty-msg';
    empty.textContent = 'ยังไม่มีมุมกล้องส่วนตัว · กด “บันทึกมุมนี้” เพื่อเก็บมุมนำเสนอ (เก็บลงเวอร์ชันที่บันทึกได้)';
    exBookmarksList.appendChild(empty);
    return;
  }

  for (const bm of customBookmarks) {
    const chip = document.createElement('div');
    chip.className = 'ex-bm-chip';

    const jumpBtn = document.createElement('button');
    jumpBtn.type = 'button';
    jumpBtn.className = 'ex-bm-jump';
    const bmIcon = createLucideIcon('bookmark', 12, 2.2);
    if (bmIcon) jumpBtn.appendChild(bmIcon);
    const labelSpan = document.createElement('span');
    labelSpan.textContent = bm.name || bm.label || 'มุมกล้อง';
    jumpBtn.appendChild(labelSpan);
    jumpBtn.addEventListener('click', () => {
      document.querySelectorAll('[data-cam].is-active').forEach((b) => b.classList.remove('is-active'));
      const pos = Array.isArray(bm.pos)
        ? new THREE.Vector3(bm.pos[0], bm.pos[1], bm.pos[2])
        : new THREE.Vector3(bm.pos.x, bm.pos.y, bm.pos.z);
      const target = Array.isArray(bm.target)
        ? new THREE.Vector3(bm.target[0], bm.target[1], bm.target[2])
        : new THREE.Vector3(bm.target.x, bm.target.y, bm.target.z);
      const fov = Number.isFinite(bm.fov) ? bm.fov : 48;
      startCameraTransition(pos, target, fov, 680);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'ex-bm-del';
    delBtn.setAttribute('aria-label', `ลบมุมกล้อง ${bm.name || ''}`);
    const xIcon = createLucideIcon('x', 12, 2.4);
    if (xIcon) delBtn.appendChild(xIcon);
    delBtn.addEventListener('click', () => {
      customBookmarks = customBookmarks.filter((b) => b.id !== bm.id);
      renderBookmarksUI();
    });

    chip.append(jumpBtn, delBtn);
    exBookmarksList.appendChild(chip);
  }
}

function renderAbFlipUI(versions, activeVersionId) {
  if (!Array.isArray(versions) || versions.length < 2) {
    exAbFlipBox.hidden = true;
    return;
  }
  exAbFlipBox.hidden = false;

  const ids = new Set(versions.map((v) => v.id));
  if (!ids.has(abPlanA)) abPlanA = versions[0].id;
  if (!ids.has(abPlanB) || abPlanB === abPlanA) {
    abPlanB = versions.find((v) => v.id !== abPlanA)?.id || versions[1].id;
  }

  const populateSelect = (selectEl, selectedVal) => {
    selectEl.innerHTML = '';
    for (const v of versions) {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = v.name;
      if (v.id === selectedVal) opt.selected = true;
      selectEl.appendChild(opt);
    }
  };

  populateSelect(abSelectA, abPlanA);
  populateSelect(abSelectB, abPlanB);

  if (activeVersionId === abPlanA) {
    btnAbFlipLabel.textContent = 'สลับไปแผน B';
  } else if (activeVersionId === abPlanB) {
    btnAbFlipLabel.textContent = 'สลับไปแผน A';
  } else {
    btnAbFlipLabel.textContent = 'สลับ A ↔ B';
  }
}

function formatShortDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('th-TH', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function copyShareUrl(versionId, versionName) {
  const url = `${window.location.origin}${window.location.pathname}?layout=${encodeURIComponent(versionId)}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(url)
      .then(() => showToast(`คัดลอกลิงก์ "${versionName}" แล้ว ส่งใน LINE ได้เลย`, 'success'))
      .catch(() => fallbackCopyText(url, versionName));
  } else {
    fallbackCopyText(url, versionName);
  }
}

function fallbackCopyText(text, label) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(`คัดลอกลิงก์ "${label}" แล้ว`, 'success');
  } catch {
    window.prompt('คัดลอกลิงก์สำหรับแชร์รูปแบบนี้:', text);
  }
}

function renderExhibitionUI(summary) {
  latestSummary = summary;
  exItemCount.textContent = String(summary.items.length);

  // Sync Active Version + Unsaved Dirty Indicator
  if (summary.activeVersionName) {
    exActiveVerBadge.hidden = false;
    exActiveVerText.textContent = summary.isDirty
      ? `${summary.activeVersionName} (ยังไม่บันทึก)`
      : summary.activeVersionName;
    exDirtyDot.hidden = !summary.isDirty;
  } else if (summary.isDirty && summary.items.length > 0) {
    exActiveVerBadge.hidden = false;
    exActiveVerText.textContent = 'รูปแบบใหม่ (ยังไม่บันทึก)';
    exDirtyDot.hidden = false;
  } else {
    exActiveVerBadge.hidden = true;
  }

  // Sync Custom Camera Bookmarks whenever active version switches
  if (summary.activeVersionId !== lastSyncedVersionId) {
    lastSyncedVersionId = summary.activeVersionId;
    customBookmarks = Array.isArray(summary.activeCameraBookmarks)
      ? summary.activeCameraBookmarks.slice(0, 3).map((b, i) => ({
          id: b.id || `bm_${i + 1}`,
          name: b.name || b.label || `มุมที่ ${i + 1}`,
          pos: b.pos,
          target: b.target,
          fov: Number.isFinite(b.fov) ? b.fov : 48,
        }))
      : [];
  }
  renderBookmarksUI();

  // Sync Global Lock UI (Top HUD + Exhibition Drawer banner + Mobile Mini-Inspector)
  const gLocked = Boolean(summary.globalLocked);
  setLockIcons(btnLockAll, gLocked);
  btnLockAllLabel.textContent = gLocked ? 'ล็อกแล้ว' : 'ปลดล็อก';
  btnLockAll.title = gLocked
    ? 'ปลดล็อกชิ้นงานทั้งหมดเพื่อให้ลากปรับตำแหน่งได้'
    : 'ล็อกชิ้นงานทั้งหมด (ป้องกันเมาส์โดนตอนหมุนมุมมอง)';

  setLockIcons(btnExLockToggle, gLocked);
  exLockStatus.textContent = gLocked
    ? 'สถานะ: ล็อกชิ้นงานทั้งหมดแล้ว'
    : 'สถานะ: ปลดล็อก (ลากขยับชิ้นงานได้)';
  exLockSub.textContent = gLocked
    ? 'หมุนดูห้องได้อิสระ · แตะชิ้นงานเพื่อดูระยะหรือเปลี่ยนภาพได้ · คลิกเพื่อปลดล็อก'
    : 'คลิกเพื่อล็อกทั้งหมด ป้องกันเมาส์เลื่อนโดนตอนหมุนห้อง';

  setLockIcons(btnMiniLock, gLocked);

  // Sync Undo / Redo buttons
  btnExUndo.disabled = !summary.canUndo;
  btnExRedo.disabled = !summary.canRedo;
  btnExUndo.title = summary.canUndo
    ? `ย้อนกลับ (${summary.undoCount} ขั้น · Ctrl+Z)`
    : 'ไม่มีประวัติย้อนกลับ';
  btnExRedo.title = summary.canRedo
    ? `ทำซ้ำ (${summary.redoCount} ขั้น · Ctrl+Shift+Z)`
    : 'ไม่มีรายการทำซ้ำ';

  // Sync Helper Toggle Chips (Snap, 3D Badges, Human Scale + VIP Path)
  btnToggleSnap.classList.toggle('is-active', Boolean(summary.snapEnabled));
  btnToggleSnap.setAttribute('aria-pressed', String(Boolean(summary.snapEnabled)));
  btnToggleBadges.classList.toggle('is-active', Boolean(summary.showBadges));
  btnToggleBadges.setAttribute('aria-pressed', String(Boolean(summary.showBadges)));
  btnToggleVip.classList.toggle('is-active', Boolean(summary.showVipGuide));
  btnToggleVip.setAttribute('aria-pressed', String(Boolean(summary.showVipGuide)));

  // Sync Red Carpet tile active state
  const carpetBtn = document.getElementById('tile-btn-carpet');
  const carpetBadge = document.getElementById('carpet-state-badge');
  if (carpetBtn) {
    carpetBtn.classList.toggle('is-carpet-active', Boolean(summary.hasCarpet));
  }
  if (carpetBadge) {
    carpetBadge.textContent = summary.hasCarpet ? 'ปูพรมแล้ว (คลิกเพื่อเอาออก)' : 'ปูเต็มห้อง';
  }

  // Room-Level Obstruction Warnings
  renderWarningPills(exRoomWarnings, summary.warnings);

  // Selected Item Inspector
  if (summary.selected) {
    exSelectedBox.hidden = false;
    exSelName.textContent = summary.selected.label;
    const isFixed = Boolean(summary.selected.fixed);

    // Sync rename input without interrupting user typing
    if (exRenameRow) exRenameRow.hidden = isFixed;
    if (!isFixed && (summary.selected.id !== lastSelectedId || document.activeElement !== exSelRenameInput)) {
      exSelRenameInput.value = summary.selected.customName || '';
    }
    lastSelectedId = summary.selected.id;

    // Show 1-tap quick unlock banner when globally locked
    btnSelQuickUnlock.hidden = !gLocked;

    // Hide rot/nudge/dup/lock/mini-collapse cleanly for fixed red carpet (guaranteed by [hidden] !important)
    const rotRow = exSelectedBox.querySelector('.ex-rot-row');
    const nudgeRow = exSelectedBox.querySelector('.ex-nudge-row');
    const dupBtn = document.getElementById('btn-ex-dup');
    if (rotRow) rotRow.hidden = isFixed;
    if (nudgeRow) nudgeRow.hidden = isFixed;
    if (dupBtn) dupBtn.hidden = isFixed;
    btnExLockItem.hidden = isFixed;
    if (btnMiniCollapse) btnMiniCollapse.hidden = isFixed;

    const itemLocked = Boolean(summary.selected.locked) || gLocked;
    exSelectedBox.classList.toggle('is-item-locked', itemLocked);
    exRotSlider.disabled = itemLocked || isFixed;
    exSelectedBox
      .querySelectorAll('[data-rot-delta], [data-rot-set], [data-nudge-dir], #btn-ex-dup, #btn-ex-del')
      .forEach((el) => {
        if (isFixed) {
          el.disabled = el.id !== 'btn-ex-del' || gLocked;
        } else {
          el.disabled = itemLocked;
        }
      });

    // Also mirror lock/disabled state on mobile mini-inspector buttons
    mobileMiniInspector
      .querySelectorAll('[data-rot-delta], [data-nudge-dir]')
      .forEach((el) => {
        el.disabled = itemLocked || isFixed;
      });

    setLockIcons(btnExLockItem, Boolean(summary.selected.locked));
    btnExLockItemLabel.textContent = summary.selected.locked ? 'ปลดล็อกชิ้นนี้' : 'ล็อกชิ้นนี้';

    updateSelectedFastUI(summary.selected);
  } else {
    lastSelectedId = null;
    exSelectedBox.hidden = true;
    if (isMiniInspectorActive) {
      setMiniInspectorActive(false);
    }
  }

  // Placed Items Chips
  exItemsList.innerHTML = '';
  if (summary.items.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'ex-empty-msg';
    empty.textContent = 'ยังไม่มีชิ้นงานนิทรรศการ (ห้องเปล่าเวอร์ชัน v1)';
    exItemsList.appendChild(empty);
  } else {
    for (const it of summary.items) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `ex-item-chip${summary.selected?.id === it.id ? ' is-selected' : ''}${it.locked ? ' is-locked-chip' : ''}`;
      if (it.locked) {
        const lockSvg = createLucideIcon('lock', 12, 2.3);
        const span = document.createElement('span');
        span.textContent = it.label;
        if (lockSvg) chip.appendChild(lockSvg);
        chip.appendChild(span);
      } else {
        chip.textContent = it.label;
      }
      chip.addEventListener('click', () => exhibition.selectItem(it.id));
      exItemsList.appendChild(chip);
    }
  }

  // Overwrite Active Saved Version Button
  const activeSavedVer = summary.activeVersionId
    ? summary.versions.find((v) => v.id === summary.activeVersionId)
    : null;
  if (activeSavedVer) {
    btnExOverwriteVer.hidden = false;
    btnExOverwriteLabel.textContent = `บันทึกทับ "${activeSavedVer.name}"`;
  } else {
    btnExOverwriteVer.hidden = true;
  }

  // Quick A/B Flip Row
  renderAbFlipUI(summary.versions, summary.activeVersionId);

  // Versions list (Built-in + Cloud Saved Versions with metadata, Pin, Share Link, Danger Delete)
  exVersionsList.innerHTML = '';

  const builtinVersions = [
    { id: '__v1_original__', name: 'v1 — ห้องเปล่าดั้งเดิม' },
    { id: '__preset_recommended__', name: 'Preset — ชุดจัดนิทรรศการแนะนำ (5 ชิ้น)' },
  ];

  for (const bv of builtinVersions) {
    const row = document.createElement('div');
    row.className = 'ex-ver-row is-builtin';
    const info = document.createElement('div');
    info.className = 'ex-ver-info';
    const title = document.createElement('span');
    title.className = 'ex-ver-name';
    title.textContent = bv.name;
    info.appendChild(title);

    const actions = document.createElement('div');
    actions.className = 'ex-ver-actions';
    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'ex-mini-btn';
    restoreBtn.textContent = 'แสดง';
    restoreBtn.addEventListener('click', () => {
      exhibition.restoreVersionById(bv.id);
      if (bv.id === '__v1_original__') {
        document.getElementById('toggle-furniture').checked = false;
        roomObj.groups.furniture.visible = false;
      }
    });
    actions.appendChild(restoreBtn);
    row.append(info, actions);
    exVersionsList.appendChild(row);
  }

  for (const ver of summary.versions) {
    const isPinned = summary.pinnedVersionId === ver.id;
    const isActive = summary.activeVersionId === ver.id;

    const row = document.createElement('div');
    row.className = `ex-ver-row${isActive ? ' is-active-ver' : ''}`;

    const info = document.createElement('div');
    info.className = 'ex-ver-info';

    const nameRow = document.createElement('div');
    nameRow.className = 'ex-ver-name-row';
    const title = document.createElement('span');
    title.className = 'ex-ver-name';
    title.textContent = ver.name;
    title.title = ver.name;
    nameRow.appendChild(title);

    if (isPinned) {
      const pinTag = document.createElement('span');
      pinTag.className = 'ex-ver-pill-tag';
      pinTag.textContent = 'ค่าเริ่มต้น';
      nameRow.appendChild(pinTag);
    }

    if (ver.synced === false) {
      const localTag = document.createElement('span');
      localTag.className = 'ex-ver-pill-tag is-local-only';
      localTag.textContent = 'เฉพาะเครื่องนี้';
      nameRow.appendChild(localTag);
    }

    const meta = document.createElement('span');
    meta.className = 'ex-ver-meta';
    const datePart = formatShortDate(ver.createdAt);
    const countPart = `${Array.isArray(ver.items) ? ver.items.length : 0} ชิ้น`;
    const devPart = ver.device || 'Web';
    meta.textContent = [datePart, countPart, devPart].filter(Boolean).join(' · ');

    info.append(nameRow, meta);

    const actions = document.createElement('div');
    actions.className = 'ex-ver-actions';

    if (ver.synced === false) {
      const syncUpBtn = document.createElement('button');
      syncUpBtn.type = 'button';
      syncUpBtn.className = 'ex-mini-btn ex-mini-btn-upload';
      syncUpBtn.title = `อัปโหลด "${ver.name}" ขึ้น Cloud เพื่อให้เปิดดูได้ทุกเครื่อง`;
      syncUpBtn.setAttribute('aria-label', `อัปโหลด ${ver.name} ขึ้น Cloud`);
      const upIcon = createLucideIcon('cloud-upload', 13, 2.2);
      if (upIcon) syncUpBtn.appendChild(upIcon);
      syncUpBtn.addEventListener('click', async () => {
        syncUpBtn.disabled = true;
        const r = await exhibition.uploadLocalVersionToCloud(ver.id);
        syncUpBtn.disabled = false;
        showToast(
          r?.ok ? `อัปโหลด "${ver.name}" ขึ้น Cloud แล้ว!` : `อัปโหลดไม่สำเร็จ: ${r?.error || 'ลองใหม่อีกครั้ง'}`,
          r?.ok ? 'success' : 'error'
        );
      });
      actions.appendChild(syncUpBtn);
    }

    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'ex-mini-btn';
    restoreBtn.textContent = 'แสดง';
    restoreBtn.title = `โหลดรูปแบบ "${ver.name}"`;
    restoreBtn.addEventListener('click', () => exhibition.restoreVersionById(ver.id));

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = `ex-mini-btn ex-mini-btn-pin${isPinned ? ' is-pinned' : ''}`;
    pinBtn.title = isPinned ? 'ยกเลิกปักหมุดค่าเริ่มต้น' : 'ปักหมุดเป็นค่าเริ่มต้นเมื่อเปิดลิงก์';
    pinBtn.setAttribute('aria-label', pinBtn.title);
    pinBtn.setAttribute('aria-pressed', String(isPinned));
    const pinIcon = createLucideIcon('pin', 13, 2.2);
    if (pinIcon) pinBtn.appendChild(pinIcon);
    pinBtn.addEventListener('click', async () => {
      await exhibition.pinVersion(ver.id, { toggle: true });
      showToast(
        isPinned ? 'ยกเลิกการปักหมุดค่าเริ่มต้นแล้ว' : `ปักหมุด "${ver.name}" เป็นค่าเริ่มต้นทุกเครื่องแล้ว`,
        'success'
      );
    });

    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'ex-mini-btn';
    shareBtn.title = 'คัดลอกลิงก์แชร์รูปแบบนี้ (?layout=...)';
    shareBtn.setAttribute('aria-label', `แชร์ลิงก์ ${ver.name}`);
    const linkIcon = createLucideIcon('link', 13, 2.2);
    if (linkIcon) shareBtn.appendChild(linkIcon);
    shareBtn.addEventListener('click', () => copyShareUrl(ver.id, ver.name));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'ex-mini-btn ex-mini-btn-danger ex-ver-del-sep';
    delBtn.title = `ลบรูปแบบ "${ver.name}" ออกจาก Cloud`;
    delBtn.setAttribute('aria-label', `ลบรูปแบบ ${ver.name}`);
    const trashIcon = createLucideIcon('trash-2', 13, 2.2);
    if (trashIcon) delBtn.appendChild(trashIcon);
    delBtn.addEventListener('click', async () => {
      const ok = window.confirm(
        `ต้องการลบรูปแบบ "${ver.name}" ออกจากรายการที่บันทึกไว้ (รวมถึง Cloud ทุกเครื่อง) ใช่หรือไม่?`
      );
      if (!ok) return;
      await exhibition.deleteSavedVersion(ver.id);
      showToast(`ลบรูปแบบ "${ver.name}" แล้ว`);
    });

    actions.append(restoreBtn, pinBtn, shareBtn, delBtn);
    row.append(info, actions);
    exVersionsList.appendChild(row);
  }

  // Update Dynamic Per-Item Upload Tabs & Dropzone Preview
  const artworkItems = Array.isArray(summary.artworkItems) ? summary.artworkItems : [];

  if (summary.selected && artworkItems.some((a) => a.id === summary.selected.id)) {
    activeUploadItemId = summary.selected.id;
  } else if (!artworkItems.some((a) => a.id === activeUploadItemId)) {
    activeUploadItemId = artworkItems[0]?.id || null;
  }

  // Clear stale feedback when switching target item or when all artwork items are deleted
  if (activeUploadItemId !== prevUploadItemId || artworkItems.length === 0) {
    exUploadFeedback.hidden = true;
    prevUploadItemId = activeUploadItemId;
  }

  renderDynamicUploadTabs(artworkItems);
  renderActiveDropzone(artworkItems);

  // Update Cloud Sync status & Shared Activity Logs
  if (summary.syncStatus && exSyncPill) {
    if (exSyncText) exSyncText.textContent = summary.syncStatus.message;
    exSyncPill.classList.toggle('is-online', summary.syncStatus.state === 'online');
    exSyncPill.classList.toggle(
      'is-local',
      summary.syncStatus.state === 'local' || summary.syncStatus.state === 'readonly'
    );
  }

  if (Array.isArray(summary.logs) && exLogsList && exLogCount) {
    exLogCount.textContent = String(summary.logs.length);
    exLogsList.innerHTML = '';
    for (const lg of summary.logs.slice(0, 25)) {
      const div = document.createElement('div');
      div.className = 'ex-log-item';
      const timeLabel = formatShortDate(lg.timestamp);
      const meta = document.createElement('span');
      meta.className = 'ex-log-meta';
      meta.textContent = `${timeLabel} · ${lg.device || 'Web'}`;
      const body = document.createElement('span');
      body.textContent = lg.summary || '';
      div.append(meta, body);
      exLogsList.appendChild(div);
    }
  }
}

// =========================================================================
// Camera-Relative Nudge Calculation (1 / 5 / 10 cm)
// =========================================================================
const _camDir = new THREE.Vector3();
const _camUp = new THREE.Vector3();

function nudgeSelectedCameraRelative(dir) {
  camera.getWorldDirection(_camDir);
  _camDir.y = 0;

  // Fallback for near-vertical top-down views: project camera screen-up onto floor XZ plane
  if (_camDir.lengthSq() < 1e-4) {
    _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    _camUp.y = 0;
    if (_camUp.lengthSq() < 1e-4) {
      _camDir.set(0, 0, -1);
    } else {
      _camDir.copy(_camUp).normalize();
    }
  } else {
    _camDir.normalize();
  }

  // Right vector on XZ floor plane: forward × worldUp = (-fz, 0, fx)
  const rightX = -_camDir.z;
  const rightZ = _camDir.x;
  const stepM = nudgeStepCm / 100;

  let dx = 0;
  let dz = 0;
  if (dir === 'left') {
    dx = -rightX * stepM;
    dz = -rightZ * stepM;
  } else if (dir === 'right') {
    dx = rightX * stepM;
    dz = rightZ * stepM;
  } else if (dir === 'up') {
    dx = _camDir.x * stepM;
    dz = _camDir.z * stepM;
  } else if (dir === 'down') {
    dx = -_camDir.x * stepM;
    dz = -_camDir.z * stepM;
  }

  exhibition.nudgeSelected(dx, dz);
}

// =========================================================================
// Exhibition Controls Event Listeners
// =========================================================================
document.querySelectorAll('[data-add-item]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const type = btn.getAttribute('data-add-item');
    if (type === 'carpet_red') {
      const res = exhibition.addItem('carpet_red', { toggleIfExists: true });
      if (res === null && exhibition.isGlobalLocked()) {
        showToast('ปลดล็อกชิ้นงานก่อน เพื่อสลับเอาพรมแดงออก', 'error');
      }
    } else {
      exhibition.addItem(type);
    }
  });
});

document.getElementById('btn-ex-preset').addEventListener('click', () => {
  exhibition.applyRecommendedPreset();
});

document.getElementById('btn-ex-clear').addEventListener('click', () => {
  if (exhibition.isGlobalLocked()) {
    showToast('กรุณาปลดล็อกชิ้นงานก่อนล้างรายการทั้งหมด', 'error');
    return;
  }
  const count = latestSummary?.items?.length || 0;
  if (count === 0) return;
  const ok = window.confirm(`ต้องการล้างชิ้นงานนิทรรศการทั้งหมด (${count} ชิ้น) ออกจากห้องใช่หรือไม่?`);
  if (!ok) return;
  exhibition.clearAll();
});

// Undo / Redo + Printable 2D Setup Sheet + Smart Guides
btnExUndo.addEventListener('click', () => exhibition.undo());
btnExRedo.addEventListener('click', () => exhibition.redo());

btnPrintSetupSheet.addEventListener('click', () => {
  const s = exhibition.getSummary();
  const res = openPrintableSetupSheet({
    items: s.items,
    versionName: s.activeVersionName || 'รูปแบบการจัดนิทรรศการปัจจุบัน',
    warnings: s.warnings,
  });
  if (!res?.ok) {
    showToast(res?.error || 'ไม่สามารถเปิดหน้าพิมพ์ผังได้', 'error', 3600);
  }
});

btnToggleSnap.addEventListener('click', () => exhibition.toggleSnapEnabled());
btnToggleBadges.addEventListener('click', () => exhibition.toggleShowBadges());
btnToggleVip.addEventListener('click', () => exhibition.toggleShowVipGuide());

// Selected Item Rotation (Fast-path preview on input, commit undo snapshot on change)
exRotSlider.addEventListener('input', (e) => {
  exhibition.setSelectedRotation(Number(e.target.value), { preview: true });
});

exRotSlider.addEventListener('change', () => {
  exhibition.commitTransform();
});

document.querySelectorAll('[data-rot-delta]').forEach((btn) => {
  btn.addEventListener('click', () => {
    exhibition.rotateSelectedBy(Number(btn.getAttribute('data-rot-delta')));
  });
});

document.querySelectorAll('[data-rot-set]').forEach((btn) => {
  btn.addEventListener('click', () => {
    exhibition.setSelectedRotation(Number(btn.getAttribute('data-rot-set')));
  });
});

// Nudge Step Selector (1 / 5 / 10 cm) & Camera-Relative Nudge Arrows
document.querySelectorAll('[data-nudge-step]').forEach((btn) => {
  btn.addEventListener('click', () => {
    nudgeStepCm = Number(btn.getAttribute('data-nudge-step')) || 10;
    document.querySelectorAll('[data-nudge-step]').forEach((b) => {
      b.classList.toggle('is-active', b === btn);
    });
  });
});

document.querySelectorAll('[data-nudge-dir]').forEach((btn) => {
  btn.addEventListener('click', () => {
    nudgeSelectedCameraRelative(btn.getAttribute('data-nudge-dir'));
  });
});

// Custom Item Rename
function commitSelectedRename() {
  const sel = exhibition.getSelected();
  if (!sel || sel.fixed) return;
  const trimmed = exSelRenameInput.value.trim();
  if (trimmed === (sel.customName || '')) return;
  exhibition.renameSelected(trimmed);
  showToast(trimmed ? `เปลี่ยนชื่อเป็น "${trimmed}" แล้ว` : 'คืนค่าชื่อเริ่มต้นแล้ว', 'success', 1800);
}

btnExRenameSave.addEventListener('click', commitSelectedRename);
exSelRenameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    commitSelectedRename();
    exSelRenameInput.blur();
  }
});
exSelRenameInput.addEventListener('blur', commitSelectedRename);

// 1-Tap Quick Unlock inside Selected Inspector
btnSelQuickUnlock.addEventListener('click', () => {
  exhibition.setGlobalLocked(false);
  showToast('ปลดล็อกชิ้นงานแล้ว ลากหรือปรับมุมได้เลย', 'success', 1800);
});

// Mobile Floating Mini-Inspector Controls
btnMiniCollapse.addEventListener('click', () => {
  setPanelOpen(exhibitionPanel, btnExhibition, false);
  setMiniInspectorActive(true);
  if (latestSummary?.selected) {
    updateSelectedFastUI(latestSummary.selected);
  }
});

btnMiniExpand.addEventListener('click', () => {
  setMiniInspectorActive(false);
  setPanelOpen(exhibitionPanel, btnExhibition, true);
});

btnMiniDone.addEventListener('click', () => {
  setMiniInspectorActive(false);
});

btnMiniLock.addEventListener('click', () => {
  exhibition.toggleGlobalLocked();
});

document.getElementById('btn-ex-dup').addEventListener('click', () => {
  exhibition.duplicateSelected();
});

document.getElementById('btn-ex-del').addEventListener('click', () => {
  exhibition.deleteSelected();
});

btnLockAll.addEventListener('click', () => exhibition.toggleGlobalLocked());
btnExLockToggle.addEventListener('click', () => exhibition.toggleGlobalLocked());
btnExLockItem.addEventListener('click', () => exhibition.toggleSelectedLocked());

// Custom Camera Bookmarks Add Button
btnBmAdd.addEventListener('click', () => {
  if (customBookmarks.length >= 3) {
    showToast('บันทึกมุมกล้องส่วนตัวได้สูงสุด 3 มุม', 'error');
    return;
  }
  const defaultLabel = `มุมที่ ${customBookmarks.length + 1}`;
  const inputName = window.prompt('ตั้งชื่อมุมกล้องส่วนตัว (เช่น มุมรับเสด็จเข้าประตู):', defaultLabel);
  if (inputName === null) return;
  const finalName = inputName.trim().slice(0, 32) || defaultLabel;
  customBookmarks.push({
    id: `bm_${Date.now().toString(36)}`,
    name: finalName,
    pos: {
      x: Number(camera.position.x.toFixed(3)),
      y: Number(camera.position.y.toFixed(3)),
      z: Number(camera.position.z.toFixed(3)),
    },
    target: {
      x: Number(controls.target.x.toFixed(3)),
      y: Number(controls.target.y.toFixed(3)),
      z: Number(controls.target.z.toFixed(3)),
    },
    fov: Math.round(camera.fov),
  });
  renderBookmarksUI();
  showToast(`บันทึกมุม "${finalName}" แล้ว (กดบันทึกเวอร์ชันเพื่อเก็บลง Cloud)`, 'success');
});

// Save New / Overwrite Existing Version + Enter Key Submit
let isSavingVersion = false;

async function handleSaveVersion(overwriteId = null) {
  if (isSavingVersion) return;
  isSavingVersion = true;
  btnExSaveVer.disabled = true;
  btnExOverwriteVer.disabled = true;
  try {
    const nameInput = exVerNameInput.value;
    await exhibition.saveVersion(nameInput, {
      overwriteId: overwriteId || undefined,
      cameraBookmarks: customBookmarks,
    });
    exVerNameInput.value = '';
    showToast(overwriteId ? 'อัปเดตทับเวอร์ชันเรียบร้อยแล้ว' : 'บันทึกรูปแบบใหม่เรียบร้อยแล้ว', 'success');
  } finally {
    isSavingVersion = false;
    btnExSaveVer.disabled = false;
    btnExOverwriteVer.disabled = false;
  }
}

btnExSaveVer.addEventListener('click', () => handleSaveVersion(null));
btnExOverwriteVer.addEventListener('click', () => {
  const id = latestSummary?.activeVersionId;
  if (!id) return;
  handleSaveVersion(id);
});
exVerNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    handleSaveVersion(null);
  }
});

// Quick A/B Flip Listeners
abSelectA.addEventListener('change', () => {
  abPlanA = abSelectA.value;
  renderAbFlipUI(latestSummary?.versions || [], latestSummary?.activeVersionId);
});

abSelectB.addEventListener('change', () => {
  abPlanB = abSelectB.value;
  renderAbFlipUI(latestSummary?.versions || [], latestSummary?.activeVersionId);
});

btnAbFlip.addEventListener('click', () => {
  if (!abPlanA || !abPlanB) return;
  const targetId = latestSummary?.activeVersionId === abPlanA ? abPlanB : abPlanA;
  exhibition.restoreVersionById(targetId);
});

// =========================================================================
// Per-Item Drag-and-Drop Artwork Upload + Draft Crop + Batch Roll-Up Upload
// =========================================================================
function renderDynamicUploadTabs(artworkItems) {
  exSlotTabs.innerHTML = '';
  if (!artworkItems || artworkItems.length === 0) {
    exSlotTabs.hidden = true;
    return;
  }
  exSlotTabs.hidden = false;
  artworkItems.forEach((item, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isActive = item.id === activeUploadItemId;
    btn.className = `ex-slot-tab${isActive ? ' is-active' : ''}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(isActive));
    btn.setAttribute('aria-controls', 'ex-dropzone');
    btn.tabIndex = isActive ? 0 : -1;

    const labelSpan = document.createElement('span');
    labelSpan.textContent = item.label;
    btn.appendChild(labelSpan);

    if (item.artwork) {
      const dot = document.createElement('span');
      dot.className = 'slot-dot';
      btn.appendChild(dot);
    }

    btn.addEventListener('click', () => {
      activeUploadItemId = item.id;
      prevUploadItemId = item.id;
      exUploadFeedback.hidden = true;
      exhibition.selectItem(item.id);
    });

    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const nextIdx =
        e.key === 'ArrowRight'
          ? (index + 1) % artworkItems.length
          : (index - 1 + artworkItems.length) % artworkItems.length;
      const nextItem = artworkItems[nextIdx];
      if (nextItem) {
        activeUploadItemId = nextItem.id;
        prevUploadItemId = nextItem.id;
        exUploadFeedback.hidden = true;
        exhibition.selectItem(nextItem.id);
        requestAnimationFrame(() => {
          const tabs = exSlotTabs.querySelectorAll('[role="tab"]');
          tabs[nextIdx]?.focus();
        });
      }
    });

    exSlotTabs.appendChild(btn);
  });
}

function updateDropzoneSpecText(activeItem) {
  if (!activeItem || !exDzSpec) return;
  const spec = getArtworkSpecForType(activeItem.type);
  if (!spec) return;
  const isDraft = Boolean(toggleDraftCrop?.checked);
  const specLabel =
    activeItem.type === 'board_660' || activeItem.type === 'board_cutout'
      ? '550×250 ซม. (สัดส่วน 11:5)'
      : `${spec.cmText} (${spec.ratioText})`;
  exDzSpec.textContent = isDraft
    ? `${activeItem.label} · โหมดร่าง: ครอปพอดี ${specLabel} อัตโนมัติ · ≤ 10 MB`
    : `${activeItem.label} · สัดส่วน ${specLabel} เท่านั้น · ≤ 10 MB`;
}

function renderActiveDropzone(artworkItems) {
  const activeItem = (artworkItems || []).find((it) => it.id === activeUploadItemId) || null;
  if (!activeItem) {
    exDzNoItems.hidden = false;
    exDropzone.hidden = true;
    exDzPreviewImg.removeAttribute('src');
    delete exDzPreviewImg.dataset.currentSrc;
    return;
  }

  exDzNoItems.hidden = true;
  exDropzone.hidden = false;
  updateDropzoneSpecText(activeItem);

  const spec = getArtworkSpecForType(activeItem.type);
  if (activeItem.artwork && activeItem.artwork.dataUrl) {
    exDzEmpty.hidden = true;
    exDzPreview.hidden = false;
    // Avoid reassigning base64/URL src unnecessarily
    if (exDzPreviewImg.dataset.currentSrc !== activeItem.artwork.dataUrl) {
      exDzPreviewImg.src = activeItem.artwork.dataUrl;
      exDzPreviewImg.dataset.currentSrc = activeItem.artwork.dataUrl;
    }
    exDzPreviewName.textContent = `${activeItem.label}: ${activeItem.artwork.name}`;
    exDzPreviewDims.textContent = activeItem.artwork.isDraftCrop
      ? `${activeItem.artwork.origW}×${activeItem.artwork.origH} px · โหมดร่าง (ครอปพอดี ${spec.cmText})`
      : `${activeItem.artwork.origW}×${activeItem.artwork.origH} px · ตรงสัดส่วน ${spec.cmText}`;
  } else {
    exDzEmpty.hidden = false;
    exDzPreview.hidden = true;
    exDzPreviewImg.removeAttribute('src');
    delete exDzPreviewImg.dataset.currentSrc;
  }
}

function showUploadFeedback(msg, isError) {
  exUploadFeedback.hidden = false;
  exUploadFeedback.textContent = msg;
  exUploadFeedback.classList.toggle('is-error', isError);
  exUploadFeedback.classList.toggle('is-success', !isError);
}

toggleDraftCrop.addEventListener('change', () => {
  const artworkItems = latestSummary?.artworkItems || [];
  const activeItem = artworkItems.find((it) => it.id === activeUploadItemId) || null;
  updateDropzoneSpecText(activeItem);
});

async function handleArtworkFile(file) {
  if (!file || !activeUploadItemId) return;
  const allowDraftCrop = Boolean(toggleDraftCrop?.checked);
  const result = await exhibition.uploadCustomArtworkForItem(activeUploadItemId, file, {
    allowDraftCrop,
  });
  if (result.ok) {
    showUploadFeedback(result.info, false);
  } else {
    showUploadFeedback(result.error, true);
  }
}

exDropzone.addEventListener('click', (e) => {
  if (e.target.closest('button')) return;
  exDropzoneInput.click();
});

// Ignore nested button keydown events so Space/Enter on Change/Reset doesn't reopen file picker
exDropzone.addEventListener('keydown', (e) => {
  if (e.target.closest('button')) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    exDropzoneInput.click();
  }
});

exDropzoneInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  await handleArtworkFile(file);
  exDropzoneInput.value = '';
});

['dragenter', 'dragover'].forEach((evName) => {
  exDropzone.addEventListener(evName, (e) => {
    e.preventDefault();
    e.stopPropagation();
    exDropzone.classList.add('is-dragover');
  });
});

['dragleave', 'drop'].forEach((evName) => {
  exDropzone.addEventListener(evName, (e) => {
    e.preventDefault();
    e.stopPropagation();
    exDropzone.classList.remove('is-dragover');
  });
});

exDropzone.addEventListener('drop', async (e) => {
  const files = e.dataTransfer?.files;
  if (!files || files.length === 0) return;
  if (files.length > 1) {
    const res = await exhibition.batchUploadRollups(files, {
      allowDraftCrop: Boolean(toggleDraftCrop?.checked),
    });
    showUploadFeedback(res.ok ? res.info : res.error, !res.ok);
  } else {
    await handleArtworkFile(files[0]);
  }
});

btnDzChange.addEventListener('click', (e) => {
  e.stopPropagation();
  exDropzoneInput.click();
});

btnDzReset.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!activeUploadItemId) return;
  exhibition.resetItemArtworkToMockup(activeUploadItemId);
  showUploadFeedback('คืนค่าเป็นภาพ Mockup ตั้งต้นเฉพาะชิ้นนี้แล้ว', false);
});

// Batch Multi-Roll-Up Upload
btnBatchRollup.addEventListener('click', () => {
  exBatchRollupInput.click();
});

exBatchRollupInput.addEventListener('change', async (e) => {
  const files = e.target.files;
  if (!files || files.length === 0) return;
  btnBatchRollup.disabled = true;
  try {
    const res = await exhibition.batchUploadRollups(files, {
      allowDraftCrop: Boolean(toggleDraftCrop?.checked),
    });
    showUploadFeedback(res.ok ? res.info : res.error, !res.ok);
    if (res.ok) {
      showToast(res.info, 'success');
    }
  } finally {
    btnBatchRollup.disabled = false;
    exBatchRollupInput.value = '';
  }
});

document.getElementById('btn-ex-sync').addEventListener('click', () => {
  exhibition.syncFromCloud();
});

document.getElementById('btn-ex-export').addEventListener('click', () => {
  exhibition.exportLogsJson();
});

// =========================================================================
// Clean Presentation Capture: Single PNG 2x & 4-View Sheet (PowerPoint/LINE)
// =========================================================================
function triggerPngDownload(canvas, filename) {
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function getDateStamp() {
  return new Date().toISOString().slice(0, 10);
}

function getThaiDateTimeLabel() {
  return new Date().toLocaleString('th-TH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function captureCurrentViewPng() {
  setPanelOpen(capturePanel, btnCaptureToggle, false);

  const prevSelVis = exhibition.getSelectionRingVisibility();
  const prevDpr = renderer.getPixelRatio();
  const w = Math.max(1, host.clientWidth);
  const h = Math.max(1, host.clientHeight);

  // Render crisp 2x resolution (capped safely for mobile GPUs)
  const scale = Math.min(2, 2400 / Math.max(w, h));
  const outW = Math.round(w * scale);
  const outH = Math.round(h * scale);

  try {
    exhibition.setSelectionVisible(false);
    renderer.setPixelRatio(1);
    renderer.setSize(outW, outH, false);
    camera.aspect = outW / Math.max(1, outH);
    camera.updateProjectionMatrix();
    updateSmartCutaway();
    renderer.render(scene, camera);

    const footerH = Math.round(Math.max(54, outH * 0.055));
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH + footerH;
    const ctx = outCanvas.getContext('2d');

    ctx.drawImage(renderer.domElement, 0, 0, outW, outH);

    // Clean architectural footer bar
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, outH, outW, footerH);

    const verName = latestSummary?.activeVersionName || 'แบบจำลองจัดนิทรรศการ 3D';
    const itemCount = latestSummary?.items?.length || 0;
    const fontSize = Math.round(Math.max(15, footerH * 0.34));

    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 ${fontSize}px "IBM Plex Sans Thai", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(
      `อาคารทันตพัฒนรักษ์ (897×540×300 ซม.) · ${verName} (${itemCount} ชิ้น)`,
      Math.round(footerH * 0.45),
      outH + footerH / 2
    );

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `500 ${Math.round(fontSize * 0.85)}px "IBM Plex Sans Thai", sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(getThaiDateTimeLabel(), outW - Math.round(footerH * 0.45), outH + footerH / 2);

    triggerPngDownload(outCanvas, `3dplan-view-${getDateStamp()}.png`);
    showToast('บันทึกภาพมุมปัจจุบัน (PNG 2×) แล้ว', 'success');
  } catch (err) {
    showToast(`ไม่สามารถถ่ายภาพได้: ${err?.message || 'เกิดข้อผิดพลาด'}`, 'error');
  } finally {
    exhibition.setSelectionVisible(prevSelVis);
    renderer.setPixelRatio(prevDpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    updateSmartCutaway();
    renderer.render(scene, camera);
  }
}

function captureFourViewSheetPng() {
  setPanelOpen(capturePanel, btnCaptureToggle, false);

  const prevSelVis = exhibition.getSelectionRingVisibility();
  const prevDpr = renderer.getPixelRatio();
  const prevW = Math.max(1, host.clientWidth);
  const prevH = Math.max(1, host.clientHeight);
  const savedPos = camera.position.clone();
  const savedTarget = controls.target.clone();
  const savedFov = camera.fov;
  const savedTransition = activeTransition;
  activeTransition = null;

  const VIEWS = [
    { key: 'cutaway', label: '1. มุมมองรวม 3D (Cutaway)' },
    { key: 'interior', label: '2. ภายในห้องประชุม (Interior)' },
    { key: 'tornos', label: '3. มองทะลุกระจก 230 ซม. (TORNOS CNC)' },
    { key: 'top', label: '4. แปลนพื้นด้านบน (Top View)' },
  ];

  const tileW = 1200;
  const tileH = 675; // 16:9
  const pad = 24;
  const headerH = 92;
  const footerH = 44;

  const sheetW = tileW * 2 + pad * 3;
  const sheetH = headerH + tileH * 2 + pad * 3 + footerH;

  try {
    exhibition.setSelectionVisible(false);
    renderer.setPixelRatio(1);
    renderer.setSize(tileW, tileH, false);
    camera.aspect = tileW / tileH;

    const sheet = document.createElement('canvas');
    sheet.width = sheetW;
    sheet.height = sheetH;
    const ctx = sheet.getContext('2d');

    // Architectural sheet background
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, sheetW, sheetH);

    // Header bar
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, sheetW, headerH);

    const verName = latestSummary?.activeVersionName || 'รูปแบบจัดนิทรรศการปัจจุบัน';
    const itemCount = latestSummary?.items?.length || 0;

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 30px "IBM Plex Sans Thai", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('แบบจำลอง 3 มิติ จัดนิทรรศการ อาคารทันตพัฒนรักษ์ · คณะทันตแพทยศาสตร์ มช.', pad + 4, 34);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 20px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText(
      `รูปแบบ: ${verName} · ชิ้นงาน ${itemCount} รายการ · ห้องประชุม 897×540×300 ซม.`,
      pad + 4,
      68
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 20px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText(getThaiDateTimeLabel(), sheetW - pad - 4, headerH / 2);

    // Render each of the 4 preset angles cleanly
    VIEWS.forEach((v, idx) => {
      const preset = CAMERA_PRESETS[v.key];
      if (!preset) return;
      camera.position.copy(preset.pos);
      controls.target.copy(preset.target);
      camera.fov = preset.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(preset.target);
      updateSmartCutaway();
      renderer.render(scene, camera);

      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = pad + col * (tileW + pad);
      const y = headerH + pad + row * (tileH + pad);

      // Subtle card border + render image
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 2, y - 2, tileW + 4, tileH + 4);
      ctx.drawImage(renderer.domElement, x, y, tileW, tileH);

      // Clean quadrant title badge
      ctx.font = '700 22px "IBM Plex Sans Thai", sans-serif';
      const labelW = ctx.measureText(v.label).width + 32;
      const badgeX = x + 16;
      const badgeY = y + tileH - 54;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.beginPath();
      ctx.roundRect(badgeX, badgeY, labelW, 38, 10);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(v.label, badgeX + 16, badgeY + 19);
      ctx.restore();
    });

    // Footer note
    ctx.fillStyle = '#475569';
    ctx.font = '500 17px "IBM Plex Sans Thai", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      '3D Room Perspective Viewer v2.1.0 · ชุดภาพ 4 มุมสำหรับนำเสนอ PowerPoint / ส่ง LINE',
      sheetW / 2,
      sheetH - footerH / 2
    );

    triggerPngDownload(sheet, `3dplan-4views-${getDateStamp()}.png`);
    showToast('บันทึกชุดภาพ 4 มุม (PowerPoint/LINE) เรียบร้อยแล้ว', 'success');
  } catch (err) {
    showToast(`ไม่สามารถสร้างชุดภาพ 4 มุมได้: ${err?.message || 'เกิดข้อผิดพลาด'}`, 'error');
  } finally {
    camera.position.copy(savedPos);
    controls.target.copy(savedTarget);
    camera.fov = savedFov;
    camera.aspect = prevW / prevH;
    camera.updateProjectionMatrix();
    controls.update();
    activeTransition = savedTransition;
    exhibition.setSelectionVisible(prevSelVis);
    renderer.setPixelRatio(prevDpr);
    renderer.setSize(prevW, prevH, false);
    updateSmartCutaway();
    renderer.render(scene, camera);
  }
}

document.getElementById('btn-capture-single').addEventListener('click', captureCurrentViewPng);
document.getElementById('btn-capture-4view').addEventListener('click', captureFourViewSheetPng);

// =========================================================================
// Global Keyboard Shortcuts (Escape, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Delete)
// =========================================================================
function isTypingElement(el) {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    Boolean(el.isContentEditable)
  );
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (isCleanMode) {
      setCleanMode(false);
    }
    closeAllPanels();
    setMiniInspectorActive(false);
    return;
  }

  if (isTypingElement(document.activeElement)) return;

  // Undo / Redo: Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y
  const modKey = e.ctrlKey || e.metaKey;
  if (modKey && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) {
      exhibition.redo();
    } else {
      exhibition.undo();
    }
    return;
  }
  if (modKey && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    exhibition.redo();
    return;
  }

  // Delete / Backspace: guarded when drawer is closed or locked
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (exhibitionPanel.hidden && !isMiniInspectorActive) return;
    if (exhibition.isGlobalLocked()) return;
    const sel = exhibition.getSelected();
    if (sel && !sel.locked) {
      e.preventDefault();
      exhibition.deleteSelected();
    }
  }
});

// Initialize Exhibition UI
renderExhibitionUI(exhibition.getSummary());

// Room Display Toggle Controls
document.getElementById('toggle-cutaway').addEventListener('change', (e) => {
  state.autoCutaway = e.target.checked;
});

document.getElementById('toggle-dimensions').addEventListener('change', (e) => {
  roomObj.groups.dimensions.visible = e.target.checked;
});

document.getElementById('toggle-furniture').addEventListener('change', (e) => {
  roomObj.groups.furniture.visible = e.target.checked;
});

document.getElementById('toggle-door').addEventListener('change', (e) => {
  state.doorOpen = e.target.checked;
});

document.getElementById('toggle-ceiling').addEventListener('change', (e) => {
  state.showCeilingInside = e.target.checked;
});

document.getElementById('toggle-cnc').addEventListener('change', (e) => {
  state.showCncRoom = e.target.checked;
  roomObj.groups.cncRoom.visible = state.showCncRoom;
});

// Lighting Mode Buttons
document.querySelectorAll('[data-light]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-light]').forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    applyLightingMode(btn.getAttribute('data-light'));
  });
});

// Camera Preset Buttons
document.querySelectorAll('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    const key = btn.getAttribute('data-cam');
    transitionCamera(key);
    btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  });
});

// Responsive Resize (ResizeObserver only — removes duplicate window.resize listener)
function handleResize() {
  const w = Math.max(1, host.clientWidth);
  const h = Math.max(1, host.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

const resizeObserver = new ResizeObserver(handleResize);
resizeObserver.observe(host);

// Auto-hide gesture hint after 7 seconds
setTimeout(() => {
  const hint = document.getElementById('gesture-hint');
  if (hint) hint.classList.add('is-hidden');
}, 7000);

// Animation Loop
let lastFrameTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);

  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
  lastFrameTime = now;

  // Smooth Camera Preset / Bookmark Transition (clamped t >= 0)
  if (activeTransition) {
    const t = Math.max(0, Math.min(1, (now - activeTransition.startTime) / activeTransition.duration));
    const ease = 1 - Math.pow(1 - t, 3); // cubic ease-out
    camera.position.lerpVectors(activeTransition.startPos, activeTransition.endPos, ease);
    controls.target.lerpVectors(activeTransition.startTarget, activeTransition.endTarget, ease);
    camera.fov = THREE.MathUtils.lerp(activeTransition.startFov, activeTransition.endFov, ease);
    camera.updateProjectionMatrix();
    if (t >= 1) {
      activeTransition = null;
    }
  }

  // Frame-Rate Independent Smooth Sliding Entrance Door Animation
  const targetDoorZ = state.doorOpen ? roomObj.slidingDoor.openZ : roomObj.slidingDoor.closedZ;
  const doorAlpha = 1 - Math.exp(-6.5 * dt);
  roomObj.slidingDoor.mesh.position.z = THREE.MathUtils.lerp(
    roomObj.slidingDoor.mesh.position.z,
    targetDoorZ,
    doorAlpha
  );

  controls.update();
  updateSmartCutaway();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

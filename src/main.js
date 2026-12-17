import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildRoomScene, ROOM } from './roomBuilder.js';
import { createExhibitionManager, getArtworkSpecForType } from './exhibitionManager.js';
import { hydrateLucideIcons, createLucideIcon } from './icons.js';

// Hydrate all static Lucide SVG icons before wiring controls
hydrateLucideIcons(document);

const host = document.getElementById('canvas-host');

// Scene & Camera
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe6ecf3);
scene.fog = new THREE.Fog(0xe6ecf3, 22, 48);

const camera = new THREE.PerspectiveCamera(
  46,
  host.clientWidth / Math.max(1, host.clientHeight),
  0.1,
  120
);

function getAdaptivePreset(presetKey) {
  const base = CAMERA_PRESETS[presetKey];
  if (!base) return null;
  const aspect = host.clientWidth / Math.max(1, host.clientHeight);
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

// Renderer
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(host.clientWidth, host.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
host.appendChild(renderer.domElement);

// Soft studio environment map for crisp floor tile & glass reflections
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTex;
scene.environmentIntensity = 0.55;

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

// OrbitControls tuned for silky desktop mouse + mobile touch
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.78;
controls.panSpeed = 0.8;
controls.zoomSpeed = 0.9;
controls.minDistance = 0.8;
controls.maxDistance = 24;
controls.maxPolarAngle = Math.PI * 0.495; // Keep above floor plane
controls.screenSpacePanning = true;
controls.touches = {
  ONE: THREE.TOUCH.ROTATE,
  TWO: THREE.TOUCH.DOLLY_PAN,
};
controls.target.set(0, 1.25, 0);
controls.update();

// State
const state = {
  autoCutaway: true,
  showCeilingInside: true,
  showCncRoom: true,
  doorOpen: false,
  lightMode: 'day',
};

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
    // Straight-on view of Left 660 cm closed wall with 2 pillars & 2 square windows (Photo 4)
    pos: new THREE.Vector3(2.2, 1.55, -0.7),
    target: new THREE.Vector3(-2.7, 1.48, -0.7),
    fov: 56,
  },
  back: {
    // Straight-on view of Back wall with 230 cm horizontal glass window (Photo 3)
    pos: new THREE.Vector3(0.05, 1.52, 2.25),
    target: new THREE.Vector3(0.05, 1.45, -4.3),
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

let activeTransition = null;

function transitionCamera(presetKey) {
  const preset = getAdaptivePreset(presetKey);
  if (!preset) return;
  activeTransition = {
    startPos: camera.position.clone(),
    endPos: preset.pos,
    startTarget: controls.target.clone(),
    endTarget: preset.target,
    startFov: camera.fov,
    endFov: preset.fov,
    startTime: performance.now(),
    duration: 720,
  };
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

// Cancel animated camera transition if the user starts dragging manually
controls.addEventListener('start', () => {
  activeTransition = null;
  const hint = document.getElementById('gesture-hint');
  if (hint && !hint.classList.contains('is-hidden')) {
    hint.classList.add('is-hidden');
  }
});

// Smart Auto-Cutaway: hides walls & ceiling blocking the view when orbiting outside
function updateSmartCutaway() {
  const { leftWall, backWall, rightWall, frontWall, ceiling, cncCeiling } = roomObj.groups;

  const halfW = ROOM.W / 2;
  const halfL = ROOM.L / 2;
  const camX = camera.position.x;
  const camY = camera.position.y;
  const camZ = camera.position.z;

  const isInsideMeeting =
    Math.abs(camX) < halfW - 0.12 &&
    Math.abs(camZ) < halfL - 0.12 &&
    camY > 0.05 &&
    camY < ROOM.H - 0.05;

  const isInsideCnc =
    camX > -halfW + 0.1 &&
    camX < halfW + 4.2 &&
    camZ < -halfL - 0.1 &&
    camZ > -9.6 &&
    camY > 0.05 &&
    camY < ROOM.H - 0.05;

  if (!state.autoCutaway) {
    leftWall.visible = true;
    backWall.visible = true;
    rightWall.visible = true;
    frontWall.visible = true;
    ceiling.visible = state.showCeilingInside;
    cncCeiling.visible = state.showCeilingInside;
    return;
  }

  if (isInsideMeeting || isInsideCnc) {
    leftWall.visible = true;
    backWall.visible = true;
    rightWall.visible = true;
    frontWall.visible = true;
    ceiling.visible = state.showCeilingInside;
    cncCeiling.visible = state.showCeilingInside;
    return;
  }

  // Outside orbit: hide ceilings when camera is above roof level
  const showCeil = state.showCeilingInside && camY < ROOM.H - 0.15;
  ceiling.visible = showCeil;
  cncCeiling.visible = showCeil;

  // Hide outer solid walls sitting directly between outside camera and interior
  // Keep shared 230 cm window wall (backWall) & right glass wall visible so both spaces read clearly
  frontWall.visible = camZ <= halfL + 0.35;
  backWall.visible = true;
  leftWall.visible = camX >= -halfW - 0.35;
  rightWall.visible = true;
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
    roomObj.cncLights.forEach((l) => {
      l.intensity = 1.25;
    });
    roomObj.materials.ledEmissive.emissiveIntensity = 1.6;
    roomObj.materials.cncPanelLed.emissiveIntensity = 1.9;
  }
}

// UI Wiring
const specsPanel = document.getElementById('specs-popover');
const controlsPanel = document.getElementById('controls-drawer');
const exhibitionPanel = document.getElementById('exhibition-drawer');
const btnInfo = document.getElementById('btn-info');
const btnControls = document.getElementById('btn-controls-toggle');
const btnExhibition = document.getElementById('btn-exhibition');

function setPanelOpen(panel, triggerBtn, open) {
  panel.hidden = !open;
  triggerBtn.setAttribute('aria-expanded', String(open));
}

btnExhibition.addEventListener('click', () => {
  const willOpen = exhibitionPanel.hidden;
  setPanelOpen(specsPanel, btnInfo, false);
  setPanelOpen(controlsPanel, btnControls, false);
  setPanelOpen(exhibitionPanel, btnExhibition, willOpen);
});

btnInfo.addEventListener('click', () => {
  const willOpen = specsPanel.hidden;
  setPanelOpen(controlsPanel, btnControls, false);
  setPanelOpen(exhibitionPanel, btnExhibition, false);
  setPanelOpen(specsPanel, btnInfo, willOpen);
});

btnControls.addEventListener('click', () => {
  const willOpen = controlsPanel.hidden;
  setPanelOpen(specsPanel, btnInfo, false);
  setPanelOpen(exhibitionPanel, btnExhibition, false);
  setPanelOpen(controlsPanel, btnControls, willOpen);
});

document.querySelectorAll('[data-close-panel]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.getAttribute('data-close-panel');
    if (id === 'specs-popover') setPanelOpen(specsPanel, btnInfo, false);
    if (id === 'controls-drawer') setPanelOpen(controlsPanel, btnControls, false);
    if (id === 'exhibition-drawer') setPanelOpen(exhibitionPanel, btnExhibition, false);
  });
});

// Close floating panels on Escape key
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    setPanelOpen(specsPanel, btnInfo, false);
    setPanelOpen(controlsPanel, btnControls, false);
    setPanelOpen(exhibitionPanel, btnExhibition, false);
  }
});

// =========================================================================
// Exhibition Mockup Manager & Version Restore UI Wiring (Additive Only)
// =========================================================================
const exSelectedBox = document.getElementById('ex-selected-box');
const exSelName = document.getElementById('ex-sel-name');
const exSelCoords = document.getElementById('ex-sel-coords');
const exRotSlider = document.getElementById('ex-rot-slider');
const exRotVal = document.getElementById('ex-rot-val');
const exItemCount = document.getElementById('ex-item-count');
const exItemsList = document.getElementById('ex-items-list');
const exVerNameInput = document.getElementById('ex-ver-name');
const exVersionsList = document.getElementById('ex-versions-list');
const btnLockAll = document.getElementById('btn-lock-all');
const btnLockAllLabel = document.getElementById('btn-lock-all-label');
const btnExLockToggle = document.getElementById('btn-ex-lock-toggle');
const exLockStatus = document.getElementById('ex-lock-status');
const exLockSub = document.getElementById('ex-lock-sub');
const btnExLockItem = document.getElementById('btn-ex-lock-item');
const btnExLockItemLabel = document.getElementById('btn-ex-lock-item-label');
const exUploadFeedback = document.getElementById('ex-upload-feedback');
const exSyncPill = document.getElementById('ex-sync-pill');
const exSyncText = document.getElementById('ex-sync-text');
const exLogCount = document.getElementById('ex-log-count');
const exLogsList = document.getElementById('ex-logs-list');

// Drag & Drop Upload Card elements (Per-Item Dynamic Tabs!)
let activeUploadItemId = null;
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
  const openSvg = btnEl.querySelector('.icon-unlocked');
  const closedSvg = btnEl.querySelector('.icon-locked');
  if (openSvg) openSvg.toggleAttribute('hidden', locked);
  if (closedSvg) closedSvg.toggleAttribute('hidden', !locked);
  btnEl.classList.toggle('is-locked', locked);
  btnEl.setAttribute('aria-pressed', String(locked));
}

const exhibition = createExhibitionManager({
  scene,
  camera,
  renderer,
  controls,
  onChange: renderExhibitionUI,
});

function renderExhibitionUI(summary) {
  exItemCount.textContent = String(summary.items.length);

  // Sync Global Lock UI (Top HUD button + Exhibition Drawer banner)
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
    ? 'หมุนดูห้องได้อย่างอิสระ เมาส์จะไม่เลื่อนโดนชิ้นงาน · คลิกเพื่อปลดล็อก'
    : 'คลิกเพื่อล็อกทั้งหมด ป้องกันเมาส์เลื่อนโดนตอนหมุนห้อง';

  // Sync Red Carpet tile active state (ปูแล้ว / ปูเต็มห้อง)
  const carpetBtn = document.getElementById('tile-btn-carpet');
  const carpetBadge = document.getElementById('carpet-state-badge');
  if (carpetBtn) {
    carpetBtn.classList.toggle('is-carpet-active', Boolean(summary.hasCarpet));
  }
  if (carpetBadge) {
    carpetBadge.textContent = summary.hasCarpet ? 'ปูพรมแล้ว (คลิกเพื่อเอาออก)' : 'ปูเต็มห้อง';
  }

  // Selected item inspector
  if (summary.selected) {
    exSelectedBox.hidden = false;
    exSelName.textContent = summary.selected.label;
    const isFixed = Boolean(summary.selected.fixed);
    if (isFixed) {
      exSelCoords.textContent = 'ปูเต็มพื้นห้องประชุม (ไม่ต้องปรับมุม)';
    } else {
      const cmX = Math.round(summary.selected.x * 100);
      const cmZ = Math.round(summary.selected.z * 100);
      exSelCoords.textContent = `X: ${cmX} · Z: ${cmZ} ซม.`;
    }
    exRotSlider.value = String(summary.selected.rotDeg);
    exRotVal.textContent = `${summary.selected.rotDeg}°`;

    const rotRow = exSelectedBox.querySelector('.ex-rot-row');
    const nudgeRow = exSelectedBox.querySelector('.ex-nudge-row');
    const dupBtn = document.getElementById('btn-ex-dup');
    if (rotRow) rotRow.hidden = isFixed;
    if (nudgeRow) nudgeRow.hidden = isFixed;
    if (dupBtn) dupBtn.hidden = isFixed;
    btnExLockItem.hidden = isFixed;

    const itemLocked = Boolean(summary.selected.locked) || gLocked;
    exSelectedBox.classList.toggle('is-item-locked', itemLocked);
    exRotSlider.disabled = itemLocked || isFixed;
    exSelectedBox
      .querySelectorAll('[data-rot-delta], [data-rot-set], [data-nudge], #btn-ex-del')
      .forEach((el) => {
        el.disabled = isFixed ? el.id !== 'btn-ex-del' || gLocked : itemLocked;
      });
    setLockIcons(btnExLockItem, Boolean(summary.selected.locked));
    btnExLockItemLabel.textContent = summary.selected.locked ? 'ปลดล็อกชิ้นนี้' : 'ล็อกชิ้นนี้';
  } else {
    exSelectedBox.hidden = true;
  }

  // Placed items chips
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

  // Versions list (Built-in v1 Restore + Recommended Preset + User Saved Snapshots)
  exVersionsList.innerHTML = '';

  const builtinVersions = [
    { id: '__v1_original__', name: 'v1 — ห้องเปล่าดั้งเดิม' },
    { id: '__preset_recommended__', name: 'Preset — ชุดจัดนิทรรศการแนะนำ (5 ชิ้น)' },
  ];

  for (const bv of builtinVersions) {
    const row = document.createElement('div');
    row.className = 'ex-ver-row is-builtin';
    const title = document.createElement('span');
    title.className = 'ex-ver-name';
    title.textContent = bv.name;
    const actions = document.createElement('div');
    actions.className = 'ex-ver-actions';
    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'ex-mini-btn';
    restoreBtn.textContent = 'แสดง';
    restoreBtn.addEventListener('click', () => {
      exhibition.restoreVersionById(bv.id);
      if (bv.id === '__v1_original__') {
        // Also reset default base toggles cleanly if user restores v1
        document.getElementById('toggle-furniture').checked = false;
        roomObj.groups.furniture.visible = false;
      }
    });
    actions.appendChild(restoreBtn);
    row.append(title, actions);
    exVersionsList.appendChild(row);
  }

  for (const ver of summary.versions) {
    const row = document.createElement('div');
    row.className = 'ex-ver-row';
    const title = document.createElement('span');
    title.className = 'ex-ver-name';
    title.textContent = ver.name;
    title.title = ver.name;

    const actions = document.createElement('div');
    actions.className = 'ex-ver-actions';

    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'ex-mini-btn';
    restoreBtn.textContent = 'แสดง';
    restoreBtn.addEventListener('click', () => exhibition.restoreVersionById(ver.id));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'ex-mini-btn';
    delBtn.textContent = 'ลบ';
    delBtn.addEventListener('click', () => exhibition.deleteSavedVersion(ver.id));

    actions.append(restoreBtn, delBtn);
    row.append(title, actions);
    exVersionsList.appendChild(row);
  }

  // Update Dynamic Per-Item Upload Tabs & Dropzone Preview
  const artworkItems = Array.isArray(summary.artworkItems) ? summary.artworkItems : [];

  // Auto-focus upload tab on the currently selected item if it supports artwork
  if (summary.selected && artworkItems.some((a) => a.id === summary.selected.id)) {
    activeUploadItemId = summary.selected.id;
  } else if (!artworkItems.some((a) => a.id === activeUploadItemId)) {
    activeUploadItemId = artworkItems[0]?.id || null;
  }

  renderDynamicUploadTabs(artworkItems);
  renderActiveDropzone(artworkItems);

  // Update Cloud Sync status & Shared Activity Logs
  if (summary.syncStatus && exSyncPill) {
    if (exSyncText) exSyncText.textContent = summary.syncStatus.message;
    exSyncPill.classList.toggle('is-online', summary.syncStatus.state === 'online');
    exSyncPill.classList.toggle('is-local', summary.syncStatus.state === 'local' || summary.syncStatus.state === 'readonly');
  }

  if (Array.isArray(summary.logs) && exLogsList && exLogCount) {
    exLogCount.textContent = String(summary.logs.length);
    exLogsList.innerHTML = '';
    for (const lg of summary.logs.slice(0, 25)) {
      const div = document.createElement('div');
      div.className = 'ex-log-item';
      const timeLabel = lg.timestamp
        ? new Date(lg.timestamp).toLocaleString('th-TH', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })
        : '';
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

// Add Item buttons
document.querySelectorAll('[data-add-item]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const type = btn.getAttribute('data-add-item');
    if (type === 'carpet_red') {
      exhibition.addItem('carpet_red', { toggleIfExists: true });
    } else {
      exhibition.addItem(type);
    }
  });
});

document.getElementById('btn-ex-preset').addEventListener('click', () => {
  exhibition.applyRecommendedPreset();
});

document.getElementById('btn-ex-clear').addEventListener('click', () => {
  exhibition.clearAll();
});

exRotSlider.addEventListener('input', (e) => {
  exhibition.setSelectedRotation(Number(e.target.value));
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

document.querySelectorAll('[data-nudge]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const [dx, dz] = btn.getAttribute('data-nudge').split(',').map(Number);
    exhibition.nudgeSelected(dx, dz);
  });
});

document.getElementById('btn-ex-dup').addEventListener('click', () => {
  exhibition.duplicateSelected();
});

document.getElementById('btn-ex-del').addEventListener('click', () => {
  exhibition.deleteSelected();
});

const btnExSaveVer = document.getElementById('btn-ex-save-ver');
let isSavingVersion = false;
btnExSaveVer.addEventListener('click', async () => {
  if (isSavingVersion) return;
  isSavingVersion = true;
  btnExSaveVer.disabled = true;
  try {
    await exhibition.saveVersion(exVerNameInput.value);
    exVerNameInput.value = '';
  } finally {
    isSavingVersion = false;
    btnExSaveVer.disabled = false;
  }
});

btnLockAll.addEventListener('click', () => {
  exhibition.toggleGlobalLocked();
});

btnExLockToggle.addEventListener('click', () => {
  exhibition.toggleGlobalLocked();
});

btnExLockItem.addEventListener('click', () => {
  exhibition.toggleSelectedLocked();
});

// Strict-ratio Per-Item Drag-and-Drop Custom Artwork Upload Card (Roll-Up #1,#2,#3... & Backdrop #1...)
function renderDynamicUploadTabs(artworkItems) {
  exSlotTabs.innerHTML = '';
  if (!artworkItems || artworkItems.length === 0) {
    exSlotTabs.hidden = true;
    return;
  }
  exSlotTabs.hidden = false;
  for (const item of artworkItems) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isActive = item.id === activeUploadItemId;
    btn.className = `ex-slot-tab${isActive ? ' is-active' : ''}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(isActive));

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
      exUploadFeedback.hidden = true;
      exhibition.selectItem(item.id);
    });
    exSlotTabs.appendChild(btn);
  }
}

function renderActiveDropzone(artworkItems) {
  const activeItem = (artworkItems || []).find((it) => it.id === activeUploadItemId) || null;
  if (!activeItem) {
    exDzNoItems.hidden = false;
    exDropzone.hidden = true;
    return;
  }

  exDzNoItems.hidden = true;
  exDropzone.hidden = false;
  const spec = getArtworkSpecForType(activeItem.type);
  if (spec && exDzSpec) {
    exDzSpec.textContent = `${activeItem.label} · สัดส่วน ${spec.cmText} (${spec.ratioText}) เท่านั้น · ≤ 10 MB`;
  }
  if (activeItem.artwork && activeItem.artwork.dataUrl) {
    exDzEmpty.hidden = true;
    exDzPreview.hidden = false;
    exDzPreviewImg.src = activeItem.artwork.dataUrl;
    exDzPreviewName.textContent = `${activeItem.label}: ${activeItem.artwork.name}`;
    exDzPreviewDims.textContent = `${activeItem.artwork.origW}×${activeItem.artwork.origH} px · ตรงสัดส่วน ${spec.cmText}`;
  } else {
    exDzEmpty.hidden = false;
    exDzPreview.hidden = true;
  }
}

function showUploadFeedback(msg, isError) {
  exUploadFeedback.hidden = false;
  exUploadFeedback.textContent = msg;
  exUploadFeedback.classList.toggle('is-error', isError);
  exUploadFeedback.classList.toggle('is-success', !isError);
}

async function handleArtworkFile(file) {
  if (!file || !activeUploadItemId) return;
  const result = await exhibition.uploadCustomArtworkForItem(activeUploadItemId, file);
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

exDropzone.addEventListener('keydown', (e) => {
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
  const file = e.dataTransfer?.files?.[0];
  await handleArtworkFile(file);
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

document.getElementById('btn-ex-sync').addEventListener('click', () => {
  exhibition.syncFromCloud();
});

document.getElementById('btn-ex-export').addEventListener('click', () => {
  exhibition.exportLogsJson();
});

// Delete selected exhibition item with Delete/Backspace when not typing in an input
window.addEventListener('keydown', (e) => {
  if ((e.key === 'Delete' || e.key === 'Backspace') && document.activeElement?.tagName !== 'INPUT') {
    if (exhibition.getSelected()) {
      exhibition.deleteSelected();
    }
  }
});

// Initialize Exhibition UI (starts cleanly empty = v1 room until user adds or clicks preset)
renderExhibitionUI(exhibition.getSummary());

// Toggle Controls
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
    // Keep camera preset button visible in scrollable strip on mobile
    btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  });
});

// Responsive Resize (handles mobile address bar & orientation changes cleanly)
function handleResize() {
  const w = host.clientWidth;
  const h = Math.max(1, host.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

const resizeObserver = new ResizeObserver(handleResize);
resizeObserver.observe(host);
window.addEventListener('resize', handleResize);

// Auto-hide gesture hint after 7 seconds
setTimeout(() => {
  const hint = document.getElementById('gesture-hint');
  if (hint) hint.classList.add('is-hidden');
}, 7000);

// Animation Loop
function animate(now) {
  requestAnimationFrame(animate);

  // Smooth Camera Preset Transition
  if (activeTransition) {
    const t = Math.min(1, (now - activeTransition.startTime) / activeTransition.duration);
    const ease = 1 - Math.pow(1 - t, 3); // cubic ease-out
    camera.position.lerpVectors(activeTransition.startPos, activeTransition.endPos, ease);
    controls.target.lerpVectors(activeTransition.startTarget, activeTransition.endTarget, ease);
    camera.fov = THREE.MathUtils.lerp(activeTransition.startFov, activeTransition.endFov, ease);
    camera.updateProjectionMatrix();
    if (t >= 1) {
      activeTransition = null;
    }
  }

  // Smooth Sliding Entrance Door Animation
  const targetDoorZ = state.doorOpen ? roomObj.slidingDoor.openZ : roomObj.slidingDoor.closedZ;
  roomObj.slidingDoor.mesh.position.z = THREE.MathUtils.lerp(
    roomObj.slidingDoor.mesh.position.z,
    targetDoorZ,
    0.1
  );

  controls.update();
  updateSmartCutaway();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

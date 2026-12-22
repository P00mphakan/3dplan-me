import * as THREE from 'three';
import { buildAdjacentCncRoom } from './cncRoomBuilder.js';

/**
 * Architectural Dimensions (1 unit = 1 meter)
 * - Total Length (Z): 8.97 m = 6.36 m main pillar bay (40 cm pillar + 556 cm clear wall + 40 cm pillar) + 2.61 m exterior-adjacent continuation
 * - Total Width  (X): 5.40 m (4.60 m clear between pillars + 0.40 m corner columns)
 * - Ceiling Height (Y): 3.00 m (300 cm)
 */
export const ROOM = {
  W: 5.4,
  L: 8.97,
  H: 3.0,
  CLEAR_BAY_L: 5.56,
  BAY_L: 6.36, // 0.40 pillar + 5.56 clear wall + 0.40 pillar
  EXT_L: 2.61, // 261 cm continuation wall (updated from 200 cm)
  WALL_T: 0.16,
  PILLAR_Z: 0.4,
  PILLAR_X: 0.29,
  SKIRT_H: 0.12,
  BACK_WIN_W: 2.3,
  BACK_WIN_H: 1.2,
  WIN_SILL: 0.85,
  LEFT_WIN_SIZE: 1.26, // 126 x 126 cm square interior glass window
  LEFT_WIN_SILL: 0.8, // 80 cm from floor (top at 206 cm)
  DOOR_W: 1.9,
  DOOR_H: 2.15,
};

function createTileTextures() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Light cool-gray glossy porcelain base (matching photos 2 & 3)
  ctx.fillStyle = '#d3d7dc';
  ctx.fillRect(0, 0, size, size);

  // Subtle tile-to-tile tonal variation (2x2 tiles = 1.2m x 1.2m repeat => 60x60 cm tiles)
  const tones = ['#d2d6db', '#d6dade', '#cfd4d9', '#d4d8dd'];
  const half = size / 2;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = tones[r * 2 + c];
      ctx.fillRect(c * half + 3, r * half + 3, half - 6, half - 6);

      // Soft ceramic sheen gradient
      const grad = ctx.createLinearGradient(c * half, r * half, (c + 1) * half, (r + 1) * half);
      grad.addColorStop(0, 'rgba(255,255,255,0.08)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
      grad.addColorStop(1, 'rgba(15,23,42,0.03)');
      ctx.fillStyle = grad;
      ctx.fillRect(c * half + 3, r * half + 3, half - 6, half - 6);
    }
  }

  // Fine grout lines
  ctx.strokeStyle = '#aeb5bd';
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, size, size);
  ctx.beginPath();
  ctx.moveTo(half, 0);
  ctx.lineTo(half, size);
  ctx.moveTo(0, half);
  ctx.lineTo(size, half);
  ctx.stroke();

  const colorTex = new THREE.CanvasTexture(canvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.repeat.set(ROOM.W / 1.2, ROOM.L / 1.2);
  colorTex.anisotropy = 8;

  // Roughness map (glossy tile surface, matte grout)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d');
  rCtx.fillStyle = '#2d2d2d'; // ~0.18 roughness (glossy ceramic)
  rCtx.fillRect(0, 0, size, size);
  rCtx.strokeStyle = '#d8d8d8'; // matte grout
  rCtx.lineWidth = 6;
  rCtx.strokeRect(0, 0, size, size);
  rCtx.beginPath();
  rCtx.moveTo(half, 0);
  rCtx.lineTo(half, size);
  rCtx.moveTo(0, half);
  rCtx.lineTo(size, half);
  rCtx.stroke();

  const roughTex = new THREE.CanvasTexture(rCanvas);
  roughTex.wrapS = THREE.RepeatWrapping;
  roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.repeat.set(ROOM.W / 1.2, ROOM.L / 1.2);
  roughTex.anisotropy = 8;

  return { colorTex, roughTex };
}

function createWallPanelTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f3f2ee';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle vertical seam lines matching the real gypsum panels in photos 2 & 4
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function drawMeetingRoomSignCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 0, 512, 240);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 492, 220);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 66px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('ห้องประชุม', 256, 98);
  ctx.font = '500 40px "IBM Plex Sans Thai", sans-serif';
  ctx.fillStyle = '#dbeafe';
  ctx.fillText('Meeting Room', 256, 168);
}

function createMeetingRoomSignTexture(fontRedraws = null) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 240;
  drawMeetingRoomSignCanvas(canvas);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (fontRedraws) {
    fontRedraws.push(() => {
      drawMeetingRoomSignCanvas(canvas);
      tex.needsUpdate = true;
    });
  }
  return tex;
}

function createAdjacentLabBackdropTexture(isWide = true) {
  const canvas = document.createElement('canvas');
  canvas.width = isWide ? 1024 : 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Soft cool interior room backdrop visible through interior windows
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#c8d2d7');
  bg.addColorStop(0.65, '#aebbc2');
  bg.addColorStop(1, '#8c99a1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, 512);

  // Subtle interior bench / cabinet silhouettes
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(canvas.width * 0.55, 80, canvas.width * 0.32, 320);

  // Overhead duct hint
  ctx.fillStyle = 'rgba(235, 240, 245, 0.55)';
  ctx.fillRect(canvas.width * 0.45, 26, canvas.width * 0.42, 36);

  // Countertop silhouette
  ctx.fillStyle = 'rgba(120, 88, 62, 0.35)';
  ctx.fillRect(canvas.width * 0.12, 330, canvas.width * 0.42, 160);

  // Subtle window glass diagonal sheen
  const sheen = ctx.createLinearGradient(0, 0, canvas.width, 512);
  sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.03)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.14)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, canvas.width, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawDimensionBadgeCanvas(canvas, text, bgColor) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.font = '700 42px "IBM Plex Sans Thai", sans-serif';
  const metrics = ctx.measureText(text);
  const pillW = Math.min(744, Math.max(220, metrics.width + 72));
  const pillH = 82;
  const x = (768 - pillW) / 2;
  const y = (128 - pillH) / 2;

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, 41);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 384, 65, pillW - 44);
}

function createDimensionBadge(text, bgColor = '#0f172a', fontRedraws = null) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 128;
  drawDimensionBadgeCanvas(canvas, text, bgColor);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (fontRedraws) {
    fontRedraws.push(() => {
      drawDimensionBadgeCanvas(canvas, text, bgColor);
      tex.needsUpdate = true;
    });
  }
  const mat = new THREE.SpriteMaterial({
    map: tex,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.15, 0.36, 1);
  sprite.renderOrder = 50;
  return sprite;
}

function addDimensionLine(parent, start, end, labelText, color = 0x1d4ed8, badgeBg = '#1e3a8a', fontRedraws = null) {
  const group = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);

  // Main line
  const points = [start, end];
  const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
  const lineMat = new THREE.LineBasicMaterial({
    color,
    depthTest: false,
    transparent: true,
    opacity: 0.9,
  });
  const line = new THREE.Line(lineGeo, lineMat);
  line.renderOrder = 40;
  group.add(line);

  // End dots/ticks
  const dotGeo = new THREE.SphereGeometry(0.032, 12, 12);
  const dotMat = new THREE.MeshBasicMaterial({ color, depthTest: false });
  const dot1 = new THREE.Mesh(dotGeo, dotMat);
  dot1.position.copy(start);
  dot1.renderOrder = 45;
  const dot2 = new THREE.Mesh(dotGeo, dotMat);
  dot2.position.copy(end);
  dot2.renderOrder = 45;
  group.add(dot1, dot2);

  // Badge
  const badge = createDimensionBadge(labelText, badgeBg, fontRedraws);
  badge.position.copy(mid).add(new THREE.Vector3(0, 0.14, 0));
  if (len < 1.2) {
    badge.scale.set(1.25, 0.31, 1);
  }
  group.add(badge);

  parent.add(group);
  return group;
}

function createBox(w, h, d, material, castShadow = true, receiveShadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

export function buildRoomScene() {
  const root = new THREE.Group();
  const fontRedraws = [];

  const halfW = ROOM.W / 2; // 2.70
  const halfL = ROOM.L / 2; // 4.30

  // Shared PBR Materials
  const { colorTex: floorTex, roughTex: floorRough } = createTileTextures();
  const wallTex = createWallPanelTexture();

  const matWall = new THREE.MeshStandardMaterial({
    map: wallTex,
    color: 0xf6f5f1,
    roughness: 0.86,
    metalness: 0.0,
  });

  const matPillar = new THREE.MeshStandardMaterial({
    color: 0xf4f3ef,
    roughness: 0.82,
    metalness: 0.0,
  });

  const matExteriorWall = new THREE.MeshStandardMaterial({
    color: 0xf0efe9,
    roughness: 0.88,
    metalness: 0.0,
  });

  const matSkirt = new THREE.MeshStandardMaterial({
    color: 0x9aa2ab,
    roughness: 0.55,
    metalness: 0.05,
  });

  const matFloor = new THREE.MeshPhysicalMaterial({
    map: floorTex,
    roughnessMap: floorRough,
    roughness: 0.9,
    metalness: 0.04,
    clearcoat: 0.45,
    clearcoatRoughness: 0.18,
  });

  const matCeiling = new THREE.MeshStandardMaterial({
    color: 0xf9fafb,
    roughness: 0.92,
    metalness: 0.0,
  });

  const matDarkFrame = new THREE.MeshStandardMaterial({
    color: 0x262c34,
    roughness: 0.38,
    metalness: 0.45,
  });

  const matWhiteAlum = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.3,
    metalness: 0.35,
  });

  const matExteriorGlass = new THREE.MeshPhysicalMaterial({
    color: 0xdff1ec,
    transparent: true,
    opacity: 0.28,
    roughness: 0.06,
    metalness: 0.05,
    reflectivity: 0.9,
    clearcoat: 1.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const matInteriorGlass = new THREE.MeshPhysicalMaterial({
    color: 0xcbe0df,
    transparent: true,
    opacity: 0.42,
    roughness: 0.08,
    metalness: 0.1,
    reflectivity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const matLedEmissive = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff8e7,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  // =========================================================================
  // 1. FLOOR + EXTERIOR VERANDA + BASE SLAB
  // =========================================================================
  const floorGroup = new THREE.Group();
  floorGroup.name = 'floor';

  const floorSlab = createBox(ROOM.W + ROOM.WALL_T * 2, 0.18, ROOM.L + ROOM.WALL_T * 2, matFloor, false, true);
  floorSlab.position.set(0, -0.09, 0);
  floorGroup.add(floorSlab);

  // Exterior concrete veranda along right (+X) glass facade (matching photo 6)
  const matConcrete = new THREE.MeshStandardMaterial({
    color: 0xb9bec5,
    roughness: 0.88,
  });
  const veranda = createBox(1.55, 0.18, ROOM.L + 1.4, matConcrete, false, true);
  veranda.position.set(halfW + ROOM.WALL_T + 0.77, -0.11, 0);
  floorGroup.add(veranda);

  // Veranda white step edge
  const stepEdge = createBox(0.18, 0.26, ROOM.L + 1.4, matExteriorWall, true, true);
  stepEdge.position.set(halfW + ROOM.WALL_T + 1.56, -0.22, 0);
  floorGroup.add(stepEdge);

  // Exterior ground plane (subtle architectural studio plinth)
  const matGround = new THREE.MeshStandardMaterial({
    color: 0xdce2ea,
    roughness: 0.95,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), matGround);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.35;
  ground.receiveShadow = true;
  floorGroup.add(ground);

  root.add(floorGroup);

  // =========================================================================
  // 2. LEFT WALL (-X, Closed Interior Side: 556 cm Clear Bay between Pillars + 261 cm Continuation)
  // =========================================================================
  const leftWallGroup = new THREE.Group();
  leftWallGroup.name = 'leftWall';

  const leftX = -halfW - ROOM.WALL_T / 2;

  // Main pillar bay runs from z = -4.485 to z = +1.875 (6.36 m outer-to-outer)
  // Clear wall between the two 40 cm pillars: z = -4.085 to +1.475 (exact 556 cm, center z = -1.305)
  // Left-side square window (when facing left wall, +Z side):
  //   Exact 126 x 126 cm, y = 0.80..2.06 m, aligned 55 cm from a centered 550 cm backdrop's left edge (+1.445)
  //   -> z = -0.365 to +0.895 (center z = +0.265)
  // Right-side square window (symmetric mirror on -Z side):
  //   -> z = -3.505 to -2.245 (center z = -2.875)
  // Extension (+261 cm): z = +1.875 to +4.485 (closed white wall continuation)
  const bayClearZ0 = -halfL + ROOM.PILLAR_Z; // -4.085
  const bayClearZ1 = -halfL + ROOM.BAY_L - ROOM.PILLAR_Z; // +1.475
  const leftWinTop = ROOM.LEFT_WIN_SILL + ROOM.LEFT_WIN_SIZE; // 2.06 m
  const win1Z0 = -3.505;
  const win1Z1 = win1Z0 + ROOM.LEFT_WIN_SIZE; // -2.245
  const win2Z1 = bayClearZ1 - 0.03 - 0.55; // +0.895 (3 cm pillar gap + 55 cm from backdrop left edge)
  const win2Z0 = win2Z1 - ROOM.LEFT_WIN_SIZE; // -0.365

  const leftSegments = [
    // Solid segments along Z: [zStart, zEnd, yBottom, yTop]
    [-halfL, win1Z0, 0, ROOM.H],
    [win1Z0, win1Z1, 0, ROOM.LEFT_WIN_SILL], // Below Win 1
    [win1Z0, win1Z1, leftWinTop, ROOM.H], // Above Win 1
    [win1Z1, win2Z0, 0, ROOM.H], // Solid wall between Win 1 & Win 2
    [win2Z0, win2Z1, 0, ROOM.LEFT_WIN_SILL], // Below Win 2
    [win2Z0, win2Z1, leftWinTop, ROOM.H], // Above Win 2
    [win2Z1, halfL, 0, ROOM.H], // Past Win 2 through mid pillar + 261 cm continuation
  ];

  for (const [z0, z1, y0, y1] of leftSegments) {
    const segL = z1 - z0;
    const segH = y1 - y0;
    const seg = createBox(ROOM.WALL_T, segH, segL, matWall);
    seg.position.set(leftX, y0 + segH / 2, (z0 + z1) / 2);
    leftWallGroup.add(seg);
  }

  // Gray baseboard along entire left wall interior face
  const leftSkirt = createBox(0.018, ROOM.SKIRT_H, ROOM.L, matSkirt, false, true);
  leftSkirt.position.set(-halfW + 0.009, ROOM.SKIRT_H / 2, 0);
  leftWallGroup.add(leftSkirt);

  // Two protruding structural pillars (40 cm along Z x 29 cm protruding along X, matching Sketch 1!)
  const pillarPositionsZ = [
    -halfL + ROOM.PILLAR_Z / 2, // Back-left corner pillar at z = -4.285
    -halfL + ROOM.BAY_L - ROOM.PILLAR_Z / 2, // Mid-left bay pillar at z = +1.675
  ];
  for (const pz of pillarPositionsZ) {
    const pillar = createBox(ROOM.PILLAR_X, ROOM.H, ROOM.PILLAR_Z, matPillar);
    pillar.position.set(-halfW + ROOM.PILLAR_X / 2, ROOM.H / 2, pz);
    leftWallGroup.add(pillar);

    // Pillar skirting wrap
    const pSkirt = createBox(ROOM.PILLAR_X + 0.014, ROOM.SKIRT_H, ROOM.PILLAR_Z + 0.014, matSkirt, false, true);
    pSkirt.position.set(-halfW + ROOM.PILLAR_X / 2, ROOM.SKIRT_H / 2, pz);
    leftWallGroup.add(pSkirt);
  }

  // Two square interior observation windows (126 x 126 cm, y = 80..206 cm) on left wall
  const squareBackdropTex = createAdjacentLabBackdropTexture(false);
  const matSquareBackdrop = new THREE.MeshBasicMaterial({
    map: squareBackdropTex,
    side: THREE.DoubleSide,
  });

  for (const wzCenter of [(win1Z0 + win1Z1) / 2, (win2Z0 + win2Z1) / 2]) {
    const wyCenter = ROOM.LEFT_WIN_SILL + ROOM.LEFT_WIN_SIZE / 2;
    const wSize = ROOM.LEFT_WIN_SIZE;
    const fThick = 0.032;

    // Dark aluminum frame (top, bottom, left, right)
    const topBar = createBox(ROOM.WALL_T + 0.01, fThick, wSize, matDarkFrame, false, true);
    topBar.position.set(leftX, wyCenter + wSize / 2 - fThick / 2, wzCenter);
    const botBar = createBox(ROOM.WALL_T + 0.01, fThick, wSize, matDarkFrame, false, true);
    botBar.position.set(leftX, wyCenter - wSize / 2 + fThick / 2, wzCenter);
    const lBar = createBox(ROOM.WALL_T + 0.01, wSize, fThick, matDarkFrame, false, true);
    lBar.position.set(leftX, wyCenter, wzCenter - wSize / 2 + fThick / 2);
    const rBar = createBox(ROOM.WALL_T + 0.01, wSize, fThick, matDarkFrame, false, true);
    rBar.position.set(leftX, wyCenter, wzCenter + wSize / 2 - fThick / 2);
    leftWallGroup.add(topBar, botBar, lBar, rBar);

    // Interior glass pane
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(wSize - fThick * 2, wSize - fThick * 2), matInteriorGlass);
    glass.rotation.y = Math.PI / 2;
    glass.position.set(-halfW - 0.03, wyCenter, wzCenter);
    leftWallGroup.add(glass);

    // Subtle adjacent room depth plane behind exterior face of left wall
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(wSize - fThick * 2, wSize - fThick * 2), matSquareBackdrop);
    backdrop.rotation.y = Math.PI / 2;
    backdrop.position.set(-halfW - ROOM.WALL_T + 0.01, wyCenter, wzCenter);
    leftWallGroup.add(backdrop);
  }

  // Emergency exit dual-head spotlight mounted high on left wall (matching photo 2 & 4)
  const emBox = createBox(0.08, 0.14, 0.22, matWhiteAlum, true, true);
  emBox.position.set(-halfW + 0.04, 2.66, -1.65);
  leftWallGroup.add(emBox);

  const lampGeo = new THREE.CylinderGeometry(0.032, 0.036, 0.07, 12);
  const lamp1 = new THREE.Mesh(lampGeo, matWhiteAlum);
  lamp1.rotation.z = Math.PI / 2;
  lamp1.position.set(-halfW + 0.07, 2.75, -1.72);
  const lamp2 = lamp1.clone();
  lamp2.position.z = -1.58;
  leftWallGroup.add(lamp1, lamp2);

  root.add(leftWallGroup);

  // =========================================================================
  // 3. BACK WALL (-Z, Interior Side: 230 cm Wide Horizontal Glass Window)
  // =========================================================================
  const backWallGroup = new THREE.Group();
  backWallGroup.name = 'backWall';

  const backZ = -halfL - ROOM.WALL_T / 2;
  // Window spans x = -1.00 to +1.30 (exact 230 cm wide!), y = 0.85 to 2.05 (120 cm tall)
  const bwX0 = -1.0;
  const bwX1 = 1.3;
  const backSegments = [
    [-halfW - ROOM.WALL_T, bwX0, 0, ROOM.H],
    [bwX0, bwX1, 0, ROOM.WIN_SILL],
    [bwX0, bwX1, ROOM.WIN_SILL + ROOM.BACK_WIN_H, ROOM.H],
    [bwX1, halfW + ROOM.WALL_T, 0, ROOM.H],
  ];

  for (const [x0, x1, y0, y1] of backSegments) {
    const segW = x1 - x0;
    const segH = y1 - y0;
    const seg = createBox(segW, segH, ROOM.WALL_T, matWall);
    seg.position.set((x0 + x1) / 2, y0 + segH / 2, backZ);
    backWallGroup.add(seg);
  }

  // Back wall skirting
  const backSkirt = createBox(ROOM.W, ROOM.SKIRT_H, 0.018, matSkirt, false, true);
  backSkirt.position.set(0, ROOM.SKIRT_H / 2, -halfL + 0.009);
  backWallGroup.add(backSkirt);

  // Back-right stepped corner pillar (matching photos 2 & 3)
  const brPillar = createBox(0.32, ROOM.H, 0.38, matPillar);
  brPillar.position.set(halfW - 0.16, ROOM.H / 2, -halfL + 0.19);
  backWallGroup.add(brPillar);

  const brSkirt = createBox(0.334, ROOM.SKIRT_H, 0.394, matSkirt, false, true);
  brSkirt.position.set(halfW - 0.16, ROOM.SKIRT_H / 2, -halfL + 0.19);
  backWallGroup.add(brSkirt);

  // 230 cm horizontal window frame + glass + subtle adjacent lab backdrop
  const bwCenterX = (bwX0 + bwX1) / 2;
  const bwCenterY = ROOM.WIN_SILL + ROOM.BACK_WIN_H / 2;
  const bwF = 0.036;

  const bwTop = createBox(ROOM.BACK_WIN_W, bwF, ROOM.WALL_T + 0.012, matWhiteAlum, false, true);
  bwTop.position.set(bwCenterX, bwCenterY + ROOM.BACK_WIN_H / 2 - bwF / 2, backZ);
  const bwBot = createBox(ROOM.BACK_WIN_W, bwF, ROOM.WALL_T + 0.012, matWhiteAlum, false, true);
  bwBot.position.set(bwCenterX, bwCenterY - ROOM.BACK_WIN_H / 2 + bwF / 2, backZ);
  const bwLeft = createBox(bwF, ROOM.BACK_WIN_H, ROOM.WALL_T + 0.012, matWhiteAlum, false, true);
  bwLeft.position.set(bwX0 + bwF / 2, bwCenterY, backZ);
  const bwRight = createBox(bwF, ROOM.BACK_WIN_H, ROOM.WALL_T + 0.012, matWhiteAlum, false, true);
  bwRight.position.set(bwX1 - bwF / 2, bwCenterY, backZ);
  backWallGroup.add(bwTop, bwBot, bwLeft, bwRight);

  const matClearWindowGlass = new THREE.MeshPhysicalMaterial({
    color: 0xe2f3ef,
    transparent: true,
    opacity: 0.16,
    roughness: 0.05,
    metalness: 0.05,
    reflectivity: 0.9,
    clearcoat: 1.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const bwGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM.BACK_WIN_W - bwF * 2, ROOM.BACK_WIN_H - bwF * 2),
    matClearWindowGlass
  );
  bwGlass.position.set(bwCenterX, bwCenterY, backZ);
  backWallGroup.add(bwGlass);

  root.add(backWallGroup);

  // =========================================================================
  // 3B. ADJACENT CNC LAB ROOM (TORNOS + FOX HE 1000e behind 230 cm window)
  // =========================================================================
  const cnc = buildAdjacentCncRoom({
    matSkirt,
    matWhiteAlum,
    matExteriorGlass,
  });
  root.add(cnc.cncRoomGroup);

  // =========================================================================
  // 4. RIGHT WALL (+X, Exterior Glass Facade + Double Sliding Entrance Door)
  // =========================================================================
  const rightWallGroup = new THREE.Group();
  rightWallGroup.name = 'rightWall';

  const rightX = halfW + ROOM.WALL_T / 2;
  // Layout along Z from -halfL (-4.485 Back) to +halfL (+4.485 Front):
  // -4.485 to -2.685: 1.80 m solid white wall (with corner pillar ~2.0 m total solid zone)
  // -2.685 to +0.765: 3.45 m wide x 3.00 m tall 3-pane frameless floor-to-ceiling glass curtain wall
  // +0.765 to +1.315: 0.55 m structural white pier/column
  // +1.315 to +3.215: 1.90 m wide x 2.15 m tall white aluminum double sliding glass entrance door + transom above
  // +3.215 to +4.485: 1.27 m solid white return wall to front corner
  const rBackW = 1.8;
  const rBackCenterZ = -halfL + rBackW / 2;
  const glassStartZ = -halfL + rBackW; // -2.685
  const glassTotalW = 3.45;
  const pierW = 0.55;
  const pierStartZ = glassStartZ + glassTotalW; // +0.765
  const pierCenterZ = pierStartZ + pierW / 2; // +1.04
  const doorStartZ = pierStartZ + pierW; // +1.315
  const doorEndZ = doorStartZ + ROOM.DOOR_W; // +3.215
  const doorCenterZ = (doorStartZ + doorEndZ) / 2; // +2.265
  const rFrontW = halfL - doorEndZ; // 1.27
  const rFrontCenterZ = (doorEndZ + halfL) / 2; // +3.85

  // Solid wall section near back corner
  const rSolidBack = createBox(ROOM.WALL_T, ROOM.H, rBackW, matExteriorWall);
  rSolidBack.position.set(rightX, ROOM.H / 2, rBackCenterZ);
  rightWallGroup.add(rSolidBack);

  const rSkirtBack = createBox(0.018, ROOM.SKIRT_H, rBackW, matSkirt, false, true);
  rSkirtBack.position.set(halfW - 0.009, ROOM.SKIRT_H / 2, rBackCenterZ);
  rightWallGroup.add(rSkirtBack);

  // 3-Pane Full-Height Frameless Glass Wall (3.45 m)
  const paneCount = 3;
  const paneW = glassTotalW / paneCount;

  // Slim top & bottom aluminum glazing tracks
  const topTrack = createBox(0.07, 0.045, glassTotalW, matWhiteAlum, false, true);
  topTrack.position.set(rightX, ROOM.H - 0.022, glassStartZ + glassTotalW / 2);
  const botTrack = createBox(0.07, 0.045, glassTotalW, matWhiteAlum, false, true);
  botTrack.position.set(rightX, 0.022, glassStartZ + glassTotalW / 2);
  rightWallGroup.add(topTrack, botTrack);

  // 3 frameless glass panels with crisp thin vertical green-tinted glass edge joints
  const matGlassSeam = new THREE.MeshStandardMaterial({
    color: 0x7ab8a8,
    roughness: 0.2,
    metalness: 0.1,
    transparent: true,
    opacity: 0.65,
  });

  for (let i = 0; i < paneCount; i++) {
    const pz = glassStartZ + paneW * (i + 0.5);
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(paneW - 0.008, ROOM.H - 0.09),
      matExteriorGlass
    );
    pane.rotation.y = Math.PI / 2;
    pane.position.set(rightX, ROOM.H / 2, pz);
    rightWallGroup.add(pane);

    if (i > 0) {
      const seam = createBox(0.014, ROOM.H - 0.09, 0.008, matGlassSeam, false, false);
      seam.position.set(rightX, ROOM.H / 2, glassStartZ + paneW * i);
      rightWallGroup.add(seam);
    }
  }

  // Structural white pier between 3-pane glass and sliding door (0.55 m)
  const rPier = createBox(ROOM.WALL_T + 0.08, ROOM.H, pierW, matExteriorWall);
  rPier.position.set(rightX - 0.02, ROOM.H / 2, pierCenterZ);
  rightWallGroup.add(rPier);

  const rPierSkirt = createBox(0.018, ROOM.SKIRT_H, pierW, matSkirt, false, true);
  rPierSkirt.position.set(halfW - 0.06, ROOM.SKIRT_H / 2, pierCenterZ);
  rightWallGroup.add(rPierSkirt);

  // Solid transom wall ABOVE the sliding entrance door (y = 2.15 to 3.00)
  const transomH = ROOM.H - ROOM.DOOR_H;
  const rTransom = createBox(ROOM.WALL_T, transomH, ROOM.DOOR_W, matExteriorWall);
  rTransom.position.set(rightX, ROOM.DOOR_H + transomH / 2, doorCenterZ);
  rightWallGroup.add(rTransom);

  // Solid return wall past entrance door to front corner
  const rSolidFront = createBox(ROOM.WALL_T, ROOM.H, rFrontW, matExteriorWall);
  rSolidFront.position.set(rightX, ROOM.H / 2, rFrontCenterZ);
  rightWallGroup.add(rSolidFront);

  const rSkirtFront = createBox(0.018, ROOM.SKIRT_H, rFrontW, matSkirt, false, true);
  rSkirtFront.position.set(halfW - 0.009, ROOM.SKIRT_H / 2, rFrontCenterZ);
  rightWallGroup.add(rSkirtFront);

  // Outer white aluminum frame for Double Sliding Entrance Door
  const dFrame = 0.048;
  const dTop = createBox(0.1, dFrame, ROOM.DOOR_W, matWhiteAlum);
  dTop.position.set(rightX, ROOM.DOOR_H - dFrame / 2, doorCenterZ);
  const dBot = createBox(0.1, 0.025, ROOM.DOOR_W, matWhiteAlum, false, true);
  dBot.position.set(rightX, 0.0125, doorCenterZ);
  const dJambL = createBox(0.1, ROOM.DOOR_H, dFrame, matWhiteAlum);
  dJambL.position.set(rightX, ROOM.DOOR_H / 2, doorStartZ + dFrame / 2);
  const dJambR = createBox(0.1, ROOM.DOOR_H, dFrame, matWhiteAlum);
  dJambR.position.set(rightX, ROOM.DOOR_H / 2, doorEndZ - dFrame / 2);
  rightWallGroup.add(dTop, dBot, dJambL, dJambR);

  // Helper to build a framed sliding glass door leaf
  function buildDoorLeaf(leafW, leafH, withSign = false) {
    const leaf = new THREE.Group();
    const st = 0.042;
    const thick = 0.036;

    const topR = createBox(thick, st, leafW, matWhiteAlum);
    topR.position.y = leafH / 2 - st / 2;
    const botR = createBox(thick, st * 1.4, leafW, matWhiteAlum);
    botR.position.y = -leafH / 2 + (st * 1.4) / 2;
    const leftS = createBox(thick, leafH, st, matWhiteAlum);
    leftS.position.z = -leafW / 2 + st / 2;
    const rightS = createBox(thick, leafH, st, matWhiteAlum);
    rightS.position.z = leafW / 2 - st / 2;
    leaf.add(topR, botR, leftS, rightS);

    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(leafW - st * 2, leafH - st * 2.4),
      matExteriorGlass
    );
    glass.rotation.y = Math.PI / 2;
    leaf.add(glass);

    // Cream/beige recessed handle plate (matching photo 6)
    const matHandle = new THREE.MeshStandardMaterial({ color: 0xe6dec8, roughness: 0.45 });
    const handle = createBox(0.048, 0.09, 0.09, matHandle, false, false);
    handle.position.set(0, -0.05, withSign ? leafW / 2 - 0.14 : -leafW / 2 + 0.14);
    leaf.add(handle);

    if (withSign) {
      const signTex = createMeetingRoomSignTexture(fontRedraws);
      const signFaceMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.3 });
      const signEdgeMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.35 });
      // 6-face material order: [+X (outward), -X (inside), +Y, -Y, +Z, -Z]
      const signMaterials = [
        signFaceMat,
        signFaceMat,
        signEdgeMat,
        signEdgeMat,
        signEdgeMat,
        signEdgeMat,
      ];
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.14, 0.3), signMaterials);
      sign.position.set(0.016, 0.48, 0);
      leaf.add(sign);
    }

    return leaf;
  }

  const leafW = (ROOM.DOOR_W - dFrame * 2) / 2 + 0.02;
  const leafH = ROOM.DOOR_H - dFrame - 0.03;

  // Fixed leaf (North/glass side)
  const fixedLeaf = buildDoorLeaf(leafW, leafH, false);
  fixedLeaf.position.set(rightX - 0.018, leafH / 2 + 0.025, doorStartZ + dFrame + leafW / 2 - 0.01);
  rightWallGroup.add(fixedLeaf);

  // Sliding leaf (South side, with blue "ห้องประชุม Meeting Room" sign)
  const slidingDoorClosedZ = doorEndZ - dFrame - leafW / 2 + 0.01;
  const slidingDoorOpenZ = slidingDoorClosedZ - (leafW - 0.14);
  const slidingLeaf = buildDoorLeaf(leafW, leafH, true);
  slidingLeaf.position.set(rightX + 0.02, leafH / 2 + 0.025, slidingDoorClosedZ);
  rightWallGroup.add(slidingLeaf);

  // Red fire alarm bell & pull box outside on solid front-right wall (subtle authentic detail from photo 6)
  const matFireRed = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.35, metalness: 0.25 });
  const fireBell = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.045, 20), matFireRed);
  fireBell.rotation.z = Math.PI / 2;
  fireBell.position.set(rightX + ROOM.WALL_T / 2 + 0.02, 2.15, rFrontCenterZ);
  const fireBox = createBox(0.035, 0.12, 0.09, matFireRed, false, false);
  fireBox.position.set(rightX + ROOM.WALL_T / 2 + 0.018, 1.35, rFrontCenterZ);
  rightWallGroup.add(fireBell, fireBox);

  root.add(rightWallGroup);

  // =========================================================================
  // 5. FRONT WALL (+Z, Opposite the 230 cm Window Wall)
  // =========================================================================
  const frontWallGroup = new THREE.Group();
  frontWallGroup.name = 'frontWall';

  const frontZ = halfL + ROOM.WALL_T / 2;
  const fWall = createBox(ROOM.W + ROOM.WALL_T * 2, ROOM.H, ROOM.WALL_T, matWall);
  fWall.position.set(0, ROOM.H / 2, frontZ);
  frontWallGroup.add(fWall);

  const fSkirt = createBox(ROOM.W, ROOM.SKIRT_H, 0.018, matSkirt, false, true);
  fSkirt.position.set(0, ROOM.SKIRT_H / 2, halfL - 0.009);
  frontWallGroup.add(fSkirt);

  root.add(frontWallGroup);

  // =========================================================================
  // 6. CEILING (300 cm Height: Downlights + Linear Slot AC Diffusers + Wi-Fi AP)
  // =========================================================================
  const ceilingGroup = new THREE.Group();
  ceilingGroup.name = 'ceiling';

  const ceilingSlab = createBox(ROOM.W + ROOM.WALL_T * 2, 0.14, ROOM.L + ROOM.WALL_T * 2, matCeiling, false, true);
  ceilingSlab.position.set(0, ROOM.H + 0.07, 0);
  ceilingGroup.add(ceilingSlab);

  // Recessed Round LED Downlights (3 columns x 5 rows, matching photos 2, 3, 4)
  const dlRimGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.012, 24);
  const dlLensGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.016, 24);
  const xCols = [-1.85, 0.0, 1.85];
  const zRows = [-3.55, -1.78, 0.0, 1.78, 3.55];

  for (const lx of xCols) {
    for (const lz of zRows) {
      const rim = new THREE.Mesh(dlRimGeo, matWhiteAlum);
      rim.position.set(lx, ROOM.H - 0.004, lz);
      const lens = new THREE.Mesh(dlLensGeo, matLedEmissive);
      lens.position.set(lx, ROOM.H - 0.006, lz);
      ceilingGroup.add(rim, lens);
    }
  }

  // Linear Slot AC Diffusers along both Left and Right ceiling edges (matching photos 2 & 3)
  const matAcSlot = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  for (const sx of [-halfW + 0.24, halfW - 0.24]) {
    const frame = createBox(0.11, 0.012, ROOM.L - 0.9, matWhiteAlum, false, false);
    frame.position.set(sx, ROOM.H - 0.005, 0);
    const slot1 = createBox(0.022, 0.016, ROOM.L - 1.0, matAcSlot, false, false);
    slot1.position.set(sx - 0.022, ROOM.H - 0.006, 0);
    const slot2 = createBox(0.022, 0.016, ROOM.L - 1.0, matAcSlot, false, false);
    slot2.position.set(sx + 0.022, ROOM.H - 0.006, 0);
    ceilingGroup.add(frame, slot1, slot2);
  }

  // White square ceiling Wi-Fi Access Point (seen in photo 2)
  const wifiAp = createBox(0.22, 0.036, 0.22, matWhiteAlum, false, false);
  wifiAp.position.set(0.25, ROOM.H - 0.018, -0.75);
  ceilingGroup.add(wifiAp);

  root.add(ceilingGroup);

  // =========================================================================
  // 7. OPTIONAL FURNITURE GROUP (Meeting Setup matching Photos 2 & 3)
  // =========================================================================
  const furnitureGroup = new THREE.Group();
  furnitureGroup.name = 'furniture';
  furnitureGroup.visible = false; // Default clean empty architectural room

  const matOak = new THREE.MeshStandardMaterial({
    color: 0xd9ad7c,
    roughness: 0.52,
    metalness: 0.04,
  });
  const matTableLeg = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.35,
    metalness: 0.55,
  });
  const matChairWood = new THREE.MeshStandardMaterial({
    color: 0x8b5e3c,
    roughness: 0.6,
  });
  const matChairMetal = new THREE.MeshStandardMaterial({
    color: 0x3b3532,
    roughness: 0.45,
    metalness: 0.6,
  });

  function createFoldingTable(w, d) {
    const g = new THREE.Group();
    const top = createBox(w, 0.032, d, matOak);
    top.position.y = 0.74;
    g.add(top);

    const apron = createBox(w - 0.08, 0.035, d - 0.08, matTableLeg, false, true);
    apron.position.y = 0.708;
    g.add(apron);

    const legOffsets = [
      [-w / 2 + 0.06, -d / 2 + 0.06],
      [w / 2 - 0.06, -d / 2 + 0.06],
      [-w / 2 + 0.06, d / 2 - 0.06],
      [w / 2 - 0.06, d / 2 - 0.06],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = createBox(0.032, 0.72, 0.032, matTableLeg);
      leg.position.set(lx, 0.36, lz);
      g.add(leg);
    }
    return g;
  }

  function createChair(rotY = 0) {
    const g = new THREE.Group();
    const seat = createBox(0.44, 0.035, 0.44, matChairWood);
    seat.position.y = 0.45;
    const back = createBox(0.42, 0.36, 0.032, matChairWood);
    back.position.set(0, 0.74, -0.2);
    g.add(seat, back);

    for (const [lx, lz] of [
      [-0.19, -0.19],
      [0.19, -0.19],
      [-0.19, 0.19],
      [0.19, 0.19],
    ]) {
      const leg = createBox(0.025, 0.45, 0.025, matChairMetal);
      leg.position.set(lx, 0.225, lz);
      g.add(leg);
    }
    g.rotation.y = rotY;
    return g;
  }

  // U-shaped meeting tables (as photographed in images 2 & 3)
  const tableSpecs = [
    { x: -0.75, z: -0.8, w: 0.6, d: 1.5 },
    { x: -0.75, z: 0.72, w: 0.6, d: 1.5 },
    { x: 0.75, z: -0.8, w: 0.6, d: 1.5 },
    { x: 0.75, z: 0.72, w: 0.6, d: 1.5 },
    { x: 0.0, z: -1.86, w: 2.1, d: 0.6 },
  ];
  for (const t of tableSpecs) {
    const tbl = createFoldingTable(t.w, t.d);
    tbl.position.set(t.x, 0, t.z);
    furnitureGroup.add(tbl);
  }

  // Chairs around U-table
  const chairSpecs = [
    [-1.25, -0.9, Math.PI / 2],
    [-1.25, 0.3, Math.PI / 2],
    [-1.25, 1.15, Math.PI / 2],
    [1.25, -0.9, -Math.PI / 2],
    [1.25, 0.3, -Math.PI / 2],
    [1.25, 1.15, -Math.PI / 2],
    [-0.4, -2.35, 0],
    [0.4, -2.35, 0],
  ];
  for (const [cx, cz, ry] of chairSpecs) {
    const ch = createChair(ry);
    ch.position.set(cx, 0, cz);
    furnitureGroup.add(ch);
  }

  // Small folding side table against the 2m solid right-back wall (matching photo 2 & 3)
  const sideTable = createFoldingTable(0.5, 1.2);
  sideTable.position.set(halfW - 0.32, 0, -3.2);
  furnitureGroup.add(sideTable);

  root.add(furnitureGroup);

  // =========================================================================
  // 8. 3D ARCHITECTURAL DIMENSION LINES & CALLOUTS
  // =========================================================================
  const dimensionsGroup = new THREE.Group();
  dimensionsGroup.name = 'dimensions';

  // Left wall clear span between pillars: 556 cm (from z = -4.085 to z = +1.475)
  addDimensionLine(
    dimensionsGroup,
    new THREE.Vector3(-halfW - 0.55, 0.08, bayClearZ0),
    new THREE.Vector3(-halfW - 0.55, 0.08, bayClearZ1),
    'ฝั่งผนัง (เสาถึงเสา 556 cm)',
    0x1d4ed8,
    '#1e3a8a',
    fontRedraws
  );

  // Extension +261 cm (from mid-pillar outer edge z = +1.875 to front wall +4.485)
  addDimensionLine(
    dimensionsGroup,
    new THREE.Vector3(-halfW - 0.55, 0.08, -halfL + ROOM.BAY_L),
    new THREE.Vector3(-halfW - 0.55, 0.08, halfL),
    'ต่อเพิ่ม +261 cm',
    0x0284c7,
    '#0369a1',
    fontRedraws
  );

  // Total room length 897 cm (outside right veranda)
  addDimensionLine(
    dimensionsGroup,
    new THREE.Vector3(halfW + 1.15, 0.08, -halfL),
    new THREE.Vector3(halfW + 1.15, 0.08, halfL),
    'ฝั่งกระจก+ทางเข้า 897 cm',
    0x0f766e,
    '#115e59',
    fontRedraws
  );

  // Back wall interior glass window 230 cm
  addDimensionLine(
    dimensionsGroup,
    new THREE.Vector3(bwX0, ROOM.WIN_SILL + ROOM.BACK_WIN_H + 0.25, -halfL + 0.14),
    new THREE.Vector3(bwX1, ROOM.WIN_SILL + ROOM.BACK_WIN_H + 0.25, -halfL + 0.14),
    'ช่องกระจก 230 cm',
    0xd97706,
    '#b45309',
    fontRedraws
  );

  // Total room width 540 cm
  addDimensionLine(
    dimensionsGroup,
    new THREE.Vector3(-halfW, 0.08, -halfL - 0.55),
    new THREE.Vector3(halfW, 0.08, -halfL - 0.55),
    'กว้างห้อง 540 cm',
    0x334155,
    '#334155',
    fontRedraws
  );

  // Ceiling height 300 cm
  addDimensionLine(
    dimensionsGroup,
    new THREE.Vector3(-halfW - 0.45, 0, -halfL - 0.45),
    new THREE.Vector3(-halfW - 0.45, ROOM.H, -halfL - 0.45),
    'เพดานสูง 300 cm',
    0xbe123c,
    '#9f1239',
    fontRedraws
  );

  // Corner pillar callout 40 x 29 cm
  const pillarBadge = createDimensionBadge('เสา 40×29 cm', '#475569', fontRedraws);
  pillarBadge.position.set(-halfW + 0.35, 2.55, -halfL + 0.35);
  pillarBadge.scale.set(1.68, 0.28, 1);
  dimensionsGroup.add(pillarBadge);

  // TORNOS + FOX HE 1000e callout badge in adjacent CNC room
  const cncBadge = createDimensionBadge('TORNOS + FOX HE 1000e', '#047857', fontRedraws);
  cncBadge.position.set(0.35, 2.25, -halfL - 3.35);
  cncBadge.scale.set(2.1, 0.35, 1);
  dimensionsGroup.add(cncBadge);

  root.add(dimensionsGroup);

  // Re-bake Thai font canvas textures once web fonts finish loading (cold cache polish)
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    document.fonts.ready
      .then(() => {
        for (const redraw of fontRedraws) {
          redraw();
        }
      })
      .catch(() => {});
  }

  return {
    root,
    groups: {
      leftWall: leftWallGroup,
      backWall: backWallGroup,
      rightWall: rightWallGroup,
      frontWall: frontWallGroup,
      ceiling: ceilingGroup,
      cncRoom: cnc.cncRoomGroup,
      cncCeiling: cnc.cncCeilingGroup,
      cncWalls: cnc.cncOuterWalls,
      furniture: furnitureGroup,
      dimensions: dimensionsGroup,
    },
    slidingDoor: {
      mesh: slidingLeaf,
      closedZ: slidingDoorClosedZ,
      openZ: slidingDoorOpenZ,
    },
    materials: {
      ledEmissive: matLedEmissive,
      cncPanelLed: cnc.matPanelLed,
    },
    cncLights: cnc.cncLights,
  };
}

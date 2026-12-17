import * as THREE from 'three';
import { ROOM } from './roomBuilder.js';

function createBox(w, h, d, material, castShadow = true, receiveShadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

function createLabelTexture(lines, options = {}) {
  const {
    width = 512,
    height = 160,
    bg = '#181c20',
    color = '#ffffff',
    subColor = '#cbd5e1',
    align = 'left',
  } = options;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (bg !== 'transparent') {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const x = align === 'center' ? width / 2 : 24;

  if (lines.length === 1) {
    ctx.fillStyle = color;
    ctx.font = '700 68px "IBM Plex Sans Thai", "Segoe UI", sans-serif';
    ctx.fillText(lines[0], x, height / 2);
  } else {
    ctx.fillStyle = subColor;
    ctx.font = '600 34px "IBM Plex Sans Thai", "Segoe UI", sans-serif';
    ctx.fillText(lines[0], x, height * 0.34);
    ctx.fillStyle = color;
    ctx.font = '700 50px "IBM Plex Sans Thai", "Segoe UI", sans-serif';
    ctx.fillText(lines[1], x, height * 0.7);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMachiningChamberTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#cfd8df');
  grad.addColorStop(0.4, '#8d99a4');
  grad.addColorStop(1, '#3b434b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = '#475569';
  ctx.fillRect(60, 70, 140, 110);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(260, 55, 165, 130);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(190, 110, 85, 34);

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(40, 12, 432, 16);

  const sheen = ctx.createLinearGradient(0, 0, 512, 256);
  sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.02)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.14)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the adjacent TORNOS + FOX HE 1000e CNC Lab behind the 230 cm back window,
 * strictly following the user's hand-drawn floor plan:
 * - Left wall flush with the Meeting Room left wall (x = -2.70 m)
 * - Extends right past the Meeting Room and L-shaped veranda (x = +7.00 m, width = 9.70 m, depth = 5.20 m)
 * - Front-right exterior wall facing the L-shaped veranda with entrance door + 3 concrete steps
 * - Scaled-down complete TORNOS + FOX HE 1000e + full Bar Feeder framed completely inside the 230 cm window
 */
export function buildAdjacentCncRoom(sharedMaterials) {
  const group = new THREE.Group();
  group.name = 'cncRoom';

  const halfW = ROOM.W / 2; // 2.70
  const halfL = ROOM.L / 2; // 4.30
  const wallT = ROOM.WALL_T; // 0.16

  // CNC room dimensions per user's sketch:
  // Left wall flush at x = -2.70; Right wall extends +4.30 m past meeting room right wall -> x = +7.00
  const zFront = -halfL - wallT; // -4.46 (back face of shared 230 cm window wall)
  const cncDepth = 5.2;
  const zBack = zFront - cncDepth; // -9.66
  const zMid = (zFront + zBack) / 2;

  const xLeft = -halfW; // -2.70 (flush with meeting room left wall!)
  const extRightW = 4.3;
  const xRight = halfW + extRightW; // +7.00
  const cncW = xRight - xLeft; // 9.70 m
  const xMid = (xLeft + xRight) / 2; // +2.15

  // Materials
  const matGreenEpoxy = new THREE.MeshPhysicalMaterial({
    color: 0x6fb799,
    roughness: 0.14,
    metalness: 0.03,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
  });

  const matCleanWall = new THREE.MeshStandardMaterial({
    color: 0xf4f5f4,
    roughness: 0.85,
  });

  const matConcrete = new THREE.MeshStandardMaterial({
    color: 0xb9bec5,
    roughness: 0.88,
  });

  const matStepWhite = new THREE.MeshStandardMaterial({
    color: 0xe9ecef,
    roughness: 0.82,
  });

  const matSkirt = sharedMaterials.matSkirt;
  const matWhiteAlum = sharedMaterials.matWhiteAlum;

  // 1. Glossy Mint-Green Epoxy Floor Slab
  const epoxyFloor = createBox(cncW + wallT * 2, 0.18, cncDepth + wallT, matGreenEpoxy, false, true);
  epoxyFloor.position.set(xMid, -0.09, zMid);
  group.add(epoxyFloor);

  // 1B. L-Shaped Exterior Veranda ("ระเบียง") in front of extended CNC room + 3 Steps down
  // Left X edge starts flush at halfW + wallT + 1.55 (zero overlap with meeting room veranda!)
  const upperVerandaLeftX = halfW + wallT + 1.55;
  const upperVerandaRightX = xRight + wallT;
  const porchW = upperVerandaRightX - upperVerandaLeftX;
  const porchCenterX = (upperVerandaLeftX + upperVerandaRightX) / 2;
  const porchD = 2.15;
  const upperVeranda = createBox(porchW, 0.18, porchD, matConcrete, false, true);
  upperVeranda.position.set(porchCenterX, -0.11, zFront + porchD / 2 + 0.08);
  group.add(upperVeranda);

  // White edge curb on L-shaped veranda front
  const porchCurb = createBox(porchW, 0.24, 0.14, matStepWhite, true, true);
  porchCurb.position.set(porchCenterX, -0.2, zFront + porchD + 0.12);
  group.add(porchCurb);

  // 3 Concrete Exterior Steps stepping down from the right-side veranda (matching sketch!)
  const stepsX = xRight - 1.05;
  const stepW = 1.65;
  const stepD = 0.34;
  for (let i = 0; i < 3; i++) {
    const stepH = Math.max(0.06, 0.22 - i * 0.065);
    const step = createBox(stepW, stepH, stepD, i % 2 === 0 ? matConcrete : matStepWhite, true, true);
    step.position.set(stepsX, -0.35 + stepH / 2, zFront + porchD + 0.28 + i * stepD);
    group.add(step);
  }

  // 2. Left Wall of CNC Room (flush with meeting room left wall at x = -2.70)
  const cncLeftWallGroup = new THREE.Group();
  cncLeftWallGroup.name = 'cncLeftWall';

  const cncLeftWall = createBox(wallT, ROOM.H, cncDepth + wallT, matCleanWall);
  cncLeftWall.position.set(xLeft - wallT / 2, ROOM.H / 2, zMid);
  cncLeftWallGroup.add(cncLeftWall);

  const cncLeftSkirt = createBox(0.018, ROOM.SKIRT_H, cncDepth, matSkirt, false, true);
  cncLeftSkirt.position.set(xLeft + 0.009, ROOM.SKIRT_H / 2, zMid);
  cncLeftWallGroup.add(cncLeftSkirt);
  group.add(cncLeftWallGroup);

  // 3. Far Back Wall of CNC Room (z = zBack, full width 9.70 m)
  const cncBackWallGroup = new THREE.Group();
  cncBackWallGroup.name = 'cncBackWall';

  const cncBackWall = createBox(cncW + wallT * 2, ROOM.H, wallT, matCleanWall);
  cncBackWall.position.set(xMid, ROOM.H / 2, zBack - wallT / 2);
  cncBackWallGroup.add(cncBackWall);

  const cncBackSkirt = createBox(cncW, ROOM.SKIRT_H, 0.018, matSkirt, false, true);
  cncBackSkirt.position.set(xMid, ROOM.SKIRT_H / 2, zBack + 0.009);
  cncBackWallGroup.add(cncBackSkirt);

  // White Double Cleanroom Door on far-left back wall (matching photo 1)
  const matDoorLeaf = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const matDoorWin = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.2, metalness: 0.3 });

  const backDoorX = -1.1;
  const dFrame = createBox(1.56, 2.15, 0.06, matWhiteAlum, false, true);
  dFrame.position.set(backDoorX, 1.075, zBack + 0.03);
  cncBackWallGroup.add(dFrame);

  for (const offset of [-0.36, 0.36]) {
    const leaf = createBox(0.7, 2.08, 0.04, matDoorLeaf, false, true);
    leaf.position.set(backDoorX + offset, 1.04, zBack + 0.05);
    const win = createBox(0.24, 0.4, 0.05, matDoorWin, false, false);
    win.position.set(backDoorX + offset, 1.44, zBack + 0.055);
    cncBackWallGroup.add(leaf, win);
  }

  // Sliding cleanroom door on far-right back wall (matching photo 3)
  const rightBackDoorX = 4.55;
  const rbFrame = createBox(1.1, 2.1, 0.05, matWhiteAlum, false, true);
  rbFrame.position.set(rightBackDoorX, 1.05, zBack + 0.025);
  const rbLeaf = createBox(1.0, 2.02, 0.04, matDoorLeaf, false, true);
  rbLeaf.position.set(rightBackDoorX, 1.01, zBack + 0.045);
  const rbWin = createBox(0.32, 0.46, 0.05, matDoorWin, false, false);
  rbWin.position.set(rightBackDoorX, 1.42, zBack + 0.05);
  cncBackWallGroup.add(rbFrame, rbLeaf, rbWin);

  // Red Fire Alarm Bell & Pull Station on CNC back wall
  const matRed = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.35, metalness: 0.2 });
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.042, 20), matRed);
  bell.rotation.x = Math.PI / 2;
  bell.position.set(-2.2, 2.25, zBack + 0.03);
  const pull = createBox(0.075, 0.11, 0.032, matRed, false, false);
  pull.position.set(-2.15, 1.4, zBack + 0.025);
  cncBackWallGroup.add(bell, pull);
  group.add(cncBackWallGroup);

  // 4. Right Wall of CNC Room (x = xRight = +7.00, solid white cleanroom wall)
  const cncRightWallGroup = new THREE.Group();
  cncRightWallGroup.name = 'cncRightWall';

  const cncRightWall = createBox(wallT, ROOM.H, cncDepth + wallT, matCleanWall);
  cncRightWall.position.set(xRight + wallT / 2, ROOM.H / 2, zMid);
  cncRightWallGroup.add(cncRightWall);

  const cncRightSkirt = createBox(0.018, ROOM.SKIRT_H, cncDepth, matSkirt, false, true);
  cncRightSkirt.position.set(xRight - 0.009, ROOM.SKIRT_H / 2, zMid);
  cncRightWallGroup.add(cncRightSkirt);
  group.add(cncRightWallGroup);

  // 5. Front Wall of Extended Right Section (x = +2.70 to +7.00 at z = zFront, facing veranda + entrance door!)
  const frontExtZ = zFront + wallT / 2; // aligns with shared back wall
  const doorW = 1.0;
  const doorH = 2.12;
  const doorX = xRight - 1.25; // Door near right end facing the veranda (as drawn in sketch!)

  // Left segment of extended front wall (from x = +2.70 to door left jamb)
  const seg1W = doorX - doorW / 2 - halfW;
  const frontExtSeg1 = createBox(seg1W, ROOM.H, wallT, matCleanWall);
  frontExtSeg1.position.set(halfW + seg1W / 2, ROOM.H / 2, frontExtZ);
  // Transom above door
  const frontExtTransom = createBox(doorW, ROOM.H - doorH, wallT, matCleanWall);
  frontExtTransom.position.set(doorX, doorH + (ROOM.H - doorH) / 2, frontExtZ);
  // Right segment (from door right jamb to xRight + wallT)
  const seg2W = xRight + wallT - (doorX + doorW / 2);
  const frontExtSeg2 = createBox(seg2W, ROOM.H, wallT, matCleanWall);
  frontExtSeg2.position.set(doorX + doorW / 2 + seg2W / 2, ROOM.H / 2, frontExtZ);
  group.add(frontExtSeg1, frontExtTransom, frontExtSeg2);

  // Entrance door frame & leaf facing veranda
  const extDoorFrame = createBox(doorW + 0.04, doorH + 0.02, wallT + 0.02, matWhiteAlum, false, true);
  extDoorFrame.position.set(doorX, doorH / 2, frontExtZ);
  const extDoorLeaf = createBox(doorW - 0.08, doorH - 0.05, 0.045, matDoorLeaf);
  extDoorLeaf.position.set(doorX, doorH / 2 - 0.01, frontExtZ);
  const extDoorWin = createBox(0.32, 0.56, 0.055, matDoorWin, false, false);
  extDoorWin.position.set(doorX, 1.48, frontExtZ);
  group.add(extDoorFrame, extDoorLeaf, extDoorWin);

  // 6. CNC Room Ceiling with Rectangular LED Flat-Panel Lights
  const cncCeilingGroup = new THREE.Group();
  cncCeilingGroup.name = 'cncCeiling';

  const ceilSlab = createBox(cncW + wallT * 2, 0.14, cncDepth + wallT, matCleanWall, false, true);
  ceilSlab.position.set(xMid, ROOM.H + 0.07, zMid);
  cncCeilingGroup.add(ceilSlab);

  const matPanelLed = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf4f9ff,
    emissiveIntensity: 1.9,
    roughness: 0.15,
  });

  // Neat cleanroom ceiling grid of rectangular LED troffers (matching photo 3)
  for (const px of [-1.4, 0.4, 2.2, 4.0, 5.7]) {
    for (const pz of [zFront - 1.25, zFront - 2.85, zFront - 4.35]) {
      const panelFrame = createBox(0.62, 0.014, 1.12, matWhiteAlum, false, false);
      panelFrame.position.set(px, ROOM.H - 0.005, pz);
      const panelLens = createBox(0.56, 0.018, 1.06, matPanelLed, false, false);
      panelLens.position.set(px, ROOM.H - 0.007, pz);
      cncCeilingGroup.add(panelFrame, panelLens);
    }
  }
  group.add(cncCeilingGroup);

  // Cleanroom interior illumination
  const cncLight1 = new THREE.PointLight(0xf0f9ff, 1.35, 13, 1.4);
  cncLight1.position.set(0.2, ROOM.H - 0.35, zFront - 2.5);
  const cncLight2 = new THREE.PointLight(0xecfdf5, 1.1, 13, 1.4);
  cncLight2.position.set(4.2, ROOM.H - 0.35, zFront - 2.6);
  group.add(cncLight1, cncLight2);

  // =========================================================================
  // 7. TWIN FACING TORNOS + FOX HE 1000e + FULL-LENGTH BAR FEEDERS
  // Two mirrored Swiss-type CNC lathes facing each other across the green aisle
  // with long bar feeders spanning nearly the entire CNC room (matching real photos 3 & 4).
  // =========================================================================
  const matBlackCnc = new THREE.MeshStandardMaterial({
    color: 0x191d22,
    roughness: 0.42,
    metalness: 0.28,
  });

  const matGrayCnc = new THREE.MeshStandardMaterial({
    color: 0xdbe0e5,
    roughness: 0.34,
    metalness: 0.14,
  });

  const matDarkTrim = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.5,
    metalness: 0.4,
  });

  const matAlumProfile = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.28,
    metalness: 0.72,
  });

  const matDuct = new THREE.MeshStandardMaterial({
    color: 0xaeb6bf,
    roughness: 0.55,
    metalness: 0.22,
  });

  const matWarnYellow = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const matOrange = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  const matCartBlue = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45, metalness: 0.3 });
  const matDrum = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.45, metalness: 0.15 });
  const matMatCloth = new THREE.MeshStandardMaterial({ color: 0x646b73, roughness: 0.95 });

  const chamberTex = createMachiningChamberTexture();
  const chamberMat = new THREE.MeshStandardMaterial({
    map: chamberTex,
    roughness: 0.22,
    metalness: 0.35,
  });

  const tornosLogoTex = createLabelTexture(['TORNOS'], {
    bg: '#191d22',
    color: '#f8fafc',
    align: 'left',
  });

  const tornosDtLogoTex = createLabelTexture(['TORNOS +', 'Swiss DT 13 5'], {
    bg: '#191d22',
    color: '#f8fafc',
    subColor: '#ef4444',
    align: 'left',
  });

  const foxLabelTex = createLabelTexture(['Losma', 'FOX HE 1000e'], {
    bg: '#dbe0e5',
    color: '#0f172a',
    subColor: '#b91c1c',
    align: 'center',
  });

  function buildTornosUnit({ isSecondUnit = false, withBlueCart = false, withDrum = false } = {}) {
    const unit = new THREE.Group();

    // --- A. TORNOS Main Enclosure (Left side of unit) ---
    const blackBase = createBox(1.38, 1.04, 1.18, matBlackCnc);
    blackBase.position.set(-0.68, 0.52, 0);
    unit.add(blackBase);

    const upperMat = isSecondUnit ? matGrayCnc : matBlackCnc;
    const blackUpper = createBox(1.16, 0.86, 1.08, upperMat);
    blackUpper.position.set(-0.76, 1.44, 0.02);
    unit.add(blackUpper);

    const viewWin = createBox(0.72, 0.46, 0.03, chamberMat, false, false);
    viewWin.position.set(-0.76, 1.47, 0.56);
    unit.add(viewWin);

    const logoPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.16),
      new THREE.MeshBasicMaterial({ map: isSecondUnit ? tornosDtLogoTex : tornosLogoTex })
    );
    logoPlane.position.set(-1.02, isSecondUnit ? 0.88 : 1.77, 0.595);
    unit.add(logoPlane);

    for (const dx of [-0.95, -0.42]) {
      const latch = createBox(0.03, 0.09, 0.025, matAlumProfile, false, false);
      latch.position.set(dx, 0.46, 0.595);
      unit.add(latch);
    }

    // --- B. TORNOS Tall Light-Gray Control Cabinet ---
    const grayCabinet = createBox(1.06, 2.04, 1.16, matGrayCnc);
    grayCabinet.position.set(0.52, 1.02, -0.02);
    unit.add(grayCabinet);

    const doorSeam = createBox(0.012, 1.9, 0.012, matDarkTrim, false, false);
    doorSeam.position.set(0.24, 1.0, 0.562);
    unit.add(doorSeam);

    for (const vy of [1.46, 1.24]) {
      const vent = createBox(0.18, 0.16, 0.02, matWhiteAlum, false, true);
      vent.position.set(0.84, vy, 0.565);
      unit.add(vent);
    }

    const warnSticker = new THREE.Mesh(new THREE.CircleGeometry(0.032, 3), matWarnYellow);
    warnSticker.rotation.z = Math.PI / 2;
    warnSticker.position.set(0.95, 1.62, 0.568);
    unit.add(warnSticker);

    // 3-Color LED Signal Tower Stack Light
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.24, 12), matAlumProfile);
    pole.position.set(0.64, 2.15, 0.2);
    unit.add(pole);

    const stackColors = [
      { y: 2.3, color: 0x22c55e, emissive: 0x16a34a },
      { y: 2.36, color: 0xf59e0b, emissive: 0xd97706 },
      { y: 2.42, color: 0xef4444, emissive: 0xb91c1c },
    ];
    for (const s of stackColors) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.055, 16),
        new THREE.MeshStandardMaterial({
          color: s.color,
          emissive: s.emissive,
          emissiveIntensity: 0.75,
          roughness: 0.25,
        })
      );
      seg.position.set(0.64, s.y, 0.2);
      unit.add(seg);
    }

    // --- C. Curved Ribbed Corrugated Exhaust Duct ---
    const ductCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.34, 1.88, 0.04),
      new THREE.Vector3(-0.34, 2.22, 0.04),
      new THREE.Vector3(-0.08, 2.3, 0.02),
      new THREE.Vector3(0.58, 2.28, -0.02),
      new THREE.Vector3(1.12, 2.14, -0.02),
      new THREE.Vector3(1.36, 1.68, 0.06),
    ]);
    const ductTube = new THREE.Mesh(new THREE.TubeGeometry(ductCurve, 36, 0.11, 16, false), matDuct);
    ductTube.castShadow = true;
    unit.add(ductTube);

    const ribGeo = new THREE.TorusGeometry(0.113, 0.011, 8, 18);
    const upVec = new THREE.Vector3(0, 0, 1);
    for (let i = 1; i < 24; i++) {
      const t = i / 24;
      const pt = ductCurve.getPoint(t);
      const tangent = ductCurve.getTangent(t).normalize();
      const rib = new THREE.Mesh(ribGeo, matDarkTrim);
      rib.position.copy(pt);
      rib.quaternion.setFromUnitVectors(upVec, tangent);
      unit.add(rib);
    }

    // --- D. Losma FOX HE 1000e Mist Collector on Extruded Aluminum Stand ---
    const foxGroup = new THREE.Group();
    foxGroup.position.set(1.52, 0, 0.22);

    const standH = 1.18;
    const standW = 0.58;
    const standD = 0.54;
    for (const [lx, lz] of [
      [-standW / 2, -standD / 2],
      [standW / 2, -standD / 2],
      [-standW / 2, standD / 2],
      [standW / 2, standD / 2],
    ]) {
      const leg = createBox(0.036, standH, 0.036, matAlumProfile);
      leg.position.set(lx, standH / 2, lz);
      const foot = createBox(0.07, 0.018, 0.07, matDarkTrim, false, true);
      foot.position.set(lx, 0.009, lz);
      foxGroup.add(leg, foot);
    }
    for (const hy of [0.14, standH - 0.02]) {
      const barF = createBox(standW, 0.034, 0.034, matAlumProfile);
      barF.position.set(0, hy, standD / 2);
      const barB = createBox(standW, 0.034, 0.034, matAlumProfile);
      barB.position.set(0, hy, -standD / 2);
      const barL = createBox(0.034, 0.034, standD, matAlumProfile);
      barL.position.set(-standW / 2, hy, 0);
      const barR = createBox(0.034, 0.034, standD, matAlumProfile);
      barR.position.set(standW / 2, hy, 0);
      foxGroup.add(barF, barB, barL, barR);
    }

    const foxBody = createBox(0.66, 0.56, 0.54, matGrayCnc);
    foxBody.position.set(0, standH + 0.28, 0);
    foxGroup.add(foxBody);

    const foxLabel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.16),
      new THREE.MeshBasicMaterial({ map: foxLabelTex })
    );
    foxLabel.position.set(-0.02, standH + 0.4, 0.275);
    foxGroup.add(foxLabel);

    const swPlate = createBox(0.075, 0.075, 0.018, matWarnYellow, false, false);
    swPlate.position.set(0.24, standH + 0.16, 0.275);
    const swKnob = createBox(0.022, 0.052, 0.032, matRed, false, false);
    swKnob.position.set(0.24, standH + 0.16, 0.288);
    foxGroup.add(swPlate, swKnob);

    unit.add(foxGroup);

    // --- E. EXTRA-LONG Automatic Bar Feeder (spanning full length of CNC room like photos 1, 3, 4!) ---
    const feederL = 7.4; // ~5.18 m in world meters at 0.70 scale -> stretches nearly full room width!
    const feederGroup = new THREE.Group();
    feederGroup.position.set(1.05 + feederL / 2, 0, -0.24);

    // Sleek dark steel beam & long white/light-gray top cover
    const feederBeam = createBox(feederL, 0.19, 0.42, matBlackCnc);
    feederBeam.position.set(0, 1.04, 0);
    const feederCover = createBox(feederL + 0.06, 0.24, 0.46, matGrayCnc);
    feederCover.position.set(0, 1.25, 0);

    // Under-slung dark cabinet box (matching photo 1 & 4)
    const underBox = createBox(feederL * 0.46, 0.48, 0.34, matDarkTrim);
    underBox.position.set(-feederL * 0.12, 0.72, 0);

    // Two heavy-duty steel floor pedestals near left-mid & far-right end (matching photo 1 & 4)
    for (const px of [-feederL * 0.36, feederL * 0.34]) {
      const ped = createBox(0.26, 0.96, 0.38, matBlackCnc);
      ped.position.set(px, 0.48, 0);
      const pedFoot = createBox(0.46, 0.06, 0.62, matDarkTrim);
      pedFoot.position.set(px, 0.03, 0);
      feederGroup.add(ped, pedFoot);
    }

    // Coiled red air hose draped along underside of long bar feeder
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-feederL * 0.35, 0.94, 0.22),
      new THREE.Vector3(-feederL * 0.12, 0.74, 0.24),
      new THREE.Vector3(feederL * 0.12, 0.78, 0.24),
      new THREE.Vector3(feederL * 0.33, 0.94, 0.22),
    ]);
    const hoseTube = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 28, 0.016, 8, false), matOrange);
    feederGroup.add(feederBeam, feederCover, underBox, hoseTube);

    if (withBlueCart) {
      const blueCart = new THREE.Group();
      blueCart.position.set(feederL * 0.42, 0, 0.56);
      for (const sy of [0.16, 0.44, 0.72]) {
        const shelf = createBox(0.56, 0.035, 0.42, matCartBlue);
        shelf.position.y = sy;
        blueCart.add(shelf);
      }
      for (const [lx, lz] of [
        [-0.26, -0.19],
        [0.26, -0.19],
        [-0.26, 0.19],
        [0.26, 0.19],
      ]) {
        const post = createBox(0.026, 0.74, 0.026, matCartBlue);
        post.position.set(lx, 0.39, lz);
        blueCart.add(post);
      }
      feederGroup.add(blueCart);
    }

    unit.add(feederGroup);

    // --- F. Floor Drip Tray & Optional Drum ---
    const dripTray = createBox(0.68, 0.024, 0.88, matDrum, false, true);
    dripTray.position.set(-1.68, 0.012, 0.08);
    unit.add(dripTray);

    if (withDrum) {
      const clothMat = createBox(0.76, 0.012, 0.68, matMatCloth, false, true);
      clothMat.position.set(-1.42, 0.006, 0.72);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.68, 22), matDrum);
      drum.position.set(-1.38, 0.35, 0.66);
      drum.castShadow = true;
      const drumLid = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.04, 22), matDrum);
      drumLid.position.set(-1.38, 0.7, 0.66);
      unit.add(clothMat, drum, drumLid);
    }

    return unit;
  }

  // Machine #1 (Front row near 230 cm window: TORNOS on left, long Bar Feeder extending almost full room width)
  const machine1 = buildTornosUnit({ isSecondUnit: false, withBlueCart: true, withDrum: true });
  machine1.name = 'tornosMachine1';
  machine1.scale.setScalar(0.7);
  machine1.position.set(-0.25, 0, zFront - 1.55); // z = -6.01
  group.add(machine1);

  // Machine #2 (Back row rotated 180° facing Machine #1 across the 1.33 m green center aisle:
  // TORNOS Swiss DT 13 5 on the right wall, long Bar Feeder extending far left — matching real photos 3 & 4!)
  const machine2 = buildTornosUnit({ isSecondUnit: true, withBlueCart: false, withDrum: false });
  machine2.name = 'tornosMachine2';
  machine2.scale.setScalar(0.7);
  machine2.rotation.y = Math.PI;
  machine2.position.set(5.35, 0, zFront - 3.72); // z = -8.18
  group.add(machine2);

  // --- G. Red Parts-Washer Rolling Cart parked against the left CNC wall (matching photos 1, 3, 4) ---
  const matCartRed = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4, metalness: 0.25 });
  const cartGroup = new THREE.Group();
  cartGroup.position.set(xLeft + 0.42, 0, zFront - 2.65);

  const cartTub = createBox(0.56, 0.24, 0.72, matCartRed);
  cartTub.position.y = 0.82;
  const cartShelf = createBox(0.52, 0.04, 0.68, matCartRed);
  cartShelf.position.y = 0.22;
  for (const [lx, lz] of [
    [-0.24, -0.32],
    [0.24, -0.32],
    [-0.24, 0.32],
    [0.24, 0.32],
  ]) {
    const leg = createBox(0.032, 0.72, 0.032, matCartRed);
    leg.position.set(lx, 0.42, lz);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12), matBlackCnc);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(lx, 0.04, lz);
    cartGroup.add(leg, wheel);
  }
  const paperRoll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.28, 18),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 })
  );
  paperRoll.rotation.x = Math.PI / 2;
  paperRoll.position.set(0, 0.38, 0);
  cartGroup.add(cartTub, cartShelf, paperRoll);
  group.add(cartGroup);

  // Vertical blue compressed air pipe on CNC left wall
  const matBluePipe = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.38, metalness: 0.2 });
  const airPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.95, 14), matBluePipe);
  airPipe.position.set(xLeft + 0.07, 2.02, zFront - 1.2);
  cncLeftWallGroup.add(airPipe);

  return {
    cncRoomGroup: group,
    cncCeilingGroup,
    cncOuterWalls: {
      left: cncLeftWallGroup,
      back: cncBackWallGroup,
      right: cncRightWallGroup,
    },
    cncLights: [cncLight1, cncLight2],
    matPanelLed,
  };
}

/**
 * Printable 2D Architectural Setup Sheet Exporter (A4 / Save as PDF)
 * Renders an exact-scale SVG floorplan of the 860×540×300 cm Meeting Room
 * (อาคารทันตพัฒนรักษ์ คณะทันตแพทยศาสตร์ มช.) with every placed exhibition item,
 * orientation arrows, wall-offset callouts (cm), equipment tally, and coordinate table.
 */

const DEFAULT_ROOM_DIMS = {
  widthCm: 540,
  lengthCm: 897,
  heightCm: 300,
};

const FOOTPRINT_CM_BY_TYPE = {
  table_purple: { w: 150, d: 45, fill: '#6d28d9', stroke: '#3b0764', label: 'โต๊ะพับคลุมผ้าม่วง' },
  rollup_1: { w: 80, d: 34, fill: '#0f766e', stroke: '#134e4a', label: 'Roll-Up (80×200)' },
  rollup_2: { w: 80, d: 34, fill: '#0f766e', stroke: '#134e4a', label: 'Roll-Up (80×200)' },
  board_660: { w: 550, d: 16, fill: '#4c1d95', stroke: '#d97706', label: 'Backdrop ฝั่งผนัง' },
  board_cutout: { w: 550, d: 16, fill: '#0e7490', stroke: '#d97706', label: 'Backdrop เจาะกระจก' },
  carpet_red: { w: 536, d: 893, fill: '#dc2626', stroke: '#991b1b', label: 'พรมแดงเต็มห้อง' },
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getFootprintCm(type) {
  return FOOTPRINT_CM_BY_TYPE[type] || { w: 60, d: 60, fill: '#475569', stroke: '#0f172a', label: type };
}

function computeItemDistancesCm(item, widthCm, lengthCm) {
  if (item.distances && Number.isFinite(item.distances.leftCm) && Number.isFinite(item.distances.backCm)) {
    return item.distances;
  }
  const fp = getFootprintCm(item.type);
  const rad = ((item.rotDeg || 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const halfX = (fp.w / 2) * c + (fp.d / 2) * s;
  const halfZ = (fp.w / 2) * s + (fp.d / 2) * c;

  const cxCm = (Number(item.x) || 0) * 100 + widthCm / 2;
  const czCm = (Number(item.z) || 0) * 100 + lengthCm / 2;

  return {
    leftCm: Math.max(0, Math.round(cxCm - halfX)),
    backCm: Math.max(0, Math.round(czCm - halfZ)),
    rightCm: Math.max(0, Math.round(widthCm - (cxCm + halfX))),
    frontCm: Math.max(0, Math.round(lengthCm - (czCm + halfZ))),
  };
}

function buildFloorplanSvg({ items, widthCm, lengthCm, hasCarpet }) {
  // Exact 1 cm = 1 SVG user unit inside the room interior!
  const padL = 112;
  const padT = 104;
  const padR = 134;
  const padB = 96;
  const svgW = padL + widthCm + padR; // 786
  const svgH = padT + lengthCm + padB; // 1060

  const rx = (xM) => padL + widthCm / 2 + (Number(xM) || 0) * 100;
  const rz = (zM) => padT + lengthCm / 2 + (Number(zM) || 0) * 100;

  // Architectural grid lines every 100 cm
  let gridLines = '';
  for (let gx = 100; gx < widthCm; gx += 100) {
    gridLines += `<line x1="${padL + gx}" y1="${padT}" x2="${padL + gx}" y2="${padT + lengthCm}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="6 6" />`;
  }
  for (let gz = 100; gz < lengthCm; gz += 100) {
    gridLines += `<line x1="${padL}" y1="${padT + gz}" x2="${padL + widthCm}" y2="${padT + gz}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="6 6" />`;
  }

  // Red Carpet underlay (notched visually around pillars)
  const carpetLayer = hasCarpet
    ? `<rect x="${padL + 4}" y="${padT + 4}" width="${widthCm - 8}" height="${lengthCm - 8}" fill="rgba(220, 38, 38, 0.14)" stroke="#dc2626" stroke-width="2" stroke-dasharray="8 4" />
       <text x="${padL + widthCm - 14}" y="${padT + lengthCm - 14}" text-anchor="end" font-size="13" font-weight="700" fill="#b91c1c">ปูพรมแดงเต็มห้อง (540×${lengthCm} ซม.)</text>`
    : '';

  // Non-fixed exhibition items drawn to exact scale with orientation arrows & offset callouts
  const nonFixedItems = items.filter((it) => !it.fixed && it.type !== 'carpet_red');
  let itemShapes = '';

  nonFixedItems.forEach((it, idx) => {
    const fp = getFootprintCm(it.type);
    const cx = rx(it.x);
    const cy = rz(it.z);
    const rotDeg = Math.round(Number(it.rotDeg) || 0);
    // Three.js +rotation.y is counter-clockwise in top-down (+X right, +Z down), which is SVG rotate(-rotDeg)
    const svgRot = -rotDeg;
    const dist = computeItemDistancesCm(it, widthCm, lengthCm);
    const itemNum = idx + 1;
    const shortName = it.customName
      ? it.customName
      : it.label || `${fp.label} #${it.seqNum || itemNum}`;

    const hw = fp.w / 2;
    const hd = fp.d / 2;
    const arrowY = hd + 14;
    const isBoard = it.type === 'board_660' || it.type === 'board_cutout';
    const cutoutBand =
      it.type === 'board_cutout'
        ? `<rect x="${-hw + 65}" y="${-hd - 1}" width="100" height="${fp.d + 2}" fill="#bae6fd" stroke="#0284c7" stroke-width="1.8" />`
        : '';

    itemShapes += `
      <g transform="translate(${cx.toFixed(1)}, ${cy.toFixed(1)})">
        <g transform="rotate(${svgRot})">
          <rect x="${-hw}" y="${-hd}" width="${fp.w}" height="${fp.d}" rx="${isBoard ? 3 : 5}"
                fill="${fp.fill}" fill-opacity="0.88" stroke="${fp.stroke}" stroke-width="2.5" />
          ${cutoutBand}
          <!-- Front face indicator strip (+Z local) -->
          <line x1="${-hw + 4}" y1="${hd - 2}" x2="${hw - 4}" y2="${hd - 2}" stroke="#fbbf24" stroke-width="3.5" />
          <!-- Front orientation arrow -->
          <polygon points="0,${arrowY + 10} -8,${arrowY - 3} 8,${arrowY - 3}" fill="#d97706" stroke="#ffffff" stroke-width="1.2" />
        </g>
        <!-- Crisp centered number badge (unrotated for readability) -->
        <circle cx="0" cy="0" r="14" fill="#ffffff" stroke="${fp.stroke}" stroke-width="2.2" />
        <text x="0" y="4.5" text-anchor="middle" font-size="13" font-weight="800" fill="#0f172a">${itemNum}</text>
        <!-- Compact wall offset callout -->
        <g transform="translate(0, ${isBoard ? 28 : 26})">
          <rect x="-56" y="-11" width="112" height="19" rx="9" fill="rgba(255,255,255,0.92)" stroke="#cbd5e1" stroke-width="1" />
          <text x="0" y="2.5" text-anchor="middle" font-size="10.5" font-weight="600" fill="#1e293b">ซ้าย ${dist.leftCm} · หลัง ${dist.backCm}</text>
        </g>
        <title>${escapeHtml(shortName)} (${rotDeg}°)</title>
      </g>
    `;
  });

  // Room architectural elements (exact coordinates from roomBuilder.js)
  // Back window (230 cm): x in [-1.00, +1.30] -> local X 170..400
  const bwX0 = padL + 170;
  const bwW = 230;
  // Left windows (126 cm each, aligned with 556 cm clear bay & 55 cm backdrop offset):
  // Win 1: z in [-3.505, -2.245] -> Y 98..224; Win 2: z in [-0.365, +0.895] -> Y 412..538
  const lw1Y = padT + 98;
  const lw2Y = padT + 412;
  // Right 3-pane glass wall (345 cm): z in [-2.685, +0.765] -> Y 180..525
  const rGlassY = padT + 180;
  const rGlassH = 345;
  // Right pier (55 cm): Y 525..580
  const rPierY = padT + 525;
  // Right sliding door (190 cm): Y 580..770
  const rDoorY = padT + 580;
  const rDoorH = 190;

  return `
  <svg viewBox="0 0 ${svgW} ${svgH}" class="floorplan-svg" role="img" aria-label="ผังจัดวาง 2D ห้องประชุม ${lengthCm}×${widthCm} ซม.">
    <defs>
      <marker id="dim-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
      </marker>
      <marker id="entry-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284c7" />
      </marker>
    </defs>

    <!-- Background canvas -->
    <rect x="0" y="0" width="${svgW}" height="${svgH}" fill="#ffffff" />

    <!-- CNC Lab zone header above Back Wall -->
    <rect x="${padL}" y="18" width="${widthCm}" height="52" rx="8" fill="#f0f9ff" stroke="#bae6fd" stroke-width="1.5" stroke-dasharray="6 4" />
    <text x="${padL + widthCm / 2}" y="42" text-anchor="middle" font-size="14" font-weight="700" fill="#0369a1">ห้องผลิต CNC (เครื่อง TORNOS + FOX HE 1000e)</text>
    <text x="${padL + widthCm / 2}" y="60" text-anchor="middle" font-size="11.5" fill="#0c4a6e">มองเห็นผ่านกระจกผนังหลังกว้าง 230 ซม.</text>

    <!-- Meeting Room Interior Floor -->
    <rect x="${padL}" y="${padT}" width="${widthCm}" height="${lengthCm}" fill="#f8fafc" />
    ${gridLines}
    ${carpetLayer}

    <!-- Subtle VIP entrance clearance & TORNOS sightline reference boxes -->
    <rect x="${padL + 160}" y="${padT + 4}" width="250" height="86" rx="6" fill="rgba(14, 165, 233, 0.08)" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="5 4" />
    <text x="${padL + 285}" y="${padT + 26}" text-anchor="middle" font-size="11" font-weight="600" fill="#0369a1">ระยะชม TORNOS</text>

    <rect x="${padL + widthCm - 95}" y="${rDoorY - 12}" width="92" height="${rDoorH + 24}" rx="6" fill="rgba(14, 165, 233, 0.08)" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="5 4" />

    <!-- Outer Walls (16 cm solid thickness) -->
    <rect x="${padL}" y="${padT}" width="${widthCm}" height="${lengthCm}" fill="none" stroke="#1e293b" stroke-width="14" />

    <!-- Back 230 cm Observation Window -->
    <rect x="${bwX0}" y="${padT - 8}" width="${bwW}" height="16" fill="#bae6fd" stroke="#0284c7" stroke-width="2.5" />
    <text x="${bwX0 + bwW / 2}" y="${padT - 15}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#0369a1">หน้าต่างกระจก 230 ซม.</text>

    <!-- Left 2x Square Interior Windows (126 cm each) -->
    <rect x="${padL - 8}" y="${lw1Y}" width="16" height="126" fill="#e0f2fe" stroke="#0284c7" stroke-width="2" />
    <rect x="${padL - 8}" y="${lw2Y}" width="16" height="126" fill="#e0f2fe" stroke="#0284c7" stroke-width="2" />

    <!-- Right 3-Pane Frameless Glass Curtain Wall (345 cm) -->
    <rect x="${padL + widthCm - 7}" y="${rGlassY}" width="14" height="${rGlassH}" fill="#cffafe" stroke="#0891b2" stroke-width="2" />
    <text x="${padL + widthCm + 22}" y="${rGlassY + rGlassH / 2}" text-anchor="middle" font-size="12" font-weight="600" fill="#0e7490" transform="rotate(90, ${padL + widthCm + 22}, ${rGlassY + rGlassH / 2})">ผนังกระจก 3 บาน (345 ซม.)</text>

    <!-- Right Structural Pier (55 cm) -->
    <rect x="${padL + widthCm - 10}" y="${rPierY}" width="20" height="55" fill="#334155" />

    <!-- Right Double Sliding Entrance Door (190 cm) -->
    <rect x="${padL + widthCm - 8}" y="${rDoorY}" width="16" height="${rDoorH}" fill="#fef3c7" stroke="#d97706" stroke-width="2.5" />
    <line x1="${padL + widthCm}" y1="${rDoorY}" x2="${padL + widthCm}" y2="${rDoorY + rDoorH}" stroke="#b45309" stroke-width="2" stroke-dasharray="6 4" />
    <line x1="${padL + widthCm + 46}" y1="${rDoorY + rDoorH / 2}" x2="${padL + widthCm - 36}" y2="${rDoorY + rDoorH / 2}" stroke="#0284c7" stroke-width="3" marker-end="url(#entry-arrow)" />
    <text x="${padL + widthCm + 56}" y="${rDoorY + rDoorH / 2 - 8}" font-size="12" font-weight="700" fill="#b45309">ทางเข้า</text>
    <text x="${padL + widthCm + 56}" y="${rDoorY + rDoorH / 2 + 10}" font-size="11.5" font-weight="600" fill="#475569">ประตูบานเลื่อน</text>
    <text x="${padL + widthCm + 56}" y="${rDoorY + rDoorH / 2 + 26}" font-size="11.5" font-weight="600" fill="#475569">190 ซม.</text>

    <!-- 3 Protruding Structural Pillars (exact cm dimensions) -->
    <!-- Back-left pillar: 29 x 40 cm -->
    <rect x="${padL}" y="${padT}" width="29" height="40" fill="#475569" stroke="#0f172a" stroke-width="1.5" />
    <text x="${padL + 35}" y="${padT + 25}" font-size="10.5" font-weight="600" fill="#475569">เสา 40×29</text>
    <!-- Mid-left pillar (after 40 cm corner pillar + 556 cm clear wall = Y 596..636): 29 x 40 cm -->
    <rect x="${padL}" y="${padT + 596}" width="29" height="40" fill="#475569" stroke="#0f172a" stroke-width="1.5" />
    <text x="${padL + 35}" y="${padT + 620}" font-size="10.5" font-weight="600" fill="#475569">เสา 40×29</text>
    <!-- Back-right pillar: 32 x 38 cm -->
    <rect x="${padL + widthCm - 32}" y="${padT}" width="32" height="38" fill="#475569" stroke="#0f172a" stroke-width="1.5" />
    <text x="${padL + widthCm - 38}" y="${padT + 24}" text-anchor="end" font-size="10.5" font-weight="600" fill="#475569">เสา 32×38</text>

    <!-- Placed Exhibition Items -->
    ${itemShapes}

    <!-- Outer Dimension Lines -->
    <!-- Width 540 cm (bottom) -->
    <line x1="${padL}" y1="${padT + lengthCm + 38}" x2="${padL + widthCm}" y2="${padT + lengthCm + 38}" stroke="#475569" stroke-width="1.5" marker-start="url(#dim-arrow)" marker-end="url(#dim-arrow)" />
    <rect x="${padL + widthCm / 2 - 68}" y="${padT + lengthCm + 26}" width="136" height="24" rx="12" fill="#0f172a" />
    <text x="${padL + widthCm / 2}" y="${padT + lengthCm + 42}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#ffffff">กว้าง ${widthCm} ซม.</text>

    <!-- Left Clear Bay 556 cm (Y 40..596) + Ext 261 cm (Y 636..897) -->
    <line x1="${padL - 34}" y1="${padT + 40}" x2="${padL - 34}" y2="${padT + 596}" stroke="#475569" stroke-width="1.5" marker-start="url(#dim-arrow)" marker-end="url(#dim-arrow)" />
    <text x="${padL - 44}" y="${padT + 318}" text-anchor="middle" font-size="12" font-weight="700" fill="#334155" transform="rotate(-90, ${padL - 44}, ${padT + 318})">ฝั่งผนัง (เสาถึงเสา 556 ซม.)</text>

    <line x1="${padL - 34}" y1="${padT + 636}" x2="${padL - 34}" y2="${padT + lengthCm}" stroke="#475569" stroke-width="1.5" marker-start="url(#dim-arrow)" marker-end="url(#dim-arrow)" />
    <text x="${padL - 44}" y="${padT + 766}" text-anchor="middle" font-size="12" font-weight="700" fill="#334155" transform="rotate(-90, ${padL - 44}, ${padT + 766})">261 ซม.</text>

    <!-- Total Length 860 cm (far left) -->
    <line x1="${padL - 76}" y1="${padT}" x2="${padL - 76}" y2="${padT + lengthCm}" stroke="#1e293b" stroke-width="1.8" marker-start="url(#dim-arrow)" marker-end="url(#dim-arrow)" />
    <rect x="${padL - 96}" y="${padT + lengthCm / 2 - 58}" width="38" height="116" rx="10" fill="#0f172a" />
    <text x="${padL - 73}" y="${padT + lengthCm / 2}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#ffffff" transform="rotate(-90, ${padL - 73}, ${padT + lengthCm / 2})">ยาวรวม ${lengthCm} ซม.</text>

    <!-- Wall Labels -->
    <text x="${padL + widthCm / 2}" y="${padT + lengthCm + 76}" text-anchor="middle" font-size="12" font-weight="600" fill="#64748b">ผนังหน้า (ตรงข้ามหน้าต่าง TORNOS) · ช่องกริด = 100×100 ซม. · ลูกศรสีทอง = ทิศด้านหน้าชิ้นงาน</text>
  </svg>
  `;
}

export function generateSetupSheetHtml({
  items = [],
  versionName = '',
  roomDimensions = DEFAULT_ROOM_DIMS,
  warnings = [],
} = {}) {
  const widthCm = Number(roomDimensions?.widthCm) || DEFAULT_ROOM_DIMS.widthCm;
  const lengthCm = Number(roomDimensions?.lengthCm) || DEFAULT_ROOM_DIMS.lengthCm;
  const heightCm = Number(roomDimensions?.heightCm) || DEFAULT_ROOM_DIMS.heightCm;

  const safeItems = Array.isArray(items) ? items : [];
  const hasCarpet = safeItems.some((it) => it.type === 'carpet_red');
  const tableCount = safeItems.filter((it) => it.type === 'table_purple').length;
  const rollupCount = safeItems.filter((it) => it.type === 'rollup_1' || it.type === 'rollup_2').length;
  const boardCount = safeItems.filter((it) => it.type === 'board_660').length;
  const boardCutoutCount = safeItems.filter((it) => it.type === 'board_cutout').length;
  const nonFixedItems = safeItems.filter((it) => !it.fixed && it.type !== 'carpet_red');

  const nowStr = new Date().toLocaleString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const displayVersion = versionName && String(versionName).trim()
    ? String(versionName).trim()
    : 'แบบจัดวางปัจจุบัน';

  const svgMarkup = buildFloorplanSvg({
    items: safeItems,
    widthCm,
    lengthCm,
    hasCarpet,
  });

  const coordRows =
    nonFixedItems.length === 0
      ? `<tr><td colspan="7" class="empty-cell">ยังไม่มีชิ้นงานนิทรรศการในห้องประชุม</td></tr>`
      : nonFixedItems
          .map((it, idx) => {
            const dist = computeItemDistancesCm(it, widthCm, lengthCm);
            const fp = getFootprintCm(it.type);
            const rot = Math.round(Number(it.rotDeg) || 0);
            const nameText = it.customName
              ? `${escapeHtml(it.customName)} <span class="sub-type">(${escapeHtml(fp.label)})</span>`
              : escapeHtml(it.label || `${fp.label} #${it.seqNum || idx + 1}`);
            const artText = it.artworkName
              ? `${escapeHtml(it.artworkName)}${it.isDraftCrop ? ' <span class="draft-pill">ร่าง</span>' : ''}`
              : it.type === 'table_purple'
                ? '—'
                : '<span class="muted">ลายมาตรฐาน (Mockup)</span>';
            return `
              <tr>
                <td class="num-col">${idx + 1}</td>
                <td>${nameText}</td>
                <td class="num-col">${dist.leftCm} ซม.</td>
                <td class="num-col">${dist.backCm} ซม.</td>
                <td class="num-col">${dist.rightCm} ซม.</td>
                <td class="num-col">${rot}°</td>
                <td>${artText}</td>
              </tr>
            `;
          })
          .join('');

  const warningsHtml =
    Array.isArray(warnings) && warnings.length > 0
      ? `
      <div class="warn-box">
        <div class="warn-title">ข้อควรตรวจสอบก่อนจัดสถานที่จริง</div>
        <ul>
          ${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}
        </ul>
      </div>
      `
      : '';

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ผังจัดสถานที่นิทรรศการ — ${escapeHtml(displayVersion)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      font-family: "IBM Plex Sans Thai", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: #0f172a;
      background: #f1f5f9;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .toolbar {
      max-width: 1020px;
      margin: 0 auto 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: #1e1b4b;
      color: #ffffff;
      padding: 12px 18px;
      border-radius: 12px;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
    }
    .toolbar-info { font-size: 14px; font-weight: 500; }
    .toolbar-actions { display: flex; gap: 10px; }
    .btn {
      appearance: none;
      border: 0;
      border-radius: 8px;
      padding: 9px 16px;
      font-family: inherit;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }
    .btn-print { background: #f59e0b; color: #1e1b4b; }
    .btn-print:hover { background: #fbbf24; }
    .btn-close { background: rgba(255,255,255,0.16); color: #ffffff; }
    .btn-close:hover { background: rgba(255,255,255,0.26); }

    .sheet {
      max-width: 1020px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 14px;
      padding: 26px 28px;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      border-bottom: 3px solid #4c1d95;
      padding-bottom: 14px;
      margin-bottom: 18px;
    }
    .header h1 {
      margin: 0 0 4px;
      font-size: 21px;
      color: #3b0764;
    }
    .header .subtitle {
      margin: 0;
      font-size: 13px;
      color: #475569;
    }
    .meta-badges {
      text-align: right;
      font-size: 12.5px;
      color: #334155;
      flex-shrink: 0;
    }
    .version-pill {
      display: inline-block;
      background: #f3e8ff;
      color: #4c1d95;
      border: 1px solid #d8b4fe;
      border-radius: 999px;
      padding: 3px 12px;
      font-weight: 700;
      margin-bottom: 4px;
    }

    .grid-layout {
      display: grid;
      grid-template-columns: minmax(320px, 1.05fr) minmax(300px, 1fr);
      gap: 22px;
      align-items: start;
    }
    .card {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 14px;
      background: #ffffff;
    }
    .card h2 {
      margin: 0 0 10px;
      font-size: 15px;
      color: #1e1b4b;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .floorplan-svg {
      width: 100%;
      height: auto;
      display: block;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 10px 16px;
      margin-top: 10px;
      font-size: 12px;
      color: #334155;
    }
    .legend-item { display: inline-flex; align-items: center; gap: 6px; }
    .swatch {
      width: 13px;
      height: 13px;
      border-radius: 3px;
      display: inline-block;
      border: 1px solid rgba(15, 23, 42, 0.25);
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    th, td {
      border: 1px solid #e2e8f0;
      padding: 7px 8px;
      text-align: left;
      vertical-align: middle;
    }
    th {
      background: #f8fafc;
      color: #1e293b;
      font-weight: 700;
    }
    .num-col { text-align: center; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .empty-cell { text-align: center; color: #64748b; padding: 16px; }
    .sub-type { color: #64748b; font-size: 11px; }
    .muted { color: #94a3b8; }
    .draft-pill {
      display: inline-block;
      background: #fef3c7;
      color: #92400e;
      font-size: 10.5px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 999px;
      margin-left: 4px;
    }
    .total-row td {
      background: #f5f3ff;
      font-weight: 700;
      color: #3b0764;
    }

    .warn-box {
      margin-top: 14px;
      background: #fffbeb;
      border: 1px solid #fcd34d;
      border-left: 4px solid #d97706;
      border-radius: 8px;
      padding: 10px 14px;
      font-size: 12.5px;
      color: #92400e;
    }
    .warn-title { font-weight: 700; margin-bottom: 4px; }
    .warn-box ul { margin: 0; padding-left: 18px; }

    .coords-section {
      margin-top: 18px;
    }

    @media (max-width: 780px) {
      .grid-layout { grid-template-columns: 1fr; }
    }

    @media print {
      @page { size: A4 portrait; margin: 10mm; }
      body { background: #ffffff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet {
        max-width: none;
        box-shadow: none;
        border-radius: 0;
        padding: 0;
      }
      .grid-layout {
        grid-template-columns: 1.12fr 0.88fr;
        gap: 14px;
      }
      .card { break-inside: avoid; }
      .coords-section { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-info">ผังจัดสถานที่นิทรรศการ (มาตราส่วนจริง 2D) — พร้อมพิมพ์ลงกระดาษ A4 หรือบันทึก PDF</div>
    <div class="toolbar-actions">
      <button type="button" class="btn btn-print" onclick="window.print()">พิมพ์ / บันทึกเป็น PDF</button>
      <button type="button" class="btn btn-close" onclick="window.close()">ปิดหน้าต่าง</button>
    </div>
  </div>

  <main class="sheet">
    <header class="header">
      <div>
        <h1>ผังจัดสถานที่นิทรรศการ — อาคารทันตพัฒนรักษ์</h1>
        <p class="subtitle">
          ห้องประชุมขนาด ${widthCm} × ${lengthCm} × ${heightCm} ซม. (ช่วงเสาฝั่งผนัง 556 ซม. + ส่วนต่อ 261 ซม.) · คณะทันตแพทยศาสตร์ มหาวิทยาลัยเชียงใหม่
        </p>
      </div>
      <div class="meta-badges">
        <div class="version-pill">${escapeHtml(displayVersion)}</div>
        <div>พิมพ์เมื่อ: ${escapeHtml(nowStr)}</div>
        <div>ชิ้นงานทั้งหมด: <strong>${safeItems.length}</strong> รายการ</div>
      </div>
    </header>

    <section class="grid-layout">
      <div class="card">
        <h2>
          <span>ผังห้องประชุม 2D (มุมมองด้านบน)</span>
          <span style="font-size:11.5px;font-weight:500;color:#64748b;">หน่วย: เซนติเมตร (ซม.)</span>
        </h2>
        ${svgMarkup}
        <div class="legend">
          <span class="legend-item"><span class="swatch" style="background:#6d28d9"></span>โต๊ะพับคลุมผ้าม่วง (150×45)</span>
          <span class="legend-item"><span class="swatch" style="background:#0f766e"></span>Roll-Up (80×200)</span>
          <span class="legend-item"><span class="swatch" style="background:#4c1d95;border-color:#d97706"></span>Backdrop ฝั่งผนัง (550×250)</span>
          <span class="legend-item"><span class="swatch" style="background:#0e7490;border-color:#d97706"></span>Backdrop เจาะกระจก (550×250)</span>
          <span class="legend-item"><span class="swatch" style="background:rgba(220,38,38,0.25);border-color:#dc2626"></span>พรมแดงเต็มห้อง</span>
        </div>
      </div>

      <div>
        <div class="card">
          <h2>สรุปจำนวนอุปกรณ์ (Equipment Tally)</h2>
          <table>
            <thead>
              <tr>
                <th>รายการอุปกรณ์</th>
                <th class="num-col">ขนาดจริง</th>
                <th class="num-col">จำนวน</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>โต๊ะพับคลุมผ้าม่วง</td>
                <td class="num-col">150×45×75 ซม.</td>
                <td class="num-col"><strong>${tableCount}</strong> ตัว</td>
              </tr>
              <tr>
                <td>Roll-Up แบนเนอร์</td>
                <td class="num-col">80×200 ซม.</td>
                <td class="num-col"><strong>${rollupCount}</strong> ตัว</td>
              </tr>
              <tr>
                <td>Backdrop ฝั่งผนัง (ทึบเต็มแผ่น)</td>
                <td class="num-col">550×250 ซม.</td>
                <td class="num-col"><strong>${boardCount}</strong> ชุด</td>
              </tr>
              <tr>
                <td>Backdrop เจาะช่องกระจกซ้าย (100×100)</td>
                <td class="num-col">550×250 ซม.</td>
                <td class="num-col"><strong>${boardCutoutCount}</strong> ชุด</td>
              </tr>
              <tr>
                <td>พรมแดงเต็มห้อง</td>
                <td class="num-col">540×${lengthCm} ซม.</td>
                <td class="num-col"><strong>${hasCarpet ? 'ปูเต็มห้อง (1 ผืน)' : 'ไม่ปู'}</strong></td>
              </tr>
              <tr class="total-row">
                <td colspan="2">รวมรายการทั้งหมด</td>
                <td class="num-col">${safeItems.length} รายการ</td>
              </tr>
            </tbody>
          </table>
        </div>

        ${warningsHtml}

        <div class="card" style="margin-top:14px;">
          <h2>หมายเหตุสำหรับการติดตั้งหน้างาน</h2>
          <ul style="margin:0;padding-left:18px;font-size:12.5px;color:#334155;line-height:1.65;">
            <li>ระยะในตารางวัดจาก <strong>ขอบชิ้นงานด้านใกล้ที่สุด</strong> ถึงผิวผนังด้านใน (หน่วย ซม.)</li>
            <li>แถบและลูกศรสีทองบนผัง 2D แสดง <strong>ทิศด้านหน้าของชิ้นงาน</strong></li>
            <li>Backdrop ฝั่งผนัง (กว้าง 550 × สูง 250 ซม.) วางในช่องระหว่างเสา 40×29 ซม. (กว้างสุทธิ 556 ซม. เว้นขอบข้างละ 3 ซม.)</li>
            <li>เว้นระยะหน้าประตูบานเลื่อน (190 ซม.) และหน้าต่างชมห้อง TORNOS (230 ซม.) เพื่อความสะดวกของแขก VIP</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="card coords-section">
      <h2>ตารางพิกัดตำแหน่งจัดวางชิ้นงาน (วัดระยะจากผนังจริง)</h2>
      <table>
        <thead>
          <tr>
            <th class="num-col">#</th>
            <th>ชื่อชิ้นงาน / ประเภท</th>
            <th class="num-col">ห่างผนังซ้าย</th>
            <th class="num-col">ห่างผนังหลัง (TORNOS)</th>
            <th class="num-col">ห่างผนังขวา (กระจก)</th>
            <th class="num-col">มุมหัน</th>
            <th>ภาพอาร์ตเวิร์ก</th>
          </tr>
        </thead>
        <tbody>
          ${coordRows}
        </tbody>
      </table>
    </section>
  </main>
</body>
</html>`;
}

export function openPrintableSetupSheet({
  items = [],
  versionName = '',
  roomDimensions = DEFAULT_ROOM_DIMS,
  warnings = [],
} = {}) {
  const html = generateSetupSheetHtml({
    items,
    versionName,
    roomDimensions,
    warnings,
  });

  // Prefer Blob URL window for clean isolated document & reliable window.print() across desktop/mobile browsers
  try {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const win = window.open(blobUrl, '_blank', 'noopener');
    if (win) {
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      return { ok: true };
    }
    URL.revokeObjectURL(blobUrl);
  } catch {
    // fallback below
  }

  // Fallback: direct document.write on opened window
  try {
    const win = window.open('', '_blank');
    if (!win) {
      return {
        ok: false,
        error: 'เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปเพื่อพิมพ์ผังจัดสถานที่',
      };
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'ไม่สามารถเปิดหน้าพิมพ์ผังได้' };
  }
}

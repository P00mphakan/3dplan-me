import * as THREE from 'three';

const ASSET_URLS = {
  building: './assets/building.jpg',
  product: './assets/novem_product.jpg',
  logo: './assets/novem_logo.png',
  fea: './assets/implant_fea.jpg',
  histology: './assets/histology.jpg',
  certs: './assets/certificates.jpg',
};

const ROOM_W = 5.4;
const ROOM_L = 8.97; // 6.36 m main pillar bay (40 + 556 + 40 cm) + 2.61 m extension
const HALF_W = ROOM_W / 2; // 2.70 m
const HALF_L = ROOM_L / 2; // 4.485 m
const WALL_CLEARANCE = 0.02;

const MAX_HISTORY = 25;
const MAX_WEBGL_TEXTURE_EDGE = 2048;

const STORAGE_KEY = 'room3d_exhibition_versions_v1';
const LOGS_STORAGE_KEY = 'room3d_exhibition_logs_v1';
const PINNED_STORAGE_KEY = 'room3d_exhibition_pinned_v1';

const loadedImages = {};
let assetsPromise = null;

function loadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function ensureAssetsLoaded() {
  if (!assetsPromise) {
    assetsPromise = Promise.all(
      Object.entries(ASSET_URLS).map(async ([key, url]) => {
        loadedImages[key] = await loadImage(url);
      })
    ).then(() => loadedImages);
  }
  return assetsPromise;
}

function waitForFontsReady() {
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    return document.fonts.ready.catch(() => {});
  }
  return Promise.resolve();
}

function drawCover(ctx, img, x, y, w, h, radius = 0) {
  if (!img) return;
  ctx.save();
  if (radius > 0) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.clip();
  }
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const imgRatio = iw / Math.max(1, ih);
  const boxRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;
  if (imgRatio > boxRatio) {
    sw = ih * boxRatio;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / boxRatio;
    sy = (ih - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}

function drawContain(ctx, img, x, y, w, h, pad = 0) {
  if (!img) return;
  const bx = x + pad;
  const by = y + pad;
  const bw = w - pad * 2;
  const bh = h - pad * 2;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const imgRatio = iw / Math.max(1, ih);
  const boxRatio = bw / Math.max(1, bh);
  let dw = bw;
  let dh = bh;
  if (imgRatio > boxRatio) {
    dh = bw / imgRatio;
  } else {
    dw = bh * imgRatio;
  }
  const dx = bx + (bw - dw) / 2;
  const dy = by + (bh - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

/**
 * Splits a string into visual grapheme clusters so Thai combining vowels/tone marks
 * never separate from their base consonants during character-level wrapping.
 */
function splitGraphemes(str) {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const seg = new Intl.Segmenter('th', { granularity: 'grapheme' });
    return Array.from(seg.segment(str), (s) => s.segment);
  }
  const clusters = [];
  const combiningRe = /^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u0300-\u036F]$/;
  for (const ch of Array.from(str)) {
    if (combiningRe.test(ch) && clusters.length > 0) {
      clusters[clusters.length - 1] += ch;
    } else {
      clusters.push(ch);
    }
  }
  return clusters;
}

/**
 * Wraps multiline text safely: respects explicit `\n` line breaks AND character-wraps
 * long space-free Thai strings so nothing ever overflows canvas cards.
 */
function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 10) {
  const paragraphs = String(text ?? '').split('\n');
  let curY = y;
  let lineCount = 0;

  for (let pIdx = 0; pIdx < paragraphs.length && lineCount < maxLines; pIdx++) {
    const para = paragraphs[pIdx];
    if (!para) {
      curY += lineHeight;
      lineCount++;
      continue;
    }

    const words = para.split(' ');
    let line = '';

    for (let wIdx = 0; wIdx < words.length && lineCount < maxLines; wIdx++) {
      const word = words[wIdx];
      const testLine = line ? `${line} ${word}` : word;

      if (ctx.measureText(testLine).width <= maxWidth) {
        line = testLine;
        continue;
      }

      // Flush current line first if non-empty
      if (line) {
        ctx.fillText(line, x, curY);
        curY += lineHeight;
        lineCount++;
        line = '';
        if (lineCount >= maxLines) break;
      }

      // If single token fits on its own line, keep it; otherwise character-wrap Thai/long token
      if (ctx.measureText(word).width <= maxWidth) {
        line = word;
      } else {
        const clusters = splitGraphemes(word);
        let chunk = '';
        for (let cIdx = 0; cIdx < clusters.length && lineCount < maxLines; cIdx++) {
          const nextChunk = chunk + clusters[cIdx];
          if (ctx.measureText(nextChunk).width > maxWidth && chunk) {
            ctx.fillText(chunk, x, curY);
            curY += lineHeight;
            lineCount++;
            chunk = clusters[cIdx];
          } else {
            chunk = nextChunk;
          }
        }
        line = chunk;
      }
    }

    if (line && lineCount < maxLines) {
      ctx.fillText(line, x, curY);
      curY += lineHeight;
      lineCount++;
    }
  }

  return curY;
}

// =========================================================================
// GPU / MEMORY DISPOSAL HELPER
// =========================================================================

function disposeObject3D(group, sharedMats = {}, defaultMockupTextures = {}) {
  if (!group) return;
  const sharedMatSet = new Set(Object.values(sharedMats).filter(Boolean));
  const sharedTexSet = new Set(Object.values(defaultMockupTextures).filter(Boolean));

  // Also protect any textures attached directly to sharedMats
  for (const sm of sharedMatSet) {
    if (sm.map) sharedTexSet.add(sm.map);
  }

  const disposedGeos = new Set();
  const disposedMats = new Set();
  const disposedTexs = new Set();

  group.traverse((obj) => {
    if (obj.geometry && !disposedGeos.has(obj.geometry)) {
      obj.geometry.dispose();
      disposedGeos.add(obj.geometry);
    }

    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || sharedMatSet.has(mat) || disposedMats.has(mat)) continue;
        const texKeys = ['map', 'alphaMap', 'roughnessMap', 'metalnessMap', 'normalMap', 'emissiveMap'];
        for (const key of texKeys) {
          const tex = mat[key];
          if (tex && !sharedTexSet.has(tex) && !disposedTexs.has(tex)) {
            tex.dispose();
            disposedTexs.add(tex);
          }
        }
        mat.dispose();
        disposedMats.add(mat);
      }
    }
  });
}

// =========================================================================
// TEXTURE GENERATORS (Royal Purple & Warm Cream Exhibition Design)
// =========================================================================

function createPurpleClothTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#62318c');
  grad.addColorStop(0.55, '#55287c');
  grad.addColorStop(1, '#431d64');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 16; i++) {
    const px = (i / 16) * 512;
    const fGrad = ctx.createLinearGradient(px, 0, px + 32, 0);
    fGrad.addColorStop(0, 'rgba(0,0,0,0.14)');
    fGrad.addColorStop(0.45, 'rgba(255,255,255,0.06)');
    fGrad.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = fGrad;
    ctx.fillRect(px, 0, 32, 512);
  }

  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < 512; y += 4) {
    ctx.fillRect(0, y, 512, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createRedCarpetTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#c81c1c';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 2) {
    const shade = y % 4 === 0 ? 'rgba(255, 255, 255, 0.035)' : 'rgba(0, 0, 0, 0.045)';
    ctx.fillStyle = shade;
    ctx.fillRect(0, y, 512, 1);
  }
  for (let x = 0; x < 512; x += 3) {
    const shade = x % 6 === 0 ? 'rgba(255, 190, 190, 0.025)' : 'rgba(80, 0, 0, 0.035)';
    ctx.fillStyle = shade;
    ctx.fillRect(x, 0, 1, 512);
  }

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.0)');
  grad.addColorStop(1, 'rgba(90, 0, 0, 0.06)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 10);
  tex.anisotropy = 8;
  return tex;
}

function createWoodGrainTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#c49a6c';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(130,85,40,0.14)' : 'rgba(255,235,205,0.08)';
    ctx.fillRect(0, i * 4, 256, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createRollUp1Texture(imgs) {
  const W = 800;
  const H = 2000;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#fdf8f2';
  ctx.fillRect(0, 0, W, H);

  const hdrGrad = ctx.createLinearGradient(0, 0, W, 380);
  hdrGrad.addColorStop(0, '#3b155e');
  hdrGrad.addColorStop(1, '#683096');
  ctx.fillStyle = hdrGrad;
  ctx.fillRect(0, 0, W, 370);

  ctx.fillStyle = '#d4a64a';
  ctx.fillRect(0, 370, W, 14);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8e3b4';
  ctx.font = '600 30px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('พิธีเปิดอาคารผลิตรากฟันเทียมแห่งประเทศไทย', W / 2, 82);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 66px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('อาคารทันตพัฒนรักษ์', W / 2, 172);

  ctx.fillStyle = '#e9d5ff';
  ctx.font = '500 26px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('อักษรพระนามาภิไธยพระราชทาน “ส.ธ.”', W / 2, 232);
  ctx.font = '400 23px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('ศูนย์ความเป็นเลิศทางทันตกรรมรากเทียม คณะทันตแพทยศาสตร์ มช.', W / 2, 286);
  ctx.fillStyle = '#fde68a';
  ctx.font = '500 22px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('“อาคารซึ่งเป็นสถานที่รักษาอันเจริญก้าวหน้าทางทันตกรรม”', W / 2, 336);

  drawCover(ctx, imgs.building, 44, 420, W - 88, 470, 24);
  ctx.strokeStyle = '#d4a64a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(44, 420, W - 88, 470, 24);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#3b155e';
  ctx.font = '700 34px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('โครงการฟื้นฟูสุขภาพช่องปากด้วยรากฟันเทียมไทย', 48, 956);

  const stats = [
    { num: '140.6 ล้านบาท', desc: 'งบประมาณตามมติ ครม. 26 ก.ค. 2565 จากสลากพิเศษการกุศล' },
    { num: '3,000 ราย', desc: 'นำร่องรักษาผู้ป่วยรายได้น้อย–ปานกลาง โดยไม่เสียค่าใช้จ่าย' },
    { num: 'ผลิตในประเทศ', desc: 'วิจัยและพัฒนารากฟันเทียมไทย ลดการพึ่งพาเทคโนโลยีนำเข้า' },
    { num: 'ยุทธศาสตร์ชาติ 20 ปี', desc: 'ยกระดับทันตกรรมไทยสู่ศูนย์กลางสุขภาพมูลค่าสูงอย่างยั่งยืน' },
  ];

  let cy = 995;
  for (const s of stats) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(44, cy, W - 88, 134, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(91, 44, 131, 0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#683096';
    ctx.beginPath();
    ctx.roundRect(44, cy, 14, 134, [18, 0, 0, 18]);
    ctx.fill();

    ctx.fillStyle = '#4c1d75';
    ctx.font = '700 34px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText(s.num, 78, cy + 50);

    ctx.fillStyle = '#334155';
    ctx.font = '500 24px "IBM Plex Sans Thai", sans-serif';
    drawWrappedText(ctx, s.desc, 78, cy + 92, W - 148, 30, 2);

    cy += 154;
  }

  ctx.fillStyle = '#fef1e2';
  ctx.fillRect(0, H - 320, W, 320);
  ctx.fillStyle = '#683096';
  ctx.fillRect(0, H - 320, W, 8);

  if (imgs.logo) {
    drawContain(ctx, imgs.logo, 120, H - 285, W - 240, 175, 0);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#4c1d75';
  ctx.font = '600 24px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('นวัตกรรมรากฟันเทียมไทย โดย คณะทันตแพทยศาสตร์ มหาวิทยาลัยเชียงใหม่', W / 2, H - 62);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createRollUp2Texture(imgs) {
  const W = 800;
  const H = 2000;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#160d33');
  bgGrad.addColorStop(0.5, '#2b1557');
  bgGrad.addColorStop(1, '#120b29');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#fef1e2';
  ctx.fillRect(0, 0, W, 290);
  if (imgs.logo) {
    drawContain(ctx, imgs.logo, 95, 22, W - 190, 200, 0);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5b467a';
  ctx.font = '600 25px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('THAI DENTAL IMPLANT INNOVATION · อาคารทันตพัฒนรักษ์', W / 2, 260);

  const lineGrad = ctx.createLinearGradient(0, 0, W, 0);
  lineGrad.addColorStop(0, '#38bdf8');
  lineGrad.addColorStop(0.5, '#a855f7');
  lineGrad.addColorStop(1, '#d4a64a');
  ctx.fillStyle = lineGrad;
  ctx.fillRect(0, 290, W, 10);

  drawCover(ctx, imgs.product, 42, 340, W - 84, 490, 26);
  ctx.strokeStyle = 'rgba(196, 181, 253, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(42, 340, W - 84, 490, 26);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('รากฟันเทียมไทย มาตรฐานสากล', W / 2, 902);
  ctx.fillStyle = '#c4b5fd';
  ctx.font = '500 26px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('วิจัยและผลิต ณ อาคารทันตพัฒนรักษ์ มหาวิทยาลัยเชียงใหม่', W / 2, 950);

  const itemsList = [
    { title: 'เทคโนโลยีการผลิตความแม่นยำสูง', desc: 'ออกแบบวิศวกรรมชีวกลศาสตร์ พร้อมทดสอบ FEA และเนื้อเยื่อระดับเซลล์' },
    { title: 'รับรองมาตรฐานระดับสากล', desc: 'ISO 13485:2016 (BSI) และขึ้นทะเบียนเครื่องมือแพทย์ อย. ไทย' },
    { title: 'วิจัยวัสดุทดแทนกระดูก & ฝึกอบรม', desc: 'พัฒนาความรู้และทักษะทางทันตกรรมรากเทียมแก่ทันตแพทย์ทั่วประเทศ' },
  ];

  let y = 1000;
  ctx.textAlign = 'left';
  for (const it of itemsList) {
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.beginPath();
    ctx.roundRect(44, y, W - 88, 138, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(196,181,253,0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.font = '700 29px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText(`✦  ${it.title}`, 70, y + 48);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '400 23px "IBM Plex Sans Thai", sans-serif';
    drawWrappedText(ctx, it.desc, 70, y + 90, W - 140, 30, 2);
    y += 156;
  }

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(44, 1490, W - 88, 375, 20);
  ctx.fill();
  drawContain(ctx, imgs.certs, 54, 1500, W - 108, 355, 4);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#e9d5ff';
  ctx.font = '600 24px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('NOVEM INNOVATIONS CO., LTD. · ศูนย์ความเป็นเลิศทางทันตกรรมรากเทียม มช.', W / 2, 1935);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createWallBoard660Texture(imgs) {
  // Capped at <= 2048px max edge while preserving exact 550:250 (2.2:1) ratio -> 2048 x 931
  const W = 2048;
  const H = 931;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Scale drawing coordinate space from 2600x1182 cleanly into 2048x931
  const scaleX = W / 2600;
  const scaleY = H / 1182;
  ctx.save();
  ctx.scale(scaleX, scaleY);

  const VW = 2600;
  const VH = 1182;

  ctx.fillStyle = '#fcf8f3';
  ctx.fillRect(0, 0, VW, VH);

  const topGrad = ctx.createLinearGradient(0, 0, VW, 0);
  topGrad.addColorStop(0, '#3b155e');
  topGrad.addColorStop(0.5, '#5b2886');
  topGrad.addColorStop(1, '#24144c');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, VW, 165);

  ctx.fillStyle = '#d4a64a';
  ctx.fillRect(0, 165, VW, 9);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 54px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('อาคารทันตพัฒนรักษ์  |  อาคารผลิตรากฟันเทียมแห่งประเทศไทย', 58, 78);
  ctx.fillStyle = '#e9d5ff';
  ctx.font = '500 28px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('ศูนย์ความเป็นเลิศทางทันตกรรมรากเทียม คณะทันตแพทยศาสตร์ มหาวิทยาลัยเชียงใหม่  ·  นวัตกรรมรากฟันเทียมไทย NOVEM SERENE', 58, 130);

  ctx.fillStyle = '#fef1e2';
  ctx.beginPath();
  ctx.roundRect(VW - 360, 22, 310, 120, 18);
  ctx.fill();
  drawContain(ctx, imgs.logo, VW - 348, 28, 286, 108, 4);

  const colY = 205;
  const colH = 715;
  const gap = 28;
  const padX = 44;
  const colW = (VW - padX * 2 - gap * 3) / 4;

  function drawCardFrame(colIdx, title, badge) {
    const x = padX + colIdx * (colW + gap);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(x, colY, colW, colH, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(91, 44, 131, 0.16)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#5b2886';
    ctx.beginPath();
    ctx.roundRect(x + 22, colY + 20, 68, 38, 19);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.font = '700 22px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText(badge, x + 56, colY + 46);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#3b155e';
    ctx.font = '700 30px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText(title, x + 104, colY + 48);

    return x;
  }

  const x0 = drawCardFrame(0, 'นามพระราชทาน “ส.ธ.”', '01');
  drawCover(ctx, imgs.building, x0 + 22, colY + 76, colW - 44, 330, 16);
  ctx.fillStyle = '#3b155e';
  ctx.font = '700 28px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('“อาคารทันตพัฒนรักษ์”', x0 + 24, colY + 450);
  ctx.fillStyle = '#334155';
  ctx.font = '500 22px "IBM Plex Sans Thai", sans-serif';
  drawWrappedText(
    ctx,
    'สมเด็จพระกนิษฐาธิราชเจ้า กรมสมเด็จพระเทพรัตนราชสุดาฯ สยามบรมราชกุมารี พระราชทานชื่ออาคาร หมายถึง “อาคารซึ่งเป็นสถานที่รักษาอันเจริญก้าวหน้าทางทันตกรรม” พร้อมพระราชานุญาตเชิญอักษรพระนามาภิไธย “ส.ธ.” ประดับป้ายชื่ออาคาร',
    x0 + 24,
    colY + 492,
    colW - 48,
    33,
    6
  );

  const x1 = drawCardFrame(1, 'ความเป็นมาและเป้าหมาย', '02');
  const p2Items = [
    { k: 'มติ ครม. 26 ก.ค. 2565', v: 'เห็นชอบโครงการฟื้นฟูสุขภาพช่องปากด้วยรากฟันเทียมไทย เพื่อประชาชนที่ได้รับผลกระทบจาก COVID-19' },
    { k: 'งบประมาณ 140.6 ล้านบาท', v: 'สนับสนุนโดยสำนักงานสลากกินแบ่งรัฐบาล (สลากพิเศษการกุศล) ให้คณะทันตแพทยศาสตร์ มช.' },
    { k: 'นำร่องรักษา 3,000 รายฟรี', v: 'ช่วยให้ผู้ป่วยรายได้น้อย–ปานกลางเข้าถึงการรักษารากฟันเทียม ลดความเหลื่อมล้ำด้านสาธารณสุข' },
    { k: 'ยุทธศาสตร์ชาติ 20 ปี', v: 'ลดการพึ่งพาเทคโนโลยีนำเข้า พัฒนาทักษะทันตแพทย์ และผลักดันไทยสู่ศูนย์กลางสุขภาพมูลค่าสูง' },
  ];
  let py = colY + 84;
  for (const item of p2Items) {
    ctx.fillStyle = '#f8f5fc';
    ctx.beginPath();
    ctx.roundRect(x1 + 22, py, colW - 44, 140, 14);
    ctx.fill();
    ctx.fillStyle = '#683096';
    ctx.fillRect(x1 + 22, py, 10, 140);
    ctx.fillStyle = '#4c1d75';
    ctx.font = '700 25px "IBM Plex Sans Thai", sans-serif';
    ctx.fillText(item.k, x1 + 46, py + 38);
    ctx.fillStyle = '#334155';
    ctx.font = '400 21px "IBM Plex Sans Thai", sans-serif';
    drawWrappedText(ctx, item.v, x1 + 46, py + 72, colW - 84, 28, 3);
    py += 154;
  }

  const x2 = drawCardFrame(2, 'นวัตกรรม NOVEM SERENE', '03');
  drawCover(ctx, imgs.product, x2 + 22, colY + 76, colW - 44, 255, 16);
  const halfInner = (colW - 58) / 2;
  drawCover(ctx, imgs.fea, x2 + 22, colY + 348, halfInner, 215, 12);
  drawCover(ctx, imgs.histology, x2 + 36 + halfInner, colY + 348, halfInner, 215, 12);
  ctx.fillStyle = '#4c1d75';
  ctx.font = '700 22px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('วิเคราะห์แรงกลศาสตร์ (FEA) & การยึดเกาะกระดูก (SLA+P)', x2 + 24, colY + 598);
  ctx.fillStyle = '#334155';
  ctx.font = '400 21px "IBM Plex Sans Thai", sans-serif';
  drawWrappedText(
    ctx,
    'วิจัยและผลิตรากฟันเทียมภายใต้ชื่อ “NOVEM SERENE” พร้อมพัฒนาเทคโนโลยีวัสดุทดแทนกระดูกและถ่ายทอดองค์ความรู้สู่ทันตแพทย์ในวงกว้าง',
    x2 + 24,
    colY + 632,
    colW - 48,
    29,
    3
  );

  const x3 = drawCardFrame(3, 'มาตรฐานการผลิตระดับสากล', '04');
  drawContain(ctx, imgs.certs, x3 + 22, colY + 80, colW - 44, 430, 4);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x3 + 22, colY + 80, colW - 44, 430);

  ctx.fillStyle = '#4c1d75';
  ctx.font = '700 25px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('รับรองคุณภาพและมาตรฐานเครื่องมือแพทย์', x3 + 24, colY + 554);
  ctx.fillStyle = '#334155';
  ctx.font = '500 21px "IBM Plex Sans Thai", sans-serif';
  drawWrappedText(
    ctx,
    '• ใบรับแจ้งรายการละเอียดผลิตเครื่องมือแพทย์ (อย.) เลขที่ 69-1-2-2-0000229\n• BSI Certificate ISO 13485:2016 & EN ISO 13485:2016 (MD 841175)\n• สถานที่ผลิต: เลขที่ 155 อาคารทันตพัฒนรักษ์ จ.เชียงใหม่',
    x3 + 24,
    colY + 592,
    colW - 48,
    32,
    5
  );

  // Ceremonial bottom royal-purple + gold base band filling the lower skirt of the 250 cm floor-standing backdrop
  const footerY = colY + colH + 30;
  ctx.fillStyle = '#d4a64a';
  ctx.fillRect(0, footerY, VW, 8);
  const footGrad = ctx.createLinearGradient(0, footerY + 8, VW, VH);
  footGrad.addColorStop(0, '#3b155e');
  footGrad.addColorStop(0.5, '#5b2886');
  footGrad.addColorStop(1, '#24144c');
  ctx.fillStyle = footGrad;
  ctx.fillRect(0, footerY + 8, VW, VH - (footerY + 8));
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde68a';
  ctx.font = '600 32px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText(
    'อาคารทันตพัฒนรักษ์  ·  คณะทันตแพทยศาสตร์ มหาวิทยาลัยเชียงใหม่  ·  NOVEM SERENE DENTAL IMPLANT (550 × 250 ซม.)',
    VW / 2,
    footerY + (VH - footerY) / 2 + 10
  );

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// =========================================================================
// 3D MESH BUILDERS FOR EACH INDEPENDENT EXHIBITION ITEM
// =========================================================================

function createBox(w, h, d, mat, cast = true, recv = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = cast;
  m.receiveShadow = recv;
  return m;
}

function buildPurpleTableMesh(sharedMats) {
  // Exact dimensions: L 1500 x W 450 x H 750 mm = 1.50 x 0.45 x 0.75 m
  const L = 1.5;
  const W = 0.45;
  const H = 0.75;
  const g = new THREE.Group();

  const formicaCore = createBox(L - 0.015, 0.028, W - 0.015, sharedMats.matFormicaWhite, false, true);
  formicaCore.position.y = H - 0.014;
  g.add(formicaCore);

  const drapeH = H - 0.012;
  const clothBox = createBox(L, drapeH, W, sharedMats.matPurpleCloth, true, true);
  clothBox.position.y = 0.012 + drapeH / 2;
  g.add(clothBox);

  const clothTop = createBox(L + 0.004, 0.014, W + 0.004, sharedMats.matPurpleClothTop, true, true);
  clothTop.position.y = H + 0.002;
  g.add(clothTop);

  const pleatMat = sharedMats.matPurplePleat;
  for (const sx of [-L / 2, L / 2]) {
    for (const sz of [-W / 2, W / 2]) {
      const pleat = createBox(0.018, drapeH, 0.018, pleatMat, false, true);
      pleat.position.set(sx, 0.012 + drapeH / 2, sz);
      g.add(pleat);
    }
  }

  return { group: g, footprint: { w: L, d: W }, badgeY: H + 0.3 };
}

function buildRollUpMesh(bannerMat, sharedMats) {
  // Exact dimensions: 80 x 200 cm = 0.80 m wide x 2.00 m tall banner
  const BW = 0.8;
  const BH = 2.0;
  const g = new THREE.Group();

  const cassette = createBox(BW + 0.04, 0.085, 0.15, sharedMats.matAluminum, true, true);
  cassette.position.set(0, 0.045, 0);
  g.add(cassette);

  for (const sx of [-(BW + 0.04) / 2, (BW + 0.04) / 2]) {
    const cap = createBox(0.014, 0.088, 0.156, sharedMats.matDarkTrim, false, true);
    cap.position.set(sx, 0.045, 0);
    g.add(cap);
  }

  // Twin swing-out stabilizer feet (0.016 m tall — sits cleanly ON TOP of 0.005 m carpet!)
  for (const fx of [-0.26, 0.26]) {
    const foot = createBox(0.045, 0.016, 0.34, sharedMats.matAluminum, true, true);
    foot.position.set(fx, 0.008, 0.02);
    g.add(foot);
  }

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, BH + 0.06, 12), sharedMats.matAluminum);
  pole.position.set(0, 0.085 + BH / 2, -0.045);
  pole.castShadow = true;
  g.add(pole);

  const topRail = createBox(BW + 0.02, 0.032, 0.024, sharedMats.matAluminum, true, true);
  topRail.position.set(0, 0.085 + BH + 0.012, 0.01);
  g.add(topRail);

  const frontPlane = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), bannerMat);
  frontPlane.position.set(0, 0.085 + BH / 2, 0.014);
  frontPlane.castShadow = true;
  frontPlane.receiveShadow = true;
  g.add(frontPlane);

  const backPlane = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), sharedMats.matVinylBack);
  backPlane.rotation.y = Math.PI;
  backPlane.position.set(0, 0.085 + BH / 2, 0.01);
  g.add(backPlane);

  return { group: g, footprint: { w: BW + 0.08, d: 0.38 }, badgeY: 2.36 };
}

function buildWallBoard660Mesh(boardMat, sharedMats) {
  // Exact 550 x 250 cm solid backdrop fitting inside the 556 cm clear wall between pillars
  // (leaves 3 cm gap on each side between structural pillars and backdrop edge)
  const BW = 5.5;
  const BH = 2.5;
  const baseLift = 0.006; // Clears 5 mm ceremonial red carpet cleanly
  const g = new THREE.Group();

  const frontVinyl = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), boardMat);
  frontVinyl.position.set(0, baseLift + BH / 2, 0.042);
  frontVinyl.castShadow = true;
  frontVinyl.receiveShadow = true;
  g.add(frontVinyl);

  const backing = createBox(BW, BH, 0.02, sharedMats.matWood, true, true);
  backing.position.set(0, baseLift + BH / 2, 0.028);
  g.add(backing);

  const studT = 0.044;
  const topWood = createBox(BW, studT, studT, sharedMats.matWood);
  topWood.position.set(0, baseLift + BH - studT / 2, -0.004);
  const midWood = createBox(BW, studT, studT, sharedMats.matWood);
  midWood.position.set(0, baseLift + BH / 2, -0.004);
  const botWood = createBox(BW, studT, studT, sharedMats.matWood);
  botWood.position.set(0, baseLift + studT / 2, -0.004);
  g.add(topWood, midWood, botWood);

  const studCount = 7;
  for (let i = 0; i < studCount; i++) {
    const sx = -BW / 2 + studT / 2 + (i / (studCount - 1)) * (BW - studT);
    const stud = createBox(studT, BH, studT, sharedMats.matWood);
    stud.position.set(sx, baseLift + BH / 2, -0.004);
    g.add(stud);

    if (i === 0 || i === 2 || i === 4 || i === 6) {
      const foot = createBox(0.055, 0.036, 0.14, sharedMats.matWood);
      foot.position.set(sx, 0.018, 0.02);
      g.add(foot);
    }
  }

  return { group: g, footprint: { w: BW + 0.04, d: 0.16 }, badgeY: baseLift + BH + 0.24 };
}

function buildWallBoardCutoutMesh(boardMat, sharedMats) {
  // Exact 550 x 250 cm backdrop with a true 3D through-cutout for the left-side glass window:
  // - Cutout size: 100 x 100 cm square
  // - Distance from left edge (when facing wall): 65 cm (x from -2.75 + 0.65 = -2.10 to -1.10)
  // - Bottom height from floor: 90 cm; Top height from floor: 190 cm
  const BW = 5.5;
  const BH = 2.5;
  const baseLift = 0.006;
  const holeW = 1.0; // 100 cm wide
  const holeH = 1.0; // 100 cm tall
  const holeX0 = -BW / 2 + 0.65; // -2.10 m (65 cm from left edge)
  const holeX1 = holeX0 + holeW; // -1.10 m
  const holeY0 = 0.9; // 90 cm from floor
  const holeY1 = holeY0 + holeH; // 190 cm from floor
  const topY = baseLift + BH;
  const g = new THREE.Group();

  // 4 non-overlapping rectangular panels around the 100x100 cm cutout with seamless 1:1 UVs
  const panels = [
    [-BW / 2, holeX0, baseLift, topY], // Left strip (65 cm wide)
    [holeX1, BW / 2, baseLift, topY], // Right wide panel (385 cm wide)
    [holeX0, holeX1, baseLift, holeY0], // Below window (100 x 90 cm)
    [holeX0, holeX1, holeY1, topY], // Above window (100 x 60 cm)
  ];

  for (const [px0, px1, py0, py1] of panels) {
    const pw = px1 - px0;
    const ph = py1 - py0;
    const cx = (px0 + px1) / 2;
    const cy = (py0 + py1) / 2;

    const vinylGeo = new THREE.PlaneGeometry(pw, ph);
    const u0 = (px0 + BW / 2) / BW;
    const u1 = (px1 + BW / 2) / BW;
    const v0 = Math.max(0, (py0 - baseLift) / BH);
    const v1 = Math.min(1, (py1 - baseLift) / BH);
    const uvAttr = vinylGeo.attributes.uv;
    for (let i = 0; i < uvAttr.count; i++) {
      const lu = uvAttr.getX(i);
      const lv = uvAttr.getY(i);
      uvAttr.setXY(i, u0 + lu * (u1 - u0), v0 + lv * (v1 - v0));
    }
    uvAttr.needsUpdate = true;

    const vinylMesh = new THREE.Mesh(vinylGeo, boardMat);
    vinylMesh.position.set(cx, cy, 0.042);
    vinylMesh.castShadow = true;
    vinylMesh.receiveShadow = true;
    g.add(vinylMesh);

    const backMesh = createBox(pw, ph, 0.02, sharedMats.matWood, true, true);
    backMesh.position.set(cx, cy, 0.028);
    g.add(backMesh);
  }

  // Clean 4-sided wooden inner reveal lining the 100 x 100 cm cutout edges
  const revealT = 0.016;
  const revealD = 0.064;
  const revealZ = 0.01;
  const revealTop = createBox(holeW + revealT * 2, revealT, revealD, sharedMats.matWood);
  revealTop.position.set((holeX0 + holeX1) / 2, holeY1 + revealT / 2, revealZ);
  const revealBot = createBox(holeW + revealT * 2, revealT, revealD, sharedMats.matWood);
  revealBot.position.set((holeX0 + holeX1) / 2, holeY0 - revealT / 2, revealZ);
  const revealLeft = createBox(revealT, holeH, revealD, sharedMats.matWood);
  revealLeft.position.set(holeX0 - revealT / 2, (holeY0 + holeY1) / 2, revealZ);
  const revealRight = createBox(revealT, holeH, revealD, sharedMats.matWood);
  revealRight.position.set(holeX1 + revealT / 2, (holeY0 + holeY1) / 2, revealZ);
  g.add(revealTop, revealBot, revealLeft, revealRight);

  // Rear structural wood framing engineered around the cutout so zero studs cross the glass
  const studT = 0.044;
  const topWood = createBox(BW, studT, studT, sharedMats.matWood);
  topWood.position.set(0, topY - studT / 2, -0.004);
  const botWood = createBox(BW, studT, studT, sharedMats.matWood);
  botWood.position.set(0, baseLift + studT / 2, -0.004);
  // Middle horizontal rail only spans solid right zone + left strip (clear of window hole)
  const midRightW = BW / 2 - holeX1;
  const midRightWood = createBox(midRightW, studT, studT, sharedMats.matWood);
  midRightWood.position.set(holeX1 + midRightW / 2, baseLift + BH / 2, -0.004);
  const midLeftW = holeX0 - -BW / 2;
  const midLeftWood = createBox(midLeftW, studT, studT, sharedMats.matWood);
  midLeftWood.position.set(-BW / 2 + midLeftW / 2, baseLift + BH / 2, -0.004);
  // Window header & sill structural braces
  const winHeader = createBox(holeW + studT * 2, studT, studT, sharedMats.matWood);
  winHeader.position.set((holeX0 + holeX1) / 2, holeY1 + studT / 2, -0.004);
  const winSill = createBox(holeW + studT * 2, studT, studT, sharedMats.matWood);
  winSill.position.set((holeX0 + holeX1) / 2, holeY0 - studT / 2, -0.004);
  g.add(topWood, botWood, midRightWood, midLeftWood, winHeader, winSill);

  const studXs = [
    -BW / 2 + studT / 2, // Left edge (-2.728)
    holeX0 - studT / 2, // Left jamb of cutout (-2.122)
    holeX1 + studT / 2, // Right jamb of cutout (-1.078)
    0.2,
    1.48,
    BW / 2 - studT / 2, // Right edge (+2.728)
  ];
  for (let i = 0; i < studXs.length; i++) {
    const sx = studXs[i];
    const stud = createBox(studT, BH, studT, sharedMats.matWood);
    stud.position.set(sx, baseLift + BH / 2, -0.004);
    g.add(stud);

    if (i === 0 || i === 2 || i === 4 || i === 5) {
      const foot = createBox(0.055, 0.036, 0.14, sharedMats.matWood);
      foot.position.set(sx, 0.018, 0.02);
      g.add(foot);
    }
  }

  return { group: g, footprint: { w: BW + 0.04, d: 0.16 }, badgeY: topY + 0.24 };
}

function buildRedCarpetMesh(sharedMats) {
  // Full-floor ceremonial red carpet covering the Meeting Room interior (5.36 x 8.93 m)
  // Ultra-crisp 0.005 m thickness (y = 0.0025) so Roll-Up feet (0.016 m) & Backdrop feet (0.036 m) sit cleanly ON TOP!
  const W = 5.36;
  const L = 8.93;
  const g = new THREE.Group();

  const carpetMesh = createBox(W, 0.005, L, sharedMats.matRedCarpet, false, true);
  carpetMesh.position.set(0, 0.0025, 0);
  g.add(carpetMesh);

  // Ceremonial cream-white edge border tape notched cleanly around all 3 protruding structural pillars:
  //   1. Back-left corner pillar: 40x29 cm -> x in [-2.70, -2.41], z in [-4.485, -4.085]
  //   2. Mid-left bay pillar:     40x29 cm -> x in [-2.70, -2.41], z in [+1.475, +1.875]
  //   3. Back-right corner pillar: 32x38 cm -> x in [+2.38, +2.70], z in [-4.485, -4.105]
  const trimMat = sharedMats.matCarpetTrim;
  const trimThick = 0.024;
  const trimH = 0.0056; // top = 0.0058 (cleanly above carpet 0.005, well below Roll-Up feet 0.016)
  const trimY = 0.003;

  const xL = -W / 2 + 0.06; // -2.62
  const xR = W / 2 - 0.06; // +2.62
  const zB = -L / 2 + 0.06; // -4.405
  const zF = L / 2 - 0.06; // +4.405

  // Pillar notch clearances (+0.06 m from each pillar face)
  const pLeftX = -2.35;
  const pBackLeftZ = -4.025;
  const pMidZ0 = 1.415;
  const pMidZ1 = 1.935;
  const pRightX = 2.32;
  const pBackRightZ = -4.045;

  function addTrimSeg(x0, z0, x1, z1) {
    const dx = Math.abs(x1 - x0);
    const dz = Math.abs(z1 - z0);
    const segW = dx > dz ? dx + trimThick : trimThick;
    const segD = dz > dx ? dz + trimThick : trimThick;
    const m = createBox(segW, trimH, segD, trimMat, false, true);
    m.position.set((x0 + x1) / 2, trimY, (z0 + z1) / 2);
    g.add(m);
  }

  // Front edge (full width)
  addTrimSeg(xL, zF, xR, zF);
  // Right edge (stops cleanly before back-right pillar)
  addTrimSeg(xR, zF, xR, pBackRightZ);
  // Notch around Back-Right pillar (32x38 cm)
  addTrimSeg(xR, pBackRightZ, pRightX, pBackRightZ);
  addTrimSeg(pRightX, pBackRightZ, pRightX, zB);
  // Back edge (between back-left and back-right pillars)
  addTrimSeg(pRightX, zB, pLeftX, zB);
  // Notch around Back-Left pillar (40x29 cm)
  addTrimSeg(pLeftX, zB, pLeftX, pBackLeftZ);
  addTrimSeg(pLeftX, pBackLeftZ, xL, pBackLeftZ);
  // Left edge main bay (between back-left and mid-left pillars)
  addTrimSeg(xL, pBackLeftZ, xL, pMidZ0);
  // Notch around Mid-Left pillar (40x29 cm)
  addTrimSeg(xL, pMidZ0, pLeftX, pMidZ0);
  addTrimSeg(pLeftX, pMidZ0, pLeftX, pMidZ1);
  addTrimSeg(pLeftX, pMidZ1, xL, pMidZ1);
  // Left edge front extension
  addTrimSeg(xL, pMidZ1, xL, zF);

  return { group: g, footprint: { w: W, d: L }, badgeY: 0 };
}

function buildSelectionRing(w, d) {
  const shape = new THREE.Group();
  shape.name = 'selectionRing';
  shape.userData.isSelectionRing = true;

  // High-contrast outer white halo + bright amber/gold (#f59e0b) core so it pops on BOTH red carpet & purple cloth!
  const matWhite = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const matAmber = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.98,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const hw = w / 2 + 0.085;
  const hd = d / 2 + 0.085;
  const tOuter = 0.078;
  const tInner = 0.044;

  function addBorderLayer(thickness, yPos, mat, rOrder) {
    const top = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2 + thickness, thickness), mat);
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, yPos, -hd);
    const bot = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2 + thickness, thickness), mat);
    bot.rotation.x = -Math.PI / 2;
    bot.position.set(0, yPos, hd);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(thickness, hd * 2 + thickness), mat);
    left.rotation.x = -Math.PI / 2;
    left.position.set(-hw, yPos, 0);
    const right = new THREE.Mesh(new THREE.PlaneGeometry(thickness, hd * 2 + thickness), mat);
    right.rotation.x = -Math.PI / 2;
    right.position.set(hw, yPos, 0);

    for (const m of [top, bot, left, right]) {
      m.renderOrder = rOrder;
      m.raycast = () => {};
      shape.add(m);
    }
  }

  // White contrast border at y = 0.020, amber ring lifted to y = 0.022
  addBorderLayer(tOuter, 0.02, matWhite, 60);
  addBorderLayer(tInner, 0.022, matAmber, 61);

  // Front direction arrow (white base + amber core) indicating which way item faces (+Z local)
  const arrowOuter = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.21, 3), matWhite);
  arrowOuter.rotation.x = Math.PI / 2;
  arrowOuter.position.set(0, 0.026, hd + 0.16);
  arrowOuter.renderOrder = 60;
  arrowOuter.raycast = () => {};

  const arrowInner = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.165, 3), matAmber);
  arrowInner.rotation.x = Math.PI / 2;
  arrowInner.position.set(0, 0.032, hd + 0.16);
  arrowInner.renderOrder = 61;
  arrowInner.raycast = () => {};

  shape.add(arrowOuter, arrowInner);
  shape.renderOrder = 60;
  shape.visible = false;
  return shape;
}

function getShortBadgeText(rec) {
  if (rec.customName && rec.customName.trim()) {
    const t = rec.customName.trim();
    return t.length > 20 ? `${t.slice(0, 19)}…` : t;
  }
  if (rec.type === 'table_purple') return `โต๊ะ #${rec.seqNum}`;
  if (isRollupType(rec.type)) return `Roll-Up #${rec.seqNum}`;
  if (rec.type === 'board_660') return `Backdrop #${rec.seqNum}`;
  if (rec.type === 'board_cutout') return `Backdrop กระจก #${rec.seqNum}`;
  return `#${rec.seqNum}`;
}

function createItemBadgeTexture(text, isSelected = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');

  ctx.font = '700 42px "IBM Plex Sans Thai", sans-serif';
  const measured = ctx.measureText(text).width;
  const pillW = Math.min(488, Math.max(176, measured + 68));
  const pillH = 74;
  const px = (512 - pillW) / 2;
  const py = (112 - pillH) / 2;

  ctx.fillStyle = isSelected ? 'rgba(217, 119, 6, 0.95)' : 'rgba(30, 27, 75, 0.88)';
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, 37);
  ctx.fill();

  ctx.strokeStyle = isSelected ? '#fef3c7' : 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 57, pillW - 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildItemBadgeSprite(rec, badgeY, isSelected = false) {
  const tex = createItemBadgeTexture(getShortBadgeText(rec), isSelected);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.name = 'itemBadge';
  sprite.userData.isBadge = true;
  sprite.position.set(0, badgeY, 0);
  sprite.scale.set(1.18, 0.258, 1);
  sprite.renderOrder = 55;
  sprite.raycast = () => {};
  return sprite;
}

// =========================================================================
// 165 CM ARCHITECTURAL HUMAN SCALE SILHOUETTE + 150 CM VIP WALKWAY OVERLAY
// =========================================================================

function createVipPathFloorTexture() {
  // Covers the interior room floor (5.40 x 8.97 m -> 1080 x 1794 px)
  const W = 1080;
  const H = 1794;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Map room (x in [-2.7, 2.7], z in [-4.485, 4.485]) to canvas (u in [0, W], v in [0, H])
  const toU = (x) => ((x + HALF_W) / ROOM_W) * W;
  const toV = (z) => ((z + HALF_L) / ROOM_L) * H;
  const pxPerM = W / ROOM_W; // 200 px / m

  // 150 cm wide VIP reception path from right sliding entrance door (x=2.68, z=2.265)
  // turning gracefully into central reception aisle (x=0.72) and up to 230 cm TORNOS window (x=0.15, z=-3.58)
  const pathPoints = [
    [toU(2.68), toV(2.265)],
    [toU(0.72), toV(2.265)],
    [toU(0.72), toV(-1.75)],
    [toU(0.15), toV(-3.58)],
  ];

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft translucent 150 cm corridor band
  ctx.beginPath();
  ctx.moveTo(pathPoints[0][0], pathPoints[0][1]);
  ctx.lineTo(pathPoints[1][0], pathPoints[1][1]);
  ctx.quadraticCurveTo(toU(0.72), toV(-2.45), pathPoints[3][0], pathPoints[3][1]);
  ctx.strokeStyle = 'rgba(14, 165, 233, 0.22)';
  ctx.lineWidth = 1.5 * pxPerM; // exact 150 cm width
  ctx.stroke();

  // Crisp dashed center guide line
  ctx.beginPath();
  ctx.moveTo(pathPoints[0][0], pathPoints[0][1]);
  ctx.lineTo(pathPoints[1][0], pathPoints[1][1]);
  ctx.quadraticCurveTo(toU(0.72), toV(-2.45), pathPoints[3][0], pathPoints[3][1]);
  ctx.setLineDash([28, 22]);
  ctx.strokeStyle = 'rgba(2, 132, 199, 0.82)';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.setLineDash([]);

  // Corridor outer boundary edges (dashed)
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 14]);
  // Vertical aisle borders (x = 0.72 +- 0.75 = -0.03 to +1.47)
  ctx.beginPath();
  ctx.moveTo(toU(-0.03), toV(1.7));
  ctx.lineTo(toU(-0.03), toV(-2.2));
  ctx.moveTo(toU(1.47), toV(1.7));
  ctx.lineTo(toU(1.47), toV(-2.2));
  ctx.stroke();
  ctx.setLineDash([]);

  // Viewing semicircle in front of 230 cm TORNOS observation window
  ctx.fillStyle = 'rgba(14, 165, 233, 0.2)';
  ctx.strokeStyle = 'rgba(2, 132, 199, 0.75)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(toU(-1.0), toV(-HALF_L + 0.12), 2.3 * pxPerM, 0.92 * pxPerM, 26);
  ctx.fill();
  ctx.stroke();

  // Directional chevrons along the VIP path
  function drawChevron(cx, cy, angleRad) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-24, 16);
    ctx.lineTo(0, -14);
    ctx.lineTo(24, 16);
    ctx.stroke();
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.restore();
  }

  // Entry arrows pointing left (-X)
  drawChevron(toU(2.15), toV(2.265), -Math.PI / 2);
  drawChevron(toU(1.42), toV(2.265), -Math.PI / 2);
  // Main walkway arrows pointing back (-Z) toward TORNOS window
  drawChevron(toU(0.72), toV(1.2), 0);
  drawChevron(toU(0.72), toV(-0.2), 0);
  drawChevron(toU(0.72), toV(-1.55), 0);
  drawChevron(toU(0.35), toV(-2.75), -0.35);

  // Clean Thai floor badges
  function drawFloorPill(cx, cy, label) {
    ctx.font = '700 28px "IBM Plex Sans Thai", sans-serif';
    const tw = ctx.measureText(label).width;
    const pw = tw + 36;
    const ph = 46;
    ctx.fillStyle = 'rgba(12, 74, 110, 0.85)';
    ctx.beginPath();
    ctx.roundRect(cx - pw / 2, cy - ph / 2, pw, ph, 23);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 1);
  }

  drawFloorPill(toU(1.72), toV(2.96), 'ทางเข้า VIP (190 ซม.)');
  drawFloorPill(toU(0.72), toV(0.48), 'ทางเดิน VIP 150 ซม.');
  drawFloorPill(toU(0.15), toV(-3.9), 'จุดชมห้อง TORNOS (230 ซม.)');

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildVipGuideOverlayGroup() {
  const group = new THREE.Group();
  group.name = 'vipGuideOverlay';

  // 1. Floor VIP 150 cm reception path overlay (y = 0.011 m — cleanly above 0.005 m carpet)
  const floorTex = createVipPathFloorTexture();
  const floorMat = new THREE.MeshBasicMaterial({
    map: floorTex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const floorPlane = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W, ROOM_L), floorMat);
  floorPlane.rotation.x = -Math.PI / 2;
  floorPlane.position.set(0, 0.011, 0);
  floorPlane.renderOrder = 15;
  floorPlane.raycast = () => {};
  group.add(floorPlane);

  // 2. Architectural 165 cm Human Scale Silhouette (clean translucent cool-indigo figure, exact 1.65 m top!)
  const human = new THREE.Group();
  human.name = 'humanScale165';
  const matSil = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.22,
    roughness: 0.45,
    metalness: 0.05,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });

  // Base footprint ring
  const baseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.19, 0.24, 32),
    new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.015;
  human.add(baseRing);

  // Twin legs (0.00 -> 0.80 m)
  const legGeo = new THREE.CylinderGeometry(0.062, 0.048, 0.8, 16);
  for (const lx of [-0.085, 0.085]) {
    const leg = new THREE.Mesh(legGeo, matSil);
    leg.position.set(lx, 0.4, 0);
    human.add(leg);
  }

  // Torso (0.78 -> 1.38 m)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.13, 0.6, 20), matSil);
  torso.scale.set(1.18, 1, 0.68);
  torso.position.set(0, 1.08, 0);
  human.add(torso);

  // Soft shoulder cap
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.19, 18, 12), matSil);
  shoulders.scale.set(1.08, 0.36, 0.6);
  shoulders.position.set(0, 1.37, 0);
  human.add(shoulders);

  // Arms at sides
  const armGeo = new THREE.CylinderGeometry(0.044, 0.036, 0.54, 14);
  for (const ax of [-0.23, 0.23]) {
    const arm = new THREE.Mesh(armGeo, matSil);
    arm.position.set(ax, 1.07, 0);
    arm.rotation.z = ax < 0 ? 0.08 : -0.08;
    human.add(arm);
  }

  // Neck (1.38 -> 1.44 m)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.08, 14), matSil);
  neck.position.set(0, 1.42, 0);
  human.add(neck);

  // Head (center at y = 1.545, radius = 0.105 -> top at EXACTLY 1.650 m!)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 16), matSil);
  head.scale.set(0.92, 1.0, 0.96);
  head.position.set(0, 1.545, 0);
  human.add(head);

  // Height tag sprite "สเกลคน 165 ซม."
  const tagTex = createItemBadgeTexture('สเกลคน 165 ซม.', false);
  const tagMat = new THREE.SpriteMaterial({
    map: tagTex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const tagSprite = new THREE.Sprite(tagMat);
  tagSprite.position.set(0, 1.82, 0);
  tagSprite.scale.set(1.12, 0.245, 1);
  tagSprite.renderOrder = 56;
  human.add(tagSprite);

  // Stand nicely inside the VIP aisle looking toward the exhibition & TORNOS window
  human.position.set(0.72, 0, 0.55);
  human.rotation.y = Math.PI + 0.35;
  human.traverse((obj) => {
    obj.raycast = () => {};
  });
  group.add(human);

  group.visible = false;
  return group;
}

// =========================================================================
// ARTWORK SPECS & IMAGE PROCESSING (CAPPED WEBGL TEXTURE + DRAFT CROP)
// =========================================================================

export const ARTWORK_SPECS = {
  rollup: {
    label: 'Roll-Up',
    cmW: 80,
    cmH: 200,
    cmText: '80 × 200 ซม.',
    ratioText: '2 : 5 (แนวตั้ง)',
    targetRatio: 80 / 200, // 0.40
    minRatio: 0.38,
    maxRatio: 0.42,
    maxLongEdge: 1500,
    webglMaxEdge: MAX_WEBGL_TEXTURE_EDGE,
  },
  board_660: {
    label: 'Backdrop ฝั่งผนัง',
    cmW: 550,
    cmH: 250,
    cmText: '550 × 250 ซม.',
    ratioText: '11 : 5 (550×250 ซม.)',
    targetRatio: 550 / 250, // 2.20
    minRatio: 2.09,
    maxRatio: 2.31,
    maxLongEdge: 1920,
    webglMaxEdge: MAX_WEBGL_TEXTURE_EDGE,
  },
};

export function getArtworkSpecForType(type) {
  if (type === 'rollup_1' || type === 'rollup_2') return ARTWORK_SPECS.rollup;
  if (type === 'board_660' || type === 'board_cutout') return ARTWORK_SPECS.board_660;
  return null;
}

function isBoardType(type) {
  return type === 'board_660' || type === 'board_cutout';
}

function isRollupType(type) {
  return type === 'rollup_1' || type === 'rollup_2';
}

function detectDeviceLabel() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Android/i.test(ua)) return 'Android';
  if (/Mac/i.test(ua)) return 'Mac';
  if (/Win/i.test(ua)) return 'Windows';
  return 'Web';
}

function readFileAsImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้ กรุณาเลือกไฟล์ JPG, PNG หรือ WebP'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('ไม่สามารถเปิดไฟล์ภาพได้'));
    reader.readAsDataURL(file);
  });
}

function generateId(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function parseJsonSafe(res) {
  try {
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function loadImageFromDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (typeof dataUrl === 'string' && !dataUrl.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('โหลดภาพไม่สำเร็จ'));
    img.src = dataUrl;
  });
}

/**
 * Produces a capped offscreen canvas (<= maxLongEdge) either preserving aspect ratio
 * or center-cropping cleanly to `targetRatio` (for Draft Crop preview mode).
 */
function renderCappedArtworkCanvas(img, maxLongEdge = MAX_WEBGL_TEXTURE_EDGE, targetRatio = null) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;

  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  if (targetRatio && Number.isFinite(targetRatio) && targetRatio > 0) {
    const imgRatio = iw / Math.max(1, ih);
    if (imgRatio > targetRatio) {
      sw = ih * targetRatio;
      sx = (iw - sw) / 2;
    } else {
      sh = iw / targetRatio;
      sy = (ih - sh) / 2;
    }
  }

  const longEdge = Math.max(sw, sh);
  const scale = longEdge > maxLongEdge ? maxLongEdge / longEdge : 1;
  const cw = Math.max(1, Math.round(sw * scale));
  const ch = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
  return { canvas, width: cw, height: ch };
}

function compressImageForCloud(img, maxLongEdge = 1500, quality = 0.82, targetRatio = null) {
  const { canvas, width, height } = renderCappedArtworkCanvas(img, maxLongEdge, targetRatio);
  return {
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    width,
    height,
  };
}

// =========================================================================
// CATALOG & RECOMMENDED PRESET
// =========================================================================

export const ITEM_CATALOG = {
  table_purple: {
    label: 'โต๊ะพับผ้าคลุมม่วง (150×45×75)',
    shortLabel: 'โต๊ะคลุมผ้าม่วง',
    defaultPos: { x: -0.6, z: 0.3 },
    defaultRotDeg: 90,
  },
  rollup_1: {
    label: 'Roll-Up (80×200 ซม.)',
    shortLabel: 'Roll-Up',
    defaultPos: { x: 0.85, z: -2.9 },
    defaultRotDeg: 0,
  },
  rollup_2: {
    label: 'Roll-Up (80×200 ซม.)',
    shortLabel: 'Roll-Up',
    defaultPos: { x: -1.45, z: -2.9 },
    defaultRotDeg: 0,
  },
  board_660: {
    label: 'Backdrop ฝั่งผนัง (550×250 ซม.)',
    shortLabel: 'Backdrop ฝั่งผนัง',
    defaultPos: { x: -2.6, z: -1.305 },
    defaultRotDeg: 90,
  },
  board_cutout: {
    label: 'Backdrop เจาะช่องกระจก (550×250 ซม.)',
    shortLabel: 'Backdrop เจาะกระจก',
    defaultPos: { x: -2.6, z: -1.305 },
    defaultRotDeg: 90,
  },
  carpet_red: {
    label: 'พรมแดงเต็มห้องประชุม (540×897)',
    shortLabel: 'พรมแดงเต็มห้อง',
    defaultPos: { x: 0, z: 0 },
    defaultRotDeg: 0,
    fixed: true,
    singleton: true,
  },
};

export const RECOMMENDED_PRESET = [
  { type: 'board_660', x: -2.6, z: -1.305, rotDeg: 90 },
  { type: 'rollup_1', x: -1.45, z: -3.72, rotDeg: 18 },
  { type: 'rollup_2', x: 1.75, z: -3.72, rotDeg: -18 },
  { type: 'table_purple', x: -1.45, z: -2.05, rotDeg: 90 },
  { type: 'table_purple', x: -1.45, z: -0.05, rotDeg: 90 },
];

// =========================================================================
// FOOTPRINT GEOMETRY, SMART SNAP & WALL DISTANCE HELPERS
// =========================================================================

export function getRotatedHalfExtents(footprint, rotDeg = 0) {
  const w = footprint?.w || 0.4;
  const d = footprint?.d || 0.4;
  const rad = THREE.MathUtils.degToRad(rotDeg || 0);
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    halfX: (w / 2) * c + (d / 2) * s,
    halfZ: (w / 2) * s + (d / 2) * c,
  };
}

export function clampPosition(x, z, footprint = null, rotDeg = 0) {
  if (!footprint) {
    return {
      x: THREE.MathUtils.clamp(x, -HALF_W + WALL_CLEARANCE, HALF_W - WALL_CLEARANCE),
      z: THREE.MathUtils.clamp(z, -HALF_L + WALL_CLEARANCE, HALF_L - WALL_CLEARANCE),
    };
  }
  const { halfX, halfZ } = getRotatedHalfExtents(footprint, rotDeg);
  const minX = -HALF_W + WALL_CLEARANCE + halfX;
  const maxX = HALF_W - WALL_CLEARANCE - halfX;
  const minZ = -HALF_L + WALL_CLEARANCE + halfZ;
  const maxZ = HALF_L - WALL_CLEARANCE - halfZ;
  return {
    x: minX <= maxX ? THREE.MathUtils.clamp(x, minX, maxX) : 0,
    z: minZ <= maxZ ? THREE.MathUtils.clamp(z, minZ, maxZ) : 0,
  };
}

function getItemBounds(rec) {
  const { halfX, halfZ } = getRotatedHalfExtents(rec.footprint, rec.rotDeg);
  const cx = rec.group.position.x;
  const cz = rec.group.position.z;
  return {
    cx,
    cz,
    halfX,
    halfZ,
    minX: cx - halfX,
    maxX: cx + halfX,
    minZ: cz - halfZ,
    maxZ: cz + halfZ,
  };
}

function computeWallDistances(rec) {
  if (!rec || rec.fixed) return null;
  const b = getItemBounds(rec);
  return {
    leftCm: Math.max(0, Math.round((b.minX - -HALF_W) * 100)),
    backCm: Math.max(0, Math.round((b.minZ - -HALF_L) * 100)),
    rightCm: Math.max(0, Math.round((HALF_W - b.maxX) * 100)),
    frontCm: Math.max(0, Math.round((HALF_L - b.maxZ) * 100)),
  };
}

// =========================================================================
// EXHIBITION MANAGER
// =========================================================================

export function createExhibitionManager({
  scene,
  camera,
  renderer,
  controls,
  onChange,
  onTransformChange,
}) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'exhibitionItems';
  scene.add(rootGroup);

  const vipGuideGroup = buildVipGuideOverlayGroup();
  scene.add(vipGuideGroup);

  const clothTex = createPurpleClothTexture();
  const woodTex = createWoodGrainTexture();
  const redCarpetTex = createRedCarpetTexture();

  const sharedMats = {
    matFormicaWhite: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }),
    matRedCarpet: new THREE.MeshStandardMaterial({
      map: redCarpetTex,
      color: 0xd92626,
      roughness: 0.94,
      metalness: 0.0,
    }),
    matCarpetTrim: new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.85,
      metalness: 0.0,
    }),
    matPurpleCloth: new THREE.MeshStandardMaterial({
      map: clothTex,
      roughness: 0.82,
      metalness: 0.02,
    }),
    matPurpleClothTop: new THREE.MeshStandardMaterial({
      color: 0x5c2b86,
      roughness: 0.85,
      metalness: 0.02,
    }),
    matPurplePleat: new THREE.MeshStandardMaterial({
      color: 0x451c69,
      roughness: 0.88,
    }),
    matAluminum: new THREE.MeshStandardMaterial({
      color: 0xd8dee6,
      roughness: 0.3,
      metalness: 0.72,
    }),
    matDarkTrim: new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.4,
    }),
    matVinylBack: new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      roughness: 0.88,
    }),
    matWood: new THREE.MeshStandardMaterial({
      map: woodTex,
      color: 0xcba171,
      roughness: 0.78,
    }),
  };

  const defaultMockupTextures = {
    rollup_1: null,
    rollup_2: null,
    board_660: null,
  };

  function getDefaultTextureForRecord(rec) {
    if (isBoardType(rec.type)) return defaultMockupTextures.board_660;
    if (isRollupType(rec.type)) {
      if (rec.type === 'rollup_2') return defaultMockupTextures.rollup_2;
      return rec.seqNum % 2 === 0 ? defaultMockupTextures.rollup_2 : defaultMockupTextures.rollup_1;
    }
    return null;
  }

  function disposeCustomTextureOnMaterial(mat) {
    if (!mat || !mat.map) return;
    const isDefault = Object.values(defaultMockupTextures).includes(mat.map);
    if (!isDefault) {
      mat.map.dispose();
    }
  }

  // Wait for BOTH images AND Thai webfont before generating default canvas mockup textures & refreshing badges
  Promise.all([ensureAssetsLoaded(), waitForFontsReady()]).then(([imgs]) => {
    defaultMockupTextures.rollup_1 = createRollUp1Texture(imgs);
    defaultMockupTextures.rollup_2 = createRollUp2Texture(imgs);
    defaultMockupTextures.board_660 = createWallBoard660Texture(imgs);

    for (const rec of items.values()) {
      if (rec.artworkMat && !rec.artwork) {
        rec.artworkMat.map = getDefaultTextureForRecord(rec);
        rec.artworkMat.needsUpdate = true;
      }
      refreshBadgeForRecord(rec);
    }
  });

  // =========================================================================
  // INTERNAL STATE
  // =========================================================================

  let nextId = 1;
  const items = new Map();
  let selectedId = null;
  let globalLocked = true; // Default LOCKED on page load to prevent accidental drag while orbiting!
  let snapEnabled = true;
  let showBadges = true;
  let showVipGuide = false;
  let selectionVisible = true; // Temporarily set false during Clean PNG / 4-View Capture

  // Version & Dirty state
  let activeVersionId = null;
  let activeVersionName = null;
  let pinnedVersionId = readLocalPinnedVersionId();
  let activeCameraBookmarks = [];
  let isDirty = false;
  let userHasModifiedRoom = false;
  let didAutoLoadInitial = false;

  // Undo / Redo history (up to 25 steps)
  const undoStack = [];
  const redoStack = [];
  let pendingScrubSnapshot = null;

  // Async race guards
  let loadLayoutToken = 0;
  let syncCloudToken = 0;

  function computeDisplayLabel(type, seqNum, customName = '') {
    const clean = typeof customName === 'string' ? customName.trim().slice(0, 60) : '';
    if (clean) return clean;
    const def = ITEM_CATALOG[type];
    if (!def) return `#${seqNum}`;
    return def.singleton ? def.shortLabel : `${def.shortLabel} #${seqNum}`;
  }

  function refreshBadgeForRecord(rec) {
    if (!rec || rec.fixed || !rec.badge) return;
    const oldMap = rec.badge.material?.map;
    const newTex = createItemBadgeTexture(getShortBadgeText(rec), rec.id === selectedId);
    rec.badge.material.map = newTex;
    rec.badge.material.needsUpdate = true;
    if (oldMap) oldMap.dispose();
    rec.badge.visible = showBadges && selectionVisible;
  }

  function updateVisualSelectionStates() {
    for (const rec of items.values()) {
      const isSel = rec.id === selectedId;
      if (rec.ring) {
        rec.ring.visible = isSel && selectionVisible;
      }
      if (rec.badge) {
        const wasSel = Boolean(rec._badgeHighlighted);
        if (wasSel !== isSel) {
          rec._badgeHighlighted = isSel;
          refreshBadgeForRecord(rec);
        }
        rec.badge.visible = showBadges && selectionVisible;
      }
    }
  }

  // =========================================================================
  // SNAPSHOTS & 25-STEP UNDO / REDO
  // =========================================================================

  function captureSnapshot() {
    const sel = getSelected();
    return {
      items: serializeItems(),
      selectedKey: sel ? `${sel.type}::${sel.seqNum}` : null,
    };
  }

  function snapshotsEqual(a, b) {
    if (!a || !b) return false;
    return JSON.stringify(a.items) === JSON.stringify(b.items);
  }

  function pushUndoSnapshot(snapshotOverride = null) {
    const snap = snapshotOverride || captureSnapshot();
    const top = undoStack[undoStack.length - 1];
    if (top && snapshotsEqual(top, snap)) return;
    undoStack.push(snap);
    if (undoStack.length > MAX_HISTORY) {
      undoStack.shift();
    }
    redoStack.length = 0;
  }

  async function restoreSnapshot(snap) {
    if (!snap) return false;
    userHasModifiedRoom = true;
    const ok = await loadLayout(snap.items, null, {
      force: true,
      skipHistory: true,
      keepActiveVersion: true,
      markDirty: true,
      selectKey: snap.selectedKey || null,
    });
    return ok;
  }

  async function undo() {
    if (undoStack.length === 0) return false;
    pendingScrubSnapshot = null;
    const current = captureSnapshot();
    const prev = undoStack.pop();
    redoStack.push(current);
    if (redoStack.length > MAX_HISTORY) redoStack.shift();
    return restoreSnapshot(prev);
  }

  async function redo() {
    if (redoStack.length === 0) return false;
    pendingScrubSnapshot = null;
    const current = captureSnapshot();
    const next = redoStack.pop();
    undoStack.push(current);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    return restoreSnapshot(next);
  }

  // =========================================================================
  // ARTWORK UPLOAD (STRICT + DRAFT CROP + CAPPED WEBGL + BATCH MULTI-ROLLUP)
  // =========================================================================

  function applyImageTextureToRecord(rec, imgOrCanvas, targetRatio = null) {
    if (!rec?.artworkMat) return;
    // Always cap WebGL texture <= 2048px max edge BEFORE creating THREE.Texture to prevent OOM on mobile!
    const { canvas } = renderCappedArtworkCanvas(imgOrCanvas, MAX_WEBGL_TEXTURE_EDGE, targetRatio);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;

    disposeCustomTextureOnMaterial(rec.artworkMat);
    rec.artworkMat.map = tex;
    rec.artworkMat.needsUpdate = true;
  }

  async function uploadCustomArtworkForItem(itemId, file, opts = {}) {
    const rec = items.get(itemId);
    if (!rec) return { ok: false, error: 'ไม่พบชิ้นงานที่เลือก กรุณาเพิ่มชิ้นงานลงในห้องก่อน' };
    const spec = getArtworkSpecForType(rec.type);
    if (!spec) return { ok: false, error: 'ชิ้นงานนี้ไม่รองรับการเปลี่ยนภาพ' };

    if (!file || !file.type || !file.type.startsWith('image/')) {
      return { ok: false, error: 'กรุณาเลือกไฟล์รูปภาพ (.jpg, .png, .webp) เท่านั้น' };
    }
    if (file.size > 10 * 1024 * 1024) {
      return { ok: false, error: 'ขนาดไฟล์เกิน 10 MB กรุณาย่อขนาดไฟล์ก่อนอัปโหลด' };
    }

    const allowDraftCrop = Boolean(opts.allowDraftCrop);
    const uploadToken = (rec._uploadToken = (rec._uploadToken || 0) + 1);

    let img;
    try {
      img = await readFileAsImage(file);
    } catch (err) {
      return { ok: false, error: err.message };
    }

    // Async race guard: abort cleanly if item was deleted or replaced by a newer upload while reading
    if (items.get(itemId) !== rec || rec._uploadToken !== uploadToken) {
      return { ok: false, error: 'ยกเลิกการอัปโหลด เนื่องจากชิ้นงานเปลี่ยนแปลงระหว่างโหลดภาพ' };
    }

    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    const actualRatio = origW / Math.max(1, origH);
    const ratioMatches = actualRatio >= spec.minRatio && actualRatio <= spec.maxRatio;

    if (!ratioMatches && !allowDraftCrop) {
      const approxCmW = Math.round(actualRatio * spec.cmH);
      return {
        ok: false,
        error: `อัตราส่วนภาพไม่ถูกต้อง! ภาพนี้ขนาด ${origW}×${origH} px (เทียบเท่าประมาณ ${approxCmW}×${spec.cmH} ซม.) — ${rec.label} ต้องใช้สัดส่วน ${spec.cmText} [${spec.ratioText}] เท่านั้น (หรือเปิดโหมดร่างเพื่อครอปอัตโนมัติ)`,
      };
    }

    const usedDraftCrop = !ratioMatches && allowDraftCrop;
    const cropRatio = usedDraftCrop ? spec.targetRatio : null;

    if (!opts.skipHistory) {
      pushUndoSnapshot();
    }

    // Apply capped <= 2048px WebGL texture & compress <= 1500/1920px JPEG for cloud storage
    applyImageTextureToRecord(rec, img, cropRatio);
    const compressed = compressImageForCloud(img, spec.maxLongEdge, 0.82, cropRatio);
    rec.artwork = {
      name: file.name,
      origW,
      origH,
      dataUrl: compressed.dataUrl,
      isDraftCrop: usedDraftCrop,
    };

    isDirty = true;
    userHasModifiedRoom = true;

    if (!opts.skipLog) {
      appendLocalAndCloudLog(
        'upload_artwork',
        usedDraftCrop
          ? `อัปโหลดภาพร่าง (ครอปอัตโนมัติ) ${rec.label}: ${file.name} (${origW}×${origH} px)`
          : `อัปโหลดภาพจริง ${rec.label}: ${file.name} (${origW}×${origH} px)`
      );
    }
    if (!opts.silent) {
      notify();
    }

    return {
      ok: true,
      isDraftCrop: usedDraftCrop,
      info: usedDraftCrop
        ? `ใช้ภาพร่าง (ครอปพอดี ${spec.cmText}) กับ ${rec.label}: ${file.name} แล้ว`
        : `ใช้ภาพ ${file.name} กับ ${rec.label} (${origW}×${origH} px · ตรงสัดส่วน ${spec.cmText}) แล้ว`,
    };
  }

  async function batchUploadRollups(fileList, opts = {}) {
    const files = Array.from(fileList || []).filter((f) => f && f.type && f.type.startsWith('image/'));
    if (files.length === 0) {
      return {
        ok: false,
        uploaded: 0,
        created: 0,
        total: 0,
        errors: ['ไม่พบไฟล์รูปภาพที่รองรับ (.jpg, .png, .webp)'],
        info: '',
      };
    }

    const allowDraftCrop = Boolean(opts.allowDraftCrop);
    const preBatchSnapshot = captureSnapshot();
    let recordedUndo = false;

    const existingRollups = Array.from(items.values())
      .filter((r) => isRollupType(r.type))
      .sort((a, b) => (a.seqNum || 0) - (b.seqNum || 0));

    let uploaded = 0;
    let created = 0;
    let lastUpdatedId = null;
    const errors = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      let targetRec = existingRollups[i] || null;
      let newlyCreated = false;

      if (!targetRec) {
        targetRec = addItem('rollup_1', {
          select: false,
          skipHistory: true,
          silent: true,
          force: true,
        });
        if (!targetRec) {
          errors.push(`${file.name}: ไม่สามารถสร้าง Roll-Up เพิ่มได้`);
          continue;
        }
        newlyCreated = true;
      }

      const res = await uploadCustomArtworkForItem(targetRec.id, file, {
        allowDraftCrop,
        skipHistory: true,
        skipLog: true,
        silent: true,
      });

      if (res.ok) {
        if (!recordedUndo) {
          pushUndoSnapshot(preBatchSnapshot);
          recordedUndo = true;
        }
        uploaded++;
        if (newlyCreated) created++;
        lastUpdatedId = targetRec.id;
      } else {
        if (newlyCreated) {
          deleteItem(targetRec.id, { force: true, skipHistory: true, silent: true });
        }
        errors.push(`${file.name}: ${res.error}`);
      }
    }

    if (lastUpdatedId && items.has(lastUpdatedId)) {
      selectedId = lastUpdatedId;
      updateVisualSelectionStates();
    }

    if (uploaded > 0) {
      const summaryMsg = `อัปโหลดชุด Roll-Up ${uploaded}/${files.length} ภาพ${created > 0 ? ` (สร้างขาตั้งเพิ่ม ${created} ตัว)` : ''}`;
      appendLocalAndCloudLog('batch_upload', summaryMsg);
      notify();
      return {
        ok: true,
        uploaded,
        created,
        total: files.length,
        errors,
        info:
          errors.length > 0
            ? `${summaryMsg} · ข้าม ${errors.length} ไฟล์ที่ไม่ผ่านเงื่อนไข`
            : `${summaryMsg} เรียบร้อยแล้ว`,
      };
    }

    notify();
    return {
      ok: false,
      uploaded: 0,
      created: 0,
      total: files.length,
      errors,
      info: '',
      error: errors[0] || 'ไม่สามารถอัปโหลดภาพชุด Roll-Up ได้',
    };
  }

  function resetItemArtworkToMockup(itemId) {
    const rec = items.get(itemId);
    if (!rec || !rec.artworkMat) return;
    if (rec.artwork) {
      pushUndoSnapshot();
    }
    disposeCustomTextureOnMaterial(rec.artworkMat);
    rec.artwork = null;
    rec.artworkMat.map = getDefaultTextureForRecord(rec);
    rec.artworkMat.needsUpdate = true;
    isDirty = true;
    userHasModifiedRoom = true;
    notify();
  }

  async function applySavedArtworkToRecord(rec, artObj, expectedLayoutToken = null) {
    if (!rec?.artworkMat || !artObj?.dataUrl) return;
    const token = (rec._uploadToken = (rec._uploadToken || 0) + 1);
    try {
      const img = await loadImageFromDataUrl(artObj.dataUrl);
      // Guard against stale async layout switches or item deletion
      if (
        (expectedLayoutToken !== null && expectedLayoutToken !== loadLayoutToken) ||
        items.get(rec.id) !== rec ||
        rec._uploadToken !== token
      ) {
        return;
      }
      rec.artwork = {
        name: artObj.name || 'ภาพที่บันทึกไว้',
        origW: artObj.origW || img.naturalWidth || img.width,
        origH: artObj.origH || img.naturalHeight || img.height,
        dataUrl: artObj.dataUrl,
        isDraftCrop: Boolean(artObj.isDraftCrop),
      };
      applyImageTextureToRecord(rec, img);
      if (expectedLayoutToken === null) {
        notify();
      }
    } catch {
      if (
        (expectedLayoutToken === null || expectedLayoutToken === loadLayoutToken) &&
        items.get(rec.id) === rec
      ) {
        disposeCustomTextureOnMaterial(rec.artworkMat);
        rec.artwork = null;
        rec.artworkMat.map = getDefaultTextureForRecord(rec);
        rec.artworkMat.needsUpdate = true;
      }
    }
  }

  // =========================================================================
  // WARNINGS & SMART SNAP ENGINE
  // =========================================================================

  function computeWarnings() {
    const roomWarnings = [];
    const itemWarnings = new Map();
    const nonFixed = Array.from(items.values()).filter((r) => !r.fixed);

    function addItemWarn(id, msg) {
      if (!itemWarnings.has(id)) itemWarnings.set(id, []);
      const list = itemWarnings.get(id);
      if (!list.includes(msg)) list.push(msg);
    }

    const boundsList = nonFixed.map((rec) => ({ rec, b: getItemBounds(rec) }));

    // 1. Sliding entrance door obstruction (190 cm door on +X wall, z in [1.315, 3.215]; clearance zone x > 1.75 & z in [1.12, 3.42])
    for (const { rec, b } of boundsList) {
      if (b.maxX > 1.75 && b.maxZ > 1.12 && b.minZ < 3.42) {
        addItemWarn(rec.id, 'ขวางทางเข้าประตูบานเลื่อน (190 ซม.)');
        roomWarnings.push(`${rec.label} ขวางทางเข้าประตูบานเลื่อน 190 ซม.`);
      }
    }

    // 2. 230 cm TORNOS observation window sightline (x in [-1.1, 1.4] & z < -3.58)
    for (const { rec, b } of boundsList) {
      if (b.maxX > -1.1 && b.minX < 1.4 && b.minZ < -3.58) {
        const isTall = rec.type !== 'table_purple';
        addItemWarn(
          rec.id,
          isTall
            ? 'บังแนวสายตาหน้าต่าง TORNOS (230 ซม.)'
            : 'ชิดหน้าต่าง TORNOS (< 90 ซม.) อาจขวางการยืนชม'
        );
        roomWarnings.push(`${rec.label} อยู่ในแนวหน้าต่าง TORNOS 230 ซม.`);
      }
    }

    // 3. Narrow VIP walkway (< 120 cm clear passage between items/walls along main corridor z in [-3.4, 3.2])
    let narrowestGapM = Infinity;
    const pinchItemIds = new Set();

    if (boundsList.length > 0) {
      for (let z = -3.4; z <= 3.2; z += 0.25) {
        const active = boundsList.filter(({ b }) => b.minZ <= z && b.maxZ >= z);
        if (active.length === 0) continue;

        // Sort occupied X-intervals within room walls [-HALF_W, HALF_W]
        const intervals = active
          .map(({ rec, b }) => ({
            id: rec.id,
            start: Math.max(-HALF_W, b.minX),
            end: Math.min(HALF_W, b.maxX),
          }))
          .sort((a, b) => a.start - b.start);

        // Merge overlapping intervals while tracking bordering item IDs
        const merged = [];
        for (const iv of intervals) {
          const prev = merged[merged.length - 1];
          if (prev && iv.start <= prev.end + 0.02) {
            prev.end = Math.max(prev.end, iv.end);
            prev.ids.push(iv.id);
          } else {
            merged.push({ start: iv.start, end: iv.end, ids: [iv.id] });
          }
        }

        // Find widest contiguous clear passage across X at this Z slice
        let cursor = -HALF_W;
        let widestGap = 0;
        let widestBorderIds = [];
        for (const m of merged) {
          const gap = m.start - cursor;
          if (gap > widestGap) {
            widestGap = gap;
            widestBorderIds = [...m.ids];
          }
          cursor = Math.max(cursor, m.end);
        }
        const rightGap = HALF_W - cursor;
        if (rightGap > widestGap) {
          widestGap = rightGap;
          widestBorderIds = merged.length > 0 ? [...merged[merged.length - 1].ids] : [];
        }

        if (widestGap < 1.2) {
          if (widestGap < narrowestGapM) {
            narrowestGapM = widestGap;
          }
          for (const id of widestBorderIds) {
            pinchItemIds.add(id);
          }
        }
      }
    }

    if (narrowestGapM < 1.2) {
      const gapCm = Math.max(0, Math.round(narrowestGapM * 100));
      roomWarnings.push(`ช่องทางเดิน VIP แคบสุดเหลือ ${gapCm} ซม. (แนะนำ ≥ 120 ซม.)`);
      for (const id of pinchItemIds) {
        addItemWarn(id, `ทางเดิน VIP แคบกว่า 120 ซม. (เหลือ ~${gapCm} ซม.)`);
      }
    }

    return { roomWarnings, itemWarnings };
  }

  function applySmartSnap(rawX, rawZ, rec) {
    if (!rec || rec.fixed) return { x: 0, z: 0 };
    if (!snapEnabled) {
      return clampPosition(rawX, rawZ, rec.footprint, rec.rotDeg);
    }

    const { halfX, halfZ } = getRotatedHalfExtents(rec.footprint, rec.rotDeg);
    let sx = rawX;
    let sz = rawZ;
    let snappedX = false;
    let snappedZ = false;

    // 1. Flush edge-to-edge snapping for table_purple against neighboring tables (within 0.18 m)
    if (rec.type === 'table_purple') {
      const TABLE_SNAP_DIST = 0.18;
      let bestTableDx = TABLE_SNAP_DIST + 0.001;
      let bestTableDz = TABLE_SNAP_DIST + 0.001;
      let tableSnapTargetX = null;
      let tableSnapTargetZ = null;

      for (const other of items.values()) {
        if (other.id === rec.id || other.type !== 'table_purple') continue;
        const oExt = getRotatedHalfExtents(other.footprint, other.rotDeg);
        const ox = other.group.position.x;
        const oz = other.group.position.z;

        // Side-by-side along X (aligned Z)
        if (Math.abs(rawZ - oz) <= TABLE_SNAP_DIST) {
          const leftFlush = ox - oExt.halfX - halfX;
          const rightFlush = ox + oExt.halfX + halfX;
          for (const candX of [leftFlush, rightFlush]) {
            const d = Math.abs(rawX - candX);
            if (d < bestTableDx) {
              bestTableDx = d;
              tableSnapTargetX = candX;
              tableSnapTargetZ = oz;
            }
          }
        }

        // End-to-end along Z (aligned X)
        if (Math.abs(rawX - ox) <= TABLE_SNAP_DIST) {
          const backFlush = oz - oExt.halfZ - halfZ;
          const frontFlush = oz + oExt.halfZ + halfZ;
          for (const candZ of [backFlush, frontFlush]) {
            const d = Math.abs(rawZ - candZ);
            if (d < bestTableDz) {
              bestTableDz = d;
              tableSnapTargetZ = candZ;
              if (tableSnapTargetX === null) tableSnapTargetX = ox;
            }
          }
        }
      }

      if (tableSnapTargetX !== null && bestTableDx <= TABLE_SNAP_DIST) {
        sx = tableSnapTargetX;
        snappedX = true;
      }
      if (tableSnapTargetZ !== null && bestTableDz <= TABLE_SNAP_DIST) {
        sz = tableSnapTargetZ;
        snappedZ = true;
      }
      // Align cross-axis cleanly when flush-snapped to a neighboring table
      if (snappedX && !snappedZ && tableSnapTargetZ !== null && Math.abs(rawZ - tableSnapTargetZ) <= TABLE_SNAP_DIST) {
        sz = tableSnapTargetZ;
        snappedZ = true;
      }
      if (snappedZ && !snappedX && tableSnapTargetX !== null && Math.abs(rawX - tableSnapTargetX) <= TABLE_SNAP_DIST) {
        sx = tableSnapTargetX;
        snappedX = true;
      }
    }

    // 2. Wall & Pillar snapping (within 0.15 m)
    const WALL_SNAP_DIST = 0.15;
    const xTargets = [
      -HALF_W + WALL_CLEARANCE + halfX, // Left wall flush
      HALF_W - WALL_CLEARANCE - halfX, // Right wall flush
    ];
    // Left pillars inner face (x = -2.41) when near back-left (-4.485..-4.085) or mid-left (+1.475..+1.875) pillar Z range
    if (sz - halfZ < -4.04 || (sz + halfZ > 1.43 && sz - halfZ < 1.92)) {
      xTargets.push(-2.41 + WALL_CLEARANCE + halfX);
    }
    // Back-right pillar inner face (x = +2.38)
    if (sz - halfZ < -4.06) {
      xTargets.push(2.38 - WALL_CLEARANCE - halfX);
    }

    const zTargets = [
      -HALF_L + WALL_CLEARANCE + halfZ, // Back wall flush
      HALF_L - WALL_CLEARANCE - halfZ, // Front wall flush
    ];
    // Left pillar Z faces when item is close to left wall (plus centered 556 cm clear bay snap for 550 cm Backdrops!)
    if (sx - halfX < -2.35) {
      zTargets.push(-4.085 + WALL_CLEARANCE + halfZ);
      zTargets.push(1.475 - WALL_CLEARANCE - halfZ);
      zTargets.push(1.875 + WALL_CLEARANCE + halfZ);
      if (isBoardType(rec.type)) {
        zTargets.push(-1.305); // Exact center of 556 cm clear bay (3 cm equal gap on each pillar side!)
      }
    }
    // Back-right pillar Z face when close to right wall
    if (sx + halfX > 2.35) {
      zTargets.push(-4.105 + WALL_CLEARANCE + halfZ);
    }

    if (!snappedX) {
      let bestD = WALL_SNAP_DIST + 0.001;
      let bestVal = null;
      for (const tx of xTargets) {
        const d = Math.abs(sx - tx);
        if (d < bestD) {
          bestD = d;
          bestVal = tx;
        }
      }
      if (bestVal !== null && bestD <= WALL_SNAP_DIST) {
        sx = bestVal;
        snappedX = true;
      }
    }

    if (!snappedZ) {
      let bestD = WALL_SNAP_DIST + 0.001;
      let bestVal = null;
      for (const tz of zTargets) {
        const d = Math.abs(sz - tz);
        if (d < bestD) {
          bestD = d;
          bestVal = tz;
        }
      }
      if (bestVal !== null && bestD <= WALL_SNAP_DIST) {
        sz = bestVal;
        snappedZ = true;
      }
    }

    // 3. 10 cm grid snap (0.10 m) for any axis not already flush-snapped
    if (!snappedX) sx = Math.round(sx * 10) / 10;
    if (!snappedZ) sz = Math.round(sz * 10) / 10;

    return clampPosition(sx, sz, rec.footprint, rec.rotDeg);
  }

  // =========================================================================
  // NOTIFY & FAST-PATH TRANSFORM CALLBACK
  // =========================================================================

  function buildSelectedSummary(sel, warningData = null) {
    if (!sel) return null;
    const wData = warningData || computeWarnings();
    return {
      id: sel.id,
      type: sel.type,
      seqNum: sel.seqNum,
      label: sel.label,
      customName: sel.customName || '',
      x: sel.group.position.x,
      z: sel.group.position.z,
      rotDeg: sel.rotDeg,
      locked: sel.locked,
      fixed: sel.fixed,
      hasCustomArtwork: Boolean(sel.artwork),
      isDraftCrop: Boolean(sel.artwork?.isDraftCrop),
      distances: computeWallDistances(sel),
      warnings: wData.itemWarnings.get(sel.id) || [],
      roomWarnings: wData.roomWarnings,
    };
  }

  function notify() {
    if (typeof onChange === 'function') {
      onChange(getSummary());
    }
  }

  function notifyTransform() {
    if (typeof onTransformChange === 'function') {
      const sel = getSelected();
      onTransformChange(buildSelectedSummary(sel));
      return;
    }
    notify();
  }

  // =========================================================================
  // CRUD, SELECTION, LOCKING, RENAMING & TOGGLES
  // =========================================================================

  function getNextSequenceNumber(type) {
    let maxNum = 0;
    for (const it of items.values()) {
      const match = isRollupType(type) ? isRollupType(it.type) : it.type === type;
      if (match && (it.seqNum || 0) > maxNum) {
        maxNum = it.seqNum || 0;
      }
    }
    return maxNum + 1;
  }

  function addItem(type, opts = {}) {
    const def = ITEM_CATALOG[type];
    if (!def) return null;

    // Singleton floor carpet: block toggling/adding while globally locked unless force: true
    if (def.singleton) {
      if (globalLocked && !opts.force) {
        return null;
      }
      const existing = Array.from(items.values()).find((it) => it.type === type);
      if (existing) {
        if (opts.toggleIfExists) {
          deleteItem(existing.id, { force: opts.force, skipHistory: opts.skipHistory });
          return null;
        }
        return existing;
      }
    }

    if (!opts.skipHistory) {
      pushUndoSnapshot();
    }

    const seqNum = opts.seqNum || getNextSequenceNumber(type);
    const customName = typeof opts.customName === 'string' ? opts.customName.trim().slice(0, 60) : '';

    let artworkMat = null;
    let built;
    if (type === 'table_purple') {
      built = buildPurpleTableMesh(sharedMats);
    } else if (isRollupType(type)) {
      const defaultTex =
        type === 'rollup_2'
          ? defaultMockupTextures.rollup_2
          : seqNum % 2 === 0
            ? defaultMockupTextures.rollup_2
            : defaultMockupTextures.rollup_1;
      artworkMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.42,
        map: defaultTex || null,
      });
      built = buildRollUpMesh(artworkMat, sharedMats);
    } else if (type === 'board_660') {
      artworkMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.45,
        map: defaultMockupTextures.board_660 || null,
      });
      built = buildWallBoard660Mesh(artworkMat, sharedMats);
    } else if (type === 'board_cutout') {
      artworkMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.45,
        map: defaultMockupTextures.board_660 || null,
      });
      built = buildWallBoardCutoutMesh(artworkMat, sharedMats);
    } else if (type === 'carpet_red') {
      built = buildRedCarpetMesh(sharedMats);
    } else {
      return null;
    }

    const id = `ex_${nextId++}`;
    const wrapper = new THREE.Group();
    wrapper.name = id;
    wrapper.userData.exhibitionId = id;
    wrapper.add(built.group);

    // Do NOT allocate selection ring or 3D badge for fixed floor carpet!
    const ring = def.fixed ? null : buildSelectionRing(built.footprint.w, built.footprint.d);
    if (ring) {
      wrapper.add(ring);
    }

    const sameIdx = seqNum - 1;
    const rotDeg = def.fixed ? 0 : opts.rotDeg !== undefined ? opts.rotDeg : def.defaultRotDeg;
    const normRotDeg = ((Math.round(rotDeg) % 360) + 360) % 360;
    const rawX = def.fixed ? 0 : opts.x !== undefined ? opts.x : def.defaultPos.x - (sameIdx % 4) * 0.55;
    const rawZ = def.fixed ? 0 : opts.z !== undefined ? opts.z : def.defaultPos.z + Math.floor(sameIdx / 4) * 0.65;
    const clamped = def.fixed ? { x: 0, z: 0 } : clampPosition(rawX, rawZ, built.footprint, normRotDeg);

    wrapper.position.set(clamped.x, 0, clamped.z);
    wrapper.rotation.y = THREE.MathUtils.degToRad(normRotDeg);

    // Tag ONLY built.group meshes (NEVER ring or badge!) so invisible rings never intercept raycasts
    if (!def.fixed) {
      built.group.traverse((obj) => {
        obj.userData.exhibitionId = id;
      });
    }

    const label = computeDisplayLabel(type, seqNum, customName);
    const record = {
      id,
      type,
      seqNum,
      customName,
      label,
      group: wrapper,
      ring,
      badge: null,
      badgeY: built.badgeY || 1.2,
      footprint: { w: built.footprint.w, d: built.footprint.d },
      rotDeg: normRotDeg,
      locked: Boolean(opts.locked),
      fixed: Boolean(def.fixed),
      artworkMat,
      artwork: null,
      _badgeHighlighted: false,
      _uploadToken: 0,
    };

    if (!def.fixed) {
      const badge = buildItemBadgeSprite(record, record.badgeY, false);
      badge.visible = showBadges && selectionVisible;
      wrapper.add(badge);
      record.badge = badge;
    }

    rootGroup.add(wrapper);
    items.set(id, record);

    if (!opts.skipDirty) {
      isDirty = true;
      userHasModifiedRoom = true;
    }

    if (opts.artwork && opts.artwork.dataUrl) {
      record.artwork = {
        name: opts.artwork.name || 'ภาพที่บันทึกไว้',
        origW: opts.artwork.origW || 0,
        origH: opts.artwork.origH || 0,
        dataUrl: opts.artwork.dataUrl,
        isDraftCrop: Boolean(opts.artwork.isDraftCrop),
      };
      applySavedArtworkToRecord(record, opts.artwork);
    }

    if (opts.select !== false && !def.fixed) {
      selectItem(id, { silent: opts.silent });
    } else if (!opts.silent) {
      notify();
    }
    return record;
  }

  function selectItem(id, opts = {}) {
    selectedId = id && items.has(id) ? id : null;
    updateVisualSelectionStates();
    if (!opts.silent) {
      notify();
    }
  }

  function getSelected() {
    return selectedId ? items.get(selectedId) || null : null;
  }

  function setGlobalLocked(locked) {
    globalLocked = Boolean(locked);
    if (globalLocked) {
      isDragging = false;
      activePointerId = null;
      dragStartSnapshot = null;
      didMoveDuringDrag = false;
      controls.enabled = true;
      domEl.style.cursor = '';
    }
    notify();
  }

  function isGlobalLocked() {
    return globalLocked;
  }

  function toggleGlobalLocked() {
    setGlobalLocked(!globalLocked);
    return globalLocked;
  }

  function toggleSelectedLocked() {
    const rec = getSelected();
    if (!rec || rec.fixed) return;
    pushUndoSnapshot();
    rec.locked = !rec.locked;
    isDirty = true;
    userHasModifiedRoom = true;
    notify();
  }

  function setSnapEnabled(enabled) {
    snapEnabled = Boolean(enabled);
    notify();
  }

  function isSnapEnabled() {
    return snapEnabled;
  }

  function toggleSnapEnabled() {
    setSnapEnabled(!snapEnabled);
    return snapEnabled;
  }

  function setShowBadges(visible) {
    showBadges = Boolean(visible);
    updateVisualSelectionStates();
    notify();
  }

  function isShowBadges() {
    return showBadges;
  }

  function toggleShowBadges() {
    setShowBadges(!showBadges);
    return showBadges;
  }

  function setShowVipGuide(visible) {
    showVipGuide = Boolean(visible);
    vipGuideGroup.visible = showVipGuide;
    notify();
  }

  function isShowVipGuide() {
    return showVipGuide;
  }

  function toggleShowVipGuide() {
    setShowVipGuide(!showVipGuide);
    return showVipGuide;
  }

  function getSelectionRingVisibility() {
    return selectionVisible;
  }

  function setSelectionVisible(visible) {
    selectionVisible = Boolean(visible);
    updateVisualSelectionStates();
  }

  function renameItem(id, newName) {
    const rec = items.get(id);
    if (!rec || rec.fixed) return false;
    const clean = typeof newName === 'string' ? newName.trim().slice(0, 60) : '';
    if (clean === (rec.customName || '')) return false;
    pushUndoSnapshot();
    rec.customName = clean;
    rec.label = computeDisplayLabel(rec.type, rec.seqNum, clean);
    refreshBadgeForRecord(rec);
    isDirty = true;
    userHasModifiedRoom = true;
    notify();
    return true;
  }

  function renameSelected(newName) {
    const rec = getSelected();
    if (!rec) return false;
    return renameItem(rec.id, newName);
  }

  function setSelectedRotation(deg, opts = {}) {
    const rec = getSelected();
    if (!rec || rec.fixed || rec.locked || globalLocked) return;
    const norm = ((Math.round(deg) % 360) + 360) % 360;
    if (norm === rec.rotDeg && !opts.commit) return;

    if (opts.preview) {
      if (!pendingScrubSnapshot) {
        pendingScrubSnapshot = captureSnapshot();
      }
    } else {
      if (pendingScrubSnapshot) {
        pushUndoSnapshot(pendingScrubSnapshot);
        pendingScrubSnapshot = null;
      } else if (norm !== rec.rotDeg) {
        pushUndoSnapshot();
      }
    }

    rec.rotDeg = norm;
    rec.group.rotation.y = THREE.MathUtils.degToRad(norm);
    // Footprint-aware re-clamp so rotating near a wall stays strictly inside bounds
    const clamped = clampPosition(rec.group.position.x, rec.group.position.z, rec.footprint, norm);
    rec.group.position.x = clamped.x;
    rec.group.position.z = clamped.z;
    isDirty = true;
    userHasModifiedRoom = true;

    if (opts.preview) {
      notifyTransform();
    } else {
      notify();
    }
  }

  function commitTransform() {
    if (pendingScrubSnapshot) {
      pushUndoSnapshot(pendingScrubSnapshot);
      pendingScrubSnapshot = null;
    }
    notify();
  }

  function rotateSelectedBy(deltaDeg) {
    const rec = getSelected();
    if (!rec || rec.fixed || rec.locked || globalLocked) return;
    setSelectedRotation(rec.rotDeg + deltaDeg, { preview: false });
  }

  function moveSelectedTo(x, z, opts = {}) {
    const rec = getSelected();
    if (!rec || rec.fixed || rec.locked || globalLocked) return;

    const nextPos = opts.useSnap
      ? applySmartSnap(x, z, rec)
      : clampPosition(x, z, rec.footprint, rec.rotDeg);

    const changed =
      Math.abs(nextPos.x - rec.group.position.x) > 0.0005 ||
      Math.abs(nextPos.z - rec.group.position.z) > 0.0005;

    if (!opts.preview && !opts.skipHistory && changed) {
      pushUndoSnapshot();
    }

    rec.group.position.x = nextPos.x;
    rec.group.position.z = nextPos.z;

    if (changed) {
      isDirty = true;
      userHasModifiedRoom = true;
    }

    if (opts.preview) {
      notifyTransform();
    } else {
      notify();
    }
  }

  function nudgeSelected(dx, dz) {
    const rec = getSelected();
    if (!rec || rec.fixed || rec.locked || globalLocked) return;
    moveSelectedTo(rec.group.position.x + dx, rec.group.position.z + dz, {
      useSnap: false,
      preview: false,
    });
  }

  function duplicateSelected(opts = {}) {
    const rec = getSelected();
    if (!rec || rec.fixed) return null;
    if (globalLocked && !opts.force) return null;

    return addItem(rec.type, {
      x: rec.group.position.x + 0.35,
      z: rec.group.position.z + 0.35,
      rotDeg: rec.rotDeg,
      customName: rec.customName || '',
      artwork: rec.artwork ? { ...rec.artwork } : null,
      select: true,
    });
  }

  function deleteItem(id, opts = {}) {
    if (globalLocked && !opts.force) return false;
    const rec = items.get(id);
    if (!rec) return false;
    if (rec.locked && !opts.force) return false;

    if (!opts.skipHistory) {
      pushUndoSnapshot();
    }

    rootGroup.remove(rec.group);
    disposeObject3D(rec.group, sharedMats, defaultMockupTextures);
    items.delete(id);
    if (selectedId === id) {
      selectedId = null;
    }
    if (!opts.skipDirty) {
      isDirty = true;
      userHasModifiedRoom = true;
    }
    if (!opts.silent) {
      notify();
    }
    return true;
  }

  function deleteSelected(opts = {}) {
    const rec = getSelected();
    if (!rec) return false;
    if (globalLocked && !opts.force) return false;
    if (rec.locked && !opts.force) return false;
    return deleteItem(rec.id, opts);
  }

  function clearAll(opts = {}) {
    if (globalLocked && !opts.force) return false;
    if (!opts.skipHistory && items.size > 0) {
      pushUndoSnapshot();
    }
    for (const rec of items.values()) {
      rootGroup.remove(rec.group);
      disposeObject3D(rec.group, sharedMats, defaultMockupTextures);
    }
    items.clear();
    selectedId = null;
    if (!opts.keepActiveVersion) {
      activeVersionId = null;
      activeVersionName = null;
      activeCameraBookmarks = [];
    }
    if (!opts.keepDirty) {
      isDirty = true;
      userHasModifiedRoom = true;
    }
    if (!opts.silent) {
      notify();
    }
    return true;
  }

  function serializeItems() {
    return Array.from(items.values()).map((rec) => {
      const obj = {
        type: rec.type,
        seqNum: rec.seqNum,
        x: Number(rec.group.position.x.toFixed(3)),
        z: Number(rec.group.position.z.toFixed(3)),
        rotDeg: rec.rotDeg,
        locked: Boolean(rec.locked),
      };
      if (rec.customName) {
        obj.customName = rec.customName;
      }
      if (rec.artwork && rec.artwork.dataUrl) {
        obj.artwork = {
          name: rec.artwork.name,
          origW: rec.artwork.origW,
          origH: rec.artwork.origH,
          dataUrl: rec.artwork.dataUrl,
          ...(rec.artwork.isDraftCrop ? { isDraftCrop: true } : {}),
        };
      }
      return obj;
    });
  }

  async function loadLayout(layoutArr, legacyArtworksMap = null, opts = {}) {
    const token = ++loadLayoutToken;
    const preSnapshot = !opts.skipHistory ? captureSnapshot() : null;

    clearAll({
      force: true,
      skipHistory: true,
      keepActiveVersion: Boolean(opts.keepActiveVersion),
      keepDirty: true,
      silent: true,
    });

    if (preSnapshot) {
      pushUndoSnapshot(preSnapshot);
    }

    const legacyMap = legacyArtworksMap && typeof legacyArtworksMap === 'object' ? legacyArtworksMap : {};
    const pendingArtLoads = [];

    for (const entry of layoutArr || []) {
      const rec = addItem(entry.type, {
        seqNum: entry.seqNum,
        x: entry.x,
        z: entry.z,
        rotDeg: entry.rotDeg,
        customName: entry.customName || '',
        locked: Boolean(entry.locked),
        select: false,
        force: true,
        skipHistory: true,
        skipDirty: true,
        silent: true,
      });
      if (!rec) continue;

      const art = entry.artwork || legacyMap[entry.type] || null;
      if (art && art.dataUrl) {
        // Set artwork metadata synchronously BEFORE async image decode so rapid Undo/Redo snapshots never drop artworks
        rec.artwork = {
          name: art.name || 'ภาพที่บันทึกไว้',
          origW: art.origW || 0,
          origH: art.origH || 0,
          dataUrl: art.dataUrl,
          isDraftCrop: Boolean(art.isDraftCrop),
        };
        pendingArtLoads.push(applySavedArtworkToRecord(rec, art, token));
      }
    }

    if (opts.activeVersion) {
      activeVersionId = opts.activeVersion.id || null;
      activeVersionName = opts.activeVersion.name || null;
      activeCameraBookmarks = Array.isArray(opts.activeVersion.cameraBookmarks)
        ? opts.activeVersion.cameraBookmarks.map((b) => ({ ...b }))
        : [];
    }

    if (!opts.keepDirty) {
      isDirty = Boolean(opts.markDirty);
    }

    // Restore selection & notify synchronously so rapid Undo/Redo never sees stale null selection
    if (opts.selectKey) {
      const foundSel = Array.from(items.values()).find(
        (r) => `${r.type}::${r.seqNum}` === opts.selectKey
      );
      selectedId = foundSel ? foundSel.id : null;
    } else {
      selectedId = null;
    }
    updateVisualSelectionStates();
    if (!opts.silentNotify) {
      notify();
    }

    if (pendingArtLoads.length > 0) {
      await Promise.all(pendingArtLoads);
      // Async race guard: only finalize if this loadLayout call is still the latest
      if (token !== loadLayoutToken) return false;
      if (!opts.silentNotify) {
        notify();
      }
    }

    return token === loadLayoutToken;
  }

  function applyRecommendedPreset() {
    userHasModifiedRoom = true;
    return loadLayout(RECOMMENDED_PRESET, null, {
      force: true,
      markDirty: true,
    });
  }

  // =========================================================================
  // VERSION SNAPSHOT, PIN DEFAULT, AUTO-LOAD & CROSS-DEVICE CLOUD SYNC
  // =========================================================================

  let cachedVersions = readLocalVersions();
  let cachedLogs = readLocalLogs();
  let syncStatus = { state: 'syncing', message: 'กำลังซิงค์ Log กลาง...' };

  function readLocalVersions() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeLocalVersions(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 25)));
    } catch {
      // ignore quota errors
    }
  }

  function readLocalLogs() {
    try {
      const raw = localStorage.getItem(LOGS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeLocalLogs(list) {
    try {
      localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(list.slice(0, 80)));
    } catch {
      // ignore
    }
  }

  function readLocalPinnedVersionId() {
    try {
      const val = localStorage.getItem(PINNED_STORAGE_KEY);
      return val && val.trim() ? val.trim() : null;
    } catch {
      return null;
    }
  }

  function writeLocalPinnedVersionId(id) {
    try {
      if (id) {
        localStorage.setItem(PINNED_STORAGE_KEY, String(id));
      } else {
        localStorage.removeItem(PINNED_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }

  function getSavedVersions() {
    return cachedVersions;
  }

  async function autoLoadInitialLayout() {
    if (didAutoLoadInitial || userHasModifiedRoom || items.size > 0) {
      return { loaded: false };
    }

    let urlLayoutId = null;
    try {
      const params = new URLSearchParams(window.location.search);
      urlLayoutId = params.get('layout') || null;
    } catch {
      urlLayoutId = null;
    }

    const targetId = urlLayoutId || pinnedVersionId;
    if (!targetId) {
      return { loaded: false };
    }

    if (targetId === '__preset_recommended__') {
      didAutoLoadInitial = true;
      await loadLayout(RECOMMENDED_PRESET, null, {
        force: true,
        skipHistory: true,
        markDirty: false,
      });
      return {
        loaded: true,
        versionId: targetId,
        versionName: 'ชุดจัดนิทรรศการแนะนำ (5 ชิ้น)',
        source: urlLayoutId ? 'url' : 'pinned',
      };
    }

    const found = cachedVersions.find((v) => v.id === targetId);
    if (!found) {
      return { loaded: false };
    }

    didAutoLoadInitial = true;
    await loadLayout(found.items, found.artworks || null, {
      force: true,
      skipHistory: true,
      activeVersion: found,
      markDirty: false,
    });
    return {
      loaded: true,
      versionId: found.id,
      versionName: found.name,
      source: urlLayoutId ? 'url' : 'pinned',
    };
  }

  async function uploadVersionRecordToCloud(ver) {
    if (!ver || typeof ver !== 'object') return { ok: false, error: 'ไม่พบข้อมูลรูปแบบ' };
    const payloadBody = {
      id: ver.id,
      name: ver.name,
      createdAt: ver.createdAt || new Date().toISOString(),
      device: ver.device || detectDeviceLabel(),
      items: Array.isArray(ver.items) ? ver.items : [],
      artworks: ver.artworks && typeof ver.artworks === 'object' ? ver.artworks : {},
    };
    if (Array.isArray(ver.cameraBookmarks)) {
      payloadBody.cameraBookmarks = ver.cameraBookmarks.slice(0, 6);
    }

    const res = await fetch('/api/logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'save_version',
        device: payloadBody.device,
        version: payloadBody,
      }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, status: res.status, error: data?.error || `HTTP ${res.status}` };
    }
    return { ok: true, payload: data };
  }

  async function uploadLocalVersionToCloud(versionId) {
    const target = cachedVersions.find((v) => v && v.id === versionId);
    if (!target) return { ok: false, error: 'ไม่พบรูปแบบที่ต้องการซิงค์' };

    syncStatus = { state: 'syncing', message: `กำลังอัปโหลด "${target.name}" ขึ้น Cloud...` };
    notify();

    try {
      const result = await uploadVersionRecordToCloud(target);
      if (result.ok && result.payload) {
        const payload = result.payload;
        if (Array.isArray(payload.versions)) {
          const cloudVersions = payload.versions.map((v) => ({ ...v, synced: true }));
          const cloudIds = new Set(cloudVersions.map((v) => v.id));
          const otherUnsynced = cachedVersions.filter(
            (v) => v && v.synced === false && v.id !== versionId && !cloudIds.has(v.id)
          );
          cachedVersions = [...otherUnsynced, ...cloudVersions].slice(0, 25);
          writeLocalVersions(cachedVersions);
        } else {
          cachedVersions = cachedVersions.map((v) =>
            v.id === versionId ? { ...v, synced: true } : v
          );
          writeLocalVersions(cachedVersions);
        }
        if (Array.isArray(payload.logs)) {
          cachedLogs = payload.logs;
          writeLocalLogs(cachedLogs);
        }
        if (payload.pinnedVersionId !== undefined) {
          pinnedVersionId = payload.pinnedVersionId || null;
          writeLocalPinnedVersionId(pinnedVersionId);
        }
        syncStatus = {
          state: 'online',
          message:
            payload.mode === 'local'
              ? 'ซิงค์ไฟล์ Log สำเร็จ (Local)'
              : 'ซิงค์ขึ้น Cloud แล้ว (เปิดดูได้ทุกเครื่อง)',
        };
        notify();
        return { ok: true };
      }

      syncStatus = {
        state: 'local',
        message: `ยังอัปโหลดขึ้น Cloud ไม่ได้ (${result.error || 'Cloud ไม่พร้อม'})`,
      };
      notify();
      return { ok: false, error: result.error };
    } catch {
      syncStatus = { state: 'local', message: 'ไม่สามารถเชื่อมต่อ Cloud ได้ (โหมดออฟไลน์)' };
      notify();
      return { ok: false, error: 'เชื่อมต่อ Cloud ไม่สำเร็จ' };
    }
  }

  async function syncFromCloud() {
    const token = ++syncCloudToken;
    syncStatus = { state: 'syncing', message: 'กำลังดึง Log ล่าสุดจากทุกเครื่อง...' };
    notify();

    try {
      const res = await fetch('/api/logs', { cache: 'no-store' });
      const payload = await parseJsonSafe(res);
      if (token !== syncCloudToken) return false;
      if (!res.ok || !payload?.ok) {
        throw new Error(payload?.error || `HTTP ${res.status}`);
      }

      let unsyncedLocal = [];
      if (Array.isArray(payload.versions)) {
        const cloudVersions = payload.versions.map((v) => ({ ...v, synced: true }));
        const cloudIds = new Set(cloudVersions.map((v) => v.id));
        unsyncedLocal = readLocalVersions().filter(
          (v) => v && v.synced === false && !cloudIds.has(v.id)
        );
        cachedVersions = [...unsyncedLocal, ...cloudVersions].slice(0, 25);
        writeLocalVersions(cachedVersions);
      }

      if (Array.isArray(payload.logs)) {
        cachedLogs = payload.logs;
        writeLocalLogs(cachedLogs);
      }

      if (payload.pinnedVersionId !== undefined) {
        pinnedVersionId = payload.pinnedVersionId || null;
        writeLocalPinnedVersionId(pinnedVersionId);
      }

      // Auto-upload any locally saved (unsynced) versions once Cloud is writable again
      let autoUploadedCount = 0;
      if (payload.writable && unsyncedLocal.length > 0) {
        syncStatus = {
          state: 'syncing',
          message: `กำลังอัปโหลดรูปแบบในเครื่องขึ้น Cloud (${unsyncedLocal.length} รายการ)...`,
        };
        notify();

        let latestPayload = payload;
        for (const localVer of [...unsyncedLocal].reverse()) {
          if (token !== syncCloudToken) return false;
          try {
            const up = await uploadVersionRecordToCloud(localVer);
            if (up.ok && up.payload) {
              autoUploadedCount++;
              latestPayload = up.payload;
            }
          } catch {
            // Leave failed local item unsynced so user can retry manually
          }
        }

        if (token !== syncCloudToken) return false;
        if (autoUploadedCount > 0 && Array.isArray(latestPayload.versions)) {
          const cloudVersions = latestPayload.versions.map((v) => ({ ...v, synced: true }));
          const cloudIds = new Set(cloudVersions.map((v) => v.id));
          const remainingUnsynced = cachedVersions.filter(
            (v) => v && v.synced === false && !cloudIds.has(v.id)
          );
          cachedVersions = [...remainingUnsynced, ...cloudVersions].slice(0, 25);
          writeLocalVersions(cachedVersions);
          if (Array.isArray(latestPayload.logs)) {
            cachedLogs = latestPayload.logs;
            writeLocalLogs(cachedLogs);
          }
        }
      }

      syncStatus = payload.writable
        ? {
            state: 'online',
            message:
              autoUploadedCount > 0
                ? `ซิงค์ Cloud สำเร็จ (อัปโหลดจากเครื่องนี้ ${autoUploadedCount} รูปแบบ)`
                : payload.mode === 'local'
                  ? 'ซิงค์ไฟล์ Log สำเร็จ (Local)'
                  : 'ซิงค์ Cloud Log พร้อมดูได้ทุกเครื่อง',
          }
        : {
            state: 'readonly',
            message: 'อ่าน Cloud Log ได้ (โหมดอ่านอย่างเดียว — Cloud ยังไม่พร้อมเขียน)',
          };

      notify();
      await autoLoadInitialLayout();
      return true;
    } catch {
      if (token !== syncCloudToken) return false;
      syncStatus = { state: 'local', message: 'โหมดบันทึกในเครื่องนี้ (LocalStorage)' };
      notify();
      await autoLoadInitialLayout();
      return false;
    }
  }

  async function appendLocalAndCloudLog(action, summary) {
    const entry = {
      id: generateId('log'),
      timestamp: new Date().toISOString(),
      action,
      device: detectDeviceLabel(),
      summary,
    };
    cachedLogs = [entry, ...cachedLogs].slice(0, 80);
    writeLocalLogs(cachedLogs);
    notify();

    try {
      const res = await fetch('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'log_event',
          action,
          device: entry.device,
          summary,
        }),
      });
      if (res.ok) {
        const data = await parseJsonSafe(res);
        if (data?.ok && Array.isArray(data.logs)) {
          cachedLogs = data.logs;
          writeLocalLogs(cachedLogs);
          notify();
        }
      }
    } catch {
      // keep local log cleanly
    }
  }

  async function saveVersion(nameInput = '', opts = {}) {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    const count = items.size;
    const device = detectDeviceLabel();

    const overwriteId = typeof opts.overwriteId === 'string' && opts.overwriteId.trim() ? opts.overwriteId.trim() : null;
    const existingTarget = overwriteId ? cachedVersions.find((v) => v.id === overwriteId) : null;
    const finalName =
      String(nameInput || '').trim() ||
      existingTarget?.name ||
      `เวอร์ชัน ${cachedVersions.length + 1} (${count} ชิ้น · ${timeStr})`;

    const versionPayload = {
      id: overwriteId || generateId('ver'),
      name: finalName.slice(0, 80),
      createdAt: now.toISOString(),
      device,
      items: serializeItems(),
      artworks: {},
    };

    if (Array.isArray(opts.cameraBookmarks)) {
      const bookmarks = opts.cameraBookmarks.slice(0, 6);
      activeCameraBookmarks = bookmarks.map((b) => ({ ...b }));
      versionPayload.cameraBookmarks = bookmarks;
    } else if (activeCameraBookmarks.length > 0) {
      versionPayload.cameraBookmarks = activeCameraBookmarks.slice(0, 6);
    }

    const version = { ...versionPayload, synced: false };

    cachedVersions = [version, ...cachedVersions.filter((v) => v.id !== version.id)].slice(0, 25);
    writeLocalVersions(cachedVersions);

    activeVersionId = version.id;
    activeVersionName = version.name;
    isDirty = false;

    cachedLogs = [
      {
        id: generateId('log'),
        timestamp: now.toISOString(),
        action: 'save_version',
        device,
        summary: `${overwriteId ? 'อัปเดต' : 'บันทึก'} "${version.name}" (${count} ชิ้น)`,
      },
      ...cachedLogs,
    ].slice(0, 80);
    writeLocalLogs(cachedLogs);
    syncStatus = { state: 'syncing', message: 'กำลังบันทึก Log ข้ามเครื่อง...' };
    notify();

    try {
      const res = await fetch('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'save_version',
          device,
          version: versionPayload,
        }),
      });
      const payload = await parseJsonSafe(res);
      if (res.ok && payload?.ok) {
        version.synced = true;
        if (Array.isArray(payload.versions)) {
          const cloudVersions = payload.versions.map((v) => ({ ...v, synced: true }));
          const cloudIds = new Set(cloudVersions.map((v) => v.id));
          const otherUnsynced = cachedVersions.filter(
            (v) => v && v.synced === false && v.id !== version.id && !cloudIds.has(v.id)
          );
          cachedVersions = [...otherUnsynced, ...cloudVersions].slice(0, 25);
          writeLocalVersions(cachedVersions);
        } else {
          cachedVersions = cachedVersions.map((v) =>
            v.id === version.id ? { ...v, synced: true } : v
          );
          writeLocalVersions(cachedVersions);
        }
        if (Array.isArray(payload.logs)) {
          cachedLogs = payload.logs;
          writeLocalLogs(cachedLogs);
        }
        if (payload.pinnedVersionId !== undefined) {
          pinnedVersionId = payload.pinnedVersionId || null;
          writeLocalPinnedVersionId(pinnedVersionId);
        }
        syncStatus = {
          state: 'online',
          message:
            payload.mode === 'local'
              ? 'บันทึกไฟล์ Log สำเร็จ (Local)'
              : 'บันทึกขึ้น Cloud Log แล้ว (เปิดดูได้ทุกเครื่อง)',
        };
      } else if (res.status === 413) {
        syncStatus = {
          state: 'local',
          message: 'บันทึกในเครื่องนี้แล้ว (ขนาดภาพรวมใหญ่เกินขีดจำกัด Cloud 413)',
        };
      } else if (res.status === 409) {
        syncStatus = {
          state: 'local',
          message: 'บันทึกในเครื่องนี้แล้ว (ข้อมูลบน Cloud ชนกัน กรุณากดรีเฟรชแล้วลองใหม่)',
        };
      } else if (res.status === 400) {
        syncStatus = {
          state: 'local',
          message: 'บันทึกในเครื่องนี้แล้ว (รูปแบบข้อมูลหรือไฟล์ภาพไม่รองรับ)',
        };
      } else if (res.status >= 500 && res.status !== 503) {
        syncStatus = {
          state: 'local',
          message: 'บันทึกในเครื่องนี้แล้ว (เซิร์ฟเวอร์ Cloud ขัดข้องชั่วคราว)',
        };
      } else {
        syncStatus = { state: 'local', message: 'บันทึกในเครื่องนี้แล้ว (Cloud ยังไม่พร้อมเขียน)' };
      }
    } catch {
      syncStatus = { state: 'local', message: 'บันทึกในเครื่องนี้แล้ว (โหมดออฟไลน์)' };
    }
    notify();
    return version;
  }

  async function pinVersion(versionId, opts = {}) {
    const nextIdVal =
      opts.toggle && versionId && pinnedVersionId === versionId ? null : versionId || null;
    pinnedVersionId = nextIdVal;
    writeLocalPinnedVersionId(pinnedVersionId);
    notify();

    try {
      const res = await fetch('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'pin_version',
          versionId: pinnedVersionId,
          device: detectDeviceLabel(),
        }),
      });
      if (res.ok) {
        const payload = await parseJsonSafe(res);
        if (payload?.ok) {
          if (payload.pinnedVersionId !== undefined) {
            pinnedVersionId = payload.pinnedVersionId || null;
            writeLocalPinnedVersionId(pinnedVersionId);
          }
          if (Array.isArray(payload.logs)) {
            cachedLogs = payload.logs;
            writeLocalLogs(cachedLogs);
          }
          notify();
        }
      }
    } catch {
      // local pin already applied
    }
    return pinnedVersionId;
  }

  async function restoreVersionById(versionId, opts = {}) {
    if (versionId === '__v1_original__') {
      clearAll({ force: true, skipHistory: opts.skipHistory, keepDirty: true });
      activeVersionId = null;
      activeVersionName = null;
      activeCameraBookmarks = [];
      isDirty = false;
      notify();
      if (!opts.silentLog) {
        appendLocalAndCloudLog('restore', 'กู้คืนเป็น v1 — ห้องเปล่าดั้งเดิม');
      }
      return true;
    }
    if (versionId === '__preset_recommended__') {
      await loadLayout(RECOMMENDED_PRESET, null, {
        force: true,
        skipHistory: opts.skipHistory,
        markDirty: true,
      });
      activeVersionId = null;
      activeVersionName = null;
      activeCameraBookmarks = [];
      notify();
      if (!opts.silentLog) {
        appendLocalAndCloudLog('preset', 'วางชุดจัดนิทรรศการแนะนำ (5 ชิ้น)');
      }
      return true;
    }
    const found = cachedVersions.find((v) => v.id === versionId);
    if (!found) return false;
    await loadLayout(found.items, found.artworks || null, {
      force: true,
      skipHistory: opts.skipHistory,
      activeVersion: found,
      markDirty: false,
    });
    if (!opts.silentLog) {
      appendLocalAndCloudLog('restore', `กู้คืนเวอร์ชัน "${found.name}"`);
    }
    return true;
  }

  async function deleteSavedVersion(versionId) {
    cachedVersions = cachedVersions.filter((v) => v.id !== versionId);
    writeLocalVersions(cachedVersions);
    if (activeVersionId === versionId) {
      activeVersionId = null;
      activeVersionName = null;
    }
    if (pinnedVersionId === versionId) {
      pinnedVersionId = null;
      writeLocalPinnedVersionId(null);
    }
    notify();

    try {
      const device = encodeURIComponent(detectDeviceLabel());
      const res = await fetch(`/api/logs?id=${encodeURIComponent(versionId)}&device=${device}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const payload = await parseJsonSafe(res);
        if (payload?.ok) {
          if (Array.isArray(payload.versions)) {
            const cloudVersions = payload.versions.map((v) => ({ ...v, synced: true }));
            const cloudIds = new Set(cloudVersions.map((v) => v.id));
            const unsyncedLocal = cachedVersions.filter(
              (v) => v && v.synced === false && v.id !== versionId && !cloudIds.has(v.id)
            );
            cachedVersions = [...unsyncedLocal, ...cloudVersions].slice(0, 25);
            writeLocalVersions(cachedVersions);
          }
          if (Array.isArray(payload.logs)) {
            cachedLogs = payload.logs;
            writeLocalLogs(cachedLogs);
          }
          if (payload.pinnedVersionId !== undefined) {
            pinnedVersionId = payload.pinnedVersionId || null;
            writeLocalPinnedVersionId(pinnedVersionId);
          }
          notify();
        }
      }
    } catch {
      // local deletion already applied
    }
  }

  function exportLogsJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      room: 'อาคารทันตพัฒนรักษ์ 3D Plan (897×540×300 cm)',
      pinnedVersionId,
      currentLayout: serializeItems(),
      versions: cachedVersions,
      logs: cachedLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `3dplan-layout-logs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Trigger initial cross-device cloud sync on startup (which also triggers autoLoadInitialLayout)
  syncFromCloud();

  // =========================================================================
  // DIRECT 3D FLOOR DRAG & SMARTER TAP-TO-INSPECT (Desktop + Mobile Multi-Touch)
  // =========================================================================

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  const dragOffset = new THREE.Vector3();

  let isDragging = false;
  let didMoveDuringDrag = false;
  let dragStartSnapshot = null;
  let pointerDownPos = { x: 0, y: 0 };
  let activePointerId = null;
  const activePointers = new Set();

  function updatePointer(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  function hitTestExhibition(e) {
    if (items.size === 0) return null;
    updatePointer(e);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(rootGroup.children, true);
    for (const h of hits) {
      const id = h.object.userData?.exhibitionId;
      if (id && items.has(id)) {
        return { id, point: h.point };
      }
    }
    return null;
  }

  function cancelActiveDrag() {
    if (isDragging) {
      if (didMoveDuringDrag && dragStartSnapshot) {
        pushUndoSnapshot(dragStartSnapshot);
        notify();
      }
      isDragging = false;
    }
    didMoveDuringDrag = false;
    dragStartSnapshot = null;
    activePointerId = null;
    controls.enabled = true;
    domEl.style.cursor = '';
  }

  const domEl = renderer.domElement;

  domEl.addEventListener(
    'pointerdown',
    (e) => {
      activePointers.add(e.pointerId);

      // Multi-touch pinch-zoom: always cancel drag & reset pointer/cursor cleanly so OrbitControls takes over!
      if (!e.isPrimary || activePointers.size > 1) {
        cancelActiveDrag();
        return;
      }

      if (e.button !== 0 && e.pointerType === 'mouse') return;

      pointerDownPos = { x: e.clientX, y: e.clientY };

      // While globally locked: leave OrbitControls 100% enabled; tap-to-inspect happens on pointerup!
      if (globalLocked) return;

      const hit = hitTestExhibition(e);
      if (hit) {
        const rec = items.get(hit.id);
        // Individually locked item: let camera orbit freely; tap-to-inspect happens on pointerup
        if (!rec || rec.locked || rec.fixed) return;

        selectItem(hit.id);
        if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
          dragOffset.set(
            rec.group.position.x - hitPoint.x,
            0,
            rec.group.position.z - hitPoint.z
          );
          dragStartSnapshot = captureSnapshot();
          didMoveDuringDrag = false;
          isDragging = true;
          activePointerId = e.pointerId;
          controls.enabled = false;
          domEl.style.cursor = 'move';
        }
      }
    },
    { capture: true, passive: true }
  );

  domEl.addEventListener(
    'pointermove',
    (e) => {
      if (!isDragging || e.pointerId !== activePointerId) return;
      if (activePointers.size > 1) {
        cancelActiveDrag();
        return;
      }
      const rec = getSelected();
      if (!rec) return;

      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
        const prevX = rec.group.position.x;
        const prevZ = rec.group.position.z;
        moveSelectedTo(hitPoint.x + dragOffset.x, hitPoint.z + dragOffset.z, {
          useSnap: true,
          preview: true,
          skipHistory: true,
        });
        if (
          Math.abs(rec.group.position.x - prevX) > 0.0005 ||
          Math.abs(rec.group.position.z - prevZ) > 0.0005
        ) {
          didMoveDuringDrag = true;
        }
      }
    },
    { passive: true }
  );

  function endDrag(e) {
    activePointers.delete(e.pointerId);

    if (isDragging && (e.pointerId === activePointerId || activePointerId === null)) {
      const moved = didMoveDuringDrag;
      const startSnap = dragStartSnapshot;
      isDragging = false;
      didMoveDuringDrag = false;
      dragStartSnapshot = null;
      activePointerId = null;
      controls.enabled = true;
      domEl.style.cursor = '';

      if (moved && startSnap) {
        pushUndoSnapshot(startSnap);
      }
      // Fire full onChange once on pointerup so UI catches up cleanly without 60x/sec thrashing
      notify();
      return;
    }

    // Only treat single-finger / left-button short taps (< 6px movement) as tap-to-inspect or deselect
    if (!e.isPrimary || activePointers.size > 0) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const dx = e.clientX - pointerDownPos.x;
    const dy = e.clientY - pointerDownPos.y;
    if (Math.hypot(dx, dy) < 6) {
      const hit = hitTestExhibition(e);
      if (hit) {
        // Smarter tap-to-inspect: works cleanly even when globalLocked === true or item.locked === true!
        if (selectedId !== hit.id) {
          selectItem(hit.id);
        }
      } else if (selectedId) {
        selectItem(null);
      }
    }
  }

  domEl.addEventListener('pointerup', endDrag, { passive: true });
  domEl.addEventListener('pointercancel', endDrag, { passive: true });

  // =========================================================================
  // SUMMARY SNAPSHOT FOR UI
  // =========================================================================

  function getSummary() {
    const sel = getSelected();
    const hasCarpet = Array.from(items.values()).some((r) => r.type === 'carpet_red');
    const warningData = computeWarnings();

    const artworkItems = Array.from(items.values())
      .filter((r) => Boolean(r.artworkMat))
      .map((r) => ({
        id: r.id,
        type: r.type,
        seqNum: r.seqNum,
        label: r.label,
        customName: r.customName || '',
        artwork: r.artwork
          ? {
              name: r.artwork.name,
              origW: r.artwork.origW,
              origH: r.artwork.origH,
              dataUrl: r.artwork.dataUrl,
              isDraftCrop: Boolean(r.artwork.isDraftCrop),
            }
          : null,
      }));

    return {
      globalLocked,
      hasCarpet,
      snapEnabled,
      showBadges,
      showVipGuide,
      selectionVisible,
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
      undoCount: undoStack.length,
      redoCount: redoStack.length,
      activeVersionId,
      activeVersionName,
      pinnedVersionId,
      activeCameraBookmarks,
      isDirty,
      syncStatus,
      warnings: warningData.roomWarnings,
      artworkItems,
      items: Array.from(items.values()).map((r) => ({
        id: r.id,
        type: r.type,
        seqNum: r.seqNum,
        label: r.label,
        customName: r.customName || '',
        x: r.group.position.x,
        z: r.group.position.z,
        rotDeg: r.rotDeg,
        locked: r.locked,
        fixed: r.fixed,
        hasCustomArtwork: Boolean(r.artwork),
        artworkName: r.artwork?.name || null,
        isDraftCrop: Boolean(r.artwork?.isDraftCrop),
        distances: computeWallDistances(r),
        warnings: warningData.itemWarnings.get(r.id) || [],
      })),
      selected: buildSelectedSummary(sel, warningData),
      versions: getSavedVersions(),
      logs: cachedLogs,
    };
  }

  return {
    addItem,
    selectItem,
    getSelected,
    setGlobalLocked,
    isGlobalLocked,
    toggleGlobalLocked,
    toggleSelectedLocked,
    setSnapEnabled,
    isSnapEnabled,
    toggleSnapEnabled,
    setShowBadges,
    isShowBadges,
    toggleShowBadges,
    setShowVipGuide,
    isShowVipGuide,
    toggleShowVipGuide,
    getSelectionRingVisibility,
    setSelectionVisible,
    renameItem,
    renameSelected,
    setSelectedRotation,
    commitTransform,
    rotateSelectedBy,
    moveSelectedTo,
    nudgeSelected,
    duplicateSelected,
    deleteItem,
    deleteSelected,
    clearAll,
    undo,
    redo,
    applyRecommendedPreset,
    uploadCustomArtworkForItem,
    batchUploadRollups,
    resetItemArtworkToMockup,
    syncFromCloud,
    uploadLocalVersionToCloud,
    autoLoadInitialLayout,
    exportLogsJson,
    saveVersion,
    pinVersion,
    restoreVersionById,
    deleteSavedVersion,
    getSummary,
  };
}

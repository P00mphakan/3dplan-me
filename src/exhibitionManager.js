import * as THREE from 'three';

const ASSET_URLS = {
  building: './assets/building.jpg',
  product: './assets/novem_product.jpg',
  logo: './assets/novem_logo.png',
  fea: './assets/implant_fea.jpg',
  histology: './assets/histology.jpg',
  certs: './assets/certificates.jpg',
};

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

function drawCover(ctx, img, x, y, w, h, radius = 0) {
  if (!img) return;
  ctx.save();
  if (radius > 0) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.clip();
  }
  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = w / Math.max(1, h);
  let sx = 0, sy = 0, sw = img.width, sh = img.height;
  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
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
  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = bw / Math.max(1, bh);
  let dw = bw, dh = bh;
  if (imgRatio > boxRatio) {
    dh = bw / imgRatio;
  } else {
    dw = bh * imgRatio;
  }
  const dx = bx + (bw - dw) / 2;
  const dy = by + (bh - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 10) {
  const words = text.split(' ');
  let line = '';
  let curY = y;
  let count = 0;

  for (let n = 0; n < words.length; n++) {
    const testLine = line ? `${line} ${words[n]}` : words[n];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = words[n];
      curY += lineHeight;
      count++;
      if (count >= maxLines - 1) break;
    } else {
      line = testLine;
    }
  }
  if (line && count < maxLines) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

// =========================================================================
// TEXTURE GENERATORS (Royal Purple & Warm Cream Exhibition Design)
// =========================================================================

function createPurpleClothTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Rich royal CMU purple fabric base
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#62318c');
  grad.addColorStop(0.55, '#55287c');
  grad.addColorStop(1, '#431d64');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle vertical soft drape folds / pleats
  for (let i = 0; i < 16; i++) {
    const px = (i / 16) * 512;
    const fGrad = ctx.createLinearGradient(px, 0, px + 32, 0);
    fGrad.addColorStop(0, 'rgba(0,0,0,0.14)');
    fGrad.addColorStop(0.45, 'rgba(255,255,255,0.06)');
    fGrad.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = fGrad;
    ctx.fillRect(px, 0, 32, 512);
  }

  // Subtle woven fabric grain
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

  // Rich royal ceremonial crimson carpet base (matching reference photo)
  ctx.fillStyle = '#c81c1c';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle plush needle-punch / velvet felt grain
  for (let y = 0; y < 512; y += 2) {
    const shade = (y % 4 === 0) ? 'rgba(255, 255, 255, 0.035)' : 'rgba(0, 0, 0, 0.045)';
    ctx.fillStyle = shade;
    ctx.fillRect(0, y, 512, 1);
  }
  for (let x = 0; x < 512; x += 3) {
    const shade = (x % 6 === 0) ? 'rgba(255, 190, 190, 0.025)' : 'rgba(80, 0, 0, 0.035)';
    ctx.fillStyle = shade;
    ctx.fillRect(x, 0, 1, 512);
  }

  // Soft broad nap variation so floor looks natural and tactile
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
  // 80 x 200 cm -> 800 x 2000 px (2:5 ratio)
  const W = 800;
  const H = 2000;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Warm cream background with royal purple header & footer
  ctx.fillStyle = '#fdf8f2';
  ctx.fillRect(0, 0, W, H);

  // Header gradient
  const hdrGrad = ctx.createLinearGradient(0, 0, W, 380);
  hdrGrad.addColorStop(0, '#3b155e');
  hdrGrad.addColorStop(1, '#683096');
  ctx.fillStyle = hdrGrad;
  ctx.fillRect(0, 0, W, 370);

  // Gold accent bar
  ctx.fillStyle = '#d4a64a';
  ctx.fillRect(0, 370, W, 14);

  // Header text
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

  // Hero Building Photo
  drawCover(ctx, imgs.building, 44, 420, W - 88, 470, 24);
  ctx.strokeStyle = '#d4a64a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(44, 420, W - 88, 470, 24);
  ctx.stroke();

  // Key Highlights Cards (Concise Summary)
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

    // Purple side bar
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

  // Footer with NOVEM SERENE official logo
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
  // 80 x 200 cm -> 800 x 2000 px
  const W = 800;
  const H = 2000;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Deep royal tech gradient background
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#160d33');
  bgGrad.addColorStop(0.5, '#2b1557');
  bgGrad.addColorStop(1, '#120b29');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Cream top brand banner with NOVEM SERENE logo
  ctx.fillStyle = '#fef1e2';
  ctx.fillRect(0, 0, W, 290);
  if (imgs.logo) {
    drawContain(ctx, imgs.logo, 95, 22, W - 190, 200, 0);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5b467a';
  ctx.font = '600 25px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('THAI DENTAL IMPLANT INNOVATION · อาคารทันตพัฒนรักษ์', W / 2, 260);

  // Accent cyan-purple divider
  const lineGrad = ctx.createLinearGradient(0, 0, W, 0);
  lineGrad.addColorStop(0, '#38bdf8');
  lineGrad.addColorStop(0.5, '#a855f7');
  lineGrad.addColorStop(1, '#d4a64a');
  ctx.fillStyle = lineGrad;
  ctx.fillRect(0, 290, W, 10);

  // Hero Product Kit Photo
  drawCover(ctx, imgs.product, 42, 340, W - 84, 490, 26);
  ctx.strokeStyle = 'rgba(196, 181, 253, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(42, 340, W - 84, 490, 26);
  ctx.stroke();

  // Headline
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('รากฟันเทียมไทย มาตรฐานสากล', W / 2, 902);
  ctx.fillStyle = '#c4b5fd';
  ctx.font = '500 26px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('วิจัยและผลิต ณ อาคารทันตพัฒนรักษ์ มหาวิทยาลัยเชียงใหม่', W / 2, 950);

  // 3 Concise Feature Boxes
  const items = [
    { title: 'เทคโนโลยีการผลิตความแม่นยำสูง', desc: 'ออกแบบวิศวกรรมชีวกลศาสตร์ พร้อมทดสอบ FEA และเนื้อเยื่อระดับเซลล์' },
    { title: 'รับรองมาตรฐานระดับสากล', desc: 'ISO 13485:2016 (BSI) และขึ้นทะเบียนเครื่องมือแพทย์ อย. ไทย' },
    { title: 'วิจัยวัสดุทดแทนกระดูก & ฝึกอบรม', desc: 'พัฒนาความรู้และทักษะทางทันตกรรมรากเทียมแก่ทันตแพทย์ทั่วประเทศ' },
  ];

  let y = 1000;
  ctx.textAlign = 'left';
  for (const it of items) {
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

  // Certificates showcase panel at bottom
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
  // 650 x 240 cm long vinyl board -> 2600 x 960 px
  const W = 2600;
  const H = 960;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Clean architectural exhibition backdrop (warm cream + royal purple header ribbon)
  ctx.fillStyle = '#fcf8f3';
  ctx.fillRect(0, 0, W, H);

  // Top Royal Purple Banner Ribbon
  const topGrad = ctx.createLinearGradient(0, 0, W, 0);
  topGrad.addColorStop(0, '#3b155e');
  topGrad.addColorStop(0.5, '#5b2886');
  topGrad.addColorStop(1, '#24144c');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, 165);

  // Gold horizontal pinstripe
  ctx.fillStyle = '#d4a64a';
  ctx.fillRect(0, 165, W, 9);

  // Top Title across the 660 cm mural
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 54px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('อาคารทันตพัฒนรักษ์  |  อาคารผลิตรากฟันเทียมแห่งประเทศไทย', 58, 78);
  ctx.fillStyle = '#e9d5ff';
  ctx.font = '500 28px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('ศูนย์ความเป็นเลิศทางทันตกรรมรากเทียม คณะทันตแพทยศาสตร์ มหาวิทยาลัยเชียงใหม่  ·  นวัตกรรมรากฟันเทียมไทย NOVEM SERENE', 58, 130);

  // Top-right NOVEM SERENE Logo pill
  ctx.fillStyle = '#fef1e2';
  ctx.beginPath();
  ctx.roundRect(W - 360, 22, 310, 120, 18);
  ctx.fill();
  drawContain(ctx, imgs.logo, W - 348, 28, 286, 108, 4);

  // === 4 BALANCED EXHIBITION COLUMNS ===
  const colY = 205;
  const colH = 715;
  const gap = 28;
  const padX = 44;
  const colW = (W - padX * 2 - gap * 3) / 4; // ~607 px each

  function drawCardFrame(colIdx, title, badge) {
    const x = padX + colIdx * (colW + gap);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(x, colY, colW, colH, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(91, 44, 131, 0.16)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Column Header Pill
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

  // PANEL 1: อาคารทันตพัฒนรักษ์ (Building & Royal Naming)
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

  // PANEL 2: โครงการฟื้นฟูสุขภาพช่องปาก (Concise Infographic)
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

  // PANEL 3: นวัตกรรม NOVEM SERENE + วิจัย FEA & Histology
  const x2 = drawCardFrame(2, 'นวัตกรรม NOVEM SERENE', '03');
  drawCover(ctx, imgs.product, x2 + 22, colY + 76, colW - 44, 255, 16);
  // Two research thumbnails side-by-side (FEA + Histology)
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

  // PANEL 4: มาตรฐานการผลิต (อย. + BSI ISO 13485:2016)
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
    4
  );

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

  // White Formica folding table core underneath (subtle glimpse at very bottom + crisp silhouette)
  const formicaCore = createBox(L - 0.015, 0.028, W - 0.015, sharedMats.matFormicaWhite, false, true);
  formicaCore.position.y = H - 0.014;
  g.add(formicaCore);

  // Full floor-length purple cloth drape covering top & all 4 sides cleanly (0.012 m above floor)
  const drapeH = H - 0.012;
  const clothBox = createBox(L, drapeH, W, sharedMats.matPurpleCloth, true, true);
  clothBox.position.y = 0.012 + drapeH / 2;
  g.add(clothBox);

  // Crisp top purple cloth cap (smooth flat cloth surface on top)
  const clothTop = createBox(L + 0.004, 0.014, W + 0.004, sharedMats.matPurpleClothTop, true, true);
  clothTop.position.y = H + 0.002;
  g.add(clothTop);

  // Subtle tailored corner box pleats for realism
  const pleatMat = sharedMats.matPurplePleat;
  for (const sx of [-L / 2, L / 2]) {
    for (const sz of [-W / 2, W / 2]) {
      const pleat = createBox(0.018, drapeH, 0.018, pleatMat, false, true);
      pleat.position.set(sx, 0.012 + drapeH / 2, sz);
      g.add(pleat);
    }
  }

  return { group: g, footprint: { w: L, d: W } };
}

function buildRollUpMesh(bannerMat, sharedMats) {
  // Exact dimensions: 80 x 200 cm = 0.80 m wide x 2.00 m tall banner
  const BW = 0.8;
  const BH = 2.0;
  const g = new THREE.Group();

  // Silver aluminum retractable base cassette (0.84 x 0.085 x 0.16 m)
  const cassette = createBox(BW + 0.04, 0.085, 0.15, sharedMats.matAluminum, true, true);
  cassette.position.set(0, 0.045, 0);
  g.add(cassette);

  // End caps on cassette
  for (const sx of [-(BW + 0.04) / 2, (BW + 0.04) / 2]) {
    const cap = createBox(0.014, 0.088, 0.156, sharedMats.matDarkTrim, false, true);
    cap.position.set(sx, 0.045, 0);
    g.add(cap);
  }

  // Twin swing-out stabilizer feet (0.34 m deep)
  for (const fx of [-0.26, 0.26]) {
    const foot = createBox(0.045, 0.016, 0.34, sharedMats.matAluminum, true, true);
    foot.position.set(fx, 0.008, 0.02);
    g.add(foot);
  }

  // Vertical rear support pole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, BH + 0.06, 12), sharedMats.matAluminum);
  pole.position.set(0, 0.085 + BH / 2, -0.045);
  pole.castShadow = true;
  g.add(pole);

  // Top aluminum snap rail
  const topRail = createBox(BW + 0.02, 0.032, 0.024, sharedMats.matAluminum, true, true);
  topRail.position.set(0, 0.085 + BH + 0.012, 0.01);
  g.add(topRail);

  // Front printed graphic vinyl banner (80 x 200 cm)
  const frontPlane = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), bannerMat);
  frontPlane.position.set(0, 0.085 + BH / 2, 0.014);
  frontPlane.castShadow = true;
  frontPlane.receiveShadow = true;
  g.add(frontPlane);

  // Gray vinyl backing on rear side
  const backPlane = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), sharedMats.matVinylBack);
  backPlane.rotation.y = Math.PI;
  backPlane.position.set(0, 0.085 + BH / 2, 0.01);
  g.add(backPlane);

  return { group: g, footprint: { w: BW + 0.08, d: 0.38 } };
}

function buildWallBoard660Mesh(boardMat, sharedMats) {
  // Fits snugly inside the exact 5.80 m clear space between the two 40x29 cm pillars
  // on the 660 cm left wall (z = -3.90 to +1.90 -> 5.76 m wide, leaving 2 cm clearance per side)
  // Height preserves the exact 650:240 (2.7083:1) artwork aspect ratio -> 2.13 m tall!
  const BW = 5.76;
  const BH = Number((BW / (650 / 240)).toFixed(3)); // 2.127 m
  const baseLift = 0.14; // sits cleanly right above the 12 cm gray baseboard
  const g = new THREE.Group();

  // Front printed seamless vinyl face (facing +Z in local coords)
  const frontVinyl = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), boardMat);
  frontVinyl.position.set(0, baseLift + BH / 2, 0.042);
  frontVinyl.castShadow = true;
  frontVinyl.receiveShadow = true;
  g.add(frontVinyl);

  // Backing board (thin plywood/vinyl wrap)
  const backing = createBox(BW, BH, 0.02, sharedMats.matWood, true, true);
  backing.position.set(0, baseLift + BH / 2, 0.028);
  g.add(backing);

  // Rear Wooden Structural Frame ("โครงไม้") — compact 7 cm depth so it tucks cleanly inside the 29 cm pillar recess!
  const studT = 0.044;
  const topWood = createBox(BW, studT, studT, sharedMats.matWood);
  topWood.position.set(0, baseLift + BH - studT / 2, -0.004);
  const midWood = createBox(BW, studT, studT, sharedMats.matWood);
  midWood.position.set(0, baseLift + BH / 2, -0.004);
  const botWood = createBox(BW, studT, studT, sharedMats.matWood);
  botWood.position.set(0, baseLift + studT / 2, -0.004);
  g.add(topWood, midWood, botWood);

  // Vertical wooden studs + compact base legs resting on floor
  const studCount = 7;
  for (let i = 0; i < studCount; i++) {
    const sx = -BW / 2 + studT / 2 + (i / (studCount - 1)) * (BW - studT);
    const stud = createBox(studT, BH + baseLift, studT, sharedMats.matWood);
    stud.position.set(sx, (BH + baseLift) / 2, -0.004);
    g.add(stud);

    if (i === 0 || i === 2 || i === 4 || i === 6) {
      const foot = createBox(0.055, 0.036, 0.14, sharedMats.matWood);
      foot.position.set(sx, 0.018, 0.02);
      g.add(foot);
    }
  }

  return { group: g, footprint: { w: BW + 0.04, d: 0.16 } };
}

function buildRedCarpetMesh(sharedMats) {
  // Full-floor ceremonial red carpet covering the Meeting Room interior (5.36 x 8.56 m)
  // Sits cleanly at y = 0.008 m above the tiled floor, below all tables/roll-ups/boards.
  const W = 5.36;
  const L = 8.56;
  const g = new THREE.Group();

  const carpetMesh = createBox(W, 0.012, L, sharedMats.matRedCarpet, false, true);
  carpetMesh.position.set(0, 0.006, 0);
  g.add(carpetMesh);

  // Subtle ceremonial white/cream edge border tape along the entrance & back edge (like reference photo)
  const trimMat = sharedMats.matCarpetTrim;
  const trimInset = 0.06;
  const trimThick = 0.024;
  const trimFront = createBox(W - trimInset * 2, 0.013, trimThick, trimMat, false, true);
  trimFront.position.set(0, 0.0065, L / 2 - trimInset);
  const trimBack = createBox(W - trimInset * 2, 0.013, trimThick, trimMat, false, true);
  trimBack.position.set(0, 0.0065, -L / 2 + trimInset);
  const trimLeft = createBox(trimThick, 0.013, L - trimInset * 2, trimMat, false, true);
  trimLeft.position.set(-W / 2 + trimInset, 0.0065, 0);
  const trimRight = createBox(trimThick, 0.013, L - trimInset * 2, trimMat, false, true);
  trimRight.position.set(W / 2 - trimInset, 0.0065, 0);
  g.add(trimFront, trimBack, trimLeft, trimRight);

  return { group: g, footprint: { w: W, d: L } };
}

function buildSelectionRing(w, d) {
  const shape = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0x7c3aed,
    transparent: true,
    opacity: 0.92,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  const t = 0.04;
  const hw = w / 2 + 0.08;
  const hd = d / 2 + 0.08;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2 + t, t), mat);
  top.rotation.x = -Math.PI / 2;
  top.position.set(0, 0.018, -hd);
  const bot = top.clone();
  bot.position.z = hd;
  const left = new THREE.Mesh(new THREE.PlaneGeometry(t, hd * 2 + t), mat);
  left.rotation.x = -Math.PI / 2;
  left.position.set(-hw, 0.018, 0);
  const right = left.clone();
  right.position.x = hw;

  // Front direction arrow triangle (shows which way item faces!)
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 3), mat);
  arrow.rotation.x = Math.PI / 2;
  arrow.position.set(0, 0.03, hd + 0.14);

  shape.add(top, bot, left, right, arrow);
  shape.renderOrder = 60;
  shape.visible = false;
  return shape;
}

// =========================================================================
// EXHIBITION MANAGER (Place, Drag, Rotate, Delete, Save & Restore Versions)
// =========================================================================

const STORAGE_KEY = 'room3d_exhibition_versions_v1';
const LOGS_STORAGE_KEY = 'room3d_exhibition_logs_v1';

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
  },
  board_660: {
    label: 'Backdrop 660',
    cmW: 650,
    cmH: 240,
    cmText: '650 × 240 ซม.',
    ratioText: '65 : 24 (แนวนอนยาว)',
    targetRatio: 650 / 240, // 2.7083
    minRatio: 2.57,
    maxRatio: 2.84,
    maxLongEdge: 1920,
  },
};

export function getArtworkSpecForType(type) {
  if (type === 'rollup_1' || type === 'rollup_2') return ARTWORK_SPECS.rollup;
  if (type === 'board_660') return ARTWORK_SPECS.board_660;
  return null;
}

function isRollupType(type) {
  return type === 'rollup_1' || type === 'rollup_2';
}

function detectDeviceLabel() {
  const ua = navigator.userAgent || '';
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

function compressImagePreservingRatio(img, maxLongEdge = 1500, quality = 0.82) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const longEdge = Math.max(w, h);
  const scale = longEdge > maxLongEdge ? maxLongEdge / longEdge : 1;
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  // Fill white background before drawing so transparent PNGs never turn black in JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(img, 0, 0, cw, ch);
  // Use JPEG for compact cloud JSON storage while preserving exact aspect ratio
  return {
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    width: cw,
    height: ch,
  };
}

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
    label: 'บอร์ดไวนิลโครงไม้ (พอดีช่องเสา)',
    shortLabel: 'บอร์ดไวนิล 660',
    defaultPos: { x: -2.6, z: -1.0 },
    defaultRotDeg: 90,
  },
  carpet_red: {
    label: 'พรมแดงเต็มห้องประชุม (540×860)',
    shortLabel: 'พรมแดงเต็มห้อง',
    defaultPos: { x: 0, z: 0 },
    defaultRotDeg: 0,
    fixed: true,
    singleton: true,
  },
};

export const RECOMMENDED_PRESET = [
  { type: 'board_660', x: -2.6, z: -1.0, rotDeg: 90 },
  { type: 'rollup_1', x: -1.45, z: -3.55, rotDeg: 18 },
  { type: 'rollup_2', x: 1.75, z: -3.55, rotDeg: -18 },
  { type: 'table_purple', x: -1.45, z: -1.9, rotDeg: 90 },
  { type: 'table_purple', x: -1.45, z: 0.1, rotDeg: 90 },
];

export function createExhibitionManager({ scene, camera, renderer, controls, onChange }) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'exhibitionItems';
  scene.add(rootGroup);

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

  // Default mockup textures (shared as read-only defaults; each placed Roll-Up / Backdrop owns its OWN independent material!)
  const defaultMockupTextures = {
    rollup_1: null,
    rollup_2: null,
    board_660: null,
  };

  function getDefaultTextureForRecord(rec) {
    if (rec.type === 'board_660') return defaultMockupTextures.board_660;
    if (isRollupType(rec.type)) {
      // Alternate mockup 1 & mockup 2 by index (or honor legacy rollup_2)
      if (rec.type === 'rollup_2') return defaultMockupTextures.rollup_2;
      return rec.seqNum % 2 === 0 ? defaultMockupTextures.rollup_2 : defaultMockupTextures.rollup_1;
    }
    return null;
  }

  ensureAssetsLoaded().then((imgs) => {
    defaultMockupTextures.rollup_1 = createRollUp1Texture(imgs);
    defaultMockupTextures.rollup_2 = createRollUp2Texture(imgs);
    defaultMockupTextures.board_660 = createWallBoard660Texture(imgs);

    // Apply default mockup texture to any already-placed item that doesn't have custom artwork
    for (const rec of items.values()) {
      if (rec.artworkMat && !rec.artwork) {
        rec.artworkMat.map = getDefaultTextureForRecord(rec);
        rec.artworkMat.needsUpdate = true;
      }
    }
  });

  function applyImageTextureToRecord(rec, img) {
    if (!rec?.artworkMat) return;
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    rec.artworkMat.map = tex;
    rec.artworkMat.needsUpdate = true;
  }

  async function uploadCustomArtworkForItem(itemId, file) {
    const rec = items.get(itemId);
    if (!rec) return { ok: false, error: 'ไม่พบชิ้นงานที่เลือก กรุณาเพิ่มชิ้นงานลงในห้องก่อน' };
    const spec = getArtworkSpecForType(rec.type);
    if (!spec) return { ok: false, error: 'ชิ้นงานนี้ไม่รองรับการเปลี่ยนภาพ' };

    if (!file || !file.type.startsWith('image/')) {
      return { ok: false, error: 'กรุณาเลือกไฟล์รูปภาพ (.jpg, .png, .webp) เท่านั้น' };
    }
    if (file.size > 10 * 1024 * 1024) {
      return { ok: false, error: 'ขนาดไฟล์เกิน 10 MB กรุณาย่อขนาดไฟล์ก่อนอัปโหลด' };
    }

    let img;
    try {
      img = await readFileAsImage(file);
    } catch (err) {
      return { ok: false, error: err.message };
    }

    const origW = img.naturalWidth;
    const origH = img.naturalHeight;
    const actualRatio = origW / Math.max(1, origH);

    // STRICT aspect-ratio validation (80x200 cm for Roll-Up, 650x240 cm for Backdrop)
    if (actualRatio < spec.minRatio || actualRatio > spec.maxRatio) {
      const approxCmW = Math.round(actualRatio * spec.cmH);
      return {
        ok: false,
        error: `อัตราส่วนภาพไม่ถูกต้อง! ภาพนี้ขนาด ${origW}×${origH} px (เทียบเท่าประมาณ ${approxCmW}×${spec.cmH} ซม.) — ${rec.label} ต้องใช้สัดส่วน ${spec.cmText} [${spec.ratioText}] เท่านั้น`,
      };
    }

    // Valid ratio! Apply ONLY to this specific item's own material!
    applyImageTextureToRecord(rec, img);
    const compressed = compressImagePreservingRatio(img, spec.maxLongEdge, 0.82);
    rec.artwork = {
      name: file.name,
      origW,
      origH,
      dataUrl: compressed.dataUrl,
    };

    appendLocalAndCloudLog(
      'upload_artwork',
      `อัปโหลดภาพจริง ${rec.label}: ${file.name} (${origW}×${origH} px)`
    );
    notify();
    return {
      ok: true,
      info: `ใช้ภาพ ${file.name} กับ ${rec.label} (${origW}×${origH} px · ตรงสัดส่วน ${spec.cmText}) แล้ว`,
    };
  }

  function resetItemArtworkToMockup(itemId) {
    const rec = items.get(itemId);
    if (!rec || !rec.artworkMat) return;
    rec.artwork = null;
    rec.artworkMat.map = getDefaultTextureForRecord(rec);
    rec.artworkMat.needsUpdate = true;
    notify();
  }

  async function applySavedArtworkToRecord(rec, artObj) {
    if (!rec?.artworkMat || !artObj?.dataUrl) return;
    try {
      const img = await loadImageFromDataUrl(artObj.dataUrl);
      rec.artwork = {
        name: artObj.name || 'ภาพที่บันทึกไว้',
        origW: artObj.origW || img.naturalWidth,
        origH: artObj.origH || img.naturalHeight,
        dataUrl: artObj.dataUrl,
      };
      applyImageTextureToRecord(rec, img);
    } catch {
      resetItemArtworkToMockup(rec.id);
    }
  }

  let nextId = 1;
  const items = new Map(); // id -> { id, type, seqNum, label, group, ring, rotDeg, locked, fixed, artworkMat, artwork }
  let selectedId = null;
  let globalLocked = true; // Default LOCKED on page load to prevent accidental drag while orbiting!

  function notify() {
    if (typeof onChange === 'function') {
      onChange(getSummary());
    }
  }

  function clampPosition(x, z) {
    return {
      x: THREE.MathUtils.clamp(x, -2.64, 2.55),
      z: THREE.MathUtils.clamp(z, -4.15, 4.15),
    };
  }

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

    // Singleton floor carpet: toggle/reuse so full-room carpets never double-stack
    if (def.singleton) {
      const existing = Array.from(items.values()).find((it) => it.type === type);
      if (existing) {
        if (opts.toggleIfExists) {
          deleteItem(existing.id);
          return null;
        }
        return existing;
      }
    }

    const seqNum = opts.seqNum || getNextSequenceNumber(type);

    // Every Roll-Up and Backdrop instance owns its OWN independent material so changing 1 never changes others!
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

    const ring = buildSelectionRing(built.footprint.w, built.footprint.d);
    if (!def.fixed) {
      wrapper.add(ring);
    }

    // Stagger placement cleanly for 1, 2, 3, 4, 5...
    const sameIdx = seqNum - 1;
    const rawX = def.fixed ? 0 : opts.x !== undefined ? opts.x : def.defaultPos.x - (sameIdx % 4) * 0.55;
    const rawZ = def.fixed ? 0 : opts.z !== undefined ? opts.z : def.defaultPos.z + Math.floor(sameIdx / 4) * 0.65;
    const clamped = def.fixed ? { x: 0, z: 0 } : clampPosition(rawX, rawZ);
    const rotDeg = def.fixed ? 0 : opts.rotDeg !== undefined ? opts.rotDeg : def.defaultRotDeg;

    wrapper.position.set(clamped.x, 0, clamped.z);
    wrapper.rotation.y = THREE.MathUtils.degToRad(rotDeg);

    // Tag all child meshes so raycasting finds the parent item cleanly (skip fixed floor carpet so orbit/drag stays smooth)
    if (!def.fixed) {
      wrapper.traverse((obj) => {
        obj.userData.exhibitionId = id;
      });
    }

    rootGroup.add(wrapper);

    const label = def.singleton ? def.shortLabel : `${def.shortLabel} #${seqNum}`;
    const record = {
      id,
      type,
      seqNum,
      label,
      group: wrapper,
      ring,
      rotDeg: ((rotDeg % 360) + 360) % 360,
      locked: Boolean(opts.locked),
      fixed: Boolean(def.fixed),
      artworkMat,
      artwork: null,
    };
    items.set(id, record);

    if (opts.artwork && opts.artwork.dataUrl) {
      applySavedArtworkToRecord(record, opts.artwork);
    }

    if (opts.select !== false && !def.fixed) {
      selectItem(id);
    } else {
      notify();
    }
    return record;
  }

  function selectItem(id) {
    selectedId = items.has(id) ? id : null;
    for (const rec of items.values()) {
      rec.ring.visible = rec.id === selectedId;
    }
    notify();
  }

  function getSelected() {
    return selectedId ? items.get(selectedId) || null : null;
  }

  function setGlobalLocked(locked) {
    globalLocked = Boolean(locked);
    if (globalLocked) {
      isDragging = false;
      activePointerId = null;
      controls.enabled = true;
      domEl.style.cursor = '';
      // Clear visual selection outline so orbiting view stays completely clean
      selectItem(null);
      return;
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
    if (!rec) return;
    rec.locked = !rec.locked;
    notify();
  }

  function setSelectedRotation(deg) {
    const rec = getSelected();
    if (!rec || rec.fixed || rec.locked || globalLocked) return;
    const norm = ((Math.round(deg) % 360) + 360) % 360;
    rec.rotDeg = norm;
    rec.group.rotation.y = THREE.MathUtils.degToRad(norm);
    notify();
  }

  function rotateSelectedBy(deltaDeg) {
    const rec = getSelected();
    if (!rec || rec.fixed || rec.locked || globalLocked) return;
    setSelectedRotation(rec.rotDeg + deltaDeg);
  }

  function moveSelectedTo(x, z) {
    const rec = getSelected();
    if (!rec || rec.fixed || rec.locked || globalLocked) return;
    const c = clampPosition(x, z);
    rec.group.position.x = c.x;
    rec.group.position.z = c.z;
    notify();
  }

  function nudgeSelected(dx, dz) {
    const rec = getSelected();
    if (!rec || rec.fixed || rec.locked || globalLocked) return;
    moveSelectedTo(rec.group.position.x + dx, rec.group.position.z + dz);
  }

  function duplicateSelected() {
    const rec = getSelected();
    if (!rec || rec.fixed) return;
    addItem(rec.type, {
      x: rec.group.position.x + 0.35,
      z: rec.group.position.z + 0.35,
      rotDeg: rec.rotDeg,
      select: true,
    });
  }

  function deleteItem(id) {
    const rec = items.get(id);
    if (!rec) return;
    rootGroup.remove(rec.group);
    items.delete(id);
    if (selectedId === id) {
      selectedId = null;
    }
    notify();
  }

  function deleteSelected() {
    const rec = getSelected();
    if (!rec || rec.locked || globalLocked) return;
    deleteItem(rec.id);
  }

  function clearAll() {
    for (const rec of items.values()) {
      rootGroup.remove(rec.group);
    }
    items.clear();
    selectedId = null;
    notify();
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
      if (rec.artwork && rec.artwork.dataUrl) {
        obj.artwork = {
          name: rec.artwork.name,
          origW: rec.artwork.origW,
          origH: rec.artwork.origH,
          dataUrl: rec.artwork.dataUrl,
        };
      }
      return obj;
    });
  }

  async function loadLayout(layoutArr, legacyArtworksMap = null) {
    clearAll();
    const legacyMap = legacyArtworksMap && typeof legacyArtworksMap === 'object' ? legacyArtworksMap : {};
    const pendingArtLoads = [];

    for (const entry of layoutArr || []) {
      const rec = addItem(entry.type, {
        seqNum: entry.seqNum,
        x: entry.x,
        z: entry.z,
        rotDeg: entry.rotDeg,
        locked: Boolean(entry.locked),
        select: false,
      });
      if (!rec) continue;

      // Per-item artwork takes priority; fallback cleanly to legacy version-level artworks map!
      const art = entry.artwork || legacyMap[entry.type] || null;
      if (art && art.dataUrl) {
        pendingArtLoads.push(applySavedArtworkToRecord(rec, art));
      }
    }
    if (pendingArtLoads.length > 0) {
      await Promise.all(pendingArtLoads);
    }
    selectItem(null);
  }

  function applyRecommendedPreset() {
    loadLayout(RECOMMENDED_PRESET);
  }

  // =========================================================================
  // VERSION SNAPSHOT & CROSS-DEVICE SHARED LOG SYSTEM (/api/logs + localStorage)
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

  function getSavedVersions() {
    return cachedVersions;
  }

  async function syncFromCloud() {
    syncStatus = { state: 'syncing', message: 'กำลังดึง Log ล่าสุดจากทุกเครื่อง...' };
    notify();
    try {
      const res = await fetch('/api/logs', { cache: 'no-store' });
      const payload = await parseJsonSafe(res);
      if (!res.ok || !payload?.ok) {
        throw new Error(payload?.error || `HTTP ${res.status}`);
      }
      if (Array.isArray(payload.versions)) {
        // Tag all cloud versions as synced and keep ONLY genuinely unsynced (synced === false) local versions
        // so versions deleted on other devices never resurrect as zombies.
        const cloudVersions = payload.versions.map((v) => ({ ...v, synced: true }));
        const cloudIds = new Set(cloudVersions.map((v) => v.id));
        const unsyncedLocal = readLocalVersions().filter(
          (v) => v && v.synced === false && !cloudIds.has(v.id)
        );
        cachedVersions = [...unsyncedLocal, ...cloudVersions].slice(0, 25);
        writeLocalVersions(cachedVersions);
      }
      if (Array.isArray(payload.logs)) {
        cachedLogs = payload.logs;
        writeLocalLogs(cachedLogs);
      }
      syncStatus = payload.writable
        ? { state: 'online', message: payload.mode === 'local' ? 'ซิงค์ไฟล์ Log สำเร็จ (Local)' : 'ซิงค์ Cloud Log พร้อมดูได้ทุกเครื่อง' }
        : { state: 'readonly', message: 'อ่าน Cloud Log ได้ (ตั้งค่า GITHUB_TOKEN บน Vercel เพื่อบันทึกข้ามเครื่อง)' };
      notify();
      return true;
    } catch {
      syncStatus = { state: 'local', message: 'โหมดบันทึกในเครื่องนี้ (LocalStorage)' };
      notify();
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

  async function saveVersion(nameInput = '') {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    const count = items.size;
    const device = detectDeviceLabel();
    const versionPayload = {
      id: generateId('ver'),
      name: nameInput.trim() || `เวอร์ชัน ${cachedVersions.length + 1} (${count} ชิ้น · ${timeStr})`,
      createdAt: now.toISOString(),
      device,
      items: serializeItems(),
      artworks: {},
    };
    const version = { ...versionPayload, synced: false };

    cachedVersions = [version, ...cachedVersions].slice(0, 25);
    writeLocalVersions(cachedVersions);
    cachedLogs = [
      {
        id: generateId('log'),
        timestamp: now.toISOString(),
        action: 'save_version',
        device,
        summary: `บันทึก "${version.name}" (${count} ชิ้น)`,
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

  async function restoreVersionById(versionId) {
    if (versionId === '__v1_original__') {
      clearAll();
      appendLocalAndCloudLog('restore', 'กู้คืนเป็น v1 — ห้องเปล่าดั้งเดิม');
      return true;
    }
    if (versionId === '__preset_recommended__') {
      applyRecommendedPreset();
      appendLocalAndCloudLog('preset', 'วางชุดจัดนิทรรศการแนะนำ (5 ชิ้น)');
      return true;
    }
    const found = cachedVersions.find((v) => v.id === versionId);
    if (!found) return false;
    await loadLayout(found.items, found.artworks || null);
    appendLocalAndCloudLog('restore', `กู้คืนเวอร์ชัน "${found.name}"`);
    return true;
  }

  async function deleteSavedVersion(versionId) {
    cachedVersions = cachedVersions.filter((v) => v.id !== versionId);
    writeLocalVersions(cachedVersions);
    notify();

    try {
      const res = await fetch(`/api/logs?id=${encodeURIComponent(versionId)}`, {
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
      room: 'อาคารทันตพัฒนรักษ์ 3D Plan (860×540×300 cm)',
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

  // Trigger initial cross-device cloud sync on startup
  syncFromCloud();

  // =========================================================================
  // DIRECT 3D FLOOR DRAG & CLICK-TO-SELECT (Desktop Mouse + Mobile Touch)
  // =========================================================================
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  const dragOffset = new THREE.Vector3();

  let isDragging = false;
  let pointerDownPos = { x: 0, y: 0 };
  let activePointerId = null;

  function updatePointer(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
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

  const domEl = renderer.domElement;

  domEl.addEventListener(
    'pointerdown',
    (e) => {
      // When globally locked, pass 100% of mouse/touch events straight to OrbitControls
      if (globalLocked) return;
      // Only left mouse button or single primary touch
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (!e.isPrimary) {
        // Multi-touch pinch zoom -> cancel item drag cleanly
        if (isDragging) {
          isDragging = false;
          controls.enabled = true;
        }
        return;
      }

      pointerDownPos = { x: e.clientX, y: e.clientY };
      const hit = hitTestExhibition(e);
      if (hit) {
        const rec = items.get(hit.id);
        // Individual locked item: let camera orbit freely without grabbing it
        if (rec?.locked) return;

        selectItem(hit.id);
        if (rec && raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
          dragOffset.set(
            rec.group.position.x - hitPoint.x,
            0,
            rec.group.position.z - hitPoint.z
          );
          isDragging = true;
          activePointerId = e.pointerId;
          controls.enabled = false;
          domEl.style.cursor = 'move';
        }
      }
    },
    { passive: true }
  );

  domEl.addEventListener(
    'pointermove',
    (e) => {
      if (!isDragging || e.pointerId !== activePointerId) return;
      const rec = getSelected();
      if (!rec) return;
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
        moveSelectedTo(hitPoint.x + dragOffset.x, hitPoint.z + dragOffset.z);
      }
    },
    { passive: true }
  );

  function endDrag(e) {
    if (isDragging && (e.pointerId === activePointerId || !activePointerId)) {
      isDragging = false;
      activePointerId = null;
      controls.enabled = true;
      domEl.style.cursor = '';
      return;
    }

    // Simple click on empty canvas deselects selected item
    const dx = e.clientX - pointerDownPos.x;
    const dy = e.clientY - pointerDownPos.y;
    if (Math.hypot(dx, dy) < 6 && selectedId) {
      const hit = hitTestExhibition(e);
      if (!hit) {
        selectItem(null);
      }
    }
  }

  domEl.addEventListener('pointerup', endDrag, { passive: true });
  domEl.addEventListener('pointercancel', endDrag, { passive: true });

  function getSummary() {
    const sel = getSelected();
    const hasCarpet = Array.from(items.values()).some((r) => r.type === 'carpet_red');
    const artworkItems = Array.from(items.values())
      .filter((r) => Boolean(r.artworkMat))
      .map((r) => ({
        id: r.id,
        type: r.type,
        seqNum: r.seqNum,
        label: r.label,
        artwork: r.artwork
          ? {
              name: r.artwork.name,
              origW: r.artwork.origW,
              origH: r.artwork.origH,
              dataUrl: r.artwork.dataUrl,
            }
          : null,
      }));
    return {
      globalLocked,
      hasCarpet,
      syncStatus,
      artworkItems,
      items: Array.from(items.values()).map((r) => ({
        id: r.id,
        type: r.type,
        seqNum: r.seqNum,
        label: r.label,
        x: r.group.position.x,
        z: r.group.position.z,
        rotDeg: r.rotDeg,
        locked: r.locked,
        fixed: r.fixed,
        hasCustomArtwork: Boolean(r.artwork),
      })),
      selected: sel
        ? {
            id: sel.id,
            type: sel.type,
            seqNum: sel.seqNum,
            label: sel.label,
            x: sel.group.position.x,
            z: sel.group.position.z,
            rotDeg: sel.rotDeg,
            locked: sel.locked,
            fixed: sel.fixed,
          }
        : null,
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
    setSelectedRotation,
    rotateSelectedBy,
    moveSelectedTo,
    nudgeSelected,
    duplicateSelected,
    deleteItem,
    deleteSelected,
    clearAll,
    applyRecommendedPreset,
    uploadCustomArtworkForItem,
    resetItemArtworkToMockup,
    syncFromCloud,
    exportLogsJson,
    saveVersion,
    restoreVersionById,
    deleteSavedVersion,
    getSummary,
  };
}

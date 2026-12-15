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
  // Long exhibition vinyl mounted on wooden frame for the 660 cm left wall
  // Width: 6.40 m (fits cleanly along the 660 cm wall), Height: 2.40 m, raised slightly 0.12 m above skirting
  const BW = 6.4;
  const BH = 2.4;
  const baseLift = 0.06;
  const g = new THREE.Group();

  // Front printed seamless vinyl face (facing +Z in local coords)
  const frontVinyl = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), boardMat);
  frontVinyl.position.set(0, baseLift + BH / 2, 0.048);
  frontVinyl.castShadow = true;
  frontVinyl.receiveShadow = true;
  g.add(frontVinyl);

  // Backing board (thin plywood/vinyl wrap)
  const backing = createBox(BW, BH, 0.024, sharedMats.matWood, true, true);
  backing.position.set(0, baseLift + BH / 2, 0.032);
  g.add(backing);

  // Rear Wooden Structural Frame ("โครงไม้") — visible from back & sides!
  const studT = 0.048;
  // Top & Bottom horizontal wood rails
  const topWood = createBox(BW, studT, studT, sharedMats.matWood);
  topWood.position.set(0, baseLift + BH - studT / 2, 0);
  const midWood = createBox(BW, studT, studT, sharedMats.matWood);
  midWood.position.set(0, baseLift + BH / 2, 0);
  const botWood = createBox(BW, studT, studT, sharedMats.matWood);
  botWood.position.set(0, baseLift + studT / 2, 0);
  g.add(topWood, midWood, botWood);

  // Vertical wooden studs every ~1.06 m + floor stabilizer timber feet
  const studCount = 7;
  for (let i = 0; i < studCount; i++) {
    const sx = -BW / 2 + studT / 2 + (i / (studCount - 1)) * (BW - studT);
    const stud = createBox(studT, BH, studT, sharedMats.matWood);
    stud.position.set(sx, baseLift + BH / 2, 0);
    g.add(stud);

    // Stabilizer floor feet & rear angled wood struts on key posts
    if (i === 0 || i === 2 || i === 4 || i === 6) {
      const foot = createBox(0.06, 0.045, 0.42, sharedMats.matWood);
      foot.position.set(sx, 0.0225, -0.16);
      g.add(foot);

      const brace = createBox(0.042, 0.95, 0.042, sharedMats.matWood);
      brace.position.set(sx, 0.44, -0.18);
      brace.rotation.x = 0.36;
      g.add(brace);
    }
  }

  return { group: g, footprint: { w: BW + 0.1, d: 0.46 } };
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

export const ITEM_CATALOG = {
  table_purple: {
    label: 'โต๊ะพับผ้าคลุมม่วง (150×45×75)',
    shortLabel: 'โต๊ะคลุมผ้าม่วง',
    defaultPos: { x: -0.6, z: 0.3 },
    defaultRotDeg: 90,
  },
  rollup_1: {
    label: 'Roll-Up 1: อาคารทันตพัฒนรักษ์ (80×200)',
    shortLabel: 'Roll-Up อาคาร',
    defaultPos: { x: 0.85, z: -2.9 },
    defaultRotDeg: 0,
  },
  rollup_2: {
    label: 'Roll-Up 2: NOVEM SERENE (80×200)',
    shortLabel: 'Roll-Up สินค้า',
    defaultPos: { x: -1.45, z: -2.9 },
    defaultRotDeg: 0,
  },
  board_660: {
    label: 'บอร์ดไวนิลโครงไม้ (650×240)',
    shortLabel: 'บอร์ดไวนิล 660',
    defaultPos: { x: -2.26, z: -1.0 },
    defaultRotDeg: 90,
  },
};

export const RECOMMENDED_PRESET = [
  { type: 'board_660', x: -2.26, z: -1.0, rotDeg: 90 },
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

  const sharedMats = {
    matFormicaWhite: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }),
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

  // Dynamic graphic materials (updated as soon as uploaded photos load)
  const graphicMats = {
    rollup_1: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 }),
    rollup_2: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 }),
    board_660: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 }),
  };

  ensureAssetsLoaded().then((imgs) => {
    graphicMats.rollup_1.map = createRollUp1Texture(imgs);
    graphicMats.rollup_1.needsUpdate = true;

    graphicMats.rollup_2.map = createRollUp2Texture(imgs);
    graphicMats.rollup_2.needsUpdate = true;

    graphicMats.board_660.map = createWallBoard660Texture(imgs);
    graphicMats.board_660.needsUpdate = true;
  });

  let nextId = 1;
  const items = new Map(); // id -> { id, type, label, group, ring, rotDeg, locked }
  let selectedId = null;
  let globalLocked = false;

  function notify() {
    if (typeof onChange === 'function') {
      onChange(getSummary());
    }
  }

  function clampPosition(x, z) {
    return {
      x: THREE.MathUtils.clamp(x, -2.55, 2.55),
      z: THREE.MathUtils.clamp(z, -4.15, 4.15),
    };
  }

  function addItem(type, opts = {}) {
    const def = ITEM_CATALOG[type];
    if (!def) return null;

    let built;
    if (type === 'table_purple') {
      built = buildPurpleTableMesh(sharedMats);
    } else if (type === 'rollup_1') {
      built = buildRollUpMesh(graphicMats.rollup_1, sharedMats);
    } else if (type === 'rollup_2') {
      built = buildRollUpMesh(graphicMats.rollup_2, sharedMats);
    } else if (type === 'board_660') {
      built = buildWallBoard660Mesh(graphicMats.board_660, sharedMats);
    } else {
      return null;
    }

    const id = `ex_${nextId++}`;
    const wrapper = new THREE.Group();
    wrapper.name = id;
    wrapper.userData.exhibitionId = id;
    wrapper.add(built.group);

    const ring = buildSelectionRing(built.footprint.w, built.footprint.d);
    wrapper.add(ring);

    // Slight stagger if multiple items of the same type are added without explicit coordinates
    const sameCount = Array.from(items.values()).filter((it) => it.type === type).length;
    const rawX = opts.x !== undefined ? opts.x : def.defaultPos.x + (sameCount % 3) * 0.42;
    const rawZ = opts.z !== undefined ? opts.z : def.defaultPos.z + (sameCount % 3) * 0.42;
    const clamped = clampPosition(rawX, rawZ);
    const rotDeg = opts.rotDeg !== undefined ? opts.rotDeg : def.defaultRotDeg;

    wrapper.position.set(clamped.x, 0, clamped.z);
    wrapper.rotation.y = THREE.MathUtils.degToRad(rotDeg);

    // Tag all child meshes so raycasting finds the parent item cleanly
    wrapper.traverse((obj) => {
      obj.userData.exhibitionId = id;
    });

    rootGroup.add(wrapper);

    const record = {
      id,
      type,
      label: `${def.shortLabel} #${sameCount + 1}`,
      group: wrapper,
      ring,
      rotDeg: ((rotDeg % 360) + 360) % 360,
      locked: Boolean(opts.locked),
    };
    items.set(id, record);

    if (opts.select !== false) {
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
    if (!rec || rec.locked || globalLocked) return;
    const norm = ((Math.round(deg) % 360) + 360) % 360;
    rec.rotDeg = norm;
    rec.group.rotation.y = THREE.MathUtils.degToRad(norm);
    notify();
  }

  function rotateSelectedBy(deltaDeg) {
    const rec = getSelected();
    if (!rec || rec.locked || globalLocked) return;
    setSelectedRotation(rec.rotDeg + deltaDeg);
  }

  function moveSelectedTo(x, z) {
    const rec = getSelected();
    if (!rec || rec.locked || globalLocked) return;
    const c = clampPosition(x, z);
    rec.group.position.x = c.x;
    rec.group.position.z = c.z;
    notify();
  }

  function nudgeSelected(dx, dz) {
    const rec = getSelected();
    if (!rec || rec.locked || globalLocked) return;
    moveSelectedTo(rec.group.position.x + dx, rec.group.position.z + dz);
  }

  function duplicateSelected() {
    const rec = getSelected();
    if (!rec) return;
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
    return Array.from(items.values()).map((rec) => ({
      type: rec.type,
      x: Number(rec.group.position.x.toFixed(3)),
      z: Number(rec.group.position.z.toFixed(3)),
      rotDeg: rec.rotDeg,
      locked: Boolean(rec.locked),
    }));
  }

  function loadLayout(layoutArr) {
    clearAll();
    for (const entry of layoutArr || []) {
      addItem(entry.type, {
        x: entry.x,
        z: entry.z,
        rotDeg: entry.rotDeg,
        locked: Boolean(entry.locked),
        select: false,
      });
    }
    selectItem(null);
  }

  function applyRecommendedPreset() {
    loadLayout(RECOMMENDED_PRESET);
  }

  // =========================================================================
  // VERSION SNAPSHOT & RESTORE SYSTEM (localStorage + Built-in v1 Restore)
  // =========================================================================
  function getSavedVersions() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveVersion(nameInput = '') {
    const list = getSavedVersions();
    const now = new Date();
    const timeStr = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    const count = items.size;
    const version = {
      id: `ver_${Date.now()}`,
      name: nameInput.trim() || `เวอร์ชัน ${list.length + 1} (${count} ชิ้น · ${timeStr})`,
      createdAt: now.toISOString(),
      items: serializeItems(),
    };
    list.unshift(version);
    const trimmed = list.slice(0, 20);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore storage quota errors
    }
    notify();
    return version;
  }

  function restoreVersionById(versionId) {
    if (versionId === '__v1_original__') {
      clearAll();
      return true;
    }
    if (versionId === '__preset_recommended__') {
      applyRecommendedPreset();
      return true;
    }
    const found = getSavedVersions().find((v) => v.id === versionId);
    if (!found) return false;
    loadLayout(found.items);
    return true;
  }

  function deleteSavedVersion(versionId) {
    const next = getSavedVersions().filter((v) => v.id !== versionId);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    notify();
  }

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
    return {
      globalLocked,
      items: Array.from(items.values()).map((r) => ({
        id: r.id,
        type: r.type,
        label: r.label,
        x: r.group.position.x,
        z: r.group.position.z,
        rotDeg: r.rotDeg,
        locked: r.locked,
      })),
      selected: sel
        ? {
            id: sel.id,
            type: sel.type,
            label: sel.label,
            x: sel.group.position.x,
            z: sel.group.position.z,
            rotDeg: sel.rotDeg,
            locked: sel.locked,
          }
        : null,
      versions: getSavedVersions(),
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
    saveVersion,
    restoreVersionById,
    deleteSavedVersion,
    getSummary,
  };
}

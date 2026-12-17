/**
 * Vercel Serverless API for Cross-Device Shared Exhibition Layout Logs & Versions.
 * Persists metadata to `data/layout-logs.json` and deduplicated artwork binaries to
 * `data/artworks/art_<sha256_16>.<ext>` in the connected GitHub repository using:
 *   - GITHUB_TOKEN (required for writing/saving from any device)
 *   - GITHUB_OWNER (defaults to "P00mphakan")
 *   - GITHUB_REPO  (defaults to "3dplan-me")
 *   - GITHUB_BRANCH (defaults to "main")
 */

import crypto from 'node:crypto';

const FILE_PATH = 'data/layout-logs.json';
const ARTWORKS_DIR = 'data/artworks';
const GITHUB_TIMEOUT_MS = 9000;
const MAX_ARTWORK_BYTES = 4 * 1024 * 1024;
const MAX_SHA_RETRY_ATTEMPTS = 4;

const ARTWORK_FILENAME_RE = /^art_[a-f0-9]{12,32}\.(jpg|jpeg|png|webp)$/;
const ARTWORK_URL_RE = /^\/api\/logs\?artwork=(art_[a-f0-9]{12,32}\.(jpg|jpeg|png|webp))$/;
const DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const PROD_ORIGIN = 'https://3dplan-me.vercel.app';
const LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

const ALLOWED_ITEM_TYPES = new Set([
  'table_purple',
  'rollup_1',
  'rollup_2',
  'board_660',
  'carpet_red',
]);
const MAX_ITEMS_PER_VERSION = 60;
const MAX_CUSTOM_NAME_LEN = 60;
const MAX_CAMERA_BOOKMARKS = 6;

const MIME_BY_EXT = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function isAllowedOrigin(origin, req) {
  if (!origin) return true;
  if (origin === PROD_ORIGIN) return true;
  if (LOCALHOST_ORIGIN_RE.test(origin)) return true;
  const host = req.headers?.host;
  if (host && (origin === `https://${host}` || origin === `http://${host}`)) {
    return true;
  }
  return false;
}

function applyCorsAndSecurityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Origin');
  const origin = req.headers?.origin;
  const allowed = isAllowedOrigin(origin, req);
  if (origin && allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  return allowed;
}

function makeHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function getRepoConfig() {
  return {
    token: process.env.GITHUB_TOKEN || '',
    owner: process.env.GITHUB_OWNER || 'P00mphakan',
    repo: process.env.GITHUB_REPO || '3dplan-me',
    branch: process.env.GITHUB_BRANCH || 'main',
  };
}

function defaultStore() {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    pinnedVersionId: null,
    versions: [],
    logs: [],
  };
}

function makeGitHubHeaders(cfg, accept = 'application/vnd.github+json', extra = {}) {
  const headers = {
    Accept: accept,
    'User-Agent': '3dplan-me-vercel-api',
    'Cache-Control': 'no-cache',
    ...extra,
  };
  if (cfg.token) {
    headers.Authorization = `Bearer ${cfg.token}`;
  }
  return headers;
}

function getQueryParam(req, key) {
  if (req.query && req.query[key] !== undefined) {
    const val = req.query[key];
    return Array.isArray(val) ? val[0] : val;
  }
  try {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const val = urlObj.searchParams.get(key);
    return val === null ? undefined : val;
  } catch {
    return undefined;
  }
}

function generateId(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

async function readGitHubFile(cfg) {
  const apiUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${FILE_PATH}?ref=${encodeURIComponent(cfg.branch)}`;
  const res = await fetch(apiUrl, {
    headers: makeGitHubHeaders(cfg, 'application/vnd.github+json'),
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  });

  if (res.status === 404) {
    return { data: defaultStore(), sha: null };
  }
  if (!res.ok) {
    console.error(`[api/logs] GitHub contents read failed with status ${res.status}`);
    throw makeHttpError(502, 'Failed to read layout store');
  }

  const payload = await res.json();
  let decoded;

  // Files > 1 MB on GitHub Contents API return encoding: "none" and empty content;
  // fall back to the Git Blobs API using payload.sha to fetch the full raw text.
  if (payload.encoding === 'none' || !payload.content) {
    if (!payload.sha) {
      throw makeHttpError(502, 'Layout store metadata missing SHA');
    }
    const blobUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/blobs/${encodeURIComponent(payload.sha)}`;
    const blobRes = await fetch(blobUrl, {
      headers: makeGitHubHeaders(cfg, 'application/vnd.github.raw+json'),
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
    if (!blobRes.ok) {
      console.error(`[api/logs] GitHub blob read failed with status ${blobRes.status}`);
      throw makeHttpError(502, 'Failed to read large layout store');
    }
    decoded = await blobRes.text();
  } else {
    decoded = Buffer.from(payload.content, 'base64').toString('utf8');
  }

  let parsed;
  try {
    parsed = JSON.parse(decoded);
  } catch {
    // NEVER fall back to defaultStore() when a file/sha exists — abort so existing data cannot be wiped.
    console.error('[api/logs] Failed to parse existing layout-logs.json from GitHub');
    throw makeHttpError(500, 'Stored layout log data is corrupted');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw makeHttpError(500, 'Stored layout log data is invalid');
  }

  return {
    data: {
      schemaVersion: 1,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      pinnedVersionId:
        typeof parsed.pinnedVersionId === 'string' && SAFE_ID_RE.test(parsed.pinnedVersionId)
          ? parsed.pinnedVersionId
          : null,
      versions: Array.isArray(parsed.versions) ? parsed.versions : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    },
    sha: payload.sha || null,
  };
}

async function readGitHubArtwork(cfg, filename) {
  if (!ARTWORK_FILENAME_RE.test(filename)) {
    throw makeHttpError(400, 'Invalid artwork filename');
  }

  const artPath = `${ARTWORKS_DIR}/${filename}`;
  const rawUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${artPath}?ref=${encodeURIComponent(cfg.branch)}`;
  const res = await fetch(rawUrl, {
    headers: makeGitHubHeaders(cfg, 'application/vnd.github.raw+json'),
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  });

  if (res.status === 404) {
    return null;
  }

  // Fallback for > 1 MB binary artworks where raw /contents/ returns 403 too_large
  if (res.status === 403) {
    const metaRes = await fetch(rawUrl, {
      headers: makeGitHubHeaders(cfg, 'application/vnd.github+json'),
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
    if (metaRes.status === 404) return null;
    if (!metaRes.ok) {
      console.error(`[api/logs] Artwork metadata read failed with status ${metaRes.status}`);
      throw makeHttpError(502, 'Failed to fetch artwork metadata');
    }
    const meta = await metaRes.json();
    if (!meta?.sha) {
      throw makeHttpError(502, 'Artwork metadata missing SHA');
    }
    const blobUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/blobs/${encodeURIComponent(meta.sha)}`;
    const blobRes = await fetch(blobUrl, {
      headers: makeGitHubHeaders(cfg, 'application/vnd.github.raw+json'),
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
    if (blobRes.status === 404) return null;
    if (!blobRes.ok) {
      console.error(`[api/logs] Artwork blob read failed with status ${blobRes.status}`);
      throw makeHttpError(502, 'Failed to fetch artwork blob');
    }
    return Buffer.from(await blobRes.arrayBuffer());
  }

  if (!res.ok) {
    console.error(`[api/logs] Artwork read failed with status ${res.status}`);
    throw makeHttpError(502, 'Failed to fetch artwork');
  }

  return Buffer.from(await res.arrayBuffer());
}

async function ensureGitHubArtworkUploaded(cfg, filename, buf) {
  if (!cfg.token) {
    throw makeHttpError(503, 'Cloud storage is not configured for writing');
  }

  const artPath = `${ARTWORKS_DIR}/${filename}`;
  const checkUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${artPath}?ref=${encodeURIComponent(cfg.branch)}`;
  const checkRes = await fetch(checkUrl, {
    headers: makeGitHubHeaders(cfg, 'application/vnd.github+json'),
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  });

  if (checkRes.ok) {
    // Content-addressed file already exists on GitHub; skip redundant upload
    return;
  }
  if (checkRes.status !== 404) {
    console.error(`[api/logs] Artwork existence check failed with status ${checkRes.status}`);
    throw makeHttpError(502, 'Failed to check existing artwork');
  }

  const putUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${artPath}`;
  const putRes = await fetch(putUrl, {
    method: 'PUT',
    headers: makeGitHubHeaders(cfg, 'application/vnd.github+json', {
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify({
      message: `chore(artworks): store exhibition artwork ${filename} [skip ci]`,
      content: buf.toString('base64'),
      branch: cfg.branch,
    }),
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  });

  if (putRes.ok) return;

  // Handle benign race where another device uploaded the exact same SHA-256 artwork concurrently
  if (putRes.status === 409 || putRes.status === 422) {
    const recheckRes = await fetch(checkUrl, {
      headers: makeGitHubHeaders(cfg, 'application/vnd.github+json'),
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
    if (recheckRes.ok) return;
  }

  console.error(`[api/logs] Artwork upload failed with status ${putRes.status}`);
  throw makeHttpError(502, 'Failed to store artwork');
}

async function externalizeArtworkDataUrl(dataUrl, uploadFn, seenInReq) {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
    throw makeHttpError(400, 'Invalid artwork URL');
  }

  const trimmed = dataUrl.trim();
  if (ARTWORK_URL_RE.test(trimmed)) {
    return trimmed;
  }

  const match = trimmed.match(DATA_URL_RE);
  if (!match) {
    throw makeHttpError(400, 'Unsupported artwork URL scheme');
  }

  const subtype = match[1];
  const ext = subtype === 'jpeg' ? 'jpg' : subtype;
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');

  if (buf.length === 0 || buf.length > MAX_ARTWORK_BYTES) {
    throw makeHttpError(400, 'Invalid or oversized artwork image');
  }

  const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
  const filename = `art_${hash}.${ext}`;
  const url = `/api/logs?artwork=${filename}`;

  if (!seenInReq.has(filename)) {
    await uploadFn(filename, buf);
    seenInReq.set(filename, url);
  }
  return url;
}

async function sanitizeArtworkObj(rawArt, externalizeFn) {
  if (!rawArt || typeof rawArt !== 'object' || Array.isArray(rawArt)) {
    throw makeHttpError(400, 'Invalid artwork object');
  }
  const out = {};
  if (rawArt.name !== undefined) {
    out.name = String(rawArt.name).slice(0, 120);
  }
  if (rawArt.origW !== undefined) {
    if (typeof rawArt.origW !== 'number' || !Number.isFinite(rawArt.origW) || rawArt.origW <= 0) {
      throw makeHttpError(400, 'Invalid artwork origW');
    }
    out.origW = Math.round(rawArt.origW);
  }
  if (rawArt.origH !== undefined) {
    if (typeof rawArt.origH !== 'number' || !Number.isFinite(rawArt.origH) || rawArt.origH <= 0) {
      throw makeHttpError(400, 'Invalid artwork origH');
    }
    out.origH = Math.round(rawArt.origH);
  }
  if (typeof rawArt.isDraft === 'boolean') out.isDraft = rawArt.isDraft;
  if (typeof rawArt.isDraftCrop === 'boolean') out.isDraftCrop = rawArt.isDraftCrop;
  if (typeof rawArt.draft === 'boolean') out.draft = rawArt.draft;
  if (typeof rawArt.fitMode === 'string') out.fitMode = rawArt.fitMode.slice(0, 32);
  if (rawArt.dataUrl !== undefined) {
    out.dataUrl = await externalizeFn(rawArt.dataUrl);
  }
  return out;
}

function sanitizeVec3(v, fieldName) {
  if (Array.isArray(v)) {
    if (v.length !== 3 || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) {
      throw makeHttpError(400, `Invalid camera bookmark ${fieldName}`);
    }
    return [v[0], v[1], v[2]];
  }
  if (v && typeof v === 'object') {
    if (
      typeof v.x !== 'number' ||
      !Number.isFinite(v.x) ||
      typeof v.y !== 'number' ||
      !Number.isFinite(v.y) ||
      typeof v.z !== 'number' ||
      !Number.isFinite(v.z)
    ) {
      throw makeHttpError(400, `Invalid camera bookmark ${fieldName}`);
    }
    return { x: v.x, y: v.y, z: v.z };
  }
  throw makeHttpError(400, `Invalid camera bookmark ${fieldName}`);
}

function sanitizeCameraBookmarks(rawBookmarks) {
  if (rawBookmarks === undefined || rawBookmarks === null) return undefined;
  if (!Array.isArray(rawBookmarks)) {
    throw makeHttpError(400, 'Invalid cameraBookmarks array');
  }
  if (rawBookmarks.length > MAX_CAMERA_BOOKMARKS) {
    throw makeHttpError(400, `Too many cameraBookmarks (max ${MAX_CAMERA_BOOKMARKS})`);
  }
  const bookmarks = [];
  for (const bm of rawBookmarks) {
    if (!bm || typeof bm !== 'object' || Array.isArray(bm)) {
      throw makeHttpError(400, 'Invalid camera bookmark entry');
    }
    const pos = sanitizeVec3(bm.pos, 'pos');
    const target = sanitizeVec3(bm.target, 'target');
    if (typeof bm.fov !== 'number' || !Number.isFinite(bm.fov) || bm.fov < 10 || bm.fov > 120) {
      throw makeHttpError(400, 'Invalid camera bookmark fov');
    }
    const cleaned = { pos, target, fov: bm.fov };
    if (bm.id !== undefined && bm.id !== null && bm.id !== '') {
      if (typeof bm.id !== 'string' || !SAFE_ID_RE.test(bm.id)) {
        throw makeHttpError(400, 'Invalid camera bookmark id');
      }
      cleaned.id = bm.id;
    }
    if (typeof bm.name === 'string') {
      cleaned.name = bm.name.trim().slice(0, MAX_CUSTOM_NAME_LEN);
    }
    if (typeof bm.label === 'string') {
      cleaned.label = bm.label.trim().slice(0, MAX_CUSTOM_NAME_LEN);
    }
    bookmarks.push(cleaned);
  }
  return bookmarks;
}

async function sanitizeAndExternalizeVersion(rawVersion, device, nowIso, uploadFn) {
  if (!rawVersion || typeof rawVersion !== 'object' || Array.isArray(rawVersion)) {
    throw makeHttpError(400, 'Invalid version payload');
  }

  let versionId;
  if (rawVersion.id !== undefined && rawVersion.id !== null && rawVersion.id !== '') {
    if (typeof rawVersion.id !== 'string' || !SAFE_ID_RE.test(rawVersion.id)) {
      throw makeHttpError(400, 'Invalid version id');
    }
    versionId = rawVersion.id;
  } else {
    versionId = generateId('ver');
  }

  if (rawVersion.items !== undefined && !Array.isArray(rawVersion.items)) {
    throw makeHttpError(400, 'Invalid items array');
  }
  const rawItems = Array.isArray(rawVersion.items) ? rawVersion.items : [];
  if (rawItems.length > MAX_ITEMS_PER_VERSION) {
    throw makeHttpError(400, `Too many items (max ${MAX_ITEMS_PER_VERSION})`);
  }

  const seenInReq = new Map();
  const items = [];

  for (const item of rawItems) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw makeHttpError(400, 'Invalid item');
    }
    if (typeof item.type !== 'string' || !ALLOWED_ITEM_TYPES.has(item.type)) {
      throw makeHttpError(400, 'Unsupported item type');
    }
    if (
      typeof item.x !== 'number' ||
      !Number.isFinite(item.x) ||
      typeof item.z !== 'number' ||
      !Number.isFinite(item.z) ||
      typeof item.rotDeg !== 'number' ||
      !Number.isFinite(item.rotDeg)
    ) {
      throw makeHttpError(400, 'Invalid item coordinates');
    }

    const cleaned = {
      type: item.type,
      x: item.x,
      z: item.z,
      rotDeg: item.rotDeg,
      locked: Boolean(item.locked),
    };

    if (item.seqNum !== undefined && item.seqNum !== null) {
      if (typeof item.seqNum !== 'number' || !Number.isFinite(item.seqNum) || item.seqNum < 1) {
        throw makeHttpError(400, 'Invalid item seqNum');
      }
      cleaned.seqNum = Math.floor(item.seqNum);
    }

    if (item.customName !== undefined && item.customName !== null) {
      if (typeof item.customName !== 'string') {
        throw makeHttpError(400, 'Invalid item customName');
      }
      const trimmedName = item.customName.trim().slice(0, MAX_CUSTOM_NAME_LEN);
      if (trimmedName) {
        cleaned.customName = trimmedName;
      }
    }

    if (item.artwork !== undefined && item.artwork !== null) {
      cleaned.artwork = await sanitizeArtworkObj(item.artwork, (url) =>
        externalizeArtworkDataUrl(url, uploadFn, seenInReq)
      );
    }
    items.push(cleaned);
  }

  const rawArtworks =
    rawVersion.artworks && typeof rawVersion.artworks === 'object' && !Array.isArray(rawVersion.artworks)
      ? rawVersion.artworks
      : {};
  const artworks = {};

  for (const [key, artObj] of Object.entries(rawArtworks)) {
    if (!ALLOWED_ITEM_TYPES.has(key)) {
      throw makeHttpError(400, 'Unsupported artwork key');
    }
    artworks[key] = await sanitizeArtworkObj(artObj, (url) =>
      externalizeArtworkDataUrl(url, uploadFn, seenInReq)
    );
  }

  const cameraBookmarks = sanitizeCameraBookmarks(rawVersion.cameraBookmarks);
  const name = String(rawVersion.name || 'บันทึกจัดวาง').trim().slice(0, 80) || 'บันทึกจัดวาง';
  const createdAt =
    typeof rawVersion.createdAt === 'string' && rawVersion.createdAt
      ? rawVersion.createdAt.slice(0, 40)
      : nowIso;

  const result = {
    id: versionId,
    name,
    createdAt,
    device,
    items,
    artworks,
  };
  if (cameraBookmarks !== undefined) {
    result.cameraBookmarks = cameraBookmarks;
  }
  return result;
}

async function writeGitHubFile(cfg, data, sha, commitMessage) {
  if (!cfg.token) {
    throw makeHttpError(503, 'Cloud storage is not configured for writing');
  }
  const apiUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${FILE_PATH}`;
  const contentBase64 = Buffer.from(JSON.stringify(data, null, 2) + '\n', 'utf8').toString('base64');

  const body = {
    message: commitMessage,
    content: contentBase64,
    branch: cfg.branch,
  };
  if (sha) body.sha = sha;

  const res = await fetch(apiUrl, {
    method: 'PUT',
    headers: makeGitHubHeaders(cfg, 'application/vnd.github+json', {
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  });

  if (!res.ok) {
    if (res.status === 409 || res.status === 422) {
      throw makeHttpError(res.status, 'Conflict writing layout logs');
    }
    console.error(`[api/logs] GitHub write failed with status ${res.status}`);
    throw makeHttpError(502, 'Failed to write layout logs');
  }
  return res.json();
}

async function withShaRetry(operation, maxAttempts = MAX_SHA_RETRY_ATTEMPTS) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      const isConflict = err?.status === 409 || err?.status === 422;
      if (isConflict && attempt < maxAttempts) {
        const delayMs = 150 + Math.floor(Math.random() * 251);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      if (isConflict) {
        throw makeHttpError(409, 'Conflict updating layout logs, please retry');
      }
      throw err;
    }
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const originAllowed = applyCorsAndSecurityHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(originAllowed ? 204 : 403).end();
  }

  if (!originAllowed && (req.method === 'POST' || req.method === 'DELETE')) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }

  const cfg = getRepoConfig();

  try {
    if (req.method === 'GET') {
      const artworkParam = getQueryParam(req, 'artwork');
      if (artworkParam !== undefined) {
        const filename = String(artworkParam);
        if (!ARTWORK_FILENAME_RE.test(filename)) {
          return res.status(400).json({ ok: false, error: 'Invalid artwork filename' });
        }
        const buf = await readGitHubArtwork(cfg, filename);
        if (!buf) {
          return res.status(404).json({ ok: false, error: 'Artwork not found' });
        }
        const ext = filename.split('.').pop().toLowerCase();
        res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).send(buf);
      }

      const { data } = await readGitHubFile(cfg);
      return res.status(200).json({
        ok: true,
        writable: Boolean(cfg.token),
        ...data,
      });
    }

    if (req.method === 'POST') {
      let body;
      try {
        if (typeof req.body === 'string') {
          body = req.body.trim() ? JSON.parse(req.body) : {};
        } else if (req.body && typeof req.body === 'object') {
          body = req.body;
        } else {
          body = {};
        }
      } catch {
        return res.status(400).json({ ok: false, error: 'Malformed JSON body' });
      }

      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
      }

      const nowIso = new Date().toISOString();
      const device = String(body.device || 'Web').slice(0, 40);

      if (body.type === 'save_version' && body.version && typeof body.version === 'object') {
        const sanitizedVersion = await sanitizeAndExternalizeVersion(
          body.version,
          device,
          nowIso,
          (filename, buf) => ensureGitHubArtworkUploaded(cfg, filename, buf)
        );

        const savedData = await withShaRetry(async () => {
          const { data, sha } = await readGitHubFile(cfg);
          data.versions = [
            sanitizedVersion,
            ...data.versions.filter((x) => x.id !== sanitizedVersion.id),
          ].slice(0, 25);
          data.logs.unshift({
            id: generateId('log'),
            timestamp: nowIso,
            action: 'save_version',
            device,
            summary: `บันทึก "${sanitizedVersion.name}" (${sanitizedVersion.items.length} ชิ้น)`,
          });
          data.logs = data.logs.slice(0, 80);
          data.updatedAt = nowIso;

          await writeGitHubFile(
            cfg,
            data,
            sha,
            `chore(logs): update exhibition layout log (${device}) [skip ci]`
          );
          return data;
        });

        return res.status(200).json({ ok: true, writable: true, ...savedData });
      }

      if (body.type === 'pin_version') {
        let nextPinnedId = null;
        if (body.versionId !== null && body.versionId !== undefined && body.versionId !== '') {
          if (typeof body.versionId !== 'string' || !SAFE_ID_RE.test(body.versionId)) {
            return res.status(400).json({ ok: false, error: 'Invalid versionId' });
          }
          nextPinnedId = body.versionId;
        }

        const savedData = await withShaRetry(async () => {
          const { data, sha } = await readGitHubFile(cfg);
          let logSummary = 'ยกเลิกการปักหมุดเวอร์ชันค่าเริ่มต้น';
          let logAction = 'unpin_version';

          if (nextPinnedId !== null) {
            const target = data.versions.find((v) => v.id === nextPinnedId);
            if (!target) {
              throw makeHttpError(404, 'Version not found');
            }
            logSummary = `ปักหมุด "${target.name}" เป็นค่าเริ่มต้น`;
            logAction = 'pin_version';
          }

          data.pinnedVersionId = nextPinnedId;
          data.logs.unshift({
            id: generateId('log'),
            timestamp: nowIso,
            action: logAction,
            device,
            summary: logSummary,
          });
          data.logs = data.logs.slice(0, 80);
          data.updatedAt = nowIso;

          await writeGitHubFile(
            cfg,
            data,
            sha,
            `chore(logs): ${logAction} (${device}) [skip ci]`
          );
          return data;
        });

        return res.status(200).json({ ok: true, writable: true, ...savedData });
      }

      if (body.type === 'log_event' && body.summary) {
        const action = String(body.action || 'event').slice(0, 32);
        const summary = String(body.summary).slice(0, 200);

        const savedData = await withShaRetry(async () => {
          const { data, sha } = await readGitHubFile(cfg);
          data.logs.unshift({
            id: generateId('log'),
            timestamp: nowIso,
            action,
            device,
            summary,
          });
          data.logs = data.logs.slice(0, 80);
          data.updatedAt = nowIso;

          await writeGitHubFile(
            cfg,
            data,
            sha,
            `chore(logs): update exhibition layout log (${device}) [skip ci]`
          );
          return data;
        });

        return res.status(200).json({ ok: true, writable: true, ...savedData });
      }

      return res.status(400).json({ ok: false, error: 'Invalid payload' });
    }

    if (req.method === 'DELETE') {
      const id = getQueryParam(req, 'id');
      if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) {
        return res.status(400).json({ ok: false, error: 'Invalid or missing id' });
      }
      const rawDevice = getQueryParam(req, 'device');
      const device = String(rawDevice || 'Web').slice(0, 40);

      const updatedData = await withShaRetry(async () => {
        const { data, sha } = await readGitHubFile(cfg);
        const removed = data.versions.find((v) => v.id === id);
        const clearedPin = data.pinnedVersionId === id;
        if (!removed && !clearedPin) {
          // Short-circuit cleanly when ID does not exist so we never create empty commits
          return data;
        }
        data.versions = data.versions.filter((v) => v.id !== id);
        if (clearedPin) {
          data.pinnedVersionId = null;
        }
        const nowIso = new Date().toISOString();
        if (removed) {
          data.logs.unshift({
            id: generateId('log'),
            timestamp: nowIso,
            action: 'delete_version',
            device,
            summary: `ลบเวอร์ชัน "${removed.name}"`,
          });
        }
        data.logs = data.logs.slice(0, 80);
        data.updatedAt = nowIso;

        await writeGitHubFile(
          cfg,
          data,
          sha,
          `chore(logs): delete exhibition version ${id} [skip ci]`
        );
        return data;
      });

      return res.status(200).json({ ok: true, writable: Boolean(cfg.token), ...updatedData });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    const status = Number.isInteger(err?.status) ? err.status : 500;
    const safeMessage =
      status === 400 || status === 404 || status === 409 || status === 503
        ? err.message
        : 'Storage service error';
    if (status >= 500) {
      console.error(`[api/logs] Unhandled error (${status}):`, err?.message || 'unknown');
    }
    return res.status(status).json({
      ok: false,
      error: safeMessage,
    });
  }
}

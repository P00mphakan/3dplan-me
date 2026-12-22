import { defineConfig } from 'vite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const LOCAL_LOG_FILE = path.resolve(process.cwd(), 'data/layout-logs.json');
const LOCAL_ARTWORKS_DIR = path.resolve(process.cwd(), 'data/artworks');
const MAX_BODY_BYTES = 12 * 1024 * 1024;
const MAX_ARTWORK_BYTES = 4 * 1024 * 1024;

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
  'board_cutout',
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

function defaultStore() {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    pinnedVersionId: null,
    versions: [],
    logs: [],
  };
}

function readLocalLogs() {
  if (!fs.existsSync(LOCAL_LOG_FILE)) {
    return defaultStore();
  }
  const raw = fs.readFileSync(LOCAL_LOG_FILE, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw makeHttpError(500, 'Stored local layout log data is corrupted');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw makeHttpError(500, 'Stored local layout log data is invalid');
  }
  return {
    schemaVersion: 1,
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    pinnedVersionId:
      typeof parsed.pinnedVersionId === 'string' && SAFE_ID_RE.test(parsed.pinnedVersionId)
        ? parsed.pinnedVersionId
        : null,
    versions: Array.isArray(parsed.versions) ? parsed.versions : [],
    logs: Array.isArray(parsed.logs) ? parsed.logs : [],
  };
}

function writeLocalLogs(data) {
  fs.mkdirSync(path.dirname(LOCAL_LOG_FILE), { recursive: true });
  fs.writeFileSync(LOCAL_LOG_FILE, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function writeLocalArtwork(filename, buf) {
  fs.mkdirSync(LOCAL_ARTWORKS_DIR, { recursive: true });
  const dest = path.resolve(LOCAL_ARTWORKS_DIR, filename);
  if (!dest.startsWith(LOCAL_ARTWORKS_DIR + path.sep)) {
    throw makeHttpError(400, 'Invalid artwork filename');
  }
  if (!fs.existsSync(dest)) {
    fs.writeFileSync(dest, buf);
  }
}

function externalizeLocalDataUrl(dataUrl) {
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
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buf.length === 0 || buf.length > MAX_ARTWORK_BYTES) {
    throw makeHttpError(400, 'Invalid or oversized artwork image');
  }
  const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
  const filename = `art_${hash}.${ext}`;
  writeLocalArtwork(filename, buf);
  return `/api/logs?artwork=${filename}`;
}

function sanitizeLocalArtworkObj(rawArt) {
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
    out.dataUrl = externalizeLocalDataUrl(rawArt.dataUrl);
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

function sanitizeAndExternalizeLocalVersion(rawVersion, device, nowIso) {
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
    versionId = `ver_${crypto.randomUUID()}`;
  }

  if (rawVersion.items !== undefined && !Array.isArray(rawVersion.items)) {
    throw makeHttpError(400, 'Invalid items array');
  }
  const rawItems = Array.isArray(rawVersion.items) ? rawVersion.items : [];
  if (rawItems.length > MAX_ITEMS_PER_VERSION) {
    throw makeHttpError(400, `Too many items (max ${MAX_ITEMS_PER_VERSION})`);
  }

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
      cleaned.artwork = sanitizeLocalArtworkObj(item.artwork);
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
    artworks[key] = sanitizeLocalArtworkObj(artObj);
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

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function attachLogsMiddleware(server) {
  server.middlewares.use('/api/logs', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const originAllowed = applyCorsAndSecurityHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.statusCode = originAllowed ? 204 : 403;
      res.end();
      return;
    }

    if (!['GET', 'POST', 'DELETE'].includes(req.method)) return next();

    if (!originAllowed && (req.method === 'POST' || req.method === 'DELETE')) {
      return sendJson(res, 403, { ok: false, error: 'Origin not allowed' });
    }

    const urlObj = new URL(req.url || '/', 'http://localhost');

    if (req.method === 'GET') {
      try {
        const artworkParam = urlObj.searchParams.get('artwork');
        if (artworkParam !== null) {
          if (!ARTWORK_FILENAME_RE.test(artworkParam)) {
            return sendJson(res, 400, { ok: false, error: 'Invalid artwork filename' });
          }
          const artPath = path.resolve(LOCAL_ARTWORKS_DIR, artworkParam);
          if (!artPath.startsWith(LOCAL_ARTWORKS_DIR + path.sep) || !fs.existsSync(artPath)) {
            return sendJson(res, 404, { ok: false, error: 'Artwork not found' });
          }
          const ext = artworkParam.split('.').pop().toLowerCase();
          const buf = fs.readFileSync(artPath);
          res.statusCode = 200;
          res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream');
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.end(buf);
          return;
        }

        const data = readLocalLogs();
        return sendJson(res, 200, { ok: true, writable: true, mode: 'local', ...data });
      } catch (err) {
        const status = Number.isInteger(err?.status) ? err.status : 500;
        return sendJson(res, status, {
          ok: false,
          error: status === 400 ? err.message : 'Storage service error',
        });
      }
    }

    if (req.method === 'DELETE') {
      try {
        const id = urlObj.searchParams.get('id');
        if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid or missing id' });
        }
        const device = String(urlObj.searchParams.get('device') || 'Local').slice(0, 40);
        const data = readLocalLogs();
        const removed = data.versions.find((v) => v.id === id);
        const clearedPin = data.pinnedVersionId === id;
        if (!removed && !clearedPin) {
          return sendJson(res, 200, { ok: true, writable: true, mode: 'local', ...data });
        }
        data.versions = data.versions.filter((v) => v.id !== id);
        if (clearedPin) {
          data.pinnedVersionId = null;
        }
        const nowIso = new Date().toISOString();
        if (removed) {
          data.logs.unshift({
            id: `log_${crypto.randomUUID()}`,
            timestamp: nowIso,
            action: 'delete_version',
            device,
            summary: `ลบเวอร์ชัน "${removed.name}"`,
          });
        }
        data.logs = data.logs.slice(0, 80);
        data.updatedAt = nowIso;
        writeLocalLogs(data);
        return sendJson(res, 200, { ok: true, writable: true, mode: 'local', ...data });
      } catch (err) {
        const status = Number.isInteger(err?.status) ? err.status : 500;
        return sendJson(res, status, {
          ok: false,
          error: status === 400 || status === 404 ? err.message : 'Storage service error',
        });
      }
    }

    if (req.method === 'POST') {
      const chunks = [];
      let totalBytes = 0;
      let aborted = false;

      req.on('data', (chunk) => {
        if (aborted) return;
        totalBytes += chunk.length;
        if (totalBytes > MAX_BODY_BYTES) {
          aborted = true;
          sendJson(res, 413, { ok: false, error: 'Payload too large' });
          return;
        }
        chunks.push(chunk);
      });

      req.on('end', () => {
        if (aborted) return;
        try {
          const raw = Buffer.concat(chunks).toString('utf8');
          let body;
          try {
            body = raw.trim() ? JSON.parse(raw) : {};
          } catch {
            return sendJson(res, 400, { ok: false, error: 'Malformed JSON body' });
          }

          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return sendJson(res, 400, { ok: false, error: 'Invalid JSON payload' });
          }

          const data = readLocalLogs();
          const nowIso = new Date().toISOString();
          const device = String(body.device || 'Local').slice(0, 40);

          if (body.type === 'save_version' && body.version && typeof body.version === 'object') {
            const v = sanitizeAndExternalizeLocalVersion(body.version, device, nowIso);
            data.versions = [v, ...data.versions.filter((x) => x.id !== v.id)].slice(0, 25);
            data.logs.unshift({
              id: `log_${crypto.randomUUID()}`,
              timestamp: nowIso,
              action: 'save_version',
              device,
              summary: `บันทึก "${v.name}" (${v.items.length} ชิ้น)`,
            });
          } else if (body.type === 'pin_version') {
            let nextPinnedId = null;
            if (body.versionId !== null && body.versionId !== undefined && body.versionId !== '') {
              if (typeof body.versionId !== 'string' || !SAFE_ID_RE.test(body.versionId)) {
                return sendJson(res, 400, { ok: false, error: 'Invalid versionId' });
              }
              nextPinnedId = body.versionId;
            }

            let logSummary = 'ยกเลิกการปักหมุดเวอร์ชันค่าเริ่มต้น';
            let logAction = 'unpin_version';
            if (nextPinnedId !== null) {
              const target = data.versions.find((v) => v.id === nextPinnedId);
              if (!target) {
                return sendJson(res, 404, { ok: false, error: 'Version not found' });
              }
              logSummary = `ปักหมุด "${target.name}" เป็นค่าเริ่มต้น`;
              logAction = 'pin_version';
            }

            data.pinnedVersionId = nextPinnedId;
            data.logs.unshift({
              id: `log_${crypto.randomUUID()}`,
              timestamp: nowIso,
              action: logAction,
              device,
              summary: logSummary,
            });
          } else if (body.type === 'log_event' && body.summary) {
            data.logs.unshift({
              id: `log_${crypto.randomUUID()}`,
              timestamp: nowIso,
              action: String(body.action || 'event').slice(0, 32),
              device,
              summary: String(body.summary).slice(0, 200),
            });
          } else {
            return sendJson(res, 400, { ok: false, error: 'Invalid payload' });
          }

          data.logs = data.logs.slice(0, 80);
          data.updatedAt = nowIso;
          writeLocalLogs(data);
          return sendJson(res, 200, { ok: true, writable: true, mode: 'local', ...data });
        } catch (err) {
          const status = Number.isInteger(err?.status) ? err.status : 500;
          return sendJson(res, status, {
            ok: false,
            error: status === 400 || status === 404 ? err.message : 'Storage service error',
          });
        }
      });
    }
  });
}

function localLogsApiPlugin() {
  return {
    name: 'local-logs-api',
    configureServer(server) {
      attachLogsMiddleware(server);
    },
    configurePreviewServer(server) {
      attachLogsMiddleware(server);
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [localLogsApiPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/') || id.includes('node_modules\\three\\')) {
            return 'vendor-three';
          }
          if (id.includes('node_modules/lucide/') || id.includes('node_modules\\lucide\\')) {
            return 'vendor-ui';
          }
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
  },
});

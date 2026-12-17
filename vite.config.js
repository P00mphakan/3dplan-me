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

const MIME_BY_EXT = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function makeHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function defaultStore() {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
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

function sanitizeAndExternalizeLocalVersion(rawVersion, device, nowIso) {
  const rawItems = Array.isArray(rawVersion.items) ? rawVersion.items.slice(0, 60) : [];
  const items = [];
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const cloned = { ...item };
    if (item.artwork && typeof item.artwork === 'object' && item.artwork.dataUrl !== undefined) {
      cloned.artwork = {
        ...item.artwork,
        dataUrl: externalizeLocalDataUrl(item.artwork.dataUrl),
      };
    }
    items.push(cloned);
  }

  const rawArtworks =
    rawVersion.artworks && typeof rawVersion.artworks === 'object' && !Array.isArray(rawVersion.artworks)
      ? rawVersion.artworks
      : {};
  const artworks = {};
  for (const [key, artObj] of Object.entries(rawArtworks)) {
    if (!artObj || typeof artObj !== 'object') continue;
    if (artObj.dataUrl !== undefined) {
      artworks[key] = {
        ...artObj,
        dataUrl: externalizeLocalDataUrl(artObj.dataUrl),
      };
    } else {
      artworks[key] = { ...artObj };
    }
  }

  return {
    id: String(rawVersion.id || `ver_${crypto.randomUUID()}`).slice(0, 80),
    name: String(rawVersion.name || 'บันทึกจัดวาง').slice(0, 80),
    createdAt: rawVersion.createdAt || nowIso,
    device,
    items,
    artworks,
  };
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function attachLogsMiddleware(server) {
  server.middlewares.use('/api/logs', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    if (!['GET', 'POST', 'DELETE'].includes(req.method)) return next();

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
        if (!id) {
          return sendJson(res, 400, { ok: false, error: 'Missing id' });
        }
        const data = readLocalLogs();
        const removed = data.versions.find((v) => v.id === id);
        if (!removed) {
          return sendJson(res, 200, { ok: true, writable: true, mode: 'local', ...data });
        }
        data.versions = data.versions.filter((v) => v.id !== id);
        const nowIso = new Date().toISOString();
        data.logs.unshift({
          id: `log_${crypto.randomUUID()}`,
          timestamp: nowIso,
          action: 'delete_version',
          device: 'Local',
          summary: `ลบเวอร์ชัน "${removed.name}"`,
        });
        data.logs = data.logs.slice(0, 80);
        data.updatedAt = nowIso;
        writeLocalLogs(data);
        return sendJson(res, 200, { ok: true, writable: true, mode: 'local', ...data });
      } catch (err) {
        const status = Number.isInteger(err?.status) ? err.status : 500;
        return sendJson(res, status, {
          ok: false,
          error: status === 400 ? err.message : 'Storage service error',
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
            error: status === 400 ? err.message : 'Storage service error',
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
  base: './',
  plugins: [localLogsApiPlugin()],
  server: {
    host: true,
    port: 5173,
  },
});

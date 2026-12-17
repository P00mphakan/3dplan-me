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

async function sanitizeAndExternalizeVersion(rawVersion, device, nowIso, uploadFn) {
  const seenInReq = new Map();
  const rawItems = Array.isArray(rawVersion.items) ? rawVersion.items.slice(0, 60) : [];
  const items = [];

  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const cloned = { ...item };
    if (item.artwork && typeof item.artwork === 'object' && item.artwork.dataUrl !== undefined) {
      const nextUrl = await externalizeArtworkDataUrl(item.artwork.dataUrl, uploadFn, seenInReq);
      cloned.artwork = {
        ...item.artwork,
        dataUrl: nextUrl,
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
      const nextUrl = await externalizeArtworkDataUrl(artObj.dataUrl, uploadFn, seenInReq);
      artworks[key] = {
        ...artObj,
        dataUrl: nextUrl,
      };
    } else {
      artworks[key] = { ...artObj };
    }
  }

  return {
    id: String(rawVersion.id || generateId('ver')).slice(0, 80),
    name: String(rawVersion.name || 'บันทึกจัดวาง').slice(0, 80),
    createdAt: rawVersion.createdAt || nowIso,
    device,
    items,
    artworks,
  };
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
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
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
      if (!id) return res.status(400).json({ ok: false, error: 'Missing id' });

      const updatedData = await withShaRetry(async () => {
        const { data, sha } = await readGitHubFile(cfg);
        const removed = data.versions.find((v) => v.id === id);
        if (!removed) {
          // Short-circuit cleanly when ID does not exist so we never create empty commits
          return data;
        }
        data.versions = data.versions.filter((v) => v.id !== id);
        const nowIso = new Date().toISOString();
        data.logs.unshift({
          id: generateId('log'),
          timestamp: nowIso,
          action: 'delete_version',
          device: 'Web',
          summary: `ลบเวอร์ชัน "${removed.name}"`,
        });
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
      status === 400 || status === 409 || status === 503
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

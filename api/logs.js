/**
 * Vercel Serverless API for Cross-Device Shared Exhibition Layout Logs & Versions.
 * Persists data cleanly to `data/layout-logs.json` in the connected GitHub repository
 * using server-side environment variables:
 *   - GITHUB_TOKEN (required for writing/saving from any device)
 *   - GITHUB_OWNER (defaults to "P00mphakan")
 *   - GITHUB_REPO  (defaults to "3dplan-me")
 *   - GITHUB_BRANCH (defaults to "main")
 */

const FILE_PATH = 'data/layout-logs.json';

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

async function readGitHubFile(cfg) {
  const apiUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${FILE_PATH}?ref=${encodeURIComponent(cfg.branch)}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': '3dplan-me-vercel-api',
  };
  if (cfg.token) {
    headers.Authorization = `Bearer ${cfg.token}`;
  }

  const res = await fetch(apiUrl, { headers });
  if (res.status === 404) {
    return { data: defaultStore(), sha: null };
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub read failed (${res.status}): ${errText.slice(0, 180)}`);
  }
  const payload = await res.json();
  const decoded = Buffer.from(payload.content || '', 'base64').toString('utf8');
  let parsed;
  try {
    parsed = JSON.parse(decoded);
  } catch {
    parsed = defaultStore();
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

async function writeGitHubFile(cfg, data, sha, commitMessage) {
  if (!cfg.token) {
    throw new Error('GITHUB_TOKEN is not configured on Vercel environment');
  }
  const apiUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${FILE_PATH}`;
  const contentBase64 = Buffer.from(JSON.stringify(data, null, 2), 'utf8').toString('base64');

  const body = {
    message: commitMessage,
    content: contentBase64,
    branch: cfg.branch,
  };
  if (sha) body.sha = sha;

  const res = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
      'User-Agent': '3dplan-me-vercel-api',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub write failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  return res.json();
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
      const { data } = await readGitHubFile(cfg);
      return res.status(200).json({
        ok: true,
        writable: Boolean(cfg.token),
        ...data,
      });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const { data, sha } = await readGitHubFile(cfg);

      const nowIso = new Date().toISOString();
      const device = String(body.device || 'Web').slice(0, 40);

      if (body.type === 'save_version' && body.version) {
        const v = {
          id: String(body.version.id || `ver_${Date.now()}`),
          name: String(body.version.name || 'บันทึกจัดวาง').slice(0, 80),
          createdAt: body.version.createdAt || nowIso,
          device,
          items: Array.isArray(body.version.items) ? body.version.items.slice(0, 60) : [],
          artworks: body.version.artworks && typeof body.version.artworks === 'object' ? body.version.artworks : {},
        };
        data.versions = [v, ...data.versions.filter((x) => x.id !== v.id)].slice(0, 25);
        data.logs.unshift({
          id: `log_${Date.now()}`,
          timestamp: nowIso,
          action: 'save_version',
          device,
          summary: `บันทึก "${v.name}" (${v.items.length} ชิ้น)`,
        });
      } else if (body.type === 'log_event' && body.summary) {
        data.logs.unshift({
          id: `log_${Date.now()}`,
          timestamp: nowIso,
          action: String(body.action || 'event').slice(0, 32),
          device,
          summary: String(body.summary).slice(0, 200),
        });
      } else {
        return res.status(400).json({ ok: false, error: 'Invalid payload' });
      }

      data.logs = data.logs.slice(0, 80);
      data.updatedAt = nowIso;

      await writeGitHubFile(cfg, data, sha, `chore(logs): update exhibition layout log (${device})`);
      return res.status(200).json({ ok: true, writable: true, ...data });
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id;
      if (!id) return res.status(400).json({ ok: false, error: 'Missing id' });
      const { data, sha } = await readGitHubFile(cfg);
      const removed = data.versions.find((v) => v.id === id);
      data.versions = data.versions.filter((v) => v.id !== id);
      const nowIso = new Date().toISOString();
      if (removed) {
        data.logs.unshift({
          id: `log_${Date.now()}`,
          timestamp: nowIso,
          action: 'delete_version',
          device: 'Web',
          summary: `ลบเวอร์ชัน "${removed.name}"`,
        });
      }
      data.logs = data.logs.slice(0, 80);
      data.updatedAt = nowIso;

      await writeGitHubFile(cfg, data, sha, `chore(logs): delete exhibition version ${id}`);
      return res.status(200).json({ ok: true, writable: true, ...data });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || 'Storage error',
    });
  }
}

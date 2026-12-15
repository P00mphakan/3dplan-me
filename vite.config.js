import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const LOCAL_LOG_FILE = path.resolve(process.cwd(), 'data/layout-logs.json');

function readLocalLogs() {
  try {
    const raw = fs.readFileSync(LOCAL_LOG_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      schemaVersion: 1,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      versions: Array.isArray(parsed.versions) ? parsed.versions : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    };
  } catch {
    return { schemaVersion: 1, updatedAt: new Date().toISOString(), versions: [], logs: [] };
  }
}

function writeLocalLogs(data) {
  fs.mkdirSync(path.dirname(LOCAL_LOG_FILE), { recursive: true });
  fs.writeFileSync(LOCAL_LOG_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function localLogsApiPlugin() {
  return {
    name: 'local-logs-api',
    configureServer(server) {
      server.middlewares.use('/api/logs', (req, res, next) => {
        if (!['GET', 'POST', 'DELETE'].includes(req.method)) return next();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');

        if (req.method === 'GET') {
          const data = readLocalLogs();
          res.end(JSON.stringify({ ok: true, writable: true, mode: 'local', ...data }));
          return;
        }

        if (req.method === 'DELETE') {
          const urlObj = new URL(req.url, 'http://localhost');
          const id = urlObj.searchParams.get('id');
          const data = readLocalLogs();
          const removed = data.versions.find((v) => v.id === id);
          data.versions = data.versions.filter((v) => v.id !== id);
          const nowIso = new Date().toISOString();
          if (removed) {
            data.logs.unshift({
              id: `log_${Date.now()}`,
              timestamp: nowIso,
              action: 'delete_version',
              device: 'Local',
              summary: `ลบเวอร์ชัน "${removed.name}"`,
            });
          }
          data.logs = data.logs.slice(0, 80);
          data.updatedAt = nowIso;
          writeLocalLogs(data);
          res.end(JSON.stringify({ ok: true, writable: true, mode: 'local', ...data }));
          return;
        }

        if (req.method === 'POST') {
          let raw = '';
          req.on('data', (chunk) => {
            raw += chunk;
          });
          req.on('end', () => {
            try {
              const body = raw ? JSON.parse(raw) : {};
              const data = readLocalLogs();
              const nowIso = new Date().toISOString();
              const device = String(body.device || 'Local').slice(0, 40);

              if (body.type === 'save_version' && body.version) {
                const v = {
                  id: String(body.version.id || `ver_${Date.now()}`),
                  name: String(body.version.name || 'บันทึกจัดวาง').slice(0, 80),
                  createdAt: body.version.createdAt || nowIso,
                  device,
                  items: Array.isArray(body.version.items) ? body.version.items.slice(0, 60) : [],
                  artworks:
                    body.version.artworks && typeof body.version.artworks === 'object'
                      ? body.version.artworks
                      : {},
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
              }
              data.logs = data.logs.slice(0, 80);
              data.updatedAt = nowIso;
              writeLocalLogs(data);
              res.end(JSON.stringify({ ok: true, writable: true, mode: 'local', ...data }));
            } catch (err) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: err.message }));
            }
          });
        }
      });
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

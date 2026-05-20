// Local dev API server — runs on :3001, proxied by Vite on :3000
const http = require('http');
const path = require('path');
const fs = require('fs');

// Load .env.local into process.env
const envFile = path.join(__dirname, '.env.local');
if (fs.existsSync(envFile)) {
  fs.readFileSync(envFile, 'utf8').split('\n').forEach(line => {
    const m = line.match(/^([^#=][^=]*)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim();
  });
  console.log('[server] Loaded .env.local');
}

const routes = {
  '/api/state':   require('./api/state'),
  '/api/sheets':  require('./api/sheets'),
  '/api/claude':  require('./api/claude'),
  '/api/crud':    require('./api/crud'),
  '/api/migrate': require('./api/migrate'),
};

const server = http.createServer((req, res) => {
  const parsed = new URL(req.url, 'http://localhost:3001');
  const handler = routes[parsed.pathname];

  if (!handler) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  let body = '';
  req.on('data', chunk => { body += chunk; });
  req.on('end', async () => {
    // Attach Express-style helpers Vercel handlers expect
    req.query = Object.fromEntries(parsed.searchParams);
    try { req.body = body ? JSON.parse(body) : {}; } catch { req.body = {}; }

    let statusCode = 200;
    const origEnd = res.end.bind(res);

    res.status = (code) => { statusCode = code; return res; };
    res.json = (data) => {
      if (!res.headersSent) {
        res.writeHead(statusCode, { 'Content-Type': 'application/json' });
      }
      origEnd(JSON.stringify(data));
    };
    res.end = (data) => {
      if (!res.headersSent) res.writeHead(statusCode);
      origEnd(data || '');
    };

    try {
      await handler(req, res);
    } catch (err) {
      console.error('[server] Unhandled error:', err.message);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        origEnd(JSON.stringify({ error: err.message }));
      }
    }
  });
});

server.listen(3001, () => {
  console.log('[server] API server ready at http://localhost:3001');
  console.log('[server] Routes: /api/state, /api/sheets, /api/claude, /api/crud, /api/migrate');
});

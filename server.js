import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

// Restrict direct access to server, config, SQL, and reference Edge Function files
const BLOCKED_FILES = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/metadata.json',
  '/supabase_setup.sql',
  '/fingerprint.txt',
  '/speak.txt',
  '/README.md',
]);

app.use((req, res, next) => {
  let cleanPath;
  try {
    cleanPath = decodeURIComponent(req.path);
  } catch {
    return res.status(400).send('Bad request');
  }
  if (
    BLOCKED_FILES.has(cleanPath) ||
    cleanPath.startsWith('/.') ||
    cleanPath.startsWith('/node_modules')
  ) {
    return res.status(404).send('Not found');
  }
  if (cleanPath === '/sw.js') {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  } else if (
    cleanPath === '/' ||
    cleanPath === '/index.html' ||
    cleanPath === '/app.js' ||
    cleanPath === '/manifest.json'
  ) {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  }
  next();
});

app.use(express.static(__dirname, { index: 'index.html', etag: true, maxAge: 0 }));

app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`ZACAST SmartAttend running at http://${HOST}:${PORT}`);
});

import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

// Dedicated v1beta client for Gemini 3.8 TTS (SDK 3.x defaults to v1).
const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

app.use(express.json({ limit: '16kb' }));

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

const FIXED_PROMPTS = {
  not_found: 'Sorry, there is no record of you in this system.',
  not_open: 'Attendance is not open yet.',
  closed: 'Attendance is closed.',
  not_work_day: 'Today is not an attendance day.',
  outside: 'You are not inside the college.',
  no_location: 'Please turn on your location.',
  no_sign_in: 'You did not sign in today.',
};

app.post('/api/speak', async (req, res) => {
  if (!audioAi) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
  }
  try {
    const { type, text, name, gender } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim().slice(0, 80) : '';
    let spoken = '';

    if (typeof type === 'string' && FIXED_PROMPTS[type]) {
      spoken = FIXED_PROMPTS[type];
    } else if (typeof text === 'string' && text.trim()) {
      spoken = text.trim().slice(0, 220);
    } else if (type === 'in' && cleanName) {
      spoken = `Welcome, ${cleanName}.`;
    } else if (type === 'out' && cleanName) {
      spoken = `Goodbye, ${cleanName}.`;
    } else if (type === 'already' && cleanName) {
      spoken = `${cleanName}, you are already recorded.`;
    } else {
      return res.status(400).json({ error: 'Missing speech text.' });
    }

    const voiceName = gender === 'Male' ? 'Puck' : 'Kore';
    const style =
      type === 'in'
        ? 'Warm, cheerful, friendly, and welcoming voice'
        : type === 'out'
        ? 'Warm, pleasant, polite farewell voice'
        : type === 'already'
        ? 'Warm, gentle, reassuring voice'
        : 'Warm, calm, polite, and helpful voice';

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: spoken,
          annotations: [
            {
              type: 'speech_metadata',
              style,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'en-US',
            voice: voiceName,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      return res.status(502).json({ error: 'No audio returned from Gemini TTS.' });
    }
    return res.json({
      audio: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    });
  } catch (err) {
    console.error('Gemini TTS error:', err?.message || err);
    return res.status(502).json({ error: err?.message || 'Gemini TTS request failed.' });
  }
});

app.use(express.static(__dirname, { index: 'index.html', etag: true, maxAge: 0 }));

app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`ZACAST SmartAttend running at http://${HOST}:${PORT}`);
});

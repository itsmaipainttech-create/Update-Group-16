const db = supabase.createClient(
  'https://jynnylesdvtlsrnxsioo.supabase.co',
  'sb_publishable_T5YhNVGEJ4I0NBzGPANdDg_Sh_be6BO'
);

const $ = (id) => document.getElementById(id);
const TZ = { timeZone: 'Africa/Lagos' };
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const time = (v) =>
  v ? new Date(v).toLocaleTimeString('en-NG', { ...TZ, hour: '2-digit', minute: '2-digit' }) : '-';
const today = () => new Date().toLocaleDateString('en-CA', TZ);

let face = null;
let rows = [];
let rawStudents = [];
let rawAttendance = [];
let busy = false;
let scanCancelled = false;
let ready = null;
let audio = null;
let lastAdm = '';
let statusFilter = 'All';
let activeWorkDays = [1, 2, 3, 4, 5];
let selectedMarkStudent = null;
let editingStudentId = null;

// ===== Preferences (Sound only — English enforced) =====
localStorage.removeItem('sa_lang');
let soundOn = localStorage.getItem('sa_sound') !== 'off';

function updateSoundBtn() {
  const b = $('soundBtn');
  b.style.opacity = soundOn ? '1' : '0.5';
  b.innerHTML = soundOn
    ? '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a9 9 0 0 1 0 14"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6"/></svg>';
}

$('soundBtn').onclick = () => {
  soundOn = !soundOn;
  localStorage.setItem('sa_sound', soundOn ? 'on' : 'off');
  updateSoundBtn();
  toast(soundOn ? 'Sound on' : 'Sound muted');
};

// ===== Splash Screen & Live Clock =====
setTimeout(() => {
  $('splash').classList.add('splash-out');
  setTimeout(() => {
    $('splash').hidden = true;
  }, 520);
}, 2400);

function updateClock() {
  const now = new Date();
  $('clock').textContent = now.toLocaleTimeString('en-US', {
    ...TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  $('today').textContent = now.toLocaleDateString('en-GB', { ...TZ, dateStyle: 'medium' });
  $('weekday').textContent = now.toLocaleDateString('en-GB', { ...TZ, weekday: 'long' });
}
updateClock();
updateSoundBtn();
setInterval(updateClock, 1000);

// ===== Button Ripple Micro-Interaction =====
document.addEventListener('pointerdown', (e) => {
  const btn = e.target.closest('button');
  if (!btn || btn.disabled || btn.classList.contains('logo-btn')) return;
  const r = btn.getBoundingClientRect();
  const s = Math.max(r.width, r.height);
  const el = document.createElement('span');
  el.className = 'ripple';
  el.style.width = el.style.height = s + 'px';
  el.style.left = e.clientX - r.left - s / 2 + 'px';
  el.style.top = e.clientY - r.top - s / 2 + 'px';
  btn.appendChild(el);
  setTimeout(() => el.remove(), 600);
});

// ===== Toast & Modal Helpers (Zero native alert/confirm/prompt) =====
let toastTimer = null;
function toast(msg, kind = '') {
  const el = $('toast');
  el.textContent = msg;
  el.className = kind;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 3200);
}

function openModal(id) {
  $(id).hidden = false;
}
function closeModal(id) {
  $(id).hidden = true;
}

document.querySelectorAll('[data-close]').forEach((b) => {
  b.onclick = () => closeModal(b.dataset.close);
});
document.querySelectorAll('.modal-bg').forEach((bg) => {
  bg.onclick = (e) => {
    if (e.target === bg && bg.id !== 'confirmModal') {
      if (bg.id === 'fpRegModal') stop($('ecam'));
      bg.hidden = true;
    }
  };
});

function askConfirm(message, title = 'Confirm') {
  return new Promise((resolve) => {
    $('confirmTitle').textContent = title;
    $('confirmMsg').textContent = message;
    openModal('confirmModal');
    const finish = (val) => {
      closeModal('confirmModal');
      $('confirmYes').onclick = null;
      $('confirmNo').onclick = null;
      resolve(val);
    };
    $('confirmYes').onclick = () => finish(true);
    $('confirmNo').onclick = () => finish(false);
  });
}

// ===== PWA Install Prompt, Update Ready & Offline Detection =====
let deferredPrompt = null;
const isStandalone =
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());

function syncInstallUI() {
  if (isStandalone) {
    $('installBanner').hidden = true;
    $('pwaBadgeBtn').hidden = true;
    $('setInstallBtn').hidden = true;
    return;
  }
  const showPrompt = !!deferredPrompt || isIOS;
  $('installBanner').hidden = !showPrompt;
  $('pwaBadgeBtn').hidden = !showPrompt;
  $('setInstallBtn').hidden = !showPrompt;
}

async function triggerInstall() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      deferredPrompt = null;
      toast('App installed successfully!', 'ok');
    }
    syncInstallUI();
    return;
  }
  if (isIOS) {
    openModal('iosModal');
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  syncInstallUI();
});
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  $('installBanner').hidden = true;
  $('pwaBadgeBtn').hidden = true;
  $('setInstallBtn').hidden = true;
  toast('ZACAST SmartAttend installed!', 'ok');
});

$('installBtn').onclick = triggerInstall;
$('pwaBadgeBtn').onclick = triggerInstall;
$('setInstallBtn').onclick = triggerInstall;
syncInstallUI();

// Connectivity indicator
function syncOnline() {
  $('offlineBar').hidden = navigator.onLine;
}
window.addEventListener('online', () => {
  syncOnline();
  toast('Back online!', 'ok');
});
window.addEventListener('offline', () => {
  syncOnline();
});
syncOnline();

// Service Worker with automatic update checks & seamless apply on GitHub Pages and root hosts
let waitingWorker = null;
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let refreshing = false;

  const reloadOnce = () => {
    if (!refreshing) {
      refreshing = true;
      location.reload();
    }
  };

  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      const checkForUpdate = () => {
        if (navigator.onLine) reg.update().catch(() => {});
      };

      // Check immediately on load, when PWA comes back to foreground, on focus, and every 5 min
      checkForUpdate();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate();
      });
      window.addEventListener('focus', checkForUpdate);
      window.addEventListener('online', checkForUpdate);
      setInterval(checkForUpdate, 5 * 60 * 1000);

      if (reg.waiting) {
        waitingWorker = reg.waiting;
        if (hadController) {
          waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        } else {
          $('updateBar').hidden = false;
        }
      }
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            waitingWorker = nw;
            nw.postMessage({ type: 'SKIP_WAITING' });
            $('updateBar').hidden = false;
          }
        });
      });
    })
    .catch((e) => console.warn('SW registration failed:', e));

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) reloadOnce();
  });

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SW_UPDATED' && hadController) {
      reloadOnce();
    }
  });
}

$('reloadBtn').onclick = () => {
  if (waitingWorker) {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  } else {
    location.reload();
  }
};

// ===== Sound Effects (Web Audio API Chime) & Confetti =====
function ensureAudio() {
  if (!audio) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audio = new Ctx();
  }
  if (audio && audio.state === 'suspended') audio.resume().catch(() => {});
  return audio;
}

function playTone(type = 'ok') {
  if (!soundOn) return;
  try {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = type === 'ok' ? [523.25, 659.25, 783.99] : [300, 220];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type === 'ok' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.001, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.11 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.32);
    });
  } catch {}
}

function launchConfetti() {
  const colors = ['#0A8A12', '#35e04a', '#f4a914', '#004D2B', '#2ec4b6'];
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight * 0.25;
  for (let i = 0; i < 28; i++) {
    const el = document.createElement('span');
    el.className = 'confetti';
    el.style.left = cx + 'px';
    el.style.top = cy + 'px';
    el.style.background = colors[i % colors.length];
    const angle = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.35;
    const dist = 90 + Math.random() * 170;
    el.style.setProperty('--tx', Math.cos(angle) * dist + 'px');
    el.style.setProperty('--ty', Math.sin(angle) * dist + 140 + 'px');
    el.style.setProperty('--rot', (Math.random() - 0.5) * 720 + 'deg');
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1900);
  }
}

// ===== Face API Models & Camera =====
function models() {
  const u = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/model/';
  return (ready ||= Promise.all(
    ['tinyFaceDetector', 'faceLandmark68Net', 'faceRecognitionNet', 'ageGenderNet'].map((n) =>
      faceapi.nets[n].loadFromUri(u)
    )
  ).catch((e) => {
    ready = null;
    throw e;
  }));
}

async function camera(v) {
  v.hidden = false;
  v.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
  await v.play();
}
function stop(v) {
  v.srcObject?.getTracks().forEach((tr) => tr.stop());
  v.srcObject = null;
  v.hidden = true;
}

// Average of 3 good frames with live progress updates
async function readFace(v, onProgress) {
  const got = [];
  for (let i = 0; i < 45 && got.length < 3; i++) {
    if (scanCancelled) return null;
    const r = await faceapi
      .detectSingleFace(v, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks()
      .withAgeAndGender()
      .withFaceDescriptor();
    if (r) {
      got.push(r);
      onProgress?.(got.length, 3);
    }
    await new Promise((s) => setTimeout(s, 180));
  }
  if (got.length < 3) return null;
  return {
    data: Array.from(got[0].descriptor, (_, i) => got.reduce((a, r) => a + r.descriptor[i], 0) / 3),
    gender: got[2].gender === 'male' ? 'Male' : 'Female',
  };
}

// ===== Voice (Gemini TTS only — persistent cache & fast routing) =====
const VOICE_CACHE_NAME = 'smartattend-voice-v1';
const voiceCache = new Map();
let activeVoiceSrc = null;
// On static GitHub Pages there is no Express /api/speak route — go straight to Supabase
let localSpeakSupported = !location.hostname.endsWith('.github.io');

function wrapPcmAsWav(pcmBytes) {
  const h = new DataView(new ArrayBuffer(44));
  const w = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  h.setUint32(4, 36 + pcmBytes.length, true);
  w(8, 'WAVEfmt ');
  h.setUint32(16, 16, true);
  h.setUint16(20, 1, true);
  h.setUint16(22, 1, true);
  h.setUint32(24, 24000, true);
  h.setUint32(28, 48000, true);
  h.setUint16(32, 2, true);
  h.setUint16(34, 16, true);
  w(36, 'data');
  h.setUint32(40, pcmBytes.length, true);
  const out = new Uint8Array(44 + pcmBytes.length);
  out.set(new Uint8Array(h.buffer), 0);
  out.set(pcmBytes, 44);
  return out;
}

function voiceCacheUrl(key) {
  return `${location.origin}/__voice_cache__/${encodeURIComponent(key)}`;
}

async function readVoiceWav(key) {
  if (voiceCache.has(key)) return voiceCache.get(key);
  if (!('caches' in window)) return null;
  try {
    const cache = await caches.open(VOICE_CACHE_NAME);
    const res = await cache.match(voiceCacheUrl(key));
    if (!res) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    voiceCache.set(key, buf);
    return buf;
  } catch {
    return null;
  }
}

async function saveVoiceWav(key, wavBytes) {
  if (voiceCache.size > 40) voiceCache.delete(voiceCache.keys().next().value);
  voiceCache.set(key, wavBytes);
  if (!('caches' in window)) return;
  try {
    const cache = await caches.open(VOICE_CACHE_NAME);
    await cache.put(
      voiceCacheUrl(key),
      new Response(wavBytes, { headers: { 'Content-Type': 'audio/wav' } })
    );
  } catch {}
}

async function fetchGeminiVoice(payload) {
  // 1) Try same-origin Express /api/speak when supported
  if (localSpeakSupported) {
    try {
      const res = await fetch('./api/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.audio) return json.audio;
      } else if (res.status === 404 || res.status === 405 || res.status === 503) {
        localSpeakSupported = false;
      }
    } catch {
      localSpeakSupported = false;
    }
  }

  // 2) Supabase Edge Function "speak" (direct on GitHub Pages)
  const { data, error } = await db.functions.invoke('speak', { body: payload });
  if (error || !data?.audio) {
    throw error || new Error(data?.error || 'Gemini voice service unavailable.');
  }
  return data.audio;
}

async function getVoiceWav(type, r, text) {
  const key = `${r?.gender || 'Female'}|${type}|${text || r?.admission_number || ''}`;
  const cached = await readVoiceWav(key);
  if (cached) return cached;

  const b64 = await fetchGeminiVoice({
    type,
    text,
    name: r?.name,
    gender: r?.gender,
    admission_number: r?.admission_number,
  });
  const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const wav =
    raw.length >= 4 && String.fromCharCode(raw[0], raw[1], raw[2], raw[3]) === 'RIFF'
      ? raw
      : wrapPcmAsWav(raw);
  await saveVoiceWav(key, wav);
  return wav;
}

async function voice(type, r, text) {
  if (!soundOn || !navigator.onLine) return;
  try {
    const ctx = ensureAudio();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    const wav = await getVoiceWav(type, r, text);
    const decoded = await ctx.decodeAudioData(wav.buffer.slice(0));
    if (activeVoiceSrc) {
      try {
        activeVoiceSrc.stop();
      } catch {}
    }
    const src = ctx.createBufferSource();
    src.buffer = decoded;
    src.connect(ctx.destination);
    activeVoiceSrc = src;
    src.onended = () => {
      if (activeVoiceSrc === src) activeVoiceSrc = null;
    };
    src.start();
  } catch (e) {
    console.warn('Gemini voice unavailable:', e?.message || e);
  }
}

function prewarmVoice(type, r, text) {
  if (!soundOn || !navigator.onLine) return;
  getVoiceWav(type, r, text).catch(() => {});
}

const okSvg =
  '<svg class="mark-svg" viewBox="0 0 80 80"><circle cx="40" cy="40" r="36"/><path d="M24 41 35 52 57 29"/></svg>';
const badSvg =
  '<svg class="mark-svg" viewBox="0 0 80 80"><circle cx="40" cy="40" r="36"/><path d="M28 28 52 52M52 28 28 52"/></svg>';

const show = (html, bad) => {
  $('msg').innerHTML = html;
  $('result').classList.toggle('bad', !!bad);
  page('result');
};

const fail = (txt) => {
  playTone('bad');
  show(`${badSvg}<h2>${esc(txt)}</h2><p>Please try again or contact the admin.</p>`, true);
};

// ===== Strong Live Geofence Monitor & Auto Exit Logging =====
let geoCfg = null;
let geoWatchId = null;
let lastGeoPos = null;
let outsideStreak = 0;
let isCurrentlyOutside = false;

function calcDistMeters(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function getActiveStudent() {
  try {
    const raw = localStorage.getItem('sa_active_student');
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || obj.date !== today()) {
      localStorage.removeItem('sa_active_student');
      return null;
    }
    return obj;
  } catch {
    return null;
  }
}

function setActiveStudent(obj) {
  if (!obj) {
    localStorage.removeItem('sa_active_student');
  } else {
    localStorage.setItem('sa_active_student', JSON.stringify(obj));
  }
}

function updateGeoWarnUI(outside, dist, radius) {
  const bar = $('geoWarnBar');
  if (!bar) return;
  if (!outside) {
    bar.hidden = true;
    return;
  }
  const rounded = Math.round(dist);
  $('geoWarnTitle').textContent = `Warning: Outside college area (${rounded}m away)`;
  $('geoWarnSub').textContent = `Allowed range is ${radius}m. Please return inside the college.`;
  bar.hidden = false;
}

async function reportStudentExit(dist) {
  const active = getActiveStudent();
  if (!active || active.exitLogged || !navigator.onLine) return;
  active.exitLogged = true;
  setActiveStudent(active);
  try {
    await fp({
      step: 'markExit',
      admission_number: active.admission_number,
      distance_m: Math.round(dist),
    });
    toast(`Left college area (${Math.round(dist)}m) — exit recorded.`, 'bad');
  } catch {
    // Allow retry on next confirmed outside reading
    active.exitLogged = false;
    setActiveStudent(active);
  }
}

function handleGeoReading(pos) {
  const { latitude, longitude, accuracy = 999 } = pos.coords;
  // Ignore very noisy readings if we already have a better fix
  if (accuracy > 150 && lastGeoPos && lastGeoPos.accuracy < 80) return;
  lastGeoPos = { latitude, longitude, accuracy, ts: Date.now() };

  if (!geoCfg || geoCfg.latitude == null || geoCfg.longitude == null) {
    updateGeoWarnUI(false);
    isCurrentlyOutside = false;
    outsideStreak = 0;
    return;
  }

  const radius = Number(geoCfg.radius_m) || 300;
  const dist = calcDistMeters(latitude, longitude, geoCfg.latitude, geoCfg.longitude);

  if (dist > radius) {
    outsideStreak++;
    // Confirm outside after 2 consecutive readings (or immediately if far outside with strong GPS)
    const confirmed = outsideStreak >= 2 || (dist > radius + 50 && accuracy <= 50);
    if (confirmed) {
      updateGeoWarnUI(true, dist, radius);
      if (!isCurrentlyOutside) {
        isCurrentlyOutside = true;
        playTone('bad');
        voice('outside', null, 'Warning. You are outside the college area.');
        toast(`Warning: You are ${Math.round(dist)}m outside college area!`, 'bad');
      }
      reportStudentExit(dist);
    }
  } else {
    outsideStreak = 0;
    if (isCurrentlyOutside) {
      isCurrentlyOutside = false;
      updateGeoWarnUI(false);
      toast('Back inside college area.', 'ok');
    } else {
      updateGeoWarnUI(false);
    }
    // Re-arm exit logging if the student walks back in and leaves again later
    const active = getActiveStudent();
    if (active && active.exitLogged) {
      active.exitLogged = false;
      setActiveStudent(active);
    }
  }
}

function startLocationMonitor() {
  if (!('geolocation' in navigator)) return;
  if (geoWatchId != null) {
    navigator.geolocation.clearWatch(geoWatchId);
    geoWatchId = null;
  }
  if (!geoCfg || geoCfg.latitude == null || geoCfg.longitude == null) {
    updateGeoWarnUI(false);
    return;
  }
  geoWatchId = navigator.geolocation.watchPosition(handleGeoReading, () => {}, {
    enableHighAccuracy: true,
    maximumAge: 3000,
    timeout: 10000,
  });
}

async function loadGeoSettings() {
  try {
    const { data } = await db
      .from('settings')
      .select('latitude,longitude,radius_m')
      .eq('id', 1)
      .maybeSingle();
    if (data) {
      geoCfg = data;
      startLocationMonitor();
    }
  } catch {}
}

loadGeoSettings();
setInterval(loadGeoSettings, 5 * 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && geoCfg?.latitude != null) {
    navigator.geolocation?.getCurrentPosition(handleGeoReading, () => {}, {
      enableHighAccuracy: true,
      timeout: 5000,
      maximumAge: 2000,
    });
  }
});

const where = () =>
  new Promise((res) => {
    // Reuse fresh high-accuracy fix from live monitor for instant response
    if (lastGeoPos && Date.now() - lastGeoPos.ts < 15000 && lastGeoPos.accuracy <= 80) {
      return res({
        latitude: lastGeoPos.latitude,
        longitude: lastGeoPos.longitude,
        accuracy: lastGeoPos.accuracy,
      });
    }
    if (!navigator.geolocation) return res({});
    navigator.geolocation.getCurrentPosition(
      (p) => {
        handleGeoReading(p);
        res(p.coords);
      },
      () => res(lastGeoPos || {}),
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 10000 }
    );
  });

// ===== Sign In / Sign Out Selection =====
let action = 'in';
const pick = (a) => {
  action = a;
  $('inBtn').classList.toggle('on', a === 'in');
  $('outBtn').classList.toggle('on', a === 'out');
};
$('inBtn').onclick = () => pick('in');
$('outBtn').onclick = () => pick('out');

// Apply manifest shortcut query param (?action=in / ?action=out)
const urlAction = new URLSearchParams(location.search).get('action');
if (urlAction === 'in' || urlAction === 'out') pick(urlAction);

function outcome(r) {
  const errs = {
    not_found: 'Sorry, no record found.',
    not_open: 'Attendance is not open yet.',
    closed: 'Attendance is closed.',
    not_work_day: 'Today is not an attendance day.',
    outside: 'You are not inside the college.',
    no_location: 'Please turn on your location.',
    no_sign_in: 'You did not sign in today.',
  };
  if (errs[r.result]) {
    const errSpeech =
      r.result === 'not_found'
        ? 'Sorry, there is no record of you in this system.'
        : errs[r.result];
    voice(r.result, null, errSpeech);
    return fail(errs[r.result]);
  }
  const done = r.result === 'already';
  if (action === 'in') {
    setActiveStudent({
      admission_number: r.admission_number,
      name: r.name,
      gender: r.gender,
      date: today(),
      exitLogged: false,
    });
  } else if (action === 'out' && !done) {
    setActiveStudent(null);
  }
  const spoken = done
    ? `${r.name}, you are already recorded.`
    : action === 'in'
    ? `Welcome, ${r.name}.`
    : `Goodbye, ${r.name}.`;
  // Start loading/playing Gemini voice immediately in parallel with the UI transition
  voice(done ? 'already' : action, r, spoken);
  playTone('ok');
  if (!done) launchConfetti();
  show(
    `${okSvg}<h2>${done ? 'Already Recorded' : 'Attendance Recorded!'}</h2><div class="info">${[
      ['Name', r.name],
      ['Adm. No', r.admission_number],
      ['Department', r.department],
      ['Date', r.day + ', ' + r.date],
      ['Time in', time(r.time_in)],
      ['Time out', time(r.time_out)],
    ]
      .map((x) => `<span>${x[0]}:</span><b>${esc(x[1])}</b>`)
      .join('')}</div><h3 class="pill">Status: ${esc(r.status)}</h3><b>${
      action === 'in' ? 'Welcome to ZACAST!' : 'Goodbye!'
    }</b>`
  );
  // Pre-warm Sign Out clip in the background so signing out later speaks instantly
  if (!done && action === 'in') {
    setTimeout(() => prewarmVoice('out', r, `Goodbye, ${r.name}.`), 1200);
  }
}

// ===== Face Attendance =====
function setScanProgress(msg, pct) {
  if ($('scanStatus')) $('scanStatus').textContent = msg;
  if ($('scanBar')) $('scanBar').style.width = pct + '%';
}

async function attend() {
  if (busy) return;
  busy = true;
  scanCancelled = false;
  ensureAudio();
  try {
    page('scanPage');
    setScanProgress('Opening camera...', 10);
    await camera($('cam'));
    setScanProgress('Loading face model...', 28);
    await models();
    setScanProgress('Looking for face...', 42);
    const [f, pos] = await Promise.all([
      readFace($('cam'), (got, total) => {
        setScanProgress(`Hold still — frame ${got}/${total}`, 42 + (got / total) * 42);
      }),
      where(),
    ]);
    if (scanCancelled) {
      page('home');
      return;
    }
    if (!f) return fail('No face seen. Use good light.');
    setScanProgress('Verifying attendance...', 94);
    const { data: r, error } = await db.rpc('record_face', {
      p_face: f.data,
      p_action: action,
      p_lat: pos.latitude ?? null,
      p_lng: pos.longitude ?? null,
    });
    if (error) throw error;
    outcome(r);
  } catch (e) {
    console.error(e);
    if (!scanCancelled) fail('Something went wrong. Check camera and internet.');
  } finally {
    stop($('cam'));
    busy = false;
  }
}

$('faceBtn').onclick = attend;
$('cancelScan').onclick = () => {
  scanCancelled = true;
  stop($('cam'));
  busy = false;
  page('home');
};

// ===== Fingerprint (WebAuthn) =====
async function fp(body) {
  if (!navigator.onLine) {
    throw new Error('No internet connection. Fingerprint requires internet.');
  }
  const { data, error } = await db.functions.invoke('fingerprint', { body });
  if (error || data?.error) {
    let msg = data?.error || '';
    if (!msg && error?.context) {
      if (error.context.status === 404) {
        msg = 'Fingerprint function is not deployed on Supabase yet.';
      } else {
        try {
          const j = await error.context.json();
          if (j?.code === 'NOT_FOUND') {
            msg = 'Fingerprint function is not deployed on Supabase yet.';
          } else if (j?.error) {
            msg = j.error;
          }
        } catch {}
      }
    }
    throw new Error(msg || 'Fingerprint server not reached.');
  }
  return data;
}

$('fpBtn').onclick = async () => {
  if (busy) return;
  busy = true;
  ensureAudio();
  try {
    toast('Touch fingerprint sensor...');
    // Start GPS lookup right away in parallel with WebAuthn instead of waiting after
    const posPromise = where();
    const { options, id } = await fp({ step: 'authOptions' });
    const response = await SimpleWebAuthnBrowser.startAuthentication({ optionsJSON: options });
    toast('Verifying attendance...');
    const pos = await posPromise;
    outcome(
      await fp({
        step: 'authVerify',
        id,
        response,
        action,
        lat: pos.latitude ?? null,
        lng: pos.longitude ?? null,
      })
    );
  } catch (e) {
    console.error(e);
    fail(
      e.name === 'NotAllowedError'
        ? 'Fingerprint cancelled or not registered on this phone.'
        : e.message
    );
  } finally {
    busy = false;
  }
};

// ===== Self-Service New Student Setup (No referral code — Name check -> Face + Fingerprint) =====
let enrollStudent = null;

function setEnrollStep(step) {
  $('enrollStep1').hidden = step !== 1;
  $('enrollStep2').hidden = step !== 2;
  if (step !== 2) stop($('ecam'));
}

function updateEnrollBadges() {
  if (!enrollStudent) return;
  const f = $('enrollFaceBadge');
  f.textContent = enrollStudent.hasFace ? 'Face Photo: Saved ✓' : 'Face Photo: Not set';
  f.classList.toggle('ok', !!enrollStudent.hasFace);
  const p = $('enrollFpBadge');
  p.textContent = enrollStudent.hasFingerprint ? 'Fingerprint: Registered ✓' : 'Fingerprint: Not set';
  p.classList.toggle('ok', !!enrollStudent.hasFingerprint);
  $('enrollFaceBtn').textContent = enrollStudent.hasFace
    ? 'Update Face & Photo'
    : 'Capture Face & Photo';
  $('enrollFpBtn').textContent = enrollStudent.hasFingerprint
    ? 'Update Fingerprint'
    : 'Register Fingerprint';
}

function openEnrollStep2(stu) {
  enrollStudent = stu;
  $('enrollName').textContent = stu.full_name;
  $('enrollMeta').textContent = `${stu.admission_number} • ${stu.department}${stu.level ? ' • ' + stu.level : ''}`;
  const av = $('enrollAvatar');
  if (stu.photo) {
    av.outerHTML = `<img id="enrollAvatar" class="enroll-avatar" src="${esc(stu.photo)}" alt="">`;
  } else {
    const initial = (stu.full_name || 'Z').trim().charAt(0).toUpperCase();
    av.outerHTML = `<div id="enrollAvatar" class="enroll-avatar">${esc(initial)}</div>`;
  }
  $('enrollStatus').hidden = true;
  updateEnrollBadges();
  setEnrollStep(2);
}

$('fpReg').onclick = () => {
  enrollStudent = null;
  $('enrollQuery').value = '';
  $('enrollErr').hidden = true;
  $('enrollMatches').hidden = true;
  $('enrollMatches').innerHTML = '';
  setEnrollStep(1);
  openModal('fpRegModal');
};

$('enrollCancelBtn').onclick = () => {
  stop($('ecam'));
  closeModal('fpRegModal');
};
$('enrollDoneBtn').onclick = () => {
  stop($('ecam'));
  closeModal('fpRegModal');
  toast('Setup complete! You can now sign in.', 'ok');
};
$('enrollBackBtn').onclick = () => {
  enrollStudent = null;
  $('enrollErr').hidden = true;
  $('enrollMatches').hidden = true;
  setEnrollStep(1);
};

async function runEnrollLookup() {
  const query = $('enrollQuery').value.trim();
  $('enrollErr').hidden = true;
  $('enrollMatches').hidden = true;
  if (query.length < 2) {
    $('enrollErr').textContent = 'Enter your full name or admission number.';
    $('enrollErr').hidden = false;
    return;
  }
  $('enrollFindBtn').disabled = true;
  $('enrollFindBtn').textContent = 'Checking...';
  try {
    const { students: matches } = await fp({ step: 'selfLookup', query });
    if (!matches || matches.length === 0) {
      playTone('bad');
      voice('not_found', null, 'Sorry, there is no record of you in this system.');
      $('enrollErr').textContent =
        'Sorry, your record was not found in the system. Please contact the admin.';
      $('enrollErr').hidden = false;
      return;
    }
    if (matches.length === 1) {
      playTone('ok');
      openEnrollStep2(matches[0]);
      return;
    }
    // Multiple matches — let the student pick their exact record
    $('enrollMatches').innerHTML = matches
      .map(
        (m, i) =>
          `<button type="button" class="enroll-match" data-idx="${i}"><b>${esc(m.full_name)}</b><small>${esc(m.admission_number)} • ${esc(m.department)}${m.level ? ' • ' + esc(m.level) : ''}</small></button>`
      )
      .join('');
    $('enrollMatches').hidden = false;
    $('enrollMatches').onclick = (e) => {
      const btn = e.target.closest('.enroll-match');
      if (!btn) return;
      playTone('ok');
      openEnrollStep2(matches[Number(btn.dataset.idx)]);
    };
  } catch (e) {
    playTone('bad');
    $('enrollErr').textContent = e.message || 'Could not verify student record.';
    $('enrollErr').hidden = false;
  } finally {
    $('enrollFindBtn').disabled = false;
    $('enrollFindBtn').textContent = 'Continue';
  }
}

$('enrollFindBtn').onclick = runEnrollLookup;
$('enrollQuery').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') runEnrollLookup();
});

function snapshotFromVideo(videoEl) {
  const c = document.createElement('canvas');
  const w = 240;
  const h = Math.round(((videoEl.videoHeight || 240) / (videoEl.videoWidth || 240)) * w);
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(videoEl, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.65);
}

$('enrollFaceBtn').onclick = async () => {
  if (!enrollStudent) return;
  const st = $('enrollStatus');
  st.hidden = false;
  st.textContent = 'Opening camera...';
  $('enrollFaceBtn').disabled = true;
  try {
    await camera($('ecam'));
    st.textContent = 'Loading face model...';
    await models();
    st.textContent = 'Look at the camera...';
    const captured = await readFace($('ecam'), (got, total) => {
      st.textContent = `Hold still — frame ${got}/${total}...`;
    });
    if (!captured) {
      playTone('bad');
      st.textContent = 'No face detected. Try better lighting.';
      return;
    }
    const photo = snapshotFromVideo($('ecam'));
    st.textContent = 'Saving face & photo...';
    await fp({
      step: 'selfSaveFace',
      student_id: enrollStudent.id,
      face_data: captured.data,
      photo,
      gender: captured.gender,
    });
    enrollStudent.hasFace = true;
    enrollStudent.photo = photo;
    const av = $('enrollAvatar');
    av.outerHTML = `<img id="enrollAvatar" class="enroll-avatar" src="${esc(photo)}" alt="">`;
    updateEnrollBadges();
    st.textContent = '✓ Face & photo saved successfully!';
    playTone('ok');
    toast('Face & photo saved!', 'ok');
  } catch (e) {
    playTone('bad');
    st.textContent = e.message || 'Could not save face photo.';
    toast(st.textContent, 'bad');
  } finally {
    stop($('ecam'));
    $('enrollFaceBtn').disabled = false;
  }
};

$('enrollFpBtn').onclick = async () => {
  if (!enrollStudent) return;
  const st = $('enrollStatus');
  st.hidden = false;
  st.textContent = 'Touch your phone fingerprint sensor...';
  $('enrollFpBtn').disabled = true;
  try {
    const { options, id } = await fp({ step: 'regOptionsSelf', student_id: enrollStudent.id });
    const response = await SimpleWebAuthnBrowser.startRegistration({ optionsJSON: options });
    st.textContent = 'Saving fingerprint...';
    await fp({ step: 'regVerify', id, response });
    enrollStudent.hasFingerprint = true;
    updateEnrollBadges();
    st.textContent = '✓ Fingerprint registered on this phone!';
    playTone('ok');
    toast('Fingerprint registered!', 'ok');
  } catch (e) {
    playTone('bad');
    st.textContent =
      e.name === 'NotAllowedError'
        ? 'Fingerprint cancelled or not supported on this phone.'
        : e.message || 'Fingerprint registration failed.';
    toast(st.textContent, 'bad');
  } finally {
    $('enrollFpBtn').disabled = false;
  }
};

// ===== Page Router with Smooth Enter Animation & Always-Home Default =====
const ADMIN_PAGES = ['login', 'dash', 'reg', 'rec', 'set'];
const ADMIN_IDLE_MS = 2 * 60 * 1000; // 2 minutes inactivity timeout
const ADMIN_WARN_MS = ADMIN_IDLE_MS - 15 * 1000; // 15s heads-up warning

let currentPage = 'home';
let lastAdminActivity = 0;
let idleWarnTimer = null;
let idleTimer = null;
let warnedIdle = false;

function stopAdminIdleTimer() {
  clearTimeout(idleWarnTimer);
  clearTimeout(idleTimer);
  idleWarnTimer = null;
  idleTimer = null;
  warnedIdle = false;
}

function handleAdminTimeout() {
  if (!ADMIN_PAGES.includes(currentPage)) return;
  stopAdminIdleTimer();
  if (currentPage === 'login') {
    $('pw').value = '';
    document.querySelectorAll('.modal-bg').forEach((m) => (m.hidden = true));
    toast('Inactive for 2 min — returned to Home.', 'ok');
    page('home');
  } else {
    doLogout(true);
  }
}

function resetAdminIdleTimer() {
  if (!ADMIN_PAGES.includes(currentPage)) return;
  lastAdminActivity = Date.now();
  warnedIdle = false;
  clearTimeout(idleWarnTimer);
  clearTimeout(idleTimer);
  idleWarnTimer = setTimeout(() => {
    if (!ADMIN_PAGES.includes(currentPage) || warnedIdle) return;
    warnedIdle = true;
    toast('Returning to Home in 15s due to inactivity...');
  }, ADMIN_WARN_MS);
  idleTimer = setTimeout(handleAdminTimeout, ADMIN_IDLE_MS);
}

['pointerdown', 'keydown', 'touchstart', 'input', 'change', 'scroll'].forEach((evt) => {
  document.addEventListener(
    evt,
    () => {
      if (ADMIN_PAGES.includes(currentPage)) resetAdminIdleTimer();
    },
    { passive: true, capture: true }
  );
});

// Catch idle time even if mobile browser paused timers while sleeping/backgrounded
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ADMIN_PAGES.includes(currentPage)) {
    if (lastAdminActivity && Date.now() - lastAdminActivity >= ADMIN_IDLE_MS) {
      handleAdminTimeout();
    } else {
      resetAdminIdleTimer();
    }
  }
});

function page(p) {
  currentPage = p;
  ['home', 'scanPage', 'result', 'login', 'dash', 'reg', 'rec', 'set'].forEach((x) => {
    const el = $(x);
    const active = x === p;
    el.hidden = !active;
    if (active) {
      el.classList.remove('page-in');
      void el.offsetWidth;
      el.classList.add('page-in');
    }
  });
  const a = ['dash', 'reg', 'rec', 'set'].includes(p);
  $('nav').hidden = !a;
  if (!a) stop($('rcam'));
  if (ADMIN_PAGES.includes(p)) {
    resetAdminIdleTimer();
  } else {
    stopAdminIdleTimer();
  }
  document.querySelectorAll('[data-t]').forEach((b) => b.classList.toggle('on', b.dataset.t === p));
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ===== Admin Auth & Navigation =====
async function isAdmin() {
  const { data } = await db.auth.getSession();
  if (!data.session) return false;
  return (await db.rpc('is_admin')).data === true;
}
async function refreshBtn() {
  $('adminBtn').hidden = !(await isAdmin());
}
refreshBtn();

// Always keep Student Attendance (#home) as the default page on every launch/reload
if (location.hash === '#admin') {
  history.replaceState(null, '', location.pathname + location.search);
}
page('home');

let taps = 0;
let tapTimer = null;
$('logo').onclick = () => {
  const logoEl = $('logo');
  logoEl.classList.remove('tapped');
  void logoEl.offsetWidth;
  logoEl.classList.add('tapped');
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => (taps = 0), 2500);
  taps++;
  if (taps >= 5) {
    taps = 0;
    clearTimeout(tapTimer);
    playTone('ok');
    page('login');
  } else if (taps >= 2) {
    const left = 5 - taps;
    toast(`${left} more taps for Admin`);
  }
};
document.querySelectorAll('.back').forEach((b) => (b.onclick = () => page('home')));

const must = ({ data, error }) => {
  if (error) {
    toast(error.message || 'Request failed', 'bad');
    throw error;
  }
  return data;
};

$('loginBtn').onclick = async () => {
  const email = $('em').value.trim();
  const password = $('pw').value;
  if (!email || !password) return toast('Enter email and password.', 'bad');
  $('loginBtn').disabled = true;
  try {
    must(await db.auth.signInWithPassword({ email, password }));
    $('pw').value = '';
    if (!(await isAdmin())) {
      await db.auth.signOut();
      return toast('You are not an admin.', 'bad');
    }
    refreshBtn();
    toast('Welcome back, Admin!', 'ok');
    open_();
  } catch {
  } finally {
    $('loginBtn').disabled = false;
  }
};

['em', 'pw'].forEach((id) => {
  $(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('loginBtn').click();
  });
});

async function open_() {
  page('dash');
  if (!$('day').value) $('day').value = today();
  await Promise.all([records(), students(), settings()]);
}

async function doLogout(isAutoTimeout = false) {
  stopAdminIdleTimer();
  const btns = document.querySelectorAll('.logout-act');
  btns.forEach((b) => (b.disabled = true));
  try {
    await db.auth.signOut();
  } finally {
    rows = [];
    rawStudents = [];
    rawAttendance = [];
    selectedMarkStudent = null;
    editingStudentId = null;
    document.querySelectorAll('.modal-bg').forEach((m) => (m.hidden = true));
    $('adminBtn').hidden = true;
    await refreshBtn();
    btns.forEach((b) => (b.disabled = false));
    if (isAutoTimeout === true) {
      toast('Idle for 2 min — returned to Student Attendance.', 'ok');
    } else {
      toast('Logged out — back to Student Attendance.', 'ok');
    }
    page('home');
  }
}

$('adminBtn').onclick = open_;
$('dashRecBtn').onclick = () => page('rec');
$('dashRegBtn').onclick = () => page('reg');
document.querySelectorAll('.logout-act').forEach((b) => (b.onclick = doLogout));
document.querySelectorAll('[data-t]').forEach(
  (b) => (b.onclick = () => (b.dataset.t === 'dash' ? open_() : page(b.dataset.t)))
);
document.querySelectorAll('.adm').forEach((b) => (b.onclick = open_));

// ===== Animated Counter & SVG Donut Chart =====
function animateNum(el, target) {
  const duration = 550;
  const start = performance.now();
  const step = (now) => {
    const p = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(eased * target);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function updateDonut(total, early, late, absent) {
  const safe = total || 1;
  const pEarly = (early / safe) * 100;
  const pLate = (late / safe) * 100;
  const pAbsent = (absent / safe) * 100;
  const presentPct = total ? Math.round(((early + late) / total) * 100) : 0;

  $('ratePct').textContent = presentPct + '%';
  $('arcEarly').setAttribute('stroke-dasharray', `${pEarly} ${100 - pEarly}`);
  $('arcEarly').setAttribute('stroke-dashoffset', '0');
  $('arcLate').setAttribute('stroke-dasharray', `${pLate} ${100 - pLate}`);
  $('arcLate').setAttribute('stroke-dashoffset', String(-pEarly));
  $('arcAbsent').setAttribute('stroke-dasharray', `${pAbsent} ${100 - pAbsent}`);
  $('arcAbsent').setAttribute('stroke-dashoffset', String(-(pEarly + pLate)));

  $('donutLegend').innerHTML = [
    ['Early', early, pEarly, '#0A8A12'],
    ['Late', late, pLate, '#d98200'],
    ['Absent', absent, pAbsent, '#c91c1c'],
  ]
    .map(
      ([label, count, pct, color]) =>
        `<div class="leg-row"><span class="leg-dot" style="background:${color}"></span><span style="min-width:52px">${label}</span><div class="leg-bar"><i style="background:${color};width:${pct.toFixed(1)}%"></i></div><b>${count}</b></div>`
    )
    .join('');
}

// ===== Records, Filters, Manual Override & Print/CSV =====
async function records() {
  const dayVal = $('day').value || today();
  const s = must(
    await db
      .from('students')
      .select('id,full_name,admission_number,department')
      .eq('active', true)
      .order('full_name')
  );
  const a = must(await db.from('attendance').select('*').eq('date', dayVal));
  rawAttendance = a;

  const dayLabel = new Date(dayVal + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long' });
  rows = s.map((x) => {
    const r = a.find((y) => y.student_id === x.id) || {};
    return {
      id: x.id,
      name: x.full_name,
      adm: x.admission_number,
      dep: x.department,
      date: dayVal,
      day: dayLabel,
      time_in: r.time_in || null,
      time_out: r.time_out || null,
      inStr: time(r.time_in),
      outStr: time(r.time_out),
      status: r.status || 'Absent',
      method: r.method_in || '-',
      note: r.note || '',
      attId: r.id || null,
    };
  });

  const cnt = (st) => rows.filter((r) => r.status === st).length;
  const early = cnt('Early');
  const late = cnt('Late');
  const absent = cnt('Absent');

  if (dayVal === today()) {
    updateDonut(rows.length, early, late, absent);
    $('counts').innerHTML = [
      ['Total', rows.length, 'var(--n)'],
      ['Early', early, '#0A8A12'],
      ['Late', late, '#b96f00'],
      ['Absent', absent, 'var(--r)'],
    ]
      .map(
        ([lbl, val, bg], i) =>
          `<div class="stat" style="background:${bg}">${lbl}<b id="statN${i}">0</b></div>`
      )
      .join('');
    [rows.length, early, late, absent].forEach((val, i) => animateNum($('statN' + i), val));

    const recentList = [...a]
      .sort((x, y) => String(y.time_in || '').localeCompare(String(x.time_in || '')))
      .slice(0, 6);
    $('recentCount').textContent = a.length + ' total';
    $('recent').innerHTML =
      recentList
        .map((y) => {
          const stu = s.find((x) => x.id === y.student_id);
          const leftTag = /left college/i.test(y.note || '')
            ? ' <span class="tag Left">Left College</span>'
            : '';
          return `<div class="item" style="margin:0"><span><b>${esc(stu?.full_name || 'Student')}</b><span class="method-badge">${esc(y.method_in || 'Face')}</span>${leftTag}</span><span>${time(y.time_in)} <span class="tag ${esc(y.status)}">${esc(y.status)}</span></span></div>`;
        })
        .join('') || '<p style="text-align:center;color:#5b7763;padding:8px">No attendance recorded yet today.</p>';
  }

  // Update status filter chip counts
  const chipCounts = { All: rows.length, Early: early, Late: late, Absent: absent };
  document.querySelectorAll('#statusChips .chip').forEach((c) => {
    const st = c.dataset.s;
    c.textContent = `${st} (${chipCounts[st] ?? 0})`;
  });

  if ($('printMeta')) {
    $('printMeta').textContent = `Date: ${dayLabel}, ${dayVal} • Total: ${rows.length} • Early: ${early} • Late: ${late} • Absent: ${absent}`;
  }

  draw();
}

function getFilteredRows() {
  const q = $('find').value.trim().toLowerCase();
  const dep = $('recDep').value;
  return rows.filter(
    (r) =>
      (!q || (r.name + ' ' + r.adm).toLowerCase().includes(q)) &&
      (!dep || r.dep === dep) &&
      (statusFilter === 'All' || r.status === statusFilter)
  );
}

function draw() {
  const list = getFilteredRows();
  $('recT').innerHTML =
    list
      .map((r) => {
        const leftBadge = /left college/i.test(r.note || '')
          ? '<span class="tag Left" style="margin-left:4px">Left College</span>'
          : '';
        return `<div class="item rec-item" data-sid="${r.id}"><span><b>${esc(r.name)}</b><br><small style="color:#486f54">${esc(r.adm)} • ${esc(r.dep)}</small>${r.note ? `<br><small style="color:#991b1b;font-weight:600">${esc(r.note)}</small>` : ''}</span><span>${r.inStr} to ${r.outStr}<br><span class="tag ${esc(r.status)}">${esc(r.status)}</span>${leftBadge}${r.method !== '-' ? `<span class="method-badge">${esc(r.method)}</span>` : ''}</span></div>`;
      })
      .join('') || '<p style="text-align:center;color:#5b7763;padding:12px">No students match this filter.</p>';
}

$('day').onchange = records;
$('find').oninput = draw;
$('recDep').onchange = draw;

$('statusChips').onclick = (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  statusFilter = chip.dataset.s;
  document.querySelectorAll('#statusChips .chip').forEach((c) => c.classList.toggle('on', c === chip));
  draw();
};

// Tap student record row -> Manual Override Modal
$('recT').onclick = (e) => {
  const item = e.target.closest('.rec-item');
  if (!item) return;
  const r = rows.find((x) => x.id === item.dataset.sid);
  if (!r) return;
  selectedMarkStudent = r;
  $('markTitle').textContent = r.name;
  $('markSub').textContent = `${r.adm} • ${r.date} • Current: ${r.status}`;
  $('markNote').value = r.note || '';
  openModal('markModal');
};

async function applyManualMark(status, actionType) {
  if (!selectedMarkStudent) return;
  const r = selectedMarkStudent;
  const note = $('markNote').value.trim() || null;
  try {
    if (actionType === 'clear') {
      if (r.attId) {
        must(await db.from('attendance').delete().eq('id', r.attId));
      }
      toast(`${r.name} marked Absent.`, 'ok');
    } else if (actionType === 'out') {
      if (!r.attId) {
        return toast('Student must sign in before signing out.', 'bad');
      }
      must(
        await db
          .from('attendance')
          .update({ time_out: new Date().toISOString(), method_out: 'Manual', note })
          .eq('id', r.attId)
      );
      toast(`${r.name} signed out.`, 'ok');
    } else {
      const payload = {
        student_id: r.id,
        date: r.date,
        status,
        method_in: 'Manual',
        note,
        time_in: r.time_in || new Date().toISOString(),
      };
      must(await db.from('attendance').upsert(payload, { onConflict: 'student_id,date' }));
      toast(`${r.name} marked ${status}!`, 'ok');
    }
    closeModal('markModal');
    await records();
  } catch {}
}

$('markEarlyBtn').onclick = () => applyManualMark('Early', 'in');
$('markLateBtn').onclick = () => applyManualMark('Late', 'in');
$('markOutBtn').onclick = () => applyManualMark(null, 'out');
$('markClearBtn').onclick = () => applyManualMark(null, 'clear');

const head = ['Name', 'Number', 'Department', 'Date', 'Day', 'In', 'Out', 'Status', 'Method', 'Note'];
$('csv').onclick = () => {
  const list = getFilteredRows();
  const cell = (c) => `"${String(c ?? '').replace(/^[=+\-@](?=.)/, "'$&").replace(/"/g, '""')}"`;
  const csvData = [
    head,
    ...list.map((r) => [r.name, r.adm, r.dep, r.date, r.day, r.inStr, r.outStr, r.status, r.method, r.note]),
  ]
    .map((r) => r.map(cell).join(','))
    .join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csvData], { type: 'text/csv' }));
  a.download = `attendance-${$('day').value || today()}.csv`;
  a.click();
  toast('CSV exported!', 'ok');
};

$('printBtn').onclick = () => {
  window.print();
};

// ===== Students & Departments Management =====
let cachedDeps = [];

async function students() {
  const d = must(await db.from('departments').select('id,name').order('name'));
  cachedDeps = d;
  $('deps').innerHTML = d
    .map(
      (x) =>
        `<span class="dep-chip">${esc(x.name)}<button data-dep-id="${x.id}" data-dep-name="${esc(x.name)}" title="Remove">×</button></span>`
    )
    .join('');

  const depOpts = d.map((x) => `<option>${esc(x.name)}</option>`).join('');
  $('dep').innerHTML = depOpts;
  $('edDep').innerHTML = depOpts;
  const curFilterDep = $('recDep').value;
  $('recDep').innerHTML = `<option value="">All Departments</option>` + depOpts;
  $('recDep').value = curFilterDep;

  const s = must(
    await db
      .from('students')
      .select('id,full_name,admission_number,department,gender,level,phone,active')
      .order('full_name')
  );
  rawStudents = s;
  renderStudents();
}

function renderStudents() {
  const q = $('stuFind').value.trim().toLowerCase();
  const list = rawStudents.filter(
    (x) => !q || (x.full_name + ' ' + x.admission_number + ' ' + x.department).toLowerCase().includes(q)
  );
  $('stuCount').textContent = rawStudents.length;
  $('stuT').innerHTML =
    list
      .map(
        (x) =>
          `<div class="stu-card ${x.active ? '' : 'off'}"><div class="stu-top"><div><b>${esc(x.full_name)}</b><br><small style="color:#486f54">${esc(x.admission_number)} • ${esc(x.department)}${x.level ? ' • ' + esc(x.level) : ''}</small></div><span class="tag ${x.active ? '' : 'Absent'}">${x.active ? 'Active' : 'Disabled'}</span></div><div class="stu-actions"><button class="btn-muted" data-id="${x.id}" data-edit="1">Edit</button><button class="btn-muted" data-id="${x.id}" data-fp="1">FP Code</button><button class="btn-muted" data-id="${x.id}" data-a="${x.active}">${x.active ? 'Disable' : 'Enable'}</button><button class="btn-danger" data-id="${x.id}" data-del="1">Delete</button></div></div>`
      )
      .join('') || '<p style="text-align:center;color:#5b7763;padding:12px">No students found.</p>';
}

$('stuFind').oninput = renderStudents;

function showCodeModal(code, adm) {
  $('codeSub').textContent = adm ? `Admission No: ${adm}` : '';
  $('codeVal').textContent = code;
  openModal('codeModal');
}

$('copyCodeBtn').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('codeVal').textContent);
    toast('Code copied to clipboard!', 'ok');
  } catch {
    toast('Select and copy the code manually.');
  }
};

$('stuT').onclick = async (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const { id, a, del, fp: isFp, edit } = btn.dataset;
  if (!id) return;
  const stu = rawStudents.find((x) => x.id === id);

  if (edit && stu) {
    editingStudentId = id;
    $('edNm').value = stu.full_name;
    $('edDep').value = stu.department;
    $('edSex').value = stu.gender;
    $('edLvl').value = stu.level || '';
    $('edPh').value = stu.phone || '';
    openModal('editModal');
    return;
  }

  if (isFp) {
    try {
      const { code } = await fp({ step: 'code', student_id: id });
      showCodeModal(code, stu?.admission_number);
    } catch (x) {
      toast(x.message, 'bad');
    }
    return;
  }

  if (del) {
    const ok = await askConfirm(
      `Delete ${stu?.full_name || 'this student'} and all their attendance records?`,
      'Delete Student'
    );
    if (!ok) return;
    must(await db.from('students').delete().eq('id', id));
    toast('Student deleted.', 'ok');
  } else {
    must(await db.from('students').update({ active: a !== 'true' }).eq('id', id));
    toast(a === 'true' ? 'Student disabled.' : 'Student enabled.', 'ok');
  }
  students();
  records();
};

$('editSaveBtn').onclick = async () => {
  if (!editingStudentId) return;
  const full_name = $('edNm').value.trim();
  if (!full_name) return toast('Name cannot be empty.', 'bad');
  try {
    must(
      await db
        .from('students')
        .update({
          full_name,
          department: $('edDep').value,
          gender: $('edSex').value,
          level: $('edLvl').value.trim(),
          phone: $('edPh').value.trim(),
        })
        .eq('id', editingStudentId)
    );
    closeModal('editModal');
    toast('Student updated!', 'ok');
    students();
    records();
  } catch {}
};

$('deps').onclick = async (e) => {
  const btn = e.target.closest('button[data-dep-id]');
  if (!btn) return;
  const ok = await askConfirm(`Remove department "${btn.dataset.depName}"?`, 'Remove Department');
  if (!ok) return;
  try {
    must(await db.from('departments').delete().eq('id', btn.dataset.depId));
    toast('Department removed.', 'ok');
    students();
  } catch {}
};

$('addDep').onclick = async () => {
  const name = $('newDep').value.trim();
  if (!name) return;
  try {
    must(await db.from('departments').insert({ name }));
    $('newDep').value = '';
    toast('Department added!', 'ok');
    students();
  } catch {}
};

$('scan').onclick = async () => {
  $('scan').disabled = true;
  scanCancelled = false;
  face = null;
  $('faceBadge').hidden = false;
  $('faceBadge').classList.remove('done');
  $('faceBadge').textContent = 'Opening camera...';
  $('scan').textContent = 'Scanning...';
  try {
    await camera($('rcam'));
    await models();
    $('faceBadge').textContent = 'Look at the camera...';
    face = await readFace($('rcam'), (got, total) => {
      $('faceBadge').textContent = `Captured frame ${got}/${total}...`;
    });
    if (face) {
      $('sex').value = face.gender;
      $('faceBadge').classList.add('done');
      $('faceBadge').textContent = '✓ Face captured successfully!';
      playTone('ok');
    } else {
      $('faceBadge').textContent = 'No face detected. Try better lighting.';
    }
  } catch (e) {
    console.error(e);
    $('faceBadge').textContent = 'Camera error. Check permissions.';
  }
  stop($('rcam'));
  $('scan').disabled = false;
  $('scan').textContent = face ? 'Re-capture Face' : 'Capture Face';
};

$('save').onclick = async () => {
  const v = {
    admission_number: $('adm').value.trim(),
    full_name: $('nm').value.trim(),
    department: $('dep').value,
    level: $('lvl').value.trim(),
    phone: $('ph').value.trim(),
    gender: $('sex').value,
    consent: $('ok').checked,
  };
  if (!v.admission_number || !v.full_name || !v.gender || !face || !v.consent) {
    return toast('Fill name, number, gender, capture face & tick consent.', 'bad');
  }
  try {
    must(await db.from('students').upsert({ ...v, face_data: face.data }, { onConflict: 'admission_number' }));
    playTone('ok');
    toast('Student registered!', 'ok');
    lastAdm = v.admission_number;
    face = null;
    ['adm', 'nm', 'lvl', 'ph', 'sex'].forEach((i) => ($(i).value = ''));
    $('ok').checked = false;
    $('faceBadge').hidden = true;
    $('scan').textContent = 'Capture Face';
    students();
    records();
  } catch {}
};

$('capFp').onclick = async () => {
  const number = $('adm').value.trim() || lastAdm;
  if (!number) return toast('Register the student first.', 'bad');
  const { data } = await db
    .from('students')
    .select('id')
    .eq('admission_number', number)
    .maybeSingle();
  if (!data) return toast('Register the student first.', 'bad');
  try {
    const { code } = await fp({ step: 'code', student_id: data.id });
    showCodeModal(code, number);
  } catch (e) {
    toast(e.message, 'bad');
  }
};

// ===== Settings (Times, Work Days, Face Threshold, GPS) =====
const keys = ['start_time', 'late_time', 'closing_time', 'radius_m'];
const DAY_NAMES = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [7, 'Sun'],
];

function renderWorkDays() {
  $('workDaysGrid').innerHTML = DAY_NAMES.map(
    ([num, label]) =>
      `<button type="button" class="day-btn ${activeWorkDays.includes(num) ? 'on' : ''}" data-day="${num}">${label}</button>`
  ).join('');
}

$('workDaysGrid').onclick = (e) => {
  const btn = e.target.closest('.day-btn');
  if (!btn) return;
  const d = Number(btn.dataset.day);
  if (activeWorkDays.includes(d)) {
    if (activeWorkDays.length === 1) return toast('Keep at least one attendance day.', 'bad');
    activeWorkDays = activeWorkDays.filter((x) => x !== d);
  } else {
    activeWorkDays = [...activeWorkDays, d].sort((a, b) => a - b);
  }
  renderWorkDays();
};

$('face_threshold').oninput = () => {
  $('threshVal').textContent = Number($('face_threshold').value).toFixed(2);
};

async function settings() {
  const s = must(await db.from('settings').select('*').single());
  keys.forEach((k) => ($(k).value = String(s[k]).slice(0, k === 'radius_m' ? 9 : 5)));
  $('lat').value = s.latitude ?? '';
  $('lng').value = s.longitude ?? '';
  $('loc').textContent =
    s.latitude == null ? 'Location check is currently off.' : 'Location check is active.';
  activeWorkDays = Array.isArray(s.work_days) && s.work_days.length ? s.work_days : [1, 2, 3, 4, 5];
  renderWorkDays();
  const thr = s.face_threshold ?? 0.5;
  $('face_threshold').value = thr;
  $('threshVal').textContent = Number(thr).toFixed(2);
}

$('gps').onclick = async () => {
  const p = await where();
  if (!p.latitude) return toast('Turn on device location.', 'bad');
  $('lat').value = p.latitude;
  $('lng').value = p.longitude;
  $('loc').textContent = 'Location captured. Press Save Settings.';
  toast('GPS coordinates captured!', 'ok');
};

$('noloc').onclick = () => {
  $('lat').value = $('lng').value = '';
  $('loc').textContent = 'Press Save Settings to turn location check off.';
};

$('saveSet').onclick = async () => {
  const a = $('lat').value;
  const o = $('lng').value;
  if (!a !== !o || Math.abs(Number(a)) > 90 || Math.abs(Number(o)) > 180) {
    return toast('Enter a valid latitude and longitude.', 'bad');
  }
  try {
    must(
      await db
        .from('settings')
        .update({
          ...Object.fromEntries(keys.map((k) => [k, $(k).value])),
          latitude: a ? +a : null,
          longitude: o ? +o : null,
          work_days: activeWorkDays,
          face_threshold: +$('face_threshold').value,
        })
        .eq('id', 1)
    );
    playTone('ok');
    toast('Settings saved!', 'ok');
    settings();
    loadGeoSettings();
  } catch {}
};

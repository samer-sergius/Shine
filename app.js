import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, getDocs, getDoc, addDoc, doc, updateDoc, increment, deleteDoc, query, where, writeBatch, arrayUnion, setDoc, onSnapshot, enableNetwork, limit, orderBy, getCountFromServer } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCPEMHuhGLlu-cFY8rbLRDni58dZcSjik",
    authDomain: "e3dadi-e3dadi.firebaseapp.com",
    projectId: "e3dadi-e3dadi",
    storageBucket: "e3dadi-e3dadi.firebasestorage.app",
    messagingSenderId: "503442611444",
    appId: "1:503442611444:web:19853f050ca70c763312a1"
};
const app = initializeApp(firebaseConfig);
let db;
try {
    db = initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
        experimentalAutoDetectLongPolling: true
    });
} catch {
    db = initializeFirestore(app, {
        experimentalAutoDetectLongPolling: true
    });
}

window.addEventListener('online', () => {
    enableNetwork(db).catch(() => {});
});

const CLOUDINARY_CLOUD_NAME = "oiogzcfg";
const CLOUDINARY_UPLOAD_PRESET = "e3dadi_preset";
const APP_VERSION = "V.2.15";
const DEFAULT_GITHUB_REPO = "samer-sergius/Shine";

// --- دوال تعقيم النصوص والروابط ---
function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeJsStr(str) {
    return String(str ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '\\"')
        .replace(/\r/g, '')
        .replace(/\n/g, '\\n')
        .replace(/</g, '\\x3C')
        .replace(/>/g, '\\x3E');
}

// --- نظام الرسايل المخصص ---
const customAlertModal = document.getElementById('custom-alert-modal');
const customAlertMsg = document.getElementById('custom-alert-msg');
const customAlertBtn = document.getElementById('custom-alert-ok-btn');

// --- نظام التفضيلات والأصوات الكريسماس (ShineAudio & Theme) ---
const PREFS_STORAGE_KEY = 'shine_prefs_v2';
const DEFAULT_PREFS = {
    masterEnabled: true,
    bgmEnabled: true,
    bgmVolume: 55,
    bellEnabled: true,
    fxEnabled: true,
    fxVolume: 75,
    theme: 'dark',
    snowEnabled: true,
    animationMode: 'full', // 'full', 'medium', 'off'
    touchParticleType: 'snow', // 'snow', 'stars', 'both', 'off'
    bgmTrack: 'deck_the_halls', // 'deck_the_halls', 'silent_night', 'jingle_bells', 'o_christmas_tree'
    vibrationEnabled: true
};

let activePressEl = null;
let activePressTimer = null;
let pressStartX = 0;
let pressStartY = 0;

function clearAllPressedStates(clearPop = false) {
    if (activePressTimer) {
        clearTimeout(activePressTimer);
        activePressTimer = null;
    }
    activePressEl = null;
    document.querySelectorAll('.shine-pressed').forEach(el => el.classList.remove('shine-pressed'));
    if (clearPop) {
        document.querySelectorAll('.pop-feedback').forEach(el => el.classList.remove('pop-feedback'));
    }
    const focused = document.activeElement;
    if (focused && typeof focused.blur === 'function' && focused !== document.body) {
        const tag = focused.tagName ? focused.tagName.toUpperCase() : '';
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
            focused.blur();
        }
    }
}

const HAPTIC_PATTERNS = {
    tap: 9,
    festiveTap: [12, 18, 16],
    open: [10, 22, 15],
    coin: [14, 24, 22],
    scan: [12, 20, 16],
    celebration: [18, 28, 22, 28, 42],
    warning: [26, 45, 26, 45, 34],
    error: [34, 34, 26],
    envelopeShake: [18, 32, 18],
    sparkle: 6
};
let lastMicroHapticAt = 0;

function triggerHaptic(pattern = 'tap', force = false) {
    try {
        if (!force && typeof shinePrefs !== 'undefined' && shinePrefs.vibrationEnabled === false) return;
        if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
        if (pattern === 'tap' || pattern === 'sparkle') {
            const now = Date.now();
            if (now - lastMicroHapticAt < 40) return;
            lastMicroHapticAt = now;
        }
        const resolved = typeof pattern === 'string'
            ? (HAPTIC_PATTERNS[pattern] || HAPTIC_PATTERNS.tap)
            : pattern;
        navigator.vibrate(resolved);
    } catch {}
}

function animateNumericText(el, targetValue) {
    if (!el) return;
    const to = Math.round(Number(targetValue) || 0);
    const currentRaw = parseInt(String(el.innerText || '').replace(/[^\d-]/g, ''), 10);
    const from = isNaN(currentRaw) ? to : currentRaw;
    if (el._numAnimRaf) {
        cancelAnimationFrame(el._numAnimRaf);
        el._numAnimRaf = null;
    }
    if (from === to || (shinePrefs && shinePrefs.animationMode === 'off')) {
        el.innerText = to;
        return;
    }
    const duration = shinePrefs && shinePrefs.animationMode === 'medium' ? 280 : 440;
    const start = performance.now();
    const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        el.innerText = Math.round(from + (to - from) * eased);
        if (t < 1) {
            el._numAnimRaf = requestAnimationFrame(step);
        } else {
            el._numAnimRaf = null;
            el.innerText = to;
        }
    };
    el._numAnimRaf = requestAnimationFrame(step);
}

function showShineModal(modalEl) {
    if (!modalEl) return;
    clearAllPressedStates(true);
    if (modalEl._closeTimer) {
        clearTimeout(modalEl._closeTimer);
        modalEl._closeTimer = null;
    }
    modalEl.classList.remove('modal-overlay-closing');
    const content = modalEl.querySelector('.modal-content');
    if (content) {
        content.classList.remove('modal-closing');
        void content.offsetWidth;
    }
    modalEl.style.display = 'flex';
    resetModalScroll(modalEl);
}

function closeShineModal(modalEl, callback) {
    clearAllPressedStates(true);
    if (!modalEl || modalEl.style.display === 'none') {
        if (typeof callback === 'function') callback();
        return;
    }
    if (modalEl._closeTimer) {
        clearTimeout(modalEl._closeTimer);
        modalEl._closeTimer = null;
    }
    const mode = shinePrefs.animationMode || 'full';
    if (mode === 'off') {
        modalEl.style.display = 'none';
        modalEl.classList.remove('modal-overlay-closing');
        const content = modalEl.querySelector('.modal-content');
        if (content) content.classList.remove('modal-closing');
        clearAllPressedStates(true);
        if (typeof callback === 'function') callback();
        return;
    }

    const duration = mode === 'medium' ? 190 : 260;
    const content = modalEl.querySelector('.modal-content');
    modalEl.classList.add('modal-overlay-closing');
    if (content) {
        content.classList.remove('modal-closing');
        void content.offsetWidth;
        content.classList.add('modal-closing');
    }

    modalEl._closeTimer = setTimeout(() => {
        modalEl._closeTimer = null;
        modalEl.style.display = 'none';
        modalEl.classList.remove('modal-overlay-closing');
        if (content) content.classList.remove('modal-closing');
        clearAllPressedStates(true);
        if (typeof callback === 'function') callback();
    }, duration);
}

let touchParticleInterval = null;
let touchParticleCount = 0;
let lastTouchX = 0;
let lastTouchY = 0;

function stopTouchParticleInterval() {
    clearInterval(touchParticleInterval);
    touchParticleInterval = null;
    touchParticleCount = 0;
}

document.addEventListener('pointerdown', (e) => {
    const type = shinePrefs.touchParticleType || 'snow';
    if (type === 'off') return;
    if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
    lastTouchX = e.clientX;
    lastTouchY = e.clientY;
    spawnTouchParticles(lastTouchX, lastTouchY, 6);
    triggerHaptic('sparkle');
    touchParticleCount = 0;
    clearInterval(touchParticleInterval);
    touchParticleInterval = setInterval(() => {
        touchParticleCount++;
        spawnTouchParticles(lastTouchX, lastTouchY, Math.min(20, 6 + touchParticleCount * 3));
    }, 120);
});

document.addEventListener('pointermove', (e) => {
    if (touchParticleInterval) {
        lastTouchX = e.clientX;
        lastTouchY = e.clientY;
    }
});

document.addEventListener('pointerup', stopTouchParticleInterval);
document.addEventListener('pointercancel', stopTouchParticleInterval);
window.addEventListener('blur', stopTouchParticleInterval);

function spawnTouchParticles(x, y, amount) {
    const type = shinePrefs.touchParticleType || 'snow';
    if (type === 'off') return;
    const activeCount = document.querySelectorAll('.touch-snowflake, .touch-star').length;
    if (activeCount >= 70) return;

    const snowSymbols = ['❄️', '❅', '❆', '✻', '✼'];
    const starSymbols = ['⭐', '✨', '🌟', '✦', '💫'];

    const spawnLimit = Math.min(amount, 70 - activeCount);
    for (let i = 0; i < spawnLimit; i++) {
        const el = document.createElement('div');
        let isSnow = false;
        if (type === 'snow') {
            isSnow = true;
        } else if (type === 'stars') {
            isSnow = false;
        } else { // 'both'
            isSnow = Math.random() > 0.5;
        }

        el.className = isSnow ? 'touch-snowflake' : 'touch-star';
        const symbols = isSnow ? snowSymbols : starSymbols;
        el.innerText = symbols[Math.floor(Math.random() * symbols.length)];
        el.style.left = `${x + (Math.random() * 40 - 20)}px`;
        el.style.top = `${y + (Math.random() * 40 - 20)}px`;

        const angle = Math.random() * Math.PI * 2;
        const dist = 35 + Math.random() * 95;
        const rot = `${Math.floor(Math.random() * 360)}deg`;
        el.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
        el.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
        el.style.setProperty('--rot', rot);

        document.body.appendChild(el);
        setTimeout(() => el.remove(), 850);
    }
}

function loadShinePrefs() {
    try {
        const rawV2 = localStorage.getItem(PREFS_STORAGE_KEY);
        if (rawV2) {
            const parsed = JSON.parse(rawV2);
            if (parsed.touchSnowEnabled === false && !parsed.touchParticleType) {
                parsed.touchParticleType = 'off';
            } else if (parsed.touchSnowEnabled === true && !parsed.touchParticleType) {
                parsed.touchParticleType = 'snow';
            }
            return { ...DEFAULT_PREFS, ...parsed };
        }
        const rawV1 = localStorage.getItem('shine_prefs_v1');
        if (rawV1) {
            const p1 = JSON.parse(rawV1);
            return {
                ...DEFAULT_PREFS,
                theme: p1.theme === 'light' ? 'light' : 'dark',
                snowEnabled: p1.snowEnabled !== undefined ? !!p1.snowEnabled : true,
                masterEnabled: p1.masterEnabled !== undefined ? !!p1.masterEnabled : true
            };
        }
    } catch {}
    return { ...DEFAULT_PREFS };
}

let shinePrefs = loadShinePrefs();

function saveShinePrefs() {
    try { localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(shinePrefs)); } catch {}
}

function applyThemeAndSnowPrefs() {
    if (shinePrefs.theme === 'light') {
        document.documentElement.classList.add('light-theme');
    } else {
        document.documentElement.classList.remove('light-theme');
    }
    if (document.body) {
        document.body.classList.toggle('snow-off', !shinePrefs.snowEnabled);
        document.body.classList.toggle('anim-medium', shinePrefs.animationMode === 'medium');
        document.body.classList.toggle('anim-off', shinePrefs.animationMode === 'off');
    }
}
applyThemeAndSnowPrefs();

const ShineAudio = (() => {
    let ctx = null;
    let compressor = null;
    let masterGain = null;
    let bgmGain = null;
    let fxGain = null;
    let bgmFilter = null;
    let bgmTimer = null;
    let noteStep = 0;
    let nextNoteTime = 0;
    let lastBellAt = 0;

    let noiseBuffer = null;

    function getNoiseBuffer() {
        if (!ctx) return null;
        if (!noiseBuffer) {
            const len = Math.floor(ctx.sampleRate * 0.14);
            noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = noiseBuffer.getChannelData(0);
            for (let i = 0; i < len; i++) {
                data[i] = Math.random() * 2 - 1;
            }
        }
        return noiseBuffer;
    }

    function ensureContext() {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        if (!ctx) {
            ctx = new AudioCtx();
            compressor = ctx.createDynamicsCompressor();
            compressor.threshold.value = -14;
            compressor.knee.value = 18;
            compressor.ratio.value = 4;
            compressor.attack.value = 0.005;
            compressor.release.value = 0.2;

            masterGain = ctx.createGain();
            bgmGain = ctx.createGain();
            fxGain = ctx.createGain();
            bgmFilter = ctx.createBiquadFilter();
            bgmFilter.type = 'lowpass';
            bgmFilter.frequency.value = 3400;

            bgmGain.connect(bgmFilter);
            bgmFilter.connect(masterGain);
            fxGain.connect(masterGain);
            masterGain.connect(compressor);
            compressor.connect(ctx.destination);
            syncGains();
        }
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }
        return ctx;
    }

    function syncGains() {
        if (!ctx || !masterGain || !bgmGain || !fxGain) return;
        const now = ctx.currentTime;
        const m = shinePrefs.masterEnabled ? 1 : 0;
        const bgmTarget = (shinePrefs.masterEnabled && shinePrefs.bgmEnabled)
            ? (Math.max(0, Math.min(100, shinePrefs.bgmVolume)) / 100) * 0.52
            : 0;
        const fxTarget = shinePrefs.masterEnabled
            ? (Math.max(0, Math.min(100, shinePrefs.fxVolume)) / 100) * 0.65
            : 0;
        masterGain.gain.setTargetAtTime(m, now, 0.04);
        bgmGain.gain.setTargetAtTime(bgmTarget, now, 0.06);
        fxGain.gain.setTargetAtTime(fxTarget, now, 0.03);
    }

    function playTone(freq, startTime, duration, vol = 0.28, type = 'sine', dest = fxGain) {
        if (!ctx || !dest || !freq || freq <= 0) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, startTime);

        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(vol, startTime + Math.min(0.025, duration * 0.16));
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.09, duration));

        osc.connect(gain);
        gain.connect(dest);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.08);
    }

    // صوت أوتار دافئة (Strings / Cello Pad) لمصاحبة البيانو في الخلفية
    function playStringPad(freq, startTime, duration, vol = 0.14) {
        if (!ctx || !bgmGain || !freq || freq <= 0) return;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc1.type = 'sawtooth';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, startTime);
        osc2.frequency.setValueAtTime(freq * 1.003, startTime); // warm ensemble detune

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(920, startTime);

        const attack = Math.min(0.09, duration * 0.25);
        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(vol, startTime + attack);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.18, duration * 1.15));

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(bgmGain);

        osc1.start(startTime);
        osc2.start(startTime);
        osc1.stop(startTime + duration * 1.2 + 0.08);
        osc2.stop(startTime + duration * 1.2 + 0.08);
    }

    // رنة أجراس سانتا (Sleigh Bells Shimmer) مع الإيقاع
    function playSleighBell(startTime, vol = 0.075) {
        const buf = getNoiseBuffer();
        if (!ctx || !bgmGain || !buf) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(6400, startTime);
        bp.Q.setValueAtTime(3.2, startTime);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(vol, startTime + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.12);

        src.connect(bp);
        bp.connect(gain);
        gain.connect(bgmGain);
        src.start(startTime);
        src.stop(startTime + 0.14);
    }

    function playRewardSound(force = false) {
        if (!force && (!shinePrefs.masterEnabled || !shinePrefs.fxEnabled)) return;
        const c = ensureContext();
        if (!c) return;
        const t = c.currentTime + 0.01;
        const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51, 1567.98];
        notes.forEach((f, idx) => {
            const at = t + idx * 0.07;
            playTone(f, at, idx === notes.length - 1 ? 0.72 : 0.25, 0.38, 'sine', fxGain);
            playTone(f * 1.5, at + 0.01, 0.20, 0.14, 'triangle', fxGain);
        });
    }

    function playDeductionSound(force = false) {
        if (!force && (!shinePrefs.masterEnabled || !shinePrefs.fxEnabled)) return;
        const c = ensureContext();
        if (!c) return;
        const t = c.currentTime + 0.01;
        // نغمة هادئة ومنخفضة مميزة للتنبيه بالخصم
        playTone(392.00, t, 0.24, 0.26, 'triangle', fxGain);        // G4
        playTone(349.23, t + 0.20, 0.24, 0.26, 'triangle', fxGain); // F4
        playTone(293.66, t + 0.40, 0.48, 0.28, 'triangle', fxGain); // D4
        playTone(220.00, t + 0.42, 0.50, 0.16, 'sine', fxGain);     // A3 low bed
    }

    // مقطوعات كريسماس كاملة بتوزيع غني (بيانو + أجراس سيليستا + أوتار دافئة + إيقاع أجراس سانتا)
    // f: ميلودي، b: باص/أوتار، c: هارموني أوسط، h: جرس عالي لامع، j: رنة إيقاع سانتا، d: مدة النغمة بالثانية
    const BGM_TRACKS = {
        deck_the_halls: [
            // --- Deck the Halls (Complete A-A-B-A Arrangement in G Major) ---
            // Phrase A1
            { f: 587.33, b: 196.00, c: 293.66, d: 0.44, h: 1, j: 1 }, // D5
            { f: 523.25, b: 0,      c: 0,      d: 0.20 },              // C5
            { f: 493.88, b: 246.94, c: 392.00, d: 0.32, j: 1 },        // B4
            { f: 440.00, b: 0,      c: 0,      d: 0.32 },              // A4
            { f: 392.00, b: 196.00, c: 293.66, d: 0.32, j: 1 },        // G4
            { f: 440.00, b: 0,      c: 0,      d: 0.32 },              // A4
            { f: 493.88, b: 246.94, c: 392.00, d: 0.32, j: 1 },        // B4
            { f: 392.00, b: 196.00, c: 293.66, d: 0.32 },              // G4
            { f: 440.00, b: 174.61, c: 261.63, d: 0.18, j: 1 },        // A4
            { f: 493.88, b: 0,      c: 0,      d: 0.18 },              // B4
            { f: 523.25, b: 261.63, c: 329.63, d: 0.18 },              // C5
            { f: 440.00, b: 0,      c: 0,      d: 0.18 },              // A4
            { f: 493.88, b: 246.94, c: 392.00, d: 0.44, h: 1, j: 1 }, // B4
            { f: 440.00, b: 0,      c: 0,      d: 0.20 },              // A4
            { f: 392.00, b: 196.00, c: 293.66, d: 0.32, j: 1 },        // G4
            { f: 369.99, b: 146.83, c: 220.00, d: 0.32 },              // F#4
            { f: 392.00, b: 196.00, c: 293.66, d: 0.64, h: 1, j: 1 }, // G4
            // Phrase A2
            { f: 587.33, b: 196.00, c: 293.66, d: 0.44, h: 1, j: 1 },
            { f: 523.25, b: 0,      c: 0,      d: 0.20 },
            { f: 493.88, b: 246.94, c: 392.00, d: 0.32, j: 1 },
            { f: 440.00, b: 0,      c: 0,      d: 0.32 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.32, j: 1 },
            { f: 440.00, b: 0,      c: 0,      d: 0.32 },
            { f: 493.88, b: 246.94, c: 392.00, d: 0.32, j: 1 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.32 },
            { f: 440.00, b: 174.61, c: 261.63, d: 0.18, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.18 },
            { f: 523.25, b: 261.63, c: 329.63, d: 0.18 },
            { f: 440.00, b: 0,      c: 0,      d: 0.18 },
            { f: 493.88, b: 246.94, c: 392.00, d: 0.44, h: 1, j: 1 },
            { f: 440.00, b: 0,      c: 0,      d: 0.20 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.32, j: 1 },
            { f: 369.99, b: 146.83, c: 220.00, d: 0.32 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.64, h: 1, j: 1 },
            // Phrase B (See the blazing Yule before us)
            { f: 440.00, b: 146.83, c: 220.00, d: 0.44, j: 1 },        // A4
            { f: 493.88, b: 0,      c: 0,      d: 0.20 },              // B4
            { f: 523.25, b: 261.63, c: 329.63, d: 0.32, j: 1 },        // C5
            { f: 440.00, b: 0,      c: 0,      d: 0.32 },              // A4
            { f: 493.88, b: 196.00, c: 293.66, d: 0.44, h: 1, j: 1 }, // B4
            { f: 523.25, b: 0,      c: 0,      d: 0.20 },              // C5
            { f: 587.33, b: 293.66, c: 392.00, d: 0.32, j: 1 },        // D5
            { f: 440.00, b: 0,      c: 0,      d: 0.32 },              // A4
            { f: 493.88, b: 196.00, c: 293.66, d: 0.18, j: 1 },        // B4
            { f: 554.37, b: 0,      c: 0,      d: 0.18 },              // C#5
            { f: 587.33, b: 293.66, c: 440.00, d: 0.32 },              // D5
            { f: 659.25, b: 0,      c: 0,      d: 0.18, h: 1 },        // E5
            { f: 739.99, b: 0,      c: 0,      d: 0.18 },              // F#5
            { f: 783.99, b: 246.94, c: 392.00, d: 0.32, h: 1, j: 1 }, // G5
            { f: 739.99, b: 0,      c: 0,      d: 0.32 },              // F#5
            { f: 659.25, b: 220.00, c: 329.63, d: 0.32, j: 1 },        // E5
            { f: 587.33, b: 146.83, c: 220.00, d: 0.64, h: 1 },        // D5
            // Phrase A3 (Finale Deck the Halls)
            { f: 587.33, b: 196.00, c: 293.66, d: 0.44, h: 1, j: 1 },
            { f: 523.25, b: 0,      c: 0,      d: 0.20 },
            { f: 493.88, b: 246.94, c: 392.00, d: 0.32, j: 1 },
            { f: 440.00, b: 0,      c: 0,      d: 0.32 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.32, j: 1 },
            { f: 440.00, b: 0,      c: 0,      d: 0.32 },
            { f: 493.88, b: 246.94, c: 392.00, d: 0.32, j: 1 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.32 },
            { f: 659.25, b: 261.63, c: 392.00, d: 0.18, h: 1, j: 1 }, // E5 fa-la-la
            { f: 659.25, b: 0,      c: 0,      d: 0.18 },
            { f: 659.25, b: 0,      c: 0,      d: 0.18 },
            { f: 659.25, b: 0,      c: 0,      d: 0.18 },
            { f: 587.33, b: 196.00, c: 293.66, d: 0.44, h: 1, j: 1 }, // D5
            { f: 523.25, b: 0,      c: 0,      d: 0.20 },              // C5
            { f: 493.88, b: 146.83, c: 293.66, d: 0.32, j: 1 },        // B4
            { f: 440.00, b: 0,      c: 0,      d: 0.32 },              // A4
            { f: 392.00, b: 196.00, c: 293.66, d: 0.72, h: 1, j: 1 }, // G4
            { f: 0,      b: 0,      c: 0,      d: 0.30 },
            // --- We Wish You a Merry Christmas (Complete Chorus + Verse) ---
            { f: 392.00, b: 196.00, c: 293.66, d: 0.32, j: 1 },
            { f: 523.25, b: 261.63, c: 329.63, d: 0.32, h: 1, j: 1 },
            { f: 523.25, b: 0,      c: 0,      d: 0.17 },
            { f: 587.33, b: 0,      c: 0,      d: 0.17 },
            { f: 523.25, b: 261.63, c: 329.63, d: 0.17 },
            { f: 493.88, b: 0,      c: 0,      d: 0.17 },
            { f: 440.00, b: 220.00, c: 261.63, d: 0.34, j: 1 },
            { f: 440.00, b: 0,      c: 0,      d: 0.32 },
            { f: 440.00, b: 174.61, c: 261.63, d: 0.32, j: 1 },
            { f: 587.33, b: 293.66, c: 349.23, d: 0.32, h: 1, j: 1 },
            { f: 587.33, b: 0,      c: 0,      d: 0.17 },
            { f: 659.25, b: 0,      c: 0,      d: 0.17 },
            { f: 587.33, b: 293.66, c: 349.23, d: 0.17 },
            { f: 523.25, b: 0,      c: 0,      d: 0.17 },
            { f: 493.88, b: 246.94, c: 392.00, d: 0.34, j: 1 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.34 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.32, j: 1 },
            { f: 659.25, b: 261.63, c: 329.63, d: 0.32, h: 1, j: 1 },
            { f: 659.25, b: 0,      c: 0,      d: 0.17 },
            { f: 698.46, b: 0,      c: 0,      d: 0.17 },
            { f: 659.25, b: 261.63, c: 329.63, d: 0.17 },
            { f: 587.33, b: 0,      c: 0,      d: 0.17 },
            { f: 523.25, b: 261.63, c: 329.63, d: 0.34, j: 1 },
            { f: 440.00, b: 220.00, c: 261.63, d: 0.34 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.17, j: 1 },
            { f: 392.00, b: 0,      c: 0,      d: 0.17 },
            { f: 440.00, b: 174.61, c: 261.63, d: 0.32 },
            { f: 587.33, b: 293.66, c: 349.23, d: 0.32, j: 1 },
            { f: 493.88, b: 196.00, c: 293.66, d: 0.32 },
            { f: 523.25, b: 261.63, c: 392.00, d: 0.72, h: 1, j: 1 },
            // Good tidings we bring...
            { f: 392.00, b: 196.00, c: 293.66, d: 0.30 },
            { f: 523.25, b: 261.63, c: 329.63, d: 0.32, j: 1 },
            { f: 523.25, b: 0,      c: 0,      d: 0.32 },
            { f: 523.25, b: 0,      c: 0,      d: 0.32 },
            { f: 493.88, b: 196.00, c: 293.66, d: 0.64, h: 1, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.32 },
            { f: 523.25, b: 174.61, c: 261.63, d: 0.32, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.32 },
            { f: 440.00, b: 220.00, c: 329.63, d: 0.32 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.64, j: 1 },
            { f: 587.33, b: 293.66, c: 349.23, d: 0.32, h: 1 },
            { f: 659.25, b: 261.63, c: 329.63, d: 0.32, j: 1 },
            { f: 587.33, b: 0,      c: 0,      d: 0.32 },
            { f: 523.25, b: 261.63, c: 329.63, d: 0.32 },
            { f: 783.99, b: 196.00, c: 392.00, d: 0.32, h: 1, j: 1 },
            { f: 392.00, b: 0,      c: 0,      d: 0.32 },
            { f: 392.00, b: 0,      c: 0,      d: 0.17 },
            { f: 392.00, b: 0,      c: 0,      d: 0.17 },
            { f: 440.00, b: 174.61, c: 261.63, d: 0.32, j: 1 },
            { f: 587.33, b: 293.66, c: 349.23, d: 0.32 },
            { f: 493.88, b: 196.00, c: 293.66, d: 0.32 },
            { f: 523.25, b: 261.63, c: 392.00, d: 0.90, h: 1, j: 1 },
            { f: 0,      b: 0,      c: 0,      d: 0.45 }
        ],

        jingle_bells: [
            // --- Jingle Bells (Complete Verse + Chorus in G Major) ---
            // Verse 1: Dashing through the snow...
            { f: 293.66, b: 196.00, c: 293.66, d: 0.28, j: 1 },        // D4
            { f: 493.88, b: 0,      c: 0,      d: 0.28 },              // B4
            { f: 440.00, b: 246.94, c: 392.00, d: 0.28, j: 1 },        // A4
            { f: 392.00, b: 0,      c: 0,      d: 0.28 },              // G4
            { f: 293.66, b: 196.00, c: 293.66, d: 0.84, h: 1, j: 1 }, // D4
            { f: 293.66, b: 0,      c: 0,      d: 0.14 },              // D4
            { f: 293.66, b: 0,      c: 0,      d: 0.14 },              // D4
            // In a one horse open sleigh...
            { f: 293.66, b: 196.00, c: 293.66, d: 0.28, j: 1 },        // D4
            { f: 493.88, b: 0,      c: 0,      d: 0.28 },              // B4
            { f: 440.00, b: 246.94, c: 392.00, d: 0.28, j: 1 },        // A4
            { f: 392.00, b: 0,      c: 0,      d: 0.28 },              // G4
            { f: 329.63, b: 261.63, c: 392.00, d: 0.96, h: 1, j: 1 }, // E4
            // O'er the fields we go...
            { f: 329.63, b: 261.63, c: 329.63, d: 0.28, j: 1 },        // E4
            { f: 523.25, b: 0,      c: 0,      d: 0.28, h: 1 },        // C5
            { f: 493.88, b: 246.94, c: 392.00, d: 0.28, j: 1 },        // B4
            { f: 440.00, b: 0,      c: 0,      d: 0.28 },              // A4
            { f: 369.99, b: 146.83, c: 293.66, d: 0.96, j: 1 },        // F#4
            // Laughing all the way...
            { f: 587.33, b: 293.66, c: 369.99, d: 0.28, h: 1, j: 1 }, // D5
            { f: 587.33, b: 0,      c: 0,      d: 0.28 },              // D5
            { f: 523.25, b: 146.83, c: 293.66, d: 0.28, j: 1 },        // C5
            { f: 440.00, b: 0,      c: 0,      d: 0.28 },              // A4
            { f: 493.88, b: 196.00, c: 293.66, d: 0.96, h: 1, j: 1 }, // B4
            // Verse 2: Bells on bobtail ring...
            { f: 293.66, b: 196.00, c: 293.66, d: 0.28, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.28 },
            { f: 440.00, b: 246.94, c: 392.00, d: 0.28, j: 1 },
            { f: 392.00, b: 0,      c: 0,      d: 0.28 },
            { f: 293.66, b: 196.00, c: 293.66, d: 0.96, h: 1, j: 1 },
            // Making spirits bright...
            { f: 293.66, b: 196.00, c: 293.66, d: 0.28, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.28 },
            { f: 440.00, b: 246.94, c: 392.00, d: 0.28, j: 1 },
            { f: 392.00, b: 0,      c: 0,      d: 0.28 },
            { f: 329.63, b: 261.63, c: 329.63, d: 0.84, h: 1, j: 1 },
            { f: 329.63, b: 0,      c: 0,      d: 0.28 },
            // What fun it is to ride and sing...
            { f: 329.63, b: 261.63, c: 329.63, d: 0.28, j: 1 },
            { f: 523.25, b: 0,      c: 0,      d: 0.28, h: 1 },
            { f: 493.88, b: 246.94, c: 392.00, d: 0.28, j: 1 },
            { f: 440.00, b: 0,      c: 0,      d: 0.28 },
            { f: 587.33, b: 293.66, c: 369.99, d: 0.28, h: 1, j: 1 },
            { f: 587.33, b: 0,      c: 0,      d: 0.28 },
            { f: 587.33, b: 0,      c: 0,      d: 0.28 },
            { f: 587.33, b: 0,      c: 0,      d: 0.28 },
            // A sleighing song tonight! Oh!
            { f: 659.25, b: 261.63, c: 329.63, d: 0.28, h: 1, j: 1 }, // E5
            { f: 587.33, b: 0,      c: 0,      d: 0.28 },              // D5
            { f: 523.25, b: 146.83, c: 293.66, d: 0.28, j: 1 },        // C5
            { f: 440.00, b: 0,      c: 0,      d: 0.28 },              // A4
            { f: 392.00, b: 196.00, c: 293.66, d: 0.58, h: 1, j: 1 }, // G4
            { f: 587.33, b: 0,      c: 0,      d: 0.40, h: 1 },        // D5 (Oh!)
            // Chorus 1: Jingle bells, jingle bells, jingle all the way!
            { f: 493.88, b: 196.00, c: 293.66, d: 0.28, h: 1, j: 1 }, // B4
            { f: 493.88, b: 0,      c: 0,      d: 0.28, j: 1 },        // B4
            { f: 493.88, b: 246.94, c: 392.00, d: 0.56, h: 1, j: 1 }, // B4
            { f: 493.88, b: 196.00, c: 293.66, d: 0.28, h: 1, j: 1 }, // B4
            { f: 493.88, b: 0,      c: 0,      d: 0.28, j: 1 },        // B4
            { f: 493.88, b: 246.94, c: 392.00, d: 0.56, h: 1, j: 1 }, // B4
            { f: 493.88, b: 196.00, c: 293.66, d: 0.28, j: 1 },        // B4
            { f: 587.33, b: 0,      c: 0,      d: 0.28, h: 1 },        // D5
            { f: 392.00, b: 246.94, c: 293.66, d: 0.40, j: 1 },        // G4
            { f: 440.00, b: 0,      c: 0,      d: 0.16 },              // A4
            { f: 493.88, b: 196.00, c: 293.66, d: 1.05, h: 1, j: 1 }, // B4
            // Oh what fun it is to ride...
            { f: 523.25, b: 261.63, c: 329.63, d: 0.28, h: 1, j: 1 }, // C5
            { f: 523.25, b: 0,      c: 0,      d: 0.28, j: 1 },        // C5
            { f: 523.25, b: 261.63, c: 329.63, d: 0.42, j: 1 },        // C5
            { f: 523.25, b: 0,      c: 0,      d: 0.16 },              // C5
            { f: 523.25, b: 196.00, c: 293.66, d: 0.28, j: 1 },        // C5
            { f: 493.88, b: 0,      c: 0,      d: 0.28 },              // B4
            { f: 493.88, b: 196.00, c: 293.66, d: 0.28, j: 1 },        // B4
            { f: 493.88, b: 0,      c: 0,      d: 0.14 },              // B4
            { f: 493.88, b: 0,      c: 0,      d: 0.14 },              // B4
            // In a one horse open sleigh, Hey!
            { f: 493.88, b: 220.00, c: 329.63, d: 0.28, j: 1 },        // B4
            { f: 440.00, b: 0,      c: 0,      d: 0.28 },              // A4
            { f: 440.00, b: 220.00, c: 329.63, d: 0.28, j: 1 },        // A4
            { f: 493.88, b: 0,      c: 0,      d: 0.28 },              // B4
            { f: 440.00, b: 146.83, c: 293.66, d: 0.56, h: 1, j: 1 }, // A4
            { f: 587.33, b: 293.66, c: 369.99, d: 0.56, h: 1, j: 1 }, // D5 (Hey!)
            // Chorus 2 ending
            { f: 493.88, b: 196.00, c: 293.66, d: 0.28, h: 1, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.28, j: 1 },
            { f: 493.88, b: 246.94, c: 392.00, d: 0.56, h: 1, j: 1 },
            { f: 493.88, b: 196.00, c: 293.66, d: 0.28, h: 1, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.28, j: 1 },
            { f: 493.88, b: 246.94, c: 392.00, d: 0.56, h: 1, j: 1 },
            { f: 493.88, b: 196.00, c: 293.66, d: 0.28, j: 1 },
            { f: 587.33, b: 0,      c: 0,      d: 0.28, h: 1 },
            { f: 392.00, b: 246.94, c: 293.66, d: 0.40, j: 1 },
            { f: 440.00, b: 0,      c: 0,      d: 0.16 },
            { f: 493.88, b: 196.00, c: 293.66, d: 1.05, h: 1, j: 1 },
            { f: 523.25, b: 261.63, c: 329.63, d: 0.28, h: 1, j: 1 },
            { f: 523.25, b: 0,      c: 0,      d: 0.28, j: 1 },
            { f: 523.25, b: 261.63, c: 329.63, d: 0.42, j: 1 },
            { f: 523.25, b: 0,      c: 0,      d: 0.16 },
            { f: 523.25, b: 196.00, c: 293.66, d: 0.28, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.28 },
            { f: 493.88, b: 196.00, c: 293.66, d: 0.28, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.14 },
            { f: 493.88, b: 0,      c: 0,      d: 0.14 },
            { f: 587.33, b: 293.66, c: 369.99, d: 0.28, h: 1, j: 1 },
            { f: 587.33, b: 0,      c: 0,      d: 0.28 },
            { f: 523.25, b: 146.83, c: 293.66, d: 0.28, j: 1 },
            { f: 440.00, b: 0,      c: 0,      d: 0.28 },
            { f: 392.00, b: 196.00, c: 293.66, d: 1.15, h: 1, j: 1 },
            { f: 0,      b: 0,      c: 0,      d: 0.40 }
        ],

        silent_night: [
            // --- Silent Night (Complete 6-Phrase Warm Lullaby in C Major) ---
            // Silent night, holy night
            { f: 392.00, b: 130.81, c: 261.63, d: 0.68, h: 1 }, // G4
            { f: 440.00, b: 0,      c: 0,      d: 0.24 },       // A4
            { f: 392.00, b: 196.00, c: 261.63, d: 0.46 },       // G4
            { f: 329.63, b: 130.81, c: 261.63, d: 1.15, h: 1 }, // E4
            { f: 392.00, b: 130.81, c: 261.63, d: 0.68 },       // G4
            { f: 440.00, b: 0,      c: 0,      d: 0.24 },       // A4
            { f: 392.00, b: 196.00, c: 261.63, d: 0.46 },       // G4
            { f: 329.63, b: 130.81, c: 261.63, d: 1.15, h: 1 }, // E4
            // All is calm, all is bright
            { f: 587.33, b: 196.00, c: 293.66, d: 0.88, h: 1 }, // D5
            { f: 587.33, b: 0,      c: 0,      d: 0.44 },       // D5
            { f: 493.88, b: 196.00, c: 293.66, d: 1.15, h: 1 }, // B4
            { f: 523.25, b: 130.81, c: 329.63, d: 0.88, h: 1 }, // C5
            { f: 523.25, b: 0,      c: 0,      d: 0.44 },       // C5
            { f: 392.00, b: 130.81, c: 261.63, d: 1.15 },       // G4
            // Round yon virgin mother and child
            { f: 440.00, b: 174.61, c: 261.63, d: 0.88, h: 1 }, // A4
            { f: 440.00, b: 0,      c: 0,      d: 0.44 },       // A4
            { f: 523.25, b: 174.61, c: 349.23, d: 0.68, h: 1 }, // C5
            { f: 493.88, b: 0,      c: 0,      d: 0.24 },       // B4
            { f: 440.00, b: 174.61, c: 261.63, d: 0.46 },       // A4
            { f: 392.00, b: 130.81, c: 261.63, d: 0.68 },       // G4
            { f: 440.00, b: 0,      c: 0,      d: 0.24 },       // A4
            { f: 392.00, b: 196.00, c: 261.63, d: 0.46 },       // G4
            { f: 329.63, b: 130.81, c: 261.63, d: 1.15, h: 1 }, // E4
            // Holy infant so tender and mild
            { f: 440.00, b: 174.61, c: 261.63, d: 0.88, h: 1 }, // A4
            { f: 440.00, b: 0,      c: 0,      d: 0.44 },       // A4
            { f: 523.25, b: 174.61, c: 349.23, d: 0.68, h: 1 }, // C5
            { f: 493.88, b: 0,      c: 0,      d: 0.24 },       // B4
            { f: 440.00, b: 174.61, c: 261.63, d: 0.46 },       // A4
            { f: 392.00, b: 130.81, c: 261.63, d: 0.68 },       // G4
            { f: 440.00, b: 0,      c: 0,      d: 0.24 },       // A4
            { f: 392.00, b: 196.00, c: 261.63, d: 0.46 },       // G4
            { f: 329.63, b: 130.81, c: 261.63, d: 1.15, h: 1 }, // E4
            // Sleep in heavenly peace
            { f: 587.33, b: 196.00, c: 293.66, d: 0.88, h: 1 }, // D5
            { f: 587.33, b: 0,      c: 0,      d: 0.44 },       // D5
            { f: 698.46, b: 196.00, c: 293.66, d: 0.68, h: 1 }, // F5
            { f: 587.33, b: 0,      c: 0,      d: 0.24 },       // D5
            { f: 493.88, b: 196.00, c: 293.66, d: 0.46 },       // B4
            { f: 523.25, b: 130.81, c: 329.63, d: 1.15, h: 1 }, // C5
            { f: 659.25, b: 130.81, c: 392.00, d: 1.15, h: 1 }, // E5
            // Sleep in heavenly peace (Final)
            { f: 523.25, b: 130.81, c: 329.63, d: 0.64 },       // C5
            { f: 392.00, b: 0,      c: 0,      d: 0.24 },       // G4
            { f: 329.63, b: 196.00, c: 261.63, d: 0.46 },       // E4
            { f: 392.00, b: 196.00, c: 293.66, d: 0.68 },       // G4
            { f: 349.23, b: 0,      c: 0,      d: 0.24 },       // F4
            { f: 293.66, b: 196.00, c: 293.66, d: 0.46 },       // D4
            { f: 261.63, b: 130.81, c: 329.63, d: 1.45, h: 1 }, // C4
            { f: 0,      b: 0,      c: 0,      d: 0.50 }
        ],

        o_christmas_tree: [
            // --- O Christmas Tree (Complete A-A-B-A Arrangement in G Major) ---
            // Phrase A1: O Christmas Tree, O Christmas Tree, how lovely are thy branches
            { f: 293.66, b: 196.00, c: 293.66, d: 0.36 },              // D4
            { f: 392.00, b: 196.00, c: 293.66, d: 0.28, h: 1, j: 1 }, // G4
            { f: 392.00, b: 0,      c: 0,      d: 0.20 },              // G4
            { f: 392.00, b: 196.00, c: 293.66, d: 0.46, j: 1 },        // G4
            { f: 440.00, b: 146.83, c: 293.66, d: 0.36 },              // A4
            { f: 493.88, b: 196.00, c: 293.66, d: 0.28, h: 1, j: 1 }, // B4
            { f: 493.88, b: 0,      c: 0,      d: 0.20 },              // B4
            { f: 493.88, b: 196.00, c: 293.66, d: 0.54, j: 1 },        // B4
            { f: 493.88, b: 0,      c: 0,      d: 0.22 },              // B4
            { f: 440.00, b: 174.61, c: 261.63, d: 0.24 },              // A4
            { f: 493.88, b: 0,      c: 0,      d: 0.24 },              // B4
            { f: 523.25, b: 261.63, c: 329.63, d: 0.46, h: 1, j: 1 }, // C5
            { f: 369.99, b: 146.83, c: 293.66, d: 0.44 },              // F#4
            { f: 440.00, b: 0,      c: 0,      d: 0.44 },              // A4
            { f: 392.00, b: 196.00, c: 293.66, d: 0.72, h: 1, j: 1 }, // G4
            // Phrase A2
            { f: 293.66, b: 196.00, c: 293.66, d: 0.36 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.28, h: 1, j: 1 },
            { f: 392.00, b: 0,      c: 0,      d: 0.20 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.46, j: 1 },
            { f: 440.00, b: 146.83, c: 293.66, d: 0.36 },
            { f: 493.88, b: 196.00, c: 293.66, d: 0.28, h: 1, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.20 },
            { f: 493.88, b: 196.00, c: 293.66, d: 0.54, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.22 },
            { f: 440.00, b: 174.61, c: 261.63, d: 0.24 },
            { f: 493.88, b: 0,      c: 0,      d: 0.24 },
            { f: 523.25, b: 261.63, c: 329.63, d: 0.46, h: 1, j: 1 },
            { f: 369.99, b: 146.83, c: 293.66, d: 0.44 },
            { f: 440.00, b: 0,      c: 0,      d: 0.44 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.72, h: 1, j: 1 },
            // Phrase B: Not only green when summer's here, but in the coldest winter drear
            { f: 587.33, b: 196.00, c: 293.66, d: 0.24, j: 1 },        // D5
            { f: 587.33, b: 0,      c: 0,      d: 0.24 },              // D5
            { f: 493.88, b: 196.00, c: 293.66, d: 0.36, h: 1 },        // B4
            { f: 659.25, b: 261.63, c: 329.63, d: 0.52, h: 1, j: 1 }, // E5
            { f: 587.33, b: 196.00, c: 293.66, d: 0.24 },              // D5
            { f: 587.33, b: 0,      c: 0,      d: 0.24 },              // D5
            { f: 523.25, b: 261.63, c: 329.63, d: 0.40, j: 1 },        // C5
            { f: 523.25, b: 0,      c: 0,      d: 0.48 },              // C5
            { f: 523.25, b: 261.63, c: 329.63, d: 0.24, j: 1 },        // C5
            { f: 523.25, b: 0,      c: 0,      d: 0.24 },              // C5
            { f: 440.00, b: 146.83, c: 293.66, d: 0.36 },              // A4
            { f: 587.33, b: 146.83, c: 293.66, d: 0.52, h: 1, j: 1 }, // D5
            { f: 523.25, b: 261.63, c: 329.63, d: 0.24 },              // C5
            { f: 523.25, b: 0,      c: 0,      d: 0.24 },              // C5
            { f: 493.88, b: 196.00, c: 293.66, d: 0.40, j: 1 },        // B4
            { f: 493.88, b: 0,      c: 0,      d: 0.48 },              // B4
            // Phrase A3 (Closing)
            { f: 293.66, b: 196.00, c: 293.66, d: 0.36 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.28, h: 1, j: 1 },
            { f: 392.00, b: 0,      c: 0,      d: 0.20 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.46, j: 1 },
            { f: 440.00, b: 146.83, c: 293.66, d: 0.36 },
            { f: 493.88, b: 196.00, c: 293.66, d: 0.28, h: 1, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.20 },
            { f: 493.88, b: 196.00, c: 293.66, d: 0.54, j: 1 },
            { f: 493.88, b: 0,      c: 0,      d: 0.22 },
            { f: 440.00, b: 174.61, c: 261.63, d: 0.24 },
            { f: 493.88, b: 0,      c: 0,      d: 0.24 },
            { f: 523.25, b: 261.63, c: 329.63, d: 0.46, h: 1, j: 1 },
            { f: 369.99, b: 146.83, c: 293.66, d: 0.44 },
            { f: 440.00, b: 0,      c: 0,      d: 0.44 },
            { f: 392.00, b: 196.00, c: 293.66, d: 0.95, h: 1, j: 1 },
            { f: 0,      b: 0,      c: 0,      d: 0.45 }
        ]
    };

    function scheduleBgmStep() {
        if (!ctx || !shinePrefs.masterEnabled || !shinePrefs.bgmEnabled || document.hidden) return;
        if (ctx.state !== 'running') return;
        const trackKey = shinePrefs.bgmTrack || 'deck_the_halls';
        const melody = BGM_TRACKS[trackKey] || BGM_TRACKS.deck_the_halls;

        if (nextNoteTime < ctx.currentTime - 0.1) {
            nextNoteTime = ctx.currentTime + 0.05;
        }
        while (nextNoteTime < ctx.currentTime + 0.36) {
            const note = melody[noteStep % melody.length];
            if (note.f > 0) {
                // Piano / Bell lead voice
                playTone(note.f, nextNoteTime, note.d * 0.96, 0.36, 'triangle', bgmGain);
                playTone(note.f, nextNoteTime + 0.004, note.d * 0.85, 0.16, 'sine', bgmGain);
                // Celesta / Music-box high shimmer on accents
                if (note.h) {
                    playTone(note.f * 2, nextNoteTime + 0.006, Math.max(0.32, note.d * 0.82), 0.14, 'sine', bgmGain);
                }
            }
            if (note.c && note.c > 0) {
                // Warm inner harmony voice (strings pad)
                playStringPad(note.c, nextNoteTime, Math.max(0.45, note.d * 1.35), 0.10);
            }
            if (note.b && note.b > 0) {
                // Deep cello / string bass pad
                playTone(note.b, nextNoteTime, Math.max(0.55, note.d * 1.55), 0.28, 'sine', bgmGain);
                playStringPad(note.b * 2, nextNoteTime, Math.max(0.50, note.d * 1.4), 0.08);
            }
            if (note.j) {
                // Crisp sleigh-bell shaker on beat
                playSleighBell(nextNoteTime, 0.06);
            }
            nextNoteTime += note.d;
            noteStep++;
        }
    }

    function resetTrackPosition() {
        noteStep = 0;
        if (ctx) nextNoteTime = ctx.currentTime + 0.08;
    }

    function startBgm() {
        const c = ensureContext();
        if (!c || !shinePrefs.masterEnabled || !shinePrefs.bgmEnabled || document.hidden) return;
        syncGains();
        if (bgmTimer) return;
        nextNoteTime = c.currentTime + 0.08;
        bgmTimer = setInterval(scheduleBgmStep, 110);
    }

    function stopBgm() {
        if (bgmTimer) {
            clearInterval(bgmTimer);
            bgmTimer = null;
        }
    }

    function updateSettings(resetTrack = false) {
        if (resetTrack) resetTrackPosition();
        syncGains();
        if (shinePrefs.masterEnabled && shinePrefs.bgmEnabled && !document.hidden) {
            startBgm();
        } else {
            stopBgm();
        }
    }

    function unlock() {
        const c = ensureContext();
        if (c && shinePrefs.masterEnabled && shinePrefs.bgmEnabled && !document.hidden) {
            startBgm();
        }
    }

    function playBell(force = false) {
        if (!force && (!shinePrefs.masterEnabled || !shinePrefs.bellEnabled)) return;
        const nowMs = Date.now();
        if (!force && nowMs - lastBellAt < 55) return;
        lastBellAt = nowMs;
        const c = ensureContext();
        if (!c) return;
        const t = c.currentTime + 0.005;
        playTone(1318.51, t, 0.24, 0.26, 'sine', fxGain);        // E6
        playTone(1975.53, t + 0.014, 0.20, 0.16, 'sine', fxGain); // B6
        playTone(2637.02, t + 0.022, 0.15, 0.08, 'triangle', fxGain);
    }

    function playTaskOpen(force = false) {
        if (!force && (!shinePrefs.masterEnabled || !shinePrefs.fxEnabled)) return;
        const c = ensureContext();
        if (!c) return;
        const t = c.currentTime + 0.005;
        // نغمة سريعة مميزة عند فتح المهمة
        playTone(659.25, t, 0.16, 0.28, 'triangle', fxGain);       // E5
        playTone(783.99, t + 0.055, 0.18, 0.30, 'triangle', fxGain); // G5
        playTone(1046.50, t + 0.11, 0.32, 0.34, 'sine', fxGain);   // C6
    }

    function playTaskSuccess(force = false) {
        if (!force && (!shinePrefs.masterEnabled || !shinePrefs.fxEnabled)) return;
        const c = ensureContext();
        if (!c) return;
        const t = c.currentTime + 0.01;
        const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51]; // C5 E5 G5 C6 E6
        notes.forEach((f, idx) => {
            const at = t + idx * 0.08;
            const dur = idx === notes.length - 1 ? 0.60 : 0.28;
            playTone(f, at, dur, 0.36, 'sine', fxGain);
            playTone(f * 2, at + 0.01, dur * 0.72, 0.10, 'triangle', fxGain);
        });
    }

    function playGiftChime(force = false) {
        if (!force && (!shinePrefs.masterEnabled || !shinePrefs.fxEnabled)) return;
        const c = ensureContext();
        if (!c) return;
        const t = c.currentTime + 0.01;
        const notes = [783.99, 987.77, 1174.66, 1567.98]; // G5 B5 D6 G6
        notes.forEach((f, idx) => {
            const at = t + idx * 0.075;
            playTone(f, at, idx === 3 ? 0.50 : 0.24, 0.30, 'sine', fxGain);
        });
    }

    function playErrorTone() {
        if (!shinePrefs.masterEnabled || !shinePrefs.fxEnabled) return;
        const c = ensureContext();
        if (!c) return;
        const t = c.currentTime + 0.01;
        playTone(329.63, t, 0.14, 0.22, 'triangle', fxGain);
        playTone(261.63, t + 0.11, 0.24, 0.22, 'triangle', fxGain);
    }

    return {
        unlock, startBgm, stopBgm, updateSettings,
        playBell, playTaskOpen, playTaskSuccess, playGiftChime,
        playErrorTone, playRewardSound, playDeductionSound
    };
})();

document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        ShineAudio.stopBgm();
    } else if (shinePrefs.masterEnabled && shinePrefs.bgmEnabled) {
        ShineAudio.startBgm();
    }
});

window.alert = function(message) {
    if (!customAlertModal || !customAlertMsg) return;
    customAlertMsg.innerText = String(message ?? '');
    const okBtn = document.getElementById('custom-alert-ok-btn');
    if (okBtn) {
        okBtn.innerText = 'حسناً';
        okBtn.onclick = () => closeShineModal(customAlertModal);
    }
    const cancelBtn = document.getElementById('custom-alert-cancel-btn');
    if (cancelBtn) cancelBtn.style.display = 'none';
    showShineModal(customAlertModal);
};

function shineConfirm(message) {
    return new Promise((resolve) => {
        if (!customAlertModal || !customAlertMsg) {
            resolve(true);
            return;
        }
        customAlertMsg.innerText = String(message ?? '');
        const okBtn = document.getElementById('custom-alert-ok-btn');
        if (!okBtn) { resolve(true); return; }

        let cancelBtn = document.getElementById('custom-alert-cancel-btn');
        if (!cancelBtn) {
            cancelBtn = document.createElement('button');
            cancelBtn.id = 'custom-alert-cancel-btn';
            cancelBtn.innerText = 'إلغاء';
            cancelBtn.style.cssText = 'background:var(--btn-secondary-bg); margin-top:10px; color:var(--btn-secondary-text); border:1px solid var(--border-subtle); padding:12px; border-radius:12px; width:100%; font-weight:bold; cursor:pointer;';
            okBtn.parentNode.appendChild(cancelBtn);
        }
        okBtn.innerText = 'تأكيد ✅';
        cancelBtn.style.display = 'block';

        const cleanup = (result) => {
            closeShineModal(customAlertModal, () => {
                cancelBtn.style.display = 'none';
                okBtn.innerText = 'حسناً';
                okBtn.onclick = () => closeShineModal(customAlertModal);
                cancelBtn.onclick = null;
                resolve(result);
            });
        };

        okBtn.onclick = () => cleanup(true);
        cancelBtn.onclick = () => cleanup(false);
        showShineModal(customAlertModal);
    });
}

if (customAlertBtn && customAlertModal) {
    customAlertBtn.onclick = () => closeShineModal(customAlertModal);
}

// --- عناصر الواجهة العامة ---
const loginSection = document.getElementById('login-section');
const dashboardSection = document.getElementById('dashboard-section');
const leaderSection = document.getElementById('leader-section');
const superAdminSection = document.getElementById('super-admin-section');

const pinInput = document.getElementById('pin-input');
const loginBtn = document.getElementById('login-btn');
const errorMsg = document.getElementById('error-msg');
const welcomeName = document.getElementById('welcome-name');
const xpValue = document.getElementById('xp-value');
const coinsValue = document.getElementById('coins-value');
const levelValue = document.getElementById('level-value');
const progressBar = document.getElementById('progress-bar');
const tasksContainer = document.getElementById('tasks-container');
const childLeaderName = document.getElementById('child-leader-name');

const notifBtn = document.getElementById('notif-btn');
const notifBadge = document.getElementById('notif-badge');
const notifModal = document.getElementById('notif-modal');
const closeNotifBtn = document.getElementById('close-notif-btn');
const notifList = document.getElementById('notif-list');

const envBtn = document.getElementById('env-btn');
const envBadge = document.getElementById('env-badge');
const envModal = document.getElementById('env-modal');
const closeEnvBtn = document.getElementById('close-env-btn');
const envList = document.getElementById('env-list');

const storeBtn = document.getElementById('store-btn');
const storeModal = document.getElementById('store-modal');
const closeStoreBtn = document.getElementById('close-store-btn');
const storeItemsContainer = document.getElementById('store-items');
const storeCoinsValue = document.getElementById('store-coins-value');

const teamZoneBtn = document.getElementById('team-zone-btn');
const teamZoneModal = document.getElementById('team-zone-modal');
const closeTeamZoneBtn = document.getElementById('close-team-zone-btn');
const teamZoneName = document.getElementById('team-zone-name');
const teamCoinsValue = document.getElementById('team-coins-value');
const donateInput = document.getElementById('donate-input');
const donateBtn = document.getElementById('donate-btn');
const teamStoreItemsContainer = document.getElementById('team-store-items');

const myInventoryBtn = document.getElementById('my-inventory-btn');
const myInventoryModal = document.getElementById('my-inventory-modal');
const closeMyInventoryBtn = document.getElementById('close-my-inventory-btn');
const myInventoryList = document.getElementById('my-inventory-list');

const teamInventoryBtn = document.getElementById('team-inventory-btn');
const teamInventoryModal = document.getElementById('team-inventory-modal');
const closeTeamInventoryBtn = document.getElementById('close-team-inventory-btn');
const teamInventoryList = document.getElementById('team-inventory-list');

const leaderboardBtn = document.getElementById('leaderboard-btn');
const leaderboardModal = document.getElementById('leaderboard-modal');
const closeLeaderboardBtn = document.getElementById('close-leaderboard-btn');
const childrenLbList = document.getElementById('children-lb-list');
const teamsLbList = document.getElementById('teams-lb-list');
const myTeamName = document.getElementById('my-team-name');

const taskModal = document.getElementById('task-modal');
const closeModalBtn = document.getElementById('close-modal');
const photoInput = document.getElementById('photo-input');
const submitTaskBtn = document.getElementById('submit-task-btn');
const modalTaskName = document.getElementById('modal-task-name');
let selectedTaskId = "";

const backToAppBtn = document.getElementById('back-to-app');

const leaderNotifBtn = document.getElementById('leader-notif-btn');
const leaderNotifBadge = document.getElementById('leader-notif-badge');
const leaderNotifModal = document.getElementById('leader-notif-modal');
const closeLeaderNotifBtn = document.getElementById('close-leader-notif-btn');
const leaderNotifList = document.getElementById('leader-notif-list');

const pendingList = document.getElementById('pending-list');
const childrenList = document.getElementById('children-list');
const leaderPurchasesList = document.getElementById('leader-purchases-list');
const leaderArchiveList = document.getElementById('leader-archive-list');

const childProfileModal = document.getElementById('child-profile-modal');
const closeChildProfileBtn = document.getElementById('close-child-profile-btn');
const deleteChildBtn = document.getElementById('delete-child-btn');
const profileContent = document.getElementById('profile-content');
let currentViewingChildId = "";

const superPendingList = document.getElementById('super-pending-list');
const superChildrenList = document.getElementById('super-children-list');
const superPurchasesList = document.getElementById('super-purchases-list');
const availableTasksList = document.getElementById('available-tasks-list');
const adminStoreList = document.getElementById('admin-store-list');
const adminTeamsList = document.getElementById('admin-teams-list');
const adminTeamStoreList = document.getElementById('admin-team-store-list');
const adminLeadersList = document.getElementById('admin-leaders-list');
const superArchiveList = document.getElementById('super-archive-list');
const superDeleteImagesList = document.getElementById('super-delete-images-list');
const superUsageContainer = document.getElementById('super-usage-container');
const refreshUsageBtn = document.getElementById('refresh-usage-btn');
const leaderRefreshBtn = document.getElementById('leader-refresh-btn');
const superRefreshBtn = document.getElementById('super-refresh-btn');
const leaderExportBtn = document.getElementById('leader-export-btn');
const superExportBtn = document.getElementById('super-export-btn');

let currentChildName = "";
let currentChildId = "";
let currentChildCoins = 0;
let currentChildTeam = "";
let currentChildTeamId = ""; 
let currentTeamCoins = 0;
let selectedTaskName = "";
let selectedTaskXp = 0;
let selectedTaskCoins = 0;

let currentLeaderTeam = "All"; 
let currentLeaderName = "";
let superAdminPin = "1111"; 

let editTaskId = null, editTeamId = null, editStoreId = null, editTeamStoreId = null, editLeaderId = null;

// --- دوال مساعدة ---
let cachedLevelConfigs = [];
async function fetchLevelConfigs() {
    try {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
        const res = await fetch(
            `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/LevelConfigs?pageSize=100`,
            controller ? { signal: controller.signal } : undefined
        );
        if (timer) clearTimeout(timer);
        if (res.ok) {
            const json = await res.json();
            const docs = Array.isArray(json.documents) ? json.documents : [];
            cachedLevelConfigs = docs.map(d => {
                const f = d.fields || {};
                const arrVals = Array.isArray(f.targetVals?.arrayValue?.values)
                    ? f.targetVals.arrayValue.values.map(v => v.stringValue || '').filter(Boolean)
                    : undefined;
                const tsRaw = f.timestamp?.timestampValue || f.timestamp?.stringValue || '';
                const tsMs = tsRaw ? Date.parse(tsRaw) : 0;
                return {
                    id: (d.name || '').split('/').pop() || '',
                    targetType: f.targetType?.stringValue || '',
                    targetVal: f.targetVal?.stringValue || '',
                    targetVals: arrVals,
                    xpStep: Number(f.xpStep?.integerValue ?? f.xpStep?.doubleValue ?? 100) || 100,
                    _tsMs: Number.isFinite(tsMs) ? tsMs : 0
                };
            });
            cachedLevelConfigs.sort((a, b) => (b._tsMs || 0) - (a._tsMs || 0));
            return;
        }
    } catch {}
    try {
        const snap = await getDocs(collection(db, "LevelConfigs"));
        cachedLevelConfigs = [];
        snap.forEach(d => cachedLevelConfigs.push({ id: d.id, ...d.data() }));
        cachedLevelConfigs.sort((a, b) => {
            const ta = a.timestamp?.toDate ? a.timestamp.toDate().getTime() : 0;
            const tb = b.timestamp?.toDate ? b.timestamp.toDate().getTime() : 0;
            return tb - ta;
        });
    } catch(e) {}
}

function normalizeText(val) {
    return String(val || '').trim().toLowerCase();
}

function calculateLevelForChild(xp, childTeam, childPin, childName) {
    let xpStep = 100;
    const normName = normalizeText(childName);
    const normPin = normalizeText(childPin);
    const normTeam = normalizeText(childTeam);

    const childCfg = cachedLevelConfigs.find(c => {
        if (c.targetType !== 'child') return false;
        const vals = (Array.isArray(c.targetVals) ? c.targetVals : String(c.targetVal || '').split(',')).map(s => normalizeText(s)).filter(Boolean);
        return (normName && vals.includes(normName)) || (normPin && vals.includes(normPin));
    });
    if (childCfg) {
        xpStep = Number(childCfg.xpStep) || 100;
    } else {
        const teamCfg = cachedLevelConfigs.find(c => {
            if (c.targetType !== 'team' || !normTeam) return false;
            const vals = (Array.isArray(c.targetVals) ? c.targetVals : String(c.targetVal || '').split(',')).map(s => normalizeText(s)).filter(Boolean);
            return vals.includes(normTeam);
        });
        if (teamCfg) {
            xpStep = Number(teamCfg.xpStep) || 100;
        } else {
            const globalCfg = cachedLevelConfigs.find(c => c.targetType === 'all');
            if (globalCfg) xpStep = Number(globalCfg.xpStep) || 100;
        }
    }
    const level = Math.floor(xp / xpStep) + 1;
    const progress = xp % xpStep;
    return { level, progress, xpStep };
}

function calculateLevel(xp) {
    return calculateLevelForChild(xp, "", "", "");
}

function hideSplashScreen() {
    const splash = document.getElementById('splash-screen');
    if (splash) {
        splash.style.opacity = '0';
        setTimeout(() => splash.remove(), 400);
    }
}

function toMillis(ts) {
    if (!ts) return 0;
    const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
    return isNaN(d.getTime()) ? 0 : d.getTime();
}

function getDateStr(ts) {
    if (!ts) return '';
    const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
    return isNaN(d.getTime()) ? '' : d.toLocaleString('ar-EG');
}

function getRelativeTimeStr(ts) {
    if (!ts) return '';
    const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
    if (isNaN(d.getTime())) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
    if (diffSec < 60) return 'الآن';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `منذ ${diffMin} دقيقة`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `منذ ${diffHr} ساعة`;
    const diffDays = Math.floor(diffHr / 24);
    return `منذ ${diffDays} يوم`;
}

function formatBytes(bytes) {
    if (bytes === null || bytes === undefined || isNaN(bytes)) return 'غير متاح';
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    const val = bytes / Math.pow(1024, i);
    return `${val >= 100 ? val.toFixed(0) : val.toFixed(2)} ${units[i]}`;
}

const SPINNER_HTML = '<div class="spinner-box"><div class="spinner"></div></div>';

function emptyStateHtml(msg) {
    return `<div class="empty-state">${msg}</div>`;
}

function resetModalScroll(modalEl) {
    if (!modalEl) return;
    const content = modalEl.querySelector('.modal-content');
    if (content) content.scrollTop = 0;
    modalEl.querySelectorAll('.fullpage-modal-body, [id$="-list"], [id$="-items"], #profile-content').forEach(el => {
        el.scrollTop = 0;
    });
}

function setButtonLoading(btn, isLoading, loadingText = 'جاري التنفيذ...') {
    if (!btn) return;
    if (isLoading) {
        if (btn.dataset.origHtml === undefined) btn.dataset.origHtml = btn.innerHTML;
        btn.disabled = true;
        btn.classList.add('btn-loading');
        btn.innerHTML = `<span class="btn-spinner"></span><span>${loadingText}</span>`;
    } else {
        btn.disabled = false;
        btn.classList.remove('btn-loading');
        if (btn.dataset.origHtml !== undefined) {
            btn.innerHTML = btn.dataset.origHtml;
            delete btn.dataset.origHtml;
        }
    }
}

// --- الماسح الذكي لمستندات وخط اليد (Smart Document Scanner) ---
function enhanceHandwritingContrast(ctx, width, height) {
    try {
        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;
        const len = data.length;

        // عينة سريعة لحساب متوسط إضاءة الخلفية
        let sumLuma = 0;
        let count = 0;
        const step = 4 * 16;
        for (let i = 0; i < len; i += step) {
            sumLuma += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
            count++;
        }
        const avgLuma = count > 0 ? (sumLuma / count) : 160;

        const whitePoint = Math.min(245, Math.max(175, avgLuma + 32));
        const blackPoint = Math.max(15, Math.min(85, avgLuma - 75));
        const range = Math.max(30, whitePoint - blackPoint);

        for (let i = 0; i < len; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;

            let norm = (luma - blackPoint) / range;
            if (norm < 0) norm = 0;
            if (norm > 1) norm = 1;

            if (norm > 0.58) {
                // تفتيح الورقة وإزالة الظلال غير المنتظمة
                const lift = (norm - 0.58) / 0.42;
                const factor = 1 + lift * 0.35;
                data[i]     = Math.min(255, (r * factor) | 0);
                data[i + 1] = Math.min(255, (g * factor) | 0);
                data[i + 2] = Math.min(255, (b * factor) | 0);
            } else {
                // تعميق ضربات قلم الحبر والرصاص لتكون مقروءة وواضحة جداً
                const darken = 0.78 + norm * 0.32;
                data[i]     = Math.max(0, (r * darken) | 0);
                data[i + 1] = Math.max(0, (g * darken) | 0);
                data[i + 2] = Math.max(0, (b * darken) | 0);
            }
        }
        ctx.putImageData(imgData, 0, 0);
    } catch (e) {
        console.warn("Handwriting enhance skipped:", e.message || e);
    }
}

async function smartScanDocument(file, maxDim = 1280, targetMaxBytes = 160 * 1024) {
    if (!file || !file.type || !file.type.startsWith('image/')) return file;
    try {
        const img = await new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const image = new Image();
            image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
            image.onerror = (err) => { URL.revokeObjectURL(url); reject(err); };
            image.src = url;
        });

        let { width, height } = img;
        const scale = Math.min(1, maxDim / Math.max(width, height));
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, width, height);

        // تطبيق فلتر الماسح الذكي لتوضيح خط اليد بأقل مساحة ممكنة لـ Cloudinary
        enhanceHandwritingContrast(ctx, width, height);

        const tryFormats = [
            { type: 'image/webp', quality: 0.78, ext: 'webp' },
            { type: 'image/webp', quality: 0.66, ext: 'webp' },
            { type: 'image/webp', quality: 0.54, ext: 'webp' },
            { type: 'image/jpeg', quality: 0.76, ext: 'jpg' },
            { type: 'image/jpeg', quality: 0.62, ext: 'jpg' }
        ];

        let bestBlob = null;
        let bestExt = 'jpg';
        let bestType = 'image/jpeg';

        for (const fmt of tryFormats) {
            const blob = await new Promise(res => canvas.toBlob(res, fmt.type, fmt.quality));
            if (blob && blob.size > 0) {
                bestBlob = blob;
                bestExt = fmt.ext;
                bestType = fmt.type;
                if (blob.size <= targetMaxBytes) break;
            }
        }

        if (!bestBlob) return file;

        const baseName = file.name ? file.name.replace(/\.[^/.]+$/, '') : 'proof';
        return new File([bestBlob], `${baseName}_scan.${bestExt}`, { type: bestType });
    } catch (e) {
        console.warn("Smart scan fallback to original:", e.message || e);
        return file;
    }
}

const compressImage = smartScanDocument;

function triggerConfetti() {
    if (shinePrefs.animationMode === 'off') return;
    if (typeof confetti === 'function') {
        confetti({
            particleCount: 100,
            spread: 70,
            origin: { y: 0.6 }
        });
        return;
    }
    try {
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:999998;';
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        document.body.appendChild(canvas);
        const cctx = canvas.getContext('2d');
        const colors = ['#ffb703', '#d90429', '#2a9d8f', '#38bdf8', '#ffffff', '#ffd166'];
        const particles = Array.from({ length: 75 }, () => {
            const angle = (Math.random() * Math.PI * 1.4) - Math.PI * 1.2;
            const speed = 5 + Math.random() * 11;
            return {
                x: canvas.width * 0.5,
                y: canvas.height * 0.58,
                vx: Math.cos(angle) * speed + (Math.random() - 0.5) * 4,
                vy: Math.sin(angle) * speed - Math.random() * 3,
                w: 6 + Math.random() * 6,
                h: 4 + Math.random() * 5,
                color: colors[Math.floor(Math.random() * colors.length)],
                rot: Math.random() * Math.PI * 2,
                vRot: (Math.random() - 0.5) * 0.28,
                alpha: 1
            };
        });
        const tick = () => {
            cctx.clearRect(0, 0, canvas.width, canvas.height);
            let alive = false;
            for (const p of particles) {
                p.x += p.vx;
                p.y += p.vy;
                p.vy += 0.32;
                p.vx *= 0.99;
                p.rot += p.vRot;
                p.alpha -= 0.013;
                if (p.alpha > 0 && p.y < canvas.height + 30) {
                    alive = true;
                    cctx.save();
                    cctx.globalAlpha = Math.max(0, p.alpha);
                    cctx.translate(p.x, p.y);
                    cctx.rotate(p.rot);
                    cctx.fillStyle = p.color;
                    cctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
                    cctx.restore();
                }
            }
            if (alive) requestAnimationFrame(tick);
            else canvas.remove();
        };
        requestAnimationFrame(tick);
    } catch {}
}

async function exportReportCsv() {
    try {
        const snap = await getDocs(collection(db, "Archives"));
        const isLeaderScoped = leaderSection && leaderSection.style.display === 'block' && currentLeaderTeam && currentLeaderTeam !== "All";
        const csvCell = (val) => {
            let s = String(val ?? '');
            if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
            return `"${s.replace(/"/g, '""')}"`;
        };
        let rows = [["Action", "Details", "Team", "Timestamp"]];
        let items = [];
        snap.forEach(d => {
            const data = d.data();
            if (isLeaderScoped && data.teamName !== currentLeaderTeam && data.teamName !== "All") return;
            items.push(data);
        });
        items.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        items.forEach(data => {
            const dt = data.timestamp ? getDateStr(data.timestamp) : '';
            rows.push([
                csvCell(data.action || ''),
                csvCell(data.details || ''),
                csvCell(data.teamName || 'All'),
                csvCell(dt)
            ]);
        });
        const csvString = "\uFEFF" + rows.map(e => e.join(",")).join("\n");
        const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `SHINE_Report_${getTodayDateString()}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 2000);
    } catch (e) {
        alert("خطأ في تصدير التقرير: " + (e?.message || "تعذر التصدير"));
    }
}

if (leaderExportBtn) leaderExportBtn.addEventListener('click', exportReportCsv);
if (superExportBtn) superExportBtn.addEventListener('click', exportReportCsv);
function getTodayDateString() {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

// --- 1. إدارة الجلسة ومعرف الجهاز وخادم الإشعارات ---
function saveSession(role, data) { localStorage.setItem('shine_session', JSON.stringify({ role, data, uid: (typeof shineAuth !== 'undefined' && shineAuth && shineAuth.currentUser) ? shineAuth.currentUser.uid : null })); }
function clearSession() { localStorage.removeItem('shine_session'); }

let adminApiBearerToken = null;
let cachedSiteApiBaseUrl = '';
try { cachedSiteApiBaseUrl = localStorage.getItem('shine_api_base_url') || ''; } catch {}

function normalizeApiBaseUrl(raw) {
    const val = String(raw || '').trim().replace(/\/+$/, '');
    if (!val) return '';
    const lower = val.toLowerCase();
    if (lower.startsWith('https://') || lower.startsWith('http://')) {
        return val;
    }
    return '';
}

function isCapacitorNativeApp() {
    try {
        if (window.Capacitor?.isNativePlatform?.()) return true;
        if (window.location.protocol === 'capacitor:') return true;
        if (window.location.protocol === 'https:' && window.location.hostname === 'localhost') return true;
    } catch {}
    return false;
}

function getShineApiUrl(apiPath) {
    const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
    if (cachedSiteApiBaseUrl) {
        return `${cachedSiteApiBaseUrl}${cleanPath}`;
    }
    if (!isCapacitorNativeApp() && window.location.protocol.startsWith('http')) {
        return cleanPath;
    }
    return '';
}

async function acquireAdminBearerToken(role, pin) {
    const url = getShineApiUrl('/api/auth/admin-session');
    if (!url || !pin) return false;
    try {
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role, pin })
        });
        if (!res.ok) return false;
        const json = await res.json();
        if (json && json.ok && json.token) {
            adminApiBearerToken = json.token;
            return true;
        }
    } catch {}
    return false;
}

async function loadSettings() {
    try {
        const res = await fetch(`https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/Settings?pageSize=10`);
        if (res.ok) {
            const json = await res.json();
            const docs = Array.isArray(json.documents) ? json.documents : [];
            const cfgDoc = docs.find(d => typeof d.name === 'string' && d.name.endsWith('/Config'));
            const pinVal = cfgDoc?.fields?.superAdminPin?.stringValue;
            if (pinVal) superAdminPin = pinVal;

            const siteDoc = docs.find(d => typeof d.name === 'string' && d.name.endsWith('/SiteConfig'));
            const apiBaseVal = normalizeApiBaseUrl(siteDoc?.fields?.apiBaseUrl?.stringValue || '');
            if (apiBaseVal) {
                cachedSiteApiBaseUrl = apiBaseVal;
                try { localStorage.setItem('shine_api_base_url', apiBaseVal); } catch {}
            }
            if (pinVal) return;
        }
    } catch {}
    try {
        const snap = await getDoc(doc(db, "Settings", "Config"));
        if (snap.exists() && snap.data().superAdminPin) superAdminPin = snap.data().superAdminPin;
    } catch (e) {
        console.warn("Settings load skipped:", e.message || e);
    }
}

// --- نظام قفل الحساب على جهاز واحد (Single Device Lock) ---
const DEVICE_ID_STORAGE_KEY = 'shine_device_id';
let pendingLockContext = null;

function generateLocalDeviceUuid() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return 'web_' + crypto.randomUUID();
    }
    return 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
}

async function getOrCreateDeviceId() {
    let localId = '';
    try { localId = localStorage.getItem(DEVICE_ID_STORAGE_KEY) || ''; } catch {}
    try {
        const capDevice = window.Capacitor?.Plugins?.Device;
        if (capDevice && typeof capDevice.getId === 'function') {
            const info = await capDevice.getId();
            if (info && info.identifier) {
                const natId = 'cap_' + String(info.identifier).trim();
                try { localStorage.setItem(DEVICE_ID_STORAGE_KEY, natId); } catch {}
                return natId;
            }
        }
    } catch {}
    if (localId) return localId;
    const generated = generateLocalDeviceUuid();
    try { localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated); } catch {}
    return generated;
}

async function getDeviceLabel() {
    try {
        const capDevice = window.Capacitor?.Plugins?.Device;
        if (capDevice && typeof capDevice.getInfo === 'function') {
            const info = await capDevice.getInfo();
            const parts = [info.manufacturer, info.model, info.platform ? `(${info.platform} ${info.osVersion || ''})` : '']
                .filter(Boolean).join(' ').trim();
            if (parts) return parts.slice(0, 80);
        }
    } catch {}
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'هاتف أندرويد';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'جهاز آيفون / iOS';
    if (/Windows|Macintosh|Linux/i.test(ua)) return 'متصفح كمبيوتر';
    return 'متصفح ويب';
}

async function verifyAndBindChildDevice(childId, childData) {
    const myDeviceId = await getOrCreateDeviceId();
    const myDeviceLabel = await getDeviceLabel();
    const existingDeviceId = String(childData?.deviceId || '').trim();

    if (!existingDeviceId) {
        await updateDoc(doc(db, "Children", childId), {
            deviceId: myDeviceId,
            deviceLabel: myDeviceLabel,
            deviceBoundAt: new Date(),
            lastLogin: new Date()
        });
        try { localStorage.setItem(`shine_last_login_ts_${childId}`, String(Date.now())); } catch {}
        if (childData) {
            childData.deviceId = myDeviceId;
            childData.deviceLabel = myDeviceLabel;
        }
        return { allowed: true, deviceId: myDeviceId, deviceLabel: myDeviceLabel };
    }

    if (existingDeviceId === myDeviceId) {
        if (shouldUpdateLastLogin(childId)) {
            updateDoc(doc(db, "Children", childId), { lastLogin: new Date() }).catch(() => {});
        }
        return { allowed: true, deviceId: myDeviceId, deviceLabel: childData.deviceLabel || myDeviceLabel };
    }

    return {
        allowed: false,
        oldDeviceId: existingDeviceId,
        oldDeviceLabel: childData.deviceLabel || 'جهاز مسجل مسبقاً',
        myDeviceId,
        myDeviceLabel
    };
}

async function showDeviceLockModal(ctx) {
    pendingLockContext = ctx;
    const modal = document.getElementById('device-lock-modal');
    if (!modal) return;
    const nameEl = document.getElementById('lock-child-name');
    const oldEl = document.getElementById('lock-old-device-label');
    const newEl = document.getElementById('lock-new-device-label');
    const reasonEl = document.getElementById('lock-request-reason');
    const statusEl = document.getElementById('lock-request-status');
    const submitBtn = document.getElementById('lock-request-submit-btn');

    if (nameEl) nameEl.innerText = ctx.childName || 'بطل SHINE';
    if (oldEl) oldEl.innerText = `${ctx.oldDeviceLabel || 'جهاز آخر'} (${String(ctx.oldDeviceId || '').slice(0, 10)}...)`;
    if (newEl) newEl.innerText = `${ctx.myDeviceLabel} (${String(ctx.myDeviceId || '').slice(0, 10)}...)`;
    if (reasonEl) reasonEl.value = '';
    if (statusEl) { statusEl.style.display = 'none'; statusEl.innerText = ''; }
    if (submitBtn) {
        setButtonLoading(submitBtn, false);
        submitBtn.style.display = 'block';
    }

    showShineModal(modal);
    try {
        const qPending = query(collection(db, "DeviceRequests"), where("childId", "==", ctx.childId), where("status", "==", "pending"));
        const snap = await getDocs(qPending);
        const alreadySent = snap.docs.some(d => d.data().newDeviceId === ctx.myDeviceId);
        if (alreadySent && statusEl && submitBtn) {
            statusEl.innerText = "⏳ طلبك لفتح الحساب على هذا الجهاز وصل بالفعل وقيد مراجعة القائد الأعلى.";
            statusEl.style.display = 'block';
            submitBtn.style.display = 'none';
        }
    } catch {}
}

document.getElementById('lock-request-submit-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('lock-request-submit-btn');
    const statusEl = document.getElementById('lock-request-status');
    if (!pendingLockContext || !btn || btn.disabled) return;
    const reason = (document.getElementById('lock-request-reason')?.value || '').trim() || 'تسجيل الدخول من جهاز جديد';
    setButtonLoading(btn, true, "جاري إرسال الطلب...");
    try {
        const qPending = query(collection(db, "DeviceRequests"), where("childId", "==", pendingLockContext.childId), where("status", "==", "pending"));
        const snap = await getDocs(qPending);
        const alreadySent = snap.docs.some(d => d.data().newDeviceId === pendingLockContext.myDeviceId);
        if (alreadySent) {
            if (statusEl) {
                statusEl.innerText = "⏳ تم إرسال طلبك مسبقاً وهو قيد مراجعة القائد الأعلى.";
                statusEl.style.display = 'block';
            }
            btn.style.display = 'none';
            return;
        }
        await addDoc(collection(db, "DeviceRequests"), {
            childId: pendingLockContext.childId,
            childName: pendingLockContext.childName || '',
            team: pendingLockContext.team || 'بدون فريق',
            oldDeviceId: pendingLockContext.oldDeviceId || '',
            oldDeviceLabel: pendingLockContext.oldDeviceLabel || '',
            newDeviceId: pendingLockContext.myDeviceId,
            newDeviceLabel: pendingLockContext.myDeviceLabel,
            reason,
            status: 'pending',
            timestamp: new Date()
        });
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        if (statusEl) {
            statusEl.innerText = "✅ تم إرسال الطلب للقائد الأعلى بنجاح! أول ما يوافق هتقدر تفتح حسابك من هنا.";
            statusEl.style.display = 'block';
        }
        btn.style.display = 'none';
    } catch (e) {
        triggerHaptic('error');
        alert("تعذر إرسال الطلب: " + (e?.message || "حاول مرة أخرى"));
    } finally {
        setButtonLoading(btn, false);
    }
});

document.getElementById('close-device-lock-btn')?.addEventListener('click', () => {
    pendingLockContext = null;
    closeShineModal(document.getElementById('device-lock-modal'));
});

// --- نظام النوع الأول: التذكير الأسبوعي الإلزامي بميعاد خاص لكل يوم (محلي 100% ولا يمكن إلغاؤه) ---
const WEEKDAYS_AR = [
    { id: 0, label: 'الأحد' },
    { id: 1, label: 'الاثنين' },
    { id: 2, label: 'الثلاثاء' },
    { id: 3, label: 'الأربعاء' },
    { id: 4, label: 'الخميس' },
    { id: 5, label: 'الجمعة' },
    { id: 6, label: 'السبت' }
];

function getCurrentWeekKey() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - d.getDay());
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getReminderStorageKey(childId) {
    return `shine_weekly_reminder_v2_${childId || 'guest'}`;
}

function isValidTimeStr(val) {
    return typeof val === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(val.trim());
}

function normalizeDayTimesMap(rawMap) {
    const map = {};
    WEEKDAYS_AR.forEach(w => {
        const v = rawMap && (rawMap[w.id] ?? rawMap[String(w.id)]);
        map[w.id] = isValidTimeStr(v) ? v.trim() : '';
    });
    return map;
}

function getMissingReminderDays(dayTimesMap) {
    const map = dayTimesMap || {};
    return WEEKDAYS_AR.filter(w => !isValidTimeStr(map[w.id] ?? map[String(w.id)]));
}

function hasAllSevenDayTimes(dayTimesMap) {
    return getMissingReminderDays(dayTimesMap).length === 0;
}

function loadWeeklyReminderConfig(childId) {
    try {
        const raw = localStorage.getItem(getReminderStorageKey(childId));
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.dayTimes && typeof parsed.dayTimes === 'object') {
                return {
                    weekKey: parsed.weekKey || '',
                    dayTimes: normalizeDayTimesMap(parsed.dayTimes),
                    updatedAt: parsed.updatedAt || 0
                };
            }
        }
    } catch {}
    return null;
}

function saveWeeklyReminderConfig(childId, dayTimesMap) {
    const cleanMap = normalizeDayTimesMap(dayTimesMap);
    const payload = {
        weekKey: getCurrentWeekKey(),
        dayTimes: cleanMap,
        updatedAt: Date.now()
    };
    try { localStorage.setItem(getReminderStorageKey(childId), JSON.stringify(payload)); } catch {}
    return payload;
}

function formatTimeArabic12h(timeStr) {
    if (!isValidTimeStr(timeStr)) return '--:--';
    const [hRaw, mRaw] = timeStr.split(':');
    const h24 = parseInt(hRaw, 10);
    const period = h24 >= 12 ? 'م' : 'ص';
    const h12 = h24 % 12 === 0 ? 12 : (h24 % 12);
    return `${h12}:${mRaw} ${period}`;
}

function formatReminderSummaryText(cfg) {
    if (!cfg || !cfg.dayTimes || !hasAllSevenDayTimes(cfg.dayTimes)) {
        return 'لم يتم اكتمال مواعيد الأيام السبعة لهذا الأسبوع بعد ⏰';
    }
    const items = WEEKDAYS_AR.map(w => `${w.label}: ${formatTimeArabic12h(cfg.dayTimes[w.id])}`).join(' • ');
    return `المواعيد المفعّلة (${cfg.weekKey === getCurrentWeekKey() ? 'هذا الأسبوع ✅' : 'أسبوع سابق — يرجى التأكيد ⏳'}): ${items}`;
}

function updateDayTimesProgressEl(progressEl, dayTimesMap) {
    if (!progressEl) return;
    const filledCount = WEEKDAYS_AR.length - getMissingReminderDays(dayTimesMap).length;
    if (filledCount === WEEKDAYS_AR.length) {
        progressEl.innerText = `ممتاز! تم تحديد مواعيد كل الأيام (${filledCount} من 7) ✅`;
        progressEl.classList.add('complete');
    } else {
        progressEl.innerText = `تم تحديد ${filledCount} من 7 أيام — لازم كل الأيام يبقي ليها ميعاد ⏰`;
        progressEl.classList.remove('complete');
    }
}

function highlightMissingDayRows(containerEl) {
    if (!containerEl) return;
    let firstMissing = null;
    containerEl.querySelectorAll('.day-time-row.missing').forEach(row => {
        if (!firstMissing) firstMissing = row;
        row.classList.remove('missing-alert');
        void row.offsetWidth;
        row.classList.add('missing-alert');
    });
    if (firstMissing) {
        try { firstMissing.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch {}
    }
}

function renderDayTimeRows(containerEl, stateMap, progressEl) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    WEEKDAYS_AR.forEach(w => {
        const currentVal = isValidTimeStr(stateMap[w.id]) ? stateMap[w.id] : '';
        const row = document.createElement('div');
        row.className = `day-time-row ${currentVal ? 'filled' : 'missing'}`;
        row.dataset.dayId = String(w.id);

        const info = document.createElement('div');
        info.className = 'day-time-row-info';

        const nameEl = document.createElement('span');
        nameEl.className = 'day-time-row-name';
        nameEl.innerText = w.label;

        const badgeEl = document.createElement('span');
        badgeEl.className = 'day-time-row-badge';
        badgeEl.innerText = currentVal ? `محدد (${formatTimeArabic12h(currentVal)}) ✅` : 'مطلوب تحديد الميعاد ⏰';

        info.appendChild(nameEl);
        info.appendChild(badgeEl);

        const input = document.createElement('input');
        input.type = 'time';
        input.required = true;
        input.className = 'day-time-input';
        input.value = currentVal;
        input.setAttribute('aria-label', `ميعاد يوم ${w.label}`);

        const syncRow = () => {
            const val = (input.value || '').trim();
            const valid = isValidTimeStr(val);
            stateMap[w.id] = valid ? val : '';
            row.classList.toggle('filled', valid);
            row.classList.toggle('missing', !valid);
            row.classList.remove('missing-alert');
            badgeEl.innerText = valid ? `محدد (${formatTimeArabic12h(val)}) ✅` : 'مطلوب تحديد الميعاد ⏰';
            updateDayTimesProgressEl(progressEl, stateMap);
        };

        input.addEventListener('input', syncRow);
        input.addEventListener('change', () => {
            triggerHaptic('tap');
            syncRow();
        });

        row.appendChild(info);
        row.appendChild(input);
        containerEl.appendChild(row);
    });
    updateDayTimesProgressEl(progressEl, stateMap);
}

async function scheduleWeeklyLocalNotifications(dayTimesMap, isTest = false) {
    const localNotifs = window.Capacitor?.Plugins?.LocalNotifications;
    if (localNotifs) {
        try {
            const perm = await localNotifs.checkPermissions();
            if (perm?.display !== 'granted') {
                await localNotifs.requestPermissions();
            }
            if (typeof localNotifs.createChannel === 'function') {
                await localNotifs.createChannel({
                    id: 'shine-reminders',
                    name: 'تذكير المهام الأسبوعي',
                    description: 'تنبيهات محلية لمهام SHINE بدون إنترنت',
                    importance: 4,
                    visibility: 1,
                    vibration: true
                }).catch(() => {});
            }
            if (isTest) {
                await localNotifs.schedule({
                    notifications: [{
                        id: 1099,
                        title: '🔔 تجربة تذكير مهام SHINE',
                        body: 'ممتاز! التنبيهات المحلية شغالة لكل يوم بميعاده حتى بدون إنترنت 🌟',
                        schedule: { at: new Date(Date.now() + 2000), allowWhileIdle: true },
                        channelId: 'shine-reminders'
                    }]
                });
                return { native: true };
            }
            await localNotifs.cancel({
                notifications: [1001, 1002, 1003, 1004, 1005, 1006, 1007].map(id => ({ id }))
            }).catch(() => {});

            const cleanMap = normalizeDayTimesMap(dayTimesMap);
            const notifications = WEEKDAYS_AR.map(w => {
                const timeStr = cleanMap[w.id];
                if (!isValidTimeStr(timeStr)) return null;
                const [hRaw, mRaw] = timeStr.split(':');
                const hour = Math.min(23, Math.max(0, parseInt(hRaw, 10) || 18));
                const minute = Math.min(59, Math.max(0, parseInt(mRaw, 10) || 0));
                return {
                    id: 1001 + w.id,
                    title: `⭐ مهام SHINE ليوم ${w.label}!`,
                    body: 'يلا افتح التطبيق واعمل مهامك النهاردة واجمع نجوم وشوكولاتة 🌟🍫',
                    schedule: {
                        on: { weekday: w.id + 1, hour, minute },
                        repeats: true,
                        allowWhileIdle: true
                    },
                    channelId: 'shine-reminders'
                };
            }).filter(Boolean);

            if (notifications.length > 0) {
                await localNotifs.schedule({ notifications });
            }
            return { native: true };
        } catch (e) {
            console.warn("LocalNotifications schedule skipped:", e?.message || e);
        }
    }

    // Fallback for Web / Desktop preview
    if (isTest && typeof Notification !== 'undefined') {
        try {
            if (Notification.permission === 'default') await Notification.requestPermission();
            if (Notification.permission === 'granted') {
                if (navigator.serviceWorker?.controller || 'serviceWorker' in navigator) {
                    const reg = await navigator.serviceWorker.getRegistration();
                    if (reg && typeof reg.showNotification === 'function') {
                        await reg.showNotification('🔔 تجربة تذكير مهام SHINE', {
                            body: 'التذكير الأسبوعي محفوظ! (في نسخة الأندرويد يعمل كل يوم في ميعاده بدون نت)',
                            icon: './icon-512.png'
                        });
                        return { native: false, webShown: true };
                    }
                }
                new Notification('🔔 تجربة تذكير مهام SHINE', {
                    body: 'التذكير الأسبوعي محفوظ على جهازك!',
                    icon: './icon-512.png'
                });
                return { native: false, webShown: true };
            }
        } catch {}
    }
    return { native: false };
}

let modalDayTimesMap = normalizeDayTimesMap({});
let prefDayTimesMap = normalizeDayTimesMap({});

function syncChildReminderPrefsUI() {
    if (!currentChildId) return;
    const cfg = loadWeeklyReminderConfig(currentChildId);
    prefDayTimesMap = normalizeDayTimesMap(cfg?.dayTimes || {});
    renderDayTimeRows(
        document.getElementById('pref-reminder-days'),
        prefDayTimesMap,
        document.getElementById('pref-reminder-progress')
    );
    const summaryEl = document.getElementById('pref-reminder-summary');
    if (summaryEl) summaryEl.innerText = formatReminderSummaryText(cfg);
}

function areDayTimeMapsEqual(a, b) {
    return WEEKDAYS_AR.every(w => (a?.[w.id] || '') === (b?.[w.id] || ''));
}

function ensureChildRemindersCompleteBeforeExit(onProceed) {
    const remindersSub = document.getElementById('prefs-sub-reminders');
    const isRemindersTabOpen = Boolean(
        currentChildId &&
        preferencesModal &&
        preferencesModal.style.display === 'flex' &&
        remindersSub &&
        remindersSub.style.display !== 'none'
    );
    if (!isRemindersTabOpen) {
        if (typeof onProceed === 'function') onProceed();
        return true;
    }

    const missing = getMissingReminderDays(prefDayTimesMap);
    if (missing.length > 0) {
        triggerHaptic('error');
        highlightMissingDayRows(document.getElementById('pref-reminder-days'));
        const missingNames = missing.map(w => w.label).join('، ');
        alert(`مينفعش تطلع من التاب غير لما تحط ميعاد لكل أيام الأسبوع السبعة!\nالأيام اللي لسه من غير ميعاد: ${missingNames} ⏰`);
        return false;
    }

    const existing = loadWeeklyReminderConfig(currentChildId);
    if (!existing || existing.weekKey !== getCurrentWeekKey() || !areDayTimeMapsEqual(existing.dayTimes, prefDayTimesMap)) {
        const saved = saveWeeklyReminderConfig(currentChildId, prefDayTimesMap);
        scheduleWeeklyLocalNotifications(saved.dayTimes, false);
        const summaryEl = document.getElementById('pref-reminder-summary');
        if (summaryEl) summaryEl.innerText = formatReminderSummaryText(saved);
    }

    if (typeof onProceed === 'function') onProceed();
    return true;
}

function checkMandatoryWeeklyReminder() {
    if (!currentChildId) return;
    if (dashboardSection && dashboardSection.style.display === 'none') return;
    const envModal = document.getElementById('envelope-popup-modal');
    if (envModal && envModal.style.display === 'flex') return;
    if (currentPendingEnvelope) return;

    const cfg = loadWeeklyReminderConfig(currentChildId);
    if (cfg && cfg.weekKey === getCurrentWeekKey() && hasAllSevenDayTimes(cfg.dayTimes)) {
        syncChildReminderPrefsUI();
        return;
    }

    const modal = document.getElementById('weekly-reminder-modal');
    if (!modal || modal.style.display === 'flex') return;
    modalDayTimesMap = normalizeDayTimesMap(cfg?.dayTimes || {});
    renderDayTimeRows(
        document.getElementById('weekly-modal-days'),
        modalDayTimesMap,
        document.getElementById('weekly-modal-progress')
    );
    showShineModal(modal);
}

document.getElementById('weekly-modal-confirm-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('weekly-modal-confirm-btn');
    if (!currentChildId || !btn || btn.disabled) return;
    const missing = getMissingReminderDays(modalDayTimesMap);
    if (missing.length > 0) {
        triggerHaptic('error');
        highlightMissingDayRows(document.getElementById('weekly-modal-days'));
        const missingNames = missing.map(w => w.label).join('، ');
        return alert(`لازم تحط ميعاد لكل أيام الأسبوع السبعة قبل المتابعة!\nالأيام الناقصة: ${missingNames} ⏰`);
    }
    setButtonLoading(btn, true, "جاري الحفظ والتفعيل...");
    try {
        const saved = saveWeeklyReminderConfig(currentChildId, modalDayTimesMap);
        await scheduleWeeklyLocalNotifications(saved.dayTimes, false);
        syncChildReminderPrefsUI();
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        closeShineModal(document.getElementById('weekly-reminder-modal'));
    } finally {
        setButtonLoading(btn, false);
    }
});

document.getElementById('pref-save-reminder-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('pref-save-reminder-btn');
    if (!currentChildId || !btn || btn.disabled) return;
    const missing = getMissingReminderDays(prefDayTimesMap);
    if (missing.length > 0) {
        triggerHaptic('error');
        highlightMissingDayRows(document.getElementById('pref-reminder-days'));
        const missingNames = missing.map(w => w.label).join('، ');
        return alert(`مينفعش تسيب يوم من غير ميعاد! حدد ميعاد لكل الـ 7 أيام أولاً:\nالأيام الناقصة: ${missingNames} ⏰`);
    }
    setButtonLoading(btn, true, "جاري التحديث...");
    try {
        const saved = saveWeeklyReminderConfig(currentChildId, prefDayTimesMap);
        await scheduleWeeklyLocalNotifications(saved.dayTimes, false);
        syncChildReminderPrefsUI();
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        alert("تم حفظ وجدولة مواعيد كل أيام الأسبوع السبعة على جهازك بنجاح! ⏰✅");
    } finally {
        setButtonLoading(btn, false);
    }
});

document.getElementById('pref-test-reminder-btn')?.addEventListener('click', async () => {
    const res = await scheduleWeeklyLocalNotifications(prefDayTimesMap, true);
    triggerHaptic('festiveTap');
    if (!res.native && !res.webShown) {
        alert("🔔 معاينة: ⭐ مهام SHINE بتنادي يا بطل! (في تطبيق الأندرويد سيظهر كإشعار نظام كل يوم في ميعاده حتى بدون إنترنت).");
    }
});

// --- نظام النوع الثاني: إشعارات Push (FCM) بأقل استهلاك للكتابة ---
if ('serviceWorker' in navigator && !isCapacitorNativeApp() && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
}

let pushListenersBound = false;
let pushForceSyncNextToken = false;
let pushRegistrationTimeout = null;
let pushDiagnosticState = {
    status: 'idle', // 'idle' | 'registering' | 'active' | 'denied' | 'unsupported' | 'error'
    reason: '',
    tokenPreview: '',
    topics: [],
    updatedAt: 0
};

function refreshChildPushStatusUI() {
    const statusEl = document.getElementById('pref-push-status');
    const detailEl = document.getElementById('pref-push-detail');
    if (!statusEl) return;

    const st = pushDiagnosticState.status;
    const hasDbToken = Boolean(currentChildDataCache?.fcmToken);

    if (st === 'active') {
        statusEl.innerText = 'مفعّل ومسجل على هذا الجهاز 📲✅';
        statusEl.style.color = 'var(--xmas-success)';
        if (detailEl) {
            const topicsTxt = pushDiagnosticState.topics?.length ? ` • القنوات: ${pushDiagnosticState.topics.length}` : '';
            detailEl.innerText = `معرّف الإشعارات: ${pushDiagnosticState.tokenPreview || 'مسجل'}${topicsTxt}`;
        }
    } else if (st === 'registering') {
        statusEl.innerText = 'جاري ربط الجهاز بخدمة الإشعارات... ⏳';
        statusEl.style.color = 'var(--xmas-gold-text)';
        if (detailEl) detailEl.innerText = 'يتم طلب رمز الإشعارات من Firebase الآن.';
    } else if (st === 'denied') {
        statusEl.innerText = 'مغلق من صلاحيات الجهاز 🔕';
        statusEl.style.color = '#ff8fa3';
        if (detailEl) detailEl.innerText = pushDiagnosticState.reason || 'اسمح بصلاحية الإشعارات من إعدادات الموبايل للتطبيق.';
    } else if (st === 'error') {
        statusEl.innerText = 'فشل ربط الجهاز بالإشعارات ❌';
        statusEl.style.color = '#ff8fa3';
        if (detailEl) detailEl.innerText = pushDiagnosticState.reason || 'تأكد أن التطبيق هو النسخة الأصلية (وليس App Clone) وبُني بملف google-services.json.';
    } else if (st === 'unsupported') {
        statusEl.innerText = hasDbToken ? 'مسجل من تطبيق أندرويد سابق 📲 (الجلسة الحالية ويب)' : 'غير متاح في المتصفح 🌐';
        statusEl.style.color = hasDbToken ? 'var(--xmas-success)' : 'var(--xmas-gold-text)';
        if (detailEl) detailEl.innerText = pushDiagnosticState.reason || 'إشعارات Push الفورية تعمل عند الدخول من تطبيق الأندرويد (SHINE APK الأصلي).';
    } else {
        statusEl.innerText = hasDbToken ? 'مسجل في قاعدة البيانات 📲' : 'لم يتم تسجيل الجهاز بعد 🔕';
        statusEl.style.color = hasDbToken ? 'var(--xmas-success)' : 'var(--xmas-gold-text)';
        if (detailEl) detailEl.innerText = hasDbToken ? 'اضغط زر الفحص بالأسفل لتأكيد الربط على هذا الجهاز.' : 'اضغط زر الفحص لإعادة محاولة ربط الإشعارات.';
    }
}

async function syncFcmTokenAndTopicsIfNeeded(childId, childTeam, token, forceSync = false) {
    if (!childId || !token) return;
    const metaKey = `shine_fcm_meta_${childId}`;
    let prev = null;
    try { prev = JSON.parse(localStorage.getItem(metaKey) || 'null'); } catch {}
    const cleanTeam = childTeam || '';
    const dbHasSameToken = Boolean(currentChildDataCache && currentChildDataCache.fcmToken === token);

    if (!forceSync && prev && prev.token === token && prev.team === cleanTeam && dbHasSameToken) {
        pushDiagnosticState = {
            status: 'active',
            reason: 'الجهاز مربوط وجاهز لاستقبال الإشعارات',
            tokenPreview: `${token.slice(0, 10)}...${token.slice(-4)}`,
            topics: Array.isArray(prev.topics) ? prev.topics : [],
            updatedAt: Date.now()
        };
        refreshChildPushStatusUI();
        return; // Zero DB writes & zero API calls if nothing changed!
    }

    let subscribedTopics = Array.isArray(prev?.topics) ? prev.topics : [];
    try {
        if (forceSync || !prev || prev.token !== token || !dbHasSameToken) {
            await updateDoc(doc(db, "Children", childId), {
                fcmToken: token,
                fcmUpdatedAt: new Date()
            });
            if (currentChildDataCache) {
                currentChildDataCache.fcmToken = token;
            }
            setDoc(doc(db, "Settings", "NotificationsStats"), {
                dbOpsCount: increment(1)
            }, { merge: true }).catch(() => {});
        }
        if (!cachedSiteApiBaseUrl) {
            await loadSettings().catch(() => {});
        }
        const subUrl = getShineApiUrl('/api/push/subscribe-topic');
        if (subUrl) {
            const subRes = await fetch(subUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token,
                    childId,
                    oldTeamName: prev?.team || ''
                })
            }).catch(() => null);
            if (subRes && subRes.ok) {
                const subJson = await subRes.json().catch(() => null);
                if (subJson && Array.isArray(subJson.topics)) {
                    subscribedTopics = subJson.topics;
                }
            }
        }
        try {
            localStorage.setItem(metaKey, JSON.stringify({ token, team: cleanTeam, topics: subscribedTopics, ts: Date.now() }));
        } catch {}
        pushDiagnosticState = {
            status: 'active',
            reason: 'تم ربط الجهاز وتحديث قاعدة البيانات بنجاح',
            tokenPreview: `${token.slice(0, 10)}...${token.slice(-4)}`,
            topics: subscribedTopics,
            updatedAt: Date.now()
        };
        refreshChildPushStatusUI();
    } catch (e) {
        pushDiagnosticState = {
            status: 'error',
            reason: `تعذر حفظ رمز الإشعارات في القاعدة: ${e?.message || 'تحقق من الإنترنت'}`,
            tokenPreview: `${token.slice(0, 8)}...`,
            topics: [],
            updatedAt: Date.now()
        };
        refreshChildPushStatusUI();
        console.warn("FCM token sync skipped:", e?.message || e);
    }
}

async function initChildPushNotifications(childId, childTeam, options = {}) {
    if (!childId) return;
    const forceSync = Boolean(options?.forceSync);
    const pushPlugin = window.Capacitor?.Plugins?.PushNotifications;
    if (!pushPlugin) {
        pushDiagnosticState = {
            status: 'unsupported',
            reason: isCapacitorNativeApp()
                ? 'إضافة PushNotifications غير مدمجة في هذه النسخة من الـ APK (يلزم تحديث الـ APK لآخر إصدار).'
                : 'أنت فاتح من المتصفح وليس تطبيق الـ APK؛ إشعارات النظام الفورية تعمل داخل تطبيق الأندرويد الأصلي فقط.',
            tokenPreview: '',
            topics: [],
            updatedAt: Date.now()
        };
        refreshChildPushStatusUI();
        return;
    }

    if (forceSync) pushForceSyncNextToken = true;

    try {
        if (typeof pushPlugin.createChannel === 'function') {
            await pushPlugin.createChannel({
                id: 'shine_push_alerts',
                name: 'إشعارات القادة والهدايا',
                description: 'إشعارات الهدايا والخصومات والرسائل من القادة',
                importance: 5,
                visibility: 1,
                vibration: true
            }).catch(() => {});
        }

        if (!pushListenersBound) {
            pushListenersBound = true;
            pushPlugin.addListener('registration', (regToken) => {
                if (pushRegistrationTimeout) {
                    clearTimeout(pushRegistrationTimeout);
                    pushRegistrationTimeout = null;
                }
                if (regToken && regToken.value && currentChildId) {
                    const shouldForce = pushForceSyncNextToken;
                    pushForceSyncNextToken = false;
                    syncFcmTokenAndTopicsIfNeeded(currentChildId, currentChildTeam, regToken.value, shouldForce);
                }
            });
            pushPlugin.addListener('registrationError', (err) => {
                if (pushRegistrationTimeout) {
                    clearTimeout(pushRegistrationTimeout);
                    pushRegistrationTimeout = null;
                }
                pushForceSyncNextToken = false;
                const rawErr = err?.error || err?.message || (typeof err === 'string' ? err : JSON.stringify(err || {}));
                pushDiagnosticState = {
                    status: 'error',
                    reason: `فشل تسجيل FCM (${String(rawErr).slice(0, 120)}). لو فاتح من App Clone أو APK بدون GOOGLE_SERVICES_JSON فخدمات جوجل ترفض التسجيل.`,
                    tokenPreview: '',
                    topics: [],
                    updatedAt: Date.now()
                };
                refreshChildPushStatusUI();
                console.warn("Push registrationError:", rawErr);
            });
            pushPlugin.addListener('pushNotificationReceived', (notif) => {
                const cat = notif?.data?.category || 'general';
                if (cat === 'deduction') {
                    triggerHaptic('warning', true);
                    ShineAudio.playDeductionSound(true);
                } else if (cat === 'gift') {
                    triggerHaptic('celebration', true);
                    ShineAudio.playGiftChime(true);
                } else {
                    triggerHaptic('open', true);
                    ShineAudio.playBell(true);
                }
                const localNotifs = window.Capacitor?.Plugins?.LocalNotifications;
                if (localNotifs && (notif?.title || notif?.body)) {
                    localNotifs.schedule({
                        notifications: [{
                            id: Math.floor(2000 + (Date.now() % 100000)),
                            title: notif.title || 'SHINE 🎄',
                            body: notif.body || 'لديك إشعار جديد!',
                            schedule: { at: new Date(Date.now() + 200), allowWhileIdle: true },
                            channelId: 'shine_push_alerts'
                        }]
                    }).catch(() => {});
                }
                checkUnreadNotifications();
                checkEnvelopes();
            });
            pushPlugin.addListener('pushNotificationActionPerformed', () => {
                checkUnreadNotifications();
                checkEnvelopes();
            });
        }

        let perm = await pushPlugin.checkPermissions();
        if (perm?.receive === 'prompt' || perm?.receive === 'prompt-with-rationale') {
            perm = await pushPlugin.requestPermissions();
        }
        if (perm?.receive === 'granted') {
            pushDiagnosticState = {
                status: 'registering',
                reason: 'جاري تسجيل الجهاز لدى Google FCM...',
                tokenPreview: '',
                topics: [],
                updatedAt: Date.now()
            };
            refreshChildPushStatusUI();
            if (pushRegistrationTimeout) clearTimeout(pushRegistrationTimeout);
            pushRegistrationTimeout = setTimeout(() => {
                if (pushDiagnosticState.status === 'registering') {
                    pushForceSyncNextToken = false;
                    pushDiagnosticState = {
                        status: 'error',
                        reason: 'لم يرد Google FCM برمز للجهاز — يحدث ذلك عادةً في تطبيقات الاستنساخ (App Clone) التي تغيّر اسم الحزمة أو عند بناء APK بدون GOOGLE_SERVICES_JSON.',
                        tokenPreview: '',
                        topics: [],
                        updatedAt: Date.now()
                    };
                    refreshChildPushStatusUI();
                }
            }, 6000);
            await pushPlugin.register();
        } else {
            pushForceSyncNextToken = false;
            pushDiagnosticState = {
                status: 'denied',
                reason: 'صلاحية الإشعارات غير مفعلة لهذا التطبيق في إعدادات الأندرويد.',
                tokenPreview: '',
                topics: [],
                updatedAt: Date.now()
            };
            refreshChildPushStatusUI();
        }
    } catch (e) {
        pushForceSyncNextToken = false;
        const msg = e?.message || String(e || 'Unknown error');
        pushDiagnosticState = {
            status: 'error',
            reason: `خطأ أثناء تهيئة الإشعارات (${msg.slice(0, 120)}). تأكد من النسخة الأصلية وخدمات جوجل وGOOGLE_SERVICES_JSON.`,
            tokenPreview: '',
            topics: [],
            updatedAt: Date.now()
        };
        refreshChildPushStatusUI();
        console.warn("Push init skipped:", msg);
    }
}

// --- 2. الإشعارات والأرشيف والتنظيف (محسّنة لتقليل استهلاك القراءة) ---
let notifPruneCounter = 0;
let leaderNotifPruneCounter = 0;

async function createNotification(childId, message) {
    const coll = collection(db, "Notifications");
    await addDoc(coll, { childId, message, read: false, timestamp: new Date() });
    notifPruneCounter++;
    if (notifPruneCounter % 4 !== 0) return;
    const q = query(coll, where("childId", "==", childId));
    const snap = await getDocs(q);
    let notifs = [];
    snap.forEach(d => notifs.push({ id: d.id, ...d.data() }));
    if (notifs.length > 15) {
        notifs.sort((a, b) => toMillis(a.timestamp) - toMillis(b.timestamp));
        const toDelete = notifs.slice(0, notifs.length - 15);
        for (let n of toDelete) await deleteDoc(doc(db, "Notifications", n.id));
    }
}

async function createLeaderNotification(message, teamName = "All") {
    const coll = collection(db, "LeaderNotifications");
    await addDoc(coll, { message, teamName, read: false, timestamp: new Date() });
    leaderNotifPruneCounter++;
    if (leaderNotifPruneCounter % 4 !== 0) return;
    const snap = await getDocs(coll);
    let notifs = [];
    snap.forEach(d => notifs.push({ id: d.id, ...d.data() }));
    if (notifs.length > 15) {
        notifs.sort((a, b) => toMillis(a.timestamp) - toMillis(b.timestamp));
        const toDelete = notifs.slice(0, notifs.length - 15);
        for (let n of toDelete) await deleteDoc(doc(db, "LeaderNotifications", n.id));
    }
}

async function logToArchive(action, details, teamName = "All") {
    await addDoc(collection(db, "Archives"), {
        action, details, teamName, timestamp: new Date()
    });
}

async function runCleanup() {
    try {
        const CLEANUP_TTL_MS = 12 * 60 * 60 * 1000;
        const lastCleanup = Number(localStorage.getItem('shine_last_cleanup_ts') || 0);
        if (lastCleanup && (Date.now() - lastCleanup < CLEANUP_TTL_MS)) {
            return;
        }
        localStorage.setItem('shine_last_cleanup_ts', String(Date.now()));

        const nowMs = Date.now();
        const sSnap = await getDocs(query(collection(db, "Submissions"), where("timestamp", "<", new Date(nowMs - 24 * 60 * 60 * 1000))));
        for (const d of sSnap.docs) {
            const data = d.data();
            const tsMs = toMillis(data.timestamp);
            if (!tsMs) continue;
            const diffDays = (nowMs - tsMs) / (1000 * 60 * 60 * 24);

            if (data.status === "pending") {
                if (diffDays > 7) {
                    if (data.photoURL) await addDoc(collection(db, "Images_To_Delete"), { url: data.photoURL, timestamp: new Date() });
                    await deleteDoc(d.ref);
                    await createNotification(data.childId, `تم حذف مهمة (${data.taskName}) لعدم مراجعتها.`);
                    await createLeaderNotification(`تم حذف مهمة (${data.childName} - ${data.taskName}) لعدم المراجعة.`, data.team || "All");
                    await logToArchive("حذف تلقائي", `تم حذف مهمة ${data.childName} لعدم المراجعة`, data.team || "All");
                } else if (diffDays > 6 && !data.warningSent) {
                    await updateDoc(d.ref, { warningSent: true });
                    await createNotification(data.childId, `تنبيه: مهمتك (${data.taskName}) ستحذف خلال 24 ساعة إذا لم يتم مراجعتها.`);
                    await createLeaderNotification(`تنبيه: مهمة (${data.childName}) ستحذف خلال 24 ساعة.`, data.team || "All");
                }
            } else {
                const diffHours = (nowMs - tsMs) / (1000 * 60 * 60);
                if (diffHours > 24) {
                    if (data.photoURL) await addDoc(collection(db, "Images_To_Delete"), { url: data.photoURL, timestamp: new Date() });
                    await deleteDoc(d.ref);
                }
            }
        }
        const aSnap = await getDocs(query(collection(db, "Archives"), where("timestamp", "<", new Date(nowMs - 7 * 24 * 60 * 60 * 1000))));
        for (const d of aSnap.docs) {
            const archMs = toMillis(d.data().timestamp);
            if (!archMs) continue;
            const diffDays = (nowMs - archMs) / (1000 * 60 * 60 * 24);
            if (diffDays > 7) await deleteDoc(d.ref);
        }
        const oldCutoff = new Date(nowMs - 90 * 24 * 60 * 60 * 1000);
        let purged = 0;
        for (const collName of ["Purchases", "TeamPurchases"]) {
            if (purged >= 50) break;
            const snap = await getDocs(query(collection(db, collName), where("timestamp", "<", oldCutoff)));
            for (const d of snap.docs) {
                if (purged >= 50) break;
                const data = d.data();
                if (data.delivered !== true) continue;
                await deleteDoc(d.ref);
                purged++;
            }
        }
    } catch (e) {
        console.warn("Cleanup skipped:", e.message || e);
    }
}

// --- نظام الظرف الاحتفالي للطفل (Christmas Envelope Popup & Aura) ---
let currentPendingEnvelope = null;
let isCheckingPendingEnvelopes = false;
let latestPersonalEnvelopeSnap = null;
let latestTeamEnvelopeSnap = null;

function pickPendingEnvelopeFromSnapshots(personalSnap, teamSnap) {
    let found = null;
    if (personalSnap) {
        personalSnap.forEach(d => {
            const data = d.data();
            if (!found && !data.read) {
                found = { id: d.id, ...data };
            }
        });
    }
    if (!found && teamSnap) {
        teamSnap.forEach(d => {
            const data = d.data();
            if (data.target !== 'team') return;
            const opened = Array.isArray(data.openedBy) ? data.openedBy : [];
            if (!found && !opened.includes(currentChildId)) {
                found = { id: d.id, ...data };
            }
        });
    }
    return found;
}

async function checkPendingEnvelopesForChild(fromSnapshotOnly = false) {
    if (!currentChildId || isCheckingPendingEnvelopes) return;
    const modal = document.getElementById('envelope-popup-modal');
    if (modal && modal.style.display === 'flex') return;

    const cachedFound = pickPendingEnvelopeFromSnapshots(latestPersonalEnvelopeSnap, latestTeamEnvelopeSnap);
    if (cachedFound) {
        showEnvelopePopup(cachedFound);
        return;
    }
    if (fromSnapshotOnly && latestPersonalEnvelopeSnap && latestTeamEnvelopeSnap) {
        return;
    }

    isCheckingPendingEnvelopes = true;
    try {
        const qPersonal = query(collection(db, "Envelopes"), where("childId", "==", currentChildId), where("read", "==", false));
        const qTeam = (currentChildTeam && currentChildTeam !== "بدون فريق")
            ? query(collection(db, "Envelopes"), where("teamName", "in", [currentChildTeam, "All"]))
            : query(collection(db, "Envelopes"), where("teamName", "==", "All"));
        const [snapPersonal, snapTeam] = await Promise.all([getDocs(qPersonal), getDocs(qTeam)]);
        latestPersonalEnvelopeSnap = snapPersonal;
        latestTeamEnvelopeSnap = snapTeam;
        const found = pickPendingEnvelopeFromSnapshots(snapPersonal, snapTeam);
        if (found) showEnvelopePopup(found);
        else checkMandatoryWeeklyReminder();
    } catch (e) {
        console.warn("Envelope check:", e);
        checkMandatoryWeeklyReminder();
    } finally {
        isCheckingPendingEnvelopes = false;
    }
}

async function checkEnvelopes() {
    await checkPendingEnvelopesForChild(false);
}

let isUnwrappingEnvelope = false;
let isClaimingEnvelope = false;

function showEnvelopePopup(env) {
    currentPendingEnvelope = env;
    isUnwrappingEnvelope = false;
    isClaimingEnvelope = false;
    const modal = document.getElementById('envelope-popup-modal');
    const card = document.getElementById('env-modal-card');
    const sealedBox = document.getElementById('env-popup-sealed');
    const revealedBox = document.getElementById('env-popup-revealed');
    const senderBadge = document.getElementById('env-sender-badge');
    const senderPreview = document.getElementById('env-sender-label-preview');
    const messageTitle = document.getElementById('env-message-title-label');
    const santaFooter = document.getElementById('env-santa-footer');
    const sealEl = document.getElementById('xmas-env-seal');
    const sealedTitle = document.getElementById('env-sealed-title');
    const sealedSub = document.getElementById('env-sealed-sub');
    const openBtn = document.getElementById('env-open-trigger-btn');
    const claimBtn = document.getElementById('env-claim-btn');

    if (!modal || !sealedBox || !revealedBox) return;
    if (claimBtn) setButtonLoading(claimBtn, false);

    const isSuper = env.senderRole === 'super';
    const senderTitle = isSuper ? 'القائد الأعلى 👑' : (env.senderName ? `القائد (${env.senderName}) 🛡️` : 'القائد 🛡️');
    const isDeduction = Number(env.amount) < 0;

    if (card) {
        card.classList.toggle('deduction-theme', isDeduction);
    }

    if (senderBadge) {
        senderBadge.innerText = isDeduction
            ? `⚠️ تنبيه خصم من ${senderTitle}`
            : `🎄 هدية كريسماس خاصة من ${senderTitle} 🎁`;
        senderBadge.style.background = isDeduction ? 'rgba(230, 57, 70, 0.25)' : 'rgba(217, 4, 41, 0.25)';
        senderBadge.style.borderColor = isDeduction ? '#e63946' : 'rgba(255, 183, 3, 0.65)';
        senderBadge.style.color = isDeduction ? '#ffb3c1' : '#ffd166';
    }

    if (sealEl) {
        sealEl.innerText = isDeduction ? '⚠️' : '🎅';
    }
    if (sealedTitle) {
        sealedTitle.innerText = isDeduction ? 'ظرف تنبيه من القائد!' : 'ظرف كريسماس سري!';
        sealedTitle.style.color = isDeduction ? '#ff8fa3' : '#ffd166';
    }
    if (sealedSub) {
        sealedSub.innerText = isDeduction
            ? 'يوجد خصم مسجل.. افتح الظرف لمعرفة التفاصيل والسبب 📋'
            : 'مختوم بختم بابا نويل خصيصاً ليك.. المس الظرف لفتحه! ✨';
    }
    if (openBtn) {
        openBtn.innerText = isDeduction ? 'فتح الظرف وقراءة السبب 📄' : 'افتح الظرف الآن ✂️🎁';
    }
    if (claimBtn) {
        claimBtn.innerText = isDeduction ? 'فهمت، تأكيد واستمرار ✓' : 'استلام الهدية وتأكيد 🎁✨';
    }

    if (senderPreview) {
        senderPreview.innerText = `المرسل: ${senderTitle}`;
    }

    if (messageTitle) {
        messageTitle.innerText = isDeduction ? `⚠️ سبب الخصم من ${senderTitle}:` : `💌 رسالة ${senderTitle}:`;
    }

    if (santaFooter) {
        santaFooter.innerText = isDeduction
            ? `شد حيلك في المهام الجاية وتعوض النقاط بسرعة 💪`
            : `موقع من ورشة سانتا كلوز (بابا نويل) و${senderTitle} 🎅✨`;
    }

    sealedBox.classList.remove('env-unwrapping');
    sealedBox.style.display = 'block';
    revealedBox.style.display = 'none';
    showShineModal(modal);

    if (isDeduction) {
        triggerHaptic('warning', true);
        ShineAudio.playDeductionSound(true);
    } else {
        triggerHaptic('open', true);
        ShineAudio.playGiftChime(true);
    }
}

window.triggerEnvelopeUnwrap = function() {
    if (!currentPendingEnvelope || isUnwrappingEnvelope) return;
    isUnwrappingEnvelope = true;
    const env = currentPendingEnvelope;
    const sealedBox = document.getElementById('env-popup-sealed');
    const revealedBox = document.getElementById('env-popup-revealed');
    const banner = document.getElementById('env-reward-banner');
    const msgEl = document.getElementById('env-message-text');
    const teamStatusBox = document.getElementById('env-team-status-box');
    const teamStatusText = document.getElementById('env-team-status-text');

    if (banner) {
        if (env.type === 'item') {
            banner.innerText = `🎁 هدية: ${env.itemName || 'مفاجأة'}`;
        } else {
            const amt = Number(env.amount) || 0;
            const sign = amt > 0 ? '+' : '';
            const unit = env.type === 'xp' ? 'نجوم 🌟' : 'شوكولاتة 🍫';
            banner.innerText = `${amt < 0 ? '⬇️ ' : ''}${sign}${amt} ${unit}`;
        }
    }

    const isDeduction = Number(env.amount) < 0;
    if (msgEl) {
        msgEl.innerText = env.message || (isDeduction
            ? 'تم تسجيل خصم على رصيدك. التزم في المهام الجاية يا بطل!'
            : 'كل سنة وأنت طيب يا بطل! استمر في التميز والإبداع 🎄✨');
    }

    if (teamStatusBox && teamStatusText) {
        if (env.target === 'team') {
            teamStatusBox.style.display = 'block';
            const count = (env.openedBy?.length || 0);
            teamStatusText.innerText = `🏰 ظرف الفرقة: فتح الظرف حتى الآن ${count} من أبطال فرقتك!`;
        } else {
            teamStatusBox.style.display = 'none';
        }
    }

    const revealContent = () => {
        if (sealedBox) {
            sealedBox.style.display = 'none';
            sealedBox.classList.remove('env-unwrapping');
        }
        if (revealedBox) revealedBox.style.display = 'block';
        if (isDeduction) {
            triggerHaptic('warning', true);
            ShineAudio.playDeductionSound(true);
        } else {
            triggerHaptic('celebration', true);
            ShineAudio.playRewardSound(true);
            triggerConfetti();
        }
        isUnwrappingEnvelope = false;
    };

    const animMode = shinePrefs.animationMode || 'full';
    if (sealedBox && animMode !== 'off') {
        sealedBox.classList.add('env-unwrapping');
        ShineAudio.playBell(true);
        setTimeout(revealContent, 310);
    } else {
        revealContent();
    }
};

window.claimEnvelopeReward = async function() {
    const btn = document.getElementById('env-claim-btn');
    if (!currentPendingEnvelope || !currentChildId || isClaimingEnvelope) return;
    isClaimingEnvelope = true;
    const env = currentPendingEnvelope;
    const isDeduction = Number(env.amount) < 0;
    setButtonLoading(btn, true, isDeduction ? "جاري التأكيد..." : "جاري الاستلام...");

    try {
        // 1. تطبيق المكافأة أو الخصم على حساب الطفل
        if (env.type === 'xp') {
            const amt = Number(env.amount) || 0;
            await updateDoc(doc(db, "Children", currentChildId), { xp: increment(amt) });
            if (currentChildTeam && currentChildTeam !== "بدون فريق") {
                const q = query(collection(db, "Teams"), where("name", "==", currentChildTeam));
                const teamSnap = await getDocs(q);
                if (!teamSnap.empty) await updateDoc(doc(db, "Teams", teamSnap.docs[0].id), { totalXP: increment(amt) });
            }
        } else if (env.type === 'coins') {
            const amt = Number(env.amount) || 0;
            await updateDoc(doc(db, "Children", currentChildId), { coins: increment(amt) });
        } else if (env.type === 'item') {
            await addDoc(collection(db, "Purchases"), {
                childId: currentChildId,
                childName: currentChildName || '',
                team: currentChildTeam || '',
                itemName: env.itemName || 'هدية خاصة',
                price: 0,
                timestamp: new Date(),
                delivered: false
            });
        }

        // 2. تحديث حالة الظرف في قاعدة البيانات
        if (env.target === 'team') {
            await updateDoc(doc(db, "Envelopes", env.id), {
                openedBy: arrayUnion(currentChildId)
            });
        } else {
            await updateDoc(doc(db, "Envelopes", env.id), {
                read: true,
                claimed: true,
                claimedAt: new Date()
            });
        }

        // 3. تسجيل الإشعار في مجموعة الإشعارات ليبقى في سجل الطفل
        const senderLabel = env.senderRole === 'super'
            ? 'القائد الأعلى'
            : (env.senderName ? `القائد (${env.senderName})` : 'القائد');
        const notifMsg = env.type === 'item'
            ? `🎁 استلمت ظرف كريسماس بهدية (${env.itemName}) من ${senderLabel}!`
            : (isDeduction
                ? `⚠️ تم خصم (${Math.abs(env.amount)} ${env.type === 'xp' ? 'نجوم 🌟' : 'شوكولاتة 🍫'}) من ${senderLabel}${env.message ? `: ${env.message}` : ''}`
                : `🎁 استلمت ظرف كريسماس بـ (+${env.amount} ${env.type === 'xp' ? 'نجوم 🌟' : 'شوكولاتة 🍫'}) من ${senderLabel}!`);
        await addDoc(collection(db, "Notifications"), {
            childId: currentChildId,
            message: notifMsg,
            read: false,
            timestamp: new Date()
        }).catch(() => {});

        // 4. نغمة وتأثير مناسب للهدية أو الخصم
        if (isDeduction) {
            triggerHaptic('warning', true);
            ShineAudio.playDeductionSound(true);
        } else {
            triggerHaptic('celebration', true);
            ShineAudio.playTaskSuccess(true);
            triggerConfetti();
            triggerTabRewardAura(env.type);
        }

        // 5. إغلاق المودال بانيميشن سلس
        const modal = document.getElementById('envelope-popup-modal');
        closeShineModal(modal, () => {
            currentPendingEnvelope = null;
            isClaimingEnvelope = false;
            setButtonLoading(btn, false);
            // 6. فحص إذا كان هناك ظروف أخرى تنتظر الفتح من الكاش الفوري، وإلا نفحص التذكير الأسبوعي
            setTimeout(() => {
                checkPendingEnvelopesForChild(true);
                setTimeout(() => checkMandatoryWeeklyReminder(), 250);
            }, 600);
        });
    } catch (e) {
        isClaimingEnvelope = false;
        setButtonLoading(btn, false);
        alert("خطأ أثناء استلام الظرف: " + e.message);
    }
};

function triggerTabRewardAura(rewardType) {
    let targetEl = null;
    let glowClass = '';

    if (rewardType === 'xp') {
        targetEl = document.querySelector('.stat-card.xp-card');
        glowClass = 'gift-glow-gold';
    } else if (rewardType === 'coins') {
        targetEl = document.querySelector('.stat-card.coin-card');
        glowClass = 'gift-glow-coins';
    } else if (rewardType === 'item') {
        targetEl = document.getElementById('my-inventory-btn');
        glowClass = 'gift-glow-backpack';
    }

    if (targetEl && glowClass) {
        targetEl.classList.remove('gift-glow-gold', 'gift-glow-coins', 'gift-glow-backpack');
        void targetEl.offsetWidth;
        targetEl.classList.add(glowClass);
        setTimeout(() => {
            targetEl.classList.remove(glowClass);
        }, 3800);
    }
}



// --- 3. تسجيل الدخول ---
document.getElementById('admin-toggle-btn').addEventListener('click', () => {
    const area = document.getElementById('admin-pin-area');
    area.style.display = area.style.display === 'none' ? 'block' : 'none';
});

window.attemptAdminLogin = async (type) => {
    const pin = document.getElementById('admin-pin-input').value;
    if (!pin) return alert("ادخل الكود!");

    try {
        if (navigator.onLine !== false) await enableNetwork(db).catch(() => {});
        if (type === 'super') {
            await loadSettings();
            if (pin === superAdminPin) {
                acquireAdminBearerToken('super', pin).catch(() => {});
                loginSuperAdmin();
                return;
            }
        } else if (type === 'leader') {
            if (!cachedSiteApiBaseUrl) {
                await loadSettings().catch(() => {});
            }
            const snap = await getDocs(query(collection(db, "Leaders"), where("pin", "==", pin)));
            if (!snap.empty) {
                const lData = snap.docs[0].data();
                currentLeaderTeam = lData.team || "All";
                currentLeaderName = lData.name || "القائد";
                acquireAdminBearerToken('leader', pin).catch(() => {});
                loginLeader();
                return;
            }
        }
        alert("كود غير صحيح!");
    } catch (e) {
        alert("تعذر الاتصال بقاعدة البيانات حالياً، تأكد من الإنترنت وحاول مرة أخرى.");
    }
};

let currentChildDataCache = null;
let cachedStoreData = null;
let cachedLeaderboardData = null;

function shouldUpdateLastLogin(childId) {
    try {
        const key = `shine_last_login_ts_${childId}`;
        const prev = Number(localStorage.getItem(key) || 0);
        if (prev && (Date.now() - prev < 15 * 60 * 1000)) return false;
        localStorage.setItem(key, String(Date.now()));
        return true;
    } catch {
        return true;
    }
}

async function autoLogin() {
    const safetyTimer = setTimeout(hideSplashScreen, 5000);
    let session = null;
    try {
        session = JSON.parse(localStorage.getItem('shine_session'));
    } catch {
        clearSession();
    }
    if (session && session.role === 'super') { clearSession(); session = null; }
    if (session && session.uid && typeof shineAuth !== 'undefined' && shineAuth && shineAuth.currentUser && session.uid !== shineAuth.currentUser.uid) { clearSession(); session = null; }
    if (!session) {
        clearTimeout(safetyTimer);
        hideSplashScreen();
        return;
    }
    try {
        await fetchLevelConfigs();
        if (session.role === 'child') {
            currentChildId = session.data.id;
            const childRef = doc(db, "Children", currentChildId);
            const snap = await getDoc(childRef);
            if (snap.exists()) {
                const childData = snap.data();
                const devCheck = await verifyAndBindChildDevice(currentChildId, childData);
                if (!devCheck.allowed) {
                    clearSession();
                    currentChildId = "";
                    clearTimeout(safetyTimer);
                    hideSplashScreen();
                    triggerHaptic('warning');
                    ShineAudio.playErrorTone(true);
                    showDeviceLockModal({
                        childId: snap.id,
                        childName: childData.name,
                        team: childData.team,
                        ...devCheck
                    });
                    return;
                }
                populateChildData(childData);
                showSection('dashboard');
                loadChildTasks();
                checkUnreadNotifications();
                checkEnvelopes();
                checkLiveUpdateForChild();
                setupRealtimeListeners();
                initChildPushNotifications(currentChildId, currentChildTeam);
                clearTimeout(safetyTimer);
                hideSplashScreen();
                return;
            }
            clearSession();
        } else if (session.role === 'leader') {
            loadSettings().catch(() => {});
            currentLeaderTeam = session.data.team || "All";
            currentLeaderName = session.data.name || "";
            loginLeader();
            clearTimeout(safetyTimer);
            hideSplashScreen();
            return;
        } else if (session.role === 'super') {
            loadSettings().catch(() => {});
            loginSuperAdmin();
            clearTimeout(safetyTimer);
            hideSplashScreen();
            return;
        }
    } catch(e) {
        console.warn("AutoLogin offline or delayed:", e.message || e);
    }
    clearTimeout(safetyTimer);
    hideSplashScreen();
}
window.addEventListener('load', autoLogin);

async function loginChild(pin) {
    const cleanPin = String(pin || '').trim();
    if (!cleanPin) {
        triggerHaptic('error');
        return alert("ادخل رقمك السري!");
    }
    setButtonLoading(loginBtn, true, "جاري التحقق...");
    errorMsg.style.display = 'none';
    try {
        if (navigator.onLine !== false) await enableNetwork(db).catch(() => {});
        if (!cachedLevelConfigs.length) await fetchLevelConfigs();

        let querySnapshot = await getDocs(query(collection(db, "Children"), where("pin", "==", cleanPin)));
        if (querySnapshot.empty && /^\d+$/.test(cleanPin)) {
            querySnapshot = await getDocs(query(collection(db, "Children"), where("pin", "==", Number(cleanPin))));
        }

        let foundChild = null;
        let matchedChildId = "";
        if (!querySnapshot.empty) {
            const docSnap = querySnapshot.docs[0];
            foundChild = docSnap.data();
            matchedChildId = docSnap.id;
        }

        if (foundChild) {
            const devCheck = await verifyAndBindChildDevice(matchedChildId, foundChild);
            if (!devCheck.allowed) {
                triggerHaptic('warning');
                ShineAudio.playErrorTone(true);
                showDeviceLockModal({
                    childId: matchedChildId,
                    childName: foundChild.name,
                    team: foundChild.team,
                    ...devCheck
                });
                return;
            }
            currentChildId = matchedChildId;
            saveSession('child', { id: currentChildId });
            triggerHaptic('celebration');
            populateChildData(foundChild);
            showSection('dashboard');
            loadChildTasks();
            checkUnreadNotifications();
            checkEnvelopes();
            checkLiveUpdateForChild();
            setupRealtimeListeners();
            initChildPushNotifications(currentChildId, currentChildTeam);
        } else {
            triggerHaptic('error');
            errorMsg.innerText = "الرقم السري غير موجود!"; errorMsg.style.display = 'block';
        }
    } catch (error) {
        triggerHaptic('error');
        const msg = String(error?.message || '').toLowerCase();
        if (error?.code === 'unavailable' || msg.includes('offline') || msg.includes('backend')) {
            alert("تعذر الاتصال بقاعدة البيانات حالياً، تأكد من اتصالك بالإنترنت وحاول مرة أخرى.");
        } else {
            alert("خطأ: " + (error?.message || "تعذر تسجيل الدخول"));
        }
    } 
    finally { setButtonLoading(loginBtn, false); }
}

const childTeamDisplay = document.getElementById('child-team-display');

function populateChildData(data) {
    currentChildDataCache = data || null;
    const prevTeam = currentChildTeam;
    currentChildName = data.name; currentChildTeam = data.team || "بدون فريق";
    welcomeName.innerText = `أهلاً بك يا ${data.name}!`;
    const xp = data.xp || 0; currentChildCoins = data.coins || 0;
    const { level, progress, xpStep } = calculateLevelForChild(xp, currentChildTeam, data.pin, data.name);
    xpValue.innerText = xp; coinsValue.innerText = currentChildCoins; levelValue.innerText = level;
    progressBar.style.width = `${Math.min(100, (progress / xpStep) * 100)}%`;
    document.getElementById('xp-needed').innerText = `فاضل ${xpStep - progress} 🌟 للمستوى ${level + 1}`;
    
    if (childTeamDisplay) childTeamDisplay.innerText = currentChildTeam;
    if (currentChildTeam !== "بدون فريق") {
        if (!currentChildTeamId || prevTeam !== currentChildTeam) {
            getDocs(query(collection(db, "Teams"), where("name", "==", currentChildTeam))).then(snap => {
                if (!snap.empty) { 
                    currentChildTeamId = snap.docs[0].id; 
                    currentTeamCoins = snap.docs[0].data().teamCoins || 0; 
                    childLeaderName.innerText = snap.docs[0].data().leaderName || "غير محدد"; 
                    if (childTeamDisplay) childTeamDisplay.innerText = currentChildTeam;
                }
            }).catch(() => {});
        }
    } else {
        currentChildTeamId = "";
        currentTeamCoins = 0;
        childLeaderName.innerText = "غير محدد";
        if (childTeamDisplay) childTeamDisplay.innerText = "بدون فريق";
    }
}

loginBtn.addEventListener('click', () => loginChild(pinInput.value.trim()));
if (pinInput) {
    pinInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            loginChild(pinInput.value.trim());
        }
    });
}
const pinPeekBtn = document.getElementById('pin-peek-btn');
if (pinPeekBtn && pinInput) {
    pinPeekBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        const isMasked = pinInput.type === 'password';
        pinInput.type = isMasked ? 'text' : 'password';
        pinPeekBtn.innerText = isMasked ? '🙈' : '👁️';
    });
}

window.logoutUser = async () => {
    const confirmed = await shineConfirm("متأكد إنك عايز تسجل خروجك؟");
    if (!confirmed) return;
    adminApiBearerToken = null;
    cleanupRealtimeListeners();
    clearSession();
    location.reload();
};

function showSection(section) {
    loginSection.style.display = 'none'; dashboardSection.style.display = 'none'; leaderSection.style.display = 'none'; superAdminSection.style.display = 'none';
    if (section === 'dashboard') dashboardSection.style.display = 'block';
    if (section === 'leader') leaderSection.style.display = 'block';
    if (section === 'super') superAdminSection.style.display = 'block';
    window.scrollTo(0, 0);
}


// --- 4. لوحة الطفل (المهام والمتجر) ---
let childListenerUnsubs = [];
let teamEnvUnsub = null;
function cleanupRealtimeListeners() {
    childListenerUnsubs.forEach(u => { try { if (typeof u === 'function') u(); } catch {} });
    childListenerUnsubs = [];
    if (typeof teamEnvUnsub === 'function') {
        try { teamEnvUnsub(); } catch {}
        teamEnvUnsub = null;
    }
    latestPersonalEnvelopeSnap = null;
    latestTeamEnvelopeSnap = null;
}

function attachTeamEnvelopeListener() {
    if (typeof teamEnvUnsub === 'function') {
        try { teamEnvUnsub(); } catch {}
        teamEnvUnsub = null;
    }
    checkEnvelopes();
}

async function setupRealtimeListeners() {
    cleanupRealtimeListeners();
    if (!currentChildId) return;

    attachTeamEnvelopeListener();

    childListenerUnsubs.push(
        onSnapshot(doc(db, "Children", currentChildId), (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
                currentChildDataCache = data;
                if (data.name && data.name !== currentChildName) {
                    currentChildName = data.name;
                    if (welcomeName) welcomeName.innerText = `أهلاً بك يا ${data.name}!`;
                }
                const nextTeam = data.team || "بدون فريق";
                if (nextTeam !== currentChildTeam) {
                    currentChildTeam = nextTeam;
                    if (childTeamDisplay) childTeamDisplay.innerText = nextTeam;
                    if (nextTeam === "بدون فريق") {
                        currentChildTeamId = "";
                        currentTeamCoins = 0;
                        if (childLeaderName) childLeaderName.innerText = "غير محدد";
                    }
                    attachTeamEnvelopeListener();
                }
                const xp = data.xp || 0;
                currentChildCoins = data.coins || 0;
                const { level, progress, xpStep } = calculateLevelForChild(xp, currentChildTeam, data.pin, data.name || currentChildName);
                animateNumericText(xpValue, xp);
                animateNumericText(coinsValue, currentChildCoins);
                levelValue.innerText = level;
                progressBar.style.width = `${Math.min(100, (progress / xpStep) * 100)}%`;
                const xpNeededEl = document.getElementById('xp-needed');
                if (xpNeededEl) xpNeededEl.innerText = `فاضل ${xpStep - progress} 🌟 للمستوى ${level + 1}`;
            }
        }, () => {})
    );
}

let lastChildVisibilityRefreshAt = 0;
document.addEventListener('visibilitychange', () => {
    if (document.hidden || !currentChildId) return;
    const now = Date.now();
    if (now - lastChildVisibilityRefreshAt < 60000) return;
    lastChildVisibilityRefreshAt = now;
    checkUnreadNotifications();
    checkEnvelopes();
});


async function checkUnreadNotifications() {
    if (!currentChildId) return;
    try {
        const q = query(collection(db, "Notifications"), where("childId", "==", currentChildId), where("read", "==", false));
        const snapshot = await getDocs(q);
        if (snapshot.size > 0) { notifBadge.innerText = snapshot.size; notifBadge.style.display = 'block'; } else { notifBadge.style.display = 'none'; }
    } catch (e) {}
}

notifBtn.addEventListener('click', async () => {
    ShineAudio.playGiftChime();
    showShineModal(notifModal);
    notifList.innerHTML = SPINNER_HTML;
    try {
        const q = query(collection(db, "Notifications"), where("childId", "==", currentChildId));
        const snapshot = await getDocs(q);
        let notifs = []; snapshot.forEach(doc => notifs.push({ id: doc.id, ...doc.data() }));
        notifs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        notifList.innerHTML = notifs.length === 0 ? emptyStateHtml("مفيش إشعارات جديدة دلوقتي.. يومك سعيد! 🦌") : "";
        notifs.forEach(n => {
            const div = document.createElement('div'); div.className = `notif-item ${n.read ? 'read' : 'unread'}`;
            div.innerHTML = `<p>${escapeHtml(n.message)}</p><small>${getDateStr(n.timestamp)}</small>`;
            notifList.appendChild(div);
        });
        const batch = writeBatch(db);
        snapshot.forEach(doc => { if (!doc.data().read) { batch.update(doc.ref, { read: true }); } });
        await batch.commit().catch(() => {}); notifBadge.style.display = 'none';
    } catch (e) {
        notifList.innerHTML = emptyStateHtml("تعذر تحميل الإشعارات حالياً، حاول مرة أخرى 🔄");
    }
});
closeNotifBtn.addEventListener('click', () => closeShineModal(notifModal));
if (closeEnvBtn && envModal) closeEnvBtn.addEventListener('click', () => closeShineModal(envModal));

async function loadChildTasks() {
    tasksContainer.innerHTML = SPINNER_HTML;
    try {
    const today = new Date(); today.setHours(0,0,0,0);
    const [subSnap, tasksSnap, childDataResolved] = await Promise.all([
        getDocs(query(collection(db, "Submissions"), where("childId", "==", currentChildId))),
        getDocs(collection(db, "Tasks")),
        currentChildDataCache
            ? Promise.resolve(currentChildDataCache)
            : getDoc(doc(db, "Children", currentChildId)).then(s => (s.exists() ? s.data() : {}))
    ]);
    const childData = childDataResolved || {};
    const childPin = normalizeText(childData.pin);
    const childNameNorm = normalizeText(childData.name || currentChildName);

    let todaySubs = [];
    subSnap.forEach(d => {
        const data = d.data();
        const tsMs = toMillis(data.timestamp);
        if (tsMs >= today.getTime()) todaySubs.push({ tsMs, taskName: data.taskName, status: data.status });
    });
    todaySubs.sort((a, b) => a.tsMs - b.tsMs);

    const statusPriority = { rejected: 1, pending: 2, approved: 3 };
    let completedToday = {};
    todaySubs.forEach(s => {
        const prev = completedToday[s.taskName];
        if (!prev || (statusPriority[s.status] || 0) >= (statusPriority[prev] || 0)) {
            completedToday[s.taskName] = s.status;
        }
    });

    tasksContainer.innerHTML = "";
    const dateStr = getTodayDateString();
    const dayOfWeek = new Date().getDay();
    let hasTasks = false;

    tasksSnap.forEach((doc) => {
        const data = doc.data();
        
        let matchesTarget = true;
        if (data.targetType === 'team') {
            matchesTarget = normalizeText(data.targetTeam) === normalizeText(currentChildTeam);
        } else if (data.targetType === 'children') {
            const arr = (Array.isArray(data.targetChildren) ? data.targetChildren : String(data.targetChildren || '').split(',')).map(s => normalizeText(s)).filter(Boolean);
            matchesTarget = (childNameNorm && arr.includes(childNameNorm)) || (childPin && arr.includes(childPin));
        }
        if (!matchesTarget) return;

        let showTask = false;
        if (data.type === "once" && (!data.taskDate || data.taskDate === dateStr)) showTask = true;
        else if (data.type === "daily") showTask = true;
        else if (data.type === "weekly" && String(data.dayOfWeek) === String(dayOfWeek)) showTask = true;

        if (showTask) {
            hasTasks = true;
            const submissionStatus = completedToday[data.name]; const isCompleted = !!submissionStatus; 
            const card = document.createElement('div'); card.className = 'task-card';
            let buttonHtml = `<button class="task-btn">🎁 خلصتها</button>`;
            
            if (isCompleted) {
                if (submissionStatus === 'pending') buttonHtml = `<button class="task-btn" disabled style="background:#f39c12; cursor:not-allowed;">⏳ تحت المراجعة</button>`;
                else if (submissionStatus === 'approved') buttonHtml = `<button class="task-btn" disabled style="background:#2ed573; cursor:not-allowed;">✅ تم القبول</button>`;
                else if (submissionStatus === 'rejected') buttonHtml = `<button class="task-btn" style="background:#ff4757; cursor:pointer;">🔄 مرفوضة، ارفع تاني</button>`;
            }
            const taskXpVal = Number.isFinite(Number(data.xp)) ? Number(data.xp) : 0;
            const taskCoinsVal = Number.isFinite(Number(data.coins)) ? Number(data.coins) : 0;
            card.innerHTML = `<div style="text-align: right;"><span class="task-name" style="font-weight:bold;">${escapeHtml(data.name)}</span><br><small style="color:var(--text-soft);">+${taskXpVal} نجوم 🌟 | +${taskCoinsVal} شوكولاتة 🍫</small></div>${buttonHtml}`;
            
            card.querySelector('.task-btn').addEventListener('click', () => {
                if (isCompleted && submissionStatus !== 'rejected') return;
                triggerHaptic('open');
                ShineAudio.playTaskOpen();
                selectedTaskId = doc.id; selectedTaskName = data.name; selectedTaskXp = taskXpVal; selectedTaskCoins = taskCoinsVal;
                modalTaskName.innerText = selectedTaskName; showShineModal(taskModal);
            });
            tasksContainer.appendChild(card);
        }
    });
    if (!hasTasks) tasksContainer.innerHTML = emptyStateHtml("خلصت كل مهامك النهاردة! استريح يا بطل 🌟");
    } catch (e) {
        tasksContainer.innerHTML = emptyStateHtml("تعذر تحميل المهام حالياً، تأكد من الاتصال بالإنترنت وحاول مرة أخرى 🔄");
    }
}

let preprocessedScanFile = null;
let lastPreviewObjectUrl = null;

const scannerStatus = document.getElementById('scanner-status');
const scannerPreviewImg = document.getElementById('scanner-preview-img');
const scannerSizeInfo = document.getElementById('scanner-size-info');

function closeTaskModalCleanly() {
    closeShineModal(taskModal, () => {
        if (photoInput) photoInput.value = '';
        preprocessedScanFile = null;
        if (lastPreviewObjectUrl) {
            try { URL.revokeObjectURL(lastPreviewObjectUrl); } catch {}
            lastPreviewObjectUrl = null;
        }
        if (scannerStatus) scannerStatus.style.display = 'none';
        if (scannerPreviewImg) {
            scannerPreviewImg.removeAttribute('src');
            scannerPreviewImg.style.display = 'none';
        }
    });
}

if (photoInput) {
    photoInput.addEventListener('change', async () => {
        preprocessedScanFile = null;
        if (lastPreviewObjectUrl) {
            try { URL.revokeObjectURL(lastPreviewObjectUrl); } catch {}
            lastPreviewObjectUrl = null;
        }
        if (scannerPreviewImg) scannerPreviewImg.style.display = 'none';
        const file = photoInput.files && photoInput.files[0];
        if (!file) {
            if (scannerStatus) scannerStatus.style.display = 'none';
            return;
        }

        if (scannerStatus && scannerSizeInfo) {
            scannerStatus.style.display = 'block';
            scannerSizeInfo.innerText = "جاري تفعيل الماسح الذكي وتوضيح الخط... ⚡";
        }

        try {
            const origKb = Math.round(file.size / 1024);
            const scanned = await smartScanDocument(file);
            preprocessedScanFile = scanned;
            const newKb = Math.round(scanned.size / 1024);
            const savedPct = file.size > 0 ? Math.max(0, Math.round(((file.size - scanned.size) / file.size) * 100)) : 0;

            if (scannerPreviewImg) {
                lastPreviewObjectUrl = URL.createObjectURL(scanned);
                scannerPreviewImg.src = lastPreviewObjectUrl;
                scannerPreviewImg.style.display = 'block';
            }
            if (scannerSizeInfo) {
                scannerSizeInfo.innerHTML = `تم توضيح خط اليد بنجاح ✅ • الحجم: <strong>${newKb} KB</strong> (بدل ${origKb} KB — وفرت ${savedPct}%)`;
            }
            triggerHaptic('scan');
        } catch {
            if (scannerSizeInfo) scannerSizeInfo.innerText = "جاهز للرفع ✅";
        }
    });
}

closeModalBtn.addEventListener('click', closeTaskModalCleanly);

submitTaskBtn.addEventListener('click', async () => {
    if (submitTaskBtn.disabled) return;
    const file = preprocessedScanFile || (photoInput.files && photoInput.files[0]);
    if (!file) { triggerHaptic('error'); return alert("لازم ترفع صورة!"); }
    setButtonLoading(submitTaskBtn, true, "جاري إرسال الصورة للقائد...");
    try {
        const finalFile = preprocessedScanFile ? preprocessedScanFile : await smartScanDocument(file);
        const formData = new FormData();
        formData.append("file", finalFile);
        formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
        formData.append("folder", "e3dadi_proofs");
        const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, { method: "POST", body: formData });
        if (!response.ok) throw new Error("فشل الرفع");
        const data = await response.json();
        await addDoc(collection(db, "Submissions"), {
            childId: currentChildId,
            childName: currentChildName,
            team: currentChildTeam,
            taskName: selectedTaskName,
            xpReward: selectedTaskXp,
            coinsReward: selectedTaskCoins,
            photoURL: data.secure_url,
            status: "pending",
            timestamp: new Date(),
            warningSent: false
        });
        await createNotification(currentChildId, `تم رفع صورة مهمة (${selectedTaskName}). ⏳`);
        await createLeaderNotification(`الطفل ${currentChildName} رفع صورة لمهمة (${selectedTaskName}).`, currentChildTeam);
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess();
        triggerConfetti();
        alert("عاش! الصورة اترفعت بنجاح وبأعلى وضوح.");
        closeTaskModalCleanly();
        checkUnreadNotifications();
        loadChildTasks();
    } catch (error) {
        triggerHaptic('error');
        ShineAudio.playErrorTone();
        alert("حصل خطأ: " + error.message);
    } finally {
        setButtonLoading(submitTaskBtn, false);
    }
});

storeBtn.addEventListener('click', async () => {
    triggerHaptic('open');
    showShineModal(storeModal);
    storeCoinsValue.innerText = currentChildCoins;
    const teamStoreItemsEl = document.getElementById('team-store-items');

    const renderStoreLists = (personalItems, teamItems) => {
        storeItemsContainer.innerHTML = personalItems.length === 0 ? emptyStateHtml("السوق الشخصي هيتملى قريباً، شد حيلك واجمع شوكولاتة! 🍫") : "";
        personalItems.forEach(item => {
            const div = document.createElement('div'); div.className = 'store-card';
            div.innerHTML = `<span>${escapeHtml(item.name)} - ${Number(item.price) || 0} شوكولاتة 🍫</span><button class="buy-btn" onclick="buyItem('${escapeJsStr(item.id)}', '${escapeJsStr(item.name)}', ${Number(item.price) || 0}, this)">شراء</button>`;
            storeItemsContainer.appendChild(div);
        });
        if (teamStoreItemsEl) {
            teamStoreItemsEl.innerHTML = teamItems.length === 0 ? emptyStateHtml("سوق الفرقة هيتملى قريباً، شدوا حيلكم واجمعوا شوكولاتة! 🍫") : "";
            teamItems.forEach(item => {
                const div = document.createElement('div'); div.className = 'store-card';
                div.innerHTML = `<span>${escapeHtml(item.name)} - ${Number(item.price) || 0} شوكولاتة 🍫</span><button class="buy-btn" onclick="buyTeamItem('${escapeJsStr(item.id)}', '${escapeJsStr(item.name)}', ${Number(item.price) || 0}, this)">طلب شراء</button>`;
                teamStoreItemsEl.appendChild(div);
            });
        }
    };

    if (cachedStoreData && (Date.now() - cachedStoreData.ts < 120000)) {
        renderStoreLists(cachedStoreData.personal, cachedStoreData.team);
        resetModalScroll(storeModal);
        return;
    }

    storeItemsContainer.innerHTML = SPINNER_HTML;
    if (teamStoreItemsEl) teamStoreItemsEl.innerHTML = SPINNER_HTML;
    try {
        const [q, tq] = await Promise.all([
            getDocs(collection(db, "StoreItems")),
            getDocs(collection(db, "TeamStoreItems"))
        ]);
        const personal = q.docs.map(d => ({ id: d.id, ...d.data() }));
        const team = tq.docs.map(d => ({ id: d.id, ...d.data() }));
        cachedStoreData = { ts: Date.now(), personal, team };
        renderStoreLists(personal, team);
        resetModalScroll(storeModal);
    } catch(e) { storeItemsContainer.innerHTML = "<p>خطأ: " + e.message + "</p>"; }
});
closeStoreBtn.addEventListener('click', () => closeShineModal(storeModal));

window.switchStoreTab = (tab, btn) => {
    triggerHaptic('tap');
    const parent = btn.parentElement;
    parent.querySelectorAll('.store-tab-btn').forEach(b => {
        b.style.background = 'var(--btn-secondary-bg)';
        b.style.color = 'var(--btn-secondary-text)';
        b.classList.remove('active');
    });
    btn.style.background = 'var(--xmas-red)';
    btn.style.color = '#fff';
    btn.classList.add('active');

    const personalDiv = document.getElementById('store-items');
    const teamDiv = document.getElementById('team-store-items');
    if (tab === 'personal') {
        personalDiv.style.display = 'block';
        teamDiv.style.display = 'none';
    } else {
        personalDiv.style.display = 'none';
        teamDiv.style.display = 'block';
    }
};

window.buyItem = async (itemId, itemName, price, btn) => {
    if (btn && btn.disabled) return;
    if (!currentChildId) return;
    const itemPrice = Number(price) || 0;
    if (itemPrice < 0) return;
    if (currentChildCoins < itemPrice) { triggerHaptic('error'); ShineAudio.playErrorTone(); return alert("معكش شوكولاتة كفاية!"); }
    if (!(await shineConfirm(`شراء ${itemName} بـ ${itemPrice} شوكولاتة؟`))) return;
    setButtonLoading(btn, true, "جاري الشراء...");
    try {
        const freshChildSnap = await getDoc(doc(db, "Children", currentChildId));
        if (!freshChildSnap.exists()) { triggerHaptic('error'); ShineAudio.playErrorTone(); return alert("حساب الطفل غير موجود!"); }
        const freshCoins = Number(freshChildSnap.data().coins) || 0;
        if (freshCoins < itemPrice) {
            currentChildCoins = freshCoins;
            coinsValue.innerText = currentChildCoins;
            storeCoinsValue.innerText = currentChildCoins;
            triggerHaptic('error');
            ShineAudio.playErrorTone();
            return alert("معكش شوكولاتة كفاية!");
        }
        await updateDoc(doc(db, "Children", currentChildId), { coins: increment(-itemPrice) });
        await addDoc(collection(db, "Purchases"), {
            childId: currentChildId,
            childName: currentChildName,
            team: currentChildTeam,
            itemName: itemName,
            price: itemPrice,
            timestamp: new Date(),
            delivered: false
        });
        await createNotification(currentChildId, `مبروك! اشتريت ${itemName}. تقدر تلاقيه في المستودع. 🎁`);
        await createLeaderNotification(`الطفل ${currentChildName} اشترى ${itemName} من السوق الشخصي.`, currentChildTeam);
        ShineAudio.playTaskSuccess();
        triggerHaptic('celebration');
        alert("تم الشراء!"); currentChildCoins = Math.max(0, freshCoins - itemPrice); animateNumericText(coinsValue, currentChildCoins); storeCoinsValue.innerText = currentChildCoins; closeShineModal(storeModal); checkUnreadNotifications();
    } catch (error) { triggerHaptic('error'); ShineAudio.playErrorTone(); alert("خطأ: " + escapeHtml(error.message)); }
    finally { setButtonLoading(btn, false); }
};

donateBtn.addEventListener('click', async () => {
    if (donateBtn.disabled) return;
    if (!currentChildId) return;
    const amount = parseInt(donateInput.value, 10);
    if (isNaN(amount) || amount <= 0) { triggerHaptic('error'); ShineAudio.playErrorTone(); return alert("اكتب عدد شوكولاتة صحيح!"); }
    if (amount > currentChildCoins) { triggerHaptic('error'); ShineAudio.playErrorTone(); return alert("معكش شوكولاتة كفاية!"); }
    if (!(await shineConfirm(`تتبرع بـ ${amount} شوكولاتة للفريق؟`))) return;
    setButtonLoading(donateBtn, true, "جاري التبرع...");
    try {
        let targetTeamId = currentChildTeamId;
        if (!targetTeamId && currentChildTeam) {
            const tq = await getDocs(query(collection(db, "Teams"), where("name", "==", currentChildTeam)));
            if (!tq.empty) {
                targetTeamId = tq.docs[0].id;
                currentChildTeamId = targetTeamId;
            }
        }
        if (!targetTeamId) {
            triggerHaptic('error');
            ShineAudio.playErrorTone();
            return alert("مش منضم لفريق مسجل حالياً!");
        }
        const freshChildSnap = await getDoc(doc(db, "Children", currentChildId));
        if (!freshChildSnap.exists()) { triggerHaptic('error'); ShineAudio.playErrorTone(); return alert("حساب الطفل غير موجود!"); }
        const freshCoins = Number(freshChildSnap.data().coins) || 0;
        if (freshCoins < amount) {
            currentChildCoins = freshCoins;
            animateNumericText(coinsValue, currentChildCoins);
            triggerHaptic('error');
            ShineAudio.playErrorTone();
            return alert("معكش شوكولاتة كفاية!");
        }
        await updateDoc(doc(db, "Children", currentChildId), { coins: increment(-amount) });
        await updateDoc(doc(db, "Teams", targetTeamId), { teamCoins: increment(amount) });
        currentChildCoins = Math.max(0, freshCoins - amount); currentTeamCoins += amount;
        animateNumericText(coinsValue, currentChildCoins); teamCoinsValue.innerText = currentTeamCoins; donateInput.value = "";
        await createLeaderNotification(`الطفل ${currentChildName} تبرع بـ ${amount} شوكولاتة للفريق.`, currentChildTeam);
        ShineAudio.playTaskSuccess();
        triggerHaptic('coin');
        alert("عاش! شكراً لتبرعك للفريق. ❤️");
    } catch (error) { triggerHaptic('error'); ShineAudio.playErrorTone(); alert("خطأ: " + escapeHtml(error.message)); }
    finally { setButtonLoading(donateBtn, false); }
});


// --- 5. تصويت سوق الفريق والمستودعات ---
window.voteTeamPurchase = async (purchaseId, vote, btn) => {
    if (btn && btn.disabled) return;
    const rowBtns = btn?.parentElement ? Array.from(btn.parentElement.querySelectorAll('button')) : [];
    rowBtns.forEach(b => { if (b !== btn) b.disabled = true; });
    setButtonLoading(btn, true, vote ? "جاري الموافقة..." : "جاري الرفض...");
    try {
        const purchaseRef = doc(db, "TeamPurchases", purchaseId);
        const pSnap = await getDoc(purchaseRef);
        if (!pSnap.exists()) return;
        const pData = pSnap.data();
        if (pData.status !== "voting") {
            alert("تم حسم هذا الطلب بالفعل!");
            loadTeamZoneData();
            return;
        }

        if (vote) {
            await updateDoc(purchaseRef, { votes: arrayUnion(currentChildId) });
            const updatedPSnap = await getDoc(purchaseRef);
            const currentVotes = Array.isArray(updatedPSnap.data()?.votes) ? updatedPSnap.data().votes.length : 1;
            const teamMembers = await getDocs(query(collection(db, "Children"), where("team", "==", pData.teamName)));
            const totalMembers = teamMembers.size;

            if (totalMembers > 0 && currentVotes >= totalMembers) {
                const itemPrice = Number(pData.price) || 0;
                if (pData.teamId) {
                    const teamDocSnap = await getDoc(doc(db, "Teams", pData.teamId));
                    const availableTeamCoins = teamDocSnap.exists() ? (Number(teamDocSnap.data().teamCoins) || 0) : 0;
                    if (availableTeamCoins < itemPrice) {
                        ShineAudio.playErrorTone();
                        alert("رصيد حصالة الفريق لم يعد كافياً لإتمام هذا الطلب حالياً!");
                        return;
                    }
                    await updateDoc(doc(db, "Teams", pData.teamId), { teamCoins: increment(-itemPrice) });
                    currentTeamCoins = Math.max(0, availableTeamCoins - itemPrice);
                }
                await updateDoc(purchaseRef, { status: "approved" });
                await createLeaderNotification(`فريق ${pData.teamName} اشترى ${pData.itemName}.`, pData.teamName);
                for (const member of teamMembers.docs) {
                    await createNotification(member.id, `مبروك! تمت الموافقة على شراء ${pData.itemName} للفريق. 🎁`);
                }
                triggerHaptic('celebration');
                ShineAudio.playTaskSuccess();
                alert("تمت الموافقة من الجميع! تم خصم المبلغ وإضافة الهدية لمستودع الفرقة.");
            } else {
                triggerHaptic('coin');
                alert(`تم تسجيل موافقتك! (${currentVotes} من ${totalMembers}). بانتظار باقي الفريق.`);
            }
        } else {
            await updateDoc(purchaseRef, { status: "rejected" });
            const teamMembers = await getDocs(query(collection(db, "Children"), where("team", "==", pData.teamName)));
            for (const member of teamMembers.docs) {
                await createNotification(member.id, `تم رفض شراء ${pData.itemName} للفريق من قبل ${currentChildName}. ❌`);
            }
            await createLeaderNotification(`الطفل ${currentChildName} رفض شراء ${pData.itemName} لفريق ${pData.teamName}.`, pData.teamName);
            triggerHaptic('warning');
            alert("تم رفض الشراء.");
        }
        loadTeamZoneData();
    } catch (e) { triggerHaptic('error'); ShineAudio.playErrorTone(); alert("خطأ: " + e.message); }
    finally {
        setButtonLoading(btn, false);
        rowBtns.forEach(b => { if (b !== btn) b.disabled = false; });
    }
};

window.buyTeamItem = async (itemId, itemName, price, btn) => {
    if (btn && btn.disabled) return;
    if (!currentChildId) return;
    const itemPrice = Number(price) || 0;
    if (itemPrice < 0) return;
    if (currentChildTeam === "بدون فريق") return alert("لازم تكون منضم لفريق عشان تشتري من سوق الفرقة!");
    if (currentTeamCoins < itemPrice) return alert("حصالة الفريق مفيهاش شوكولاتة كفاية!");
    if (!(await shineConfirm(`متأكد إنك عايز تطلب شراء ${itemName} للفريق كله؟`))) return;
    setButtonLoading(btn, true, "جاري الإرسال...");
    try {
        let targetTeamId = currentChildTeamId;
        if (!targetTeamId && currentChildTeam) {
            const tq = await getDocs(query(collection(db, "Teams"), where("name", "==", currentChildTeam)));
            if (!tq.empty) {
                targetTeamId = tq.docs[0].id;
                currentChildTeamId = targetTeamId;
            }
        }
        if (!targetTeamId) {
            ShineAudio.playErrorTone();
            return alert("مش لاقي بيانات الفريق المسجلة!");
        }
        const teamSnap = await getDoc(doc(db, "Teams", targetTeamId));
        const liveTeamCoins = teamSnap.exists() ? (Number(teamSnap.data().teamCoins) || 0) : 0;
        if (liveTeamCoins < itemPrice) {
            currentTeamCoins = liveTeamCoins;
            if (teamCoinsValue) teamCoinsValue.innerText = currentTeamCoins;
            ShineAudio.playErrorTone();
            return alert("حصالة الفريق مفيهاش شوكولاتة كفاية!");
        }
        await addDoc(collection(db, "TeamPurchases"), {
            teamId: targetTeamId, teamName: currentChildTeam, itemName: itemName, price: itemPrice,
            boughtBy: currentChildName, boughtById: currentChildId,
            votes: [currentChildId], status: "voting", delivered: false, timestamp: new Date()
        });
        const teamMembers = await getDocs(query(collection(db, "Children"), where("team", "==", currentChildTeam)));
        for (const member of teamMembers.docs) {
            if (member.id !== currentChildId) {
                await createNotification(member.id, `طلب شراء جديد للفريق: ${itemName} بـ ${itemPrice} شوكولاتة. محتاج موافقتك!`);
            }
        }
        await createLeaderNotification(`الطفل ${currentChildName} طلب شراء جماعي: ${itemName} لفريق ${currentChildTeam}.`, currentChildTeam);
        closeShineModal(storeModal);
        triggerHaptic('coin');
        ShineAudio.playTaskSuccess();
        alert("تم إرسال الطلب!");
        teamZoneBtn.click();
    } catch (error) { triggerHaptic('error'); ShineAudio.playErrorTone(); alert("خطأ: " + escapeHtml(error.message)); }
    finally { setButtonLoading(btn, false); }
};

myInventoryBtn.addEventListener('click', async () => {
    showShineModal(myInventoryModal);
    myInventoryList.innerHTML = SPINNER_HTML;
    const teamInvEl = document.getElementById('team-inventory-list');
    if (teamInvEl) teamInvEl.innerHTML = SPINNER_HTML;

    try {
        const q = query(collection(db, "Purchases"), where("childId", "==", currentChildId));
        const snap = await getDocs(q);
        let purchases = []; snap.forEach(d => purchases.push(d.data()));
        purchases.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));

        myInventoryList.innerHTML = purchases.length === 0 ? emptyStateHtml("مخزنك لسه فاضي.. اجمع شوكولاتة واشتري هدايا من السوق! 🎁") : "";
        purchases.forEach(p => {
            let statusText = p.delivered ? "✅ تم التسليم" : "⚠️ تواصل مع القائد بسرعة خليه يسلمك هديتك";
            myInventoryList.innerHTML += `
                <div class="inventory-item">
                    <h4>${escapeHtml(p.itemName)}</h4>
                    <small>${getDateStr(p.timestamp)}</small>
                    <p style="color:${p.delivered ? 'var(--xmas-success)' : 'var(--xmas-danger)'}; font-weight:bold;">${statusText}</p>
                </div>`;
        });

        if (currentChildTeam !== "بدون فريق" && teamInvEl) {
            const tq = query(collection(db, "TeamPurchases"), where("teamName", "==", currentChildTeam), where("status", "==", "approved"));
            const tsnap = await getDocs(tq);
            let tpurchases = []; tsnap.forEach(d => tpurchases.push(d.data()));
            tpurchases.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));

            teamInvEl.innerHTML = tpurchases.length === 0 ? emptyStateHtml("مخزن الفرقة لسه فاضي.. اتبرعوا لحصالة الفريق واشتروا هدايا جماعية! 🎁") : "";
            tpurchases.forEach(p => {
                let statusText = p.delivered ? "✅ تم التسليم" : "⚠️ تواصل مع القائد بسرعة خليه يسلمكم هديتكم";
                teamInvEl.innerHTML += `
                    <div class="inventory-item">
                        <h4>${escapeHtml(p.itemName)}</h4>
                        <small>${getDateStr(p.timestamp)} - اشتراها: ${escapeHtml(p.boughtBy)}</small>
                        <p style="color:${p.delivered ? 'var(--xmas-success)' : 'var(--xmas-danger)'}; font-weight:bold;">${statusText}</p>
                    </div>`;
            });
        } else if (teamInvEl) {
            teamInvEl.innerHTML = emptyStateHtml("إنت لسه مش في فريق!");
        }

        resetModalScroll(myInventoryModal);
    } catch (e) {
        myInventoryList.innerHTML = emptyStateHtml("تعذر تحميل المستودع حالياً، حاول مرة أخرى 🔄");
        if (teamInvEl) teamInvEl.innerHTML = emptyStateHtml("تعذر تحميل مستودع الفرقة حالياً 🔄");
    }
});
closeMyInventoryBtn.addEventListener('click', () => closeShineModal(myInventoryModal));

window.switchInvTab = (tab, btn) => {
    triggerHaptic('tap');
    const parent = btn.parentElement;
    parent.querySelectorAll('.inv-tab-btn').forEach(b => {
        b.style.background = 'var(--btn-secondary-bg)';
        b.style.color = 'var(--btn-secondary-text)';
        b.classList.remove('active');
    });
    btn.style.background = 'var(--xmas-gold)';
    btn.style.color = '#000';
    btn.classList.add('active');

    const personalDiv = document.getElementById('my-inventory-list');
    const teamDiv = document.getElementById('team-inventory-list');
    if (tab === 'personal') {
        personalDiv.style.display = 'block';
        teamDiv.style.display = 'none';
    } else {
        personalDiv.style.display = 'none';
        teamDiv.style.display = 'block';
    }
};

if (teamInventoryBtn) {
    teamInventoryBtn.addEventListener('click', () => {
        myInventoryBtn.click();
        const teamTabBtn = document.querySelector('.inv-tab-btn:nth-child(2)');
        if (teamTabBtn) teamTabBtn.click();
    });
}
if (closeTeamInventoryBtn) {
    closeTeamInventoryBtn.addEventListener('click', () => closeShineModal(teamInventoryModal));
}

leaderboardBtn.addEventListener('click', async () => {
    triggerHaptic('open');
    showShineModal(leaderboardModal);
    myTeamName.innerText = currentChildTeam;

    const renderLb = (children, teams) => {
        childrenLbList.innerHTML = children.length === 0 ? emptyStateHtml("مفيش أطفال مسجلين لسه 🌟") : "";
        children.slice(0, 10).forEach((c, i) => {
            childrenLbList.innerHTML += `<div class="lb-item"><span>${i+1}. ${escapeHtml(c.name)}</span><strong>${Number(c.xp)||0} نجوم 🌟</strong></div>`;
        });
        teamsLbList.innerHTML = teams.length === 0 ? emptyStateHtml("مفيش فرق مسجلة لسه 🎄") : "";
        teams.forEach((t, i) => {
            teamsLbList.innerHTML += `<div class="lb-item"><span>${i+1}. ${escapeHtml(t.name)}</span><strong>${Number(t.totalXP)||0} نجوم 🌟</strong></div>`;
        });
    };

    if (cachedLeaderboardData && (Date.now() - cachedLeaderboardData.ts < 60000)) {
        renderLb(cachedLeaderboardData.children, cachedLeaderboardData.teams);
        resetModalScroll(leaderboardModal);
        return;
    }

    childrenLbList.innerHTML = SPINNER_HTML;
    teamsLbList.innerHTML = SPINNER_HTML;
    try {
        const [childrenSnap, teamsSnap] = await Promise.all([
            getDocs(collection(db, "Children")),
            getDocs(collection(db, "Teams"))
        ]);
        let children = []; childrenSnap.forEach(d => children.push(d.data()));
        children.sort((a,b) => (b.xp||0) - (a.xp||0));

        let teams = []; teamsSnap.forEach(d => teams.push(d.data()));
        teams.sort((a,b) => (b.totalXP||0) - (a.totalXP||0));

        cachedLeaderboardData = { ts: Date.now(), children, teams };
        renderLb(children, teams);
        resetModalScroll(leaderboardModal);
    } catch(e) {
        childrenLbList.innerHTML = emptyStateHtml("تعذر التحميل حالياً 🔄"); teamsLbList.innerHTML = emptyStateHtml("تعذر التحميل حالياً 🔄");
    }
});
closeLeaderboardBtn.addEventListener('click', () => closeShineModal(leaderboardModal));

async function loadTeamZoneData() {
    teamZoneName.innerText = currentChildTeam;
    const teamLeaderDisplay = document.getElementById('team-leader-display');
    const teamMembersList = document.getElementById('team-members-list');
    const teamVotesSection = document.getElementById('team-votes-section');
    const teamVotesList = document.getElementById('team-votes-list');
    const donateBoxArea = document.getElementById('donate-box-area');
    const toggleDonateBtn = document.getElementById('toggle-donate-box-btn');

    if (teamLeaderDisplay) teamLeaderDisplay.innerText = "جاري التحميل...";
    if (teamMembersList) teamMembersList.innerHTML = SPINNER_HTML;
    if (teamVotesSection) teamVotesSection.style.display = 'none';
    if (teamVotesList) teamVotesList.innerHTML = '';
    if (donateBoxArea) donateBoxArea.style.display = 'none';

    if (toggleDonateBtn) {
        toggleDonateBtn.onclick = () => {
            if (donateBoxArea) {
                donateBoxArea.style.display = donateBoxArea.style.display === 'none' ? 'flex' : 'none';
            }
        };
    }
    
    try {
        const teamSnap = await getDocs(query(collection(db, "Teams"), where("name", "==", currentChildTeam)));
        let leaderName = "غير محدد";
        if (!teamSnap.empty) {
            currentChildTeamId = teamSnap.docs[0].id;
            currentTeamCoins = teamSnap.docs[0].data().teamCoins || 0;
            leaderName = teamSnap.docs[0].data().leaderName || "غير محدد";
        }
        teamCoinsValue.innerText = currentTeamCoins;
        if (teamLeaderDisplay) teamLeaderDisplay.innerText = leaderName;

        const [membersSnap, votingSnap] = await Promise.all([
            getDocs(query(collection(db, "Children"), where("team", "==", currentChildTeam))),
            getDocs(query(collection(db, "TeamPurchases"), where("teamName", "==", currentChildTeam), where("status", "==", "voting")))
        ]);

        const totalTeamMembers = membersSnap.size;
        if (teamVotesSection && teamVotesList && !votingSnap.empty) {
            let votesHtml = "";
            votingSnap.forEach(vDoc => {
                const vData = vDoc.data();
                const votesArr = Array.isArray(vData.votes) ? vData.votes : [];
                const alreadyVoted = votesArr.includes(currentChildId);
                votesHtml += `
                    <div class="mini-task" style="flex-direction:column; align-items:stretch; gap:6px;">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                            <strong>${escapeHtml(vData.itemName)} (${Number(vData.price) || 0} 🍫)</strong>
                            <small style="color:var(--xmas-gold-text);">${votesArr.length} / ${totalTeamMembers}</small>
                        </div>
                        <small style="color:var(--text-soft);">طلبها: ${escapeHtml(vData.boughtBy || 'عضو')}</small>
                        ${alreadyVoted
                            ? `<small style="color:var(--xmas-success); font-weight:bold;">✅ تم تسجيل موافقتك — بانتظار باقي الفريق</small>`
                            : `<div style="display:flex; gap:6px; margin-top:2px;">
                                <button type="button" class="approve-btn" style="padding:7px;" onclick="voteTeamPurchase('${escapeJsStr(vDoc.id)}', true, this)">موافق ✅</button>
                                <button type="button" class="reject-btn" style="padding:7px;" onclick="voteTeamPurchase('${escapeJsStr(vDoc.id)}', false, this)">رفض ❌</button>
                               </div>`}
                    </div>`;
            });
            teamVotesList.innerHTML = votesHtml;
            teamVotesSection.style.display = 'block';
        }

        let membersHtml = "";
        membersSnap.forEach(mDoc => {
            const mData = mDoc.data();
            const mXp = mData.xp || 0;
            const mLevel = calculateLevelForChild(mXp, currentChildTeam, mData.pin, mData.name).level;
            const isMe = mDoc.id === currentChildId;
            membersHtml += `
                <div style="display:flex; justify-content:space-between; align-items:center; padding:5px 0; border-bottom:1px solid var(--border-subtle); font-size:13px;">
                    <span style="font-weight:bold; color:${isMe ? 'var(--xmas-gold-text)' : 'var(--text-main)'};">${escapeHtml(mData.name)} ${isMe ? '(أنت)' : ''}</span>
                    <span style="font-family:'Montserrat',sans-serif; color:var(--xmas-success);">ليفل ${mLevel} (${mXp} 🌟)</span>
                </div>`;
        });
        if (teamMembersList) teamMembersList.innerHTML = membersHtml || emptyStateHtml("مفيش أعضاء في الفريق لسه");

        resetModalScroll(teamZoneModal);
    } catch(e) {
        if (teamLeaderDisplay) teamLeaderDisplay.innerText = "غير محدد";
        if (teamCoinsValue) teamCoinsValue.innerText = "0";
        if (teamMembersList) teamMembersList.innerHTML = emptyStateHtml("تعذر تحميل بيانات الفريق حالياً 🔄");
    }
}

teamZoneBtn.addEventListener('click', () => {
    if (currentChildTeam === "بدون فريق") { triggerHaptic('error'); alert("إنت لسه مش في فريق! اطلب من القائد يضيفك."); return; }
    triggerHaptic('open');
    showShineModal(teamZoneModal);
    loadTeamZoneData();
});
closeTeamZoneBtn.addEventListener('click', () => closeShineModal(teamZoneModal));


// --- دوال التنقل في لوحة القائد (Leader Hub) وإرسال الظروف ---
window.showLeaderHub = function() {
    clearAllPressedStates(true);
    const hub = document.getElementById('leader-hub');
    if (hub) hub.style.display = 'flex';
    document.querySelectorAll('#leader-section .tab-content').forEach(el => {
        el.style.display = 'none';
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.openLeaderSubView = function(tabId) {
    triggerHaptic('open');
    clearAllPressedStates(true);
    const hub = document.getElementById('leader-hub');
    if (hub) hub.style.display = 'none';
    document.querySelectorAll('#leader-section .tab-content').forEach(el => {
        el.style.display = 'none';
    });
    const target = document.getElementById(tabId);
    if (target) {
        target.style.display = 'block';
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (tabId === 'tab-envelopes') {
            loadLeaderEnvelopeFormData();
            loadLeaderEnvelopesHistory();
        } else if (tabId === 'tab-push-notifs') {
            loadPushComposerFormData('leader');
        } else if (tabId === 'tab-pending') {
            loadPendingTasks();
        } else if (tabId === 'tab-children') {
            loadChildrenList();
        } else if (tabId === 'tab-purchases') {
            loadLeaderPurchases();
        } else if (tabId === 'tab-archive') {
            loadLeaderArchive();
        }
    }
};

let currentLeaderEnvMode = 'add';
window.toggleLeaderEnvTarget = function() {
    const target = document.getElementById('leader-env-target')?.value;
    const childWrap = document.getElementById('leader-env-child-wrapper');
    if (childWrap) childWrap.style.display = target === 'child' ? 'block' : 'none';
};

window.switchLeaderEnvType = function(mode, btn) {
    triggerHaptic('tap');
    currentLeaderEnvMode = mode;
    const parent = btn?.parentElement;
    if (parent) {
        parent.querySelectorAll('.leader-env-type-btn').forEach(b => {
            b.style.background = 'var(--btn-secondary-bg)';
            b.style.color = 'var(--btn-secondary-text)';
            b.classList.remove('active');
        });
        if (btn) {
            btn.style.background = mode === 'sub' ? 'var(--xmas-red)' : 'var(--xmas-green)';
            btn.style.color = '#fff';
            btn.classList.add('active');
        }
    }
    const pointsBox = document.getElementById('leader-env-points-box');
    const itemBox = document.getElementById('leader-env-item-box');
    if (pointsBox) pointsBox.style.display = mode === 'item' ? 'none' : 'block';
    if (itemBox) itemBox.style.display = mode === 'item' ? 'block' : 'none';
};

async function loadLeaderEnvelopeFormData() {
    const childSelect = document.getElementById('leader-env-child-select');
    const itemSelect = document.getElementById('leader-env-store-item');
    if (childSelect) {
        childSelect.innerHTML = '<option value="">اختر الطفل...</option>';
        try {
            const snap = await getDocs(collection(db, "Children"));
            snap.forEach(d => {
                const c = d.data();
                if (currentLeaderTeam === "All" || c.team === currentLeaderTeam) {
                    const opt = document.createElement('option');
                    opt.value = d.id;
                    opt.dataset.childName = c.name || '';
                    opt.dataset.childTeam = c.team || '';
                    opt.innerText = `${c.name || 'بدون اسم'} (${c.team || 'بدون فريق'})`;
                    childSelect.appendChild(opt);
                }
            });
        } catch (e) {}
    }
    if (itemSelect) {
        itemSelect.innerHTML = '<option value="">اختر هدية من المتجر...</option>';
        try {
            const snap = await getDocs(collection(db, "StoreItems"));
            snap.forEach(d => {
                const s = d.data();
                if (s.name) {
                    const opt = document.createElement('option');
                    opt.value = s.name;
                    opt.innerText = `${s.name} (${s.price || 0} 🍫)`;
                    itemSelect.appendChild(opt);
                }
            });
        } catch (e) {}
    }
}

async function loadLeaderEnvelopesHistory() {
    const container = document.getElementById('leader-envelopes-history');
    if (!container) return;
    container.innerHTML = SPINNER_HTML;
    try {
        const snap = await getDocs(query(collection(db, "Envelopes"), orderBy("timestamp", "desc"), limit(50)));
        let envs = [];
        snap.forEach(d => {
            const data = d.data();
            if (currentLeaderTeam === "All" || data.teamName === currentLeaderTeam || data.teamName === "All") {
                envs.push({ id: d.id, ...data });
            }
        });
        envs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        if (envs.length === 0) {
            container.innerHTML = emptyStateHtml("مفيش ظروف مرسلة مؤخراً ✉️");
            return;
        }
        container.innerHTML = envs.slice(0, 15).map(env => {
            const targetLabel = env.target === 'team' ? `فرقة: ${escapeHtml(env.teamName || '')} 🏰` : `طفل: ${escapeHtml(env.childName || '')} 👤`;
            const rewardLabel = env.type === 'item' ? `🎁 ${escapeHtml(env.itemName)}` : `${env.amount > 0 ? '+' : ''}${env.amount} ${env.type === 'xp' ? 'نجوم 🌟' : 'شوكولاتة 🍫'}`;
            const senderLabel = env.senderRole === 'super'
                ? 'القائد الأعلى 👑'
                : (env.senderName ? `القائد (${escapeHtml(env.senderName)}) 🛡️` : 'القائد 🛡️');
            const statusLabel = env.target === 'team' 
                ? `فتحها: ${(env.openedBy || []).length} أبطال` 
                : (env.read ? '✅ تم الفتح والاستلام' : '⏳ مستني فتح الطفل');
            return `
                <div class="mini-task" style="flex-direction: column; align-items: flex-start; margin-bottom: 8px; padding: 10px; border-radius: 10px; background: var(--surface-subtle); border: 1px solid var(--border-subtle);">
                    <div style="display:flex; justify-content:space-between; width:100%; font-size:13px; font-weight:bold;">
                        <span>${targetLabel}</span>
                        <span style="color:${Number(env.amount) < 0 ? '#ff758f' : 'var(--xmas-gold-text)'};">${rewardLabel}</span>
                    </div>
                    <div style="font-size:11.5px; color:var(--xmas-sky); margin-top:3px;">المرسل: <strong>${senderLabel}</strong></div>
                    <p style="margin:4px 0; font-size:12.5px; color:var(--text-main); font-style:italic;">"${escapeHtml(env.message || 'بدون رسالة')}"</p>
                    <div style="display:flex; justify-content:space-between; width:100%; font-size:11px; color:var(--text-soft); margin-top:4px;">
                        <span>${statusLabel}</span>
                        <span>${getDateStr(env.timestamp)}</span>
                    </div>
                </div>
            `;
        }).join('');
    } catch (e) {
        container.innerHTML = emptyStateHtml("تعذر تحميل سجل الظروف 🔄");
    }
}

window.sendEnvelopeFromLeaderSection = async function(btn) {
    if (btn && btn.disabled) return;
    const targetType = document.getElementById('leader-env-target')?.value || 'child';
    const childSelect = document.getElementById('leader-env-child-select');
    const selectedChildOpt = childSelect?.selectedOptions?.[0];
    const childId = childSelect?.value;
    const childName = selectedChildOpt?.dataset.childName || '';
    const childTeam = selectedChildOpt?.dataset.childTeam || currentLeaderTeam || '';
    const message = document.getElementById('leader-env-message')?.value.trim();

    if (targetType === 'child' && !childId) {
        triggerHaptic('error');
        return alert("من فضلك اختر الطفل المراد إرسال الظرف له!");
    }

    let envData = {
        target: targetType,
        senderRole: 'leader',
        senderName: currentLeaderName || 'القائد',
        message: message || "مفاجأة خاصة وهدية من القائد! 🎄🎁",
        read: false,
        claimed: false,
        timestamp: new Date()
    };

    if (targetType === 'child') {
        envData.childId = childId;
        envData.childName = childName;
        envData.teamName = childTeam;
    } else {
        envData.teamName = currentLeaderTeam;
        envData.openedBy = [];
    }

    if (currentLeaderEnvMode === 'item') {
        const item = document.getElementById('leader-env-store-item')?.value;
        if (!item) { triggerHaptic('error'); return alert("من فضلك اختر الهدية من المتجر!"); }
        envData.type = 'item';
        envData.amount = 1;
        envData.itemName = item;
    } else {
        const currency = document.getElementById('leader-env-currency')?.value || 'xp';
        const rawAmount = parseInt(document.getElementById('leader-env-amount')?.value, 10);
        if (isNaN(rawAmount) || rawAmount <= 0) {
            triggerHaptic('error');
            return alert("من فضلك أدخل عدداً صحيحاً أكبر من صفر للظرف!");
        }
        envData.type = currency;
        envData.amount = currentLeaderEnvMode === 'sub' ? -rawAmount : rawAmount;
    }

    if (!(await shineConfirm(`تأكيد إرسال ظرف الكريسماس الاحتفالي ${targetType === 'team' ? 'لفرقة بالكامل' : `للبطل ${childName}`}؟ 🎁`))) return;

    setButtonLoading(btn, true, "جاري الإرسال...");
    try {
        await addDoc(collection(db, "Envelopes"), envData);
        await logToArchive("إرسال ظرف", `تم إرسال ظرف (${envData.type === 'item' ? envData.itemName : envData.amount + ' ' + envData.type}) بواسطة ${envData.senderName} إلى ${targetType === 'team' ? `فرقة ${envData.teamName}` : envData.childName}`, envData.teamName || "All");
        
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        triggerConfetti();
        alert("تم إرسال الظرف الاحتفالي بنجاح! 🎄🎁 سيظهر للطفل عند فتح التطبيق فوراً.");
        
        if (document.getElementById('leader-env-amount')) document.getElementById('leader-env-amount').value = '';
        if (document.getElementById('leader-env-message')) document.getElementById('leader-env-message').value = '';
        loadLeaderEnvelopesHistory();
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ أثناء إرسال الظرف: " + e.message);
    } finally {
        setButtonLoading(btn, false);
    }
};

// --- 6. لوحة القائد ---
async function updateLeaderPendingBadge() {
    try {
        const snap = await getDocs(query(collection(db, "Submissions"), where("status", "==", "pending")));
        let count = 0;
        snap.forEach(d => {
            const data = d.data();
            if (currentLeaderTeam === "All" || data.team === currentLeaderTeam) count++;
        });
        const leaderHubBadge = document.getElementById('leader-pending-hub-badge');
        if (leaderHubBadge) {
            leaderHubBadge.innerText = count;
            leaderHubBadge.style.display = count > 0 ? 'inline-block' : 'none';
        }
    } catch {}
}

function loginLeader() {
    saveSession('leader', { team: currentLeaderTeam, name: currentLeaderName });
    showSection('leader');
    showLeaderHub();
    runCleanup();
    checkLeaderNotifications();
    updateLeaderPendingBadge();
}

async function checkLeaderNotifications() {
    try {
        const q = query(collection(db, "LeaderNotifications"), where("read", "==", false));
        const snap = await getDocs(q);
        let count = 0;
        snap.forEach(d => { if (currentLeaderTeam === "All" || d.data().teamName === currentLeaderTeam || d.data().teamName === "All") count++; });
        if (count > 0) { leaderNotifBadge.innerText = count; leaderNotifBadge.style.display = 'block'; } else { leaderNotifBadge.style.display = 'none'; }
    } catch (e) {}
}

leaderNotifBtn.addEventListener('click', async () => {
    ShineAudio.playGiftChime();
    showShineModal(leaderNotifModal);
    leaderNotifList.innerHTML = SPINNER_HTML;
    try {
        const q = query(collection(db, "LeaderNotifications"));
        const snap = await getDocs(q);
        let notifs = [];
        snap.forEach(d => {
            const data = d.data();
            if (currentLeaderTeam === "All" || data.teamName === currentLeaderTeam || data.teamName === "All") notifs.push({ id: d.id, ...data });
        });
        notifs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        leaderNotifList.innerHTML = notifs.length === 0 ? emptyStateHtml("مفيش إشعارات جديدة دلوقتي 🦌") : "";
        notifs.forEach(n => {
            const div = document.createElement('div'); div.className = `notif-item ${n.read ? 'read' : 'unread'}`;
            div.innerHTML = `<p>${escapeHtml(n.message)}</p><small>${getDateStr(n.timestamp)}</small>`;
            leaderNotifList.appendChild(div);
        });
        const batch = writeBatch(db);
        snap.forEach(d => { if (!d.data().read) { batch.update(d.ref, { read: true }); } });
        await batch.commit().catch(() => {}); leaderNotifBadge.style.display = 'none';
    } catch (e) {
        leaderNotifList.innerHTML = emptyStateHtml("تعذر تحميل الإشعارات حالياً، حاول مرة أخرى 🔄");
    }
});
closeLeaderNotifBtn.addEventListener('click', () => closeShineModal(leaderNotifModal));

async function loadLeaderArchive() {
    leaderArchiveList.innerHTML = SPINNER_HTML;
    try {
        const snap = currentLeaderTeam === "All"
            ? await getDocs(query(collection(db, "Archives"), orderBy("timestamp", "desc"), limit(200)))
            : await getDocs(query(collection(db, "Archives"), where("teamName", "in", [currentLeaderTeam, "All"]), limit(100)));
        let arch = [];
        snap.forEach(d => {
            const data = d.data();
            if (currentLeaderTeam === "All" || data.teamName === currentLeaderTeam || data.teamName === "All") arch.push({ id: d.id, ...data });
        });
        arch.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        leaderArchiveList.innerHTML = arch.length === 0 ? emptyStateHtml("الأرشيف فاضي حالياً 🗂️") : "";
        arch.forEach(a => {
            leaderArchiveList.innerHTML += `<div class="mini-task" style="flex-direction: column; align-items: flex-start;"><strong>${escapeHtml(a.action)}</strong><small>${escapeHtml(a.details)}</small><small style="color:var(--text-soft);">${getDateStr(a.timestamp)}</small></div>`;
        });
    } catch (e) {
        leaderArchiveList.innerHTML = emptyStateHtml("تعذر تحميل الأرشيف حالياً 🔄");
    }
}

async function loadLeaderPurchases() {
    leaderPurchasesList.innerHTML = SPINNER_HTML;
    try {
        const [pSnap, tpSnap] = await Promise.all([
            getDocs(query(collection(db, "Purchases"), orderBy("timestamp", "desc"), limit(100))),
            getDocs(query(collection(db, "TeamPurchases"), orderBy("timestamp", "desc"), limit(100)))
        ]);

        let purchases = []; pSnap.forEach(d => purchases.push({ id: d.id, type: 'personal', ...d.data() }));
        let teamPurchases = []; tpSnap.forEach(d => teamPurchases.push({ id: d.id, type: 'team', ...d.data() }));
        teamPurchases = teamPurchases.filter(t => t.status === "approved");

        let all = [...purchases, ...teamPurchases];
        if (currentLeaderTeam !== "All") {
            const needsChildLookup = purchases.some(item => item.childId && !item.team && !item.teamName);
            const childTeamMap = {};
            if (needsChildLookup) {
                const cSnap = await getDocs(collection(db, "Children"));
                cSnap.forEach(c => { childTeamMap[c.id] = c.data().team || ''; });
            }
            all = all.filter(item =>
                item.teamName === currentLeaderTeam ||
                item.team === currentLeaderTeam ||
                (item.childId && childTeamMap[item.childId] === currentLeaderTeam)
            );
        }
        all.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));

        leaderPurchasesList.innerHTML = all.length === 0 ? emptyStateHtml("مفيش مشتريات محتاجة تسليم دلوقتي 🎁") : "";
        all.forEach(item => {
            let title = item.type === 'personal'
                ? `${escapeHtml(item.childName)} اشترى: ${escapeHtml(item.itemName)}`
                : `فريق ${escapeHtml(item.teamName)} اشترى: ${escapeHtml(item.itemName)}`;
            let statusColor = item.delivered ? 'var(--xmas-success)' : 'var(--xmas-danger)';
            let statusText = item.delivered ? 'تم التسليم' : 'لم يتم التسليم';
            let btnText = item.delivered ? 'إلغاء التسليم' : 'تأكيد التسليم';

            leaderPurchasesList.innerHTML += `
                <div class="mini-task" style="flex-direction: column; align-items: flex-start;">
                    <strong>${title}</strong>
                    <small>${getDateStr(item.timestamp)}</small>
                    <div style="display:flex; justify-content:space-between; width:100%; margin-top:5px; align-items:center;">
                        <span style="color:${statusColor}; font-weight:bold;">${statusText}</span>
                        <button onclick="toggleDelivery('${escapeJsStr(item.id)}', '${item.type}', ${Boolean(item.delivered)}, this)" style="background:#0984e3; color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;">${btnText}</button>
                    </div>
                </div>`;
        });
    } catch (e) {
        leaderPurchasesList.innerHTML = emptyStateHtml("تعذر تحميل المشتريات حالياً 🔄");
    }
}

window.toggleDelivery = async (id, type, currentStatus, btn) => {
    if (btn && btn.disabled) return;
    setButtonLoading(btn, true, "جاري التحديث...");
    try {
        const coll = type === 'personal' ? "Purchases" : "TeamPurchases";
        await updateDoc(doc(db, coll, id), { delivered: !currentStatus });
        triggerHaptic('coin');
        if (leaderSection && leaderSection.style.display !== 'none') loadLeaderPurchases();
        if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperPurchases();
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + e.message);
        setButtonLoading(btn, false);
    }
};

function closeProofImageLightbox() {
    const overlay = document.getElementById('proof-lightbox');
    if (!overlay) return;
    overlay.style.display = 'none';
    overlay._scale = 1; overlay._tx = 0; overlay._ty = 0;
    const img = document.getElementById('proof-lightbox-img');
    if (img) { img.style.transform = 'translate(0px, 0px) scale(1)'; img.removeAttribute('src'); }
}

function applyProofLightboxTransform(overlay) {
    const img = document.getElementById('proof-lightbox-img');
    if (!img) return;
    img.style.transform = `translate(${overlay._tx}px, ${overlay._ty}px) scale(${overlay._scale})`;
}

window.openProofImageLightbox = function (src) {
    if (!src) return;
    let overlay = document.getElementById('proof-lightbox');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'proof-lightbox';
        overlay.style.cssText = 'position:fixed; inset:0; z-index:2147483000; background:rgba(0,0,0,0.96); display:none; align-items:center; justify-content:center; overflow:hidden; touch-action:none;';
        overlay.innerHTML = '<img id="proof-lightbox-img" alt="إثبات المهمة" style="max-width:100%; max-height:100%; object-fit:contain; transform-origin:center center; will-change:transform; user-select:none; -webkit-user-drag:none;">' +
            '<button id="proof-lightbox-close" type="button" aria-label="إغلاق" style="position:absolute; top:16px; left:16px; width:48px; height:48px; border-radius:50%; border:none; background:rgba(255,255,255,0.18); color:#fff; font-size:24px; line-height:1; display:flex; align-items:center; justify-content:center; z-index:2;">✕</button>';
        document.body.appendChild(overlay);
        overlay._scale = 1; overlay._tx = 0; overlay._ty = 0;
        overlay._startDist = 0; overlay._startScale = 1;
        overlay._startX = 0; overlay._startY = 0; overlay._startTx = 0; overlay._startTy = 0;
        overlay._lastTap = 0;
        const closeBtn = overlay.querySelector('#proof-lightbox-close');
        closeBtn.addEventListener('click', (e) => { e.stopPropagation(); closeProofImageLightbox(); });
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeProofImageLightbox(); });
        const dist = (t1, t2) => Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
        overlay.addEventListener('touchstart', (e) => {
            if (e.touches.length === 2) {
                overlay._startDist = dist(e.touches[0], e.touches[1]);
                overlay._startScale = overlay._scale;
                overlay._lastTap = 0;
            } else if (e.touches.length === 1) {
                overlay._startX = e.touches[0].clientX;
                overlay._startY = e.touches[0].clientY;
                overlay._startTx = overlay._tx;
                overlay._startTy = overlay._ty;
                const now = Date.now();
                if (now - overlay._lastTap < 300) {
                    overlay._scale = overlay._scale > 1 ? 1 : 2.5;
                    overlay._tx = 0; overlay._ty = 0;
                    applyProofLightboxTransform(overlay);
                }
                overlay._lastTap = now;
            }
        }, { passive: true });
        overlay.addEventListener('touchmove', (e) => {
            if (e.touches.length === 2) {
                e.preventDefault();
                const d = dist(e.touches[0], e.touches[1]);
                if (overlay._startDist > 0) {
                    overlay._scale = Math.min(5, Math.max(1, overlay._startScale * (d / overlay._startDist)));
                    applyProofLightboxTransform(overlay);
                }
            } else if (e.touches.length === 1 && overlay._scale > 1) {
                e.preventDefault();
                overlay._tx = overlay._startTx + (e.touches[0].clientX - overlay._startX);
                overlay._ty = overlay._startTy + (e.touches[0].clientY - overlay._startY);
                applyProofLightboxTransform(overlay);
            }
        }, { passive: false });
        overlay.addEventListener('touchend', (e) => {
            if (overlay._scale <= 1) { overlay._tx = 0; overlay._ty = 0; applyProofLightboxTransform(overlay); }
            if (e.touches.length === 1) {
                overlay._startX = e.touches[0].clientX;
                overlay._startY = e.touches[0].clientY;
                overlay._startTx = overlay._tx;
                overlay._startTy = overlay._ty;
                overlay._startDist = 0;
            } else if (e.touches.length === 0) {
                overlay._startDist = 0;
            }
        });
        overlay.addEventListener('wheel', (e) => {
            e.preventDefault();
            overlay._scale = Math.min(5, Math.max(1, overlay._scale - e.deltaY * 0.002));
            applyProofLightboxTransform(overlay);
        }, { passive: false });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && overlay.style.display === 'flex') {
                closeProofImageLightbox();
            }
        });
    }
    const img = document.getElementById('proof-lightbox-img');
    if (img) img.src = src;
    overlay._scale = 1; overlay._tx = 0; overlay._ty = 0;
    applyProofLightboxTransform(overlay);
    overlay.style.display = 'flex';
};

async function loadPendingTasks() {
    pendingList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(query(collection(db, "Submissions"), where("status", "==", "pending"), limit(200)));
        pendingList.innerHTML = ""; let count = 0;
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (currentLeaderTeam === "All" || data.team === currentLeaderTeam) {
                count++;
                const dateStr = data.timestamp ? getDateStr(data.timestamp) : 'غير محدد';
                const card = document.createElement('div'); card.className = 'leader-card';
                const xpVal = Number.isFinite(Number(data.xpReward)) ? Number(data.xpReward) : 10;
                const coinsVal = Number.isFinite(Number(data.coinsReward)) ? Number(data.coinsReward) : 10;
                card.innerHTML = `
                    <h3>${escapeHtml(data.childName)} - ${escapeHtml(data.taskName)}</h3>
                    <p style="font-size:12px; color:var(--text-soft); margin:0 0 5px 0;">وقت الرفع: ${dateStr}</p>
                    <img src="${escapeHtml(cloudinaryThumb(data.photoURL, 600))}" data-full="${escapeHtml(data.photoURL)}" alt="إثبات المهمة" loading="lazy" decoding="async" onclick="openProofImageLightbox(this.dataset.full || this.src)" style="cursor:zoom-in;">
                    <div class="action-btns">
                        <button class="approve-btn" onclick="approveTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', ${xpVal}, ${coinsVal}, '${escapeJsStr(data.taskName)}', this)">موافقة ✅</button>
                        <button class="reject-btn" onclick="rejectTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', '${escapeJsStr(data.taskName)}', this)">رفض ❌</button>
                    </div>`;
                pendingList.appendChild(card);
            }
        });
        if (count === 0) pendingList.innerHTML = emptyStateHtml("عاش! مفيش مهام مستنية المراجعة دلوقتي ✅");
        const leaderHubBadge = document.getElementById('leader-pending-hub-badge');
        if (leaderHubBadge) {
            leaderHubBadge.innerText = count;
            leaderHubBadge.style.display = count > 0 ? 'inline-block' : 'none';
        }
    } catch (e) {
        pendingList.innerHTML = emptyStateHtml("تعذر تحميل المهام المعلقة حالياً 🔄");
    }
}

window.approveTask = async (subId, childId, xp, coins, taskName, btn) => {
    if (btn && btn.disabled) return;
    if (!(await shineConfirm("تأكيد الموافقة على المهمة؟"))) return;
    const rowBtns = btn?.parentElement ? Array.from(btn.parentElement.querySelectorAll('button')) : [];
    rowBtns.forEach(b => { if (b !== btn) b.disabled = true; });
    setButtonLoading(btn, true, "جاري القبول...");
    try {
        const subRef = doc(db, "Submissions", subId);
        const existingSub = await getDoc(subRef);
        if (!existingSub.exists() || existingSub.data().status !== "pending") {
            triggerHaptic('warning');
            alert("تمت مراجعة هذه المهمة بالفعل!");
            if (leaderSection && leaderSection.style.display !== 'none') loadPendingTasks();
            if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperPendingTasks();
            return;
        }
        await updateDoc(subRef, { status: "approved", timestamp: new Date() });
        const safeXp = Number.isFinite(Number(xp)) ? Number(xp) : 10;
        const safeCoins = Number.isFinite(Number(coins)) ? Number(coins) : 10;
        const childRef = doc(db, "Children", childId);
        const childSnap = await getDoc(childRef);
        const childData = childSnap.exists() ? childSnap.data() : null;
        if (childData) {
            await updateDoc(childRef, { xp: increment(safeXp), coins: increment(safeCoins) });
            if (childData.team) {
                const q = query(collection(db, "Teams"), where("name", "==", childData.team));
                const teamSnap = await getDocs(q);
                if (!teamSnap.empty) await updateDoc(doc(db, "Teams", teamSnap.docs[0].id), { totalXP: increment(safeXp) });
            }
            await createNotification(childId, `تمت الموافقة على مهمة (${taskName})! 🎉`);
            await logToArchive("قبول مهمة", `تم قبول مهمة (${taskName}) للطفل ${childData.name}`, childData.team || "All");
        }
        cachedLeaderboardData = null;
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess();
        triggerConfetti();
        alert("تمت الموافقة!");
        if (leaderSection && leaderSection.style.display !== 'none') loadPendingTasks();
        if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperPendingTasks();
    } catch (error) { triggerHaptic('error'); alert("خطأ: " + error.message); }
    finally {
        setButtonLoading(btn, false);
        rowBtns.forEach(b => { if (b !== btn) b.disabled = false; });
    }
};

window.rejectTask = async (subId, childId, taskName, btn) => {
    if (btn && btn.disabled) return;
    if (!(await shineConfirm("تأكيد رفض المهمة؟"))) return;
    const rowBtns = btn?.parentElement ? Array.from(btn.parentElement.querySelectorAll('button')) : [];
    rowBtns.forEach(b => { if (b !== btn) b.disabled = true; });
    setButtonLoading(btn, true, "جاري الرفض...");
    try {
        const subRef = doc(db, "Submissions", subId);
        const subSnap = await getDoc(subRef);
        if (!subSnap.exists() || subSnap.data().status !== "pending") {
            triggerHaptic('warning');
            alert("تمت مراجعة هذه المهمة بالفعل!");
            if (leaderSection && leaderSection.style.display !== 'none') loadPendingTasks();
            if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperPendingTasks();
            return;
        }
        const subData = subSnap.data() || {};
        await updateDoc(subRef, { status: "rejected", timestamp: new Date() });
        await createNotification(childId, `تم رفض صورة مهمة (${taskName}). ❌`);
        await logToArchive("رفض مهمة", `تم رفض مهمة (${taskName}) للطفل ${subData.childName || ''}`, subData.team || "All");
        triggerHaptic('warning');
        if (leaderSection && leaderSection.style.display !== 'none') loadPendingTasks();
        if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperPendingTasks();
    } catch (error) { triggerHaptic('error'); alert("خطأ: " + error.message); }
    finally {
        setButtonLoading(btn, false);
        rowBtns.forEach(b => { if (b !== btn) b.disabled = false; });
    }
};

async function loadChildrenList() {
    childrenList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "Children"));
        childrenList.innerHTML = ""; let count = 0;
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (currentLeaderTeam === "All" || data.team === currentLeaderTeam) {
                count++;
                const card = document.createElement('div'); card.className = 'child-manage-card';
                card.style.cursor = "pointer"; card.onclick = () => openChildProfile(docSnap.id, 'leader');
                card.innerHTML = `
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <h4 style="margin:0;">${escapeHtml(data.name)} <small style="color:var(--text-soft);">(${escapeHtml(data.team || 'بدون فريق')})</small></h4>
                        <span style="font-size:12px; color:var(--xmas-danger); font-weight:bold;">عرض الملف ⬅️</span>
                    </div>
                    <div style="font-size:12px; color:var(--text-muted); margin-top:5px;">نجوم: ${Number(data.xp)||0} | شوكولاتة: ${Number(data.coins)||0}</div>
                `;
                childrenList.appendChild(card);
            }
        });
        if (count === 0) childrenList.innerHTML = emptyStateHtml("مفيش أطفال مسجلين في الفريق حالياً 👧👦");
    } catch (e) {
        childrenList.innerHTML = emptyStateHtml("تعذر تحميل قائمة الأطفال حالياً 🔄");
    }
}

// --- دوال التنقل في لوحة القائد الأعلى (Super Hub) وإرسال الظروف ---
window.showSuperHub = function() {
    clearAllPressedStates(true);
    const hub = document.getElementById('super-hub');
    if (hub) hub.style.display = 'flex';
    document.querySelectorAll('#super-admin-section .tab-content').forEach(el => {
        el.style.display = 'none';
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.openSuperSubView = function(tabId) {
    triggerHaptic('open');
    clearAllPressedStates(true);
    const hub = document.getElementById('super-hub');
    if (hub) hub.style.display = 'none';
    document.querySelectorAll('#super-admin-section .tab-content').forEach(el => {
        el.style.display = 'none';
    });
    const target = document.getElementById(tabId);
    if (target) {
        target.style.display = 'block';
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (tabId === 'super-tab-envelopes') {
            loadSuperEnvelopeFormData();
            loadSuperEnvelopesHistory();
        } else if (tabId === 'super-tab-push-notifs') {
            loadPushComposerFormData('super');
        } else if (tabId === 'super-tab-security-requests') {
            loadSecurityRequests(activeSecurityReqTab);
        } else if (tabId === 'super-tab-usage') {
            loadSuperUsage();
        } else if (tabId === 'super-tab-levels') {
            loadLevelConfigsList();
        } else if (tabId === 'super-tab-pending') {
            loadSuperPendingTasks();
        } else if (tabId === 'super-tab-children') {
            loadSuperChildrenList();
            const teamSelect = document.getElementById('new-child-team');
            if (teamSelect && teamSelect.options.length <= 1) loadTeamsDropdown();
        } else if (tabId === 'super-tab-purchases') {
            loadSuperPurchases();
        } else if (tabId === 'super-tab-teams') {
            loadAdminTeams();
        } else if (tabId === 'super-tab-leaders') {
            loadAdminLeaders();
        } else if (tabId === 'super-tab-tasks') {
            loadAvailableTasks();
        } else if (tabId === 'super-tab-store') {
            loadAdminStore();
            loadAdminTeamStore();
        } else if (tabId === 'super-tab-archive') {
            loadSuperArchive();
        } else if (tabId === 'super-tab-images') {
            loadImagesToDelete();
        } else if (tabId === 'super-tab-settings') {
            loadSiteConfigForAdmin();
        }
    }
};

let currentSuperEnvMode = 'add';
window.toggleSuperEnvTarget = function() {
    const target = document.getElementById('super-env-target')?.value;
    const childWrap = document.getElementById('super-env-child-wrapper');
    const teamWrap = document.getElementById('super-env-team-wrapper');
    if (childWrap) childWrap.style.display = target === 'child' ? 'block' : 'none';
    if (teamWrap) teamWrap.style.display = target === 'team' ? 'block' : 'none';
};

window.switchSuperEnvType = function(mode, btn) {
    triggerHaptic('tap');
    currentSuperEnvMode = mode;
    const parent = btn?.parentElement;
    if (parent) {
        parent.querySelectorAll('.super-env-type-btn').forEach(b => {
            b.style.background = 'var(--btn-secondary-bg)';
            b.style.color = 'var(--btn-secondary-text)';
            b.classList.remove('active');
        });
        if (btn) {
            btn.style.background = mode === 'sub' ? 'var(--xmas-red)' : 'var(--xmas-green)';
            btn.style.color = '#fff';
            btn.classList.add('active');
        }
    }
    const pointsBox = document.getElementById('super-env-points-box');
    const itemBox = document.getElementById('super-env-item-box');
    if (pointsBox) pointsBox.style.display = mode === 'item' ? 'none' : 'block';
    if (itemBox) itemBox.style.display = mode === 'item' ? 'block' : 'none';
};

async function loadSuperEnvelopeFormData() {
    const childSelect = document.getElementById('super-env-child-select');
    const teamSelect = document.getElementById('super-env-team-select');
    const itemSelect = document.getElementById('super-env-store-item');

    if (childSelect) {
        childSelect.innerHTML = '<option value="">اختر الطفل...</option>';
        try {
            const snap = await getDocs(collection(db, "Children"));
            snap.forEach(d => {
                const c = d.data();
                const opt = document.createElement('option');
                opt.value = d.id;
                opt.dataset.childName = c.name || '';
                opt.dataset.childTeam = c.team || '';
                opt.innerText = `${c.name || 'بدون اسم'} (${c.team || 'بدون فريق'})`;
                childSelect.appendChild(opt);
            });
        } catch (e) {}
    }

    if (teamSelect) {
        teamSelect.innerHTML = '<option value="">اختر الفرقة...</option>';
        try {
            const snap = await getDocs(collection(db, "Teams"));
            snap.forEach(d => {
                const t = d.data();
                if (t.name) {
                    const opt = document.createElement('option');
                    opt.value = t.name;
                    opt.innerText = `🏰 فرقة: ${t.name}`;
                    teamSelect.appendChild(opt);
                }
            });
        } catch (e) {}
    }

    if (itemSelect) {
        itemSelect.innerHTML = '<option value="">اختر هدية من المتجر...</option>';
        try {
            const snap = await getDocs(collection(db, "StoreItems"));
            snap.forEach(d => {
                const s = d.data();
                if (s.name) {
                    const opt = document.createElement('option');
                    opt.value = s.name;
                    opt.innerText = `${s.name} (${s.price || 0} 🍫)`;
                    itemSelect.appendChild(opt);
                }
            });
        } catch (e) {}
    }
}

async function loadSuperEnvelopesHistory() {
    const container = document.getElementById('super-envelopes-history');
    if (!container) return;
    container.innerHTML = SPINNER_HTML;
    try {
        const snap = await getDocs(query(collection(db, "Envelopes"), orderBy("timestamp", "desc"), limit(100)));
        let envs = [];
        snap.forEach(d => {
            envs.push({ id: d.id, ...d.data() });
        });
        envs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        if (envs.length === 0) {
            container.innerHTML = emptyStateHtml("مفيش ظروف مرسلة مؤخراً ✉️");
            return;
        }
        container.innerHTML = envs.slice(0, 20).map(env => {
            const targetLabel = env.target === 'team' ? `فرقة: ${escapeHtml(env.teamName || '')} 🏰` : `طفل: ${escapeHtml(env.childName || '')} 👤`;
            const rewardLabel = env.type === 'item' ? `🎁 ${escapeHtml(env.itemName)}` : `${env.amount > 0 ? '+' : ''}${env.amount} ${env.type === 'xp' ? 'نجوم 🌟' : 'شوكولاتة 🍫'}`;
            const senderLabel = env.senderRole === 'super'
                ? 'القائد الأعلى 👑'
                : (env.senderName ? `القائد (${escapeHtml(env.senderName)}) 🛡️` : 'القائد 🛡️');
            const statusLabel = env.target === 'team' 
                ? `فتحها: ${(env.openedBy || []).length} أبطال` 
                : (env.read ? '✅ تم الفتح والاستلام' : '⏳ مستني فتح الطفل');
            return `
                <div class="mini-task" style="flex-direction: column; align-items: flex-start; margin-bottom: 8px; padding: 10px; border-radius: 10px; background: var(--surface-subtle); border: 1px solid var(--border-subtle);">
                    <div style="display:flex; justify-content:space-between; width:100%; font-size:13px; font-weight:bold;">
                        <span>${targetLabel}</span>
                        <span style="color:${Number(env.amount) < 0 ? '#ff758f' : 'var(--xmas-gold-text)'};">${rewardLabel}</span>
                    </div>
                    <div style="font-size:11.5px; color:var(--xmas-sky); margin-top:3px;">المرسل: <strong>${senderLabel}</strong></div>
                    <p style="margin:4px 0; font-size:12.5px; color:var(--text-main); font-style:italic;">"${escapeHtml(env.message || 'بدون رسالة')}"</p>
                    <div style="display:flex; justify-content:space-between; width:100%; font-size:11px; color:var(--text-soft); margin-top:4px;">
                        <span>${statusLabel}</span>
                        <span>${getDateStr(env.timestamp)}</span>
                    </div>
                </div>
            `;
        }).join('');
    } catch (e) {
        container.innerHTML = emptyStateHtml("تعذر تحميل سجل الظروف 🔄");
    }
}

window.sendEnvelopeFromSuperSection = async function(btn) {
    if (btn && btn.disabled) return;
    const targetType = document.getElementById('super-env-target')?.value || 'child';
    const childSelect = document.getElementById('super-env-child-select');
    const selectedChildOpt = childSelect?.selectedOptions?.[0];
    const childId = childSelect?.value;
    const childName = selectedChildOpt?.dataset.childName || '';
    const childTeam = selectedChildOpt?.dataset.childTeam || '';
    const teamSelect = document.getElementById('super-env-team-select');
    const teamName = teamSelect?.value;
    const message = document.getElementById('super-env-message')?.value.trim();

    if (targetType === 'child' && !childId) {
        triggerHaptic('error');
        return alert("من فضلك اختر الطفل المراد إرسال الظرف له!");
    }
    if (targetType === 'team' && !teamName) {
        triggerHaptic('error');
        return alert("من فضلك اختر الفرقة المستهدفة!");
    }

    let envData = {
        target: targetType,
        senderRole: 'super',
        senderName: 'القائد الأعلى',
        message: message || "مفاجأة خاصة وهدية من القائد الأعلى! 🎄🎁",
        read: false,
        claimed: false,
        timestamp: new Date()
    };

    if (targetType === 'child') {
        envData.childId = childId;
        envData.childName = childName;
        envData.teamName = childTeam;
    } else {
        envData.teamName = teamName;
        envData.openedBy = [];
    }

    if (currentSuperEnvMode === 'item') {
        const item = document.getElementById('super-env-store-item')?.value;
        if (!item) { triggerHaptic('error'); return alert("من فضلك اختر الهدية من المتجر!"); }
        envData.type = 'item';
        envData.amount = 1;
        envData.itemName = item;
    } else {
        const currency = document.getElementById('super-env-currency')?.value || 'xp';
        const rawAmount = parseInt(document.getElementById('super-env-amount')?.value, 10);
        if (isNaN(rawAmount) || rawAmount <= 0) {
            triggerHaptic('error');
            return alert("من فضلك أدخل عدداً صحيحاً أكبر من صفر للظرف!");
        }
        envData.type = currency;
        envData.amount = currentSuperEnvMode === 'sub' ? -rawAmount : rawAmount;
    }

    if (!(await shineConfirm(`تأكيد إرسال ظرف الكريسماس الاحتفالي ${targetType === 'team' ? `لفرقة ${teamName} بالكامل` : `للبطل ${childName}`}؟ 🎁`))) return;

    setButtonLoading(btn, true, "جاري الإرسال...");
    try {
        await addDoc(collection(db, "Envelopes"), envData);
        await logToArchive("إرسال ظرف", `تم إرسال ظرف (${envData.type === 'item' ? envData.itemName : envData.amount + ' ' + envData.type}) من القائد الأعلى إلى ${targetType === 'team' ? `فرقة ${envData.teamName}` : envData.childName}`, envData.teamName || "All");
        
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        triggerConfetti();
        alert("تم إرسال الظرف الاحتفالي بنجاح! 🎄🎁 سيظهر للطفل عند فتح التطبيق فوراً.");
        
        if (document.getElementById('super-env-amount')) document.getElementById('super-env-amount').value = '';
        if (document.getElementById('super-env-message')) document.getElementById('super-env-message').value = '';
        loadSuperEnvelopesHistory();
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ أثناء إرسال الظرف: " + e.message);
    } finally {
        setButtonLoading(btn, false);
    }
};

// --- 7. لوحة القائد الأعلى (كاملة) + نظام إشعارات Push + طلبات الأجهزة وكلمات المرور ---
const pushCategoryState = { leader: 'gift', super: 'gift' };

window.toggleLeaderPushTarget = function() {
    const target = document.getElementById('leader-push-target')?.value || 'child';
    const childWrap = document.getElementById('leader-push-child-wrapper');
    if (childWrap) childWrap.style.display = target === 'child' ? 'block' : 'none';
};

window.toggleSuperPushTarget = function() {
    const target = document.getElementById('super-push-target')?.value || 'all';
    const teamWrap = document.getElementById('super-push-team-wrapper');
    const childWrap = document.getElementById('super-push-child-wrapper');
    if (teamWrap) teamWrap.style.display = target === 'team' ? 'block' : 'none';
    if (childWrap) childWrap.style.display = target === 'child' ? 'block' : 'none';
};

window.switchPushCategory = function(scope, cat, btn) {
    triggerHaptic('tap');
    pushCategoryState[scope] = cat;
    const selector = scope === 'leader' ? '.leader-push-cat-btn' : '.super-push-cat-btn';
    const parent = btn?.parentElement;
    if (parent) {
        parent.querySelectorAll(selector).forEach(b => {
            b.style.background = 'var(--btn-secondary-bg)';
            b.style.color = 'var(--btn-secondary-text)';
            b.classList.remove('active');
        });
        if (btn) {
            btn.style.background = cat === 'deduction' ? 'var(--xmas-red)' : (cat === 'general' ? '#0984e3' : 'var(--xmas-green)');
            btn.style.color = '#fff';
            btn.classList.add('active');
        }
    }
};

async function loadPushComposerFormData(scope) {
    const childSelect = document.getElementById(`${scope}-push-child-select`);
    const teamSelect = scope === 'super' ? document.getElementById('super-push-team-select') : null;
    if (childSelect) {
        childSelect.innerHTML = '<option value="">اختر الطفل...</option>';
        try {
            const snap = await getDocs(collection(db, "Children"));
            snap.forEach(d => {
                const c = d.data();
                if (scope === 'leader' && currentLeaderTeam !== 'All' && c.team !== currentLeaderTeam) return;
                const opt = document.createElement('option');
                opt.value = d.id;
                opt.dataset.childName = c.name || '';
                opt.dataset.childTeam = c.team || '';
                const devBadge = c.fcmToken ? '📲' : '🔕';
                opt.innerText = `${devBadge} ${c.name || 'بدون اسم'} (${c.team || 'بدون فريق'})`;
                childSelect.appendChild(opt);
            });
        } catch {}
    }
    if (teamSelect) {
        teamSelect.innerHTML = '<option value="">اختر الفرقة...</option>';
        try {
            const snap = await getDocs(collection(db, "Teams"));
            snap.forEach(d => {
                const t = d.data();
                if (t.name) {
                    const opt = document.createElement('option');
                    opt.value = t.name;
                    opt.innerText = `🏰 فرقة: ${t.name}`;
                    teamSelect.appendChild(opt);
                }
            });
        } catch {}
    }
}

window.sendPushNotificationSection = async function(scope, btn) {
    if (btn && btn.disabled) return;
    const feedbackEl = document.getElementById(`${scope}-push-feedback`);
    const showFb = (msg, ok = false) => {
        if (!feedbackEl) return;
        feedbackEl.style.display = 'block';
        feedbackEl.style.color = ok ? 'var(--xmas-success)' : 'var(--xmas-gold-text)';
        feedbackEl.innerText = msg;
    };

    const targetType = document.getElementById(`${scope}-push-target`)?.value || (scope === 'super' ? 'all' : 'child');
    const title = (document.getElementById(`${scope}-push-title`)?.value || '').trim();
    const body = (document.getElementById(`${scope}-push-body`)?.value || '').trim();
    const category = pushCategoryState[scope] || 'general';

    if (!title || !body) {
        triggerHaptic('error');
        return alert("من فضلك اكتب عنوان ونص الإشعار أولاً!");
    }

    let childId = '';
    let childName = '';
    let teamName = '';

    if (targetType === 'child') {
        const childSel = document.getElementById(`${scope}-push-child-select`);
        childId = childSel?.value || '';
        const opt = childSel?.selectedOptions?.[0];
        childName = opt?.dataset.childName || '';
        teamName = opt?.dataset.childTeam || (scope === 'leader' ? currentLeaderTeam : '');
        if (!childId) {
            triggerHaptic('error');
            return alert("اختر الطفل المراد إرسال الإشعار له!");
        }
    } else if (targetType === 'team') {
        if (scope === 'leader') {
            teamName = currentLeaderTeam;
            if (!teamName || teamName === 'All') {
                return alert("لإرسال إشعار عام لكل الفرق، اختر الإرسال لطفل محدد أو من لوحة القائد الأعلى.");
            }
        } else {
            teamName = document.getElementById('super-push-team-select')?.value || '';
            if (!teamName) {
                triggerHaptic('error');
                return alert("اختر الفرقة المستهدفة!");
            }
        }
    }

    const pushUrl = getShineApiUrl('/api/push/send');
    if (!pushUrl) {
        triggerHaptic('warning');
        return alert("رابط خادم الإشعارات غير مضبوط في (إعدادات النظام -> رابط خادم الـ Push للـ APK).");
    }
    if (!adminApiBearerToken) {
        triggerHaptic('warning');
        return alert("لتأكيد صلاحية إرسال إشعارات النظام (Push)، برجاء تسجيل الخروج والدخول بالكود السري مرة أخرى.");
    }

    const targetSummary = targetType === 'all' ? 'جميع الأبطال' : (targetType === 'team' ? `فرقة ${teamName}` : `البطل ${childName}`);
    if (!(await shineConfirm(`تأكيد إرسال إشعار Push فوري إلى ${targetSummary}؟ 📢`))) return;

    setButtonLoading(btn, true, "جاري الإرسال...");
    try {
        const res = await fetch(pushUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminApiBearerToken}`
            },
            body: JSON.stringify({ targetType, teamName, childId, category, title, body })
        });
        const json = await res.json().catch(() => ({}));

        if (targetType === 'child' && childId) {
            await createNotification(childId, `${title}: ${body}`);
        }

        if (!res.ok && res.status === 401) {
            adminApiBearerToken = null;
            triggerHaptic('error');
            return alert(json.error || "انتهت صلاحية جلسة الإرسال، أعد تسجيل الدخول بالكود السري.");
        }

        if (json.configured === false) {
            showFb(`⚠️ تم حفظ السجل داخل التطبيق فقط: ${json.reason || 'أضف مفتاح FIREBASE_SERVICE_ACCOUNT_JSON في السيرفر لتفعيل إشعارات النظام.'}`);
            triggerHaptic('warning');
            return;
        }

        if (json.noDeviceToken) {
            showFb(`ℹ️ ${json.reason}`);
            triggerHaptic('tap');
            return;
        }

        if (!res.ok || !json.ok) {
            triggerHaptic('error');
            return alert(json.error || "تعذر إرسال الإشعار عبر FCM.");
        }

        const catField = category === 'gift' ? 'giftCount' : (category === 'deduction' ? 'deductionCount' : 'generalCount');
        const statsUpdate = {
            totalSent: increment(1),
            individualSent: increment(targetType === 'child' ? 1 : 0),
            groupSent: increment(targetType === 'child' ? 0 : 1),
            [catField]: increment(1),
            dbOpsCount: increment(targetType === 'child' ? 2 : 1),
            lastSentAt: new Date(),
            lastSentTitle: title
        };
        await setDoc(doc(db, "Settings", "NotificationsStats"), statsUpdate, { merge: true }).catch(() => {});
        await logToArchive("إشعار Push", `إرسال إشعار (${title}) إلى ${targetSummary}`, teamName || "All").catch(() => {});

        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        showFb(`✅ تم إرسال إشعار النظام الفوري بنجاح إلى ${targetSummary}!`, true);
        if (document.getElementById(`${scope}-push-title`)) document.getElementById(`${scope}-push-title`).value = '';
        if (document.getElementById(`${scope}-push-body`)) document.getElementById(`${scope}-push-body`).value = '';
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ أثناء إرسال الإشعار: " + (e?.message || "تحقق من اتصال الإنترنت"));
    } finally {
        setButtonLoading(btn, false);
    }
};

let activeSecurityReqTab = 'devices';

async function updateSuperSecurityRequestsBadge() {
    try {
        const [devSnap, pinSnap] = await Promise.all([
            getDocs(query(collection(db, "DeviceRequests"), where("status", "==", "pending"))),
            getDocs(query(collection(db, "PasswordRequests"), where("status", "==", "pending")))
        ]);
        const devCount = devSnap.size;
        const pinCount = pinSnap.size;
        const total = devCount + pinCount;
        const badge = document.getElementById('super-security-requests-badge');
        if (badge) {
            badge.innerText = total;
            badge.style.display = total > 0 ? 'inline-block' : 'none';
        }
        const devPill = document.getElementById('sec-dev-count-pill');
        if (devPill) devPill.innerText = devCount > 0 ? `(${devCount})` : '';
        const pinPill = document.getElementById('sec-pin-count-pill');
        if (pinPill) pinPill.innerText = pinCount > 0 ? `(${pinCount})` : '';
    } catch {}
}

window.switchSecurityRequestsTab = function(tab, btn) {
    triggerHaptic('tap');
    activeSecurityReqTab = tab === 'passwords' ? 'passwords' : 'devices';
    const devBtn = document.getElementById('sec-tab-devices-btn');
    const pinBtn = document.getElementById('sec-tab-pins-btn');
    const devWrap = document.getElementById('super-device-requests-wrap');
    const pinWrap = document.getElementById('super-password-requests-wrap');
    [devBtn, pinBtn].forEach(b => {
        if (b) {
            b.style.background = 'var(--btn-secondary-bg)';
            b.style.color = 'var(--btn-secondary-text)';
            b.classList.remove('active');
        }
    });
    if (btn) {
        btn.style.background = 'var(--xmas-red)';
        btn.style.color = '#fff';
        btn.classList.add('active');
    }
    if (devWrap) devWrap.style.display = activeSecurityReqTab === 'devices' ? 'block' : 'none';
    if (pinWrap) pinWrap.style.display = activeSecurityReqTab === 'passwords' ? 'block' : 'none';
    loadSecurityRequests(activeSecurityReqTab);
};

async function loadSecurityRequests(tab = activeSecurityReqTab) {
    updateSuperSecurityRequestsBadge();
    if (tab === 'devices') {
        const listEl = document.getElementById('super-device-requests-list');
        if (!listEl) return;
        listEl.innerHTML = SPINNER_HTML;
        try {
            const snap = await getDocs(query(collection(db, "DeviceRequests"), where("status", "==", "pending")));
            let reqs = [];
            snap.forEach(d => reqs.push({ id: d.id, ...d.data() }));
            reqs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
            if (reqs.length === 0) {
                listEl.innerHTML = emptyStateHtml("مفيش طلبات تغيير جهاز معلقة دلوقتي 🔒✅");
                return;
            }
            listEl.innerHTML = reqs.map(r => `
                <div class="security-req-card">
                    <div class="req-header">
                        <strong style="color:var(--xmas-gold-text); font-size:14px;">📱 ${escapeHtml(r.childName || 'بطل')} (${escapeHtml(r.team || 'بدون فريق')})</strong>
                        <small style="color:var(--text-soft);">${getRelativeTimeStr(r.timestamp)}</small>
                    </div>
                    <div class="security-req-meta">
                        <div>الجهاز القديم: <strong>${escapeHtml(r.oldDeviceLabel || '-')}</strong></div>
                        <div>الجهاز الجديد المطلوب: <strong style="color:var(--xmas-sky);">${escapeHtml(r.newDeviceLabel || '-')}</strong></div>
                        <div>السبب: <em>${escapeHtml(r.reason || 'بدون سبب')}</em></div>
                    </div>
                    <div class="action-btns">
                        <button class="approve-btn" onclick="approveDeviceRequest('${escapeJsStr(r.id)}', '${escapeJsStr(r.childId)}', '${escapeJsStr(r.childName || '')}', this)">فك القفل وقبول 🔓✅</button>
                        <button class="reject-btn" onclick="rejectDeviceRequest('${escapeJsStr(r.id)}', this)">رفض ❌</button>
                    </div>
                </div>
            `).join('');
        } catch {
            listEl.innerHTML = emptyStateHtml("تعذر تحميل طلبات الأجهزة 🔄");
        }
    } else {
        const listEl = document.getElementById('super-password-requests-list');
        if (!listEl) return;
        listEl.innerHTML = SPINNER_HTML;
        try {
            const snap = await getDocs(query(collection(db, "PasswordRequests"), where("status", "==", "pending")));
            let reqs = [];
            snap.forEach(d => reqs.push({ id: d.id, ...d.data() }));
            reqs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
            if (reqs.length === 0) {
                listEl.innerHTML = emptyStateHtml("مفيش طلبات تغيير كلمة مرور معلقة دلوقتي 🔑✅");
                return;
            }
            listEl.innerHTML = reqs.map(r => `
                <div class="security-req-card">
                    <div class="req-header">
                        <strong style="color:var(--xmas-gold-text); font-size:14px;">🔑 ${escapeHtml(r.childName || 'بطل')} (${escapeHtml(r.team || 'بدون فريق')})</strong>
                        <small style="color:var(--text-soft);">${getRelativeTimeStr(r.timestamp)}</small>
                    </div>
                    <div class="security-req-meta">
                        <div>الكود الحالي: <strong>${escapeHtml(r.currentPin || '-')}</strong> ⬅️ الكود المطلوب: <strong style="color:var(--xmas-success); font-family:'Montserrat',sans-serif;">${escapeHtml(r.requestedPin || '')}</strong></div>
                        <div>السبب: <em>${escapeHtml(r.reason || 'رغبة الطفل')}</em></div>
                    </div>
                    <div class="action-btns">
                        <button class="approve-btn" onclick="approvePasswordRequest('${escapeJsStr(r.id)}', '${escapeJsStr(r.childId)}', '${escapeJsStr(r.requestedPin || '')}', '${escapeJsStr(r.childName || '')}', this)">اعتماد وتغيير الكود ✅</button>
                        <button class="reject-btn" onclick="rejectPasswordRequest('${escapeJsStr(r.id)}', '${escapeJsStr(r.childId)}', this)">رفض ❌</button>
                    </div>
                </div>
            `).join('');
        } catch {
            listEl.innerHTML = emptyStateHtml("تعذر تحميل طلبات تغيير الكود 🔄");
        }
    }
}

window.approveDeviceRequest = async (reqId, childId, childName, btn) => {
    if (btn && btn.disabled) return;
    if (!(await shineConfirm(`فك قفل الجهاز القديم للبطل (${childName}) ليتمكن من الدخول من جهازه الجديد؟ 🔓`))) return;
    setButtonLoading(btn, true, "جاري فك القفل...");
    try {
        await updateDoc(doc(db, "Children", childId), {
            deviceId: '',
            deviceLabel: '',
            deviceUnlockedAt: new Date()
        });
        await updateDoc(doc(db, "DeviceRequests", reqId), {
            status: 'approved',
            resolvedAt: new Date()
        });
        await createNotification(childId, "تمت الموافقة على طلب فتح حسابك على الجهاز الجديد! تقدر تسجل دخول دلوقتي 🔓📱");
        await logToArchive("فك قفل جهاز", `تم قبول طلب تغيير جهاز الطفل ${childName}`, "All");
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        alert("تم فك ارتباط الجهاز القديم! بمجرد دخول الطفل من جهازه الجديد سيُربط تلقائياً.");
        loadSecurityRequests('devices');
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + e.message);
    } finally {
        setButtonLoading(btn, false);
    }
};

window.rejectDeviceRequest = async (reqId, btn) => {
    if (btn && btn.disabled) return;
    if (!(await shineConfirm("تأكيد رفض طلب تغيير الجهاز؟"))) return;
    setButtonLoading(btn, true, "جاري الرفض...");
    try {
        await updateDoc(doc(db, "DeviceRequests", reqId), {
            status: 'rejected',
            resolvedAt: new Date()
        });
        triggerHaptic('warning');
        loadSecurityRequests('devices');
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + e.message);
    } finally {
        setButtonLoading(btn, false);
    }
};

window.approvePasswordRequest = async (reqId, childId, newPin, childName, btn) => {
    if (btn && btn.disabled) return;
    const cleanNewPin = String(newPin || '').trim();
    if (!cleanNewPin) return alert("الكود المطلوب غير صالح.");
    if (!(await shineConfirm(`اعتماد تغيير كلمة مرور (${childName}) إلى (${cleanNewPin})؟ 🔑`))) return;
    setButtonLoading(btn, true, "جاري التحديث...");
    try {
        let dupSnap = await getDocs(query(collection(db, "Children"), where("pin", "==", cleanNewPin)));
        if (dupSnap.empty && /^\d+$/.test(cleanNewPin)) {
            dupSnap = await getDocs(query(collection(db, "Children"), where("pin", "==", Number(cleanNewPin))));
        }
        const conflict = dupSnap.docs.find(d => d.id !== childId);
        if (conflict) {
            triggerHaptic('error');
            return alert("الكود المطلوب مستخدم بالفعل لطفل آخر! اطلب من الطفل اختيار كود مختلف أو عدله من ملف الطفل.");
        }
        await updateDoc(doc(db, "Children", childId), {
            pin: cleanNewPin,
            pinUpdatedAt: new Date()
        });
        await updateDoc(doc(db, "PasswordRequests", reqId), {
            status: 'approved',
            resolvedAt: new Date()
        });
        await createNotification(childId, `تمت الموافقة على تغيير كلمة المرور الخاصة بك! الكود الجديد: ${cleanNewPin} 🔑✅`);
        await logToArchive("تغيير كلمة مرور", `تم اعتماد تغيير كود الدخول للطفل ${childName}`, "All");
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        alert("تم تحديث كلمة مرور الطفل بنجاح! ✅");
        loadSecurityRequests('passwords');
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + e.message);
    } finally {
        setButtonLoading(btn, false);
    }
};

window.rejectPasswordRequest = async (reqId, childId, btn) => {
    if (btn && btn.disabled) return;
    if (!(await shineConfirm("تأكيد رفض طلب تغيير كلمة المرور؟"))) return;
    setButtonLoading(btn, true, "جاري الرفض...");
    try {
        await updateDoc(doc(db, "PasswordRequests", reqId), {
            status: 'rejected',
            resolvedAt: new Date()
        });
        if (childId) {
            await createNotification(childId, "لم تتم الموافقة على طلب تغيير كلمة المرور الحالي، يمكنك تجربة كود آخر أو التواصل مع القائد الأعلى.").catch(() => {});
        }
        triggerHaptic('warning');
        loadSecurityRequests('passwords');
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + e.message);
    } finally {
        setButtonLoading(btn, false);
    }
};

async function updateSuperPendingBadge() {
    try {
        const snap = await getDocs(query(collection(db, "Submissions"), where("status", "==", "pending")));
        const count = snap.size;
        const superHubBadge = document.getElementById('super-pending-hub-badge');
        if (superHubBadge) {
            superHubBadge.innerText = count;
            superHubBadge.style.display = count > 0 ? 'inline-block' : 'none';
        }
    } catch {}
}

function requireNewSuperPin() {
    if (superAdminPin !== "1111") return;
    const overlay = document.createElement('div');
    overlay.id = 'force-super-pin';
    overlay.style.cssText = 'position:fixed; inset:0; z-index:2147483600; background:rgba(0,0,0,0.9); display:flex; align-items:center; justify-content:center; padding:20px;';
    overlay.innerHTML = '<div style="background:#243b40; color:#fff; padding:20px; border-radius:14px; width:100%; max-width:360px; text-align:center;">' +
        '<h3 style="margin:0 0 10px;">غيّر كود المشرف</h3>' +
        '<p style="font-size:13px; margin:0 0 12px;">الكود الحالي 1111 ومينفعش يفضل كده.</p>' +
        '<input id="force-super-pin-input" type="tel" inputmode="numeric" placeholder="كود جديد 6 أرقام أو أكتر" style="width:100%; padding:10px; border-radius:8px; border:1px solid #4a6b72; background:#1b2c30; color:#fff; text-align:center; font-size:16px; margin-bottom:10px; box-sizing:border-box;">' +
        '<button id="force-super-pin-save" style="width:100%; padding:12px; border-radius:8px; border:none; background:#2a9d8f; color:#fff; font-weight:bold; font-size:15px;">حفظ</button></div>';
    document.body.appendChild(overlay);
    document.getElementById('force-super-pin-save').addEventListener('click', async () => {
        const val = (document.getElementById('force-super-pin-input').value || '').trim();
        if (!/^\d{6,}$/.test(val) || val === '1111' || val === '104026') {
            return alert('الكود لازم 6 أرقام أو أكتر، وميكونش 1111 أو 104026.');
        }
        try {
            await setDoc(doc(db, "Settings", "Config"), { superAdminPin: val }, { merge: true });
            superAdminPin = val;
            overlay.remove();
        } catch (e) {
            alert('تعذر الحفظ، تأكد من النت وحاول تاني.');
        }
    });
}

function loginSuperAdmin() {
    saveSession('super', {});
    showSection('super');
    showSuperHub();
    runCleanup();
    updateSuperPendingBadge();
    updateSuperSecurityRequestsBadge();
    const newSuperPinInput = document.getElementById('new-super-pin');
    if (newSuperPinInput) newSuperPinInput.value = "";
    requireNewSuperPin();
}

async function loadSuperPendingTasks() {
    superPendingList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(query(collection(db, "Submissions"), where("status", "==", "pending"), limit(200)));
        superPendingList.innerHTML = ""; let count = 0;
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            count++;
            const dateStr = data.timestamp ? getDateStr(data.timestamp) : 'غير محدد';
            const card = document.createElement('div'); card.className = 'leader-card';
            const xpVal = Number.isFinite(Number(data.xpReward)) ? Number(data.xpReward) : 10;
            const coinsVal = Number.isFinite(Number(data.coinsReward)) ? Number(data.coinsReward) : 10;
            card.innerHTML = `
                <h3>${escapeHtml(data.childName)} - ${escapeHtml(data.taskName)}</h3>
                <p style="font-size:12px; color:var(--text-soft); margin:0 0 5px 0;">وقت الرفع: ${dateStr}</p>
                <img src="${escapeHtml(cloudinaryThumb(data.photoURL, 600))}" data-full="${escapeHtml(data.photoURL)}" alt="إثبات المهمة" loading="lazy" decoding="async" onclick="openProofImageLightbox(this.dataset.full || this.src)" style="cursor:zoom-in;">
                <div class="action-btns">
                    <button class="approve-btn" onclick="approveTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', ${xpVal}, ${coinsVal}, '${escapeJsStr(data.taskName)}', this)">موافقة ✅</button>
                    <button class="reject-btn" onclick="rejectTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', '${escapeJsStr(data.taskName)}', this)">رفض ❌</button>
                </div>`;
            superPendingList.appendChild(card);
        });
        if (count === 0) superPendingList.innerHTML = emptyStateHtml("عاش! مفيش مهام مستنية المراجعة دلوقتي ✅");
        const superHubBadge = document.getElementById('super-pending-hub-badge');
        if (superHubBadge) {
            superHubBadge.innerText = count;
            superHubBadge.style.display = count > 0 ? 'inline-block' : 'none';
        }
    } catch (e) {
        superPendingList.innerHTML = emptyStateHtml("تعذر تحميل المهام المعلقة حالياً 🔄");
    }
}

let cachedChildrenForPicker = [];
let cachedTeamsForPicker = [];

async function loadSuperChildrenList() {
    superChildrenList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "Children"));
        superChildrenList.innerHTML = querySnapshot.empty ? emptyStateHtml("مفيش أطفال مسجلين لسه 👧👦") : "";
        cachedChildrenForPicker = [];
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.name) cachedChildrenForPicker.push({ name: data.name, team: data.team || 'بدون فريق' });
            const card = document.createElement('div'); card.className = 'child-manage-card';
            card.style.cursor = "pointer"; card.onclick = () => openChildProfile(docSnap.id, 'super');
            card.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <h4 style="margin:0;">${escapeHtml(data.name)} <small style="color:var(--text-soft);">(${escapeHtml(data.team || 'بدون فريق')})</small></h4>
                    <span style="font-size:12px; color:var(--xmas-danger); font-weight:bold;">عرض الملف ⬅️</span>
                </div>
                <div style="font-size:12px; color:var(--text-muted); margin-top:5px;">نجوم: ${Number(data.xp)||0} | شوكولاتة: ${Number(data.coins)||0}</div>
            `;
            superChildrenList.appendChild(card);
        });
    } catch (e) {
        superChildrenList.innerHTML = emptyStateHtml("تعذر تحميل قائمة الأطفال حالياً 🔄");
    }
}

async function loadSuperPurchases() {
    superPurchasesList.innerHTML = SPINNER_HTML;
    try {
        const [pSnap, tpSnap] = await Promise.all([
            getDocs(query(collection(db, "Purchases"), orderBy("timestamp", "desc"), limit(150))),
            getDocs(query(collection(db, "TeamPurchases"), orderBy("timestamp", "desc"), limit(150)))
        ]);
        let purchases = []; pSnap.forEach(d => purchases.push({ id: d.id, type: 'personal', ...d.data() }));
        let teamPurchases = []; tpSnap.forEach(d => teamPurchases.push({ id: d.id, type: 'team', ...d.data() }));
        teamPurchases = teamPurchases.filter(t => t.status === "approved");

        let all = [...purchases, ...teamPurchases];
        all.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));

        superPurchasesList.innerHTML = all.length === 0 ? emptyStateHtml("مفيش مشتريات محتاجة تسليم دلوقتي 🎁") : "";
        all.forEach(item => {
            let title = item.type === 'personal'
                ? `${escapeHtml(item.childName)} اشترى: ${escapeHtml(item.itemName)}`
                : `فريق ${escapeHtml(item.teamName)} اشترى: ${escapeHtml(item.itemName)}`;
            let statusColor = item.delivered ? 'var(--xmas-success)' : 'var(--xmas-danger)';
            let statusText = item.delivered ? 'تم التسليم' : 'لم يتم التسليم';
            let btnText = item.delivered ? 'إلغاء التسليم' : 'تأكيد التسليم';

            superPurchasesList.innerHTML += `
                <div class="mini-task" style="flex-direction: column; align-items: flex-start;">
                    <strong>${title}</strong>
                    <small>${getDateStr(item.timestamp)}</small>
                    <div style="display:flex; justify-content:space-between; width:100%; margin-top:5px; align-items:center;">
                        <span style="color:${statusColor}; font-weight:bold;">${statusText}</span>
                        <button onclick="toggleDelivery('${escapeJsStr(item.id)}', '${item.type}', ${Boolean(item.delivered)}, this)" style="background:#0984e3; color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;">${btnText}</button>
                    </div>
                </div>`;
        });
    } catch (e) {
        superPurchasesList.innerHTML = emptyStateHtml("تعذر تحميل المشتريات حالياً 🔄");
    }
}

async function loadSuperArchive() {
    superArchiveList.innerHTML = SPINNER_HTML;
    try {
        const snap = await getDocs(query(collection(db, "Archives"), orderBy("timestamp", "desc"), limit(200)));
        let arch = [];
        snap.forEach(d => arch.push({ id: d.id, ...d.data() }));
        arch.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));

        superArchiveList.innerHTML = arch.length === 0 ? emptyStateHtml("الأرشيف فاضي حالياً 🗂️") : "";
        arch.forEach(a => {
            superArchiveList.innerHTML += `
                <div class="mini-task" style="flex-direction: column; align-items: flex-start;">
                    <strong>${escapeHtml(a.action)} - فريق: ${escapeHtml(a.teamName)}</strong>
                    <small>${escapeHtml(a.details)}</small>
                    <div style="display:flex; justify-content:space-between; width:100%; margin-top:5px;">
                        <small style="color:var(--text-soft);">${getDateStr(a.timestamp)}</small>
                        <button onclick="deleteArchiveItem('${escapeJsStr(a.id)}')" style="background:#ff4757; color:white; border:none; padding:2px 8px; border-radius:5px; font-size:12px; cursor:pointer;">مسح ❌</button>
                    </div>
                </div>`;
        });
    } catch (e) {
        superArchiveList.innerHTML = emptyStateHtml("تعذر تحميل الأرشيف حالياً 🔄");
    }
}

window.deleteArchiveItem = async (id) => {
    if (!(await shineConfirm("مسح السجل ده من الأرشيف؟"))) return;
    try {
        await deleteDoc(doc(db, "Archives", id));
        loadSuperArchive(); loadLeaderArchive();
    } catch (e) { alert("خطأ أثناء المسح: " + e.message); }
};

async function loadImagesToDelete() {
    superDeleteImagesList.innerHTML = SPINNER_HTML;
    try {
        const snap = await getDocs(collection(db, "Images_To_Delete"));
        let imgs = []; snap.forEach(d => imgs.push({ id: d.id, ...d.data() }));
        imgs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));

        superDeleteImagesList.innerHTML = imgs.length === 0 ? emptyStateHtml("مفيش صور محتاجة مسح دلوقتي ✨") : "";
        imgs.forEach(img => {
            superDeleteImagesList.innerHTML += `
                <div class="mini-task" style="flex-direction: column; align-items: flex-start;">
                    <img src="${escapeHtml(img.url)}" alt="صورة مهمة قديمة" loading="lazy" decoding="async" style="width:100px; height:100px; border-radius:5px; object-fit:cover; margin-bottom:5px;">
                    <small style="color:var(--xmas-sky);"><a href="https://console.cloudinary.com/console/media_library" target="_blank" rel="noopener noreferrer" style="color:var(--xmas-sky); text-decoration:underline;">افتح لوحة Cloudinary لمسح الصورة</a></small>
                    <button onclick="deleteImageRecord('${escapeJsStr(img.id)}')" style="background:#2ed573; color:white; border:none; padding:5px 10px; border-radius:5px; margin-top:5px; cursor:pointer; width:100%;">تم المسح من Cloudinary ✅</button>
                </div>`;
        });
    } catch (e) {
        superDeleteImagesList.innerHTML = emptyStateHtml("تعذر تحميل الصور حالياً 🔄");
    }
}

window.deleteImageRecord = async (id) => {
    if (!(await shineConfirm("متأكد إنك مسحت الصورة من Cloudinary؟ هتختفي من القائمة هنا."))) return;
    try {
        await deleteDoc(doc(db, "Images_To_Delete", id));
        loadImagesToDelete();
    } catch (e) { alert("خطأ أثناء المسح: " + e.message); }
};


// --- 8. ملف الطفل (بالتعديل والحذف) ---
let currentViewingChildMode = 'leader';

window.openChildProfile = async (childId, mode = currentViewingChildMode) => {
    currentViewingChildId = childId;
    currentViewingChildMode = mode || 'leader';
    if (childProfileModal && childProfileModal.style.display !== 'flex') {
        showShineModal(childProfileModal);
    }
    profileContent.innerHTML = SPINNER_HTML;
    deleteChildBtn.style.display = currentViewingChildMode === 'super' ? 'block' : 'none';

    try {
        const childDoc = await getDoc(doc(db, "Children", childId));
        if (!childDoc.exists()) {
            profileContent.innerHTML = emptyStateHtml("لم يتم العثور على بيانات الطفل.");
            return;
        }
        const child = childDoc.data();

        const subSnap = await getDocs(query(collection(db, "Submissions"), where("childId", "==", childId)));
        let tasksHtml = "";
        if (subSnap.empty) { tasksHtml = "<p>لا يوجد سجل مهام.</p>"; }
        else {
            let subs = []; subSnap.forEach(d => subs.push(d.data()));
            subs.sort((a,b) => toMillis(b.timestamp) - toMillis(a.timestamp));
            subs.forEach(s => {
                let status = s.status === 'approved' ? "✅ مقبولة" : (s.status === 'rejected' ? "❌ مرفوضة" : "⏳ معلقة");
                tasksHtml += `<div style="font-size:12px; border-bottom:1px solid var(--border-subtle); padding:5px 0;">${escapeHtml(s.taskName)} - ${status} <small style="color:var(--text-soft);">(${getDateStr(s.timestamp)})</small></div>`;
            });
        }

        const isSuperView = currentViewingChildMode === 'super';
        const superSecurityBoxHtml = isSuperView ? `
            <div style="background:rgba(255,183,3,0.12); border:1px solid rgba(255,183,3,0.45); border-radius:10px; padding:10px; margin:8px 0;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                    <span style="font-size:13px;">🔑 <b>كود الدخول الحالي:</b> <strong id="profile-current-pin-text" style="font-family:'Montserrat',sans-serif; color:var(--xmas-gold-text); font-size:15px;">${escapeHtml(child.pin || 'غير مسجل')}</strong></span>
                    <button type="button" onclick="copyChildPinQuick('${escapeJsStr(child.pin || '')}', this)" style="background:var(--btn-secondary-bg); border:1px solid var(--border-input); color:var(--btn-secondary-text); font-size:11px; padding:4px 9px; border-radius:6px; cursor:pointer; width:auto; margin:0;">📋 نسخ</button>
                </div>
                <div style="display:flex; gap:6px; align-items:center; margin-bottom:8px;">
                    <input type="text" id="quick-edit-child-pin" value="${escapeHtml(child.pin || '')}" maxlength="12" placeholder="تعديل كلمة المرور مباشرة" style="flex:1; margin:0; padding:7px 9px; border-radius:7px; border:1px solid var(--border-input); background:var(--surface-input); color:var(--text-main); font-size:12.5px;">
                    <button type="button" onclick="quickSaveChildPin('${escapeJsStr(childId)}', this)" style="width:auto; margin:0; background:var(--xmas-green); color:#fff; border:none; padding:7px 11px; border-radius:7px; font-size:12px; font-weight:bold; cursor:pointer;">حفظ الكود 💾</button>
                </div>
                <div style="font-size:12px; color:var(--text-muted); border-top:1px solid var(--border-subtle); padding-top:6px; display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span>📱 <b>حالة الجهاز:</b> ${child.deviceId ? `<span style="color:var(--xmas-sky);">مربوط (${escapeHtml(child.deviceLabel || 'جهاز مسجل')}) 🔒</span>` : '<span style="color:var(--text-soft);">غير مربوط بعد</span>'}</span>
                    ${child.deviceId ? `<button type="button" onclick="unlockChildDeviceDirectly('${escapeJsStr(childId)}', '${escapeJsStr(child.name || '')}', this)" style="width:auto; margin:0; background:var(--xmas-red); color:#fff; border:none; padding:4px 9px; border-radius:6px; font-size:11px; font-weight:bold; cursor:pointer;">فك قفل الجهاز 🔓</button>` : ''}
                </div>
            </div>` : '';

        profileContent.innerHTML = `
            <div style="text-align:right;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                    <h3 style="color:var(--xmas-sky); margin:0;">${escapeHtml(child.name)}</h3>
                    <button onclick="toggleChildEditForm(true)" style="background:#f39c12; color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer; font-size:12px;">تعديل البيانات ✏️</button>
                </div>

                <div id="child-info-view">
                    <p style="font-size:13px; margin:2px 0;"><b>الفريق:</b> ${escapeHtml(child.team || 'بدون')}</p>
                    <p style="font-size:13px; margin:2px 0;"><b>رقم التليفون:</b> ${escapeHtml(child.phone || 'غير مسجل')}</p>
                    <p style="font-size:13px; margin:2px 0;"><b>العنوان:</b> ${escapeHtml(child.address || 'غير مسجل')}</p>
                    <p style="font-size:13px; margin:2px 0;"><b>تاريخ الميلاد:</b> ${escapeHtml(child.dob || 'غير مسجل')}</p>
                    <p style="font-size:13px; margin:4px 0 0 0;"><b>آخر دخول لـ SHINE:</b> ${child.lastLogin ? `${getDateStr(child.lastLogin)} <small style="color:var(--xmas-gold-text);">(${getRelativeTimeStr(child.lastLogin)})</small>` : '<span style="color:var(--text-soft);">لم يسجل دخول بعد</span>'}</p>
                    ${superSecurityBoxHtml}
                </div>

                <div id="child-edit-form" style="display:none; background:var(--surface-subtle); padding:10px; border-radius:5px; margin-bottom:10px; border:1px solid var(--border-subtle);">
                    <input type="text" id="edit-child-name" value="${escapeHtml(child.name)}" placeholder="الاسم" style="width:100%; margin-bottom:5px; padding:8px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-pin" value="${escapeHtml(child.pin)}" placeholder="الكود السري" style="width:100%; margin-bottom:5px; padding:8px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-team" value="${escapeHtml(child.team)}" placeholder="الفريق" style="width:100%; margin-bottom:5px; padding:8px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-phone" value="${escapeHtml(child.phone || '')}" placeholder="التليفون" style="width:100%; margin-bottom:5px; padding:8px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-address" value="${escapeHtml(child.address || '')}" placeholder="العنوان" style="width:100%; margin-bottom:5px; padding:8px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-dob" value="${escapeHtml(child.dob || '')}" placeholder="تاريخ الميلاد" style="width:100%; margin-bottom:5px; padding:8px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                    <div style="display:flex; gap:5px;">
                        <button onclick="saveChildData('${escapeJsStr(childId)}', this)" style="flex:1; background:#2ed573; color:white; border:none; padding:8px; border-radius:5px;">حفظ</button>
                        <button onclick="toggleChildEditForm(false)" style="flex:1; background:#ff4757; color:white; border:none; padding:8px; border-radius:5px;">إلغاء</button>
                    </div>
                </div>

                <hr style="border:0; border-top:1px solid var(--border-subtle); margin:10px 0;">
                <p style="font-size:14px; margin:2px 0;"><b>نجوم:</b> ${Number(child.xp)||0} | <b>شوكولاتة:</b> ${Number(child.coins)||0} | <b>المستوى:</b> ${calculateLevelForChild(child.xp||0, child.team, child.pin, child.name).level}</p>

                <hr style="border:0; border-top:1px solid var(--border-subtle); margin:10px 0;">
                <h4 style="margin-bottom:5px;">سجل المهام:</h4>
                <div style="max-height:100px; overflow-y:auto; background:var(--surface-subtle); padding:10px; border-radius:8px; border:1px solid var(--border-subtle);">${tasksHtml}</div>

                <hr style="border:0; border-top:1px solid var(--border-subtle); margin:10px 0;">
                <h4 style="margin-bottom:6px; color:var(--xmas-gold-text);">🎁 إرسال ظرف أو هدية للطفل:</h4>
                <div style="display:flex; gap:4px; margin-bottom:8px;">
                    <button type="button" class="env-mode-btn active" onclick="switchEnvSendMode('add', this)" style="flex:1; padding:6px; font-size:11px; font-weight:bold; border:none; border-radius:6px; background:var(--xmas-green); color:#fff; cursor:pointer;">➕ زيادة نقاط</button>
                    <button type="button" class="env-mode-btn" onclick="switchEnvSendMode('sub', this)" style="flex:1; padding:6px; font-size:11px; font-weight:bold; border:none; border-radius:6px; background:var(--btn-secondary-bg); color:var(--btn-secondary-text); cursor:pointer;">➖ خصم نقاط</button>
                    <button type="button" class="env-mode-btn" onclick="switchEnvSendMode('item', this)" style="flex:1; padding:6px; font-size:11px; font-weight:bold; border:none; border-radius:6px; background:var(--btn-secondary-bg); color:var(--btn-secondary-text); cursor:pointer;">🎁 هدية متجر</button>
                </div>

                <div id="env-send-mode-points" style="display:block;">
                    <select id="env-point-type" style="width:100%; padding:8px; margin-bottom:5px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px;">
                        <option value="xp">نجوم (XP)</option><option value="coins">شوكولاتة (Coins)</option>
                    </select>
                    <input type="number" id="env-point-amount" placeholder="العدد (مثال: 10)" style="width:100%; padding:8px; margin-bottom:5px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                </div>
                <div id="env-send-mode-item" style="display:none;">
                    <select id="env-store-item-select" style="width:100%; padding:8px; margin-bottom:5px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px;">
                        <!-- Options will be populated or loaded dynamically -->
                    </select>
                </div>

                <input type="text" id="env-message" placeholder="رسالة للطفل مع الظرف (السبب)" style="width:100%; padding:8px; margin-bottom:5px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                <button onclick="sendEnhancedEnvelope('${escapeJsStr(childId)}', this)" style="background:var(--xmas-red); color:white; border:none; padding:10px; border-radius:8px; width:100%; font-weight:bold; cursor:pointer;">إرسال الظرف الاحتفالي ✉️🎁</button>
            </div>
        `;
        // Populate store items select
        setTimeout(async () => {
            const sel = document.getElementById('env-store-item-select');
            if (sel) {
                try {
                    const stSnap = await getDocs(collection(db, "StoreItems"));
                    sel.innerHTML = stSnap.empty ? '<option value="">لا توجد هدايا في المتجر</option>' : '';
                    stSnap.forEach(d => {
                        const dat = d.data();
                        sel.innerHTML += `<option value="${escapeHtml(dat.name)}">${escapeHtml(dat.name)} (${Number(dat.price)||0} شوكولاتة)</option>`;
                    });
                } catch {
                    sel.innerHTML = '<option value="">خطأ في تحميل المتجر</option>';
                }
            }
        }, 100);
        resetModalScroll(childProfileModal);
    } catch(e) { profileContent.innerHTML = emptyStateHtml("حدث خطأ في تحميل بيانات الطفل."); }
};

window.toggleChildEditForm = (show) => {
    document.getElementById('child-info-view').style.display = show ? 'none' : 'block';
    document.getElementById('child-edit-form').style.display = show ? 'block' : 'none';
};

window.copyChildPinQuick = async (pin, btn) => {
    if (!pin) return;
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(pin);
        }
        if (btn) {
            const orig = btn.innerText;
            btn.innerText = 'تم النسخ ✅';
            setTimeout(() => { btn.innerText = orig; }, 1600);
        }
        triggerHaptic('tap');
    } catch {
        alert("الكود السري للطفل: " + pin);
    }
};

window.quickSaveChildPin = async (childId, btn) => {
    if (btn && btn.disabled) return;
    const newPin = (document.getElementById('quick-edit-child-pin')?.value || '').trim();
    if (!newPin || newPin.length < 4) {
        triggerHaptic('error');
        return alert("اكتب كود سري لا يقل عن 4 حروف أو أرقام.");
    }
    setButtonLoading(btn, true, "حفظ...");
    try {
        let dupSnap = await getDocs(query(collection(db, "Children"), where("pin", "==", newPin)));
        if (dupSnap.empty && /^\d+$/.test(newPin)) {
            dupSnap = await getDocs(query(collection(db, "Children"), where("pin", "==", Number(newPin))));
        }
        const duplicate = dupSnap.docs.find(d => d.id !== childId);
        if (duplicate) {
            triggerHaptic('error');
            return alert("الكود ده مستخدم لطفل تاني بالفعل! اختر كوداً مختلفاً.");
        }
        await updateDoc(doc(db, "Children", childId), { pin: newPin, pinUpdatedAt: new Date() });
        triggerHaptic('coin');
        alert("تم تحديث كلمة مرور الطفل بنجاح! 🔑✅");
        openChildProfile(childId, currentViewingChildMode);
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + e.message);
    } finally {
        setButtonLoading(btn, false);
    }
};

window.unlockChildDeviceDirectly = async (childId, childName, btn) => {
    if (btn && btn.disabled) return;
    if (!(await shineConfirm(`هل تريد فك ربط الجهاز المسجل للطفل (${childName}) ليتمكن من الدخول من جهاز جديد؟ 🔓`))) return;
    setButtonLoading(btn, true, "فك القفل...");
    try {
        await updateDoc(doc(db, "Children", childId), {
            deviceId: '',
            deviceLabel: '',
            deviceUnlockedAt: new Date()
        });
        triggerHaptic('celebration');
        alert("تم فك قفل الجهاز بنجاح! سيتم ربط الجهاز القادم عند أول تسجيل دخول للطفل.");
        openChildProfile(childId, currentViewingChildMode);
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + e.message);
    } finally {
        setButtonLoading(btn, false);
    }
};

window.saveChildData = async (childId, btn) => {
    if (btn && btn.disabled) return;
    const name = document.getElementById('edit-child-name').value.trim();
    const pin = document.getElementById('edit-child-pin').value.trim();
    const team = document.getElementById('edit-child-team').value.trim();
    const phone = document.getElementById('edit-child-phone').value.trim();
    const address = document.getElementById('edit-child-address').value.trim();
    const dob = document.getElementById('edit-child-dob').value.trim();

    if (!name || !pin) { triggerHaptic('error'); return alert("لازم تكتب الاسم والكود السري!"); }
    setButtonLoading(btn, true, "جاري الحفظ...");
    try {
        let dupSnap = await getDocs(query(collection(db, "Children"), where("pin", "==", pin)));
        if (dupSnap.empty && /^\d+$/.test(pin)) {
            dupSnap = await getDocs(query(collection(db, "Children"), where("pin", "==", Number(pin))));
        }
        const duplicate = dupSnap.docs.find(d => d.id !== childId);
        if (duplicate) {
            triggerHaptic('error');
            return alert("الكود السري ده مستخدم لطفل تاني بالفعل! اختر كوداً مختلفاً.");
        }
        await updateDoc(doc(db, "Children", childId), { name, pin, team, phone, address, dob });
        cachedChildrenForPicker = [];
        cachedLeaderboardData = null;
        triggerHaptic('coin');
        alert("تم حفظ التعديلات!");
        openChildProfile(childId, currentViewingChildMode);
        if (leaderSection && leaderSection.style.display !== 'none') loadChildrenList();
        if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperChildrenList();
    } catch(e) { triggerHaptic('error'); alert("خطأ: " + e.message); }
    finally { setButtonLoading(btn, false); }
};

window.switchEnvSendMode = (mode, btn) => {
    triggerHaptic('tap');
    const parent = btn.parentElement;
    parent.querySelectorAll('.env-mode-btn').forEach(b => {
        b.style.background = 'var(--btn-secondary-bg)';
        b.style.color = 'var(--btn-secondary-text)';
        b.classList.remove('active');
    });
    btn.style.background = mode === 'add' ? 'var(--xmas-green)' : (mode === 'sub' ? 'var(--xmas-red)' : 'var(--xmas-gold)');
    btn.style.color = mode === 'item' ? '#000' : '#fff';
    btn.classList.add('active');

    const pointsDiv = document.getElementById('env-send-mode-points');
    const itemDiv = document.getElementById('env-send-mode-item');
    if (mode === 'item') {
        if (pointsDiv) pointsDiv.style.display = 'none';
        if (itemDiv) itemDiv.style.display = 'block';
    } else {
        if (pointsDiv) pointsDiv.style.display = 'block';
        if (itemDiv) itemDiv.style.display = 'none';
    }
    btn.dataset.envMode = mode;
};

window.sendEnhancedEnvelope = async (childId, btn) => {
    if (btn && btn.disabled) return;
    const parentBox = btn.parentElement;
    const activeBtn = parentBox ? parentBox.querySelector('.env-mode-btn.active') : null;
    const mode = activeBtn ? (activeBtn.dataset.envMode || 'add') : 'add';
    const message = document.getElementById('env-message').value.trim();

    const isSuper = currentViewingChildMode === 'super';
    const senderRole = isSuper ? 'super' : 'leader';
    const senderName = isSuper ? 'القائد الأعلى' : (currentLeaderName || 'القائد');

    setButtonLoading(btn, true, "جاري الإرسال...");
    try {
        const childSnap = await getDoc(doc(db, "Children", childId));
        const childData = childSnap.exists() ? childSnap.data() : {};

        if (mode === 'item') {
            const selectEl = document.getElementById('env-store-item-select');
            const itemName = selectEl ? selectEl.value : '';
            if (!itemName) { triggerHaptic('error'); setButtonLoading(btn, false); return alert("اختر هدية صالحة من المتجر!"); }

            await addDoc(collection(db, "Envelopes"), {
                target: 'child',
                childId: childId,
                childName: childData.name || '',
                teamName: childData.team || '',
                senderRole,
                senderName,
                type: 'item',
                amount: 1,
                itemName: itemName,
                message: message || `هدية خاصة لك من ${senderName} 🎄🎁`,
                read: false,
                claimed: false,
                timestamp: new Date()
            });
            await logToArchive("إرسال ظرف", `تم إرسال هدية (${itemName}) بواسطة ${senderName} للطفل ${childData.name || ''}`, childData.team || "All");
            triggerHaptic('celebration');
            ShineAudio.playTaskSuccess(true);
            triggerConfetti();
            alert("تم إرسال هدية المتجر للطفل في الظرف بنجاح! 🎁 سيفتحها عند الدخول.");
        } else {
            const pointType = document.getElementById('env-point-type').value;
            const rawAmount = parseInt(document.getElementById('env-point-amount').value, 10);
            if (isNaN(rawAmount) || rawAmount <= 0) { triggerHaptic('error'); setButtonLoading(btn, false); return alert("اكتب عدد صحيح أكبر من صفر!"); }

            const finalAmount = mode === 'sub' ? -rawAmount : rawAmount;
            await addDoc(collection(db, "Envelopes"), {
                target: 'child',
                childId: childId,
                childName: childData.name || '',
                teamName: childData.team || '',
                senderRole,
                senderName,
                type: pointType,
                amount: finalAmount,
                message: message || (finalAmount > 0 ? `مفاجأة احتفالية من ${senderName} 🎄🎁` : `ملاحظة خصم من ${senderName}`),
                read: false,
                claimed: false,
                timestamp: new Date()
            });
            await logToArchive("إرسال ظرف", `تم إرسال ظرف (${finalAmount > 0 ? '+' : ''}${finalAmount} ${pointType}) بواسطة ${senderName} للطفل ${childData.name || ''}`, childData.team || "All");
            triggerHaptic(finalAmount > 0 ? 'celebration' : 'warning');
            ShineAudio.playTaskSuccess(true);
            alert("تم إرسال الظرف الاحتفالي للطفل بنجاح! ✉️ سيطبق عند فتحه للظرف.");
        }
        openChildProfile(childId, currentViewingChildMode);
    } catch(e) { triggerHaptic('error'); alert("خطأ: " + e.message); }
    finally { setButtonLoading(btn, false); }
};
closeChildProfileBtn.addEventListener('click', () => closeShineModal(childProfileModal));

deleteChildBtn.addEventListener('click', async () => {
    if (deleteChildBtn.disabled) return;
    if (!(await shineConfirm("هل أنت متأكد من مسح هذا الطفل نهائياً؟ لا يمكن التراجع!"))) return;
    setButtonLoading(deleteChildBtn, true, "جاري المسح...");
    try {
        await deleteDoc(doc(db, "Children", currentViewingChildId));
        cachedChildrenForPicker = [];
        cachedLeaderboardData = null;
        triggerHaptic('warning');
        alert("تم مسح الطفل بنجاح.");
        closeShineModal(childProfileModal);
        if (leaderSection && leaderSection.style.display !== 'none') loadChildrenList();
        if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperChildrenList();
    } catch(e) { triggerHaptic('error'); alert("خطأ: " + e.message); }
    finally { setButtonLoading(deleteChildBtn, false); }
});


// --- 9. إدارة المهام، الفرق، إلخ (للقائد الأعلى) ---
window.toggleTaskTargetInputs = () => {
    const t = document.getElementById('new-task-target-type').value;
    const teamWrap = document.getElementById('task-target-team-wrapper');
    const childrenWrap = document.getElementById('task-target-children-wrapper');
    if (teamWrap) teamWrap.style.display = t === 'team' ? 'flex' : 'none';
    if (childrenWrap) childrenWrap.style.display = t === 'children' ? 'flex' : 'none';
};

window.toggleLevelTargetInputs = () => {
    const t = document.getElementById('level-target-type').value;
    const wrap = document.getElementById('level-target-wrapper');
    const valInput = document.getElementById('level-target-val');
    if (wrap) wrap.style.display = t === 'all' ? 'none' : 'flex';
    if (valInput) {
        valInput.value = '';
        valInput.placeholder = t === 'team' ? 'اضغط لاختيار الفرقة 🏰' : 'اضغط لاختيار الطفل 👤';
    }
};

// --- مودال الاختيار (أطفال / فرق) ---
const pickerModal = document.getElementById('picker-modal');
const pickerModalTitle = document.getElementById('picker-modal-title');
const pickerSearchInput = document.getElementById('picker-search-input');
const pickerQuickActions = document.getElementById('picker-quick-actions');
const pickerSelectAllBtn = document.getElementById('picker-select-all-btn');
const pickerClearAllBtn = document.getElementById('picker-clear-all-btn');
const pickerItemsList = document.getElementById('picker-items-list');
const pickerConfirmBtn = document.getElementById('picker-confirm-btn');
const pickerCancelBtn = document.getElementById('picker-cancel-btn');

let currentPickerMode = '';
let currentPickerMulti = false;
let currentPickerSourceItems = [];
let currentPickerSelected = new Set();

function renderPickerItems() {
    if (!pickerItemsList) return;
    const term = normalizeText(pickerSearchInput ? pickerSearchInput.value : '');
    const filtered = currentPickerSourceItems.filter(item =>
        !term || normalizeText(item.name).includes(term) || normalizeText(item.sub).includes(term)
    );
    if (filtered.length === 0) {
        pickerItemsList.innerHTML = emptyStateHtml("مفيش نتائج مطابقة 🔍");
        return;
    }
    pickerItemsList.innerHTML = '';
    filtered.forEach(item => {
        const isSel = currentPickerSelected.has(item.name);
        const row = document.createElement('div');
        row.className = `picker-row ${isSel ? 'selected' : ''}`;
        row.innerHTML = `
            <div class="picker-row-info">
                <span class="picker-row-name">${escapeHtml(item.name)}</span>
                ${item.sub ? `<span class="picker-row-sub">${escapeHtml(item.sub)}</span>` : ''}
            </div>
            <span class="picker-check">${isSel ? '✅' : (currentPickerMulti ? '⬜' : '⚪')}</span>
        `;
        row.onclick = () => {
            if (currentPickerMulti) {
                if (currentPickerSelected.has(item.name)) currentPickerSelected.delete(item.name);
                else currentPickerSelected.add(item.name);
            } else {
                currentPickerSelected.clear();
                currentPickerSelected.add(item.name);
            }
            renderPickerItems();
        };
        pickerItemsList.appendChild(row);
    });
}

window.openSelectionModal = async (mode) => {
    if (!pickerModal) return;
    currentPickerMode = mode;
    if (pickerSearchInput) pickerSearchInput.value = '';
    showShineModal(pickerModal);
    pickerItemsList.innerHTML = SPINNER_HTML;

    const isTeamPick = mode === 'task-team' || (mode === 'level-target' && document.getElementById('level-target-type').value === 'team');
    currentPickerMulti = mode === 'task-children' || (mode === 'level-target' && document.getElementById('level-target-type').value === 'child');

    if (pickerQuickActions) pickerQuickActions.style.display = currentPickerMulti ? 'flex' : 'none';
    if (pickerModalTitle) {
        if (isTeamPick) pickerModalTitle.innerText = 'اختر الفرقة 🏰';
        else if (currentPickerMulti) pickerModalTitle.innerText = 'اختر الأطفال 👥';
        else pickerModalTitle.innerText = 'اختر الطفل 👤';
    }

    try {
        if (isTeamPick) {
            if (cachedTeamsForPicker.length === 0) {
                const snap = await getDocs(collection(db, "Teams"));
                cachedTeamsForPicker = [];
                snap.forEach(d => {
                    const t = d.data();
                    if (t.name) cachedTeamsForPicker.push({ name: t.name, leaderName: t.leaderName || 'غير محدد' });
                });
            }
            currentPickerSourceItems = cachedTeamsForPicker.map(t => ({ name: t.name, sub: `القائد: ${t.leaderName}` }));
        } else {
            if (cachedChildrenForPicker.length === 0) {
                const snap = await getDocs(collection(db, "Children"));
                cachedChildrenForPicker = [];
                snap.forEach(d => {
                    const c = d.data();
                    if (c.name) cachedChildrenForPicker.push({ name: c.name, team: c.team || 'بدون فريق' });
                });
            }
            currentPickerSourceItems = cachedChildrenForPicker.map(c => ({ name: c.name, sub: `الفريق: ${c.team}` }));
        }

        currentPickerSelected = new Set();
        let existingVal = '';
        if (mode === 'task-team') existingVal = document.getElementById('new-task-target-team').value;
        else if (mode === 'task-children') existingVal = document.getElementById('new-task-target-children').value;
        else if (mode === 'level-target') existingVal = document.getElementById('level-target-val').value;

        existingVal.split(',').map(s => s.trim()).filter(Boolean).forEach(v => currentPickerSelected.add(v));
        renderPickerItems();
    } catch (e) {
        pickerItemsList.innerHTML = emptyStateHtml("تعذر تحميل القائمة حالياً 🔄");
    }
};

if (pickerSearchInput) pickerSearchInput.addEventListener('input', renderPickerItems);
if (pickerSelectAllBtn) {
    pickerSelectAllBtn.addEventListener('click', () => {
        currentPickerSourceItems.forEach(item => currentPickerSelected.add(item.name));
        renderPickerItems();
    });
}
if (pickerClearAllBtn) {
    pickerClearAllBtn.addEventListener('click', () => {
        currentPickerSelected.clear();
        renderPickerItems();
    });
}
if (pickerCancelBtn) {
    pickerCancelBtn.addEventListener('click', () => closeShineModal(pickerModal));
}
if (pickerConfirmBtn) {
    pickerConfirmBtn.addEventListener('click', () => {
        const vals = Array.from(currentPickerSelected);
        if (currentPickerMode === 'task-team') {
            document.getElementById('new-task-target-team').value = vals[0] || '';
        } else if (currentPickerMode === 'task-children') {
            document.getElementById('new-task-target-children').value = vals.join(', ');
        } else if (currentPickerMode === 'level-target') {
            document.getElementById('level-target-val').value = vals.join(', ');
        }
        closeShineModal(pickerModal);
    });
}

async function loadLevelConfigsList() {
    await fetchLevelConfigs();
    const container = document.getElementById('level-configs-list');
    if (!container) return;
    if (cachedLevelConfigs.length === 0) {
        container.innerHTML = `<small style="color:var(--text-soft);">الافتراضي الحالي: 100 نجمة لكل مستوى.</small>`;
        return;
    }
    container.innerHTML = cachedLevelConfigs.map(c => {
        const label = c.targetType === 'all' ? 'الكل (افتراضي عام)' : (c.targetType === 'team' ? `فرقة: ${escapeHtml(c.targetVal)}` : `أطفال: ${escapeHtml(c.targetVal)}`);
        return `<div class="mini-task" style="padding:8px 10px; font-size:12px;">
            <span>${label} ⬅️ <strong>${Number(c.xpStep) || 100} 🌟</strong> لكل مستوى</span>
            <button onclick="deleteLevelConfig('${escapeJsStr(c.id)}')" style="color:var(--xmas-danger); background:none; border:none; width:auto; padding:0 4px; cursor:pointer;">❌</button>
        </div>`;
    }).join('');
}

window.deleteLevelConfig = async (id) => {
    if (!(await shineConfirm("حذف إعداد المستوى ده؟"))) return;
    try {
        await deleteDoc(doc(db, "LevelConfigs", id));
        loadLevelConfigsList();
    } catch (e) { alert("خطأ أثناء الحذف: " + e.message); }
};

window.saveLevelConfig = async () => {
    const btn = document.getElementById('save-level-config-btn');
    setButtonLoading(btn, true, "جاري الحفظ...");
    const targetType = document.getElementById('level-target-type').value;
    const targetVal = document.getElementById('level-target-val').value.trim();
    const xpStep = parseInt(document.getElementById('level-xp-step').value, 10) || 100;

    if (targetType !== 'all' && !targetVal) {
        setButtonLoading(btn, false);
        return alert("اكتب اسم الفرقة أو اسم الطفل!");
    }
    try {
        await addDoc(collection(db, "LevelConfigs"), { targetType, targetVal, xpStep, timestamp: new Date() });
        alert("تم حفظ إعداد المستوى بنجاح! ⭐");
        document.getElementById('level-target-val').value = "";
        await loadLevelConfigsList();
    } catch (e) {
        alert("خطأ أثناء حفظ الإعداد");
    } finally {
        setButtonLoading(btn, false);
    }
};

const addTaskBtn = document.getElementById('add-task-btn');
addTaskBtn.addEventListener('click', async () => {
    if (addTaskBtn.disabled) return;
    const name = document.getElementById('new-task-name').value.trim();
    const parsedXp = parseInt(document.getElementById('new-task-xp').value, 10);
    const parsedCoins = parseInt(document.getElementById('new-task-coins').value, 10);
    const xp = Number.isFinite(parsedXp) ? parsedXp : 10;
    const coins = Number.isFinite(parsedCoins) ? parsedCoins : 10;
    const type = document.getElementById('new-task-type').value;
    const recurring = document.getElementById('new-task-recurring').value;
    const taskDate = document.getElementById('new-task-date').value;
    const dayOfWeek = document.getElementById('new-task-day').value;
    const targetType = document.getElementById('new-task-target-type').value;
    const targetTeam = document.getElementById('new-task-target-team').value.trim();
    const targetChildren = document.getElementById('new-task-target-children').value.split(',').map(s => s.trim()).filter(Boolean);

    if (!name) return alert("اكتب اسم المهمة!");
    setButtonLoading(addTaskBtn, true, "جاري الحفظ...");
    try {
        const taskData = { name, xp, coins, type, recurring, taskDate, dayOfWeek, targetType, targetTeam, targetChildren };
        if (editTaskId) { await updateDoc(doc(db, "Tasks", editTaskId), taskData); alert("تم تعديل المهمة!"); } 
        else { await addDoc(collection(db, "Tasks"), taskData); alert("تمت الإضافة!"); }
        resetTaskForm(); loadAvailableTasks();
    } catch (error) { alert("خطأ: " + (error?.message || "تعذر الحفظ")); }
    finally { setButtonLoading(addTaskBtn, false); }
});

window.editTask = (id, name, xp, coins, type, recurring, taskDate, dayOfWeek, targetType, targetTeam, targetChildren) => {
    editTaskId = id;
    document.getElementById('new-task-name').value = name;
    document.getElementById('new-task-xp').value = xp;
    document.getElementById('new-task-coins').value = coins;
    document.getElementById('new-task-type').value = type || "once";
    document.getElementById('new-task-recurring').value = recurring || "no";
    document.getElementById('new-task-date').value = taskDate || "";
    document.getElementById('new-task-day').value = dayOfWeek || "0";
    document.getElementById('new-task-target-type').value = targetType || "all";
    document.getElementById('new-task-target-team').value = targetTeam || "";
    document.getElementById('new-task-target-children').value = Array.isArray(targetChildren) ? targetChildren.join(', ') : (targetChildren || "");
    toggleTaskFields();
    toggleTaskTargetInputs();
    delete addTaskBtn.dataset.origHtml;
    addTaskBtn.innerText = "حفظ التعديلات ✅";
    document.getElementById('cancel-task-edit').style.display = 'block';
    window.scrollTo(0, 0); 
};

window.resetTaskForm = () => {
    editTaskId = null;
    document.getElementById('new-task-name').value = "";
    document.getElementById('new-task-xp').value = 10;
    document.getElementById('new-task-coins').value = 10;
    document.getElementById('new-task-type').value = "once";
    document.getElementById('new-task-recurring').value = "no";
    document.getElementById('new-task-date').value = "";
    document.getElementById('new-task-day').value = "0";
    document.getElementById('new-task-target-type').value = "all";
    document.getElementById('new-task-target-team').value = "";
    document.getElementById('new-task-target-children').value = "";
    toggleTaskFields();
    toggleTaskTargetInputs();
    delete addTaskBtn.dataset.origHtml;
    addTaskBtn.innerText = "إضافة المهمة";
    document.getElementById('cancel-task-edit').style.display = 'none';
};

window.toggleTaskFields = () => {
    const type = document.getElementById('new-task-type').value;
    document.getElementById('date-field').style.display = type === 'once' ? 'block' : 'none';
    document.getElementById('day-field').style.display = type === 'weekly' ? 'block' : 'none';
    document.getElementById('recurring-field').style.display = type !== 'once' ? 'block' : 'none';
};

async function loadAvailableTasks() {
    availableTasksList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "Tasks"));
        availableTasksList.innerHTML = querySnapshot.empty ? emptyStateHtml("مفيش مهام مضافة لسه 📝") : "";
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            let typeTxt = data.type === 'daily' ? 'يومية' : (data.type === 'weekly' ? 'أسبوعية' : 'لمرة واحدة');
            const div = document.createElement('div'); div.className = "mini-task";
            const childrenStr = Array.isArray(data.targetChildren) ? data.targetChildren.join(', ') : (data.targetChildren || '');
            let targetBadge = data.targetType === 'team' ? `🏰 فرقة: ${data.targetTeam}` : (data.targetType === 'children' ? `👤 ${childrenStr}` : '🌟 للكل');
            const xpNum = Number.isFinite(Number(data.xp)) ? Number(data.xp) : 0;
            const coinsNum = Number.isFinite(Number(data.coins)) ? Number(data.coins) : 0;
            div.innerHTML = `<span style="text-align:right;">${escapeHtml(data.name)} (🌟:${xpNum} | 🍫:${coinsNum}) - ${typeTxt}<br><small style="color:var(--xmas-gold-text);">${escapeHtml(targetBadge)}</small></span>
                             <div>
                                <button onclick="editTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', ${xpNum}, ${coinsNum}, '${escapeJsStr(data.type)}', '${escapeJsStr(data.recurring || 'no')}', '${escapeJsStr(data.taskDate||'')}', '${escapeJsStr(data.dayOfWeek||0)}', '${escapeJsStr(data.targetType||'all')}', '${escapeJsStr(data.targetTeam||'')}', '${escapeJsStr(childrenStr)}')" style="color:var(--xmas-sky); border:none; background:none; cursor:pointer;">✏️</button>
                                <button onclick="deleteTask('${escapeJsStr(docSnap.id)}')" style="color:var(--xmas-danger); border:none; background:none; cursor:pointer;">❌</button>
                             </div>`;
            availableTasksList.appendChild(div);
        });
    } catch (e) {
        availableTasksList.innerHTML = emptyStateHtml("تعذر تحميل المهام حالياً 🔄");
    }
}
window.deleteTask = async (id) => {
    if (!(await shineConfirm("حذف هذه المهمة؟"))) return;
    try { await deleteDoc(doc(db, "Tasks", id)); loadAvailableTasks(); }
    catch (e) { alert("خطأ أثناء الحذف: " + e.message); }
};

const addTeamBtn = document.getElementById('add-team-btn');
addTeamBtn.addEventListener('click', async () => {
    if (addTeamBtn.disabled) return;
    const name = document.getElementById('new-team-name').value.trim();
    const leaderName = document.getElementById('new-team-leader').value.trim();
    if (!name || !leaderName) { triggerHaptic('error'); return alert("اكتب اسم الفرقة واسم القائد!"); }
    setButtonLoading(addTeamBtn, true, "جاري الحفظ...");
    try {
        if (editTeamId) { await updateDoc(doc(db, "Teams", editTeamId), { name, leaderName }); alert("تم تعديل الفرقة!"); }
        else { await addDoc(collection(db, "Teams"), { name, leaderName, totalXP: 0, teamCoins: 0 }); alert("تمت الإضافة!"); }
        cachedTeamsForPicker = [];
        cachedLeaderboardData = null;
        triggerHaptic('coin');
        resetTeamForm(); loadAdminTeams();
    } catch (error) { triggerHaptic('error'); alert("خطأ: " + (error?.message || "تعذر الحفظ")); }
    finally { setButtonLoading(addTeamBtn, false); }
});

window.editTeam = (id, name, leaderName) => {
    editTeamId = id;
    document.getElementById('new-team-name').value = name;
    document.getElementById('new-team-leader').value = leaderName;
    delete addTeamBtn.dataset.origHtml;
    addTeamBtn.innerText = "حفظ التعديلات ✅";
    document.getElementById('cancel-team-edit').style.display = 'block';
    window.scrollTo(0, 0);
};

window.resetTeamForm = () => {
    editTeamId = null;
    document.getElementById('new-team-name').value = "";
    document.getElementById('new-team-leader').value = "";
    delete addTeamBtn.dataset.origHtml;
    addTeamBtn.innerText = "إضافة الفرقة";
    document.getElementById('cancel-team-edit').style.display = 'none';
};

async function loadAdminTeams() {
    adminTeamsList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "Teams"));
        adminTeamsList.innerHTML = querySnapshot.empty ? emptyStateHtml("مفيش فرق مضافة لسه 🏰") : "";
        let options = `<option value="">بدون فريق</option>`;
        cachedTeamsForPicker = [];
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const tName = data.name || '';
            if (tName) {
                options += `<option value="${escapeHtml(tName)}">${escapeHtml(tName)}</option>`;
                cachedTeamsForPicker.push({ name: tName, leaderName: data.leaderName || 'غير محدد' });
            }
            const div = document.createElement('div'); div.className = "mini-task";
            div.innerHTML = `<span>${escapeHtml(data.name)} (القائد: ${escapeHtml(data.leaderName || 'غير محدد')})</span>
                             <div>
                                <button onclick="editTeam('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', '${escapeJsStr(data.leaderName||'')}')" style="color:var(--xmas-sky); border:none; background:none; cursor:pointer;">✏️</button>
                                <button onclick="deleteTeam('${escapeJsStr(docSnap.id)}')" style="color:var(--xmas-danger); border:none; background:none; cursor:pointer;">❌</button>
                             </div>`;
            adminTeamsList.appendChild(div);
        });
        const select = document.getElementById('new-child-team');
        if (select) select.innerHTML = options;
    } catch (e) {
        adminTeamsList.innerHTML = emptyStateHtml("تعذر تحميل الفرق حالياً 🔄");
    }
}
window.deleteTeam = async (id) => {
    if (!(await shineConfirm("حذف الفرقة؟"))) return;
    try {
        await deleteDoc(doc(db, "Teams", id));
        cachedTeamsForPicker = [];
        cachedLeaderboardData = null;
        triggerHaptic('warning');
        loadAdminTeams();
    } catch (e) { triggerHaptic('error'); alert("خطأ أثناء الحذف: " + e.message); }
};

async function loadTeamsDropdown() {
    const select = document.getElementById('new-child-team');
    try {
        if (cachedTeamsForPicker.length > 0) {
            let options = `<option value="">بدون فريق</option>`;
            cachedTeamsForPicker.forEach(t => {
                options += `<option value="${escapeHtml(t.name)}">${escapeHtml(t.name)}</option>`;
            });
            if (select) select.innerHTML = options;
            return;
        }
        const teamSnap = await getDocs(collection(db, "Teams"));
        let options = `<option value="">بدون فريق</option>`;
        cachedTeamsForPicker = [];
        teamSnap.forEach(t => {
            const tData = t.data();
            const tName = tData.name;
            options += `<option value="${escapeHtml(tName)}">${escapeHtml(tName)}</option>`;
            if (tName) cachedTeamsForPicker.push({ name: tName, leaderName: tData.leaderName || 'غير محدد' });
        });
        if (select) select.innerHTML = options;
    } catch {}
}

const addChildBtn = document.getElementById('add-child-btn');
addChildBtn.addEventListener('click', async () => {
    if (addChildBtn.disabled) return;
    const name = document.getElementById('new-child-name').value.trim();
    const pin = document.getElementById('new-child-pin').value.trim();
    const team = document.getElementById('new-child-team').value.trim();
    const dob = document.getElementById('new-child-dob').value.trim();
    const phone = document.getElementById('new-child-phone').value.trim();
    const address = document.getElementById('new-child-address').value.trim();

    if (!name || !pin) { triggerHaptic('error'); return alert("لازم تكتب الاسم والكود!"); }
    setButtonLoading(addChildBtn, true, "جاري الإضافة...");
    try {
        let dupSnap = await getDocs(query(collection(db, "Children"), where("pin", "==", pin)));
        if (dupSnap.empty && /^\d+$/.test(pin)) {
            dupSnap = await getDocs(query(collection(db, "Children"), where("pin", "==", Number(pin))));
        }
        if (!dupSnap.empty) {
            triggerHaptic('error');
            return alert("الكود السري ده مستخدم لطفل تاني بالفعل! اختر كوداً مختلفاً.");
        }
        await addDoc(collection(db, "Children"), { name, pin, team, dob, phone, address, xp: 0, coins: 0 });
        cachedChildrenForPicker = [];
        cachedLeaderboardData = null;
        triggerHaptic('celebration');
        alert("تمت إضافة الطفل بنجاح!");
        document.getElementById('new-child-name').value = ""; document.getElementById('new-child-pin').value = "";
        document.getElementById('new-child-dob').value = ""; document.getElementById('new-child-phone').value = "";
        document.getElementById('new-child-address').value = "";
        loadSuperChildrenList();
    } catch(e) { triggerHaptic('error'); alert("خطأ: " + e.message); }
    finally { setButtonLoading(addChildBtn, false); }
});

const addLeaderBtn = document.getElementById('add-leader-btn');
addLeaderBtn.addEventListener('click', async () => {
    if (addLeaderBtn.disabled) return;
    const name = document.getElementById('new-leader-name').value.trim();
    const pin = document.getElementById('new-leader-pin').value.trim();
    const team = document.getElementById('new-leader-team').value.trim();
    if (!name || !pin) return alert("اكتب اسم القائد والكود!");
    setButtonLoading(addLeaderBtn, true, "جاري الحفظ...");
    try {
        if (editLeaderId) { await updateDoc(doc(db, "Leaders", editLeaderId), { name, pin, team }); alert("تم تعديل القائد!"); }
        else { await addDoc(collection(db, "Leaders"), { name, pin, team }); alert("تمت إضافة القائد!"); }
        resetLeaderForm(); loadAdminLeaders();
    } catch(e) { alert("خطأ: " + e.message); }
    finally { setButtonLoading(addLeaderBtn, false); }
});

window.editLeader = (id, name, pin, team) => {
    editLeaderId = id;
    document.getElementById('new-leader-name').value = name;
    document.getElementById('new-leader-pin').value = pin;
    document.getElementById('new-leader-team').value = team;
    delete addLeaderBtn.dataset.origHtml;
    addLeaderBtn.innerText = "حفظ التعديلات ✅";
    document.getElementById('cancel-leader-edit').style.display = 'block';
    window.scrollTo(0, 0);
};

window.resetLeaderForm = () => {
    editLeaderId = null;
    document.getElementById('new-leader-name').value = "";
    document.getElementById('new-leader-pin').value = "";
    document.getElementById('new-leader-team').value = "";
    delete addLeaderBtn.dataset.origHtml;
    addLeaderBtn.innerText = "إضافة القائد";
    document.getElementById('cancel-leader-edit').style.display = 'none';
};

async function loadAdminLeaders() {
    adminLeadersList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "Leaders"));
        adminLeadersList.innerHTML = querySnapshot.empty ? emptyStateHtml("مفيش قادة مسجلين لسه 🛡️") : "";
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const div = document.createElement('div'); div.className = "mini-task";
            div.innerHTML = `<span>${escapeHtml(data.name)} (كود: ${escapeHtml(data.pin)} | فريق: ${escapeHtml(data.team || 'عام')})</span>
                             <div>
                                <button onclick="editLeader('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', '${escapeJsStr(data.pin)}', '${escapeJsStr(data.team||'')}')" style="color:var(--xmas-sky); border:none; background:none; cursor:pointer;">✏️</button>
                                <button onclick="deleteLeader('${escapeJsStr(docSnap.id)}')" style="color:var(--xmas-danger); border:none; background:none; cursor:pointer;">❌</button>
                             </div>`;
            adminLeadersList.appendChild(div);
        });
    } catch (e) {
        adminLeadersList.innerHTML = emptyStateHtml("تعذر تحميل القادة حالياً 🔄");
    }
}
window.deleteLeader = async (id) => {
    if (!(await shineConfirm("حذف القائد؟"))) return;
    try { await deleteDoc(doc(db, "Leaders", id)); loadAdminLeaders(); }
    catch (e) { alert("خطأ أثناء الحذف: " + e.message); }
};

const addStoreItemBtn = document.getElementById('add-store-item-btn');
addStoreItemBtn.addEventListener('click', async () => {
    if (addStoreItemBtn.disabled) return;
    const name = document.getElementById('new-item-name').value.trim();
    const price = parseInt(document.getElementById('new-item-price').value, 10);
    if (!name || isNaN(price) || price < 0) { triggerHaptic('error'); return alert("اكتب الاسم والسعر الصحيح!"); }
    setButtonLoading(addStoreItemBtn, true, "جاري الحفظ...");
    try {
        if (editStoreId) { await updateDoc(doc(db, "StoreItems", editStoreId), { name, price }); alert("تم التعديل!"); }
        else { await addDoc(collection(db, "StoreItems"), { name, price }); alert("تمت الإضافة!"); }
        cachedStoreData = null;
        triggerHaptic('coin');
        resetStoreForm(); loadAdminStore();
    } catch (error) { triggerHaptic('error'); alert("خطأ: " + (error?.message || "تعذر الحفظ")); }
    finally { setButtonLoading(addStoreItemBtn, false); }
});

window.editStoreItem = (id, name, price) => {
    editStoreId = id;
    document.getElementById('new-item-name').value = name;
    document.getElementById('new-item-price').value = price;
    delete addStoreItemBtn.dataset.origHtml;
    addStoreItemBtn.innerText = "حفظ التعديلات ✅";
    document.getElementById('cancel-store-edit').style.display = 'block';
    window.scrollTo(0, 0);
};

window.resetStoreForm = () => {
    editStoreId = null;
    document.getElementById('new-item-name').value = "";
    document.getElementById('new-item-price').value = "";
    delete addStoreItemBtn.dataset.origHtml;
    addStoreItemBtn.innerText = "إضافة المنتج";
    document.getElementById('cancel-store-edit').style.display = 'none';
};

async function loadAdminStore() {
    adminStoreList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "StoreItems"));
        adminStoreList.innerHTML = querySnapshot.empty ? emptyStateHtml("السوق الشخصي فاضي حالياً 🛷") : "";
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const div = document.createElement('div'); div.className = "mini-task";
            div.innerHTML = `<span>${escapeHtml(data.name)} - ${Number(data.price) || 0} شوكولاتة</span>
                             <div>
                                <button onclick="editStoreItem('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', ${Number(data.price) || 0})" style="color:var(--xmas-sky); border:none; background:none; cursor:pointer;">✏️</button>
                                <button onclick="deleteStoreItem('${escapeJsStr(docSnap.id)}')" style="color:var(--xmas-danger); border:none; background:none; cursor:pointer;">❌</button>
                             </div>`;
            adminStoreList.appendChild(div);
        });
    } catch (e) {
        adminStoreList.innerHTML = emptyStateHtml("تعذر تحميل منتجات السوق حالياً 🔄");
    }
}
window.deleteStoreItem = async (id) => {
    if (!(await shineConfirm("حذف المنتج؟"))) return;
    try {
        await deleteDoc(doc(db, "StoreItems", id));
        cachedStoreData = null;
        triggerHaptic('warning');
        loadAdminStore();
    } catch (e) { triggerHaptic('error'); alert("خطأ أثناء الحذف: " + e.message); }
};

const addTeamStoreItemBtn = document.getElementById('add-team-store-item-btn');
addTeamStoreItemBtn.addEventListener('click', async () => {
    if (addTeamStoreItemBtn.disabled) return;
    const name = document.getElementById('new-team-item-name').value.trim();
    const price = parseInt(document.getElementById('new-team-item-price').value, 10);
    if (!name || isNaN(price) || price < 0) { triggerHaptic('error'); return alert("اكتب الاسم والسعر الصحيح!"); }
    setButtonLoading(addTeamStoreItemBtn, true, "جاري الحفظ...");
    try {
        if (editTeamStoreId) { await updateDoc(doc(db, "TeamStoreItems", editTeamStoreId), { name, price }); alert("تم التعديل!"); }
        else { await addDoc(collection(db, "TeamStoreItems"), { name, price }); alert("تمت الإضافة!"); }
        cachedStoreData = null;
        triggerHaptic('coin');
        resetTeamStoreForm(); loadAdminTeamStore();
    } catch (error) { triggerHaptic('error'); alert("خطأ: " + (error?.message || "تعذر الحفظ")); }
    finally { setButtonLoading(addTeamStoreItemBtn, false); }
});

window.editTeamStoreItem = (id, name, price) => {
    editTeamStoreId = id;
    document.getElementById('new-team-item-name').value = name;
    document.getElementById('new-team-item-price').value = price;
    delete addTeamStoreItemBtn.dataset.origHtml;
    addTeamStoreItemBtn.innerText = "حفظ التعديلات ✅";
    document.getElementById('cancel-team-store-edit').style.display = 'block';
    window.scrollTo(0, 0);
};

window.resetTeamStoreForm = () => {
    editTeamStoreId = null;
    document.getElementById('new-team-item-name').value = "";
    document.getElementById('new-team-item-price').value = "";
    delete addTeamStoreItemBtn.dataset.origHtml;
    addTeamStoreItemBtn.innerText = "إضافة المنتج";
    document.getElementById('cancel-team-store-edit').style.display = 'none';
};

async function loadAdminTeamStore() {
    adminTeamStoreList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "TeamStoreItems"));
        adminTeamStoreList.innerHTML = querySnapshot.empty ? emptyStateHtml("سوق الفرقة فاضي حالياً 🛷") : "";
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const div = document.createElement('div'); div.className = "mini-task";
            div.innerHTML = `<span>${escapeHtml(data.name)} - ${Number(data.price) || 0} شوكولاتة</span>
                             <div>
                                <button onclick="editTeamStoreItem('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', ${Number(data.price) || 0})" style="color:var(--xmas-sky); border:none; background:none; cursor:pointer;">✏️</button>
                                <button onclick="deleteTeamStoreItem('${escapeJsStr(docSnap.id)}')" style="color:var(--xmas-danger); border:none; background:none; cursor:pointer;">❌</button>
                             </div>`;
            adminTeamStoreList.appendChild(div);
        });
    } catch (e) {
        adminTeamStoreList.innerHTML = emptyStateHtml("تعذر تحميل سوق الفرقة حالياً 🔄");
    }
}
window.deleteTeamStoreItem = async (id) => {
    if (!(await shineConfirm("حذف المنتج من سوق الفرقة؟"))) return;
    try {
        await deleteDoc(doc(db, "TeamStoreItems", id));
        cachedStoreData = null;
        triggerHaptic('warning');
        loadAdminTeamStore();
    } catch (e) { triggerHaptic('error'); alert("خطأ أثناء الحذف: " + e.message); }
};

const saveSuperPinBtn = document.getElementById('save-super-pin-btn');
saveSuperPinBtn.addEventListener('click', async () => {
    if (saveSuperPinBtn.disabled) return;
    const newPin = document.getElementById('new-super-pin').value;
    if (!newPin || newPin.length < 4) return alert("اكتب كود سري قوي (4 أرقام على الأقل)");
    setButtonLoading(saveSuperPinBtn, true, "جاري الحفظ...");
    try {
        await setDoc(doc(db, "Settings", "Config"), { superAdminPin: newPin });
        superAdminPin = newPin;
        alert("تم تغيير كود القائد الأعلى بنجاح!");
        document.getElementById('new-super-pin').value = "";
    } catch(e) { alert("خطأ: " + e.message); }
    finally { setButtonLoading(saveSuperPinBtn, false); }
});

function parseVersionNumbers(v) {
    if (!v) return [0];
    const cleaned = String(v).trim().replace(/^[vV]\.?\s*/, '');
    const parts = cleaned.split('.').map(p => parseInt(p, 10)).filter(n => !isNaN(n));
    return parts.length > 0 ? parts : [0];
}

function isVersionOutdated(currentVer, latestVer) {
    if (!latestVer) return false;
    if (!currentVer) return true;
    const pCurrent = parseVersionNumbers(currentVer);
    const pLatest = parseVersionNumbers(latestVer);
    const len = Math.max(pCurrent.length, pLatest.length);
    for (let i = 0; i < len; i++) {
        const c = pCurrent[i] || 0;
        const l = pLatest[i] || 0;
        if (c < l) return true;
        if (c > l) return false;
    }
    return false;
}

async function checkLiveUpdateForChild() {
    const banner = document.getElementById('app-update-banner');
    const verSpan = document.getElementById('app-update-ver');
    const closeBtn = document.getElementById('close-update-banner-btn');
    if (!banner || !verSpan) return;

    const CACHE_KEY = 'shine_site_config_cache';
    const CACHE_TTL = 60 * 1000; // 1 minute fresh check
    let data = null;

    try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.ts && (Date.now() - parsed.ts < CACHE_TTL)) {
                data = parsed.data;
            }
        }
    } catch {}

    if (!data) {
        try {
            const res = await fetch(`https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/Settings?pageSize=10`);
            if (res.ok) {
                const json = await res.json();
                const docs = Array.isArray(json.documents) ? json.documents : [];
                const siteDoc = docs.find(d => typeof d.name === 'string' && d.name.endsWith('/SiteConfig'));
                if (siteDoc) {
                    const f = siteDoc.fields || {};
                    data = {
                        tagline: f.tagline?.stringValue || "",
                        description: f.description?.stringValue || "",
                        liveVersion: f.liveVersion?.stringValue || "",
                        liveApkUrl: f.liveApkUrl?.stringValue || "",
                        liveReleaseNotes: f.liveReleaseNotes?.stringValue || "",
                        liveUpdatedAt: f.liveUpdatedAt?.stringValue || f.liveUpdatedAt?.timestampValue || "",
                        draftVersion: f.draftVersion?.stringValue || "",
                        draftApkUrl: f.draftApkUrl?.stringValue || "",
                        draftReleaseNotes: f.draftReleaseNotes?.stringValue || "",
                        draftUpdatedAt: f.draftUpdatedAt?.stringValue || f.draftUpdatedAt?.timestampValue || "",
                        apiBaseUrl: f.apiBaseUrl?.stringValue || ""
                    };
                    const cleanApi = normalizeApiBaseUrl(data.apiBaseUrl);
                    if (cleanApi) {
                        cachedSiteApiBaseUrl = cleanApi;
                        try { localStorage.setItem('shine_api_base_url', cleanApi); } catch {}
                    }
                    try {
                        localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
                    } catch {}
                }
            }
        } catch {
            return;
        }
    }

    const liveVer = (data && data.liveVersion) ? String(data.liveVersion).trim() : "";
    const liveUrl = (data && data.liveApkUrl) ? String(data.liveApkUrl).trim() : "";

    // الشرط المطلوب:
    // لو الطفل على أحدث نسخة (أو أعلى منها): تختفي التاب فوراً
    // لو نزل تعديل جديد برقم إصدار أحدث من نسخة الطفل الحالية: تظهر التاب فوراً
    const needsUpdate = liveVer && liveUrl && isVersionOutdated(APP_VERSION, liveVer);

    if (needsUpdate) {
        let dismissedVer = "";
        try { dismissedVer = localStorage.getItem('shine_dismissed_update') || ""; } catch {}

        if (dismissedVer === liveVer) {
            banner.style.display = 'none';
        } else {
            verSpan.innerText = liveVer;
            const appUpdateLink = document.getElementById('app-update-link');
            if (appUpdateLink) {
                const basePortal = getPublicPortalUrl(false);
                appUpdateLink.href = `${basePortal}?v=${encodeURIComponent(liveVer)}`;
            }
            banner.style.display = 'flex';
        }
    } else {
        banner.style.display = 'none';
    }

    if (closeBtn && !closeBtn.dataset.bound) {
        closeBtn.dataset.bound = "1";
        closeBtn.addEventListener('click', () => {
            banner.style.display = 'none';
            if (liveVer) {
                try { localStorage.setItem('shine_dismissed_update', liveVer); } catch {}
            }
        });
    }
}

function getPublicPortalUrl(isPreview = false) {
    const host = window.location.hostname || "";
    let base = "https://samer-sergius.github.io/Shine/download.html";
    if (host.endsWith('.github.io')) {
        const parts = window.location.pathname.split('/').filter(Boolean);
        const repo = parts.length > 0 ? parts[0] : 'Shine';
        base = `https://${host}/${repo}/download.html`;
    }
    return isPreview ? `${base}?preview=1` : base;
}

function initPortalLinks() {
    const liveLink = document.getElementById('open-live-site-btn');
    const previewLink = document.getElementById('open-preview-site-btn');
    const appUpdateLink = document.getElementById('app-update-link');
    const copyLiveBtn = document.getElementById('copy-live-link-btn');
    const copyPreviewBtn = document.getElementById('copy-preview-link-btn');

    const liveUrl = getPublicPortalUrl(false);
    const previewUrl = getPublicPortalUrl(true);

    if (liveLink) liveLink.href = liveUrl;
    if (previewLink) previewLink.href = previewUrl;
    if (appUpdateLink) appUpdateLink.href = liveUrl;

    const handleCopy = async (btn, url) => {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(url);
            } else {
                const ta = document.createElement('textarea');
                ta.value = url;
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            const orig = btn.innerText;
            btn.innerText = "تم النسخ! ✅";
            setTimeout(() => { btn.innerText = orig; }, 2000);
        } catch {
            window.prompt("انسخ الرابط من هنا:", url);
        }
    };

    if (copyLiveBtn && !copyLiveBtn.dataset.bound) {
        copyLiveBtn.dataset.bound = "1";
        copyLiveBtn.addEventListener('click', (e) => {
            e.preventDefault();
            handleCopy(copyLiveBtn, liveUrl);
        });
    }

    if (copyPreviewBtn && !copyPreviewBtn.dataset.bound) {
        copyPreviewBtn.dataset.bound = "1";
        copyPreviewBtn.addEventListener('click', (e) => {
            e.preventDefault();
            handleCopy(copyPreviewBtn, previewUrl);
        });
    }
}

function detectGithubRepoForAdmin() {
    const host = window.location.hostname || "";
    const pathParts = window.location.pathname.split("/").filter(Boolean);
    if (host.endsWith(".github.io") && pathParts.length > 0) {
        const owner = host.replace(".github.io", "");
        const repo = pathParts[0];
        if (owner && repo) return `${owner}/${repo}`;
    }
    return DEFAULT_GITHUB_REPO;
}

function updateLiveStatusBox(data) {
    const liveVerEl = document.getElementById('live-status-version');
    const liveUrlEl = document.getElementById('live-status-url');
    const liveDateEl = document.getElementById('live-status-date');
    if (!liveVerEl || !liveUrlEl || !liveDateEl) return;

    const liveVer = (data && data.liveVersion) ? String(data.liveVersion).trim() : "";
    const liveUrl = (data && data.liveApkUrl) ? String(data.liveApkUrl).trim() : "";
    const liveUpdated = (data && data.liveUpdatedAt) ? data.liveUpdatedAt : "";

    if (liveVer || liveUrl) {
        liveVerEl.innerText = liveVer || "منشور";
        liveUrlEl.innerText = liveUrl || "تم النشر بدون رابط APK محدد";
        if (liveUpdated) {
            const d = new Date(liveUpdated);
            liveDateEl.innerText = !isNaN(d.getTime())
                ? "آخر نشر للشباب: " + d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                : "";
        } else {
            liveDateEl.innerText = "";
        }
    } else {
        liveVerEl.innerText = "لم يُنشر بعد";
        liveUrlEl.innerText = "لا يوجد إصدار APK منشور للشباب حتى الآن. الشباب على الوضع الحالي فقط.";
        liveDateEl.innerText = "";
    }
}

function isValidApkInputUrl(raw) {
    if (!raw) return true;
    const lower = raw.toLowerCase();
    return lower.startsWith('https://') || lower.startsWith('http://') || raw.startsWith('./') || raw.startsWith('/');
}

async function loadSiteConfigForAdmin() {
    const taglineEl = document.getElementById('site-tagline-input');
    const descEl = document.getElementById('site-desc-input');
    const verEl = document.getElementById('site-apk-version-input');
    const urlEl = document.getElementById('site-apk-url-input');
    const notesEl = document.getElementById('site-apk-notes-input');
    const apiBaseEl = document.getElementById('site-api-base-input');
    if (!taglineEl || !descEl || !verEl || !urlEl || !notesEl) return;

    try {
        const snap = await getDoc(doc(db, "Settings", "SiteConfig"));
        if (snap.exists()) {
            const data = snap.data();
            taglineEl.value = data.tagline || "";
            descEl.value = data.description || "";
            verEl.value = data.draftVersion || data.liveVersion || data.apkVersion || APP_VERSION;
            urlEl.value = data.draftApkUrl || data.liveApkUrl || data.apkUrl || "";
            notesEl.value = data.draftReleaseNotes || data.liveReleaseNotes || data.releaseNotes || "";
            if (apiBaseEl) {
                apiBaseEl.value = data.apiBaseUrl || cachedSiteApiBaseUrl || "";
            }
            const cleanApi = normalizeApiBaseUrl(data.apiBaseUrl);
            if (cleanApi) {
                cachedSiteApiBaseUrl = cleanApi;
                try { localStorage.setItem('shine_api_base_url', cleanApi); } catch {}
            }
            updateLiveStatusBox(data);
        } else {
            updateLiveStatusBox(null);
        }
        initPortalLinks();
    } catch (e) {
        console.warn("Could not load SiteConfig for admin:", e.message || e);
    }
}

const fetchGhReleaseBtn = document.getElementById('fetch-gh-release-btn');
if (fetchGhReleaseBtn) {
    fetchGhReleaseBtn.addEventListener('click', async () => {
        if (fetchGhReleaseBtn.disabled) return;
        const repo = detectGithubRepoForAdmin();
        setButtonLoading(fetchGhReleaseBtn, true, "جاري الجلب...");
        try {
            const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=1`, {
                headers: { Accept: "application/vnd.github+json" }
            });
            if (!res.ok) throw new Error("تعذر الوصول لـ GitHub Releases");
            const list = await res.json();
            if (!Array.isArray(list) || list.length === 0) {
                return alert("لم يتم العثور على أي Release في مستودع GitHub بعد.");
            }
            const rel = list[0];
            const apkAsset = Array.isArray(rel.assets)
                ? rel.assets.find(a => (a.name || "").toLowerCase().endsWith(".apk"))
                : null;
            if (!apkAsset || !apkAsset.browser_download_url) {
                return alert("تم العثور على Release، لكن ملف الـ APK لم يُرفع داخله بعد (انتظر اكتمال الـ Action).");
            }
            const verEl = document.getElementById('site-apk-version-input');
            const urlEl = document.getElementById('site-apk-url-input');
            const notesEl = document.getElementById('site-apk-notes-input');
            if (rel.tag_name && verEl) verEl.value = rel.tag_name;
            if (urlEl) urlEl.value = apkAsset.browser_download_url;
            if (notesEl && rel.body) {
                const alreadyFetchedThisTag = notesEl.dataset.fetchedTag === (rel.tag_name || "");
                if (!alreadyFetchedThisTag || !notesEl.value.trim()) {
                    notesEl.value = rel.body.trim();
                }
                notesEl.dataset.fetchedTag = rel.tag_name || "";
            }
            alert(`تم جلب رابط آخر APK بنجاح (${rel.tag_name || "إصدار جديد"}) وملاحظات التحديث! تقدر تجربه أو تنشره للشباب.`);
        } catch (e) {
            alert("تعذر جلب التحديث من GitHub: " + (e.message || e));
        } finally {
            setButtonLoading(fetchGhReleaseBtn, false);
        }
    });
}

const saveSiteConfigBtn = document.getElementById('save-site-config-btn');
if (saveSiteConfigBtn) {
    saveSiteConfigBtn.addEventListener('click', async () => {
        if (saveSiteConfigBtn.disabled) return;
        const tagline = (document.getElementById('site-tagline-input')?.value || "").trim();
        const description = (document.getElementById('site-desc-input')?.value || "").trim();
        const draftVersion = (document.getElementById('site-apk-version-input')?.value || "").trim();
        const draftApkUrl = (document.getElementById('site-apk-url-input')?.value || "").trim();
        const draftReleaseNotes = (document.getElementById('site-apk-notes-input')?.value || "").trim();
        const rawApiBase = (document.getElementById('site-api-base-input')?.value || "").trim();
        const apiBaseUrl = normalizeApiBaseUrl(rawApiBase);

        if (!isValidApkInputUrl(draftApkUrl)) {
            return alert("من فضلك اكتب رابط APK صحيح يبدأ بـ https:// أو ./shine.apk");
        }
        if (rawApiBase && !apiBaseUrl) {
            return alert("رابط خادم الـ Push يجب أن يبدأ بـ https:// أو http://");
        }

        setButtonLoading(saveSiteConfigBtn, true, "جاري الحفظ للتجربة...");
        try {
            await setDoc(doc(db, "Settings", "SiteConfig"), {
                tagline,
                description,
                draftVersion: draftVersion || APP_VERSION,
                draftApkUrl,
                draftReleaseNotes,
                draftReleaseNotesVersion: draftVersion || APP_VERSION,
                apiBaseUrl,
                draftUpdatedAt: new Date().toISOString()
            }, { merge: true });
            cachedSiteApiBaseUrl = apiBaseUrl;
            try {
                if (apiBaseUrl) localStorage.setItem('shine_api_base_url', apiBaseUrl);
                else localStorage.removeItem('shine_api_base_url');
                localStorage.removeItem('shine_site_config_cache');
            } catch {}
            alert("تم حفظ البيانات في وضع التجربة للقادة فقط! 🧪 الشباب لن يروا هذا التحديث إلا بعد الضغط على (اعتماد ونشر لكل الشباب).");
        } catch (e) {
            alert("خطأ أثناء الحفظ: " + e.message);
        } finally {
            setButtonLoading(saveSiteConfigBtn, false);
        }
    });
}

const publishLiveReleaseBtn = document.getElementById('publish-live-release-btn');
let publishArmedTimer = null;
if (publishLiveReleaseBtn) {
    publishLiveReleaseBtn.addEventListener('click', async () => {
        if (publishLiveReleaseBtn.disabled) return;
        const tagline = (document.getElementById('site-tagline-input')?.value || "").trim();
        const description = (document.getElementById('site-desc-input')?.value || "").trim();
        const liveVersion = (document.getElementById('site-apk-version-input')?.value || "").trim() || APP_VERSION;
        const liveApkUrl = (document.getElementById('site-apk-url-input')?.value || "").trim();
        const liveReleaseNotes = (document.getElementById('site-apk-notes-input')?.value || "").trim();
        const rawApiBase = (document.getElementById('site-api-base-input')?.value || "").trim();
        const apiBaseUrl = normalizeApiBaseUrl(rawApiBase);

        if (!liveApkUrl) {
            return alert("من فضلك ضع رابط ملف الـ APK (أو اضغط جلب آخر APK من GitHub) قبل النشر للشباب.");
        }
        if (!isValidApkInputUrl(liveApkUrl)) {
            return alert("من فضلك اكتب رابط APK صحيح يبدأ بـ https:// أو ./shine.apk");
        }
        if (rawApiBase && !apiBaseUrl) {
            return alert("رابط خادم الـ Push يجب أن يبدأ بـ https:// أو http://");
        }

        if (publishLiveReleaseBtn.dataset.armed !== "1") {
            publishLiveReleaseBtn.dataset.armed = "1";
            publishLiveReleaseBtn.dataset.origText = publishLiveReleaseBtn.innerText;
            publishLiveReleaseBtn.innerText = "اضغط مرة تانية للتأكيد: نشر " + liveVersion + " لكل الشباب الآن 🚀";
            publishLiveReleaseBtn.style.background = "#2ed573";
            clearTimeout(publishArmedTimer);
            publishArmedTimer = setTimeout(() => {
                publishLiveReleaseBtn.dataset.armed = "0";
                publishLiveReleaseBtn.innerText = publishLiveReleaseBtn.dataset.origText || "اعتماد ونشر هذا الإصدار لكل الشباب الآن 🚀";
                publishLiveReleaseBtn.style.background = "var(--xmas-gold)";
            }, 5000);
            return;
        }

        clearTimeout(publishArmedTimer);
        publishLiveReleaseBtn.dataset.armed = "0";
        publishLiveReleaseBtn.style.background = "var(--xmas-gold)";
        if (publishLiveReleaseBtn.dataset.origText) {
            publishLiveReleaseBtn.innerText = publishLiveReleaseBtn.dataset.origText;
        }

        setButtonLoading(publishLiveReleaseBtn, true, "جاري النشر لكل الشباب...");
        try {
            const nowIso = new Date().toISOString();
            const payload = {
                tagline,
                description,
                draftVersion: liveVersion,
                draftApkUrl: liveApkUrl,
                draftReleaseNotes: liveReleaseNotes,
                draftReleaseNotesVersion: liveVersion,
                draftUpdatedAt: nowIso,
                liveVersion,
                liveApkUrl,
                liveReleaseNotes,
                liveReleaseNotesVersion: liveVersion,
                liveUpdatedAt: nowIso,
                apkVersion: liveVersion,
                apkUrl: liveApkUrl,
                releaseNotes: liveReleaseNotes,
                apiBaseUrl,
                updatedAt: nowIso
            };
            await setDoc(doc(db, "Settings", "SiteConfig"), payload, { merge: true });
            updateLiveStatusBox(payload);
            cachedSiteApiBaseUrl = apiBaseUrl;
            try {
                if (apiBaseUrl) localStorage.setItem('shine_api_base_url', apiBaseUrl);
                else localStorage.removeItem('shine_api_base_url');
                localStorage.removeItem('shine_site_config_cache');
                localStorage.removeItem('shine_github_release_cache');
            } catch {}
            alert(`تم اعتماد ونشر الإصدار ${liveVersion} لكل الشباب بنجاح! 🚀 أصبح الآن متاحاً على صفحة التحميل الرسمية.`);
        } catch (e) {
            alert("خطأ أثناء النشر: " + e.message);
        } finally {
            setButtonLoading(publishLiveReleaseBtn, false);
        }
    });
}

async function loadSuperUsage() {
    if (!superUsageContainer) return;
    superUsageContainer.innerHTML = SPINNER_HTML;

    const collectionsToMeasure = [
        "Children", "Submissions", "Tasks", "Teams", "Leaders",
        "StoreItems", "TeamStoreItems", "Purchases", "TeamPurchases",
        "Notifications", "LeaderNotifications", "Envelopes",
        "Archives", "Images_To_Delete", "Settings",
        "DeviceRequests", "PasswordRequests"
    ];

    const SPARK_STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024; // 1 GiB
    const SPARK_DAILY_READS = 50000;
    const SPARK_DAILY_WRITES = 20000;
    const SPARK_DAILY_DELETES = 20000;

    let totalDocs = 0;
    let totalFirestoreBytes = 0;
    let activeSubmissionImages = 0;
    let pendingDeleteImages = 0;
    let totalChildrenCount = 0;
    let registeredFcmDevices = 0;
    let lockedDevicesCount = 0;
    let pendingSecurityCount = 0;
    let notifStats = {};
    const encoder = new TextEncoder();

    let actualScanReads = 0;
    let firebaseError = null;
    try {
        const countedCollections = ["Submissions","Tasks","Teams","Leaders","StoreItems","TeamStoreItems","Purchases","TeamPurchases","Notifications","LeaderNotifications","Envelopes","Archives","Images_To_Delete","DeviceRequests","PasswordRequests"];
        const [counts, childrenSnap, notifDoc, submissionImages, pendingDevices, pendingPasswords] = await Promise.all([
            Promise.all(countedCollections.map(name => getCountFromServer(collection(db, name)))),
            getDocs(collection(db, "Children")),
            getDoc(doc(db, "Settings", "NotificationsStats")),
            getCountFromServer(query(collection(db, "Submissions"), where("photoURL", "!=", null))),
            getCountFromServer(query(collection(db, "DeviceRequests"), where("status", "==", "pending"))),
            getCountFromServer(query(collection(db, "PasswordRequests"), where("status", "==", "pending")))
        ]);
        counts.forEach(c => {
            const cnt = c.data().count;
            totalDocs += cnt;
            actualScanReads += Math.max(1, Math.ceil(cnt / 1000));
        });
        actualScanReads += Math.max(1, Math.ceil(submissionImages.data().count / 1000))
            + Math.max(1, Math.ceil(pendingDevices.data().count / 1000))
            + Math.max(1, Math.ceil(pendingPasswords.data().count / 1000))
            + childrenSnap.size
            + 1;
        pendingDeleteImages = counts[countedCollections.indexOf("Images_To_Delete")].data().count;
        activeSubmissionImages = submissionImages.data().count;
        pendingSecurityCount = pendingDevices.data().count + pendingPasswords.data().count;
        if (notifDoc.exists()) notifStats = notifDoc.data() || {};
        let childrenBytes = 0;
        childrenSnap.forEach(docSnap => {
            totalDocs++;
            totalChildrenCount++;
            const data = docSnap.data();
            childrenBytes += encoder.encode(JSON.stringify(data)).length + docSnap.id.length + 64;
            if (data.fcmToken) registeredFcmDevices++;
            if (data.deviceId) lockedDevicesCount++;
        });
        const avgDocBytes = totalChildrenCount > 0 ? childrenBytes / totalChildrenCount : 300;
        totalFirestoreBytes = Math.round(avgDocBytes * totalDocs);
    } catch (e) {
        firebaseError = e.message;
    }

    let cloudinaryData = null;
    let cloudinaryFetchError = null;
    let pushServerInfo = null;
    try {
        const usageUrl = getShineApiUrl('/api/usage') || '/api/usage';
        const res = await fetch(usageUrl);
        if (!res.ok) throw new Error('Not available on static hosting');
        const json = await res.json();
        cloudinaryData = json.cloudinary;
        pushServerInfo = json.push || null;
    } catch (e) {
        cloudinaryData = {
            configured: false,
            cloudName: CLOUDINARY_CLOUD_NAME,
            error: null
        };
    }

    let html = "";

    // --- بطاقة Firebase ---
    if (firebaseError) {
        html += `
            <div class="usage-card">
                <div class="usage-card-header">
                    <h4>🔥 Firebase (Firestore)</h4>
                    <span class="usage-badge warn">خطأ في القياس</span>
                </div>
                <p class="usage-sub">تعذر قراءة بيانات Firestore: ${escapeHtml(firebaseError)}</p>
            </div>`;
    } else {
        const remainingStorageBytes = Math.max(0, SPARK_STORAGE_LIMIT_BYTES - totalFirestoreBytes);
        const storagePct = Math.min(100, (totalFirestoreBytes / SPARK_STORAGE_LIMIT_BYTES) * 100);
        const barClass = storagePct > 85 ? 'danger' : (storagePct > 60 ? 'warn' : '');
        const scanReadsUsed = Math.max(actualScanReads, collectionsToMeasure.length);
        const estRemainingReadsToday = Math.max(0, SPARK_DAILY_READS - scanReadsUsed);
        const readsPct = Math.min(100, (scanReadsUsed / SPARK_DAILY_READS) * 100);

        html += `
            <div class="usage-card">
                <div class="usage-card-header">
                    <h4>🔥 Firebase (Firestore - Spark)</h4>
                    <span class="usage-badge">قياس فعلي للمساحة</span>
                </div>
                <div class="usage-metric">
                    <div class="usage-metric-top">
                        <span>المساحة المتبقية في قاعدة البيانات</span>
                        <strong>${formatBytes(remainingStorageBytes)} / 1 GB</strong>
                    </div>
                    <div class="usage-bar-bg">
                        <div class="usage-bar-fill ${barClass}" style="width: ${Math.max(1, storagePct).toFixed(2)}%;"></div>
                    </div>
                    <div class="usage-sub">
                        المستخدم تقريباً: <strong>${formatBytes(totalFirestoreBytes)}</strong> (${storagePct.toFixed(4)}%) • إجمالي المستندات: <strong>${totalDocs}</strong>
                    </div>
                </div>
                <div class="usage-metric" style="margin-bottom:4px;">
                    <div class="usage-metric-top">
                        <span>رصيد القراءة اليومي (Spark Credit)</span>
                        <strong>متبقي ~${estRemainingReadsToday.toLocaleString('en-US')} / ${SPARK_DAILY_READS.toLocaleString('en-US')}</strong>
                    </div>
                    <div class="usage-bar-bg">
                        <div class="usage-bar-fill" style="width: ${Math.max(1, readsPct).toFixed(2)}%;"></div>
                    </div>
                    <div class="usage-sub">
                        حد الباقة المجانية اليومي: <strong>${SPARK_DAILY_READS.toLocaleString('en-US')}</strong> قراءة • <strong>${SPARK_DAILY_WRITES.toLocaleString('en-US')}</strong> كتابة • <strong>${SPARK_DAILY_DELETES.toLocaleString('en-US')}</strong> مسح.<br>
                        (هذا الفحص استهلك ${scanReadsUsed} قراءة. طلبات الأجهزة والأمان المعلقة الآن: <strong>${pendingSecurityCount}</strong>).
                    </div>
                </div>
                <a class="usage-link" href="https://console.firebase.google.com/project/e3dadi-e3dadi/usage" target="_blank" rel="noopener noreferrer">فتح تقرير استهلاك Firebase الرسمي ↗</a>
            </div>`;
    }

    // --- بطاقة استهلاك الإشعارات والأجهزة (Notifications Usage) ---
    const totalPushSent = Number(notifStats.totalSent) || 0;
    const individualSent = Number(notifStats.individualSent) || 0;
    const groupSent = Number(notifStats.groupSent) || 0;
    const giftCount = Number(notifStats.giftCount) || 0;
    const deductionCount = Number(notifStats.deductionCount) || 0;
    const generalCount = Number(notifStats.generalCount) || 0;
    const notifDbOps = Number(notifStats.dbOpsCount) || 0;
    const deviceCoveragePct = totalChildrenCount > 0 ? Math.min(100, (registeredFcmDevices / totalChildrenCount) * 100) : 0;
    const fcmReady = Boolean(pushServerInfo?.configured);

    html += `
        <div class="usage-card">
            <div class="usage-card-header">
                <h4>📢 استهلاك الإشعارات (Notifications Usage)</h4>
                <span class="usage-badge ${fcmReady ? '' : 'warn'}">${fcmReady ? 'FCM مجاني متصل ✅' : 'بانتظار مفتاح FCM'}</span>
            </div>
            <div class="usage-metric">
                <div class="usage-metric-top">
                    <span>الأجهزة المسجلة للإشعارات (FCM Tokens)</span>
                    <strong>${registeredFcmDevices} / ${totalChildrenCount} بطل</strong>
                </div>
                <div class="usage-bar-bg">
                    <div class="usage-bar-fill" style="width: ${Math.max(registeredFcmDevices > 0 ? 4 : 0, deviceCoveragePct).toFixed(1)}%;"></div>
                </div>
                <div class="usage-sub">
                    الحسابات المربوطة بجهاز واحد: <strong>${lockedDevicesCount} / ${totalChildrenCount}</strong> 🔒 • نسبة تغطية الإشعارات: <strong>${deviceCoveragePct.toFixed(0)}%</strong>
                </div>
            </div>
            <div class="usage-metric" style="margin-bottom:4px;">
                <div class="usage-metric-top">
                    <span>إجمالي إشعارات الـ Push المرسلة</span>
                    <strong>${totalPushSent} إشعار</strong>
                </div>
                <div class="usage-sub" style="line-height:1.8;">
                    👤 فردية: <strong>${individualSent}</strong> • 🏰 جماعية (Topics مجانية): <strong>${groupSent}</strong><br>
                    🎁 هدايا: <strong>${giftCount}</strong> • ⚠️ خصومات: <strong>${deductionCount}</strong> • 📢 عامة: <strong>${generalCount}</strong><br>
                    ⚡ استهلاك قاعدة البيانات المرتبط بالإشعارات: <strong>${notifDbOps} عملية</strong> فقط (التذكير الأسبوعي المحلي يستهلك <strong>0</strong> عمليات ✅)${notifStats.lastSentAt ? `<br>آخر إشعار: "${escapeHtml(notifStats.lastSentTitle || '')}" (${getRelativeTimeStr(notifStats.lastSentAt)})` : ''}
                </div>
            </div>
        </div>`;

    // --- بطاقة Cloudinary ---
    const totalTrackedImages = activeSubmissionImages + pendingDeleteImages;
    if (cloudinaryFetchError) {
        html += `
            <div class="usage-card">
                <div class="usage-card-header">
                    <h4>☁️ Cloudinary</h4>
                    <span class="usage-badge warn">تعذر الاتصال</span>
                </div>
                <p class="usage-sub">خطأ في الاتصال بالخادم: ${cloudinaryFetchError}</p>
            </div>`;
    } else if (cloudinaryData && cloudinaryData.configured && !cloudinaryData.error) {
        const cr = cloudinaryData.credits || {};
        const st = cloudinaryData.storage || {};
        const hasCredits = cr.limit !== null && cr.remaining !== null;
        const creditsPct = hasCredits && cr.limit > 0 ? Math.min(100, (cr.used / cr.limit) * 100) : 0;
        const crBarClass = creditsPct > 85 ? 'danger' : (creditsPct > 60 ? 'warn' : '');

        const hasStorage = st.limitBytes !== null && st.remainingBytes !== null;
        const stPct = hasStorage && st.limitBytes > 0 ? Math.min(100, (st.usedBytes / st.limitBytes) * 100) : 0;
        const stBarClass = stPct > 85 ? 'danger' : (stPct > 60 ? 'warn' : '');

        html += `
            <div class="usage-card">
                <div class="usage-card-header">
                    <h4>☁️ Cloudinary (${cloudinaryData.plan || 'Free'})</h4>
                    <span class="usage-badge">متصل مباشر ✅</span>
                </div>
                <div class="usage-metric">
                    <div class="usage-metric-top">
                        <span>الـ Credit المتبقي</span>
                        <strong>${hasCredits ? `${cr.remaining} / ${cr.limit} Credits` : 'غير متاح'}</strong>
                    </div>
                    <div class="usage-bar-bg">
                        <div class="usage-bar-fill ${crBarClass}" style="width: ${hasCredits ? Math.max(1, creditsPct).toFixed(1) : 0}%;"></div>
                    </div>
                    <div class="usage-sub">
                        المستخدم: <strong>${cr.used ?? 0}</strong> Credit (${creditsPct.toFixed(1)}%)
                    </div>
                </div>
                <div class="usage-metric" style="margin-bottom:4px;">
                    <div class="usage-metric-top">
                        <span>المساحة المتبقية للصور</span>
                        <strong>${hasStorage ? `${formatBytes(st.remainingBytes)} / ${formatBytes(st.limitBytes)}` : `المستخدم: ${formatBytes(st.usedBytes)}`}</strong>
                    </div>
                    <div class="usage-bar-bg">
                        <div class="usage-bar-fill ${stBarClass}" style="width: ${hasStorage ? Math.max(1, stPct).toFixed(1) : 0}%;"></div>
                    </div>
                    <div class="usage-sub">
                        المساحة المستخدمة: <strong>${formatBytes(st.usedBytes)}</strong> • عدد الملفات على Cloudinary: <strong>${cloudinaryData.objectsCount ?? totalTrackedImages}</strong>
                    </div>
                </div>
                <a class="usage-link" href="https://console.cloudinary.com/console/usage" target="_blank" rel="noopener noreferrer">فتح لوحة Cloudinary Usage ↗</a>
            </div>`;
    } else {
        const statusLabel = cloudinaryData?.error ? 'خطأ في API' : 'يتطلب API Keys';
        const reasonText = cloudinaryData?.error
            ? `تعذر جلب الرصيد من Cloudinary: ${cloudinaryData.error}`
            : 'لعرض الـ Credit المتبقي والمساحة المتبقية مباشرة من Cloudinary، أضف CLOUDINARY_API_KEY و CLOUDINARY_API_SECRET في إعدادات البيئة على السيرفر.';

        html += `
            <div class="usage-card">
                <div class="usage-card-header">
                    <h4>☁️ Cloudinary (${cloudinaryData?.cloudName || CLOUDINARY_CLOUD_NAME})</h4>
                    <span class="usage-badge warn">${statusLabel}</span>
                </div>
                <div class="usage-metric" style="margin-bottom:4px;">
                    <div class="usage-metric-top">
                        <span>الصور المسجلة حالياً في SHINE</span>
                        <strong>${totalTrackedImages} صورة</strong>
                    </div>
                    <div class="usage-sub">
                        صور مهام حالية: <strong>${activeSubmissionImages}</strong> • صور بانتظار الحذف: <strong>${pendingDeleteImages}</strong><br>
                        ${reasonText}
                    </div>
                </div>
                <a class="usage-link" href="https://console.cloudinary.com/console/usage" target="_blank" rel="noopener noreferrer">عرض الرصيد والمساحة في Cloudinary Console ↗</a>
            </div>`;
    }

    superUsageContainer.innerHTML = html;
}

if (refreshUsageBtn) {
    refreshUsageBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        loadSuperUsage();
    });
}

if (leaderRefreshBtn) {
    leaderRefreshBtn.addEventListener('click', async () => {
        if (leaderRefreshBtn.classList.contains('refreshing')) return;
        triggerHaptic('tap');
        leaderRefreshBtn.classList.add('refreshing');
        try {
            const tasks = [checkLeaderNotifications(), updateLeaderPendingBadge()];
            const visibleSub = Array.from(document.querySelectorAll('#leader-section .tab-content'))
                .find(el => el.style.display && el.style.display !== 'none');
            if (visibleSub) {
                if (visibleSub.id === 'tab-pending') tasks.push(loadPendingTasks());
                else if (visibleSub.id === 'tab-children') tasks.push(loadChildrenList());
                else if (visibleSub.id === 'tab-purchases') tasks.push(loadLeaderPurchases());
                else if (visibleSub.id === 'tab-archive') tasks.push(loadLeaderArchive());
                else if (visibleSub.id === 'tab-envelopes') {
                    tasks.push(loadLeaderEnvelopeFormData(), loadLeaderEnvelopesHistory());
                } else if (visibleSub.id === 'tab-push-notifs') {
                    tasks.push(loadPushComposerFormData('leader'));
                }
            }
            await Promise.all(tasks);
        } finally {
            leaderRefreshBtn.classList.remove('refreshing');
        }
    });
}

if (superRefreshBtn) {
    superRefreshBtn.addEventListener('click', async () => {
        if (superRefreshBtn.classList.contains('refreshing')) return;
        triggerHaptic('tap');
        superRefreshBtn.classList.add('refreshing');
        try {
            const tasks = [updateSuperPendingBadge(), updateSuperSecurityRequestsBadge()];
            const visibleSub = Array.from(document.querySelectorAll('#super-admin-section .tab-content'))
                .find(el => el.style.display && el.style.display !== 'none');
            if (visibleSub) {
                if (visibleSub.id === 'super-tab-pending') tasks.push(loadSuperPendingTasks());
                else if (visibleSub.id === 'super-tab-children') tasks.push(loadSuperChildrenList());
                else if (visibleSub.id === 'super-tab-purchases') tasks.push(loadSuperPurchases());
                else if (visibleSub.id === 'super-tab-tasks') tasks.push(loadAvailableTasks());
                else if (visibleSub.id === 'super-tab-store') tasks.push(loadAdminStore(), loadAdminTeamStore());
                else if (visibleSub.id === 'super-tab-teams') tasks.push(loadAdminTeams());
                else if (visibleSub.id === 'super-tab-leaders') tasks.push(loadAdminLeaders());
                else if (visibleSub.id === 'super-tab-archive') tasks.push(loadSuperArchive());
                else if (visibleSub.id === 'super-tab-images') tasks.push(loadImagesToDelete());
                else if (visibleSub.id === 'super-tab-usage') tasks.push(loadSuperUsage());
                else if (visibleSub.id === 'super-tab-levels') tasks.push(loadLevelConfigsList());
                else if (visibleSub.id === 'super-tab-settings') tasks.push(loadSiteConfigForAdmin());
                else if (visibleSub.id === 'super-tab-envelopes') {
                    tasks.push(loadSuperEnvelopeFormData(), loadSuperEnvelopesHistory());
                } else if (visibleSub.id === 'super-tab-push-notifs') {
                    tasks.push(loadPushComposerFormData('super'));
                } else if (visibleSub.id === 'super-tab-security-requests') {
                    tasks.push(loadSecurityRequests(activeSecurityReqTab));
                }
            }
            await Promise.all(tasks);
        } finally {
            superRefreshBtn.classList.remove('refreshing');
        }
    });
}

// --- نافذة التفضيلات (تاب جواها تاب للأصوات + ثيم الكريسماس) ---
const preferencesModal = document.getElementById('preferences-modal');
const closePrefsBtn = document.getElementById('close-prefs-btn');
const prefMasterToggle = document.getElementById('pref-master-toggle');
const prefBgmToggle = document.getElementById('pref-bgm-toggle');
const prefBgmVol = document.getElementById('pref-bgm-vol');
const prefBgmVolVal = document.getElementById('pref-bgm-vol-val');
const prefBellToggle = document.getElementById('pref-bell-toggle');
const prefFxToggle = document.getElementById('pref-fx-toggle');
const prefFxVol = document.getElementById('pref-fx-vol');
const prefFxVolVal = document.getElementById('pref-fx-vol-val');
const testBellBtn = document.getElementById('test-bell-btn');
const testFxBtn = document.getElementById('test-fx-btn');
const themeDarkBtn = document.getElementById('theme-dark-btn');
const themeLightBtn = document.getElementById('theme-light-btn');
const prefSnowToggle = document.getElementById('pref-snow-toggle');
const prefVibrationToggle = document.getElementById('pref-vibration-toggle');
const prefsLogoutBtn = document.getElementById('prefs-logout-btn');

function setToggleBtnState(btn, isOn) {
    if (!btn) return;
    btn.classList.toggle('on', !!isOn);
    btn.innerText = isOn ? 'شغال ✅' : 'متوقف 🔇';
}

function syncPrefsUI() {
    setToggleBtnState(prefMasterToggle, shinePrefs.masterEnabled);
    setToggleBtnState(prefBgmToggle, shinePrefs.bgmEnabled);
    setToggleBtnState(prefBellToggle, shinePrefs.bellEnabled);
    setToggleBtnState(prefFxToggle, shinePrefs.fxEnabled);
    if (prefSnowToggle) {
        prefSnowToggle.classList.toggle('on', !!shinePrefs.snowEnabled);
        prefSnowToggle.innerText = shinePrefs.snowEnabled ? 'شغال ❄️' : 'متوقف';
    }
    if (prefVibrationToggle) {
        const vibOn = shinePrefs.vibrationEnabled !== false;
        prefVibrationToggle.classList.toggle('on', vibOn);
        prefVibrationToggle.innerText = vibOn ? 'شغال 📳' : 'متوقف';
    }
    const btnFull = document.getElementById('anim-mode-full');
    const btnMed = document.getElementById('anim-mode-med');
    const btnOff = document.getElementById('anim-mode-off');
    const mode = shinePrefs.animationMode || 'full';
    if (btnFull) {
        btnFull.classList.toggle('on', mode === 'full');
        btnFull.style.background = mode === 'full' ? 'var(--xmas-green)' : 'var(--btn-secondary-bg)';
        btnFull.style.color = mode === 'full' ? '#fff' : 'var(--btn-secondary-text)';
    }
    if (btnMed) {
        btnMed.classList.toggle('on', mode === 'medium');
        btnMed.style.background = mode === 'medium' ? 'var(--xmas-green)' : 'var(--btn-secondary-bg)';
        btnMed.style.color = mode === 'medium' ? '#fff' : 'var(--btn-secondary-text)';
    }
    if (btnOff) {
        btnOff.classList.toggle('on', mode === 'off');
        btnOff.style.background = mode === 'off' ? 'var(--xmas-green)' : 'var(--btn-secondary-bg)';
        btnOff.style.color = mode === 'off' ? '#fff' : 'var(--btn-secondary-text)';
    }

    const bgmTracks = {
        deck_the_halls: document.getElementById('bgm-track-deck'),
        jingle_bells: document.getElementById('bgm-track-jingle'),
        silent_night: document.getElementById('bgm-track-silent'),
        o_christmas_tree: document.getElementById('bgm-track-tree')
    };
    const currentTrack = shinePrefs.bgmTrack || 'deck_the_halls';
    Object.keys(bgmTracks).forEach(key => {
        const btn = bgmTracks[key];
        if (btn) {
            const isCurrent = currentTrack === key;
            btn.classList.toggle('on', isCurrent);
            btn.style.background = isCurrent ? 'var(--xmas-green)' : 'var(--btn-secondary-bg)';
            btn.style.color = isCurrent ? '#fff' : 'var(--btn-secondary-text)';
            btn.style.border = isCurrent ? '1px solid var(--xmas-green)' : '1px solid var(--border-subtle)';
        }
    });

    const touchType = shinePrefs.touchParticleType || 'snow';
    const touchBtns = {
        snow: document.getElementById('touch-fx-snow'),
        stars: document.getElementById('touch-fx-stars'),
        both: document.getElementById('touch-fx-both'),
        off: document.getElementById('touch-fx-off')
    };
    Object.keys(touchBtns).forEach(key => {
        const btn = touchBtns[key];
        if (btn) {
            const isCurrent = touchType === key;
            btn.classList.toggle('on', isCurrent);
            btn.style.background = isCurrent ? 'var(--xmas-green)' : 'var(--btn-secondary-bg)';
            btn.style.color = isCurrent ? '#fff' : 'var(--btn-secondary-text)';
            btn.style.border = isCurrent ? '1px solid var(--xmas-green)' : '1px solid var(--border-subtle)';
        }
    });

    if (prefBgmVol) prefBgmVol.value = shinePrefs.bgmVolume;
    if (prefBgmVolVal) prefBgmVolVal.innerText = `${shinePrefs.bgmVolume}%`;
    if (prefFxVol) prefFxVol.value = shinePrefs.fxVolume;
    if (prefFxVolVal) prefFxVolVal.innerText = `${shinePrefs.fxVolume}%`;
    if (themeDarkBtn) themeDarkBtn.classList.toggle('active', shinePrefs.theme !== 'light');
    if (themeLightBtn) themeLightBtn.classList.toggle('active', shinePrefs.theme === 'light');
    if (prefsLogoutBtn) {
        const isLoggedIn = loginSection && loginSection.style.display === 'none';
        prefsLogoutBtn.style.display = isLoggedIn ? 'flex' : 'none';
    }
    const isChildActive = Boolean(currentChildId && dashboardSection && dashboardSection.style.display !== 'none');
    document.querySelectorAll('.child-only-pref-card').forEach(el => {
        el.style.display = isChildActive ? 'flex' : 'none';
    });
    if (isChildActive) {
        syncChildReminderPrefsUI();
    }
}
syncPrefsUI();

async function loadChildAccountPrefsUI() {
    if (!currentChildId) return;
    const nameEl = document.getElementById('pref-account-name');
    const teamEl = document.getElementById('pref-account-team');
    const lockEl = document.getElementById('pref-device-lock-status');
    const devIdEl = document.getElementById('pref-device-id-short');
    const statusEl = document.getElementById('pref-pin-req-status');
    const newPinEl = document.getElementById('pref-new-pin-input');
    const confirmPinEl = document.getElementById('pref-confirm-pin-input');
    const reasonEl = document.getElementById('pref-pin-reason-input');

    if (nameEl) nameEl.innerText = currentChildName || '-';
    if (teamEl) teamEl.innerText = currentChildTeam || 'بدون فريق';
    if (newPinEl) newPinEl.value = '';
    if (confirmPinEl) confirmPinEl.value = '';
    if (reasonEl) reasonEl.value = '';

    const devId = await getOrCreateDeviceId();
    if (devIdEl) devIdEl.innerText = devId.slice(0, 14) + '...';
    if (lockEl) lockEl.innerText = currentChildDataCache?.deviceId ? 'مربوط بهذا الجهاز 🔒' : 'سيتم الربط تلقائياً ✅';
    refreshChildPushStatusUI();

    if (statusEl) {
        statusEl.style.display = 'none';
        try {
            const snap = await getDocs(query(collection(db, "PasswordRequests"), where("childId", "==", currentChildId), where("status", "==", "pending")));
            if (!snap.empty) {
                const latest = snap.docs[0].data();
                statusEl.innerText = `⏳ لديك طلب معلق لتغيير الكود إلى (${latest.requestedPin}) — قيد مراجعة القائد الأعلى.`;
                statusEl.style.display = 'block';
            }
        } catch {}
    }
}

document.getElementById('pref-recheck-push-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('pref-recheck-push-btn');
    if (!currentChildId || !btn || btn.disabled) return;
    setButtonLoading(btn, true, "جاري فحص وربط الجهاز...");
    try {
        await initChildPushNotifications(currentChildId, currentChildTeam, { forceSync: true });
        for (let i = 0; i < 6; i++) {
            if (pushDiagnosticState.status !== 'registering') break;
            await new Promise(r => setTimeout(r, 450));
        }
        refreshChildPushStatusUI();
        if (pushDiagnosticState.status === 'active') {
            triggerHaptic('celebration');
            ShineAudio.playTaskSuccess(true);
            alert("✅ ممتاز! تم ربط هذا الجهاز بإشعارات القادة الفورية بنجاح.");
        } else {
            triggerHaptic('warning');
            alert(`ℹ️ الحالة الحالية:\n${pushDiagnosticState.reason || 'تعذر تسجيل الجهاز للإشعارات.'}`);
        }
    } finally {
        setButtonLoading(btn, false);
    }
});

document.getElementById('pref-submit-pin-req-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('pref-submit-pin-req-btn');
    const statusEl = document.getElementById('pref-pin-req-status');
    if (!currentChildId || !btn || btn.disabled) return;
    const newPin = (document.getElementById('pref-new-pin-input')?.value || '').trim();
    const confirmPin = (document.getElementById('pref-confirm-pin-input')?.value || '').trim();
    const reason = (document.getElementById('pref-pin-reason-input')?.value || '').trim() || 'رغبة الطفل في تغيير كلمة المرور';

    if (!newPin || newPin.length < 4 || newPin.length > 10 || /\s/.test(newPin)) {
        triggerHaptic('error');
        return alert("اكتب كلمة مرور جديدة من 4 إلى 10 أرقام/حروف بدون مسافات.");
    }
    if (newPin !== confirmPin) {
        triggerHaptic('error');
        return alert("كلمتا المرور غير متطابقتين!");
    }
    if (String(currentChildDataCache?.pin || '') === newPin) {
        triggerHaptic('warning');
        return alert("ده نفس كود الدخول الحالي الخاص بك!");
    }

    setButtonLoading(btn, true, "جاري إرسال الطلب...");
    try {
        let dupSnap = await getDocs(query(collection(db, "Children"), where("pin", "==", newPin)));
        if (dupSnap.empty && /^\d+$/.test(newPin)) {
            dupSnap = await getDocs(query(collection(db, "Children"), where("pin", "==", Number(newPin))));
        }
        if (!dupSnap.empty) {
            triggerHaptic('error');
            return alert("الكود ده مستخدم لبطل تاني! جرب تكتب كود تاني مميز.");
        }

        const pendingSnap = await getDocs(query(collection(db, "PasswordRequests"), where("childId", "==", currentChildId), where("status", "==", "pending")));
        if (!pendingSnap.empty) {
            triggerHaptic('warning');
            return alert("عندك طلب تغيير كلمة مرور معلق بالفعل ومستني موافقة القائد الأعلى! ⏳");
        }

        await addDoc(collection(db, "PasswordRequests"), {
            childId: currentChildId,
            childName: currentChildName || '',
            team: currentChildTeam || 'بدون فريق',
            currentPin: String(currentChildDataCache?.pin || ''),
            requestedPin: newPin,
            reason,
            status: 'pending',
            timestamp: new Date()
        });
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        if (statusEl) {
            statusEl.innerText = `✅ تم إرسال طلب تغيير كلمة المرور إلى (${newPin}) للقائد الأعلى بنجاح!`;
            statusEl.style.display = 'block';
        }
        if (document.getElementById('pref-new-pin-input')) document.getElementById('pref-new-pin-input').value = '';
        if (document.getElementById('pref-confirm-pin-input')) document.getElementById('pref-confirm-pin-input').value = '';
        if (document.getElementById('pref-pin-reason-input')) document.getElementById('pref-pin-reason-input').value = '';
    } catch (e) {
        triggerHaptic('error');
        alert("تعذر إرسال الطلب: " + (e?.message || "حاول مرة أخرى"));
    } finally {
        setButtonLoading(btn, false);
    }
});

window.showPrefsHub = function() {
    ensureChildRemindersCompleteBeforeExit(() => {
        clearAllPressedStates(true);
        const hub = document.getElementById('prefs-hub');
        if (hub) hub.style.display = 'flex';
        document.querySelectorAll('#preferences-modal .prefs-subview').forEach(el => {
            el.style.display = 'none';
        });
        resetModalScroll(preferencesModal);
    });
};

window.openPrefsSubView = function(subId) {
    triggerHaptic('open');
    clearAllPressedStates(true);
    const hub = document.getElementById('prefs-hub');
    if (hub) hub.style.display = 'none';
    document.querySelectorAll('#preferences-modal .prefs-subview').forEach(el => {
        el.style.display = 'none';
    });
    const target = document.getElementById(subId);
    if (target) target.style.display = 'block';
    if (subId === 'prefs-sub-reminders') syncChildReminderPrefsUI();
    else if (subId === 'prefs-sub-account') loadChildAccountPrefsUI();
    resetModalScroll(preferencesModal);
};

document.querySelectorAll('.prefs-trigger-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (!preferencesModal) return;
        triggerHaptic('open');
        syncPrefsUI();
        showPrefsHub();
        showShineModal(preferencesModal);
    });
});
if (prefsLogoutBtn && preferencesModal) {
    prefsLogoutBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        closeShineModal(preferencesModal, () => {
            logoutUser();
        });
    });
}
if (closePrefsBtn && preferencesModal) {
    closePrefsBtn.addEventListener('click', () => {
        ensureChildRemindersCompleteBeforeExit(() => closeShineModal(preferencesModal));
    });
}

if (prefMasterToggle) {
    prefMasterToggle.addEventListener('click', () => {
        triggerHaptic('tap');
        shinePrefs.masterEnabled = !shinePrefs.masterEnabled;
        saveShinePrefs(); syncPrefsUI(); ShineAudio.updateSettings();
        if (shinePrefs.masterEnabled) ShineAudio.playBell();
    });
}
if (prefBgmToggle) {
    prefBgmToggle.addEventListener('click', () => {
        triggerHaptic('tap');
        shinePrefs.bgmEnabled = !shinePrefs.bgmEnabled;
        saveShinePrefs(); syncPrefsUI(); ShineAudio.updateSettings();
    });
}
if (prefBgmVol) {
    prefBgmVol.addEventListener('input', (e) => {
        shinePrefs.bgmVolume = parseInt(e.target.value, 10) || 0;
        if (prefBgmVolVal) prefBgmVolVal.innerText = `${shinePrefs.bgmVolume}%`;
        saveShinePrefs(); ShineAudio.updateSettings();
    });
}
if (prefBellToggle) {
    prefBellToggle.addEventListener('click', () => {
        triggerHaptic('tap');
        shinePrefs.bellEnabled = !shinePrefs.bellEnabled;
        saveShinePrefs(); syncPrefsUI();
        if (shinePrefs.bellEnabled && shinePrefs.masterEnabled) ShineAudio.playBell(true);
    });
}
if (prefFxToggle) {
    prefFxToggle.addEventListener('click', () => {
        triggerHaptic('tap');
        shinePrefs.fxEnabled = !shinePrefs.fxEnabled;
        saveShinePrefs(); syncPrefsUI();
        if (shinePrefs.fxEnabled && shinePrefs.masterEnabled) ShineAudio.playGiftChime(true);
    });
}
if (prefFxVol) {
    prefFxVol.addEventListener('input', (e) => {
        shinePrefs.fxVolume = parseInt(e.target.value, 10) || 0;
        if (prefFxVolVal) prefFxVolVal.innerText = `${shinePrefs.fxVolume}%`;
        saveShinePrefs(); ShineAudio.updateSettings();
    });
}
if (testBellBtn) {
    testBellBtn.addEventListener('click', () => { triggerHaptic('festiveTap'); ShineAudio.playBell(true); });
}
if (testFxBtn) {
    testFxBtn.addEventListener('click', () => { triggerHaptic('celebration'); ShineAudio.playTaskSuccess(true); });
}
if (themeDarkBtn) {
    themeDarkBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        shinePrefs.theme = 'dark';
        saveShinePrefs(); applyThemeAndSnowPrefs(); syncPrefsUI();
    });
}
if (themeLightBtn) {
    themeLightBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        shinePrefs.theme = 'light';
        saveShinePrefs(); applyThemeAndSnowPrefs(); syncPrefsUI();
    });
}
if (prefSnowToggle) {
    prefSnowToggle.addEventListener('click', () => {
        triggerHaptic('tap');
        shinePrefs.snowEnabled = !shinePrefs.snowEnabled;
        saveShinePrefs(); applyThemeAndSnowPrefs(); syncPrefsUI();
    });
}
if (prefVibrationToggle) {
    prefVibrationToggle.addEventListener('click', () => {
        shinePrefs.vibrationEnabled = shinePrefs.vibrationEnabled === false;
        saveShinePrefs(); syncPrefsUI();
        if (shinePrefs.vibrationEnabled) triggerHaptic('celebration', true);
    });
}
document.getElementById('anim-mode-full')?.addEventListener('click', () => {
    triggerHaptic('tap');
    shinePrefs.animationMode = 'full';
    saveShinePrefs(); applyThemeAndSnowPrefs(); syncPrefsUI();
});
document.getElementById('anim-mode-med')?.addEventListener('click', () => {
    triggerHaptic('tap');
    shinePrefs.animationMode = 'medium';
    saveShinePrefs(); applyThemeAndSnowPrefs(); syncPrefsUI();
});
document.getElementById('anim-mode-off')?.addEventListener('click', () => {
    triggerHaptic('tap');
    shinePrefs.animationMode = 'off';
    saveShinePrefs(); applyThemeAndSnowPrefs(); syncPrefsUI();
});

const handleBgmTrackClick = (trackKey, btnId) => {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.addEventListener('click', () => {
        triggerHaptic('festiveTap');
        shinePrefs.bgmTrack = trackKey;
        saveShinePrefs();
        syncPrefsUI();
        ShineAudio.updateSettings(true);
    });
};
handleBgmTrackClick('deck_the_halls', 'bgm-track-deck');
handleBgmTrackClick('silent_night', 'bgm-track-silent');
handleBgmTrackClick('jingle_bells', 'bgm-track-jingle');
handleBgmTrackClick('o_christmas_tree', 'bgm-track-tree');

const handleTouchPrefClick = (type, btnId) => {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.addEventListener('click', () => {
        triggerHaptic(type === 'off' ? 'tap' : 'sparkle');
        shinePrefs.touchParticleType = type;
        saveShinePrefs();
        syncPrefsUI();
        if (type !== 'off') {
            const rect = btn.getBoundingClientRect();
            spawnTouchParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, 10);
        }
    });
};
handleTouchPrefClick('snow', 'touch-fx-snow');
handleTouchPrefClick('stars', 'touch-fx-stars');
handleTouchPrefClick('both', 'touch-fx-both');
handleTouchPrefClick('off', 'touch-fx-off');

// إغلاق التنبيهات البسيطة بالضغط خارجها فقط، أما الظرف فلا يغلق حتى يُفتح ويُستلم، والصفحات الكاملة تغلق من زرها فقط
const envelopePopupModal = document.getElementById('envelope-popup-modal');
if (envelopePopupModal) {
    envelopePopupModal.addEventListener('click', (e) => {
        if (e.target === envelopePopupModal) {
            triggerHaptic('envelopeShake', true);
            const content = envelopePopupModal.querySelector('.envelope-modal-content');
            if (content) {
                content.classList.remove('env-attention-shake');
                void content.offsetWidth;
                content.classList.add('env-attention-shake');
            }
            ShineAudio.playBell(true);
        }
    });
}
const weeklyReminderModalEl = document.getElementById('weekly-reminder-modal');
if (weeklyReminderModalEl) {
    weeklyReminderModalEl.addEventListener('click', (e) => {
        if (e.target === weeklyReminderModalEl) {
            triggerHaptic('envelopeShake', true);
            const card = document.getElementById('weekly-reminder-card');
            if (card) {
                card.classList.remove('env-attention-shake');
                void card.offsetWidth;
                card.classList.add('env-attention-shake');
            }
            ShineAudio.playBell(true);
        }
    });
}
if (customAlertModal) {
    customAlertModal.addEventListener('click', (e) => {
        if (e.target === customAlertModal) {
            const cancelBtn = document.getElementById('custom-alert-cancel-btn');
            if (!cancelBtn || cancelBtn.style.display === 'none') {
                closeShineModal(customAlertModal);
            }
        }
    });
}

document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        triggerHaptic('tap');
        clearAllPressedStates(true);
        const clickedBtn = e.currentTarget;
        const parent = clickedBtn.closest('.leader-tabs');
        parent.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        const section = parent.parentElement;
        section.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
        clickedBtn.classList.add('active'); 
        const targetId = clickedBtn.dataset.target;
        document.getElementById(targetId).style.display = 'block';
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (targetId === 'super-tab-usage') {
            loadSuperUsage();
        }
    });
});

// منع قائمة النسخ والتحديد عند الضغط المطول على الشاشة (مثل التطبيقات الأصلية)
document.addEventListener('contextmenu', (e) => {
    const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
    }
});

// تفاعل فوري بالضغط لكل العناصر والأيقونات مع تحرير تلقائي يمنع تعليق حالة الضغط بعد الخروج
document.addEventListener('pointerdown', (e) => {
    ShineAudio.unlock();
    const isRangeInput = !!e.target.closest('input[type="range"]');
    const tapBtn = e.target.closest('button, .tab-btn, .prefs-tab-btn, .prefs-subtab-btn, .store-tab-btn, .inv-tab-btn, .festive-card, .admin-hub-card, .icon-btn, .task-btn, .picker-row, .child-manage-card');
    if (tapBtn && !tapBtn.disabled && !isRangeInput) {
        triggerHaptic(tapBtn.closest('.festive-card, .admin-hub-card') ? 'festiveTap' : 'tap');
        const hasOwnSound = !!tapBtn.closest('[data-own-sound="1"], .task-btn, .buy-btn, .approve-btn, #env-btn, #notif-btn, #leader-notif-btn, #submit-task-btn, #donate-btn, #test-bell-btn, #test-fx-btn');
        if (!hasOwnSound) {
            ShineAudio.playBell();
        }
    }
    if (isRangeInput) return;
    const pressTarget = e.target.closest('button:not(:disabled), .tab-btn:not(:disabled), .prefs-tab-btn, .prefs-subtab-btn, .store-tab-btn, .inv-tab-btn, .festive-card, .admin-hub-card, .icon-btn:not(:disabled), .task-btn:not(:disabled), .buy-btn:not(:disabled), .approve-btn:not(:disabled), .reject-btn:not(:disabled), .child-manage-card, .picker-row, .stat-card, .level-container, .leader-info-box, .task-card, .mini-task, .notif-item, .inventory-item, .lb-item');
    if (!pressTarget || pressTarget.disabled) return;
    clearAllPressedStates(false);
    activePressEl = pressTarget;
    pressStartX = e.clientX;
    pressStartY = e.clientY;
    if ((shinePrefs.animationMode || 'full') !== 'off') {
        pressTarget.classList.add('shine-pressed');
    }
    activePressTimer = setTimeout(() => clearAllPressedStates(false), 180);
});

document.addEventListener('pointermove', (e) => {
    if (activePressEl && Math.hypot(e.clientX - pressStartX, e.clientY - pressStartY) > 12) {
        clearAllPressedStates(false);
    }
});

document.addEventListener('pointerup', () => {
    const releasedEl = activePressEl;
    clearAllPressedStates(false);
    if (
        releasedEl &&
        releasedEl.isConnected &&
        !releasedEl.disabled &&
        !releasedEl.classList.contains('festive-card') &&
        (shinePrefs.animationMode || 'full') !== 'off'
    ) {
        releasedEl.classList.remove('pop-feedback');
        void releasedEl.offsetWidth;
        releasedEl.classList.add('pop-feedback');
        setTimeout(() => releasedEl.classList.remove('pop-feedback'), 290);
    }
});

document.addEventListener('pointercancel', () => clearAllPressedStates(false));
document.addEventListener('scroll', () => clearAllPressedStates(false), { capture: true, passive: true });
window.addEventListener('blur', () => clearAllPressedStates(true));
document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearAllPressedStates(true);
});
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (customAlertModal && customAlertModal.style.display === 'flex') {
        const cancelBtn = document.getElementById('custom-alert-cancel-btn');
        if (cancelBtn && cancelBtn.style.display !== 'none') cancelBtn.click();
        else closeShineModal(customAlertModal);
        return;
    }
    const envPopup = document.getElementById('envelope-popup-modal');
    if (envPopup && envPopup.style.display === 'flex') return;
    const weeklyModal = document.getElementById('weekly-reminder-modal');
    if (weeklyModal && weeklyModal.style.display === 'flex') return;
    const closableModalIds = [
        'picker-modal',
        'device-lock-modal',
        'child-profile-modal',
        'preferences-modal',
        'task-modal',
        'store-modal',
        'my-inventory-modal',
        'team-zone-modal',
        'leaderboard-modal',
        'notif-modal',
        'leader-notif-modal'
    ];
    for (const id of closableModalIds) {
        const el = document.getElementById(id);
        if (el && el.style.display === 'flex') {
            if (id === 'preferences-modal') {
                ensureChildRemindersCompleteBeforeExit(() => closeShineModal(el));
            } else {
                closeShineModal(el);
            }
            break;
        }
    }
});

// معالجة زر الرجوع الفعلي في الأندرويد لحماية نافذة التذكير الإلزامية وتاب المواعيد
if (window.Capacitor?.Plugins?.App?.addListener) {
    try {
        window.Capacitor.Plugins.App.addListener('backButton', ({ canGoBack }) => {
            const proofLb = document.getElementById('proof-lightbox');
            if (proofLb && proofLb.style.display === 'flex') { closeProofImageLightbox(); return; }
            if (customAlertModal && customAlertModal.style.display === 'flex') {
                const cancelBtn = document.getElementById('custom-alert-cancel-btn');
                if (cancelBtn && cancelBtn.style.display !== 'none') cancelBtn.click();
                else closeShineModal(customAlertModal);
                return;
            }
            const envPopup = document.getElementById('envelope-popup-modal');
            if (envPopup && envPopup.style.display === 'flex') return;
            const weeklyModal = document.getElementById('weekly-reminder-modal');
            if (weeklyModal && weeklyModal.style.display === 'flex') {
                triggerHaptic('envelopeShake', true);
                const card = document.getElementById('weekly-reminder-card');
                if (card) {
                    card.classList.remove('env-attention-shake');
                    void card.offsetWidth;
                    card.classList.add('env-attention-shake');
                }
                return;
            }
            if (preferencesModal && preferencesModal.style.display === 'flex') {
                const remSub = document.getElementById('prefs-sub-reminders');
                if (remSub && remSub.style.display !== 'none') {
                    window.showPrefsHub();
                    return;
                }
                const openSub = Array.from(document.querySelectorAll('#preferences-modal .prefs-subview')).find(s => s.style.display !== 'none');
                if (openSub) {
                    window.showPrefsHub();
                    return;
                }
                closeShineModal(preferencesModal);
                return;
            }
            const otherModalIds = ['picker-modal', 'device-lock-modal', 'child-profile-modal', 'task-modal', 'store-modal', 'my-inventory-modal', 'team-zone-modal', 'leaderboard-modal', 'notif-modal', 'leader-notif-modal'];
            for (const id of otherModalIds) {
                const el = document.getElementById(id);
                if (el && el.style.display === 'flex') {
                    closeShineModal(el);
                    return;
                }
            }
            if (!canGoBack) {
                window.Capacitor?.Plugins?.App?.minimizeApp?.();
            }
        });
    } catch {}
}
// تفعيل روابط ومشاركات صفحة التحميل وبوابة التطبيق
initPortalLinks();
const verTagEl = document.getElementById('app-version-tag');
if (verTagEl) verTagEl.innerText = "الإصدار " + APP_VERSION;

function cloudinaryThumb(url, w) {
    if (!url || typeof url !== 'string') return url;
    if (!url.includes('/upload/')) return url;
    return url.replace('/upload/', '/upload/w_' + (w || 600) + ',q_auto/');
}

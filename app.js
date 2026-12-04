import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { initializeFirestore, collection, getDocs, getDoc, addDoc, doc, updateDoc, increment, deleteDoc, query, where, writeBatch, arrayUnion, setDoc, onSnapshot, enableNetwork } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCPEMHuhGLlu-cFY8rbLRDni58dZcSjik",
    authDomain: "e3dadi-e3dadi.firebaseapp.com",
    projectId: "e3dadi-e3dadi",
    storageBucket: "e3dadi-e3dadi.firebasestorage.app",
    messagingSenderId: "503442611444",
    appId: "1:503442611444:web:19853f050ca70c763312a1"
};
const app = initializeApp(firebaseConfig);
const db = initializeFirestore(app, {
    experimentalAutoDetectLongPolling: true
});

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
    snowEnabled: true
};

function loadShinePrefs() {
    try {
        const rawV2 = localStorage.getItem(PREFS_STORAGE_KEY);
        if (rawV2) return { ...DEFAULT_PREFS, ...JSON.parse(rawV2) };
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

    // لحن كريسماس مبهج ودافئ بصوت مزدوج (ميلودي + باص هارموني): Deck the Halls + We Wish You a Merry Christmas
    const CHRISTMAS_MELODY = [
        // Deck the Halls (in C major — warm cheerful register)
        { f: 587.33, b: 196.00, d: 0.45 }, // D5 (G3 bass)
        { f: 523.25, b: 0,      d: 0.22 }, // C5
        { f: 493.88, b: 246.94, d: 0.34 }, // B4
        { f: 440.00, b: 0,      d: 0.34 }, // A4
        { f: 392.00, b: 196.00, d: 0.34 }, // G4
        { f: 440.00, b: 0,      d: 0.34 }, // A4
        { f: 493.88, b: 246.94, d: 0.34 }, // B4
        { f: 392.00, b: 196.00, d: 0.34 }, // G4
        { f: 440.00, b: 174.61, d: 0.22 }, // A4
        { f: 493.88, b: 0,      d: 0.22 }, // B4
        { f: 523.25, b: 261.63, d: 0.22 }, // C5
        { f: 440.00, b: 0,      d: 0.22 }, // A4
        { f: 493.88, b: 246.94, d: 0.48 }, // B4
        { f: 440.00, b: 0,      d: 0.22 }, // A4
        { f: 392.00, b: 196.00, d: 0.36 }, // G4
        { f: 369.99, b: 146.83, d: 0.36 }, // F#4
        { f: 392.00, b: 196.00, d: 0.72 }, // G4
        { f: 0,      b: 0,      d: 0.22 },

        // We Wish You a Merry Christmas (Joyful chorus)
        { f: 392.00, b: 196.00, d: 0.34 }, // G4
        { f: 523.25, b: 261.63, d: 0.34 }, // C5
        { f: 523.25, b: 0,      d: 0.18 }, // C5
        { f: 587.33, b: 0,      d: 0.18 }, // D5
        { f: 523.25, b: 261.63, d: 0.18 }, // C5
        { f: 493.88, b: 0,      d: 0.18 }, // B4
        { f: 440.00, b: 220.00, d: 0.36 }, // A4
        { f: 440.00, b: 0,      d: 0.34 }, // A4
        { f: 440.00, b: 174.61, d: 0.34 }, // A4
        { f: 587.33, b: 293.66, d: 0.34 }, // D5
        { f: 587.33, b: 0,      d: 0.18 }, // D5
        { f: 659.25, b: 0,      d: 0.18 }, // E5
        { f: 587.33, b: 293.66, d: 0.18 }, // D5
        { f: 523.25, b: 0,      d: 0.18 }, // C5
        { f: 493.88, b: 246.94, d: 0.36 }, // B4
        { f: 392.00, b: 196.00, d: 0.36 }, // G4
        { f: 392.00, b: 196.00, d: 0.34 }, // G4
        { f: 659.25, b: 261.63, d: 0.34 }, // E5
        { f: 659.25, b: 0,      d: 0.18 }, // E5
        { f: 698.46, b: 0,      d: 0.18 }, // F5
        { f: 659.25, b: 261.63, d: 0.18 }, // E5
        { f: 587.33, b: 0,      d: 0.18 }, // D5
        { f: 523.25, b: 261.63, d: 0.36 }, // C5
        { f: 440.00, b: 220.00, d: 0.36 }, // A4
        { f: 392.00, b: 196.00, d: 0.18 }, // G4
        { f: 392.00, b: 0,      d: 0.18 }, // G4
        { f: 440.00, b: 174.61, d: 0.34 }, // A4
        { f: 587.33, b: 293.66, d: 0.34 }, // D5
        { f: 493.88, b: 196.00, d: 0.34 }, // B4
        { f: 523.25, b: 261.63, d: 0.85 }, // C5
        { f: 0,      b: 0,      d: 0.40 }
    ];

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
            bgmFilter.frequency.value = 2600;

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
            ? (Math.max(0, Math.min(100, shinePrefs.bgmVolume)) / 100) * 0.50
            : 0;
        const fxTarget = shinePrefs.masterEnabled
            ? (Math.max(0, Math.min(100, shinePrefs.fxVolume)) / 100) * 0.62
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
        gain.gain.linearRampToValueAtTime(vol, startTime + Math.min(0.022, duration * 0.18));
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.08, duration));

        osc.connect(gain);
        gain.connect(dest);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.06);
    }

    function scheduleBgmStep() {
        if (!ctx || !shinePrefs.masterEnabled || !shinePrefs.bgmEnabled || document.hidden) return;
        if (ctx.state !== 'running') return;
        while (nextNoteTime < ctx.currentTime + 0.35) {
            const note = CHRISTMAS_MELODY[noteStep % CHRISTMAS_MELODY.length];
            if (note.f > 0) {
                playTone(note.f, nextNoteTime, note.d * 0.96, 0.48, 'triangle', bgmGain);
                playTone(note.f * 2, nextNoteTime + 0.008, note.d * 0.72, 0.14, 'sine', bgmGain);
            }
            if (note.b && note.b > 0) {
                playTone(note.b, nextNoteTime, Math.max(0.55, note.d * 1.6), 0.36, 'sine', bgmGain);
            }
            nextNoteTime += note.d;
            noteStep++;
        }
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

    function updateSettings() {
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
        // نغمة سريعة مميزة عند فتح المهمة (بدون صوت الجرس العام)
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

    return { unlock, startBgm, stopBgm, updateSettings, playBell, playTaskOpen, playTaskSuccess, playGiftChime, playErrorTone };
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
        okBtn.onclick = () => { customAlertModal.style.display = 'none'; };
    }
    const cancelBtn = document.getElementById('custom-alert-cancel-btn');
    if (cancelBtn) cancelBtn.style.display = 'none';
    customAlertModal.style.display = 'flex';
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
            customAlertModal.style.display = 'none';
            cancelBtn.style.display = 'none';
            okBtn.innerText = 'حسناً';
            okBtn.onclick = () => { customAlertModal.style.display = 'none'; };
            cancelBtn.onclick = null;
            resolve(result);
        };

        okBtn.onclick = () => cleanup(true);
        cancelBtn.onclick = () => cleanup(false);
        customAlertModal.style.display = 'flex';
    });
}

if (customAlertBtn && customAlertModal) {
    customAlertBtn.onclick = () => { customAlertModal.style.display = 'none'; };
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
    modalEl.querySelectorAll('[id$="-list"], [id$="-items"], #profile-content').forEach(el => {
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

async function smartScanDocument(file, maxDim = 1600, targetMaxBytes = 350 * 1024) {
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

        // تطبيق فلتر الماسح الذكي لتوضيح خط اليد
        enhanceHandwritingContrast(ctx, width, height);

        const tryFormats = [
            { type: 'image/webp', quality: 0.82, ext: 'webp' },
            { type: 'image/webp', quality: 0.70, ext: 'webp' },
            { type: 'image/jpeg', quality: 0.80, ext: 'jpg' },
            { type: 'image/jpeg', quality: 0.65, ext: 'jpg' }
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
    if (typeof confetti === 'function') {
        confetti({
            particleCount: 100,
            spread: 70,
            origin: { y: 0.6 }
        });
    }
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

// --- 1. إدارة الجلسة ---
function saveSession(role, data) { localStorage.setItem('shine_session', JSON.stringify({ role, data })); }
function clearSession() { localStorage.removeItem('shine_session'); }

async function loadSettings() {
    try {
        const res = await fetch(`https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/Settings?pageSize=10`);
        if (res.ok) {
            const json = await res.json();
            const docs = Array.isArray(json.documents) ? json.documents : [];
            const cfgDoc = docs.find(d => typeof d.name === 'string' && d.name.endsWith('/Config'));
            const pinVal = cfgDoc?.fields?.superAdminPin?.stringValue;
            if (pinVal) {
                superAdminPin = pinVal;
                return;
            }
        }
    } catch {}
    try {
        const snap = await getDoc(doc(db, "Settings", "Config"));
        if (snap.exists() && snap.data().superAdminPin) superAdminPin = snap.data().superAdminPin;
    } catch (e) {
        console.warn("Settings load skipped:", e.message || e);
    }
}

// --- 2. الإشعارات والأرشيف والتنظيف ---
async function createNotification(childId, message) {
    const coll = collection(db, "Notifications");
    await addDoc(coll, { childId, message, read: false, timestamp: new Date() });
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
        const nowMs = Date.now();
        const sSnap = await getDocs(collection(db, "Submissions"));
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
        const aSnap = await getDocs(collection(db, "Archives"));
        for (const d of aSnap.docs) {
            const archMs = toMillis(d.data().timestamp);
            if (!archMs) continue;
            const diffDays = (nowMs - archMs) / (1000 * 60 * 60 * 24);
            if (diffDays > 7) await deleteDoc(d.ref);
        }
    } catch (e) {
        console.warn("Cleanup skipped:", e.message || e);
    }
}

async function checkEnvelopes() {
    try {
        const q = query(collection(db, "Envelopes"), where("childId", "==", currentChildId), where("read", "==", false));
        const snap = await getDocs(q);
        if (snap.size > 0) { envBadge.innerText = snap.size; envBadge.style.display = 'block'; } else { envBadge.style.display = 'none'; }
    } catch (e) {}
}

// Envelopes tab removed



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
                loginSuperAdmin();
                return;
            }
        } else if (type === 'leader') {
            if (pin === "104026") {
                currentLeaderTeam = "All";
                loginLeader();
                return;
            }
            const snap = await getDocs(query(collection(db, "Leaders"), where("pin", "==", pin)));
            if (!snap.empty) {
                currentLeaderTeam = snap.docs[0].data().team || "All";
                loginLeader();
                return;
            }
        }
        alert("كود غير صحيح!");
    } catch (e) {
        alert("تعذر الاتصال بقاعدة البيانات حالياً، تأكد من الإنترنت وحاول مرة أخرى.");
    }
};

async function autoLogin() {
    const safetyTimer = setTimeout(hideSplashScreen, 5000);
    let session = null;
    try {
        session = JSON.parse(localStorage.getItem('shine_session'));
    } catch {
        clearSession();
    }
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
                updateDoc(childRef, { lastLogin: new Date() }).catch(() => {});
                populateChildData(snap.data()); showSection('dashboard'); loadChildTasks(); checkUnreadNotifications(); checkEnvelopes(); checkLiveUpdateForChild();
                setupRealtimeListeners();
                clearTimeout(safetyTimer);
                hideSplashScreen();
                return;
            }
        } else if (session.role === 'leader') {
            currentLeaderTeam = session.data.team;
            loginLeader();
            clearTimeout(safetyTimer);
            hideSplashScreen();
            return;
        } else if (session.role === 'super') {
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
    if (!pin) return alert("ادخل رقمك السري!");
    setButtonLoading(loginBtn, true, "جاري التحقق...");
    errorMsg.style.display = 'none';
    try {
        if (navigator.onLine !== false) await enableNetwork(db).catch(() => {});
        if (!cachedLevelConfigs.length) await fetchLevelConfigs();
        const querySnapshot = await getDocs(collection(db, "Children"));
        let foundChild = null;
        querySnapshot.forEach((docSnap) => {
            if (String(docSnap.data().pin ?? '').trim() === String(pin).trim()) {
                foundChild = docSnap.data();
                currentChildId = docSnap.id;
            }
        });
        
        if (foundChild) {
            saveSession('child', { id: currentChildId });
            await updateDoc(doc(db, "Children", currentChildId), { lastLogin: new Date() }).catch(() => {});
            populateChildData(foundChild);
            showSection('dashboard'); loadChildTasks(); checkUnreadNotifications(); checkEnvelopes(); checkLiveUpdateForChild();
            setupRealtimeListeners();
        } else {
            errorMsg.innerText = "الرقم السري غير موجود!"; errorMsg.style.display = 'block';
        }
    } catch (error) {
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
    currentChildName = data.name; currentChildTeam = data.team || "بدون فريق";
    welcomeName.innerText = `أهلاً بك يا ${data.name}!`;
    const xp = data.xp || 0; currentChildCoins = data.coins || 0;
    const { level, progress, xpStep } = calculateLevelForChild(xp, currentChildTeam, data.pin, data.name);
    xpValue.innerText = xp; coinsValue.innerText = currentChildCoins; levelValue.innerText = level;
    progressBar.style.width = `${Math.min(100, (progress / xpStep) * 100)}%`;
    document.getElementById('xp-needed').innerText = `فاضل ${xpStep - progress} 🌟 للمستوى ${level + 1}`;
    
    if (childTeamDisplay) childTeamDisplay.innerText = currentChildTeam;
    if (currentChildTeam !== "بدون فريق") {
        getDocs(query(collection(db, "Teams"), where("name", "==", currentChildTeam))).then(snap => {
            if (!snap.empty) { 
                currentChildTeamId = snap.docs[0].id; 
                currentTeamCoins = snap.docs[0].data().teamCoins || 0; 
                childLeaderName.innerText = snap.docs[0].data().leaderName || "غير محدد"; 
                if (childTeamDisplay) childTeamDisplay.innerText = currentChildTeam;
            }
        }).catch(() => {});
    } else {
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

window.logoutUser = async () => {
    const confirmed = await shineConfirm("متأكد إنك عايز تسجل خروجك؟");
    if (!confirmed) return;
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
function cleanupRealtimeListeners() {
    childListenerUnsubs.forEach(u => { try { if (typeof u === 'function') u(); } catch {} });
    childListenerUnsubs = [];
}

async function setupRealtimeListeners() {
    cleanupRealtimeListeners();
    if (!currentChildId) return;

    childListenerUnsubs.push(
        onSnapshot(query(collection(db, "Notifications"), where("childId", "==", currentChildId), where("read", "==", false)), (snap) => {
            if (snap.size > 0) {
                notifBadge.innerText = snap.size;
                notifBadge.style.display = 'block';
            } else {
                notifBadge.style.display = 'none';
            }
        }, () => {})
    );

    childListenerUnsubs.push(
        onSnapshot(query(collection(db, "Envelopes"), where("childId", "==", currentChildId), where("read", "==", false)), (snap) => {
            if (envBadge) {
                if (snap.size > 0) {
                    envBadge.innerText = snap.size;
                    envBadge.style.display = 'block';
                } else {
                    envBadge.style.display = 'none';
                }
            }
        }, () => {})
    );

    childListenerUnsubs.push(
        onSnapshot(doc(db, "Children", currentChildId), (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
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
                }
                const xp = data.xp || 0;
                currentChildCoins = data.coins || 0;
                const { level, progress, xpStep } = calculateLevelForChild(xp, currentChildTeam, data.pin, data.name || currentChildName);
                xpValue.innerText = xp;
                coinsValue.innerText = currentChildCoins;
                levelValue.innerText = level;
                progressBar.style.width = `${Math.min(100, (progress / xpStep) * 100)}%`;
                const xpNeededEl = document.getElementById('xp-needed');
                if (xpNeededEl) xpNeededEl.innerText = `فاضل ${xpStep - progress} 🌟 للمستوى ${level + 1}`;
            }
        }, () => {})
    );
}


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
    notifModal.style.display = 'flex';
    resetModalScroll(notifModal);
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
closeNotifBtn.addEventListener('click', () => notifModal.style.display = 'none');

async function loadChildTasks() {
    tasksContainer.innerHTML = SPINNER_HTML;
    try {
    const today = new Date(); today.setHours(0,0,0,0);
    const [subSnap, tasksSnap, childSnap] = await Promise.all([
        getDocs(query(collection(db, "Submissions"), where("childId", "==", currentChildId))),
        getDocs(collection(db, "Tasks")),
        getDoc(doc(db, "Children", currentChildId))
    ]);
    const childData = childSnap.exists() ? childSnap.data() : {};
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
                ShineAudio.playTaskOpen();
                selectedTaskId = doc.id; selectedTaskName = data.name; selectedTaskXp = taskXpVal; selectedTaskCoins = taskCoinsVal;
                modalTaskName.innerText = selectedTaskName; taskModal.style.display = 'flex'; resetModalScroll(taskModal);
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
    if (taskModal) taskModal.style.display = 'none';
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
        } catch {
            if (scannerSizeInfo) scannerSizeInfo.innerText = "جاهز للرفع ✅";
        }
    });
}

closeModalBtn.addEventListener('click', closeTaskModalCleanly);

submitTaskBtn.addEventListener('click', async () => {
    if (submitTaskBtn.disabled) return;
    const file = preprocessedScanFile || (photoInput.files && photoInput.files[0]);
    if (!file) return alert("لازم ترفع صورة!");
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
        ShineAudio.playTaskSuccess();
        triggerConfetti();
        alert("عاش! الصورة اترفعت بنجاح وبأعلى وضوح.");
        closeTaskModalCleanly();
        checkUnreadNotifications();
        loadChildTasks();
    } catch (error) {
        ShineAudio.playErrorTone();
        alert("حصل خطأ: " + error.message);
    } finally {
        setButtonLoading(submitTaskBtn, false);
    }
});

storeBtn.addEventListener('click', async () => {
    storeModal.style.display = 'flex';
    resetModalScroll(storeModal);
    storeItemsContainer.innerHTML = SPINNER_HTML;
    const teamStoreItemsEl = document.getElementById('team-store-items');
    if (teamStoreItemsEl) teamStoreItemsEl.innerHTML = SPINNER_HTML;
    try {
        const childSnap = await getDoc(doc(db, "Children", currentChildId));
        if (childSnap.exists()) { currentChildCoins = childSnap.data().coins || 0; coinsValue.innerText = currentChildCoins; }
        storeCoinsValue.innerText = currentChildCoins;

        // Load personal store items
        const q = await getDocs(collection(db, "StoreItems"));
        storeItemsContainer.innerHTML = q.empty ? emptyStateHtml("السوق الشخصي هيتملى قريباً، شد حيلك واجمع شوكولاتة! 🍫") : "";
        q.forEach(docSnap => {
            const data = docSnap.data();
            const div = document.createElement('div'); div.className = 'store-card';
            div.innerHTML = `<span>${escapeHtml(data.name)} - ${Number(data.price) || 0} شوكولاتة 🍫</span><button class="buy-btn" onclick="buyItem('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', ${Number(data.price) || 0}, this)">شراء</button>`;
            storeItemsContainer.appendChild(div);
        });

        // Load team store items
        const tq = await getDocs(collection(db, "TeamStoreItems"));
        if (teamStoreItemsEl) {
            teamStoreItemsEl.innerHTML = tq.empty ? emptyStateHtml("سوق الفرقة هيتملى قريباً، شدوا حيلكم واجمعوا شوكولاتة! 🍫") : "";
            tq.forEach(docSnap => {
                const data = docSnap.data();
                const div = document.createElement('div'); div.className = 'store-card';
                div.innerHTML = `<span>${escapeHtml(data.name)} - ${Number(data.price) || 0} شوكولاتة 🍫</span><button class="buy-btn" onclick="buyTeamItem('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', ${Number(data.price) || 0}, this)">طلب شراء</button>`;
                teamStoreItemsEl.appendChild(div);
            });
        }
        resetModalScroll(storeModal);
    } catch(e) { storeItemsContainer.innerHTML = "<p>خطأ: " + e.message + "</p>"; }
});
closeStoreBtn.addEventListener('click', () => storeModal.style.display = 'none');

window.switchStoreTab = (tab, btn) => {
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
    if (currentChildCoins < itemPrice) { ShineAudio.playErrorTone(); return alert("معكش شوكولاتة كفاية!"); }
    if (!(await shineConfirm(`شراء ${itemName} بـ ${itemPrice} شوكولاتة؟`))) return;
    setButtonLoading(btn, true, "جاري الشراء...");
    try {
        const freshChildSnap = await getDoc(doc(db, "Children", currentChildId));
        if (!freshChildSnap.exists()) { ShineAudio.playErrorTone(); return alert("حساب الطفل غير موجود!"); }
        const freshCoins = Number(freshChildSnap.data().coins) || 0;
        if (freshCoins < itemPrice) {
            currentChildCoins = freshCoins;
            coinsValue.innerText = currentChildCoins;
            storeCoinsValue.innerText = currentChildCoins;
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
        alert("تم الشراء!"); currentChildCoins = Math.max(0, freshCoins - itemPrice); coinsValue.innerText = currentChildCoins; storeCoinsValue.innerText = currentChildCoins; storeModal.style.display = 'none'; checkUnreadNotifications();
    } catch (error) { ShineAudio.playErrorTone(); alert("خطأ: " + escapeHtml(error.message)); }
    finally { setButtonLoading(btn, false); }
};

donateBtn.addEventListener('click', async () => {
    if (donateBtn.disabled) return;
    if (!currentChildId) return;
    const amount = parseInt(donateInput.value, 10);
    if (isNaN(amount) || amount <= 0) { ShineAudio.playErrorTone(); return alert("اكتب عدد شوكولاتة صحيح!"); }
    if (amount > currentChildCoins) { ShineAudio.playErrorTone(); return alert("معكش شوكولاتة كفاية!"); }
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
            ShineAudio.playErrorTone();
            return alert("مش منضم لفريق مسجل حالياً!");
        }
        const freshChildSnap = await getDoc(doc(db, "Children", currentChildId));
        if (!freshChildSnap.exists()) { ShineAudio.playErrorTone(); return alert("حساب الطفل غير موجود!"); }
        const freshCoins = Number(freshChildSnap.data().coins) || 0;
        if (freshCoins < amount) {
            currentChildCoins = freshCoins;
            coinsValue.innerText = currentChildCoins;
            ShineAudio.playErrorTone();
            return alert("معكش شوكولاتة كفاية!");
        }
        await updateDoc(doc(db, "Children", currentChildId), { coins: increment(-amount) });
        await updateDoc(doc(db, "Teams", targetTeamId), { teamCoins: increment(amount) });
        currentChildCoins = Math.max(0, freshCoins - amount); currentTeamCoins += amount;
        coinsValue.innerText = currentChildCoins; teamCoinsValue.innerText = currentTeamCoins; donateInput.value = "";
        await createLeaderNotification(`الطفل ${currentChildName} تبرع بـ ${amount} شوكولاتة للفريق.`, currentChildTeam);
        ShineAudio.playTaskSuccess();
        alert("عاش! شكراً لتبرعك للفريق. ❤️");
    } catch (error) { ShineAudio.playErrorTone(); alert("خطأ: " + escapeHtml(error.message)); }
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
            teamZoneBtn.click();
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
                ShineAudio.playTaskSuccess();
                alert("تمت الموافقة من الجميع! تم خصم المبلغ وإضافة الهدية لمستودع الفرقة.");
            } else {
                alert(`تم تسجيل موافقتك! (${currentVotes} من ${totalMembers}). بانتظار باقي الفريق.`);
            }
        } else {
            await updateDoc(purchaseRef, { status: "rejected" });
            const teamMembers = await getDocs(query(collection(db, "Children"), where("team", "==", pData.teamName)));
            for (const member of teamMembers.docs) {
                await createNotification(member.id, `تم رفض شراء ${pData.itemName} للفريق من قبل ${currentChildName}. ❌`);
            }
            await createLeaderNotification(`الطفل ${currentChildName} رفض شراء ${pData.itemName} لفريق ${pData.teamName}.`, pData.teamName);
            alert("تم رفض الشراء.");
        }
        teamZoneBtn.click();
    } catch (e) { ShineAudio.playErrorTone(); alert("خطأ: " + e.message); }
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
        if (storeModal) storeModal.style.display = 'none';
        ShineAudio.playTaskSuccess();
        alert("تم إرسال الطلب!");
        teamZoneBtn.click();
    } catch (error) { ShineAudio.playErrorTone(); alert("خطأ: " + escapeHtml(error.message)); }
    finally { setButtonLoading(btn, false); }
};

myInventoryBtn.addEventListener('click', async () => {
    myInventoryModal.style.display = 'flex';
    resetModalScroll(myInventoryModal);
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
closeMyInventoryBtn.addEventListener('click', () => myInventoryModal.style.display = 'none');

window.switchInvTab = (tab, btn) => {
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
    closeTeamInventoryBtn.addEventListener('click', () => teamInventoryModal.style.display = 'none');
}

leaderboardBtn.addEventListener('click', async () => {
    leaderboardModal.style.display = 'flex';
    resetModalScroll(leaderboardModal);
    myTeamName.innerText = currentChildTeam;
    childrenLbList.innerHTML = SPINNER_HTML;
    teamsLbList.innerHTML = SPINNER_HTML;
    try {
        const childrenSnap = await getDocs(collection(db, "Children"));
        let children = []; childrenSnap.forEach(d => children.push(d.data()));
        children.sort((a,b) => (b.xp||0) - (a.xp||0));
        childrenLbList.innerHTML = children.length === 0 ? emptyStateHtml("مفيش أطفال مسجلين لسه 🌟") : "";
        children.slice(0, 10).forEach((c, i) => {
            childrenLbList.innerHTML += `<div class="lb-item"><span>${i+1}. ${escapeHtml(c.name)}</span><strong>${Number(c.xp)||0} نجوم 🌟</strong></div>`;
        });

        const teamsSnap = await getDocs(collection(db, "Teams"));
        let teams = []; teamsSnap.forEach(d => teams.push(d.data()));
        teams.sort((a,b) => (b.totalXP||0) - (a.totalXP||0));
        teamsLbList.innerHTML = teams.length === 0 ? emptyStateHtml("مفيش فرق مسجلة لسه 🎄") : "";
        teams.forEach((t, i) => {
            teamsLbList.innerHTML += `<div class="lb-item"><span>${i+1}. ${escapeHtml(t.name)}</span><strong>${Number(t.totalXP)||0} نجوم 🌟</strong></div>`;
        });
        resetModalScroll(leaderboardModal);
    } catch(e) {
        childrenLbList.innerHTML = emptyStateHtml("تعذر التحميل حالياً 🔄"); teamsLbList.innerHTML = emptyStateHtml("تعذر التحميل حالياً 🔄");
    }
});
closeLeaderboardBtn.addEventListener('click', () => leaderboardModal.style.display = 'none');

teamZoneBtn.addEventListener('click', async () => {
    if (currentChildTeam === "بدون فريق") { alert("إنت لسه مش في فريق! اطلب من القائد يضيفك."); return; }
    teamZoneModal.style.display = 'flex';
    resetModalScroll(teamZoneModal);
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
});
closeTeamZoneBtn.addEventListener('click', () => teamZoneModal.style.display = 'none');


// --- 6. لوحة القائد ---
function loginLeader() {
    saveSession('leader', { team: currentLeaderTeam });
    showSection('leader'); runCleanup(); loadPendingTasks(); loadChildrenList(); loadLeaderPurchases(); checkLeaderNotifications(); loadLeaderArchive();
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
    leaderNotifModal.style.display = 'flex';
    resetModalScroll(leaderNotifModal);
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
closeLeaderNotifBtn.addEventListener('click', () => leaderNotifModal.style.display = 'none');

async function loadLeaderArchive() {
    leaderArchiveList.innerHTML = SPINNER_HTML;
    try {
        const snap = await getDocs(collection(db, "Archives"));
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
        const [pSnap, tpSnap, cSnap] = await Promise.all([
            getDocs(collection(db, "Purchases")),
            getDocs(query(collection(db, "TeamPurchases"), where("status", "==", "approved"))),
            getDocs(collection(db, "Children"))
        ]);
        const childTeamMap = {};
        cSnap.forEach(c => { childTeamMap[c.id] = c.data().team || ''; });

        let purchases = []; pSnap.forEach(d => purchases.push({ id: d.id, type: 'personal', ...d.data() }));
        let teamPurchases = []; tpSnap.forEach(d => teamPurchases.push({ id: d.id, type: 'team', ...d.data() }));

        let all = [...purchases, ...teamPurchases];
        if (currentLeaderTeam !== "All") {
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
        loadLeaderPurchases(); loadSuperPurchases();
    } catch (e) {
        alert("خطأ: " + e.message);
        setButtonLoading(btn, false);
    }
};

async function loadPendingTasks() {
    pendingList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "Submissions"));
        pendingList.innerHTML = ""; let count = 0;
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.status === "pending" && (currentLeaderTeam === "All" || data.team === currentLeaderTeam)) {
                count++;
                const dateStr = data.timestamp ? getDateStr(data.timestamp) : 'غير محدد';
                const card = document.createElement('div'); card.className = 'leader-card';
                const xpVal = Number.isFinite(Number(data.xpReward)) ? Number(data.xpReward) : 10;
                const coinsVal = Number.isFinite(Number(data.coinsReward)) ? Number(data.coinsReward) : 10;
                card.innerHTML = `
                    <h3>${escapeHtml(data.childName)} - ${escapeHtml(data.taskName)}</h3>
                    <p style="font-size:12px; color:var(--text-soft); margin:0 0 5px 0;">وقت الرفع: ${dateStr}</p>
                    <img src="${escapeHtml(data.photoURL)}" alt="إثبات المهمة">
                    <div class="action-btns">
                        <button class="approve-btn" onclick="approveTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', ${xpVal}, ${coinsVal}, '${escapeJsStr(data.taskName)}', this)">موافقة ✅</button>
                        <button class="reject-btn" onclick="rejectTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', '${escapeJsStr(data.taskName)}', this)">رفض ❌</button>
                    </div>`;
                pendingList.appendChild(card);
            }
        });
        if (count === 0) pendingList.innerHTML = emptyStateHtml("عاش! مفيش مهام مستنية المراجعة دلوقتي ✅");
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
            alert("تمت مراجعة هذه المهمة بالفعل!");
            loadPendingTasks(); loadSuperPendingTasks();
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
        ShineAudio.playTaskSuccess();
        triggerConfetti();
        alert("تمت الموافقة!"); loadPendingTasks(); loadSuperPendingTasks(); loadLeaderArchive(); loadSuperArchive();
    } catch (error) { alert("خطأ: " + error.message); }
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
            alert("تمت مراجعة هذه المهمة بالفعل!");
            loadPendingTasks(); loadSuperPendingTasks();
            return;
        }
        const subData = subSnap.data() || {};
        await updateDoc(subRef, { status: "rejected", timestamp: new Date() });
        await createNotification(childId, `تم رفض صورة مهمة (${taskName}). ❌`);
        await logToArchive("رفض مهمة", `تم رفض مهمة (${taskName}) للطفل ${subData.childName || ''}`, subData.team || "All");
        loadPendingTasks(); loadSuperPendingTasks(); loadLeaderArchive(); loadSuperArchive();
    } catch (error) { alert("خطأ: " + error.message); }
    finally {
        setButtonLoading(btn, false);
        rowBtns.forEach(b => { if (b !== btn) b.disabled = false; });
    }
};

async function loadChildrenList() {
    childrenList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "Children"));
        childrenList.innerHTML = "";
        let count = 0;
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


// --- 7. لوحة القائد الأعلى (كاملة) ---
function loginSuperAdmin() {
    saveSession('super', {});
    showSection('super'); runCleanup(); loadSuperPendingTasks(); loadSuperChildrenList(); loadSuperPurchases(); loadAvailableTasks(); loadAdminStore(); loadAdminTeams(); loadAdminTeamStore(); loadAdminLeaders(); loadSuperArchive(); loadImagesToDelete(); loadLevelConfigsList(); loadSiteConfigForAdmin();
    document.getElementById('new-super-pin').value = "";
}

async function loadSuperPendingTasks() {
    superPendingList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "Submissions"));
        superPendingList.innerHTML = ""; let count = 0;
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.status === "pending") {
                count++;
                const dateStr = data.timestamp ? getDateStr(data.timestamp) : 'غير محدد';
                const card = document.createElement('div'); card.className = 'leader-card';
                const xpVal = Number.isFinite(Number(data.xpReward)) ? Number(data.xpReward) : 10;
                const coinsVal = Number.isFinite(Number(data.coinsReward)) ? Number(data.coinsReward) : 10;
                card.innerHTML = `
                    <h3>${escapeHtml(data.childName)} - ${escapeHtml(data.taskName)}</h3>
                    <p style="font-size:12px; color:var(--text-soft); margin:0 0 5px 0;">وقت الرفع: ${dateStr}</p>
                    <img src="${escapeHtml(data.photoURL)}" alt="إثبات المهمة">
                    <div class="action-btns">
                        <button class="approve-btn" onclick="approveTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', ${xpVal}, ${coinsVal}, '${escapeJsStr(data.taskName)}', this)">موافقة ✅</button>
                        <button class="reject-btn" onclick="rejectTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', '${escapeJsStr(data.taskName)}', this)">رفض ❌</button>
                    </div>`;
                superPendingList.appendChild(card);
            }
        });
        if (count === 0) superPendingList.innerHTML = emptyStateHtml("عاش! مفيش مهام مستنية المراجعة دلوقتي ✅");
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
            getDocs(collection(db, "Purchases")),
            getDocs(query(collection(db, "TeamPurchases"), where("status", "==", "approved")))
        ]);
        let purchases = []; pSnap.forEach(d => purchases.push({ id: d.id, type: 'personal', ...d.data() }));
        let teamPurchases = []; tpSnap.forEach(d => teamPurchases.push({ id: d.id, type: 'team', ...d.data() }));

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
        const snap = await getDocs(collection(db, "Archives"));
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
                    <img src="${escapeHtml(img.url)}" alt="صورة مهمة قديمة" style="width:100px; height:100px; border-radius:5px; object-fit:cover; margin-bottom:5px;">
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
    childProfileModal.style.display = 'flex';
    resetModalScroll(childProfileModal);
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

window.saveChildData = async (childId, btn) => {
    if (btn && btn.disabled) return;
    const name = document.getElementById('edit-child-name').value.trim();
    const pin = document.getElementById('edit-child-pin').value.trim();
    const team = document.getElementById('edit-child-team').value.trim();
    const phone = document.getElementById('edit-child-phone').value.trim();
    const address = document.getElementById('edit-child-address').value.trim();
    const dob = document.getElementById('edit-child-dob').value.trim();

    if (!name || !pin) return alert("لازم تكتب الاسم والكود السري!");
    setButtonLoading(btn, true, "جاري الحفظ...");
    try {
        const allChildren = await getDocs(collection(db, "Children"));
        const duplicate = allChildren.docs.find(d => d.id !== childId && String(d.data().pin ?? '').trim() === pin);
        if (duplicate) {
            return alert("الكود السري ده مستخدم لطفل تاني بالفعل! اختر كوداً مختلفاً.");
        }
        await updateDoc(doc(db, "Children", childId), { name, pin, team, phone, address, dob });
        alert("تم حفظ التعديلات!");
        openChildProfile(childId, currentViewingChildMode);
        loadChildrenList(); loadSuperChildrenList();
    } catch(e) { alert("خطأ: " + e.message); }
    finally { setButtonLoading(btn, false); }
};

window.switchEnvSendMode = (mode, btn) => {
    const parent = btn.parentElement;
    parent.querySelectorAll('.env-mode-btn').forEach(b => {
        b.style.background = 'var(--btn-secondary-bg)';
        b.style.color = 'var(--btn-secondary-text)';
        b.classList.remove('active');
    });
    btn.style.background = mode === 'add' ? 'var(--xmas-green)' : (mode === 'sub' ? 'var(--xmas-red)' : 'var(--xmas-gold)');
    btn.style.color = mode === 'gold' ? '#000' : '#fff';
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
    const message = document.getElementById('env-message').value || "رسالة احتفالية من القائد 🎄";

    setButtonLoading(btn, true, "جاري الإرسال...");
    try {
        if (mode === 'item') {
            const selectEl = document.getElementById('env-store-item-select');
            const itemName = selectEl ? selectEl.value : '';
            if (!itemName) { setButtonLoading(btn, false); return alert("اختر هدية صالحة من المتجر!"); }

            await addDoc(collection(db, "Purchases"), {
                childId: childId,
                childName: "",
                team: "",
                itemName: itemName,
                price: 0,
                timestamp: new Date(),
                delivered: false
            });
            await addDoc(collection(db, "Envelopes"), {
                childId: childId,
                type: 'item',
                amount: 1,
                itemName: itemName,
                message: message,
                read: false,
                timestamp: new Date()
            });
            await createNotification(childId, `وصلتك هدية خاصة من القائد في ظرف الكريسماس: ${itemName}! 🎁`);
            alert("تم إرسال هدية المتجر للطفل في الظرف بنجاح!");
        } else {
            const pointType = document.getElementById('env-point-type').value;
            const rawAmount = parseInt(document.getElementById('env-point-amount').value, 10);
            if (isNaN(rawAmount) || rawAmount <= 0) { setButtonLoading(btn, false); return alert("اكتب عدد صحيح أكبر من صفر!"); }

            const finalAmount = mode === 'sub' ? -rawAmount : rawAmount;
            await addDoc(collection(db, "Envelopes"), {
                childId: childId,
                type: pointType,
                amount: finalAmount,
                message: message,
                read: false,
                timestamp: new Date()
            });
            const updateData = {}; updateData[pointType] = increment(finalAmount);
            await updateDoc(doc(db, "Children", childId), updateData);
            const childSnap = await getDoc(doc(db, "Children", childId));
            const childData = childSnap.exists() ? childSnap.data() : {};
            await logToArchive("تعديل نقاط", `تم ${finalAmount>0?'إضافة':'خصم'} ${Math.abs(finalAmount)} ${pointType} للطفل ${childData.name || ''}`, childData.team || "All");
            alert("تم إرسال الظرف الاحتفالي وتحديث النقط بنجاح!");
        }
        openChildProfile(childId, currentViewingChildMode); loadLeaderArchive(); loadSuperArchive();
    } catch(e) { alert("خطأ: " + e.message); }
    finally { setButtonLoading(btn, false); }
};
closeChildProfileBtn.addEventListener('click', () => childProfileModal.style.display = 'none');

deleteChildBtn.addEventListener('click', async () => {
    if (deleteChildBtn.disabled) return;
    if (!(await shineConfirm("هل أنت متأكد من مسح هذا الطفل نهائياً؟ لا يمكن التراجع!"))) return;
    setButtonLoading(deleteChildBtn, true, "جاري المسح...");
    try {
        await deleteDoc(doc(db, "Children", currentViewingChildId));
        alert("تم مسح الطفل بنجاح.");
        childProfileModal.style.display = 'none';
        loadChildrenList(); loadSuperChildrenList();
    } catch(e) { alert("خطأ: " + e.message); }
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
    pickerModal.style.display = 'flex';
    resetModalScroll(pickerModal);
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
    pickerCancelBtn.addEventListener('click', () => { pickerModal.style.display = 'none'; });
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
        pickerModal.style.display = 'none';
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
    if (!name || !leaderName) return alert("اكتب اسم الفرقة واسم القائد!");
    setButtonLoading(addTeamBtn, true, "جاري الحفظ...");
    try {
        if (editTeamId) { await updateDoc(doc(db, "Teams", editTeamId), { name, leaderName }); alert("تم تعديل الفرقة!"); }
        else { await addDoc(collection(db, "Teams"), { name, leaderName, totalXP: 0, teamCoins: 0 }); alert("تمت الإضافة!"); }
        resetTeamForm(); loadAdminTeams(); loadTeamsDropdown();
    } catch (error) { alert("خطأ: " + (error?.message || "تعذر الحفظ")); }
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
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const div = document.createElement('div'); div.className = "mini-task";
            div.innerHTML = `<span>${escapeHtml(data.name)} (القائد: ${escapeHtml(data.leaderName || 'غير محدد')})</span>
                             <div>
                                <button onclick="editTeam('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', '${escapeJsStr(data.leaderName||'')}')" style="color:var(--xmas-sky); border:none; background:none; cursor:pointer;">✏️</button>
                                <button onclick="deleteTeam('${escapeJsStr(docSnap.id)}')" style="color:var(--xmas-danger); border:none; background:none; cursor:pointer;">❌</button>
                             </div>`;
            adminTeamsList.appendChild(div);
        });
        loadTeamsDropdown();
    } catch (e) {
        adminTeamsList.innerHTML = emptyStateHtml("تعذر تحميل الفرق حالياً 🔄");
    }
}
window.deleteTeam = async (id) => {
    if (!(await shineConfirm("حذف الفرقة؟"))) return;
    try { await deleteDoc(doc(db, "Teams", id)); loadAdminTeams(); }
    catch (e) { alert("خطأ أثناء الحذف: " + e.message); }
};

async function loadTeamsDropdown() {
    const select = document.getElementById('new-child-team');
    try {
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

    if (!name || !pin) return alert("لازم تكتب الاسم والكود!");
    setButtonLoading(addChildBtn, true, "جاري الإضافة...");
    try {
        const existingSnap = await getDocs(collection(db, "Children"));
        const duplicate = existingSnap.docs.find(d => String(d.data().pin ?? '').trim() === pin);
        if (duplicate) {
            return alert("الكود السري ده مستخدم لطفل تاني بالفعل! اختر كوداً مختلفاً.");
        }
        await addDoc(collection(db, "Children"), { name, pin, team, dob, phone, address, xp: 0, coins: 0 });
        alert("تمت إضافة الطفل بنجاح!");
        document.getElementById('new-child-name').value = ""; document.getElementById('new-child-pin').value = "";
        document.getElementById('new-child-dob').value = ""; document.getElementById('new-child-phone').value = "";
        document.getElementById('new-child-address').value = "";
        loadSuperChildrenList();
    } catch(e) { alert("خطأ: " + e.message); }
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
    if (!name || isNaN(price) || price < 0) return alert("اكتب الاسم والسعر الصحيح!");
    setButtonLoading(addStoreItemBtn, true, "جاري الحفظ...");
    try {
        if (editStoreId) { await updateDoc(doc(db, "StoreItems", editStoreId), { name, price }); alert("تم التعديل!"); }
        else { await addDoc(collection(db, "StoreItems"), { name, price }); alert("تمت الإضافة!"); }
        resetStoreForm(); loadAdminStore();
    } catch (error) { alert("خطأ: " + (error?.message || "تعذر الحفظ")); }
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
    try { await deleteDoc(doc(db, "StoreItems", id)); loadAdminStore(); }
    catch (e) { alert("خطأ أثناء الحذف: " + e.message); }
};

const addTeamStoreItemBtn = document.getElementById('add-team-store-item-btn');
addTeamStoreItemBtn.addEventListener('click', async () => {
    if (addTeamStoreItemBtn.disabled) return;
    const name = document.getElementById('new-team-item-name').value.trim();
    const price = parseInt(document.getElementById('new-team-item-price').value, 10);
    if (!name || isNaN(price) || price < 0) return alert("اكتب الاسم والسعر الصحيح!");
    setButtonLoading(addTeamStoreItemBtn, true, "جاري الحفظ...");
    try {
        if (editTeamStoreId) { await updateDoc(doc(db, "TeamStoreItems", editTeamStoreId), { name, price }); alert("تم التعديل!"); }
        else { await addDoc(collection(db, "TeamStoreItems"), { name, price }); alert("تمت الإضافة!"); }
        resetTeamStoreForm(); loadAdminTeamStore();
    } catch (error) { alert("خطأ: " + (error?.message || "تعذر الحفظ")); }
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
    try { await deleteDoc(doc(db, "TeamStoreItems", id)); loadAdminTeamStore(); }
    catch (e) { alert("خطأ أثناء الحذف: " + e.message); }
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
                        draftUpdatedAt: f.draftUpdatedAt?.stringValue || f.draftUpdatedAt?.timestampValue || ""
                    };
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

        if (!isValidApkInputUrl(draftApkUrl)) {
            return alert("من فضلك اكتب رابط APK صحيح يبدأ بـ https:// أو ./shine.apk");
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
                draftUpdatedAt: new Date().toISOString()
            }, { merge: true });
            try { localStorage.removeItem('shine_site_config_cache'); } catch {}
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

        if (!liveApkUrl) {
            return alert("من فضلك ضع رابط ملف الـ APK (أو اضغط جلب آخر APK من GitHub) قبل النشر للشباب.");
        }
        if (!isValidApkInputUrl(liveApkUrl)) {
            return alert("من فضلك اكتب رابط APK صحيح يبدأ بـ https:// أو ./shine.apk");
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
                updatedAt: nowIso
            };
            await setDoc(doc(db, "Settings", "SiteConfig"), payload, { merge: true });
            updateLiveStatusBox(payload);
            try {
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
        "Archives", "Images_To_Delete", "Settings"
    ];

    const SPARK_STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024; // 1 GiB
    const SPARK_DAILY_READS = 50000;
    const SPARK_DAILY_WRITES = 20000;
    const SPARK_DAILY_DELETES = 20000;

    let totalDocs = 0;
    let totalFirestoreBytes = 0;
    let activeSubmissionImages = 0;
    let pendingDeleteImages = 0;
    const encoder = new TextEncoder();

    let firebaseError = null;
    try {
        const snaps = await Promise.all(collectionsToMeasure.map(name => getDocs(collection(db, name))));
        snaps.forEach((snap, idx) => {
            const collName = collectionsToMeasure[idx];
            snap.forEach(docSnap => {
                totalDocs++;
                const data = docSnap.data();
                // Estimate document storage: serialized JSON UTF-8 bytes + ~64 bytes Firestore key/metadata overhead
                totalFirestoreBytes += encoder.encode(JSON.stringify(data)).length + docSnap.id.length + 64;
                if (collName === "Submissions" && data.photoURL) activeSubmissionImages++;
                if (collName === "Images_To_Delete" && data.url) pendingDeleteImages++;
            });
        });
    } catch (e) {
        firebaseError = e.message;
    }

    let cloudinaryData = null;
    let cloudinaryFetchError = null;
    try {
        const res = await fetch('/api/usage');
        if (!res.ok) throw new Error('Not available on static hosting');
        const json = await res.json();
        cloudinaryData = json.cloudinary;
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
        const scanReadsUsed = Math.max(totalDocs, collectionsToMeasure.length);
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
                        (هذا الفحص استهلك ${scanReadsUsed} قراءة. لمتابعة الرصيد التراكمي لكل الأجهزة افتح لوحة Firebase).
                    </div>
                </div>
                <a class="usage-link" href="https://console.firebase.google.com/project/e3dadi-e3dadi/usage" target="_blank" rel="noopener noreferrer">فتح تقرير استهلاك Firebase الرسمي ↗</a>
            </div>`;
    }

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
    refreshUsageBtn.addEventListener('click', loadSuperUsage);
}

if (leaderRefreshBtn) {
    leaderRefreshBtn.addEventListener('click', async () => {
        if (leaderRefreshBtn.classList.contains('refreshing')) return;
        leaderRefreshBtn.classList.add('refreshing');
        try {
            await Promise.all([
                loadPendingTasks(),
                loadChildrenList(),
                loadLeaderPurchases(),
                checkLeaderNotifications(),
                loadLeaderArchive()
            ]);
        } finally {
            leaderRefreshBtn.classList.remove('refreshing');
        }
    });
}

if (superRefreshBtn) {
    superRefreshBtn.addEventListener('click', async () => {
        if (superRefreshBtn.classList.contains('refreshing')) return;
        superRefreshBtn.classList.add('refreshing');
        try {
            await Promise.all([
                loadSuperPendingTasks(),
                loadSuperChildrenList(),
                loadSuperPurchases(),
                loadAvailableTasks(),
                loadAdminStore(),
                loadAdminTeams(),
                loadAdminTeamStore(),
                loadAdminLeaders(),
                loadSuperArchive(),
                loadImagesToDelete(),
                loadSuperUsage(),
                loadLevelConfigsList(),
                loadSiteConfigForAdmin()
            ]);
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
}
syncPrefsUI();

document.querySelectorAll('.prefs-trigger-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (!preferencesModal) return;
        syncPrefsUI();
        preferencesModal.style.display = 'flex';
        resetModalScroll(preferencesModal);
    });
});
if (prefsLogoutBtn && preferencesModal) {
    prefsLogoutBtn.addEventListener('click', () => {
        preferencesModal.style.display = 'none';
        logoutUser();
    });
}
if (closePrefsBtn && preferencesModal) {
    closePrefsBtn.addEventListener('click', () => { preferencesModal.style.display = 'none'; });
}

document.querySelectorAll('.prefs-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.dataset.prefsTab;
        document.querySelectorAll('.prefs-tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const soundPanel = document.getElementById('prefs-panel-sound');
        const themePanel = document.getElementById('prefs-panel-theme');
        if (soundPanel) soundPanel.style.display = target === 'sound' ? 'block' : 'none';
        if (themePanel) themePanel.style.display = target === 'theme' ? 'block' : 'none';
    });
});

document.querySelectorAll('.prefs-subtab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const sub = btn.dataset.soundSub;
        document.querySelectorAll('.prefs-subtab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        ['bgm', 'bells', 'fx'].forEach(key => {
            const p = document.getElementById(`sound-subpanel-${key}`);
            if (p) p.style.display = key === sub ? 'block' : 'none';
        });
    });
});

if (prefMasterToggle) {
    prefMasterToggle.addEventListener('click', () => {
        shinePrefs.masterEnabled = !shinePrefs.masterEnabled;
        saveShinePrefs(); syncPrefsUI(); ShineAudio.updateSettings();
        if (shinePrefs.masterEnabled) ShineAudio.playBell();
    });
}
if (prefBgmToggle) {
    prefBgmToggle.addEventListener('click', () => {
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
        shinePrefs.bellEnabled = !shinePrefs.bellEnabled;
        saveShinePrefs(); syncPrefsUI();
        if (shinePrefs.bellEnabled && shinePrefs.masterEnabled) ShineAudio.playBell(true);
    });
}
if (prefFxToggle) {
    prefFxToggle.addEventListener('click', () => {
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
    testBellBtn.addEventListener('click', () => { ShineAudio.playBell(true); });
}
if (testFxBtn) {
    testFxBtn.addEventListener('click', () => { ShineAudio.playTaskSuccess(true); });
}
if (themeDarkBtn) {
    themeDarkBtn.addEventListener('click', () => {
        shinePrefs.theme = 'dark';
        saveShinePrefs(); applyThemeAndSnowPrefs(); syncPrefsUI();
    });
}
if (themeLightBtn) {
    themeLightBtn.addEventListener('click', () => {
        shinePrefs.theme = 'light';
        saveShinePrefs(); applyThemeAndSnowPrefs(); syncPrefsUI();
    });
}
if (prefSnowToggle) {
    prefSnowToggle.addEventListener('click', () => {
        shinePrefs.snowEnabled = !shinePrefs.snowEnabled;
        saveShinePrefs(); applyThemeAndSnowPrefs(); syncPrefsUI();
    });
}

// إغلاق أي شاشة منبثقة بالضغط في المنطقة الداكنة خارج المربع
[
    taskModal, notifModal, envModal, storeModal, teamZoneModal,
    myInventoryModal, teamInventoryModal, leaderboardModal,
    leaderNotifModal, childProfileModal, pickerModal, preferencesModal, customAlertModal
].forEach(modal => {
    if (!modal) return;
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            if (modal === taskModal) {
                closeTaskModalCleanly();
                return;
            }
            modal.style.display = 'none';
            if (modal === customAlertModal) {
                const cancelBtn = document.getElementById('custom-alert-cancel-btn');
                if (cancelBtn) cancelBtn.style.display = 'none';
            }
        }
    });
});

document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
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

// تفاعل فوري بالضغط لكل العناصر والأيقونات مع عدم تداخل الأصوات عند وجود صوت مخصص للعنصر
document.addEventListener('pointerdown', (e) => {
    ShineAudio.unlock();
    const tapBtn = e.target.closest('button, .tab-btn, .prefs-tab-btn, .prefs-subtab-btn, .store-tab-btn, .inv-tab-btn, .festive-card, .icon-btn, .task-btn, .picker-row, .child-manage-card');
    if (tapBtn && !tapBtn.disabled && !e.target.closest('input[type="range"]')) {
        const hasOwnSound = !!tapBtn.closest('[data-own-sound="1"], .task-btn, .buy-btn, .approve-btn, #env-btn, #notif-btn, #leader-notif-btn, #submit-task-btn, #donate-btn, #test-bell-btn, #test-fx-btn');
        if (!hasOwnSound) {
            ShineAudio.playBell();
        }
    }
    const el = e.target.closest('.stat-card, .level-container, .leader-info-box, .task-card, .mini-task, .notif-item, .inventory-item, .lb-item, .section-title, .main-logo, .festive-title, .festive-card, .icon-btn, button');
    if (!el || el.disabled) return;
    el.classList.remove('pop-feedback');
    void el.offsetWidth; // trigger reflow for replayable pop animation
    el.classList.add('pop-feedback');
    setTimeout(() => el.classList.remove('pop-feedback'), 350);
});
// تفعيل روابط ومشاركات صفحة التحميل وبوابة التطبيق
initPortalLinks();
const verTagEl = document.getElementById('app-version-tag');
if (verTagEl) verTagEl.innerText = "الإصدار " + APP_VERSION;

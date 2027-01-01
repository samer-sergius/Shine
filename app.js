import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { initializeFirestore, getFirestore, persistentLocalCache, persistentSingleTabManager, collection, getDocs, getDoc, addDoc, doc, updateDoc, increment, deleteDoc, query, where, writeBatch, arrayUnion, setDoc, onSnapshot, enableNetwork, limit, orderBy, startAfter, getCountFromServer } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getAuth, signInWithCustomToken, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getMessaging, getToken, onMessage } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging.js";

const DEFAULT_FIREBASE_CONFIG = {
    apiKey: "AIzaSyCPEMHuhGLlIu-cFY8rbLRdni58dZcSjik",
    authDomain: "e3dadi-e3dadi.firebaseapp.com",
    projectId: "e3dadi-e3dadi",
    storageBucket: "e3dadi-e3dadi.firebasestorage.app",
    messagingSenderId: "503442611444",
    appId: "1:503442611444:web:19853f050ca70c763312a1"
};

const DEFAULT_API_BASE_URL = 'https://shine-api.samersergius.workers.dev';
const LEADERBOARD_ENABLED = false;
let cachedPublicConfig = null;
let cachedSiteApiBaseUrl = '';
try { cachedSiteApiBaseUrl = normalizeApiBaseUrl(localStorage.getItem('shine_api_base_url') || ''); } catch {}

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
    return `${DEFAULT_API_BASE_URL}${cleanPath}`;
}

const PUBLIC_CFG_CACHE_KEY = 'shine_public_cfg_v1';
const PUBLIC_CFG_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

async function fetchPublicRuntimeConfig(timeoutMs = 1500) {
    try {
        const raw = localStorage.getItem(PUBLIC_CFG_CACHE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            const missingVapidKey = parsed?.data?.vapidKeyConfigured === true && !parsed?.data?.vapidKey;
            if (parsed && parsed.ts && parsed.data && parsed.data.ok && !missingVapidKey && (Date.now() - parsed.ts < PUBLIC_CFG_CACHE_TTL_MS)) {
                cachedPublicConfig = parsed.data;
                if (!cachedSiteApiBaseUrl) {
                    cachedSiteApiBaseUrl = DEFAULT_API_BASE_URL;
                    try { localStorage.setItem('shine_api_base_url', cachedSiteApiBaseUrl); } catch {}
                }
                return parsed.data;
            }
        }
    } catch {}
    const url = getShineApiUrl('/api/public-config');
    if (!url) return null;
    try {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
        const res = await fetch(url, { signal: ctrl ? ctrl.signal : undefined, cache: 'default' });
        if (timer) clearTimeout(timer);
        if (!res.ok) return null;
        const json = await res.json().catch(() => null);
        if (json && json.ok) {
            cachedPublicConfig = json;
            try { localStorage.setItem(PUBLIC_CFG_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: json })); } catch {}
            if (!cachedSiteApiBaseUrl) {
                cachedSiteApiBaseUrl = DEFAULT_API_BASE_URL;
                try { localStorage.setItem('shine_api_base_url', cachedSiteApiBaseUrl); } catch {}
            }
            return json;
        }
    } catch {}
    return null;
}

const startupPublicCfg = await fetchPublicRuntimeConfig(1500);
const firebaseConfig = (startupPublicCfg?.firebaseConfig && startupPublicCfg.firebaseConfig.apiKey)
    ? startupPublicCfg.firebaseConfig
    : DEFAULT_FIREBASE_CONFIG;

const app = initializeApp(firebaseConfig);
const shineAuth = getAuth(app);
const authReady = new Promise((resolve) => {
    let settled = false;
    const finish = (user) => {
        if (settled) return;
        settled = true;
        resolve(user || null);
    };
    const timer = setTimeout(() => finish(shineAuth.currentUser), 5000);
    try {
        onAuthStateChanged(shineAuth, (user) => {
            clearTimeout(timer);
            finish(user);
        }, () => {
            clearTimeout(timer);
            finish(null);
        });
    } catch {
        clearTimeout(timer);
        finish(null);
    }
});

let db;
try {
    db = initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentSingleTabManager() }),
        experimentalAutoDetectLongPolling: true
    });
} catch (e) {
    console.warn('Firestore init fallback:', e?.message || e);
    db = getFirestore(app);
}

window.addEventListener('online', () => {
    enableNetwork(db).catch(() => {});
});

function detectAppVersionFromScript() {
    try {
        const scripts = Array.from(document.querySelectorAll('script[src]'));
        for (const s of scripts) {
            const src = s.getAttribute('src') || '';
            if (/(?:^|\/)app\.js(?:\?|$)/.test(src)) {
                const m = src.match(/[?&]v=(\d+(?:\.\d+)*)/);
                if (m && m[1]) return `V.${m[1]}`;
            }
        }
        if (typeof import.meta !== 'undefined' && import.meta?.url) {
            const m = String(import.meta.url).match(/[?&]v=(\d+(?:\.\d+)*)/);
            if (m && m[1]) return `V.${m[1]}`;
        }
    } catch {}
    return "V.1.0.3";
}
const APP_VERSION = detectAppVersionFromScript();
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
const SCROLL_MEMORY_KEY = 'shine_scroll_memory_v1';
const IDENTITY_CACHE_KEY = 'shine_identity_cache_v1';
const IDENTITY_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LAYOUT_KEY = 'shine_layout_prefs_v2';
try { localStorage.removeItem('shine_layout_prefs_v1'); } catch {}
const SUPER_NAME_KEY = 'shine_super_name_v1';
const DEFAULT_LAYOUT = {
    tabOrder: [],
    iconOrder: ['refresh', 'notif', 'prefs', 'exit'],
    iconSide: { refresh: 'end', notif: 'end', prefs: 'end', exit: 'end' },
    place: {},
    size: {},
    namePos: 'top',
    groupMode: 'separate',
};

function cleanupStaleDragArtifacts() {
    document.querySelectorAll('.layout-drag-ghost').forEach(el => el.remove());
    document.querySelectorAll('.layout-placeholder').forEach(el => el.classList.remove('layout-placeholder'));
    document.body?.classList.remove('layout-dragging-active');
    document.getElementById('layout-drop-marker')?.remove();
}
cleanupStaleDragArtifacts();
const LEADER_TABS = [
    { id: 'tab-pending', label: 'موافقات المهام المعلقة' },
    { id: 'tab-children', label: 'أطفال الفرقة والبيانات' },
    { id: 'tab-envelopes', label: 'إرسال الظروف والهدايا' },
    { id: 'tab-push-notifs', label: 'إرسال إشعارات للأبطال' },
    { id: 'tab-purchases', label: 'طلبات المشتريات والتسليم' },
    { id: 'tab-archive', label: 'الأرشيف وتقارير CSV' },
];
const SUPER_TABS = [
    { id: 'super-tab-pending', label: 'موافقات المهام المعلقة' },
    { id: 'super-tab-security-requests', label: 'طلبات الأجهزة وسجل التدقيق' },
    { id: 'super-tab-purchases', label: 'سجل المشتريات والتسليم' },
    { id: 'super-tab-children', label: 'إدارة الأبطال' },
    { id: 'super-tab-envelopes', label: 'إرسال الظروف والهدايا' },
    { id: 'super-tab-push-notifs', label: 'إرسال إشعارات النظام' },
    { id: 'super-tab-teams', label: 'إدارة الفرق والمجموعات' },
    { id: 'super-tab-leaders', label: 'إدارة القادة والمشرفين' },
    { id: 'super-tab-tasks', label: 'إدارة المهام والواجبات' },
    { id: 'super-tab-store', label: 'متجر الهدايا (السوق)' },
    { id: 'super-tab-levels', label: 'المستويات والرتب' },
    { id: 'super-tab-archive', label: 'الأرشيف وسجل العمليات' },
    { id: 'super-tab-usage', label: 'التخزين الخاص وصلاحية الصور' },
    { id: 'super-tab-settings', label: 'إعدادات النظام وإصدار الـ APK' },
];
const ICON_ITEMS = [
    { key: 'refresh', label: 'تحديث البيانات' },
    { key: 'notif', label: 'الإشعارات' },
    { key: 'prefs', label: 'الإعدادات' },
    { key: 'exit', label: 'الخروج' },
];

// --- ذاكرة مكان الوقوف (Scroll Memory) ---
let isRestoringScroll = false;
let scrollRestoreTimers = [];
let scrollRestoreEndTimer = null;
let scrollSaveThrottleTimer = null;
const defaultHubSnapshots = {};
const defaultLayoutSnapshots = {};

function getAccountScopeKey() {
    const role = String(currentUserRole || '').trim();
    const user = String(currentUserUsername || '').trim();
    if (!role) return '';
    return `${role}:${user}`;
}

function readAllScrollMemory() {
    try {
        const raw = localStorage.getItem(SCROLL_MEMORY_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

function saveScrollNow(viewKey, y) {
    if (!viewKey) return;
    const acct = getAccountScopeKey();
    if (!acct) return;
    const numY = Math.max(0, Math.round(Number(y) || 0));
    try {
        const all = readAllScrollMemory();
        if (!all[acct] || typeof all[acct] !== 'object') all[acct] = {};
        all[acct][viewKey] = numY;
        localStorage.setItem(SCROLL_MEMORY_KEY, JSON.stringify(all));
    } catch {}
}

function getSavedScroll(viewKey) {
    if (!viewKey) return 0;
    const acct = getAccountScopeKey();
    if (!acct) return 0;
    const all = readAllScrollMemory();
    const v = Number(all?.[acct]?.[viewKey]);
    return Number.isFinite(v) && v > 0 ? v : 0;
}

function currentScrollView() {
    const prefsMod = document.getElementById('preferences-modal');
    if (prefsMod && prefsMod.style.display === 'flex') {
        const body = prefsMod.querySelector('.fullpage-modal-body');
        if (!body) return null;
        const openSub = Array.from(prefsMod.querySelectorAll('.prefs-subview'))
            .find(s => s.style.display && s.style.display !== 'none');
        return { key: openSub ? openSub.id : 'prefs-hub', el: body };
    }
    const leaderSec = document.getElementById('leader-section');
    if (leaderSec && leaderSec.style.display && leaderSec.style.display !== 'none') {
        const hub = document.getElementById('leader-hub');
        if (hub && hub.style.display && hub.style.display !== 'none') {
            return { key: 'leader-hub', el: window };
        }
        const openTab = Array.from(leaderSec.querySelectorAll('.tab-content'))
            .find(t => t.style.display && t.style.display !== 'none');
        if (openTab) return { key: openTab.id, el: window };
        return { key: 'leader-hub', el: window };
    }
    const superSec = document.getElementById('super-admin-section');
    if (superSec && superSec.style.display && superSec.style.display !== 'none') {
        const hub = document.getElementById('super-hub');
        if (hub && hub.style.display && hub.style.display !== 'none') {
            return { key: 'super-hub', el: window };
        }
        const openTab = Array.from(superSec.querySelectorAll('.tab-content'))
            .find(t => t.style.display && t.style.display !== 'none');
        if (openTab) return { key: openTab.id, el: window };
        return { key: 'super-hub', el: window };
    }
    return null;
}

function getScrollOffset(el) {
    if (!el) return 0;
    if (el === window) {
        return window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
    }
    return el.scrollTop || 0;
}

function saveCurrentScrollView() {
    if (isRestoringScroll) return;
    const cur = currentScrollView();
    if (!cur) return;
    saveScrollNow(cur.key, getScrollOffset(cur.el));
}

function cancelScrollRestore() {
    scrollRestoreTimers.forEach(t => clearTimeout(t));
    scrollRestoreTimers = [];
    if (scrollRestoreEndTimer) {
        clearTimeout(scrollRestoreEndTimer);
        scrollRestoreEndTimer = null;
    }
    isRestoringScroll = false;
}

function restoreScrollFor(viewKey, el) {
    if (!viewKey || !el) return;
    cancelScrollRestore();
    const targetY = getSavedScroll(viewKey);
    isRestoringScroll = true;

    const applyY = () => {
        if (!isRestoringScroll) return;
        try {
            if (el === window) window.scrollTo(0, targetY);
            else el.scrollTop = targetY;
        } catch {}
    };

    applyY();
    if (targetY > 0) {
        scrollRestoreTimers.push(setTimeout(applyY, 150));
        scrollRestoreTimers.push(setTimeout(applyY, 500));
    }
    scrollRestoreEndTimer = setTimeout(() => {
        isRestoringScroll = false;
        scrollRestoreTimers = [];
        scrollRestoreEndTimer = null;
    }, 700);
}

function bindScrollMemoryListeners() {
    const onScroll = () => {
        if (isRestoringScroll) return;
        if (scrollSaveThrottleTimer) return;
        scrollSaveThrottleTimer = setTimeout(() => {
            scrollSaveThrottleTimer = null;
            saveCurrentScrollView();
        }, 200);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    const prefsBody = document.querySelector('#preferences-modal .fullpage-modal-body');
    if (prefsBody) prefsBody.addEventListener('scroll', onScroll, { passive: true });

    const stopRestoreOnUserInput = () => {
        if (isRestoringScroll) cancelScrollRestore();
    };
    window.addEventListener('touchstart', stopRestoreOnUserInput, { passive: true });
    window.addEventListener('wheel', stopRestoreOnUserInput, { passive: true });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) saveCurrentScrollView();
    });
    window.addEventListener('pagehide', () => {
        saveCurrentScrollView();
    });
}

// --- كاش وبار هوية القائد والقائد الأعلى (7 أيام) ---
function readAllIdentityCache() {
    try {
        const raw = localStorage.getItem(IDENTITY_CACHE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

function getIdentityCache(scope) {
    if (!scope) return null;
    const all = readAllIdentityCache();
    const entry = all[scope];
    return entry && typeof entry === 'object' ? entry : null;
}

function setIdentityCache(scope, list) {
    if (!scope) return;
    try {
        const all = readAllIdentityCache();
        const safeList = Array.isArray(list) ? list : [];
        if (scope.startsWith('super:')) {
            all[scope] = { at: Date.now(), leaders: safeList };
        } else {
            all[scope] = { at: Date.now(), kids: safeList };
        }
        localStorage.setItem(IDENTITY_CACHE_KEY, JSON.stringify(all));
    } catch {}
}

function formatIdentityNames(names) {
    const clean = (Array.isArray(names) ? names : [])
        .map(n => String(n || '').trim())
        .filter(Boolean);
    if (clean.length === 0) return '—';
    if (clean.length <= 8) return clean.join('، ');
    return `${clean.slice(0, 8).join('، ')} و ${clean.length - 8} غيرهم`;
}

async function loadLeaderIdentityData(force = false) {
    const scope = `leader:${String(currentUserUsername || '').trim()}`;
    const cached = getIdentityCache(scope);
    if (!force && cached && Number(cached.at) > 0 && (Date.now() - Number(cached.at)) < IDENTITY_CACHE_TTL_MS) {
        return;
    }
    try {
        const docs = isLeaderAllTeams()
            ? (await getDocs(query(collection(db, 'Children'), limit(50)))).docs
            : await getDocsForTeams(currentLeaderTeams, (t) => query(collection(db, 'Children'), where('team', '==', t)));
        const kids = [];
        docs.forEach(d => {
            const c = d.data() || {};
            if (c.active === false) return;
            const name = String(c.name || '').trim();
            if (name) kids.push(name);
        });
        setIdentityCache(scope, kids);
    } catch {}
}

async function loadSuperIdentityData(force = false) {
    const scope = `super:${String(currentUserUsername || '').trim()}`;
    const cached = getIdentityCache(scope);
    if (!force && cached && Number(cached.at) > 0 && (Date.now() - Number(cached.at)) < IDENTITY_CACHE_TTL_MS) {
        return;
    }
    try {
        const snap = await getDocs(collection(db, 'Leaders'));
        const leaders = [];
        snap.forEach(d => {
            const l = d.data() || {};
            if (l.active === false) return;
            const name = String(l.displayName || l.name || l.username || '').trim();
            if (name) leaders.push(name);
        });
        setIdentityCache(scope, leaders);
    } catch {}
}

function cleanIdentityNamesList(names) {
    return (Array.isArray(names) ? names : [])
        .map(n => String(n || '').trim())
        .filter(Boolean);
}

function updateSubTruncateState(subEl, count) {
    if (!subEl) return;
    const truncated = subEl.scrollWidth > subEl.clientWidth + 2;
    if (truncated || count > 8) {
        subEl.setAttribute('role', 'button');
        subEl.setAttribute('tabindex', '0');
        subEl.style.cursor = 'pointer';
    } else {
        subEl.removeAttribute('role');
        subEl.removeAttribute('tabindex');
        subEl.style.cursor = count > 0 ? 'pointer' : '';
    }
}

function renderIdentityBar() {
    const applySubEl = (subEl, prefixText, names, scope) => {
        if (!subEl) return;
        const clean = cleanIdentityNamesList(names);
        subEl.textContent = `${prefixText}${formatIdentityNames(clean)}`;
        subEl.dataset.namesScope = scope;
        updateSubTruncateState(subEl, clean.length);
        requestAnimationFrame(() => updateSubTruncateState(subEl, clean.length));
    };
    const leaderNameEl = document.getElementById('leader-header-name');
    const leaderSubEl = document.getElementById('leader-header-sub');
    if (leaderNameEl) leaderNameEl.textContent = currentLeaderName || 'القائد';
    if (leaderSubEl) {
        const cached = getIdentityCache(`leader:${String(currentUserUsername || '').trim()}`);
        const teamLabel = isLeaderAllTeams() ? 'كل الفرق' : (currentLeaderTeams.join('، ') || currentLeaderTeam || '—');
        const labelPrefix = (!isLeaderAllTeams() && currentLeaderTeams.length > 1) ? 'الفرق' : 'الفريق';
        applySubEl(leaderSubEl, `${labelPrefix}: ${teamLabel} • المسؤول عنهم: `, cached?.kids, 'leader');
    }
    const superNameEl = document.getElementById('super-header-name');
    const superSubEl = document.getElementById('super-header-sub');
    if (superNameEl) superNameEl.textContent = getSuperDisplayName() || currentLeaderName || 'القائد الأعلى';
    if (superSubEl) {
        const cached = getIdentityCache(`super:${String(currentUserUsername || '').trim()}`);
        applySubEl(superSubEl, `كل الفرق • القادة: `, cached?.leaders, 'super');
    }
}

function clearIdentityNamesModalList() {
    const listEl = document.getElementById('identity-names-list');
    if (listEl) listEl.innerHTML = '';
}

function getIdentityNamesForScope(scope) {
    const isSuper = scope === 'super';
    const cacheScope = `${isSuper ? 'super' : 'leader'}:${String(currentUserUsername || '').trim()}`;
    const cached = getIdentityCache(cacheScope);
    return cleanIdentityNamesList(isSuper ? cached?.leaders : cached?.kids);
}

function openIdentityNamesModal(scope) {
    const modal = document.getElementById('identity-names-modal');
    const titleEl = document.getElementById('identity-names-title');
    const listEl = document.getElementById('identity-names-list');
    if (!modal || !listEl) return;
    const isSuper = scope === 'super';
    const names = getIdentityNamesForScope(scope);
    if (titleEl) titleEl.textContent = isSuper ? 'كل القادة' : 'كل المسؤول عنهم';
    listEl.innerHTML = '';
    if (names.length === 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'padding:12px; color:var(--text-muted); text-align:center;';
        empty.textContent = 'لا توجد أسماء محفوظة حالياً';
        listEl.appendChild(empty);
    } else {
        names.forEach(name => {
            const row = document.createElement('div');
            row.style.cssText = 'padding:10px 12px; border-bottom:1px solid var(--border-subtle); text-align:right; font-weight:600; color:var(--text-main);';
            row.textContent = name;
            listEl.appendChild(row);
        });
    }
    showShineModal(modal);
}

function closeIdentityNamesModal() {
    const modal = document.getElementById('identity-names-modal');
    if (!modal) return;
    closeShineModal(modal, () => clearIdentityNamesModalList());
}

['leader', 'super'].forEach(prefix => {
    const subEl = document.getElementById(`${prefix}-header-sub`);
    const secId = prefix === 'super' ? 'super-admin-section' : 'leader-section';
    if (!subEl) return;
    subEl.addEventListener('click', (e) => {
        const sec = document.getElementById(secId);
        if (sec?.classList.contains('layout-edit')) return;
        const scope = subEl.dataset.namesScope || prefix;
        if (getIdentityNamesForScope(scope).length === 0) return;
        e.stopPropagation();
        triggerHaptic('open');
        openIdentityNamesModal(scope);
    });
    subEl.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const sec = document.getElementById(secId);
        if (sec?.classList.contains('layout-edit')) return;
        const scope = subEl.dataset.namesScope || prefix;
        if (getIdentityNamesForScope(scope).length === 0) return;
        e.preventDefault();
        triggerHaptic('open');
        openIdentityNamesModal(scope);
    });
});
document.getElementById('close-identity-names-btn')?.addEventListener('click', () => {
    triggerHaptic('tap');
    closeIdentityNamesModal();
});

// --- اسم القائد الأعلى (localStorage لكل حساب) ---
function readAllSuperNames() {
    try {
        const raw = localStorage.getItem(SUPER_NAME_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

function getSuperDisplayName() {
    const acct = getAccountScopeKey();
    if (!acct) return '';
    const all = readAllSuperNames();
    return typeof all[acct] === 'string' ? all[acct].trim() : '';
}

function saveSuperDisplayName(name) {
    const acct = getAccountScopeKey();
    if (!acct) return;
    try {
        const all = readAllSuperNames();
        all[acct] = String(name || '').trim();
        localStorage.setItem(SUPER_NAME_KEY, JSON.stringify(all));
    } catch {}
}

document.getElementById('super-name-save')?.addEventListener('click', () => {
    const inputEl = document.getElementById('super-name-input');
    const statusEl = document.getElementById('super-name-status');
    const val = inputEl ? inputEl.value.trim() : '';
    saveSuperDisplayName(val);
    if (inputEl) inputEl.value = val;
    renderIdentityBar();
    triggerHaptic('tap');
    if (statusEl) statusEl.textContent = 'تم الحفظ';
});

// --- تخصيص شاشة القائد والقائد الأعلى (محرر سحب داخل الشاشة + localStorage لكل حساب) ---
function readAllLayoutPrefs() {
    try {
        const raw = localStorage.getItem(LAYOUT_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

function isIconKey(id) {
    return ICON_ITEMS.some(i => i.key === id);
}

function getAllKnownLayoutIds() {
    const ids = new Set();
    ICON_ITEMS.forEach(i => ids.add(i.key));
    LEADER_TABS.forEach(t => ids.add(t.id));
    SUPER_TABS.forEach(t => ids.add(t.id));
    ids.add('super-tab-vault');
    return Array.from(ids);
}

function normalizeIconOrder(arr) {
    const valid = getAllKnownLayoutIds();
    const out = [];
    if (Array.isArray(arr)) {
        arr.forEach(k => {
            if (valid.includes(k) && !out.includes(k)) out.push(k);
        });
    }
    ICON_ITEMS.forEach(({ key }) => {
        if (!out.includes(key)) out.push(key);
    });
    return out;
}

function normalizeIconSide(obj) {
    const out = { refresh: 'end', notif: 'end', prefs: 'end', exit: 'end' };
    if (obj && typeof obj === 'object') {
        Object.keys(obj).forEach(key => {
            if (obj[key] === 'start' || obj[key] === 'end') out[key] = obj[key];
        });
    }
    return out;
}

function normalizePlace(obj, legacyExitPos) {
    const validIds = getAllKnownLayoutIds();
    const out = {};
    if (obj && typeof obj === 'object') {
        Object.keys(obj).forEach(key => {
            if (!validIds.includes(key)) return;
            const val = obj[key];
            if (isIconKey(key)) {
                if (val === 'header' || val === 'tab' || (key === 'exit' && val === 'bottom')) {
                    out[key] = val;
                }
            } else if (val === 'hub' || val === 'header') {
                out[key] = val;
            }
        });
    }
    if (!out.exit && legacyExitPos === 'bottom') {
        out.exit = 'bottom';
    }
    return out;
}

function normalizeSize(obj) {
    const validIds = getAllKnownLayoutIds();
    const out = {};
    if (obj && typeof obj === 'object') {
        Object.keys(obj).forEach(key => {
            if (!validIds.includes(key)) return;
            if (obj[key] === 'small' || obj[key] === 'large') out[key] = obj[key];
        });
    }
    return out;
}

function getEffectivePlace(prefs, id) {
    const p = prefs?.place?.[id];
    if (isIconKey(id)) {
        if (p === 'header' || p === 'tab' || (id === 'exit' && p === 'bottom')) return p;
        return 'header';
    }
    if (p === 'hub' || p === 'header') return p;
    return 'hub';
}

function loadLayoutPrefs() {
    const acct = getAccountScopeKey();
    const all = readAllLayoutPrefs();
    const saved = (acct && all[acct] && typeof all[acct] === 'object') ? all[acct] : {};
    return {
        tabOrder: Array.isArray(saved.tabOrder) ? saved.tabOrder.filter(Boolean) : [],
        iconOrder: normalizeIconOrder(saved.iconOrder || DEFAULT_LAYOUT.iconOrder),
        iconSide: normalizeIconSide(saved.iconSide),
        place: normalizePlace(saved.place, saved.exitPos),
        size: normalizeSize(saved.size),
        namePos: saved.namePos === 'bottom' ? 'bottom' : 'top',
        groupMode: saved.groupMode === 'together' ? 'together' : 'separate',
    };
}

function saveLayoutPrefs(p) {
    const acct = getAccountScopeKey();
    if (!acct) return;
    try {
        const all = readAllLayoutPrefs();
        all[acct] = {
            tabOrder: Array.isArray(p?.tabOrder) ? p.tabOrder.filter(Boolean) : [],
            iconOrder: normalizeIconOrder(p?.iconOrder || DEFAULT_LAYOUT.iconOrder),
            iconSide: normalizeIconSide(p?.iconSide),
            place: normalizePlace(p?.place, undefined),
            size: normalizeSize(p?.size),
            namePos: p?.namePos === 'bottom' ? 'bottom' : 'top',
            groupMode: p?.groupMode === 'together' ? 'together' : 'separate',
        };
        localStorage.setItem(LAYOUT_KEY, JSON.stringify(all));
    } catch {}
}

function getHubCardTabId(card) {
    if (!card) return '';
    if (card.dataset?.layoutId) return card.dataset.layoutId;
    if (card.id === 'super-hub-vault-card') return 'super-tab-vault';
    const oc = String(card.getAttribute('onclick') || '');
    const m = oc.match(/open(?:Leader|Super)SubView\('([^']+)'\)/);
    return m ? m[1] : '';
}

function getHeaderIconWraps(sectionEl, prefix) {
    const headerBar = sectionEl?.querySelector('.header-bar');
    if (!headerBar) return { headerBar: null, rightWrap: null, endWrap: null };
    const rightWrap = document.getElementById(`${prefix}-icons-right`);
    const endWrap = Array.from(headerBar.querySelectorAll('.header-icons'))
        .find(el => el.id !== `${prefix}-icons-right`) || null;
    return { headerBar, rightWrap, endWrap };
}

function getIconKeyFromBtn(btn, prefix) {
    if (!btn) return '';
    if (btn.id === `${prefix}-refresh-btn`) return 'refresh';
    if (btn.id === `${prefix}-notif-btn`) return 'notif';
    if (btn.id === `${prefix}-prefs-btn`) return 'prefs';
    if (btn.id === `${prefix}-exit-btn`) return 'exit';
    return '';
}

function getLayoutItemId(el, prefix) {
    if (!el) return '';
    if (el.dataset?.layoutId) return el.dataset.layoutId;
    const ik = getIconKeyFromBtn(el, prefix);
    if (ik) return ik;
    return getHubCardTabId(el);
}

function captureLayoutSnapshot(sectionEl, prefix) {
    const hubId = `${prefix}-hub`;
    const hub = document.getElementById(hubId);
    const { rightWrap, endWrap } = getHeaderIconWraps(sectionEl, prefix);
    if (hub && !defaultHubSnapshots[hubId]) {
        defaultHubSnapshots[hubId] = Array.from(hub.children);
    }
    if (!defaultLayoutSnapshots[prefix]) {
        defaultLayoutSnapshots[prefix] = new Map();
    }
    const snapMap = defaultLayoutSnapshots[prefix];

    ICON_ITEMS.forEach(({ key }) => {
        const btn = document.getElementById(`${prefix}-${key}-btn`);
        if (!btn) return;
        btn.dataset.layoutId = key;
        if (!snapMap.has(key) && btn.parentNode) {
            snapMap.set(key, {
                id: key,
                el: btn,
                parent: btn.parentNode,
                index: Array.from(btn.parentNode.children).indexOf(btn),
            });
        }
    });

    const containers = [hub, rightWrap, endWrap, document.getElementById(`${prefix}-exit-bottom`)].filter(Boolean);
    containers.forEach(c => {
        c.querySelectorAll('.admin-hub-card').forEach(card => {
            const tid = getHubCardTabId(card);
            if (!tid) return;
            card.dataset.layoutId = tid;
            if (!snapMap.has(tid) && card.parentNode) {
                snapMap.set(tid, {
                    id: tid,
                    el: card,
                    parent: card.parentNode,
                    index: Array.from(card.parentNode.children).indexOf(card),
                });
            }
        });
    });

    return snapMap;
}

function groupIconIdsContiguous(ids) {
    const icons = ids.filter(id => isIconKey(id));
    if (icons.length <= 1) return ids;
    const out = [];
    let inserted = false;
    ids.forEach(id => {
        if (isIconKey(id)) {
            if (!inserted) {
                icons.forEach(ik => out.push(ik));
                inserted = true;
            }
        } else {
            out.push(id);
        }
    });
    return out;
}

function applyLayoutPrefs() {
    if (currentUserRole !== 'leader' && currentUserRole !== 'super') return;
    const isSuper = currentUserRole === 'super';
    const prefix = isSuper ? 'super' : 'leader';
    const sectionId = isSuper ? 'super-admin-section' : 'leader-section';
    const hubId = `${prefix}-hub`;
    const sectionEl = document.getElementById(sectionId);
    if (!sectionEl) return;

    const prefs = loadLayoutPrefs();
    const hub = document.getElementById(hubId);
    const { headerBar, rightWrap, endWrap } = getHeaderIconWraps(sectionEl, prefix);
    const bottomWrap = document.getElementById(`${prefix}-exit-bottom`);
    const titleEl = document.getElementById(`${prefix}-header-title`);
    const snapMap = captureLayoutSnapshot(sectionEl, prefix);

    // ثبّت ترتيب حاويات الهيدر الأساسية دائماً
    if (rightWrap) rightWrap.style.order = '0';
    if (titleEl) titleEl.style.order = '1';
    if (endWrap) endWrap.style.order = '2';

    // تنظيف الكلاسات المؤقتة وتطبيق الحجم لكل عنصر لضمان idempotency
    snapMap.forEach(({ id, el }) => {
        if (!el) return;
        el.classList.remove('layout-as-card', 'layout-as-icon', 'layout-size-small', 'layout-size-large');
        const sz = prefs.size[id];
        if (sz === 'small') el.classList.add('layout-size-small');
        else if (sz === 'large') el.classList.add('layout-size-large');
    });

    const hubItems = [];
    const headerItems = [];
    let exitBottomEl = null;

    snapMap.forEach(({ id, el }) => {
        if (!el) return;
        const place = getEffectivePlace(prefs, id);
        if (id === 'exit' && place === 'bottom') {
            exitBottomEl = el;
        } else if (place === 'header') {
            if (!isIconKey(id)) el.classList.add('layout-as-icon');
            headerItems.push({ id, el });
        } else {
            if (isIconKey(id)) el.classList.add('layout-as-card');
            hubItems.push({ id, el });
        }
    });

    const hasCustomPlacement = Object.keys(prefs.place).some(id => {
        const defaultPlace = isIconKey(id) ? 'header' : 'hub';
        return getEffectivePlace(prefs, id) !== defaultPlace && !(id === 'exit' && getEffectivePlace(prefs, id) === 'bottom');
    });

    // ترتيب الهب بالـ CSS order (نقل العنصر فقط لو تغيرت حاويته)
    if (hub) {
        const catTitles = Array.from(hub.querySelectorAll('.hub-category-title'));
        if (prefs.tabOrder.length === 0 && !hasCustomPlacement) {
            const snapChildren = defaultHubSnapshots[hubId] || [];
            snapChildren.forEach((node, idx) => {
                if (!node) return;
                if (node.parentNode !== hub) hub.appendChild(node);
                node.style.order = String(idx * 2);
            });
            catTitles.forEach(t => { t.style.display = ''; });
            const vaultCard = document.getElementById('super-hub-vault-card');
            if (isSuper && vaultCard && getEffectivePlace(prefs, 'super-tab-vault') === 'hub') {
                if (vaultCard.parentNode !== hub) hub.appendChild(vaultCard);
                if (!snapChildren.includes(vaultCard)) {
                    const settingsCard = Array.from(hub.querySelectorAll('.admin-hub-card')).find(el =>
                        getHubCardTabId(el) === 'super-tab-settings'
                    );
                    const sOrder = settingsCard ? parseInt(settingsCard.style.order || '0', 10) : snapChildren.length * 2;
                    vaultCard.style.order = String(Math.max(0, sOrder - 1));
                }
            }
        } else {
            catTitles.forEach(t => { t.style.display = 'none'; });
            const byId = new Map(hubItems.map(x => [x.id, x.el]));
            const orderedIds = [];
            prefs.tabOrder.forEach(id => {
                if (byId.has(id) && !orderedIds.includes(id)) orderedIds.push(id);
            });
            hubItems.forEach(({ id }) => {
                if (!orderedIds.includes(id)) orderedIds.push(id);
            });
            orderedIds.forEach((id, idx) => {
                const el = byId.get(id);
                if (!el) return;
                if (el.parentNode !== hub) hub.appendChild(el);
                el.style.order = String(idx);
            });
        }
    }

    // ترتيب الهيدر (يمين أو شمال) بالـ CSS order ودعم groupMode === 'together'
    if (rightWrap && endWrap) {
        const byId = new Map(headerItems.map(x => [x.id, x.el]));
        const startIds = [];
        const endIds = [];
        const pushBySide = (id) => {
            if (prefs.iconSide[id] === 'start') startIds.push(id);
            else endIds.push(id);
        };
        const placed = new Set();
        prefs.iconOrder.forEach(id => {
            if (!byId.has(id) || placed.has(id)) return;
            placed.add(id);
            pushBySide(id);
        });
        headerItems.forEach(({ id }) => {
            if (placed.has(id)) return;
            placed.add(id);
            pushBySide(id);
        });

        const finalStartIds = prefs.groupMode === 'together' ? groupIconIdsContiguous(startIds) : startIds;
        const finalEndIds = prefs.groupMode === 'together' ? groupIconIdsContiguous(endIds) : endIds;

        finalStartIds.forEach((id, idx) => {
            const el = byId.get(id);
            if (!el) return;
            if (el.parentNode !== rightWrap) rightWrap.appendChild(el);
            el.style.order = String(idx);
        });
        finalEndIds.forEach((id, idx) => {
            const el = byId.get(id);
            if (!el) return;
            if (el.parentNode !== endWrap) endWrap.appendChild(el);
            el.style.order = String(idx);
        });
    }

    // زر الخروج أسفل الصفحة
    if (bottomWrap) {
        if (exitBottomEl) {
            if (exitBottomEl.parentNode !== bottomWrap) bottomWrap.appendChild(exitBottomEl);
            exitBottomEl.style.order = '0';
            bottomWrap.style.display = 'flex';
        } else {
            bottomWrap.style.display = 'none';
        }
    }

    // موضع عنوان الاسم (نقل فقط لو تغيرت الحاوية)
    if (titleEl && hub && hub.parentNode && headerBar) {
        if (prefs.namePos === 'bottom') {
            if (titleEl.parentNode !== hub.parentNode || titleEl.previousElementSibling !== hub) {
                hub.parentNode.insertBefore(titleEl, hub.nextSibling);
            }
        } else {
            if (titleEl.parentNode !== headerBar) {
                if (endWrap) headerBar.insertBefore(titleEl, endWrap);
                else headerBar.appendChild(titleEl);
            }
        }
    }
}

let layoutEditCleanup = [];
let activeDragCleanup = null;

function closeIconPositionPopover() {
    document.getElementById('layout-icon-popover')?.remove();
}

function refreshLayoutEditHandles(sectionEl, prefix) {
    if (!sectionEl) return;
    const hub = document.getElementById(`${prefix}-hub`);
    const titleEl = document.getElementById(`${prefix}-header-title`);
    const { rightWrap, endWrap } = getHeaderIconWraps(sectionEl, prefix);
    const bottomWrap = document.getElementById(`${prefix}-exit-bottom`);
    hub?.querySelectorAll(':scope > [data-layout-id]').forEach(attachDragHandle);
    attachDragHandle(titleEl);
    [rightWrap, endWrap, bottomWrap].forEach(w => {
        w?.querySelectorAll(':scope > [data-layout-id]').forEach(attachDragHandle);
    });
}

function openItemSettingsPopover(itemId, el) {
    closeIconPositionPopover();
    if (!el) return;
    const isSuper = currentUserRole === 'super';
    const prefix = isSuper ? 'super' : 'leader';
    const sectionEl = document.getElementById(isSuper ? 'super-admin-section' : 'leader-section');
    const prefs = loadLayoutPrefs();

    const pop = document.createElement('div');
    pop.id = 'layout-icon-popover';

    const addSectionLabel = (text) => {
        const lbl = document.createElement('div');
        lbl.className = 'layout-pop-label';
        lbl.textContent = text;
        pop.appendChild(lbl);
    };

    const makeRow = () => {
        const row = document.createElement('div');
        row.className = 'layout-pop-row';
        pop.appendChild(row);
        return row;
    };

    const applyUpdate = (mutateFn) => {
        const next = loadLayoutPrefs();
        mutateFn(next);
        saveLayoutPrefs(next);
        applyLayoutPrefs();
        refreshLayoutEditHandles(sectionEl, prefix);
    };

    const makeOpt = (row, label, isActive, onClick) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        if (isActive) b.classList.add('active');
        b.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            triggerHaptic('tap');
            applyUpdate(onClick);
            closeIconPositionPopover();
        });
        row.appendChild(b);
    };

    if (itemId === '__name__') {
        addSectionLabel('المكان');
        const r = makeRow();
        makeOpt(r, 'فوق الهب', prefs.namePos !== 'bottom', (next) => { next.namePos = 'top'; });
        makeOpt(r, 'تحت الهب', prefs.namePos === 'bottom', (next) => { next.namePos = 'bottom'; });
    } else {
        const curPlace = getEffectivePlace(prefs, itemId);
        const curSize = prefs.size[itemId] || (curPlace === 'header' || curPlace === 'bottom' ? 'small' : 'large');
        const curSide = prefs.iconSide[itemId] === 'start' ? 'start' : 'end';

        addSectionLabel('المكان');
        const placeRow = makeRow();
        makeOpt(placeRow, 'في الهيدر', curPlace === 'header', (next) => {
            next.place[itemId] = 'header';
            if (!next.iconOrder.includes(itemId)) next.iconOrder.push(itemId);
            if (!next.iconSide[itemId]) next.iconSide[itemId] = 'end';
        });
        makeOpt(placeRow, 'كارت في الشاشة', curPlace === 'tab' || curPlace === 'hub', (next) => {
            next.place[itemId] = isIconKey(itemId) ? 'tab' : 'hub';
            if (next.tabOrder.length > 0 && !next.tabOrder.includes(itemId)) next.tabOrder.push(itemId);
        });
        if (itemId === 'exit') {
            makeOpt(placeRow, 'تحت في آخر الصفحة', curPlace === 'bottom', (next) => {
                next.place.exit = 'bottom';
            });
        }

        addSectionLabel('الحجم');
        const sizeRow = makeRow();
        makeOpt(sizeRow, 'صغير', curSize === 'small', (next) => { next.size[itemId] = 'small'; });
        makeOpt(sizeRow, 'كبير', curSize === 'large', (next) => { next.size[itemId] = 'large'; });

        if (curPlace === 'header') {
            addSectionLabel('الجهة');
            const sideRow = makeRow();
            makeOpt(sideRow, 'يمين', curSide === 'start', (next) => { next.iconSide[itemId] = 'start'; });
            makeOpt(sideRow, 'شمال', curSide === 'end', (next) => { next.iconSide[itemId] = 'end'; });
        }
    }

    document.body.appendChild(pop);
    const rect = el.getBoundingClientRect();
    const popW = pop.offsetWidth || 190;
    const popH = pop.offsetHeight || 160;
    const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rect.left + (rect.width - popW) / 2));
    const top = Math.max(8, Math.min(window.innerHeight - popH - 92, rect.bottom + 8));
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
}

function getOrderedItemsInContainer(c, selector) {
    if (!c) return [];
    const items = Array.from(c.querySelectorAll(selector));
    return items.sort((a, b) => (parseInt(a.style.order || '0', 10) || 0) - (parseInt(b.style.order || '0', 10) || 0));
}

function makeSortable(container, axis, options = {}) {
    if (!container) return () => {};
    const {
        itemSelector = '',
        handleSelector = '.layout-drag-handle',
        onEnd = null,
        onTap = null,
        getDropContainer = null,
        getItems = null,
        getPlaceholderItems = null,
        allowDirectDrag = false,
    } = options;

    let activeState = null;

    const getDropMarker = () => {
        let marker = document.getElementById('layout-drop-marker');
        if (!marker) {
            marker = document.createElement('div');
            marker.id = 'layout-drop-marker';
            document.body.appendChild(marker);
        }
        return marker;
    };

    const computeInsertion = (targetContainer, clientPos, draggedItem) => {
        const allItems = (getItems ? getItems(targetContainer) : Array.from(targetContainer.querySelectorAll(itemSelector)));
        const others = allItems.filter(el => el !== draggedItem);
        const containerRect = targetContainer.getBoundingClientRect();

        if (others.length === 0) {
            return {
                insertIndex: 0,
                markerRect: axis === 'x'
                    ? { left: containerRect.left + containerRect.width / 2 - 1.5, top: containerRect.top + 4, width: 3, height: Math.max(32, containerRect.height - 8) }
                    : { left: containerRect.left, top: containerRect.top, width: containerRect.width, height: 3 },
            };
        }

        let insertIndex = others.length;
        let markerRect = null;

        if (axis === 'x') {
            // RTL visual order: higher rect.right/center comes first (index 0 on right)
            let closest = null;
            let minDist = Infinity;
            let afterClosest = false;
            others.forEach((item, idx) => {
                const r = item.getBoundingClientRect();
                const center = r.left + r.width / 2;
                const dist = Math.abs(clientPos - center);
                if (dist < minDist) {
                    minDist = dist;
                    closest = { item, idx, r, center };
                    afterClosest = clientPos < center;
                }
            });
            if (closest) {
                insertIndex = afterClosest ? closest.idx + 1 : closest.idx;
                const x = afterClosest ? closest.r.left - 4 : closest.r.right + 1;
                markerRect = {
                    left: x,
                    top: closest.r.top + 2,
                    width: 3,
                    height: Math.max(28, closest.r.height - 4),
                };
            }
        } else {
            let closest = null;
            let minDist = Infinity;
            let afterClosest = false;
            others.forEach((item, idx) => {
                const r = item.getBoundingClientRect();
                const center = r.top + r.height / 2;
                const dist = Math.abs(clientPos - center);
                if (dist < minDist) {
                    minDist = dist;
                    closest = { item, idx, r, center };
                    afterClosest = clientPos > center;
                }
            });
            if (closest) {
                insertIndex = afterClosest ? closest.idx + 1 : closest.idx;
                const y = afterClosest ? closest.r.bottom + 2 : closest.r.top - 5;
                markerRect = {
                    left: containerRect.left,
                    top: y,
                    width: containerRect.width,
                    height: 3,
                };
            }
        }

        return { insertIndex, markerRect };
    };

    const showDropMarker = (markerRect) => {
        if (!markerRect) return;
        const marker = getDropMarker();
        if (axis === 'x') marker.classList.add('vertical');
        else marker.classList.remove('vertical');
        marker.style.left = `${Math.round(markerRect.left)}px`;
        marker.style.top = `${Math.round(markerRect.top)}px`;
        marker.style.width = `${Math.round(markerRect.width)}px`;
        marker.style.height = `${Math.round(markerRect.height)}px`;
    };

    const scheduleGhostMove = (state) => {
        if (!state || !state.ghost || state.rafPending) return;
        state.rafPending = true;
        state.rafId = requestAnimationFrame(() => {
            state.rafPending = false;
            if (!state.ghost) return;
            const dx = state.lastX - state.startX;
            const dy = state.lastY - state.startY;
            state.ghost.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        });
    };

    const detachGlobalListeners = () => {
        document.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('pointerup', onPointerUp);
        document.removeEventListener('pointercancel', onPointerCancel);
        document.removeEventListener('lostpointercapture', onPointerCancel);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('blur', onWindowBlur);
    };

    const cleanupDrag = () => {
        detachGlobalListeners();
        if (activeState?.rafId) cancelAnimationFrame(activeState.rafId);
        activeState = null;
        if (activeDragCleanup === cleanupDrag) activeDragCleanup = null;
        cleanupStaleDragArtifacts();
    };

    const onVisibilityChange = () => {
        if (document.hidden && activeState) cleanupDrag();
    };

    const onWindowBlur = () => {
        if (activeState) cleanupDrag();
    };

    const onPointerDown = (e) => {
        const handle = e.target.closest(handleSelector);
        const item = itemSelector ? e.target.closest(itemSelector) : (handle ? handle.parentElement : null);
        if (!item) return;
        if (!handle && !allowDirectDrag) return;
        if (handle && !item.contains(handle)) return;

        if (activeDragCleanup) activeDragCleanup();
        closeIconPositionPopover();

        activeState = {
            pointerId: e.pointerId,
            item,
            startX: e.clientX,
            startY: e.clientY,
            lastX: e.clientX,
            lastY: e.clientY,
            moved: false,
            ghost: null,
            rafId: 0,
            rafPending: false,
            targetContainer: container,
            insertIndex: 0,
        };
        activeDragCleanup = cleanupDrag;

        document.addEventListener('pointermove', onPointerMove, { passive: false });
        document.addEventListener('pointerup', onPointerUp);
        document.addEventListener('pointercancel', onPointerCancel);
        document.addEventListener('lostpointercapture', onPointerCancel);
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('blur', onWindowBlur);

        e.preventDefault();
        e.stopPropagation();
    };

    const onPointerMove = (e) => {
        if (!activeState || e.pointerId !== activeState.pointerId) return;
        const state = activeState;
        state.lastX = e.clientX;
        state.lastY = e.clientY;
        const dx = state.lastX - state.startX;
        const dy = state.lastY - state.startY;
        if (!state.moved && Math.hypot(dx, dy) < 8) return;
        if (!state.moved) {
            state.moved = true;
            const rect = state.item.getBoundingClientRect();
            const ghost = state.item.cloneNode(true);
            ghost.classList.add('layout-drag-ghost');
            ghost.style.position = 'fixed';
            ghost.style.left = `${rect.left}px`;
            ghost.style.top = `${rect.top}px`;
            ghost.style.width = `${rect.width}px`;
            ghost.style.height = `${rect.height}px`;
            ghost.style.margin = '0';
            ghost.style.pointerEvents = 'none';
            ghost.style.zIndex = '9500';
            document.body.appendChild(ghost);
            state.ghost = ghost;

            const placeholders = getPlaceholderItems ? getPlaceholderItems(state.item) : [state.item];
            placeholders.forEach(el => el?.classList.add('layout-placeholder'));
            document.body.classList.add('layout-dragging-active');
            triggerHaptic('tap');
        }
        scheduleGhostMove(state);
        const dropTarget = getDropContainer ? getDropContainer(e, state.item) : container;
        if (dropTarget && dropTarget !== state.item) {
            const clientPos = axis === 'x' ? e.clientX : e.clientY;
            const { insertIndex, markerRect } = computeInsertion(dropTarget, clientPos, state.item);
            state.targetContainer = dropTarget;
            state.insertIndex = insertIndex;
            showDropMarker(markerRect);
        }
        e.preventDefault();
    };

    const onPointerUp = (e) => {
        if (!activeState || e.pointerId !== activeState.pointerId) return;
        const { item, moved, insertIndex, targetContainer } = activeState;
        cleanupDrag();
        if (!moved) {
            if (typeof onTap === 'function') onTap(item, e);
            return;
        }
        if (typeof onEnd === 'function') onEnd(item, insertIndex, targetContainer);
    };

    const onPointerCancel = (e) => {
        if (!activeState || (e.pointerId !== undefined && e.pointerId !== activeState.pointerId)) return;
        cleanupDrag();
    };

    container.addEventListener('pointerdown', onPointerDown);

    return () => {
        if (activeState) cleanupDrag();
        container.removeEventListener('pointerdown', onPointerDown);
    };
}

function attachDragHandle(el) {
    if (!el || el.querySelector(':scope > .layout-drag-handle')) return;
    const h = document.createElement('span');
    h.className = 'layout-drag-handle';
    h.setAttribute('aria-hidden', 'true');
    h.textContent = '⋮⋮';
    el.appendChild(h);
}

function endLayoutEdit() {
    if (activeDragCleanup) activeDragCleanup();
    closeIconPositionPopover();
    layoutEditCleanup.forEach(fn => { try { fn(); } catch {} });
    layoutEditCleanup = [];
    cleanupStaleDragArtifacts();
    ['leader-section', 'super-admin-section'].forEach(id => {
        document.getElementById(id)?.classList.remove('layout-edit');
    });
    document.querySelectorAll('.layout-drag-handle').forEach(el => el.remove());
    document.getElementById('layout-edit-bar')?.remove();
}

function syncGroupModeButtons() {
    const mode = loadLayoutPrefs().groupMode;
    document.getElementById('layout-group-together')?.classList.toggle('on', mode === 'together');
    document.getElementById('layout-group-separate')?.classList.toggle('on', mode !== 'together');
}

function enterLayoutEdit() {
    if (currentUserRole !== 'leader' && currentUserRole !== 'super') return;
    const isSuper = currentUserRole === 'super';
    const prefix = isSuper ? 'super' : 'leader';
    const sectionId = isSuper ? 'super-admin-section' : 'leader-section';
    const hubId = `${prefix}-hub`;
    const sectionEl = document.getElementById(sectionId);
    const hub = document.getElementById(hubId);
    if (!sectionEl || !hub) return;

    if (!hub.style.display || hub.style.display === 'none') {
        if (isSuper) window.showSuperHub();
        else window.showLeaderHub();
    }

    endLayoutEdit();
    applyLayoutPrefs();
    sectionEl.classList.add('layout-edit');

    const titleEl = document.getElementById(`${prefix}-header-title`);
    const { headerBar, rightWrap, endWrap } = getHeaderIconWraps(sectionEl, prefix);
    const bottomWrap = document.getElementById(`${prefix}-exit-bottom`);
    refreshLayoutEditHandles(sectionEl, prefix);

    // منع فتح التابات أو تنفيذ الأيقونات أثناء وضع التحرير
    const clickBlocker = (e) => {
        if (!sectionEl.classList.contains('layout-edit')) return;
        if (e.target.closest('#layout-edit-bar') || e.target.closest('#layout-icon-popover')) return;
        e.preventDefault();
        e.stopPropagation();
    };
    sectionEl.addEventListener('click', clickBlocker, true);
    layoutEditCleanup.push(() => sectionEl.removeEventListener('click', clickBlocker, true));

    const outsidePopoverClose = (e) => {
        const pop = document.getElementById('layout-icon-popover');
        if (pop && !pop.contains(e.target) && !e.target.closest('[data-layout-id]') && !e.target.closest('.header-identity')) {
            closeIconPositionPopover();
        }
    };
    document.addEventListener('click', outsidePopoverClose, true);
    layoutEditCleanup.push(() => document.removeEventListener('click', outsidePopoverClose, true));

    // 1. سحب وترتيب كروت الهب (بدون نقل DOM أثناء السحب)
    layoutEditCleanup.push(makeSortable(hub, 'y', {
        itemSelector: '[data-layout-id]',
        allowDirectDrag: true,
        getItems: (c) => getOrderedItemsInContainer(c, ':scope > [data-layout-id]'),
        onTap: (item) => {
            const id = getLayoutItemId(item, prefix);
            if (id) openItemSettingsPopover(id, item);
        },
        onEnd: (draggedItem, insertIndex) => {
            const draggedId = getLayoutItemId(draggedItem, prefix);
            if (!draggedId) return;
            const orderedIds = getOrderedItemsInContainer(hub, ':scope > [data-layout-id]')
                .map(el => getLayoutItemId(el, prefix))
                .filter(id => id && id !== draggedId);
            const idx = Math.max(0, Math.min(orderedIds.length, Number(insertIndex) || 0));
            orderedIds.splice(idx, 0, draggedId);
            const next = loadLayoutPrefs();
            next.tabOrder = orderedIds;
            saveLayoutPrefs(next);
            applyLayoutPrefs();
            refreshLayoutEditHandles(sectionEl, prefix);
        }
    }));

    // 2. سحب عنوان الاسم بين أعلى الهب وأسفله أو نقره لفتح الإعدادات (بدون setPointerCapture)
    if (titleEl) {
        let titleDrag = null;
        const scheduleTitleGhost = (state) => {
            if (!state.ghost || state.rafPending) return;
            state.rafPending = true;
            state.rafId = requestAnimationFrame(() => {
                state.rafPending = false;
                if (!state.ghost) return;
                const dx = state.lastX - state.startX;
                const dy = state.lastY - state.startY;
                state.ghost.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
            });
        };
        const detachTitleListeners = () => {
            document.removeEventListener('pointermove', onTitleMove);
            document.removeEventListener('pointerup', onTitleUp);
            document.removeEventListener('pointercancel', onTitleCancel);
            document.removeEventListener('lostpointercapture', onTitleCancel);
            document.removeEventListener('visibilitychange', onTitleVis);
            window.removeEventListener('blur', onTitleBlur);
        };
        const cleanupTitleDrag = () => {
            detachTitleListeners();
            if (titleDrag?.rafId) cancelAnimationFrame(titleDrag.rafId);
            titleDrag = null;
            if (activeDragCleanup === cleanupTitleDrag) activeDragCleanup = null;
            cleanupStaleDragArtifacts();
        };
        const onTitleVis = () => { if (document.hidden && titleDrag) cleanupTitleDrag(); };
        const onTitleBlur = () => { if (titleDrag) cleanupTitleDrag(); };
        const onTitleDown = (e) => {
            if (activeDragCleanup) activeDragCleanup();
            closeIconPositionPopover();
            titleDrag = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                lastX: e.clientX,
                lastY: e.clientY,
                moved: false,
                ghost: null,
                rafId: 0,
                rafPending: false,
            };
            activeDragCleanup = cleanupTitleDrag;
            document.addEventListener('pointermove', onTitleMove, { passive: false });
            document.addEventListener('pointerup', onTitleUp);
            document.addEventListener('pointercancel', onTitleCancel);
            document.addEventListener('lostpointercapture', onTitleCancel);
            document.addEventListener('visibilitychange', onTitleVis);
            window.addEventListener('blur', onTitleBlur);
            e.preventDefault();
            e.stopPropagation();
        };
        const onTitleMove = (e) => {
            if (!titleDrag || e.pointerId !== titleDrag.pointerId) return;
            titleDrag.lastX = e.clientX;
            titleDrag.lastY = e.clientY;
            if (!titleDrag.moved && Math.hypot(e.clientX - titleDrag.startX, e.clientY - titleDrag.startY) >= 8) {
                titleDrag.moved = true;
                const rect = titleEl.getBoundingClientRect();
                const ghost = titleEl.cloneNode(true);
                ghost.classList.add('layout-drag-ghost');
                ghost.style.position = 'fixed';
                ghost.style.left = `${rect.left}px`;
                ghost.style.top = `${rect.top}px`;
                ghost.style.width = `${rect.width}px`;
                ghost.style.height = `${rect.height}px`;
                ghost.style.margin = '0';
                ghost.style.pointerEvents = 'none';
                ghost.style.zIndex = '9500';
                document.body.appendChild(ghost);
                titleDrag.ghost = ghost;
                titleEl.classList.add('layout-placeholder');
                document.body.classList.add('layout-dragging-active');
                triggerHaptic('tap');
            }
            if (titleDrag.moved) scheduleTitleGhost(titleDrag);
            e.preventDefault();
        };
        const onTitleUp = (e) => {
            if (!titleDrag || e.pointerId !== titleDrag.pointerId) return;
            const moved = titleDrag.moved;
            cleanupTitleDrag();
            if (!moved) {
                openItemSettingsPopover('__name__', titleEl);
                return;
            }
            const hubRect = hub.getBoundingClientRect();
            const midY = hubRect.top + hubRect.height / 2;
            const next = loadLayoutPrefs();
            next.namePos = e.clientY > midY ? 'bottom' : 'top';
            saveLayoutPrefs(next);
            applyLayoutPrefs();
            refreshLayoutEditHandles(sectionEl, prefix);
        };
        const onTitleCancel = (e) => {
            if (!titleDrag || (e.pointerId !== undefined && e.pointerId !== titleDrag.pointerId)) return;
            cleanupTitleDrag();
        };
        titleEl.addEventListener('pointerdown', onTitleDown);
        layoutEditCleanup.push(() => {
            if (titleDrag) cleanupTitleDrag();
            titleEl.removeEventListener('pointerdown', onTitleDown);
        });
    }

    // 3. سحب أو نقر عناصر الهيدر (دعم groupMode === 'together' أو 'separate')
    if (headerBar) {
        layoutEditCleanup.push(makeSortable(headerBar, 'x', {
            itemSelector: '[data-layout-id]',
            allowDirectDrag: true,
            getDropContainer: (e) => {
                if (!rightWrap || !endWrap) return endWrap || rightWrap;
                const r = headerBar.getBoundingClientRect();
                const midX = r.left + r.width / 2;
                return e.clientX >= midX ? rightWrap : endWrap;
            },
            getItems: (c) => getOrderedItemsInContainer(c, ':scope > [data-layout-id]'),
            getPlaceholderItems: (draggedItem) => {
                const draggedId = getLayoutItemId(draggedItem, prefix);
                if (loadLayoutPrefs().groupMode === 'together' && isIconKey(draggedId)) {
                    const allHeader = [
                        ...getOrderedItemsInContainer(rightWrap, ':scope > [data-layout-id]'),
                        ...getOrderedItemsInContainer(endWrap, ':scope > [data-layout-id]'),
                    ];
                    return allHeader.filter(el => isIconKey(getLayoutItemId(el, prefix)));
                }
                return [draggedItem];
            },
            onTap: (item) => {
                const id = getLayoutItemId(item, prefix);
                if (id) openItemSettingsPopover(id, item);
            },
            onEnd: (draggedItem, insertIndex, targetContainer) => {
                const draggedId = getLayoutItemId(draggedItem, prefix);
                if (!draggedId) return;
                const next = loadLayoutPrefs();
                const targetSide = targetContainer === rightWrap ? 'start' : 'end';

                let startIds = getOrderedItemsInContainer(rightWrap, ':scope > [data-layout-id]')
                    .map(el => getLayoutItemId(el, prefix)).filter(Boolean);
                let endIds = getOrderedItemsInContainer(endWrap, ':scope > [data-layout-id]')
                    .map(el => getLayoutItemId(el, prefix)).filter(Boolean);

                if (next.groupMode === 'together' && isIconKey(draggedId)) {
                    const movingBlock = [];
                    const seen = new Set();
                    next.iconOrder.forEach(id => {
                        if (isIconKey(id) && (startIds.includes(id) || endIds.includes(id)) && !seen.has(id)) {
                            movingBlock.push(id);
                            seen.add(id);
                        }
                    });
                    [...startIds, ...endIds].forEach(id => {
                        if (isIconKey(id) && !seen.has(id)) {
                            movingBlock.push(id);
                            seen.add(id);
                        }
                    });
                    startIds = startIds.filter(id => !isIconKey(id));
                    endIds = endIds.filter(id => !isIconKey(id));
                    const targetList = targetSide === 'start' ? startIds : endIds;
                    const idx = Math.max(0, Math.min(targetList.length, Number(insertIndex) || 0));
                    targetList.splice(idx, 0, ...movingBlock);
                    movingBlock.forEach(id => {
                        next.iconSide[id] = targetSide;
                        next.place[id] = 'header';
                    });
                } else {
                    startIds = startIds.filter(id => id !== draggedId);
                    endIds = endIds.filter(id => id !== draggedId);
                    const targetList = targetSide === 'start' ? startIds : endIds;
                    const idx = Math.max(0, Math.min(targetList.length, Number(insertIndex) || 0));
                    targetList.splice(idx, 0, draggedId);
                    next.iconSide[draggedId] = targetSide;
                    next.place[draggedId] = 'header';
                }

                startIds.forEach(id => { next.iconSide[id] = 'start'; });
                endIds.forEach(id => { next.iconSide[id] = 'end'; });
                next.iconOrder = normalizeIconOrder([...startIds, ...endIds]);
                saveLayoutPrefs(next);
                applyLayoutPrefs();
                refreshLayoutEditHandles(sectionEl, prefix);
            }
        }));
    }

    // النقر على زرار الخروج لو كان أسفل الصفحة يفتح نفس القائمة
    if (bottomWrap) {
        const onBottomTap = (e) => {
            const btn = e.target.closest('[data-layout-id]');
            if (!btn) return;
            const id = getLayoutItemId(btn, prefix);
            if (id) openItemSettingsPopover(id, btn);
        };
        bottomWrap.addEventListener('click', onBottomTap);
        layoutEditCleanup.push(() => bottomWrap.removeEventListener('click', onBottomTap));
    }

    // شريط التحكم السفلي الثابت
    const editBar = document.createElement('div');
    editBar.id = 'layout-edit-bar';
    editBar.innerHTML = `
        <p class="layout-edit-hint">اسحب العناصر للترتيب أو اضغط على أي عنصر لتغيير مكانه وحجمه</p>
        <div class="layout-group-row">
            <button type="button" id="layout-group-together">الأربعة مع بعض</button>
            <button type="button" id="layout-group-separate">كل واحد لوحده</button>
        </div>
        <button type="button" id="layout-edit-done">تم</button>
        <button type="button" id="layout-edit-reset" class="prefs-test-secondary-btn">استعادة الوضع الافتراضي</button>
    `;
    document.body.appendChild(editBar);
    syncGroupModeButtons();

    document.getElementById('layout-group-together')?.addEventListener('click', () => {
        triggerHaptic('tap');
        const next = loadLayoutPrefs();
        next.groupMode = 'together';
        saveLayoutPrefs(next);
        applyLayoutPrefs();
        syncGroupModeButtons();
        refreshLayoutEditHandles(sectionEl, prefix);
    });
    document.getElementById('layout-group-separate')?.addEventListener('click', () => {
        triggerHaptic('tap');
        const next = loadLayoutPrefs();
        next.groupMode = 'separate';
        saveLayoutPrefs(next);
        applyLayoutPrefs();
        syncGroupModeButtons();
        refreshLayoutEditHandles(sectionEl, prefix);
    });
    document.getElementById('layout-edit-done')?.addEventListener('click', () => {
        triggerHaptic('tap');
        endLayoutEdit();
    });
    document.getElementById('layout-edit-reset')?.addEventListener('click', () => {
        triggerHaptic('tap');
        saveLayoutPrefs({
            tabOrder: [],
            iconOrder: DEFAULT_LAYOUT.iconOrder.slice(),
            iconSide: { ...DEFAULT_LAYOUT.iconSide },
            place: {},
            size: {},
            namePos: 'top',
            groupMode: 'separate',
        });
        applyLayoutPrefs();
        syncGroupModeButtons();
        refreshLayoutEditHandles(sectionEl, prefix);
        closeIconPositionPopover();
    });
}

window.startLayoutEditMode = function () {
    closeShineModal(preferencesModal, () => enterLayoutEdit());
};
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

    const useSvgParticles = true;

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
        el.innerHTML = (useSvgParticles && isSnow) ? shineIcon('snowflake') : shineIcon('star');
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

function shineIcon(name, extraClass = '') {
    const iconMap = {
        chocolate: 'chocolate',
        spark: 'spark',
    };
    const symbolId = iconMap[name] || name;
    return `<svg class="shine-ico ${extraClass}" aria-hidden="true"><use href="#shine-ico-${symbolId}"></use></svg>`;
}

if (document.body) {
    document.body.classList.toggle('capacitor-android', isCapacitorNativeApp());
}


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

function shineConfirm(message, options = {}) {
    const confirmText = options.confirmText || 'تأكيد';
    const cancelText = options.cancelText || 'إلغاء';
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
            cancelBtn.style.cssText = 'background:var(--btn-secondary-bg); margin-top:10px; color:var(--btn-secondary-text); border:1px solid var(--border-subtle); padding:12px; border-radius:12px; width:100%; font-weight:bold; cursor:pointer;';
            okBtn.parentNode.appendChild(cancelBtn);
        }
        okBtn.innerText = confirmText;
        cancelBtn.innerText = cancelText;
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

let isExitConfirmOpen = false;
async function confirmExitShineApp() {
    if (isExitConfirmOpen) return;
    isExitConfirmOpen = true;
    try {
        const ok = await shineConfirm('عايز تخرج من شاين؟', { confirmText: 'خروج', cancelText: 'إلغاء' });
        if (ok) {
            if (window.Capacitor?.Plugins?.App?.exitApp) {
                window.Capacitor.Plugins.App.exitApp();
            } else if (window.Capacitor?.Plugins?.App?.minimizeApp) {
                window.Capacitor.Plugins.App.minimizeApp();
            } else {
                window.close();
            }
        }
    } finally {
        isExitConfirmOpen = false;
    }
}

['login-exit-btn', 'child-exit-btn', 'leader-exit-btn', 'super-exit-btn'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        confirmExitShineApp();
    });
});


if (customAlertBtn && customAlertModal) {
    customAlertBtn.onclick = () => closeShineModal(customAlertModal);
}

// --- عناصر الواجهة العامة ---
const loginSection = document.getElementById('login-section');
const dashboardSection = document.getElementById('dashboard-section');
const leaderSection = document.getElementById('leader-section');
const superAdminSection = document.getElementById('super-admin-section');

const unifiedLoginForm = document.getElementById('unified-login-form');
const loginUsernameInput = document.getElementById('login-username');
const loginPasswordInput = document.getElementById('login-password');
const passwordPeekBtn = document.getElementById('password-peek-btn');
const loginTotpBox = document.getElementById('login-totp-box');
const loginTotpInput = document.getElementById('login-totp-input');
const loginBack2faBtn = document.getElementById('login-back-2fa-btn');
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
const superNotifBtn = document.getElementById('super-notif-btn');
const superNotifBadge = document.getElementById('super-notif-badge');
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
let currentLeaderTeams = ["All"];
let currentLeaderName = "";
let currentUserUsername = "";
let currentUserRole = "";

function normalizeTeamList(teams, fallbackTeam = '') {
    const raw = Array.isArray(teams) ? teams : [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        const name = String(item || '').trim();
        if (name && !seen.has(name)) {
            seen.add(name);
            out.push(name);
        }
    }
    if (!out.length) {
        const fb = String(fallbackTeam || '').trim();
        if (fb) out.push(fb);
    }
    return out;
}

function normalizeLeaderList(leaders, fallbackName = '', fallbackUsername = '', fallbackUid = '') {
    const out = [];
    const seen = new Set();
    const pushEntry = (entry) => {
        if (!entry) return;
        const name = String(entry.name || entry.displayName || '').trim();
        const username = String(entry.username || '').trim();
        const uid = String(entry.uid || entry.id || '').trim();
        if (!name && !username) return;
        const key = uid || (username ? `u:${username.toLowerCase()}` : `n:${normalizeText(name)}`);
        if (seen.has(key)) return;
        seen.add(key);
        out.push({ uid, name: name || username, username });
    };
    if (Array.isArray(leaders) && leaders.length) {
        leaders.forEach(pushEntry);
    }
    if (!out.length) {
        const fbName = String(fallbackName || '').trim();
        const fbUname = String(fallbackUsername || '').trim();
        const fbUid = String(fallbackUid || '').trim();
        if (fbName) {
            const parts = fbName.split(/[،,]/).map(s => s.trim()).filter(Boolean);
            if (parts.length > 1) {
                parts.forEach((p, idx) => pushEntry({ uid: idx === 0 ? fbUid : '', name: p, username: idx === 0 ? fbUname : '' }));
            } else {
                pushEntry({ uid: fbUid, name: fbName, username: fbUname });
            }
        } else if (fbUname) {
            pushEntry({ uid: fbUid, name: fbUname, username: fbUname });
        }
    }
    return out;
}

function formatTeamLeadersDisplay(teamObj) {
    if (!teamObj) return 'غير محدد';
    const list = normalizeLeaderList(teamObj.leaders, teamObj.leaderName, teamObj.leaderUsername, teamObj.leaderUid);
    if (list.length > 0) return list.map(l => l.name).filter(Boolean).join('، ');
    const raw = String(teamObj.leaderName || '').trim();
    return raw || 'غير محدد';
}

function getPrimaryLeaderName(teamObj) {
    if (!teamObj) return 'غير محدد';
    const list = normalizeLeaderList(teamObj.leaders, teamObj.leaderName, teamObj.leaderUsername, teamObj.leaderUid);
    const primaryUid = String(teamObj.primaryLeaderUid || '').trim();
    if (primaryUid && list.length > 0) {
        const found = list.find(l => l.uid && l.uid === primaryUid);
        if (found && found.name) return found.name;
    }
    if (list.length > 0 && list[0].name) return list[0].name;
    const raw = String(teamObj.leaderName || '').trim();
    return raw || 'غير محدد';
}

function isLeaderAllTeams() {
    return currentLeaderTeams.includes("All");
}

function setCurrentLeaderTeams(teams, fallbackTeam = "All") {
    const normalized = normalizeTeamList(teams, fallbackTeam);
    currentLeaderTeams = normalized.length ? normalized : ["All"];
    currentLeaderTeam = currentLeaderTeams.includes("All") ? "All" : currentLeaderTeams.join("، ");
    return currentLeaderTeams;
}

function leaderMatchesTeam(teamName) {
    return isLeaderAllTeams() || currentLeaderTeams.includes(teamName);
}

function getLeaderTeamsWithAll() {
    return Array.from(new Set([...currentLeaderTeams, "All"]));
}

async function getDocsForTeams(teams, buildQuery, catchFallback = null) {
    const uniqueTeams = Array.from(new Set((Array.isArray(teams) ? teams : []).filter(Boolean)));
    const results = await Promise.allSettled(uniqueTeams.map(async (t) => {
        if (typeof catchFallback === 'function') {
            return getDocs(buildQuery(t)).catch(() => getDocs(catchFallback(t)));
        }
        return getDocs(buildQuery(t));
    }));
    const seen = new Set();
    const docs = [];
    results.forEach(res => {
        if (res.status !== 'fulfilled' || !res.value) return;
        res.value.forEach(d => {
            if (!seen.has(d.id)) {
                seen.add(d.id);
                docs.push(d);
            }
        });
    });
    return docs;
}

let leaderArchiveTeamCursors = {};
let leaderArchiveTeamHasMore = {};

function populateLeaderTeamSelect(selectId, wrapperId, targetType) {
    const sel = document.getElementById(selectId);
    const wrap = document.getElementById(wrapperId);
    const scopedTeams = isLeaderAllTeams() ? [] : currentLeaderTeams;
    if (sel) {
        const prev = sel.value;
        sel.innerHTML = '';
        scopedTeams.forEach(t => {
            const opt = document.createElement('option');
            opt.value = t;
            opt.innerText = `فرقة: ${t}`;
            sel.appendChild(opt);
        });
        if (prev && scopedTeams.includes(prev)) sel.value = prev;
        else if (scopedTeams.length) sel.value = scopedTeams[0];
    }
    if (wrap) {
        wrap.style.display = (targetType === 'team' && scopedTeams.length > 1) ? 'block' : 'none';
    }
}

let editTaskId = null, editTeamId = null, editStoreId = null, editTeamStoreId = null, editLeaderId = null;

// --- دوال مساعدة ---
const BOOTSTRAP_CACHE_KEY = 'shine_bootstrap_v1';
const BOOTSTRAP_TTL_MS = 30 * 60 * 1000;
const ARCHIVE_PAGE_SIZE = 30;
let cachedBootstrapData = null;
let bootstrapSessionChecked = false;
let bootstrapFetchPromise = null;
let leaderArchiveLastDoc = null;
let leaderArchiveHasMore = false;
let leaderArchiveItems = [];
let superArchiveLastDoc = null;
let superArchiveHasMore = false;
let superArchiveItems = [];

function getThirtyDaysAgoDate() {
    return new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
}

function readBootstrapCache() {
    try {
        const raw = localStorage.getItem(BOOTSTRAP_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        const d = parsed.data;
        if (!d || !Array.isArray(d.tasks) || !Array.isArray(d.storeItems) || !Array.isArray(d.teamStoreItems) || !Array.isArray(d.teams) || !Array.isArray(d.levelConfigs)) {
            return null;
        }
        return { v: Number(parsed.v) || 0, ts: Number(parsed.ts) || 0, data: d };
    } catch {
        return null;
    }
}

function applyBootstrapToMemory(payload) {
    if (!payload) return;
    const levels = Array.isArray(payload.levelConfigs) ? payload.levelConfigs.slice() : [];
    levels.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
    cachedLevelConfigs = levels;
    if (Array.isArray(payload.storeItems) && Array.isArray(payload.teamStoreItems)) {
        cachedStoreData = { ts: Date.now(), personal: payload.storeItems, team: payload.teamStoreItems };
    }
    if (Array.isArray(payload.teams)) {
        cachedTeamsForPicker = payload.teams
            .filter(t => t && t.name)
            .map(t => ({
                name: t.name,
                leaderName: formatTeamLeadersDisplay(t),
                leaders: normalizeLeaderList(t.leaders, t.leaderName, t.leaderUsername, t.leaderUid),
                primaryLeaderUid: String(t.primaryLeaderUid || '').trim()
            }));
    }
}

function writeBootstrapCache(v, data, preserveTs = null) {
    const entry = { v: Number(v) || 1, ts: preserveTs || Date.now(), data };
    cachedBootstrapData = entry;
    applyBootstrapToMemory(data);
    try { localStorage.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify(entry)); } catch {}
    return entry;
}

async function loadBootstrapData(force = false) {
    if (!cachedBootstrapData) {
        cachedBootstrapData = readBootstrapCache();
    }
    const cache = cachedBootstrapData;
    const cacheFresh = Boolean(cache && cache.ts && (Date.now() - cache.ts < BOOTSTRAP_TTL_MS));
    if (!force && bootstrapSessionChecked && cacheFresh) {
        applyBootstrapToMemory(cache.data);
        return cache.data;
    }
    if (bootstrapFetchPromise && !force) {
        return bootstrapFetchPromise;
    }
    const task = (async () => {
        try {
            const shouldSendV = !force && cacheFresh && cache.v > 0;
            const path = shouldSendV ? `/api/bootstrap?v=${encodeURIComponent(cache.v)}` : '/api/bootstrap';
            const res = await shineApiRequest(path, { method: 'GET' });
            if (res.ok && res.data?.ok) {
                bootstrapSessionChecked = true;
                if (res.data.unchanged && cache) {
                    applyBootstrapToMemory(cache.data);
                    return cache.data;
                }
                const payload = {
                    tasks: Array.isArray(res.data.tasks) ? res.data.tasks : [],
                    storeItems: Array.isArray(res.data.storeItems) ? res.data.storeItems : [],
                    teamStoreItems: Array.isArray(res.data.teamStoreItems) ? res.data.teamStoreItems : [],
                    teams: Array.isArray(res.data.teams)
                        ? res.data.teams.map(t => ({
                            id: t?.id || '',
                            name: t?.name || '',
                            leaderName: t?.leaderName || '',
                            leaders: Array.isArray(t?.leaders) ? t.leaders : [],
                            primaryLeaderUid: String(t?.primaryLeaderUid || '').trim()
                        }))
                        : [],
                    levelConfigs: Array.isArray(res.data.levelConfigs) ? res.data.levelConfigs : []
                };
                writeBootstrapCache(res.data.v || 1, payload);
                return payload;
            }
        } catch (e) {
            console.warn('Bootstrap fetch skipped:', e?.message || e);
        } finally {
            bootstrapFetchPromise = null;
        }
        if (cache) {
            applyBootstrapToMemory(cache.data);
            return cache.data;
        }
        return null;
    })();
    if (!force) bootstrapFetchPromise = task;
    return task;
}

async function bumpAppDataVersion() {
    try {
        await setDoc(doc(db, "Settings", "AppDataVersion"), {
            v: increment(1),
            updatedAt: new Date()
        }, { merge: true });
        cachedBootstrapData = null;
        bootstrapSessionChecked = false;
        try { localStorage.removeItem(BOOTSTRAP_CACHE_KEY); } catch {}
    } catch (e) {
        console.warn("bumpAppDataVersion skipped:", e?.message || e);
    }
}

let cachedLevelConfigs = [];
async function fetchLevelConfigs(forceDirect = false) {
    await authReady;
    if (!forceDirect) {
        const boot = await loadBootstrapData();
        if (boot && Array.isArray(boot.levelConfigs)) {
            return;
        }
    }
    try {
        const snap = await getDocs(collection(db, "LevelConfigs"));
        cachedLevelConfigs = [];
        snap.forEach(d => cachedLevelConfigs.push({ id: d.id, ...d.data() }));
        cachedLevelConfigs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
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
    const fallback = document.getElementById('boot-fallback');
    if (fallback) fallback.remove();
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

function emptyStateHtml(msg, iconName = '') {
    return `<div class="empty-state">${iconName ? `<div class="empty-state-ico">${shineIcon(iconName, 'shine-ico-lg')}</div>` : ''}${msg}</div>`;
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

const proofScanPreviewCanvases = new WeakMap();

async function smartScanDocument(file, maxDim = 1280, targetMaxBytes = 100 * 1024) {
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
        const processedFile = new File([bestBlob], `${baseName}_scan.${bestExt}`, { type: bestType });
        proofScanPreviewCanvases.set(processedFile, canvas);
        return processedFile;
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
        const colors = ['#c6a66b', '#e59579', '#4e8369', '#d3c195', '#f4efe2', '#d3c195'];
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
        const isLeaderScoped = leaderSection && leaderSection.style.display === 'block' && !isLeaderAllTeams();
        const csvCell = (val) => {
            let s = String(val ?? '');
            if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
            return `"${s.replace(/"/g, '""')}"`;
        };
        let rows = [["Action", "Details", "Team", "Timestamp"]];
        let items = [];
        snap.forEach(d => {
            const data = d.data();
            if (isLeaderScoped && !currentLeaderTeams.includes(data.teamName) && data.teamName !== "All") return;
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

// --- 1. إدارة الجلسة ومعرف الجهاز والطلبات المحمية ---
function saveSession(role, data) {
    try {
        localStorage.setItem('shine_session', JSON.stringify({
            role,
            data,
            uid: shineAuth?.currentUser ? shineAuth.currentUser.uid : null
        }));
    } catch {}
}
function clearSession() {
    try { localStorage.removeItem('shine_session'); } catch {}
}

let cachedStepUpToken = '';
let cachedStepUpExpiresAt = 0;

function clearStepUpToken() {
    cachedStepUpToken = '';
    cachedStepUpExpiresAt = 0;
}

function setStepUpToken(token, expiresInSec = 300) {
    if (!token) return;
    cachedStepUpToken = token;
    cachedStepUpExpiresAt = Date.now() + Math.max(30, Number(expiresInSec) || 300) * 1000 - 10000;
}

async function getFirebaseBearerToken(forceRefresh = false) {
    const user = shineAuth?.currentUser;
    if (!user) return '';
    try {
        return await user.getIdToken(forceRefresh);
    } catch {
        return '';
    }
}

async function promptStepUp2FA() {
    const modal = document.getElementById('step-up-2fa-modal');
    const totpInput = document.getElementById('step-up-totp-input');
    const errEl = document.getElementById('step-up-error-msg');
    const confirmBtn = document.getElementById('step-up-confirm-btn');
    const cancelBtn = document.getElementById('step-up-cancel-btn');
    if (!modal || !totpInput || !confirmBtn || !cancelBtn) return null;

    return new Promise((resolve) => {
        totpInput.value = '';
        if (errEl) errEl.innerText = '';
        setButtonLoading(confirmBtn, false);

        const cleanup = (tokenVal) => {
            confirmBtn.onclick = null;
            cancelBtn.onclick = null;
            totpInput.onkeydown = null;
            closeShineModal(modal, () => resolve(tokenVal));
        };

        const submitStepUp = async () => {
            const totp = totpInput.value.trim();
            if (!/^\d{6}$/.test(totp)) {
                if (errEl) errEl.innerText = 'أدخل رمز التحقق المكوّن من 6 أرقام.';
                totpInput.focus();
                return;
            }
            if (errEl) errEl.innerText = '';
            setButtonLoading(confirmBtn, true, 'جاري التحقق...');
            try {
                const bearer = await getFirebaseBearerToken();
                const apiUrl = getShineApiUrl('/api/auth/step-up-2fa');
                if (!apiUrl) throw new Error('الخادم غير متاح');
                const res = await fetch(apiUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {})
                    },
                    body: JSON.stringify({ totp })
                });
                const json = await res.json().catch(() => ({}));
                if (!res.ok || !json.ok || !json.stepUpToken) {
                    if (errEl) errEl.innerText = json?.error || 'رمز التحقق غير صحيح.';
                    setButtonLoading(confirmBtn, false);
                    return;
                }
                setStepUpToken(json.stepUpToken, json.expiresInSec || 300);
                cleanup(json.stepUpToken);
            } catch (e) {
                if (errEl) errEl.innerText = e?.message || 'تعذر التحقق.';
                setButtonLoading(confirmBtn, false);
            }
        };

        confirmBtn.onclick = submitStepUp;
        cancelBtn.onclick = () => cleanup(null);
        totpInput.onkeydown = (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                submitStepUp();
            }
        };

        showShineModal(modal);
        setTimeout(() => totpInput.focus(), 120);
    });
}

async function shineApiRequest(apiPath, options = {}) {
    const {
        method = 'GET',
        body = undefined,
        requireAuth = true,
        requireStepUp = false,
        isBinary = false,
        _retriedStepUp = false
    } = options;

    if (!cachedSiteApiBaseUrl && isCapacitorNativeApp()) {
        await loadSettings().catch(() => {});
    }
    const url = getShineApiUrl(apiPath);
    if (!url) {
        throw new Error('رابط الخادم غير مضبوط في الإعدادات.');
    }

    const headers = {};
    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }
    if (requireAuth) {
        const bearer = await getFirebaseBearerToken();
        if (!bearer) {
            throw new Error('انتهت جلسة الدخول، أعد تسجيل الدخول.');
        }
        headers['Authorization'] = `Bearer ${bearer}`;
    }
    if (requireStepUp) {
        if (!cachedStepUpToken || Date.now() >= cachedStepUpExpiresAt) {
            const obtained = await promptStepUp2FA();
            if (!obtained) throw new Error('تم إلغاء التحقق الثنائي.');
        }
        headers['X-Shine-StepUp'] = cachedStepUpToken;
    } else if (cachedStepUpToken && Date.now() < cachedStepUpExpiresAt) {
        headers['X-Shine-StepUp'] = cachedStepUpToken;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 20000) : null;
    let res;
    try {
        res = await fetch(url, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined,
            cache: 'no-store',
            signal: controller ? controller.signal : undefined
        });
    } catch {
        throw new Error('تعذر الاتصال بالخادم. تأكد من الإنترنت وحاول تاني.');
    } finally {
        if (timeoutId) clearTimeout(timeoutId);
    }

    if (isBinary) {
        if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(errJson?.error || `تعذر تحميل الملف (${res.status})`);
        }
        return { ok: true, status: res.status, blob: await res.blob() };
    }

    const json = await res.json().catch(() => ({}));
    if (res.status === 403 && json?.stepUpRequired && !_retriedStepUp) {
        clearStepUpToken();
        const obtained = await promptStepUp2FA();
        if (!obtained) {
            throw new Error(json?.error || 'تتطلب هذه العملية التحقق الثنائي (2FA).');
        }
        return shineApiRequest(apiPath, { ...options, requireStepUp: true, _retriedStepUp: true });
    }

    return { ok: res.ok, status: res.status, data: json };
}

// --- إدارة روابط الصور الخاصة (Object URL Cache + Revocation) ---
const proofBlobUrlCache = new Map();

function revokeProofBlobUrls() {
    for (const url of proofBlobUrlCache.values()) {
        try { URL.revokeObjectURL(url); } catch {}
    }
    proofBlobUrlCache.clear();
}

async function fetchProofObjectUrl(proofKey, thumb = false) {
    const cleanKey = String(proofKey || '').trim();
    if (!cleanKey) return '';
    const cacheId = `${cleanKey}:${thumb ? 'thumb' : 'full'}`;
    if (proofBlobUrlCache.has(cacheId)) {
        return proofBlobUrlCache.get(cacheId);
    }
    const { blob } = await shineApiRequest(
        `/api/proofs/file?key=${encodeURIComponent(cleanKey)}&thumb=${thumb ? '1' : '0'}`,
        { method: 'GET', isBinary: true }
    );
    const objUrl = URL.createObjectURL(blob);
    proofBlobUrlCache.set(cacheId, objUrl);
    return objUrl;
}

async function hydrateProofImages(containerEl) {
    if (!containerEl) return;
    const imgs = containerEl.querySelectorAll('img[data-proof-key]');
    for (const img of imgs) {
        const key = img.getAttribute('data-proof-key');
        if (!key) continue;
        try {
            const url = await fetchProofObjectUrl(key, true);
            if (url) img.src = url;
        } catch {
            img.alt = 'تعذر تحميل الصورة';
        }
    }
}

const SITE_CONFIG_CACHE_KEY = 'shine_site_config_cache';
const SITE_CONFIG_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

async function getSiteConfigCached(ttlMs = SITE_CONFIG_CACHE_TTL_MS) {
    try {
        const raw = localStorage.getItem(SITE_CONFIG_CACHE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.ts && parsed.data && (Date.now() - parsed.ts < ttlMs)) {
                return parsed.data;
            }
        }
    } catch {}
    await authReady;
    const siteSnap = await getDoc(doc(db, "Settings", "SiteConfig"));
    if (!siteSnap.exists()) return null;
    const s = siteSnap.data() || {};
    const data = {
        tagline: s.tagline || "",
        description: s.description || "",
        liveVersion: s.liveVersion || "",
        liveApkUrl: s.liveApkUrl || "",
        liveReleaseNotes: s.liveReleaseNotes || "",
        liveUpdatedAt: s.liveUpdatedAt || "",
        draftVersion: s.draftVersion || "",
        draftApkUrl: s.draftApkUrl || "",
        draftReleaseNotes: s.draftReleaseNotes || "",
        draftUpdatedAt: s.draftUpdatedAt || "",
        apiBaseUrl: s.apiBaseUrl || ""
    };
    const apiBaseVal = normalizeApiBaseUrl(data.apiBaseUrl);
    if (apiBaseVal) {
        cachedSiteApiBaseUrl = apiBaseVal;
        try { localStorage.setItem('shine_api_base_url', apiBaseVal); } catch {}
    }
    try { localStorage.setItem(SITE_CONFIG_CACHE_KEY, JSON.stringify({ ts: Date.now(), data })); } catch {}
    return data;
}

async function loadSettings() {
    try {
        const data = await getSiteConfigCached(SITE_CONFIG_CACHE_TTL_MS);
        if (data) {
            const apiBaseVal = normalizeApiBaseUrl(data.apiBaseUrl || '');
            if (apiBaseVal) {
                cachedSiteApiBaseUrl = apiBaseVal;
                try { localStorage.setItem('shine_api_base_url', apiBaseVal); } catch {}
            }
        }
    } catch (e) { console.warn("SiteConfig load skipped:", e.message || e); }
    fetchPublicRuntimeConfig(2000).catch(() => {});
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

async function verifyAndBindChildDevice() {
    const myDeviceId = await getOrCreateDeviceId();
    const myDeviceLabel = await getDeviceLabel();
    const res = await shineApiRequest('/api/child/bind-device', {
        method: 'POST',
        body: { deviceId: myDeviceId, deviceLabel: myDeviceLabel }
    });
    if (res.status === 403 && res.data?.deviceDisabled) {
        return {
            allowed: false,
            deviceDisabled: true,
            oldDeviceLabel: res.data.oldDeviceLabel || 'جهاز موقوف',
            myDeviceId: res.data.myDeviceId || myDeviceId,
            myDeviceLabel: res.data.myDeviceLabel || myDeviceLabel
        };
    }
    if (res.status === 403 && res.data?.deviceLocked) {
        return {
            allowed: false,
            maxDevicesReached: Boolean(res.data.maxDevicesReached),
            oldDeviceLabel: res.data.oldDeviceLabel || 'جهاز مسجل مسبقاً',
            myDeviceId: res.data.myDeviceId || myDeviceId,
            myDeviceLabel: res.data.myDeviceLabel || myDeviceLabel
        };
    }
    if (!res.ok || !res.data?.allowed) {
        throw new Error(res.data?.error || 'تعذر التحقق من ربط الجهاز.');
    }
    return { allowed: true, deviceId: myDeviceId, deviceLabel: res.data.deviceLabel || myDeviceLabel };
}

async function showDeviceLockModal(ctx) {
    pendingLockContext = ctx;
    const modal = document.getElementById('device-lock-modal');
    if (!modal) return;
    const pillEl = document.getElementById('lock-modal-pill');
    const titleEl = document.getElementById('lock-modal-title');
    const msgEl = document.getElementById('lock-modal-message');
    const nameEl = document.getElementById('lock-child-name');
    const oldEl = document.getElementById('lock-old-device-label');
    const newEl = document.getElementById('lock-new-device-label');
    const reasonEl = document.getElementById('lock-request-reason');
    const statusEl = document.getElementById('lock-request-status');
    const submitBtn = document.getElementById('lock-request-submit-btn');

    if (ctx.deviceDisabled) {
        if (pillEl) pillEl.innerHTML = `${shineIcon('lock')} الجهاز موقوف`;
        if (titleEl) titleEl.innerText = 'تم إيقاف هذا الجهاز';
        if (msgEl) msgEl.innerText = 'الجهاز ده موقوف من القائد الأعلى، كلّم القائد الأعلى عشان يفعّله لك تاني أو يعرفك سبب الإيقاف.';
    } else if (ctx.maxDevicesReached) {
        if (pillEl) pillEl.innerHTML = `${shineIcon('lock')} تم الوصول للحد الأقصى`;
        if (titleEl) titleEl.innerText = 'وصلت لأقصى عدد أجهزة';
        if (msgEl) msgEl.innerText = 'الحساب وصل لأقصى عدد أجهزة مسموح (٥ أجهزة). لازم تطلب من القائد الأعلى يفكلك جهاز قبل ما تدخل من جهاز جديد.';
    } else {
        if (pillEl) pillEl.innerHTML = `${shineIcon('lock')} جهاز جديد`;
        if (titleEl) titleEl.innerText = 'الحساب مفتوح على جهاز تاني';
        if (msgEl) msgEl.innerText = 'لازم القائد الأعلى يوافق على الجهاز الجديد عشان تقدر تدخل منه. ابعت طلب موافقة من الزر اللي تحت.';
    }

    if (nameEl) nameEl.innerText = ctx.childName || 'بطل SHINE';
    if (oldEl) oldEl.innerText = ctx.oldDeviceLabel || 'جهاز آخر';
    if (newEl) newEl.innerText = `${ctx.myDeviceLabel} (${String(ctx.myDeviceId || '').slice(0, 10)}...)`;
    if (reasonEl) {
        reasonEl.value = '';
        reasonEl.style.display = ctx.deviceDisabled ? 'none' : '';
    }
    if (statusEl) {
        statusEl.style.display = 'none';
        statusEl.innerText = '';
    }
    if (submitBtn) {
        setButtonLoading(submitBtn, false);
        submitBtn.style.display = ctx.deviceDisabled ? 'none' : 'block';
    }

    showShineModal(modal);
}

document.getElementById('lock-request-submit-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('lock-request-submit-btn');
    const statusEl = document.getElementById('lock-request-status');
    if (!pendingLockContext || !btn || btn.disabled) return;
    const reason = (document.getElementById('lock-request-reason')?.value || '').trim() || 'تسجيل الدخول من جهاز جديد';
    setButtonLoading(btn, true, "جاري إرسال الطلب...");
    try {
        const res = await shineApiRequest('/api/child/device-request', {
            method: 'POST',
            body: {
                newDeviceId: pendingLockContext.myDeviceId,
                newDeviceLabel: pendingLockContext.myDeviceLabel,
                reason
            }
        });
        if (!res.ok || !res.data?.ok) {
            throw new Error(res.data?.error || 'تعذر إرسال الطلب.');
        }
        if (res.data.alreadyPending) {
            if (statusEl) {
                statusEl.innerHTML = `${shineIcon('clock')} تم إرسال طلبك مسبقاً وهو قيد مراجعة القائد الأعلى.`;
                statusEl.style.display = 'block';
            }
            btn.style.display = 'none';
            return;
        }
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        if (statusEl) {
            statusEl.innerHTML = `${shineIcon('check')} تم إرسال الطلب للقائد الأعلى بنجاح! أول ما يوافق هتقدر تفتح حسابك من هنا.`;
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
        return `لم يتم اكتمال مواعيد الأيام السبعة لهذا الأسبوع بعد ${shineIcon('clock')}`;
    }
    const items = WEEKDAYS_AR.map(w => `${w.label}: ${formatTimeArabic12h(cfg.dayTimes[w.id])}`).join(' • ');
    return `المواعيد المفعّلة (${cfg.weekKey === getCurrentWeekKey() ? `هذا الأسبوع ${shineIcon('check')}` : `أسبوع سابق — يرجى التأكيد ${shineIcon('clock')}`}): ${escapeHtml(items)}`;
}

function updateDayTimesProgressEl(progressEl, dayTimesMap) {
    if (!progressEl) return;
    const filledCount = WEEKDAYS_AR.length - getMissingReminderDays(dayTimesMap).length;
    if (filledCount === WEEKDAYS_AR.length) {
        progressEl.innerHTML = `ممتاز! تم تحديد مواعيد كل الأيام (${filledCount} من 7) ${shineIcon('check')}`;
        progressEl.classList.add('complete');
    } else {
        progressEl.innerHTML = `تم تحديد ${filledCount} من 7 أيام — لازم كل الأيام يبقي ليها ميعاد ${shineIcon('clock')}`;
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

let activeShineTimePickerCleanup = null;

function parseTime24To12(timeStr) {
    if (!isValidTimeStr(timeStr)) return { hour12: 8, minute: 0, period: 'PM' };
    const [hRaw, mRaw] = timeStr.trim().split(':');
    let h = Math.min(23, Math.max(0, parseInt(hRaw, 10) || 0));
    const m = Math.min(55, Math.max(0, Math.round((parseInt(mRaw, 10) || 0) / 5) * 5));
    const period = h >= 12 ? 'PM' : 'AM';
    let hour12 = h % 12;
    if (hour12 === 0) hour12 = 12;
    return { hour12, minute: m, period };
}

function buildTime24From12(hour12, minute, period) {
    let h = Math.min(12, Math.max(1, parseInt(hour12, 10) || 12));
    if (period === 'PM') {
        h = h === 12 ? 12 : h + 12;
    } else {
        h = h === 12 ? 0 : h;
    }
    const m = Math.min(55, Math.max(0, parseInt(minute, 10) || 0));
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function ensureShineTimePickerModal() {
    let modal = document.getElementById('shine-time-picker-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'shine-time-picker-modal';
    modal.style.display = 'none';
    modal.innerHTML = `
        <div class="shine-tp-sheet" role="dialog" aria-modal="true" aria-labelledby="shine-tp-title">
            <div class="shine-tp-handle"></div>
            <div class="shine-tp-header">
                <h3 id="shine-tp-title" class="shine-tp-title">اختار الميعاد</h3>
                <span id="shine-tp-preview" class="shine-tp-preview">--:--</span>
            </div>
            <div class="shine-tp-labels">
                <span>الساعة</span>
                <span>الدقيقة</span>
                <span>ص / م</span>
            </div>
            <div class="shine-tp-cols">
                <div class="shine-tp-col" id="shine-tp-hours"></div>
                <div class="shine-tp-col" id="shine-tp-minutes"></div>
                <div class="shine-tp-col shine-tp-ampm" id="shine-tp-ampm">
                    <button type="button" class="shine-tp-item" data-period="AM">ص</button>
                    <button type="button" class="shine-tp-item" data-period="PM">م</button>
                </div>
            </div>
            <div class="shine-tp-actions">
                <button type="button" id="shine-tp-confirm" class="shine-tp-confirm">تأكيد</button>
                <button type="button" id="shine-tp-cancel" class="shine-tp-cancel">إلغاء</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    return modal;
}

function openShineTimePicker({ dayLabel, initialValue, onConfirm }) {
    if (typeof activeShineTimePickerCleanup === 'function') {
        activeShineTimePickerCleanup();
    }
    const modal = ensureShineTimePickerModal();
    const titleEl = modal.querySelector('#shine-tp-title');
    const previewEl = modal.querySelector('#shine-tp-preview');
    const hoursCol = modal.querySelector('#shine-tp-hours');
    const minutesCol = modal.querySelector('#shine-tp-minutes');
    const ampmCol = modal.querySelector('#shine-tp-ampm');
    const confirmBtn = modal.querySelector('#shine-tp-confirm');
    const cancelBtn = modal.querySelector('#shine-tp-cancel');

    const init = parseTime24To12(initialValue);
    let selHour = init.hour12;
    let selMinute = init.minute;
    let selPeriod = init.period;

    if (titleEl) titleEl.innerText = dayLabel ? `ميعاد يوم ${dayLabel}` : 'اختار الميعاد';

    const updatePreview = () => {
        if (previewEl) {
            const val24 = buildTime24From12(selHour, selMinute, selPeriod);
            previewEl.innerText = formatTimeArabic12h(val24);
        }
    };

    hoursCol.innerHTML = '';
    for (let h = 1; h <= 12; h++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `shine-tp-item${h === selHour ? ' active' : ''}`;
        b.dataset.hour = String(h);
        b.innerText = String(h);
        b.addEventListener('click', () => {
            triggerHaptic('tap');
            selHour = h;
            hoursCol.querySelectorAll('.shine-tp-item').forEach(el => el.classList.toggle('active', el === b));
            updatePreview();
        });
        hoursCol.appendChild(b);
    }

    minutesCol.innerHTML = '';
    for (let m = 0; m < 60; m += 5) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `shine-tp-item${m === selMinute ? ' active' : ''}`;
        b.dataset.minute = String(m);
        b.innerText = String(m).padStart(2, '0');
        b.addEventListener('click', () => {
            triggerHaptic('tap');
            selMinute = m;
            minutesCol.querySelectorAll('.shine-tp-item').forEach(el => el.classList.toggle('active', el === b));
            updatePreview();
        });
        minutesCol.appendChild(b);
    }

    const syncPeriodBtns = () => {
        ampmCol.querySelectorAll('.shine-tp-item').forEach(el => {
            el.classList.toggle('active', el.dataset.period === selPeriod);
        });
    };
    syncPeriodBtns();
    ampmCol.querySelectorAll('.shine-tp-item').forEach(el => {
        el.onclick = () => {
            triggerHaptic('tap');
            selPeriod = el.dataset.period === 'AM' ? 'AM' : 'PM';
            syncPeriodBtns();
            updatePreview();
        };
    });

    updatePreview();
    modal.style.display = 'flex';
    setTimeout(() => {
        hoursCol.querySelector('.shine-tp-item.active')?.scrollIntoView({ block: 'center' });
        minutesCol.querySelector('.shine-tp-item.active')?.scrollIntoView({ block: 'center' });
    }, 30);

    const close = () => {
        modal.style.display = 'none';
        confirmBtn.onclick = null;
        cancelBtn.onclick = null;
        modal.onclick = null;
        activeShineTimePickerCleanup = null;
    };
    activeShineTimePickerCleanup = close;

    confirmBtn.onclick = () => {
        triggerHaptic('tap');
        const nextVal = buildTime24From12(selHour, selMinute, selPeriod);
        close();
        if (typeof onConfirm === 'function') onConfirm(nextVal);
    };
    cancelBtn.onclick = () => {
        triggerHaptic('tap');
        close();
    };
    modal.onclick = (e) => {
        if (e.target === modal) close();
    };
}

function renderDayTimeRows(containerEl, stateMap, progressEl) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    WEEKDAYS_AR.forEach(w => {
        const currentVal = isValidTimeStr(stateMap[w.id]) ? stateMap[w.id] : '';
        const row = document.createElement('div');
        row.className = `day-time-row day-time-row-clickable ${currentVal ? 'filled' : 'missing'}`;
        row.dataset.dayId = String(w.id);

        const info = document.createElement('div');
        info.className = 'day-time-row-info';

        const nameEl = document.createElement('span');
        nameEl.className = 'day-time-row-name';
        nameEl.innerText = w.label;

        const badgeEl = document.createElement('span');
        badgeEl.className = 'day-time-row-badge';
        badgeEl.innerHTML = currentVal ? `محدد (${escapeHtml(formatTimeArabic12h(currentVal))}) ${shineIcon('check')}` : `مطلوب تحديد الميعاد ${shineIcon('clock')}`;

        info.appendChild(nameEl);
        info.appendChild(badgeEl);

        const timeBtn = document.createElement('button');
        timeBtn.type = 'button';
        timeBtn.className = 'day-time-display-btn';
        timeBtn.setAttribute('aria-label', `ميعاد يوم ${w.label}`);
        timeBtn.innerText = currentVal ? formatTimeArabic12h(currentVal) : 'اختار الميعاد';

        const applyRowVal = (val) => {
            const clean = String(val || '').trim();
            const valid = isValidTimeStr(clean);
            stateMap[w.id] = valid ? clean : '';
            row.classList.toggle('filled', valid);
            row.classList.toggle('missing', !valid);
            row.classList.remove('missing-alert');
            badgeEl.innerHTML = valid ? `محدد (${escapeHtml(formatTimeArabic12h(clean))}) ${shineIcon('check')}` : `مطلوب تحديد الميعاد ${shineIcon('clock')}`;
            timeBtn.innerText = valid ? formatTimeArabic12h(clean) : 'اختار الميعاد';
            updateDayTimesProgressEl(progressEl, stateMap);
        };

        const openPicker = () => {
            triggerHaptic('open');
            openShineTimePicker({
                dayLabel: w.label,
                initialValue: isValidTimeStr(stateMap[w.id]) ? stateMap[w.id] : '',
                onConfirm: (nextVal) => applyRowVal(nextVal)
            });
        };

        row.addEventListener('click', (e) => {
            if (e.target === timeBtn) return;
            openPicker();
        });
        timeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            openPicker();
        });

        row.appendChild(info);
        row.appendChild(timeBtn);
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
                        title: 'تجربة تذكير مهام SHINE',
                        body: 'ممتاز! التنبيهات المحلية شغالة لكل يوم بميعاده حتى بدون إنترنت',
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
                    title: `مهام SHINE ليوم ${w.label}!`,
                    body: 'يلا افتح التطبيق واعمل مهامك النهاردة واجمع LUMIO وREY',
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
                        await reg.showNotification('تجربة تذكير مهام SHINE', {
                            body: 'التذكير الأسبوعي محفوظ! (في نسخة الأندرويد يعمل كل يوم في ميعاده بدون نت)',
                            icon: './icon-512.png'
                        });
                        return { native: false, webShown: true };
                    }
                }
                new Notification('تجربة تذكير مهام SHINE', {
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
    if (summaryEl) summaryEl.innerHTML = formatReminderSummaryText(cfg);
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
        alert(`مينفعش تطلع من التاب غير لما تحط ميعاد لكل أيام الأسبوع السبعة!\nالأيام اللي لسه من غير ميعاد: ${missingNames}`);
        return false;
    }

    const existing = loadWeeklyReminderConfig(currentChildId);
    if (!existing || existing.weekKey !== getCurrentWeekKey() || !areDayTimeMapsEqual(existing.dayTimes, prefDayTimesMap)) {
        const saved = saveWeeklyReminderConfig(currentChildId, prefDayTimesMap);
        scheduleWeeklyLocalNotifications(saved.dayTimes, false);
        const summaryEl = document.getElementById('pref-reminder-summary');
        if (summaryEl) summaryEl.innerHTML = formatReminderSummaryText(saved);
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
        return alert(`لازم تحط ميعاد لكل أيام الأسبوع السبعة قبل المتابعة!\nالأيام الناقصة: ${missingNames}`);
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
        return alert(`مينفعش تسيب يوم من غير ميعاد! حدد ميعاد لكل الـ 7 أيام أولاً:\nالأيام الناقصة: ${missingNames}`);
    }
    setButtonLoading(btn, true, "جاري التحديث...");
    try {
        const saved = saveWeeklyReminderConfig(currentChildId, prefDayTimesMap);
        await scheduleWeeklyLocalNotifications(saved.dayTimes, false);
        syncChildReminderPrefsUI();
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        alert("تم حفظ وجدولة مواعيد كل أيام الأسبوع السبعة على جهازك بنجاح!");
    } finally {
        setButtonLoading(btn, false);
    }
});

document.getElementById('pref-test-reminder-btn')?.addEventListener('click', async () => {
    const res = await scheduleWeeklyLocalNotifications(prefDayTimesMap, true);
    triggerHaptic('festiveTap');
    if (!res.native && !res.webShown) {
        alert("معاينة: مهام SHINE بتنادي يا بطل! (في تطبيق الأندرويد سيظهر كإشعار نظام كل يوم في ميعاده حتى بدون إنترنت).");
    }
});

// --- نظام النوع الثاني: إشعارات Push (FCM) بأقل استهلاك للكتابة ---
if ('serviceWorker' in navigator && !isCapacitorNativeApp() && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
}

let webPushMessagingInstance = null;
let webPushMessageListenerBound = false;
let webPushRegInFlight = false;

function getActiveVapidKey() {
    return String(cachedPublicConfig?.vapidKey || startupPublicCfg?.vapidKey || '').trim();
}

function canUseWebPush() {
    try {
        if (isCapacitorNativeApp() || window.Capacitor?.Plugins?.PushNotifications) return false;
        if (!window.location.protocol.startsWith('http')) return false;
        return ('serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window);
    } catch {
        return false;
    }
}

async function waitForServiceWorkerActive(swReg, timeoutMs = 8000) {
    if (!swReg || swReg.active) return swReg;
    const worker = swReg.installing || swReg.waiting;
    if (!worker) return swReg;
    await new Promise((resolve) => {
        const timer = setTimeout(resolve, timeoutMs);
        const onState = () => {
            if (worker.state === 'activated' || worker.state === 'redundant') {
                clearTimeout(timer);
                worker.removeEventListener('statechange', onState);
                resolve();
            }
        };
        worker.addEventListener('statechange', onState);
    });
    return swReg;
}

async function registerWebPushTokenAfterLogin(childId, permissionPromise = null) {
    if (!childId || !canUseWebPush() || webPushRegInFlight) return;
    const vapidKey = getActiveVapidKey();
    if (!vapidKey) return;
    webPushRegInFlight = true;
    try {
        let perm = Notification.permission;
        if (permissionPromise) {
            perm = await permissionPromise;
        }
        if (perm !== 'granted') return;

        const swReg = await navigator.serviceWorker.register('./firebase-messaging-sw.js', {
            scope: './firebase-cloud-messaging-push-scope'
        });
        await waitForServiceWorkerActive(swReg);
        if (!swReg.active) return;

        if (!webPushMessagingInstance) {
            webPushMessagingInstance = getMessaging(app);
        }
        if (!webPushMessageListenerBound) {
            webPushMessageListenerBound = true;
            onMessage(webPushMessagingInstance, () => {
                try {
                    const now = Date.now();
                    if (now - lastPushRefreshAt < 10000) return;
                    lastPushRefreshAt = now;
                    checkUnreadNotifications();
                    checkEnvelopes();
                } catch {}
            });
        }
        const token = await getToken(webPushMessagingInstance, {
            vapidKey,
            serviceWorkerRegistration: swReg
        });
        if (!token) return;

        const deviceId = await getOrCreateDeviceId().catch(() => '');
        const deviceLabel = await getDeviceLabel().catch(() => 'متصفح ويب');
        if (!deviceId || deviceId.length < 6) return;

        const metaKey = `shine_web_fcm_meta_${childId}`;
        let prev = null;
        try { prev = JSON.parse(localStorage.getItem(metaKey) || 'null'); } catch {}
        const dbHasSameToken = Boolean(currentChildDataCache && currentChildDataCache.fcmToken === token);
        if (prev && prev.token === token && prev.deviceId === deviceId && dbHasSameToken) return;

        const res = await shineApiRequest('/api/child/web-push-token', {
            method: 'POST',
            body: { token, deviceId, deviceLabel }
        });
        if (res.ok) {
            if (currentChildDataCache) {
                currentChildDataCache.fcmToken = token;
            }
            try {
                localStorage.setItem(metaKey, JSON.stringify({ token, deviceId, ts: Date.now() }));
            } catch {}
        }
    } catch {} finally {
        webPushRegInFlight = false;
    }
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
    // Silent background registration — no push status UI shown in child account tab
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
        const subRes = await shineApiRequest('/api/push/subscribe-topic', {
            method: 'POST',
            body: {
                token,
                childId,
                oldTeamName: prev?.team || ''
            }
        });
        if (subRes.ok && Array.isArray(subRes.data?.topics)) {
            subscribedTopics = subRes.data.topics;
        }
        if (currentChildDataCache) {
            currentChildDataCache.fcmToken = token;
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

let lastPushRefreshAt = 0;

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
            const refreshFromPush = () => {
                const now = Date.now();
                if (now - lastPushRefreshAt < 10000) return;
                lastPushRefreshAt = now;
                checkUnreadNotifications();
                checkEnvelopes();
            };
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
                            title: notif.title || 'SHINE',
                            body: notif.body || 'لديك إشعار جديد!',
                            schedule: { at: new Date(Date.now() + 200), allowWhileIdle: true },
                            channelId: 'shine_push_alerts'
                        }]
                    }).catch(() => {});
                }
                refreshFromPush();
            });
            pushPlugin.addListener('pushNotificationActionPerformed', () => {
                refreshFromPush();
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
    if (currentUserRole !== 'super') return;
    notifPruneCounter++;
    if (notifPruneCounter % 4 !== 0) return;
    try {
        const q = query(coll, where("childId", "==", childId));
        const snap = await getDocs(q);
        let notifs = [];
        snap.forEach(d => notifs.push({ id: d.id, ...d.data() }));
        if (notifs.length > 15) {
            notifs.sort((a, b) => toMillis(a.timestamp) - toMillis(b.timestamp));
            const toDelete = notifs.slice(0, notifs.length - 15);
            for (let n of toDelete) await deleteDoc(doc(db, "Notifications", n.id));
        }
    } catch {}
}

async function createLeaderNotification(message, teamName = "All") {
    const coll = collection(db, "LeaderNotifications");
    await addDoc(coll, { message, teamName, read: false, timestamp: new Date() });
    if (currentUserRole !== 'super') return;
    leaderNotifPruneCounter++;
    if (leaderNotifPruneCounter % 4 !== 0) return;
    try {
        const snap = await getDocs(coll);
        let notifs = [];
        snap.forEach(d => notifs.push({ id: d.id, ...d.data() }));
        if (notifs.length > 15) {
            notifs.sort((a, b) => toMillis(a.timestamp) - toMillis(b.timestamp));
            const toDelete = notifs.slice(0, notifs.length - 15);
            for (let n of toDelete) await deleteDoc(doc(db, "LeaderNotifications", n.id));
        }
    } catch {}
}

async function logToArchive(action, details, teamName = "All") {
    await addDoc(collection(db, "Archives"), {
        action, details, teamName, timestamp: new Date()
    });
}

async function runCleanup() {
    if (currentUserRole !== 'super') return;
    try {
        const CLEANUP_TTL_MS = 12 * 60 * 60 * 1000;
        const lastCleanup = Number(localStorage.getItem('shine_last_cleanup_ts') || 0);
        if (lastCleanup && (Date.now() - lastCleanup < CLEANUP_TTL_MS)) {
            return;
        }
        localStorage.setItem('shine_last_cleanup_ts', String(Date.now()));

        const nowMs = Date.now();
        const aSnap = await getDocs(query(collection(db, "Archives"), where("timestamp", "<", new Date(nowMs - 7 * 24 * 60 * 60 * 1000))));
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
        const hasTeam = Boolean(currentChildTeam && currentChildTeam !== "بدون فريق");
        const thirtyDaysAgo = getThirtyDaysAgoDate();
        const qTeamLimited = hasTeam
            ? query(collection(db, "Envelopes"), where("target", "==", "team"), where("teamName", "in", [currentChildTeam, "All"]), where("timestamp", ">=", thirtyDaysAgo), orderBy("timestamp", "desc"), limit(15))
            : query(collection(db, "Envelopes"), where("target", "==", "team"), where("teamName", "==", "All"), where("timestamp", ">=", thirtyDaysAgo), orderBy("timestamp", "desc"), limit(15));
        const qTeamFallback = hasTeam
            ? query(collection(db, "Envelopes"), where("target", "==", "team"), where("teamName", "in", [currentChildTeam, "All"]), limit(15))
            : query(collection(db, "Envelopes"), where("target", "==", "team"), where("teamName", "==", "All"), limit(15));
        const [snapPersonal, snapTeam] = await Promise.all([
            getDocs(qPersonal),
            getDocs(qTeamLimited).catch(() => getDocs(qTeamFallback))
        ]);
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
    const senderTitleHtml = isSuper
        ? `القائد الأعلى ${shineIcon('shield')}`
        : (env.senderName ? `القائد (${escapeHtml(env.senderName)}) ${shineIcon('shield')}` : `القائد ${shineIcon('shield')}`);
    const isDeduction = Number(env.amount) < 0;

    if (card) {
        card.classList.toggle('deduction-theme', isDeduction);
    }

    if (senderBadge) {
        senderBadge.innerHTML = isDeduction
            ? `${shineIcon('warning')} تنبيه خصم من ${senderTitleHtml}`
            : `${shineIcon('tree')} هدية كريسماس خاصة من ${senderTitleHtml} ${shineIcon('gift')}`;
        senderBadge.style.background = isDeduction ? 'rgba(229, 149, 121, 0.25)' : 'rgba(229, 149, 121, 0.25)';
        senderBadge.style.borderColor = isDeduction ? '#e59579' : 'rgba(198, 166, 107, 0.65)';
        senderBadge.style.color = isDeduction ? '#e59579' : '#d3c195';
    }

    if (sealEl) {
        sealEl.innerHTML = isDeduction ? shineIcon('warning') : shineIcon('gift');
    }
    if (sealedTitle) {
        sealedTitle.innerText = isDeduction ? 'ظرف تنبيه من القائد!' : 'ظرف كريسماس سري!';
        sealedTitle.style.color = isDeduction ? '#e59579' : '#d3c195';
    }
    if (sealedSub) {
        sealedSub.innerHTML = isDeduction
            ? `يوجد خصم مسجل.. افتح الظرف لمعرفة التفاصيل والسبب ${shineIcon('list')}`
            : `مختوم بختم خاص ليك.. المس الظرف لفتحه! ${shineIcon('sparkle')}`;
    }
    if (openBtn) {
        openBtn.innerHTML = isDeduction
            ? `فتح الظرف وقراءة السبب ${shineIcon('list')}`
            : `افتح الظرف الآن ${shineIcon('gift')}`;
    }
    if (claimBtn) {
        delete claimBtn.dataset.origHtml;
        claimBtn.innerHTML = isDeduction
            ? `فهمت، تأكيد واستمرار ${shineIcon('check')}`
            : `استلام الهدية وتأكيد ${shineIcon('gift')} ${shineIcon('sparkle')}`;
    }

    if (senderPreview) {
        senderPreview.innerHTML = `المرسل: ${senderTitleHtml}`;
    }

    if (messageTitle) {
        messageTitle.innerHTML = isDeduction
            ? `${shineIcon('warning')} سبب الخصم من ${senderTitleHtml}:`
            : `${shineIcon('envelope')} رسالة ${senderTitleHtml}:`;
    }

    if (santaFooter) {
        santaFooter.innerHTML = isDeduction
            ? `شد حيلك في المهام الجاية وتعوض النقاط بسرعة ${shineIcon('bolt')}`
            : `مهدى بكل محبة من ${senderTitleHtml} ${shineIcon('sparkle')}`;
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
            banner.innerHTML = `${shineIcon('gift')} هدية: ${escapeHtml(env.itemName || 'مفاجأة')}`;
        } else {
            const amt = Number(env.amount) || 0;
            const sign = amt > 0 ? '+' : '';
            const unitHtml = env.type === 'xp' ? `LUMIO ${shineIcon('star')}` : `REY ${shineIcon('spark')}`;
            banner.innerHTML = `${amt < 0 ? `${shineIcon('minus')} ` : ''}${sign}${amt} ${unitHtml}`;
        }
    }

    const isDeduction = Number(env.amount) < 0;
    if (msgEl) {
        msgEl.innerHTML = env.message
            ? escapeHtml(env.message)
            : (isDeduction
                ? 'تم تسجيل خصم على رصيدك. التزم في المهام الجاية يا بطل!'
                : `كل سنة وأنت طيب يا بطل! استمر في التميز والإبداع ${shineIcon('tree')} ${shineIcon('sparkle')}`);
    }

    if (teamStatusBox && teamStatusText) {
        if (env.target === 'team') {
            teamStatusBox.style.display = 'block';
            const count = (env.openedBy?.length || 0);
            teamStatusText.innerHTML = `${shineIcon('castle')} ظرف الفرقة: فتح الظرف حتى الآن ${count} من أبطال فرقتك!`;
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
        const res = await shineApiRequest('/api/child/claim-envelope', {
            method: 'POST',
            body: { envelopeId: env.id }
        });
        if (!res.ok || !res.data?.ok) {
            throw new Error(res.data?.error || 'تعذر استلام الظرف.');
        }

        if (isDeduction) {
            triggerHaptic('warning', true);
            ShineAudio.playDeductionSound(true);
        } else {
            triggerHaptic('celebration', true);
            ShineAudio.playTaskSuccess(true);
            triggerConfetti();
            triggerTabRewardAura(env.type);
        }

        latestPersonalEnvelopeSnap = null;
        latestTeamEnvelopeSnap = null;

        const modal = document.getElementById('envelope-popup-modal');
        closeShineModal(modal, () => {
            currentPendingEnvelope = null;
            isClaimingEnvelope = false;
            setButtonLoading(btn, false);
            setTimeout(() => {
                checkPendingEnvelopesForChild(false);
                setTimeout(() => checkMandatoryWeeklyReminder(), 250);
            }, 600);
        });
    } catch (e) {
        isClaimingEnvelope = false;
        setButtonLoading(btn, false);
        alert("خطأ أثناء استلام الظرف: " + (e?.message || 'حاول مرة أخرى'));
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



// --- 3. تسجيل الدخول الموحد (طفل / قائد / قائد أعلى) ---
let currentChildDataCache = null;
let cachedStoreData = null;
let cachedLeaderboardData = null;
let pending2faChallengeToken = '';

function resetUnifiedLogin2FA() {
    pending2faChallengeToken = '';
    if (loginTotpBox) loginTotpBox.style.display = 'none';
    if (loginTotpInput) loginTotpInput.value = '';
    if (loginUsernameInput) loginUsernameInput.disabled = false;
    if (loginPasswordInput) loginPasswordInput.disabled = false;
    if (errorMsg) errorMsg.style.display = 'none';
}

async function enterChildDashboard(childId, childData) {
    currentChildId = childId;
    saveSession('child', { id: currentChildId });
    populateChildData(childData);
    showSection('dashboard');
    loadChildTasks();
    checkUnreadNotifications();
    checkEnvelopes();
    setupRealtimeListeners();
    setTimeout(() => {
        if (!currentChildId) return;
        checkMandatoryUpdate();
        initChildPushNotifications(currentChildId, currentChildTeam);
        if (canUseWebPush() && Notification.permission === 'granted') {
            registerWebPushTokenAfterLogin(currentChildId, null).catch(() => {});
        }
    }, 2500);
}

async function autoLogin() {
    const safetyTimer = setTimeout(hideSplashScreen, 5000);
    const user = await authReady;
    if (!user) {
        clearSession();
        clearTimeout(safetyTimer);
        hideSplashScreen();
        return;
    }

    try {
        const idTokenRes = await Promise.race([
            user.getIdTokenResult(),
            new Promise((resolve) => setTimeout(() => resolve(null), 5000))
        ]);
        if (!idTokenRes) {
            signOut(shineAuth).catch(() => {});
            clearSession();
            clearTimeout(safetyTimer);
            hideSplashScreen();
            return;
        }
        const claims = idTokenRes?.claims || {};
        const role = claims.role;
        const active = claims.active === true;

        if (!active || !['child', 'leader', 'super'].includes(role)) {
            await signOut(shineAuth).catch(() => {});
            clearSession();
            clearTimeout(safetyTimer);
            hideSplashScreen();
            return;
        }
        if (role === 'super' && claims.mfaVerified !== true) {
            await signOut(shineAuth).catch(() => {});
            clearSession();
            clearTimeout(safetyTimer);
            hideSplashScreen();
            return;
        }

        currentUserRole = role;
        currentUserUsername = String(claims.username || '');

        await fetchLevelConfigs();
        if (role === 'child') {
            const cid = String(claims.childId || '');
            if (!cid) {
                await signOut(shineAuth).catch(() => {});
                clearSession();
                clearTimeout(safetyTimer);
                hideSplashScreen();
                return;
            }
            const devCheck = await verifyAndBindChildDevice();
            const snap = await getDoc(doc(db, "Children", cid));
            if (!snap.exists() || snap.data().active === false) {
                await signOut(shineAuth).catch(() => {});
                clearSession();
                clearTimeout(safetyTimer);
                hideSplashScreen();
                return;
            }
            const childData = snap.data();
            if (!devCheck.allowed) {
                await signOut(shineAuth).catch(() => {});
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
            await enterChildDashboard(cid, childData);
        } else if (role === 'leader') {
            loadSettings().catch(() => {});
            let restoredTeams = Array.isArray(claims.teams) ? claims.teams : [];
            if (!restoredTeams.length && user?.uid) {
                try {
                    const leaderSnap = await getDoc(doc(db, 'Leaders', user.uid));
                    if (leaderSnap.exists()) {
                        const ld = leaderSnap.data() || {};
                        restoredTeams = normalizeTeamList(ld.teams, ld.team || claims.team || '');
                    }
                } catch {}
            }
            setCurrentLeaderTeams(restoredTeams, String(claims.team || "All"));
            currentLeaderName = user.displayName || currentUserUsername || "القائد";
            saveSession('leader', { team: currentLeaderTeam, teams: currentLeaderTeams, name: currentLeaderName });
            loginLeader();
            checkMandatoryUpdate();
        } else if (role === 'super') {
            loadSettings().catch(() => {});
            setCurrentLeaderTeams(["All"], "All");
            currentLeaderName = user.displayName || "القائد الأعلى";
            loginSuperAdmin();
            checkMandatoryUpdate();
        }
    } catch (e) {
        console.warn("AutoLogin skipped:", e?.message || e);
    } finally {
        clearTimeout(safetyTimer);
        hideSplashScreen();
    }
}
if (document.readyState === 'complete') { autoLogin(); } else { window.addEventListener('load', autoLogin); }

async function handleUnifiedLoginSubmit(e) {
    if (e) e.preventDefault();
    if (!loginBtn || loginBtn.disabled) return;
    if (errorMsg) errorMsg.style.display = 'none';

    const username = String(loginUsernameInput?.value || '').trim().toLowerCase();
    const password = String(loginPasswordInput?.value || '');
    const totp = String(loginTotpInput?.value || '').trim();

    if (!pending2faChallengeToken && (!username || !password)) {
        triggerHaptic('error');
        if (errorMsg) {
            errorMsg.innerText = "أدخل اسم المستخدم وكلمة المرور!";
            errorMsg.style.display = 'block';
        }
        return;
    }
    if (pending2faChallengeToken && !/^\d{6}$/.test(totp)) {
        triggerHaptic('error');
        if (errorMsg) {
            errorMsg.innerText = "أدخل رمز التحقق الثنائي المكوّن من 6 أرقام!";
            errorMsg.style.display = 'block';
        }
        if (loginTotpInput) loginTotpInput.focus();
        return;
    }

    let webPushPermissionPromise = null;
    if (!pending2faChallengeToken && canUseWebPush() && getActiveVapidKey() && Notification.permission === 'default') {
        try {
            webPushPermissionPromise = Notification.requestPermission().catch(() => 'denied');
        } catch {}
    }

    setButtonLoading(loginBtn, true, "جاري التحقق...");
    try {
        if (navigator.onLine !== false) await enableNetwork(db).catch(() => {});
        let authRes;
        if (pending2faChallengeToken) {
            authRes = await shineApiRequest('/api/auth/verify-2fa', {
                method: 'POST',
                requireAuth: false,
                body: { challengeToken: pending2faChallengeToken, totp }
            });
        } else {
            const loginDeviceId = await getOrCreateDeviceId().catch(() => '');
            const loginDeviceLabel = await getDeviceLabel().catch(() => 'جهاز');
            authRes = await shineApiRequest('/api/auth/login', {
                method: 'POST',
                requireAuth: false,
                body: { username, password, deviceId: loginDeviceId, deviceLabel: loginDeviceLabel }
            });
        }

        const data = authRes.data || {};
        if (!authRes.ok || !data.ok) {
            triggerHaptic('error');
            if (errorMsg) {
                errorMsg.innerText = data.error || "تعذر تسجيل الدخول.";
                errorMsg.style.display = 'block';
            }
            return;
        }

        if (data.requires2FA && data.challengeToken) {
            pending2faChallengeToken = data.challengeToken;
            if (loginUsernameInput) loginUsernameInput.disabled = true;
            if (loginPasswordInput) loginPasswordInput.disabled = true;
            if (loginTotpBox) loginTotpBox.style.display = 'block';
            if (loginTotpInput) {
                loginTotpInput.value = '';
                setTimeout(() => loginTotpInput.focus(), 80);
            }
            triggerHaptic('tap');
            return;
        }

        if (!data.customToken) {
            throw new Error("استجابة الخادم غير مكتملة.");
        }

        await signInWithCustomToken(shineAuth, data.customToken);
        if (data.stepUpToken) {
            setStepUpToken(data.stepUpToken, 300);
        } else {
            clearStepUpToken();
        }

        currentUserRole = data.role;
        currentUserUsername = data.username || username;
        resetUnifiedLogin2FA();
        if (loginPasswordInput) loginPasswordInput.value = '';

        if (!cachedLevelConfigs.length) await fetchLevelConfigs();

        if (data.role === 'child') {
            forceUpdateLoginMode = false;
            if (await checkMandatoryUpdate(true)) {
                await signOut(shineAuth).catch(() => {});
                clearSession();
                currentUserRole = "";
                currentChildId = "";
                return;
            }
            const devCheck = await verifyAndBindChildDevice();
            if (!devCheck.allowed) {
                await signOut(shineAuth).catch(() => {});
                clearSession();
                triggerHaptic('warning');
                ShineAudio.playErrorTone(true);
                showDeviceLockModal({
                    childId: data.childId,
                    childName: data.displayName || username,
                    team: data.team || 'بدون فريق',
                    ...devCheck
                });
                return;
            }
            const snap = await getDoc(doc(db, "Children", data.childId));
            const childData = snap.exists() ? snap.data() : {
                name: data.displayName || username,
                team: data.team || 'بدون فريق',
                xp: 0,
                coins: 0,
                username: currentUserUsername
            };
            triggerHaptic('celebration');
            await enterChildDashboard(data.childId, childData);
            if (webPushPermissionPromise || (canUseWebPush() && Notification.permission === 'granted')) {
                registerWebPushTokenAfterLogin(data.childId, webPushPermissionPromise).catch(() => {});
            }
        } else if (data.role === 'leader') {
            forceUpdateLoginMode = false;
            if (await checkMandatoryUpdate(true)) {
                await signOut(shineAuth).catch(() => {});
                clearSession();
                currentUserRole = "";
                return;
            }
            loadSettings().catch(() => {});
            setCurrentLeaderTeams(data.teams, data.team || "All");
            currentLeaderName = data.displayName || currentUserUsername || "القائد";
            saveSession('leader', { team: currentLeaderTeam, teams: currentLeaderTeams, name: currentLeaderName });
            triggerHaptic('celebration');
            loginLeader();
        } else if (data.role === 'super') {
            forceUpdateLoginMode = false;
            hideForceUpdateOverlay();
            loadSettings().catch(() => {});
            setCurrentLeaderTeams(["All"], "All");
            currentLeaderName = data.displayName || "القائد الأعلى";
            triggerHaptic('celebration');
            loginSuperAdmin();
        }
    } catch (error) {
        triggerHaptic('error');
        if (errorMsg) {
            errorMsg.innerText = error?.message || "تعذر الاتصال بالخادم حالياً، حاول مرة أخرى.";
            errorMsg.style.display = 'block';
        }
    } finally {
        setButtonLoading(loginBtn, false);
    }
}

const childTeamDisplay = document.getElementById('child-team-display');

const TEAM_CACHE_KEY = 'shine_team_cache_v1';
const TEAM_CACHE_TTL_MS = 30 * 60 * 1000;

function readTeamCache(teamName) {
    if (!teamName || teamName === "بدون فريق") return null;
    try {
        const raw = localStorage.getItem(TEAM_CACHE_KEY);
        if (!raw) return null;
        const map = JSON.parse(raw);
        const entry = map && typeof map === 'object' ? map[teamName] : null;
        if (entry && entry.ts && (Date.now() - entry.ts < TEAM_CACHE_TTL_MS)) {
            return entry;
        }
    } catch {}
    return null;
}

function writeTeamCache(teamName, info) {
    if (!teamName || teamName === "بدون فريق" || !info) return;
    try {
        const raw = localStorage.getItem(TEAM_CACHE_KEY);
        const map = (raw ? JSON.parse(raw) : {}) || {};
        map[teamName] = {
            id: info.id || '',
            leaderName: formatTeamLeadersDisplay(info),
            leaders: normalizeLeaderList(info.leaders, info.leaderName, info.leaderUsername, info.leaderUid),
            primaryLeaderUid: String(info.primaryLeaderUid || '').trim(),
            primaryLeaderName: getPrimaryLeaderName(info),
            teamCoins: Number(info.teamCoins) || 0,
            ts: Date.now()
        };
        localStorage.setItem(TEAM_CACHE_KEY, JSON.stringify(map));
    } catch {}
}

function getPointsLogKey() {
    return currentChildId ? 'shine_points_log_v1_' + currentChildId : null;
}

function getPointsLastKey() {
    return currentChildId ? 'shine_points_last_v1_' + currentChildId : null;
}

function readPointsLog() {
    const key = getPointsLogKey();
    if (!key) return { xp: [], coins: [] };
    try {
        const parsed = JSON.parse(localStorage.getItem(key) || '{}');
        return {
            xp: Array.isArray(parsed?.xp) ? parsed.xp : [],
            coins: Array.isArray(parsed?.coins) ? parsed.coins : []
        };
    } catch {
        return { xp: [], coins: [] };
    }
}

function appendPointsLog(type, delta, src = 'تحديث من القائد', taskDate = '') {
    if ((type !== 'xp' && type !== 'coins') || !Number.isFinite(delta) || delta === 0) return;
    const key = getPointsLogKey();
    if (!key) return;
    try {
        const log = readPointsLog();
        const list = Array.isArray(log[type]) ? log[type] : [];
        const normalizedTaskDate = (taskDate !== null && taskDate !== undefined && taskDate !== '' && Number.isFinite(Number(taskDate)) && Number(taskDate) > 0)
            ? Number(taskDate)
            : '';
        list.push({ delta, ts: Date.now(), src, taskDate: normalizedTaskDate });
        const maxEntries = type === 'xp' ? 200 : 15;
        if (list.length > maxEntries) list.splice(0, list.length - maxEntries);
        log[type] = list;
        localStorage.setItem(key, JSON.stringify(log));
    } catch {}
}

function resolveXpSource(delta) {
    if (!Number.isFinite(delta) || delta === 0) return { src: 'هدية من القائد', taskDate: '' };
    if (delta < 0) return { src: 'خصم من القائد', taskDate: '' };
    if (!currentChildId) return { src: 'هدية من القائد', taskDate: '' };
    try {
        const cacheRaw = localStorage.getItem('shine_subs_cache_v1_' + currentChildId);
        const cache = cacheRaw ? JSON.parse(cacheRaw) : [];
        if (!Array.isArray(cache) || cache.length === 0) return { src: 'هدية من القائد', taskDate: '' };

        const usedKey = 'shine_xp_used_subs_v1_' + currentChildId;
        const usedRaw = localStorage.getItem(usedKey);
        const usedArr = usedRaw ? JSON.parse(usedRaw) : [];
        const usedList = Array.isArray(usedArr) ? usedArr : [];
        const usedSet = new Set(usedList);

        const now = new Date();
        const isSameLocalDay = (tsMs) => {
            const n = Number(tsMs);
            if (!Number.isFinite(n) || n <= 0) return false;
            const d = new Date(n);
            return d.getFullYear() === now.getFullYear()
                && d.getMonth() === now.getMonth()
                && d.getDate() === now.getDate();
        };

        const candidates = cache
            .filter(item => item && item.status === 'approved' && item.id && !usedSet.has(item.id))
            .sort((a, b) => {
                const sameA = isSameLocalDay(a.ts) ? 1 : 0;
                const sameB = isSameLocalDay(b.ts) ? 1 : 0;
                if (sameB !== sameA) return sameB - sameA;
                return (Number(b.ts) || 0) - (Number(a.ts) || 0);
            });

        if (candidates.length === 0) return { src: 'هدية من القائد', taskDate: '' };

        const markUsed = (items) => {
            items.forEach(it => {
                if (it && it.id && !usedSet.has(it.id)) {
                    usedSet.add(it.id);
                    usedList.push(it.id);
                }
            });
            if (usedList.length > 100) usedList.splice(0, usedList.length - 100);
            localStorage.setItem(usedKey, JSON.stringify(usedList));
        };

        const exact = candidates.find(item => Number(item.xp) === delta);
        if (exact && exact.id) {
            markUsed([exact]);
            const name = exact.taskName ? String(exact.taskName).trim() : '';
            const exactTs = Number(exact.ts) > 0 ? Number(exact.ts) : '';
            return { src: name || 'هدية من القائد', taskDate: exactTs };
        }

        const posCandidates = candidates
            .filter(item => {
                const v = Number(item.xp);
                return Number.isFinite(v) && v > 0 && v < delta;
            })
            .slice(0, 20);

        if (posCandidates.length >= 2) {
            const searchSubset = (pool) => {
                if (pool.length < 2) return null;
                let matched = null;
                let steps = 0;
                const maxSteps = 2000;
                const picked = [];
                const dfs = (idx, rem) => {
                    if (Math.abs(rem) < 1e-9 && picked.length >= 2) {
                        matched = picked.slice();
                        return true;
                    }
                    if (idx >= pool.length || rem < -1e-9 || ++steps > maxSteps) return false;
                    const item = pool[idx];
                    const val = Number(item.xp);
                    if (val <= rem + 1e-9) {
                        picked.push(item);
                        if (dfs(idx + 1, rem - val)) return true;
                        picked.pop();
                    }
                    return dfs(idx + 1, rem);
                };
                dfs(0, delta);
                return matched;
            };

            const sameDayPos = posCandidates.filter(item => isSameLocalDay(item.ts));
            const matchedSubset = searchSubset(sameDayPos) || searchSubset(posCandidates);
            if (matchedSubset) {
                markUsed(matchedSubset);
                let label = 'مهام متعددة';
                if (matchedSubset.length >= 2 && matchedSubset.length <= 3) {
                    const names = matchedSubset
                        .map(m => (m.taskName ? String(m.taskName).trim() : ''))
                        .filter(Boolean);
                    if (names.length === matchedSubset.length) {
                        label = names.join(' + ');
                    }
                }
                const latestTs = Math.max(...matchedSubset.map(m => Number(m.ts) || 0));
                return { src: label, taskDate: latestTs > 0 ? latestTs : '' };
            }
        }

        return { src: 'هدية من القائد', taskDate: '' };
    } catch {
        return { src: 'هدية من القائد', taskDate: '' };
    }
}

function maybeResetLevelLog(level) {
    if (!currentChildId) return;
    const nextLevel = Number(level);
    if (!Number.isFinite(nextLevel) || nextLevel <= 0) return;
    try {
        const levelKey = 'shine_level_seen_v1_' + currentChildId;
        const storedRaw = localStorage.getItem(levelKey);
        if (storedRaw === null || storedRaw === '') {
            localStorage.setItem(levelKey, String(nextLevel));
            return;
        }
        const storedLevel = Number(storedRaw);
        if (!Number.isFinite(storedLevel)) {
            localStorage.setItem(levelKey, String(nextLevel));
            return;
        }
        if (nextLevel > storedLevel) {
            const logKey = getPointsLogKey();
            if (logKey) {
                const log = readPointsLog();
                log.xp = [];
                localStorage.setItem(logKey, JSON.stringify(log));
            }
            localStorage.setItem(levelKey, String(nextLevel));
        }
    } catch {}
}

function syncPointsLastKey(nextXp, nextCoins) {
    const key = getPointsLastKey();
    if (!key) return;
    try {
        const rawLast = localStorage.getItem(key);
        const last = rawLast ? JSON.parse(rawLast) : {};
        localStorage.setItem(key, JSON.stringify({
            xp: typeof nextXp === 'number' ? nextXp : (Number(last?.xp) || 0),
            coins: typeof nextCoins === 'number' ? nextCoins : (Number(last?.coins) || 0)
        }));
    } catch {}
}

function formatPointsDate(ts) {
    try {
        return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' }).format(new Date(ts));
    } catch {
        return '';
    }
}

function openPointsModal(type) {
    const modal = document.getElementById('points-modal');
    const content = document.getElementById('points-modal-content');
    const titleEl = document.getElementById('points-modal-title');
    const countEl = document.getElementById('points-modal-count');
    const aboutEl = document.getElementById('points-modal-about');
    const logEl = document.getElementById('points-modal-log');
    const closeBtn = document.getElementById('close-points-modal-btn');
    if (!modal || !content || !titleEl || !countEl || !aboutEl || !logEl) return;

    const isXp = type === 'xp';
    const isLevel = type === 'level';
    const isGold = isXp || isLevel;
    const unitLabel = isXp ? 'LUMIO' : 'REY';
    const fg = isGold ? '#1f1706' : '#C6A66B';

    content.style.maxHeight = '85vh';
    content.style.display = 'flex';
    content.style.flexDirection = 'column';
    content.style.background = isGold
        ? 'linear-gradient(160deg, #f3d794 0%, #c6a66b 100%)'
        : 'linear-gradient(160deg, #123a2e 0%, #0b211b 100%)';
    content.style.color = fg;
    content.style.borderColor = isGold ? 'rgba(31, 23, 6, 0.25)' : 'rgba(198, 166, 107, 0.35)';
    titleEl.style.color = fg;
    countEl.style.color = fg;
    aboutEl.style.color = isGold ? 'rgba(31, 23, 6, 0.82)' : 'rgba(198, 166, 107, 0.85)';
    if (closeBtn) {
        closeBtn.style.background = isGold ? 'rgba(31, 23, 6, 0.12)' : 'rgba(198, 166, 107, 0.14)';
        closeBtn.style.color = fg;
        closeBtn.style.borderColor = isGold ? 'rgba(31, 23, 6, 0.24)' : 'rgba(198, 166, 107, 0.35)';
    }

    const log = readPointsLog();

    if (isLevel) {
        const cd = currentChildDataCache;
        let lvl = 1;
        let prog = 0;
        let step = 100;
        if (cd) {
            const calc = calculateLevelForChild(
                Number(cd.xp) || 0,
                cd.team || currentChildTeam || "بدون فريق",
                cd.username || currentChildId,
                cd.name || currentChildName
            );
            lvl = calc.level;
            prog = calc.progress;
            step = calc.xpStep;
        } else {
            const fallbackCalc = calculateLevelForChild(
                Number(xpValue?.innerText) || 0,
                currentChildTeam,
                currentChildId,
                currentChildName
            );
            lvl = Number(levelValue?.innerText) || fallbackCalc.level;
            prog = fallbackCalc.progress;
            step = fallbackCalc.xpStep;
        }
        const pct = Math.max(0, Math.min(100, step > 0 ? (prog / step) * 100 : 0));

        titleEl.innerHTML = `${shineIcon('star')} أرشيف المستوى`;
        countEl.textContent = String(lvl);
        aboutEl.innerHTML = `<div>فاضل ${step - prog} ${shineIcon('star')} للمستوى ${lvl + 1}</div><div style="width:100%; height:8px; border-radius:4px; background:rgba(31,23,6,0.16); overflow:hidden; margin-top:8px;"><div style="width:${pct}%; height:100%; border-radius:4px; background:#1f1706;"></div></div>`;

        const entries = log.xp.slice().reverse();
        if (entries.length === 0) {
            logEl.innerHTML = `<div style="text-align:center; font-size:13px; padding:10px 0; opacity:0.85;">لسه مفيش حركات</div>`;
        } else {
            logEl.innerHTML = entries.map(entry => {
                const d = Number(entry?.delta) || 0;
                const sign = d > 0 ? `+${d}` : `${d}`;
                const displayTs = entry?.taskDate || entry?.ts;
                const dateStr = displayTs ? formatPointsDate(displayTs) : '';
                const fallbackLabel = d < 0 ? 'خصم من القائد' : 'هدية من القائد';
                const taskLabel = entry?.src ? String(entry.src).trim() : fallbackLabel;
                return `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:rgba(31,23,6,0.1); border-radius:9px; padding:7px 10px; margin-bottom:5px;"><div style="min-width:0; text-align:right;"><div style="font-size:13px; font-weight:700; min-width:0; overflow-wrap:anywhere;">${escapeHtml(taskLabel)}</div>${dateStr ? `<div style="font-size:11px; opacity:0.7;">${escapeHtml(dateStr)}</div>` : ''}</div><span dir="ltr" style="font-size:13px; font-weight:700; white-space:nowrap; flex-shrink:0;">${escapeHtml(`${sign} LUMIO`)}</span></div>`;
            }).join('');
        }
    } else {
        const currentCount = isXp ? (Number(xpValue?.innerText) || 0) : (Number(currentChildCoins) || 0);
        if (isXp) {
            titleEl.innerHTML = `${shineIcon('star')} LUMIO`;
        } else {
            titleEl.innerHTML = `${shineIcon('spark')} REY`;
        }
        countEl.textContent = String(currentCount);
        aboutEl.textContent = isXp ? 'الـ LUMIO بتطلّعك مستويات أعلى' : 'الـ REY بتشتري بيه من المتجر';

        const entries = (isXp ? log.xp : log.coins).slice().reverse();
        if (entries.length === 0) {
            logEl.innerHTML = `<div style="text-align:center; font-size:13px; padding:10px 0; opacity:0.85;">لسه مفيش حركات</div>`;
        } else {
            logEl.innerHTML = entries.map(entry => {
                const d = Number(entry?.delta) || 0;
                const sign = d > 0 ? `+${d}` : `${d}`;
                const displayTs = entry?.taskDate || entry?.ts;
                const dateStr = displayTs ? formatPointsDate(displayTs) : '';
                const srcLabel = entry?.src ? String(entry.src).trim() : '';
                const parts = [`${sign} ${unitLabel}`];
                if (srcLabel) parts.push(srcLabel);
                if (dateStr) parts.push(dateStr);
                const line = parts.join(' • ');
                return `<div style="padding:7px 10px; margin-bottom:5px; border-radius:9px; background:${isXp ? 'rgba(31, 23, 6, 0.1)' : 'rgba(198, 166, 107, 0.12)'}; font-size:13px; font-weight:700;">${escapeHtml(line)}</div>`;
            }).join('');
        }
    }

    modal.style.display = 'flex';
}

const pointsModalEl = document.getElementById('points-modal');
const closePointsModalBtn = document.getElementById('close-points-modal-btn');
if (closePointsModalBtn) {
    closePointsModalBtn.addEventListener('click', () => {
        if (pointsModalEl) pointsModalEl.style.display = 'none';
    });
}
if (pointsModalEl) {
    pointsModalEl.addEventListener('click', (e) => {
        if (e.target === pointsModalEl) pointsModalEl.style.display = 'none';
    });
}
const xpCardEl = document.querySelector('.xp-card');
const coinCardEl = document.querySelector('.coin-card');
const levelCardEl = document.querySelector('.level-container');
if (xpCardEl) {
    xpCardEl.style.cursor = 'pointer';
    xpCardEl.addEventListener('click', () => openPointsModal('xp'));
}
if (coinCardEl) {
    coinCardEl.style.cursor = 'pointer';
    coinCardEl.addEventListener('click', () => openPointsModal('coins'));
}
if (levelCardEl) {
    levelCardEl.style.cursor = 'pointer';
    levelCardEl.addEventListener('click', () => openPointsModal('level'));
}

function populateChildData(data) {
    currentChildDataCache = data || null;
    const prevTeam = currentChildTeam;
    currentChildName = data.name; currentChildTeam = data.team || "بدون فريق";
    welcomeName.innerText = `أهلاً بك يا ${data.name}!`;
    const xp = data.xp || 0; currentChildCoins = data.coins || 0;
    try {
        const lastKey = getPointsLastKey();
        if (lastKey) {
            const rawLast = localStorage.getItem(lastKey);
            if (rawLast) {
                const last = JSON.parse(rawLast);
                if (last && typeof last.xp === 'number' && last.xp !== xp) {
                    const resolvedXp = resolveXpSource(xp - last.xp);
                    appendPointsLog('xp', xp - last.xp, resolvedXp.src, resolvedXp.taskDate);
                }
                if (last && typeof last.coins === 'number' && last.coins !== currentChildCoins) appendPointsLog('coins', currentChildCoins - last.coins, 'تحديث من القائد');
            }
            localStorage.setItem(lastKey, JSON.stringify({ xp, coins: currentChildCoins }));
        }
    } catch {}
    const { level, progress, xpStep } = calculateLevelForChild(xp, currentChildTeam, data.username || currentChildId, data.name);
    maybeResetLevelLog(level);
    xpValue.innerText = xp; coinsValue.innerText = currentChildCoins; levelValue.innerText = level;
    progressBar.style.width = `${Math.min(100, (progress / xpStep) * 100)}%`;
    document.getElementById('xp-needed').innerHTML = `فاضل ${xpStep - progress} ${shineIcon('star')} للمستوى ${level + 1}`;

    if (childTeamDisplay) childTeamDisplay.innerText = currentChildTeam;
    if (currentChildTeam !== "بدون فريق") {
        const teamToFetch = currentChildTeam;
        getDocs(query(collection(db, "Teams"), where("name", "==", teamToFetch), limit(1))).then(snap => {
            if (currentChildTeam !== teamToFetch) return;
            if (!snap.empty) {
                const td = snap.docs[0].data() || {};
                const info = {
                    id: snap.docs[0].id,
                    teamCoins: td.teamCoins || 0,
                    leaderName: formatTeamLeadersDisplay(td),
                    leaders: normalizeLeaderList(td.leaders, td.leaderName, td.leaderUsername, td.leaderUid),
                    primaryLeaderUid: String(td.primaryLeaderUid || '').trim()
                };
                currentChildTeamId = info.id;
                currentTeamCoins = info.teamCoins;
                if (childLeaderName) childLeaderName.innerText = getPrimaryLeaderName(info);
                if (childTeamDisplay) childTeamDisplay.innerText = currentChildTeam;
                writeTeamCache(teamToFetch, info);
            } else {
                currentChildTeamId = "";
                currentTeamCoins = 0;
                if (childLeaderName) childLeaderName.innerText = "غير محدد";
            }
        }).catch(() => {
            if (currentChildTeam === teamToFetch && childLeaderName) {
                childLeaderName.innerText = "غير محدد";
            }
        });
    } else {
        currentChildTeamId = "";
        currentTeamCoins = 0;
        if (childLeaderName) childLeaderName.innerText = "غير محدد";
        if (childTeamDisplay) childTeamDisplay.innerText = "بدون فريق";
    }
}

if (unifiedLoginForm) {
    unifiedLoginForm.addEventListener('submit', handleUnifiedLoginSubmit);
}
if (passwordPeekBtn && loginPasswordInput) {
    passwordPeekBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        const isMasked = loginPasswordInput.type === 'password';
        loginPasswordInput.type = isMasked ? 'text' : 'password';
        passwordPeekBtn.innerHTML = isMasked ? shineIcon('eye-off') : shineIcon('eye');
    });
}
if (loginBack2faBtn) {
    loginBack2faBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        resetUnifiedLogin2FA();
        if (loginUsernameInput) loginUsernameInput.focus();
    });
}

window.logoutUser = async () => {
    const confirmed = await shineConfirm("متأكد إنك عايز تسجل خروجك؟");
    if (!confirmed) return;
    clearStepUpToken();
    lockVault(false);
    revokeProofBlobUrls();
    cleanupRealtimeListeners();
    clearSession();
    await signOut(shineAuth).catch(() => {});
    location.reload();
};

function showSection(section) {
    loginSection.style.display = 'none'; dashboardSection.style.display = 'none'; leaderSection.style.display = 'none'; superAdminSection.style.display = 'none';
    if (section === 'dashboard') {
        dashboardSection.style.display = 'block';
        window.scrollTo(0, 0);
    } else if (section === 'leader') {
        leaderSection.style.display = 'block';
        const cur = currentScrollView();
        restoreScrollFor(cur ? cur.key : 'leader-hub', window);
    } else if (section === 'super') {
        superAdminSection.style.display = 'block';
        const cur = currentScrollView();
        restoreScrollFor(cur ? cur.key : 'super-hub', window);
    } else {
        window.scrollTo(0, 0);
    }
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
                const { level, progress, xpStep } = calculateLevelForChild(xp, currentChildTeam, data.username || currentChildId, data.name || currentChildName);
                maybeResetLevelLog(level);
                animateNumericText(xpValue, xp);
                animateNumericText(coinsValue, currentChildCoins);
                levelValue.innerText = level;
                progressBar.style.width = `${Math.min(100, (progress / xpStep) * 100)}%`;
                const xpNeededEl = document.getElementById('xp-needed');
                if (xpNeededEl) xpNeededEl.innerHTML = `فاضل ${xpStep - progress} ${shineIcon('star')} للمستوى ${level + 1}`;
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
        const snapshot = await getCountFromServer(q);
        const count = snapshot.data().count;
        if (count > 0) { notifBadge.innerText = count; notifBadge.style.display = 'block'; } else { notifBadge.style.display = 'none'; }
    } catch (e) {}
}

notifBtn.addEventListener('click', async () => {
    ShineAudio.playGiftChime();
    showShineModal(notifModal);
    notifList.innerHTML = SPINNER_HTML;
    try {
        const thirtyDaysAgo = getThirtyDaysAgoDate();
        const cutoffMs = thirtyDaysAgo.getTime();
        const q = query(collection(db, "Notifications"), where("childId", "==", currentChildId), where("timestamp", ">=", thirtyDaysAgo), orderBy("timestamp", "desc"), limit(50));
        const qBoundedFallback = query(collection(db, "Notifications"), where("childId", "==", currentChildId), limit(50));
        const snapshot = await getDocs(q).catch(() => getDocs(qBoundedFallback));
        let notifs = [];
        snapshot.forEach(d => {
            const data = d.data();
            if (!data.timestamp || toMillis(data.timestamp) >= cutoffMs) notifs.push({ id: d.id, ...data });
        });
        notifs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        notifList.innerHTML = notifs.length === 0 ? emptyStateHtml("مفيش إشعارات جديدة دلوقتي.. يومك سعيد!", "bell") : "";
        notifs.forEach(n => {
            const div = document.createElement('div'); div.className = `notif-item ${n.read ? 'read' : 'unread'}`;
            div.innerHTML = `<p>${escapeHtml(n.message)}</p><small>${getDateStr(n.timestamp)}</small>`;
            notifList.appendChild(div);
        });
        const batch = writeBatch(db);
        snapshot.forEach(doc => { if (!doc.data().read) { batch.update(doc.ref, { read: true }); } });
        await batch.commit().catch(() => {}); notifBadge.style.display = 'none';
    } catch (e) {
        notifList.innerHTML = emptyStateHtml("تعذر تحميل الإشعارات حالياً، حاول مرة أخرى", "refresh");
    }
});
closeNotifBtn.addEventListener('click', () => closeShineModal(notifModal));
if (closeEnvBtn && envModal) closeEnvBtn.addEventListener('click', () => closeShineModal(envModal));

async function loadChildTasks() {
    tasksContainer.innerHTML = SPINNER_HTML;
    try {
    const today = new Date(); today.setHours(0,0,0,0);
    const [subSnap, tasksSnap, childDataResolved] = await Promise.all([
        getDocs(query(collection(db, "Submissions"), where("childId", "==", currentChildId), where("timestamp", ">=", today), orderBy("timestamp", "desc"), limit(50))),
        (async () => {
            const boot = await loadBootstrapData();
            if (boot && Array.isArray(boot.tasks)) {
                return boot.tasks.map(t => ({ id: t.id, data: () => t }));
            }
            return await getDocs(query(collection(db, "Tasks"), limit(300)));
        })(),
        currentChildDataCache
            ? Promise.resolve(currentChildDataCache)
            : getDoc(doc(db, "Children", currentChildId)).then(s => (s.exists() ? s.data() : {}))
    ]);
    try {
        if (currentChildId) {
            const cacheKey = 'shine_subs_cache_v1_' + currentChildId;
            let existing = [];
            try {
                const parsed = JSON.parse(localStorage.getItem(cacheKey) || '[]');
                if (Array.isArray(parsed)) existing = parsed;
            } catch {}
            const byId = new Map();
            existing.forEach(item => {
                if (item && item.id) byId.set(String(item.id), item);
            });
            subSnap.forEach(d => {
                const sd = d.data() || {};
                const rawXp = sd.xpReward !== undefined ? sd.xpReward : sd.xp;
                byId.set(String(d.id), {
                    id: d.id,
                    taskName: sd.taskName ? String(sd.taskName) : '',
                    xp: Number.isFinite(Number(rawXp)) ? Number(rawXp) : 0,
                    status: sd.status ? String(sd.status) : '',
                    ts: toMillis(sd.timestamp)
                });
            });
            const merged = Array.from(byId.values())
                .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0))
                .slice(0, 50);
            localStorage.setItem(cacheKey, JSON.stringify(merged));
        }
    } catch {}

    const childData = childDataResolved || {};
    const childUsername = normalizeText(childData.username || currentChildId);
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
            matchesTarget = (childNameNorm && arr.includes(childNameNorm)) || (childUsername && arr.includes(childUsername));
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
            let buttonHtml = `<button class="task-btn">${shineIcon('gift')} خلصتها</button>`;
            
            if (isCompleted) {
                if (submissionStatus === 'pending') buttonHtml = `<button class="task-btn" disabled style="background:#c6a66b; cursor:not-allowed;">${shineIcon('clock')} تحت المراجعة</button>`;
                else if (submissionStatus === 'approved') buttonHtml = `<button class="task-btn" disabled style="background:#4e8369; cursor:not-allowed;">${shineIcon('check')} تم القبول</button>`;
                else if (submissionStatus === 'rejected') buttonHtml = `<button class="task-btn" style="background:#e59579; cursor:pointer;">${shineIcon('refresh')} مرفوضة، ارفع تاني</button>`;
            }
            const taskXpVal = Number.isFinite(Number(data.xp)) ? Number(data.xp) : 0;
            const taskCoinsVal = Number.isFinite(Number(data.coins)) ? Number(data.coins) : 0;
            card.innerHTML = `<div style="text-align: right;"><span class="task-name" style="font-weight:bold;">${escapeHtml(data.name)}</span><br><small style="color:var(--text-soft);">+${taskXpVal} LUMIO ${shineIcon('star')} | +${taskCoinsVal} REY ${shineIcon('spark')}</small></div>${buttonHtml}`;
            
            card.querySelector('.task-btn').addEventListener('click', () => {
                if (isCompleted && submissionStatus !== 'rejected') return;
                triggerHaptic('open');
                ShineAudio.playTaskOpen();
                selectedTaskId = doc.id; selectedTaskName = data.name; selectedTaskXp = taskXpVal; selectedTaskCoins = taskCoinsVal;
                modalTaskName.innerText = selectedTaskName;
                showShineModal(taskModal);
                refreshProofUploadBanner();
            });
            tasksContainer.appendChild(card);
        }
    });
    if (!hasTasks) tasksContainer.innerHTML = emptyStateHtml("خلصت كل مهامك النهاردة! استريح يا بطل", "star");
    } catch (e) {
        tasksContainer.innerHTML = emptyStateHtml("تعذر تحميل المهام حالياً، تأكد من الاتصال بالإنترنت وحاول مرة أخرى", "refresh");
    }
}

let preprocessedScanFile = null;
let proofUploadInProgress = false;

const scannerStatus = document.getElementById('scanner-status');
const scannerPreviewImg = document.getElementById('scanner-preview-img');
const scannerSizeInfo = document.getElementById('scanner-size-info');
let scannerPreviewCanvas = null;

function getScannerPreviewCanvas() {
    if (!scannerPreviewCanvas && scannerPreviewImg) {
        scannerPreviewCanvas = document.createElement('canvas');
        scannerPreviewCanvas.style.cssText = 'max-width:100%; max-height:240px; border-radius:8px; border:1px solid var(--border-input); object-fit:contain; background:#04120d; margin:6px auto; display:none;';
        scannerPreviewImg.before(scannerPreviewCanvas);
        scannerPreviewImg.style.display = 'none';
    }
    return scannerPreviewCanvas;
}

async function renderProofPreview(file, canvas) {
    if (!canvas) return;
    const sourceCanvas = proofScanPreviewCanvases.get(file);
    if (sourceCanvas) {
        canvas.width = sourceCanvas.width;
        canvas.height = sourceCanvas.height;
        canvas.getContext('2d').drawImage(sourceCanvas, 0, 0);
    } else {
        if (typeof createImageBitmap !== 'function') throw new Error('معاينة الصورة غير مدعومة على هذا الجهاز.');
        const bitmap = await createImageBitmap(file);
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext('2d').drawImage(bitmap, 0, 0);
        bitmap.close?.();
    }
    canvas.style.display = 'block';
}

function closeTaskModalCleanly() {
    closeChildProofPreview();
    closeShineModal(taskModal, () => {
        if (photoInput) photoInput.value = '';
        preprocessedScanFile = null;
        if (scannerStatus) scannerStatus.style.display = 'none';
        if (scannerPreviewImg) {
            scannerPreviewImg.removeAttribute('src');
            scannerPreviewImg.style.display = 'none';
        }
        if (scannerPreviewCanvas) {
            scannerPreviewCanvas.width = 0;
            scannerPreviewCanvas.height = 0;
            scannerPreviewCanvas.style.display = 'none';
        }
    });
}

if (photoInput) {
    photoInput.addEventListener('change', async () => {
        const file = photoInput.files && photoInput.files[0];
        if (!file) return;
        closeChildProofPreview();
        preprocessedScanFile = null;
        if (scannerPreviewImg) {
            scannerPreviewImg.removeAttribute('src');
            scannerPreviewImg.style.display = 'none';
        }
        if (scannerPreviewCanvas) {
            scannerPreviewCanvas.width = 0;
            scannerPreviewCanvas.height = 0;
            scannerPreviewCanvas.style.display = 'none';
        }

        if (scannerStatus && scannerSizeInfo) {
            scannerStatus.style.display = 'block';
            scannerSizeInfo.innerHTML = `جاري تفعيل الماسح الذكي وتوضيح الخط... ${shineIcon('bolt')}`;
        }

        try {
            const origKb = Math.round(file.size / 1024);
            const scanned = await smartScanDocument(file);
            preprocessedScanFile = scanned;
            const newKb = Math.round(scanned.size / 1024);
            const savedPct = file.size > 0 ? Math.max(0, Math.round(((file.size - scanned.size) / file.size) * 100)) : 0;

            await renderProofPreview(scanned, getScannerPreviewCanvas());
            if (scannerSizeInfo) {
                scannerSizeInfo.innerHTML = `تم توضيح خط اليد بنجاح ${shineIcon('check')} • الحجم: <strong>${escapeHtml(newKb)} KB</strong> (بدل ${escapeHtml(origKb)} KB — وفرت ${escapeHtml(savedPct)}%)`;
            }
            triggerHaptic('scan');
            await openChildProofPreview();
        } catch {
            preprocessedScanFile = file;
            if (scannerSizeInfo) scannerSizeInfo.innerHTML = `جاهز للرفع ${shineIcon('check')}`;
            try {
                await renderProofPreview(file, getScannerPreviewCanvas());
                await openChildProofPreview();
            } catch (previewErr) {
                alert(previewErr?.message || 'تعذر معاينة الصورة.');
            }
        }
    });
}

closeModalBtn.addEventListener('click', closeTaskModalCleanly);

async function refreshProofUploadBanner() {
    const banner = document.getElementById('proof-storage-disabled-banner');
    if (banner) { banner.style.display = 'none'; banner.innerText = ''; }
    if (photoInput) photoInput.disabled = false;
    if (submitTaskBtn) submitTaskBtn.disabled = false;
    try {
        const res = await shineApiRequest('/api/proofs/status', { method: 'GET', requireAuth: false });
        const configured = Boolean(res.ok && res.data?.configured);
        if (!configured) {
            if (banner) {
                banner.innerHTML = `${shineIcon('warning')} التخزين الخاص لإثباتات المهام غير مهيأ حالياً على الخادم، لذلك تم تعطيل رفع الصور مؤقتاً لحين إعداد التخزين الخاص.`;
                banner.style.display = 'block';
            }
            if (photoInput) photoInput.disabled = true;
            if (submitTaskBtn) submitTaskBtn.disabled = true;
        }
        return configured;
    } catch {
        if (banner) {
            banner.innerHTML = `${shineIcon('warning')} تعذر التحقق من حالة التخزين الخاص على الخادم حالياً.`;
            banner.style.display = 'block';
        }
        if (photoInput) photoInput.disabled = true;
        if (submitTaskBtn) submitTaskBtn.disabled = true;
        return false;
    }
}

function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
        reader.readAsDataURL(blob);
    });
}

let childProofPreview = null;

function closeChildProofPreview() {
    if (!childProofPreview) return;
    childProofPreview.style.display = 'none';
    const previewCanvas = childProofPreview.querySelector('#proof-upload-preview-canvas');
    if (previewCanvas) {
        previewCanvas.width = 0;
        previewCanvas.height = 0;
    }
}

async function openChildProofPreview() {
    if (!preprocessedScanFile) return;
    if (!childProofPreview) {
        childProofPreview = document.createElement('div');
        childProofPreview.id = 'proof-upload-preview';
        childProofPreview.style.cssText = 'position:fixed; inset:0; z-index:2147483000; background:rgba(4, 18, 13, 0.96); display:none; flex-direction:column; align-items:center; justify-content:center; gap:16px; padding:calc(20px + env(safe-area-inset-top, 0px)) 18px calc(20px + env(safe-area-inset-bottom, 0px)); box-sizing:border-box;';
        childProofPreview.innerHTML = `
            <canvas id="proof-upload-preview-canvas" aria-label="معاينة صورة الإثبات" style="max-width:100%; max-height:calc(100% - 100px); object-fit:contain; border-radius:12px;"></canvas>
            <div style="display:flex; width:100%; max-width:420px; gap:10px;">
                <button id="proof-upload-send-btn" type="button" style="flex:1; background:var(--xmas-green); color:#f4efe2;">إرسال</button>
                <button id="proof-upload-change-btn" type="button" style="flex:1; background:var(--btn-secondary-bg); color:var(--btn-secondary-text);">تغيير الصورة</button>
            </div>`;
        document.body.appendChild(childProofPreview);
        childProofPreview.querySelector('#proof-upload-send-btn').addEventListener('click', sendPreprocessedProof);
        childProofPreview.querySelector('#proof-upload-change-btn').addEventListener('click', () => {
            if (!photoInput || proofUploadInProgress) return;
            photoInput.value = '';
            photoInput.click();
        });
    }
    const previewCanvas = childProofPreview.querySelector('#proof-upload-preview-canvas');
    await renderProofPreview(preprocessedScanFile, previewCanvas);
    childProofPreview.style.display = 'flex';
}

async function sendPreprocessedProof() {
    if (proofUploadInProgress) return;
    const sendBtn = childProofPreview?.querySelector('#proof-upload-send-btn');
    const file = preprocessedScanFile || (photoInput.files && photoInput.files[0]);
    if (!file) { triggerHaptic('error'); return alert("لازم ترفع صورة!"); }
    proofUploadInProgress = true;
    setButtonLoading(sendBtn, true, "جاري إرسال الصورة للقائد...");
    try {
        const statusOk = await refreshProofUploadBanner();
        if (!statusOk) throw new Error("التخزين الخاص غير مهيأ على الخادم.");

        const finalFile = preprocessedScanFile ? preprocessedScanFile : await smartScanDocument(file);
        const imageBase64 = await blobToBase64(finalFile);

        const uploadRes = await shineApiRequest('/api/proofs/upload', {
            method: 'POST',
            body: { imageBase64 }
        });
        if (!uploadRes.ok || !uploadRes.data?.proofKey) {
            throw new Error(uploadRes.data?.error || "فشل رفع الصورة إلى التخزين الخاص");
        }

        const subRes = await shineApiRequest('/api/tasks/submit', {
            method: 'POST',
            body: { taskId: selectedTaskId, proofKey: uploadRes.data.proofKey }
        });
        if (!subRes.ok || !subRes.data?.ok) {
            throw new Error(subRes.data?.error || "تعذر تسجيل تسليم المهمة");
        }

        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess();
        triggerConfetti();
        alert("عاش! الصورة اترفعت في التخزين الخاص بنجاح.");
        closeTaskModalCleanly();
        checkUnreadNotifications();
        loadChildTasks();
    } catch (error) {
        triggerHaptic('error');
        ShineAudio.playErrorTone();
        alert("حصل خطأ: " + (error?.message || "تعذر الرفع"));
    } finally {
        proofUploadInProgress = false;
        setButtonLoading(sendBtn, false);
    }
}

submitTaskBtn.addEventListener('click', () => {
    if (submitTaskBtn.disabled) return;
    if (!preprocessedScanFile) { triggerHaptic('error'); return alert("لازم ترفع صورة!"); }
    openChildProofPreview().catch(e => alert(e?.message || 'تعذر معاينة الصورة.'));
});

storeBtn.addEventListener('click', async () => {
    triggerHaptic('open');
    showShineModal(storeModal);
    storeCoinsValue.innerText = currentChildCoins;
    const teamStoreItemsEl = document.getElementById('team-store-items');

    const renderStoreLists = (personalItems, teamItems) => {
        storeItemsContainer.innerHTML = personalItems.length === 0 ? emptyStateHtml("السوق الشخصي هيتملى قريباً، شد حيلك واجمع REY!", "spark") : "";
        personalItems.forEach(item => {
            const div = document.createElement('div'); div.className = 'store-card';
            div.innerHTML = `<span>${escapeHtml(item.name)} - ${Number(item.price) || 0} REY ${shineIcon('spark')}</span><button class="buy-btn" onclick="buyItem('${escapeJsStr(item.id)}', '${escapeJsStr(item.name)}', ${Number(item.price) || 0}, this)">شراء</button>`;
            storeItemsContainer.appendChild(div);
        });
        if (teamStoreItemsEl) {
            teamStoreItemsEl.innerHTML = teamItems.length === 0 ? emptyStateHtml("سوق الفرقة هيتملى قريباً، شدوا حيلكم واجمعوا REY!", "spark") : "";
            teamItems.forEach(item => {
                const div = document.createElement('div'); div.className = 'store-card';
                div.innerHTML = `<span>${escapeHtml(item.name)} - ${Number(item.price) || 0} REY ${shineIcon('spark')}</span><button class="buy-btn" onclick="buyTeamItem('${escapeJsStr(item.id)}', '${escapeJsStr(item.name)}', ${Number(item.price) || 0}, this)">طلب شراء</button>`;
                teamStoreItemsEl.appendChild(div);
            });
        }
    };

    if (cachedStoreData && (Date.now() - cachedStoreData.ts < BOOTSTRAP_TTL_MS)) {
        renderStoreLists(cachedStoreData.personal, cachedStoreData.team);
        resetModalScroll(storeModal);
        return;
    }

    storeItemsContainer.innerHTML = SPINNER_HTML;
    if (teamStoreItemsEl) teamStoreItemsEl.innerHTML = SPINNER_HTML;
    try {
        const boot = await loadBootstrapData();
        if (boot && Array.isArray(boot.storeItems) && Array.isArray(boot.teamStoreItems)) {
            cachedStoreData = { ts: Date.now(), personal: boot.storeItems, team: boot.teamStoreItems };
            renderStoreLists(boot.storeItems, boot.teamStoreItems);
            resetModalScroll(storeModal);
            return;
        }
        const [q, tq] = await Promise.all([
            getDocs(collection(db, "StoreItems")),
            getDocs(collection(db, "TeamStoreItems"))
        ]);
        const personal = q.docs.map(d => ({ id: d.id, ...d.data() }));
        const team = tq.docs.map(d => ({ id: d.id, ...d.data() }));
        cachedStoreData = { ts: Date.now(), personal, team };
        renderStoreLists(personal, team);
        resetModalScroll(storeModal);
    } catch(e) { storeItemsContainer.innerHTML = emptyStateHtml("تعذر التحميل حالياً، حاول مرة أخرى", "refresh"); }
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
    btn.style.color = '#f4efe2';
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
    if (currentChildCoins < itemPrice) { triggerHaptic('error'); ShineAudio.playErrorTone(); return alert("معكش REY كفاية!"); }
    if (!(await shineConfirm(`شراء ${itemName} بـ ${itemPrice} REY؟`))) return;
    setButtonLoading(btn, true, "جاري الشراء...");
    try {
        const res = await shineApiRequest('/api/child/buy', {
            method: 'POST',
            body: { itemId }
        });
        if (!res.ok || !res.data?.ok) {
            throw new Error(res.data?.error || 'تعذر إتمام الشراء.');
        }
        ShineAudio.playTaskSuccess();
        triggerHaptic('celebration');
        alert("تم الشراء!");
        currentChildCoins = Number(res.data.coins) || 0;
        appendPointsLog('coins', -itemPrice, 'شراء من السوق'); syncPointsLastKey(undefined, currentChildCoins);
        animateNumericText(coinsValue, currentChildCoins);
        storeCoinsValue.innerText = currentChildCoins;
        closeShineModal(storeModal);
        checkUnreadNotifications();
    } catch (error) { triggerHaptic('error'); ShineAudio.playErrorTone(); alert("خطأ: " + escapeHtml(error.message)); }
    finally { setButtonLoading(btn, false); }
};

donateBtn.addEventListener('click', async () => {
    if (donateBtn.disabled) return;
    if (!currentChildId) return;
    const amount = parseInt(donateInput.value, 10);
    if (isNaN(amount) || amount <= 0) { triggerHaptic('error'); ShineAudio.playErrorTone(); return alert("اكتب عدد REY صحيح!"); }
    if (amount > currentChildCoins) { triggerHaptic('error'); ShineAudio.playErrorTone(); return alert("معكش REY كفاية!"); }
    if (!(await shineConfirm(`تتبرع بـ ${amount} REY للفريق؟`))) return;
    setButtonLoading(donateBtn, true, "جاري التبرع...");
    try {
        const res = await shineApiRequest('/api/child/donate', {
            method: 'POST',
            body: { amount }
        });
        if (!res.ok || !res.data?.ok) {
            throw new Error(res.data?.error || 'تعذر التبرع.');
        }
        currentChildCoins = Number(res.data.coins) || 0;
        currentTeamCoins = Number(res.data.teamCoins) || 0;
        appendPointsLog('coins', -amount, 'تبرع لحصالة الفريق'); syncPointsLastKey(undefined, currentChildCoins);
        animateNumericText(coinsValue, currentChildCoins);
        teamCoinsValue.innerText = currentTeamCoins;
        donateInput.value = "";
        ShineAudio.playTaskSuccess();
        triggerHaptic('coin');
        alert("عاش! شكراً لتبرعك للفريق.");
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
        const res = await shineApiRequest('/api/child/vote-team-purchase', {
            method: 'POST',
            body: { purchaseId, vote: Boolean(vote) }
        });
        if (!res.ok || !res.data?.ok) {
            throw new Error(res.data?.error || 'تعذر تسجيل التصويت.');
        }
        const status = res.data.status;
        if (status === 'approved') {
            triggerHaptic('celebration');
            ShineAudio.playTaskSuccess();
            alert("تمت الموافقة من الجميع! تم خصم المبلغ وإضافة الهدية لمستودع الفرقة.");
        } else if (status === 'rejected') {
            triggerHaptic('warning');
            alert("تم رفض الشراء.");
        } else {
            triggerHaptic('coin');
            alert(`تم تسجيل موافقتك! (${res.data.votesCount || 1} من ${res.data.totalMembers || '?'}). بانتظار باقي الفريق.`);
        }
        loadTeamZoneData();
    } catch (e) { triggerHaptic('error'); ShineAudio.playErrorTone(); alert("خطأ: " + (e?.message || 'حاول مرة أخرى')); }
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
    if (currentTeamCoins < itemPrice) return alert("حصالة الفريق مفيهاش REY كفاية!");
    if (!(await shineConfirm(`متأكد إنك عايز تطلب شراء ${itemName} للفريق كله؟`))) return;
    setButtonLoading(btn, true, "جاري الإرسال...");
    try {
        const res = await shineApiRequest('/api/child/buy-team', {
            method: 'POST',
            body: { itemId }
        });
        if (!res.ok || !res.data?.ok) {
            throw new Error(res.data?.error || 'تعذر إرسال طلب شراء الفريق.');
        }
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
        const q = query(collection(db, "Purchases"), where("childId", "==", currentChildId), orderBy("timestamp", "desc"), limit(60));
        const snap = await getDocs(q);
        let purchases = []; snap.forEach(d => purchases.push(d.data()));
        purchases.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));

        myInventoryList.innerHTML = purchases.length === 0 ? emptyStateHtml("مخزنك لسه فاضي.. اجمع REY واشتري هدايا من السوق!", "gift") : "";
        purchases.forEach(p => {
            let statusText = p.delivered ? `${shineIcon('check')} تم التسليم` : `${shineIcon('warning')} تواصل مع القائد بسرعة خليه يسلمك هديتك`;
            myInventoryList.innerHTML += `
                <div class="inventory-item">
                    <h4>${escapeHtml(p.itemName)}</h4>
                    <small>${getDateStr(p.timestamp)}</small>
                    <p style="color:${p.delivered ? 'var(--xmas-success)' : 'var(--xmas-danger)'}; font-weight:bold;">${statusText}</p>
                </div>`;
        });

        if (currentChildTeam !== "بدون فريق" && teamInvEl) {
            const tq = query(collection(db, "TeamPurchases"), where("teamName", "==", currentChildTeam), where("status", "==", "approved"), limit(60));
            const tsnap = await getDocs(tq);
            let tpurchases = []; tsnap.forEach(d => tpurchases.push(d.data()));
            tpurchases.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));

            teamInvEl.innerHTML = tpurchases.length === 0 ? emptyStateHtml("مخزن الفرقة لسه فاضي.. اتبرعوا لحصالة الفريق واشتروا هدايا جماعية!", "gift") : "";
            tpurchases.forEach(p => {
                let statusText = p.delivered ? `${shineIcon('check')} تم التسليم` : `${shineIcon('warning')} تواصل مع القائد بسرعة خليه يسلمكم هديتكم`;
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
        myInventoryList.innerHTML = emptyStateHtml("تعذر تحميل المستودع حالياً، حاول مرة أخرى", "refresh");
        if (teamInvEl) teamInvEl.innerHTML = emptyStateHtml("تعذر تحميل مستودع الفرقة حالياً", "refresh");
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
    btn.style.color = '#04120d';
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

if (leaderboardBtn) {
    leaderboardBtn.style.display = LEADERBOARD_ENABLED ? '' : 'none';
    leaderboardBtn.addEventListener('click', async () => {
        if (!LEADERBOARD_ENABLED) return;
        triggerHaptic('open');
        showShineModal(leaderboardModal);
        myTeamName.innerText = currentChildTeam;

        const renderLb = (children, teams) => {
            childrenLbList.innerHTML = children.length === 0 ? emptyStateHtml("مفيش أطفال مسجلين لسه", "star") : "";
            children.slice(0, 10).forEach((c, i) => {
                childrenLbList.innerHTML += `<div class="lb-item"><span>${i+1}. ${escapeHtml(c.name)}</span><strong>${Number(c.xp)||0} LUMIO ${shineIcon('star')}</strong></div>`;
            });
            teamsLbList.innerHTML = teams.length === 0 ? emptyStateHtml("مفيش فرق مسجلة لسه", "tree") : "";
            teams.forEach((t, i) => {
                teamsLbList.innerHTML += `<div class="lb-item"><span>${i+1}. ${escapeHtml(t.name)}</span><strong>${Number(t.totalXP)||0} LUMIO ${shineIcon('star')}</strong></div>`;
            });
        };

        if (cachedLeaderboardData && (Date.now() - cachedLeaderboardData.ts < 300000)) {
            renderLb(cachedLeaderboardData.children, cachedLeaderboardData.teams);
            resetModalScroll(leaderboardModal);
            return;
        }

        childrenLbList.innerHTML = SPINNER_HTML;
        teamsLbList.innerHTML = SPINNER_HTML;
        try {
            const childrenSnap = await getDocs(query(collection(db, "LeaderboardPublic"), orderBy("xp", "desc"), limit(10)));
            const teamsSnap = (currentUserRole === 'leader' || currentUserRole === 'super')
                ? await getDocs(collection(db, "Teams"))
                : (currentChildTeam && currentChildTeam !== "بدون فريق"
                    ? await getDocs(query(collection(db, "Teams"), where("name", "==", currentChildTeam)))
                    : { forEach: () => {} });
            let children = []; childrenSnap.forEach(d => children.push(d.data()));
            children.sort((a,b) => (b.xp||0) - (a.xp||0));

            let teams = []; teamsSnap.forEach(d => teams.push(d.data()));
            teams.sort((a,b) => (b.totalXP||0) - (a.totalXP||0));

            cachedLeaderboardData = { ts: Date.now(), children, teams };
            renderLb(children, teams);
            resetModalScroll(leaderboardModal);
        } catch(e) {
            childrenLbList.innerHTML = emptyStateHtml("تعذر التحميل حالياً", "refresh"); teamsLbList.innerHTML = emptyStateHtml("تعذر التحميل حالياً", "refresh");
        }
    });
}
if (closeLeaderboardBtn) {
    closeLeaderboardBtn.addEventListener('click', () => closeShineModal(leaderboardModal));
}

async function loadTeamZoneData() {
    const teamLeaderDisplay = document.getElementById('team-leader-display');
    const teamMembersList = document.getElementById('team-members-list');
    const teamVotesSection = document.getElementById('team-votes-section');
    const teamVotesList = document.getElementById('team-votes-list');
    const donateBoxArea = document.getElementById('donate-box-area');
    const toggleDonateBtn = document.getElementById('toggle-donate-box-btn');
    const teamCoinsLine = teamCoinsValue?.closest('p') || null;
    const teamLeaderLine = teamLeaderDisplay?.closest('p') || null;
    const teamMembersHeading = teamMembersList?.previousElementSibling?.tagName === 'H4' ? teamMembersList.previousElementSibling : null;
    const donateBoxCard = toggleDonateBtn?.parentElement || null;
    const modalBody = teamZoneModal?.querySelector('.fullpage-modal-body') || null;
    let noTeamMsg = document.getElementById('no-team-message');

    if (!currentChildTeam || currentChildTeam === 'بدون فريق') {
        try {
            if (teamZoneName) teamZoneName.innerText = 'بدون فريق';
            if (teamLeaderLine) teamLeaderLine.style.display = 'none';
            if (teamCoinsLine) teamCoinsLine.style.display = 'none';
            if (teamVotesSection) teamVotesSection.style.display = 'none';
            if (teamMembersHeading) teamMembersHeading.style.display = 'none';
            if (teamMembersList) teamMembersList.style.display = 'none';
            if (donateBoxArea) donateBoxArea.style.display = 'none';
            if (donateBoxCard) donateBoxCard.style.display = 'none';
            if (modalBody) {
                if (!noTeamMsg) {
                    noTeamMsg = document.createElement('p');
                    noTeamMsg.id = 'no-team-message';
                    noTeamMsg.style.cssText = 'text-align:center; padding:18px 12px; color:var(--text-muted); font-size:14px; font-weight:700;';
                    noTeamMsg.textContent = 'لسه مش في فريق. كلّم القائد بتاعك يضيفك لفريق.';
                    modalBody.appendChild(noTeamMsg);
                }
                noTeamMsg.style.display = 'block';
            }
        } catch {}
        return;
    }

    if (noTeamMsg) noTeamMsg.style.display = 'none';
    if (teamLeaderLine) teamLeaderLine.style.display = '';
    if (teamCoinsLine) teamCoinsLine.style.display = '';
    if (teamMembersHeading) teamMembersHeading.style.display = '';
    if (teamMembersList) teamMembersList.style.display = '';
    if (donateBoxCard) donateBoxCard.style.display = '';

    teamZoneName.innerText = currentChildTeam;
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
        let cachedTeam = readTeamCache(currentChildTeam);
        if (!cachedTeam && currentChildTeam && currentChildTeam !== "بدون فريق") {
            try {
                const tSnap = await getDocs(query(collection(db, "Teams"), where("name", "==", currentChildTeam)));
                if (!tSnap.empty) {
                    const tData = tSnap.docs[0].data() || {};
                    const info = {
                        id: tSnap.docs[0].id,
                        teamCoins: tData.teamCoins || 0,
                        leaderName: formatTeamLeadersDisplay(tData),
                        leaders: normalizeLeaderList(tData.leaders, tData.leaderName, tData.leaderUsername, tData.leaderUid),
                        primaryLeaderUid: String(tData.primaryLeaderUid || '').trim()
                    };
                    writeTeamCache(currentChildTeam, info);
                    cachedTeam = info;
                    try {
                        const primaryName = getPrimaryLeaderName(info);
                        if (childLeaderName && primaryName && String(primaryName).trim()) {
                            childLeaderName.innerText = primaryName;
                        }
                    } catch {}
                }
            } catch {}
        }
        let leaderName = (cachedTeam ? formatTeamLeadersDisplay(cachedTeam) : '') || (childLeaderName?.innerText && childLeaderName.innerText !== "جاري التحميل..." ? childLeaderName.innerText : "غير محدد");
        if (cachedTeam) {
            currentChildTeamId = cachedTeam.id || currentChildTeamId;
            currentTeamCoins = cachedTeam.teamCoins || 0;
        }
        teamCoinsValue.innerText = currentTeamCoins;
        if (teamLeaderDisplay) teamLeaderDisplay.innerText = leaderName;

        const [membersSnap, votingSnap] = await Promise.all([
            getDocs(query(collection(db, "LeaderboardPublic"), where("team", "==", currentChildTeam))),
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
                            <strong>${escapeHtml(vData.itemName)} (${Number(vData.price) || 0} ${shineIcon('spark')})</strong>
                            <small style="color:var(--xmas-gold-text);">${votesArr.length} / ${totalTeamMembers}</small>
                        </div>
                        <small style="color:var(--text-soft);">طلبها: ${escapeHtml(vData.boughtBy || 'عضو')}</small>
                        ${alreadyVoted
                            ? `<small style="color:var(--xmas-success); font-weight:bold;">${shineIcon('check')} تم تسجيل موافقتك — بانتظار باقي الفريق</small>`
                            : `<div style="display:flex; gap:6px; margin-top:2px;">
                                <button type="button" class="approve-btn" style="padding:7px;" onclick="voteTeamPurchase('${escapeJsStr(vDoc.id)}', true, this)">موافق ${shineIcon('check')}</button>
                                <button type="button" class="reject-btn" style="padding:7px;" onclick="voteTeamPurchase('${escapeJsStr(vDoc.id)}', false, this)">رفض ${shineIcon('close')}</button>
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
            const mLevel = calculateLevelForChild(mXp, currentChildTeam, mDoc.id, mData.name).level;
            const isMe = mDoc.id === currentChildId;
            membersHtml += `
                <div style="display:flex; justify-content:space-between; align-items:center; padding:5px 0; border-bottom:1px solid var(--border-subtle); font-size:13px;">
                    <span style="font-weight:bold; color:${isMe ? 'var(--xmas-gold-text)' : 'var(--text-main)'};">${escapeHtml(mData.name)} ${isMe ? '(أنت)' : ''}</span>
                    <span style="font-family:'Montserrat',system-ui,sans-serif; font-weight:300; color:var(--xmas-success);">ليفل ${mLevel} (${mXp} ${shineIcon('star')})</span>
                </div>`;
        });
        if (teamMembersList) teamMembersList.innerHTML = membersHtml || emptyStateHtml("مفيش أعضاء في الفريق لسه");

        resetModalScroll(teamZoneModal);
    } catch(e) {
        if (teamLeaderDisplay) teamLeaderDisplay.innerText = "غير محدد";
        if (teamCoinsValue) teamCoinsValue.innerText = "0";
        if (teamMembersList) teamMembersList.innerHTML = emptyStateHtml("تعذر تحميل بيانات الفريق حالياً", "refresh");
    }
}

teamZoneBtn.addEventListener('click', () => {
    triggerHaptic('open');
    showShineModal(teamZoneModal);
    loadTeamZoneData();
});
const openTeamZoneFromDashboardName = () => {
    triggerHaptic('open');
    showShineModal(teamZoneModal);
    loadTeamZoneData();
};
if (childLeaderName) {
    childLeaderName.style.cursor = 'pointer';
    childLeaderName.addEventListener('click', openTeamZoneFromDashboardName);
}
if (childTeamDisplay) {
    childTeamDisplay.style.cursor = 'pointer';
    childTeamDisplay.addEventListener('click', openTeamZoneFromDashboardName);
}
closeTeamZoneBtn.addEventListener('click', () => closeShineModal(teamZoneModal));


// --- دوال التنقل في لوحة القائد (Leader Hub) وإرسال الظروف ---
window.showLeaderHub = function() {
    saveCurrentScrollView();
    clearAllPressedStates(true);
    const hub = document.getElementById('leader-hub');
    if (hub) hub.style.display = 'flex';
    document.querySelectorAll('#leader-section .tab-content').forEach(el => {
        el.style.display = 'none';
    });
    restoreScrollFor('leader-hub', window);
};

window.openLeaderSubView = function(tabId) {
    saveCurrentScrollView();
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
        restoreScrollFor(tabId, window);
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
    populateLeaderTeamSelect('leader-env-team-select', 'leader-env-team-wrapper', target);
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
            btn.style.color = '#f4efe2';
            btn.classList.add('active');
        }
    }
    const pointsBox = document.getElementById('leader-env-points-box');
    const itemBox = document.getElementById('leader-env-item-box');
    if (pointsBox) pointsBox.style.display = mode === 'item' ? 'none' : 'block';
    if (itemBox) itemBox.style.display = mode === 'item' ? 'block' : 'none';
};

async function loadLeaderEnvelopeFormData() {
    populateLeaderTeamSelect('leader-env-team-select', 'leader-env-team-wrapper', document.getElementById('leader-env-target')?.value || 'child');
    const childSelect = document.getElementById('leader-env-child-select');
    const itemSelect = document.getElementById('leader-env-store-item');
    if (childSelect) {
        childSelect.innerHTML = '<option value="">اختر الطفل...</option>';
        try {
            const docs = isLeaderAllTeams()
                ? (await getDocs(collection(db, "Children"))).docs
                : await getDocsForTeams(currentLeaderTeams, (t) => query(collection(db, "Children"), where("team", "==", t)));
            docs.forEach(d => {
                const c = d.data();
                if (leaderMatchesTeam(c.team)) {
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
                    opt.innerText = `${s.name} (${s.price || 0} REY)`;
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
        const thirtyDaysAgo = getThirtyDaysAgoDate();
        const cutoffMs = thirtyDaysAgo.getTime();
        const docs = isLeaderAllTeams()
            ? (await getDocs(query(collection(db, "Envelopes"), where("timestamp", ">=", thirtyDaysAgo), orderBy("timestamp", "desc"), limit(50)))).docs
            : await getDocsForTeams(
                getLeaderTeamsWithAll(),
                (t) => query(collection(db, "Envelopes"), where("target", "==", "team"), where("teamName", "==", t), where("timestamp", ">=", thirtyDaysAgo), orderBy("timestamp", "desc"), limit(50)),
                (t) => query(collection(db, "Envelopes"), where("target", "==", "team"), where("teamName", "==", t), limit(50))
            );
        let envs = [];
        docs.forEach(d => {
            const data = d.data();
            if ((isLeaderAllTeams() || currentLeaderTeams.includes(data.teamName) || data.teamName === "All") && (!data.timestamp || toMillis(data.timestamp) >= cutoffMs)) {
                envs.push({ id: d.id, ...data });
            }
        });
        envs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        if (envs.length === 0) {
            container.innerHTML = emptyStateHtml("مفيش ظروف مرسلة مؤخراً", "envelope");
            return;
        }
        container.innerHTML = envs.slice(0, 15).map(env => {
            const targetLabel = env.target === 'team' ? `فرقة: ${escapeHtml(env.teamName || '')} ${shineIcon('castle')}` : `طفل: ${escapeHtml(env.childName || '')} ${shineIcon('user')}`;
            const rewardLabel = env.type === 'item' ? `${shineIcon('gift')} ${escapeHtml(env.itemName)}` : `${env.amount > 0 ? '+' : ''}${env.amount} ${env.type === 'xp' ? `LUMIO ${shineIcon('star')}` : `REY ${shineIcon('spark')}`}`;
            const senderLabel = env.senderRole === 'super'
                ? `القائد الأعلى ${shineIcon('shield')}`
                : (env.senderName ? `القائد (${escapeHtml(env.senderName)}) ${shineIcon('shield')}` : `القائد ${shineIcon('shield')}`);
            const statusLabel = env.target === 'team' 
                ? `فتحها: ${(env.openedBy || []).length} أبطال` 
                : (env.read ? `${shineIcon('check')} تم الفتح والاستلام` : `${shineIcon('clock')} مستني فتح الطفل`);
            return `
                <div class="mini-task" style="flex-direction: column; align-items: flex-start; margin-bottom: 8px; padding: 10px; border-radius: 10px; background: var(--surface-subtle); border: 1px solid var(--border-subtle);">
                    <div style="display:flex; justify-content:space-between; width:100%; font-size:13px; font-weight:bold;">
                        <span>${targetLabel}</span>
                        <span style="color:${Number(env.amount) < 0 ? '#e59579' : 'var(--xmas-gold-text)'};">${rewardLabel}</span>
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
        container.innerHTML = emptyStateHtml("تعذر تحميل سجل الظروف", "refresh");
    }
}

window.sendEnvelopeFromLeaderSection = async function(btn) {
    if (btn && btn.disabled) return;
    const targetType = document.getElementById('leader-env-target')?.value || 'child';
    const childSelect = document.getElementById('leader-env-child-select');
    const selectedChildOpt = childSelect?.selectedOptions?.[0];
    const childId = childSelect?.value;
    const childName = selectedChildOpt?.dataset.childName || '';
    const childTeam = selectedChildOpt?.dataset.childTeam || currentLeaderTeams[0] || '';
    const message = document.getElementById('leader-env-message')?.value.trim();

    if (targetType === 'child' && !childId) {
        triggerHaptic('error');
        return alert("من فضلك اختر الطفل المراد إرسال الظرف له!");
    }

    let envData = {
        target: targetType,
        senderRole: 'leader',
        senderName: currentLeaderName || 'القائد',
        message: message || "مفاجأة خاصة وهدية من القائد!",
        read: false,
        claimed: false,
        timestamp: new Date()
    };

    if (targetType === 'child') {
        envData.childId = childId;
        envData.childName = childName;
        envData.teamName = childTeam;
    } else {
        const pickedTeam = document.getElementById('leader-env-team-select')?.value || '';
        const targetTeam = (!isLeaderAllTeams() && currentLeaderTeams.length > 1)
            ? pickedTeam
            : (currentLeaderTeams[0] || 'All');
        if (!targetTeam) {
            triggerHaptic('error');
            return alert("من فضلك اختر الفرقة المستهدفة!");
        }
        envData.teamName = targetTeam;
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

    if (!(await shineConfirm(`تأكيد إرسال ظرف الكريسماس الاحتفالي ${targetType === 'team' ? 'لفرقة بالكامل' : `للبطل ${childName}`}؟`))) return;

    setButtonLoading(btn, true, "جاري الإرسال...");
    try {
        await addDoc(collection(db, "Envelopes"), envData);
        await logToArchive("إرسال ظرف", `تم إرسال ظرف (${envData.type === 'item' ? envData.itemName : envData.amount + ' ' + envData.type}) بواسطة ${envData.senderName} إلى ${targetType === 'team' ? `فرقة ${envData.teamName}` : envData.childName}`, envData.teamName || "All");
        
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        triggerConfetti();
        alert("تم إرسال الظرف الاحتفالي بنجاح! سيظهر للطفل عند فتح التطبيق فوراً.");
        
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
        let count = 0;
        if (isLeaderAllTeams()) {
            const snap = await getCountFromServer(query(collection(db, "Submissions"), where("status", "==", "pending")));
            count = snap.data().count;
        } else {
            const uniqueTeams = Array.from(new Set(currentLeaderTeams.filter(Boolean)));
            const snaps = await Promise.all(uniqueTeams.map(t =>
                getCountFromServer(query(collection(db, "Submissions"), where("status", "==", "pending"), where("team", "==", t)))
            ));
            count = snaps.reduce((sum, s) => sum + s.data().count, 0);
        }
        const leaderHubBadge = document.getElementById('leader-pending-hub-badge');
        if (leaderHubBadge) {
            leaderHubBadge.innerText = count;
            leaderHubBadge.style.display = count > 0 ? 'inline-block' : 'none';
        }
    } catch {}
}

function loginLeader() {
    cleanupStaleDragArtifacts();
    saveSession('leader', { team: currentLeaderTeam, teams: currentLeaderTeams, name: currentLeaderName });
    showSection('leader');
    showLeaderHub();
    renderIdentityBar();
    loadLeaderIdentityData(false).then(() => renderIdentityBar());
    runCleanup();
    checkLeaderNotifications();
    updateLeaderPendingBadge();
    applyLayoutPrefs();
}

async function checkLeaderNotifications() {
    try {
        let count = 0;
        if (isLeaderAllTeams()) {
            const snap = await getCountFromServer(query(collection(db, "LeaderNotifications"), where("read", "==", false)));
            count = snap.data().count;
        } else {
            const snaps = await Promise.all(getLeaderTeamsWithAll().map(t =>
                getCountFromServer(query(collection(db, "LeaderNotifications"), where("read", "==", false), where("teamName", "==", t)))
            ));
            count = snaps.reduce((sum, s) => sum + s.data().count, 0);
        }
        if (count > 0) { leaderNotifBadge.innerText = count; leaderNotifBadge.style.display = 'block'; } else { leaderNotifBadge.style.display = 'none'; }
        if (superNotifBadge) { superNotifBadge.innerText = count; superNotifBadge.style.display = count > 0 ? 'block' : 'none'; }
    } catch (e) {}
}

leaderNotifBtn.addEventListener('click', async () => {
    ShineAudio.playGiftChime();
    showShineModal(leaderNotifModal);
    leaderNotifList.innerHTML = SPINNER_HTML;
    try {
        const thirtyDaysAgo = getThirtyDaysAgoDate();
        const cutoffMs = thirtyDaysAgo.getTime();
        const docs = isLeaderAllTeams()
            ? (await getDocs(query(collection(db, "LeaderNotifications"), where("timestamp", ">=", thirtyDaysAgo), orderBy("timestamp", "desc"), limit(100)))
                .catch(() => getDocs(query(collection(db, "LeaderNotifications"), limit(100))))).docs
            : await getDocsForTeams(
                getLeaderTeamsWithAll(),
                (t) => query(collection(db, "LeaderNotifications"), where("teamName", "==", t), where("timestamp", ">=", thirtyDaysAgo), orderBy("timestamp", "desc"), limit(100)),
                (t) => query(collection(db, "LeaderNotifications"), where("teamName", "==", t), limit(100))
            );
        let notifs = [];
        docs.forEach(d => {
            const data = d.data();
            if ((isLeaderAllTeams() || currentLeaderTeams.includes(data.teamName) || data.teamName === "All") && (!data.timestamp || toMillis(data.timestamp) >= cutoffMs)) {
                notifs.push({ id: d.id, ...data });
            }
        });
        notifs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        leaderNotifList.innerHTML = notifs.length === 0 ? emptyStateHtml("مفيش إشعارات جديدة دلوقتي", "bell") : "";
        notifs.forEach(n => {
            const div = document.createElement('div'); div.className = `notif-item ${n.read ? 'read' : 'unread'}`;
            div.innerHTML = `<p>${escapeHtml(n.message)}</p><small>${getDateStr(n.timestamp)}</small>`;
            leaderNotifList.appendChild(div);
        });
        const batch = writeBatch(db);
        docs.forEach(d => { if (!d.data().read) { batch.update(d.ref, { read: true }); } });
        await batch.commit().catch(() => {}); leaderNotifBadge.style.display = 'none'; if (superNotifBadge) superNotifBadge.style.display = 'none';
    } catch (e) {
        leaderNotifList.innerHTML = emptyStateHtml("تعذر تحميل الإشعارات حالياً، حاول مرة أخرى", "refresh");
    }
});
if (superNotifBtn) superNotifBtn.addEventListener('click', () => leaderNotifBtn.click());
closeLeaderNotifBtn.addEventListener('click', () => closeShineModal(leaderNotifModal));

async function loadLeaderArchive(loadMore = false) {
    if (!loadMore) {
        leaderArchiveLastDoc = null;
        leaderArchiveTeamCursors = {};
        leaderArchiveTeamHasMore = {};
        leaderArchiveHasMore = false;
        leaderArchiveItems = [];
        leaderArchiveList.innerHTML = SPINNER_HTML;
    }
    const existingBtn = document.getElementById('leader-archive-load-more-btn');
    if (loadMore && existingBtn) setButtonLoading(existingBtn, true, 'جاري التحميل...');
    try {
        let usedFallback = false;
        const existingIds = new Set(leaderArchiveItems.map(x => x.id));
        if (isLeaderAllTeams()) {
            const snap = await getDocs(query(
                collection(db, "Archives"),
                orderBy("timestamp", "desc"),
                ...(loadMore && leaderArchiveLastDoc ? [startAfter(leaderArchiveLastDoc)] : []),
                limit(ARCHIVE_PAGE_SIZE)
            ));
            snap.forEach(d => {
                const data = d.data();
                if (!existingIds.has(d.id)) {
                    existingIds.add(d.id);
                    leaderArchiveItems.push({ id: d.id, ...data });
                }
            });
            leaderArchiveLastDoc = snap.docs[snap.docs.length - 1] || leaderArchiveLastDoc;
            leaderArchiveHasMore = snap.docs.length === ARCHIVE_PAGE_SIZE;
        } else {
            const teamsToQuery = getLeaderTeamsWithAll().filter(t => !loadMore || leaderArchiveTeamHasMore[t]);
            const results = await Promise.all(teamsToQuery.map(async (t) => {
                let teamFallback = false;
                const cursor = loadMore ? leaderArchiveTeamCursors[t] : null;
                const snap = await getDocs(query(
                    collection(db, "Archives"),
                    where("teamName", "==", t),
                    orderBy("timestamp", "desc"),
                    ...(cursor ? [startAfter(cursor)] : []),
                    limit(ARCHIVE_PAGE_SIZE)
                )).catch(() => {
                    teamFallback = true;
                    return getDocs(query(collection(db, "Archives"), where("teamName", "==", t), limit(ARCHIVE_PAGE_SIZE)));
                });
                return { t, snap, teamFallback };
            }));
            results.forEach(({ t, snap, teamFallback }) => {
                if (teamFallback) usedFallback = true;
                leaderArchiveTeamCursors[t] = snap.docs[snap.docs.length - 1] || leaderArchiveTeamCursors[t] || null;
                leaderArchiveTeamHasMore[t] = !teamFallback && snap.docs.length === ARCHIVE_PAGE_SIZE;
                snap.forEach(d => {
                    const data = d.data();
                    if ((currentLeaderTeams.includes(data.teamName) || data.teamName === "All") && !existingIds.has(d.id)) {
                        existingIds.add(d.id);
                        leaderArchiveItems.push({ id: d.id, ...data });
                    }
                });
            });
            leaderArchiveHasMore = !usedFallback && Object.values(leaderArchiveTeamHasMore).some(Boolean);
        }
        leaderArchiveItems.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        leaderArchiveList.innerHTML = leaderArchiveItems.length === 0 ? emptyStateHtml("الأرشيف فاضي حالياً", "archive") : "";
        leaderArchiveItems.forEach(a => {
            leaderArchiveList.innerHTML += `<div class="mini-task" style="flex-direction: column; align-items: flex-start;"><strong>${escapeHtml(a.action)}</strong><small>${escapeHtml(a.details)}</small><small style="color:var(--text-soft);">${getDateStr(a.timestamp)}</small></div>`;
        });
        if (leaderArchiveHasMore) {
            const moreBtn = document.createElement('button');
            moreBtn.id = 'leader-archive-load-more-btn';
            moreBtn.type = 'button';
            moreBtn.textContent = 'حمّل أكتر';
            moreBtn.style.cssText = 'width:100%; margin-top:8px; padding:10px; border-radius:10px; border:1px solid var(--border-subtle); background:var(--btn-secondary-bg); color:var(--btn-secondary-text); font-weight:700; cursor:pointer;';
            moreBtn.addEventListener('click', () => loadLeaderArchive(true));
            leaderArchiveList.appendChild(moreBtn);
        }
    } catch (e) {
        if (!loadMore) leaderArchiveList.innerHTML = emptyStateHtml("تعذر تحميل الأرشيف حالياً", "refresh");
        else if (existingBtn) setButtonLoading(existingBtn, false);
    }
}

async function loadLeaderPurchases() {
    leaderPurchasesList.innerHTML = SPINNER_HTML;
    try {
        const [pDocs, tpDocs] = await Promise.all([
            isLeaderAllTeams()
                ? getDocs(query(collection(db, "Purchases"), orderBy("timestamp", "desc"), limit(100))).then(s => s.docs)
                : getDocsForTeams(currentLeaderTeams, (t) => query(collection(db, "Purchases"), where("team", "==", t), limit(100))),
            isLeaderAllTeams()
                ? getDocs(query(collection(db, "TeamPurchases"), orderBy("timestamp", "desc"), limit(100))).then(s => s.docs)
                : getDocsForTeams(currentLeaderTeams, (t) => query(collection(db, "TeamPurchases"), where("teamName", "==", t), limit(100)))
        ]);

        let purchases = []; pDocs.forEach(d => purchases.push({ id: d.id, type: 'personal', ...d.data() }));
        let teamPurchases = []; tpDocs.forEach(d => teamPurchases.push({ id: d.id, type: 'team', ...d.data() }));
        teamPurchases = teamPurchases.filter(t => t.status === "approved");

        let all = [...purchases, ...teamPurchases];
        if (!isLeaderAllTeams()) {
            all = all.filter(item => currentLeaderTeams.includes(item.teamName) || currentLeaderTeams.includes(item.team));
        }
        all.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));

        leaderPurchasesList.innerHTML = all.length === 0 ? emptyStateHtml("مفيش مشتريات محتاجة تسليم دلوقتي", "gift") : "";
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
                        <button onclick="toggleDelivery('${escapeJsStr(item.id)}', '${item.type}', ${Boolean(item.delivered)}, this)" style="background:#d3c195; color:#f4efe2; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;">${btnText}</button>
                    </div>
                </div>`;
        });
    } catch (e) {
        leaderPurchasesList.innerHTML = emptyStateHtml("تعذر تحميل المشتريات حالياً", "refresh");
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

window.openProofImageLightbox = async function (srcOrProofKey, isProofKey = false) {
    if (!srcOrProofKey) return;
    let overlay = document.getElementById('proof-lightbox');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'proof-lightbox';
        overlay.style.cssText = 'position:fixed; inset:0; z-index:2147483000; background:rgba(4, 18, 13, 0.96); display:none; align-items:center; justify-content:center; overflow:hidden; touch-action:none;';
        overlay.innerHTML = '<img id="proof-lightbox-img" alt="إثبات المهمة" style="max-width:100%; max-height:100%; object-fit:contain; transform-origin:center center; will-change:transform; user-select:none; -webkit-user-drag:none;">' +
            '<button id="proof-lightbox-close" type="button" aria-label="إغلاق" style="position:absolute; top:16px; left:16px; width:48px; height:48px; border-radius:50%; border:none; background:rgba(244, 239, 226, 0.18); color:#f4efe2; font-size:24px; line-height:1; display:flex; align-items:center; justify-content:center; z-index:2;">' + shineIcon('close') + '</button>';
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
    if (img) img.removeAttribute('src');
    overlay._scale = 1; overlay._tx = 0; overlay._ty = 0;
    applyProofLightboxTransform(overlay);
    overlay.style.display = 'flex';
    if (isProofKey) {
        try {
            const objUrl = await fetchProofObjectUrl(srcOrProofKey, false);
            if (img && overlay.style.display === 'flex' && objUrl) {
                img.src = objUrl;
            }
        } catch (e) {
            closeProofImageLightbox();
            alert(e?.message || 'تعذر تحميل صورة الإثبات.');
        }
    } else if (img) {
        img.src = srcOrProofKey;
    }
};

window.confirmAndOpenLeaderProof = async function (proofKey) {
    if (!proofKey) return;
    const confirmed = await shineConfirm('الصورة بتتشاف مرة واحدة بس. اتأكد إنك هتصححها المرادي. بعد ما تفتحها مش هتقدر ترجع لها تاني.');
    if (!confirmed) return;
    return openProofImageLightbox(proofKey, true);
};

async function loadPendingTasks() {
    pendingList.innerHTML = SPINNER_HTML;
    try {
        const docs = isLeaderAllTeams()
            ? (await getDocs(query(collection(db, "Submissions"), where("status", "==", "pending"), limit(200)))).docs
            : await getDocsForTeams(currentLeaderTeams, (t) => query(collection(db, "Submissions"), where("status", "==", "pending"), where("team", "==", t), limit(200)));
        pendingList.innerHTML = ""; let count = 0;
        docs.forEach((docSnap) => {
            const data = docSnap.data();
            if (leaderMatchesTeam(data.team)) {
                count++;
                const dateStr = data.timestamp ? getDateStr(data.timestamp) : 'غير محدد';
                const card = document.createElement('div'); card.className = 'leader-card';
                const xpVal = Number.isFinite(Number(data.xpReward)) ? Number(data.xpReward) : 10;
                const coinsVal = Number.isFinite(Number(data.coinsReward)) ? Number(data.coinsReward) : 10;
                const proofImgHtml = data.proofKey
                    ? `<div role="button" tabindex="0" data-proof-key="${escapeHtml(data.proofKey)}" onclick="confirmAndOpenLeaderProof(this.dataset.proofKey)" style="cursor:zoom-in; width:100%; height:150px; min-height:80px; display:flex; align-items:center; justify-content:center; border-radius:10px; margin:10px 0; background:var(--surface-subtle); color:var(--text-muted);">اضغط لعرض الصورة</div>`
                    : (data.photoURL
                        ? `<img src="${escapeHtml(data.photoURL)}" alt="إثبات المهمة" loading="lazy" decoding="async" onclick="openProofImageLightbox('${escapeJsStr(data.photoURL)}', false)" style="cursor:zoom-in;">`
                        : '');
                card.innerHTML = `
                    <h3>${escapeHtml(data.childName)} - ${escapeHtml(data.taskName)}</h3>
                    <p style="font-size:12px; color:var(--text-soft); margin:0 0 5px 0;">وقت الرفع: ${dateStr}</p>
                    ${proofImgHtml}
                    <div class="action-btns">
                        <button class="approve-btn" onclick="approveTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', ${xpVal}, ${coinsVal}, '${escapeJsStr(data.taskName)}', this)">موافقة ${shineIcon('check')}</button>
                        <button class="reject-btn" onclick="rejectTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', '${escapeJsStr(data.taskName)}', this)">رفض ${shineIcon('close')}</button>
                    </div>`;
                pendingList.appendChild(card);
            }
        });
        if (count === 0) pendingList.innerHTML = emptyStateHtml("عاش! مفيش مهام مستنية المراجعة دلوقتي", "check");
        const leaderHubBadge = document.getElementById('leader-pending-hub-badge');
        if (leaderHubBadge) {
            leaderHubBadge.innerText = count;
            leaderHubBadge.style.display = count > 0 ? 'inline-block' : 'none';
        }
    } catch (e) {
        pendingList.innerHTML = emptyStateHtml("تعذر تحميل المهام المعلقة حالياً", "refresh");
    }
}

function removeReviewedPendingCard(btn) {
    const card = btn?.closest('.leader-card');
    if (card) card.remove();
    const leaderHubBadge = document.getElementById('leader-pending-hub-badge');
    if (leaderHubBadge) {
        const current = parseInt(leaderHubBadge.innerText, 10) || 0;
        const next = Math.max(0, current - 1);
        leaderHubBadge.innerText = next;
        leaderHubBadge.style.display = next > 0 ? 'inline-block' : 'none';
    }
    if (pendingList && pendingList.querySelectorAll('.leader-card').length === 0) {
        pendingList.innerHTML = emptyStateHtml("عاش! مفيش مهام مستنية المراجعة دلوقتي", "check");
    }
}

window.approveTask = async (subId, childId, xp, coins, taskName, btn) => {
    if (btn && btn.disabled) return;
    if (!(await shineConfirm("تأكيد الموافقة على المهمة؟"))) return;
    const rowBtns = btn?.parentElement ? Array.from(btn.parentElement.querySelectorAll('button')) : [];
    rowBtns.forEach(b => { if (b !== btn) b.disabled = true; });
    setButtonLoading(btn, true, "جاري القبول...");
    try {
        const res = await shineApiRequest('/api/tasks/review', {
            method: 'POST',
            body: { submissionId: subId, decision: 'approve' }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('warning');
            alert(res.data?.error || "تعذر اعتماد المهمة!");
            if (leaderSection && leaderSection.style.display !== 'none') loadPendingTasks();
            if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperPendingTasks();
            return;
        }
        cachedLeaderboardData = null;
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess();
        triggerConfetti();
        alert("تمت الموافقة!");
        if (leaderSection && leaderSection.style.display !== 'none') removeReviewedPendingCard(btn);
        if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperPendingTasks();
    } catch (error) {
        triggerHaptic('error');
        alert("خطأ: " + (error?.message || error));
        if (leaderSection && leaderSection.style.display !== 'none') loadPendingTasks();
    }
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
        const res = await shineApiRequest('/api/tasks/review', {
            method: 'POST',
            body: { submissionId: subId, decision: 'reject' }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('warning');
            alert(res.data?.error || "تعذر رفض المهمة!");
            if (leaderSection && leaderSection.style.display !== 'none') loadPendingTasks();
            if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperPendingTasks();
            return;
        }
        triggerHaptic('warning');
        if (leaderSection && leaderSection.style.display !== 'none') removeReviewedPendingCard(btn);
        if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperPendingTasks();
    } catch (error) {
        triggerHaptic('error');
        alert("خطأ: " + (error?.message || error));
        if (leaderSection && leaderSection.style.display !== 'none') loadPendingTasks();
    }
    finally {
        setButtonLoading(btn, false);
        rowBtns.forEach(b => { if (b !== btn) b.disabled = false; });
    }
};

async function loadChildrenList() {
    childrenList.innerHTML = SPINNER_HTML;
    try {
        const docs = isLeaderAllTeams()
            ? (await getDocs(collection(db, "Children"))).docs
            : await getDocsForTeams(currentLeaderTeams, (t) => query(collection(db, "Children"), where("team", "==", t)));
        childrenList.innerHTML = ""; let count = 0;
        docs.forEach((docSnap) => {
            const data = docSnap.data();
            if (leaderMatchesTeam(data.team)) {
                count++;
                const card = document.createElement('div'); card.className = 'child-manage-card';
                card.style.cursor = "pointer"; card.onclick = () => openChildProfile(docSnap.id, 'leader');
                card.innerHTML = `
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <h4 style="margin:0;">${escapeHtml(data.name)} <small style="color:var(--text-soft);">(${escapeHtml(data.team || 'بدون فريق')})</small></h4>
                        <span style="font-size:12px; color:var(--xmas-danger); font-weight:bold;">عرض الملف ${shineIcon('back')}</span>
                    </div>
                    <div style="font-size:12px; color:var(--text-muted); margin-top:5px;">LUMIO: ${Number(data.xp)||0} | REY: ${Number(data.coins)||0}</div>
                `;
                childrenList.appendChild(card);
            }
        });
        if (count === 0) childrenList.innerHTML = emptyStateHtml("مفيش أطفال مسجلين في الفريق حالياً", "users");
    } catch (e) {
        childrenList.innerHTML = emptyStateHtml("تعذر تحميل قائمة الأطفال حالياً", "refresh");
    }
}

// --- خزنة كلمات المرور المحلية المشفرة (للقائد الأعلى فقط - بدون أي اتصال بالسيرفر) ---
const VAULT_STORAGE_KEY = 'shine_vault_v1';
const VAULT_PBKDF2_ITERATIONS = 200000;
const VAULT_AUTO_LOCK_MS = 5 * 60 * 1000;

let vaultSessionKey = null;
let vaultSessionSalt = null;
let vaultEntries = [];
let vaultVisibleUsernames = new Set();
let vaultSearchQuery = '';
let vaultAutoLockTimer = null;
let vaultLastActivityAt = 0;
let vaultWriteQueue = Promise.resolve();
let vaultListenersBound = false;
let vaultImportPickerActive = false;
let vaultImportPickerResetTimer = null;

function isVaultCryptoSupported() {
    return typeof window !== 'undefined' &&
        Boolean(window.crypto && window.crypto.subtle &&
            typeof window.crypto.subtle.importKey === 'function' &&
            typeof window.crypto.subtle.deriveKey === 'function' &&
            typeof window.crypto.subtle.encrypt === 'function' &&
            typeof window.crypto.subtle.decrypt === 'function' &&
            typeof window.crypto.getRandomValues === 'function');
}

function vaultBytesToBase64(bytes) {
    let bin = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(bin);
}

function vaultBase64ToBytes(b64) {
    if (typeof b64 !== 'string' || !b64.length) throw new Error('invalid base64');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

function vaultHasStoredData() {
    try {
        return Boolean(localStorage.getItem(VAULT_STORAGE_KEY));
    } catch {
        return false;
    }
}

function vaultValidateEntry(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const requiredFields = ['username', 'role', 'name', 'password', 'updatedAt'];
    for (const field of requiredFields) {
        if (!Object.prototype.hasOwnProperty.call(entry, field) || typeof entry[field] !== 'string') {
            return null;
        }
    }
    const username = entry.username.trim();
    const updatedAt = entry.updatedAt.trim();
    if (!username || !updatedAt) return null;
    if (!Number.isFinite(Date.parse(updatedAt))) return null;
    return {
        username,
        role: entry.role.trim(),
        name: entry.name.trim(),
        password: entry.password,
        updatedAt
    };
}

function vaultRoleLabel(role) {
    const r = String(role || '').trim().toLowerCase();
    if (r === 'super') return 'قائد أعلى';
    if (r === 'leader') return 'قائد';
    if (r === 'child') return 'طفل';
    return String(role || '').trim() || 'غير محدد';
}

function vaultFormatDate(iso) {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return String(iso || '');
    try {
        return new Date(ms).toLocaleString('ar-EG', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch {
        return String(iso || '');
    }
}

async function vaultDeriveKey(password, saltBytes, iterations = VAULT_PBKDF2_ITERATIONS) {
    const keyMaterial = await window.crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(String(password)),
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
    );
    return window.crypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt: saltBytes,
            iterations,
            hash: 'SHA-256'
        },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
}

async function vaultEncryptAndSave(entries, key = vaultSessionKey, saltBytes = vaultSessionSalt) {
    if (!isVaultCryptoSupported() || !key || !saltBytes) {
        throw new Error('vault locked');
    }
    const ivBytes = window.crypto.getRandomValues(new Uint8Array(12));
    const plaintext = new TextEncoder().encode(JSON.stringify(entries));
    const cipherBuf = await window.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: ivBytes },
        key,
        plaintext
    );
    const envelope = JSON.stringify({
        salt: vaultBytesToBase64(saltBytes),
        iv: vaultBytesToBase64(ivBytes),
        ciphertext: vaultBytesToBase64(new Uint8Array(cipherBuf))
    });
    localStorage.setItem(VAULT_STORAGE_KEY, envelope);
}

async function vaultDecryptWithPassword(password) {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) throw new Error('missing');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' ||
        typeof parsed.salt !== 'string' ||
        typeof parsed.iv !== 'string' ||
        typeof parsed.ciphertext !== 'string') {
        throw new Error('corrupt');
    }
    const saltBytes = vaultBase64ToBytes(parsed.salt);
    const ivBytes = vaultBase64ToBytes(parsed.iv);
    const cipherBytes = vaultBase64ToBytes(parsed.ciphertext);
    const key = await vaultDeriveKey(password, saltBytes);
    const plainBuf = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: ivBytes },
        key,
        cipherBytes
    );
    const payload = JSON.parse(new TextDecoder().decode(plainBuf));
    if (!Array.isArray(payload)) throw new Error('corrupt');
    const cleanEntries = payload.map(vaultValidateEntry).filter(Boolean);
    return { key, saltBytes, entries: cleanEntries };
}

function vaultClearAutoLockTimer() {
    if (vaultAutoLockTimer) {
        clearTimeout(vaultAutoLockTimer);
        vaultAutoLockTimer = null;
    }
}

function vaultResetAutoLockTimer() {
    vaultClearAutoLockTimer();
    if (!vaultSessionKey) return;
    vaultLastActivityAt = Date.now();
    vaultAutoLockTimer = setTimeout(() => {
        lockVault(true);
    }, VAULT_AUTO_LOCK_MS);
}

function vaultSetImportPickerActive(active) {
    vaultImportPickerActive = Boolean(active);
    if (vaultImportPickerResetTimer) {
        clearTimeout(vaultImportPickerResetTimer);
        vaultImportPickerResetTimer = null;
    }
    if (vaultImportPickerActive) {
        vaultImportPickerResetTimer = setTimeout(() => {
            vaultImportPickerActive = false;
            vaultImportPickerResetTimer = null;
        }, 60000);
    }
}

let vaultPendingImportEnvelope = null;
let vaultUnlockPromptPromise = null;

function vaultRemoveUnlockPromptOverlay() {
    const existing = document.getElementById('vault-unlock-save-overlay');
    if (existing) existing.remove();
}

function lockVault(rerender = true) {
    vaultClearAutoLockTimer();
    vaultSetImportPickerActive(false);
    vaultPendingImportEnvelope = null;
    vaultRemoveUnlockPromptOverlay();
    vaultSessionKey = null;
    vaultSessionSalt = null;
    vaultEntries = [];
    vaultVisibleUsernames.clear();
    vaultSearchQuery = '';
    if (rerender) {
        const container = document.getElementById('vault-tab-body');
        if (container) {
            const tab = document.getElementById('super-tab-vault');
            if (tab && tab.style.display !== 'none' && currentUserRole === 'super') {
                renderVaultView();
            } else {
                container.innerHTML = '';
            }
        }
    }
}

function bindVaultLifecycleListeners() {
    if (vaultListenersBound) return;
    vaultListenersBound = true;
    const onActivity = () => {
        if (vaultSessionKey) vaultResetAutoLockTimer();
    };
    ['pointerdown', 'keydown', 'input', 'scroll', 'touchstart'].forEach(evt => {
        document.addEventListener(evt, onActivity, { passive: true, capture: true });
    });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && vaultSessionKey && !vaultImportPickerActive) {
            lockVault(true);
        }
    });
    window.addEventListener('pagehide', () => {
        if (vaultSessionKey) {
            lockVault(true);
        }
    });
    window.addEventListener('focus', () => {
        if (vaultImportPickerActive) {
            setTimeout(() => vaultSetImportPickerActive(false), 600);
        }
        if (vaultSessionKey && vaultLastActivityAt > 0 && (Date.now() - vaultLastActivityAt >= VAULT_AUTO_LOCK_MS)) {
            lockVault(true);
        }
    });
}

function promptUnlockVaultToSave() {
    if (vaultSessionKey && vaultSessionSalt) return Promise.resolve(true);
    if (!vaultHasStoredData() || !isVaultCryptoSupported() || currentUserRole !== 'super') {
        return Promise.resolve(false);
    }
    if (vaultUnlockPromptPromise) {
        return vaultUnlockPromptPromise.then(() => Boolean(vaultSessionKey && vaultSessionSalt));
    }

    vaultUnlockPromptPromise = new Promise((resolve) => {
        vaultRemoveUnlockPromptOverlay();

        const overlay = document.createElement('div');
        overlay.id = 'vault-unlock-save-overlay';
        overlay.style.cssText = 'position:fixed; inset:0; z-index:10050; background:rgba(4,18,13,0.78); display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';

        const card = document.createElement('div');
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-modal', 'true');
        card.style.cssText = 'width:100%; max-width:360px; background:var(--surface-container, #122a21); border:1px solid rgba(198,166,107,0.45); border-radius:16px; padding:18px; text-align:right; box-sizing:border-box;';

        const msg = document.createElement('p');
        msg.style.cssText = 'margin:0 0 12px 0; color:var(--text-main); font-size:14px; font-weight:700; line-height:1.6;';
        msg.textContent = 'الخزنة مقفولة. اكتب باسورد الخزنة عشان نحفظ الباسورد ده.';

        const form = document.createElement('form');
        form.autocomplete = 'off';

        const pwdInput = document.createElement('input');
        pwdInput.type = 'password';
        pwdInput.autocomplete = 'current-password';
        pwdInput.placeholder = 'باسورد الخزنة';
        pwdInput.style.cssText = 'width:100%; margin-bottom:10px; padding:10px 12px; border-radius:10px; border:1px solid var(--border-input); background:var(--surface-input); color:var(--text-main); box-sizing:border-box;';

        const errEl = document.createElement('div');
        errEl.setAttribute('role', 'alert');
        errEl.style.cssText = 'display:none; color:var(--xmas-danger); font-size:13px; font-weight:700; margin-bottom:10px; text-align:center;';

        const btnRow = document.createElement('div');
        btnRow.style.cssText = 'display:flex; gap:8px;';

        const saveBtn = document.createElement('button');
        saveBtn.type = 'submit';
        saveBtn.textContent = 'حفظ';
        saveBtn.style.cssText = 'flex:1; width:auto; margin:0; padding:10px 12px; border-radius:10px; border:none; background:var(--xmas-gold); color:#04120d; font-size:13.5px; font-weight:800; cursor:pointer;';

        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.textContent = 'تخطي';
        skipBtn.style.cssText = 'flex:1; width:auto; margin:0; padding:10px 12px; border-radius:10px; border:1px solid var(--border-input); background:var(--btn-secondary-bg); color:var(--btn-secondary-text); font-size:13.5px; font-weight:700; cursor:pointer;';

        let settled = false;
        const onKeyDown = (ev) => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                ev.stopPropagation();
                finish(false);
            }
        };
        const finish = (ok) => {
            if (settled) return;
            settled = true;
            document.removeEventListener('keydown', onKeyDown, true);
            pwdInput.value = '';
            overlay.remove();
            vaultUnlockPromptPromise = null;
            resolve(ok);
        };

        skipBtn.addEventListener('click', () => finish(false));
        document.addEventListener('keydown', onKeyDown, true);

        form.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            errEl.style.display = 'none';
            errEl.textContent = '';
            const pwd = pwdInput.value || '';
            if (!pwd) {
                errEl.textContent = 'باسورد الخزنة غلط';
                errEl.style.display = 'block';
                triggerHaptic('error');
                return;
            }
            saveBtn.disabled = true;
            skipBtn.disabled = true;
            try {
                const result = await vaultDecryptWithPassword(pwd);
                vaultSessionKey = result.key;
                vaultSessionSalt = result.saltBytes;
                vaultEntries = result.entries;
                vaultVisibleUsernames.clear();
                vaultSearchQuery = '';
                vaultResetAutoLockTimer();
                finish(true);
            } catch {
                pwdInput.value = '';
                errEl.textContent = 'باسورد الخزنة غلط';
                errEl.style.display = 'block';
                triggerHaptic('error');
                saveBtn.disabled = false;
                skipBtn.disabled = false;
                pwdInput.focus();
            }
        });

        btnRow.appendChild(saveBtn);
        btnRow.appendChild(skipBtn);
        form.appendChild(pwdInput);
        form.appendChild(errEl);
        form.appendChild(btnRow);
        card.appendChild(msg);
        card.appendChild(form);
        overlay.appendChild(card);
        document.body.appendChild(overlay);
        pwdInput.focus();
    });

    return vaultUnlockPromptPromise;
}

async function vaultRememberPassword(username, role, name, password) {
    if (!isVaultCryptoSupported()) return false;
    if (currentUserRole !== 'super') return false;
    const cleanUsername = String(username ?? '').trim().toLowerCase();
    const cleanPassword = String(password ?? '');
    if (!cleanUsername || !cleanPassword) return false;
    const cleanRole = String(role ?? '').trim();
    const cleanName = String(name ?? '').trim() || cleanUsername;
    const nowIso = new Date().toISOString();

    let unlockedNow = false;
    if (!vaultSessionKey || !vaultSessionSalt) {
        if (!vaultHasStoredData()) return false;
        const ok = await promptUnlockVaultToSave();
        if (!ok || !vaultSessionKey || !vaultSessionSalt) return false;
        unlockedNow = true;
    }

    const run = async () => {
        if (!vaultSessionKey || !vaultSessionSalt) return false;
        const idx = vaultEntries.findIndex(e => String(e.username || '').trim().toLowerCase() === cleanUsername);
        const nextEntry = {
            username: cleanUsername,
            role: cleanRole,
            name: cleanName,
            password: cleanPassword,
            updatedAt: nowIso
        };
        const nextEntries = vaultEntries.slice();
        if (idx >= 0) {
            nextEntries[idx] = nextEntry;
        } else {
            nextEntries.push(nextEntry);
        }
        await vaultEncryptAndSave(nextEntries);
        vaultEntries = nextEntries;
        vaultResetAutoLockTimer();
        const tab = document.getElementById('super-tab-vault');
        if (tab && tab.style.display !== 'none' && vaultSessionKey) {
            if (unlockedNow) {
                renderVaultView();
            } else {
                renderVaultEntriesList();
            }
        }
        return true;
    };

    const p = vaultWriteQueue.then(run, run);
    vaultWriteQueue = p.catch(() => false);
    return p;
}
window.vaultRememberPassword = vaultRememberPassword;

async function vaultRenameUsername(oldUsername, newUsername) {
    if (!isVaultCryptoSupported()) return false;
    if (currentUserRole !== 'super') return false;
    if (!vaultSessionKey || !vaultSessionSalt) return false;
    const oldKey = String(oldUsername ?? '').trim().toLowerCase();
    const newKey = String(newUsername ?? '').trim().toLowerCase();
    if (!oldKey || !newKey || oldKey === newKey) return false;

    const run = async () => {
        if (!vaultSessionKey || !vaultSessionSalt) return false;
        const idx = vaultEntries.findIndex(e => String(e.username || '').trim().toLowerCase() === oldKey);
        if (idx < 0) return false;
        const updatedEntry = {
            username: newKey,
            role: vaultEntries[idx].role,
            name: vaultEntries[idx].name,
            password: vaultEntries[idx].password,
            updatedAt: new Date().toISOString()
        };
        const nextEntries = vaultEntries.slice();
        nextEntries[idx] = updatedEntry;
        await vaultEncryptAndSave(nextEntries);
        vaultEntries = nextEntries;
        if (vaultVisibleUsernames.has(oldKey)) {
            vaultVisibleUsernames.delete(oldKey);
            vaultVisibleUsernames.add(newKey);
        }
        vaultResetAutoLockTimer();
        const tab = document.getElementById('super-tab-vault');
        if (tab && tab.style.display !== 'none' && vaultSessionKey) {
            renderVaultEntriesList();
        }
        return true;
    };

    const p = vaultWriteQueue.then(run, run);
    vaultWriteQueue = p.catch(() => false);
    return p;
}
window.vaultRenameUsername = vaultRenameUsername;

async function vaultCopyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {}
    }
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return Boolean(ok);
    } catch {
        return false;
    }
}

function vaultSetStatus(message, isError = false) {
    const statusEl = document.getElementById('vault-status-msg');
    if (!statusEl) return;
    if (!message) {
        statusEl.textContent = '';
        statusEl.style.display = 'none';
        return;
    }
    statusEl.textContent = message;
    statusEl.style.display = 'block';
    statusEl.style.color = isError ? 'var(--xmas-danger)' : 'var(--xmas-success)';
}

function ensureVaultUiMounted() {
    const existingCard = document.getElementById('super-hub-vault-card');
    const existingTab = document.getElementById('super-tab-vault');
    if (currentUserRole !== 'super') {
        if (existingCard) existingCard.remove();
        if (existingTab) existingTab.remove();
        return;
    }
    bindVaultLifecycleListeners();

    const hub = document.getElementById('super-hub');
    if (hub && !existingCard) {
        const card = document.createElement('div');
        card.id = 'super-hub-vault-card';
        card.className = 'admin-hub-card';
        card.innerHTML = `
            <span class="hub-card-icon">${shineIcon('lock')}</span>
            <div class="hub-card-info">
                <h4>الخزنة</h4>
                <p>حفظ كلمات المرور محلياً بشكل مشفر على هذا الجهاز</p>
            </div>
        `;
        card.addEventListener('click', () => window.openSuperSubView('super-tab-vault'));
        const settingsCard = Array.from(hub.querySelectorAll('.admin-hub-card')).find(el =>
            String(el.getAttribute('onclick') || '').includes('super-tab-settings')
        );
        if (settingsCard && settingsCard.parentNode === hub) {
            hub.insertBefore(card, settingsCard);
        } else {
            hub.appendChild(card);
        }
    }

    const superSec = document.getElementById('super-admin-section');
    if (superSec && !existingTab) {
        const tab = document.createElement('div');
        tab.id = 'super-tab-vault';
        tab.className = 'tab-content';
        tab.style.display = 'none';

        const nav = document.createElement('div');
        nav.className = 'admin-subview-nav';
        const backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'admin-back-btn';
        backBtn.innerHTML = `${shineIcon('back')} رجوع`;
        backBtn.addEventListener('click', () => window.showSuperHub());
        const title = document.createElement('h3');
        title.innerHTML = `${shineIcon('lock')} الخزنة`;
        nav.appendChild(backBtn);
        nav.appendChild(title);

        const body = document.createElement('div');
        body.id = 'vault-tab-body';

        tab.appendChild(nav);
        tab.appendChild(body);
        superSec.appendChild(tab);
    }
}

function vaultMakeButton(label, styleText, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.style.cssText = styleText;
    btn.addEventListener('click', onClick);
    return btn;
}

function renderVaultEntriesList() {
    const listEl = document.getElementById('vault-entries-list');
    const countEl = document.getElementById('vault-count-label');
    if (!listEl || !vaultSessionKey) return;

    const q = vaultSearchQuery.trim().toLowerCase();
    const sorted = vaultEntries.slice().sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    const filtered = q
        ? sorted.filter(e =>
            String(e.name || '').toLowerCase().includes(q) ||
            String(e.username || '').toLowerCase().includes(q)
        )
        : sorted;

    if (countEl) {
        countEl.textContent = q
            ? `النتائج: ${filtered.length} من ${sorted.length}`
            : `الحسابات المحفوظة: ${sorted.length}`;
    }

    listEl.innerHTML = '';
    if (sorted.length === 0) {
        listEl.innerHTML = emptyStateHtml('مفيش حسابات محفوظة في الخزنة لسه', 'lock');
        return;
    }
    if (filtered.length === 0) {
        listEl.innerHTML = emptyStateHtml('مفيش نتائج مطابقة للبحث', 'search');
        return;
    }

    filtered.forEach(entry => {
        const keyLower = String(entry.username || '').trim().toLowerCase();
        const isVisible = vaultVisibleUsernames.has(keyLower);

        const card = document.createElement('div');
        card.style.cssText = 'background:var(--surface-subtle); border:1px solid var(--border-subtle); border-radius:12px; padding:12px; margin-bottom:10px; text-align:right;';

        const topRow = document.createElement('div');
        topRow.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;';

        const nameEl = document.createElement('div');
        nameEl.style.cssText = 'font-weight:700; font-size:14.5px; color:var(--text-main); word-break:break-word;';
        nameEl.textContent = entry.name || entry.username;

        const roleEl = document.createElement('span');
        roleEl.style.cssText = 'font-size:11.5px; color:var(--xmas-gold-text); border:1px solid rgba(198,166,107,0.4); border-radius:6px; padding:2px 8px;';
        roleEl.textContent = vaultRoleLabel(entry.role);

        topRow.appendChild(nameEl);
        topRow.appendChild(roleEl);

        const metaRow = document.createElement('div');
        metaRow.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px; font-size:12px; color:var(--text-soft);';

        const userEl = document.createElement('span');
        userEl.dir = 'ltr';
        userEl.style.cssText = 'font-family:monospace; color:var(--xmas-gold-text);';
        userEl.textContent = '@' + entry.username;

        const dateEl = document.createElement('span');
        dateEl.textContent = vaultFormatDate(entry.updatedAt);

        metaRow.appendChild(userEl);
        metaRow.appendChild(dateEl);

        const pwdBox = document.createElement('div');
        pwdBox.dir = 'ltr';
        pwdBox.style.cssText = 'background:var(--surface-input); border:1px solid var(--border-input); border-radius:8px; padding:8px 10px; margin-bottom:8px; font-family:monospace; font-size:13.5px; color:var(--text-main); word-break:break-all; text-align:left;';
        pwdBox.textContent = isVisible ? entry.password : '••••••••';

        const actionsRow = document.createElement('div');
        actionsRow.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap;';

        const toggleBtn = vaultMakeButton(
            isVisible ? 'إخفاء' : 'إظهار',
            'flex:1; min-width:72px; width:auto; margin:0; padding:7px 10px; border-radius:8px; border:1px solid var(--border-input); background:var(--btn-secondary-bg); color:var(--btn-secondary-text); font-size:12px; font-weight:700; cursor:pointer;',
            () => {
                vaultResetAutoLockTimer();
                if (vaultVisibleUsernames.has(keyLower)) {
                    vaultVisibleUsernames.delete(keyLower);
                } else {
                    vaultVisibleUsernames.add(keyLower);
                }
                renderVaultEntriesList();
            }
        );

        const copyBtn = vaultMakeButton(
            'كوبي',
            'flex:1; min-width:72px; width:auto; margin:0; padding:7px 10px; border-radius:8px; border:none; background:var(--xmas-gold); color:#04120d; font-size:12px; font-weight:700; cursor:pointer;',
            async () => {
                vaultResetAutoLockTimer();
                const ok = await vaultCopyText(entry.password);
                if (ok) {
                    triggerHaptic('tap');
                    copyBtn.textContent = 'تم النسخ';
                    setTimeout(() => {
                        if (copyBtn.isConnected) copyBtn.textContent = 'كوبي';
                    }, 1500);
                } else {
                    triggerHaptic('error');
                    vaultSetStatus('تعذر نسخ كلمة المرور.', true);
                }
            }
        );

        const delBtn = vaultMakeButton(
            'حذف',
            'width:auto; margin:0; padding:7px 12px; border-radius:8px; border:1px solid rgba(229,149,121,0.5); background:rgba(229,149,121,0.12); color:var(--xmas-danger); font-size:12px; font-weight:700; cursor:pointer;',
            async () => {
                vaultResetAutoLockTimer();
                const ok = await shineConfirm('هيتشال من الخزنة نهائياً. متأكد؟', {
                    confirmText: 'حذف',
                    cancelText: 'إلغاء'
                });
                if (!ok || !vaultSessionKey) return;
                const runDelete = async () => {
                    if (!vaultSessionKey || !vaultSessionSalt) return;
                    const nextEntries = vaultEntries.filter(
                        e => String(e.username || '').trim().toLowerCase() !== keyLower
                    );
                    await vaultEncryptAndSave(nextEntries);
                    vaultEntries = nextEntries;
                    vaultVisibleUsernames.delete(keyLower);
                    vaultResetAutoLockTimer();
                    triggerHaptic('warning');
                    renderVaultEntriesList();
                };
                try {
                    const p = vaultWriteQueue.then(runDelete, runDelete);
                    vaultWriteQueue = p.catch(() => {});
                    await p;
                } catch {
                    triggerHaptic('error');
                    vaultSetStatus('تعذر حذف الحساب من الخزنة.', true);
                }
            }
        );

        actionsRow.appendChild(toggleBtn);
        actionsRow.appendChild(copyBtn);
        actionsRow.appendChild(delBtn);

        card.appendChild(topRow);
        card.appendChild(metaRow);
        card.appendChild(pwdBox);
        card.appendChild(actionsRow);
        listEl.appendChild(card);
    });
}

async function vaultExportEncryptedJson(passphrase) {
    if (!vaultSessionKey || !isVaultCryptoSupported()) return false;
    vaultResetAutoLockTimer();
    const saltBytes = window.crypto.getRandomValues(new Uint8Array(16));
    const ivBytes = window.crypto.getRandomValues(new Uint8Array(12));
    const exportKey = await vaultDeriveKey(passphrase, saltBytes, VAULT_PBKDF2_ITERATIONS);
    const plaintext = new TextEncoder().encode(JSON.stringify(vaultEntries));
    const cipherBuf = await window.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: ivBytes },
        exportKey,
        plaintext
    );
    const payload = {
        version: 1,
        kdf: 'PBKDF2-SHA256',
        iterations: VAULT_PBKDF2_ITERATIONS,
        salt: vaultBytesToBase64(saltBytes),
        iv: vaultBytesToBase64(ivBytes),
        ciphertext: vaultBytesToBase64(new Uint8Array(cipherBuf))
    };
    const d = new Date();
    const yyyy = String(d.getFullYear());
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const filename = `shine-vault-${yyyy}-${mm}-${dd}.json`;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    triggerHaptic('tap');
    vaultSetStatus(`تم تنزيل ${filename}`, false);
    return true;
}

function vaultIsEncryptedExportShape(obj) {
    return Boolean(obj && typeof obj === 'object' && !Array.isArray(obj) &&
        Object.prototype.hasOwnProperty.call(obj, 'version') &&
        Object.prototype.hasOwnProperty.call(obj, 'salt') &&
        Object.prototype.hasOwnProperty.call(obj, 'iv') &&
        Object.prototype.hasOwnProperty.call(obj, 'ciphertext'));
}

async function vaultDecryptImportEnvelope(envelope, passphrase) {
    if (!vaultIsEncryptedExportShape(envelope)) throw new Error('corrupt');
    if (envelope.version !== 1) throw new Error('corrupt');
    if (envelope.kdf !== undefined && envelope.kdf !== 'PBKDF2-SHA256') throw new Error('corrupt');
    if (typeof envelope.salt !== 'string' || typeof envelope.iv !== 'string' || typeof envelope.ciphertext !== 'string') {
        throw new Error('corrupt');
    }
    const iterations = envelope.iterations === undefined ? VAULT_PBKDF2_ITERATIONS : envelope.iterations;
    if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 10000000) {
        throw new Error('corrupt');
    }
    const saltBytes = vaultBase64ToBytes(envelope.salt);
    const ivBytes = vaultBase64ToBytes(envelope.iv);
    const cipherBytes = vaultBase64ToBytes(envelope.ciphertext);
    const key = await vaultDeriveKey(passphrase, saltBytes, iterations);
    const plainBuf = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: ivBytes },
        key,
        cipherBytes
    );
    const decoded = JSON.parse(new TextDecoder().decode(plainBuf));
    if (!Array.isArray(decoded)) throw new Error('corrupt');
    const validated = [];
    for (const item of decoded) {
        const clean = vaultValidateEntry(item);
        if (!clean) throw new Error('corrupt');
        validated.push(clean);
    }
    return validated;
}

async function vaultMergeAndSaveEntries(validated) {
    const runMerge = async () => {
        if (!vaultSessionKey || !vaultSessionSalt) return false;
        const map = new Map();
        for (const existing of vaultEntries) {
            const k = String(existing.username || '').trim().toLowerCase();
            if (k) map.set(k, existing);
        }
        for (const incoming of validated) {
            const k = incoming.username.trim().toLowerCase();
            const current = map.get(k);
            if (!current) {
                map.set(k, incoming);
            } else {
                const incomingMs = Date.parse(incoming.updatedAt);
                const currentMs = Date.parse(current.updatedAt);
                if (Number.isFinite(incomingMs) && (!Number.isFinite(currentMs) || incomingMs > currentMs)) {
                    map.set(k, incoming);
                }
            }
        }
        const merged = Array.from(map.values());
        await vaultEncryptAndSave(merged);
        vaultEntries = merged;
        vaultResetAutoLockTimer();
        renderVaultEntriesList();
        return true;
    };

    try {
        const p = vaultWriteQueue.then(runMerge, runMerge);
        vaultWriteQueue = p.catch(() => false);
        const ok = await p;
        if (ok) {
            triggerHaptic('celebration');
            vaultSetStatus(`تم استيراد ${validated.length} حساب`, false);
            return true;
        }
        return false;
    } catch {
        triggerHaptic('error');
        vaultSetStatus('تعذر حفظ البيانات المستوردة.', true);
        return false;
    }
}

async function vaultHandleImportFile(file, onEncryptedFile) {
    if (!file || !vaultSessionKey || !vaultSessionSalt) return;
    vaultResetAutoLockTimer();
    let parsed;
    try {
        const text = await file.text();
        parsed = JSON.parse(text);
    } catch {
        triggerHaptic('error');
        vaultSetStatus('الملف غير صالح.', true);
        return;
    }

    if (vaultIsEncryptedExportShape(parsed)) {
        if (parsed.version !== 1 ||
            (parsed.kdf !== undefined && parsed.kdf !== 'PBKDF2-SHA256') ||
            typeof parsed.salt !== 'string' ||
            typeof parsed.iv !== 'string' ||
            typeof parsed.ciphertext !== 'string' ||
            (parsed.iterations !== undefined && (!Number.isSafeInteger(parsed.iterations) || parsed.iterations < 1 || parsed.iterations > 10000000))) {
            triggerHaptic('error');
            vaultSetStatus('الملف غير صالح.', true);
            return;
        }
        vaultPendingImportEnvelope = parsed;
        if (typeof onEncryptedFile === 'function') onEncryptedFile();
        return;
    }

    if (!Array.isArray(parsed)) {
        triggerHaptic('error');
        vaultSetStatus('الملف غير صالح.', true);
        return;
    }
    const validated = [];
    for (const item of parsed) {
        const clean = vaultValidateEntry(item);
        if (!clean) {
            triggerHaptic('error');
            vaultSetStatus('الملف غير صالح.', true);
            return;
        }
        validated.push(clean);
    }
    await vaultMergeAndSaveEntries(validated);
}

function renderVaultView() {
    const container = document.getElementById('vault-tab-body');
    if (!container || currentUserRole !== 'super') return;
    container.innerHTML = '';

    if (!isVaultCryptoSupported()) {
        const unsupportedCard = document.createElement('div');
        unsupportedCard.style.cssText = 'background:var(--surface-subtle); border:1px solid rgba(229,149,121,0.45); border-radius:12px; padding:18px; text-align:center; color:var(--xmas-danger); font-weight:700;';
        unsupportedCard.textContent = 'الخزنة غير مدعومة على هذا الجهاز.';
        container.appendChild(unsupportedCard);
        return;
    }

    if (!vaultSessionKey) {
        const isFirstSetup = !vaultHasStoredData();
        const card = document.createElement('div');
        card.style.cssText = 'background:var(--surface-subtle); border:1px solid var(--border-subtle); border-radius:14px; padding:16px; text-align:right;';

        const heading = document.createElement('h4');
        heading.style.cssText = 'margin:0 0 6px 0; color:var(--xmas-gold-text);';
        heading.textContent = isFirstSetup ? 'إعداد باسورد الخزنة' : 'فتح الخزنة';

        const desc = document.createElement('p');
        desc.style.cssText = 'margin:0 0 12px 0; font-size:12.5px; color:var(--text-muted); line-height:1.6;';
        desc.textContent = isFirstSetup
            ? 'اختر باسورد للخزنة (6 أحرف على الأقل). يُستخدم لتشفير كلمات المرور محلياً على هذا الجهاز ولا يُرسل للسيرفر.'
            : 'أدخل باسورد الخزنة لفتح كلمات المرور المحفوظة على هذا الجهاز.';

        const form = document.createElement('form');
        form.autocomplete = 'off';

        const pwdInput = document.createElement('input');
        pwdInput.type = 'password';
        pwdInput.autocomplete = isFirstSetup ? 'new-password' : 'current-password';
        pwdInput.placeholder = isFirstSetup ? 'باسورد الخزنة (6 أحرف على الأقل)' : 'باسورد الخزنة';
        pwdInput.style.cssText = 'width:100%; margin-bottom:10px; padding:10px 12px; border-radius:10px; border:1px solid var(--border-input); background:var(--surface-input); color:var(--text-main); box-sizing:border-box;';
        form.appendChild(pwdInput);

        let confirmInput = null;
        if (isFirstSetup) {
            confirmInput = document.createElement('input');
            confirmInput.type = 'password';
            confirmInput.autocomplete = 'new-password';
            confirmInput.placeholder = 'تأكيد باسورد الخزنة';
            confirmInput.style.cssText = 'width:100%; margin-bottom:10px; padding:10px 12px; border-radius:10px; border:1px solid var(--border-input); background:var(--surface-input); color:var(--text-main); box-sizing:border-box;';
            form.appendChild(confirmInput);
        }

        const errEl = document.createElement('div');
        errEl.setAttribute('role', 'alert');
        errEl.style.cssText = 'display:none; color:var(--xmas-danger); font-size:13px; font-weight:700; margin-bottom:10px; text-align:center;';
        form.appendChild(errEl);

        const submitBtn = document.createElement('button');
        submitBtn.type = 'submit';
        submitBtn.textContent = isFirstSetup ? 'إنشاء وفتح الخزنة' : 'فتح الخزنة';
        submitBtn.style.cssText = 'width:100%; margin:0; padding:12px; border-radius:10px; border:none; background:var(--xmas-gold); color:#04120d; font-weight:800; font-size:14px; cursor:pointer;';
        form.appendChild(submitBtn);

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            errEl.style.display = 'none';
            errEl.textContent = '';
            const pwd = pwdInput.value || '';

            if (isFirstSetup) {
                const confirmPwd = confirmInput ? (confirmInput.value || '') : '';
                if (pwd.length < 6) {
                    errEl.textContent = 'باسورد الخزنة لازم يكون 6 أحرف على الأقل.';
                    errEl.style.display = 'block';
                    triggerHaptic('error');
                    return;
                }
                if (pwd !== confirmPwd) {
                    errEl.textContent = 'كلمتا المرور غير متطابقتين.';
                    errEl.style.display = 'block';
                    triggerHaptic('error');
                    return;
                }
                submitBtn.disabled = true;
                try {
                    const saltBytes = window.crypto.getRandomValues(new Uint8Array(16));
                    const key = await vaultDeriveKey(pwd, saltBytes);
                    await vaultEncryptAndSave([], key, saltBytes);
                    vaultSessionKey = key;
                    vaultSessionSalt = saltBytes;
                    vaultEntries = [];
                    vaultVisibleUsernames.clear();
                    vaultSearchQuery = '';
                    vaultResetAutoLockTimer();
                    pwdInput.value = '';
                    if (confirmInput) confirmInput.value = '';
                    triggerHaptic('celebration');
                    renderVaultView();
                } catch {
                    errEl.textContent = 'تعذر إنشاء الخزنة على هذا الجهاز.';
                    errEl.style.display = 'block';
                    triggerHaptic('error');
                } finally {
                    submitBtn.disabled = false;
                }
            } else {
                if (!pwd) {
                    errEl.textContent = 'باسورد الخزنة غلط';
                    errEl.style.display = 'block';
                    triggerHaptic('error');
                    return;
                }
                submitBtn.disabled = true;
                try {
                    const result = await vaultDecryptWithPassword(pwd);
                    vaultSessionKey = result.key;
                    vaultSessionSalt = result.saltBytes;
                    vaultEntries = result.entries;
                    vaultVisibleUsernames.clear();
                    vaultSearchQuery = '';
                    vaultResetAutoLockTimer();
                    pwdInput.value = '';
                    triggerHaptic('open');
                    renderVaultView();
                } catch {
                    pwdInput.value = '';
                    errEl.textContent = 'باسورد الخزنة غلط';
                    errEl.style.display = 'block';
                    triggerHaptic('error');
                } finally {
                    submitBtn.disabled = false;
                }
            }
        });

        card.appendChild(heading);
        card.appendChild(desc);
        card.appendChild(form);

        if (!isFirstSetup) {
            const forgotBtn = vaultMakeButton(
                'نسيت باسورد الخزنة',
                'width:100%; margin:12px 0 0 0; padding:9px 12px; border-radius:10px; border:1px solid rgba(229,149,121,0.4); background:transparent; color:var(--xmas-danger); font-size:12.5px; font-weight:700; cursor:pointer;',
                async () => {
                    const ok = await shineConfirm('مش هينفع نرجّع الباسورد. لو كملت، كل الحسابات اللي في الخزنة هتتمسح نهائياً.', {
                        confirmText: 'مسح وإعادة الضبط',
                        cancelText: 'إلغاء'
                    });
                    if (!ok) return;
                    try {
                        localStorage.removeItem(VAULT_STORAGE_KEY);
                    } catch {}
                    lockVault(false);
                    triggerHaptic('warning');
                    renderVaultView();
                }
            );
            card.appendChild(forgotBtn);
        }

        container.appendChild(card);
        return;
    }

    const toolbar = document.createElement('div');
    toolbar.style.cssText = 'display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;';

    const makePwdField = (placeholder, autocomplete) => {
        const input = document.createElement('input');
        input.type = 'password';
        input.autocomplete = autocomplete;
        input.placeholder = placeholder;
        input.style.cssText = 'width:100%; margin-bottom:8px; padding:9px 11px; border-radius:9px; border:1px solid var(--border-input); background:var(--surface-input); color:var(--text-main); box-sizing:border-box;';
        return input;
    };

    // --- Export passphrase panel ---
    const exportPanel = document.createElement('div');
    exportPanel.id = 'vault-export-panel';
    exportPanel.style.cssText = 'display:none; background:var(--surface-subtle); border:1px solid var(--border-subtle); border-radius:12px; padding:12px; margin-bottom:10px; text-align:right;';

    const exportTitle = document.createElement('h4');
    exportTitle.style.cssText = 'margin:0 0 6px 0; font-size:13.5px; color:var(--xmas-gold-text);';
    exportTitle.textContent = 'تصدير الخزنة مشفرة';

    const exportDesc = document.createElement('p');
    exportDesc.style.cssText = 'margin:0 0 8px 0; font-size:12px; color:var(--text-muted); line-height:1.5;';
    exportDesc.textContent = 'اختر باسورد لتشفير ملف التصدير (6 أحرف على الأقل). هتحتاجه وقت الاستيراد.';

    const exportForm = document.createElement('form');
    exportForm.autocomplete = 'off';

    const exportPwdInput = makePwdField('باسورد ملف التصدير (6 أحرف على الأقل)', 'new-password');
    const exportConfirmInput = makePwdField('تأكيد باسورد ملف التصدير', 'new-password');

    const exportErrEl = document.createElement('div');
    exportErrEl.setAttribute('role', 'alert');
    exportErrEl.style.cssText = 'display:none; color:var(--xmas-danger); font-size:12.5px; font-weight:700; margin-bottom:8px; text-align:center;';

    const exportActions = document.createElement('div');
    exportActions.style.cssText = 'display:flex; gap:8px;';

    const exportSubmitBtn = document.createElement('button');
    exportSubmitBtn.type = 'submit';
    exportSubmitBtn.textContent = 'تشفير وتنزيل';
    exportSubmitBtn.style.cssText = 'flex:1; width:auto; margin:0; padding:9px 12px; border-radius:9px; border:none; background:var(--xmas-green); color:#f4efe2; font-size:12.5px; font-weight:800; cursor:pointer;';

    const resetExportForm = () => {
        exportPwdInput.value = '';
        exportConfirmInput.value = '';
        exportErrEl.textContent = '';
        exportErrEl.style.display = 'none';
    };

    const exportCancelBtn = vaultMakeButton(
        'إلغاء',
        'width:auto; margin:0; padding:9px 14px; border-radius:9px; border:1px solid var(--border-input); background:var(--btn-secondary-bg); color:var(--btn-secondary-text); font-size:12.5px; font-weight:700; cursor:pointer;',
        () => {
            vaultResetAutoLockTimer();
            resetExportForm();
            exportPanel.style.display = 'none';
        }
    );

    exportActions.appendChild(exportSubmitBtn);
    exportActions.appendChild(exportCancelBtn);
    exportForm.appendChild(exportPwdInput);
    exportForm.appendChild(exportConfirmInput);
    exportForm.appendChild(exportErrEl);
    exportForm.appendChild(exportActions);

    exportForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!vaultSessionKey) return;
        vaultResetAutoLockTimer();
        exportErrEl.style.display = 'none';
        exportErrEl.textContent = '';

        const pass = exportPwdInput.value || '';
        const confirmPass = exportConfirmInput.value || '';
        if (pass.length < 6) {
            exportErrEl.textContent = 'باسورد التصدير لازم يكون 6 أحرف على الأقل.';
            exportErrEl.style.display = 'block';
            triggerHaptic('error');
            return;
        }
        if (pass !== confirmPass) {
            exportErrEl.textContent = 'كلمتا المرور غير متطابقتين.';
            exportErrEl.style.display = 'block';
            triggerHaptic('error');
            return;
        }
        exportSubmitBtn.disabled = true;
        try {
            await vaultExportEncryptedJson(pass);
            resetExportForm();
            exportPanel.style.display = 'none';
        } catch {
            exportErrEl.textContent = 'تعذر تشفير ملف التصدير.';
            exportErrEl.style.display = 'block';
            triggerHaptic('error');
        } finally {
            exportSubmitBtn.disabled = false;
        }
    });

    exportPanel.appendChild(exportTitle);
    exportPanel.appendChild(exportDesc);
    exportPanel.appendChild(exportForm);

    // --- Encrypted import passphrase panel ---
    const importPanel = document.createElement('div');
    importPanel.id = 'vault-import-panel';
    importPanel.style.cssText = 'display:none; background:var(--surface-subtle); border:1px solid var(--border-subtle); border-radius:12px; padding:12px; margin-bottom:10px; text-align:right;';

    const importTitle = document.createElement('h4');
    importTitle.style.cssText = 'margin:0 0 6px 0; font-size:13.5px; color:var(--xmas-gold-text);';
    importTitle.textContent = 'فك تشفير ملف الاستيراد';

    const importDesc = document.createElement('p');
    importDesc.style.cssText = 'margin:0 0 8px 0; font-size:12px; color:var(--text-muted); line-height:1.5;';
    importDesc.textContent = 'أدخل باسورد ملف التصدير لفك تشفير الحسابات واستيرادها.';

    const importForm = document.createElement('form');
    importForm.autocomplete = 'off';

    const importPwdInput = makePwdField('باسورد ملف التصدير', 'current-password');

    const importErrEl = document.createElement('div');
    importErrEl.setAttribute('role', 'alert');
    importErrEl.style.cssText = 'display:none; color:var(--xmas-danger); font-size:12.5px; font-weight:700; margin-bottom:8px; text-align:center;';

    const importActions = document.createElement('div');
    importActions.style.cssText = 'display:flex; gap:8px;';

    const importSubmitBtn = document.createElement('button');
    importSubmitBtn.type = 'submit';
    importSubmitBtn.textContent = 'فك التشفير واستيراد';
    importSubmitBtn.style.cssText = 'flex:1; width:auto; margin:0; padding:9px 12px; border-radius:9px; border:none; background:var(--xmas-gold); color:#04120d; font-size:12.5px; font-weight:800; cursor:pointer;';

    const resetImportForm = () => {
        importPwdInput.value = '';
        importErrEl.textContent = '';
        importErrEl.style.display = 'none';
    };

    const importCancelBtn = vaultMakeButton(
        'إلغاء',
        'width:auto; margin:0; padding:9px 14px; border-radius:9px; border:1px solid var(--border-input); background:var(--btn-secondary-bg); color:var(--btn-secondary-text); font-size:12.5px; font-weight:700; cursor:pointer;',
        () => {
            vaultResetAutoLockTimer();
            vaultPendingImportEnvelope = null;
            resetImportForm();
            importPanel.style.display = 'none';
        }
    );

    importActions.appendChild(importSubmitBtn);
    importActions.appendChild(importCancelBtn);
    importForm.appendChild(importPwdInput);
    importForm.appendChild(importErrEl);
    importForm.appendChild(importActions);

    importForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!vaultSessionKey || !vaultPendingImportEnvelope) return;
        vaultResetAutoLockTimer();
        importErrEl.style.display = 'none';
        importErrEl.textContent = '';

        const pass = importPwdInput.value || '';
        if (!pass) {
            importErrEl.textContent = 'الباسورد غلط أو الملف تالف.';
            importErrEl.style.display = 'block';
            triggerHaptic('error');
            return;
        }
        importSubmitBtn.disabled = true;
        try {
            const validated = await vaultDecryptImportEnvelope(vaultPendingImportEnvelope, pass);
            vaultPendingImportEnvelope = null;
            resetImportForm();
            importPanel.style.display = 'none';
            await vaultMergeAndSaveEntries(validated);
        } catch {
            importPwdInput.value = '';
            importErrEl.textContent = 'الباسورد غلط أو الملف تالف.';
            importErrEl.style.display = 'block';
            triggerHaptic('error');
        } finally {
            importSubmitBtn.disabled = false;
        }
    });

    importPanel.appendChild(importTitle);
    importPanel.appendChild(importDesc);
    importPanel.appendChild(importForm);

    const changePwdPanel = document.createElement('div');
    changePwdPanel.id = 'vault-change-pwd-panel';
    changePwdPanel.style.cssText = 'display:none; background:var(--surface-subtle); border:1px solid var(--border-subtle); border-radius:12px; padding:12px; margin-bottom:10px; text-align:right;';

    const changePwdTitle = document.createElement('h4');
    changePwdTitle.style.cssText = 'margin:0 0 8px 0; font-size:13.5px; color:var(--xmas-gold-text);';
    changePwdTitle.textContent = 'تغيير باسورد الخزنة';

    const changePwdForm = document.createElement('form');
    changePwdForm.autocomplete = 'off';

    const currentPwdInput = makePwdField('باسورد الخزنة الحالي', 'current-password');
    const newPwdInput = makePwdField('باسورد الخزنة الجديد (6 أحرف على الأقل)', 'new-password');
    const confirmNewPwdInput = makePwdField('تأكيد باسورد الخزنة الجديد', 'new-password');

    const changePwdErrEl = document.createElement('div');
    changePwdErrEl.setAttribute('role', 'alert');
    changePwdErrEl.style.cssText = 'display:none; color:var(--xmas-danger); font-size:12.5px; font-weight:700; margin-bottom:8px; text-align:center;';

    const changePwdActions = document.createElement('div');
    changePwdActions.style.cssText = 'display:flex; gap:8px;';

    const changePwdSaveBtn = document.createElement('button');
    changePwdSaveBtn.type = 'submit';
    changePwdSaveBtn.textContent = 'حفظ الباسورد الجديد';
    changePwdSaveBtn.style.cssText = 'flex:1; width:auto; margin:0; padding:9px 12px; border-radius:9px; border:none; background:var(--xmas-gold); color:#04120d; font-size:12.5px; font-weight:800; cursor:pointer;';

    const resetChangePwdForm = () => {
        currentPwdInput.value = '';
        newPwdInput.value = '';
        confirmNewPwdInput.value = '';
        changePwdErrEl.textContent = '';
        changePwdErrEl.style.display = 'none';
    };

    const changePwdCancelBtn = vaultMakeButton(
        'إلغاء',
        'width:auto; margin:0; padding:9px 14px; border-radius:9px; border:1px solid var(--border-input); background:var(--btn-secondary-bg); color:var(--btn-secondary-text); font-size:12.5px; font-weight:700; cursor:pointer;',
        () => {
            vaultResetAutoLockTimer();
            resetChangePwdForm();
            changePwdPanel.style.display = 'none';
        }
    );

    changePwdActions.appendChild(changePwdSaveBtn);
    changePwdActions.appendChild(changePwdCancelBtn);
    changePwdForm.appendChild(currentPwdInput);
    changePwdForm.appendChild(newPwdInput);
    changePwdForm.appendChild(confirmNewPwdInput);
    changePwdForm.appendChild(changePwdErrEl);
    changePwdForm.appendChild(changePwdActions);

    changePwdForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!vaultSessionKey) return;
        vaultResetAutoLockTimer();
        changePwdErrEl.style.display = 'none';
        changePwdErrEl.textContent = '';

        const currentPwd = currentPwdInput.value || '';
        const newPwd = newPwdInput.value || '';
        const confirmNewPwd = confirmNewPwdInput.value || '';

        if (!currentPwd) {
            changePwdErrEl.textContent = 'باسورد الخزنة غلط';
            changePwdErrEl.style.display = 'block';
            triggerHaptic('error');
            return;
        }

        changePwdSaveBtn.disabled = true;
        try {
            try {
                await vaultDecryptWithPassword(currentPwd);
            } catch {
                currentPwdInput.value = '';
                changePwdErrEl.textContent = 'باسورد الخزنة غلط';
                changePwdErrEl.style.display = 'block';
                triggerHaptic('error');
                return;
            }

            if (newPwd.length < 6) {
                changePwdErrEl.textContent = 'باسورد الخزنة لازم يكون 6 أحرف على الأقل.';
                changePwdErrEl.style.display = 'block';
                triggerHaptic('error');
                return;
            }
            if (newPwd !== confirmNewPwd) {
                changePwdErrEl.textContent = 'كلمتا المرور غير متطابقتين.';
                changePwdErrEl.style.display = 'block';
                triggerHaptic('error');
                return;
            }

            const runRekey = async () => {
                if (!vaultSessionKey || !vaultSessionSalt) return false;
                const newSaltBytes = window.crypto.getRandomValues(new Uint8Array(16));
                const newKey = await vaultDeriveKey(newPwd, newSaltBytes);
                await vaultEncryptAndSave(vaultEntries, newKey, newSaltBytes);
                vaultSessionKey = newKey;
                vaultSessionSalt = newSaltBytes;
                vaultResetAutoLockTimer();
                return true;
            };

            const p = vaultWriteQueue.then(runRekey, runRekey);
            vaultWriteQueue = p.catch(() => false);
            const ok = await p;
            if (ok) {
                resetChangePwdForm();
                changePwdPanel.style.display = 'none';
                triggerHaptic('celebration');
                vaultSetStatus('تم تغيير باسورد الخزنة', false);
            }
        } catch {
            changePwdErrEl.textContent = 'تعذر تغيير باسورد الخزنة.';
            changePwdErrEl.style.display = 'block';
            triggerHaptic('error');
        } finally {
            changePwdSaveBtn.disabled = false;
        }
    });

    changePwdPanel.appendChild(changePwdTitle);
    changePwdPanel.appendChild(changePwdForm);

    const closeAllVaultPanels = () => {
        resetExportForm();
        exportPanel.style.display = 'none';
        vaultPendingImportEnvelope = null;
        resetImportForm();
        importPanel.style.display = 'none';
        resetChangePwdForm();
        changePwdPanel.style.display = 'none';
    };

    const exportBtn = vaultMakeButton(
        'تصدير',
        'flex:1; min-width:85px; width:auto; margin:0; padding:10px 12px; border-radius:10px; border:none; background:var(--xmas-green); color:#f4efe2; font-size:13px; font-weight:700; cursor:pointer;',
        () => {
            vaultResetAutoLockTimer();
            const isOpen = exportPanel.style.display !== 'none';
            closeAllVaultPanels();
            if (!isOpen) {
                exportPanel.style.display = 'block';
                exportPwdInput.focus();
            }
        }
    );

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.style.display = 'none';
    fileInput.addEventListener('cancel', () => vaultSetImportPickerActive(false));
    fileInput.addEventListener('change', async () => {
        vaultSetImportPickerActive(false);
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        if (file) {
            await vaultHandleImportFile(file, () => {
                vaultSetStatus('', false);
                resetExportForm();
                exportPanel.style.display = 'none';
                resetChangePwdForm();
                changePwdPanel.style.display = 'none';
                resetImportForm();
                importPanel.style.display = 'block';
                importPwdInput.focus();
            });
        }
    });

    const importBtn = vaultMakeButton(
        'استيراد',
        'flex:1; min-width:85px; width:auto; margin:0; padding:10px 12px; border-radius:10px; border:1px solid var(--border-input); background:var(--btn-secondary-bg); color:var(--btn-secondary-text); font-size:13px; font-weight:700; cursor:pointer;',
        () => {
            vaultResetAutoLockTimer();
            closeAllVaultPanels();
            vaultSetImportPickerActive(true);
            fileInput.click();
        }
    );

    const changePwdBtn = vaultMakeButton(
        'تغيير باسورد الخزنة',
        'flex:1 1 160px; width:auto; margin:0; padding:10px 12px; border-radius:10px; border:1px solid rgba(198,166,107,0.45); background:rgba(198,166,107,0.12); color:var(--xmas-gold-text); font-size:12.5px; font-weight:700; cursor:pointer;',
        () => {
            vaultResetAutoLockTimer();
            const isOpen = changePwdPanel.style.display !== 'none';
            closeAllVaultPanels();
            if (!isOpen) {
                changePwdPanel.style.display = 'block';
                currentPwdInput.focus();
            }
        }
    );

    const lockBtn = vaultMakeButton(
        'قفل',
        'width:auto; margin:0; padding:10px 14px; border-radius:10px; border:1px solid rgba(229,149,121,0.5); background:rgba(229,149,121,0.12); color:var(--xmas-danger); font-size:13px; font-weight:700; cursor:pointer;',
        () => {
            triggerHaptic('tap');
            lockVault(true);
        }
    );

    toolbar.appendChild(exportBtn);
    toolbar.appendChild(importBtn);
    toolbar.appendChild(changePwdBtn);
    toolbar.appendChild(lockBtn);
    toolbar.appendChild(fileInput);

    const statusEl = document.createElement('div');
    statusEl.id = 'vault-status-msg';
    statusEl.style.cssText = 'display:none; font-size:12.5px; font-weight:700; margin-bottom:10px; text-align:center;';

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.id = 'vault-search-input';
    searchInput.value = vaultSearchQuery;
    searchInput.placeholder = 'ابحث بالاسم أو اسم المستخدم...';
    searchInput.style.cssText = 'width:100%; margin-bottom:8px; padding:10px 12px; border-radius:10px; border:1px solid var(--border-input); background:var(--surface-input); color:var(--text-main); box-sizing:border-box;';
    searchInput.addEventListener('input', () => {
        vaultResetAutoLockTimer();
        vaultSearchQuery = searchInput.value || '';
        renderVaultEntriesList();
    });

    const countEl = document.createElement('div');
    countEl.id = 'vault-count-label';
    countEl.style.cssText = 'font-size:12px; color:var(--text-soft); margin-bottom:10px; text-align:right;';

    const listEl = document.createElement('div');
    listEl.id = 'vault-entries-list';

    container.appendChild(toolbar);
    container.appendChild(exportPanel);
    container.appendChild(importPanel);
    container.appendChild(changePwdPanel);
    container.appendChild(statusEl);
    container.appendChild(searchInput);
    container.appendChild(countEl);
    container.appendChild(listEl);

    renderVaultEntriesList();
}

// --- دوال التنقل في لوحة القائد الأعلى (Super Hub) وإرسال الظروف ---
window.showSuperHub = function() {
    saveCurrentScrollView();
    clearAllPressedStates(true);
    const hub = document.getElementById('super-hub');
    if (hub) hub.style.display = 'flex';
    document.querySelectorAll('#super-admin-section .tab-content').forEach(el => {
        el.style.display = 'none';
    });
    restoreScrollFor('super-hub', window);
};

window.openSuperSubView = function(tabId) {
    saveCurrentScrollView();
    triggerHaptic('open');
    clearAllPressedStates(true);
    if (tabId === 'super-tab-vault') {
        if (currentUserRole !== 'super') {
            showSuperHub();
            return;
        }
        ensureVaultUiMounted();
    }
    const hub = document.getElementById('super-hub');
    if (hub) hub.style.display = 'none';
    document.querySelectorAll('#super-admin-section .tab-content').forEach(el => {
        el.style.display = 'none';
    });
    const target = document.getElementById(tabId);
    if (target) {
        target.style.display = 'block';
        restoreScrollFor(tabId, window);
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
        } else if (tabId === 'super-tab-settings') {
            loadSiteConfigForAdmin();
        } else if (tabId === 'super-tab-vault') {
            renderVaultView();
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
            btn.style.color = '#f4efe2';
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
                    opt.innerText = `فرقة: ${t.name}`;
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
                    opt.innerText = `${s.name} (${s.price || 0} REY)`;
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
        const thirtyDaysAgo = getThirtyDaysAgoDate();
        const snap = await getDocs(query(collection(db, "Envelopes"), where("timestamp", ">=", thirtyDaysAgo), orderBy("timestamp", "desc"), limit(100)));
        let envs = [];
        snap.forEach(d => {
            envs.push({ id: d.id, ...d.data() });
        });
        envs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        if (envs.length === 0) {
            container.innerHTML = emptyStateHtml("مفيش ظروف مرسلة مؤخراً", "envelope");
            return;
        }
        container.innerHTML = envs.slice(0, 20).map(env => {
            const targetLabel = env.target === 'team' ? `فرقة: ${escapeHtml(env.teamName || '')} ${shineIcon('castle')}` : `طفل: ${escapeHtml(env.childName || '')} ${shineIcon('user')}`;
            const rewardLabel = env.type === 'item' ? `${shineIcon('gift')} ${escapeHtml(env.itemName)}` : `${env.amount > 0 ? '+' : ''}${env.amount} ${env.type === 'xp' ? `LUMIO ${shineIcon('star')}` : `REY ${shineIcon('spark')}`}`;
            const senderLabel = env.senderRole === 'super'
                ? `القائد الأعلى ${shineIcon('shield')}`
                : (env.senderName ? `القائد (${escapeHtml(env.senderName)}) ${shineIcon('shield')}` : `القائد ${shineIcon('shield')}`);
            const statusLabel = env.target === 'team' 
                ? `فتحها: ${(env.openedBy || []).length} أبطال` 
                : (env.read ? `${shineIcon('check')} تم الفتح والاستلام` : `${shineIcon('clock')} مستني فتح الطفل`);
            return `
                <div class="mini-task" style="flex-direction: column; align-items: flex-start; margin-bottom: 8px; padding: 10px; border-radius: 10px; background: var(--surface-subtle); border: 1px solid var(--border-subtle);">
                    <div style="display:flex; justify-content:space-between; width:100%; font-size:13px; font-weight:bold;">
                        <span>${targetLabel}</span>
                        <span style="color:${Number(env.amount) < 0 ? '#e59579' : 'var(--xmas-gold-text)'};">${rewardLabel}</span>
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
        container.innerHTML = emptyStateHtml("تعذر تحميل سجل الظروف", "refresh");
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
        senderName: getSuperDisplayName() || 'القائد الأعلى',
        message: message || "مفاجأة خاصة وهدية من القائد الأعلى!",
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

    if (!(await shineConfirm(`تأكيد إرسال ظرف الكريسماس الاحتفالي ${targetType === 'team' ? `لفرقة ${teamName} بالكامل` : `للبطل ${childName}`}؟`))) return;

    setButtonLoading(btn, true, "جاري الإرسال...");
    try {
        await addDoc(collection(db, "Envelopes"), envData);
        await logToArchive("إرسال ظرف", `تم إرسال ظرف (${envData.type === 'item' ? envData.itemName : envData.amount + ' ' + envData.type}) من القائد الأعلى إلى ${targetType === 'team' ? `فرقة ${envData.teamName}` : envData.childName}`, envData.teamName || "All");
        
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        triggerConfetti();
        alert("تم إرسال الظرف الاحتفالي بنجاح! سيظهر للطفل عند فتح التطبيق فوراً.");
        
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
    populateLeaderTeamSelect('leader-push-team-select', 'leader-push-team-wrapper', target);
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
            btn.style.background = cat === 'deduction' ? 'var(--xmas-red)' : (cat === 'general' ? '#d3c195' : 'var(--xmas-green)');
            btn.style.color = '#f4efe2';
            btn.classList.add('active');
        }
    }
};

async function loadPushComposerFormData(scope) {
    if (scope === 'leader') {
        populateLeaderTeamSelect('leader-push-team-select', 'leader-push-team-wrapper', document.getElementById('leader-push-target')?.value || 'child');
    }
    const childSelect = document.getElementById(`${scope}-push-child-select`);
    const teamSelect = scope === 'super' ? document.getElementById('super-push-team-select') : null;
    if (childSelect) {
        childSelect.innerHTML = '<option value="">اختر الطفل...</option>';
        try {
            const docs = (scope === 'leader' && !isLeaderAllTeams())
                ? await getDocsForTeams(currentLeaderTeams, (t) => query(collection(db, "Children"), where("team", "==", t)))
                : (await getDocs(collection(db, "Children"))).docs;
            docs.forEach(d => {
                const c = d.data();
                if (scope === 'leader' && !leaderMatchesTeam(c.team)) return;
                const opt = document.createElement('option');
                opt.value = d.id;
                opt.dataset.childName = c.name || '';
                opt.dataset.childTeam = c.team || '';
                const devBadge = c.fcmToken ? 'مفعل' : 'غير مفعل';
                opt.innerText = `${c.name || 'بدون اسم'} (${c.team || 'بدون فريق'} • ${devBadge})`;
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
                    opt.innerText = `فرقة: ${t.name}`;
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
        feedbackEl.innerHTML = msg;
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
        teamName = opt?.dataset.childTeam || (scope === 'leader' ? (currentLeaderTeams[0] || '') : '');
        if (!childId) {
            triggerHaptic('error');
            return alert("اختر الطفل المراد إرسال الإشعار له!");
        }
    } else if (targetType === 'team') {
        if (scope === 'leader') {
            if (isLeaderAllTeams()) {
                return alert("لإرسال إشعار عام لكل الفرق، اختر الإرسال لطفل محدد أو من لوحة القائد الأعلى.");
            }
            const pickedTeam = document.getElementById('leader-push-team-select')?.value || '';
            teamName = currentLeaderTeams.length > 1 ? pickedTeam : (currentLeaderTeams[0] || '');
            if (!teamName || teamName === 'All') {
                return alert("اختر الفرقة المستهدفة!");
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
        return alert("رابط خادم الإشعارات غير مضبوط في الإعدادات.");
    }

    const targetSummary = targetType === 'all' ? 'جميع الأبطال' : (targetType === 'team' ? `فرقة ${teamName}` : `البطل ${childName}`);
    if (!(await shineConfirm(`تأكيد إرسال إشعار Push فوري إلى ${targetSummary}؟`))) return;

    setButtonLoading(btn, true, "جاري الإرسال...");
    try {
        const res = await shineApiRequest('/api/push/send', {
            method: 'POST',
            body: { targetType, teamName, childId, category, title, body }
        });
        const json = res.data || {};

        if (!res.ok && res.status === 401) {
            triggerHaptic('error');
            return alert(json.error || "انتهت صلاحية الجلسة، أعد تسجيل الدخول.");
        }

        if (json.configured === false) {
            showFb(`${shineIcon('warning')} ${escapeHtml(json.reason || 'أضف مفتاح FIREBASE_SERVICE_ACCOUNT_JSON في السيرفر لتفعيل إشعارات النظام.')}`);
            triggerHaptic('warning');
            return;
        }

        if (json.noDeviceToken) {
            showFb(`${shineIcon('info')} ${escapeHtml(json.reason)}`);
            triggerHaptic('tap');
            return;
        }

        if (!res.ok || !json.ok) {
            triggerHaptic('error');
            return alert(json.error || "تعذر إرسال الإشعار عبر FCM.");
        }

        if (currentUserRole === 'super') {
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
        }
        await logToArchive("إشعار Push", `إرسال إشعار (${title}) إلى ${targetSummary}`, teamName || "All").catch(() => {});

        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        showFb(`${shineIcon('check')} تم إرسال إشعار النظام الفوري بنجاح إلى ${escapeHtml(targetSummary)}!`, true);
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
const pendingAccountRequestsById = new Map();

function normalizeUsernameClient(raw) {
    return String(raw ?? '').trim().toLowerCase();
}

function isValidUsernameClient(u) {
    return typeof u === 'string' && /^[a-z0-9._-]{3,40}$/.test(u);
}

function getAccountReqPendingStorageKey(username) {
    return `shine_acct_req_pending_v1_${normalizeUsernameClient(username)}`;
}

async function hasExistingPendingAccountRequest(username) {
    const clean = normalizeUsernameClient(username);
    if (!clean) return false;
    try {
        const snap = await getDocs(query(
            collection(db, "AccountRequests"),
            where("username", "==", clean),
            where("status", "==", "pending"),
            limit(1)
        ));
        if (!snap.empty) return true;
        try { localStorage.removeItem(getAccountReqPendingStorageKey(clean)); } catch {}
        return false;
    } catch {
        // Non-super users cannot read AccountRequests per firestore.rules;
        // check the local marker and clear it if a resolution notification arrived.
        let pendingTs = 0;
        try {
            pendingTs = Number(localStorage.getItem(getAccountReqPendingStorageKey(clean)) || 0);
        } catch {
            return false;
        }
        if (!pendingTs) return false;
        try {
            if (currentUserRole === 'child' && currentChildId) {
                const nSnap = await getDocs(query(collection(db, "Notifications"), where("childId", "==", currentChildId), limit(25)));
                let resolved = false;
                nSnap.forEach(d => {
                    const nd = d.data() || {};
                    if (toMillis(nd.timestamp) >= pendingTs && String(nd.message || '').includes('طلب تغيير بيانات الدخول')) {
                        resolved = true;
                    }
                });
                if (resolved) {
                    localStorage.removeItem(getAccountReqPendingStorageKey(clean));
                    return false;
                }
            } else if (currentUserRole === 'leader') {
                const teamsToCheck = isLeaderAllTeams() ? ['All'] : currentLeaderTeams;
                const docs = isLeaderAllTeams()
                    ? (await getDocs(query(collection(db, "LeaderNotifications"), limit(25)))).docs
                    : await getDocsForTeams(teamsToCheck, (t) => query(collection(db, "LeaderNotifications"), where("teamName", "==", t), limit(25)));
                const resolved = docs.some(d => {
                    const nd = d.data() || {};
                    const msg = String(nd.message || '');
                    const matchesUser = nd.targetUsername ? normalizeUsernameClient(nd.targetUsername) === clean : msg.includes(clean);
                    return toMillis(nd.timestamp) >= pendingTs && msg.includes('طلب تغيير بيانات الدخول') && matchesUser;
                });
                if (resolved) {
                    localStorage.removeItem(getAccountReqPendingStorageKey(clean));
                    return false;
                }
            }
        } catch {}
        return true;
    }
}

window.openAccountChangeRequestModal = function() {
    if (currentUserRole !== 'child' && currentUserRole !== 'leader') return;
    const modal = document.getElementById('account-change-request-modal');
    if (!modal) return;
    const curUserEl = document.getElementById('acr-current-username');
    const newUserEl = document.getElementById('acr-new-username');
    const newPwdEl = document.getElementById('acr-new-password');
    const reasonEl = document.getElementById('acr-reason');
    const statusEl = document.getElementById('acr-status');
    const cleanUser = normalizeUsernameClient(currentUserUsername);
    if (curUserEl) curUserEl.textContent = cleanUser ? `@${cleanUser}` : '-';
    if (newUserEl) newUserEl.value = '';
    if (newPwdEl) newPwdEl.value = '';
    if (reasonEl) reasonEl.value = '';
    if (statusEl) {
        statusEl.textContent = '';
        statusEl.style.display = 'none';
    }
    triggerHaptic('open');
    showShineModal(modal);
};

window.closeAccountChangeRequestModal = function() {
    const modal = document.getElementById('account-change-request-modal');
    if (modal) closeShineModal(modal);
};

(function bindAccountChangeRequestModalEvents() {
    const modal = document.getElementById('account-change-request-modal');
    const closeBtn = document.getElementById('acr-close-btn');
    const submitBtn = document.getElementById('acr-submit-btn');
    if (closeBtn) closeBtn.addEventListener('click', () => window.closeAccountChangeRequestModal());
    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) window.closeAccountChangeRequestModal();
        });
    }
    if (submitBtn) {
        submitBtn.addEventListener('click', async () => {
            if (submitBtn.disabled) return;
            if (currentUserRole !== 'child' && currentUserRole !== 'leader') return;
            const statusEl = document.getElementById('acr-status');
            const setStatus = (msg, isError = false) => {
                if (!statusEl) return;
                statusEl.textContent = msg;
                statusEl.style.color = isError ? 'var(--xmas-danger)' : 'var(--xmas-gold-text)';
                statusEl.style.display = msg ? 'block' : 'none';
            };
            const username = normalizeUsernameClient(currentUserUsername);
            if (!username) {
                triggerHaptic('error');
                return setStatus('تعذر تحديد اسم المستخدم الحالي.', true);
            }
            const newUsername = normalizeUsernameClient(document.getElementById('acr-new-username')?.value || '');
            const newPassword = String(document.getElementById('acr-new-password')?.value || '');
            const reason = String(document.getElementById('acr-reason')?.value || '').trim().slice(0, 200);

            if (!newUsername && !newPassword) {
                triggerHaptic('error');
                return setStatus('اكتب اسم مستخدم جديد أو كلمة مرور جديدة على الأقل.', true);
            }
            if (newUsername) {
                if (!isValidUsernameClient(newUsername)) {
                    triggerHaptic('error');
                    return setStatus('اسم المستخدم الجديد يجب أن يكون 3–40 حرف إنجليزي صغير أو رقم أو . _ -', true);
                }
                if (newUsername === username) {
                    triggerHaptic('warning');
                    return setStatus('اسم المستخدم الجديد هو نفس الحالي.', true);
                }
            }
            if (newPassword) {
                if (newPassword.length < 6 || newPassword.length > 128) {
                    triggerHaptic('error');
                    return setStatus('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.', true);
                }
                if (/\s/.test(newPassword)) {
                    triggerHaptic('error');
                    return setStatus('كلمة المرور الجديدة يجب ألا تحتوي على مسافات.', true);
                }
                if (newPassword.toLowerCase() === (newUsername || username).toLowerCase()) {
                    triggerHaptic('error');
                    return setStatus('لا يمكن استخدام اسم المستخدم ككلمة مرور.', true);
                }
            }

            setButtonLoading(submitBtn, true, 'جاري إرسال الطلب...');
            setStatus('');
            try {
                const alreadyPending = await hasExistingPendingAccountRequest(username);
                if (alreadyPending) {
                    triggerHaptic('warning');
                    return setStatus('عندك طلب معلّق بالفعل بانتظار مراجعة القائد الأعلى.', true);
                }
                const role = currentUserRole === 'leader' ? 'leader' : 'child';
                const childId = role === 'child' ? String(currentChildId || '') : '';
                const name = role === 'child'
                    ? String(currentChildName || username)
                    : String(currentLeaderName || username);
                const team = role === 'child'
                    ? String(currentChildTeam || 'بدون فريق')
                    : (isLeaderAllTeams() ? 'All' : (currentLeaderTeams.join('، ') || currentLeaderTeam || ''));

                await addDoc(collection(db, "AccountRequests"), {
                    username,
                    role,
                    childId,
                    name,
                    team,
                    newUsername,
                    newPassword,
                    reason,
                    status: 'pending',
                    timestamp: new Date()
                });
                try {
                    localStorage.setItem(getAccountReqPendingStorageKey(username), String(Date.now()));
                } catch {}
                const newUserEl = document.getElementById('acr-new-username');
                const newPwdEl = document.getElementById('acr-new-password');
                const reasonEl = document.getElementById('acr-reason');
                if (newUserEl) newUserEl.value = '';
                if (newPwdEl) newPwdEl.value = '';
                if (reasonEl) reasonEl.value = '';
                triggerHaptic('celebration');
                ShineAudio.playTaskSuccess(true);
                setStatus('تم إرسال طلبك بنجاح! هيوصل لك إشعار بعد مراجعة القائد الأعلى.');
                alert('تم إرسال طلب تغيير بيانات الدخول للقائد الأعلى بنجاح!');
                window.closeAccountChangeRequestModal();
            } catch (e) {
                triggerHaptic('error');
                setStatus('تعذر إرسال الطلب: ' + (e?.message || 'حاول مرة أخرى'), true);
            } finally {
                setButtonLoading(submitBtn, false);
            }
        });
    }
})();

async function updateSuperSecurityRequestsBadge() {
    try {
        const [devRes, acctRes] = await Promise.allSettled([
            getCountFromServer(query(collection(db, "DeviceRequests"), where("status", "==", "pending"))),
            getCountFromServer(query(collection(db, "AccountRequests"), where("status", "==", "pending")))
        ]);
        const devCount = devRes.status === 'fulfilled' ? devRes.value.data().count : 0;
        const acctCount = acctRes.status === 'fulfilled' ? acctRes.value.data().count : 0;
        const total = devCount + acctCount;
        const badge = document.getElementById('super-security-requests-badge');
        if (badge) {
            badge.innerText = total;
            badge.style.display = total > 0 ? 'inline-block' : 'none';
        }
        const devPill = document.getElementById('sec-dev-count-pill');
        if (devPill) devPill.innerText = devCount > 0 ? `(${devCount})` : '';
        const acctPill = document.getElementById('sec-acct-count-pill');
        if (acctPill) acctPill.innerText = acctCount > 0 ? `(${acctCount})` : '';
    } catch {}
}

window.switchSecurityRequestsTab = function(tab, btn) {
    triggerHaptic('tap');
    activeSecurityReqTab = (tab === 'audit' || tab === 'accounts') ? tab : 'devices';
    const devBtn = document.getElementById('sec-tab-devices-btn');
    const acctBtn = document.getElementById('sec-tab-accounts-btn');
    const auditBtn = document.getElementById('sec-tab-audit-btn');
    const devWrap = document.getElementById('super-device-requests-wrap');
    const acctWrap = document.getElementById('super-account-requests-wrap');
    const auditWrap = document.getElementById('super-audit-logs-wrap');
    [devBtn, acctBtn, auditBtn].forEach(b => {
        if (b) {
            b.style.background = 'var(--btn-secondary-bg)';
            b.style.color = 'var(--btn-secondary-text)';
            b.classList.remove('active');
        }
    });
    const activeBtn = btn || (activeSecurityReqTab === 'accounts' ? acctBtn : (activeSecurityReqTab === 'audit' ? auditBtn : devBtn));
    if (activeBtn) {
        activeBtn.style.background = 'var(--xmas-red)';
        activeBtn.style.color = '#f4efe2';
        activeBtn.classList.add('active');
    }
    if (devWrap) devWrap.style.display = activeSecurityReqTab === 'devices' ? 'block' : 'none';
    if (acctWrap) acctWrap.style.display = activeSecurityReqTab === 'accounts' ? 'block' : 'none';
    if (auditWrap) auditWrap.style.display = activeSecurityReqTab === 'audit' ? 'block' : 'none';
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
                listEl.innerHTML = emptyStateHtml("مفيش طلبات تغيير جهاز معلقة دلوقتي", "lock");
                return;
            }
            listEl.innerHTML = reqs.map(r => `
                <div class="security-req-card">
                    <div class="req-header">
                        <strong style="color:var(--xmas-gold-text); font-size:14px;">${shineIcon('phone')} ${escapeHtml(r.childName || 'بطل')} (${escapeHtml(r.team || 'بدون فريق')})</strong>
                        <small style="color:var(--text-soft);">${getRelativeTimeStr(r.timestamp)}</small>
                    </div>
                    <div class="security-req-meta">
                        <div>الجهاز القديم: <strong>${escapeHtml(r.oldDeviceLabel || '-')}</strong></div>
                        <div>الجهاز الجديد المطلوب: <strong style="color:var(--xmas-sky);">${escapeHtml(r.newDeviceLabel || '-')}</strong></div>
                        <div>السبب: <em>${escapeHtml(r.reason || 'بدون سبب')}</em></div>
                    </div>
                    <div class="action-btns">
                        <button class="approve-btn" onclick="approveDeviceRequest('${escapeJsStr(r.id)}', '${escapeJsStr(r.childId)}', '${escapeJsStr(r.childName || '')}', this)">فك القفل وقبول ${shineIcon('unlock')} ${shineIcon('check')}</button>
                        <button class="reject-btn" onclick="rejectDeviceRequest('${escapeJsStr(r.id)}', this)">رفض ${shineIcon('close')}</button>
                    </div>
                </div>
            `).join('');
        } catch {
            listEl.innerHTML = emptyStateHtml("تعذر تحميل طلبات الأجهزة", "refresh");
        }
    } else if (tab === 'accounts') {
        const listEl = document.getElementById('super-account-requests-list');
        if (!listEl) return;
        listEl.innerHTML = SPINNER_HTML;
        try {
            const snap = await getDocs(query(collection(db, "AccountRequests"), where("status", "==", "pending")));
            pendingAccountRequestsById.clear();
            let reqs = [];
            snap.forEach(d => {
                const item = { id: d.id, ...d.data() };
                pendingAccountRequestsById.set(d.id, item);
                reqs.push(item);
            });
            reqs.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
            if (reqs.length === 0) {
                listEl.innerHTML = emptyStateHtml("مفيش طلبات تغيير بيانات دخول معلقة دلوقتي", "key");
                return;
            }
            listEl.innerHTML = reqs.map(r => {
                const roleLabel = r.role === 'leader' ? 'قائد' : 'بطل';
                const parts = [];
                if (r.newUsername) parts.push(`تغيير اسم المستخدم إلى <strong dir="ltr" style="color:var(--xmas-sky);">@${escapeHtml(r.newUsername)}</strong>`);
                if (r.newPassword) parts.push(`تغيير كلمة المرور <strong style="color:var(--xmas-gold-text);">(كلمة مرور جديدة)</strong>`);
                const askedForHtml = parts.length ? parts.join(' • ') : 'بدون تغيير محدد';
                return `
                    <div class="security-req-card">
                        <div class="req-header">
                            <strong style="color:var(--xmas-gold-text); font-size:14px;">${shineIcon('key')} ${escapeHtml(r.name || r.username || 'مستخدم')} (${roleLabel}${r.team ? ` • ${escapeHtml(r.team)}` : ''})</strong>
                            <small style="color:var(--text-soft);">${getRelativeTimeStr(r.timestamp)}</small>
                        </div>
                        <div class="security-req-meta">
                            <div>اسم المستخدم الحالي: <strong dir="ltr">@${escapeHtml(r.username || '-')}</strong></div>
                            <div>المطلوب: ${askedForHtml}</div>
                            <div>السبب: <em>${escapeHtml(r.reason || 'بدون سبب')}</em></div>
                        </div>
                        <div class="action-btns">
                            <button class="approve-btn" onclick="approveAccountRequest('${escapeJsStr(r.id)}', this)">موافقة وتطبيق ${shineIcon('check')}</button>
                            <button class="reject-btn" onclick="rejectAccountRequest('${escapeJsStr(r.id)}', this)">رفض ${shineIcon('close')}</button>
                        </div>
                    </div>
                `;
            }).join('');
        } catch {
            listEl.innerHTML = emptyStateHtml("تعذر تحميل طلبات الحسابات", "refresh");
        }
    } else {
        const listEl = document.getElementById('super-audit-logs-list');
        if (!listEl) return;
        listEl.innerHTML = SPINNER_HTML;
        try {
            const res = await shineApiRequest('/api/admin/audit-logs', { method: 'GET' });
            const logs = Array.isArray(res.data?.logs) ? res.data.logs : [];
            if (!res.ok || logs.length === 0) {
                listEl.innerHTML = emptyStateHtml("لا توجد سجلات تدقيق أمني بعد", "shield");
                return;
            }
            listEl.innerHTML = logs.map(l => {
                const detailsEntries = Object.entries(l)
                    .filter(([k]) => !['id', 'event', 'timestamp'].includes(k))
                    .map(([k, v]) => `${escapeHtml(k)}: ${escapeHtml(typeof v === 'object' ? JSON.stringify(v) : String(v))}`)
                    .join(' • ');
                return `
                    <div class="security-req-card">
                        <div class="req-header">
                            <strong style="color:var(--xmas-sky); font-size:13.5px;">${shineIcon('shield')} ${escapeHtml(l.event || 'event')}</strong>
                            <small style="color:var(--text-soft);">${getRelativeTimeStr(l.timestamp)}</small>
                        </div>
                        ${detailsEntries ? `<div class="security-req-meta" dir="ltr" style="text-align:left; font-size:11.5px; word-break:break-word;">${detailsEntries}</div>` : ''}
                    </div>
                `;
            }).join('');
        } catch {
            listEl.innerHTML = emptyStateHtml("تعذر تحميل سجل التدقيق الأمني", "refresh");
        }
    }
}

window.approveDeviceRequest = async (reqId, childId, childName, btn) => {
    if (btn && btn.disabled) return;
    if (!(await shineConfirm(`فك قفل الجهاز القديم للبطل (${childName}) ليتمكن من الدخول من جهازه الجديد؟`))) return;
    setButtonLoading(btn, true, "جاري فك القفل...");
    try {
        const res = await shineApiRequest('/api/admin/device-requests/resolve', {
            method: 'POST',
            requireStepUp: true,
            body: { action: 'approve', requestId: reqId }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر قبول طلب الجهاز.");
        }
        await logToArchive("فك قفل جهاز", `تم قبول طلب تغيير جهاز الطفل ${childName}`, "All").catch(() => {});
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        alert("تم فك ارتباط الجهاز القديم! بمجرد دخول الطفل من جهازه الجديد سيُربط تلقائياً.");
        loadSecurityRequests('devices');
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + (e?.message || e));
    } finally {
        setButtonLoading(btn, false);
    }
};

window.rejectDeviceRequest = async (reqId, btn) => {
    if (btn && btn.disabled) return;
    if (!(await shineConfirm("تأكيد رفض طلب تغيير الجهاز؟"))) return;
    setButtonLoading(btn, true, "جاري الرفض...");
    try {
        const res = await shineApiRequest('/api/admin/device-requests/resolve', {
            method: 'POST',
            requireStepUp: true,
            body: { action: 'reject', requestId: reqId }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر رفض طلب الجهاز.");
        }
        triggerHaptic('warning');
        loadSecurityRequests('devices');
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + (e?.message || e));
    } finally {
        setButtonLoading(btn, false);
    }
};

window.approveAccountRequest = async (reqId, btn) => {
    if (btn && btn.disabled) return;
    const req = pendingAccountRequestsById.get(reqId);
    if (!req) {
        triggerHaptic('error');
        return alert("تعذر العثور على بيانات الطلب، حدّث القائمة وحاول مرة أخرى.");
    }
    const changesSummary = [
        req.newUsername ? `تغيير اسم المستخدم إلى @${req.newUsername}` : '',
        req.newPassword ? 'تغيير كلمة المرور' : ''
    ].filter(Boolean).join(' و');
    if (!(await shineConfirm(`تأكيد الموافقة على طلب (${req.name || req.username}): ${changesSummary}؟\nسيتم تسجيل خروج المستخدم من جميع جلساته الحالية.`))) return;
    setButtonLoading(btn, true, "جاري التطبيق...");
    try {
        const res = await shineApiRequest('/api/admin/account-requests/resolve', {
            method: 'POST',
            requireStepUp: true,
            body: { action: 'approve', requestId: reqId }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر قبول طلب تغيير بيانات الدخول.");
        }
        const finalUsername = res.data.username || req.newUsername || req.username;
        const oldUsername = res.data.oldUsername || req.username;
        const finalRole = res.data.role || req.role || 'child';
        const finalName = res.data.name || req.name || finalUsername;
        if (res.data.changedUsername && oldUsername && finalUsername && oldUsername !== finalUsername) {
            await vaultRenameUsername(oldUsername, finalUsername);
        }
        if (req.newPassword) {
            await vaultRememberPassword(finalUsername, finalRole, finalName, req.newPassword);
        }
        pendingAccountRequestsById.delete(reqId);
        await logToArchive("تغيير بيانات دخول", `تم قبول طلب (${finalName}) @${finalUsername}: ${changesSummary}`, "All").catch(() => {});
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        alert("تم تنفيذ الطلب وإرسال إشعار للمستخدم بنجاح!");
        loadSecurityRequests('accounts');
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + (e?.message || e));
    } finally {
        setButtonLoading(btn, false);
    }
};

window.rejectAccountRequest = async (reqId, btn) => {
    if (btn && btn.disabled) return;
    if (!(await shineConfirm("تأكيد رفض طلب تغيير بيانات الدخول؟"))) return;
    setButtonLoading(btn, true, "جاري الرفض...");
    try {
        const res = await shineApiRequest('/api/admin/account-requests/resolve', {
            method: 'POST',
            requireStepUp: true,
            body: { action: 'reject', requestId: reqId }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر رفض الطلب.");
        }
        pendingAccountRequestsById.delete(reqId);
        triggerHaptic('warning');
        loadSecurityRequests('accounts');
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + (e?.message || e));
    } finally {
        setButtonLoading(btn, false);
    }
};

async function updateSuperPendingBadge() {
    try {
        const snap = await getCountFromServer(query(collection(db, "Submissions"), where("status", "==", "pending")));
        const count = snap.data().count;
        const superHubBadge = document.getElementById('super-pending-hub-badge');
        if (superHubBadge) {
            superHubBadge.innerText = count;
            superHubBadge.style.display = count > 0 ? 'inline-block' : 'none';
        }
    } catch {}
}

function loginSuperAdmin() {
    cleanupStaleDragArtifacts();
    saveSession('super', {});
    ensureVaultUiMounted();
    showSection('super');
    showSuperHub();
    renderIdentityBar();
    loadSuperIdentityData(false).then(() => renderIdentityBar());
    runCleanup();
    updateSuperPendingBadge();
    checkLeaderNotifications();
    updateSuperSecurityRequestsBadge();
    applyLayoutPrefs();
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
            const proofImgHtml = data.proofKey
                ? `<div role="button" tabindex="0" data-proof-key="${escapeHtml(data.proofKey)}" onclick="openProofImageLightbox(this.dataset.proofKey, true)" style="cursor:zoom-in; width:100%; height:150px; min-height:80px; display:flex; align-items:center; justify-content:center; border-radius:10px; margin:10px 0; background:var(--surface-subtle); color:var(--text-muted);">اضغط لعرض الصورة</div>`
                : (data.photoURL
                    ? `<img src="${escapeHtml(data.photoURL)}" alt="إثبات المهمة" loading="lazy" decoding="async" onclick="openProofImageLightbox('${escapeJsStr(data.photoURL)}', false)" style="cursor:zoom-in;">`
                    : '');
            card.innerHTML = `
                <h3>${escapeHtml(data.childName)} - ${escapeHtml(data.taskName)}</h3>
                <p style="font-size:12px; color:var(--text-soft); margin:0 0 5px 0;">وقت الرفع: ${dateStr}</p>
                ${proofImgHtml}
                <div class="action-btns">
                    <button class="approve-btn" onclick="approveTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', ${xpVal}, ${coinsVal}, '${escapeJsStr(data.taskName)}', this)">موافقة ${shineIcon('check')}</button>
                    <button class="reject-btn" onclick="rejectTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.childId)}', '${escapeJsStr(data.taskName)}', this)">رفض ${shineIcon('close')}</button>
                </div>`;
            superPendingList.appendChild(card);
        });
        if (count === 0) superPendingList.innerHTML = emptyStateHtml("عاش! مفيش مهام مستنية المراجعة دلوقتي", "check");
        const superHubBadge = document.getElementById('super-pending-hub-badge');
        if (superHubBadge) {
            superHubBadge.innerText = count;
            superHubBadge.style.display = count > 0 ? 'inline-block' : 'none';
        }
    } catch (e) {
        superPendingList.innerHTML = emptyStateHtml("تعذر تحميل المهام المعلقة حالياً", "refresh");
    }
}

let cachedChildrenForPicker = [];
let cachedTeamsForPicker = [];
let cachedLeadersForPicker = [];
const cachedAdminTeamsById = new Map();
const cachedAdminLeadersById = new Map();
let selectedTeamLeaders = [];
let selectedPrimaryLeaderUid = '';
let selectedLeaderTeams = [];

function renderRemovableChipList(containerId, items, getLabel, onRemove) {
    const wrap = document.getElementById(containerId);
    if (!wrap) return;
    wrap.innerHTML = '';
    if (!items.length) {
        wrap.style.display = 'none';
        return;
    }
    wrap.style.display = 'flex';
    items.forEach((item, idx) => {
        const chip = document.createElement('span');
        chip.style.cssText = 'display:inline-flex; align-items:center; gap:6px; padding:4px 10px; border-radius:999px; background:rgba(198,166,107,0.18); border:1px solid rgba(198,166,107,0.55); color:var(--text-main); font-size:12px; font-weight:700;';
        const txt = document.createElement('span');
        txt.textContent = getLabel(item);
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.setAttribute('aria-label', 'إزالة');
        rm.textContent = '×';
        rm.style.cssText = 'width:auto; min-width:0; margin:0; padding:0 2px; border:none; background:none; color:var(--xmas-gold-text); font-size:15px; line-height:1; font-weight:900; cursor:pointer;';
        rm.onclick = (e) => {
            e.stopPropagation();
            onRemove(idx);
        };
        chip.appendChild(txt);
        chip.appendChild(rm);
        wrap.appendChild(chip);
    });
}

function getTeamLeaderChipKey(l) {
    if (!l) return '';
    const uid = String(l.uid || l.id || '').trim();
    if (uid) return uid;
    const uname = String(l.username || '').trim().toLowerCase();
    if (uname) return `u:${uname}`;
    const name = String(l.name || '').trim();
    return name ? `n:${normalizeText(name)}` : '';
}

function ensureValidPrimaryLeader() {
    if (!selectedTeamLeaders.length) {
        selectedPrimaryLeaderUid = '';
        return null;
    }
    const target = String(selectedPrimaryLeaderUid || '').trim();
    let matched = target
        ? selectedTeamLeaders.find(l => (l.uid && l.uid === target) || getTeamLeaderChipKey(l) === target)
        : null;
    if (!matched) {
        matched = selectedTeamLeaders[0];
        selectedPrimaryLeaderUid = getTeamLeaderChipKey(matched);
    }
    return matched;
}

function renderSelectedTeamLeadersChips() {
    const primary = ensureValidPrimaryLeader();
    const primaryKey = primary ? getTeamLeaderChipKey(primary) : '';
    const input = document.getElementById('new-team-leader');
    if (input) {
        input.value = selectedTeamLeaders.map(l => l.name).filter(Boolean).join('، ');
        input.dataset.leaderUid = primary ? (primary.uid || '') : '';
        input.dataset.leaderUsername = primary ? (primary.username || '') : '';
    }
    const wrap = document.getElementById('new-team-leaders-chips');
    if (!wrap) return;
    wrap.innerHTML = '';
    if (!selectedTeamLeaders.length) {
        wrap.style.display = 'none';
        return;
    }
    wrap.style.display = 'flex';
    selectedTeamLeaders.forEach((l, idx) => {
        const key = getTeamLeaderChipKey(l);
        const isPrimary = Boolean(primaryKey && key === primaryKey);
        const chip = document.createElement('span');
        chip.style.cssText = isPrimary
            ? 'display:inline-flex; align-items:center; gap:6px; padding:4px 8px 4px 10px; border-radius:999px; background:rgba(198,166,107,0.28); border:1.5px solid var(--xmas-gold-text); color:var(--text-main); font-size:12px; font-weight:700;'
            : 'display:inline-flex; align-items:center; gap:6px; padding:4px 8px 4px 10px; border-radius:999px; background:rgba(198,166,107,0.14); border:1px solid rgba(198,166,107,0.45); color:var(--text-main); font-size:12px; font-weight:700;';
        const txt = document.createElement('span');
        txt.textContent = l.username ? `${l.name} (@${l.username})` : l.name;
        const primaryBtn = document.createElement('button');
        primaryBtn.type = 'button';
        primaryBtn.textContent = 'الأساسي';
        primaryBtn.title = isPrimary ? 'القائد الأساسي' : 'تعيين كقائد أساسي';
        primaryBtn.setAttribute('aria-pressed', isPrimary ? 'true' : 'false');
        primaryBtn.style.cssText = isPrimary
            ? 'width:auto; min-width:0; margin:0; padding:2px 7px; border-radius:999px; border:1px solid var(--xmas-gold-text); background:var(--xmas-gold-text); color:#10312A; font-size:10px; line-height:1.2; font-weight:800; cursor:pointer;'
            : 'width:auto; min-width:0; margin:0; padding:2px 7px; border-radius:999px; border:1px solid rgba(198,166,107,0.5); background:transparent; color:var(--xmas-gold-text); font-size:10px; line-height:1.2; font-weight:700; cursor:pointer; opacity:0.85;';
        primaryBtn.onclick = (e) => {
            e.stopPropagation();
            selectedPrimaryLeaderUid = key;
            renderSelectedTeamLeadersChips();
        };
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.setAttribute('aria-label', 'إزالة');
        rm.textContent = '×';
        rm.style.cssText = 'width:auto; min-width:0; margin:0; padding:0 2px; border:none; background:none; color:var(--xmas-gold-text); font-size:15px; line-height:1; font-weight:900; cursor:pointer;';
        rm.onclick = (e) => {
            e.stopPropagation();
            selectedTeamLeaders.splice(idx, 1);
            ensureValidPrimaryLeader();
            renderSelectedTeamLeadersChips();
        };
        chip.appendChild(txt);
        chip.appendChild(primaryBtn);
        chip.appendChild(rm);
        wrap.appendChild(chip);
    });
}

function renderSelectedLeaderTeamsChips() {
    const input = document.getElementById('new-leader-team');
    if (input) {
        input.value = selectedLeaderTeams.join('، ');
    }
    renderRemovableChipList(
        'new-leader-teams-chips',
        selectedLeaderTeams,
        (t) => t,
        (idx) => {
            selectedLeaderTeams.splice(idx, 1);
            renderSelectedLeaderTeamsChips();
        }
    );
}

async function loadSuperChildrenList() {
    superChildrenList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "Children"));
        superChildrenList.innerHTML = querySnapshot.empty ? emptyStateHtml("مفيش أطفال مسجلين لسه", "users") : "";
        cachedChildrenForPicker = [];
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.name) cachedChildrenForPicker.push({ name: data.name, team: data.team || 'بدون فريق' });
            const card = document.createElement('div'); card.className = 'child-manage-card';
            card.style.cursor = "pointer"; card.onclick = () => openChildProfile(docSnap.id, 'super');
            card.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <h4 style="margin:0;">${escapeHtml(data.name)} <small style="color:var(--text-soft);">(${escapeHtml(data.team || 'بدون فريق')})</small></h4>
                    <span style="font-size:12px; color:var(--xmas-danger); font-weight:bold;">عرض الملف ${shineIcon('back')}</span>
                </div>
                <div style="font-size:12px; color:var(--text-muted); margin-top:5px;">LUMIO: ${Number(data.xp)||0} | REY: ${Number(data.coins)||0}</div>
            `;
            superChildrenList.appendChild(card);
        });
    } catch (e) {
        superChildrenList.innerHTML = emptyStateHtml("تعذر تحميل قائمة الأطفال حالياً", "refresh");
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

        superPurchasesList.innerHTML = all.length === 0 ? emptyStateHtml("مفيش مشتريات محتاجة تسليم دلوقتي", "gift") : "";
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
                        <button onclick="toggleDelivery('${escapeJsStr(item.id)}', '${item.type}', ${Boolean(item.delivered)}, this)" style="background:#d3c195; color:#f4efe2; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;">${btnText}</button>
                    </div>
                </div>`;
        });
    } catch (e) {
        superPurchasesList.innerHTML = emptyStateHtml("تعذر تحميل المشتريات حالياً", "refresh");
    }
}

async function loadSuperArchive(loadMore = false) {
    if (!loadMore) {
        superArchiveLastDoc = null;
        superArchiveHasMore = false;
        superArchiveItems = [];
        superArchiveList.innerHTML = SPINNER_HTML;
    }
    const existingBtn = document.getElementById('super-archive-load-more-btn');
    if (loadMore && existingBtn) setButtonLoading(existingBtn, true, 'جاري التحميل...');
    try {
        const snap = await getDocs(query(
            collection(db, "Archives"),
            orderBy("timestamp", "desc"),
            ...(loadMore && superArchiveLastDoc ? [startAfter(superArchiveLastDoc)] : []),
            limit(ARCHIVE_PAGE_SIZE)
        ));
        const existingIds = new Set(superArchiveItems.map(x => x.id));
        snap.forEach(d => {
            if (!existingIds.has(d.id)) superArchiveItems.push({ id: d.id, ...d.data() });
        });
        superArchiveItems.sort((a, b) => toMillis(b.timestamp) - toMillis(a.timestamp));
        superArchiveLastDoc = snap.docs[snap.docs.length - 1] || superArchiveLastDoc;
        superArchiveHasMore = snap.docs.length === ARCHIVE_PAGE_SIZE;

        superArchiveList.innerHTML = superArchiveItems.length === 0 ? emptyStateHtml("الأرشيف فاضي حالياً", "archive") : "";
        superArchiveItems.forEach(a => {
            superArchiveList.innerHTML += `
                <div class="mini-task" style="flex-direction: column; align-items: flex-start;">
                    <strong>${escapeHtml(a.action)} - فريق: ${escapeHtml(a.teamName)}</strong>
                    <small>${escapeHtml(a.details)}</small>
                    <div style="display:flex; justify-content:space-between; width:100%; margin-top:5px;">
                        <small style="color:var(--text-soft);">${getDateStr(a.timestamp)}</small>
                        <button onclick="deleteArchiveItem('${escapeJsStr(a.id)}')" style="background:#e59579; color:#f4efe2; border:none; padding:2px 8px; border-radius:5px; font-size:12px; cursor:pointer;">مسح ${shineIcon('trash')}</button>
                    </div>
                </div>`;
        });
        if (superArchiveHasMore) {
            const moreBtn = document.createElement('button');
            moreBtn.id = 'super-archive-load-more-btn';
            moreBtn.type = 'button';
            moreBtn.textContent = 'حمّل أكتر';
            moreBtn.style.cssText = 'width:100%; margin-top:8px; padding:10px; border-radius:10px; border:1px solid var(--border-subtle); background:var(--btn-secondary-bg); color:var(--btn-secondary-text); font-weight:700; cursor:pointer;';
            moreBtn.addEventListener('click', () => loadSuperArchive(true));
            superArchiveList.appendChild(moreBtn);
        }
    } catch (e) {
        if (!loadMore) superArchiveList.innerHTML = emptyStateHtml("تعذر تحميل الأرشيف حالياً", "refresh");
        else if (existingBtn) setButtonLoading(existingBtn, false);
    }
}

window.deleteArchiveItem = async (id) => {
    if (!(await shineConfirm("مسح السجل ده من الأرشيف؟"))) return;
    try {
        await deleteDoc(doc(db, "Archives", id));
        loadSuperArchive(); loadLeaderArchive();
    } catch (e) { alert("خطأ أثناء المسح: " + e.message); }
};

// --- 8. ملف الطفل (بالتعديل والتعطيل واسترجاع الحساب) ---
let currentViewingChildMode = 'leader';
let currentViewingChildUsername = '';
let currentViewingChildName = '';
let currentViewingChildActive = true;

window.openChildProfile = async (childId, mode = currentViewingChildMode) => {
    currentViewingChildId = childId;
    currentViewingChildMode = mode || 'leader';
    currentViewingChildUsername = '';
    currentViewingChildName = '';
    currentViewingChildActive = true;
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
        currentViewingChildUsername = String(child.username || '').trim();
        currentViewingChildName = String(child.name || '').trim();
        currentViewingChildActive = child.active !== false;

        if (deleteChildBtn) {
            delete deleteChildBtn.dataset.origHtml; deleteChildBtn.innerHTML = currentViewingChildActive ? `تعطيل حساب الطفل ${shineIcon('ban')}` : `إعادة تفعيل حساب الطفل ${shineIcon('check')}`;
            deleteChildBtn.style.background = currentViewingChildActive ? '#e59579' : 'var(--xmas-green)';
            deleteChildBtn.style.display = (currentViewingChildMode === 'super' && currentViewingChildUsername) ? 'block' : 'none';
        }

        let tasksHtml = "";
        try {
            const subDocs = (currentViewingChildMode === 'leader' && !isLeaderAllTeams())
                ? await getDocsForTeams(currentLeaderTeams, (t) => query(collection(db, "Submissions"), where("childId", "==", childId), where("team", "==", t), orderBy("timestamp", "desc"), limit(60)))
                : (await getDocs(query(collection(db, "Submissions"), where("childId", "==", childId), orderBy("timestamp", "desc"), limit(60)))).docs;
            if (!subDocs.length) { tasksHtml = "<p>لا يوجد سجل مهام.</p>"; }
            else {
                let subs = []; subDocs.forEach(d => subs.push(d.data()));
                subs.sort((a,b) => toMillis(b.timestamp) - toMillis(a.timestamp));
                subs.forEach(s => {
                    let status = s.status === 'approved' ? `${shineIcon('check')} مقبولة` : (s.status === 'rejected' ? `${shineIcon('close')} مرفوضة` : `${shineIcon('clock')} معلقة`);
                    tasksHtml += `<div style="font-size:12px; border-bottom:1px solid var(--border-subtle); padding:5px 0;">${escapeHtml(s.taskName)} - ${status} <small style="color:var(--text-soft);">(${getDateStr(s.timestamp)})</small></div>`;
                });
            }
        } catch {
            tasksHtml = "<p>تعذر التحميل حالياً.</p>";
        }

        const isSuperView = currentViewingChildMode === 'super';
        const superSecurityBoxHtml = isSuperView ? `
            <div style="background:rgba(198, 166, 107, 0.12); border:1px solid rgba(198, 166, 107, 0.45); border-radius:10px; padding:10px; margin:8px 0;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
                    <span style="font-size:13px;">${shineIcon('user')} <b>اسم المستخدم:</b> <strong dir="ltr" style="font-family:'Montserrat',system-ui,sans-serif; font-weight:300; color:var(--xmas-sky);">${escapeHtml(currentViewingChildUsername || 'غير مضبوط')}</strong></span>
                    <span style="font-size:12px; font-weight:bold; color:${currentViewingChildActive ? 'var(--xmas-success)' : 'var(--xmas-danger)'};">${currentViewingChildActive ? `حساب مفعّل ${shineIcon('check')}` : `حساب معطّل ${shineIcon('ban')}`}</span>
                </div>
                ${currentViewingChildUsername ? `
                <div style="border-top:1px solid var(--border-subtle); padding-top:8px; margin-bottom:8px;">
                    <div style="font-size:12px; color:var(--xmas-gold-text); font-weight:bold; margin-bottom:5px;">${shineIcon('key')} تغيير كلمة المرور:</div>
                    <div style="display:flex; gap:6px; align-items:center; margin-bottom:6px;">
                        <input type="password" id="quick-recover-child-pwd" autocomplete="new-password" placeholder="كلمة المرور الجديدة (8 أحرف فأكثر)" style="flex:1; margin:0; padding:7px 9px; border-radius:7px; border:1px solid var(--border-input); background:var(--surface-input); color:var(--text-main); font-size:12.5px;">
                        <button type="button" onclick="recoverChildAccount('${escapeJsStr(childId)}', '${escapeJsStr(currentViewingChildUsername)}', this)" style="width:auto; margin:0; background:var(--xmas-green); color:#f4efe2; border:none; padding:7px 11px; border-radius:7px; font-size:12px; font-weight:bold; cursor:pointer;">تغيير ${shineIcon('key')}</button>
                    </div>
                    <label style="display:flex; align-items:center; gap:6px; font-size:11.5px; color:var(--text-muted); cursor:pointer;">
                        <input type="checkbox" id="quick-recover-unlock-cb" style="width:auto; margin:0;">
                        <span>فك ربط الجهاز الحالي مع تغيير كلمة المرور</span>
                    </label>
                </div>
                <div style="border-top:1px solid var(--border-subtle); padding-top:8px; margin-bottom:8px;">
                    <input type="text" id="quick-rename-child-username" placeholder="اسم المستخدم الجديد (إنجليزي)" dir="ltr" style="width:100%; padding:8px; margin-bottom:5px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:8px;">
                    <div style="display:flex; justify-content:flex-end;">
                        <button onclick="renameChildAccount('${escapeJsStr(childId)}', '${escapeJsStr(currentViewingChildUsername)}', this)" style="background:var(--xmas-gold); color:#04120d; border:none; padding:8px 12px; border-radius:8px; font-weight:700; cursor:pointer;">تغيير اسم المستخدم</button>
                    </div>
                </div>` : ''}
                <div style="font-size:12px; color:var(--text-muted); border-top:1px solid var(--border-subtle); padding-top:8px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                        <span>${shineIcon('phone')} <b>أجهزة الحساب:</b></span>
                        <button type="button" onclick="loadAdminChildDevices('${escapeJsStr(childId)}', this)" style="width:auto; margin:0; background:var(--btn-secondary-bg); color:var(--btn-secondary-text); border:1px solid var(--border-subtle); padding:3px 9px; border-radius:6px; font-size:11px; font-weight:bold; cursor:pointer;">${shineIcon('refresh')} تحديث الأجهزة</button>
                    </div>
                    <div id="admin-child-devices-container" class="admin-devices-list"></div>
                </div>
            </div>` : '';

        profileContent.innerHTML = `
            <div style="text-align:right;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                    <h3 style="color:var(--xmas-sky); margin:0;">${escapeHtml(child.name)}</h3>
                    <button onclick="toggleChildEditForm(true)" style="background:#c6a66b; color:#f4efe2; border:none; padding:5px 10px; border-radius:5px; cursor:pointer; font-size:12px;">تعديل البيانات ${shineIcon('edit')}</button>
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
                    <input type="text" id="edit-child-name" value="${escapeHtml(child.name)}" placeholder="الاسم" ${isSuperView ? '' : 'disabled'} style="width:100%; margin-bottom:5px; padding:8px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                    <div style="display:flex; gap:6px; align-items:center; margin-bottom:5px;">
                        <input type="text" id="edit-child-team" value="${escapeHtml(child.team || '')}" placeholder="${isSuperView ? 'اضغط لاختيار الفريق' : 'الفريق'}" ${isSuperView ? `readonly onclick="openSelectionModal('edit-child-team')"` : 'disabled'} style="flex:1; margin:0; padding:8px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box; ${isSuperView ? 'cursor:pointer;' : ''}">
                        ${isSuperView ? `<button type="button" onclick="openSelectionModal('edit-child-team')" style="width:auto; flex:0 0 auto; margin:0; padding:8px 12px; background:var(--xmas-gold); color:#04120d; border:none; border-radius:5px; font-weight:bold; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">${shineIcon('list')} اختر</button>` : ''}
                    </div>
                    <input type="text" id="edit-child-phone" value="${escapeHtml(child.phone || '')}" placeholder="التليفون" style="width:100%; margin-bottom:5px; padding:8px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-address" value="${escapeHtml(child.address || '')}" placeholder="العنوان" style="width:100%; margin-bottom:5px; padding:8px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-dob" value="${escapeHtml(child.dob || '')}" placeholder="تاريخ الميلاد" style="width:100%; margin-bottom:5px; padding:8px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                    <div style="display:flex; gap:5px;">
                        <button onclick="saveChildData('${escapeJsStr(childId)}', this)" style="flex:1; background:#4e8369; color:#f4efe2; border:none; padding:8px; border-radius:5px;">حفظ</button>
                        <button onclick="toggleChildEditForm(false)" style="flex:1; background:#e59579; color:#f4efe2; border:none; padding:8px; border-radius:5px;">إلغاء</button>
                    </div>
                </div>

                <hr style="border:0; border-top:1px solid var(--border-subtle); margin:10px 0;">
                <p style="font-size:14px; margin:2px 0;"><b>LUMIO:</b> ${Number(child.xp)||0} | <b>REY:</b> ${Number(child.coins)||0} | <b>المستوى:</b> ${calculateLevelForChild(child.xp||0, child.team, child.username || childId, child.name).level}</p>

                <hr style="border:0; border-top:1px solid var(--border-subtle); margin:10px 0;">
                <h4 style="margin-bottom:5px;">سجل المهام:</h4>
                <div style="max-height:100px; overflow-y:auto; background:var(--surface-subtle); padding:10px; border-radius:8px; border:1px solid var(--border-subtle);">${tasksHtml}</div>

                <hr style="border:0; border-top:1px solid var(--border-subtle); margin:10px 0;">
                <h4 style="margin-bottom:6px; color:var(--xmas-gold-text);">${shineIcon('gift')} إرسال ظرف أو هدية للطفل:</h4>
                <div style="display:flex; gap:4px; margin-bottom:8px;">
                    <button type="button" class="env-mode-btn active" onclick="switchEnvSendMode('add', this)" style="flex:1; padding:6px; font-size:11px; font-weight:bold; border:none; border-radius:6px; background:var(--xmas-green); color:#f4efe2; cursor:pointer;">${shineIcon('plus')} زيادة نقاط</button>
                    <button type="button" class="env-mode-btn" onclick="switchEnvSendMode('sub', this)" style="flex:1; padding:6px; font-size:11px; font-weight:bold; border:none; border-radius:6px; background:var(--btn-secondary-bg); color:var(--btn-secondary-text); cursor:pointer;">${shineIcon('minus')} خصم نقاط</button>
                    <button type="button" class="env-mode-btn" onclick="switchEnvSendMode('item', this)" style="flex:1; padding:6px; font-size:11px; font-weight:bold; border:none; border-radius:6px; background:var(--btn-secondary-bg); color:var(--btn-secondary-text); cursor:pointer;">${shineIcon('gift')} هدية متجر</button>
                </div>

                <div id="env-send-mode-points" style="display:block;">
                    <select id="env-point-type" style="width:100%; padding:8px; margin-bottom:5px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px;">
                        <option value="xp">LUMIO (XP)</option><option value="coins">REY (Coins)</option>
                    </select>
                    <input type="number" id="env-point-amount" placeholder="العدد (مثال: 10)" style="width:100%; padding:8px; margin-bottom:5px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                </div>
                <div id="env-send-mode-item" style="display:none;">
                    <select id="env-store-item-select" style="width:100%; padding:8px; margin-bottom:5px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px;">
                    </select>
                </div>

                <input type="text" id="env-message" placeholder="رسالة للطفل مع الظرف (السبب)" style="width:100%; padding:8px; margin-bottom:5px; background:var(--surface-input); color:var(--text-main); border:1px solid var(--border-input); border-radius:5px; box-sizing:border-box;">
                <button onclick="sendEnhancedEnvelope('${escapeJsStr(childId)}', this)" style="background:var(--xmas-red); color:#f4efe2; border:none; padding:10px; border-radius:8px; width:100%; font-weight:bold; cursor:pointer;">إرسال الظرف الاحتفالي ${shineIcon('envelope')} ${shineIcon('gift')}</button>
            </div>
        `;
        setTimeout(async () => {
            const sel = document.getElementById('env-store-item-select');
            if (sel) {
                try {
                    const stSnap = await getDocs(collection(db, "StoreItems"));
                    sel.innerHTML = stSnap.empty ? '<option value="">لا توجد هدايا في المتجر</option>' : '';
                    stSnap.forEach(d => {
                        const dat = d.data();
                        sel.innerHTML += `<option value="${escapeHtml(dat.name)}">${escapeHtml(dat.name)} (${Number(dat.price)||0} REY)</option>`;
                    });
                } catch {
                    sel.innerHTML = '<option value="">خطأ في تحميل المتجر</option>';
                }
            }
        }, 100);
        if (isSuperView) {
            const devWrap = document.getElementById('admin-child-devices-container');
            if (devWrap) {
                const initialList = Array.isArray(child.devices) && child.devices.length
                    ? child.devices
                    : (child.deviceId ? [{ id: child.deviceId, label: child.deviceLabel || 'جهاز مسجل', lastLogin: child.lastLogin || child.deviceBoundAt || null, disabled: false }] : []);
                renderAdminChildDevicesList(devWrap, childId, initialList);
            }
        }
        resetModalScroll(childProfileModal);
    } catch(e) { profileContent.innerHTML = emptyStateHtml("حدث خطأ في تحميل بيانات الطفل."); }
};

window.toggleChildEditForm = (show) => {
    document.getElementById('child-info-view').style.display = show ? 'none' : 'block';
    document.getElementById('child-edit-form').style.display = show ? 'block' : 'none';
};

window.recoverChildAccount = async (childId, username, btn) => {
    if (btn && btn.disabled) return;
    const tempPassword = document.getElementById('quick-recover-child-pwd')?.value || '';
    const unlockDevice = Boolean(document.getElementById('quick-recover-unlock-cb')?.checked);
    if (!tempPassword || tempPassword.length < 8) {
        triggerHaptic('error');
        return alert("اكتب كلمة المرور الجديدة (8 أحرف على الأقل).");
    }
    if (!(await shineConfirm(`تأكيد تغيير كلمة المرور للحساب (@${username})؟`))) return;
    setButtonLoading(btn, true, "جاري التغيير...");
    try {
        const res = await shineApiRequest('/api/admin/users/recover', {
            method: 'POST',
            requireStepUp: true,
            body: { username, tempPassword, unlockDevice }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر تغيير كلمة المرور.");
        }
        await vaultRememberPassword(username, 'child', currentViewingChildName || username, tempPassword);
        triggerHaptic('celebration');
        alert("تم تغيير كلمة المرور بنجاح!");
        openChildProfile(childId, currentViewingChildMode);
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + (e?.message || e));
    } finally {
        setButtonLoading(btn, false);
    }
};

window.renameChildAccount = async (childId, username, btn) => {
    const input = document.getElementById('quick-rename-child-username');
    const newUsername = (input?.value || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(newUsername)) { triggerHaptic('error'); return alert("اسم المستخدم لازم حروف إنجليزي صغيرة أو أرقام أو . _ - ومن 3 لـ40 حرف."); }
    if (newUsername === username) return alert("الاسم الجديد هو نفسه الحالي.");
    if (!(await shineConfirm(`تأكيد تغيير اسم المستخدم من @${username} إلى @${newUsername}؟ الطفل هيلزمه يسجل دخول تاني.`))) return;
    setButtonLoading(btn, true, "جاري التغيير...");
    try {
        const res = await shineApiRequest('/api/admin/users/rename', { method: 'POST', requireStepUp: true, body: { oldUsername: username, newUsername } });
        if (!res.ok || !res.data?.ok) { triggerHaptic('error'); return alert(res.data?.error || "تعذر تغيير اسم المستخدم."); }
        await vaultRenameUsername(username, res.data?.username || newUsername);
        triggerHaptic('celebration');
        alert(`تم التغيير. الاسم الجديد: @${res.data.username}\nالطفل لازم يسجل دخول تاني بالاسم الجديد.`);
        if (input) input.value = '';
        await openChildProfile(childId, 'super');
        await loadSuperChildrenList();
    } catch (e) { triggerHaptic('error'); alert("تعذر تغيير اسم المستخدم: " + (e?.message || "حاول مرة أخرى")); }
    finally { setButtonLoading(btn, false); }
};

function renderAdminDevicesList(containerEl, target, devices) {
    if (!containerEl) return;
    const list = Array.isArray(devices) ? devices : [];
    if (list.length === 0) {
        containerEl.innerHTML = `<div style="color:var(--text-soft); font-size:11.5px; padding:4px 0;">لا توجد أجهزة مرتبطة بهذا الحساب بعد</div>`;
        return;
    }
    const isLeader = Boolean(target && target.username && !target.childId);
    containerEl.innerHTML = list.map((d) => {
        const disabled = Boolean(d.disabled);
        const lastTxt = d.lastLogin ? `${getDateStr(d.lastLogin)} (${getRelativeTimeStr(d.lastLogin)})` : 'غير معروف';
        const statusColor = disabled ? '#e59579' : 'var(--xmas-success)';
        const statusLabel = disabled ? 'موقوف' : 'مفعّل';
        const btnBg = disabled ? 'var(--xmas-green)' : 'var(--xmas-red)';
        const btnText = disabled ? 'تفعيل' : 'إيقاف';
        const toggleCall = isLeader
            ? `toggleLeaderDeviceDisabled('${escapeJsStr(target.username)}', '${escapeJsStr(d.id || '')}', ${disabled ? 'false' : 'true'}, this)`
            : `toggleChildDeviceDisabled('${escapeJsStr(target.childId)}', '${escapeJsStr(d.id || '')}', ${disabled ? 'false' : 'true'}, this)`;
        return `
            <div class="admin-device-row${disabled ? ' disabled' : ''}">
                <div class="admin-device-meta">
                    <span class="admin-device-name">${escapeHtml(d.label || 'جهاز مسجل')}</span>
                    <span class="admin-device-sub">آخر دخول: ${escapeHtml(lastTxt)} • <strong style="color:${statusColor};">${statusLabel}</strong></span>
                </div>
                <button type="button" class="admin-device-toggle-btn" style="background:${btnBg};" onclick="${toggleCall}">${btnText}</button>
            </div>
        `;
    }).join('');
}

function renderAdminChildDevicesList(containerEl, childId, devices) {
    renderAdminDevicesList(containerEl, { childId }, devices);
}

let activeAdminLeaderDevicesState = { username: '', name: '' };

function ensureAdminLeaderDevicesModal() {
    let modal = document.getElementById('admin-leader-devices-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'admin-leader-devices-modal';
    modal.style.display = 'none';
    modal.innerHTML = `
        <div class="modal-content" style="max-width:390px; text-align:right; gap:10px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <h3 id="admin-leader-devices-title" style="margin:0; font-size:16px; color:var(--xmas-gold-text);">${shineIcon('phone')} أجهزة القائد</h3>
                <button type="button" id="admin-leader-devices-refresh-btn" style="width:auto; margin:0; background:var(--btn-secondary-bg); color:var(--btn-secondary-text); border:1px solid var(--border-subtle); padding:4px 9px; border-radius:7px; font-size:11px; font-weight:700; cursor:pointer;">${shineIcon('refresh')} تحديث</button>
            </div>
            <div id="admin-leader-devices-sub" style="font-size:11.5px; color:var(--text-soft);"></div>
            <div id="admin-leader-devices-container" class="admin-devices-list" style="max-height:46vh; overflow-y:auto;"></div>
            <div style="display:flex; flex-direction:column; gap:7px; margin-top:4px;">
                <button type="button" id="admin-leader-devices-reset-btn" style="width:100%; margin:0; background:var(--xmas-red); color:#f4efe2; border:none; padding:10px; border-radius:10px; font-size:12.5px; font-weight:800; cursor:pointer;">${shineIcon('unlock')} فك كل الأجهزة</button>
                <button type="button" id="admin-leader-devices-close-btn" style="width:100%; margin:0; background:var(--btn-secondary-bg); color:var(--btn-secondary-text); border:1px solid var(--border-subtle); padding:9px; border-radius:10px; font-size:12.5px; font-weight:700; cursor:pointer;">إغلاق</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeShineModal(modal);
    });
    modal.querySelector('#admin-leader-devices-close-btn')?.addEventListener('click', () => closeShineModal(modal));
    modal.querySelector('#admin-leader-devices-refresh-btn')?.addEventListener('click', (e) => {
        if (activeAdminLeaderDevicesState.username) {
            window.loadAdminLeaderDevices(activeAdminLeaderDevicesState.username, e.currentTarget);
        }
    });
    modal.querySelector('#admin-leader-devices-reset-btn')?.addEventListener('click', (e) => {
        if (activeAdminLeaderDevicesState.username) {
            window.resetAllLeaderDevices(activeAdminLeaderDevicesState.username, activeAdminLeaderDevicesState.name, e.currentTarget);
        }
    });
    return modal;
}

window.openAdminLeaderDevicesModal = async (username, leaderName, btn) => {
    if (!username) return;
    activeAdminLeaderDevicesState = { username, name: leaderName || username };
    const modal = ensureAdminLeaderDevicesModal();
    const titleEl = modal.querySelector('#admin-leader-devices-title');
    const subEl = modal.querySelector('#admin-leader-devices-sub');
    const containerEl = modal.querySelector('#admin-leader-devices-container');
    if (titleEl) titleEl.innerHTML = `${shineIcon('phone')} أجهزة القائد: ${escapeHtml(leaderName || username)}`;
    if (subEl) subEl.textContent = `@${username}`;
    if (containerEl) containerEl.innerHTML = SPINNER_HTML;
    showShineModal(modal);
    await window.loadAdminLeaderDevices(username, btn);
};

window.loadAdminLeaderDevices = async (username, btn) => {
    const modal = ensureAdminLeaderDevicesModal();
    const devWrap = modal.querySelector('#admin-leader-devices-container');
    if (!username || !devWrap) return;
    if (btn) setButtonLoading(btn, true, "...");
    try {
        const res = await shineApiRequest(`/api/admin/devices/list?username=${encodeURIComponent(username)}`, {
            method: 'GET',
            requireStepUp: true
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            devWrap.innerHTML = `<div style="color:#e59579; font-size:12px; padding:6px 0;">${escapeHtml(res.data?.error || 'تعذر تحميل أجهزة القائد.')}</div>`;
            return;
        }
        renderAdminDevicesList(devWrap, { username }, res.data.devices || []);
    } catch (e) {
        triggerHaptic('error');
        devWrap.innerHTML = `<div style="color:#e59579; font-size:12px; padding:6px 0;">خطأ: ${escapeHtml(e?.message || e)}</div>`;
    } finally {
        if (btn) setButtonLoading(btn, false);
    }
};

window.toggleLeaderDeviceDisabled = async (username, deviceId, disabled, btn) => {
    if (!username || !deviceId || (btn && btn.disabled)) return;
    const actionLabel = disabled ? 'إيقاف' : 'تفعيل';
    if (!(await shineConfirm(`هل تريد ${actionLabel} هذا الجهاز على حساب القائد (@${username})؟`))) return;
    if (btn) setButtonLoading(btn, true, "...");
    try {
        const res = await shineApiRequest('/api/admin/devices/toggle', {
            method: 'POST',
            requireStepUp: true,
            body: { username, deviceId, disabled: Boolean(disabled) }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر تحديث حالة الجهاز.");
        }
        triggerHaptic('celebration');
        const devWrap = document.getElementById('admin-leader-devices-container');
        if (devWrap) renderAdminDevicesList(devWrap, { username }, res.data.devices || []);
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + (e?.message || e));
    } finally {
        if (btn) setButtonLoading(btn, false);
    }
};

window.resetAllLeaderDevices = async (username, leaderName, btn) => {
    if (!username || (btn && btn.disabled)) return;
    if (!(await shineConfirm(`هل تريد فك كل الأجهزة المرتبطة بحساب القائد (${leaderName || username}) ليبدأ من جديد؟`))) return;
    if (btn) setButtonLoading(btn, true, "جاري الفك...");
    try {
        const res = await shineApiRequest('/api/admin/devices/toggle', {
            method: 'POST',
            requireStepUp: true,
            body: { username, resetAll: true }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر فك أجهزة القائد.");
        }
        triggerHaptic('celebration');
        const devWrap = document.getElementById('admin-leader-devices-container');
        if (devWrap) renderAdminDevicesList(devWrap, { username }, []);
        alert("تم فك كل الأجهزة بنجاح! يقدر القائد يسجل دخول من جهازه الجديد.");
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + (e?.message || e));
    } finally {
        if (btn) setButtonLoading(btn, false);
    }
};

window.loadAdminChildDevices = async (childId, btn) => {
    const devWrap = document.getElementById('admin-child-devices-container');
    if (!childId || !devWrap) return;
    if (btn) setButtonLoading(btn, true, "جاري التحميل...");
    try {
        const res = await shineApiRequest(`/api/admin/devices/list?childId=${encodeURIComponent(childId)}`, {
            method: 'GET',
            requireStepUp: true
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر تحميل أجهزة الحساب.");
        }
        renderAdminChildDevicesList(devWrap, childId, res.data.devices || []);
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + (e?.message || e));
    } finally {
        if (btn) setButtonLoading(btn, false);
    }
};

window.toggleChildDeviceDisabled = async (childId, deviceId, disabled, btn) => {
    if (!childId || !deviceId || (btn && btn.disabled)) return;
    const actionLabel = disabled ? 'إيقاف' : 'تفعيل';
    if (!(await shineConfirm(`هل تريد ${actionLabel} هذا الجهاز على حساب الطفل؟`))) return;
    if (btn) setButtonLoading(btn, true, "...");
    try {
        const res = await shineApiRequest('/api/admin/devices/toggle', {
            method: 'POST',
            requireStepUp: true,
            body: { childId, deviceId, disabled: Boolean(disabled) }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر تحديث حالة الجهاز.");
        }
        triggerHaptic('celebration');
        const devWrap = document.getElementById('admin-child-devices-container');
        if (devWrap) renderAdminChildDevicesList(devWrap, childId, res.data.devices || []);
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + (e?.message || e));
    } finally {
        if (btn) setButtonLoading(btn, false);
    }
};

window.unlockChildDeviceDirectly = async (childId, childName, btn) => {
    if (btn && btn.disabled) return;
    if (!(await shineConfirm(`هل تريد فك ربط الجهاز المسجل للطفل (${childName}) ليتمكن من الدخول من جهاز جديد؟`))) return;
    setButtonLoading(btn, true, "فك القفل...");
    try {
        const res = await shineApiRequest('/api/admin/device-requests/resolve', {
            method: 'POST',
            requireStepUp: true,
            body: { action: 'unlock-direct', childId }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر فك قفل الجهاز.");
        }
        triggerHaptic('celebration');
        alert("تم فك قفل الجهاز بنجاح! سيتم ربط الجهاز القادم عند أول تسجيل دخول للطفل.");
        openChildProfile(childId, currentViewingChildMode);
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + (e?.message || e));
    } finally {
        setButtonLoading(btn, false);
    }
};

window.saveChildData = async (childId, btn) => {
    if (btn && btn.disabled) return;
    const name = document.getElementById('edit-child-name').value.trim();
    const team = document.getElementById('edit-child-team').value.trim();
    const phone = document.getElementById('edit-child-phone').value.trim();
    const address = document.getElementById('edit-child-address').value.trim();
    const dob = document.getElementById('edit-child-dob').value.trim();

    if (currentViewingChildMode === 'super' && !name) {
        triggerHaptic('error');
        return alert("لازم تكتب اسم الطفل!");
    }
    setButtonLoading(btn, true, "جاري الحفظ...");
    try {
        if (currentViewingChildMode === 'super' && currentViewingChildUsername) {
            const res = await shineApiRequest('/api/admin/users/update', {
                method: 'POST',
                requireStepUp: true,
                body: {
                    username: currentViewingChildUsername,
                    displayName: name,
                    team,
                    phone,
                    address,
                    dob
                }
            });
            if (!res.ok || !res.data?.ok) {
                triggerHaptic('error');
                return alert(res.data?.error || "تعذر حفظ البيانات.");
            }
        } else if (currentViewingChildMode === 'super') {
            await updateDoc(doc(db, "Children", childId), { name, team, phone, address, dob });
        } else {
            await updateDoc(doc(db, "Children", childId), { phone, address, dob });
        }
        cachedChildrenForPicker = [];
        cachedLeaderboardData = null;
        triggerHaptic('coin');
        alert("تم حفظ التعديلات!");
        openChildProfile(childId, currentViewingChildMode);
        if (leaderSection && leaderSection.style.display !== 'none') loadChildrenList();
        if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperChildrenList();
    } catch(e) { triggerHaptic('error'); alert("خطأ: " + (e?.message || e)); }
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
    btn.style.color = mode === 'item' ? '#04120d' : '#f4efe2';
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
    const senderName = isSuper ? (getSuperDisplayName() || 'القائد الأعلى') : (currentLeaderName || 'القائد');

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
                message: message || `هدية خاصة لك من ${senderName}`,
                read: false,
                claimed: false,
                timestamp: new Date()
            });
            await logToArchive("إرسال ظرف", `تم إرسال هدية (${itemName}) بواسطة ${senderName} للطفل ${childData.name || ''}`, childData.team || "All");
            triggerHaptic('celebration');
            ShineAudio.playTaskSuccess(true);
            triggerConfetti();
            alert("تم إرسال هدية المتجر للطفل في الظرف بنجاح! سيفتحها عند الدخول.");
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
                message: message || (finalAmount > 0 ? `مفاجأة احتفالية من ${senderName}` : `ملاحظة خصم من ${senderName}`),
                read: false,
                claimed: false,
                timestamp: new Date()
            });
            await logToArchive("إرسال ظرف", `تم إرسال ظرف (${finalAmount > 0 ? '+' : ''}${finalAmount} ${pointType}) بواسطة ${senderName} للطفل ${childData.name || ''}`, childData.team || "All");
            triggerHaptic(finalAmount > 0 ? 'celebration' : 'warning');
            ShineAudio.playTaskSuccess(true);
            alert("تم إرسال الظرف الاحتفالي للطفل بنجاح! سيطبق عند فتحه للظرف.");
        }
        openChildProfile(childId, currentViewingChildMode);
    } catch(e) { triggerHaptic('error'); alert("خطأ: " + e.message); }
    finally { setButtonLoading(btn, false); }
};
closeChildProfileBtn.addEventListener('click', () => closeShineModal(childProfileModal));

deleteChildBtn.addEventListener('click', async () => {
    if (deleteChildBtn.disabled) return;
    if (!currentViewingChildUsername) {
        return alert("هذا الحساب لا يملك اسم مستخدم مرتبط.");
    }
    const nextActive = !currentViewingChildActive;
    const confirmMsg = nextActive
        ? "هل تريد إعادة تفعيل حساب هذا الطفل؟"
        : "هل تريد تعطيل حساب هذا الطفل؟ لن يتمكن من تسجيل الدخول حتى تتم إعادة تفعيله.";
    if (!(await shineConfirm(confirmMsg))) return;
    setButtonLoading(deleteChildBtn, true, "جاري التحديث...");
    try {
        const res = await shineApiRequest('/api/admin/users/update', {
            method: 'POST',
            requireStepUp: true,
            body: { username: currentViewingChildUsername, active: nextActive }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر تحديث حالة الحساب.");
        }
        cachedChildrenForPicker = [];
        cachedLeaderboardData = null;
        triggerHaptic('warning');
        alert(nextActive ? "تمت إعادة تفعيل حساب الطفل بنجاح." : "تم تعطيل حساب الطفل بنجاح.");
        closeShineModal(childProfileModal);
        if (leaderSection && leaderSection.style.display !== 'none') loadChildrenList();
        if (superAdminSection && superAdminSection.style.display !== 'none') loadSuperChildrenList();
    } catch(e) { triggerHaptic('error'); alert("خطأ: " + (e?.message || e)); }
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
        valInput.placeholder = t === 'team' ? 'اضغط لاختيار الفرقة' : 'اضغط لاختيار الطفل';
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
let currentPickerResolver = null;

function resolveActivePicker(value) {
    if (typeof currentPickerResolver === 'function') {
        const fn = currentPickerResolver;
        currentPickerResolver = null;
        fn(value);
    }
}

function renderPickerItems() {
    if (!pickerItemsList) return;
    const term = normalizeText(pickerSearchInput ? pickerSearchInput.value : '');
    const filtered = currentPickerSourceItems.filter(item =>
        !term
        || normalizeText(item.name).includes(term)
        || normalizeText(item.sub).includes(term)
        || (item.username && normalizeText(item.username).includes(term))
    );
    if (filtered.length === 0) {
        pickerItemsList.innerHTML = emptyStateHtml("مفيش نتائج مطابقة", "search");
        return;
    }
    pickerItemsList.innerHTML = '';
    filtered.forEach(item => {
        const itemKey = item.key || item.name;
        const isSel = currentPickerSelected.has(itemKey);
        const row = document.createElement('div');
        row.className = `picker-row ${isSel ? 'selected' : ''}`;
        row.innerHTML = `
            <div class="picker-row-info">
                <span class="picker-row-name">${escapeHtml(item.name)}</span>
                ${item.sub ? `<span class="picker-row-sub">${escapeHtml(item.sub)}</span>` : ''}
            </div>
            <span class="picker-check">${isSel ? shineIcon('check') : shineIcon('plus')}</span>
        `;
        row.onclick = () => {
            if (currentPickerMulti) {
                if (currentPickerSelected.has(itemKey)) currentPickerSelected.delete(itemKey);
                else currentPickerSelected.add(itemKey);
            } else {
                currentPickerSelected.clear();
                currentPickerSelected.add(itemKey);
            }
            renderPickerItems();
        };
        pickerItemsList.appendChild(row);
    });
}

window.openSelectionModal = async (mode) => {
    if (!pickerModal) return null;
    resolveActivePicker(null);
    currentPickerMode = mode;
    if (pickerSearchInput) pickerSearchInput.value = '';
    showShineModal(pickerModal);
    pickerItemsList.innerHTML = SPINNER_HTML;

    const isLeaderPick = mode === 'leader';
    const isTeamPick = mode === 'task-team' || mode === 'leader-team' || mode === 'edit-child-team' || (mode === 'level-target' && document.getElementById('level-target-type').value === 'team');
    currentPickerMulti = mode === 'leader' || mode === 'leader-team' || mode === 'task-children' || (mode === 'level-target' && document.getElementById('level-target-type').value === 'child');

    if (pickerQuickActions) pickerQuickActions.style.display = currentPickerMulti ? 'flex' : 'none';
    if (pickerModalTitle) {
        if (isLeaderPick) pickerModalTitle.innerHTML = `${shineIcon('shield')} اختر القادة`;
        else if (mode === 'leader-team') pickerModalTitle.innerHTML = `${shineIcon('castle')} اختر الفرق`;
        else if (isTeamPick) pickerModalTitle.innerHTML = `${shineIcon('castle')} اختر الفرقة`;
        else if (currentPickerMulti) pickerModalTitle.innerHTML = `${shineIcon('users')} اختر الأطفال`;
        else pickerModalTitle.innerHTML = `${shineIcon('user')} اختر الطفل`;
    }

    const resultPromise = new Promise((resolve) => {
        currentPickerResolver = resolve;
    });

    try {
        if (isLeaderPick) {
            if (cachedLeadersForPicker.length === 0) {
                const snap = await getDocs(collection(db, "Leaders"));
                cachedLeadersForPicker = [];
                snap.forEach(d => {
                    const l = d.data() || {};
                    const lName = l.name || l.username || '';
                    if (lName) {
                        const lTeams = normalizeTeamList(l.teams, l.team || 'عام');
                        cachedLeadersForPicker.push({
                            id: d.id,
                            name: lName,
                            username: l.username || '',
                            team: lTeams[0] || 'عام',
                            teams: lTeams,
                            active: l.active !== false
                        });
                    }
                });
            }
            currentPickerSourceItems = cachedLeadersForPicker.map(l => {
                const teamsArr = normalizeTeamList(l.teams, l.team || 'عام');
                return {
                    key: l.id,
                    id: l.id,
                    name: l.name,
                    username: l.username,
                    sub: [
                        l.username ? `@${l.username}` : '',
                        `${teamsArr.length > 1 ? 'الفرق' : 'الفريق'}: ${teamsArr.join('، ') || 'عام'}`,
                        l.active === false ? 'معطّل' : ''
                    ].filter(Boolean).join(' • ')
                };
            });
        } else if (isTeamPick) {
            if (cachedTeamsForPicker.length === 0) {
                const snap = await getDocs(collection(db, "Teams"));
                cachedTeamsForPicker = [];
                snap.forEach(d => {
                    const t = d.data() || {};
                    if (t.name) cachedTeamsForPicker.push({
                        name: t.name,
                        leaderName: formatTeamLeadersDisplay(t),
                        leaders: normalizeLeaderList(t.leaders, t.leaderName, t.leaderUsername, t.leaderUid),
                        primaryLeaderUid: String(t.primaryLeaderUid || '').trim()
                    });
                });
            }
            currentPickerSourceItems = cachedTeamsForPicker.map(t => ({ name: t.name, sub: `القادة: ${formatTeamLeadersDisplay(t)}` }));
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
        if (isLeaderPick) {
            const toMatch = selectedTeamLeaders.length
                ? selectedTeamLeaders
                : normalizeLeaderList(
                    null,
                    document.getElementById('new-team-leader')?.value || '',
                    document.getElementById('new-team-leader')?.dataset?.leaderUsername || '',
                    document.getElementById('new-team-leader')?.dataset?.leaderUid || ''
                );
            toMatch.forEach(cur => {
                const curUid = (cur.uid || cur.id || '').trim();
                const curUname = (cur.username || '').trim().toLowerCase();
                const curName = (cur.name || '').trim();
                const match = (curUid && currentPickerSourceItems.find(it => it.id === curUid))
                    || (curUname && currentPickerSourceItems.find(it => (it.username || '').toLowerCase() === curUname))
                    || (curName && currentPickerSourceItems.find(it => normalizeText(it.name) === normalizeText(curName)));
                if (match) currentPickerSelected.add(match.key || match.name);
            });
        } else if (mode === 'leader-team') {
            selectedLeaderTeams.forEach(v => { if (v) currentPickerSelected.add(v); });
        } else {
            let existingVal = '';
            if (mode === 'task-team') existingVal = document.getElementById('new-task-target-team').value;
            else if (mode === 'edit-child-team') existingVal = document.getElementById('edit-child-team')?.value || '';
            else if (mode === 'task-children') existingVal = document.getElementById('new-task-target-children').value;
            else if (mode === 'level-target') existingVal = document.getElementById('level-target-val').value;

            existingVal.split(',').map(s => s.trim()).filter(Boolean).forEach(v => currentPickerSelected.add(v));
        }
        renderPickerItems();
    } catch (e) {
        pickerItemsList.innerHTML = emptyStateHtml("تعذر تحميل القائمة حالياً", "refresh");
    }

    return resultPromise;
};

if (pickerSearchInput) pickerSearchInput.addEventListener('input', renderPickerItems);
if (pickerSelectAllBtn) {
    pickerSelectAllBtn.addEventListener('click', () => {
        currentPickerSourceItems.forEach(item => currentPickerSelected.add(item.key || item.name));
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
    pickerCancelBtn.addEventListener('click', () => {
        closeShineModal(pickerModal);
        resolveActivePicker(null);
    });
}
if (pickerConfirmBtn) {
    pickerConfirmBtn.addEventListener('click', () => {
        const vals = Array.from(currentPickerSelected);
        let resolvedValue = vals;
        if (currentPickerMode === 'leader') {
            const picked = vals
                .map(k => currentPickerSourceItems.find(it => (it.key || it.name) === k))
                .filter(Boolean)
                .map(it => ({ uid: it.id || '', id: it.id || '', name: it.name || '', username: it.username || '' }));
            selectedTeamLeaders = picked.map(({ uid, name, username }) => ({ uid, name, username }));
            ensureValidPrimaryLeader();
            renderSelectedTeamLeadersChips();
            resolvedValue = picked;
        } else if (currentPickerMode === 'task-team') {
            document.getElementById('new-task-target-team').value = vals[0] || '';
            resolvedValue = vals[0] || '';
        } else if (currentPickerMode === 'leader-team') {
            selectedLeaderTeams = normalizeTeamList(vals);
            renderSelectedLeaderTeamsChips();
            resolvedValue = [...selectedLeaderTeams];
        } else if (currentPickerMode === 'edit-child-team') {
            const editChildTeamEl = document.getElementById('edit-child-team');
            if (editChildTeamEl) editChildTeamEl.value = vals[0] || '';
            resolvedValue = vals[0] || '';
        } else if (currentPickerMode === 'task-children') {
            document.getElementById('new-task-target-children').value = vals.join(', ');
        } else if (currentPickerMode === 'level-target') {
            document.getElementById('level-target-val').value = vals.join(', ');
        }
        closeShineModal(pickerModal);
        resolveActivePicker(resolvedValue);
    });
}

async function loadLevelConfigsList() {
    await fetchLevelConfigs(true);
    const container = document.getElementById('level-configs-list');
    if (!container) return;
    if (cachedLevelConfigs.length === 0) {
        container.innerHTML = `<small style="color:var(--text-soft);">الافتراضي الحالي: 100 نجمة لكل مستوى.</small>`;
        return;
    }
    container.innerHTML = cachedLevelConfigs.map(c => {
        const label = c.targetType === 'all' ? 'الكل (افتراضي عام)' : (c.targetType === 'team' ? `فرقة: ${escapeHtml(c.targetVal)}` : `أطفال: ${escapeHtml(c.targetVal)}`);
        return `<div class="mini-task" style="padding:8px 10px; font-size:12px;">
            <span>${label} ${shineIcon('back')} <strong>${Number(c.xpStep) || 100} ${shineIcon('star')}</strong> لكل مستوى</span>
            <button onclick="deleteLevelConfig('${escapeJsStr(c.id)}')" style="color:var(--xmas-danger); background:none; border:none; width:auto; padding:0 4px; cursor:pointer;" aria-label="حذف">${shineIcon('trash')}</button>
        </div>`;
    }).join('');
}

window.deleteLevelConfig = async (id) => {
    if (!(await shineConfirm("حذف إعداد المستوى ده؟"))) return;
    try {
        await deleteDoc(doc(db, "LevelConfigs", id));
        await bumpAppDataVersion();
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
        await bumpAppDataVersion();
        alert("تم حفظ إعداد المستوى بنجاح!");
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
        if (editTaskId) { await updateDoc(doc(db, "Tasks", editTaskId), taskData); await bumpAppDataVersion(); alert("تم تعديل المهمة!"); } 
        else { await addDoc(collection(db, "Tasks"), taskData); await bumpAppDataVersion(); alert("تمت الإضافة!"); }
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
    addTaskBtn.innerHTML = `حفظ التعديلات ${shineIcon('check')}`;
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
        availableTasksList.innerHTML = querySnapshot.empty ? emptyStateHtml("مفيش مهام مضافة لسه", "tasks") : "";
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            let typeTxt = data.type === 'daily' ? 'يومية' : (data.type === 'weekly' ? 'أسبوعية' : 'لمرة واحدة');
            const div = document.createElement('div'); div.className = "mini-task";
            const childrenStr = Array.isArray(data.targetChildren) ? data.targetChildren.join(', ') : (data.targetChildren || '');
            let targetBadgeHtml = data.targetType === 'team' ? `${shineIcon('castle')} فرقة: ${escapeHtml(data.targetTeam)}` : (data.targetType === 'children' ? `${shineIcon('user')} ${escapeHtml(childrenStr)}` : `${shineIcon('star')} للكل`);
            const xpNum = Number.isFinite(Number(data.xp)) ? Number(data.xp) : 0;
            const coinsNum = Number.isFinite(Number(data.coins)) ? Number(data.coins) : 0;
            div.innerHTML = `<span style="text-align:right;">${escapeHtml(data.name)} (${shineIcon('star')}:${xpNum} | ${shineIcon('spark')}:${coinsNum}) - ${typeTxt}<br><small style="color:var(--xmas-gold-text);">${targetBadgeHtml}</small></span>
                             <div>
                                <button onclick="editTask('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', ${xpNum}, ${coinsNum}, '${escapeJsStr(data.type)}', '${escapeJsStr(data.recurring || 'no')}', '${escapeJsStr(data.taskDate||'')}', '${escapeJsStr(data.dayOfWeek||0)}', '${escapeJsStr(data.targetType||'all')}', '${escapeJsStr(data.targetTeam||'')}', '${escapeJsStr(childrenStr)}')" style="color:var(--xmas-sky); border:none; background:none; cursor:pointer;" aria-label="تعديل">${shineIcon('edit')}</button>
                                <button onclick="deleteTask('${escapeJsStr(docSnap.id)}')" style="color:var(--xmas-danger); border:none; background:none; cursor:pointer;" aria-label="حذف">${shineIcon('trash')}</button>
                             </div>`;
            availableTasksList.appendChild(div);
        });
    } catch (e) {
        availableTasksList.innerHTML = emptyStateHtml("تعذر تحميل المهام حالياً", "refresh");
    }
}
window.deleteTask = async (id) => {
    if (!(await shineConfirm("حذف هذه المهمة؟"))) return;
    try { await deleteDoc(doc(db, "Tasks", id)); await bumpAppDataVersion(); loadAvailableTasks(); }
    catch (e) { alert("خطأ أثناء الحذف: " + e.message); }
};

const addTeamBtn = document.getElementById('add-team-btn');
addTeamBtn.addEventListener('click', async () => {
    if (addTeamBtn.disabled) return;
    const name = document.getElementById('new-team-name').value.trim();
    const leaders = selectedTeamLeaders.map(l => ({
        uid: String(l.uid || '').trim(),
        name: String(l.name || '').trim(),
        username: String(l.username || '').trim()
    })).filter(l => l.name);
    const leaderName = leaders.map(l => l.name).join('، ');
    if (!name || !leaders.length) { triggerHaptic('error'); return alert("اكتب اسم الفرقة واختر قائد واحد على الأقل!"); }
    const primaryLeader = leaders.find(l => (l.uid && l.uid === selectedPrimaryLeaderUid) || getTeamLeaderChipKey(l) === selectedPrimaryLeaderUid) || leaders[0];
    const teamPayload = { name, leaderName, leaders, primaryLeaderUid: primaryLeader.uid || '' };
    if (primaryLeader.username) teamPayload.leaderUsername = primaryLeader.username;
    if (primaryLeader.uid) teamPayload.leaderUid = primaryLeader.uid;
    setButtonLoading(addTeamBtn, true, "جاري الحفظ...");
    try {
        if (editTeamId) { await updateDoc(doc(db, "Teams", editTeamId), teamPayload); await bumpAppDataVersion(); alert("تم تعديل الفرقة!"); }
        else { await addDoc(collection(db, "Teams"), { ...teamPayload, totalXP: 0, teamCoins: 0 }); await bumpAppDataVersion(); alert("تمت الإضافة!"); }
        cachedTeamsForPicker = [];
        cachedLeaderboardData = null;
        triggerHaptic('coin');
        resetTeamForm(); loadAdminTeams();
    } catch (error) { triggerHaptic('error'); alert("خطأ: " + (error?.message || "تعذر الحفظ")); }
    finally { setButtonLoading(addTeamBtn, false); }
});

window.editTeam = (id, name, leaderName, leaderUsername = '', leaderUid = '', leaders = null, primaryLeaderUid = '') => {
    editTeamId = id;
    document.getElementById('new-team-name').value = name;
    const cached = cachedAdminTeamsById.get(id);
    selectedTeamLeaders = normalizeLeaderList(
        Array.isArray(leaders) ? leaders : cached?.leaders,
        leaderName || cached?.leaderName || '',
        leaderUsername || cached?.leaderUsername || '',
        leaderUid || cached?.leaderUid || ''
    );
    selectedPrimaryLeaderUid = String(primaryLeaderUid || cached?.primaryLeaderUid || '').trim();
    ensureValidPrimaryLeader();
    renderSelectedTeamLeadersChips();
    delete addTeamBtn.dataset.origHtml;
    addTeamBtn.innerHTML = `حفظ التعديلات ${shineIcon('check')}`;
    document.getElementById('cancel-team-edit').style.display = 'block';
    window.scrollTo(0, 0);
};

window.resetTeamForm = () => {
    editTeamId = null;
    document.getElementById('new-team-name').value = "";
    selectedTeamLeaders = [];
    selectedPrimaryLeaderUid = '';
    renderSelectedTeamLeadersChips();
    delete addTeamBtn.dataset.origHtml;
    addTeamBtn.innerText = "إضافة الفرقة";
    document.getElementById('cancel-team-edit').style.display = 'none';
};

async function loadAdminTeams() {
    adminTeamsList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "Teams"));
        adminTeamsList.innerHTML = querySnapshot.empty ? emptyStateHtml("مفيش فرق مضافة لسه", "castle") : "";
        let options = `<option value="">بدون فريق</option>`;
        cachedTeamsForPicker = [];
        cachedAdminTeamsById.clear();
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data() || {};
            const tName = data.name || '';
            const leadersArr = normalizeLeaderList(data.leaders, data.leaderName, data.leaderUsername, data.leaderUid);
            const displayLeaders = formatTeamLeadersDisplay(data);
            const primaryUid = String(data.primaryLeaderUid || '').trim();
            cachedAdminTeamsById.set(docSnap.id, { ...data, leaders: leadersArr, primaryLeaderUid: primaryUid });
            if (tName) {
                options += `<option value="${escapeHtml(tName)}">${escapeHtml(tName)}</option>`;
                cachedTeamsForPicker.push({ name: tName, leaderName: displayLeaders, leaders: leadersArr, primaryLeaderUid: primaryUid });
            }
            const div = document.createElement('div'); div.className = "mini-task";
            div.innerHTML = `<span>${escapeHtml(data.name)} (${leadersArr.length > 1 ? 'القادة' : 'القائد'}: ${escapeHtml(displayLeaders)})</span>
                             <div>
                                <button onclick="editTeam('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', '${escapeJsStr(displayLeaders === 'غير محدد' ? '' : displayLeaders)}', '${escapeJsStr(data.leaderUsername||'')}', '${escapeJsStr(data.leaderUid||'')}', null, '${escapeJsStr(primaryUid)}')" style="color:var(--xmas-sky); border:none; background:none; cursor:pointer;" aria-label="تعديل">${shineIcon('edit')}</button>
                                <button onclick="deleteTeam('${escapeJsStr(docSnap.id)}')" style="color:var(--xmas-danger); border:none; background:none; cursor:pointer;" aria-label="حذف">${shineIcon('trash')}</button>
                             </div>`;
            adminTeamsList.appendChild(div);
        });
        const select = document.getElementById('new-child-team');
        if (select) select.innerHTML = options;
    } catch (e) {
        adminTeamsList.innerHTML = emptyStateHtml("تعذر تحميل الفرق حالياً", "refresh");
    }
}
window.deleteTeam = async (id) => {
    if (!(await shineConfirm("حذف الفرقة؟"))) return;
    try {
        await deleteDoc(doc(db, "Teams", id));
        await bumpAppDataVersion();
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
            renderTeamPickList();
            return;
        }
        const teamSnap = await getDocs(collection(db, "Teams"));
        let options = `<option value="">بدون فريق</option>`;
        cachedTeamsForPicker = [];
        teamSnap.forEach(t => {
            const tData = t.data() || {};
            const tName = tData.name;
            options += `<option value="${escapeHtml(tName)}">${escapeHtml(tName)}</option>`;
            if (tName) cachedTeamsForPicker.push({
                name: tName,
                leaderName: formatTeamLeadersDisplay(tData),
                leaders: normalizeLeaderList(tData.leaders, tData.leaderName, tData.leaderUsername, tData.leaderUid),
                primaryLeaderUid: String(tData.primaryLeaderUid || '').trim()
            });
        });
        if (select) select.innerHTML = options;
        renderTeamPickList();
    } catch {}
}

function renderTeamPickList() {
    const listEl = document.getElementById('team-pick-list');
    const select = document.getElementById('new-child-team');
    const btn = document.getElementById('new-child-team-btn');
    const modal = document.getElementById('team-pick-modal');

    const currentVal = select ? select.value : '';
    if (btn) btn.textContent = currentVal || 'بدون فريق';
    if (!listEl) return;

    const rowStyle = 'display:flex; flex-direction:column; align-items:flex-start; gap:2px; width:100%; text-align:right; padding:10px 12px; margin-bottom:6px; border-radius:10px; border:1px solid var(--border-input); background:var(--surface-input); color:var(--text-main); cursor:pointer;';
    const makeRow = (value, label, sub) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.setAttribute('style', rowStyle);
        row.innerHTML = `<strong>${escapeHtml(label)}</strong>` + (sub ? `<small style="color:var(--text-muted); font-weight:400;">${escapeHtml(sub)}</small>` : '');
        row.addEventListener('click', () => {
            if (select) select.value = value;
            if (btn) btn.textContent = label;
            if (modal) modal.style.display = 'none';
        });
        return row;
    };

    listEl.innerHTML = '';
    cachedTeamsForPicker.forEach(t => {
        const teamName = t?.name || '';
        if (!teamName) return;
        const leaderName = formatTeamLeadersDisplay(t);
        listEl.appendChild(makeRow(teamName, teamName, leaderName === 'غير محدد' ? 'بدون قائد' : leaderName));
    });
    listEl.appendChild(makeRow('', 'بدون فريق', ''));
}

const newChildTeamBtn = document.getElementById('new-child-team-btn');
if (newChildTeamBtn) {
    newChildTeamBtn.addEventListener('click', async () => {
        if (cachedTeamsForPicker.length === 0) await loadTeamsDropdown();
        renderTeamPickList();
        const modal = document.getElementById('team-pick-modal');
        if (modal) modal.style.display = 'flex';
    });
}
const closeTeamPickBtn = document.getElementById('close-team-pick-btn');
if (closeTeamPickBtn) {
    closeTeamPickBtn.addEventListener('click', () => {
        const modal = document.getElementById('team-pick-modal');
        if (modal) modal.style.display = 'none';
    });
}
const teamPickModal = document.getElementById('team-pick-modal');
if (teamPickModal) {
    teamPickModal.addEventListener('click', (e) => {
        if (e.target === teamPickModal) teamPickModal.style.display = 'none';
    });
}

const addChildBtn = document.getElementById('add-child-btn');
addChildBtn?.addEventListener('click', async () => {
    if (addChildBtn.disabled) return;
    const name = (document.getElementById('new-child-name')?.value || '').trim();
    const username = (document.getElementById('new-child-username')?.value || '').trim().toLowerCase();
    const password = document.getElementById('new-child-password')?.value || '';
    const team = (document.getElementById('new-child-team')?.value || '').trim();
    const dob = (document.getElementById('new-child-dob')?.value || '').trim();
    const phone = (document.getElementById('new-child-phone')?.value || '').trim();
    const address = (document.getElementById('new-child-address')?.value || '').trim();

    if (!name || !username || !password) {
        triggerHaptic('error');
        return alert("لازم تكتب الاسم واسم المستخدم وكلمة المرور!");
    }
    setButtonLoading(addChildBtn, true, "جاري الإنشاء...");
    try {
        const res = await shineApiRequest('/api/admin/users/create', {
            method: 'POST',
            requireStepUp: true,
            body: { username, password, role: 'child', displayName: name, team, dob, phone, address }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر إنشاء حساب الطفل.");
        }
        await vaultRememberPassword(username, 'child', name, password);
        cachedChildrenForPicker = [];
        cachedLeaderboardData = null;
        triggerHaptic('celebration');
        alert("تم إنشاء حساب الطفل بنجاح!");
        if (document.getElementById('new-child-name')) document.getElementById('new-child-name').value = "";
        if (document.getElementById('new-child-username')) document.getElementById('new-child-username').value = "";
        if (document.getElementById('new-child-password')) document.getElementById('new-child-password').value = "";
        if (document.getElementById('new-child-dob')) document.getElementById('new-child-dob').value = "";
        if (document.getElementById('new-child-phone')) document.getElementById('new-child-phone').value = "";
        if (document.getElementById('new-child-address')) document.getElementById('new-child-address').value = "";
        if (document.getElementById('new-child-team')) document.getElementById('new-child-team').value = "";
        renderTeamPickList();
        loadSuperChildrenList();
    } catch(e) { triggerHaptic('error'); alert("خطأ: " + (e?.message || e)); }
    finally { setButtonLoading(addChildBtn, false); }
});

let editLeaderUsername = null;
const addLeaderBtn = document.getElementById('add-leader-btn');
addLeaderBtn?.addEventListener('click', async () => {
    if (addLeaderBtn.disabled) return;
    const name = (document.getElementById('new-leader-name')?.value || '').trim();
    const username = (document.getElementById('new-leader-username')?.value || '').trim().toLowerCase();
    const password = document.getElementById('new-leader-password')?.value || '';
    const teams = normalizeTeamList(selectedLeaderTeams);
    const team = teams[0] || '';
    const active = document.getElementById('new-leader-active') ? Boolean(document.getElementById('new-leader-active').checked) : true;

    if (!name || !username || !teams.length) {
        triggerHaptic('error');
        return alert("اكتب اسم القائد واسم المستخدم واختر فرقة واحدة على الأقل!");
    }
    if (!editLeaderUsername && !password) {
        triggerHaptic('error');
        return alert("اكتب كلمة مرور لا تقل عن 8 أحرف لإنشاء حساب القائد!");
    }

    setButtonLoading(addLeaderBtn, true, "جاري الحفظ...");
    try {
        if (editLeaderUsername) {
            const res = await shineApiRequest('/api/admin/users/update', {
                method: 'POST',
                requireStepUp: true,
                body: { username: editLeaderUsername, displayName: name, team, teams, active }
            });
            if (!res.ok || !res.data?.ok) {
                triggerHaptic('error');
                return alert(res.data?.error || "تعذر تعديل بيانات القائد.");
            }
            let passwordChanged = false;
            if (password) {
                const recRes = await shineApiRequest('/api/admin/users/recover', {
                    method: 'POST',
                    requireStepUp: true,
                    body: { username: editLeaderUsername, tempPassword: password }
                });
                if (!recRes.ok || !recRes.data?.ok) {
                    triggerHaptic('warning');
                    return alert("تم حفظ البيانات، لكن تعذر تحديث كلمة المرور: " + (recRes.data?.error || ""));
                }
                passwordChanged = true;
                await vaultRememberPassword(editLeaderUsername, 'leader', name, password);
            }
            alert(passwordChanged ? "تم حفظ بيانات القائد وتغيير كلمة المرور بنجاح!" : "تم تعديل بيانات القائد بنجاح!");
        } else {
            const res = await shineApiRequest('/api/admin/users/create', {
                method: 'POST',
                requireStepUp: true,
                body: { username, password, role: 'leader', displayName: name, team, teams }
            });
            if (!res.ok || !res.data?.ok) {
                triggerHaptic('error');
                return alert(res.data?.error || "تعذر إنشاء حساب القائد.");
            }
            await vaultRememberPassword(username, 'leader', name, password);
            alert("تمت إضافة القائد بنجاح!");
        }
        cachedLeadersForPicker = [];
        resetLeaderForm();
        loadAdminLeaders();
    } catch(e) { triggerHaptic('error'); alert("خطأ: " + (e?.message || e)); }
    finally { setButtonLoading(addLeaderBtn, false); }
});

window.editLeader = (id, name, username, team, active = true, teams = null) => {
    editLeaderId = id;
    editLeaderUsername = username || null;
    if (document.getElementById('new-leader-name')) document.getElementById('new-leader-name').value = name || '';
    const userEl = document.getElementById('new-leader-username');
    if (userEl) {
        userEl.value = username || '';
        userEl.disabled = Boolean(editLeaderUsername);
    }
    const pwdEl = document.getElementById('new-leader-password');
    if (pwdEl) {
        pwdEl.value = '';
        pwdEl.placeholder = 'كلمة مرور جديدة (اتركها فاضية لو مش عايز تغيّرها)';
    }
    const cached = cachedAdminLeadersById.get(id);
    selectedLeaderTeams = normalizeTeamList(
        Array.isArray(teams) ? teams : cached?.teams,
        team || cached?.team || ''
    );
    renderSelectedLeaderTeamsChips();
    if (document.getElementById('new-leader-active')) document.getElementById('new-leader-active').checked = active !== false;
    delete addLeaderBtn.dataset.origHtml;
    addLeaderBtn.innerHTML = `حفظ التعديلات ${shineIcon('check')}`;
    const cancelBtn = document.getElementById('cancel-leader-edit');
    if (cancelBtn) cancelBtn.style.display = 'block';
    window.scrollTo(0, 0);
};

window.resetLeaderForm = () => {
    editLeaderId = null;
    editLeaderUsername = null;
    if (document.getElementById('new-leader-name')) document.getElementById('new-leader-name').value = "";
    const userEl = document.getElementById('new-leader-username');
    if (userEl) {
        userEl.value = "";
        userEl.disabled = false;
    }
    const pwdEl = document.getElementById('new-leader-password');
    if (pwdEl) {
        pwdEl.value = "";
        pwdEl.placeholder = 'كلمة مرور (8 أحرف فأكثر)';
    }
    selectedLeaderTeams = [];
    renderSelectedLeaderTeamsChips();
    if (document.getElementById('new-leader-active')) document.getElementById('new-leader-active').checked = true;
    delete addLeaderBtn.dataset.origHtml;
    addLeaderBtn.innerText = "إضافة القائد";
    const cancelBtn = document.getElementById('cancel-leader-edit');
    if (cancelBtn) cancelBtn.style.display = 'none';
};

window.toggleLeaderActive = async (username, nextActive, btn) => {
    if (!username || (btn && btn.disabled)) return;
    if (!(await shineConfirm(nextActive ? `تفعيل حساب القائد (@${username})؟` : `تعطيل حساب القائد (@${username})؟`))) return;
    setButtonLoading(btn, true, "...");
    try {
        const res = await shineApiRequest('/api/admin/users/update', {
            method: 'POST',
            requireStepUp: true,
            body: { username, active: nextActive }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر تحديث حالة القائد.");
        }
        cachedLeadersForPicker = [];
        loadAdminLeaders();
    } catch (e) {
        triggerHaptic('error');
        alert("خطأ: " + (e?.message || e));
    } finally {
        setButtonLoading(btn, false);
    }
};

async function loadAdminLeaders() {
    adminLeadersList.innerHTML = SPINNER_HTML;
    try {
        const querySnapshot = await getDocs(collection(db, "Leaders"));
        adminLeadersList.innerHTML = querySnapshot.empty ? emptyStateHtml("مفيش قادة مسجلين لسه", "shield") : "";
        cachedLeadersForPicker = [];
        cachedAdminLeadersById.clear();
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data() || {};
            const isActive = data.active !== false;
            const uname = data.username || '';
            const lName = data.name || uname || '';
            const lTeams = normalizeTeamList(data.teams, data.team || 'عام');
            cachedAdminLeadersById.set(docSnap.id, { ...data, teams: lTeams });
            if (lName) {
                cachedLeadersForPicker.push({
                    id: docSnap.id,
                    name: lName,
                    username: uname,
                    team: lTeams[0] || 'عام',
                    teams: lTeams,
                    active: isActive
                });
            }
            const div = document.createElement('div'); div.className = "mini-task";
            div.innerHTML = `<span>${escapeHtml(data.name)} (${uname ? `@${escapeHtml(uname)} | ` : ''}${lTeams.length > 1 ? 'الفرق' : 'فريق'}: ${escapeHtml(lTeams.join('، ') || 'عام')} | ${isActive ? `${shineIcon('check')} مفعّل` : `${shineIcon('ban')} معطّل`})</span>
                             <div style="display:flex; align-items:center; gap:8px; flex:0 0 auto;">
                                ${uname ? `<button type="button" onclick="openAdminLeaderDevicesModal('${escapeJsStr(uname)}', '${escapeJsStr(data.name || uname)}', this)" style="width:auto; margin:0; color:var(--xmas-gold-text); border:1px solid var(--border-subtle); background:var(--surface-subtle); border-radius:7px; padding:4px 8px; font-size:11px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:3px;" aria-label="الأجهزة">${shineIcon('phone')} الأجهزة</button>` : ''}
                                <button onclick="editLeader('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name || '')}', '${escapeJsStr(uname)}', '${escapeJsStr(lTeams[0] || '')}', ${isActive})" style="color:var(--xmas-sky); border:none; background:none; cursor:pointer;" aria-label="تعديل">${shineIcon('edit')}</button>
                                ${uname ? `<button onclick="toggleLeaderActive('${escapeJsStr(uname)}', ${!isActive}, this)" style="color:${isActive ? 'var(--xmas-danger)' : 'var(--xmas-success)'}; border:none; background:none; cursor:pointer;" aria-label="${isActive ? 'تعطيل' : 'تفعيل'}">${isActive ? shineIcon('ban') : shineIcon('check')}</button>` : ''}
                             </div>`;
            adminLeadersList.appendChild(div);
        });
    } catch (e) {
        adminLeadersList.innerHTML = emptyStateHtml("تعذر تحميل القادة حالياً", "refresh");
    }
}

const addStoreItemBtn = document.getElementById('add-store-item-btn');
addStoreItemBtn.addEventListener('click', async () => {
    if (addStoreItemBtn.disabled) return;
    const name = document.getElementById('new-item-name').value.trim();
    const price = parseInt(document.getElementById('new-item-price').value, 10);
    if (!name || isNaN(price) || price < 0) { triggerHaptic('error'); return alert("اكتب الاسم والسعر الصحيح!"); }
    setButtonLoading(addStoreItemBtn, true, "جاري الحفظ...");
    try {
        if (editStoreId) { await updateDoc(doc(db, "StoreItems", editStoreId), { name, price }); await bumpAppDataVersion(); alert("تم التعديل!"); }
        else { await addDoc(collection(db, "StoreItems"), { name, price }); await bumpAppDataVersion(); alert("تمت الإضافة!"); }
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
    addStoreItemBtn.innerHTML = `حفظ التعديلات ${shineIcon('check')}`;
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
        adminStoreList.innerHTML = querySnapshot.empty ? emptyStateHtml("السوق الشخصي فاضي حالياً", "store") : "";
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const div = document.createElement('div'); div.className = "mini-task";
            div.innerHTML = `<span>${escapeHtml(data.name)} - ${Number(data.price) || 0} REY</span>
                             <div>
                                <button onclick="editStoreItem('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', ${Number(data.price) || 0})" style="color:var(--xmas-sky); border:none; background:none; cursor:pointer;" aria-label="تعديل">${shineIcon('edit')}</button>
                                <button onclick="deleteStoreItem('${escapeJsStr(docSnap.id)}')" style="color:var(--xmas-danger); border:none; background:none; cursor:pointer;" aria-label="حذف">${shineIcon('trash')}</button>
                             </div>`;
            adminStoreList.appendChild(div);
        });
    } catch (e) {
        adminStoreList.innerHTML = emptyStateHtml("تعذر تحميل منتجات السوق حالياً", "refresh");
    }
}
window.deleteStoreItem = async (id) => {
    if (!(await shineConfirm("حذف المنتج؟"))) return;
    try {
        await deleteDoc(doc(db, "StoreItems", id));
        await bumpAppDataVersion();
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
        if (editTeamStoreId) { await updateDoc(doc(db, "TeamStoreItems", editTeamStoreId), { name, price }); await bumpAppDataVersion(); alert("تم التعديل!"); }
        else { await addDoc(collection(db, "TeamStoreItems"), { name, price }); await bumpAppDataVersion(); alert("تمت الإضافة!"); }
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
    addTeamStoreItemBtn.innerHTML = `حفظ التعديلات ${shineIcon('check')}`;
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
        adminTeamStoreList.innerHTML = querySnapshot.empty ? emptyStateHtml("سوق الفرقة فاضي حالياً", "store") : "";
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const div = document.createElement('div'); div.className = "mini-task";
            div.innerHTML = `<span>${escapeHtml(data.name)} - ${Number(data.price) || 0} REY</span>
                             <div>
                                <button onclick="editTeamStoreItem('${escapeJsStr(docSnap.id)}', '${escapeJsStr(data.name)}', ${Number(data.price) || 0})" style="color:var(--xmas-sky); border:none; background:none; cursor:pointer;" aria-label="تعديل">${shineIcon('edit')}</button>
                                <button onclick="deleteTeamStoreItem('${escapeJsStr(docSnap.id)}')" style="color:var(--xmas-danger); border:none; background:none; cursor:pointer;" aria-label="حذف">${shineIcon('trash')}</button>
                             </div>`;
            adminTeamStoreList.appendChild(div);
        });
    } catch (e) {
        adminTeamStoreList.innerHTML = emptyStateHtml("تعذر تحميل سوق الفرقة حالياً", "refresh");
    }
}
window.deleteTeamStoreItem = async (id) => {
    if (!(await shineConfirm("حذف المنتج من سوق الفرقة؟"))) return;
    try {
        await deleteDoc(doc(db, "TeamStoreItems", id));
        await bumpAppDataVersion();
        cachedStoreData = null;
        triggerHaptic('warning');
        loadAdminTeamStore();
    } catch (e) { triggerHaptic('error'); alert("خطأ أثناء الحذف: " + e.message); }
};

const superChangePwdBtn = document.getElementById('super-change-pwd-btn');
superChangePwdBtn?.addEventListener('click', async () => {
    if (superChangePwdBtn.disabled) return;
    const currentPassword = document.getElementById('super-current-pwd')?.value || '';
    const newPassword = document.getElementById('super-new-pwd')?.value || '';
    const confirmPassword = document.getElementById('super-confirm-pwd')?.value || '';
    if (!currentPassword || newPassword.length < 8) {
        triggerHaptic('error');
        return alert("اكتب كلمة المرور الحالية وكلمة مرور جديدة لا تقل عن 8 أحرف.");
    }
    if (newPassword !== confirmPassword) {
        triggerHaptic('error');
        return alert("كلمتا المرور غير متطابقتين.");
    }
    setButtonLoading(superChangePwdBtn, true, "جاري التحديث...");
    try {
        const res = await shineApiRequest('/api/auth/change-password', {
            method: 'POST',
            body: { currentPassword, newPassword }
        });
        if (!res.ok || !res.data?.ok) {
            triggerHaptic('error');
            return alert(res.data?.error || "تعذر تغيير كلمة المرور.");
        }
        await vaultRememberPassword(currentUserUsername, 'super', currentLeaderName || 'القائد الأعلى', newPassword);
        if (document.getElementById('super-current-pwd')) document.getElementById('super-current-pwd').value = '';
        if (document.getElementById('super-new-pwd')) document.getElementById('super-new-pwd').value = '';
        if (document.getElementById('super-confirm-pwd')) document.getElementById('super-confirm-pwd').value = '';
        alert("تم تغيير كلمة مرور القائد الأعلى بنجاح! سيتم تسجيل الخروج لتأكيد الجلسة الجديدة.");
        await logoutUser();
    } catch(e) { triggerHaptic('error'); alert("خطأ: " + (e?.message || e)); }
    finally { setButtonLoading(superChangePwdBtn, false); }
});

function isValidNumericVersion(v) {
    if (!v) return false;
    return /^(?:[vV]\.?\s*)?\d+(?:\.\d+)*$/.test(String(v).trim());
}

function parseVersionNumbers(v) {
    if (!isValidNumericVersion(v)) return null;
    const cleaned = String(v).trim().replace(/^[vV]\.?\s*/, '');
    const parts = cleaned.split('.').map(p => parseInt(p, 10));
    return parts.length > 0 && parts.every(n => !isNaN(n)) ? parts : null;
}

function isNewVersionScheme(v) {
    const parts = parseVersionNumbers(v);
    return Array.isArray(parts) && parts.length >= 3 && parts[0] >= 1;
}

function isVersionOutdated(currentVer, latestVer) {
    if (!isValidNumericVersion(latestVer) || !isValidNumericVersion(currentVer)) return false;
    const currentIsNew = isNewVersionScheme(currentVer);
    const latestIsNew = isNewVersionScheme(latestVer);
    if (latestIsNew && !currentIsNew) return true;
    if (currentIsNew && !latestIsNew) return false;
    const pCurrent = parseVersionNumbers(currentVer);
    const pLatest = parseVersionNumbers(latestVer);
    if (!pCurrent || !pLatest) return false;
    const len = Math.max(pCurrent.length, pLatest.length);
    for (let i = 0; i < len; i++) {
        const c = pCurrent[i] || 0;
        const l = pLatest[i] || 0;
        if (c < l) return true;
        if (c > l) return false;
    }
    return false;
}

const FORCE_UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const APK_NOT_READY_MSG = "ملف النسخة الجديدة مش جاهز على الرابط ده. استنى البناء يخلص أو صحّح الرابط.";
let forceUpdateIntervalId = null;
let forceUpdateInFlight = false;
let forceUpdateLoginMode = false;
let forceUpdateTarget = { version: "", isPreview: false };

function isForceUpdateVisible() {
    const overlay = document.getElementById('force-update-overlay');
    return Boolean(overlay && overlay.style.display === 'flex');
}

function showForceUpdateOverlay() {
    const overlay = document.getElementById('force-update-overlay');
    if (overlay) overlay.style.display = 'flex';
}

function hideForceUpdateOverlay() {
    const overlay = document.getElementById('force-update-overlay');
    if (overlay) overlay.style.display = 'none';
}

function shakeForceUpdateCard() {
    triggerHaptic('envelopeShake', true);
    const card = document.getElementById('force-update-card');
    if (!card) return;
    card.classList.remove('env-attention-shake');
    void card.offsetWidth;
    card.classList.add('env-attention-shake');
}

async function handleForceUpdateAction() {
    const btn = document.getElementById('force-update-action-btn');
    if (btn && btn.disabled) return;
    if (isCapacitorNativeApp()) {
        const basePortal = getPublicPortalUrl(forceUpdateTarget.isPreview);
        const sep = basePortal.includes('?') ? '&' : '?';
        const url = `${basePortal}${sep}v=${encodeURIComponent(forceUpdateTarget.version || APP_VERSION)}`;
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        link.remove();
        return;
    }
    if (btn) {
        btn.disabled = true;
        btn.innerText = 'جاري التحديث...';
    }
    try {
        if ('caches' in window && typeof caches.keys === 'function') {
            const keys = await caches.keys();
            await Promise.all(keys.map(k => caches.delete(k).catch(() => false)));
        }
        if ('serviceWorker' in navigator && typeof navigator.serviceWorker.getRegistrations === 'function') {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map(r => r.update().catch(() => {}).then(() => r.unregister().catch(() => false))));
        }
        try { localStorage.removeItem(SITE_CONFIG_CACHE_KEY); } catch {}
    } catch {}
    window.location.reload();
}

function bindForceUpdateButton() {
    const btn = document.getElementById('force-update-action-btn');
    if (btn && btn.dataset.bound !== "1") {
        btn.dataset.bound = "1";
        btn.addEventListener('click', handleForceUpdateAction);
    }
    const loginLink = document.getElementById('force-update-login-link');
    if (loginLink && loginLink.dataset.bound !== "1") {
        loginLink.dataset.bound = "1";
        loginLink.addEventListener('click', () => {
            forceUpdateLoginMode = true;
            hideForceUpdateOverlay();
            showSection('login');
            const userInput = document.getElementById('login-username');
            if (userInput) setTimeout(() => userInput.focus(), 80);
        });
    }
}

async function checkMandatoryUpdate(forceOverride = false) {
    const overlay = document.getElementById('force-update-overlay');
    const verEl = document.getElementById('force-update-version');
    const notesEl = document.getElementById('force-update-notes');
    if (!overlay || !verEl) return false;

    bindForceUpdateButton();

    if (currentUserRole === 'super') {
        forceUpdateLoginMode = false;
        hideForceUpdateOverlay();
        return false;
    }

    if (!forceOverride && forceUpdateLoginMode && !currentUserRole) {
        return false;
    }

    if (forceUpdateInFlight) return isForceUpdateVisible();
    forceUpdateInFlight = true;
    try {
        let data = null;
        try {
            const siteSnap = await getDoc(doc(db, "Settings", "SiteConfig"));
            if (!siteSnap.exists()) {
                hideForceUpdateOverlay();
                return false;
            }
            const s = siteSnap.data() || {};
            data = {
                tagline: s.tagline || "",
                description: s.description || "",
                liveVersion: s.liveVersion || "",
                liveApkUrl: s.liveApkUrl || "",
                liveReleaseNotes: s.liveReleaseNotes || "",
                liveUpdatedAt: s.liveUpdatedAt || "",
                draftVersion: s.draftVersion || "",
                draftApkUrl: s.draftApkUrl || "",
                draftReleaseNotes: s.draftReleaseNotes || "",
                draftUpdatedAt: s.draftUpdatedAt || "",
                apiBaseUrl: s.apiBaseUrl || ""
            };
            const apiBaseVal = normalizeApiBaseUrl(data.apiBaseUrl);
            if (apiBaseVal) {
                cachedSiteApiBaseUrl = apiBaseVal;
                try { localStorage.setItem('shine_api_base_url', apiBaseVal); } catch {}
            }
            try { localStorage.setItem(SITE_CONFIG_CACHE_KEY, JSON.stringify({ ts: Date.now(), data })); } catch {}
        } catch {
            // أوفلاين أو تعذّر قراءة الإصدار المنشور: لا تحبس المستخدم
            return false;
        }

        if (currentUserRole === 'super') {
            forceUpdateLoginMode = false;
            hideForceUpdateOverlay();
            return false;
        }

        const isLeader = currentUserRole === 'leader';
        const rawTargetVer = String(isLeader ? data.draftVersion : data.liveVersion || "").trim();
        const targetVer = isValidNumericVersion(rawTargetVer) ? rawTargetVer : "";
        const targetUrl = String(isLeader ? data.draftApkUrl : data.liveApkUrl || "").trim();
        const targetNotes = String(isLeader ? data.draftReleaseNotes : data.liveReleaseNotes || "").trim();
        const needsUpdate = Boolean(
            targetVer &&
            targetUrl &&
            isValidApkInputUrl(targetUrl) &&
            isVersionOutdated(APP_VERSION, targetVer)
        );

        if (needsUpdate) {
            forceUpdateTarget = { version: targetVer, isPreview: isLeader };
            verEl.innerText = targetVer;
            if (notesEl) {
                if (targetNotes) {
                    notesEl.innerText = targetNotes;
                    notesEl.style.display = 'block';
                } else {
                    notesEl.innerText = '';
                    notesEl.style.display = 'none';
                }
            }
            const btn = document.getElementById('force-update-action-btn');
            if (btn) {
                btn.disabled = false;
                btn.innerText = 'نزّل التحديث';
            }
            showForceUpdateOverlay();
            return true;
        } else {
            hideForceUpdateOverlay();
            return false;
        }
    } finally {
        forceUpdateInFlight = false;
    }
}

function startForceUpdateInterval() {
    if (forceUpdateIntervalId) return;
    forceUpdateIntervalId = setInterval(() => {
        if (document.hidden || currentUserRole === 'super') return;
        checkMandatoryUpdate();
    }, FORCE_UPDATE_CHECK_INTERVAL_MS);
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
    const copyLiveBtn = document.getElementById('copy-live-link-btn');
    const copyPreviewBtn = document.getElementById('copy-preview-link-btn');

    const liveUrl = getPublicPortalUrl(false);
    const previewUrl = getPublicPortalUrl(true);

    if (liveLink) liveLink.href = liveUrl;
    if (previewLink) previewLink.href = previewUrl;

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
            const orig = btn.innerHTML;
            btn.innerHTML = `تم النسخ! ${shineIcon('check')}`;
            setTimeout(() => { btn.innerHTML = orig; }, 2000);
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
        if (liveVer && !isValidNumericVersion(liveVer)) {
            liveVerEl.innerText = `غير صالح (${liveVer}) — لازم يتنشر من جديد`;
        } else {
            liveVerEl.innerText = liveVer || "لم يُسجّل رقم — لازم يتنشر من جديد";
        }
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
    const autoVerEl = document.getElementById('admin-auto-version-value');
    const urlEl = document.getElementById('site-apk-url-input');
    const notesEl = document.getElementById('site-apk-notes-input');
    const apiBaseEl = document.getElementById('site-api-base-input');
    updateAdminAutoVersionDisplay();
    if (!taglineEl || !descEl || !urlEl || !notesEl) return;

    try {
        const snap = await getDoc(doc(db, "Settings", "SiteConfig"));
        fetchedReleaseVersion = "";
        fetchedReleaseRawTag = "";
        fetchedReleaseTagUnusable = false;
        updateAdminAutoVersionDisplay();
        if (snap.exists()) {
            const data = snap.data();
            taglineEl.value = data.tagline || "";
            descEl.value = data.description || "";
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

function normalizeReleaseTag(tag) {
    const raw = String(tag || "").trim();
    if (!raw || !isValidNumericVersion(raw)) return "";
    return "V." + raw.replace(/^[vV]\.?\s*/, "");
}

let fetchedReleaseVersion = "";
let fetchedReleaseRawTag = "";
let fetchedReleaseTagUnusable = false;

function updateAdminAutoVersionDisplay() {
    const autoVerEl = document.getElementById('admin-auto-version-value');
    if (!autoVerEl) return;
    const chosenVer = fetchedReleaseVersion || APP_VERSION;
    autoVerEl.innerText = fetchedReleaseVersion
        ? `${chosenVer} (من الإصدار المجلوب من GitHub)`
        : chosenVer;
}

function disarmPublishLiveBtn() {
    clearTimeout(publishArmedTimer);
    publishArmedTimer = null;
    if (!publishLiveReleaseBtn) return;
    if (publishLiveReleaseBtn.dataset.armed === "1") {
        publishLiveReleaseBtn.innerHTML = publishLiveReleaseBtn.dataset.origArmHtml || `${shineIcon('rocket')} اعتماد ونشر هذا الإصدار لكل الشباب الآن`;
        delete publishLiveReleaseBtn.dataset.origHtml;
    }
    publishLiveReleaseBtn.dataset.armed = "0";
    delete publishLiveReleaseBtn.dataset.armedUrl;
    delete publishLiveReleaseBtn.dataset.armedVersion;
    publishLiveReleaseBtn.style.background = "var(--xmas-gold)";
}

async function confirmFallbackVersionIfUnusableTag() {
    if (!fetchedReleaseVersion && fetchedReleaseTagUnusable) {
        return await shineConfirm(
            `رقم الإصدار المجلوب من GitHub (${fetchedReleaseRawTag || "بدون رقم"}) مش صالح، وهيتم المتابعة برقم الإصدار الحالي (${APP_VERSION}). متأكد إنك عايز تكمل؟`,
            { confirmText: 'متابعة', cancelText: 'إلغاء' }
        );
    }
    return true;
}

const siteApkUrlInputEl = document.getElementById('site-apk-url-input');
if (siteApkUrlInputEl) {
    siteApkUrlInputEl.addEventListener('input', () => {
        fetchedReleaseVersion = "";
        fetchedReleaseRawTag = "";
        fetchedReleaseTagUnusable = false;
        disarmPublishLiveBtn();
        updateAdminAutoVersionDisplay();
    });
}

const fetchGhReleaseBtn = document.getElementById('fetch-gh-release-btn');
if (fetchGhReleaseBtn) {
    fetchGhReleaseBtn.addEventListener('click', async () => {
        if (fetchGhReleaseBtn.disabled) return;
        disarmPublishLiveBtn();
        const repo = detectGithubRepoForAdmin();
        const urlEl = document.getElementById('site-apk-url-input');
        if (urlEl) {
            urlEl.value = `https://github.com/${repo}/releases/download/latest/SHINE.apk`;
        }
        setButtonLoading(fetchGhReleaseBtn, true, "جاري الجلب...");
        try {
            const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
                headers: { Accept: "application/vnd.github+json" }
            });
            if (!res.ok) throw new Error("تعذر الوصول لـ GitHub Releases");
            const rel = await res.json();
            const rawTag = String(rel.tag_name || "").trim();
            fetchedReleaseRawTag = rawTag;
            fetchedReleaseVersion = normalizeReleaseTag(rawTag);
            fetchedReleaseTagUnusable = !fetchedReleaseVersion;
            updateAdminAutoVersionDisplay();
            const notesEl = document.getElementById('site-apk-notes-input');
            if (notesEl && rel.body) {
                const alreadyFetchedThisTag = notesEl.dataset.fetchedTag === (rel.tag_name || "");
                if (!alreadyFetchedThisTag || !notesEl.value.trim()) {
                    notesEl.value = rel.body.trim();
                }
                notesEl.dataset.fetchedTag = rel.tag_name || "";
            }
            const chosenVer = fetchedReleaseVersion || APP_VERSION;
            if (!fetchedReleaseVersion) {
                alert(`تنبيه: رقم الإصدار المجلوب من GitHub (${rawTag || "بدون رقم"}) غير صالح أو مش رقمي، عشان كده التطبيق هيرجع للإصدار الحالي (${APP_VERSION}) عند الحفظ أو النشر.`);
            } else {
                alert(`تم جلب رابط آخر APK بنجاح (${rel.tag_name || "إصدار جديد"}) وملاحظات التحديث! عند الحفظ أو النشر سيتسجّل الإصدار (${chosenVer}).`);
            }
        } catch (e) {
            fetchedReleaseVersion = "";
            fetchedReleaseRawTag = "";
            fetchedReleaseTagUnusable = false;
            updateAdminAutoVersionDisplay();
            alert("تعذر جلب التحديث من GitHub: " + (e.message || e));
        } finally {
            setButtonLoading(fetchGhReleaseBtn, false);
        }
    });
}

async function checkApkUrlReachable(rawUrl) {
    const clean = String(rawUrl || '').trim();
    if (!clean || !isValidApkInputUrl(clean)) return false;

    let resolvedUrl = clean;
    try {
        resolvedUrl = new URL(clean, window.location.href).href;
    } catch {
        return false;
    }

    const fetchWithTimeout = async (url, options = {}) => {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 10000) : null;
        try {
            return await fetch(url, {
                cache: 'no-store',
                redirect: 'follow',
                ...options,
                signal: controller ? controller.signal : undefined
            });
        } finally {
            if (timer) clearTimeout(timer);
        }
    };

    try {
        const headRes = await fetchWithTimeout(resolvedUrl, { method: 'HEAD' });
        if (headRes.ok) return true;
        if (headRes.status === 405 || headRes.status === 403 || headRes.status === 501) {
            const getRes = await fetchWithTimeout(resolvedUrl, {
                method: 'GET',
                headers: { Range: 'bytes=0-0' }
            });
            try { getRes.body?.cancel?.(); } catch {}
            return getRes.ok || getRes.status === 206;
        }
        return false;
    } catch {
        // محاولة بديلة عبر GET خفيف
        try {
            const getRes = await fetchWithTimeout(resolvedUrl, {
                method: 'GET',
                headers: { Range: 'bytes=0-0' }
            });
            try { getRes.body?.cancel?.(); } catch {}
            if (getRes.ok || getRes.status === 206) return true;
            return false;
        } catch {
            // احتياطي لروابط GitHub Releases لو CORS منع الفحص المباشر
            const ghMatch = resolvedUrl.match(/^https:\/\/github\.com\/([^\/]+)\/([^\/]+)\/releases\/download\/([^\/]+)\/([^?#]+)/i);
            if (ghMatch) {
                try {
                    const [, owner, repo, rawTag, rawFile] = ghMatch;
                    const tag = decodeURIComponent(rawTag);
                    const fileName = decodeURIComponent(rawFile).toLowerCase();
                    const apiRes = await fetchWithTimeout(
                        `https://api.github.com/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`,
                        { method: 'GET', headers: { Accept: 'application/vnd.github+json' } }
                    );
                    if (!apiRes.ok) return false;
                    const rel = await apiRes.json();
                    const assets = Array.isArray(rel?.assets) ? rel.assets : [];
                    return assets.some(a =>
                        String(a?.name || '').toLowerCase() === fileName &&
                        (!a?.state || a.state === 'uploaded') &&
                        Number(a?.size || 0) > 0
                    );
                } catch {
                    return false;
                }
            }
            return false;
        }
    }
}

async function confirmVersionNotDowngrade(targetVersion, mode) {
    try {
        const snap = await getDoc(doc(db, "Settings", "SiteConfig"));
        if (!snap.exists()) return true;
        const s = snap.data() || {};
        const prevVer = String(
            mode === 'live'
                ? (s.liveVersion || s.apkVersion || '')
                : (s.draftVersion || s.liveVersion || s.apkVersion || '')
        ).trim();
        if (prevVer && isValidNumericVersion(prevVer) && !isVersionOutdated(prevVer, targetVersion)) {
            const label = mode === 'live' ? 'المنشور للشباب' : 'المحفوظ للتجربة';
            return await shineConfirm(
                `رقم الإصدار الحالي (${targetVersion}) مش أحدث من الإصدار ${label} حالياً (${prevVer}). متأكد إنك عايز تكمل؟`,
                { confirmText: 'متابعة', cancelText: 'إلغاء' }
            );
        }
    } catch {}
    return true;
}

const saveSiteConfigBtn = document.getElementById('save-site-config-btn');
if (saveSiteConfigBtn) {
    saveSiteConfigBtn.addEventListener('click', async () => {
        if (saveSiteConfigBtn.disabled) return;
        const tagline = (document.getElementById('site-tagline-input')?.value || "").trim();
        const description = (document.getElementById('site-desc-input')?.value || "").trim();
        const draftVersion = fetchedReleaseVersion || APP_VERSION;
        const draftApkUrl = (document.getElementById('site-apk-url-input')?.value || "").trim();
        const draftReleaseNotes = (document.getElementById('site-apk-notes-input')?.value || "").trim();
        const rawApiBase = (document.getElementById('site-api-base-input')?.value || "").trim();
        const apiBaseUrl = normalizeApiBaseUrl(rawApiBase);

        if (!draftApkUrl || !isValidApkInputUrl(draftApkUrl)) {
            return alert(APK_NOT_READY_MSG);
        }
        if (rawApiBase && !apiBaseUrl) {
            return alert("رابط خادم الـ Push يجب أن يبدأ بـ https:// أو http://");
        }

        setButtonLoading(saveSiteConfigBtn, true, "جاري فحص ملف النسخة...");
        try {
            const reachable = await checkApkUrlReachable(draftApkUrl);
            if (!reachable) {
                return alert(APK_NOT_READY_MSG);
            }
            const proceed = await confirmVersionNotDowngrade(draftVersion, 'draft');
            if (!proceed) return;

            await setDoc(doc(db, "Settings", "SiteConfig"), {
                tagline,
                description,
                draftVersion,
                draftApkUrl,
                draftReleaseNotes,
                draftReleaseNotesVersion: draftVersion,
                apiBaseUrl,
                draftUpdatedAt: new Date().toISOString()
            }, { merge: true });
            try {
                const freshSnap = await getDoc(doc(db, "Settings", "SiteConfig"));
                updateLiveStatusBox(freshSnap.exists() ? freshSnap.data() : null);
            } catch {}
            cachedSiteApiBaseUrl = apiBaseUrl;
            try {
                if (apiBaseUrl) localStorage.setItem('shine_api_base_url', apiBaseUrl);
                else localStorage.removeItem('shine_api_base_url');
                localStorage.removeItem('shine_site_config_cache');
            } catch {}
            alert(`تم حفظ الإصدار ${draftVersion} في وضع التجربة للقادة فقط! الشباب لن يروا هذا التحديث إلا بعد الضغط على (اعتماد ونشر لكل الشباب).`);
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
        const liveVersion = fetchedReleaseVersion || APP_VERSION;
        const liveApkUrl = (document.getElementById('site-apk-url-input')?.value || "").trim();
        const liveReleaseNotes = (document.getElementById('site-apk-notes-input')?.value || "").trim();
        const rawApiBase = (document.getElementById('site-api-base-input')?.value || "").trim();
        const apiBaseUrl = normalizeApiBaseUrl(rawApiBase);

        if (!liveApkUrl || !isValidApkInputUrl(liveApkUrl)) {
            return alert(APK_NOT_READY_MSG);
        }
        if (rawApiBase && !apiBaseUrl) {
            return alert("رابط خادم الـ Push يجب أن يبدأ بـ https:// أو http://");
        }

        if (publishLiveReleaseBtn.dataset.armed !== "1" || publishLiveReleaseBtn.dataset.armedUrl !== liveApkUrl || publishLiveReleaseBtn.dataset.armedVersion !== liveVersion) {
            setButtonLoading(publishLiveReleaseBtn, true, "جاري فحص ملف النسخة...");
            let reachable = false;
            let proceed = false;
            try {
                reachable = await checkApkUrlReachable(liveApkUrl);
                if (!reachable) {
                    return alert(APK_NOT_READY_MSG);
                }
                const allowFallback = await confirmFallbackVersionIfUnusableTag();
                if (!allowFallback) return;
                proceed = await confirmVersionNotDowngrade(liveVersion, 'live');
                if (!proceed) return;
            } finally {
                setButtonLoading(publishLiveReleaseBtn, false);
            }

            if (publishLiveReleaseBtn.dataset.armed !== "1") {
                publishLiveReleaseBtn.dataset.origArmHtml = publishLiveReleaseBtn.innerHTML;
            }
            publishLiveReleaseBtn.dataset.armed = "1";
            publishLiveReleaseBtn.dataset.armedUrl = liveApkUrl;
            publishLiveReleaseBtn.dataset.armedVersion = liveVersion;
            delete publishLiveReleaseBtn.dataset.origHtml;
            publishLiveReleaseBtn.innerHTML = `${shineIcon('rocket')} اضغط مرة تانية للتأكيد: نشر ${escapeHtml(liveVersion)} لكل الشباب الآن`;
            publishLiveReleaseBtn.style.background = "#4e8369";
            clearTimeout(publishArmedTimer);
            publishArmedTimer = setTimeout(() => {
                disarmPublishLiveBtn();
            }, 5000);
            return;
        }

        disarmPublishLiveBtn();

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
            alert(`تم اعتماد ونشر الإصدار ${liveVersion} لكل الشباب بنجاح! أصبح الآن متاحاً على صفحة التحميل الرسمية.`);
        } catch (e) {
            alert("خطأ أثناء النشر: " + e.message);
        } finally {
            setButtonLoading(publishLiveReleaseBtn, false);
        }
    });
}

async function refreshProofStorageStats() {
    const statsEl = document.getElementById('proof-storage-stats');
    if (!statsEl) return null;
    try {
        const res = await shineApiRequest('/api/admin/proofs/stats', { method: 'GET' });
        if (!res.ok || !res.data?.ok) {
            throw new Error(res.data?.error || res.error || 'تعذر تحميل إحصائيات الصور.');
        }
        const total = Number(res.data.total) || 0;
        const viewed = Number(res.data.viewed) || 0;
        const megabytes = (Number(res.data.totalBytes) || 0) / (1024 * 1024);
        statsEl.innerHTML = `الصور الموجودة: ${total}<br>اتقرأت: ${viewed}<br>الحجم: ${megabytes.toFixed(1)} ميجابايت`;
        return res.data;
    } catch (e) {
        statsEl.textContent = e?.message || 'تعذر تحميل إحصائيات الصور.';
        return null;
    }
}

async function refreshProofAdminRecords() {
    const listEl = document.getElementById('proof-admin-list');
    const creditsEl = document.getElementById('proof-cloudinary-credits');
    const staleCountEl = document.getElementById('proof-stale-count');
    if (!listEl || !creditsEl || !staleCountEl) return;

    const [listResult, usageResult] = await Promise.allSettled([
        shineApiRequest('/api/admin/proofs/list', { method: 'GET' }),
        shineApiRequest('/api/admin/proofs/usage', { method: 'GET' })
    ]);

    if (listResult.status === 'fulfilled' && listResult.value.ok && listResult.value.data?.ok) {
        const items = Array.isArray(listResult.value.data.items) ? listResult.value.data.items : [];
        items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        const newest = items.slice(0, 20);
        const staleCutoff = Date.now() - 25 * 24 * 60 * 60 * 1000;
        const staleCount = newest.filter(item =>
            !item.viewed && !item.deleted && toMillis(item.createdAt) > 0 && toMillis(item.createdAt) < staleCutoff
        ).length;
        staleCountEl.textContent = staleCount
            ? `فيه ${staleCount} صورة عدّى عليها ٢٥ يوم ومحدش فتحها`
            : '';
        staleCountEl.style.display = staleCount ? 'block' : 'none';
        listEl.innerHTML = newest.length ? newest.map(item => {
            const createdAtMs = toMillis(item.createdAt);
            const stale = !item.viewed && !item.deleted && createdAtMs > 0 && createdAtMs < staleCutoff;
            const status = item.deleted ? 'اتمسحت' : (item.viewed ? 'اتقرأت' : 'جديدة');
            const deleteButton = item.deleted
                ? ''
                : `<button type="button" class="proof-admin-delete-btn" data-proof-id="${escapeHtml(item.proofId)}" style="width:auto; padding:5px 9px; background:var(--xmas-danger); color:#f4efe2;">مسح</button>`;
            return `
                <div class="mini-task" style="flex-direction:column; align-items:stretch; gap:5px;">
                    <strong>${escapeHtml(item.childName || 'طفل')} — ${escapeHtml(item.team || 'بدون فريق')}</strong>
                    <small>${escapeHtml(getDateStr(item.createdAt) || 'غير محدد')} • ${(Number(item.bytes) / 1024 || 0).toFixed(1)} KB</small>
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                        <span>${status === 'اتمسحت' ? 'اتمسحت' : status}</span>
                        ${deleteButton}
                    </div>
                    ${stale ? '<strong style="color:var(--xmas-danger);">محدش فتحها — هتتمسح يوم ٣٠</strong>' : ''}
                </div>`;
        }).join('') : '<div class="empty-state">لا توجد صور إثبات مسجلة.</div>';
        listEl.querySelectorAll('.proof-admin-delete-btn').forEach(button => {
            button.addEventListener('click', () => deleteProofRecord(button));
        });
    } else {
        const failure = listResult.status === 'fulfilled'
            ? listResult.value.data?.error || 'تعذر تحميل قائمة الصور.'
            : listResult.reason?.message || 'تعذر تحميل قائمة الصور.';
        staleCountEl.style.display = 'none';
        listEl.textContent = failure;
    }

    if (usageResult.status === 'fulfilled' && usageResult.value.ok && usageResult.value.data?.ok) {
        const credits = usageResult.value.data.credits || {};
        const used = credits.used;
        const limit = credits.limit;
        const nearlyDepleted = Number(limit) > 0 && Number(used) > Number(limit) * 0.8;
        creditsEl.textContent = `الكريدت: ${used ?? '-'} من ${limit ?? '-'}${nearlyDepleted ? ' — قربت تخلص' : ''}`;
        creditsEl.style.color = nearlyDepleted ? 'var(--xmas-danger)' : '';
    } else {
        creditsEl.textContent = usageResult.status === 'fulfilled'
            ? usageResult.value.data?.error || 'تعذر تحميل رصيد Cloudinary.'
            : usageResult.reason?.message || 'تعذر تحميل رصيد Cloudinary.';
    }
}

async function deleteProofRecord(button) {
    if (!button || button.disabled) return;
    if (!(await shineConfirm('هيتمسح نهائياً. متأكد؟'))) return;
    setButtonLoading(button, true, 'جاري المسح...');
    try {
        const res = await shineApiRequest('/api/admin/proofs/purge', {
            method: 'POST',
            requireStepUp: true,
            body: { proofIds: [button.dataset.proofId] }
        });
        if (!res.ok || !res.data?.ok) {
            throw new Error(res.data?.error || 'تعذر مسح الصورة.');
        }
        await Promise.all([refreshProofStorageStats(), refreshProofAdminRecords()]);
    } catch (e) {
        alert(e?.message || 'تعذر مسح الصورة.');
    } finally {
        setButtonLoading(button, false);
    }
}

async function loadSuperUsage() {
    if (!superUsageContainer) return;
    superUsageContainer.innerHTML = SPINNER_HTML;

    const collectionsToMeasure = [
        "Children", "Submissions", "Tasks", "Teams", "Leaders",
        "StoreItems", "TeamStoreItems", "Purchases", "TeamPurchases",
        "Notifications", "LeaderNotifications", "Envelopes",
        "Archives", "Images_To_Delete", "Settings",
        "DeviceRequests", "AuditLogs", "ProofObjects"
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
        const countedCollections = ["Submissions", "Tasks", "Teams", "Leaders", "StoreItems", "TeamStoreItems", "Purchases", "TeamPurchases", "Notifications", "LeaderNotifications", "Envelopes", "Archives", "Images_To_Delete", "DeviceRequests", "AuditLogs", "ProofObjects"];
        const [counts, childrenSnap, notifDoc, submissionImages, pendingDevices] = await Promise.all([
            Promise.all(countedCollections.map(name => getCountFromServer(collection(db, name)))),
            getDocs(collection(db, "Children")),
            getDoc(doc(db, "Settings", "NotificationsStats")),
            getCountFromServer(query(collection(db, "Submissions"), where("proofKey", "!=", null))),
            getCountFromServer(query(collection(db, "DeviceRequests"), where("status", "==", "pending")))
        ]);
        counts.forEach(c => {
            const cnt = c.data().count;
            totalDocs += cnt;
            actualScanReads += Math.max(1, Math.ceil(cnt / 1000));
        });
        actualScanReads += Math.max(1, Math.ceil(submissionImages.data().count / 1000))
            + Math.max(1, Math.ceil(pendingDevices.data().count / 1000))
            + childrenSnap.size
            + 1;
        pendingDeleteImages = counts[countedCollections.indexOf("Images_To_Delete")].data().count;
        activeSubmissionImages = submissionImages.data().count;
        pendingSecurityCount = pendingDevices.data().count;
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

    let proofStorage = null;
    let usageFetchError = null;
    let pushServerInfo = null;
    try {
        const usageRes = await shineApiRequest('/api/usage', { method: 'GET' });
        if (!usageRes.ok) {
            usageFetchError = usageRes.error || 'تعذر جلب حالة الخادم';
        } else {
            proofStorage = usageRes.data?.proofStorage || null;
            pushServerInfo = usageRes.data?.push || null;
        }
    } catch (e) {
        usageFetchError = e?.message || 'تعذر الاتصال بالخادم';
    }

    let html = "";

    // --- بطاقة Firebase ---
    if (firebaseError) {
        html += `
            <div class="usage-card">
                <div class="usage-card-header">
                    <h4>${shineIcon('fire')} Firebase (Firestore)</h4>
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
                    <h4>${shineIcon('fire')} Firebase (Firestore - Spark)</h4>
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
                        (هذا الفحص استهلك ${scanReadsUsed} قراءة. طلبات الأجهزة المعلقة الآن: <strong>${pendingSecurityCount}</strong>).
                    </div>
                </div>
                <a class="usage-link" href="https://console.firebase.google.com/project/${encodeURIComponent(pushServerInfo?.projectId || firebaseConfig.projectId || 'e3dadi-e3dadi')}/usage" target="_blank" rel="noopener noreferrer">فتح تقرير استهلاك Firebase الرسمي ${shineIcon('external')}</a>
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
                <h4>${shineIcon('megaphone')} استهلاك الإشعارات (Notifications Usage)</h4>
                <span class="usage-badge ${fcmReady ? '' : 'warn'}">${fcmReady ? `FCM مجاني متصل ${shineIcon('check')}` : 'بانتظار مفتاح FCM'}</span>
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
                    الحسابات المربوطة بجهاز واحد: <strong>${lockedDevicesCount} / ${totalChildrenCount}</strong> ${shineIcon('lock')} • نسبة تغطية الإشعارات: <strong>${deviceCoveragePct.toFixed(0)}%</strong>
                </div>
            </div>
            <div class="usage-metric" style="margin-bottom:4px;">
                <div class="usage-metric-top">
                    <span>إجمالي إشعارات الـ Push المرسلة</span>
                    <strong>${totalPushSent} إشعار</strong>
                </div>
                <div class="usage-sub" style="line-height:1.8;">
                    ${shineIcon('user')} فردية: <strong>${individualSent}</strong> • ${shineIcon('castle')} جماعية (Topics مجانية): <strong>${groupSent}</strong><br>
                    ${shineIcon('gift')} هدايا: <strong>${giftCount}</strong> • ${shineIcon('warning')} خصومات: <strong>${deductionCount}</strong> • ${shineIcon('megaphone')} عامة: <strong>${generalCount}</strong><br>
                    ${shineIcon('bolt')} استهلاك قاعدة البيانات المرتبط بالإشعارات: <strong>${notifDbOps} عملية</strong> فقط (التذكير الأسبوعي المحلي يستهلك <strong>0</strong> عمليات ${shineIcon('check')})${notifStats.lastSentAt ? `<br>آخر إشعار: "${escapeHtml(notifStats.lastSentTitle || '')}" (${getRelativeTimeStr(notifStats.lastSentAt)})` : ''}
                </div>
            </div>
        </div>`;

    // --- بطاقة التخزين الخاص لإثباتات المهام ---
    const proofConfigured = Boolean(proofStorage?.configured);
    const maxBytesText = proofStorage?.maxUploadBytes ? formatBytes(proofStorage.maxUploadBytes) : '450 KB';
    const dailyQuotaText = proofStorage?.dailyChildQuota || 5;
    const backendLabel = proofStorage?.backend || (usageFetchError ? 'غير متاح' : 'unconfigured');

    html += `
        <div class="usage-card">
            <div class="usage-card-header">
                <h4>${shineIcon('server')} التخزين الخاص لإثباتات المهام</h4>
                <span class="usage-badge ${proofConfigured ? '' : 'warn'}">${proofConfigured ? `مفعل ومؤمّن ${shineIcon('check')}` : (usageFetchError ? 'تعذر الاتصال' : `غير مهيأ ${shineIcon('warning')}`)}</span>
            </div>
            <div class="usage-metric" style="margin-bottom:4px;">
                <div class="usage-metric-top">
                    <span>إثباتات المهام المسجلة حالياً</span>
                    <strong>${activeSubmissionImages} إثبات</strong>
                </div>
                <div class="usage-sub" style="line-height:1.8;">
                    ${usageFetchError
                        ? `تعذر قراءة حالة التخزين من الخادم: ${escapeHtml(usageFetchError)}`
                        : `نوع المخزن: <strong>${escapeHtml(backendLabel)}</strong> • الحد الأقصى للصورة: <strong>${escapeHtml(maxBytesText)}</strong> • الحصة اليومية للطفل: <strong>${dailyQuotaText}</strong> صور`}
                    <br>سجلات بانتظار التنظيف: <strong>${pendingDeleteImages}</strong>
                </div>
                <div class="usage-sub" style="line-height:1.8; margin-top:8px;">
                    <div id="proof-storage-stats">جاري تحميل إحصائيات الصور...</div>
                    <div style="display:flex; justify-content:flex-end;">
                        <button type="button" id="purge-viewed-proofs-btn" style="width:auto; margin-top:8px; background:var(--xmas-danger); color:#f4efe2;">امسح الصور اللي اتقرأت</button>
                    </div>
                    <div id="proof-storage-purge-result" style="margin-top:5px;"></div>
                    <div id="proof-cloudinary-credits" style="margin-top:10px;">جاري تحميل رصيد Cloudinary...</div>
                    <div id="proof-stale-count" style="display:none; color:var(--xmas-danger); margin-top:8px;"></div>
                    <div id="proof-admin-list" style="margin-top:8px;">جاري تحميل قائمة الصور...</div>
                </div>
            </div>
        </div>`;

    superUsageContainer.innerHTML = html;
    const purgeViewedProofsBtn = document.getElementById('purge-viewed-proofs-btn');
    if (purgeViewedProofsBtn) {
        purgeViewedProofsBtn.onclick = async () => {
            const stats = await refreshProofStorageStats();
            if (!stats) return;
            const viewed = Number(stats.viewed) || 0;
            if (!(await shineConfirm(`هيتحذف عدد ${viewed} صورة من التخزين نهائياً. متأكد؟`))) return;
            const resultEl = document.getElementById('proof-storage-purge-result');
            setButtonLoading(purgeViewedProofsBtn, true, 'جاري المسح...');
            if (resultEl) resultEl.textContent = '';
            try {
                const res = await shineApiRequest('/api/admin/proofs/purge', {
                    method: 'POST',
                    requireStepUp: true,
                    body: { mode: 'viewed' }
                });
                if (!res.ok || !res.data?.ok) {
                    throw new Error(res.data?.error || res.error || 'تعذر مسح الصور.');
                }
                await Promise.all([refreshProofStorageStats(), refreshProofAdminRecords()]);
                if (resultEl) resultEl.textContent = `اتمسح ${Number(res.data.deleted) || 0} صورة`;
            } catch (e) {
                if (resultEl) resultEl.textContent = e?.message || 'تعذر مسح الصور.';
            } finally {
                setButtonLoading(purgeViewedProofsBtn, false);
            }
        };
    }
    await Promise.all([refreshProofStorageStats(), refreshProofAdminRecords()]);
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
            const tasks = [checkLeaderNotifications(), updateLeaderPendingBadge(), loadLeaderIdentityData(true).then(() => renderIdentityBar())];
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
            const tasks = [updateSuperPendingBadge(), updateSuperSecurityRequestsBadge(), checkLeaderNotifications(), loadSuperIdentityData(true).then(() => renderIdentityBar())];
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
    btn.innerHTML = isOn ? `شغال ${shineIcon('check')}` : `متوقف ${shineIcon('minus')}`;
}

function syncPrefsUI() {
    setToggleBtnState(prefMasterToggle, shinePrefs.masterEnabled);
    setToggleBtnState(prefBgmToggle, shinePrefs.bgmEnabled);
    setToggleBtnState(prefBellToggle, shinePrefs.bellEnabled);
    setToggleBtnState(prefFxToggle, shinePrefs.fxEnabled);
    if (prefSnowToggle) {
        prefSnowToggle.classList.toggle('on', !!shinePrefs.snowEnabled);
        prefSnowToggle.innerHTML = shinePrefs.snowEnabled ? `شغال ${shineIcon('snowflake')}` : 'متوقف';
    }
    if (prefVibrationToggle) {
        const vibOn = shinePrefs.vibrationEnabled !== false;
        prefVibrationToggle.classList.toggle('on', vibOn);
        prefVibrationToggle.innerHTML = vibOn ? `شغال ${shineIcon('vibrate')}` : 'متوقف';
    }
    const btnFull = document.getElementById('anim-mode-full');
    const btnMed = document.getElementById('anim-mode-med');
    const btnOff = document.getElementById('anim-mode-off');
    const mode = shinePrefs.animationMode || 'full';
    if (btnFull) {
        btnFull.classList.toggle('on', mode === 'full');
        btnFull.style.background = mode === 'full' ? 'var(--xmas-green)' : 'var(--btn-secondary-bg)';
        btnFull.style.color = mode === 'full' ? '#f4efe2' : 'var(--btn-secondary-text)';
    }
    if (btnMed) {
        btnMed.classList.toggle('on', mode === 'medium');
        btnMed.style.background = mode === 'medium' ? 'var(--xmas-green)' : 'var(--btn-secondary-bg)';
        btnMed.style.color = mode === 'medium' ? '#f4efe2' : 'var(--btn-secondary-text)';
    }
    if (btnOff) {
        btnOff.classList.toggle('on', mode === 'off');
        btnOff.style.background = mode === 'off' ? 'var(--xmas-green)' : 'var(--btn-secondary-bg)';
        btnOff.style.color = mode === 'off' ? '#f4efe2' : 'var(--btn-secondary-text)';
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
            btn.style.color = isCurrent ? '#f4efe2' : 'var(--btn-secondary-text)';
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
            btn.style.color = isCurrent ? '#f4efe2' : 'var(--btn-secondary-text)';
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
    const isLoggedIn = Boolean(loginSection && loginSection.style.display === 'none');
    const isChildActive = Boolean(currentChildId && dashboardSection && dashboardSection.style.display !== 'none');
    const isLeaderActive = Boolean(isLoggedIn && currentUserRole === 'leader');
    document.querySelectorAll('.child-only-pref-card').forEach(el => {
        el.style.display = isChildActive ? 'flex' : 'none';
    });
    const prefsAccountHubCard = document.getElementById('prefs-account-hub-card');
    if (prefsAccountHubCard) {
        prefsAccountHubCard.style.display = (isChildActive || isLeaderActive) ? 'flex' : 'none';
    }
    const prefDeviceCard = document.getElementById('pref-device-card');
    if (prefDeviceCard) prefDeviceCard.style.display = isChildActive ? '' : 'none';
    const prefChangePwdCard = document.getElementById('pref-change-pwd-card');
    if (prefChangePwdCard) prefChangePwdCard.style.display = isChildActive ? '' : 'none';
    const isLeaderOrSuperActive = currentUserRole === 'leader' || currentUserRole === 'super';
    document.querySelectorAll('.leader-only-pref-card').forEach(el => {
        el.style.display = isLeaderOrSuperActive ? 'flex' : 'none';
    });
    document.querySelectorAll('.super-only-pref-card').forEach(el => {
        el.style.display = currentUserRole === 'super' ? 'flex' : 'none';
    });
    if (isChildActive) {
        syncChildReminderPrefsUI();
    }
}
syncPrefsUI();

async function loadChildAccountPrefsUI() {
    const isChildActive = Boolean(currentChildId && dashboardSection && dashboardSection.style.display !== 'none');
    const isLeaderActive = Boolean(loginSection && loginSection.style.display === 'none' && currentUserRole === 'leader');
    const nameEl = document.getElementById('pref-account-name');
    const teamLabelEl = document.getElementById('pref-account-team-label');
    const teamEl = document.getElementById('pref-account-team');
    const deviceCard = document.getElementById('pref-device-card');
    const changePwdCard = document.getElementById('pref-change-pwd-card');
    const lockEl = document.getElementById('pref-device-lock-status');
    const statusEl = document.getElementById('pref-pwd-status');
    const curPwdEl = document.getElementById('pref-current-pwd-input');
    const newPwdEl = document.getElementById('pref-new-pwd-input');
    const confirmPwdEl = document.getElementById('pref-confirm-pwd-input');

    if (deviceCard) deviceCard.style.display = isChildActive ? '' : 'none';
    if (changePwdCard) changePwdCard.style.display = isChildActive ? '' : 'none';

    if (isLeaderActive && !isChildActive) {
        if (nameEl) nameEl.innerText = currentLeaderName || '-';
        if (teamLabelEl) teamLabelEl.textContent = (!isLeaderAllTeams() && currentLeaderTeams.length > 1) ? 'الفرق' : 'الفريق';
        if (teamEl) teamEl.innerText = isLeaderAllTeams() ? 'كل الفرق' : (currentLeaderTeams.join('، ') || currentLeaderTeam || 'بدون فريق');
        return;
    }
    if (!currentChildId) return;

    if (nameEl) nameEl.innerText = currentChildName || '-';
    if (teamLabelEl) teamLabelEl.textContent = 'الفريق';
    if (teamEl) teamEl.innerText = currentChildTeam || 'بدون فريق';
    if (curPwdEl) curPwdEl.value = '';
    if (newPwdEl) newPwdEl.value = '';
    if (confirmPwdEl) confirmPwdEl.value = '';
    if (statusEl) {
        statusEl.innerText = '';
        statusEl.style.display = 'none';
    }

    if (lockEl) lockEl.innerHTML = currentChildDataCache?.deviceId ? `مربوط بهذا الجهاز ${shineIcon('lock')}` : `سيتم الربط تلقائياً ${shineIcon('check')}`;
}

document.getElementById('pref-change-pwd-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('pref-change-pwd-btn');
    const statusEl = document.getElementById('pref-pwd-status');
    if (!currentChildId || !btn || btn.disabled) return;
    const currentPassword = document.getElementById('pref-current-pwd-input')?.value || '';
    const newPassword = document.getElementById('pref-new-pwd-input')?.value || '';
    const confirmPassword = document.getElementById('pref-confirm-pwd-input')?.value || '';

    if (!currentPassword) {
        triggerHaptic('error');
        return alert("أدخل كلمة المرور الحالية أولاً.");
    }
    if (newPassword.length < 8) {
        triggerHaptic('error');
        return alert("كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.");
    }
    if (newPassword !== confirmPassword) {
        triggerHaptic('error');
        return alert("كلمتا المرور غير متطابقتين!");
    }
    if (currentPassword === newPassword) {
        triggerHaptic('warning');
        return alert("كلمة المرور الجديدة مطابقة للحالية!");
    }

    setButtonLoading(btn, true, "جاري تحديث كلمة المرور...");
    try {
        const res = await shineApiRequest('/api/auth/change-password', {
            method: 'POST',
            body: { currentPassword, newPassword }
        });
        if (!res.ok) {
            triggerHaptic('error');
            return alert(res.error || "تعذر تغيير كلمة المرور.");
        }
        await vaultRememberPassword(currentUserUsername, currentUserRole || 'child', currentChildName || currentUserUsername, newPassword);
        triggerHaptic('celebration');
        ShineAudio.playTaskSuccess(true);
        if (document.getElementById('pref-current-pwd-input')) document.getElementById('pref-current-pwd-input').value = '';
        if (document.getElementById('pref-new-pwd-input')) document.getElementById('pref-new-pwd-input').value = '';
        if (document.getElementById('pref-confirm-pwd-input')) document.getElementById('pref-confirm-pwd-input').value = '';
        if (statusEl) {
            statusEl.innerHTML = `${shineIcon('check')} تم تغيير كلمة المرور بنجاح! سيعاد تسجيل الدخول...`;
            statusEl.style.display = 'block';
        }
        alert("تم تغيير كلمة المرور بنجاح! من فضلك سجل الدخول بكلمة المرور الجديدة.");
        if (preferencesModal && preferencesModal.style.display === 'flex') {
            closeShineModal(preferencesModal, () => logoutUser());
        } else {
            await logoutUser();
        }
    } catch (e) {
        triggerHaptic('error');
        alert("تعذر تغيير كلمة المرور: " + (e?.message || "حاول مرة أخرى"));
    } finally {
        setButtonLoading(btn, false);
    }
});

window.showPrefsHub = function() {
    ensureChildRemindersCompleteBeforeExit(() => {
        const prefsBody = preferencesModal?.querySelector('.fullpage-modal-body');
        if (preferencesModal && preferencesModal.style.display === 'flex') {
            saveCurrentScrollView();
        }
        clearAllPressedStates(true);
        const hub = document.getElementById('prefs-hub');
        if (hub) hub.style.display = 'flex';
        document.querySelectorAll('#preferences-modal .prefs-subview').forEach(el => {
            el.style.display = 'none';
        });
        if (prefsBody) restoreScrollFor('prefs-hub', prefsBody);
    });
};

window.openPrefsSubView = function(subId) {
    const prefsBody = preferencesModal?.querySelector('.fullpage-modal-body');
    if (preferencesModal && preferencesModal.style.display === 'flex') {
        saveCurrentScrollView();
    }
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
    else if (subId === 'prefs-sub-supername') {
        const inputEl = document.getElementById('super-name-input');
        const statusEl = document.getElementById('super-name-status');
        if (inputEl) inputEl.value = getSuperDisplayName();
        if (statusEl) statusEl.textContent = '';
    }
    if (prefsBody) restoreScrollFor(subId, prefsBody);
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
    else checkMandatoryUpdate();
});
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (isForceUpdateVisible()) {
        shakeForceUpdateCard();
        return;
    }
    if (forceUpdateLoginMode && !currentUserRole) {
        forceUpdateLoginMode = false;
        showForceUpdateOverlay();
        shakeForceUpdateCard();
        return;
    }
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
    if (weeklyModal && weeklyModal.style.display === 'flex') return;
    const closableModalIds = [
        'shine-time-picker-modal',
        'admin-leader-devices-modal',
        'step-up-2fa-modal',
        'picker-modal',
        'account-change-request-modal',
        'device-lock-modal',
        'child-profile-modal',
        'preferences-modal',
        'task-modal',
        'store-modal',
        'my-inventory-modal',
        'team-zone-modal',
        'leaderboard-modal',
        'notif-modal',
        'leader-notif-modal',
        'team-pick-modal',
        'identity-names-modal',
        'points-modal',
        'env-modal'
    ];
    for (const id of closableModalIds) {
        const el = document.getElementById(id);
        if (el && el.style.display === 'flex') {
            if (id === 'shine-time-picker-modal') {
                if (typeof activeShineTimePickerCleanup === 'function') activeShineTimePickerCleanup();
                else el.style.display = 'none';
            } else if (id === 'task-modal') {
                closeTaskModalCleanly();
            } else if (id === 'preferences-modal') {
                ensureChildRemindersCompleteBeforeExit(() => closeShineModal(el));
            } else if (id === 'identity-names-modal') {
                closeIdentityNamesModal();
            } else if (id === 'picker-modal') {
                closeShineModal(el);
                resolveActivePicker(null);
            } else {
                closeShineModal(el);
            }
            break;
        }
    }
});

// معالجة زر الرجوع الفعلي في الأندرويد لحماية نافذة التذكير الإلزامية ونقاط التنقل والخروج
if (window.Capacitor?.Plugins?.App?.addListener) {
    try {
        window.Capacitor.Plugins.App.addListener('appStateChange', (state) => {
            if (state?.isActive) checkMandatoryUpdate();
        });
        window.Capacitor.Plugins.App.addListener('backButton', () => {
            if (isForceUpdateVisible()) {
                shakeForceUpdateCard();
                return;
            }
            if (forceUpdateLoginMode && !currentUserRole) {
                forceUpdateLoginMode = false;
                showForceUpdateOverlay();
                shakeForceUpdateCard();
                return;
            }
            if (document.getElementById('leader-section')?.classList.contains('layout-edit') || document.getElementById('super-admin-section')?.classList.contains('layout-edit')) { endLayoutEdit(); return; }
            const proofLb = document.getElementById('proof-lightbox');
            if (proofLb && proofLb.style.display === 'flex') { closeProofImageLightbox(); return; }
            if (customAlertModal && customAlertModal.style.display === 'flex') {
                const cancelBtn = document.getElementById('custom-alert-cancel-btn');
                if (cancelBtn && cancelBtn.style.display !== 'none') cancelBtn.click();
                else closeShineModal(customAlertModal);
                return;
            }
            const envPopup = document.getElementById('envelope-popup-modal');
            if (envPopup && envPopup.style.display === 'flex') {
                triggerHaptic('envelopeShake', true);
                const envCard = document.getElementById('env-modal-card');
                if (envCard) {
                    envCard.classList.remove('env-attention-shake');
                    void envCard.offsetWidth;
                    envCard.classList.add('env-attention-shake');
                }
                return;
            }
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
            const stepUp2FaModalEl = document.getElementById('step-up-2fa-modal');
            if (stepUp2FaModalEl && stepUp2FaModalEl.style.display === 'flex') {
                closeShineModal(stepUp2FaModalEl);
                return;
            }
            const taskModalEl = document.getElementById('task-modal');
            if (taskModalEl && taskModalEl.style.display === 'flex') {
                closeTaskModalCleanly();
                return;
            }
            if (preferencesModal && preferencesModal.style.display === 'flex') {
                const openSub = Array.from(document.querySelectorAll('#preferences-modal .prefs-subview')).find(s => s.style.display !== 'none');
                if (openSub) {
                    window.showPrefsHub();
                    return;
                }
                ensureChildRemindersCompleteBeforeExit(() => closeShineModal(preferencesModal));
                return;
            }
            const otherModalIds = ['admin-leader-devices-modal', 'picker-modal', 'team-pick-modal', 'identity-names-modal', 'points-modal', 'account-change-request-modal', 'device-lock-modal', 'child-profile-modal', 'store-modal', 'my-inventory-modal', 'team-zone-modal', 'leaderboard-modal', 'notif-modal', 'leader-notif-modal', 'env-modal'];
            for (const id of otherModalIds) {
                const el = document.getElementById(id);
                if (el && el.style.display === 'flex') {
                    if (id === 'identity-names-modal') closeIdentityNamesModal();
                    else if (id === 'picker-modal') {
                        closeShineModal(el);
                        resolveActivePicker(null);
                    }
                    else closeShineModal(el);
                    return;
                }
            }
            const leaderHub = document.getElementById('leader-hub');
            const leaderSec = document.getElementById('leader-section');
            if (leaderSec && leaderSec.style.display !== 'none' && leaderHub && leaderHub.style.display === 'none') {
                window.showLeaderHub();
                return;
            }
            const superHub = document.getElementById('super-hub');
            const superSec = document.getElementById('super-admin-section');
            if (superSec && superSec.style.display !== 'none' && superHub && superHub.style.display === 'none') {
                window.showSuperHub();
                return;
            }
            confirmExitShineApp();
        });
    } catch {}
}

// تفعيل روابط ومشاركات صفحة التحميل وبوابة التطبيق
bindScrollMemoryListeners();
initPortalLinks();
const verTagEl = document.getElementById('app-version-tag');
if (verTagEl) verTagEl.innerText = "الإصدار " + APP_VERSION;
const autoVerTagEl = document.getElementById('admin-auto-version-value');
if (autoVerTagEl) autoVerTagEl.innerText = APP_VERSION;
checkMandatoryUpdate();
startForceUpdateInterval();


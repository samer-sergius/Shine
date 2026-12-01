import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore, collection, getDocs, getDoc, addDoc, doc, updateDoc, increment, deleteDoc, query, where, writeBatch, arrayUnion, setDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCPEMHuhGLlu-cFY8rbLRDni58dZcSjik",
    authDomain: "e3dadi-e3dadi.firebaseapp.com",
    projectId: "e3dadi-e3dadi",
    storageBucket: "e3dadi-e3dadi.firebasestorage.app",
    messagingSenderId: "503442611444",
    appId: "1:503442611444:web:19853f050ca70c763312a1"
};
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const CLOUDINARY_CLOUD_NAME = "oiogzcfg";
const CLOUDINARY_UPLOAD_PRESET = "e3dadi_preset"; 

// --- نظام الرسايل المخصص ---
const customAlertModal = document.getElementById('custom-alert-modal');
const customAlertMsg = document.getElementById('custom-alert-msg');
const customAlertBtn = document.getElementById('custom-alert-ok-btn');

window.alert = function(message) {
    customAlertMsg.innerText = message;
    customAlertModal.style.display = 'flex';
    const cancelBtn = document.getElementById('custom-alert-cancel-btn');
    if (cancelBtn) cancelBtn.style.display = 'none'; // إخفاء زرار الإلغاء
};
customAlertBtn.addEventListener('click', () => { customAlertModal.style.display = 'none'; });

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
function calculateLevel(xp) {
    const level = Math.floor(xp / 100) + 1;
    const progress = (xp % 100);
    return { level, progress };
}

function getDateStr(ts) {
    if(!ts) return '';
    return ts.toDate().toLocaleString('ar-EG');
}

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
    const snap = await getDoc(doc(db, "Settings", "Config"));
    if (snap.exists() && snap.data().superAdminPin) superAdminPin = snap.data().superAdminPin;
}
loadSettings();

// --- 2. الإشعارات والأرشيف والتنظيف ---
async function createNotification(childId, message) {
    const coll = collection(db, "Notifications");
    await addDoc(coll, { childId, message, read: false, timestamp: new Date() });
    const q = query(coll, where("childId", "==", childId));
    const snap = await getDocs(q);
    let notifs = [];
    snap.forEach(d => notifs.push({ id: d.id, ...d.data() }));
    if (notifs.length > 15) {
        notifs.sort((a, b) => a.timestamp.toDate() - b.timestamp.toDate());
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
        notifs.sort((a, b) => a.timestamp.toDate() - b.timestamp.toDate());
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
    const now = new Date();
    const sSnap = await getDocs(collection(db, "Submissions"));
    for (const d of sSnap.docs) {
        const data = d.data();
        if(!data.timestamp) continue;
        const timestamp = data.timestamp.toDate();
        const diffDays = (now - timestamp) / (1000 * 60 * 60 * 24);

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
            const diffHours = (now - timestamp) / (1000 * 60 * 60);
            if (diffHours > 24) {
                if (data.photoURL) await addDoc(collection(db, "Images_To_Delete"), { url: data.photoURL, timestamp: new Date() });
                await deleteDoc(d.ref);
            }
        }
    }
    const aSnap = await getDocs(collection(db, "Archives"));
    for (const d of aSnap.docs) {
        const diffDays = (now - d.data().timestamp.toDate()) / (1000 * 60 * 60 * 24);
        if (diffDays > 7) await deleteDoc(d.ref);
    }
}

async function checkEnvelopes() {
    const q = query(collection(db, "Envelopes"), where("childId", "==", currentChildId), where("read", "==", false));
    const snap = await getDocs(q);
    if (snap.size > 0) { envBadge.innerText = snap.size; envBadge.style.display = 'block'; } else { envBadge.style.display = 'none'; }
}

envBtn.addEventListener('click', async () => {
    envModal.style.display = 'flex'; envList.innerHTML = "<p>جاري التحميل...</p>";
    const q = query(collection(db, "Envelopes"), where("childId", "==", currentChildId));
    const snap = await getDocs(q);
    let envs = []; snap.forEach(d => envs.push({ id: d.id, ...d.data() }));
    envs.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());
    
    envList.innerHTML = envs.length === 0 ? "<p>مفيش ظروف جديدة.</p>" : "";
    envs.forEach(e => {
        let typeTxt = e.type === 'xp' ? "نجوم 🌟" : "شوكولاتة 🍫";
        let color = e.amount > 0 ? '#2ed573' : '#ff4757';
        envList.innerHTML += `
            <div class="env-item ${e.read ? 'read' : 'unread'}">
                <h4 style="margin:0 0 5px 0; color:${color};">${e.amount > 0 ? '+' : ''}${e.amount} ${typeTxt}</h4>
                <p style="margin:0 0 5px 0; font-size:14px;">رسالة من القائد: ${e.message}</p>
                <small style="color:#888;">${getDateStr(e.timestamp)}</small>
            </div>`;
    });
    const batch = writeBatch(db);
    snap.forEach(d => { if (!d.data().read) { batch.update(d.ref, { read: true }); } });
    await batch.commit(); envBadge.style.display = 'none';
});
closeEnvBtn.addEventListener('click', () => envModal.style.display = 'none');


// --- 3. تسجيل الدخول ---
document.getElementById('admin-toggle-btn').addEventListener('click', () => {
    const area = document.getElementById('admin-pin-area');
    area.style.display = area.style.display === 'none' ? 'block' : 'none';
});

window.attemptAdminLogin = async (type) => {
    const pin = document.getElementById('admin-pin-input').value;
    if (!pin) return alert("ادخل الكود!");
    
    if (type === 'super' && pin === superAdminPin) {
        loginSuperAdmin();
    } else if (type === 'leader') {
        if (pin === "104026") {
            currentLeaderTeam = "All";
            loginLeader();
        } else {
            const snap = await getDocs(query(collection(db, "Leaders"), where("pin", "==", pin)));
            if (!snap.empty) {
                currentLeaderTeam = snap.docs[0].data().team || "All";
                loginLeader();
            } else {
                alert("كود غير صحيح!");
            }
        }
    } else {
        alert("كود غير صحيح!");
    }
};

async function autoLogin() {
    const session = JSON.parse(localStorage.getItem('shine_session'));
    if (!session) return;
    
    if (session.role === 'child') {
        currentChildId = session.data.id;
        const snap = await getDoc(doc(db, "Children", currentChildId));
        if (snap.exists()) { populateChildData(snap.data()); showSection('dashboard'); loadChildTasks(); checkUnreadNotifications(); checkEnvelopes(); }
    } else if (session.role === 'leader') {
        currentLeaderTeam = session.data.team;
        loginLeader();
    } else if (session.role === 'super') {
        loginSuperAdmin();
    }
}
window.addEventListener('load', autoLogin);

async function loginChild(pin) {
    loginBtn.innerText = "جاري التحقق..."; loginBtn.disabled = true; errorMsg.style.display = 'none';
    try {
        const querySnapshot = await getDocs(collection(db, "Children"));
        let foundChild = null;
        querySnapshot.forEach((doc) => { if (String(doc.data().pin) === String(pin)) { foundChild = doc.data(); currentChildId = doc.id; } });
        
        if (foundChild) {
            saveSession('child', { id: currentChildId });
            await updateDoc(doc(db, "Children", currentChildId), { lastLogin: new Date() });
            populateChildData(foundChild);
            showSection('dashboard'); loadChildTasks(); checkUnreadNotifications(); checkEnvelopes();
        } else {
            errorMsg.innerText = "الرقم السري غير موجود!"; errorMsg.style.display = 'block';
        }
    } catch (error) { alert("خطأ: " + error.message); } 
    finally { loginBtn.innerText = "دخول (Login)"; loginBtn.disabled = false; }
}

function populateChildData(data) {
    currentChildName = data.name; currentChildTeam = data.team || "بدون فريق";
    welcomeName.innerText = `أهلاً بك يا ${data.name}!`;
    const xp = data.xp || 0; currentChildCoins = data.coins || 0;
    const { level, progress } = calculateLevel(xp);
    xpValue.innerText = xp; coinsValue.innerText = currentChildCoins; levelValue.innerText = level;
    progressBar.style.width = `${progress}%`;
    document.getElementById('xp-needed').innerText = `فاضل ${100 - progress} 🌟 للمستوى ${level + 1}`;
    
    if (currentChildTeam !== "بدون فريق") {
        getDocs(query(collection(db, "Teams"), where("name", "==", currentChildTeam))).then(snap => {
            if (!snap.empty) { 
                currentChildTeamId = snap.docs[0].id; 
                currentTeamCoins = snap.docs[0].data().teamCoins || 0; 
                childLeaderName.innerText = `${snap.docs[0].data().leaderName || "غير محدد"} (فريق: ${currentChildTeam})`; 
            }
        });
    } else {
        childLeaderName.innerText = "لا يوجد فريق";
    }
}

loginBtn.addEventListener('click', () => loginChild(pinInput.value.trim()));

window.logoutUser = () => {
    customAlertMsg.innerText = "متأكد إنك عايز تسجل خروجك؟";
    customAlertModal.style.display = 'flex';

    const okBtn = document.getElementById('custom-alert-ok-btn');
    const oldOkBtn = okBtn.cloneNode(true); // عشان نمسح أي أوامر قديمة
    okBtn.parentNode.replaceChild(oldOkBtn, okBtn);

    let cancelBtn = document.getElementById('custom-alert-cancel-btn');
    if (!cancelBtn) {
        cancelBtn = document.createElement('button');
        cancelBtn.id = 'custom-alert-cancel-btn';
        cancelBtn.innerText = 'إلغاء';
        cancelBtn.style.cssText = 'background:#555; margin-top:10px; color:white; border:none; padding:12px; border-radius:12px; width:100%; font-weight:bold;';
        oldOkBtn.parentNode.appendChild(cancelBtn);
    }
    cancelBtn.style.display = 'block';

    oldOkBtn.onclick = () => {
        clearSession();
        location.reload();
    };
    cancelBtn.onclick = () => {
        customAlertModal.style.display = 'none';
        cancelBtn.style.display = 'none';
    };
};
document.getElementById('logout-btn').addEventListener('click', logoutUser);
document.getElementById('leader-logout-btn').addEventListener('click', logoutUser);
document.getElementById('super-logout-btn').addEventListener('click', logoutUser);

function showSection(section) {
    loginSection.style.display = 'none'; dashboardSection.style.display = 'none'; leaderSection.style.display = 'none'; superAdminSection.style.display = 'none';
    if (section === 'dashboard') dashboardSection.style.display = 'block';
    if (section === 'leader') leaderSection.style.display = 'block';
    if (section === 'super') superAdminSection.style.display = 'block';
}


// --- 4. لوحة الطفل (المهام والمتجر) ---
async function checkUnreadNotifications() {
    const q = query(collection(db, "Notifications"), where("childId", "==", currentChildId), where("read", "==", false));
    const snapshot = await getDocs(q);
    if (snapshot.size > 0) { notifBadge.innerText = snapshot.size; notifBadge.style.display = 'block'; } else { notifBadge.style.display = 'none'; }
}

notifBtn.addEventListener('click', async () => {
    notifModal.style.display = 'flex'; notifList.innerHTML = "<p>جاري التحميل...</p>";
    const q = query(collection(db, "Notifications"), where("childId", "==", currentChildId));
    const snapshot = await getDocs(q);
    let notifs = []; snapshot.forEach(doc => notifs.push({ id: doc.id, ...doc.data() }));
    notifs.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());
    notifList.innerHTML = notifs.length === 0 ? "<p>مفيش إشعارات.</p>" : "";
    notifs.forEach(n => {
        const div = document.createElement('div'); div.className = `notif-item ${n.read ? 'read' : 'unread'}`;
        div.innerHTML = `<p>${n.message}</p><small>${getDateStr(n.timestamp)}</small>`;
        notifList.appendChild(div);
    });
    const batch = writeBatch(db);
    snapshot.forEach(doc => { if (!doc.data().read) { batch.update(doc.ref, { read: true }); } });
    await batch.commit(); notifBadge.style.display = 'none';
});
closeNotifBtn.addEventListener('click', () => notifModal.style.display = 'none');

async function loadChildTasks() {
    tasksContainer.innerHTML = "<p>جاري تحميل المهام...</p>";
    const today = new Date(); today.setHours(0,0,0,0);
    const qSub = query(collection(db, "Submissions"), where("childId", "==", currentChildId));
    const subSnap = await getDocs(qSub);
    let completedToday = {};
    
    subSnap.forEach(d => {
        const data = d.data();
        if (data.timestamp && data.timestamp.toDate() >= today) completedToday[data.taskName] = data.status;
    });

    const querySnapshot = await getDocs(collection(db, "Tasks"));
    tasksContainer.innerHTML = "";
    const dateStr = getTodayDateString();
    const dayOfWeek = new Date().getDay();
    let hasTasks = false;

    querySnapshot.forEach((doc) => {
        const data = doc.data(); let showTask = false;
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
            card.innerHTML = `<div style="text-align: right;"><span class="task-name" style="font-weight:bold;">${data.name}</span><br><small style="color:#888;">+${data.xp} نجوم 🌟 | +${data.coins} شوكولاتة 🍫</small></div>${buttonHtml}`;
            
            card.querySelector('.task-btn').addEventListener('click', () => {
                if (isCompleted && submissionStatus !== 'rejected') return;
                selectedTaskId = doc.id; selectedTaskName = data.name; selectedTaskXp = data.xp; selectedTaskCoins = data.coins;
                modalTaskName.innerText = selectedTaskName; taskModal.style.display = 'flex';
            });
            tasksContainer.appendChild(card);
        }
    });
    if (!hasTasks) tasksContainer.innerHTML = "<p>مفيش مهام متاحة ليك النهاردة.</p>";
}

closeModalBtn.addEventListener('click', () => { taskModal.style.display = 'none'; photoInput.value = ''; });
submitTaskBtn.addEventListener('click', async () => {
    const file = photoInput.files[0];
    if (!file) return alert("لازم ترفع صورة!");
    submitTaskBtn.innerText = "جاري الرفع..."; submitTaskBtn.disabled = true;
    try {
        const formData = new FormData(); formData.append("file", file); formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET); formData.append("folder", "e3dadi_proofs");
        const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, { method: "POST", body: formData });
        if (!response.ok) throw new Error("فشل الرفع");
        const data = await response.json();
        await addDoc(collection(db, "Submissions"), { childId: currentChildId, childName: currentChildName, team: currentChildTeam, taskName: selectedTaskName, xpReward: selectedTaskXp, coinsReward: selectedTaskCoins, photoURL: data.secure_url, status: "pending", timestamp: new Date(), warningSent: false });
        await createNotification(currentChildId, `تم رفع صورة مهمة (${selectedTaskName}). ⏳`);
        await createLeaderNotification(`الطفل ${currentChildName} رفع صورة لمهمة (${selectedTaskName}).`, currentChildTeam);
        alert("عاش! الصورة اترفعت."); taskModal.style.display = 'none'; photoInput.value = ''; checkUnreadNotifications(); loadChildTasks();
    } catch (error) { alert("حصل خطأ: " + error.message); } 
    finally { submitTaskBtn.innerText = "إرسال للقائد"; submitTaskBtn.disabled = false; }
});

storeBtn.addEventListener('click', async () => {
    storeModal.style.display = 'flex';
    storeItemsContainer.innerHTML = "<p>جاري التحميل...</p>";
    try {
        const childSnap = await getDoc(doc(db, "Children", currentChildId));
        if (childSnap.exists()) { currentChildCoins = childSnap.data().coins || 0; coinsValue.innerText = currentChildCoins; }
        storeCoinsValue.innerText = currentChildCoins;
        const q = await getDocs(collection(db, "StoreItems"));
        storeItemsContainer.innerHTML = q.empty ? "<p>السوق فاضي حالياً.</p>" : "";
        q.forEach(docSnap => {
            const data = docSnap.data();
            const div = document.createElement('div'); div.className = 'store-card';
            div.innerHTML = `<span>${data.name} - ${data.price} شوكولاتة 🍫</span><button class="buy-btn" onclick="buyItem('${docSnap.id}', '${data.name}', ${data.price})">شراء</button>`;
            storeItemsContainer.appendChild(div);
        });
    } catch(e) { storeItemsContainer.innerHTML = "<p>خطأ: " + e.message + "</p>"; }
});
closeStoreBtn.addEventListener('click', () => storeModal.style.display = 'none');

window.buyItem = async (itemId, itemName, price) => {
    if(!confirm(`شراء ${itemName} بـ ${price} شوكولاتة؟`)) return;
    if(currentChildCoins < price) return alert("معكش شوكولاتة كفاية!");
    try {
        await updateDoc(doc(db, "Children", currentChildId), { coins: increment(-price) });
        await addDoc(collection(db, "Purchases"), { childId: currentChildId, childName: currentChildName, itemName: itemName, price: price, timestamp: new Date(), delivered: false });
        await createNotification(currentChildId, `مبروك! اشتريت ${itemName}. تقدر تلاقيه في المستودع. 🎁`);
        await createLeaderNotification(`الطفل ${currentChildName} اشترى ${itemName} من السوق الشخصي.`, currentChildTeam);
        alert("تم الشراء!"); currentChildCoins -= price; coinsValue.innerText = currentChildCoins; storeCoinsValue.innerText = currentChildCoins; storeModal.style.display = 'none'; checkUnreadNotifications();
    } catch (error) { alert("خطأ: " + error.message); }
};

donateBtn.addEventListener('click', async () => {
    const amount = parseInt(donateInput.value);
    if (isNaN(amount) || amount <= 0) return alert("اكتب عدد شوكولاتة صحيح!");
    if (amount > currentChildCoins) return alert("معكش شوكولاتة كفاية!");
    if(!confirm(`تتبرع بـ ${amount} شوكولاتة للفريق؟`)) return;
    try {
        await updateDoc(doc(db, "Children", currentChildId), { coins: increment(-amount) });
        await updateDoc(doc(db, "Teams", currentChildTeamId), { teamCoins: increment(amount) });
        currentChildCoins -= amount; currentTeamCoins += amount;
        coinsValue.innerText = currentChildCoins; teamCoinsValue.innerText = currentTeamCoins; donateInput.value = "";
        await createLeaderNotification(`الطفل ${currentChildName} تبرع بـ ${amount} شوكولاتة للفريق.`, currentChildTeam);
        alert("عاش! شكراً لتبرعك للفريق. ❤️");
    } catch (error) { alert("خطأ: " + error.message); }
});


// --- 5. تصويت سوق الفريق والمستودعات ---
window.voteTeamPurchase = async (purchaseId, vote) => {
    try {
        const purchaseRef = doc(db, "TeamPurchases", purchaseId);
        const pSnap = await getDoc(purchaseRef);
        if (!pSnap.exists()) return;
        const pData = pSnap.data();

        if (vote) {
            await updateDoc(purchaseRef, { votes: arrayUnion(currentChildId) });
            const updatedPSnap = await getDoc(purchaseRef);
            const currentVotes = updatedPSnap.data().votes.length;
            const teamMembers = await getDocs(query(collection(db, "Children"), where("team", "==", pData.teamName)));
            const totalMembers = teamMembers.size;

            if (currentVotes >= totalMembers) {
                await updateDoc(purchaseRef, { status: "approved" });
                await updateDoc(doc(db, "Teams", pData.teamId), { teamCoins: increment(-pData.price) });
                await createLeaderNotification(`فريق ${pData.teamName} اشترى ${pData.itemName}.`, pData.teamName);
                for (const member of teamMembers.docs) {
                     await createNotification(member.id, `مبروك! تمت الموافقة على شراء ${pData.itemName} للفريق. 🎁`);
                }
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
    } catch (e) { alert("خطأ: " + e.message); }
};

window.buyTeamItem = async (itemId, itemName, price) => {
    if(currentTeamCoins < price) return alert("حصالة الفريق مفيهاش شوكولاتة كفاية!");
    if(!confirm(`متأكد إنك عايز تطلب شراء ${itemName} للفريق كله؟`)) return;
    try {
        const purchaseRef = await addDoc(collection(db, "TeamPurchases"), {
            teamId: currentChildTeamId, teamName: currentChildTeam, itemName: itemName, price: price,
            boughtBy: currentChildName, boughtById: currentChildId,
            votes: [currentChildId], status: "voting", delivered: false, timestamp: new Date()
        });
        const teamMembers = await getDocs(query(collection(db, "Children"), where("team", "==", currentChildTeam)));
        for (const member of teamMembers.docs) {
            if (member.id !== currentChildId) {
                await createNotification(member.id, `طلب شراء جديد للفريق: ${itemName} بـ ${price} شوكولاتة. محتاج موافقتك!`);
            }
        }
        await createLeaderNotification(`الطفل ${currentChildName} طلب شراء جماعي: ${itemName} لفريق ${currentChildTeam}.`, currentChildTeam);
        alert("تم إرسال الطلب!");
        teamZoneBtn.click(); 
    } catch (error) { alert("خطأ: " + error.message); }
};

myInventoryBtn.addEventListener('click', async () => {
    myInventoryModal.style.display = 'flex'; myInventoryList.innerHTML = "<p>جاري التحميل...</p>";
    const q = query(collection(db, "Purchases"), where("childId", "==", currentChildId));
    const snap = await getDocs(q);
    let purchases = []; snap.forEach(d => purchases.push(d.data()));
    purchases.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());
    
    myInventoryList.innerHTML = purchases.length === 0 ? "<p>مستودعك فاضي.</p>" : "";
    purchases.forEach(p => {
        let statusText = p.delivered ? "✅ تم التسليم" : "⚠️ تواصل مع القائد بسرعة خليه يسلمك هديتك";
        myInventoryList.innerHTML += `
            <div class="inventory-item">
                <h4>${p.itemName}</h4>
                <small>${getDateStr(p.timestamp)}</small>
                <p style="color:${p.delivered ? '#2ed573' : '#ff4757'}; font-weight:bold;">${statusText}</p>
            </div>`;
    });
});
closeMyInventoryBtn.addEventListener('click', () => myInventoryModal.style.display = 'none');

teamInventoryBtn.addEventListener('click', async () => {
    if (currentChildTeam === "بدون فريق") return alert("إنت لسه مش في فريق!");
    teamInventoryModal.style.display = 'flex'; teamInventoryList.innerHTML = "<p>جاري التحميل...</p>";
    const q = query(collection(db, "TeamPurchases"), where("teamName", "==", currentChildTeam), where("status", "==", "approved"));
    const snap = await getDocs(q);
    let purchases = []; snap.forEach(d => purchases.push(d.data()));
    purchases.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());

    teamInventoryList.innerHTML = purchases.length === 0 ? "<p>مستودع الفرقة فاضي.</p>" : "";
    purchases.forEach(p => {
        let statusText = p.delivered ? "✅ تم التسليم" : "⚠️ تواصل مع القائد بسرعة خليه يسلمكم هديتكم";
        teamInventoryList.innerHTML += `
            <div class="inventory-item">
                <h4>${p.itemName}</h4>
                <small>${getDateStr(p.timestamp)} - اشتراها: ${p.boughtBy}</small>
                <p style="color:${p.delivered ? '#2ed573' : '#ff4757'}; font-weight:bold;">${statusText}</p>
            </div>`;
    });
});
closeTeamInventoryBtn.addEventListener('click', () => teamInventoryModal.style.display = 'none');

leaderboardBtn.addEventListener('click', async () => {
    leaderboardModal.style.display = 'flex';
    myTeamName.innerText = currentChildTeam;
    childrenLbList.innerHTML = "<p>جاري التحميل...</p>";
    teamsLbList.innerHTML = "<p>جاري التحميل...</p>";
    try {
        const childrenSnap = await getDocs(collection(db, "Children"));
        let children = []; childrenSnap.forEach(d => children.push(d.data()));
        children.sort((a,b) => (b.xp||0) - (a.xp||0));
        childrenLbList.innerHTML = "";
        children.slice(0, 10).forEach((c, i) => {
            childrenLbList.innerHTML += `<div class="lb-item"><span>${i+1}. ${c.name}</span><strong>${c.xp||0} نجوم 🌟</strong></div>`;
        });

        const teamsSnap = await getDocs(collection(db, "Teams"));
        let teams = []; teamsSnap.forEach(d => teams.push(d.data()));
        teams.sort((a,b) => (b.totalXP||0) - (a.totalXP||0));
        teamsLbList.innerHTML = "";
        teams.forEach((t, i) => {
            teamsLbList.innerHTML += `<div class="lb-item"><span>${i+1}. ${t.name}</span><strong>${t.totalXP||0} نجوم 🌟</strong></div>`;
        });
    } catch(e) {
        childrenLbList.innerHTML = "<p>خطأ في التحميل</p>"; teamsLbList.innerHTML = "<p>خطأ في التحميل</p>";
    }
});
closeLeaderboardBtn.addEventListener('click', () => leaderboardModal.style.display = 'none');

teamZoneBtn.addEventListener('click', async () => {
    if (currentChildTeam === "بدون فريق") { alert("إنت لسه مش في فريق! اطلب من القائد يضيفك."); return; }
    teamZoneModal.style.display = 'flex'; teamZoneName.innerText = currentChildTeam; teamStoreItemsContainer.innerHTML = "<p>جاري التحميل...</p>";
    
    try {
        const teamSnap = await getDocs(query(collection(db, "Teams"), where("name", "==", currentChildTeam)));
        if (!teamSnap.empty) { currentChildTeamId = teamSnap.docs[0].id; currentTeamCoins = teamSnap.docs[0].data().teamCoins || 0; }
        teamCoinsValue.innerText = currentTeamCoins;

        const membersSnap = await getDocs(query(collection(db, "Children"), where("team", "==", currentChildTeam)));
        let teamMembersCount = membersSnap.size;

        const pQuery = query(collection(db, "TeamPurchases"), where("teamName", "==", currentChildTeam), where("status", "==", "voting"));
        const pSnap = await getDocs(pQuery);
        let htmlContent = "";

        if (!pSnap.empty) {
            htmlContent += `<h4 style="text-align:right; color:#f39c12; margin-bottom:5px;">طلبات الشراء المعلقة (التصويت):</h4>`;
            pSnap.forEach(pDoc => {
                const pData = pDoc.data(); const hasVoted = pData.votes.includes(currentChildId); const votesCount = pData.votes.length;
                let voteStatus = `الموافقين: ${votesCount} / ${teamMembersCount}`;
                let buttons = "";
                if (!hasVoted) {
                    buttons = `<div style="display:flex; gap:5px; margin-top:5px;"><button onclick="voteTeamPurchase('${pDoc.id}', true)" style="flex:1; background:#2ed573; color:white; border:none; padding:5px; border-radius:5px;">موافق ✅</button><button onclick="voteTeamPurchase('${pDoc.id}', false)" style="flex:1; background:#ff4757; color:white; border:none; padding:5px; border-radius:5px;">رفض ❌</button></div>`;
                } else { buttons = `<p style="color:#2ed573; font-size:12px; margin-top:5px;">✅ إنت وافقت، بانتظار الباقي..</p>`; }

                htmlContent += `
                    <div class="inventory-item" style="border-right-color: #f39c12; background: #fff8e1;">
                        <h4 style="margin:0;">${pData.itemName} - ${pData.price} شوكولاتة 🍫</h4>
                        <small>طلبه: ${pData.boughtBy}</small>
                        <p style="font-weight:bold; margin: 5px 0; color:#0984e3;">${voteStatus}</p>
                        ${buttons}
                    </div>`;
            });
            htmlContent += `<hr style="margin: 10px 0; border: 0; border-top: 1px solid #ddd;">`;
        }

        const q = await getDocs(collection(db, "TeamStoreItems"));
        htmlContent += `<h4 style="text-align:right; margin-bottom:5px;">سوق الفريق:</h4>`;
        if(q.empty) { htmlContent += "<p>سوق الفريق فاضي.</p>"; } 
        else {
            q.forEach(docSnap => {
                const data = docSnap.data();
                htmlContent += `<div class="store-card" style="margin-bottom:5px;"><span>${data.name} - ${data.price} شوكولاتة 🍫</span><button class="buy-btn" onclick="buyTeamItem('${docSnap.id}', '${data.name}', ${data.price})">طلب شراء</button></div>`;
            });
        }
        teamStoreItemsContainer.innerHTML = htmlContent;
    } catch(e) { teamStoreItemsContainer.innerHTML = "<p>خطأ: " + e.message + "</p>"; }
});
closeTeamZoneBtn.addEventListener('click', () => teamZoneModal.style.display = 'none');


// --- 6. لوحة القائد ---
function loginLeader() {
    saveSession('leader', { team: currentLeaderTeam });
    showSection('leader'); runCleanup(); loadPendingTasks(); loadChildrenList(); loadLeaderPurchases(); checkLeaderNotifications(); loadLeaderArchive();
}

async function checkLeaderNotifications() {
    const q = query(collection(db, "LeaderNotifications"), where("read", "==", false));
    const snap = await getDocs(q);
    let count = 0;
    snap.forEach(d => { if (currentLeaderTeam === "All" || d.data().teamName === currentLeaderTeam || d.data().teamName === "All") count++; });
    if (count > 0) { leaderNotifBadge.innerText = count; leaderNotifBadge.style.display = 'block'; } else { leaderNotifBadge.style.display = 'none'; }
}

leaderNotifBtn.addEventListener('click', async () => {
    leaderNotifModal.style.display = 'flex'; leaderNotifList.innerHTML = "<p>جاري التحميل...</p>";
    const q = query(collection(db, "LeaderNotifications"));
    const snap = await getDocs(q);
    let notifs = []; 
    snap.forEach(d => {
        const data = d.data();
        if (currentLeaderTeam === "All" || data.teamName === currentLeaderTeam || data.teamName === "All") notifs.push({ id: d.id, ...data });
    });
    notifs.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());
    leaderNotifList.innerHTML = notifs.length === 0 ? "<p>مفيش إشعارات.</p>" : "";
    notifs.forEach(n => {
        const div = document.createElement('div'); div.className = `notif-item ${n.read ? 'read' : 'unread'}`;
        div.innerHTML = `<p>${n.message}</p><small>${getDateStr(n.timestamp)}</small>`;
        leaderNotifList.appendChild(div);
    });
    const batch = writeBatch(db);
    snap.forEach(d => { if (!d.data().read) { batch.update(d.ref, { read: true }); } });
    await batch.commit(); leaderNotifBadge.style.display = 'none';
});
closeLeaderNotifBtn.addEventListener('click', () => leaderNotifModal.style.display = 'none');

async function loadLeaderArchive() {
    leaderArchiveList.innerHTML = "<p>جاري التحميل...</p>";
    const snap = await getDocs(collection(db, "Archives"));
    let arch = [];
    snap.forEach(d => {
        const data = d.data();
        if (currentLeaderTeam === "All" || data.teamName === currentLeaderTeam || data.teamName === "All") arch.push({ id: d.id, ...data });
    });
    arch.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());
    leaderArchiveList.innerHTML = arch.length === 0 ? "<p>الأرشيف فاضي.</p>" : "";
    arch.forEach(a => {
        leaderArchiveList.innerHTML += `<div class="mini-task" style="flex-direction: column; align-items: flex-start;"><strong>${a.action}</strong><small>${a.details}</small><small style="color:#aaa;">${getDateStr(a.timestamp)}</small></div>`;
    });
}

async function loadLeaderPurchases() {
    leaderPurchasesList.innerHTML = "<p>جاري التحميل...</p>";
    const pSnap = await getDocs(collection(db, "Purchases"));
    let purchases = []; pSnap.forEach(d => purchases.push({ id: d.id, type: 'personal', ...d.data() }));
    const tpSnap = await getDocs(query(collection(db, "TeamPurchases"), where("status", "==", "approved")));
    let teamPurchases = []; tpSnap.forEach(d => teamPurchases.push({ id: d.id, type: 'team', ...d.data() }));

    let all = [...purchases, ...teamPurchases];
    if (currentLeaderTeam !== "All") all = all.filter(item => item.teamName === currentLeaderTeam || item.team === currentLeaderTeam);
    all.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());

    leaderPurchasesList.innerHTML = all.length === 0 ? "<p>مفيش مشتريات.</p>" : "";
    all.forEach(item => {
        let title = item.type === 'personal' ? `${item.childName} اشترى: ${item.itemName}` : `فريق ${item.teamName} اشترى: ${item.itemName}`;
        let statusColor = item.delivered ? '#2ed573' : '#ff4757';
        let statusText = item.delivered ? 'تم التسليم' : 'لم يتم التسليم';
        let btnText = item.delivered ? 'إلغاء التسليم' : 'تأكيد التسليم';

        leaderPurchasesList.innerHTML += `
            <div class="mini-task" style="flex-direction: column; align-items: flex-start;">
                <strong>${title}</strong>
                <small>${getDateStr(item.timestamp)}</small>
                <div style="display:flex; justify-content:space-between; width:100%; margin-top:5px; align-items:center;">
                    <span style="color:${statusColor}; font-weight:bold;">${statusText}</span>
                    <button onclick="toggleDelivery('${item.id}', '${item.type}', ${item.delivered})" style="background:#0984e3; color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;">${btnText}</button>
                </div>
            </div>`;
    });
}

window.toggleDelivery = async (id, type, currentStatus) => {
    const coll = type === 'personal' ? "Purchases" : "TeamPurchases";
    await updateDoc(doc(db, coll, id), { delivered: !currentStatus });
    loadLeaderPurchases(); loadSuperPurchases();
};

async function loadPendingTasks() {
    pendingList.innerHTML = "<p>جاري التحميل...</p>";
    const querySnapshot = await getDocs(collection(db, "Submissions"));
    pendingList.innerHTML = ""; let count = 0;
    querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.status === "pending" && (currentLeaderTeam === "All" || data.team === currentLeaderTeam)) {
            count++;
            const dateStr = data.timestamp ? getDateStr(data.timestamp) : 'غير محدد';
            const card = document.createElement('div'); card.className = 'leader-card';
            card.innerHTML = `
                <h3>${data.childName} - ${data.taskName}</h3>
                <p style="font-size:12px; color:#888; margin:0 0 5px 0;">وقت الرفع: ${dateStr}</p>
                <img src="${data.photoURL}">
                <div class="action-btns">
                    <button class="approve-btn" onclick="approveTask('${docSnap.id}', '${data.childId}', ${data.xpReward}, ${data.coinsReward}, '${data.taskName}')">موافقة ✅</button>
                    <button class="reject-btn" onclick="rejectTask('${docSnap.id}', '${data.childId}', '${data.taskName}')">رفض ❌</button>
                </div>`;
            pendingList.appendChild(card);
        }
    });
    if (count === 0) pendingList.innerHTML = "<p>مفيش مهام مستنية.</p>";
}

window.approveTask = async (subId, childId, xp, coins, taskName) => {
    if(!confirm("تأكيد الموافقة؟")) return;
    try {
        await updateDoc(doc(db, "Submissions", subId), { status: "approved", timestamp: new Date() });
        const childRef = doc(db, "Children", childId); const childSnap = await getDoc(childRef); const childData = childSnap.data();
        await updateDoc(childRef, { xp: increment(xp || 10), coins: increment(coins || 10) });
        if (childData.team) {
            const q = query(collection(db, "Teams"), where("name", "==", childData.team));
            const teamSnap = await getDocs(q);
            if(!teamSnap.empty) await updateDoc(doc(db, "Teams", teamSnap.docs[0].id), { totalXP: increment(xp || 10) });
        }
        await createNotification(childId, `تمت الموافقة على مهمة (${taskName})! 🎉`);
        await logToArchive("قبول مهمة", `تم قبول مهمة (${taskName}) للطفل ${childData.name}`, childData.team || "All");
        alert("تمت الموافقة!"); loadPendingTasks(); loadSuperPendingTasks(); loadLeaderArchive(); loadSuperArchive();
    } catch (error) { alert("خطأ: " + error.message); }
};

window.rejectTask = async (subId, childId, taskName) => {
    if(!confirm("تأكيد الرفض؟")) return;
    try {
        const subSnap = await getDoc(doc(db, "Submissions", subId));
        const subData = subSnap.data();
        await updateDoc(doc(db, "Submissions", subId), { status: "rejected", timestamp: new Date() });
        await createNotification(childId, `تم رفض صورة مهمة (${taskName}). ❌`);
        await logToArchive("رفض مهمة", `تم رفض مهمة (${taskName}) للطفل ${subData.childName}`, subData.team || "All");
        loadPendingTasks(); loadSuperPendingTasks(); loadLeaderArchive(); loadSuperArchive();
    } catch (error) { alert("خطأ: " + error.message); }
};

async function loadChildrenList() {
    childrenList.innerHTML = "<p>جاري التحميل...</p>";
    const querySnapshot = await getDocs(collection(db, "Children"));
    childrenList.innerHTML = "";
    querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (currentLeaderTeam === "All" || data.team === currentLeaderTeam) {
            const card = document.createElement('div'); card.className = 'child-manage-card';
            card.style.cursor = "pointer"; card.onclick = () => openChildProfile(docSnap.id, 'leader');
            card.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <h4 style="margin:0;">${data.name} <small style="color:#666;">(${data.team || 'بدون فريق'})</small></h4>
                    <span style="font-size:12px; color:#ff4757; font-weight:bold;">عرض الملف ⬅️</span>
                </div>
                <div style="font-size:12px; color:#666; margin-top:5px;">نجوم: ${data.xp||0} | شوكولاتة: ${data.coins||0}</div>
            `;
            childrenList.appendChild(card);
        }
    });
}


// --- 7. لوحة القائد الأعلى (كاملة) ---
function loginSuperAdmin() {
    saveSession('super', {});
    showSection('super'); runCleanup(); loadSuperPendingTasks(); loadSuperChildrenList(); loadSuperPurchases(); loadAvailableTasks(); loadAdminStore(); loadAdminTeams(); loadAdminTeamStore(); loadAdminLeaders(); loadSuperArchive(); loadImagesToDelete();
    document.getElementById('new-super-pin').value = ""; 
}

async function loadSuperPendingTasks() {
    superPendingList.innerHTML = "<p>جاري التحميل...</p>";
    const querySnapshot = await getDocs(collection(db, "Submissions"));
    superPendingList.innerHTML = ""; let count = 0;
    querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.status === "pending") {
            count++;
            const dateStr = data.timestamp ? getDateStr(data.timestamp) : 'غير محدد';
            const card = document.createElement('div'); card.className = 'leader-card';
            card.innerHTML = `
                <h3>${data.childName} - ${data.taskName}</h3>
                <p style="font-size:12px; color:#888; margin:0 0 5px 0;">وقت الرفع: ${dateStr}</p>
                <img src="${data.photoURL}">
                <div class="action-btns">
                    <button class="approve-btn" onclick="approveTask('${docSnap.id}', '${data.childId}', ${data.xpReward}, ${data.coinsReward}, '${data.taskName}')">موافقة ✅</button>
                    <button class="reject-btn" onclick="rejectTask('${docSnap.id}', '${data.childId}', '${data.taskName}')">رفض ❌</button>
                </div>`;
            superPendingList.appendChild(card);
        }
    });
    if (count === 0) superPendingList.innerHTML = "<p>مفيش مهام مستنية.</p>";
}

async function loadSuperChildrenList() {
    superChildrenList.innerHTML = "<p>جاري التحميل...</p>";
    const querySnapshot = await getDocs(collection(db, "Children"));
    superChildrenList.innerHTML = "";
    querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const card = document.createElement('div'); card.className = 'child-manage-card';
        card.style.cursor = "pointer"; card.onclick = () => openChildProfile(docSnap.id, 'super');
        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <h4 style="margin:0;">${data.name} <small style="color:#666;">(${data.team || 'بدون فريق'})</small></h4>
                <span style="font-size:12px; color:#ff4757; font-weight:bold;">عرض الملف ⬅️</span>
            </div>
            <div style="font-size:12px; color:#666; margin-top:5px;">نجوم: ${data.xp||0} | شوكولاتة: ${data.coins||0}</div>
        `;
        superChildrenList.appendChild(card);
    });
}

async function loadSuperPurchases() {
    superPurchasesList.innerHTML = "<p>جاري التحميل...</p>";
    const pSnap = await getDocs(collection(db, "Purchases"));
    let purchases = []; pSnap.forEach(d => purchases.push({ id: d.id, type: 'personal', ...d.data() }));
    const tpSnap = await getDocs(query(collection(db, "TeamPurchases"), where("status", "==", "approved")));
    let teamPurchases = []; tpSnap.forEach(d => teamPurchases.push({ id: d.id, type: 'team', ...d.data() }));

    let all = [...purchases, ...teamPurchases];
    all.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());

    superPurchasesList.innerHTML = all.length === 0 ? "<p>مفيش مشتريات.</p>" : "";
    all.forEach(item => {
        let title = item.type === 'personal' ? `${item.childName} اشترى: ${item.itemName}` : `فريق ${item.teamName} اشترى: ${item.itemName}`;
        let statusColor = item.delivered ? '#2ed573' : '#ff4757';
        let statusText = item.delivered ? 'تم التسليم' : 'لم يتم التسليم';
        let btnText = item.delivered ? 'إلغاء التسليم' : 'تأكيد التسليم';

        superPurchasesList.innerHTML += `
            <div class="mini-task" style="flex-direction: column; align-items: flex-start;">
                <strong>${title}</strong>
                <small>${getDateStr(item.timestamp)}</small>
                <div style="display:flex; justify-content:space-between; width:100%; margin-top:5px; align-items:center;">
                    <span style="color:${statusColor}; font-weight:bold;">${statusText}</span>
                    <button onclick="toggleDelivery('${item.id}', '${item.type}', ${item.delivered})" style="background:#0984e3; color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;">${btnText}</button>
                </div>
            </div>`;
    });
}

async function loadSuperArchive() {
    superArchiveList.innerHTML = "<p>جاري التحميل...</p>";
    const snap = await getDocs(collection(db, "Archives"));
    let arch = [];
    snap.forEach(d => arch.push({ id: d.id, ...d.data() }));
    arch.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());
    
    superArchiveList.innerHTML = arch.length === 0 ? "<p>الأرشيف فاضي.</p>" : "";
    arch.forEach(a => {
        superArchiveList.innerHTML += `
            <div class="mini-task" style="flex-direction: column; align-items: flex-start;">
                <strong>${a.action} - فريق: ${a.teamName}</strong>
                <small>${a.details}</small>
                <div style="display:flex; justify-content:space-between; width:100%; margin-top:5px;">
                    <small style="color:#aaa;">${getDateStr(a.timestamp)}</small>
                    <button onclick="deleteArchiveItem('${a.id}')" style="background:#ff4757; color:white; border:none; padding:2px 8px; border-radius:5px; font-size:12px; cursor:pointer;">مسح ❌</button>
                </div>
            </div>`;
    });
}

window.deleteArchiveItem = async (id) => {
    if(!confirm("مسح السجل ده من الأرشيف؟")) return;
    await deleteDoc(doc(db, "Archives", id));
    loadSuperArchive(); loadLeaderArchive();
};

async function loadImagesToDelete() {
    superDeleteImagesList.innerHTML = "<p>جاري التحميل...</p>";
    const snap = await getDocs(collection(db, "Images_To_Delete"));
    let imgs = []; snap.forEach(d => imgs.push({ id: d.id, ...d.data() }));
    imgs.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());

    superDeleteImagesList.innerHTML = imgs.length === 0 ? "<p>مفيش صور محتاجة مسح.</p>" : "";
    imgs.forEach(img => {
        superDeleteImagesList.innerHTML += `
            <div class="mini-task" style="flex-direction: column; align-items: flex-start;">
                <img src="${img.url}" style="width:100px; height:100px; border-radius:5px; object-fit:cover; margin-bottom:5px;">
                <small style="color:#0984e3;"><a href="https://console.cloudinary.com/console/media_library" target="_blank" style="text-decoration:underline;">افتح لوحة Cloudinary لمسح الصورة</a></small>
                <button onclick="deleteImageRecord('${img.id}')" style="background:#2ed573; color:white; border:none; padding:5px 10px; border-radius:5px; margin-top:5px; cursor:pointer; width:100%;">تم المسح من Cloudinary ✅</button>
            </div>`;
    });
}

window.deleteImageRecord = async (id) => {
    if(!confirm("متأكد إنك مسحت الصورة من Cloudinary؟ هتختفي من القائمة هنا.")) return;
    await deleteDoc(doc(db, "Images_To_Delete", id));
    loadImagesToDelete();
};


// --- 8. ملف الطفل (بالتعديل والحذف) ---
window.openChildProfile = async (childId, mode = 'leader') => {
    currentViewingChildId = childId;
    childProfileModal.style.display = 'flex';
    profileContent.innerHTML = "<p>جاري التحميل...</p>";
    deleteChildBtn.style.display = mode === 'super' ? 'block' : 'none';

    try {
        const childDoc = await getDoc(doc(db, "Children", childId));
        if (!childDoc.exists()) return;
        const child = childDoc.data();

        const subSnap = await getDocs(query(collection(db, "Submissions"), where("childId", "==", childId)));
        let tasksHtml = "";
        if (subSnap.empty) { tasksHtml = "<p>لا يوجد سجل مهام.</p>"; } 
        else {
            let subs = []; subSnap.forEach(d => subs.push(d.data()));
            subs.sort((a,b) => b.timestamp.toDate() - a.timestamp.toDate());
            subs.forEach(s => {
                let status = s.status === 'approved' ? "✅ مقبولة" : (s.status === 'rejected' ? "❌ مرفوضة" : "⏳ معلقة");
                tasksHtml += `<div style="font-size:12px; border-bottom:1px solid #444; padding:5px 0;">${s.taskName} - ${status} <small>(${getDateStr(s.timestamp)})</small></div>`;
            });
        }

        profileContent.innerHTML = `
            <div style="text-align:right;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                    <h3 style="color:#38bdf8; margin:0;">${child.name}</h3>
                    <button onclick="toggleChildEditForm(true)" style="background:#f39c12; color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer; font-size:12px;">تعديل البيانات ✏️</button>
                </div>
                
                <div id="child-info-view">
                    <p style="font-size:13px; margin:2px 0;"><b>الفريق:</b> ${child.team || 'بدون'}</p>
                    <p style="font-size:13px; margin:2px 0;"><b>رقم التليفون:</b> ${child.phone || 'غير مسجل'}</p>
                    <p style="font-size:13px; margin:2px 0;"><b>العنوان:</b> ${child.address || 'غير مسجل'}</p>
                    <p style="font-size:13px; margin:2px 0;"><b>تاريخ الميلاد:</b> ${child.dob || 'غير مسجل'}</p>
                </div>

                <div id="child-edit-form" style="display:none; background:rgba(0,0,0,0.3); padding:10px; border-radius:5px; margin-bottom:10px; border:1px solid rgba(255,255,255,0.1);">
                    <input type="text" id="edit-child-name" value="${child.name}" placeholder="الاسم" style="width:100%; margin-bottom:5px; padding:8px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-pin" value="${child.pin}" placeholder="الكود السري" style="width:100%; margin-bottom:5px; padding:8px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-team" value="${child.team}" placeholder="الفريق" style="width:100%; margin-bottom:5px; padding:8px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-phone" value="${child.phone || ''}" placeholder="التليفون" style="width:100%; margin-bottom:5px; padding:8px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-address" value="${child.address || ''}" placeholder="العنوان" style="width:100%; margin-bottom:5px; padding:8px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                    <input type="text" id="edit-child-dob" value="${child.dob || ''}" placeholder="تاريخ الميلاد" style="width:100%; margin-bottom:5px; padding:8px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                    <div style="display:flex; gap:5px;">
                        <button onclick="saveChildData('${childId}')" style="flex:1; background:#2ed573; color:white; border:none; padding:8px; border-radius:5px;">حفظ</button>
                        <button onclick="toggleChildEditForm(false)" style="flex:1; background:#ff4757; color:white; border:none; padding:8px; border-radius:5px;">إلغاء</button>
                    </div>
                </div>

                <hr style="border:0; border-top:1px solid #444; margin:10px 0;">
                <p style="font-size:14px; margin:2px 0;"><b>نجوم:</b> ${child.xp||0} | <b>شوكولاتة:</b> ${child.coins||0} | <b>المستوى:</b> ${calculateLevel(child.xp||0).level}</p>
                
                <hr style="border:0; border-top:1px solid #444; margin:10px 0;">
                <h4 style="margin-bottom:5px;">سجل المهام:</h4>
                <div style="max-height:100px; overflow-y:auto; background:rgba(0,0,0,0.3); padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.1);">${tasksHtml}</div>

                <hr style="border:0; border-top:1px solid #444; margin:10px 0;">
                <h4 style="margin-bottom:5px; color:#2ed573;">إرسال ظرف (نجوم/شوكولاتة):</h4>
                <select id="env-type" style="width:100%; padding:8px; margin-bottom:5px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px;">
                    <option value="xp">نجوم (XP)</option><option value="coins">شوكولاتة (Coins)</option>
                </select>
                <input type="number" id="env-amount" placeholder="العدد (مثال: 10 أو -5)" style="width:100%; padding:8px; margin-bottom:5px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                <input type="text" id="env-message" placeholder="رسالة للطفل (السبب)" style="width:100%; padding:8px; margin-bottom:5px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                <button onclick="sendEnvelope('${childId}')" style="background:#2ed573; color:white; border:none; padding:10px; border-radius:5px; width:100%; cursor:pointer;">إرسال الظرف ✉️</button>
            </div>
        `;
    } catch(e) { profileContent.innerHTML = "<p>حدث خطأ.</p>"; }
};

window.toggleChildEditForm = (show) => {
    document.getElementById('child-info-view').style.display = show ? 'none' : 'block';
    document.getElementById('child-edit-form').style.display = show ? 'block' : 'none';
};

window.saveChildData = async (childId) => {
    const name = document.getElementById('edit-child-name').value;
    const pin = document.getElementById('edit-child-pin').value;
    const team = document.getElementById('edit-child-team').value;
    const phone = document.getElementById('edit-child-phone').value;
    const address = document.getElementById('edit-child-address').value;
    const dob = document.getElementById('edit-child-dob').value;

    try {
        await updateDoc(doc(db, "Children", childId), { name, pin, team, phone, address, dob });
        alert("تم حفظ التعديلات!");
        openChildProfile(childId);
        loadChildrenList(); loadSuperChildrenList();
    } catch(e) { alert("خطأ: " + e.message); }
};

window.sendEnvelope = async (childId) => {
    const type = document.getElementById('env-type').value;
    const amount = parseInt(document.getElementById('env-amount').value);
    const message = document.getElementById('env-message').value || "بدون رسالة";

    if (isNaN(amount) || amount === 0) return alert("اكتب رقم صحيح!");

    try {
        await addDoc(collection(db, "Envelopes"), {
            childId: childId, type: type, amount: amount, message: message, read: false, timestamp: new Date()
        });
        const updateData = {}; updateData[type] = increment(amount);
        await updateDoc(doc(db, "Children", childId), updateData);
        const childSnap = await getDoc(doc(db, "Children", childId));
        const childData = childSnap.data();
        await logToArchive("تعديل نقاط", `تم ${amount>0?'إضافة':'خصم'} ${Math.abs(amount)} ${type} للطفل ${childData.name}`, childData.team || "All");
        alert("تم إرسال الظرف وتحديث النقط بنجاح!");
        openChildProfile(childId); loadLeaderArchive(); loadSuperArchive();
    } catch(e) { alert("خطأ: " + e.message); }
};
closeChildProfileBtn.addEventListener('click', () => childProfileModal.style.display = 'none');

deleteChildBtn.addEventListener('click', async () => {
    if(!confirm("هل أنت متأكد من مسح هذا الطفل نهائياً؟ لا يمكن التراجع!")) return;
    try {
        await deleteDoc(doc(db, "Children", currentViewingChildId));
        alert("تم مسح الطفل بنجاح.");
        childProfileModal.style.display = 'none';
        loadChildrenList(); loadSuperChildrenList();
    } catch(e) { alert("خطأ: " + e.message); }
});


// --- 9. إدارة المهام، الفرق، إلخ (للقائد الأعلى) ---
document.getElementById('add-task-btn').addEventListener('click', async () => {
    const name = document.getElementById('new-task-name').value;
    const xp = parseInt(document.getElementById('new-task-xp').value) || 10;
    const coins = parseInt(document.getElementById('new-task-coins').value) || 10;
    const type = document.getElementById('new-task-type').value;
    const recurring = document.getElementById('new-task-recurring').value;
    const taskDate = document.getElementById('new-task-date').value;
    const dayOfWeek = document.getElementById('new-task-day').value;

    if (!name) return alert("اكتب اسم المهمة!");
    try {
        const taskData = { name, xp, coins, type, recurring, taskDate, dayOfWeek };
        if (editTaskId) { await updateDoc(doc(db, "Tasks", editTaskId), taskData); alert("تم تعديل المهمة!"); } 
        else { await addDoc(collection(db, "Tasks"), taskData); alert("تمت الإضافة!"); }
        resetTaskForm(); loadAvailableTasks();
    } catch (error) { alert("خطأ"); }
});

window.editTask = (id, name, xp, coins, type, recurring, taskDate, dayOfWeek) => {
    editTaskId = id;
    document.getElementById('new-task-name').value = name;
    document.getElementById('new-task-xp').value = xp;
    document.getElementById('new-task-coins').value = coins;
    document.getElementById('new-task-type').value = type || "once";
    document.getElementById('new-task-recurring').value = recurring || "no";
    document.getElementById('new-task-date').value = taskDate || "";
    document.getElementById('new-task-day').value = dayOfWeek || "0";
    toggleTaskFields();
    document.getElementById('add-task-btn').innerText = "حفظ التعديلات ✅";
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
    toggleTaskFields();
    document.getElementById('add-task-btn').innerText = "إضافة المهمة";
    document.getElementById('cancel-task-edit').style.display = 'none';
};

window.toggleTaskFields = () => {
    const type = document.getElementById('new-task-type').value;
    document.getElementById('date-field').style.display = type === 'once' ? 'block' : 'none';
    document.getElementById('day-field').style.display = type === 'weekly' ? 'block' : 'none';
    document.getElementById('recurring-field').style.display = type !== 'once' ? 'block' : 'none';
};

async function loadAvailableTasks() {
    availableTasksList.innerHTML = "";
    const querySnapshot = await getDocs(collection(db, "Tasks"));
    querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        let typeTxt = data.type === 'daily' ? 'يومية' : (data.type === 'weekly' ? 'أسبوعية' : 'لمرة واحدة');
        const div = document.createElement('div'); div.className = "mini-task";
        div.innerHTML = `<span>${data.name} (🌟:${data.xp} | 🍫:${data.coins}) - ${typeTxt}</span>
                         <div>
                            <button onclick="editTask('${docSnap.id}', '${data.name}', ${data.xp}, ${data.coins}, '${data.type}', '${data.recurring}', '${data.taskDate||''}', '${data.dayOfWeek||0}')" style="color:blue; border:none; background:none; cursor:pointer;">✏️</button>
                            <button onclick="deleteTask('${docSnap.id}')" style="color:red; border:none; background:none; cursor:pointer;">❌</button>
                         </div>`;
        availableTasksList.appendChild(div);
    });
}
window.deleteTask = async (id) => { if(!confirm("حذف؟")) return; await deleteDoc(doc(db, "Tasks", id)); loadAvailableTasks(); };

document.getElementById('add-team-btn').addEventListener('click', async () => {
    const name = document.getElementById('new-team-name').value;
    const leaderName = document.getElementById('new-team-leader').value;
    if (!name || !leaderName) return alert("اكتب اسم الفرقة واسم القائد!");
    try {
        if (editTeamId) { await updateDoc(doc(db, "Teams", editTeamId), { name, leaderName }); alert("تم تعديل الفرقة!"); } 
        else { await addDoc(collection(db, "Teams"), { name, leaderName, totalXP: 0, teamCoins: 0 }); alert("تمت الإضافة!"); }
        resetTeamForm(); loadAdminTeams(); loadTeamsDropdown();
    } catch (error) { alert("خطأ"); }
});

window.editTeam = (id, name, leaderName) => {
    editTeamId = id;
    document.getElementById('new-team-name').value = name;
    document.getElementById('new-team-leader').value = leaderName;
    document.getElementById('add-team-btn').innerText = "حفظ التعديلات ✅";
    document.getElementById('cancel-team-edit').style.display = 'block';
    window.scrollTo(0, 0);
};

window.resetTeamForm = () => {
    editTeamId = null;
    document.getElementById('new-team-name').value = "";
    document.getElementById('new-team-leader').value = "";
    document.getElementById('add-team-btn').innerText = "إضافة الفرقة";
    document.getElementById('cancel-team-edit').style.display = 'none';
};

async function loadAdminTeams() {
    adminTeamsList.innerHTML = "";
    const querySnapshot = await getDocs(collection(db, "Teams"));
    querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const div = document.createElement('div'); div.className = "mini-task";
        div.innerHTML = `<span>${data.name} (القائد: ${data.leaderName || 'غير محدد'})</span>
                         <div>
                            <button onclick="editTeam('${docSnap.id}', '${data.name}', '${data.leaderName||''}')" style="color:blue; border:none; background:none; cursor:pointer;">✏️</button>
                            <button onclick="deleteTeam('${docSnap.id}')" style="color:red; border:none; background:none; cursor:pointer;">❌</button>
                         </div>`;
        adminTeamsList.appendChild(div);
    });
    loadTeamsDropdown();
}
window.deleteTeam = async (id) => { if(!confirm("حذف الفرقة؟")) return; await deleteDoc(doc(db, "Teams", id)); loadAdminTeams(); };

async function loadTeamsDropdown() {
    const select = document.getElementById('new-child-team');
    if(!select) return;
    const teamSnap = await getDocs(collection(db, "Teams"));
    let options = `<option value="">بدون فريق</option>`;
    teamSnap.forEach(t => { options += `<option value="${t.data().name}">${t.data().name}</option>`; });
    select.innerHTML = options;
}

document.getElementById('add-child-btn').addEventListener('click', async () => {
    const name = document.getElementById('new-child-name').value;
    const pin = document.getElementById('new-child-pin').value;
    const team = document.getElementById('new-child-team').value;
    const dob = document.getElementById('new-child-dob').value;
    const phone = document.getElementById('new-child-phone').value;
    const address = document.getElementById('new-child-address').value;

    if (!name || !pin) return alert("لازم تكتب الاسم والكود!");
    try {
        await addDoc(collection(db, "Children"), { name, pin, team, dob, phone, address, xp: 0, coins: 0 });
        alert("تمت إضافة الطفل بنجاح!");
        document.getElementById('new-child-name').value = ""; document.getElementById('new-child-pin').value = "";
        document.getElementById('new-child-dob').value = ""; document.getElementById('new-child-phone').value = "";
        document.getElementById('new-child-address').value = "";
        loadSuperChildrenList();
    } catch(e) { alert("خطأ: " + e.message); }
});

document.getElementById('add-leader-btn').addEventListener('click', async () => {
    const name = document.getElementById('new-leader-name').value;
    const pin = document.getElementById('new-leader-pin').value;
    const team = document.getElementById('new-leader-team').value;
    if (!name || !pin) return alert("اكتب اسم القائد والكود!");
    try {
        if (editLeaderId) { await updateDoc(doc(db, "Leaders", editLeaderId), { name, pin, team }); alert("تم تعديل القائد!"); } 
        else { await addDoc(collection(db, "Leaders"), { name, pin, team }); alert("تمت إضافة القائد!"); }
        resetLeaderForm(); loadAdminLeaders();
    } catch(e) { alert("خطأ: " + e.message); }
});

window.editLeader = (id, name, pin, team) => {
    editLeaderId = id;
    document.getElementById('new-leader-name').value = name;
    document.getElementById('new-leader-pin').value = pin;
    document.getElementById('new-leader-team').value = team;
    document.getElementById('add-leader-btn').innerText = "حفظ التعديلات ✅";
    document.getElementById('cancel-leader-edit').style.display = 'block';
    window.scrollTo(0, 0);
};

window.resetLeaderForm = () => {
    editLeaderId = null;
    document.getElementById('new-leader-name').value = "";
    document.getElementById('new-leader-pin').value = "";
    document.getElementById('add-leader-btn').innerText = "إضافة القائد";
    document.getElementById('cancel-leader-edit').style.display = 'none';
};

async function loadAdminLeaders() {
    adminLeadersList.innerHTML = "";
    const querySnapshot = await getDocs(collection(db, "Leaders"));
    querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const div = document.createElement('div'); div.className = "mini-task";
        div.innerHTML = `<span>${data.name} (كود: ${data.pin} | فريق: ${data.team || 'عام'})</span>
                         <div>
                            <button onclick="editLeader('${docSnap.id}', '${data.name}', '${data.pin}', '${data.team||''}')" style="color:blue; border:none; background:none; cursor:pointer;">✏️</button>
                            <button onclick="deleteLeader('${docSnap.id}')" style="color:red; border:none; background:none; cursor:pointer;">❌</button>
                         </div>`;
        adminLeadersList.appendChild(div);
    });
}
window.deleteLeader = async (id) => { if(!confirm("حذف؟")) return; await deleteDoc(doc(db, "Leaders", id)); loadAdminLeaders(); };

document.getElementById('add-store-item-btn').addEventListener('click', async () => {
    const name = document.getElementById('new-item-name').value;
    const price = parseInt(document.getElementById('new-item-price').value);
    if (!name || isNaN(price)) return alert("اكتب الاسم والسعر!");
    try {
        if (editStoreId) { await updateDoc(doc(db, "StoreItems", editStoreId), { name, price }); alert("تم التعديل!"); } 
        else { await addDoc(collection(db, "StoreItems"), { name, price }); alert("تمت الإضافة!"); }
        resetStoreForm(); loadAdminStore();
    } catch (error) { alert("خطأ"); }
});

window.editStoreItem = (id, name, price) => {
    editStoreId = id;
    document.getElementById('new-item-name').value = name;
    document.getElementById('new-item-price').value = price;
    document.getElementById('add-store-item-btn').innerText = "حفظ التعديلات ✅";
    document.getElementById('cancel-store-edit').style.display = 'block';
    window.scrollTo(0, 0);
};

window.resetStoreForm = () => {
    editStoreId = null;
    document.getElementById('new-item-name').value = "";
    document.getElementById('new-item-price').value = "";
    document.getElementById('add-store-item-btn').innerText = "إضافة المنتج";
    document.getElementById('cancel-store-edit').style.display = 'none';
};

async function loadAdminStore() {
    adminStoreList.innerHTML = "";
    const querySnapshot = await getDocs(collection(db, "StoreItems"));
    querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const div = document.createElement('div'); div.className = "mini-task";
        div.innerHTML = `<span>${data.name} - ${data.price} شوكولاتة</span>
                         <div>
                            <button onclick="editStoreItem('${docSnap.id}', '${data.name}', ${data.price})" style="color:blue; border:none; background:none; cursor:pointer;">✏️</button>
                            <button onclick="deleteStoreItem('${docSnap.id}')" style="color:red; border:none; background:none; cursor:pointer;">❌</button>
                         </div>`;
        adminStoreList.appendChild(div);
    });
}
window.deleteStoreItem = async (id) => { if(!confirm("حذف؟")) return; await deleteDoc(doc(db, "StoreItems", id)); loadAdminStore(); };

document.getElementById('add-team-store-item-btn').addEventListener('click', async () => {
    const name = document.getElementById('new-team-item-name').value;
    const price = parseInt(document.getElementById('new-team-item-price').value);
    if (!name || isNaN(price)) return alert("اكتب الاسم والسعر!");
    try {
        if (editTeamStoreId) { await updateDoc(doc(db, "TeamStoreItems", editTeamStoreId), { name, price }); alert("تم التعديل!"); } 
        else { await addDoc(collection(db, "TeamStoreItems"), { name, price }); alert("تمت الإضافة!"); }
        resetTeamStoreForm(); loadAdminTeamStore();
    } catch (error) { alert("خطأ"); }
});

window.editTeamStoreItem = (id, name, price) => {
    editTeamStoreId = id;
    document.getElementById('new-team-item-name').value = name;
    document.getElementById('new-team-item-price').value = price;
    document.getElementById('add-team-store-item-btn').innerText = "حفظ التعديلات ✅";
    document.getElementById('cancel-team-store-edit').style.display = 'block';
    window.scrollTo(0, 0);
};

window.resetTeamStoreForm = () => {
    editTeamStoreId = null;
    document.getElementById('new-team-item-name').value = "";
    document.getElementById('new-team-item-price').value = "";
    document.getElementById('add-team-store-item-btn').innerText = "إضافة المنتج";
    document.getElementById('cancel-team-store-edit').style.display = 'none';
};

async function loadAdminTeamStore() {
    adminTeamStoreList.innerHTML = "";
    const querySnapshot = await getDocs(collection(db, "TeamStoreItems"));
    querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const div = document.createElement('div'); div.className = "mini-task";
        div.innerHTML = `<span>${data.name} - ${data.price} شوكولاتة</span>
                         <div>
                            <button onclick="editTeamStoreItem('${docSnap.id}', '${data.name}', ${data.price})" style="color:blue; border:none; background:none; cursor:pointer;">✏️</button>
                            <button onclick="deleteTeamStoreItem('${docSnap.id}')" style="color:red; border:none; background:none; cursor:pointer;">❌</button>
                         </div>`;
        adminTeamStoreList.appendChild(div);
    });
}
window.deleteTeamStoreItem = async (id) => { if(!confirm("حذف؟")) return; await deleteDoc(doc(db, "TeamStoreItems", id)); loadAdminTeamStore(); };

document.getElementById('save-super-pin-btn').addEventListener('click', async () => {
    const newPin = document.getElementById('new-super-pin').value;
    if (!newPin || newPin.length < 4) return alert("اكتب كود سري قوي (4 أرقام على الأقل)");
    try {
        await setDoc(doc(db, "Settings", "Config"), { superAdminPin: newPin });
        superAdminPin = newPin;
        alert("تم تغيير كود القائد الأعلى بنجاح!");
        document.getElementById('new-super-pin').value = "";
    } catch(e) { alert("خطأ: " + e.message); }
});

document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        const parent = e.target.closest('.leader-tabs');
        parent.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        const section = parent.parentElement;
        section.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
        e.target.classList.add('active'); 
        document.getElementById(e.target.dataset.target).style.display = 'block';
    });
});

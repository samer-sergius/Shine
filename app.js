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

// --- 1. نظام الرسايل المخصص (بدل alert) ---
const customAlertModal = document.getElementById('custom-alert-modal');
const customAlertMsg = document.getElementById('custom-alert-msg');
const customAlertBtn = document.getElementById('custom-alert-ok-btn');

window.alert = function(message) {
    customAlertMsg.innerText = message;
    customAlertModal.style.display = 'flex';
};
customAlertBtn.addEventListener('click', () => { customAlertModal.style.display = 'none'; });

// --- عناصر الواجهة ---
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
let currentViewingChildId = "";
let editTaskId = null, editTeamId = null, editStoreId = null, editTeamStoreId = null, editLeaderId = null;

// دوال مساعدة
function calculateLevel(xp) { const level = Math.floor(xp / 100) + 1; const progress = (xp % 100); return { level, progress }; }
function getDateStr(ts) { if(!ts) return ''; return ts.toDate().toLocaleString('ar-EG'); }
function getTodayDateString() { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`; }

async function loadSettings() {
    const snap = await getDoc(doc(db, "Settings", "Config"));
    if (snap.exists() && snap.data().superAdminPin) superAdminPin = snap.data().superAdminPin;
}
loadSettings();

// --- 2. إدارة الجلسة (حفظ آخر دخول) ---
function saveSession(role, data) { localStorage.setItem('shine_session', JSON.stringify({ role, data })); }
function clearSession() { localStorage.removeItem('shine_session'); }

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
        if (pin === "9999") {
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
                // إضافة اسم الفريق بجانب اسم القائد
                childLeaderName.innerText = `${snap.docs[0].data().leaderName || "غير محدد"} (فريق: ${currentChildTeam})`; 
            }
        });
    } else {
        childLeaderName.innerText = "لا يوجد فريق";
    }
}

loginBtn.addEventListener('click', () => loginChild(pinInput.value.trim()));

// --- 4. تسجيل الخروج ---
window.logoutUser = () => {
    if(confirm("متأكد إنك عايز تسجل خروجك؟")) {
        clearSession();
        location.reload();
    }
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

// --- 5. دوال الإشعارات ---
async function createNotification(childId, message) { await addDoc(collection(db, "Notifications"), { childId, message, read: false, timestamp: new Date() }); }
async function createLeaderNotification(message, teamName = "All") { await addDoc(collection(db, "LeaderNotifications"), { message, teamName, read: false, timestamp: new Date() }); }
async function logToArchive(action, details, teamName = "All") { await addDoc(collection(db, "Archives"), { action, details, teamName, timestamp: new Date() }); }

// --- 6. لوحة الطفل ---
async function checkEnvelopes() {
    const snap = await getDocs(query(collection(db, "Envelopes"), where("childId", "==", currentChildId), where("read", "==", false)));
    envBadge.innerText = snap.size; envBadge.style.display = snap.size > 0 ? 'block' : 'none';
}
envBtn.addEventListener('click', async () => {
    envModal.style.display = 'flex'; envList.innerHTML = "<p>جاري التحميل...</p>";
    const snap = await getDocs(query(collection(db, "Envelopes"), where("childId", "==", currentChildId)));
    let envs = []; snap.forEach(d => envs.push({ id: d.id, ...d.data() }));
    envs.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());
    envList.innerHTML = envs.length === 0 ? "<p>مفيش ظروف جديدة.</p>" : "";
    envs.forEach(e => {
        let typeTxt = e.type === 'xp' ? "نجوم 🌟" : "شوكولاتة 🍫";
        let color = e.amount > 0 ? '#2ed573' : '#ff4757';
        envList.innerHTML += `<div class="env-item"><h4 style="margin:0; color:${color};">${e.amount > 0 ? '+' : ''}${e.amount} ${typeTxt}</h4><p style="margin:0; font-size:14px;">${e.message}</p><small style="color:#888;">${getDateStr(e.timestamp)}</small></div>`;
    });
    const batch = writeBatch(db); snap.forEach(d => { if (!d.data().read) batch.update(d.ref, { read: true }); });
    await batch.commit(); envBadge.style.display = 'none';
});
closeEnvBtn.addEventListener('click', () => envModal.style.display = 'none');

async function checkUnreadNotifications() {
    const snapshot = await getDocs(query(collection(db, "Notifications"), where("childId", "==", currentChildId), where("read", "==", false)));
    notifBadge.innerText = snapshot.size; notifBadge.style.display = snapshot.size > 0 ? 'block' : 'none';
}
notifBtn.addEventListener('click', async () => {
    notifModal.style.display = 'flex'; notifList.innerHTML = "<p>جاري التحميل...</p>";
    const snapshot = await getDocs(query(collection(db, "Notifications"), where("childId", "==", currentChildId)));
    let notifs = []; snapshot.forEach(doc => notifs.push({ id: doc.id, ...doc.data() }));
    notifs.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());
    notifList.innerHTML = notifs.length === 0 ? "<p>مفيش إشعارات.</p>" : "";
    notifs.forEach(n => { notifList.innerHTML += `<div class="notif-item ${n.read ? 'read' : 'unread'}"><p>${n.message}</p><small>${getDateStr(n.timestamp)}</small></div>`; });
    const batch = writeBatch(db); snapshot.forEach(doc => { if (!doc.data().read) batch.update(doc.ref, { read: true }); });
    await batch.commit(); notifBadge.style.display = 'none';
});
closeNotifBtn.addEventListener('click', () => notifModal.style.display = 'none');

async function loadChildTasks() {
    tasksContainer.innerHTML = "<p>جاري تحميل المهام...</p>";
    const today = new Date(); today.setHours(0,0,0,0);
    const subSnap = await getDocs(query(collection(db, "Submissions"), where("childId", "==", currentChildId)));
    let completedToday = {};
    subSnap.forEach(d => { const data = d.data(); if (data.timestamp && data.timestamp.toDate() >= today) completedToday[data.taskName] = data.status; });
    const querySnapshot = await getDocs(collection(db, "Tasks"));
    tasksContainer.innerHTML = "";
    const dateStr = getTodayDateString(); const dayOfWeek = new Date().getDay();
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
                if (submissionStatus === 'pending') buttonHtml = `<button class="task-btn" disabled style="background:#f39c12;">⏳ تحت المراجعة</button>`;
                else if (submissionStatus === 'approved') buttonHtml = `<button class="task-btn" disabled style="background:#2ed573;">✅ تم القبول</button>`;
                else if (submissionStatus === 'rejected') buttonHtml = `<button class="task-btn" style="background:#ff4757;">🔄 ارفع تاني</button>`;
            }
            card.innerHTML = `<div style="text-align: right;"><span class="task-name" style="font-weight:bold;">${data.name}</span><br><small style="color:#888;">+${data.xp} نجوم 🌟 | +${data.coins} شوكولاتة 🍫</small></div>${buttonHtml}`;
            card.querySelector('.task-btn').addEventListener('click', () => {
                if (isCompleted && submissionStatus !== 'rejected') return;
                selectedTaskName = data.name; selectedTaskXp = data.xp; selectedTaskCoins = data.coins;
                modalTaskName.innerText = selectedTaskName; taskModal.style.display = 'flex';
            });
            tasksContainer.appendChild(card);
        }
    });
    if (!hasTasks) tasksContainer.innerHTML = "<p>مفيش مهام متاحة ليك النهاردة.</p>";
}

closeModalBtn.addEventListener('click', () => { taskModal.style.display = 'none'; photoInput.value = ''; });
submitTaskBtn.addEventListener('click', async () => {
    const file = photoInput.files[0]; if (!file) return alert("لازم ترفع صورة!");
    submitTaskBtn.innerText = "جاري الرفع..."; submitTaskBtn.disabled = true;
    try {
        const formData = new FormData(); formData.append("file", file); formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET); formData.append("folder", "shine_proofs");
        const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, { method: "POST", body: formData });
        if (!response.ok) throw new Error("فشل الرفع"); const data = await response.json();
        await addDoc(collection(db, "Submissions"), { childId: currentChildId, childName: currentChildName, team: currentChildTeam, taskName: selectedTaskName, xpReward: selectedTaskXp, coinsReward: selectedTaskCoins, photoURL: data.secure_url, status: "pending", timestamp: new Date() });
        await createNotification(currentChildId, `تم رفع صورة مهمة (${selectedTaskName}). ⏳`);
        await createLeaderNotification(`الطفل ${currentChildName} رفع صورة لمهمة (${selectedTaskName}).`, currentChildTeam);
        alert("عاش! الصورة اترفعت."); taskModal.style.display = 'none'; photoInput.value = ''; checkUnreadNotifications(); loadChildTasks();
    } catch (error) { alert("حصل خطأ: " + error.message); } finally { submitTaskBtn.innerText = "إرسال للقائد"; submitTaskBtn.disabled = false; }
});

storeBtn.addEventListener('click', async () => {
    storeModal.style.display = 'flex'; storeItemsContainer.innerHTML = "<p>جاري التحميل...</p>";
    const childSnap = await getDoc(doc(db, "Children", currentChildId)); if (childSnap.exists()) currentChildCoins = childSnap.data().coins || 0;
    storeCoinsValue.innerText = currentChildCoins;
    const q = await getDocs(collection(db, "StoreItems"));
    storeItemsContainer.innerHTML = q.empty ? "<p>السوق فاضي.</p>" : "";
    q.forEach(d => { const data = d.data(); storeItemsContainer.innerHTML += `<div class="store-card"><span>${data.name} - ${data.price} شوكولاتة 🍫</span><button class="buy-btn" onclick="buyItem('${data.name}', ${data.price})">شراء</button></div>`; });
});
closeStoreBtn.addEventListener('click', () => storeModal.style.display = 'none');
window.buyItem = async (itemName, price) => {
    if(currentChildCoins < price) return alert("معكش شوكولاتة كفاية!");
    if(!confirm(`شراء ${itemName}؟`)) return;
    await updateDoc(doc(db, "Children", currentChildId), { coins: increment(-price) });
    await addDoc(collection(db, "Purchases"), { childId: currentChildId, childName: currentChildName, itemName, price, timestamp: new Date(), delivered: false });
    await createNotification(currentChildId, `مبروك! اشتريت ${itemName}. 🎁`);
    alert("تم الشراء!"); storeModal.style.display = 'none'; populateChildData((await getDoc(doc(db, "Children", currentChildId))).data());
};

teamZoneBtn.addEventListener('click', async () => {
    if (currentChildTeam === "بدون فريق") return alert("إنت مش في فريق!");
    teamZoneModal.style.display = 'flex'; teamZoneName.innerText = currentChildTeam; teamStoreItemsContainer.innerHTML = "<p>جاري التحميل...</p>";
    const teamSnap = await getDocs(query(collection(db, "Teams"), where("name", "==", currentChildTeam)));
    if (!teamSnap.empty) { currentChildTeamId = teamSnap.docs[0].id; currentTeamCoins = teamSnap.docs[0].data().teamCoins || 0; }
    teamCoinsValue.innerText = currentTeamCoins;
    const membersSnap = await getDocs(query(collection(db, "Children"), where("team", "==", currentChildTeam))); let teamMembersCount = membersSnap.size;
    const pSnap = await getDocs(query(collection(db, "TeamPurchases"), where("teamName", "==", currentChildTeam), where("status", "==", "voting")));
    let html = "";
    if (!pSnap.empty) {
        html += `<h4 style="text-align:right; color:#f39c12;">طلبات معلقة:</h4>`;
        pSnap.forEach(p => {
            const d = p.data(); const hasVoted = d.votes.includes(currentChildId);
            html += `<div class="inventory-item"><h4>${d.itemName} - ${d.price} شوكولاتة 🍫</h4><p>الموافقين: ${d.votes.length}/${teamMembersCount}</p>${!hasVoted ? `<button onclick="voteTeamPurchase('${p.id}', true)">موافق</button><button onclick="voteTeamPurchase('${p.id}', false)">رفض</button>` : `<p>✅ إنت وافقت</p>`}</div>`;
        });
    }
    const q = await getDocs(collection(db, "TeamStoreItems"));
    html += `<h4 style="text-align:right;">سوق الفريق:</h4>`;
    q.forEach(d => { const data = d.data(); html += `<div class="store-card"><span>${data.name} - ${data.price} شوكولاتة 🍫</span><button class="buy-btn" onclick="buyTeamItem('${data.name}', ${data.price})">طلب شراء</button></div>`; });
    teamStoreItemsContainer.innerHTML = html;
});
closeTeamZoneBtn.addEventListener('click', () => teamZoneModal.style.display = 'none');

window.voteTeamPurchase = async (id, vote) => {
    const pRef = doc(db, "TeamPurchases", id); const p = (await getDoc(pRef)).data();
    if(vote) {
        await updateDoc(pRef, { votes: arrayUnion(currentChildId) });
        const votes = (await getDoc(pRef)).data().votes.length;
        const members = (await getDocs(query(collection(db, "Children"), where("team", "==", p.teamName)))).size;
        if(votes >= members) {
            await updateDoc(pRef, { status: "approved" });
            await updateDoc(doc(db, "Teams", p.teamId), { teamCoins: increment(-p.price) });
            alert("تمت الموافقة!");
        } else alert("تم تسجيل صوتك.");
    } else {
        await updateDoc(pRef, { status: "rejected" });
        alert("تم الرفض.");
    }
    teamZoneBtn.click();
};
window.buyTeamItem = async (itemName, price) => {
    if(currentTeamCoins < price) return alert("مفيش شوكولاتة كفاية!");
    await addDoc(collection(db, "TeamPurchases"), { teamId: currentChildTeamId, teamName: currentChildTeam, itemName, price, boughtBy: currentChildName, votes: [currentChildId], status: "voting", delivered: false, timestamp: new Date() });
    alert("تم إرسال الطلب!"); teamZoneBtn.click();
};

donateBtn.addEventListener('click', async () => {
    const amount = parseInt(donateInput.value); if (isNaN(amount) || amount <= 0 || amount > currentChildCoins) return alert("رقم غير صحيح!");
    await updateDoc(doc(db, "Children", currentChildId), { coins: increment(-amount) });
    await updateDoc(doc(db, "Teams", currentChildTeamId), { teamCoins: increment(amount) });
    alert("شكراً لتبرعك!"); populateChildData((await getDoc(doc(db, "Children", currentChildId))).data()); teamZoneBtn.click();
});

myInventoryBtn.addEventListener('click', async () => {
    myInventoryModal.style.display = 'flex'; myInventoryList.innerHTML = "<p>جاري التحميل...</p>";
    const snap = await getDocs(query(collection(db, "Purchases"), where("childId", "==", currentChildId)));
    let p = []; snap.forEach(d => p.push(d.data())); p.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());
    myInventoryList.innerHTML = p.length === 0 ? "<p>مستودعك فاضي.</p>" : "";
    p.forEach(i => {
        // تم إرجاع رسالة التسليم القديمة
        let statusText = i.delivered ? "✅ تم التسليم" : "⚠️ تواصل مع القائد بسرعة خليه يسلمك هديتك";
        myInventoryList.innerHTML += `<div class="inventory-item"><h4>${i.itemName}</h4><small>${getDateStr(i.timestamp)}</small><p style="color:${i.delivered ? '#2ed573' : '#ff4757'}; font-weight:bold;">${statusText}</p></div>`;
    });
});
closeMyInventoryBtn.addEventListener('click', () => myInventoryModal.style.display = 'none');

teamInventoryBtn.addEventListener('click', async () => {
    if (currentChildTeam === "بدون فريق") return alert("إنت مش في فريق!");
    teamInventoryModal.style.display = 'flex'; teamInventoryList.innerHTML = "<p>جاري التحميل...</p>";
    const snap = await getDocs(query(collection(db, "TeamPurchases"), where("teamName", "==", currentChildTeam), where("status", "==", "approved")));
    let p = []; snap.forEach(d => p.push(d.data())); p.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());
    teamInventoryList.innerHTML = p.length === 0 ? "<p>مستودع الفرقة فاضي.</p>" : "";
    p.forEach(i => {
        // تم إرجاع رسالة التسليم القديمة
        let statusText = i.delivered ? "✅ تم التسليم" : "⚠️ تواصل مع القائد بسرعة خليه يسلمكم هديتكم";
        teamInventoryList.innerHTML += `<div class="inventory-item"><h4>${i.itemName}</h4><small>${getDateStr(i.timestamp)} - اشتراها: ${i.boughtBy}</small><p style="color:${i.delivered ? '#2ed573' : '#ff4757'}; font-weight:bold;">${statusText}</p></div>`;
    });
});
closeTeamInventoryBtn.addEventListener('click', () => teamInventoryModal.style.display = 'none');

leaderboardBtn.addEventListener('click', async () => {
    leaderboardModal.style.display = 'flex'; myTeamName.innerText = currentChildTeam;
    childrenLbList.innerHTML = "<p>جاري التحميل...</p>"; teamsLbList.innerHTML = "<p>جاري التحميل...</p>";
    const cSnap = await getDocs(collection(db, "Children")); let c = []; cSnap.forEach(d => c.push(d.data())); c.sort((a,b) => (b.xp||0) - (a.xp||0));
    childrenLbList.innerHTML = ""; c.slice(0, 10).forEach((x, i) => childrenLbList.innerHTML += `<div class="lb-item"><span>${i+1}. ${x.name}</span><strong>${x.xp||0} نجوم 🌟</strong></div>`);
    const tSnap = await getDocs(collection(db, "Teams")); let t = []; tSnap.forEach(d => t.push(d.data())); t.sort((a,b) => (b.totalXP||0) - (a.totalXP||0));
    teamsLbList.innerHTML = ""; t.forEach((x, i) => teamsLbList.innerHTML += `<div class="lb-item"><span>${i+1}. ${x.name}</span><strong>${x.totalXP||0} نجوم 🌟</strong></div>`);
});
closeLeaderboardBtn.addEventListener('click', () => leaderboardModal.style.display = 'none');

// --- 7. لوحة القائد ---
function loginLeader() {
    saveSession('leader', { team: currentLeaderTeam });
    showSection('leader'); loadPendingTasks(); loadChildrenList(); loadLeaderPurchases(); checkLeaderNotifications(); loadLeaderArchive();
}
async function checkLeaderNotifications() {
    const snap = await getDocs(query(collection(db, "LeaderNotifications"), where("read", "==", false)));
    let count = 0; snap.forEach(d => { if (currentLeaderTeam === "All" || d.data().teamName === currentLeaderTeam || d.data().teamName === "All") count++; });
    leaderNotifBadge.innerText = count; leaderNotifBadge.style.display = count > 0 ? 'block' : 'none';
}
leaderNotifBtn.addEventListener('click', async () => {
    leaderNotifModal.style.display = 'flex'; leaderNotifList.innerHTML = "<p>جاري التحميل...</p>";
    const snap = await getDocs(collection(db, "LeaderNotifications"));
    let n = []; snap.forEach(d => { if (currentLeaderTeam === "All" || d.data().teamName === currentLeaderTeam || d.data().teamName === "All") n.push({ id: d.id, ...d.data() }); });
    n.sort((a, b) => b.timestamp.toDate() - a.timestamp.toDate());
    leaderNotifList.innerHTML = n.length === 0 ? "<p>مفيش إشعارات.</p>" : "";
    n.forEach(x => leaderNotifList.innerHTML += `<div class="notif-item ${x.read ? 'read' : 'unread'}"><p>${x.message}</p><small>${getDateStr(x.timestamp)}</small></div>`);
    const batch = writeBatch(db); snap.forEach(d => { if (!d.data().read) batch.update(d.ref, { read: true }); }); await batch.commit(); leaderNotifBadge.style.display = 'none';
});
closeLeaderNotifBtn.addEventListener('click', () => leaderNotifModal.style.display = 'none');

async function loadLeaderArchive() {
    leaderArchiveList.innerHTML = "<p>جاري التحميل...</p>";
    const snap = await getDocs(collection(db, "Archives")); let a = [];
    snap.forEach(d => { if (currentLeaderTeam === "All" || d.data().teamName === currentLeaderTeam || d.data().teamName === "All") a.push({ id: d.id, ...d.data() }); });
    a.sort((x, y) => y.timestamp.toDate() - x.timestamp.toDate());
    leaderArchiveList.innerHTML = a.length === 0 ? "<p>الأرشيف فاضي.</p>" : "";
    a.forEach(x => leaderArchiveList.innerHTML += `<div class="mini-task" style="flex-direction:column; align-items:flex-start;"><strong>${x.action}</strong><small>${x.details}</small><small style="color:#aaa;">${getDateStr(x.timestamp)}</small></div>`);
}

async function loadPendingTasks() {
    pendingList.innerHTML = "<p>جاري التحميل...</p>";
    const querySnapshot = await getDocs(collection(db, "Submissions")); pendingList.innerHTML = ""; let c = 0;
    querySnapshot.forEach((d) => {
        const data = d.data();
        if (data.status === "pending" && (currentLeaderTeam === "All" || data.team === currentLeaderTeam)) {
            c++;
            pendingList.innerHTML += `<div class="leader-card"><h3>${data.childName} - ${data.taskName}</h3><p style="font-size:12px; color:#888;">${getDateStr(data.timestamp)}</p><img src="${data.photoURL}"><div class="action-btns"><button class="approve-btn" onclick="approveTask('${d.id}', '${data.childId}', ${data.xpReward}, ${data.coinsReward}, '${data.taskName}')">موافقة ✅</button><button class="reject-btn" onclick="rejectTask('${d.id}', '${data.childId}', '${data.taskName}')">رفض ❌</button></div></div>`;
        }
    });
    if (c === 0) pendingList.innerHTML = "<p>مفيش مهام مستنية.</p>";
}
window.approveTask = async (subId, childId, xp, coins, taskName) => {
    if(!confirm("تأكيد الموافقة؟")) return;
    await updateDoc(doc(db, "Submissions", subId), { status: "approved", timestamp: new Date() });
    const child = (await getDoc(doc(db, "Children", childId))).data();
    await updateDoc(doc(db, "Children", childId), { xp: increment(xp||10), coins: increment(coins||10) });
    if(child.team) { const t = await getDocs(query(collection(db, "Teams"), where("name", "==", child.team))); if(!t.empty) await updateDoc(doc(db, "Teams", t.docs[0].id), { totalXP: increment(xp||10) }); }
    await createNotification(childId, `تمت الموافقة على (${taskName})! 🎉`); alert("تم!"); loadPendingTasks(); loadSuperPendingTasks();
};
window.rejectTask = async (subId, childId, taskName) => {
    if(!confirm("تأكيد الرفض؟")) return;
    await updateDoc(doc(db, "Submissions", subId), { status: "rejected", timestamp: new Date() });
    await createNotification(childId, `تم رفض صورة مهمة (${taskName}). ❌`); loadPendingTasks(); loadSuperPendingTasks();
};

async function loadChildrenList() {
    childrenList.innerHTML = "<p>جاري التحميل...</p>";
    const querySnapshot = await getDocs(collection(db, "Children")); childrenList.innerHTML = "";
    querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (currentLeaderTeam === "All" || data.team === currentLeaderTeam) {
            childrenList.innerHTML += `<div class="child-manage-card" style="cursor:pointer;" onclick="openChildProfile('${docSnap.id}', 'leader')"><div style="display:flex; justify-content:space-between; align-items:center;"><h4 style="margin:0;">${data.name} <small style="color:#666;">(${data.team || 'بدون فريق'})</small></h4><span style="font-size:12px; color:#ff4757; font-weight:bold;">عرض ⬅️</span></div><div style="font-size:12px; color:#666; margin-top:5px;">نجوم: ${data.xp||0} | شوكولاتة: ${data.coins||0}</div></div>`;
        }
    });
}

async function loadLeaderPurchases() {
    leaderPurchasesList.innerHTML = "<p>جاري التحميل...</p>";
    const pSnap = await getDocs(collection(db, "Purchases")); let p = []; pSnap.forEach(d => p.push({ id: d.id, type: 'p', ...d.data() }));
    const tpSnap = await getDocs(query(collection(db, "TeamPurchases"), where("status", "==", "approved"))); let tp = []; tpSnap.forEach(d => tp.push({ id: d.id, type: 't', ...d.data() }));
    let a = [...p, ...tp];
    if (currentLeaderTeam !== "All") a = a.filter(x => x.teamName === currentLeaderTeam || x.team === currentLeaderTeam);
    a.sort((x, y) => y.timestamp.toDate() - x.timestamp.toDate());
    leaderPurchasesList.innerHTML = a.length === 0 ? "<p>مفيش.</p>" : "";
    a.forEach(x => { let title = x.type === 'p' ? `${x.childName}: ${x.itemName}` : `فريق ${x.teamName}: ${x.itemName}`; leaderPurchasesList.innerHTML += `<div class="mini-task" style="flex-direction:column; align-items:flex-start;"><strong>${title}</strong><div style="display:flex; justify-content:space-between; width:100%; margin-top:5px;"><span style="color:${x.delivered ? '#2ed573' : '#ff4757'};">${x.delivered ? 'تم التسليم' : 'لم يسلم'}</span><button onclick="toggleDelivery('${x.id}', '${x.type}', ${x.delivered})">تغيير</button></div></div>`; });
}
window.toggleDelivery = async (id, type, currentStatus) => {
    await updateDoc(doc(db, type === 'p' ? "Purchases" : "TeamPurchases", id), { delivered: !currentStatus });
    loadLeaderPurchases(); loadSuperPurchases();
};

// --- 8. ملف الطفل (التعديل والحذف معاً) ---
window.openChildProfile = async (childId, mode = 'leader') => {
    currentViewingChildId = childId;
    childProfileModal.style.display = 'flex'; profileContent.innerHTML = "<p>جاري التحميل...</p>";
    deleteChildBtn.style.display = mode === 'super' ? 'block' : 'none';

    const child = (await getDoc(doc(db, "Children", childId))).data();
    const subSnap = await getDocs(query(collection(db, "Submissions"), where("childId", "==", childId)));
    let tasksHtml = ""; 
    if (subSnap.empty) tasksHtml = "<p>لا يوجد سجل مهام.</p>"; 
    else { let s = []; subSnap.forEach(d => s.push(d.data())); s.sort((a,b) => b.timestamp.toDate() - a.timestamp.toDate()); s.forEach(x => tasksHtml += `<div style="font-size:12px; border-bottom:1px solid #444; padding:5px 0;">${x.taskName} - ${x.status} <small>(${getDateStr(x.timestamp)})</small></div>`); }
    
    // تم إصلاح الألوان البيضاء هنا وإرجاع التعديل
    profileContent.innerHTML = `
        <div style="text-align:right;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                <h3 style="color:#38bdf8; margin:0;">${child.name}</h3>
                <button onclick="toggleChildEditForm(true)" style="background:#f39c12; color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer; font-size:12px;">تعديل البيانات ✏️</button>
            </div>

            <div id="child-info-view">
                <p style="font-size:13px; margin:2px 0;"><b>الفريق:</b> ${child.team || 'بدون'}</p>
                <p style="font-size:13px; margin:2px 0;"><b>التليفون:</b> ${child.phone || 'غير مسجل'}</p>
                <p style="font-size:13px; margin:2px 0;"><b>العنوان:</b> ${child.address || 'غير مسجل'}</p>
                <p style="font-size:13px; margin:2px 0;"><b>نجوم:</b> ${child.xp||0} | <b>شوكولاتة:</b> ${child.coins||0}</p>
            </div>

            <div id="child-edit-form" style="display:none; background:rgba(0,0,0,0.3); padding:10px; border-radius:5px; margin-bottom:10px; border:1px solid rgba(255,255,255,0.1);">
                <input type="text" id="edit-child-name" value="${child.name}" placeholder="الاسم" style="width:100%; margin-bottom:5px; padding:8px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                <input type="text" id="edit-child-pin" value="${child.pin}" placeholder="الكود السري" style="width:100%; margin-bottom:5px; padding:8px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                <input type="text" id="edit-child-team" value="${child.team}" placeholder="الفريق" style="width:100%; margin-bottom:5px; padding:8px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                <input type="text" id="edit-child-phone" value="${child.phone || ''}" placeholder="التليفون" style="width:100%; margin-bottom:5px; padding:8px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                <input type="text" id="edit-child-address" value="${child.address || ''}" placeholder="العنوان" style="width:100%; margin-bottom:5px; padding:8px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
                <div style="display:flex; gap:5px;">
                    <button onclick="saveChildData('${childId}')" style="flex:1; background:#2ed573; color:white; border:none; padding:8px; border-radius:5px;">حفظ</button>
                    <button onclick="toggleChildEditForm(false)" style="flex:1; background:#ff4757; color:white; border:none; padding:8px; border-radius:5px;">إلغاء</button>
                </div>
            </div>

            <hr style="border:0; border-top:1px solid #444; margin:10px 0;">
            <h4>سجل المهام:</h4>
            <div style="max-height:100px; overflow-y:auto; background:rgba(0,0,0,0.3); padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.1);">${tasksHtml}</div>
            
            <hr style="border:0; border-top:1px solid #444; margin:10px 0;">
            <h4 style="color:#2ed573;">إرسال ظرف (نجوم/شوكولاتة):</h4>
            <select id="env-type" style="width:100%; padding:8px; margin-bottom:5px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px;">
                <option value="xp">نجوم (XP)</option><option value="coins">شوكولاتة (Coins)</option>
            </select>
            <input type="number" id="env-amount" placeholder="العدد" style="width:100%; padding:8px; margin-bottom:5px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
            <input type="text" id="env-message" placeholder="الرسالة" style="width:100%; padding:8px; margin-bottom:5px; background:rgba(0,0,0,0.4); color:white; border:1px solid #444; border-radius:5px; box-sizing:border-box;">
            <button onclick="sendEnvelope('${childId}')" style="background:#2ed573; color:white; padding:10px; border:none; border-radius:5px; width:100%; cursor:pointer;">إرسال الظرف ✉️</button>
        </div>`;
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
    try {
        await updateDoc(doc(db, "Children", childId), { name, pin, team, phone, address });
        alert("تم حفظ التعديلات!");
        openChildProfile(childId); loadChildrenList(); loadSuperChildrenList();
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

window.sendEnvelope = async (childId) => {
    const type = document.getElementById('env-type').value; const amount = parseInt(document.getElementById('env-amount').value); const message = document.getElementById('env-message').value || "بدون رسالة";
    if (isNaN(amount) || amount === 0) return alert("رقم غير صحيح!");
    await addDoc(collection(db, "Envelopes"), { childId, type, amount, message, read: false, timestamp: new Date() });
    await updateDoc(doc(db, "Children", childId), { [type]: increment(amount) });
    alert("تم إرسال الظرف!"); openChildProfile(childId);
};

// --- 9. لوحة القائد الأعلى (مختصرة للتوضيح) ---
function loginSuperAdmin() {
    saveSession('super', {});
    showSection('super'); loadSuperPendingTasks(); loadSuperChildrenList(); loadSuperPurchases(); loadAvailableTasks(); loadAdminStore(); loadAdminTeams(); loadAdminTeamStore(); loadAdminLeaders(); loadSuperArchive(); loadImagesToDelete();
}
async function loadSuperPendingTasks() { superPendingList.innerHTML = "<p>جاري التحميل...</p>"; const snap = await getDocs(collection(db, "Submissions")); let c=0; superPendingList.innerHTML=""; snap.forEach(d => { const data = d.data(); if(data.status==="pending") { c++; superPendingList.innerHTML += `<div class="leader-card"><h3>${data.childName}</h3><img src="${data.photoURL}"><div class="action-btns"><button class="approve-btn" onclick="approveTask('${d.id}', '${data.childId}', ${data.xpReward}, ${data.coinsReward}, '${data.taskName}')">موافقة</button><button class="reject-btn" onclick="rejectTask('${d.id}', '${data.childId}', '${data.taskName}')">رفض</button></div></div>`; } }); if(c===0) superPendingList.innerHTML="<p>فاضي.</p>"; }
async function loadSuperChildrenList() { superChildrenList.innerHTML = ""; const snap = await getDocs(collection(db, "Children")); snap.forEach(d => { const data = d.data(); superChildrenList.innerHTML += `<div class="child-manage-card" onclick="openChildProfile('${d.id}', 'super')"><h4>${data.name} (${data.team})</h4></div>`; }); }
async function loadSuperPurchases() { superPurchasesList.innerHTML = "<p>جاري التحميل...</p>"; const p = await getDocs(collection(db, "Purchases")); let a=[]; p.forEach(d=>a.push({id:d.id, type:'p', ...d.data()})); superPurchasesList.innerHTML = a.length===0?"<p>فاضي</p>":""; a.forEach(x=>superPurchasesList.innerHTML+=`<div class="mini-task">${x.childName} - ${x.itemName} <button onclick="toggleDelivery('${x.id}','p',${x.delivered})">${x.delivered?'إلغاء':'تأكيد'}</button></div>`); }
async function loadAvailableTasks() { availableTasksList.innerHTML = ""; const snap = await getDocs(collection(db, "Tasks")); snap.forEach(d => { const data = d.data(); availableTasksList.innerHTML += `<div class="mini-task"><span>${data.name} (🌟${data.xp} | 🍫${data.coins})</span><div><button onclick="deleteTask('${d.id}')" style="color:red; background:none; border:none;">❌</button></div></div>`; }); }
window.deleteTask = async (id) => { if(confirm("حذف؟")) await deleteDoc(doc(db, "Tasks", id)); loadAvailableTasks(); };
document.getElementById('add-task-btn').addEventListener('click', async () => {
    const name = document.getElementById('new-task-name').value; const xp = parseInt(document.getElementById('new-task-xp').value)||10; const coins = parseInt(document.getElementById('new-task-coins').value)||10;
    if(!name) return alert("اكتب الاسم!"); await addDoc(collection(db, "Tasks"), { name, xp, coins, type: document.getElementById('new-task-type').value }); alert("تمت الإضافة!"); loadAvailableTasks();
});
async function loadAdminStore() { adminStoreList.innerHTML = ""; const snap = await getDocs(collection(db, "StoreItems")); snap.forEach(d => { const data = d.data(); adminStoreList.innerHTML += `<div class="mini-task"><span>${data.name} (${data.price})</span><button onclick="deleteStoreItem('${d.id}')">❌</button></div>`; }); }
window.deleteStoreItem = async (id) => { if(confirm("حذف؟")) await deleteDoc(doc(db, "StoreItems", id)); loadAdminStore(); };
document.getElementById('add-store-item-btn').addEventListener('click', async () => {
    const n = document.getElementById('new-item-name').value; const p = parseInt(document.getElementById('new-item-price').value);
    if(n && p) { await addDoc(collection(db, "StoreItems"), { name:n, price:p }); loadAdminStore(); alert("تم!"); }
});
async function loadAdminTeams() { adminTeamsList.innerHTML = ""; const snap = await getDocs(collection(db, "Teams")); snap.forEach(d => { const data = d.data(); adminTeamsList.innerHTML += `<div class="mini-task"><span>${data.name}</span><button onclick="deleteTeam('${d.id}')">❌</button></div>`; }); }
window.deleteTeam = async (id) => { if(confirm("حذف؟")) await deleteDoc(doc(db, "Teams", id)); loadAdminTeams(); };
document.getElementById('add-team-btn').addEventListener('click', async () => {
    const n = document.getElementById('new-team-name').value; const l = document.getElementById('new-team-leader').value;
    if(n && l) { await addDoc(collection(db, "Teams"), { name:n, leaderName:l, totalXP:0, teamCoins:0 }); loadAdminTeams(); alert("تم!"); }
});
async function loadAdminTeamStore() { adminTeamStoreList.innerHTML = ""; const snap = await getDocs(collection(db, "TeamStoreItems")); snap.forEach(d => { const data = d.data(); adminTeamStoreList.innerHTML += `<div class="mini-task"><span>${data.name}</span><button onclick="deleteTeamStoreItem('${d.id}')">❌</button></div>`; }); }
window.deleteTeamStoreItem = async (id) => { if(confirm("حذف؟")) await deleteDoc(doc(db, "TeamStoreItems", id)); loadAdminTeamStore(); };
document.getElementById('add-team-store-item-btn').addEventListener('click', async () => {
    const n = document.getElementById('new-team-item-name').value; const p = parseInt(document.getElementById('new-team-item-price').value);
    if(n && p) { await addDoc(collection(db, "TeamStoreItems"), { name:n, price:p }); loadAdminTeamStore(); alert("تم!"); }
});
async function loadAdminLeaders() { adminLeadersList.innerHTML = ""; const snap = await getDocs(collection(db, "Leaders")); snap.forEach(d => { const data = d.data(); adminLeadersList.innerHTML += `<div class="mini-task"><span>${data.name} (${data.pin})</span><button onclick="deleteLeader('${d.id}')">❌</button></div>`; }); }
window.deleteLeader = async (id) => { if(confirm("حذف؟")) await deleteDoc(doc(db, "Leaders", id)); loadAdminLeaders(); };
document.getElementById('add-leader-btn').addEventListener('click', async () => {
    const n = document.getElementById('new-leader-name').value; const p = document.getElementById('new-leader-pin').value; const t = document.getElementById('new-leader-team').value;
    if(n && p) { await addDoc(collection(db, "Leaders"), { name:n, pin:p, team:t }); loadAdminLeaders(); alert("تم!"); }
});
async function loadSuperArchive() { superArchiveList.innerHTML = "<p>جاري التحميل...</p>"; const snap = await getDocs(collection(db, "Archives")); superArchiveList.innerHTML=""; snap.forEach(d=>superArchiveList.innerHTML += `<div class="mini-task">${d.data().action}</div>`); }
async function loadImagesToDelete() { superDeleteImagesList.innerHTML = ""; const snap = await getDocs(collection(db, "Images_To_Delete")); snap.forEach(d => { superDeleteImagesList.innerHTML += `<div class="mini-task"><a href="https://console.cloudinary.com/console/media_library" target="_blank">فتح كلاود</a><button onclick="deleteImageRecord('${d.id}')">تم المسح</button></div>`; }); }
window.deleteImageRecord = async (id) => { await deleteDoc(doc(db, "Images_To_Delete", id)); loadImagesToDelete(); };
document.getElementById('save-super-pin-btn').addEventListener('click', async () => { const p = document.getElementById('new-super-pin').value; if(p) { await setDoc(doc(db, "Settings", "Config"), { superAdminPin: p }); superAdminPin = p; alert("تم!"); } });
document.getElementById('add-child-btn').addEventListener('click', async () => {
    const n = document.getElementById('new-child-name').value; const p = document.getElementById('new-child-pin').value; const t = document.getElementById('new-child-team').value;
    if(n && p) { await addDoc(collection(db, "Children"), { name:n, pin:p, team:t, xp:0, coins:0 }); loadSuperChildrenList(); alert("تم!"); }
});

// التابات
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        const parent = e.target.closest('.leader-tabs');
        parent.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        parent.parentElement.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
        e.target.classList.add('active'); document.getElementById(e.target.dataset.target).style.display = 'block';
    });
});

function toggleTaskFields() {
    const type = document.getElementById('new-task-type').value;
    document.getElementById('date-field').style.display = type === 'once' ? 'block' : 'none';
    document.getElementById('day-field').style.display = type === 'weekly' ? 'block' : 'none';
    document.getElementById('recurring-field').style.display = type !== 'once' ? 'block' : 'none';
    }

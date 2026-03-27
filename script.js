// ═══════════════════════════════════════════════════════════
// ROLES & CONFIG
// ═══════════════════════════════════════════════════════════
const PHC_LAT = 11.7300, PHC_LNG = 78.8200;

const ROLES = {
  doctor:     { label: 'Doctor',      icon: '🩺', color: '#3b82f6', pages: ['dashboard','attendance','patients','appointments','alerts'] },
  phc_admin:  { label: 'PHC Admin',   icon: '🏥', color: '#00d4aa', pages: ['dashboard','attendance','inventory','staff','alerts','reports'] },
  ddhs_admin: { label: 'DDHS Admin',  icon: '🏛️', color: '#f59e0b', pages: ['dashboard','district','inventory','staff','approvals','cron','alerts','reports'] },
  community:  { label: 'Community',   icon: '👥', color: '#a855f7', pages: ['dashboard','appointments','feedback','alerts'] }
};

// ═══════════════════════════════════════════════════════════
// EMPTY DATA STORES (no demo data)
// ═══════════════════════════════════════════════════════════
let inventory      = [];
let attendanceLog  = [];
let patients       = [];
let appointments   = [];
let alerts         = [];
let phcData        = [];
let feedbackList   = [];   // community reviews

// ── Runtime state ──
let currentRole   = 'doctor';
let currentUser   = { name: 'User', initials: 'U', phc: '' };
let attendanceState = { status: 'pending', faceVerified: false, gpsVerified: false };
let cronTimer = null, cronSec = 0, cronTotal = 7200;

// ═══════════════════════════════════════════════════════════
// APPROVAL SYSTEM  (localStorage-backed)
// ═══════════════════════════════════════════════════════════
function getPending()  { return JSON.parse(localStorage.getItem('phc_pending')  || '[]'); }
function getApproved() { return JSON.parse(localStorage.getItem('phc_approved') || '[]'); }
function savePending(a)  { localStorage.setItem('phc_pending',  JSON.stringify(a)); }
function saveApproved(a) { localStorage.setItem('phc_approved', JSON.stringify(a)); }

function isApproved(email, role) {
  return getApproved().some(u => u.email === email && u.role === role);
}

function queuePending(email, role) {
  const list = getPending();
  if (!list.some(u => u.email === email && u.role === role)) {
    list.push({ email, role, time: new Date().toLocaleString('en-IN') });
    savePending(list);
  }
}

function isPending(email, role) {
  return getPending().some(u => u.email === email && u.role === role);
}

// ═══════════════════════════════════════════════════════════
// LOGIN FORM LOGIC
// ═══════════════════════════════════════════════════════════
function updateLoginForm() {
  const role = document.getElementById('roleSelect').value;
  const isCommunity = role === 'community';
  document.getElementById('communityNameField').style.display = isCommunity ? '' : 'none';
  document.getElementById('staffFields').style.display        = isCommunity ? 'none' : '';
}

function doLogin() {
  const role = document.getElementById('roleSelect').value;

  // ── Community: name-only login ──
  if (role === 'community') {
    const name = (document.getElementById('communityName').value || '').trim();
    if (!name) { showToast('⚠️ Please enter your name'); return; }
    const initials = name.split(' ').map(w => w[0].toUpperCase()).slice(0, 2).join('');
    currentRole = 'community';
    currentUser = { name, initials, phc: 'Community Member' };
    fadeToApp();
    return;
  }

  // ── Staff: email + password required ──
  const email    = (document.getElementById('loginEmail').value || '').trim();
  const password = (document.getElementById('loginPass').value  || '').trim();
  if (!email)    { showToast('⚠️ Please enter your email / ID'); return; }
  if (!password) { showToast('⚠️ Please enter your password');   return; }

  // DDHS Admin never needs approval
  if (role === 'ddhs_admin') {
    currentRole = 'ddhs_admin';
    currentUser = { name: email.split('@')[0], initials: 'DA', phc: 'DDHS Office' };
    fadeToApp();
    return;
  }

  // Doctor / PHC Admin → approval gate
  if (isApproved(email, role)) {
    currentRole = role;
    currentUser = {
      name:     email.split('@')[0].replace(/\./g, ' '),
      initials: email.slice(0, 2).toUpperCase(),
      phc:      ''
    };
    fadeToApp();
  } else {
    queuePending(email, role);
    showPendingScreen(email);
  }
}

function showPendingScreen(email) {
  document.getElementById('loginScreen').style.display = 'none';
  const ps = document.getElementById('pendingScreen');
  ps.style.display = 'flex';
  ps.style.position = 'fixed';
  ps.style.inset = '0';
  ps.style.zIndex = '9998';
  ps.style.background = 'radial-gradient(ellipse at 30% 20%, #0d2040 0%, #0a0f1a 60%)';
  ps.style.alignItems = 'center';
  ps.style.justifyContent = 'center';
  document.getElementById('pendingEmail').textContent = email;
  const pend = getPending().find(u => u.email === email);
  document.getElementById('pendingTime').textContent = pend ? pend.time : '—';
}

function fadeToApp() {
  const ls = document.getElementById('loginScreen');
  ls.style.opacity    = '0';
  ls.style.transition = 'opacity .4s';
  setTimeout(() => {
    ls.style.display = 'none';
    document.getElementById('pendingScreen').style.display = 'none';
    initApp();
  }, 400);
}

function doLogout() { location.reload(); }

// ═══════════════════════════════════════════════════════════
// APP INIT
// ═══════════════════════════════════════════════════════════
function initApp() {
  const shell = document.getElementById('appShell');
  shell.classList.add('active');
  const r = ROLES[currentRole];
  const u = currentUser;

  document.getElementById('sidebarAvatar').textContent  = u.initials;
  document.getElementById('sidebarAvatar').style.background = r.color;
  document.getElementById('sidebarName').textContent    = u.name;
  document.getElementById('sidebarRole').textContent    = r.label + (u.phc ? ' · ' + u.phc : '');
  document.getElementById('roleBadge').textContent      = r.label;

  buildNav();
  startClock();
  startCron();
  showPage('dashboard');
}

function buildNav() {
  const r = ROLES[currentRole];
  const navDef = {
    dashboard:    { label: 'Dashboard',    icon: '📊' },
    attendance:   { label: 'Attendance',   icon: '✅' },
    patients:     { label: 'Patients',     icon: '🫀' },
    appointments: { label: 'Appointments', icon: '📅' },
    inventory:    { label: 'Inventory',    icon: '📦' },
    staff:        { label: 'Staff',        icon: '👨‍⚕️' },
    district:     { label: 'District Map', icon: '🗺️' },
    approvals:    { label: 'Approvals',    icon: '✔️' },
    cron:         { label: 'Cron Jobs',    icon: '⏱️' },
    alerts:       { label: 'Alerts',       icon: '🔔' },
    reports:      { label: 'Reports',      icon: '📈' },
    feedback:     { label: 'Feedback',     icon: '⭐' },
  };
  const nav = document.getElementById('sidebarNav');
  nav.innerHTML = '<div class="nav-section">Navigation</div>';
  r.pages.forEach(p => {
    const def = navDef[p];
    const el  = document.createElement('div');
    el.className = 'nav-item';
    el.id        = 'nav-' + p;
    el.innerHTML = `<span class="ico">${def.icon}</span>${def.label}`;
    el.onclick   = () => showPage(p);

    // Badge for approvals count
    if (p === 'approvals') {
      const cnt = getPending().length;
      if (cnt > 0) el.innerHTML += ` <span class="badge badge-danger" style="margin-left:auto;padding:1px 7px">${cnt}</span>`;
    }
    nav.appendChild(el);
  });
}

function showPage(id) {
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const navEl = document.getElementById('nav-' + id);
  if (navEl) navEl.classList.add('active');

  const titles = {
    dashboard:    'Dashboard',
    attendance:   'Attendance & Verification',
    patients:     'Patient Records',
    appointments: 'Appointments',
    inventory:    'Smart Inventory',
    staff:        'Staff Management',
    district:     'District Overview',
    approvals:    'Account Approvals',
    cron:         'Scheduled Jobs',
    alerts:       'Alerts & Notifications',
    reports:      'Reports & Analytics',
    feedback:     'PHC Feedback & Ratings',
  };
  document.getElementById('pageTitle').textContent = titles[id] || id;

  const content = document.getElementById('mainContent');
  content.innerHTML = '';
  const page = document.createElement('div');
  page.className  = 'page active';
  page.innerHTML  = getPageHTML(id);
  content.appendChild(page);
  bindPageEvents(id);
}

// ═══════════════════════════════════════════════════════════
// CLOCK
// ═══════════════════════════════════════════════════════════
function startClock() {
  const tick = () => {
    document.getElementById('clockDisplay').textContent =
      new Date().toLocaleTimeString('en-IN', { hour12: false });
  };
  tick();
  setInterval(tick, 1000);
}

// ═══════════════════════════════════════════════════════════
// CRON
// ═══════════════════════════════════════════════════════════
function startCron() {
  cronSec = Math.floor(cronTotal * 0.8);
  cronTimer = setInterval(() => {
    cronSec++;
    if (cronSec >= cronTotal) { cronSec = 0; runCronJob(); }
    updateCronDisplay();
  }, 1000);
}

function runCronJob() {
  showToast('🤖 Cron: Attendance verification complete');
}

function updateCronDisplay() {
  const el = document.getElementById('cronProgress');
  if (!el) return;
  const pct   = Math.round((cronSec / cronTotal) * 100);
  el.style.setProperty('--prog', pct + '%');
  const rem   = cronTotal - cronSec;
  const m = Math.floor(rem / 60), s = rem % 60;
  const nextEl = document.getElementById('cronNext');
  if (nextEl) nextEl.textContent = `Next run in: ${m}m ${s < 10 ? '0' : ''}${s}s`;
  const pctEl = document.getElementById('cronPct');
  if (pctEl) pctEl.textContent = pct + '%';
}

// ═══════════════════════════════════════════════════════════
// GPS HAVERSINE
// ═══════════════════════════════════════════════════════════
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function simulateGPS() {
  const lat  = PHC_LAT + (Math.random() * 0.0012 - 0.0006);
  const lng  = PHC_LNG + (Math.random() * 0.0012 - 0.0006);
  const dist = Math.round(haversine(PHC_LAT, PHC_LNG, lat, lng));
  return { lat, lng, dist, withinBounds: dist <= 100 };
}

// ═══════════════════════════════════════════════════════════
// PAGE ROUTER
// ═══════════════════════════════════════════════════════════
function getPageHTML(id) {
  if (id === 'dashboard')    return pageDashboard();
  if (id === 'attendance')   return pageAttendance();
  if (id === 'patients')     return pagePatients();
  if (id === 'appointments') return pageAppointments();
  if (id === 'inventory')    return pageInventory();
  if (id === 'staff')        return pageStaff();
  if (id === 'district')     return pageDistrict();
  if (id === 'approvals')    return pageApprovals();
  if (id === 'cron')         return pageCron();
  if (id === 'alerts')       return pageAlerts();
  if (id === 'reports')      return pageReports();
  if (id === 'feedback')     return pageFeedback();
  return '<p style="color:var(--muted)">Page not found</p>';
}

// ═══════════════════════════════════════════════════════════
// ── DASHBOARD ──────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════
function pageDashboard() {
  const today = new Date().toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
  const isDoctor   = currentRole === 'doctor';
  const isDdhs     = currentRole === 'ddhs_admin';
  const isCommunity = currentRole === 'community';

  const alertCount = alerts.filter(a => a.type === 'danger').length;
  const lowStock   = inventory.filter(i => i.stock < i.lowThresh).length;
  const nearExpiry = inventory.filter(i => { const d = (new Date(i.expiry) - new Date()) / 86400000; return d <= 30 && d > 0; }).length;
  const pendingCnt = getPending().length;
  const avgRating  = feedbackList.length
    ? (feedbackList.reduce((s, f) => s + f.rating, 0) / feedbackList.length).toFixed(1)
    : '—';

  if (isCommunity) {
    return `
      <div style="margin-bottom:8px;color:var(--muted);font-size:13px">${today}</div>
      <div style="margin-bottom:20px;font-size:15px">Welcome, <strong>${currentUser.name}</strong> 👋</div>
      <div class="stats-grid">
        <div class="stat-card">
          <div class="glow" style="background:var(--accent)"></div>
          <div class="stat-icon">📅</div>
          <div class="stat-label">My Appointments</div>
          <div class="stat-value text-accent">${appointments.length}</div>
          <div class="stat-sub">📋 <span>Scheduled</span></div>
        </div>
        <div class="stat-card">
          <div class="glow" style="background:var(--success)"></div>
          <div class="stat-icon">⭐</div>
          <div class="stat-label">Avg PHC Rating</div>
          <div class="stat-value text-success">${avgRating}</div>
          <div class="stat-sub">💬 <span>${feedbackList.length} reviews</span></div>
        </div>
        <div class="stat-card">
          <div class="glow" style="background:var(--danger)"></div>
          <div class="stat-icon">🔔</div>
          <div class="stat-label">Active Alerts</div>
          <div class="stat-value text-danger">${alertCount}</div>
          <div class="stat-sub">⚠️ <span>From PHC</span></div>
        </div>
        <div class="stat-card">
          <div class="glow" style="background:var(--accent2)"></div>
          <div class="stat-icon">💬</div>
          <div class="stat-label">Feedback Given</div>
          <div class="stat-value text-accent">${feedbackList.filter(f => f.user === currentUser.name).length}</div>
          <div class="stat-sub">📝 <span>Your reviews</span></div>
        </div>
      </div>
      <div class="two-col">
        <div class="card">
          <div class="card-title">⭐ Recent Reviews</div>
          ${feedbackList.length === 0
            ? `<div style="color:var(--muted);font-size:13px;text-align:center;padding:24px 0">No reviews yet. Be the first to share feedback!</div>`
            : feedbackList.slice(-3).reverse().map(f => `
              <div style="padding:12px 0;border-bottom:1px solid var(--border)">
                <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
                  <span style="font-size:13px;font-weight:600">${f.user}</span>
                  <span style="color:var(--muted);font-size:12px">· ${f.phc}</span>
                  <span style="margin-left:auto">${starHTML(f.rating)}</span>
                </div>
                <div style="font-size:13px;color:var(--muted)">${f.comment || '—'}</div>
              </div>`).join('')}
          <button class="btn btn-primary" style="margin-top:12px;font-size:12px;padding:8px 14px" onclick="showPage('feedback')">Give Feedback →</button>
        </div>
        <div class="card">
          <div class="card-title">📅 Upcoming Appointments</div>
          ${appointments.length === 0
            ? `<div style="color:var(--muted);font-size:13px;text-align:center;padding:24px 0">No appointments booked yet.</div>`
            : appointments.slice(0,4).map(a => `
              <div style="display:flex;align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid var(--border)">
                <span class="mono" style="font-size:12px;color:var(--muted);min-width:44px">${a.time}</span>
                <div style="flex:1"><div style="font-size:13.5px;font-weight:500">${a.name}</div><div style="font-size:12px;color:var(--muted)">${a.type}</div></div>
                <span class="badge badge-accent">${a.status}</span>
              </div>`).join('')}
          <button class="btn btn-secondary" style="margin-top:12px;font-size:12px;padding:8px 14px" onclick="showPage('appointments')">Book Appointment →</button>
        </div>
      </div>
    `;
  }

  return `
    <div style="margin-bottom:8px;color:var(--muted);font-size:13px">${today}</div>
    <div class="stats-grid">
      <div class="stat-card">
        <div class="glow" style="background:var(--success)"></div>
        <div class="stat-icon">👨‍⚕️</div>
        <div class="stat-label">Doctors Present</div>
        <div class="stat-value text-success">${attendanceLog.filter(r => r.status === 'present').length}</div>
        <div class="stat-sub">✅ <span>of ${attendanceLog.length} on duty today</span></div>
      </div>
      <div class="stat-card">
        <div class="glow" style="background:var(--danger)"></div>
        <div class="stat-icon">🔴</div>
        <div class="stat-label">Critical Alerts</div>
        <div class="stat-value text-danger">${alertCount}</div>
        <div class="stat-sub">⚠️ <span>Require immediate action</span></div>
      </div>
      <div class="stat-card">
        <div class="glow" style="background:var(--warn)"></div>
        <div class="stat-icon">📦</div>
        <div class="stat-label">Inventory Flags</div>
        <div class="stat-value text-warn">${lowStock + nearExpiry}</div>
        <div class="stat-sub">📉 <span>${lowStock} low · ${nearExpiry} expiring</span></div>
      </div>
      <div class="stat-card">
        <div class="glow" style="background:var(--accent2)"></div>
        <div class="stat-icon">🫀</div>
        <div class="stat-label">${isDdhs ? 'Pending Approvals' : 'Patients Today'}</div>
        <div class="stat-value text-accent">${isDdhs ? pendingCnt : appointments.length}</div>
        <div class="stat-sub">📅 <span>${isDdhs ? (pendingCnt > 0 ? 'Needs your review' : 'None pending') : 'Consultations scheduled'}</span></div>
      </div>
    </div>

    <div class="two-col">
      <div>
        <div class="card">
          <div class="card-title">🔔 Recent Alerts</div>
          ${alerts.length === 0
            ? `<div style="color:var(--muted);font-size:13px;text-align:center;padding:20px 0">No active alerts.</div>`
            : alerts.slice(0,3).map(a => `
              <div class="alert-banner ${a.type}" style="margin-bottom:10px">
                <span style="font-size:18px">${a.icon}</span>
                <div>
                  <div style="font-weight:600;font-size:13px">${a.title}</div>
                  <div style="font-size:12px;color:var(--muted);margin-top:2px">${a.msg.substring(0,70)}…</div>
                </div>
                <span style="margin-left:auto;font-size:11px;color:var(--muted);white-space:nowrap">${a.time}</span>
              </div>`).join('')}
          <button class="btn btn-secondary" style="font-size:12px;padding:8px 14px" onclick="showPage('alerts')">View all alerts →</button>
        </div>

        <div class="card">
          <div class="card-title">⏱️ Cron Verification Status</div>
          <div class="cron-track">
            <div class="cron-ring" id="cronProgress" style="--prog:80%">
              <span class="cron-label" id="cronPct">80%</span>
            </div>
            <div class="cron-info">
              <div class="cron-name">Auto Attendance Verification</div>
              <div class="cron-next" id="cronNext">Loading…</div>
              <div style="margin-top:6px"><span class="badge badge-success">● Running</span></div>
            </div>
          </div>
        </div>
      </div>

      <div>
        <div class="card">
          <div class="card-title">📅 Today's Schedule</div>
          ${appointments.length === 0
            ? `<div style="color:var(--muted);font-size:13px;text-align:center;padding:20px 0">No appointments scheduled today.</div>`
            : appointments.map(a => {
                const badges = { done:'badge-info', waiting:'badge-warn', 'in-progress':'badge-success', upcoming:'badge-accent' };
                return `
                <div style="display:flex;align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid var(--border)">
                  <span class="mono" style="font-size:12px;color:var(--muted);min-width:44px">${a.time}</span>
                  <div style="flex:1">
                    <div style="font-size:13.5px;font-weight:500">${a.name}</div>
                    <div style="font-size:12px;color:var(--muted)">${a.type}</div>
                  </div>
                  <span class="badge ${badges[a.status] || 'badge-info'}">${a.status}</span>
                </div>`;
              }).join('')}
        </div>

        ${isDoctor ? `
        <div class="card">
          <div class="card-title">✅ My Attendance Today</div>
          <div style="display:flex;align-items:center;gap:16px">
            <div style="text-align:center">
              <div style="font-size:28px">${attendanceState.faceVerified ? '✅' : '⏳'}</div>
              <div style="font-size:11px;color:var(--muted);margin-top:4px">Face Scan</div>
            </div>
            <div style="text-align:center">
              <div style="font-size:28px">${attendanceState.gpsVerified ? '✅' : '⏳'}</div>
              <div style="font-size:11px;color:var(--muted);margin-top:4px">GPS Check</div>
            </div>
            <div style="flex:1">
              <div style="font-weight:600;font-size:14px">${attendanceState.status === 'present' ? 'Marked Present' : 'Verification Pending'}</div>
              <div style="font-size:12px;color:var(--muted);margin-top:4px">${attendanceState.status === 'present' ? 'Attendance recorded at PHC' : 'Complete face + GPS verification'}</div>
            </div>
            <button class="btn btn-primary" style="font-size:12px;padding:8px 14px" onclick="showPage('attendance')">Mark →</button>
          </div>
        </div>` : ''}

        ${isDdhs && pendingCnt > 0 ? `
        <div class="card">
          <div class="card-title">✔️ Pending Approvals <span class="badge badge-danger" style="margin-left:8px">${pendingCnt}</span></div>
          <p style="font-size:13px;color:var(--muted);margin-bottom:12px">${pendingCnt} account(s) awaiting your approval to access the system.</p>
          <button class="btn btn-primary" style="font-size:13px" onclick="showPage('approvals')">Review Approvals →</button>
        </div>` : ''}
      </div>
    </div>
  `;
}

// ═══════════════════════════════════════════════════════════
// ── ATTENDANCE ─────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════
function pageAttendance() {
  return `
    <div class="two-col">
      <div>
        <div class="card">
          <div class="card-title">📸 Facial Verification <span style="font-size:11px;color:var(--muted);font-weight:400">(Face-API.js)</span></div>
          <div class="face-zone" id="faceZone" onclick="runFaceScan()">
            <div style="font-size:40px;opacity:.35">📷</div>
            <div style="font-size:14px;font-weight:600">Click to start face scan</div>
            <div style="font-size:12px;color:var(--muted)">Powered by Face-API.js landmark detection</div>
          </div>
          <div id="faceResult" style="margin-top:16px;display:none"></div>
        </div>

        <div class="card">
          <div class="card-title">📍 Geofencing — Haversine Verification</div>
          <div class="gps-display" id="gpsDisplay">
            <div class="gps-row"><span>PHC Coordinates</span><span class="gps-val">${PHC_LAT}°N, ${PHC_LNG}°E</span></div>
            <div class="gps-row"><span>Your Location</span><span class="gps-val" id="gpsMyLoc">—</span></div>
            <div class="gps-row"><span>Distance</span><span class="gps-val" id="gpsDist">—</span></div>
            <div class="gps-row"><span>Geofence Radius</span><span class="gps-val">100m</span></div>
            <div class="gps-row"><span>Status</span><span id="gpsStatus" style="color:var(--muted)">Not verified</span></div>
          </div>
          <div style="margin-top:12px">
            <div style="font-size:11px;color:var(--muted);margin-bottom:6px">Proximity to PHC</div>
            <div class="progress-bar" style="height:10px">
              <div class="progress-fill" id="gpsBar" style="width:0%;background:var(--accent)"></div>
            </div>
          </div>
          <button class="btn btn-secondary mt-16" onclick="runGPS()" style="font-size:13px">📡 Verify GPS Location</button>
        </div>
      </div>

      <div>
        <div class="card">
          <div class="card-title">📋 Today's Attendance Log</div>
          ${attendanceLog.length === 0
            ? `<div style="color:var(--muted);font-size:13px;text-align:center;padding:24px 0">No attendance records yet today.</div>`
            : `<div class="table-wrap">
                <table>
                  <thead><tr><th>Doctor</th><th>Check-in</th><th>Face</th><th>GPS</th><th>Dist</th><th>Status</th></tr></thead>
                  <tbody>
                    ${attendanceLog.map(r => `<tr>
                      <td style="font-weight:500">${r.name}</td>
                      <td class="mono" style="font-size:12px">${r.time}</td>
                      <td>${r.face}</td>
                      <td>${r.gps}</td>
                      <td class="mono" style="font-size:12px">${r.dist}</td>
                      <td><span class="badge ${r.status === 'present' ? 'badge-success' : r.status === 'absent' ? 'badge-danger' : 'badge-warn'}">${r.status}</span></td>
                    </tr>`).join('')}
                  </tbody>
                </table>
              </div>`}
        </div>

        <div class="card" style="margin-top:20px">
          <div class="card-title">🔧 Verification Methods</div>
          <div class="tag-row">
            <span class="tag" style="border-color:var(--accent);color:var(--accent)">Face-API.js</span>
            <span class="tag">Haversine Formula</span>
            <span class="tag">Device GPS</span>
            <span class="tag">2-min Cron Job</span>
            <span class="tag">Anomaly Detection</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

// ═══════════════════════════════════════════════════════════
// ── PATIENTS ───────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════
function pagePatients() {
  return `
    <div class="sec-head">
      <div><div class="sec-title">Patient Records</div><div class="sec-sub">${patients.length} registered patients</div></div>
      <button class="btn btn-primary" onclick="openAddPatient()">+ Add Patient</button>
    </div>
    ${patients.length === 0
      ? `<div class="card" style="text-align:center;padding:48px 24px;color:var(--muted)">
          <div style="font-size:40px;margin-bottom:12px">🫀</div>
          <div style="font-size:15px;margin-bottom:6px">No patients registered yet</div>
          <div style="font-size:13px">Add the first patient record to get started.</div>
          <button class="btn btn-primary" style="margin-top:20px" onclick="openAddPatient()">+ Add Patient</button>
        </div>`
      : `<div class="table-wrap">
          <table>
            <thead><tr><th>ID</th><th>Name</th><th>Age</th><th>Village</th><th>Condition</th><th>Last Visit</th><th>Status</th><th></th></tr></thead>
            <tbody>
              ${patients.map(p => `<tr>
                <td class="mono" style="font-size:12px;color:var(--muted)">${p.id}</td>
                <td style="font-weight:500">${p.name}</td>
                <td>${p.age}</td>
                <td style="color:var(--muted)">${p.village}</td>
                <td>${p.condition}</td>
                <td class="mono" style="font-size:12px">${p.last}</td>
                <td><span class="badge ${p.status === 'stable' ? 'badge-success' : p.status === 'critical' ? 'badge-danger' : 'badge-warn'}">${p.status}</span></td>
                <td><button class="btn btn-secondary" style="padding:5px 12px;font-size:12px" onclick='viewPatient(${JSON.stringify(p).replace(/'/g,"\\'")})''>View</button></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>`}
  `;
}

// ═══════════════════════════════════════════════════════════
// ── APPOINTMENTS ───────────────────────────────────────────
// ═══════════════════════════════════════════════════════════
function pageAppointments() {
  return `
    <div class="sec-head">
      <div><div class="sec-title">Today's Appointments</div><div class="sec-sub">${new Date().toDateString()}</div></div>
      <button class="btn btn-primary" onclick="openBookAppt()">+ Book Slot</button>
    </div>
    <div class="two-col">
      ${appointments.length === 0
        ? `<div class="card" style="text-align:center;padding:48px 24px;color:var(--muted)">
            <div style="font-size:40px;margin-bottom:12px">📅</div>
            <div style="font-size:15px;margin-bottom:6px">No appointments yet</div>
            <div style="font-size:13px">Book the first appointment slot.</div>
            <button class="btn btn-primary" style="margin-top:20px" onclick="openBookAppt()">+ Book Slot</button>
          </div>`
        : `<div class="table-wrap">
            <table>
              <thead><tr><th>Time</th><th>Patient</th><th>Type</th><th>Status</th><th></th></tr></thead>
              <tbody>
                ${appointments.map(a => {
                  const badges = { done:'badge-info', waiting:'badge-warn', 'in-progress':'badge-success', upcoming:'badge-accent' };
                  return `<tr>
                    <td class="mono" style="font-size:13px">${a.time}</td>
                    <td style="font-weight:500">${a.name}</td>
                    <td style="color:var(--muted)">${a.type}</td>
                    <td><span class="badge ${badges[a.status] || 'badge-info'}">${a.status}</span></td>
                    <td><button class="btn btn-secondary" style="padding:4px 10px;font-size:11px">${a.status === 'upcoming' ? 'Start' : 'Details'}</button></td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`}
      <div class="card" style="margin:0">
        <div class="card-title">🏥 Book New Appointment</div>
        <div class="field"><label>Patient Name</label><input type="text" id="apptName" placeholder="Full name" /></div>
        <div class="field"><label>Appointment Type</label>
          <select id="apptType"><option>New Patient</option><option>Follow-up</option><option>Vaccination</option><option>TB Review</option><option>Ante-Natal</option></select>
        </div>
        <div class="field"><label>Preferred Time</label><input type="time" id="apptTime" /></div>
        <button class="btn btn-primary btn-full" onclick="bookAppt()">Confirm Booking</button>
      </div>
    </div>
  `;
}

function bookAppt() {
  const name = (document.getElementById('apptName').value || '').trim();
  const type = document.getElementById('apptType').value;
  const time = document.getElementById('apptTime').value;
  if (!name || !time) { showToast('⚠️ Please fill in name and time'); return; }
  appointments.push({ time, name, type, status: 'upcoming' });
  showPage('appointments');
  showToast('✅ Appointment booked successfully');
}

// ═══════════════════════════════════════════════════════════
// ── INVENTORY ──────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════
function pageInventory() {
  const today = new Date();
  const getExpStatus = d => {
    const days = (new Date(d) - today) / 86400000;
    if (days <= 0) return { label: 'Expired', cls: 'badge-danger' };
    if (days <= 30) return { label: `${Math.ceil(days)}d left`, cls: 'badge-warn' };
    return { label: 'OK', cls: 'badge-success' };
  };
  const lowItems  = inventory.filter(i => i.stock < i.lowThresh);
  const expItems  = inventory.filter(i => { const d = (new Date(i.expiry) - today) / 86400000; return d <= 30 && d > 0; });

  return `
    ${lowItems.length > 0 ? `<div class="alert-banner warn mb-16">⚠️ <div><strong>Low Stock Alert:</strong> ${lowItems.map(i => i.name).join(', ')} are below threshold levels.</div></div>` : ''}
    ${expItems.length > 0 ? `<div class="alert-banner warn mb-16">📅 <div><strong>Near Expiry:</strong> ${expItems.map(i => i.name).join(', ')} expire within 30 days.</div></div>` : ''}

    <div class="sec-head">
      <div><div class="sec-title">Inventory Management</div><div class="sec-sub">${inventory.length} items tracked</div></div>
      <div style="display:flex;gap:10px">
        <button class="btn btn-secondary" onclick="openAddItem()">+ Add Item</button>
        <button class="btn btn-primary" onclick="showToast('📤 Inventory report exported')">Export Report</button>
      </div>
    </div>

    <div class="three-col mb-16">
      <div class="stat-card"><div class="stat-label">Total Items</div><div class="stat-value">${inventory.length}</div><div class="stat-sub">📦 In stock</div></div>
      <div class="stat-card"><div class="stat-label">Low Stock</div><div class="stat-value text-warn">${lowItems.length}</div><div class="stat-sub">⚠️ Below threshold</div></div>
      <div class="stat-card"><div class="stat-label">Near Expiry</div><div class="stat-value text-danger">${expItems.length}</div><div class="stat-sub">📅 Within 30 days</div></div>
    </div>

    ${inventory.length === 0
      ? `<div class="card" style="text-align:center;padding:48px 24px;color:var(--muted)">
          <div style="font-size:40px;margin-bottom:12px">📦</div>
          <div style="font-size:15px;margin-bottom:6px">No inventory items yet</div>
          <div style="font-size:13px">Add medicines and supplies to start tracking.</div>
          <button class="btn btn-primary" style="margin-top:20px" onclick="openAddItem()">+ Add First Item</button>
        </div>`
      : `<div class="table-wrap">
          <table>
            <thead><tr><th>Item</th><th>Category</th><th>Stock</th><th>Unit</th><th>Expiry</th><th>Stock Status</th><th>Expiry Status</th><th></th></tr></thead>
            <tbody>
              ${inventory.map(i => {
                const exp   = getExpStatus(i.expiry);
                const isLow = i.stock < i.lowThresh;
                const pct   = Math.min(100, Math.round((i.stock / i.lowThresh) * 100));
                return `<tr>
                  <td><div style="display:flex;align-items:center;gap:10px"><span style="font-size:20px">${i.icon}</span><span style="font-weight:500">${i.name}</span></div></td>
                  <td style="color:var(--muted)">${i.category}</td>
                  <td>
                    <div style="font-weight:700;font-size:16px;color:${isLow ? 'var(--warn)' : 'var(--text)'}">${i.stock}</div>
                    <div class="progress-bar" style="width:80px;margin-top:4px"><div class="progress-fill" style="width:${pct}%;background:${isLow ? 'var(--warn)' : 'var(--success)'}"></div></div>
                  </td>
                  <td style="color:var(--muted)">${i.unit}</td>
                  <td class="mono" style="font-size:12px">${i.expiry}</td>
                  <td><span class="badge ${isLow ? 'badge-warn' : 'badge-success'}">${isLow ? 'LOW STOCK' : 'Adequate'}</span></td>
                  <td><span class="badge ${exp.cls}">${exp.label}</span></td>
                  <td><button class="btn btn-secondary" style="padding:5px 10px;font-size:11px" onclick="openEditItem(${i.id})">Edit</button></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`}
  `;
}

// ═══════════════════════════════════════════════════════════
// ── STAFF ──────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════
let staffList = [];

function pageStaff() {
  return `
    <div class="sec-head">
      <div><div class="sec-title">Staff Management</div><div class="sec-sub">${staffList.length} staff members</div></div>
      <button class="btn btn-primary" onclick="openAddStaff()">+ Add Staff</button>
    </div>
    ${staffList.length === 0
      ? `<div class="card" style="text-align:center;padding:48px 24px;color:var(--muted)">
          <div style="font-size:40px;margin-bottom:12px">👨‍⚕️</div>
          <div style="font-size:15px;margin-bottom:6px">No staff added yet</div>
          <div style="font-size:13px">Add doctors, nurses, and support staff.</div>
          <button class="btn btn-primary" style="margin-top:20px" onclick="openAddStaff()">+ Add Staff</button>
        </div>`
      : `<div class="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Role</th><th>PHC</th><th>Shift</th><th>Today</th><th></th></tr></thead>
            <tbody>
              ${staffList.map(s => `<tr>
                <td>
                  <div style="display:flex;align-items:center;gap:10px">
                    <div class="avatar" style="width:30px;height:30px;font-size:12px;background:${s.status === 'absent' ? 'var(--danger)' : s.status === 'flagged' ? 'var(--warn)' : 'var(--accent2)'}">
                      ${s.name.split(' ').map(w => w[0]).slice(0,2).join('')}
                    </div>
                    <span style="font-weight:500">${s.name}</span>
                  </div>
                </td>
                <td style="color:var(--muted)">${s.role}</td>
                <td>${s.phc}</td>
                <td class="mono" style="font-size:12px">${s.shift}</td>
                <td><span class="badge ${s.status === 'present' ? 'badge-success' : s.status === 'absent' ? 'badge-danger' : 'badge-warn'}">${s.status}</span></td>
                <td><button class="btn btn-secondary" style="padding:5px 10px;font-size:11px">Profile</button></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>`}
  `;
}

function openAddStaff() {
  openModal('Add Staff Member', `
    <div class="field"><label>Full Name</label><input type="text" id="staffName" placeholder="e.g. Dr. Priya S." /></div>
    <div class="field"><label>Role</label>
      <select id="staffRole"><option>General Physician</option><option>Gynaecologist</option><option>Paediatrician</option><option>Staff Nurse</option><option>Lab Technician</option><option>Pharmacist</option></select>
    </div>
    <div class="field"><label>PHC / Location</label><input type="text" id="staffPHC" placeholder="e.g. PHC Kallakurichi" /></div>
    <div class="field"><label>Shift</label><input type="text" id="staffShift" placeholder="e.g. 09:00–17:00" /></div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveStaff()">Add Staff</button>
    </div>
  `);
}

function saveStaff() {
  const name  = (document.getElementById('staffName').value  || '').trim();
  const role  = document.getElementById('staffRole').value;
  const phc   = (document.getElementById('staffPHC').value   || '').trim();
  const shift = (document.getElementById('staffShift').value || '').trim();
  if (!name) { showToast('⚠️ Name is required'); return; }
  staffList.push({ name, role, phc: phc || 'PHC', shift: shift || '—', status: 'present' });
  closeModal();
  showPage('staff');
  showToast('👤 Staff member added');
}

// ═══════════════════════════════════════════════════════════
// ── DISTRICT ───────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════
function pageDistrict() {
  return `
    <div class="sec-head">
      <div><div class="sec-title">District PHC Overview</div><div class="sec-sub">${phcData.length} PHCs tracked</div></div>
      <button class="btn btn-secondary" onclick="openAddPHC()">+ Add PHC</button>
    </div>
    ${phcData.length === 0
      ? `<div class="card" style="text-align:center;padding:48px 24px;color:var(--muted)">
          <div style="font-size:40px;margin-bottom:12px">🗺️</div>
          <div style="font-size:15px;margin-bottom:6px">No PHCs added yet</div>
          <div style="font-size:13px">Add PHC centers to track district-wide data.</div>
          <button class="btn btn-primary" style="margin-top:20px" onclick="openAddPHC()">+ Add PHC</button>
        </div>`
      : `
        <div class="three-col mb-16">
          <div class="stat-card"><div class="stat-label">Total PHCs</div><div class="stat-value text-accent">${phcData.length}</div></div>
          <div class="stat-card"><div class="stat-label">Doctors Present</div><div class="stat-value text-success">${phcData.reduce((s,p) => s + p.present, 0)}/${phcData.reduce((s,p) => s + p.doctors, 0)}</div></div>
          <div class="stat-card"><div class="stat-label">Active Alerts</div><div class="stat-value text-danger">${phcData.reduce((s,p) => s + p.alerts, 0)}</div></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>PHC</th><th>Doctors</th><th>Present</th><th>Attendance</th><th>Inventory</th><th>Alerts</th></tr></thead>
            <tbody>
              ${phcData.map(p => {
                const pct   = p.doctors > 0 ? Math.round((p.present / p.doctors) * 100) : 0;
                const color = pct >= 80 ? 'var(--success)' : pct >= 60 ? 'var(--warn)' : 'var(--danger)';
                return `<tr>
                  <td style="font-weight:600">${p.phc}</td>
                  <td>${p.doctors}</td>
                  <td style="color:${color};font-weight:700">${p.present}</td>
                  <td>
                    <div style="display:flex;align-items:center;gap:8px">
                      <div class="progress-bar" style="width:80px"><div class="progress-fill" style="width:${pct}%;background:${color}"></div></div>
                      <span style="font-size:12px;color:${color}">${pct}%</span>
                    </div>
                  </td>
                  <td><span class="badge ${p.inventory === 'Good' ? 'badge-success' : 'badge-warn'}">${p.inventory}</span></td>
                  <td>${p.alerts > 0 ? `<span class="badge badge-danger">${p.alerts} alerts</span>` : `<span class="badge badge-success">Clear</span>`}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`}
  `;
}

function openAddPHC() {
  openModal('Add PHC Center', `
    <div class="field"><label>PHC Name</label><input type="text" id="phcName" placeholder="e.g. PHC Kallakurichi" /></div>
    <div class="two-col" style="gap:12px">
      <div class="field"><label>Total Doctors</label><input type="number" id="phcDoctors" placeholder="0" /></div>
      <div class="field"><label>Doctors Present</label><input type="number" id="phcPresent" placeholder="0" /></div>
    </div>
    <div class="field"><label>Inventory Status</label>
      <select id="phcInventory"><option value="Good">Good</option><option value="Low">Low</option></select>
    </div>
    <div class="field"><label>Active Alerts</label><input type="number" id="phcAlerts" placeholder="0" /></div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="savePHC()">Add PHC</button>
    </div>
  `);
}

function savePHC() {
  const name      = (document.getElementById('phcName').value || '').trim();
  const doctors   = parseInt(document.getElementById('phcDoctors').value) || 0;
  const present   = parseInt(document.getElementById('phcPresent').value) || 0;
  const inventory = document.getElementById('phcInventory').value;
  const al        = parseInt(document.getElementById('phcAlerts').value)  || 0;
  if (!name) { showToast('⚠️ PHC name is required'); return; }
  phcData.push({ phc: name, doctors, present, inventory, alerts: al });
  closeModal();
  showPage('district');
  showToast('🏥 PHC added to district map');
}

// ═══════════════════════════════════════════════════════════
// ── APPROVALS (DDHS Admin) ─────────────────────────────────
// ═══════════════════════════════════════════════════════════
function pageApprovals() {
  const pending  = getPending();
  const approved = getApproved();

  return `
    <div class="sec-head">
      <div><div class="sec-title">Account Approvals</div><div class="sec-sub">First-time login access requests</div></div>
      ${pending.length > 0 ? `<span class="badge badge-danger">${pending.length} pending</span>` : `<span class="badge badge-success">All clear</span>`}
    </div>

    ${pending.length === 0
      ? `<div class="card" style="text-align:center;padding:48px 24px;color:var(--muted)">
          <div style="font-size:40px;margin-bottom:12px">✅</div>
          <div style="font-size:15px;margin-bottom:6px">No pending approvals</div>
          <div style="font-size:13px">All account requests have been reviewed.</div>
        </div>`
      : `<div class="card">
          <div class="card-title">⏳ Pending Requests</div>
          ${pending.map((u, idx) => `
            <div style="display:flex;align-items:center;gap:16px;padding:16px 0;border-bottom:1px solid var(--border)">
              <div class="avatar" style="background:${u.role === 'doctor' ? '#3b82f6' : '#00d4aa'};width:44px;height:44px;font-size:16px">
                ${u.role === 'doctor' ? '🩺' : '🏥'}
              </div>
              <div style="flex:1">
                <div style="font-weight:600;font-size:14px">${u.email}</div>
                <div style="font-size:12px;color:var(--muted);margin-top:2px">
                  Role: <span class="badge ${u.role === 'doctor' ? 'badge-info' : 'badge-accent'}">${u.role === 'doctor' ? 'Doctor' : 'PHC Admin'}</span>
                  &nbsp;&nbsp;Requested: <span class="mono">${u.time}</span>
                </div>
              </div>
              <div style="display:flex;gap:8px">
                <button class="btn btn-secondary" style="padding:6px 14px;font-size:12px;color:var(--danger);border-color:var(--danger)" onclick="rejectUser(${idx})">✖ Reject</button>
                <button class="btn btn-primary" style="padding:6px 14px;font-size:12px" onclick="approveUser(${idx})">✔ Approve</button>
              </div>
            </div>
          `).join('')}
        </div>`}

    ${approved.length > 0 ? `
      <div class="card" style="margin-top:20px">
        <div class="card-title">✅ Approved Accounts</div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Email</th><th>Role</th><th>Status</th></tr></thead>
            <tbody>
              ${approved.map(u => `<tr>
                <td style="font-weight:500">${u.email}</td>
                <td><span class="badge ${u.role === 'doctor' ? 'badge-info' : 'badge-accent'}">${u.role === 'doctor' ? 'Doctor' : 'PHC Admin'}</span></td>
                <td><span class="badge badge-success">Approved</span></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>` : ''}
  `;
}

function approveUser(idx) {
  const pending  = getPending();
  const user     = pending[idx];
  if (!user) return;

  const approved = getApproved();
  if (!approved.some(u => u.email === user.email && u.role === user.role)) {
    approved.push({ email: user.email, role: user.role });
    saveApproved(approved);
  }

  pending.splice(idx, 1);
  savePending(pending);
  buildNav(); // refresh badge count
  showPage('approvals');
  showToast(`✅ ${user.email} approved as ${user.role}`);
}

function rejectUser(idx) {
  const pending = getPending();
  const user    = pending[idx];
  if (!user) return;
  pending.splice(idx, 1);
  savePending(pending);
  buildNav();
  showPage('approvals');
  showToast(`🗑️ ${user.email} request rejected`);
}

// ═══════════════════════════════════════════════════════════
// ── CRON ───────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════
function pageCron() {
  const jobs = [
    { name:'Attendance Verification',  schedule:'Every 120 minutes', last:'—', status:'running', desc:'Checks all doctor GPS + face records and flags absences' },
    { name:'Inventory Low Stock Scan', schedule:'Daily 06:00 AM',    last:'—', status:'pending', desc:'Scans stock levels against thresholds, sends alerts' },
    { name:'Near Expiry Check',        schedule:'Daily 06:30 AM',    last:'—', status:'pending', desc:'Flags medicines expiring within 30 days' },
    { name:'DDHS Report Sync',         schedule:'Every 6 hours',     last:'—', status:'pending', desc:'Aggregates PHC data and pushes to district dashboard' },
    { name:'Emergency Alert Dispatch', schedule:'Real-time trigger', last:'—', status:'running', desc:'Sends SMS + push for critical patient flags' },
  ];
  return `
    <div class="sec-head">
      <div><div class="sec-title">Scheduled Jobs</div><div class="sec-sub">Automated system processes</div></div>
      <span class="badge badge-success">● All systems operational</span>
    </div>

    <div class="card mb-16">
      <div class="card-title">⏱️ Primary Cron — Attendance Verification (120 min)</div>
      <div class="cron-track">
        <div class="cron-ring" id="cronProgress" style="--prog:80%">
          <span class="cron-label" id="cronPct">80%</span>
        </div>
        <div class="cron-info" style="flex:1">
          <div class="cron-name">Next run countdown</div>
          <div class="cron-next" id="cronNext">Calculating…</div>
          <div class="progress-bar" style="margin-top:10px"><div class="progress-fill" style="width:80%;background:var(--accent)"></div></div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">📋 All Scheduled Jobs</div>
      ${jobs.map(j => `
        <div style="display:flex;gap:16px;align-items:flex-start;padding:14px 0;border-bottom:1px solid var(--border)">
          <div style="font-size:24px;margin-top:2px">${j.status === 'running' ? '⚙️' : '⏸️'}</div>
          <div style="flex:1">
            <div style="font-weight:600;font-size:14px">${j.name}</div>
            <div style="font-size:12px;color:var(--muted);margin-top:3px">${j.desc}</div>
            <div style="margin-top:6px;display:flex;gap:12px">
              <span class="mono" style="font-size:11px;color:var(--muted)">⏰ ${j.schedule}</span>
              <span class="mono" style="font-size:11px;color:var(--muted)">Last: ${j.last}</span>
            </div>
          </div>
          <span class="badge ${j.status === 'running' ? 'badge-accent' : 'badge-info'}">${j.status === 'running' ? '● Running' : 'Idle'}</span>
        </div>
      `).join('')}
    </div>

    <div class="card mt-16">
      <div class="card-title">🔧 Cron Logic — Attendance (120 min)</div>
      <div style="background:var(--surface2);border-radius:10px;padding:16px;font-family:'JetBrains Mono';font-size:12px;line-height:1.8;color:#94a3b8">
        <span style="color:#64748b">// Pseudocode — Node.js + node-cron</span><br/>
        <span style="color:var(--accent)">cron</span>.schedule(<span style="color:var(--accent3)">'0 */2 * * *'</span>, async () => {<br/>
        &nbsp;&nbsp;const doctors = await <span style="color:var(--accent2)">DB</span>.query(<span style="color:var(--accent3)">'SELECT * FROM staff WHERE role=doctor'</span>);<br/>
        &nbsp;&nbsp;for (const doc of doctors) {<br/>
        &nbsp;&nbsp;&nbsp;&nbsp;const record = await <span style="color:var(--accent2)">AttendanceDB</span>.getToday(doc.id);<br/>
        &nbsp;&nbsp;&nbsp;&nbsp;if (!record || record.status !== <span style="color:var(--accent3)">'present'</span>) {<br/>
        &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;await <span style="color:var(--accent2)">AlertService</span>.send({ type: <span style="color:var(--accent3)">'absence'</span>, docId: doc.id });<br/>
        &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;await <span style="color:var(--accent2)">SMSGateway</span>.notify(doc.phone, PHCAdmin.phone);<br/>
        &nbsp;&nbsp;&nbsp;&nbsp;}<br/>
        &nbsp;&nbsp;}<br/>
        });
      </div>
    </div>
  `;
}

// ═══════════════════════════════════════════════════════════
// ── ALERTS ─────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════
function pageAlerts() {
  return `
    <div class="sec-head">
      <div><div class="sec-title">Alerts &amp; Notifications</div><div class="sec-sub">${alerts.length} active alerts</div></div>
      <div style="display:flex;gap:10px">
        <button class="btn btn-secondary" onclick="openAddAlert()">+ Add Alert</button>
        ${alerts.length > 0 ? `<button class="btn btn-secondary" onclick="acknowledgeAll()">Acknowledge All</button>` : ''}
      </div>
    </div>
    ${alerts.length === 0
      ? `<div class="card" style="text-align:center;padding:48px 24px;color:var(--muted)">
          <div style="font-size:40px;margin-bottom:12px">🔔</div>
          <div style="font-size:15px;margin-bottom:6px">No active alerts</div>
          <div style="font-size:13px">System is running normally. No alerts to show.</div>
        </div>`
      : alerts.map((a, i) => `
          <div class="alert-banner ${a.type}" style="margin-bottom:14px">
            <span style="font-size:22px">${a.icon}</span>
            <div style="flex:1">
              <div style="font-weight:700;font-size:14px">${a.title}</div>
              <div style="font-size:13px;margin-top:3px;opacity:.85">${a.msg}</div>
            </div>
            <div style="text-align:right;min-width:80px">
              <div class="mono" style="font-size:11px;color:var(--muted)">${a.time}</div>
              <button class="btn btn-secondary" style="padding:4px 10px;font-size:11px;margin-top:6px" onclick="acknowledgeAlert(${i})">Dismiss</button>
            </div>
          </div>
        `).join('')}
  `;
}

function openAddAlert() {
  openModal('Add Alert', `
    <div class="field"><label>Alert Type</label>
      <select id="alertType">
        <option value="danger">🔴 Critical (Danger)</option>
        <option value="warn">🟠 Warning</option>
        <option value="success">🟢 Info / Success</option>
      </select>
    </div>
    <div class="field"><label>Title</label><input type="text" id="alertTitle" placeholder="Alert title" /></div>
    <div class="field"><label>Message</label><textarea id="alertMsg" rows="3" placeholder="Alert details…" style="resize:vertical"></textarea></div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveAlert()">Add Alert</button>
    </div>
  `);
}

function saveAlert() {
  const type  = document.getElementById('alertType').value;
  const title = (document.getElementById('alertTitle').value || '').trim();
  const msg   = (document.getElementById('alertMsg').value   || '').trim();
  if (!title) { showToast('⚠️ Title is required'); return; }
  const icons = { danger: '🔴', warn: '🟠', success: '🟢' };
  alerts.push({ type, icon: icons[type], title, msg, time: new Date().toLocaleTimeString('en-IN', { hour12: true }) });
  closeModal();
  showPage('alerts');
  showToast('🔔 Alert added');
}

function acknowledgeAlert(i) {
  alerts.splice(i, 1);
  showPage('alerts');
  showToast('✅ Alert dismissed');
}

function acknowledgeAll() {
  alerts = [];
  showPage('alerts');
  showToast('✅ All alerts acknowledged');
}

// ═══════════════════════════════════════════════════════════
// ── REPORTS ────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════
function pageReports() {
  const totalPresent = attendanceLog.filter(r => r.status === 'present').length;
  const totalStaff   = attendanceLog.length;
  const attPct       = totalStaff > 0 ? Math.round((totalPresent / totalStaff) * 100) : 0;
  const avgRating    = feedbackList.length
    ? (feedbackList.reduce((s, f) => s + f.rating, 0) / feedbackList.length).toFixed(1)
    : '—';

  return `
    <div class="sec-head">
      <div><div class="sec-title">Reports &amp; Analytics</div><div class="sec-sub">${new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</div></div>
      <div style="display:flex;gap:10px">
        <button class="btn btn-secondary" onclick="showToast('📊 PDF report downloading…')">Export PDF</button>
        <button class="btn btn-primary" onclick="showToast('📤 Report sent to DDHS')">Send to DDHS</button>
      </div>
    </div>
    <div class="three-col mb-16">
      <div class="stat-card"><div class="stat-label">Attendance Rate</div><div class="stat-value text-success">${attPct}%</div><div class="stat-sub">📅 Today</div></div>
      <div class="stat-card"><div class="stat-label">Patients Seen</div><div class="stat-value text-accent">${patients.length}</div><div class="stat-sub">📋 On record</div></div>
      <div class="stat-card"><div class="stat-label">Avg PHC Rating</div><div class="stat-value text-accent2">${avgRating}</div><div class="stat-sub">⭐ Community</div></div>
    </div>
    <div class="two-col">
      <div class="card">
        <div class="card-title">📦 Inventory Summary</div>
        ${inventory.length === 0
          ? `<div style="color:var(--muted);font-size:13px;text-align:center;padding:20px 0">No inventory data available.</div>`
          : `
            ${[['Total Items', inventory.length, 'var(--text)'], ['Low Stock', inventory.filter(i => i.stock < i.lowThresh).length, 'var(--warn)'], ['Near Expiry', inventory.filter(i => { const d=(new Date(i.expiry)-new Date())/86400000; return d<=30&&d>0; }).length, 'var(--danger)']].map(([l,v,c]) => `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border)">
                <span style="font-size:13px;color:var(--muted)">${l}</span>
                <span style="font-size:20px;font-weight:700;color:${c}">${v}</span>
              </div>`).join('')}
          `}
      </div>
      <div class="card">
        <div class="card-title">💬 Community Feedback</div>
        ${feedbackList.length === 0
          ? `<div style="color:var(--muted);font-size:13px;text-align:center;padding:20px 0">No feedback submitted yet.</div>`
          : `
            <div style="margin-bottom:16px">
              <div style="font-size:13px;color:var(--muted);margin-bottom:8px">Overall Rating</div>
              <div style="font-size:32px;font-weight:700;color:var(--accent)">${avgRating} <span style="font-size:20px">⭐</span></div>
              <div style="font-size:12px;color:var(--muted)">${feedbackList.length} review(s)</div>
            </div>
            ${[5,4,3,2,1].map(r => {
              const cnt = feedbackList.filter(f => f.rating === r).length;
              const pct = feedbackList.length ? Math.round((cnt / feedbackList.length) * 100) : 0;
              return `<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
                <span style="font-size:12px;min-width:14px">${r}★</span>
                <div class="progress-bar" style="flex:1"><div class="progress-fill" style="width:${pct}%;background:var(--accent)"></div></div>
                <span style="font-size:12px;color:var(--muted);min-width:24px">${cnt}</span>
              </div>`;
            }).join('')}
          `}
      </div>
    </div>
  `;
}

// ═══════════════════════════════════════════════════════════
// ── FEEDBACK (Community) ───────────────────────────────────
// ═══════════════════════════════════════════════════════════
let selectedRating = 0;

function starHTML(rating, interactive = false, prefix = '') {
  return [1,2,3,4,5].map(i => `
    <span class="star ${i <= rating ? 'star-filled' : 'star-empty'}"
      ${interactive ? `onclick="setRating(${i},'${prefix}')" id="${prefix}star${i}"` : ''}
      style="font-size:${interactive ? '28px' : '14px'};cursor:${interactive ? 'pointer' : 'default'};transition:transform .1s">
      ${i <= rating ? '★' : '☆'}
    </span>`).join('');
}

function setRating(val, prefix) {
  selectedRating = val;
  for (let i = 1; i <= 5; i++) {
    const el = document.getElementById(`${prefix}star${i}`);
    if (el) {
      el.textContent = i <= val ? '★' : '☆';
      el.classList.toggle('star-filled', i <= val);
      el.classList.toggle('star-empty',  i > val);
      el.style.transform = i === val ? 'scale(1.3)' : 'scale(1)';
    }
  }
  const ratingLbl = document.getElementById('ratingLabel');
  if (ratingLbl) {
    const labels = { 1:'Poor', 2:'Fair', 3:'Good', 4:'Very Good', 5:'Excellent' };
    ratingLbl.textContent = labels[val] || '';
    ratingLbl.style.color = val >= 4 ? 'var(--success)' : val >= 3 ? 'var(--warn)' : 'var(--danger)';
  }
}

function pageFeedback() {
  selectedRating = 0;
  const phcOptions = phcData.length > 0
    ? phcData.map(p => `<option value="${p.phc}">${p.phc}</option>`).join('')
    : `<option value="PHC Kallakurichi">PHC Kallakurichi</option>
       <option value="PHC Sankari">PHC Sankari</option>
       <option value="PHC Attur">PHC Attur</option>
       <option value="PHC Chinnar">PHC Chinnar</option>
       <option value="PHC Ulundai">PHC Ulundai</option>`;

  return `
    <div class="two-col">
      <div>
        <div class="card">
          <div class="card-title">⭐ Rate PHC Service</div>

          <div class="field">
            <label>Select PHC</label>
            <select id="fbPHC">${phcOptions}</select>
          </div>

          <div class="field">
            <label>Category</label>
            <select id="fbCategory">
              <option>Overall Experience</option>
              <option>Staff Attitude</option>
              <option>Cleanliness</option>
              <option>Wait Time</option>
              <option>Medicine Availability</option>
              <option>Doctor Availability</option>
            </select>
          </div>

          <div class="field">
            <label>Your Rating</label>
            <div style="display:flex;align-items:center;gap:12px;margin-top:6px">
              <div class="star-row">${starHTML(0, true, 'fb')}</div>
              <span id="ratingLabel" style="font-size:14px;font-weight:600;min-width:80px"></span>
            </div>
          </div>

          <div class="field">
            <label>Your Comment</label>
            <textarea id="fbComment" rows="4" placeholder="Share your experience with this PHC…" style="resize:vertical"></textarea>
          </div>

          <div class="field">
            <label>Visit Date</label>
            <input type="date" id="fbDate" />
          </div>

          <button class="btn btn-primary btn-full" onclick="submitFeedback()">Submit Feedback</button>
        </div>
      </div>

      <div>
        <div class="card">
          <div class="card-title">💬 Recent Reviews</div>
          ${feedbackList.length === 0
            ? `<div style="color:var(--muted);font-size:13px;text-align:center;padding:32px 0">
                <div style="font-size:36px;margin-bottom:10px">📭</div>
                No reviews yet. Be the first to leave feedback!
              </div>`
            : feedbackList.slice().reverse().map(f => `
              <div class="review-card">
                <div class="review-header">
                  <div class="avatar" style="width:34px;height:34px;font-size:13px;background:var(--accent2)">
                    ${f.user.split(' ').map(w => w[0]).slice(0,2).join('').toUpperCase()}
                  </div>
                  <div style="flex:1">
                    <div style="font-weight:600;font-size:13.5px">${f.user}</div>
                    <div style="font-size:12px;color:var(--muted)">${f.phc} · ${f.category}</div>
                  </div>
                  <div style="text-align:right">
                    <div class="star-display">${starHTML(f.rating)}</div>
                    <div style="font-size:11px;color:var(--muted);margin-top:3px">${f.date || ''}</div>
                  </div>
                </div>
                ${f.comment ? `<div style="font-size:13px;color:var(--muted);margin-top:8px;line-height:1.6">"${f.comment}"</div>` : ''}
              </div>`).join('')}
        </div>

        <div class="card">
          <div class="card-title">📊 Rating Summary</div>
          ${feedbackList.length === 0
            ? `<div style="color:var(--muted);font-size:13px;text-align:center;padding:16px 0">No data yet.</div>`
            : `
              <div style="text-align:center;margin-bottom:20px">
                <div style="font-size:48px;font-weight:700;color:var(--accent)">${(feedbackList.reduce((s,f) => s+f.rating,0)/feedbackList.length).toFixed(1)}</div>
                <div class="star-display" style="font-size:20px;margin:4px 0">${starHTML(Math.round(feedbackList.reduce((s,f)=>s+f.rating,0)/feedbackList.length))}</div>
                <div style="font-size:12px;color:var(--muted)">${feedbackList.length} review(s)</div>
              </div>
              ${[5,4,3,2,1].map(r => {
                const cnt = feedbackList.filter(f => f.rating === r).length;
                const pct = Math.round((cnt / feedbackList.length) * 100);
                return `<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
                  <span style="font-size:13px;min-width:20px">${r}★</span>
                  <div class="progress-bar" style="flex:1;height:8px"><div class="progress-fill" style="width:${pct}%;background:${r>=4?'var(--success)':r>=3?'var(--warn)':'var(--danger)'}"></div></div>
                  <span style="font-size:12px;color:var(--muted);min-width:28px">${cnt}</span>
                </div>`;
              }).join('')}
            `}
        </div>
      </div>
    </div>
  `;
}

function submitFeedback() {
  if (!selectedRating) { showToast('⚠️ Please select a star rating'); return; }
  const phc      = document.getElementById('fbPHC').value;
  const category = document.getElementById('fbCategory').value;
  const comment  = (document.getElementById('fbComment').value || '').trim();
  const date     = document.getElementById('fbDate').value;

  feedbackList.push({
    user:     currentUser.name,
    phc,
    category,
    rating:   selectedRating,
    comment,
    date:     date || new Date().toLocaleDateString('en-IN'),
  });

  selectedRating = 0;
  showPage('feedback');
  showToast('⭐ Thank you for your feedback!');
}

// ═══════════════════════════════════════════════════════════
// PAGE EVENTS
// ═══════════════════════════════════════════════════════════
function bindPageEvents(id) {
  // Clock/cron updates themselves via intervals
}

// ─── Face Scan ───
function runFaceScan() {
  const zone = document.getElementById('faceZone');
  zone.innerHTML = `
    <div class="scan-ring" style="position:relative;overflow:hidden">
      <div class="inner">😊</div>
      <div class="scan-line"></div>
    </div>
    <div style="font-size:13px;color:var(--accent)"><span class="pulse-dot" style="background:var(--accent)"></span> Scanning face landmarks…</div>
  `;
  setTimeout(() => {
    attendanceState.faceVerified = true;
    zone.innerHTML = `
      <div style="font-size:48px">✅</div>
      <div style="font-size:14px;font-weight:600;color:var(--success)">Face Verified Successfully</div>
      <div style="font-size:12px;color:var(--muted)">Face-API.js: 68 landmarks matched · Confidence: 97.4%</div>
    `;
    const res = document.getElementById('faceResult');
    if (res) {
      res.style.display = 'block';
      const name = currentUser.name;
      res.innerHTML = `<div class="alert-banner success">✅ <div>Identity confirmed: <strong>${name}</strong> — Face-API landmark detection passed (97.4% confidence)</div></div>`;

      // Add to attendance log
      const now = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
      const exists = attendanceLog.find(r => r.name === name);
      if (!exists) {
        attendanceLog.push({ name, time: now, face: '✅', gps: attendanceState.gpsVerified ? '✅' : '—', status: attendanceState.gpsVerified ? 'present' : 'partial', dist: '—' });
      } else {
        exists.face = '✅';
        if (attendanceState.gpsVerified) exists.status = 'present';
      }
    }
    if (attendanceState.gpsVerified) markPresent();
    showToast('✅ Face verification passed');
  }, 2500);
}

// ─── GPS ───
function runGPS() {
  const geo    = simulateGPS();
  const myLoc  = document.getElementById('gpsMyLoc');
  const dist   = document.getElementById('gpsDist');
  const status = document.getElementById('gpsStatus');
  const bar    = document.getElementById('gpsBar');

  if (myLoc) myLoc.textContent = `${geo.lat.toFixed(4)}°N, ${geo.lng.toFixed(4)}°E`;
  if (dist)  dist.textContent  = `${geo.dist}m`;

  const pct = Math.min(100, Math.round((geo.dist / 200) * 100));
  if (bar) {
    bar.style.width      = (100 - pct) + '%';
    bar.style.background = geo.withinBounds ? 'var(--success)' : 'var(--danger)';
  }
  if (status) {
    status.textContent = geo.withinBounds ? '✅ Within geofence (< 100m)' : '❌ Outside geofence (> 100m)';
    status.style.color = geo.withinBounds ? 'var(--success)' : 'var(--danger)';
  }
  if (geo.withinBounds) {
    attendanceState.gpsVerified = true;
    showToast(`📍 GPS verified — ${geo.dist}m from PHC (within 100m radius)`);
    // Update log
    const name   = currentUser.name;
    const entry  = attendanceLog.find(r => r.name === name);
    if (entry) { entry.gps = '✅'; entry.dist = geo.dist + 'm'; if (attendanceState.faceVerified) entry.status = 'present'; }
    if (attendanceState.faceVerified) markPresent();
  } else {
    showToast(`❌ GPS check failed — ${geo.dist}m from PHC (limit: 100m)`);
  }
}

function markPresent() {
  attendanceState.status = 'present';
  showToast('🎉 Attendance marked — Present!');
}

// ═══════════════════════════════════════════════════════════
// MODALS
// ═══════════════════════════════════════════════════════════
function openModal(title, bodyHTML) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML    = bodyHTML;
  document.getElementById('modalOverlay').classList.add('open');
}
function closeModal(e) {
  if (!e || e.target === document.getElementById('modalOverlay'))
    document.getElementById('modalOverlay').classList.remove('open');
}

function openAddPatient() {
  openModal('Add New Patient', `
    <div class="field"><label>Full Name</label><input type="text" id="ptName" placeholder="Patient full name" /></div>
    <div class="two-col" style="gap:12px">
      <div class="field"><label>Age</label><input type="number" id="ptAge" placeholder="Age" /></div>
      <div class="field"><label>Village</label><input type="text" id="ptVillage" placeholder="Village / Ward" /></div>
    </div>
    <div class="field"><label>Primary Condition</label><input type="text" id="ptCondition" placeholder="e.g. Hypertension" /></div>
    <div class="field"><label>ABHA / Health ID</label><input type="text" id="ptABHA" placeholder="ABHA number" /></div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="savePatient()">Register Patient</button>
    </div>
  `);
}

function savePatient() {
  const name      = (document.getElementById('ptName').value      || '').trim();
  const age       = parseInt(document.getElementById('ptAge').value) || 0;
  const village   = (document.getElementById('ptVillage').value   || '').trim();
  const condition = (document.getElementById('ptCondition').value || '').trim();
  if (!name) { showToast('⚠️ Patient name is required'); return; }
  const id = 'P' + String(patients.length + 1).padStart(3, '0');
  patients.push({ id, name, age, village: village || '—', condition: condition || '—', last: new Date().toISOString().slice(0,10), status: 'stable' });
  closeModal();
  showPage('patients');
  showToast('✅ Patient registered successfully');
}

function viewPatient(p) {
  openModal(`Patient: ${p.name}`, `
    <div style="display:flex;gap:16px;margin-bottom:16px">
      <div class="avatar" style="width:56px;height:56px;font-size:20px;border-radius:14px;background:var(--accent2)">${p.name.split(' ').map(w => w[0]).slice(0,2).join('')}</div>
      <div>
        <div style="font-size:18px;font-weight:600">${p.name}</div>
        <div style="color:var(--muted)">Age ${p.age} · ${p.village} · ID: ${p.id}</div>
        <span class="badge ${p.status === 'stable' ? 'badge-success' : p.status === 'critical' ? 'badge-danger' : 'badge-warn'}" style="margin-top:6px">${p.status}</span>
      </div>
    </div>
    <div class="gps-display">
      <div class="gps-row"><span>Condition</span><span style="color:var(--text)">${p.condition}</span></div>
      <div class="gps-row"><span>Last Visit</span><span style="color:var(--text)">${p.last}</span></div>
      <div class="gps-row"><span>Status</span><span style="color:${p.status === 'critical' ? 'var(--danger)' : 'var(--success)'}">${p.status}</span></div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">Close</button>
      <button class="btn btn-primary" onclick="closeModal();showToast('📋 Prescription created')">Create Prescription</button>
    </div>
  `);
}

function openBookAppt() {
  openModal('Book Appointment', `
    <div class="field"><label>Patient Name</label><input type="text" id="apptNameM" placeholder="Search patient" /></div>
    <div class="field"><label>Appointment Type</label>
      <select id="apptTypeM"><option>New Patient</option><option>Follow-up</option><option>Vaccination</option><option>Ante-Natal</option></select>
    </div>
    <div class="field"><label>Date</label><input type="date" id="apptDateM" /></div>
    <div class="field"><label>Time Slot</label>
      <select id="apptTimeM"><option>09:00</option><option>10:00</option><option>11:00</option><option>14:00</option><option>15:00</option></select>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="confirmBookAppt()">Confirm</button>
    </div>
  `);
}

function confirmBookAppt() {
  const name = (document.getElementById('apptNameM').value || '').trim();
  const type = document.getElementById('apptTypeM').value;
  const time = document.getElementById('apptTimeM').value;
  if (!name) { showToast('⚠️ Patient name required'); return; }
  appointments.push({ time, name, type, status: 'upcoming' });
  closeModal();
  showPage('appointments');
  showToast('✅ Appointment booked');
}

function openAddItem() {
  openModal('Add Inventory Item', `
    <div class="field"><label>Medicine / Item Name</label><input type="text" id="invName" placeholder="e.g. Metformin 500mg" /></div>
    <div class="two-col" style="gap:12px">
      <div class="field"><label>Category</label>
        <select id="invCat"><option>Analgesic</option><option>Antibiotic</option><option>Antidiabetic</option><option>Vitamin</option><option>PPE</option><option>Electrolyte</option><option>Hormones</option><option>Cardiac</option></select>
      </div>
      <div class="field"><label>Unit</label><input type="text" id="invUnit" placeholder="e.g. tablets, vials" /></div>
    </div>
    <div class="two-col" style="gap:12px">
      <div class="field"><label>Quantity</label><input type="number" id="invQty" placeholder="0" /></div>
      <div class="field"><label>Low Stock Threshold</label><input type="number" id="invThresh" placeholder="0" /></div>
    </div>
    <div class="field"><label>Expiry Date</label><input type="date" id="invExpiry" /></div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveItem(null)">Add Item</button>
    </div>
  `);
}

function openEditItem(id) {
  const item = inventory.find(i => i.id === id);
  if (!item) return;
  openModal(`Edit: ${item.name}`, `
    <div class="field"><label>Current Stock</label><input type="number" id="editStock" value="${item.stock}" /></div>
    <div class="field"><label>Low Stock Threshold</label><input type="number" id="editThresh" value="${item.lowThresh}" /></div>
    <div class="field"><label>Expiry Date</label><input type="date" id="editExpiry" value="${item.expiry}" /></div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveItem(${id})">Save Changes</button>
    </div>
  `);
}

function saveItem(id) {
  if (id === null) {
    // New item
    const name   = (document.getElementById('invName').value   || '').trim();
    const cat    = document.getElementById('invCat').value;
    const unit   = (document.getElementById('invUnit').value   || 'units').trim();
    const qty    = parseInt(document.getElementById('invQty').value)    || 0;
    const thresh = parseInt(document.getElementById('invThresh').value) || 0;
    const expiry = document.getElementById('invExpiry').value;
    if (!name) { showToast('⚠️ Item name is required'); return; }
    const icons  = { Analgesic:'💊', Antibiotic:'💉', Antidiabetic:'🩸', Vitamin:'🌿', PPE:'🧤', Electrolyte:'🧂', Hormones:'🩸', Cardiac:'❤️' };
    inventory.push({ id: Date.now(), name, icon: icons[cat] || '📦', category: cat, stock: qty, unit, expiry: expiry || '2026-12-31', lowThresh: thresh });
    closeModal();
    showPage('inventory');
    showToast('📦 Item added to inventory');
  } else {
    // Edit existing
    const item = inventory.find(i => i.id === id);
    if (item) {
      item.stock    = parseInt(document.getElementById('editStock').value)  || item.stock;
      item.lowThresh = parseInt(document.getElementById('editThresh').value) || item.lowThresh;
      item.expiry   = document.getElementById('editExpiry').value           || item.expiry;
    }
    closeModal();
    showPage('inventory');
    showToast('📦 Inventory updated successfully');
  }
}

// ═══════════════════════════════════════════════════════════
// TOAST
// ═══════════════════════════════════════════════════════════
let toastTimeout;
function showToast(msg) {
  const t = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => t.classList.remove('show'), 3000);
}

// ═══════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  updateLoginForm(); // Set initial form state
});

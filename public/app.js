// ============ Tiện ích ============
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = n => (n || 0).toLocaleString('vi-VN');
const fmtDT = s => s ? new Date(s).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
// Token lưu theo TỪNG TAB (sessionStorage) -> 2 tab khác vai trò không đụng nhau.
const TOKEN_KEY = 'revoice_sid';
const getToken = () => sessionStorage.getItem(TOKEN_KEY);
const setToken = t => sessionStorage.setItem(TOKEN_KEY, t);
const clearToken = () => sessionStorage.removeItem(TOKEN_KEY);

const api = async (url, opts = {}) => {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) };
  const r = await fetch(url, { ...opts, headers });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Lỗi máy chủ');
  return data;
};
function toast(msg, kind = 'ok') {
  const t = $('#toast');
  t.textContent = msg; t.className = `toast ${kind}`;
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), 2600);
}

const PHASES = [['ph_xoachu', 'Xoá chữ'], ['ph_loivoice', 'Lời+Voice'], ['ph_dung', 'Dựng'], ['ph_dang', 'Đăng']];
const PHASE_STATES = ['Chưa', 'Đang', 'Xong'];
const phaseClass = v => v === 'Xong' ? 'ph-xong' : v === 'Đang' ? 'ph-dang' : 'ph-chua';

const QC_ITEMS = [
  'Đã xoá sạch chữ Trung & watermark, không sót/không lem rõ.',
  'Không còn logo nền tảng khác (Douyin/抖音).',
  'Lời Việt tự nhiên, có hook 3 giây ở đầu.',
  'Không lỗi chính tả trên caption/phụ đề.',
  'Tiếng và hình khớp nhịp (không lệch tiếng).',
  'Giọng đọc đúng "giọng kênh" đã thống nhất.',
  'Có nhạc nền trend VN, âm lượng cân đối.',
  'Có tên/logo kênh trên video.',
  'Ảnh bìa (cover) hút mắt, rõ chủ đề.',
  'Caption 1 câu + 3–5 hashtag tiếng Việt.',
  'Nội dung không nhạy cảm/không ngược đãi động vật.',
  'Đăng đúng khung giờ vàng đã quy định.',
];

const TAB_TITLE = { dashboard: 'Bảng điều khiển', board: 'Bảng giao việc', calendar: 'Lịch công việc', channels: 'Quản lý kênh', employees: 'Nhân viên', payroll: 'Năng suất & Lương', guide: 'Hướng dẫn' };

// Cổng hiện tại theo đường dẫn: /admin hoặc /nhanvien
const PORTAL = location.pathname.startsWith('/admin') ? 'admin' : 'nhanvien';
const REQUIRED_ROLE = PORTAL === 'admin' ? 'admin' : 'employee';
const portalLabel = role => role === 'admin' ? 'Quản trị' : 'Nhân viên';
const portalPath = role => role === 'admin' ? '/admin' : '/nhanvien';

let ME = null, TASKS = [], USERS = [], CHANNELS = [], SETTINGS = {}, TAB = 'dashboard';
let FILTER = { assignee: '', q: '', state: '' };
let PAYROLL_MONTH = '';

// ============ Cổng đăng nhập ============
function initPortal() {
  const isAdmin = PORTAL === 'admin';
  document.title = (isAdmin ? 'Quản trị' : 'Nhân viên') + ' — Giao việc Edit Clip';
  const badge = $('#portal-badge');
  badge.textContent = isAdmin ? '🛠️ Cổng Quản trị' : '🎞️ Cổng Nhân viên';
  badge.className = 'portal-badge ' + (isAdmin ? 'admin' : 'nv');
  $('#login-sub').textContent = isAdmin
    ? 'Đăng nhập bằng tài khoản quản trị'
    : 'Đăng nhập bằng tài khoản nhân viên';
}

function showWrongPortal(role) {
  $('#login').classList.add('hidden');
  $('#app').classList.add('hidden');
  let b = $('#blocker');
  if (!b) { b = document.createElement('div'); b.id = 'blocker'; b.className = 'login-wrap'; document.body.appendChild(b); }
  b.classList.remove('hidden');
  b.innerHTML = `<div class="login-card" style="text-align:center">
    <div class="login-logo">🚫</div>
    <h1>Sai cổng đăng nhập</h1>
    <p class="sub">Tài khoản này là <b>${portalLabel(role)}</b>, không vào được <b>Cổng ${portalLabel(REQUIRED_ROLE)}</b>.</p>
    <a href="${portalPath(role)}"><button style="width:100%">Đến đúng trang của bạn (Cổng ${portalLabel(role)})</button></a>
    <button class="flat" id="blk-logout" style="width:100%;margin-top:8px">Đăng xuất</button>
  </div>`;
  $('#blk-logout').onclick = async () => { try { await api('/api/logout', { method: 'POST' }); } catch {} clearToken(); location.href = portalPath(REQUIRED_ROLE); };
}

// ============ Đăng nhập ============
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  $('#li-err').textContent = '';
  try {
    const u = await api('/api/login', { method: 'POST', body: JSON.stringify({ username: $('#li-user').value, password: $('#li-pass').value }) });
    setToken(u.token);
    if (u.role !== REQUIRED_ROLE) { showWrongPortal(u.role); return; }
    await boot();
  } catch (err) { $('#li-err').textContent = err.message; }
});
$('#btn-logout').addEventListener('click', async () => { try { await api('/api/logout', { method: 'POST' }); } catch {} clearToken(); location.reload(); });
$('#btn-pass').addEventListener('click', openPasswordModal);
$('#menu-toggle').addEventListener('click', () => toggleSidebar(true));
$('#backdrop').addEventListener('click', () => toggleSidebar(false));
function toggleSidebar(open) { $('.sidebar').classList.toggle('open', open); $('#backdrop').classList.toggle('hidden', !open); }

// ============ Khởi động ============
async function boot() {
  if (!getToken()) { showLogin(); return; }       // tab chưa đăng nhập -> hiện form
  try { ME = await api('/api/me'); } catch { clearToken(); showLogin(); return; }
  if (ME.role !== REQUIRED_ROLE) { showWrongPortal(ME.role); return; }
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $('#who-name').textContent = ME.full_name;
  $('#who-role').textContent = ME.role === 'admin' ? 'Quản trị viên' : 'Nhân viên';
  $('#avatar').textContent = (ME.full_name || '?').trim().charAt(0).toUpperCase();
  buildNav();
  await loadAll();
  render();
}
function showLogin() { $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); }

function buildNav() {
  const tabs = ME.role === 'admin'
    ? [['dashboard', '📊', 'Bảng điều khiển'], ['board', '📋', 'Bảng giao việc'], ['calendar', '📅', 'Lịch'], ['channels', '📺', 'Quản lý kênh'], ['employees', '👥', 'Nhân viên'], ['payroll', '💰', 'Năng suất & Lương'], ['guide', '📖', 'Hướng dẫn']]
    : [['dashboard', '📊', 'Tổng quan'], ['board', '📋', 'Việc của tôi'], ['calendar', '📅', 'Lịch'], ['channels', '📺', 'Kênh'], ['guide', '📖', 'Hướng dẫn']];
  $('#nav').innerHTML = tabs.map(([k, ico, l]) =>
    `<button data-tab="${k}" class="${TAB === k ? 'active' : ''}"><span class="ico">${ico}</span>${l}</button>`).join('');
  $('#nav').querySelectorAll('button').forEach(b => b.onclick = () => {
    TAB = b.dataset.tab; buildNav(); render(); toggleSidebar(false);
  });
}

async function loadAll() {
  TASKS = await api('/api/tasks');
  USERS = await api('/api/users');
  CHANNELS = await api('/api/channels');
  SETTINGS = await api('/api/settings');
}

function render() {
  $('#page-title').textContent = ME.role === 'admin' ? TAB_TITLE[TAB] : (TAB === 'board' ? 'Việc của tôi' : TAB_TITLE[TAB]);
  setTopActions();
  if (TAB === 'dashboard') return renderDashboard();
  if (TAB === 'channels') return renderChannels();
  if (TAB === 'calendar') return renderCalendar();
  if (TAB === 'employees' && ME.role === 'admin') return renderEmployees();
  if (TAB === 'payroll' && ME.role === 'admin') return renderPayroll();
  if (TAB === 'guide') return renderGuide();
  return renderBoard();
}

function setTopActions() {
  const el = $('#top-actions');
  if (TAB === 'board' && ME.role === 'admin') {
    el.innerHTML = `<button class="flat" id="ta-export">⬇ Xuất Excel</button>
                    <button class="flat" id="ta-import">⬆ Nhập Excel</button>
                    <button id="ta-add">+ Giao việc</button>`;
    $('#ta-export').onclick = exportTasksXlsx;
    $('#ta-import').onclick = importTasksXlsx;
    $('#ta-add').onclick = () => openTaskModal(null);
  } else if (TAB === 'payroll') {
    el.innerHTML = `<button class="flat" id="ta-export">⬇ Xuất Excel</button>`;
    $('#ta-export').onclick = exportPayrollXlsx;
  } else if (TAB === 'employees') {
    el.innerHTML = `<button id="ta-add">+ Thêm nhân viên</button>`;
    $('#ta-add').onclick = () => openEmployeeModal(null);
  } else if (TAB === 'channels' && ME.role === 'admin') {
    el.innerHTML = `<button id="ta-add">+ Thêm kênh</button>`;
    $('#ta-add').onclick = () => openChannelModal(null);
  } else el.innerHTML = '';
}

function overall(t) {
  if (t.ph_dang === 'Xong') return 'done';
  if ([t.ph_xoachu, t.ph_loivoice, t.ph_dung, t.ph_dang].some(v => v !== 'Chưa')) return 'doing';
  return 'todo';
}
// Trạng thái hạn: '' | 'overdue' (quá hạn) | 'soon' (sắp đến hạn trong 3 ngày)
function dlStatus(t) {
  if (!t.deadline || overall(t) === 'done') return '';
  const now = new Date(), d = new Date(t.deadline);
  if (isNaN(d)) return '';
  if (d < now) return 'overdue';
  return (d - now) <= 3 * 86400000 ? 'soon' : '';
}

// ============ Excel ============
function exportTasksXlsx() {
  const head = ['STT', 'Ngày giao', 'Hạn chót', 'Mã clip', 'Link nguồn', 'Chủ đề', 'Người làm',
    'Xoá chữ', 'Lời+Voice', 'Dựng', 'Đăng', 'Ngày đăng', 'View 72h', 'Đạt QC?', 'Ghi chú'];
  const rows = TASKS.map((t, i) => [i + 1, t.ngay_giao || '', t.deadline || '', t.ma_clip || '', t.source_link || '',
    t.topic || '', t.assignee_name || '', t.ph_xoachu, t.ph_loivoice, t.ph_dung, t.ph_dang,
    t.ngay_dang || '', t.view_72h || 0, t.dat_qc || '', t.note || '']);
  const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
  ws['!cols'] = [6, 12, 16, 12, 28, 22, 14, 10, 11, 9, 9, 12, 11, 9, 24].map(w => ({ wch: w }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Giao việc');
  XLSX.writeFile(wb, `giao-viec-${new Date().toISOString().slice(0, 10)}.xlsx`);
  toast('Đã xuất file Excel');
}

function exportPayrollXlsx() {
  api('/api/payroll' + (PAYROLL_MONTH ? `?month=${PAYROLL_MONTH}` : '')).then(data => {
    const head = ['Nhân viên', 'Video đạt QC', 'Video > 100K', 'Video > 500K', 'Lương sản lượng', 'Thưởng view', 'Tổng nhận (VND)'];
    const rows = data.rows.map(r => [r.full_name, r.qc, r.v100, r.v500, r.luong_san_luong, r.thuong_view, r.tong_nhan]);
    const tong = data.rows.reduce((a, r) => [a[0], a[1] + r.qc, a[2] + r.v100, a[3] + r.v500, a[4] + r.luong_san_luong, a[5] + r.thuong_view, a[6] + r.tong_nhan], ['TỔNG QUỸ LƯƠNG', 0, 0, 0, 0, 0, 0]);
    const ws = XLSX.utils.aoa_to_sheet([head, ...rows, tong]);
    ws['!cols'] = [18, 13, 12, 12, 15, 13, 16].map(w => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Lương');
    XLSX.writeFile(wb, `luong-${PAYROLL_MONTH || 'tat-ca'}.xlsx`);
    toast('Đã xuất bảng lương');
  });
}

function importTasksXlsx() {
  const inp = $('#xlsx-input');
  inp.value = '';
  inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
      if (aoa.length < 2) return toast('File không có dữ liệu', 'bad');
      const norm = s => String(s || '').trim().toLowerCase();
      const MAP = {
        'mã clip': 'ma_clip', 'ma clip': 'ma_clip',
        'ngày giao': 'ngay_giao', 'ngay giao': 'ngay_giao',
        'hạn chót': 'deadline', 'han chot': 'deadline', 'deadline': 'deadline',
        'chủ đề': 'topic', 'chu de': 'topic',
        'link nguồn': 'source_link', 'link nguon': 'source_link', 'link': 'source_link',
        'người làm': 'assignee_name', 'nguoi lam': 'assignee_name',
        'xoá chữ': 'ph_xoachu', 'xoa chu': 'ph_xoachu',
        'lời+voice': 'ph_loivoice', 'loi+voice': 'ph_loivoice', 'lời + voice': 'ph_loivoice',
        'dựng': 'ph_dung', 'dung': 'ph_dung',
        'đăng': 'ph_dang', 'dang': 'ph_dang',
        'ngày đăng': 'ngay_dang', 'ngay dang': 'ngay_dang',
        'view 72h': 'view_72h', 'view': 'view_72h',
        'đạt qc?': 'dat_qc', 'đạt qc': 'dat_qc', 'dat qc': 'dat_qc',
        'ghi chú': 'note', 'ghi chu': 'note',
      };
      const header = aoa[0].map(h => MAP[norm(h)] || null);
      const rows = aoa.slice(1).map(arr => {
        const o = {};
        header.forEach((key, i) => { if (key) o[key] = arr[i]; });
        return o;
      }).filter(o => (o.ma_clip || o.topic));
      if (!rows.length) return toast('Không nhận diện được cột (cần ít nhất Mã clip hoặc Chủ đề)', 'bad');
      const res = await api('/api/tasks/bulk', { method: 'POST', body: JSON.stringify({ rows }) });
      await loadAll(); render();
      toast(`Đã nhập ${res.count} công việc từ Excel`);
    } catch (e) { toast('Lỗi đọc file: ' + e.message, 'bad'); }
  };
  inp.click();
}

// ============ Bảng giao việc ============
function renderBoard() {
  const view = $('#view');
  const employees = USERS.filter(u => u.role === 'employee');
  let list = TASKS.slice();
  if (FILTER.assignee) list = list.filter(t => String(t.assignee_id) === FILTER.assignee);
  if (FILTER.state) list = list.filter(t => overall(t) === FILTER.state);
  if (FILTER.q) { const q = FILTER.q.toLowerCase(); list = list.filter(t => `${t.ma_clip || ''} ${t.topic || ''}`.toLowerCase().includes(q)); }

  const c = { todo: 0, doing: 0, done: 0 };
  TASKS.forEach(t => c[overall(t)]++);
  const qcPass = TASKS.filter(t => t.dat_qc === 'Đạt').length;

  view.innerHTML = `
    <div class="stat-row">
      <div class="stat todo"><div class="badge">🕒</div><div><div class="n">${c.todo}</div><div class="l">Chưa bắt đầu</div></div></div>
      <div class="stat doing"><div class="badge">🎞️</div><div><div class="n">${c.doing}</div><div class="l">Đang làm</div></div></div>
      <div class="stat done"><div class="badge">✅</div><div><div class="n">${c.done}</div><div class="l">Đã đăng</div></div></div>
      <div class="stat qc"><div class="badge">⭐</div><div><div class="n">${qcPass}</div><div class="l">Đạt QC</div></div></div>
    </div>
    <div class="toolbar">
      <input id="f-q" placeholder="🔍 Tìm mã clip / chủ đề..." value="${esc(FILTER.q)}" />
      <select id="f-state">
        <option value="">Mọi trạng thái</option>
        <option value="todo" ${FILTER.state === 'todo' ? 'selected' : ''}>Chưa bắt đầu</option>
        <option value="doing" ${FILTER.state === 'doing' ? 'selected' : ''}>Đang làm</option>
        <option value="done" ${FILTER.state === 'done' ? 'selected' : ''}>Đã đăng</option>
      </select>
      ${ME.role === 'admin' ? `
      <select id="f-assignee">
        <option value="">Mọi nhân viên</option>
        ${employees.map(u => `<option value="${u.id}" ${FILTER.assignee == u.id ? 'selected' : ''}>${esc(u.full_name)}</option>`).join('')}
      </select>` : ''}
      <span class="hint">💡 Bấm vào ô công đoạn để chuyển Chưa → Đang → Xong</span>
    </div>
    <div class="table-wrap">
    <table class="board">
      <thead><tr>
        <th>#</th><th>Ngày giao</th><th>Mã clip</th><th>Chủ đề</th><th>Người làm</th>
        <th>Xoá chữ</th><th>Lời+Voice</th><th>Dựng</th><th>Đăng</th>
        <th>Ngày đăng</th><th>View 72h</th><th>Đạt QC?</th><th></th>
      </tr></thead>
      <tbody>
        ${list.length ? list.map((t, i) => rowHtml(t, i)).join('')
          : `<tr><td colspan="13" class="empty">Chưa có công việc nào.${ME.role === 'admin' ? ' Bấm "Giao việc" hoặc "Nhập Excel".' : ''}</td></tr>`}
      </tbody>
    </table>
    </div>`;

  $('#f-q').oninput = e => { FILTER.q = e.target.value; renderBoard(); };
  $('#f-state').onchange = e => { FILTER.state = e.target.value; renderBoard(); };
  if ($('#f-assignee')) $('#f-assignee').onchange = e => { FILTER.assignee = e.target.value; renderBoard(); };

  view.querySelectorAll('[data-phase]').forEach(cell => cell.onclick = async () => {
    const id = +cell.dataset.id, col = cell.dataset.phase, cur = cell.dataset.val;
    const next = PHASE_STATES[(PHASE_STATES.indexOf(cur) + 1) % 3];
    try { await api('/api/tasks/' + id, { method: 'PATCH', body: JSON.stringify({ [col]: next }) }); await loadAll(); renderBoard(); }
    catch (e) { toast(e.message, 'bad'); }
  });
  view.querySelectorAll('[data-open]').forEach(el => el.onclick = () => openTaskDetail(+el.dataset.open));
}

function rowHtml(t, i) {
  const qcChip = t.dat_qc === 'Đạt' ? '<span class="chip done">Đạt</span>'
    : t.dat_qc === 'Lỗi' ? '<span class="chip err">Lỗi</span>' : '<span class="muted">—</span>';
  return `<tr>
    <td>${i + 1}</td>
    <td>${esc(t.ngay_giao || '')}</td>
    <td><b>${esc(t.ma_clip || '')}</b></td>
    <td class="topic"><a data-open="${t.id}">${esc(t.topic || '(không tên)')}</a></td>
    <td>${t.assignee_name ? esc(t.assignee_name) : '<span class="warn">⚠ chưa giao</span>'}</td>
    ${PHASES.map(([col]) => `<td class="phase ${phaseClass(t[col])}" data-phase="${col}" data-id="${t.id}" data-val="${t[col]}"><span class="pill">${t[col]}</span></td>`).join('')}
    <td>${esc(t.ngay_dang || '')}</td>
    <td class="num">${t.view_72h ? fmt(t.view_72h) : ''}</td>
    <td>${qcChip}</td>
    <td><button class="sm flat" data-open="${t.id}">Chi tiết</button></td>
  </tr>`;
}

// ============ Modal giao việc ============
function openTaskModal(task) {
  const employees = USERS.filter(u => u.role === 'employee');
  const t = task || {};
  modal(`
    <h2>${task ? 'Sửa thông tin công việc' : 'Giao việc mới'}</h2>
    <div class="grid2">
      <div><label>Mã clip</label><input id="t-ma" value="${esc(t.ma_clip || '')}" placeholder="VD: MEO-001" /></div>
      <div><label>Ngày giao</label><input id="t-ngaygiao" type="date" value="${esc(t.ngay_giao || '')}" /></div>
    </div>
    <label>⏰ Hạn chót (ngày + giờ)</label>
    <input id="t-deadline" type="datetime-local" value="${esc(t.deadline || '')}" />
    <label>Chủ đề</label>
    <input id="t-topic" value="${esc(t.topic || '')}" placeholder="VD: Mèo đòi ăn sáng" />
    <label>Link nguồn (Douyin/TikTok...)</label>
    <input id="t-source" value="${esc(t.source_link || '')}" placeholder="https://..." />
    <label>Giao cho nhân viên</label>
    <select id="t-assignee">
      <option value="">— Chưa giao —</option>
      ${employees.map(u => `<option value="${u.id}" ${t.assignee_id == u.id ? 'selected' : ''}>${esc(u.full_name)}</option>`).join('')}
    </select>
    <label>Ghi chú</label>
    <textarea id="t-note" placeholder="Yêu cầu riêng cho clip này...">${esc(t.note || '')}</textarea>
    <div class="actions">
      <button class="flat" onclick="closeModal()">Huỷ</button>
      <button id="t-save">${task ? 'Lưu' : 'Giao việc'}</button>
    </div>
    <div class="err" id="t-err"></div>
  `);
  $('#t-save').onclick = async () => {
    const body = {
      ma_clip: $('#t-ma').value.trim(), ngay_giao: $('#t-ngaygiao').value,
      deadline: $('#t-deadline').value,
      topic: $('#t-topic').value.trim(), source_link: $('#t-source').value.trim(),
      assignee_id: $('#t-assignee').value || null, note: $('#t-note').value.trim(),
    };
    if (!body.ma_clip && !body.topic) { $('#t-err').textContent = 'Nhập Mã clip hoặc Chủ đề'; return; }
    try {
      if (task) await api('/api/tasks/' + task.id, { method: 'PATCH', body: JSON.stringify(body) });
      else await api('/api/tasks', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); await loadAll(); render(); toast(task ? 'Đã lưu' : 'Đã giao việc');
    } catch (e) { $('#t-err').textContent = e.message; }
  };
}

// ============ Chi tiết công việc ============
async function openTaskDetail(id) {
  const t = await api('/api/tasks/' + id);
  const isAdmin = ME.role === 'admin';
  const qc = t.qc_checklist.length ? t.qc_checklist : Array(12).fill(false);
  const qcDone = qc.filter(Boolean).length;
  modal(`
    <h2>${esc(t.ma_clip || '')} ${t.ma_clip && t.topic ? '·' : ''} ${esc(t.topic || '')}</h2>
    <div class="meta" style="margin-bottom:10px">
      ${t.assignee_name ? `👤 ${esc(t.assignee_name)}` : '⚠ chưa giao'}
      ${t.ngay_giao ? `· giao ${esc(t.ngay_giao)}` : ''}
      ${t.deadline ? `· ⏰ hạn ${fmtDT(t.deadline)}` : ''}
    </div>
    ${t.note ? `<div class="note-box">📝 ${esc(t.note)}</div>` : ''}
    ${t.source_link ? `
    <label>Link nguồn (tải clip về để dựng)</label>
    <div class="link-box">
      <input id="d-srcurl" readonly value="${esc(t.source_link)}" />
      <button type="button" class="flat sm" data-copy="${esc(t.source_link)}">⧉ Copy</button>
      <a class="btn-open" href="${esc(t.source_link)}" target="_blank">↗ Mở</a>
    </div>
    <div class="dl-tools">
      <span class="dl-hint">Tải nhanh:</span>
      <button type="button" class="dl-btn" data-dl="https://snaptik.app/" data-url="${esc(t.source_link)}">↓ SnapTik</button>
      <button type="button" class="dl-btn" data-dl="https://ssstik.io/vi" data-url="${esc(t.source_link)}">↓ SSSTik</button>
      <button type="button" class="dl-btn" data-dl="https://snapdouyin.app/" data-url="${esc(t.source_link)}">↓ Douyin</button>
    </div>` : ''}
    <label>Tiến độ công đoạn</label>
    <div class="phase-edit">
      ${PHASES.map(([col, name]) => `
        <div class="pe"><span>${name}</span>
          <select data-pcol="${col}">${PHASE_STATES.map(s => `<option ${t[col] === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </div>`).join('')}
    </div>
    <div class="grid2">
      <div><label>Ngày đăng</label><input id="d-ngaydang" type="date" value="${esc(t.ngay_dang || '')}" /></div>
      <div><label>View 72h</label><input id="d-view" type="number" min="0" value="${t.view_72h || 0}" /></div>
    </div>
    <label>Đạt QC?</label>
    <select id="d-datqc">
      <option value="" ${t.dat_qc === '' ? 'selected' : ''}>— Chưa chấm —</option>
      <option value="Đạt" ${t.dat_qc === 'Đạt' ? 'selected' : ''}>Đạt</option>
      <option value="Lỗi" ${t.dat_qc === 'Lỗi' ? 'selected' : ''}>Lỗi</option>
    </select>
    <label>Checklist QC trước khi đăng (<span id="qc-count">${qcDone}</span>/12)</label>
    <div class="steps" id="d-qc">
      ${QC_ITEMS.map((txt, i) => `
        <label class="step ${qc[i] ? 'done' : ''}"><input type="checkbox" data-qc="${i}" ${qc[i] ? 'checked' : ''} /><span><b>${i + 1}.</b> ${esc(txt)}</span></label>`).join('')}
    </div>
    <label>Trao đổi</label>
    <div class="comments" id="d-comments">
      ${(t.comments || []).map(c => `<div class="comment"><div class="c-h">${esc(c.full_name)} • ${new Date(c.created_at).toLocaleString('vi-VN')}</div>${esc(c.body)}</div>`).join('') || '<span class="muted">Chưa có trao đổi.</span>'}
    </div>
    <div style="display:flex;gap:8px;margin-top:8px">
      <input id="d-comment" placeholder="Nhập trao đổi..." />
      <button class="flat" id="d-send">Gửi</button>
    </div>
    <div class="actions">
      ${isAdmin ? `<button class="danger" id="d-delete">Xoá</button><button class="flat" id="d-edit">Sửa thông tin</button>` : ''}
      <span class="spacer"></span>
      <button class="flat" onclick="closeModal()">Đóng</button>
      <button id="d-save">Lưu</button>
    </div>
    <div class="err" id="d-err"></div>
  `);
  // Link nguồn: copy + mở công cụ tải
  const mb = $('#modal-body');
  mb.querySelectorAll('[data-copy]').forEach(el => el.onclick = async () => {
    try { await navigator.clipboard.writeText(el.dataset.copy); toast('Đã copy link nguồn'); }
    catch { $('#d-srcurl')?.select(); toast('Hãy nhấn Ctrl+C để copy', 'bad'); }
  });
  mb.querySelectorAll('[data-dl]').forEach(el => el.onclick = async () => {
    try { await navigator.clipboard.writeText(el.dataset.url); } catch {}
    window.open(el.dataset.dl, '_blank');
    toast('Đã copy link — dán (Ctrl+V) vào trang tải vừa mở');
  });

  const qcBox = $('#d-qc');
  qcBox.querySelectorAll('input').forEach(cb => cb.onchange = () => {
    cb.closest('.step').classList.toggle('done', cb.checked);
    $('#qc-count').textContent = qcBox.querySelectorAll('input:checked').length;
  });
  $('#d-save').onclick = async () => {
    const body = {
      ngay_dang: $('#d-ngaydang').value, view_72h: $('#d-view').value, dat_qc: $('#d-datqc').value,
      qc_checklist: Array.from(qcBox.querySelectorAll('input')).map(cb => cb.checked),
    };
    document.querySelectorAll('[data-pcol]').forEach(sel => body[sel.dataset.pcol] = sel.value);
    try { await api('/api/tasks/' + id, { method: 'PATCH', body: JSON.stringify(body) }); closeModal(); await loadAll(); render(); toast('Đã lưu tiến độ'); }
    catch (e) { $('#d-err').textContent = e.message; }
  };
  $('#d-send').onclick = async () => {
    const body = $('#d-comment').value.trim(); if (!body) return;
    await api(`/api/tasks/${id}/comments`, { method: 'POST', body: JSON.stringify({ body }) });
    openTaskDetail(id);
  };
  if (isAdmin) {
    $('#d-edit').onclick = () => openTaskModal(t);
    $('#d-delete').onclick = async () => {
      if (!confirm('Xoá công việc này?')) return;
      await api('/api/tasks/' + id, { method: 'DELETE' });
      closeModal(); await loadAll(); render(); toast('Đã xoá');
    };
  }
}

// ============ Bảng điều khiển ============
function renderDashboard() {
  const view = $('#view');
  const admin = ME.role === 'admin';
  const c = { todo: 0, doing: 0, done: 0 };
  TASKS.forEach(t => c[overall(t)]++);
  const qcPass = TASKS.filter(t => t.dat_qc === 'Đạt').length;
  const totalView = TASKS.reduce((s, t) => s + (t.view_72h || 0), 0);
  const overdue = TASKS.filter(t => dlStatus(t) === 'overdue');
  const soon = TASKS.filter(t => dlStatus(t) === 'soon')
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline));

  const card = (cls, ico, n, l) => `<div class="stat ${cls}"><div class="badge">${ico}</div><div><div class="n">${n}</div><div class="l">${l}</div></div></div>`;
  const taskLine = t => `<div class="dl-item" data-open="${t.id}">
      <span class="dl-when ${dlStatus(t)}">${fmtDT(t.deadline) || ''}</span>
      <b>${esc(t.ma_clip || '')}</b> ${esc(t.topic || '')}
      ${t.assignee_name ? `<span class="muted">· ${esc(t.assignee_name)}</span>` : ''}
    </div>`;

  // Tiến độ theo công đoạn (admin)
  const total = TASKS.length || 1;
  const phaseBars = PHASES.map(([col, name]) => {
    const xong = TASKS.filter(t => t[col] === 'Xong').length;
    const pct = Math.round(xong / total * 100);
    return `<div class="pbar"><div class="pbar-h"><span>${name}</span><span>${xong}/${TASKS.length}</span></div>
      <div class="pbar-track"><i style="width:${pct}%"></i></div></div>`;
  }).join('');

  // Khối lượng nhân viên (admin)
  const workload = USERS.filter(u => u.role === 'employee').map(u => {
    const mine = TASKS.filter(t => t.assignee_id === u.id);
    return `<tr><td><b>${esc(u.full_name)}</b></td>
      <td class="num">${mine.filter(t => overall(t) !== 'done').length}</td>
      <td class="num">${mine.filter(t => overall(t) === 'done').length}</td>
      <td class="num">${mine.filter(t => t.dat_qc === 'Đạt').length}</td></tr>`;
  }).join('') || '<tr><td colspan="4" class="empty">Chưa có nhân viên.</td></tr>';

  view.innerHTML = `
    <div class="stat-row" style="grid-template-columns:repeat(${admin ? 6 : 4},1fr)">
      ${card('todo', '🗂️', TASKS.length, admin ? 'Tổng công việc' : 'Việc của tôi')}
      ${card('doing', '🎞️', c.doing, 'Đang làm')}
      ${card('done', '✅', c.done, 'Đã đăng')}
      ${card('qc', '⭐', qcPass, 'Đạt QC')}
      ${admin ? card('view', '👁️', fmt(totalView), 'Tổng view 72h') : ''}
      ${admin ? card('chan', '📺', CHANNELS.length, 'Số kênh') : ''}
    </div>

    <div class="dash-grid">
      <div class="panel">
        <div class="panel-h">⚠️ Quá hạn <span class="badge-num red">${overdue.length}</span></div>
        <div class="panel-b">${overdue.length ? overdue.map(taskLine).join('') : '<div class="muted" style="padding:8px">Không có việc quá hạn 👍</div>'}</div>
      </div>
      <div class="panel">
        <div class="panel-h">⏰ Sắp đến hạn (3 ngày) <span class="badge-num amber">${soon.length}</span></div>
        <div class="panel-b">${soon.length ? soon.map(taskLine).join('') : '<div class="muted" style="padding:8px">Chưa có việc sắp đến hạn.</div>'}</div>
      </div>
    </div>

    ${admin ? `
    <div class="dash-grid">
      <div class="panel">
        <div class="panel-h">📈 Tiến độ theo công đoạn</div>
        <div class="panel-b">${phaseBars}</div>
      </div>
      <div class="panel">
        <div class="panel-h">👥 Khối lượng theo nhân viên</div>
        <div class="panel-b" style="padding:0">
          <table><thead><tr><th>Nhân viên</th><th>Đang làm</th><th>Đã đăng</th><th>Đạt QC</th></tr></thead>
          <tbody>${workload}</tbody></table>
        </div>
      </div>
    </div>` : `
    <div class="panel">
      <div class="panel-h">🎯 Định mức</div>
      <div class="panel-b"><p style="margin:6px 2px">Mục tiêu: <b>${SETTINGS.dinh_muc_ngay || 6} video / ngày</b>. Hôm nay bạn đã đăng:
        <b>${TASKS.filter(t => overall(t) === 'done' && (t.ngay_dang || '').slice(0, 10) === new Date().toISOString().slice(0, 10)).length}</b> video.</p></div>
    </div>`}`;

  view.querySelectorAll('[data-open]').forEach(el => el.onclick = () => openTaskDetail(+el.dataset.open));
}

// ============ Quản lý kênh ============
function renderChannels() {
  const view = $('#view');
  const admin = ME.role === 'admin';
  view.innerHTML = `
    <div class="table-wrap"><table>
      <thead><tr><th>Tên kênh</th><th>Nền tảng</th><th>Tài khoản</th>${admin ? '<th>Mật khẩu</th>' : ''}<th>Link</th><th>Ghi chú</th>${admin ? '<th></th>' : ''}</tr></thead>
      <tbody>
        ${CHANNELS.length ? CHANNELS.map(ch => `<tr>
          <td><b>${esc(ch.name)}</b></td>
          <td>${esc(ch.platform || '')}</td>
          <td>${ch.username ? `<span class="copyable" data-copy="${esc(ch.username)}">${esc(ch.username)} ⧉</span>` : ''}</td>
          ${admin ? `<td>${ch.password ? `<span class="pw-val" data-real="${esc(ch.password)}">••••••</span>
            <button class="sm flat" data-reveal>👁</button>
            <button class="sm flat" data-copy="${esc(ch.password)}">⧉</button>` : '<span class="muted">—</span>'}</td>` : ''}
          <td>${ch.url ? `<a href="${esc(ch.url)}" target="_blank">mở</a>` : ''}</td>
          <td style="white-space:normal">${esc(ch.note || '')}</td>
          ${admin ? `<td><div class="item-actions">
            <button class="sm flat" data-edit-ch="${ch.id}">Sửa</button>
            <button class="sm danger" data-del-ch="${ch.id}">Xoá</button></div></td>` : ''}
        </tr>`).join('')
        : `<tr><td colspan="${admin ? 7 : 5}" class="empty">Chưa có kênh nào.${admin ? ' Bấm "Thêm kênh".' : ''}</td></tr>`}
      </tbody>
    </table></div>`;

  view.querySelectorAll('[data-reveal]').forEach(b => b.onclick = () => {
    const span = b.previousElementSibling;
    const showing = span.dataset.shown === '1';
    span.textContent = showing ? '••••••' : span.dataset.real;
    span.dataset.shown = showing ? '0' : '1';
    b.textContent = showing ? '👁' : '🙈';
  });
  view.querySelectorAll('[data-copy]').forEach(el => el.onclick = async () => {
    try { await navigator.clipboard.writeText(el.dataset.copy); toast('Đã sao chép'); }
    catch { toast('Không sao chép được', 'bad'); }
  });
  if (!admin) return;
  view.querySelectorAll('[data-edit-ch]').forEach(b => b.onclick = () => openChannelModal(CHANNELS.find(c => c.id == b.dataset.editCh)));
  view.querySelectorAll('[data-del-ch]').forEach(b => b.onclick = async () => {
    if (!confirm('Xoá kênh này?')) return;
    await api('/api/channels/' + b.dataset.delCh, { method: 'DELETE' });
    await loadAll(); render(); toast('Đã xoá kênh');
  });
}

function openChannelModal(ch) {
  const c = ch || {};
  modal(`
    <h2>${ch ? 'Sửa kênh' : 'Thêm kênh'}</h2>
    <div class="grid2">
      <div><label>Tên kênh *</label><input id="ch-name" value="${esc(c.name || '')}" placeholder="VD: Thú Cưng Vui Nhộn" /></div>
      <div><label>Nền tảng</label><input id="ch-platform" list="platforms" value="${esc(c.platform || '')}" placeholder="TikTok" />
        <datalist id="platforms"><option>TikTok</option><option>Douyin</option><option>YouTube</option><option>Facebook</option><option>Instagram</option></datalist></div>
    </div>
    <div class="grid2">
      <div><label>Tài khoản</label><input id="ch-user" value="${esc(c.username || '')}" /></div>
      <div><label>Mật khẩu</label><input id="ch-pass" value="${esc(c.password || '')}" /></div>
    </div>
    <label>Link kênh</label>
    <input id="ch-url" value="${esc(c.url || '')}" placeholder="https://..." />
    <label>Ghi chú</label>
    <textarea id="ch-note" placeholder="VD: dùng email abc@..., 2FA ở app...">${esc(c.note || '')}</textarea>
    <div class="actions"><button class="flat" onclick="closeModal()">Huỷ</button><button id="ch-save">Lưu</button></div>
    <div class="err" id="ch-err"></div>
  `);
  $('#ch-save').onclick = async () => {
    const body = {
      name: $('#ch-name').value.trim(), platform: $('#ch-platform').value.trim(),
      username: $('#ch-user').value.trim(), password: $('#ch-pass').value,
      url: $('#ch-url').value.trim(), note: $('#ch-note').value.trim(),
    };
    if (!body.name) { $('#ch-err').textContent = 'Nhập tên kênh'; return; }
    try {
      if (ch) await api('/api/channels/' + ch.id, { method: 'PATCH', body: JSON.stringify(body) });
      else await api('/api/channels', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); await loadAll(); render(); toast(ch ? 'Đã lưu kênh' : 'Đã thêm kênh');
    } catch (e) { $('#ch-err').textContent = e.message; }
  };
}

// ============ Lịch công việc ============
let CAL_VIEW = 'month';   // 'month' | 'week'
let CAL_ANCHOR = null;    // Date neo
let CAL_FIELD = 'deadline'; // deadline | ngay_giao | ngay_dang
const FIELD_LABEL = { deadline: 'Hạn chót', ngay_giao: 'Ngày giao', ngay_dang: 'Ngày đăng' };
const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hm = s => (s && String(s).length >= 16) ? String(s).slice(11, 16) : '';
function mondayOf(d) { const x = new Date(d); const off = (x.getDay() + 6) % 7; x.setDate(x.getDate() - off); x.setHours(0, 0, 0, 0); return x; }
function taskDate(t) {
  const v = CAL_FIELD === 'deadline' ? t.deadline : CAL_FIELD === 'ngay_dang' ? t.ngay_dang : t.ngay_giao;
  return v ? String(v).slice(0, 10) : null;
}
function tasksOn(iso) {
  return TASKS.filter(t => taskDate(t) === iso)
    .sort((a, b) => (hm(a.deadline) || '99').localeCompare(hm(b.deadline) || '99'));
}
function calChip(t) {
  const cls = overall(t); // todo|doing|done
  const time = CAL_FIELD === 'deadline' ? hm(t.deadline) : '';
  return `<div class="cal-chip ${cls}" data-open="${t.id}" title="${esc(t.topic || '')}">${time ? `<b>${time}</b> ` : ''}${esc(t.ma_clip || t.topic || 'việc')}</div>`;
}

function renderCalendar() {
  if (!CAL_ANCHOR) CAL_ANCHOR = new Date();
  const view = $('#view');
  const todayIso = ymd(new Date());

  let label, body;
  if (CAL_VIEW === 'month') {
    const y = CAL_ANCHOR.getFullYear(), m = CAL_ANCHOR.getMonth();
    label = `Tháng ${m + 1}/${y}`;
    const start = mondayOf(new Date(y, m, 1));
    let cells = '';
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const iso = ymd(d), inMonth = d.getMonth() === m;
      const items = tasksOn(iso);
      const shown = items.slice(0, 4).map(calChip).join('');
      const more = items.length > 4 ? `<div class="cal-more">+${items.length - 4} việc nữa</div>` : '';
      cells += `<div class="cal-cell ${inMonth ? '' : 'dim'} ${iso === todayIso ? 'today' : ''}">
        <div class="cal-date">${d.getDate()}</div>${shown}${more}</div>`;
    }
    body = `<div class="cal-grid month">${WD.map(w => `<div class="cal-wd">${w}</div>`).join('')}${cells}</div>`;
  } else {
    const start = mondayOf(CAL_ANCHOR);
    const end = new Date(start); end.setDate(start.getDate() + 6);
    label = `Tuần ${start.getDate()}/${start.getMonth() + 1} – ${end.getDate()}/${end.getMonth() + 1}/${end.getFullYear()}`;
    let cols = '';
    for (let i = 0; i < 7; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const iso = ymd(d), items = tasksOn(iso);
      cols += `<div class="cal-col ${iso === todayIso ? 'today' : ''}">
        <div class="cal-col-h">${WD[i]} <span>${d.getDate()}/${d.getMonth() + 1}</span></div>
        <div class="cal-col-b">${items.map(calChip).join('') || '<div class="cal-empty">—</div>'}</div></div>`;
    }
    body = `<div class="cal-grid week">${cols}</div>`;
  }

  view.innerHTML = `
    <div class="cal-bar">
      <div class="cal-nav">
        <button class="flat sm" id="cal-prev">‹</button>
        <button class="flat sm" id="cal-today">Hôm nay</button>
        <button class="flat sm" id="cal-next">›</button>
        <span class="cal-label">${label}</span>
      </div>
      <div class="cal-opts">
        <select id="cal-field" title="Hiển thị việc theo ngày nào">
          ${Object.entries(FIELD_LABEL).map(([k, v]) => `<option value="${k}" ${CAL_FIELD === k ? 'selected' : ''}>Theo ${v}</option>`).join('')}
        </select>
        <div class="seg">
          <button class="${CAL_VIEW === 'week' ? 'on' : ''}" data-v="week">Tuần</button>
          <button class="${CAL_VIEW === 'month' ? 'on' : ''}" data-v="month">Tháng</button>
        </div>
      </div>
    </div>
    <div class="cal-legend">
      <span><i class="dot todo"></i>Chưa bắt đầu</span>
      <span><i class="dot doing"></i>Đang làm</span>
      <span><i class="dot done"></i>Đã đăng</span>
    </div>
    ${body}`;

  const step = (dir) => {
    if (CAL_VIEW === 'month') CAL_ANCHOR = new Date(CAL_ANCHOR.getFullYear(), CAL_ANCHOR.getMonth() + dir, 1);
    else { const d = new Date(CAL_ANCHOR); d.setDate(d.getDate() + dir * 7); CAL_ANCHOR = d; }
    renderCalendar();
  };
  $('#cal-prev').onclick = () => step(-1);
  $('#cal-next').onclick = () => step(1);
  $('#cal-today').onclick = () => { CAL_ANCHOR = new Date(); renderCalendar(); };
  $('#cal-field').onchange = e => { CAL_FIELD = e.target.value; renderCalendar(); };
  view.querySelectorAll('.seg button').forEach(b => b.onclick = () => { CAL_VIEW = b.dataset.v; renderCalendar(); });
  view.querySelectorAll('[data-open]').forEach(el => el.onclick = () => openTaskDetail(+el.dataset.open));
}

// ============ Nhân viên ============
function renderEmployees() {
  const view = $('#view');
  view.innerHTML = `
    <div class="table-wrap"><table>
      <thead><tr><th>Họ tên</th><th>Tài khoản</th><th>Vai trò</th><th>Trạng thái</th><th>Việc đang mở</th><th></th></tr></thead>
      <tbody>${USERS.map(u => {
        const open = TASKS.filter(t => t.assignee_id === u.id && overall(t) !== 'done').length;
        return `<tr>
          <td><b>${esc(u.full_name)}</b></td><td>${esc(u.username)}</td>
          <td>${u.role === 'admin' ? 'Quản trị' : 'Nhân viên'}</td>
          <td>${u.active ? '✅ Hoạt động' : '⛔ Khoá'}</td>
          <td>${u.role === 'employee' ? open : '—'}</td>
          <td>${u.id !== ME.id ? `
            <button class="sm flat" data-edit="${u.id}">Sửa</button>
            <button class="sm flat" data-toggle="${u.id}">${u.active ? 'Khoá' : 'Mở'}</button>
            <button class="sm danger" data-del="${u.id}">Xoá</button>` : '<i class="muted">bạn</i>'}</td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>`;
  view.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openEmployeeModal(USERS.find(u => u.id == b.dataset.edit)));
  view.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
    const u = USERS.find(x => x.id == b.dataset.toggle);
    await api('/api/users/' + u.id, { method: 'PATCH', body: JSON.stringify({ active: !u.active }) });
    await loadAll(); render();
  });
  view.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Xoá nhân viên này? Việc đang giao sẽ về "chưa giao".')) return;
    await api('/api/users/' + b.dataset.del, { method: 'DELETE' });
    await loadAll(); render(); toast('Đã xoá nhân viên');
  });
}

function openEmployeeModal(user) {
  const u = user || {};
  modal(`
    <h2>${user ? 'Sửa nhân viên' : 'Thêm nhân viên'}</h2>
    <label>Họ tên *</label><input id="e-name" value="${esc(u.full_name || '')}" />
    ${user ? '' : `
      <label>Tài khoản đăng nhập *</label><input id="e-user" placeholder="vd: nv01" />
      <label>Vai trò</label><select id="e-role"><option value="employee">Nhân viên</option><option value="admin">Quản trị</option></select>`}
    <label>${user ? 'Mật khẩu mới (để trống nếu không đổi)' : 'Mật khẩu *'}</label>
    <input id="e-pass" type="text" placeholder="Mật khẩu" />
    <div class="actions"><button class="flat" onclick="closeModal()">Huỷ</button><button id="e-save">Lưu</button></div>
    <div class="err" id="e-err"></div>
  `);
  $('#e-save').onclick = async () => {
    try {
      if (user) {
        const body = { full_name: $('#e-name').value.trim() };
        if ($('#e-pass').value) body.password = $('#e-pass').value;
        await api('/api/users/' + user.id, { method: 'PATCH', body: JSON.stringify(body) });
      } else {
        await api('/api/users', { method: 'POST', body: JSON.stringify({
          full_name: $('#e-name').value.trim(), username: $('#e-user').value.trim(),
          password: $('#e-pass').value, role: $('#e-role').value }) });
      }
      closeModal(); await loadAll(); render(); toast('Đã lưu nhân viên');
    } catch (e) { $('#e-err').textContent = e.message; }
  };
}

// ============ Năng suất & Lương ============
async function renderPayroll() {
  const view = $('#view');
  const data = await api('/api/payroll' + (PAYROLL_MONTH ? `?month=${PAYROLL_MONTH}` : ''));
  const cfg = data.config;
  const totals = data.rows.reduce((a, r) => ({
    qc: a.qc + r.qc, v100: a.v100 + r.v100, v500: a.v500 + r.v500,
    luong: a.luong + r.luong_san_luong, thuong: a.thuong + r.thuong_view, tong: a.tong + r.tong_nhan
  }), { qc: 0, v100: 0, v500: 0, luong: 0, thuong: 0, tong: 0 });

  view.innerHTML = `
    <div class="cfg-box">
      <b>⚙️ Giả định đơn giá (đồng)</b>
      <div class="cfg-grid">
        <label>Tiền / video đạt QC<input id="c-qc" type="number" min="0" value="${cfg.don_gia_qc}"></label>
        <label>Thưởng / video > 100K view<input id="c-100" type="number" min="0" value="${cfg.thuong_100k}"></label>
        <label>Thưởng / video > 500K view<input id="c-500" type="number" min="0" value="${cfg.thuong_500k}"></label>
        <label>Định mức video / ngày<input id="c-dm" type="number" min="0" value="${cfg.dinh_muc_ngay}"></label>
      </div>
      <button id="c-save" class="sm">Lưu đơn giá</button>
      <span class="muted" style="margin-left:10px">Lương tính theo <b>ngày đăng</b> trong tháng đã chọn.</span>
    </div>
    <div class="toolbar">
      <label style="margin:0">Tháng:</label>
      <input id="p-month" type="month" value="${PAYROLL_MONTH}" />
      <button class="sm flat" id="p-all">Tất cả</button>
    </div>
    <div class="table-wrap"><table>
      <thead><tr>
        <th>Nhân viên</th><th>Video đạt QC</th><th>Video > 100K</th><th>Video > 500K</th>
        <th>Lương sản lượng</th><th>Thưởng view</th><th>Tổng nhận (VND)</th>
      </tr></thead>
      <tbody>
        ${data.rows.map(r => `<tr>
          <td><b>${esc(r.full_name)}</b></td>
          <td class="num">${r.qc}</td><td class="num">${r.v100}</td><td class="num">${r.v500}</td>
          <td class="num">${fmt(r.luong_san_luong)}</td><td class="num">${fmt(r.thuong_view)}</td>
          <td class="num"><b>${fmt(r.tong_nhan)}</b></td>
        </tr>`).join('') || '<tr><td colspan="7" class="empty">Chưa có nhân viên.</td></tr>'}
      </tbody>
      <tfoot><tr>
        <td>TỔNG QUỸ LƯƠNG</td><td class="num">${totals.qc}</td><td class="num">${totals.v100}</td><td class="num">${totals.v500}</td>
        <td class="num">${fmt(totals.luong)}</td><td class="num">${fmt(totals.thuong)}</td><td class="num"><b>${fmt(totals.tong)}</b></td>
      </tr></tfoot>
    </table></div>`;
  $('#c-save').onclick = async () => {
    await api('/api/settings', { method: 'PUT', body: JSON.stringify({
      don_gia_qc: $('#c-qc').value, thuong_100k: $('#c-100').value,
      thuong_500k: $('#c-500').value, dinh_muc_ngay: $('#c-dm').value }) });
    renderPayroll(); toast('Đã lưu đơn giá');
  };
  $('#p-month').onchange = e => { PAYROLL_MONTH = e.target.value; renderPayroll(); };
  $('#p-all').onclick = () => { PAYROLL_MONTH = ''; renderPayroll(); };
}

// ============ Hướng dẫn (admin sửa/xoá/thêm) ============
let GUIDE = { jd: [], sop: [], qc: [] };
// Lấy danh sách ảnh của 1 mục (tương thích cả dữ liệu cũ chỉ có 1 ảnh)
const imgsOf = it => Array.isArray(it.images) ? it.images : (it.image ? [it.image] : []);
const GUIDE_FIELDS = {
  jd: [{ k: 'title', l: 'Tiêu đề (kèm icon, vd "🎯 Mục tiêu")' }, { k: 'body', l: 'Nội dung', area: true }],
  sop: [{ k: 'step', l: 'Bước (vd B1)' }, { k: 'name', l: 'Công đoạn' }, { k: 'todo', l: 'Việc cần làm', area: true }, { k: 'tool', l: 'Công cụ' }, { k: 'time', l: 'Thời gian (vd 5\')' }],
  qc: [{ k: 'code', l: 'Mã (vd QC1)' }, { k: 'desc', l: 'Mô tả', area: true }],
};

async function renderGuide() {
  GUIDE = await api('/api/guide');
  const admin = ME.role === 'admin';
  const acts = (section, id, idx, len) => admin ? `
    <div class="item-actions">
      <button class="sm flat" data-mv="up" data-sec="${section}" data-id="${id}" ${idx === 0 ? 'disabled' : ''}>↑</button>
      <button class="sm flat" data-mv="down" data-sec="${section}" data-id="${id}" ${idx === len - 1 ? 'disabled' : ''}>↓</button>
      <button class="sm flat" data-edit-g="${section}" data-id="${id}">Sửa</button>
      <button class="sm danger" data-del-g="${id}">Xoá</button>
    </div>` : '';
  // Nút "Chi tiết" mở ô xem nhiều ảnh minh hoạ
  const detailBtn = (section, it) => {
    const n = imgsOf(it).length;
    return n ? `<button type="button" class="sm flat detail-btn" data-detail-sec="${section}" data-detail-id="${it.id}">🖼 Chi tiết (${n})</button>` : '';
  };

  const jd = GUIDE.jd, sop = GUIDE.sop, qc = GUIDE.qc;
  $('#view').innerHTML = `
    <div class="section-head" style="margin-top:0">
      <h2>Mô tả công việc (JD) — Nhân viên Re-voice Video</h2>
      ${admin ? `<button class="sm" data-add="jd">+ Thêm thẻ</button>` : ''}
    </div>
    <div class="cards">
      ${jd.map((it, i) => `<div class="jd"><b>${esc(it.title)}</b><p>${esc(it.body)}</p><div class="jd-foot">${detailBtn('jd', it)}</div>${acts('jd', it.id, i, jd.length)}</div>`).join('')
        || '<div class="empty">Chưa có nội dung.</div>'}
    </div>

    <div class="section-head" style="margin-top:24px">
      <h2>Quy trình chuẩn 1 video (SOP)</h2>
      ${admin ? `<button class="sm" data-add="sop">+ Thêm bước</button>` : ''}
    </div>
    <div class="table-wrap"><table>
      <thead><tr><th>Bước</th><th>Công đoạn</th><th>Việc cần làm</th><th>Công cụ</th><th>TG</th>${admin ? '<th></th>' : ''}</tr></thead>
      <tbody>${sop.map((r, i) => `<tr>
        <td><b>${esc(r.step)}</b></td><td>${esc(r.name)}</td>
        <td style="white-space:normal">${esc(r.todo)} ${detailBtn('sop', r)}</td><td>${esc(r.tool)}</td><td class="num">${esc(r.time)}</td>
        ${admin ? `<td>${acts('sop', r.id, i, sop.length)}</td>` : ''}
      </tr>`).join('') || `<tr><td colspan="${admin ? 6 : 5}" class="empty">Chưa có bước nào.</td></tr>`}</tbody>
    </table></div>

    <div class="section-head" style="margin-top:24px">
      <h2>Tiêu chí chất lượng (mỗi video phải đạt)</h2>
      ${admin ? `<button class="sm" data-add="qc">+ Thêm tiêu chí</button>` : ''}
    </div>
    <div class="table-wrap"><table><tbody>
      ${qc.map((r, i) => `<tr><td><b>${esc(r.code)}</b></td><td style="white-space:normal">${esc(r.desc)} ${detailBtn('qc', r)}</td>
        ${admin ? `<td>${acts('qc', r.id, i, qc.length)}</td>` : ''}</tr>`).join('')
        || `<tr><td colspan="${admin ? 3 : 2}" class="empty">Chưa có tiêu chí.</td></tr>`}
    </tbody></table></div>`;

  const view = $('#view');
  // Mở ô chi tiết (gallery ảnh) — cho cả nhân viên & admin
  view.querySelectorAll('[data-detail-id]').forEach(b => b.onclick = () => {
    const sec = b.dataset.detailSec, it = GUIDE[sec].find(x => x.id == b.dataset.detailId);
    if (it) openGuideGallery(sec, it);
  });

  if (!admin) return;
  view.querySelectorAll('[data-add]').forEach(b => b.onclick = () => openGuideModal(b.dataset.add, null));
  view.querySelectorAll('[data-edit-g]').forEach(b => b.onclick = () => {
    const sec = b.dataset.editG, item = GUIDE[sec].find(x => x.id == b.dataset.id);
    openGuideModal(sec, item);
  });
  view.querySelectorAll('[data-del-g]').forEach(b => b.onclick = async () => {
    if (!confirm('Xoá mục này khỏi hướng dẫn?')) return;
    await api('/api/guide/' + b.dataset.id, { method: 'DELETE' });
    renderGuide(); toast('Đã xoá');
  });
  view.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => moveGuide(b.dataset.sec, +b.dataset.id, b.dataset.mv));
}

async function moveGuide(section, id, dir) {
  const list = GUIDE[section];
  const i = list.findIndex(x => x.id === id), j = dir === 'up' ? i - 1 : i + 1;
  if (j < 0 || j >= list.length) return;
  const a = list[i], b = list[j];
  await api('/api/guide/' + a.id, { method: 'PATCH', body: JSON.stringify({ pos: b.pos }) });
  await api('/api/guide/' + b.id, { method: 'PATCH', body: JSON.stringify({ pos: a.pos }) });
  renderGuide();
}

// Tiêu đề + nội dung hiển thị theo từng loại mục
function guideHeading(section, it) {
  if (section === 'sop') return { title: `${it.step || ''} · ${it.name || ''}`, body: it.todo || '' };
  if (section === 'qc') return { title: it.code || '', body: it.desc || '' };
  return { title: it.title || '', body: it.body || '' };
}

// Ô chi tiết: xem nhiều ảnh minh hoạ (nhân viên bấm vào)
function openGuideGallery(section, it) {
  const imgs = imgsOf(it);
  const h = guideHeading(section, it);
  modal(`
    <h2>${esc(h.title)}</h2>
    ${h.body ? `<p style="color:#4a5568;margin:0 0 12px">${esc(h.body)}</p>` : ''}
    ${imgs.length ? `<div class="gallery">${imgs.map(s => `<img src="${s}" data-img="${s}" title="Bấm để phóng to" />`).join('')}</div>`
      : '<div class="muted">Mục này chưa có ảnh minh hoạ.</div>'}
    <div class="actions"><button class="flat" onclick="closeModal()">Đóng</button></div>
  `);
  $('#modal-body').querySelectorAll('[data-img]').forEach(el => el.onclick = () => openImage(el.dataset.img));
}

function openGuideModal(section, item) {
  const fields = GUIDE_FIELDS[section];
  const titleMap = { jd: 'thẻ JD', sop: 'bước SOP', qc: 'tiêu chí QC' };
  const imgs = item ? imgsOf(item).slice() : [];   // mảng data URL
  modal(`
    <h2>${item ? 'Sửa' : 'Thêm'} ${titleMap[section]}</h2>
    ${fields.map(f => `<label>${f.l}</label>${f.area
      ? `<textarea data-gk="${f.k}">${esc(item ? item[f.k] || '' : '')}</textarea>`
      : `<input data-gk="${f.k}" value="${esc(item ? item[f.k] || '' : '')}" />`}`).join('')}
    <label>🖼️ Hình minh hoạ — thêm được nhiều ảnh (nhân viên bấm "Chi tiết" để xem)</label>
    <div id="g-imgs" class="imgs-grid"></div>
    <input type="file" id="g-img-file" accept="image/*" multiple />
    <div class="actions"><button class="flat" onclick="closeModal()">Huỷ</button><button id="g-save">Lưu</button></div>
    <div class="err" id="g-err"></div>
  `);
  const paint = () => {
    $('#g-imgs').innerHTML = imgs.length
      ? imgs.map((s, i) => `<div class="thumb-edit"><img src="${s}" /><button type="button" data-rm="${i}" title="Xoá ảnh">×</button></div>`).join('')
      : '<span class="muted">Chưa có ảnh nào.</span>';
    $('#g-imgs').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { imgs.splice(+b.dataset.rm, 1); paint(); });
  };
  paint();
  $('#g-img-file').onchange = async e => {
    for (const f of e.target.files) { try { imgs.push(await fileToScaledDataURL(f)); } catch {} }
    e.target.value = ''; paint();
  };
  $('#g-save').onclick = async () => {
    const data = {};
    document.querySelectorAll('[data-gk]').forEach(el => data[el.dataset.gk] = el.value.trim());
    if (fields.every(f => !data[f.k]) && !imgs.length) { $('#g-err').textContent = 'Nhập nội dung hoặc thêm ảnh'; return; }
    if (imgs.length) data.images = imgs;   // không còn ảnh -> bỏ field
    try {
      if (item) await api('/api/guide/' + item.id, { method: 'PATCH', body: JSON.stringify({ data }) });
      else await api('/api/guide', { method: 'POST', body: JSON.stringify({ section, data }) });
      closeModal(); renderGuide(); toast(item ? 'Đã lưu' : 'Đã thêm');
    } catch (e) { $('#g-err').textContent = e.message; }
  };
}

// Đọc file ảnh -> thu nhỏ (canvas) -> data URL JPEG, để DB không phình.
function fileToScaledDataURL(file, maxW = 1400, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = reject;
    fr.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(cv.toDataURL('image/jpeg', quality));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

// ============ Đổi mật khẩu ============
function openPasswordModal() {
  modal(`
    <h2>Đổi mật khẩu</h2>
    <label>Mật khẩu hiện tại</label><input id="p-old" type="password" />
    <label>Mật khẩu mới</label><input id="p-new" type="password" />
    <div class="actions"><button class="flat" onclick="closeModal()">Huỷ</button><button id="p-save">Lưu</button></div>
    <div class="err" id="p-err"></div>
  `);
  $('#p-save').onclick = async () => {
    try {
      await api('/api/me/password', { method: 'POST', body: JSON.stringify({ old_password: $('#p-old').value, new_password: $('#p-new').value }) });
      closeModal(); toast('Đã đổi mật khẩu');
    } catch (e) { $('#p-err').textContent = e.message; }
  };
}

// ============ Modal helpers ============
function modal(html) { $('#modal-body').innerHTML = html; $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modal').classList.add('hidden'); }
window.closeModal = closeModal;
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

// Xem ảnh minh hoạ phóng to (lightbox)
function openImage(src) {
  let lb = $('#lightbox');
  if (!lb) {
    lb = document.createElement('div'); lb.id = 'lightbox'; lb.className = 'lightbox';
    lb.onclick = () => lb.classList.add('hidden');
    document.body.appendChild(lb);
  }
  lb.innerHTML = `<img src="${src}" /><button class="lb-close" title="Đóng">✕</button>`;
  lb.classList.remove('hidden');
}

initPortal();
boot();

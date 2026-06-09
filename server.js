import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, hashPassword, verifyPassword, nowISO } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '15mb' })); // đủ chỗ cho ảnh minh hoạ (base64) trong hướng dẫn
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

// ---------------- Trang ----------------
// '/'           -> trang chọn cổng (Quản trị / Nhân viên)
// '/admin'      -> cổng quản trị
// '/nhanvien'   -> cổng nhân viên
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'portal.html')));
app.get(/^\/(admin|nhanvien)\/?$/, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ---------------- Phiên đăng nhập (token theo từng tab, gửi qua header) ----------------
// Token nằm trong header "Authorization: Bearer <token>" thay vì cookie,
// nhờ vậy mỗi tab giữ phiên riêng -> mở 2 tab admin & nhân viên cùng lúc được.
function getToken(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

function currentUser(req) {
  const token = getToken(req);
  if (!token) return null;
  const sess = db.prepare('SELECT user_id FROM sessions WHERE token=?').get(token);
  if (!sess) return null;
  return db.prepare('SELECT id, username, full_name, role, active FROM users WHERE id=?').get(sess.user_id);
}

function auth(req, res, next) {
  const u = currentUser(req);
  if (!u || !u.active) return res.status(401).json({ error: 'Chưa đăng nhập' });
  req.user = u;
  next();
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Chỉ quản trị viên' });
  next();
}

// Chuẩn hoá Unicode (NFC) để so khớp các chuỗi có dấu tiếng Việt không bị lệch byte.
const nfc = s => String(s ?? '').normalize('NFC');
const PHASE_VALUES = ['Chưa', 'Đang', 'Xong'].map(nfc);
const QC_VALUES = ['', 'Đạt', 'Lỗi'].map(nfc);

// ---------------- Auth ----------------
app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE username=?').get(String(username || '').trim());
  if (!user || !user.active || !verifyPassword(String(password || ''), user.password)) {
    return res.status(401).json({ error: 'Sai tài khoản hoặc mật khẩu' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, user.id, nowISO());
  // Trả token trong body; client lưu vào sessionStorage của tab đó.
  res.json({ id: user.id, username: user.username, full_name: user.full_name, role: user.role, token });
});

app.post('/api/logout', auth, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token=?').run(getToken(req));
  res.json({ ok: true });
});

app.get('/api/me', auth, (req, res) => res.json(req.user));

app.post('/api/me/password', auth, (req, res) => {
  const { old_password, new_password } = req.body || {};
  const full = db.prepare('SELECT password FROM users WHERE id=?').get(req.user.id);
  if (!verifyPassword(String(old_password || ''), full.password))
    return res.status(400).json({ error: 'Mật khẩu cũ không đúng' });
  if (String(new_password || '').length < 4)
    return res.status(400).json({ error: 'Mật khẩu mới tối thiểu 4 ký tự' });
  db.prepare('UPDATE users SET password=? WHERE id=?').run(hashPassword(new_password), req.user.id);
  res.json({ ok: true });
});

// ---------------- Quản lý nhân viên ----------------
app.get('/api/users', auth, (req, res) => {
  const rows = db.prepare('SELECT id, username, full_name, role, active FROM users ORDER BY role, full_name').all();
  res.json(rows);
});

app.post('/api/users', auth, adminOnly, (req, res) => {
  const { username, password, full_name, role } = req.body || {};
  const u = String(username || '').trim();
  if (!u || !password || !full_name) return res.status(400).json({ error: 'Thiếu thông tin' });
  if (db.prepare('SELECT 1 FROM users WHERE username=?').get(u))
    return res.status(400).json({ error: 'Tài khoản đã tồn tại' });
  const r = db.prepare('INSERT INTO users (username,password,full_name,role,created_at) VALUES (?,?,?,?,?)')
    .run(u, hashPassword(password), full_name, role === 'admin' ? 'admin' : 'employee', nowISO());
  res.json({ id: r.lastInsertRowid });
});

app.patch('/api/users/:id', auth, adminOnly, (req, res) => {
  const id = +req.params.id;
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!user) return res.status(404).json({ error: 'Không tìm thấy' });
  const { full_name, active, password } = req.body || {};
  if (full_name !== undefined) db.prepare('UPDATE users SET full_name=? WHERE id=?').run(full_name, id);
  if (active !== undefined) db.prepare('UPDATE users SET active=? WHERE id=?').run(active ? 1 : 0, id);
  if (password) db.prepare('UPDATE users SET password=? WHERE id=?').run(hashPassword(password), id);
  res.json({ ok: true });
});

app.delete('/api/users/:id', auth, adminOnly, (req, res) => {
  const id = +req.params.id;
  if (id === req.user.id) return res.status(400).json({ error: 'Không thể xoá chính mình' });
  db.prepare('UPDATE tasks SET assignee_id=NULL WHERE assignee_id=?').run(id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
  db.prepare('DELETE FROM users WHERE id=?').run(id);
  res.json({ ok: true });
});

// ---------------- Công việc ----------------
function decorate(t) {
  if (!t) return t;
  const a = t.assignee_id ? db.prepare('SELECT full_name FROM users WHERE id=?').get(t.assignee_id) : null;
  return { ...t, qc_checklist: JSON.parse(t.qc_checklist || '[]'), assignee_name: a ? a.full_name : null };
}

app.get('/api/tasks', auth, (req, res) => {
  let rows;
  if (req.user.role === 'admin') {
    rows = db.prepare(`SELECT * FROM tasks ORDER BY (ph_dang='Xong'), ngay_giao DESC, id DESC`).all();
  } else {
    rows = db.prepare(`SELECT * FROM tasks WHERE assignee_id=? ORDER BY (ph_dang='Xong'), ngay_giao DESC, id DESC`).all(req.user.id);
  }
  res.json(rows.map(decorate));
});

app.get('/api/tasks/:id', auth, (req, res) => {
  const t = db.prepare('SELECT * FROM tasks WHERE id=?').get(+req.params.id);
  if (!t) return res.status(404).json({ error: 'Không tìm thấy' });
  if (req.user.role !== 'admin' && t.assignee_id !== req.user.id)
    return res.status(403).json({ error: 'Không có quyền' });
  const comments = db.prepare(
    `SELECT c.*, u.full_name FROM comments c JOIN users u ON u.id=c.user_id WHERE task_id=? ORDER BY c.created_at`
  ).all(t.id);
  res.json({ ...decorate(t), comments });
});

app.post('/api/tasks', auth, adminOnly, (req, res) => {
  const b = req.body || {};
  if (!String(b.topic || '').trim() && !String(b.ma_clip || '').trim())
    return res.status(400).json({ error: 'Cần ít nhất Mã clip hoặc Chủ đề' });
  const now = nowISO();
  const r = db.prepare(`INSERT INTO tasks
    (ma_clip, source_link, topic, assignee_id, ngay_giao, deadline, note, created_by, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
    b.ma_clip || null, b.source_link || null, b.topic || null,
    b.assignee_id ? +b.assignee_id : null,
    b.ngay_giao || now.slice(0, 10), b.deadline || null, b.note || null,
    req.user.id, now, now
  );
  res.json(decorate(db.prepare('SELECT * FROM tasks WHERE id=?').get(r.lastInsertRowid)));
});

app.patch('/api/tasks/:id', auth, (req, res) => {
  const id = +req.params.id;
  const t = db.prepare('SELECT * FROM tasks WHERE id=?').get(id);
  if (!t) return res.status(404).json({ error: 'Không tìm thấy' });
  const isAdmin = req.user.role === 'admin';
  const isOwner = t.assignee_id === req.user.id;
  if (!isAdmin && !isOwner) return res.status(403).json({ error: 'Không có quyền' });

  const b = req.body || {};
  const set = [], val = [];
  const put = (col, v) => { set.push(`${col}=?`); val.push(v); };

  // Admin được sửa thông tin giao việc & giao lại người làm.
  if (isAdmin) {
    if (b.ma_clip !== undefined) put('ma_clip', b.ma_clip || null);
    if (b.source_link !== undefined) put('source_link', b.source_link || null);
    if (b.topic !== undefined) put('topic', b.topic || null);
    if (b.assignee_id !== undefined) put('assignee_id', b.assignee_id ? +b.assignee_id : null);
    if (b.ngay_giao !== undefined) put('ngay_giao', b.ngay_giao || null);
    if (b.deadline !== undefined) put('deadline', b.deadline || null);
  }
  // Tiến độ 4 công đoạn (admin + người được giao).
  for (const col of ['ph_xoachu', 'ph_loivoice', 'ph_dung', 'ph_dang']) {
    if (b[col] !== undefined && PHASE_VALUES.includes(nfc(b[col]))) put(col, nfc(b[col]));
  }
  if (b.ngay_dang !== undefined) put('ngay_dang', b.ngay_dang || null);
  if (b.view_72h !== undefined) put('view_72h', Math.max(0, parseInt(b.view_72h, 10) || 0));
  if (b.dat_qc !== undefined && QC_VALUES.includes(nfc(b.dat_qc))) put('dat_qc', nfc(b.dat_qc));
  if (b.qc_checklist !== undefined && Array.isArray(b.qc_checklist))
    put('qc_checklist', JSON.stringify(b.qc_checklist.slice(0, 12).map(Boolean)));
  if (b.note !== undefined) put('note', b.note || null);

  if (!set.length) return res.json(decorate(t));
  put('updated_at', nowISO());
  val.push(id);
  db.prepare(`UPDATE tasks SET ${set.join(', ')} WHERE id=?`).run(...val);
  res.json(decorate(db.prepare('SELECT * FROM tasks WHERE id=?').get(id)));
});

app.delete('/api/tasks/:id', auth, adminOnly, (req, res) => {
  db.prepare('DELETE FROM comments WHERE task_id=?').run(+req.params.id);
  db.prepare('DELETE FROM tasks WHERE id=?').run(+req.params.id);
  res.json({ ok: true });
});

// Nhập hàng loạt từ Excel (client đã parse sẵn thành mảng object).
app.post('/api/tasks/bulk', auth, adminOnly, (req, res) => {
  const rows = Array.isArray((req.body || {}).rows) ? req.body.rows : [];
  if (!rows.length) return res.status(400).json({ error: 'Không có dòng nào' });

  // Bản đồ tên nhân viên -> id để gán người làm.
  const byName = {};
  db.prepare("SELECT id, full_name FROM users").all().forEach(u => { byName[nfc(u.full_name).trim().toLowerCase()] = u.id; });

  const ins = db.prepare(`INSERT INTO tasks
    (ma_clip, source_link, topic, assignee_id, ngay_giao, deadline,
     ph_xoachu, ph_loivoice, ph_dung, ph_dang, ngay_dang, view_72h, dat_qc, note,
     created_by, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const now = nowISO();
  const ph = v => PHASE_VALUES.includes(nfc(v)) ? nfc(v) : 'Chưa';
  const qc = v => QC_VALUES.includes(nfc(v)) ? nfc(v) : '';

  let count = 0;
  for (const r of rows) {
    const ma = (r.ma_clip || '').toString().trim();
    const topic = (r.topic || '').toString().trim();
    if (!ma && !topic) continue; // bỏ dòng trống
    const assignee = byName[nfc((r.assignee_name || '').toString()).trim().toLowerCase()] || null;
    ins.run(
      ma || null, (r.source_link || '').toString().trim() || null, topic || null, assignee,
      (r.ngay_giao || '').toString().trim() || now.slice(0, 10),
      (r.deadline || '').toString().trim() || null,
      ph(r.ph_xoachu), ph(r.ph_loivoice), ph(r.ph_dung), ph(r.ph_dang),
      (r.ngay_dang || '').toString().trim() || null,
      Math.max(0, parseInt(r.view_72h, 10) || 0), qc(r.dat_qc),
      (r.note || '').toString().trim() || null,
      req.user.id, now, now
    );
    count++;
  }
  res.json({ ok: true, count });
});

// ---------------- Bình luận / trao đổi ----------------
app.post('/api/tasks/:id/comments', auth, (req, res) => {
  const id = +req.params.id;
  const t = db.prepare('SELECT * FROM tasks WHERE id=?').get(id);
  if (!t) return res.status(404).json({ error: 'Không tìm thấy' });
  if (req.user.role !== 'admin' && t.assignee_id !== req.user.id)
    return res.status(403).json({ error: 'Không có quyền' });
  const body = String((req.body || {}).body || '').trim();
  if (!body) return res.status(400).json({ error: 'Nội dung trống' });
  db.prepare('INSERT INTO comments (task_id, user_id, body, created_at) VALUES (?,?,?,?)')
    .run(id, req.user.id, body, nowISO());
  res.json({ ok: true });
});

// ---------------- Cấu hình đơn giá (admin) ----------------
app.get('/api/settings', auth, (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = {};
  rows.forEach(r => out[r.key] = Number(r.value));
  res.json(out);
});

app.put('/api/settings', auth, adminOnly, (req, res) => {
  const allowed = ['don_gia_qc', 'thuong_100k', 'thuong_500k', 'dinh_muc_ngay'];
  const up = db.prepare('UPDATE settings SET value=? WHERE key=?');
  for (const k of allowed) {
    if (req.body && req.body[k] !== undefined) up.run(String(Math.max(0, parseInt(req.body[k], 10) || 0)), k);
  }
  res.json({ ok: true });
});

// ---------------- Năng suất & Lương (admin) ----------------
// ?month=YYYY-MM — tính theo NGÀY ĐĂNG trong tháng. Bỏ trống = tất cả.
app.get('/api/payroll', auth, adminOnly, (req, res) => {
  const month = String(req.query.month || '').trim(); // 'YYYY-MM' hoặc ''
  const cfg = {};
  db.prepare('SELECT key, value FROM settings').all().forEach(r => cfg[r.key] = Number(r.value));

  const where = month ? `AND substr(t.ngay_dang,1,7)=?` : '';
  const args = month ? [month] : [];
  const sql = `
    SELECT u.id, u.full_name,
      SUM(CASE WHEN t.dat_qc='Đạt' THEN 1 ELSE 0 END)                  AS qc,
      SUM(CASE WHEN t.view_72h >= 100000 THEN 1 ELSE 0 END)            AS v100,
      SUM(CASE WHEN t.view_72h >= 500000 THEN 1 ELSE 0 END)            AS v500,
      SUM(CASE WHEN t.ph_dang='Xong' THEN 1 ELSE 0 END)               AS published
    FROM users u
    LEFT JOIN tasks t ON t.assignee_id=u.id ${where}
    WHERE u.role='employee'
    GROUP BY u.id ORDER BY u.full_name`;
  const rows = db.prepare(sql).all(...args);

  const result = rows.map(r => {
    const qc = r.qc || 0, v100 = r.v100 || 0, v500 = r.v500 || 0;
    const luong_san_luong = qc * cfg.don_gia_qc;
    const thuong_view = v100 * cfg.thuong_100k + v500 * cfg.thuong_500k;
    return {
      id: r.id, full_name: r.full_name, qc, v100, v500, published: r.published || 0,
      luong_san_luong, thuong_view, tong_nhan: luong_san_luong + thuong_view
    };
  });
  res.json({ month, config: cfg, rows: result });
});

// ---------------- Quản lý kênh (đọc: mọi người; sửa/xoá/thêm: admin) ----------------
app.get('/api/channels', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM channels ORDER BY name').all();
  // Chỉ admin được thấy mật khẩu kênh; nhân viên bị ẩn.
  if (req.user.role !== 'admin') rows.forEach(r => { delete r.password; });
  res.json(rows);
});

app.post('/api/channels', auth, adminOnly, (req, res) => {
  const b = req.body || {};
  if (!String(b.name || '').trim()) return res.status(400).json({ error: 'Thiếu tên kênh' });
  const r = db.prepare('INSERT INTO channels (name, platform, username, password, url, note, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(b.name.trim(), b.platform || null, b.username || null, b.password || null, b.url || null, b.note || null, nowISO());
  res.json({ id: r.lastInsertRowid });
});

app.patch('/api/channels/:id', auth, adminOnly, (req, res) => {
  const id = +req.params.id;
  if (!db.prepare('SELECT 1 FROM channels WHERE id=?').get(id)) return res.status(404).json({ error: 'Không tìm thấy' });
  const b = req.body || {};
  const set = [], val = [];
  for (const col of ['name', 'platform', 'username', 'password', 'url', 'note']) {
    if (b[col] !== undefined) { set.push(`${col}=?`); val.push(b[col] || null); }
  }
  if (set.length) { val.push(id); db.prepare(`UPDATE channels SET ${set.join(', ')} WHERE id=?`).run(...val); }
  res.json({ ok: true });
});

app.delete('/api/channels/:id', auth, adminOnly, (req, res) => {
  db.prepare('DELETE FROM channels WHERE id=?').run(+req.params.id);
  res.json({ ok: true });
});

// ---------------- Hướng dẫn (đọc: mọi người; sửa/xoá/thêm: admin) ----------------
const GUIDE_SECTIONS = ['jd', 'sop', 'qc'];

app.get('/api/guide', auth, (req, res) => {
  const rows = db.prepare('SELECT id, section, pos, data FROM guide_items ORDER BY section, pos, id').all();
  const out = { jd: [], sop: [], qc: [] };
  rows.forEach(r => { (out[r.section] || (out[r.section] = [])).push({ id: r.id, pos: r.pos, ...JSON.parse(r.data) }); });
  res.json(out);
});

app.post('/api/guide', auth, adminOnly, (req, res) => {
  const { section, data } = req.body || {};
  if (!GUIDE_SECTIONS.includes(section)) return res.status(400).json({ error: 'Mục không hợp lệ' });
  if (!data || typeof data !== 'object') return res.status(400).json({ error: 'Thiếu nội dung' });
  const maxPos = db.prepare('SELECT COALESCE(MAX(pos),-1) m FROM guide_items WHERE section=?').get(section).m;
  const r = db.prepare('INSERT INTO guide_items (section, pos, data) VALUES (?,?,?)').run(section, maxPos + 1, JSON.stringify(data));
  res.json({ id: r.lastInsertRowid });
});

app.patch('/api/guide/:id', auth, adminOnly, (req, res) => {
  const id = +req.params.id;
  const row = db.prepare('SELECT * FROM guide_items WHERE id=?').get(id);
  if (!row) return res.status(404).json({ error: 'Không tìm thấy' });
  const { data, pos } = req.body || {};
  if (data && typeof data === 'object') db.prepare('UPDATE guide_items SET data=? WHERE id=?').run(JSON.stringify(data), id);
  if (pos !== undefined) db.prepare('UPDATE guide_items SET pos=? WHERE id=?').run(parseInt(pos, 10) || 0, id);
  res.json({ ok: true });
});

app.delete('/api/guide/:id', auth, adminOnly, (req, res) => {
  db.prepare('DELETE FROM guide_items WHERE id=?').run(+req.params.id);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`\n  Web quản lý giao việc đang chạy: http://localhost:${PORT}\n`);
});

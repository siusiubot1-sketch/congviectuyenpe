import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { q, hashPassword, verifyPassword, nowISO } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

// ---------------- Trang ----------------
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'portal.html')));
app.get(/^\/(admin|nhanvien)\/?$/, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ---------------- Phiên đăng nhập (token theo tab, qua header) ----------------
function getToken(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}
async function currentUser(req) {
  const token = getToken(req);
  if (!token) return null;
  const sess = await q.get('SELECT user_id FROM sessions WHERE token=?', [token]);
  if (!sess) return null;
  return q.get('SELECT id, username, full_name, role, active FROM users WHERE id=?', [sess.user_id]);
}
async function auth(req, res, next) {
  try {
    const u = await currentUser(req);
    if (!u || !u.active) return res.status(401).json({ error: 'Chưa đăng nhập' });
    req.user = u; next();
  } catch (e) { res.status(500).json({ error: e.message }); }
}
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Chỉ quản trị viên' });
  next();
}

const nfc = s => String(s ?? '').normalize('NFC');
const PHASE_VALUES = ['Chưa', 'Đang', 'Xong'].map(nfc);
const QC_VALUES = ['', 'Đạt', 'Lỗi'].map(nfc);

// ---------------- Auth ----------------
app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const user = await q.get('SELECT * FROM users WHERE username=?', [String(username || '').trim()]);
    if (!user || !user.active || !verifyPassword(String(password || ''), user.password))
      return res.status(401).json({ error: 'Sai tài khoản hoặc mật khẩu' });
    const token = crypto.randomBytes(24).toString('hex');
    await q.run('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)', [token, user.id, nowISO()]);
    res.json({ id: user.id, username: user.username, full_name: user.full_name, role: user.role, token });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/logout', auth, async (req, res) => {
  await q.run('DELETE FROM sessions WHERE token=?', [getToken(req)]);
  res.json({ ok: true });
});

app.get('/api/me', auth, (req, res) => res.json(req.user));

app.post('/api/me/password', auth, async (req, res) => {
  const { old_password, new_password } = req.body || {};
  const full = await q.get('SELECT password FROM users WHERE id=?', [req.user.id]);
  if (!verifyPassword(String(old_password || ''), full.password)) return res.status(400).json({ error: 'Mật khẩu cũ không đúng' });
  if (String(new_password || '').length < 4) return res.status(400).json({ error: 'Mật khẩu mới tối thiểu 4 ký tự' });
  await q.run('UPDATE users SET password=? WHERE id=?', [hashPassword(new_password), req.user.id]);
  res.json({ ok: true });
});

// ---------------- Nhân viên ----------------
app.get('/api/users', auth, async (req, res) => {
  res.json(await q.all('SELECT id, username, full_name, role, active FROM users ORDER BY role, full_name'));
});

app.post('/api/users', auth, adminOnly, async (req, res) => {
  const { username, password, full_name, role } = req.body || {};
  const u = String(username || '').trim();
  if (!u || !password || !full_name) return res.status(400).json({ error: 'Thiếu thông tin' });
  if (await q.get('SELECT 1 FROM users WHERE username=?', [u])) return res.status(400).json({ error: 'Tài khoản đã tồn tại' });
  const r = await q.get('INSERT INTO users (username,password,full_name,role,created_at) VALUES (?,?,?,?,?) RETURNING id',
    [u, hashPassword(password), full_name, role === 'admin' ? 'admin' : 'employee', nowISO()]);
  res.json({ id: r.id });
});

app.patch('/api/users/:id', auth, adminOnly, async (req, res) => {
  const id = +req.params.id;
  if (!await q.get('SELECT 1 FROM users WHERE id=?', [id])) return res.status(404).json({ error: 'Không tìm thấy' });
  const { full_name, active, password } = req.body || {};
  if (full_name !== undefined) await q.run('UPDATE users SET full_name=? WHERE id=?', [full_name, id]);
  if (active !== undefined) await q.run('UPDATE users SET active=? WHERE id=?', [active ? 1 : 0, id]);
  if (password) await q.run('UPDATE users SET password=? WHERE id=?', [hashPassword(password), id]);
  res.json({ ok: true });
});

app.delete('/api/users/:id', auth, adminOnly, async (req, res) => {
  const id = +req.params.id;
  if (id === req.user.id) return res.status(400).json({ error: 'Không thể xoá chính mình' });
  await q.run('UPDATE tasks SET assignee_id=NULL WHERE assignee_id=?', [id]);
  await q.run('DELETE FROM sessions WHERE user_id=?', [id]);
  await q.run('DELETE FROM users WHERE id=?', [id]);
  res.json({ ok: true });
});

// ---------------- Công việc ----------------
const TASK_SELECT = 'SELECT t.*, u.full_name AS assignee_name FROM tasks t LEFT JOIN users u ON u.id=t.assignee_id';
const shape = t => t ? { ...t, qc_checklist: JSON.parse(t.qc_checklist || '[]') } : t;

app.get('/api/tasks', auth, async (req, res) => {
  const order = " ORDER BY (CASE WHEN t.ph_dang='Xong' THEN 1 ELSE 0 END), t.ngay_giao DESC, t.id DESC";
  const rows = req.user.role === 'admin'
    ? await q.all(TASK_SELECT + order)
    : await q.all(TASK_SELECT + ' WHERE t.assignee_id=?' + order, [req.user.id]);
  res.json(rows.map(shape));
});

app.get('/api/tasks/:id', auth, async (req, res) => {
  const t = await q.get(TASK_SELECT + ' WHERE t.id=?', [+req.params.id]);
  if (!t) return res.status(404).json({ error: 'Không tìm thấy' });
  if (req.user.role !== 'admin' && t.assignee_id !== req.user.id) return res.status(403).json({ error: 'Không có quyền' });
  const comments = await q.all('SELECT c.*, u.full_name FROM comments c JOIN users u ON u.id=c.user_id WHERE task_id=? ORDER BY c.created_at', [t.id]);
  res.json({ ...shape(t), comments });
});

app.post('/api/tasks', auth, adminOnly, async (req, res) => {
  const b = req.body || {};
  if (!String(b.topic || '').trim() && !String(b.ma_clip || '').trim())
    return res.status(400).json({ error: 'Cần ít nhất Mã clip hoặc Chủ đề' });
  const now = nowISO();
  const r = await q.get(`INSERT INTO tasks (ma_clip, source_link, topic, assignee_id, ngay_giao, deadline, note, created_by, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id`,
    [b.ma_clip || null, b.source_link || null, b.topic || null, b.assignee_id ? +b.assignee_id : null,
      b.ngay_giao || now.slice(0, 10), b.deadline || null, b.note || null, req.user.id, now, now]);
  res.json(shape(await q.get(TASK_SELECT + ' WHERE t.id=?', [r.id])));
});

app.patch('/api/tasks/:id', auth, async (req, res) => {
  const id = +req.params.id;
  const t = await q.get('SELECT * FROM tasks WHERE id=?', [id]);
  if (!t) return res.status(404).json({ error: 'Không tìm thấy' });
  const isAdmin = req.user.role === 'admin', isOwner = t.assignee_id === req.user.id;
  if (!isAdmin && !isOwner) return res.status(403).json({ error: 'Không có quyền' });

  const b = req.body || {};
  const set = [], val = [];
  const put = (col, v) => { set.push(`${col}=?`); val.push(v); };
  if (isAdmin) {
    if (b.ma_clip !== undefined) put('ma_clip', b.ma_clip || null);
    if (b.source_link !== undefined) put('source_link', b.source_link || null);
    if (b.topic !== undefined) put('topic', b.topic || null);
    if (b.assignee_id !== undefined) put('assignee_id', b.assignee_id ? +b.assignee_id : null);
    if (b.ngay_giao !== undefined) put('ngay_giao', b.ngay_giao || null);
    if (b.deadline !== undefined) put('deadline', b.deadline || null);
  }
  for (const col of ['ph_xoachu', 'ph_loivoice', 'ph_dung', 'ph_dang'])
    if (b[col] !== undefined && PHASE_VALUES.includes(nfc(b[col]))) put(col, nfc(b[col]));
  if (b.ngay_dang !== undefined) put('ngay_dang', b.ngay_dang || null);
  if (b.view_72h !== undefined) put('view_72h', Math.max(0, parseInt(b.view_72h, 10) || 0));
  if (b.dat_qc !== undefined && QC_VALUES.includes(nfc(b.dat_qc))) put('dat_qc', nfc(b.dat_qc));
  if (b.qc_checklist !== undefined && Array.isArray(b.qc_checklist)) put('qc_checklist', JSON.stringify(b.qc_checklist.slice(0, 12).map(Boolean)));
  if (b.note !== undefined) put('note', b.note || null);

  if (set.length) {
    put('updated_at', nowISO());
    val.push(id);
    await q.run(`UPDATE tasks SET ${set.join(', ')} WHERE id=?`, val);
  }
  res.json(shape(await q.get(TASK_SELECT + ' WHERE t.id=?', [id])));
});

app.delete('/api/tasks/:id', auth, adminOnly, async (req, res) => {
  await q.run('DELETE FROM comments WHERE task_id=?', [+req.params.id]);
  await q.run('DELETE FROM tasks WHERE id=?', [+req.params.id]);
  res.json({ ok: true });
});

// Nhập hàng loạt từ Excel
app.post('/api/tasks/bulk', auth, adminOnly, async (req, res) => {
  const rows = Array.isArray((req.body || {}).rows) ? req.body.rows : [];
  if (!rows.length) return res.status(400).json({ error: 'Không có dòng nào' });
  const users = await q.all('SELECT id, full_name FROM users');
  const byName = {};
  users.forEach(u => { byName[nfc(u.full_name).trim().toLowerCase()] = u.id; });
  const now = nowISO();
  const ph = v => PHASE_VALUES.includes(nfc(v)) ? nfc(v) : 'Chưa';
  const qc = v => QC_VALUES.includes(nfc(v)) ? nfc(v) : '';
  let count = 0;
  for (const r of rows) {
    const ma = (r.ma_clip || '').toString().trim(), topic = (r.topic || '').toString().trim();
    if (!ma && !topic) continue;
    const assignee = byName[nfc((r.assignee_name || '').toString()).trim().toLowerCase()] || null;
    await q.run(`INSERT INTO tasks (ma_clip, source_link, topic, assignee_id, ngay_giao, deadline,
        ph_xoachu, ph_loivoice, ph_dung, ph_dang, ngay_dang, view_72h, dat_qc, note, created_by, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [ma || null, (r.source_link || '').toString().trim() || null, topic || null, assignee,
        (r.ngay_giao || '').toString().trim() || now.slice(0, 10), (r.deadline || '').toString().trim() || null,
        ph(r.ph_xoachu), ph(r.ph_loivoice), ph(r.ph_dung), ph(r.ph_dang),
        (r.ngay_dang || '').toString().trim() || null, Math.max(0, parseInt(r.view_72h, 10) || 0), qc(r.dat_qc),
        (r.note || '').toString().trim() || null, req.user.id, now, now]);
    count++;
  }
  res.json({ ok: true, count });
});

// ---------------- Bình luận ----------------
app.post('/api/tasks/:id/comments', auth, async (req, res) => {
  const id = +req.params.id;
  const t = await q.get('SELECT assignee_id FROM tasks WHERE id=?', [id]);
  if (!t) return res.status(404).json({ error: 'Không tìm thấy' });
  if (req.user.role !== 'admin' && t.assignee_id !== req.user.id) return res.status(403).json({ error: 'Không có quyền' });
  const body = String((req.body || {}).body || '').trim();
  if (!body) return res.status(400).json({ error: 'Nội dung trống' });
  await q.run('INSERT INTO comments (task_id, user_id, body, created_at) VALUES (?,?,?,?)', [id, req.user.id, body, nowISO()]);
  res.json({ ok: true });
});

// ---------------- Cấu hình đơn giá ----------------
app.get('/api/settings', auth, async (req, res) => {
  const rows = await q.all('SELECT key, value FROM settings');
  const out = {}; rows.forEach(r => out[r.key] = Number(r.value));
  res.json(out);
});

app.put('/api/settings', auth, adminOnly, async (req, res) => {
  for (const k of ['don_gia_qc', 'thuong_100k', 'thuong_500k', 'dinh_muc_ngay'])
    if (req.body && req.body[k] !== undefined)
      await q.run('UPDATE settings SET value=? WHERE key=?', [String(Math.max(0, parseInt(req.body[k], 10) || 0)), k]);
  res.json({ ok: true });
});

// ---------------- Năng suất & Lương ----------------
app.get('/api/payroll', auth, adminOnly, async (req, res) => {
  const month = String(req.query.month || '').trim();
  const cfg = {}; (await q.all('SELECT key, value FROM settings')).forEach(r => cfg[r.key] = Number(r.value));
  const where = month ? "AND substring(t.ngay_dang,1,7)=?" : '';
  const args = month ? [month] : [];
  const rows = await q.all(`
    SELECT u.id, u.full_name,
      SUM(CASE WHEN t.dat_qc='Đạt' THEN 1 ELSE 0 END)::int AS qc,
      SUM(CASE WHEN t.view_72h >= 100000 THEN 1 ELSE 0 END)::int AS v100,
      SUM(CASE WHEN t.view_72h >= 500000 THEN 1 ELSE 0 END)::int AS v500,
      SUM(CASE WHEN t.ph_dang='Xong' THEN 1 ELSE 0 END)::int AS published
    FROM users u LEFT JOIN tasks t ON t.assignee_id=u.id ${where}
    WHERE u.role='employee'
    GROUP BY u.id, u.full_name ORDER BY u.full_name`, args);
  const result = rows.map(r => {
    const qc = r.qc || 0, v100 = r.v100 || 0, v500 = r.v500 || 0;
    const luong_san_luong = qc * cfg.don_gia_qc;
    const thuong_view = v100 * cfg.thuong_100k + v500 * cfg.thuong_500k;
    return { id: r.id, full_name: r.full_name, qc, v100, v500, published: r.published || 0, luong_san_luong, thuong_view, tong_nhan: luong_san_luong + thuong_view };
  });
  res.json({ month, config: cfg, rows: result });
});

// ---------------- Quản lý kênh ----------------
app.get('/api/channels', auth, async (req, res) => {
  const rows = await q.all('SELECT * FROM channels ORDER BY name');
  if (req.user.role !== 'admin') rows.forEach(r => { delete r.password; });
  res.json(rows);
});

app.post('/api/channels', auth, adminOnly, async (req, res) => {
  const b = req.body || {};
  if (!String(b.name || '').trim()) return res.status(400).json({ error: 'Thiếu tên kênh' });
  const r = await q.get('INSERT INTO channels (name, platform, username, password, url, note, created_at) VALUES (?,?,?,?,?,?,?) RETURNING id',
    [b.name.trim(), b.platform || null, b.username || null, b.password || null, b.url || null, b.note || null, nowISO()]);
  res.json({ id: r.id });
});

app.patch('/api/channels/:id', auth, adminOnly, async (req, res) => {
  const id = +req.params.id;
  if (!await q.get('SELECT 1 FROM channels WHERE id=?', [id])) return res.status(404).json({ error: 'Không tìm thấy' });
  const b = req.body || {};
  const set = [], val = [];
  for (const col of ['name', 'platform', 'username', 'password', 'url', 'note'])
    if (b[col] !== undefined) { set.push(`${col}=?`); val.push(b[col] || null); }
  if (set.length) { val.push(id); await q.run(`UPDATE channels SET ${set.join(', ')} WHERE id=?`, val); }
  res.json({ ok: true });
});

app.delete('/api/channels/:id', auth, adminOnly, async (req, res) => {
  await q.run('DELETE FROM channels WHERE id=?', [+req.params.id]);
  res.json({ ok: true });
});

// ---------------- Hướng dẫn ----------------
const GUIDE_SECTIONS = ['jd', 'sop', 'qc'];

app.get('/api/guide', auth, async (req, res) => {
  const rows = await q.all('SELECT id, section, pos, data FROM guide_items ORDER BY section, pos, id');
  const out = { jd: [], sop: [], qc: [] };
  rows.forEach(r => { (out[r.section] || (out[r.section] = [])).push({ id: r.id, pos: r.pos, ...JSON.parse(r.data) }); });
  res.json(out);
});

app.post('/api/guide', auth, adminOnly, async (req, res) => {
  const { section, data } = req.body || {};
  if (!GUIDE_SECTIONS.includes(section)) return res.status(400).json({ error: 'Mục không hợp lệ' });
  if (!data || typeof data !== 'object') return res.status(400).json({ error: 'Thiếu nội dung' });
  const m = await q.get('SELECT COALESCE(MAX(pos),-1)::int AS m FROM guide_items WHERE section=?', [section]);
  const r = await q.get('INSERT INTO guide_items (section, pos, data) VALUES (?,?,?) RETURNING id', [section, m.m + 1, JSON.stringify(data)]);
  res.json({ id: r.id });
});

app.patch('/api/guide/:id', auth, adminOnly, async (req, res) => {
  const id = +req.params.id;
  if (!await q.get('SELECT 1 FROM guide_items WHERE id=?', [id])) return res.status(404).json({ error: 'Không tìm thấy' });
  const { data, pos } = req.body || {};
  if (data && typeof data === 'object') await q.run('UPDATE guide_items SET data=? WHERE id=?', [JSON.stringify(data), id]);
  if (pos !== undefined) await q.run('UPDATE guide_items SET pos=? WHERE id=?', [parseInt(pos, 10) || 0, id]);
  res.json({ ok: true });
});

app.delete('/api/guide/:id', auth, adminOnly, async (req, res) => {
  await q.run('DELETE FROM guide_items WHERE id=?', [+req.params.id]);
  res.json({ ok: true });
});

// ---------------- Khởi chạy ----------------
// Trên Vercel (serverless) chỉ export app; ở local thì tự mở cổng.
if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log(`\n  Web quản lý giao việc: http://localhost:${PORT}\n`));
}
export default app;

// Lớp dữ liệu dùng PostgreSQL (chạy được trên Vercel + Vercel Postgres).
// - Có POSTGRES_URL  -> nối Postgres thật.
// - Không có         -> dùng pg-mem (Postgres giả lập trong RAM) cho local/dev.
import pg from 'pg';
import crypto from 'node:crypto';

const CONN = process.env.POSTGRES_URL || process.env.DATABASE_URL || process.env.POSTGRES_PRISMA_URL;

let pool;
if (CONN) {
  pool = new pg.Pool({ connectionString: CONN, ssl: { rejectUnauthorized: false }, max: 3 });
} else {
  const { newDb } = await import('pg-mem');
  const adapter = newDb().adapters.createPg();
  pool = new adapter.Pool();
  console.log('>> Chưa có POSTGRES_URL — dùng CSDL tạm trong RAM (pg-mem). Dữ liệu sẽ mất khi tắt server.');
}
export { pool };
export const closeDb = () => pool.end();

// Đổi placeholder kiểu ? (SQLite) sang $1,$2,... (Postgres)
const conv = text => { let i = 0; return text.replace(/\?/g, () => '$' + (++i)); };
export const q = {
  run: (sql, params = []) => pool.query(conv(sql), params),
  get: async (sql, params = []) => (await pool.query(conv(sql), params)).rows[0],
  all: async (sql, params = []) => (await pool.query(conv(sql), params)).rows,
};

// ---- Băm mật khẩu bằng scrypt ----
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
export function verifyPassword(pw, stored) {
  const [salt, hash] = (stored || '').split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 64).toString('hex');
  const a = Buffer.from(hash, 'hex'), b = Buffer.from(test, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const nowISO = () => new Date().toISOString();

// ---------------- Khởi tạo bảng ----------------
await q.run(`CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'employee',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
)`);

await q.run(`CREATE TABLE IF NOT EXISTS tasks (
  id SERIAL PRIMARY KEY,
  ma_clip TEXT, source_link TEXT, topic TEXT,
  assignee_id INTEGER,
  ngay_giao TEXT, deadline TEXT,
  ph_xoachu TEXT NOT NULL DEFAULT 'Chưa',
  ph_loivoice TEXT NOT NULL DEFAULT 'Chưa',
  ph_dung TEXT NOT NULL DEFAULT 'Chưa',
  ph_dang TEXT NOT NULL DEFAULT 'Chưa',
  ngay_dang TEXT,
  view_72h INTEGER NOT NULL DEFAULT 0,
  dat_qc TEXT NOT NULL DEFAULT '',
  qc_checklist TEXT NOT NULL DEFAULT '[]',
  note TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`);
await q.run(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS deadline TEXT`);

await q.run(`CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL
)`);

await q.run(`CREATE TABLE IF NOT EXISTS comments (
  id SERIAL PRIMARY KEY,
  task_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
)`);

await q.run(`CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
)`);

await q.run(`CREATE TABLE IF NOT EXISTS channels (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  platform TEXT, username TEXT, password TEXT, url TEXT, note TEXT,
  created_at TEXT NOT NULL
)`);

await q.run(`CREATE TABLE IF NOT EXISTS guide_items (
  id SERIAL PRIMARY KEY,
  section TEXT NOT NULL,
  pos INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL
)`);

// ---------------- Dữ liệu mặc định ----------------
const seedSetting = (k, v) => q.run('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT (key) DO NOTHING', [k, String(v)]);
await seedSetting('don_gia_qc', 15000);
await seedSetting('thuong_100k', 20000);
await seedSetting('thuong_500k', 50000);
await seedSetting('dinh_muc_ngay', 6);

// Hướng dẫn mặc định (chỉ khi bảng trống)
const guideCount = (await q.get('SELECT COUNT(*)::int AS c FROM guide_items')).c;
if (guideCount === 0) {
  const insGuide = (section, pos, data) => q.run('INSERT INTO guide_items (section,pos,data) VALUES (?,?,?)', [section, pos, JSON.stringify(data)]);
  const seedGuide = (section, items) => Promise.all(items.map((d, i) => insGuide(section, i, d)));
  await seedGuide('jd', [
    { title: '🎯 Mục tiêu', body: 'Sản xuất đều đặn video thú cưng Việt hoá chất lượng, đăng đúng lịch, tối ưu để lên xu hướng.' },
    { title: '📋 Đầu việc chính', body: 'Săn clip nguồn → tải → xoá chữ Trung → dịch & viết lại lời → lồng tiếng AI → dựng CapCut → QC → đăng → ghi số liệu.' },
    { title: '🛠 Công cụ', body: 'Tool xoá chữ + tải video (MO_TOOL.bat), CapCut, Claude/ChatGPT (viết lời), Vbee/CapCut TTS (lồng tiếng).' },
    { title: '✅ Yêu cầu kỹ năng', body: 'Dựng CapCut cơ bản, viết lời tiếng Việt duyên, cẩn thận chính tả, có gu chọn clip đáng yêu/hài.' },
    { title: '📊 Định mức', body: '≥ 6 video hoàn chỉnh / người / ngày (~130 video/tháng với 22 ngày công). Làm theo LÔ để đạt sản lượng.' },
    { title: '📝 Báo cáo', body: 'Cập nhật bảng giao việc mỗi ngày; cuối tuần chốt số ở mục Năng suất & Lương.' },
  ]);
  await seedGuide('sop', [
    { step: 'B1', name: 'Săn & chọn clip', todo: 'Tìm clip thú cưng hợp gu VN, đạt tiêu chí (không lộ nhãn TQ/người TQ).', tool: 'Douyin/TikTok', time: "5'" },
    { step: 'B2', name: 'Tải clip', todo: 'Dán link vào tool → tải về.', tool: 'Tool (MO_TOOL.bat)', time: "2'" },
    { step: 'B3', name: 'Xoá chữ + watermark', todo: 'Khoanh vùng chữ Trung & logo → xoá.', tool: 'Tool xoá chữ', time: "5'" },
    { step: 'B4', name: 'Dịch & viết lại lời', todo: 'Viết kịch bản Việt mới + hook 3s; xuất phụ đề .srt.', tool: 'Claude/ChatGPT', time: "10'" },
    { step: 'B5', name: 'Lồng tiếng AI', todo: 'Dán lời vào TTS, giọng cố định của kênh.', tool: 'Vbee / CapCut TTS', time: "5'" },
    { step: 'B6', name: 'Dựng video', todo: 'Ghép voice + caption karaoke + nhạc trend + logo; chỉnh nhịp.', tool: 'CapCut', time: "15'" },
    { step: 'B7', name: 'QC & đăng', todo: 'Soát theo checklist; đăng đúng khung giờ + caption.', tool: 'Checklist, TikTok', time: "8'" },
    { step: 'B8', name: 'Ghi số liệu', todo: 'Sau 48–72h ghi view/like vào hệ thống.', tool: 'Bảng giao việc', time: "2'" },
  ]);
  await seedGuide('qc', [
    { code: 'QC1', desc: 'Xoá SẠCH chữ Trung & watermark gốc (không sót, không lem rõ).' },
    { code: 'QC2', desc: 'Lời Việt tự nhiên, có hook 3 giây, không dịch máy thô, đúng giọng nhân vật.' },
    { code: 'QC3', desc: 'Tiếng & hình khớp; không lỗi chính tả trên caption.' },
    { code: 'QC4', desc: 'Có nhạc nền trend VN + tên/logo kênh; "đủ khác" bản gốc.' },
    { code: 'QC5', desc: 'Đúng khung giờ đăng + caption 1 câu + 3–5 hashtag.' },
  ]);
}

// Tài khoản admin mặc định
const adminCount = (await q.get("SELECT COUNT(*)::int AS c FROM users WHERE role='admin'")).c;
if (adminCount === 0) {
  await q.run('INSERT INTO users (username,password,full_name,role,created_at) VALUES (?,?,?,?,?) ON CONFLICT (username) DO NOTHING',
    ['admin', hashPassword('admin123'), 'Quản trị viên', 'admin', nowISO()]);
  console.log('>> Đã tạo tài khoản admin mặc định: admin / admin123');
}

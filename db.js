// Lớp dữ liệu: dùng SQLite tích hợp sẵn trong Node 24 (không cần thư viện native).
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Khi deploy có gắn ổ đĩa bền, đặt biến môi trường DATA_DIR trỏ tới ổ đó để giữ dữ liệu.
const DATA_DIR = process.env.DATA_DIR || __dirname;
export const db = new DatabaseSync(path.join(DATA_DIR, 'data.db'));

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    username   TEXT UNIQUE NOT NULL,
    password   TEXT NOT NULL,
    full_name  TEXT NOT NULL,
    role       TEXT NOT NULL DEFAULT 'employee',   -- 'admin' | 'employee'
    active     INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  -- BẢNG GIAO VIỆC & THEO DÕI TIẾN ĐỘ (sheet 02)
  CREATE TABLE IF NOT EXISTS tasks (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    ma_clip      TEXT,                              -- Mã clip (VD: MEO-001)
    source_link  TEXT,                              -- Link nguồn
    topic        TEXT,                              -- Chủ đề
    assignee_id  INTEGER REFERENCES users(id),      -- Người làm
    ngay_giao    TEXT,                              -- Ngày giao (YYYY-MM-DD)
    deadline     TEXT,                              -- Hạn chót (YYYY-MM-DDTHH:mm)
    ph_xoachu    TEXT NOT NULL DEFAULT 'Chưa',      -- Xoá chữ:  Chưa | Đang | Xong
    ph_loivoice  TEXT NOT NULL DEFAULT 'Chưa',      -- Lời+Voice
    ph_dung      TEXT NOT NULL DEFAULT 'Chưa',      -- Dựng
    ph_dang      TEXT NOT NULL DEFAULT 'Chưa',      -- Đăng
    ngay_dang    TEXT,                              -- Ngày đăng
    view_72h     INTEGER NOT NULL DEFAULT 0,        -- View 72h
    dat_qc       TEXT NOT NULL DEFAULT '',          -- '' | Đạt | Lỗi
    qc_checklist TEXT NOT NULL DEFAULT '[]',        -- JSON 12 mục QC
    note         TEXT,                              -- Ghi chú
    created_by   INTEGER REFERENCES users(id),
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS comments (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id   INTEGER NOT NULL REFERENCES tasks(id),
    user_id   INTEGER NOT NULL REFERENCES users(id),
    body      TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  -- Cấu hình đơn giá lương (sheet 04)
  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT
  );

  -- Kho tài khoản / mật khẩu các kênh đăng video
  CREATE TABLE IF NOT EXISTS channels (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,   -- Tên kênh
    platform   TEXT,            -- Nền tảng (TikTok/Douyin/YouTube...)
    username   TEXT,            -- Tài khoản đăng nhập kênh
    password   TEXT,            -- Mật khẩu kênh (lưu để tra cứu)
    url        TEXT,            -- Link kênh
    note       TEXT,
    created_at TEXT NOT NULL
  );

  -- Nội dung trang Hướng dẫn (admin sửa/xoá/thêm được)
  CREATE TABLE IF NOT EXISTS guide_items (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    section TEXT NOT NULL,   -- 'jd' | 'sop' | 'qc'
    pos     INTEGER NOT NULL DEFAULT 0,
    data    TEXT NOT NULL    -- JSON nội dung từng mục
  );
`);

// ---- Migration: thêm cột mới cho CSDL cũ mà không mất dữ liệu ----
const taskCols = db.prepare('PRAGMA table_info(tasks)').all().map(c => c.name);
if (!taskCols.includes('deadline')) db.exec('ALTER TABLE tasks ADD COLUMN deadline TEXT'); // hạn chót (datetime)

// ---- Băm mật khẩu bằng scrypt (crypto sẵn có, không cần bcrypt) ----
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(pw, stored) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 64).toString('hex');
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(test, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const nowISO = () => new Date().toISOString();

// ---- Giá trị mặc định cho đơn giá lương ----
const seedSetting = (k, v) => {
  if (!db.prepare('SELECT 1 FROM settings WHERE key=?').get(k))
    db.prepare('INSERT INTO settings (key, value) VALUES (?,?)').run(k, String(v));
};
seedSetting('don_gia_qc', 15000);    // tiền / video đạt QC (đồng)
seedSetting('thuong_100k', 20000);   // thưởng thêm / video đạt > 100K view
seedSetting('thuong_500k', 50000);   // thưởng thêm / video đạt > 500K view
seedSetting('dinh_muc_ngay', 6);     // định mức video / người / ngày

// ---- Nội dung Hướng dẫn mặc định (chỉ seed khi bảng trống) ----
if (db.prepare('SELECT COUNT(*) c FROM guide_items').get().c === 0) {
  const insGuide = db.prepare('INSERT INTO guide_items (section, pos, data) VALUES (?,?,?)');
  const seedGuide = (section, items) => items.forEach((d, i) => insGuide.run(section, i, JSON.stringify(d)));

  seedGuide('jd', [
    { title: '🎯 Mục tiêu', body: 'Sản xuất đều đặn video thú cưng Việt hoá chất lượng, đăng đúng lịch, tối ưu để lên xu hướng.' },
    { title: '📋 Đầu việc chính', body: 'Săn clip nguồn → tải → xoá chữ Trung → dịch & viết lại lời → lồng tiếng AI → dựng CapCut → QC → đăng → ghi số liệu.' },
    { title: '🛠 Công cụ', body: 'Tool xoá chữ + tải video (MO_TOOL.bat), CapCut, Claude/ChatGPT (viết lời), Vbee/CapCut TTS (lồng tiếng).' },
    { title: '✅ Yêu cầu kỹ năng', body: 'Dựng CapCut cơ bản, viết lời tiếng Việt duyên, cẩn thận chính tả, có gu chọn clip đáng yêu/hài.' },
    { title: '📊 Định mức', body: '≥ 6 video hoàn chỉnh / người / ngày (~130 video/tháng với 22 ngày công). Làm theo LÔ để đạt sản lượng.' },
    { title: '📝 Báo cáo', body: 'Cập nhật bảng giao việc mỗi ngày; cuối tuần chốt số ở mục Năng suất & Lương.' },
  ]);
  seedGuide('sop', [
    { step: 'B1', name: 'Săn & chọn clip', todo: 'Tìm clip thú cưng hợp gu VN, đạt tiêu chí (không lộ nhãn TQ/người TQ).', tool: 'Douyin/TikTok', time: "5'" },
    { step: 'B2', name: 'Tải clip', todo: 'Dán link vào tool → tải về.', tool: 'Tool (MO_TOOL.bat)', time: "2'" },
    { step: 'B3', name: 'Xoá chữ + watermark', todo: 'Khoanh vùng chữ Trung & logo → xoá.', tool: 'Tool xoá chữ', time: "5'" },
    { step: 'B4', name: 'Dịch & viết lại lời', todo: 'Viết kịch bản Việt mới + hook 3s; xuất phụ đề .srt.', tool: 'Claude/ChatGPT', time: "10'" },
    { step: 'B5', name: 'Lồng tiếng AI', todo: 'Dán lời vào TTS, giọng cố định của kênh.', tool: 'Vbee / CapCut TTS', time: "5'" },
    { step: 'B6', name: 'Dựng video', todo: 'Ghép voice + caption karaoke + nhạc trend + logo; chỉnh nhịp.', tool: 'CapCut', time: "15'" },
    { step: 'B7', name: 'QC & đăng', todo: 'Soát theo checklist; đăng đúng khung giờ + caption.', tool: 'Checklist, TikTok', time: "8'" },
    { step: 'B8', name: 'Ghi số liệu', todo: 'Sau 48–72h ghi view/like vào hệ thống.', tool: 'Bảng giao việc', time: "2'" },
  ]);
  seedGuide('qc', [
    { code: 'QC1', desc: 'Xoá SẠCH chữ Trung & watermark gốc (không sót, không lem rõ).' },
    { code: 'QC2', desc: 'Lời Việt tự nhiên, có hook 3 giây, không dịch máy thô, đúng giọng nhân vật.' },
    { code: 'QC3', desc: 'Tiếng & hình khớp; không lỗi chính tả trên caption.' },
    { code: 'QC4', desc: 'Có nhạc nền trend VN + tên/logo kênh; "đủ khác" bản gốc.' },
    { code: 'QC5', desc: 'Đúng khung giờ đăng + caption 1 câu + 3–5 hashtag.' },
  ]);
}

// ---- Tạo tài khoản admin mặc định nếu chưa có ----
const adminCount = db.prepare("SELECT COUNT(*) c FROM users WHERE role='admin'").get().c;
if (adminCount === 0) {
  db.prepare(
    'INSERT INTO users (username, password, full_name, role, created_at) VALUES (?,?,?,?,?)'
  ).run('admin', hashPassword('admin123'), 'Quản trị viên', 'admin', nowISO());
  console.log('>> Đã tạo tài khoản admin mặc định: admin / admin123 (hãy đổi mật khẩu sau khi đăng nhập)');
}

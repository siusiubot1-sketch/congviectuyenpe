// Nạp DỮ LIỆU DEMO (Postgres). Chạy lại nhiều lần được — tự xoá demo cũ, giữ admin.
//   - Local (pg-mem): chỉ để thử, dữ liệu mất khi thoát.
//   - Seed lên Postgres thật: đặt biến môi trường POSTGRES_URL rồi chạy `node seed-demo.js`.
import { q, closeDb, hashPassword, nowISO } from './db.js';

const now = nowISO();

await q.run('DELETE FROM comments');
await q.run('DELETE FROM tasks');
await q.run('DELETE FROM channels');
await q.run("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='employee')");
await q.run("DELETE FROM users WHERE role='employee'");

// Nhân viên
for (let i = 1; i <= 4; i++)
  await q.run('INSERT INTO users (username,password,full_name,role,created_at) VALUES (?,?,?,?,?)',
    ['nv' + i, hashPassword('123456'), 'NV' + i, 'employee', now]);
const id = async name => (await q.get('SELECT id FROM users WHERE full_name=?', [name])).id;
const A = await id('NV1'), B = await id('NV2'), C = await id('NV3'), D = await id('NV4');
const admin = (await q.get("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1")).id;

const X = 'Xong', Dg = 'Đang', Ch = 'Chưa';
const full = JSON.stringify(Array(12).fill(true));
const none = JSON.stringify([]);
const part = JSON.stringify([true, true, true, true, false, false, false, false, false, false, false, false]);

const tasks = [
  { ma: 'MEO-001', topic: 'Mèo đòi ăn sáng', as: A, giao: '2026-06-01', dl: '2026-06-02T11:00', p: [X, X, X, X], dang: '2026-06-02', view: 250000, qc: 'Đạt', chk: full, note: 'Clip hot, làm trước', src: 'https://v.douyin.com/HPmv9e8tEOM/' },
  { ma: 'HAM-001', topic: 'Hamster nhồi má', as: A, giao: '2026-05-30', dl: '2026-06-01T09:00', p: [X, X, X, X], dang: '2026-06-01', view: 620000, qc: 'Đạt', chk: full, note: 'Viral > 500K', src: 'https://v.douyin.com/abc123/' },
  { ma: 'MEO-004', topic: 'Mèo tập yoga', as: B, giao: '2026-05-28', dl: '2026-05-29T20:00', p: [X, X, X, X], dang: '2026-05-29', view: 130000, qc: 'Đạt', chk: full, note: '', src: 'https://www.tiktok.com/@x/video/1' },
  { ma: 'CHO-003', topic: 'Cún bơi lội', as: C, giao: '2026-05-29', dl: '2026-05-30T18:00', p: [X, X, X, X], dang: '2026-05-30', view: 90000, qc: 'Đạt', chk: full, note: 'View thấp, đổi giờ đăng', src: 'https://v.douyin.com/def456/' },
  { ma: 'HAM-002', topic: 'Hamster chạy bánh xe', as: D, giao: '2026-06-03', dl: '2026-06-04T21:00', p: [X, X, X, X], dang: '2026-06-04', view: 410000, qc: 'Đạt', chk: full, note: '', src: 'https://www.tiktok.com/@y/video/2' },
  { ma: 'CHO-004', topic: 'Cún ngủ ngáy', as: A, giao: '2026-06-05', dl: '2026-06-06T12:00', p: [X, X, X, X], dang: '2026-06-06', view: 75000, qc: 'Lỗi', chk: full, note: 'Lệch tiếng, cần làm lại', src: 'https://v.douyin.com/ghi789/' },
  { ma: 'MEO-002', topic: 'Boss giận dỗi', as: A, giao: '2026-06-04', dl: '2026-06-05T17:00', p: [X, Dg, Ch, Ch], dang: '', view: 0, qc: '', chk: part, note: 'Hook 3s phải mạnh', src: 'https://v.douyin.com/jkl000/' },
  { ma: 'CHO-001', topic: 'Cún chờ cơm', as: B, giao: '2026-06-05', dl: '2026-06-07T12:00', p: [Dg, Ch, Ch, Ch], dang: '', view: 0, qc: '', chk: none, note: '', src: 'https://v.douyin.com/mno111/' },
  { ma: 'CHO-002', topic: 'Cún đi học về', as: B, giao: '2026-06-06', dl: '2026-06-08T15:30', p: [Ch, Ch, Ch, Ch], dang: '', view: 0, qc: '', chk: none, note: 'Nhạc nền vui', src: 'https://www.tiktok.com/@z/video/3' },
  { ma: 'MEO-005', topic: 'Mèo và laptop', as: D, giao: '2026-06-02', dl: '2026-06-09T21:00', p: [X, X, Dg, Ch], dang: '', view: 0, qc: '', chk: part, note: 'Giọng kênh số 2', src: 'https://v.douyin.com/pqr222/' },
  { ma: 'MEO-003', topic: 'Mèo sợ dưa chuột', as: C, giao: '2026-06-06', dl: '2026-06-10T09:00', p: [Ch, Ch, Ch, Ch], dang: '', view: 0, qc: '', chk: none, note: '', src: 'https://v.douyin.com/stu333/' },
  { ma: 'MEO-006', topic: 'Mèo nhìn trộm', as: C, giao: '2026-06-06', dl: '2026-06-12T10:00', p: [Ch, Ch, Ch, Ch], dang: '', view: 0, qc: '', chk: none, note: '', src: '' },
  { ma: 'VID-NEW', topic: 'Clip chờ phân công', as: null, giao: '2026-06-06', dl: '2026-06-11T10:00', p: [Ch, Ch, Ch, Ch], dang: '', view: 0, qc: '', chk: none, note: 'Chờ chọn người làm', src: 'https://v.douyin.com/vwx444/' },
];
for (const t of tasks)
  await q.run(`INSERT INTO tasks (ma_clip, source_link, topic, assignee_id, ngay_giao, deadline,
      ph_xoachu, ph_loivoice, ph_dung, ph_dang, ngay_dang, view_72h, dat_qc, qc_checklist, note, created_by, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [t.ma, t.src || null, t.topic, t.as, t.giao, t.dl || null, t.p[0], t.p[1], t.p[2], t.p[3],
      t.dang || null, t.view, t.qc, t.chk, t.note || null, admin, now, now]);

// Bình luận mẫu
const m2 = (await q.get("SELECT id FROM tasks WHERE ma_clip='MEO-002'")).id;
await q.run('INSERT INTO comments (task_id,user_id,body,created_at) VALUES (?,?,?,?)', [m2, admin, 'Em ưu tiên clip này nhé, sắp quá hạn rồi.', now]);
await q.run('INSERT INTO comments (task_id,user_id,body,created_at) VALUES (?,?,?,?)', [m2, A, 'Vâng em đang lồng tiếng, chiều xong ạ.', now]);

// Kênh
await q.run('INSERT INTO channels (name,platform,username,password,url,note,created_at) VALUES (?,?,?,?,?,?,?)', ['Thú Cưng Vui Nhộn', 'TikTok', 'thucungvui@gmail.com', 'Cute@2026', 'https://tiktok.com/@thucungvui', '2FA ở app Authenticator', now]);
await q.run('INSERT INTO channels (name,platform,username,password,url,note,created_at) VALUES (?,?,?,?,?,?,?)', ['Pet Đáng Yêu', 'Douyin', 'petdouyin01', 'Dou#2026x', 'https://douyin.com/petdy', 'Đăng khung 12h & 21h', now]);
await q.run('INSERT INTO channels (name,platform,username,password,url,note,created_at) VALUES (?,?,?,?,?,?,?)', ['Hài Thú Cưng', 'YouTube', 'haipet@gmail.com', 'Yt!pet2026', 'https://youtube.com/@haipet', 'Dùng cho Shorts', now]);

const c = async (sql, ...a) => (await q.get(sql, a)).c;
console.log('✅ Đã nạp dữ liệu demo:');
console.log('   - Nhân viên :', await c("SELECT COUNT(*)::int AS c FROM users WHERE role='employee'"), '(nv1..nv4 / 123456)');
console.log('   - Công việc :', await c('SELECT COUNT(*)::int AS c FROM tasks'), '| đã đăng:', await c("SELECT COUNT(*)::int AS c FROM tasks WHERE ph_dang='Xong'"), '| đạt QC:', await c("SELECT COUNT(*)::int AS c FROM tasks WHERE dat_qc='Đạt'"));
console.log('   - Kênh      :', await c('SELECT COUNT(*)::int AS c FROM channels'));
console.log('\nAdmin: admin / admin123  | Nhân viên: nv1 / 123456');
await closeDb();

// Nạp DỮ LIỆU DEMO để test nhanh toàn bộ tính năng.
// Chạy:  node seed-demo.js   (chạy lại nhiều lần được — tự xoá demo cũ, giữ tài khoản admin)
//
// Mốc thời gian lấy quanh "hôm nay" = 2026-06-06 để có việc quá hạn / sắp đến hạn / đã đăng.
import { db, hashPassword, nowISO } from './db.js';

const now = nowISO();

// 1) Xoá dữ liệu cũ (giữ admin)
db.exec(`DELETE FROM comments;`);
db.exec(`DELETE FROM tasks;`);
db.exec(`DELETE FROM channels;`);
db.prepare(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='employee')`).run();
db.prepare(`DELETE FROM users WHERE role='employee'`).run();

// 2) Nhân viên (đăng nhập: nv1..nv4 / mật khẩu 123456)
const insUser = db.prepare('INSERT INTO users (username,password,full_name,role,created_at) VALUES (?,?,?,?,?)');
const emps = ['NV1', 'NV2', 'NV3', 'NV4'];
emps.forEach((name, i) => insUser.run('nv' + (i + 1), hashPassword('123456'), name, 'employee', now));
const id = name => db.prepare('SELECT id FROM users WHERE full_name=?').get(name).id;
const A = id('NV1'), B = id('NV2'), C = id('NV3'), D = id('NV4');
const admin = db.prepare("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1").get().id;

// 3) Công việc
const insTask = db.prepare(`INSERT INTO tasks
  (ma_clip, source_link, topic, assignee_id, ngay_giao, deadline,
   ph_xoachu, ph_loivoice, ph_dung, ph_dang, ngay_dang, view_72h, dat_qc, qc_checklist, note,
   created_by, created_at, updated_at)
  VALUES (@ma,@src,@topic,@as,@giao,@dl,@p1,@p2,@p3,@p4,@dang,@view,@qc,@chk,@note,@by,@ts,@ts)`);

const X = 'Xong', Dg = 'Đang', Ch = 'Chưa';
const full = JSON.stringify(Array(12).fill(true));
const none = JSON.stringify([]);
const part = JSON.stringify([true, true, true, true, false, false, false, false, false, false, false, false]);

const tasks = [
  // Đã đăng + Đạt QC (cho bảng lương & dashboard)
  { ma: 'MEO-001', topic: 'Mèo đòi ăn sáng', as: A, giao: '2026-06-01', dl: '2026-06-02T11:00', p: [X, X, X, X], dang: '2026-06-02', view: 250000, qc: 'Đạt', chk: full, note: 'Clip hot, làm trước', src: 'https://v.douyin.com/HPmv9e8tEOM/' },
  { ma: 'HAM-001', topic: 'Hamster nhồi má', as: A, giao: '2026-05-30', dl: '2026-06-01T09:00', p: [X, X, X, X], dang: '2026-06-01', view: 620000, qc: 'Đạt', chk: full, note: 'Viral > 500K 🎉', src: 'https://v.douyin.com/abc123/' },
  { ma: 'MEO-004', topic: 'Mèo tập yoga', as: B, giao: '2026-05-28', dl: '2026-05-29T20:00', p: [X, X, X, X], dang: '2026-05-29', view: 130000, qc: 'Đạt', chk: full, note: '', src: 'https://www.tiktok.com/@x/video/1' },
  { ma: 'CHO-003', topic: 'Cún bơi lội', as: C, giao: '2026-05-29', dl: '2026-05-30T18:00', p: [X, X, X, X], dang: '2026-05-30', view: 90000, qc: 'Đạt', chk: full, note: 'View thấp, đổi giờ đăng', src: 'https://v.douyin.com/def456/' },
  { ma: 'HAM-002', topic: 'Hamster chạy bánh xe', as: D, giao: '2026-06-03', dl: '2026-06-04T21:00', p: [X, X, X, X], dang: '2026-06-04', view: 410000, qc: 'Đạt', chk: full, note: '', src: 'https://www.tiktok.com/@y/video/2' },

  // Đã đăng nhưng QC Lỗi
  { ma: 'CHO-004', topic: 'Cún ngủ ngáy', as: A, giao: '2026-06-05', dl: '2026-06-06T12:00', p: [X, X, X, X], dang: '2026-06-06', view: 75000, qc: 'Lỗi', chk: full, note: 'Lệch tiếng, cần làm lại', src: 'https://v.douyin.com/ghi789/' },

  // QUÁ HẠN (deadline đã qua, chưa đăng)
  { ma: 'MEO-002', topic: 'Boss giận dỗi', as: A, giao: '2026-06-04', dl: '2026-06-05T17:00', p: [X, Dg, Ch, Ch], dang: '', view: 0, qc: '', chk: part, note: 'Hook 3s phải mạnh', src: 'https://v.douyin.com/jkl000/' },

  // SẮP ĐẾN HẠN (trong 3 ngày tới)
  { ma: 'CHO-001', topic: 'Cún chờ cơm', as: B, giao: '2026-06-05', dl: '2026-06-07T12:00', p: [Dg, Ch, Ch, Ch], dang: '', view: 0, qc: '', chk: none, note: '', src: 'https://v.douyin.com/mno111/' },
  { ma: 'CHO-002', topic: 'Cún đi học về', as: B, giao: '2026-06-06', dl: '2026-06-08T15:30', p: [Ch, Ch, Ch, Ch], dang: '', view: 0, qc: '', chk: none, note: 'Nhạc nền vui', src: 'https://www.tiktok.com/@z/video/3' },

  // Đang làm, hạn xa
  { ma: 'MEO-005', topic: 'Mèo và laptop', as: D, giao: '2026-06-02', dl: '2026-06-09T21:00', p: [X, X, Dg, Ch], dang: '', view: 0, qc: '', chk: part, note: 'Giọng kênh số 2', src: 'https://v.douyin.com/pqr222/' },

  // Mới giao, chưa bắt đầu
  { ma: 'MEO-003', topic: 'Mèo sợ dưa chuột', as: C, giao: '2026-06-06', dl: '2026-06-10T09:00', p: [Ch, Ch, Ch, Ch], dang: '', view: 0, qc: '', chk: none, note: '', src: 'https://v.douyin.com/stu333/' },
  { ma: 'MEO-006', topic: 'Mèo nhìn trộm', as: C, giao: '2026-06-06', dl: '2026-06-12T10:00', p: [Ch, Ch, Ch, Ch], dang: '', view: 0, qc: '', chk: none, note: '', src: '' },

  // Chưa phân công
  { ma: 'VID-NEW', topic: 'Clip chờ phân công', as: null, giao: '2026-06-06', dl: '2026-06-11T10:00', p: [Ch, Ch, Ch, Ch], dang: '', view: 0, qc: '', chk: none, note: 'Chờ chọn người làm', src: 'https://v.douyin.com/vwx444/' },
];

for (const t of tasks) {
  insTask.run({
    ma: t.ma, src: t.src || null, topic: t.topic, as: t.as, giao: t.giao, dl: t.dl || null,
    p1: t.p[0], p2: t.p[1], p3: t.p[2], p4: t.p[3],
    dang: t.dang || null, view: t.view, qc: t.qc, chk: t.chk, note: t.note || null,
    by: admin, ts: now,
  });
}

// 4) Vài bình luận mẫu
const firstTask = db.prepare("SELECT id FROM tasks WHERE ma_clip='MEO-002'").get().id;
const insCmt = db.prepare('INSERT INTO comments (task_id,user_id,body,created_at) VALUES (?,?,?,?)');
insCmt.run(firstTask, admin, 'Em ưu tiên clip này nhé, sắp quá hạn rồi.', now);
insCmt.run(firstTask, A, 'Vâng em đang lồng tiếng, chiều xong ạ.', now);

// 5) Kênh đăng (tài khoản/mật khẩu — chỉ admin xem được mật khẩu)
const insCh = db.prepare('INSERT INTO channels (name,platform,username,password,url,note,created_at) VALUES (?,?,?,?,?,?,?)');
insCh.run('Thú Cưng Vui Nhộn', 'TikTok', 'thucungvui@gmail.com', 'Cute@2026', 'https://tiktok.com/@thucungvui', '2FA ở app Authenticator', now);
insCh.run('Pet Đáng Yêu', 'Douyin', 'petdouyin01', 'Dou#2026x', 'https://douyin.com/petdy', 'Đăng khung 12h & 21h', now);
insCh.run('Hài Thú Cưng', 'YouTube', 'haipet@gmail.com', 'Yt!pet2026', 'https://youtube.com/@haipet', 'Dùng cho Shorts', now);

// Ép ghi dữ liệu từ WAL xuống file chính rồi đóng kết nối (tránh mất dữ liệu khi thoát).
db.exec('PRAGMA wal_checkpoint(TRUNCATE);');

// Tổng kết
const c = (sql, ...a) => db.prepare(sql).get(...a).c;
console.log('✅ Đã nạp dữ liệu demo:');
console.log('   - Nhân viên :', c("SELECT COUNT(*) c FROM users WHERE role='employee'"), '(đăng nhập nv1..nv4 / 123456)');
console.log('   - Công việc :', c('SELECT COUNT(*) c FROM tasks'),
  '| đã đăng:', c("SELECT COUNT(*) c FROM tasks WHERE ph_dang='Xong'"),
  '| đạt QC:', c("SELECT COUNT(*) c FROM tasks WHERE dat_qc='Đạt'"));
console.log('   - Kênh      :', c('SELECT COUNT(*) c FROM channels'));
console.log('   - Bình luận :', c('SELECT COUNT(*) c FROM comments'));
console.log('\nĐăng nhập admin: admin / admin123  (cổng /admin)');
console.log('Đăng nhập nhân viên: nv1 / 123456   (cổng /nhanvien)');
db.close();

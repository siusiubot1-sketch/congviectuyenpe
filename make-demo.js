// Sinh file Excel mẫu để thử chức năng "Nhập Excel".
// Chạy:  node make-demo.js
import * as XLSX from 'xlsx';

const header = ['STT', 'Ngày giao', 'Hạn chót', 'Mã clip', 'Link nguồn', 'Chủ đề', 'Người làm',
  'Xoá chữ', 'Lời+Voice', 'Dựng', 'Đăng', 'Ngày đăng', 'View 72h', 'Đạt QC?', 'Ghi chú'];

// Cột "Người làm" sẽ tự khớp theo ĐÚNG họ tên nhân viên đã tạo trong web.
// "Hạn chót" dạng ngày+giờ: YYYY-MM-DDTHH:mm — sẽ hiện trên tab Lịch.
const rows = [
  [1, '2026-06-08', '2026-06-08T11:00', 'MEO-001', 'https://douyin.com/v/meo1', 'Mèo đòi ăn sáng', 'NV1', 'Xong', 'Xong', 'Xong', 'Xong', '2026-06-08', 250000, 'Đạt', 'Clip hot, làm trước'],
  [2, '2026-06-08', '2026-06-08T17:00', 'MEO-002', 'https://douyin.com/v/meo2', 'Boss giận dỗi',   'NV1', 'Xong', 'Đang', 'Chưa', 'Chưa', '',           0,      '',    'Hook 3s phải mạnh'],
  [3, '2026-06-09', '2026-06-09T12:00', 'CHO-001', 'https://douyin.com/v/cho1', 'Cún chờ cơm',     'NV2', 'Đang', 'Chưa', 'Chưa', 'Chưa', '',           0,      '',    ''],
  [4, '2026-06-10', '2026-06-10T15:30', 'CHO-002', 'https://tiktok.com/v/cho2', 'Cún đi học về',   'NV2', 'Chưa', 'Chưa', 'Chưa', 'Chưa', '',           0,      '',    'Nhạc nền vui'],
  [5, '2026-06-11', '2026-06-11T09:00', 'MEO-003', 'https://douyin.com/v/meo3', 'Mèo sợ dưa chuột','',     'Chưa', 'Chưa', 'Chưa', 'Chưa', '',           0,      '',    'Chưa phân công'],
  [6, '2026-06-12', '2026-06-12T21:00', 'HAM-001', 'https://douyin.com/v/ham1', 'Hamster nhồi má', 'NV1', 'Xong', 'Xong', 'Xong', 'Xong', '2026-06-12', 620000, 'Đạt', 'Viral > 500K'],
];

const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
ws['!cols'] = [5, 12, 16, 12, 28, 22, 10, 9, 11, 8, 8, 12, 11, 9, 22].map(wch => ({ wch }));
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, 'Giao việc');
XLSX.writeFile(wb, 'mau-giao-viec-demo.xlsx');
console.log('Đã tạo file: mau-giao-viec-demo.xlsx (' + rows.length + ' dòng mẫu)');

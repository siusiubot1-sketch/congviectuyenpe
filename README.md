# Web Quản Lý Giao Việc — Nhân Viên Re-Voice Video

Website có trang quản trị để **giao việc & theo dõi tiến độ** sản xuất video Việt hoá
(lấy clip Douyin/TikTok → xoá chữ → dịch & viết lời → lồng tiếng → dựng → đăng).
Bám đúng cấu trúc 5 bảng quản lý: Giao việc, SOP, Checklist QC, Năng suất & Lương.

## Chạy

```powershell
node --no-warnings server.js
```

> Nếu dùng `npm start` mà PowerShell báo *"running scripts is disabled"*, hãy chạy
> trực tiếp bằng dòng trên, hoặc bật 1 lần: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

## Đường dẫn (2 cổng riêng)

| Trang | URL |
|---|---|
| Chọn cổng | http://localhost:3000/ |
| **Cổng Quản trị** | http://localhost:3000/admin |
| **Cổng Nhân viên** | http://localhost:3000/nhanvien |

Đăng nhập sai vai trò ở một cổng sẽ bị chặn, kèm nút chuyển sang đúng cổng của mình.
(Phân quyền vẫn được kiểm tra ở máy chủ, nên 2 cổng dùng chung 1 hệ thống & dữ liệu.)

**Mở 2 tab cùng lúc:** phiên đăng nhập lưu theo **từng tab** (sessionStorage), nên có thể
mở tab `/admin` (đăng nhập quản trị) và tab `/nhanvien` (đăng nhập nhân viên) **song song**
trong cùng trình duyệt mà không xung đột. (Nếu *nhân bản* tab thì tab mới sẽ kế thừa phiên —
hãy mở tab mới và gõ URL để có phiên riêng.)

> Lưu ý: Chrome có thể hiện popup *"Kiểm tra mật khẩu đã lưu"* khi đăng nhập bằng `admin123`
> vì đây là mật khẩu phổ biến — đó là cảnh báo của trình duyệt, không phải lỗi web. Hãy đổi
> mật khẩu admin (nút **Đổi mật khẩu**) để hết cảnh báo.

Tài khoản quản trị mặc định: `admin` / `admin123` → **đổi mật khẩu ngay sau khi đăng nhập**.

## Nạp dữ liệu demo để test

```powershell
node seed-demo.js
```

Tạo sẵn 4 nhân viên (`nv1`..`nv4` / `123456`), 13 công việc đủ trạng thái (quá hạn, sắp đến hạn,
đã đăng, đạt/lỗi QC, chưa giao), 3 kênh và vài bình luận. Chạy lại được nhiều lần (tự xoá demo cũ,
giữ tài khoản admin). Dùng để xem ngay Bảng điều khiển, Lịch, Lương... có số liệu.

## Tính năng

### Quản trị viên
- **Bảng điều khiển** (trang chủ): thẻ tổng quan (tổng việc, đang làm, đã đăng, đạt QC,
  tổng view, số kênh), danh sách **việc quá hạn / sắp đến hạn**, tiến độ theo công đoạn,
  khối lượng theo nhân viên.
- **Quản lý kênh**: lưu tài khoản/mật khẩu/link từng kênh đăng video; nút Sửa/Xoá (admin).
  Mật khẩu hiển thị dạng •••• có nút 👁 hiện và ⧉ sao chép. **Chỉ admin thấy mật khẩu**
  (server không gửi mật khẩu cho nhân viên; cột mật khẩu cũng bị ẩn). Nhân viên vẫn thấy tài khoản/link để đăng bài.
- **Bảng giao việc & theo dõi**: mỗi dòng là 1 clip — Mã clip, Link nguồn, Chủ đề,
  Người làm, **Hạn chót (ngày + giờ)**, 4 công đoạn (Xoá chữ / Lời+Voice / Dựng / Đăng),
  Ngày đăng, View 72h, Đạt QC?. Bấm thẳng vào ô công đoạn để xoay **Chưa → Đang → Xong**.
- **Lịch công việc**: xem theo **Tuần / Tháng**, có nút lùi/tới/Hôm nay; sắp việc lên lịch
  theo Hạn chót (hoặc Ngày giao / Ngày đăng — chọn được). Màu chip theo trạng thái; bấm để mở chi tiết.
- **Nhân viên**: thêm/sửa/xoá, khoá tài khoản, đặt lại mật khẩu.
- **Năng suất & Lương**: tính theo số video đạt QC × đơn giá + thưởng view (>100K, >500K).
  Đơn giá chỉnh được; lọc theo tháng (tính theo ngày đăng); có dòng Tổng quỹ lương.
- **Xuất / Nhập Excel** (.xlsx): nút trên thanh tiêu đề.
  - *Xuất*: tải toàn bộ bảng giao việc (hoặc bảng lương) ra file Excel.
  - *Nhập*: tải lên file Excel để tạo hàng loạt công việc. Cột "Người làm" khớp theo
    **đúng họ tên** nhân viên đã có; tên không khớp sẽ để "chưa giao".
    Mẹo: bấm *Xuất Excel* trước để lấy đúng mẫu tiêu đề cột rồi điền thêm dòng.
- **Hướng dẫn** (admin **sửa/xoá/thêm** được): JD, quy trình SOP, tiêu chí chất lượng QC.
  Mỗi mục có nút Sửa / Xoá / ↑↓ sắp xếp; nhân viên chỉ xem. Nội dung lưu trong CSDL.
  Mỗi mục đính kèm được **nhiều hình minh hoạ** (ảnh tự thu nhỏ khi tải lên): admin thêm/xoá
  từng ảnh trong form Sửa; mục nào có ảnh sẽ hiện nút **🖼 Chi tiết (N)** — nhân viên bấm để mở
  ô xem gồm tất cả ảnh, bấm tiếp 1 ảnh để **phóng to** (lightbox).

### Nhân viên (người edit clip)
- Chỉ thấy việc được giao cho mình.
- Cập nhật 4 công đoạn, dán ngày đăng & view 72h, tự chấm **Đạt QC?**.
- **Checklist QC 12 mục** trước khi đăng trong từng video.
- Trao đổi với quản trị ngay trong công việc.

## Quy tắc tính lương (sửa ở mục Năng suất & Lương)

| Khoản | Mặc định | Cách tính |
|---|---|---|
| Lương sản lượng | 15.000đ / video đạt QC | (số video `Đạt QC`) × đơn giá |
| Thưởng > 100K view | 20.000đ | mỗi video có View 72h ≥ 100.000 |
| Thưởng > 500K view | 50.000đ | mỗi video có View 72h ≥ 500.000 |

> Lương được tính cho các video có **Ngày đăng** thuộc tháng đang chọn.

## Công nghệ

- Node.js (≥ 22) + Express
- SQLite tích hợp sẵn (`node:sqlite`) — không cần thư viện native, dữ liệu lưu ở `data.db`
- Giao diện thuần HTML/CSS/JS, không cần build

## Cấu trúc

- `server.js` — API, xác thực, tính lương
- `db.js` — khởi tạo CSDL, đơn giá mặc định, tạo admin
- `public/` — giao diện (index.html, styles.css, app.js)

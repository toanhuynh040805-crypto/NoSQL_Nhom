# Báo cáo doanh thu và hai bộ phận chế biến — cập nhật 02/12/2026

## 1. Vị trí trên website

- Quản trị viên/thu ngân: **Vận hành → Báo cáo** (`/operations?tab=reports`).
- Nhân viên **Bếp**: `/kitchen` — chỉ thấy món thuộc category.type = `food`.
- Nhân viên **Quầy nước**: `/bar` — chỉ thấy món thuộc category.type = `drink`.
- Quản trị viên: **Vận hành → Nhân viên** (`/operations?tab=employees`) → **Thêm nhân viên** → **Bộ phận: Quầy nước**.
- Demo riêng (chỉ nếu đã seed cơ sở dữ liệu thử): `quaynuoc@quanan.vn` / `123456`. Không sử dụng mật khẩu demo khi triển khai thật.

## 2. Báo cáo

| Chế độ | Đầu vào | Khoảng giờ Việt Nam |
|---|---|---|
| Ngày (mặc định hôm nay) | `period=day&date=2026-12-02` | 00:00→00:00 ngày kế, `[from,to)` |
| Tháng | `period=month&month=2026-12` | Ngày 1 tháng đó đến ngày 1 tháng sau |
| Quý | `period=quarter&year=2026&quarter=4` | 1/10 đến 1/1 năm sau |

Các báo cáo thống kê **đơn `paymentStatus=paid` không bị hủy**, theo trường `paidAt` trên MongoDB. Với dữ liệu cũ/seed thiếu `paidAt`, dùng `createdAt` và **ghi rõ số đơn phải dùng cách quy đổi này**. Không cộng đơn chưa thanh toán hoặc `refunded`. Thống kê số đơn, doanh thu đã thanh toán, trung bình/đơn, giảm giá, món bán chạy (doanh thu gộp trước khuyến mãi) và các phương thức thanh toán.

**Xuất báo cáo:**
- Nút **Xuất Excel (CSV)** → tải file UTF-8 BOM, mở được bằng Excel, gồm thông tin kỳ, thống kê và toàn bộ đơn đã thanh toán trong kỳ. Đây là CSV tương thích Excel, **không phải file .xlsx**.
- Nút **In / Lưu PDF** → trình duyệt mở hộp thoại in → chọn **Save as PDF/Lưu thành PDF**.
- API xuất: `GET /api/admin/reports/export?period=day&date=YYYY-MM-DD`; yêu cầu JWT vai trò admin/cashier. Không xuất dữ liệu tài khoản khách.
- Phần xử lý: `backend/src/services/salesReports.js`, `backend/src/routes/admin.js` và `frontend/src/components/ReportsDashboard.jsx`.

## 3. Phân loại món ăn và đồ uống

Hệ thống đã có `Category.type` với hai giá trị `food` và `drink`. Các nhóm **Nước giải khát** và **Bia** có `type=drink`. Đơn mới lưu snapshot **`Order.items[].station`** = `kitchen`/ `bar` và **`Order.items[].prepStatus`** = `confirmed` → `preparing` → `ready`.

```mermaid
flowchart LR
  PV["Phục vụ/Khách đặt món"] --> ORD["Order MongoDB (nhiều dòng)"]
  ORD -->|Category.type = food| K["Bếp /kitchen"]
  ORD -->|Category.type = drink| B["Quầy nước /bar"]
  K --> DONE["Tất cả món ready?"]
  B --> DONE
  DONE -->|Có| S["Phục vụ hoàn thành đơn"]
  S --> PAY["Thu ngân thanh toán rồi tự trả bàn"]
```

Cùng một đơn có thể xuất hiện ở hai nơi, nhưng **mỗi nơi chỉ nhìn thấy và cập nhật những dòng thuộc bộ phận của mình**. Bếp **không thể** thay đổi dòng nước; Quầy nước **không thể** thay đổi dòng thức ăn (backend trả 403). Phục vụ chỉ được xác nhận hoàn tất đơn khi tất cả dòng món đều `ready`.

API:
- `GET /api/orders/queue?station=kitchen` dành cho bếp; `?station=bar` dành cho quầy nước.
- `PATCH /api/orders/:id/items/:index/status` với `{ "status": "preparing" }` hoặc `"ready"` — chỉ bộ phận đúng được thao tác.
- `PATCH /api/orders/:id/status` với `completed` — phục vụ xác nhận đã mang món khi toàn bộ đã sẵn sàng. Nếu đơn chỉ có một bộ phận, API trạng thái cũ vẫn có thể chạy để tương thích; với đơn hỗn hợp buộc dùng theo dòng.

## 4. Đơn hàng và dữ liệu cũ

Các đơn mới được gắn `station` lúc tạo theo danh mục hiện tại. Đơn cũ thiếu station được xác định từ `Food.category.type` khi đọc và khi thao tác; không cần chạy `npm run seed` và **không reset đơn/tài khoản/phiếu thu cũ**. Nếu món lịch sử đã bị xóa hoàn toàn khỏi thực đơn, không thể xác định chắc chắn loại từ danh mục nên fallback về Bếp; cần kiểm tra lại dữ liệu lịch sử của món bị xóa vật lý.

Khi một bộ phận bắt đầu chế biến, chỉ khóa việc chỉnh dòng món thuộc bộ phận đó. Dòng món ở bộ phận còn lại chưa bắt đầu vẫn có thể chỉnh số lượng bởi nhân viên đang giữ quyền bàn. Thanh toán phiên bàn chỉ thực hiện khi các đơn không hủy đã phục vụ xong; xác nhận tiền xong tự đóng phiên và trả bàn theo lịch đã đặt.

## 5. Minh chứng để báo cáo giảng viên

1. Admin tạo tài khoản Quầy nước và đăng nhập được vào `/bar`.
2. Nhân viên gọi cùng đơn có **Lẩu bò** và **Nước giải khát**; chụp Bếp chỉ có lẩu, Quầy nước chỉ có nước.
3. Thao tác bếp và quầy nước lần lượt `preparing` → `ready`, phục vụ `completed`, thu ngân thanh toán, bàn tự về trống/đã đặt.
4. Mở báo cáo **Ngày** hôm nay, chọn ngày khác, chuyển sang **Tháng** và **Quý**; ghi số liệu thực tế đúng MongoDB.
5. Tải file CSV và in/Lưu PDF; chụp file mở bằng Excel/Word/PDF viewer.

**An toàn:** Không chạy `npm run seed` hoặc `docker compose down -v` trên dữ liệu cần giữ.

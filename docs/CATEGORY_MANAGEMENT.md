# Quản lý Danh mục — tạo và chỉnh sửa
**Ngày cập nhật:** 02/12/2026 · **Đường dẫn:** `http://localhost:5173/operations?tab=categories` (chỉ Quản trị viên)

## Chức năng

- **Thêm danh mục:** tên, loại **Món ăn (Bếp)** hoặc **Đồ uống (Quầy nước)**, mô tả tùy chọn.
- **Sửa danh mục:** nhấn **Sửa** trên từng thẻ, chỉnh tên, loại và mô tả, sau đó **Lưu thay đổi**. Có nút **Hủy** và cảnh báo khi chuyển loại.
- **Tìm kiếm/lọc:** tên, mô tả, loại món; xem nhóm xử lý tương ứng trên từng thẻ.
- **Tên không được trùng:** API trả 409; chỉ Quản trị được tạo/chỉnh, các vai trò khác nhận 403.
- **Giữ nguyên mã danh mục `slug` và MongoDB `_id` khi đổi tên.** Những món đã tham chiếu danh mục vẫn giữ liên kết; không cần nhập lại thực đơn.
- **Đổi loại:** hệ thống từ chối (409) khi danh mục đang có món trong đơn chưa phục vụ xong; chỉ thay đổi hướng xử lý **đơn mới**. Danh mục gốc `Bia` và `Nước giải khát` luôn thuộc Quầy nước.
- **Đồng bộ dữ liệu:** MongoDB lưu chính, Redis xóa cache thực đơn khi cập nhật, Neo4j đồng bộ tên và loại node Category theo `id`. Nếu Neo4j mất kết nối thì dữ liệu MongoDB vẫn được lưu và API trả `graphSynced: false`.

## Vị trí mã nguồn

| Thành phần | File |
|---|---|
| Giao diện danh mục | `frontend/src/components/CategoryManagement.jsx` |
| Trang Vận hành / navigation | `frontend/src/pages/OperationsPage.jsx` |
| API `POST/PUT` | `backend/src/routes/admin.js` |
| MongoDB model | `backend/src/models/Category.js` |
| Redis cache | `backend/src/services/cache.js` |
| Neo4j đồng bộ node | `backend/src/services/graph.js` |
| Kiểm thử | `scripts/category-management.integration.mjs` |

## Minh chứng cho giảng viên
1. Vào **Vận hành → Danh mục**, chọn nhóm `Nước giải khát`, nhấn **Sửa**; thấy loại **Đồ uống — Quầy nước**.
2. Đổi mô tả, lưu và tải lại trang; danh mục vẫn có tên/loại đúng, món không mất khỏi thực đơn.
3. Tạo một danh mục mới **Món ăn**, đổi sang **Đồ uống** khi chưa có món; kiểm tra phân loại.
4. Thử tên trùng một nhóm khác, hệ thống báo lỗi 409.
5. Đặt đơn có món ăn và nước; hai bộ phận nhận đúng món (không cần chạy lại `npm run seed`).

**An toàn:** Không chạy `npm run seed` hoặc `docker compose down -v` để thấy chức năng này; chúng có thể xóa dữ liệu thật.

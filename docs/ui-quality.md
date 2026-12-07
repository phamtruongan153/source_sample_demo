# UI quality: checklist nghiệm thu giao diện

> Cập nhật: 2026-11-16. Áp dụng cho mọi màn hình mới hoặc thay đổi UI. Tiêu chuẩn gốc: spec §8 (UI-02).
> Trạng thái kiểm tra: phần lớn đã kiểm thủ công trên trình duyệt; phần đo tự động ghi rõ bên dưới.

## Cách dùng

1. Trước khi tạo PR có thay đổi UI, đi qua checklist dưới đây cho từng màn hình bị ảnh hưởng.
2. Mỗi mục đánh dấu: **Auto** (có test tự động), **Manual** (kiểm bằng tay, ghi bằng chứng trong PR), hoặc **Gap** (chưa có).
3. Ghi bằng chứng vào PR: ảnh chụp hoặc mô tả desktop + viewport 375 px, và đường dẫn test đã chạy.

## 1. Trạng thái màn hình

| # | Kiểm tra | Cách kiểm | Trạng thái |
|---|---|---|---|
| S-01 | **Loading**: có skeleton/spinner, không nhảy layout bất thường | `LoadingState`, `Button loading` | Manual; `DataTable` có test loading (Auto) |
| S-02 | **Empty**: có thông điệp và hành động tiếp theo khi phù hợp | `EmptyState` với `action` | Auto (`data-table.test.tsx`, "shows the empty state") |
| S-03 | **Error**: có thông điệp dễ hiểu và nút Thử lại | `ErrorState` + `onRetry` | Auto (`data-table.test.tsx`, "shows an error with retry") |
| S-04 | **Success**: toast hoặc thông báo inline sau thao tác | `toast.success` (sonner) | Manual; E2E kiểm hiển thị kết quả |
| S-05 | **Disabled**: nút/field disabled có lý do rõ (quyền, trạng thái), không chỉ mờ | `disabled` + tooltip/hint nếu cần | Manual |
| S-06 | **Forbidden**: thiếu quyền → `ForbiddenState`, không lộ dữ liệu | Route guard + `RequirePermission` | Auto (E2E viewer: direct URL → "Không có quyền truy cập") |
| S-07 | **Not found**: 404 → `NotFoundState` | `notFoundComponent` | Manual |
| S-08 | **Session hết hạn** giữa chừng → về `/login?redirect=…`, xóa cache | Handler 401 trong `app.tsx` | Auto (E2E expired session) |

## 2. Form

| # | Kiểm tra | Trạng thái |
|---|---|---|
| F-01 | Label luôn có; field bắt buộc có dấu `*` và `aria-required` | Manual (`FormField`) |
| F-02 | Lỗi inline ngay dưới field, `role="alert"`, `aria-invalid` | Auto (`product-form.test.tsx`) |
| F-03 | Validate client mirror rule của API; API vẫn validate lại | Auto (product form, login form) |
| F-04 | Lỗi server 409/422 gắn đúng field (`applyServerErrors`) | Auto ("maps server field errors onto inputs"); E2E trùng SKU |
| F-05 | Lỗi không gắn field hiển thị banner ở đầu form | Auto ("shows a form-level message for non-field errors") |
| F-06 | Submit có `loading`, chặn double submit | Manual; `Button loading` |
| F-07 | Không mất dữ liệu nhập khi lỗi server | Manual |
| F-08 | Input số tiền dùng `inputMode="decimal"`, format không qua float | Auto (`format.test.ts`) |
| F-09 | Mật khẩu không bao giờ hiển thị trong log, toast, URL | Manual + review |

## 3. Xác nhận thao tác phá hủy

| # | Kiểm tra | Trạng thái |
|---|---|---|
| D-01 | Xóa/khóa/thay quyền đều qua `ConfirmDialog` | Manual + E2E (delete product) |
| D-02 | Nội dung xác nhận nêu đối tượng (SKU, tên, email) | Manual |
| D-03 | Nút xác nhận dùng `variant="danger"` (`destructive`) | Manual |
| D-04 | Lỗi khi thực hiện: dialog giữ mở, có toast lỗi | Manual; xem hành vi lỗi của `ConfirmDialog` trong [design system](./design-system.md#35-uidialogtsx--dialog-confirmdialog) |
| D-05 | Không có xóa "một chạm" ở danh sách | Manual |

## 4. Phản hồi (feedback)

| # | Kiểm tra | Trạng thái |
|---|---|---|
| T-01 | Toast cho thành công/lỗi thao tác không nằm trong form | Manual |
| T-02 | Toast có vị trí và thời lượng nhất quán (`Toaster` top-right, `richColors`, `closeButton`) | Manual |
| T-03 | Thông điệp lỗi lấy từ mã lỗi (`error.<CODE>` trong i18n), không hiển thị stack/chi tiết kỹ thuật | Auto (`errors.test.ts`) |
| T-04 | `RATE_LIMITED` hiển thị thông điệp chờ, không lặp retry tự động | Auto (mutation không retry; query không retry 4xx) |

## 5. Accessibility (WCAG AA)

**Mục tiêu:** WCAG 2.2 AA cho các thành phần trong repo. Chưa đo contrast bằng công cụ trên toàn bộ palette;
đây là việc cần làm trước khi dùng brand mới.

| # | Kiểm tra | Trạng thái |
|---|---|---|
| A-01 | Tỉ lệ tương phản chữ thường ≥ 4.5:1; chữ lớn và thành phần UI ≥ 3:1 | **Gap** — chưa đo tự động; cần kiểm với token mặc định |
| A-02 | Chữ trên nền `primary`, `danger`, `success` đạt AA | **Gap** — chưa đo |
| A-03 | Focus nhìn thấy được (`:focus-visible` outline `--color-ring`) | Manual |
| A-04 | Mọi control có tên truy cập (label, `aria-label` cho icon-only) | Auto một phần (E2E dùng `getByLabel`/`getByRole`) |
| A-05 | Bảng có `caption` (sr-only) và `scope="col"`; sort có `aria-sort` | Manual |
| A-06 | Thông báo lỗi dùng `role="alert"`; trạng thái loading dùng `role="status"` | Auto (login, states) |
| A-07 | Skip link tới `#main` | Manual |
| A-08 | Ngôn ngữ trang đúng (`<html lang>`) theo locale mặc định | Manual; `apply_project_identity` ghi `lang` khi generate |
| A-09 | Không phụ thuộc màu đơn thuần: badge có text, lỗi có text | Manual |

## 6. Bàn phím và focus

| # | Kiểm tra | Trạng thái |
|---|---|---|
| K-01 | Tab qua được toàn bộ menu, form, nút; thứ tự logic | Manual |
| K-02 | Dialog: focus vào trong dialog khi mở, Esc đóng (trừ khi đang loading), trả focus về nút đã mở | Manual (Radix Dialog) |
| K-03 | Menu mobile mở/đóng được bằng bàn phím | Manual |
| K-04 | Enter submit form; không có bẫy focus ngoài dialog | Manual |

## 7. Responsive

| # | Kiểm tra | Trạng thái |
|---|---|---|
| R-01 | Desktop (≥ 1024 px): sidebar cố định, nội dung `max-w-7xl` | Manual |
| R-02 | Mobile **375 px**: sidebar ẩn, nút menu mở được, không tràn ngang trang | Manual + E2E project `mobile` (Pixel 7) cho test `@mobile` |
| R-03 | Bảng dữ liệu cuộn ngang trong khung, không làm vỡ layout trang | Manual |
| R-04 | Badge không xuống dòng (`whitespace-nowrap`) | Manual (đã sửa khi kiểm tra) |
| R-05 | Form nhiều cột chuyển một cột dưới `sm` | Manual |
| R-06 | Dialog không vượt viewport (`max-h-[90vh]`, cuộn bên trong) | Manual |

Ghi chú: E2E mobile hiện chỉ chạy test được gắn tag `@mobile` (đăng nhập → đăng xuất). Phần còn lại kiểm thủ công.

## 8. Đa ngôn ngữ (localization)

| # | Kiểm tra | Trạng thái |
|---|---|---|
| L-01 | Component dùng chung nhận text qua `t()` hoặc props, không hard-code | Đã làm cho component dùng chung và layout (kể cả skip link) |
| L-02 | Mã lỗi có bản dịch VI và EN trong `lib/i18n.ts` | Auto một phần |
| L-03 | Chuỗi trong feature pages | **Gap** — đang inline tiếng Việt, chưa đưa vào catalogue (giới hạn đã biết) |
| L-04 | Locale mặc định lấy từ setting `default_locale` | Manual |
| L-05 | Định dạng số tiền theo locale, không qua float | Auto (`formatMoney`) |

## 9. Múi giờ (timezone labels)

| # | Kiểm tra | Trạng thái |
|---|---|---|
| Z-01 | Thời gian hiển thị theo `default_timezone` từ `GET /settings/public` | Auto (`format.test.ts`, "renders in the requested timezone") |
| Z-02 | Kèm nhãn múi giờ ngắn (ví dụ "GMT+7") khi hiển thị timestamp | Manual |
| Z-03 | Select timezone luôn có giá trị đang lưu (Chromium có thể liệt kê alias như `Asia/Saigon`) | Manual (đã sửa) |
| Z-04 | Thời gian gửi lên API là UTC/ISO, không format ở client trước khi gửi | Manual |

## 10. Lỗi đã tìm thấy khi kiểm thủ công (ví dụ để tham khảo)

Các lỗi sau được ghi nhận trong quá trình kiểm thủ công và đã sửa (theo docs-brief, 2026-11-16). Dùng làm ví dụ
cho loại lỗi cần kiểm tra lại khi thay đổi UI.

| Lỗi | Phát hiện | Cách sửa | Checklist liên quan |
|---|---|---|---|
| Select timezone không chứa `Asia/Saigon` khi trình duyệt Chromium trả alias, dù DB lưu giá trị đó | Kiểm thủ công trên trình duyệt | Select luôn thêm giá trị đang lưu vào danh sách | Z-03 |
| Badge trạng thái bị xuống dòng trên màn hình hẹp | Kiểm thủ công ở 375 px | Thêm `whitespace-nowrap` cho `Badge` | R-04 |
| Nút đăng xuất chỉ có icon không có tên truy cập | E2E mobile (`@mobile`) báo lỗi | Thêm `aria-label` cho nút | A-04, S-08 |

## Tiêu chí nghiệm thu tối thiểu cho một PR UI

- [ ] Có đủ loading / empty / error / forbidden cho màn hình mới (S-01…S-06)
- [ ] Form: lỗi inline, lỗi server ánh xạ đúng field, chống double submit (F-01…F-06)
- [ ] Thao tác phá hủy có `ConfirmDialog` nêu đối tượng (D-01…D-03)
- [ ] Đã xem ở desktop và 375 px; ảnh hoặc mô tả đính kèm PR (R-01, R-02)
- [ ] Focus nhìn thấy, control có tên truy cập (A-03, A-04)
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` chạy thật và kết quả được báo cáo nguyên văn

## Liên quan

- [Design system](./design-system.md)
- [Frontend standard](./frontend-standard.md)
- [Testing standard](./testing-standard.md)

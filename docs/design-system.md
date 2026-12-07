# Design system

> Cập nhật: 2026-11-16. Nguồn sự thật: `frontend/src/styles/globals.css` và `frontend/src/components/`.
> Tài liệu này mô tả những gì đã có trong repo; không phải bộ brand guideline.

## Mục đích

Mọi màu, bo góc và font đi qua **token semantic** (biến CSS). Component dùng token qua class Tailwind
(`bg-primary`, `text-danger`, `border`). Re-brand một dự án = đổi giá trị token, không sửa component.

## 1. Design tokens

Tất cả khai báo trong `:root` của `frontend/src/styles/globals.css`. Giá trị là OKLCH.

| Biến CSS | Giá trị mặc định | Ý nghĩa | Class Tailwind thường gặp |
|---|---|---|---|
| `--color-background` | `oklch(0.985 0.002 250)` | Nền trang | `bg-background` |
| `--color-surface` | `oklch(1 0 0)` | Nền thẻ, panel, input, dialog | `bg-surface` |
| `--color-foreground` | `oklch(0.21 0.02 265)` | Chữ chính | `text-foreground` |
| `--color-muted` | `oklch(0.96 0.005 250)` | Nền phụ: header bảng, skeleton, nút secondary, badge neutral | `bg-muted` |
| `--color-muted-foreground` | `oklch(0.48 0.02 260)` | Chữ phụ, mô tả, placeholder, hint | `text-muted-foreground` |
| `--color-border` | `oklch(0.91 0.008 250)` | Viền; base layer đặt làm màu viền mặc định cho mọi phần tử | `border`, `border-border` |
| `--color-primary` | `oklch(0.49 0.2 264)` | Hành động chính, trạng thái active của menu | `bg-primary`, `text-primary` |
| `--color-primary-foreground` | `oklch(0.99 0 0)` | Chữ trên nền primary | `text-primary-foreground` |
| `--color-danger` | `oklch(0.55 0.21 27)` | Hành động phá hủy, lỗi, dấu `*` bắt buộc | `bg-danger`, `text-danger`, `border-danger` |
| `--color-danger-foreground` | `oklch(0.99 0 0)` | Chữ trên nền danger | `text-danger-foreground` |
| `--color-success` | `oklch(0.55 0.14 155)` | Badge thành công | `text-success`, `bg-success/12` |
| `--color-warning` | `oklch(0.7 0.15 75)` | Khai báo nhưng **chưa có component nào dùng** (kiểm tra bằng grep 2026-11-16) | — |
| `--color-ring` | `oklch(0.6 0.2 264)` | Màu focus ring (`:focus-visible`) | outline qua base layer |
| `--radius` | `0.5rem` | Bán kính gốc | `rounded-md` = `--radius`; `rounded-lg` = `--radius` + 4 px |
| `--font-sans` | `"Inter", ui-sans-serif, system-ui, …` | Font chữ | `font-sans` |

Lưu ý kỹ thuật:

- Block `@theme inline` ánh xạ từng biến vào namespace Tailwind (`--color-*`, `--radius-md`, `--radius-lg`,
  `--font-sans`). `inline` nghĩa là utility dùng trực tiếp `var(--...)` của `:root`, nên đổi `:root` là đủ.
- Opacity modifier (`bg-primary/10`, `bg-danger/90`) hoạt động vì Tailwind 4 pha màu từ OKLCH.
- Không có tập token dark mode. Không có `.dark` nào trong repo.
- Spacing, font-size và shadow dùng thang mặc định của Tailwind (`shadow-xs`, `shadow-sm`, `shadow-lg`);
  không có token riêng.

## 2. Cách re-brand

1. Đổi màu trong `:root` của `globals.css` (giữ nguyên tên biến).
2. Đổi `--font-sans` nếu dùng font khác; nếu dùng web font, thêm `@font-face` hoặc import ở `index.html`
   và cập nhật CSP của frontend Nginx nếu tải font từ domain khác (`frontend/nginx.conf` có `style-src 'self' 'unsafe-inline'`
   và không cho phép font từ CDN ngoài).
3. Đổi tên ứng dụng: `frontend/src/config/project.ts` (`PROJECT_DISPLAY_NAME`) và setting `display_name`.
4. Kiểm tra lại contrast theo [UI quality](./ui-quality.md#5-accessibility-wcag-aa). Brand mới có thể làm chữ trên nền
   `primary`/`danger` không đạt tỉ lệ tương phản.

Không làm:

- Không hard-code `#hex` hay `oklch(...)` trong component. Nếu cần màu mới, thêm token vào `:root` và `@theme inline`.
- Không đổi nghĩa token (ví dụ dùng `--color-danger` cho nút không phá hủy).

## 3. Component inventory

Thư mục: `frontend/src/components/`. Các component dùng chung **không** import từ `features/` (rule FE1/FE3).

### 3.1 `ui/button.tsx` — `Button`

| Prop | Kiểu/giá trị | Mặc định | Ghi chú |
|---|---|---|---|
| `variant` | `primary` \| `secondary` \| `outline` \| `ghost` \| `danger` | `primary` | `danger` dùng cho xóa/khóa |
| `size` | `sm` (h-8) \| `md` (h-10) \| `icon` (size-9) | `md` | `icon` cho nút chỉ có icon, cần `aria-label` |
| `loading` | boolean | `false` | Hiện spinner, `disabled` và `aria-busy="true"`; chống double submit |
| `asChild` | boolean | `false` | Dùng `Slot` để render thành `<a>`/`Link` |
| `type` | mặc định `"button"` | `"button"` | Form submit phải set `type="submit"` tường minh |

```tsx
<Button type="submit" loading={isSubmitting}>Tạo mới</Button>
<Button variant="danger" onClick={openConfirm}>Xóa</Button>
<Button asChild variant="outline"><Link to="/">Về trang chủ</Link></Button>
```

### 3.2 `ui/input.tsx` — `Input`, `Textarea`, `Select`

Cùng style (`fieldClass`): nền `surface`, viền `border`, `aria-invalid="true"` đổi viền sang `danger`.
Nhận mọi prop HTML tương ứng (`inputMode`, `placeholder`, `disabled`...). Chiều cao: Input/Select `h-10`,
Textarea `min-h-24`.

```tsx
<Input inputMode="decimal" placeholder="0.00" {...field} {...register("price")} />
<Select {...field} {...register("status")}>
  <option value="active">Đang kinh doanh</option>
</Select>
```

Không có component Checkbox/Radio/Switch trong repo.

### 3.3 `ui/form-field.tsx` — `FormField` (render prop, a11y)

Props: `label` (bắt buộc), `required`, `error`, `hint`, `children(control)`.

- Sinh `id` bằng `useId`; `<label htmlFor>` nối với control.
- Dấu `*` bắt buộc là `aria-hidden` và có `title`; trạng thái bắt buộc được truyền bằng `aria-required`.
- `control` gồm `id`, `aria-invalid`, `aria-describedby` (trỏ tới hint và error). Phải spread vào control.
- Lỗi hiển thị `role="alert"` ngay dưới field. Khi có lỗi, `hint` bị ẩn.

```tsx
<FormField label="SKU" required error={errors.sku?.message} hint="Tự động chuyển thành chữ in hoa">
  {(field) => <Input {...field} {...register("sku")} />}
</FormField>
```

Lưu ý: nếu không spread `field` vào control, label và lỗi không liên kết với ô nhập.

### 3.4 `ui/card.tsx` — `Card`, `CardHeader`, `CardBody`, `Badge`, `Skeleton`

- `Card` / `CardHeader` / `CardBody`: viền, bo góc `rounded-lg`, padding cố định.
- `Badge` với `tone`: `neutral` (mặc định) | `success` | `danger` | `primary`. Có `whitespace-nowrap`.
- `Skeleton`: khối `animate-pulse` nền `muted`. Dùng cho placeholder loading.

```tsx
<Badge tone="success">Đang kinh doanh</Badge>
<Badge tone="danger">Ngừng kinh doanh</Badge>
```

### 3.5 `ui/dialog.tsx` — `Dialog`, `ConfirmDialog`

Dialog dựa trên Radix Dialog: focus trap, Esc để đóng, nhãn gắn với `title`.

`Dialog` props: `open`, `onOpenChange`, `title`, `description?`, `children`, `className?`.
Nếu không có `description`, một mô tả `sr-only` lặp lại `title` được render để thỏa Radix.
Nút X đóng có `aria-label` = "Hủy" (`common.cancel`).

`ConfirmDialog` props: `open`, `onOpenChange`, `title`, `description`, `confirmLabel?`, `destructive?` (mặc định
`false`), `onConfirm`.

- Nút xác nhận hiển thị `loading` trong lúc chờ; khi `onConfirm` thành công thì đóng dialog.
- Trong lúc đang chờ, đóng bằng Esc/overlay bị chặn.
- `description` nên nêu rõ đối tượng: ví dụ `Sản phẩm KB-001 — Bàn phím cơ sẽ bị xóa vĩnh viễn.`

```tsx
<ConfirmDialog
  open={open}
  onOpenChange={setOpen}
  destructive
  title="Xóa sản phẩm?"
  description={`Sản phẩm ${sku} — ${name} sẽ bị xóa vĩnh viễn.`}
  confirmLabel="Xóa"
  onConfirm={async () => { await remove(id); }}
/>
```

**Xử lý lỗi:** nếu `onConfirm` ném lỗi, `ConfirmDialog` giữ dialog mở (để thử lại) và không để lọt unhandled rejection; nơi gọi chịu trách nhiệm hiển thị toast lỗi rồi `throw` lại.

### 3.6 `data-table.tsx` — `DataTable`

Bảng server-driven: sort và phân trang do caller quản lý (URL state). Props chính:

| Prop | Mô tả |
|---|---|
| `columns` | `{ id, header, cell(row), sortKey?, className? }[]` |
| `rows`, `rowKey` | Dữ liệu và khóa dòng |
| `isLoading`, `error`, `onRetry` | Chuyển sang `LoadingState` / `ErrorState` |
| `sort`, `onSortChange` | Định dạng API: `field` hoặc `-field` |
| `pagination` `{page, pageSize, total}`, `onPageChange` | Hiện phân trang khi `total > 0` và không có lỗi |
| `empty`, `toolbar`, `caption` | Nội dung khi rỗng, thanh công cụ (search/filter), caption (sr-only) |

Hành vi sort: bấm header chuyển `asc` ↔ `desc` (không có trạng thái "không sort" khi bấm header).
Header có `aria-sort`. Phân trang dùng nút Trước/Sau và nhãn "Trang x/y · n bản ghi".
Bảng bọc `overflow-x-auto` nên trên 375 px vẫn cuộn ngang.

### 3.7 `states.tsx` — trạng thái

| Component | Khi nào | Nội dung |
|---|---|---|
| `LoadingState` | Đang tải | `role="status"`, các Skeleton |
| `EmptyState` | Không có dữ liệu | Icon, tiêu đề (mặc định "Chưa có dữ liệu"), mô tả, hành động tùy chọn |
| `ErrorState` | Lỗi tải | `role="alert"`, thông điệp, nút Thử lại (nếu có `onRetry`) |
| `ForbiddenState` | Thiếu permission | "Không có quyền truy cập", nút về trang chủ (`Link to="/"`) |
| `NotFoundState` | 404 | "Không tìm thấy trang", nút về trang chủ |

Quy tắc: mọi màn hình dữ liệu phải có đủ loading/empty/error. Xem [UI quality](./ui-quality.md).

### 3.8 `page-header.tsx` — `PageHeader`

Props: `title` (render thành `<h1>`), `description?`, `actions?`, `breadcrumb?` (bọc trong `<nav aria-label="Breadcrumb">`).
Mỗi trang chỉ có một `PageHeader`.

## 4. Layouts

Thư mục `frontend/src/layouts/`. Nhận props, không import feature.

### 4.1 `AppShell` (`layouts/app-shell.tsx`)

Props: `appName`, `navigation: NavItem[]` (`{to, label, icon}`), `user: {fullName, email}`, `onLogout`,
`profileHref`, `children`.

- Từ `lg` (1024 px) trở lên: sidebar 16 rem cố định + nội dung.
- Dưới `lg`: sidebar ẩn ngoài màn hình, mở bằng nút menu (`aria-label` "Mở menu"); overlay đóng khi bấm ngoài
  hoặc khi chọn link.
- Link menu có `aria-current="page"` và class active khi route khớp (`exact` với `/`).
- Header: link hồ sơ (tên người dùng, ẩn trên màn hình nhỏ), nút Đăng xuất (`aria-label` "Đăng xuất").
- Có link bỏ qua tới nội dung chính (`#main`), text lấy từ `t("common.skipToContent")`.
- Menu được lọc theo permission ở `app/navigation.ts` (`visibleNavigation`) — chỉ UX.

### 4.2 `AuthLayout` (`layouts/auth-layout.tsx`)

Props: `appName`, `children`. Card căn giữa `max-w-sm` cho login, quên mật khẩu, đặt lại mật khẩu.

## 5. Icons

Dùng `lucide-react` (đã khai báo trong `frontend/package.json`). Quy ước:

- Import theo tên: `import { LogOut } from "lucide-react"`.
- Kích thước: `Button` tự set `[&_svg]:size-4`; icon đứng riêng dùng `className="size-4"` hoặc `size-6` trong
  `StateShell`.
- Icon-only phải có `aria-label` trên nút (ví dụ nút menu, nút đăng xuất) hoặc text ẩn `sr-only`.
- Icon trang trí: `aria-hidden`.

## 6. Ví dụ lắp ghép: màn hình danh sách

```tsx
<PageHeader
  title="Sản phẩm mẫu"
  actions={can("sample:create") && <Button asChild><Link to="/sample/products/new">Tạo mới</Link></Button>}
/>
<DataTable
  caption="Danh sách sản phẩm"
  columns={columns}
  rows={data?.data}
  rowKey={(p) => p.id}
  isLoading={query.isPending}
  error={query.error ? errorMessage(query.error) : null}
  onRetry={() => query.refetch()}
  sort={search.sort}
  onSortChange={(sort) => navigate({ search: { ...search, sort } })}
  pagination={{ page: search.page, pageSize: 20, total: data?.pagination.total ?? 0 }}
  onPageChange={(page) => navigate({ search: { ...search, page } })}
  toolbar={<Input type="search" aria-label="Tìm theo SKU hoặc tên" />}
/>
```

## 7. Do / Don't

| Làm | Không làm |
|---|---|
| Dùng token (`bg-primary`, `text-danger`) | Hard-code màu hex/oklch trong component |
| Dùng `Button loading` khi submit/xóa | Tự viết spinner hoặc để nút bấm được hai lần |
| Gắn `FormField` với control qua render prop | Đặt label/input rời nhau không có `htmlFor` |
| Dùng `ConfirmDialog destructive` và nêu đối tượng | Xóa ngay không xác nhận |
| Hiển thị trạng thái từ `states.tsx` | Để màn hình trắng khi lỗi/rỗng |
| Ẩn action theo permission **và** để backend chặn | Coi việc ẩn nút là bảo mật |
| Dùng `FORBIDDEN` state khi mở URL trực tiếp không đủ quyền | Redirect im lặng |
| Dùng `aria-label` cho icon-only | Icon không có tên truy cập |

## Liên quan

- [Frontend standard](./frontend-standard.md) — cấu trúc feature, routing, state
- [UI quality](./ui-quality.md) — checklist nghiệm thu UI
- [ADR-0004](./adr/0004-frontend-router-state-ui.md) — lý do chọn component tự sở hữu

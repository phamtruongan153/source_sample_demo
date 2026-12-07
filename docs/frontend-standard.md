# Frontend standard

> Trạng thái: đối chiếu với `frontend/src/**` và `frontend/eslint.config.js` ngày 2026-11-16.

Tài liệu này quy định cách tổ chức feature, routing, server state, form, lỗi, i18n và test trong SPA React. Kiến trúc tổng thể: [architecture](architecture.md#kiến-trúc-frontend).

## Contents

- [Stack](#stack)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Feature và public index](#feature-và-public-index)
- [Routing và composition](#routing-và-composition)
- [Transport, lỗi và 401](#transport-lỗi-và-401)
- [TanStack Query](#tanstack-query)
- [Forms](#forms)
- [Trạng thái màn hình](#trạng-thái-màn-hình)
- [i18n và định dạng](#i18n-và-định-dạng)
- [Test](#test)
- [Thêm một feature](#thêm-một-feature)

## Stack

| Thành phần | Phiên bản (`frontend/package.json`, `pnpm-lock.yaml`) |
|---|---|
| React | 19.3.1 |
| Vite | 8.3.8 |
| TypeScript | 6.0.3 (`~6.0.3` trong package.json; lock ghim 6.0.3) |
| TanStack Router | 1.170.46 (route code-based) |
| TanStack Query | 5.107.1 |
| React Hook Form + Zod | ^7.92.0 + ^4.6.7 |
| openapi-fetch / openapi-typescript | ^0.17.0 / ^7.13.0 |
| Tailwind CSS | ^4.3.5 (`@tailwindcss/vite`) |
| Vitest / Playwright | ^5.1.0 / ^1.65.1 |

Package manager: pnpm 11 (`packageManager` trong package.json). Node `>=22`.

## Cấu trúc thư mục

```text
frontend/src/
├── app/              # router.tsx, app.tsx (providers, 401 handler), navigation.ts, safe-redirect.ts
├── layouts/          # app-shell.tsx, auth-layout.tsx (nhận props, không import feature)
├── components/       # ui/ (button, input, dialog, ...), data-table.tsx, states.tsx, page-header.tsx
├── api/              # client.ts (transport), errors.ts (ApiError), index.ts, generated/schema.d.ts
├── hooks/            # hook generic (use-debounced-value.ts)
├── lib/              # cn.ts, format.ts, i18n.ts, form-errors.ts
├── config/           # env.ts (VITE_*), project.ts
├── styles/           # globals.css (OKLCH token + @theme inline)
├── features/
│   ├── auth/         # api/ hooks/ components/ pages/ index.ts
│   ├── users/
│   ├── roles/
│   ├── audit/
│   ├── settings/
│   ├── sample/
│   └── dashboard/
└── main.tsx
```

Không có `src/pages/` chung. Page thuộc feature (`features/<name>/pages/`).

## Feature và public index

Mỗi feature có `index.ts` là **public interface**. Các feature khác và `src/app/` chỉ import từ đó.

Ví dụ thật, `frontend/src/features/sample/index.ts`:

```ts
export { productListSearchSchema, type ProductListSearch } from "@/features/sample/api/products-api";
export { ProductListPage } from "@/features/sample/pages/product-list-page";
export { ProductCreatePage, ProductDetailPage, ProductEditPage } from "@/features/sample/pages/product-pages";
```

Quy tắc, được ESLint kiểm tra (`eslint.config.js`, `no-restricted-imports`) và checker (FE1–FE3):

| Quy tắc | Hệ quả |
|---|---|
| Shared code (`components`, `layouts`, `lib`, `hooks`, `api`, `config`, `styles`) không import `@/features/*` hoặc `@/app/*` | FE1 |
| Feature chỉ import feature khác qua `@/features/<name>` | FE2 |
| Feature không import `@/app/*` | FE3 |

Export hiện có: `auth` export `authKeys`, `useSession`, `useLogout`, `hasPermission`, các page auth; `users` export `userListSearchSchema` và `UsersListPage`; `roles` export `useRoleOptions`; `audit` export `auditSearchSchema`; `settings` export `usePublicSettings`; `dashboard` export `DashboardPage`.

Lưu ý: `ProductListPage` nhận `search`/`onSearchChange` qua props, nên page không tự đọc URL.

## Routing và composition

`frontend/src/app/router.tsx` định nghĩa route bằng `createRoute` (code-based, không file-based). Các route chính:

| Path | Page | Guard |
|---|---|---|
| `/login`, `/forgot-password`, `/reset-password` | Auth pages | Dưới `AuthLayout` |
| `/` | Dashboard | Đã đăng nhập |
| `/profile` | Đổi mật khẩu | Đã đăng nhập |
| `/sample/products` | Danh sách | `sample:read` |
| `/sample/products/new` | Tạo | `sample:create` |
| `/sample/products/$productId` | Chi tiết | `sample:read` |
| `/sample/products/$productId/edit` | Sửa | `sample:update` |
| `/users` | Người dùng | `users:read` |
| `/roles`, `/roles/$roleId` | Vai trò | `roles:read` |
| `/audit-logs` | Nhật ký | `audit:read` |
| `/settings` | Cấu hình | `settings:read` |

Cơ chế:

- **Guard xác thực**: `beforeLoad` gọi `context.queryClient.ensureQueryData(sessionQueryOptions)`. Chưa đăng nhập thì redirect `/login`.
- **Guard quyền (UX)**: component `RequirePermission` (trong `router.tsx`) render `ForbiddenState` nếu `can(permission)` sai. Đây **không phải** ranh giới bảo mật; backend vẫn từ chối request (xem [security](security.md#rbac-và-escalation)).
- **Redirect an toàn**: `safeRedirect` (`app/safe-redirect.ts`) chặn open redirect khi đọc `?redirect=`.
- **Navigation theo quyền**: `visibleNavigation(can)` trong `app/navigation.ts` ẩn menu không đủ quyền.
- **404 và lỗi**: `notFoundComponent: NotFoundState`, `errorComponent: RouteError` (có nút retry) ở root route.

Truyền URL state. Page nhận `search` và `onSearchChange` như props. Schema zod của search được feature export, route validate trước khi truyền vào page:

```tsx
// src/app/router.tsx (rút gọn)
<ProductListPage search={search} onSearchChange={(next) => navigate({ search: next })} />
```

Lý do: page có thể test và chạy mà không cần router. Các filter (q, status, sort, page) nằm trên URL, nên refresh và chia sẻ link vẫn giữ trạng thái.

## Transport, lỗi và 401

`frontend/src/api/client.ts` là **một** HTTP client dùng chung, dựng bằng `openapi-fetch` và typed theo `paths` sinh từ OpenAPI:

- `credentials: "include"`: cookie session tự gửi. **Không** lưu token trong localStorage.
- Mọi request có header `X-Request-ID` (UUID ngẫu nhiên).
- Method không an toàn (`POST`, `PUT`, `PATCH`, `DELETE`) gắn `X-CSRF-Token` từ `setCsrfToken`.
- Response lỗi được chuyển thành `ApiError` (`api/errors.ts`) với `status`, `code`, `details`, `requestId`. Lỗi mạng thành `ApiError` với `code = "NETWORK_ERROR"`, `status = 0`.
- `ApiError.userMessage` lấy chuỗi từ `error.<CODE>` trong i18n, fallback về message của server.
- `ApiError.fieldErrors` gom `details[].field` thành map `field → message` (dùng `field.<CODE>` để dịch).

**401**: middleware gọi `onUnauthorized` (đăng ký từ `app/app.tsx`) để xóa cache, set session null và chuyển về `/login?redirect=<đường dẫn hiện tại>`. Hai endpoint `/auth/login` và `/auth/me` được **loại trừ** khỏi handler này, vì 401 ở đó là kết quả bình thường (sai mật khẩu, chưa đăng nhập).

Lưu ý với người viết feature: `api/client.ts` không được import `features/auth`. Đó là lý do có callback đăng ký từ composition.

## TanStack Query

Cấu hình (`app/app.tsx::createQueryClient`):

| Thiết lập | Giá trị | Lý do |
|---|---|---|
| `staleTime` | 30 000 ms | Giảm refetch không cần thiết |
| `refetchOnWindowFocus` | `false` | Tránh refetch khi đổi tab |
| `retry` (query) | Không retry lỗi 4xx; retry tối đa 1 lần cho lỗi còn lại | 4xx là lỗi xác định, retry vô ích |
| `retry` (mutation) | `false` | Không phải mutation nào cũng idempotent |

**Query key** gồm resource + filter. Các factory hiện có:

| Feature | Factory | Ví dụ key |
|---|---|---|
| auth | `authKeys` | `authKeys.session` |
| settings | `settingsKeys` | `settingsKeys.public()`, `settingsKeys.list()`, `settingsKeys.all` |
| roles | `roleKeys` | `roleKeys.list(q)`, `roleKeys.detail(id)`, `roleKeys.permissions` |
| users | `userKeys` | `userKeys.list(search)`, `userKeys.all` |
| sample | `productKeys` | `productKeys.list(search)`, `productKeys.all` |
| audit | literal | `["audit", "list", search]` (chưa dùng factory, xem dưới) |

**Invalidate** sau mutation: `queryClient.invalidateQueries({ queryKey: <factory>.all })`. Ví dụ `productKeys.all` sau khi tạo, sửa, xóa sản phẩm.

**Reset cache** khi identity đổi: logout và 401 gọi `client.clear()`. Dữ liệu gắn với user không được còn sau khi đổi người đăng nhập.

Khi thêm feature mới, nên dùng factory để tránh lệch key. Feature `audit` hiện dùng key literal; đây là điểm nhất quán cần sửa (xem [Gaps](#gaps-đã-biết)).

## Forms

Chuẩn: **React Hook Form + Zod** cho UX, và backend luôn validate độc lập.

Ví dụ thực tế, `features/auth/components/login-form.tsx`:

```tsx
const schema = z.object({ /* email, password theo quy tắc UX */ });
const form = useForm({ resolver: zodResolver(schema) });
```

Ánh xạ lỗi server vào form bằng `applyServerErrors` (`lib/form-errors.ts`):

```ts
const banner = applyServerErrors(error, form.setError, ["sku", "name", "price"]);
// field nào có trong details[].field thì setError; phần còn lại trả về message cho banner
```

Hàm trả `null` khi đã gắn lỗi vào field, và trả `error.userMessage` khi không có field nào khớp. Mẫu này đã được kiểm chứng ở `product-form` (409 `SKU_TAKEN` gắn vào field `sku`).

Quy tắc form:

- Label, dấu bắt buộc, lỗi inline, trạng thái submitting, chặn double submit.
- Schema zod phản ánh quy tắc server (ví dụ SKU 2–64 ký tự, pattern `[A-Za-z0-9._-]`).
- Dialog xác nhận cho thao tác xóa: `components/ui/dialog.tsx` và `ConfirmDialog`.

## Trạng thái màn hình

Màn hình có dữ liệu phải có đủ: **loading, empty, error, forbidden** (spec §7, §8). Các component trong `components/states.tsx`:

| Component | Dùng khi |
|---|---|
| `LoadingState` (skeleton) | Đang tải |
| `EmptyState` | Danh sách rỗng, kèm hành động gợi ý |
| `ErrorState` | Lỗi, kèm retry |
| `ForbiddenState` | Thiếu quyền (403 UX) |
| `NotFoundState` | Không tồn tại (404) |

Bảng dữ liệu dùng `components/data-table.tsx` (search, sort, pagination phía server).

## i18n và định dạng

`frontend/src/lib/i18n.ts`:

- Hai locale `vi` và `en`. Hàm `t(key, params)` và `tOr(key, fallback)`.
- Key lỗi: `error.<CODE>` (ví dụ `error.SKU_TAKEN`); key field lỗi: `field.<CODE>` (ví dụ `field.REQUIRED`).
- Chuỗi dùng chung, nav và mã lỗi được đưa vào catalogue.
- **Giới hạn đã biết**: chuỗi trong page feature hiện viết thẳng tiếng Việt, chưa vào catalogue. Đây là nợ kỹ thuật được ghi nhận, không phải quy ước đích.

Định dạng (`lib/format.ts`):

- `formatMoney(value: string, locale)`: nhận chuỗi decimal từ API, không đi qua `number`, để tránh sai số float.
- `formatDateTime(...)`: thời gian hiển thị theo timezone lấy từ public settings.
- `timeZoneLabel(timeZone, locale)`: nhãn timezone có kèm offset (ví dụ `GMT+7`).

Timezone và locale mặc định đến từ `GET /settings/public` (xem [api-standard](api-standard.md#endpoint-inventory)).

## Test

| Loại | Vị trí | Công cụ | Số lượng hiện tại |
|---|---|---|---|
| Unit/component | `src/**/*.test.ts(x)` cạnh code | Vitest + Testing Library | 27 test case trong 6 file |
| E2E | `frontend/e2e/*.spec.ts` | Playwright | 6 lần chạy (5 test trên desktop, 1 test `@mobile` chạy thêm trên project mobile) |


Quy ước:

- Locator theo role và label trước; `data-testid` chỉ khi không có cách nào khác.
- Assertion web-first, không `sleep` tùy ý.
- Vitest chỉ thu thập `src/**/*.test.{ts,tsx}` (`vite.config.ts`).

## Thêm một feature

Repo có skill `create-feature` trong `.claude/skills/` (theo `CLAUDE.md`). Các bước thủ công:

1. Tạo `frontend/src/features/<name>/` với `api/`, `hooks/`, `components/`, `pages/`, `index.ts`.
2. Viết API wrapper trong `api/<name>-api.ts`: gọi `api` từ `@/api`, dùng `unwrap`, định nghĩa `<name>Keys` factory và zod schema cho URL search nếu có list.
3. Viết page và component, nhận dữ liệu qua props hoặc hook của chính feature. Không import feature khác trực tiếp.
4. Export các thứ cần thiết ở `index.ts`.
5. Thêm route trong `src/app/router.tsx` với `RequirePermission` đúng permission backend đã khai báo.
6. Thêm mục navigation trong `src/app/navigation.ts` nếu có màn hình chính.
7. Viết test cạnh component (`*.test.tsx`) và E2E nếu là luồng người dùng chính.
8. Chạy `cd frontend && pnpm lint && pnpm typecheck && pnpm test` và `make check-architecture`.

Feature tham chiếu: `frontend/src/features/sample/` và `docs/modules/sample/`.

## Gaps đã biết

| Vấn đề | Tác động | Trạng thái |
|---|---|---|
| Chuỗi trong page feature chưa vào i18n catalogue | Không đổi được locale hoàn toàn | Đã ghi nhận |
| Build có cảnh báo main chunk > 500 kB; chưa có route-level code splitting | Tải trang đầu chậm hơn cần thiết | Đã ghi nhận trong kết quả build |
| Feature `audit` dùng key literal, không dùng factory | Dễ lệch key khi refactor | Cần sửa |

## Liên quan

- [Architecture](architecture.md)
- [Design system](design-system.md) — token, component
- [UI quality](ui-quality.md) — checklist a11y và responsive
- [API standard](api-standard.md) — contract và SDK
- [Testing standard](testing-standard.md)

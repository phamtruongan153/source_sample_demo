# ADR-0004: Frontend — TanStack Router (code-based), TanStack Query, RHF + Zod, Tailwind và component tự sở hữu

| Trường | Giá trị |
|---|---|
| Status | Proposed |
| Date | 2026-11-16 |
| Owner | Template Owner/Tech Lead |

## Context

Frontend là React SPA (Vite 8.3, React 19.3). Cần: routing có guard theo session và permission,
URL state (search/sort/pagination) có validate, quản lý server state và cache theo user, form có
validation đồng bộ với API, và UI có thể re-brand mà không fork thư viện component. Spec §7 và §8 yêu cầu
feature-based structure, public interface cho feature, và design tokens.

Hiện trạng (đã xác minh):

- `frontend/src/app/router.tsx`: route khai báo bằng `createRoute` (code-based), `validateSearch` bằng
  Zod, `beforeLoad` dùng `ensureQueryData(sessionQueryOptions)` để guard.
- `frontend/src/app/app.tsx`: `QueryClient` với `staleTime` 30 s; retry một lần cho lỗi không phải 4xx;
  mutation không retry.
- Form: `react-hook-form` 7.92 + `zod` 4.6 + `@hookform/resolvers`; lỗi server ánh xạ qua
  `applyServerErrors` (`frontend/src/lib/form-errors.ts`).
- UI: Tailwind 4.3 (`@tailwindcss/vite`), token semantic trong `frontend/src/styles/globals.css`;
  component trong `frontend/src/components/ui/`, dùng `class-variance-authority`, Radix Dialog/Slot,
  `lucide-react`, `sonner`.
- TypeScript: `typescript: ~6.0.3` trong `frontend/package.json`, lock 6.0.3 trong `pnpm-lock.yaml`.

## Alternatives considered

| Phương án | Ưu điểm | Nhược điểm | Lý do không chọn |
|---|---|---|---|
| A. React Router (data router) | Quen thuộc, hệ sinh thái lớn | Typed search params và guard ít tích hợp hơn với Query | TanStack Router cho type-safe search và `beforeLoad` tích hợp Query |
| B. TanStack Router file-based | Ít code route | Cần plugin/codegen; cấu trúc phụ thuộc tên file | Chọn code-based để route tường minh và dễ review |
| C. Redux/Zustand làm server state | Một store chung | Duplicate cache, phải tự làm invalidate/retry | TanStack Query đã làm sẵn các việc này |
| D. Formik | Phổ biến | Re-render nhiều hơn; schema validation kém gọn | RHF + Zod đồng bộ schema, ít re-render |
| E. UI kit đóng gói (MUI, Chakra, Ant) | Nhiều component sẵn | Khó re-brand theo token; bundle lớn | Yêu cầu token-based và component sở hữu được |
| F. Component tự sở hữu + Radix primitives (được chọn) | Kiểm soát markup/a11y; re-brand qua CSS variables | Phải tự viết và test component | — |

Lý do pin TypeScript `~6.0.3` (tilde — chỉ nhận bản vá 6.0.x): peer dependency của `typescript-eslint` 8.72
là `typescript >=4.8.4 <6.1.0`; TypeScript 7 (`latest` trên npm) chưa tương thích. Lock file khóa 6.0.3.

## Decision

- Routing: TanStack Router, code-based routes trong `app/router.tsx`. Page trong `features/` nhận props,
  không tự biết route; route quyết định `search`/`onSearchChange`.
- Server state: TanStack Query 5. Query key gồm resource + filter; cache xóa khi login/logout/401.
- Form: RHF + Zod; schema client phản ánh rule của API nhưng API vẫn là nguồn chân lý.
- Styling: Tailwind 4 với token semantic (`--color-*`) trong `globals.css`; không hard-code màu trong
  component. Component UI sở hữu trong repo, không dùng UI kit bên ngoài.
- Primitive a11y: Radix (Dialog, Slot) cho focus trap và `asChild`.
- Layout và component dùng chung không import feature (FE1/FE3 trong checker).
- TypeScript pin ở major 6 cho đến khi `typescript-eslint` hỗ trợ bản mới; nâng cấp là thay đổi có ADR nhỏ.

## Consequences and trade-offs

- Lợi ích: URL là nguồn state cho list (q, status, sort, page); guard và cache nhất quán; re-brand bằng
  đổi biến CSS.
- Chi phí: tự duy trì component (Button, Dialog, DataTable...) và phải test; mỗi component mới cần test
  a11y cơ bản.
- Hạn chế hiện tại: bundle chính > 500 kB (cảnh báo khi `vite build`), chưa có route-level code splitting.
  Chuỗi UI của feature còn inline tiếng Việt, chưa đưa hết vào `lib/i18n.ts`.
- Rủi ro phụ thuộc: TanStack Router/Query và Tailwind 4 là thư viện còn trẻ về API; cần đọc changelog khi
  nâng cấp.

## Migration and rollback

- Đổi router: chỉ `app/router.tsx` và `app/app.tsx` cần viết lại; feature pages giữ nguyên vì nhận props.
- Đổi UI kit: thay từng file trong `components/ui/`; API props được giữ để không sửa feature.
- Nâng TypeScript lên 7 khi `typescript-eslint` hỗ trợ: cập nhật pin, chạy `pnpm typecheck` và `pnpm lint`.

## References

- Spec §7 (Frontend Architecture), §8 (UI/UX & Design System)
- `frontend/src/app/router.tsx`, `frontend/src/app/app.tsx`, `frontend/src/styles/globals.css`
- `frontend/package.json`, `frontend/pnpm-lock.yaml`
- [Frontend standard](../frontend-standard.md), [Design system](../design-system.md)
- ADR liên quan: [ADR-0005](./0005-generated-sdk.md)

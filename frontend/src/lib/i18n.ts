/**
 * Minimal i18n: shared UI strings and error-code messages in VI/EN.
 * Reusable components never hard-code text; they call `t()` or receive labels.
 * Projects needing JP or ICU plurals can swap this module for a full library.
 */

export type Locale = "vi" | "en";

const vi = {
  "common.loading": "Đang tải…",
  "common.retry": "Thử lại",
  "common.cancel": "Hủy",
  "common.confirm": "Xác nhận",
  "common.save": "Lưu",
  "common.saving": "Đang lưu…",
  "common.create": "Tạo mới",
  "common.edit": "Sửa",
  "common.delete": "Xóa",
  "common.search": "Tìm kiếm",
  "common.actions": "Thao tác",
  "common.back": "Quay lại",
  "common.required": "Bắt buộc",
  "common.all": "Tất cả",
  "common.previous": "Trước",
  "common.next": "Sau",
  "common.pageOf": "Trang {page}/{pages} · {total} bản ghi",
  "common.emptyTitle": "Chưa có dữ liệu",
  "common.errorTitle": "Không tải được dữ liệu",
  "common.saved": "Đã lưu thay đổi",
  "common.deleted": "Đã xóa",
  "common.menu": "Mở menu",
  "common.closeMenu": "Đóng menu",
  "common.skipToContent": "Bỏ qua tới nội dung chính",
  "state.forbiddenTitle": "Không có quyền truy cập",
  "state.forbiddenBody": "Bạn không có quyền xem trang này. Liên hệ quản trị viên nếu cần.",
  "state.notFoundTitle": "Không tìm thấy trang",
  "state.notFoundBody": "Đường dẫn không tồn tại hoặc đã bị xóa.",
  "state.goHome": "Về trang chủ",
  "nav.dashboard": "Tổng quan",
  "nav.products": "Sản phẩm mẫu",
  "nav.users": "Người dùng",
  "nav.roles": "Vai trò & quyền",
  "nav.audit": "Nhật ký kiểm toán",
  "nav.settings": "Cấu hình",
  "nav.profile": "Hồ sơ",
  "nav.logout": "Đăng xuất",
  "error.UNAUTHENTICATED": "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.",
  "error.SESSION_EXPIRED": "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.",
  "error.FORBIDDEN": "Bạn không có quyền thực hiện thao tác này.",
  "error.CSRF_INVALID": "Phiên làm việc không hợp lệ, vui lòng tải lại trang.",
  "error.NOT_FOUND": "Không tìm thấy dữ liệu.",
  "error.VALIDATION_ERROR": "Dữ liệu không hợp lệ, vui lòng kiểm tra lại.",
  "error.RATE_LIMITED": "Bạn thao tác quá nhanh, vui lòng thử lại sau.",
  "error.NETWORK_ERROR": "Không kết nối được máy chủ.",
  "error.INTERNAL_ERROR": "Lỗi hệ thống, vui lòng thử lại sau.",
  "error.INVALID_CREDENTIALS": "Email hoặc mật khẩu không đúng.",
  "error.STALE_VERSION": "Dữ liệu đã được người khác cập nhật. Vui lòng tải lại.",
  "error.UNKNOWN": "Đã xảy ra lỗi không xác định.",
  "field.REQUIRED": "Trường này là bắt buộc",
  "field.SKU_TAKEN": "Mã SKU đã tồn tại",
  "field.PASSWORD_TOO_SHORT": "Mật khẩu quá ngắn",
  "field.PASSWORD_TOO_COMMON": "Mật khẩu quá phổ biến",
  "field.PASSWORD_REUSED": "Mật khẩu mới phải khác mật khẩu hiện tại",
  "field.INVALID": "Giá trị không hợp lệ",
} as const;

export type MessageKey = keyof typeof vi;

const en: Record<MessageKey, string> = {
  "common.loading": "Loading…",
  "common.retry": "Retry",
  "common.cancel": "Cancel",
  "common.confirm": "Confirm",
  "common.save": "Save",
  "common.saving": "Saving…",
  "common.create": "Create",
  "common.edit": "Edit",
  "common.delete": "Delete",
  "common.search": "Search",
  "common.actions": "Actions",
  "common.back": "Back",
  "common.required": "Required",
  "common.all": "All",
  "common.previous": "Previous",
  "common.next": "Next",
  "common.pageOf": "Page {page}/{pages} · {total} records",
  "common.emptyTitle": "No data yet",
  "common.errorTitle": "Could not load data",
  "common.saved": "Changes saved",
  "common.deleted": "Deleted",
  "common.menu": "Open menu",
  "common.closeMenu": "Close menu",
  "common.skipToContent": "Skip to main content",
  "state.forbiddenTitle": "Access denied",
  "state.forbiddenBody": "You do not have permission to view this page.",
  "state.notFoundTitle": "Page not found",
  "state.notFoundBody": "The link does not exist or was removed.",
  "state.goHome": "Go home",
  "nav.dashboard": "Dashboard",
  "nav.products": "Sample products",
  "nav.users": "Users",
  "nav.roles": "Roles & permissions",
  "nav.audit": "Audit log",
  "nav.settings": "Settings",
  "nav.profile": "Profile",
  "nav.logout": "Sign out",
  "error.UNAUTHENTICATED": "Your session expired, please sign in again.",
  "error.SESSION_EXPIRED": "Your session expired, please sign in again.",
  "error.FORBIDDEN": "You are not allowed to do this.",
  "error.CSRF_INVALID": "Invalid session token, please reload the page.",
  "error.NOT_FOUND": "Not found.",
  "error.VALIDATION_ERROR": "Some fields are invalid.",
  "error.RATE_LIMITED": "Too many attempts, please try again later.",
  "error.NETWORK_ERROR": "Cannot reach the server.",
  "error.INTERNAL_ERROR": "Server error, please try again later.",
  "error.INVALID_CREDENTIALS": "Incorrect e-mail or password.",
  "error.STALE_VERSION": "Someone else changed this record. Please reload.",
  "error.UNKNOWN": "Something went wrong.",
  "field.REQUIRED": "This field is required",
  "field.SKU_TAKEN": "SKU already exists",
  "field.PASSWORD_TOO_SHORT": "Password is too short",
  "field.PASSWORD_TOO_COMMON": "Password is too common",
  "field.PASSWORD_REUSED": "New password must differ from the current one",
  "field.INVALID": "Invalid value",
};

const catalogs: Record<Locale, Record<MessageKey, string>> = { vi, en };
let current: Locale = "vi";

export function setLocale(locale: Locale): void {
  current = locale;
  document.documentElement.lang = locale;
}

export function getLocale(): Locale {
  return current;
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const template = catalogs[current][key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`));
}

/** Look up a dynamic key (e.g. error codes from the API) with a safe fallback. */
export function tOr(key: string, fallback: string): string {
  return key in catalogs[current] ? catalogs[current][key as MessageKey] : fallback;
}

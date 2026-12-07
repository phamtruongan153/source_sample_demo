"""Version-controlled permission catalogue.

Codes follow `<resource>:<action>` and MUST match the API guards. Admins can
only attach these codes to roles; they cannot invent new ones.
"""

PERMISSIONS: dict[str, str] = {
    "users:read": "Xem danh sách và chi tiết người dùng",
    "users:create": "Tạo người dùng",
    "users:update": "Cập nhật hồ sơ và vai trò người dùng",
    "users:disable": "Khóa / mở khóa người dùng",
    "roles:read": "Xem vai trò và quyền",
    "roles:manage": "Tạo, sửa, xóa vai trò và gán quyền",
    "audit:read": "Xem nhật ký kiểm toán",
    "settings:read": "Xem cấu hình hệ thống",
    "settings:update": "Cập nhật cấu hình hệ thống",
    "sample:read": "Xem sản phẩm mẫu",
    "sample:create": "Tạo sản phẩm mẫu",
    "sample:update": "Cập nhật sản phẩm mẫu",
    "sample:delete": "Xóa sản phẩm mẫu",
}

ADMIN_ROLE_CODE = "admin"

# System roles are seeded, read-only from the API and always kept in sync.
SYSTEM_ROLES: dict[str, dict[str, object]] = {
    ADMIN_ROLE_CODE: {
        "name": "Quản trị hệ thống",
        "description": "Toàn quyền hệ thống (vai trò hệ thống, không chỉnh sửa được)",
        "permissions": sorted(PERMISSIONS),
    },
}

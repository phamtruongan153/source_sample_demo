import { LayoutDashboard, Package, ScrollText, Settings, ShieldCheck, Users } from "lucide-react";
import type { ComponentType } from "react";

import { t, type MessageKey } from "@/lib/i18n";

export interface NavEntry {
  to: string;
  labelKey: MessageKey;
  description: string;
  icon: ComponentType<{ className?: string }>;
  /** Permission needed to see the entry (UX only; the API enforces it). */
  permission?: string;
}

export const NAVIGATION: NavEntry[] = [
  { to: "/", labelKey: "nav.dashboard", description: "", icon: LayoutDashboard },
  {
    to: "/sample/products",
    labelKey: "nav.products",
    description: "CRUD mẫu: tìm kiếm, phân trang, audit",
    icon: Package,
    permission: "sample:read",
  },
  {
    to: "/users",
    labelKey: "nav.users",
    description: "Tạo, khóa và gán vai trò cho người dùng",
    icon: Users,
    permission: "users:read",
  },
  {
    to: "/roles",
    labelKey: "nav.roles",
    description: "Vai trò và ma trận quyền",
    icon: ShieldCheck,
    permission: "roles:read",
  },
  {
    to: "/audit-logs",
    labelKey: "nav.audit",
    description: "Truy vết thao tác và sự kiện bảo mật",
    icon: ScrollText,
    permission: "audit:read",
  },
  {
    to: "/settings",
    labelKey: "nav.settings",
    description: "Cấu hình runtime không bí mật",
    icon: Settings,
    permission: "settings:read",
  },
];

export function visibleNavigation(can: (code: string) => boolean) {
  return NAVIGATION.filter((entry) => !entry.permission || can(entry.permission)).map((entry) => ({
    ...entry,
    label: t(entry.labelKey),
  }));
}

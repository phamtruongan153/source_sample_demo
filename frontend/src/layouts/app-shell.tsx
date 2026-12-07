import { Link } from "@tanstack/react-router";
import { LogOut, Menu, UserRound, X } from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

export interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export interface ShellUser {
  fullName: string;
  email: string;
}

interface AppShellProps {
  appName: string;
  navigation: NavItem[];
  user: ShellUser;
  onLogout: () => void;
  profileHref: string;
  children: ReactNode;
}

/**
 * Authenticated layout: sidebar navigation, header with user menu, content.
 * It receives navigation/user/callbacks from the app composition and never
 * imports a feature directly.
 */
export function AppShell({
  appName,
  navigation,
  user,
  onLogout,
  profileHref,
  children,
}: AppShellProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <a
        href="#main"
        className="bg-primary text-primary-foreground sr-only z-50 rounded p-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t("common.skipToContent")}
      </a>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setOpen(false)}
          aria-hidden
        />
      )}
      <aside
        className={cn(
          "bg-surface fixed inset-y-0 left-0 z-40 w-64 -translate-x-full border-r transition-transform lg:static lg:translate-x-0",
          open && "translate-x-0",
        )}
      >
        <div className="flex h-14 items-center justify-between border-b px-4">
          <span className="truncate font-semibold">{appName}</span>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={t("common.closeMenu")}
            onClick={() => setOpen(false)}
          >
            <X />
          </Button>
        </div>
        <nav aria-label="Main" className="space-y-1 p-3">
          {navigation.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              onClick={() => setOpen(false)}
              activeOptions={{ exact: to === "/" }}
              className="text-muted-foreground hover:bg-muted hover:text-foreground flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium"
              activeProps={{ className: "bg-primary/10 !text-primary", "aria-current": "page" }}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="bg-surface sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b px-4">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={t("common.menu")}
            onClick={() => setOpen(true)}
          >
            <Menu />
          </Button>
          <div className="ml-auto flex items-center gap-2">
            <Link
              to={profileHref}
              className="hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1.5 text-sm"
            >
              <UserRound className="size-4" aria-hidden />
              <span className="hidden sm:inline">{user.fullName}</span>
              <span className="sr-only">{t("nav.profile")}</span>
            </Link>
            <Button variant="ghost" size="sm" onClick={onLogout} aria-label={t("nav.logout")}>
              <LogOut />
              <span className="hidden sm:inline">{t("nav.logout")}</span>
            </Button>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}

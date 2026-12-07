/**
 * Route composition. Pages live in features; this file wires them to URLs,
 * URL search state, authentication and permission guards.
 */
import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Toaster } from "sonner";
import { z } from "zod";

import { visibleNavigation } from "@/app/navigation";
import { safeRedirect } from "@/app/safe-redirect";
import { ErrorState, ForbiddenState, NotFoundState } from "@/components/states";
import { AuditLogsPage, auditSearchSchema } from "@/features/audit";
import {
  ForgotPasswordPage,
  LoginPage,
  ProfilePage,
  ResetPasswordPage,
  sessionQueryOptions,
  useLogout,
  useSession,
} from "@/features/auth";
import { DashboardPage } from "@/features/dashboard";
import { RoleDetailPage, RolesListPage } from "@/features/roles";
import {
  ProductCreatePage,
  ProductDetailPage,
  ProductEditPage,
  ProductListPage,
  productListSearchSchema,
} from "@/features/sample";
import { SettingsPage, usePublicSettings } from "@/features/settings";
import { UsersListPage, userListSearchSchema } from "@/features/users";
import { AppShell } from "@/layouts/app-shell";
import { AuthLayout } from "@/layouts/auth-layout";
import { errorMessage } from "@/lib/form-errors";
import { setLocale } from "@/lib/i18n";

export interface RouterContext {
  queryClient: QueryClient;
}

function RootComponent() {
  const settings = usePublicSettings();
  useEffect(() => {
    setLocale(settings.default_locale === "en" ? "en" : "vi");
    document.title = settings.display_name;
  }, [settings.default_locale, settings.display_name]);
  return (
    <>
      <Outlet />
      <Toaster richColors position="top-right" closeButton />
    </>
  );
}

/** Unexpected failure while loading a route (e.g. API unreachable). */
function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="p-6">
      <ErrorState
        message={errorMessage(error)}
        onRetry={() => {
          reset();
          void router.invalidate();
        }}
      />
    </div>
  );
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootComponent,
  notFoundComponent: NotFoundState,
  errorComponent: RouteError,
});

// ---- Public (signed-out) area -------------------------------------------------
const authLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "auth",
  beforeLoad: async ({ context }) => {
    const user = await context.queryClient.ensureQueryData(sessionQueryOptions);
    if (user) throw redirect({ to: "/" });
  },
  component: function AuthLayoutRoute() {
    const { display_name } = usePublicSettings();
    return (
      <AuthLayout appName={display_name}>
        <Outlet />
      </AuthLayout>
    );
  },
});

const loginRoute = createRoute({
  getParentRoute: () => authLayoutRoute,
  path: "/login",
  validateSearch: z.object({ redirect: z.string().optional().catch(undefined) }),
  component: function LoginRoute() {
    const { redirect: target } = loginRoute.useSearch();
    const navigate = useNavigate();
    return <LoginPage onLoggedIn={() => navigate({ to: safeRedirect(target) })} />;
  },
});

const forgotPasswordRoute = createRoute({
  getParentRoute: () => authLayoutRoute,
  path: "/forgot-password",
  component: ForgotPasswordPage,
});

const resetPasswordRoute = createRoute({
  getParentRoute: () => authLayoutRoute,
  path: "/reset-password",
  validateSearch: z.object({ token: z.string().optional().catch(undefined) }),
  component: function ResetPasswordRoute() {
    const { token } = resetPasswordRoute.useSearch();
    const navigate = useNavigate();
    return <ResetPasswordPage token={token} onDone={() => navigate({ to: "/login" })} />;
  },
});

// ---- Authenticated area ---------------------------------------------------------
const appLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  beforeLoad: async ({ context, location }) => {
    const user = await context.queryClient.ensureQueryData(sessionQueryOptions);
    if (!user) throw redirect({ to: "/login", search: { redirect: location.href } });
  },
  component: function AppLayoutRoute() {
    const { user, can } = useSession();
    const { display_name } = usePublicSettings();
    const logout = useLogout();
    const navigate = useNavigate();
    if (!user) return null;
    return (
      <AppShell
        appName={display_name}
        navigation={visibleNavigation(can)}
        user={{ fullName: user.full_name, email: user.email }}
        profileHref="/profile"
        onLogout={() => logout.mutate(undefined, { onSettled: () => navigate({ to: "/login" }) })}
      >
        <Outlet />
      </AppShell>
    );
  },
});

/** Renders the 403 state when the current user lacks `permission` (UX guard). */
function RequirePermission({ permission, children }: { permission: string; children: ReactNode }) {
  const { can } = useSession();
  return can(permission) ? children : <ForbiddenState />;
}

const dashboardRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/",
  component: function DashboardRoute() {
    const { user, can } = useSession();
    const shortcuts = visibleNavigation(can).filter((entry) => entry.to !== "/");
    return <DashboardPage userName={user?.full_name ?? ""} shortcuts={shortcuts} />;
  },
});

const profileRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/profile",
  component: ProfilePage,
});

const productsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/sample/products",
  validateSearch: productListSearchSchema,
  component: function ProductsRoute() {
    const search = productsRoute.useSearch();
    const navigate = productsRoute.useNavigate();
    return (
      <RequirePermission permission="sample:read">
        <ProductListPage
          search={search}
          onSearchChange={(next) => navigate({ search: next, replace: true })}
        />
      </RequirePermission>
    );
  },
});

const productCreateRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/sample/products/new",
  component: () => (
    <RequirePermission permission="sample:create">
      <ProductCreatePage />
    </RequirePermission>
  ),
});

const productDetailRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/sample/products/$productId",
  component: function ProductDetailRoute() {
    const { productId } = productDetailRoute.useParams();
    return (
      <RequirePermission permission="sample:read">
        <ProductDetailPage productId={productId} />
      </RequirePermission>
    );
  },
});

const productEditRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/sample/products/$productId/edit",
  component: function ProductEditRoute() {
    const { productId } = productEditRoute.useParams();
    return (
      <RequirePermission permission="sample:update">
        <ProductEditPage productId={productId} />
      </RequirePermission>
    );
  },
});

const usersRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/users",
  validateSearch: userListSearchSchema,
  component: function UsersRoute() {
    const search = usersRoute.useSearch();
    const navigate = usersRoute.useNavigate();
    return (
      <RequirePermission permission="users:read">
        <UsersListPage
          search={search}
          onSearchChange={(next) => navigate({ search: next, replace: true })}
        />
      </RequirePermission>
    );
  },
});

const rolesRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/roles",
  component: () => (
    <RequirePermission permission="roles:read">
      <RolesListPage />
    </RequirePermission>
  ),
});

const roleDetailRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/roles/$roleId",
  component: function RoleDetailRoute() {
    const { roleId } = roleDetailRoute.useParams();
    return (
      <RequirePermission permission="roles:read">
        <RoleDetailPage roleId={roleId} />
      </RequirePermission>
    );
  },
});

const auditRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/audit-logs",
  validateSearch: auditSearchSchema,
  component: function AuditRoute() {
    const search = auditRoute.useSearch();
    const navigate = auditRoute.useNavigate();
    return (
      <RequirePermission permission="audit:read">
        <AuditLogsPage
          search={search}
          onSearchChange={(next) => navigate({ search: next, replace: true })}
        />
      </RequirePermission>
    );
  },
});

const settingsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/settings",
  component: () => (
    <RequirePermission permission="settings:read">
      <SettingsPage />
    </RequirePermission>
  ),
});

const routeTree = rootRoute.addChildren([
  authLayoutRoute.addChildren([loginRoute, forgotPasswordRoute, resetPasswordRoute]),
  appLayoutRoute.addChildren([
    dashboardRoute,
    profileRoute,
    productsRoute,
    productCreateRoute,
    productDetailRoute,
    productEditRoute,
    usersRoute,
    rolesRoute,
    roleDetailRoute,
    auditRoute,
    settingsRoute,
  ]),
]);

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    scrollRestoration: true,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}

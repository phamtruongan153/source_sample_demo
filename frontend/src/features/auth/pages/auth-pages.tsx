import { Link } from "@tanstack/react-router";
import { useEffect } from "react";

import { PageHeader } from "@/components/page-header";
import { Badge, Card, CardBody, CardHeader } from "@/components/ui/card";
import { LoginForm } from "@/features/auth/components/login-form";
import {
  ChangePasswordForm,
  ForgotPasswordForm,
  ResetPasswordForm,
} from "@/features/auth/components/password-forms";
import { useSession } from "@/features/auth/hooks/use-session";

export function LoginPage({ onLoggedIn }: { onLoggedIn: () => void }) {
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Đăng nhập</h1>
      <LoginForm onSuccess={onLoggedIn} />
      <p className="mt-4 text-center text-sm">
        <Link to="/forgot-password" className="text-primary hover:underline">
          Quên mật khẩu?
        </Link>
      </p>
    </>
  );
}

export function ForgotPasswordPage() {
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Quên mật khẩu</h1>
      <p className="text-muted-foreground mb-4 text-sm">
        Nhập email để nhận liên kết đặt lại mật khẩu.
      </p>
      <ForgotPasswordForm />
      <p className="mt-4 text-center text-sm">
        <Link to="/login" className="text-primary hover:underline">
          Quay lại đăng nhập
        </Link>
      </p>
    </>
  );
}

export function ResetPasswordPage({
  token,
  onDone,
}: {
  token: string | undefined;
  onDone: () => void;
}) {
  // Remove the one-time token from the address bar/history as soon as it is read.
  useEffect(() => {
    if (token) window.history.replaceState(null, "", window.location.pathname);
  }, [token]);

  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Đặt lại mật khẩu</h1>
      {token ? (
        <ResetPasswordForm token={token} onSuccess={onDone} />
      ) : (
        <p role="alert" className="text-danger text-sm">
          Liên kết không hợp lệ. Vui lòng yêu cầu liên kết mới.
        </p>
      )}
      <p className="mt-4 text-center text-sm">
        <Link to="/login" className="text-primary hover:underline">
          Quay lại đăng nhập
        </Link>
      </p>
    </>
  );
}

export function ProfilePage() {
  const { user } = useSession();
  if (!user) return null;
  return (
    <>
      <PageHeader title="Hồ sơ của tôi" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="font-semibold">Thông tin tài khoản</h2>
          </CardHeader>
          <CardBody>
            <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
              <dt className="text-muted-foreground">Họ tên</dt>
              <dd>{user.full_name}</dd>
              <dt className="text-muted-foreground">Email</dt>
              <dd>{user.email}</dd>
              <dt className="text-muted-foreground">Vai trò</dt>
              <dd className="flex flex-wrap gap-1">
                {user.roles.length
                  ? user.roles.map((r) => <Badge key={r.id}>{r.name}</Badge>)
                  : "—"}
              </dd>
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <h2 className="font-semibold">Đổi mật khẩu</h2>
          </CardHeader>
          <CardBody>
            <ChangePasswordForm />
          </CardBody>
        </Card>
      </div>
    </>
  );
}

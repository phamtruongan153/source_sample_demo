import type { ReactNode } from "react";

/** Centered card layout for unauthenticated pages (login, password reset). */
export function AuthLayout({ appName, children }: { appName: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <p className="text-primary mb-6 text-center text-lg font-semibold">{appName}</p>
        <div className="bg-surface rounded-lg border p-6 shadow-sm">{children}</div>
      </div>
    </div>
  );
}

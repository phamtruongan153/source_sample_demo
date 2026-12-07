import { Link } from "@tanstack/react-router";
import type { ComponentType } from "react";

import { PageHeader } from "@/components/page-header";
import { Card, CardBody } from "@/components/ui/card";

export interface DashboardShortcut {
  to: string;
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
}

/**
 * Landing page. Shows permission-filtered shortcuts only — no fabricated
 * metrics. Projects add real KPIs once a data source exists.
 */
export function DashboardPage({
  userName,
  shortcuts,
}: {
  userName: string;
  shortcuts: DashboardShortcut[];
}) {
  return (
    <>
      <PageHeader title={`Xin chào, ${userName}`} description="Chọn một chức năng để bắt đầu." />
      {shortcuts.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Tài khoản của bạn chưa được gán quyền nào. Liên hệ quản trị viên.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shortcuts.map(({ to, label, description, icon: Icon }) => (
            <Link key={to} to={to} className="group rounded-lg">
              <Card className="group-hover:border-primary h-full transition-colors">
                <CardBody className="flex gap-4">
                  <Icon className="text-primary size-6 shrink-0" />
                  <div>
                    <h2 className="font-semibold">{label}</h2>
                    <p className="text-muted-foreground mt-1 text-sm">{description}</p>
                  </div>
                </CardBody>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

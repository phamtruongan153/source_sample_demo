import { Link } from "@tanstack/react-router";
import { AlertTriangle, Inbox, Lock, SearchX } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { t } from "@/lib/i18n";

function StateShell({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <div className="bg-muted text-muted-foreground rounded-full p-3 [&_svg]:size-6">{icon}</div>
      <h2 className="text-base font-semibold">{title}</h2>
      {body && <p className="text-muted-foreground max-w-md text-sm">{body}</p>}
      {action}
    </div>
  );
}

export function LoadingState({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-4" role="status" aria-label={t("common.loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-9 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <StateShell
      icon={<Inbox />}
      title={title ?? t("common.emptyTitle")}
      body={description}
      action={action}
    />
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert">
      <StateShell
        icon={<AlertTriangle />}
        title={t("common.errorTitle")}
        body={message}
        action={
          onRetry && (
            <Button variant="outline" onClick={onRetry}>
              {t("common.retry")}
            </Button>
          )
        }
      />
    </div>
  );
}

export function ForbiddenState() {
  return (
    <StateShell
      icon={<Lock />}
      title={t("state.forbiddenTitle")}
      body={t("state.forbiddenBody")}
      action={
        <Button asChild variant="outline">
          <Link to="/">{t("state.goHome")}</Link>
        </Button>
      }
    />
  );
}

export function NotFoundState() {
  return (
    <StateShell
      icon={<SearchX />}
      title={t("state.notFoundTitle")}
      body={t("state.notFoundBody")}
      action={
        <Button asChild variant="outline">
          <Link to="/">{t("state.goHome")}</Link>
        </Button>
      }
    />
  );
}

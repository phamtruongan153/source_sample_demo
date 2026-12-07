import { Eye } from "lucide-react";
import { useState } from "react";

import { DataTable, type Column } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { usePublicSettings } from "@/features/settings";
import {
  PAGE_SIZE,
  useAuditLogs,
  type AuditLog,
  type AuditSearch,
} from "@/features/audit/api/audit-api";
import { errorMessage } from "@/lib/form-errors";
import { formatDateTime, timeZoneLabel } from "@/lib/format";
import { t } from "@/lib/i18n";

const OUTCOME_TONE = { success: "success", failure: "danger", denied: "danger" } as const;

interface AuditLogsPageProps {
  search: AuditSearch;
  onSearchChange: (next: AuditSearch) => void;
}

/** Read-only journal. There is intentionally no edit/delete UI or API. */
export function AuditLogsPage({ search, onSearchChange }: AuditLogsPageProps) {
  const { default_timezone } = usePublicSettings();
  const query = useAuditLogs(search);
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const tz = timeZoneLabel(default_timezone);
  const update = (patch: Partial<AuditSearch>) => onSearchChange({ ...search, ...patch, page: 1 });

  const columns: Column<AuditLog>[] = [
    {
      id: "time",
      header: `Thời điểm (${tz})`,
      cell: (e) => formatDateTime(e.occurred_at, default_timezone),
    },
    { id: "actor", header: "Người thực hiện", cell: (e) => e.actor_email ?? "—" },
    { id: "action", header: "Hành động", cell: (e) => <code className="text-xs">{e.action}</code> },
    {
      id: "resource",
      header: "Đối tượng",
      cell: (e) => `${e.resource_type}${e.resource_id ? ` · ${e.resource_id.slice(0, 8)}` : ""}`,
    },
    {
      id: "outcome",
      header: "Kết quả",
      cell: (e) => <Badge tone={OUTCOME_TONE[e.outcome]}>{e.outcome}</Badge>,
    },
    {
      id: "view",
      header: t("common.actions"),
      className: "text-right",
      cell: (e) => (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Xem chi tiết"
          onClick={() => setSelected(e)}
        >
          <Eye />
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Nhật ký kiểm toán"
        description="Ghi nhận đăng nhập, thay đổi người dùng/vai trò/cấu hình và dữ liệu mẫu. Chỉ đọc."
      />
      <DataTable
        caption="Nhật ký kiểm toán"
        columns={columns}
        rows={query.data?.data}
        rowKey={(e) => e.id}
        isLoading={query.isPending}
        error={query.isError ? errorMessage(query.error) : null}
        onRetry={() => query.refetch()}
        pagination={{
          page: search.page,
          pageSize: PAGE_SIZE,
          total: query.data?.pagination.total ?? 0,
        }}
        onPageChange={(page) => onSearchChange({ ...search, page })}
        toolbar={
          <>
            <Input
              aria-label="Hành động"
              placeholder="Hành động, vd. auth.login"
              className="w-56"
              defaultValue={search.action}
              onBlur={(e) => update({ action: e.target.value || undefined })}
            />
            <Input
              aria-label="Loại đối tượng"
              placeholder="Loại, vd. user"
              className="w-40"
              defaultValue={search.resource_type}
              onBlur={(e) => update({ resource_type: e.target.value || undefined })}
            />
            <Select
              aria-label="Kết quả"
              className="w-auto"
              value={search.outcome ?? ""}
              onChange={(e) =>
                update({ outcome: (e.target.value || undefined) as AuditSearch["outcome"] })
              }
            >
              <option value="">{t("common.all")}</option>
              <option value="success">success</option>
              <option value="failure">failure</option>
              <option value="denied">denied</option>
            </Select>
            <Input
              type="date"
              aria-label="Từ ngày"
              className="w-auto"
              value={search.occurred_from ?? ""}
              onChange={(e) => update({ occurred_from: e.target.value || undefined })}
            />
            <Input
              type="date"
              aria-label="Đến ngày"
              className="w-auto"
              value={search.occurred_to ?? ""}
              onChange={(e) => update({ occurred_to: e.target.value || undefined })}
            />
          </>
        }
      />
      <Dialog
        open={selected !== null}
        onOpenChange={(open) => !open && setSelected(null)}
        title="Chi tiết sự kiện"
        className="max-w-2xl"
      >
        {selected && (
          <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[9rem_1fr]">
            <dt className="text-muted-foreground">Thời điểm ({tz})</dt>
            <dd>{formatDateTime(selected.occurred_at, default_timezone)}</dd>
            <dt className="text-muted-foreground">Người thực hiện</dt>
            <dd>{selected.actor_email ?? "—"}</dd>
            <dt className="text-muted-foreground">Hành động</dt>
            <dd>
              <code>{selected.action}</code>
            </dd>
            <dt className="text-muted-foreground">Đối tượng</dt>
            <dd className="break-all">
              {selected.resource_type} {selected.resource_id}
            </dd>
            <dt className="text-muted-foreground">Request ID</dt>
            <dd className="break-all">
              <code>{selected.request_id ?? "—"}</code>
            </dd>
            <dt className="text-muted-foreground">Dữ liệu (đã ẩn bí mật)</dt>
            <dd>
              <pre className="bg-muted max-h-64 overflow-auto rounded-md p-3 text-xs">
                {JSON.stringify(selected.metadata_redacted, null, 2)}
              </pre>
            </dd>
          </dl>
        )}
      </Dialog>
    </>
  );
}

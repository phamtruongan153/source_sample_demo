import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

export interface Column<Row> {
  id: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** When set, the header becomes a sort toggle for this server-side sort key. */
  sortKey?: string;
  className?: string;
}

export interface PaginationState {
  page: number;
  pageSize: number;
  total: number;
}

interface DataTableProps<Row> {
  columns: Column<Row>[];
  rows: Row[] | undefined;
  rowKey: (row: Row) => string;
  isLoading: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** Current sort in API format: `field` or `-field`. */
  sort?: string;
  onSortChange?: (sort: string) => void;
  pagination?: PaginationState;
  onPageChange?: (page: number) => void;
  empty?: ReactNode;
  toolbar?: ReactNode;
  caption: string;
}

/** Server-driven table: sort/pagination are delegated to the caller (URL state). */
export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  isLoading,
  error,
  onRetry,
  sort,
  onSortChange,
  pagination,
  onPageChange,
  empty,
  toolbar,
  caption,
}: DataTableProps<Row>) {
  let body: ReactNode;
  if (isLoading) body = <LoadingState />;
  else if (error) body = <ErrorState message={error} onRetry={onRetry} />;
  else if (!rows || rows.length === 0) body = empty ?? <EmptyState />;
  else
    body = (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-muted/60 text-muted-foreground text-left">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  className={cn("px-4 py-2.5 font-medium", column.className)}
                >
                  {column.sortKey && onSortChange ? (
                    <SortButton column={column} sort={sort} onSortChange={onSortChange} />
                  ) : (
                    column.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className="hover:bg-muted/40 border-t">
                {columns.map((column) => (
                  <td key={column.id} className={cn("px-4 py-2.5 align-middle", column.className)}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  return (
    <Card>
      {toolbar && <div className="flex flex-wrap items-center gap-2 border-b p-3">{toolbar}</div>}
      {body}
      {pagination && onPageChange && pagination.total > 0 && !error && (
        <Pagination {...pagination} onPageChange={onPageChange} />
      )}
    </Card>
  );
}

function SortButton<Row>({
  column,
  sort,
  onSortChange,
}: {
  column: Column<Row>;
  sort?: string;
  onSortChange: (sort: string) => void;
}) {
  const key = column.sortKey as string;
  const active = sort === key || sort === `-${key}`;
  const descending = sort === `-${key}`;
  const Icon = !active ? ArrowUpDown : descending ? ArrowDown : ArrowUp;
  return (
    <button
      type="button"
      className="hover:text-foreground inline-flex items-center gap-1"
      onClick={() => onSortChange(active && !descending ? `-${key}` : key)}
      aria-sort={active ? (descending ? "descending" : "ascending") : "none"}
    >
      {column.header}
      <Icon className="size-3.5" aria-hidden />
    </button>
  );
}

function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
}: PaginationState & { onPageChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="text-muted-foreground flex items-center justify-between gap-2 border-t px-4 py-3 text-sm">
      <span>{t("common.pageOf", { page, pages, total })}</span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          {t("common.previous")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          {t("common.next")}
        </Button>
      </div>
    </div>
  );
}

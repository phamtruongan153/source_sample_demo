import { Link } from "@tanstack/react-router";
import { Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";

import { DataTable, type Column } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { useSession } from "@/features/auth";
import {
  PAGE_SIZE,
  useProducts,
  type Product,
  type ProductListSearch,
} from "@/features/sample/api/products-api";
import { ProductStatusBadge } from "@/features/sample/components/product-status-badge";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { errorMessage } from "@/lib/form-errors";
import { formatMoney } from "@/lib/format";
import { t } from "@/lib/i18n";

interface ProductListPageProps {
  search: ProductListSearch;
  onSearchChange: (next: ProductListSearch) => void;
}

/** Filters, sort and page live in the URL (owned by the router composition). */
export function ProductListPage({ search, onSearchChange }: ProductListPageProps) {
  const { can } = useSession();
  const query = useProducts(search);
  const [term, setTerm] = useState(search.q ?? "");
  const debounced = useDebouncedValue(term);

  useEffect(() => {
    if ((debounced || undefined) !== search.q)
      onSearchChange({ ...search, q: debounced || undefined, page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to the debounced term
  }, [debounced]);

  const columns: Column<Product>[] = [
    {
      id: "sku",
      header: "SKU",
      sortKey: "sku",
      cell: (p) => (
        <Link
          to="/sample/products/$productId"
          params={{ productId: p.id }}
          className="text-primary font-medium hover:underline"
        >
          {p.sku}
        </Link>
      ),
    },
    { id: "name", header: "Tên", sortKey: "name", cell: (p) => p.name },
    {
      id: "price",
      header: "Giá",
      sortKey: "price",
      className: "text-right",
      cell: (p) => formatMoney(p.price),
    },
    { id: "status", header: "Trạng thái", cell: (p) => <ProductStatusBadge status={p.status} /> },
  ];

  const createButton = can("sample:create") && (
    <Button asChild>
      <Link to="/sample/products/new">
        <Plus /> {t("common.create")}
      </Link>
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Sản phẩm mẫu"
        description="Module tham chiếu cho CRUD chuẩn: tìm kiếm, sắp xếp, phân trang phía server, phân quyền và audit."
        actions={createButton}
      />
      <DataTable
        caption="Danh sách sản phẩm"
        columns={columns}
        rows={query.data?.data}
        rowKey={(p) => p.id}
        isLoading={query.isPending}
        error={query.isError ? errorMessage(query.error) : null}
        onRetry={() => query.refetch()}
        sort={search.sort}
        onSortChange={(sort) =>
          onSearchChange({ ...search, sort: sort as ProductListSearch["sort"], page: 1 })
        }
        pagination={{
          page: search.page,
          pageSize: PAGE_SIZE,
          total: query.data?.pagination.total ?? 0,
        }}
        onPageChange={(page) => onSearchChange({ ...search, page })}
        toolbar={
          <>
            <div className="relative min-w-48 flex-1">
              <Search
                className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2"
                aria-hidden
              />
              <Input
                aria-label="Tìm theo SKU hoặc tên"
                placeholder="Tìm theo SKU hoặc tên…"
                className="pl-9"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
            </div>
            <Select
              aria-label="Lọc trạng thái"
              className="w-auto"
              value={search.status ?? ""}
              onChange={(e) =>
                onSearchChange({
                  ...search,
                  status: (e.target.value || undefined) as ProductListSearch["status"],
                  page: 1,
                })
              }
            >
              <option value="">{t("common.all")}</option>
              <option value="active">Đang kinh doanh</option>
              <option value="inactive">Ngừng kinh doanh</option>
            </Select>
          </>
        }
        empty={
          <EmptyState
            title={search.q || search.status ? "Không có sản phẩm phù hợp" : "Chưa có sản phẩm"}
            description={
              search.q || search.status
                ? "Thử thay đổi bộ lọc."
                : "Tạo sản phẩm đầu tiên để bắt đầu."
            }
            action={!(search.q || search.status) && createButton}
          />
        }
      />
    </>
  );
}

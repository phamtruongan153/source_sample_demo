import { Link, useNavigate } from "@tanstack/react-router";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { isApiError } from "@/api";
import { PageHeader } from "@/components/page-header";
import { ErrorState, LoadingState, NotFoundState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useSession } from "@/features/auth";
import { usePublicSettings } from "@/features/settings";
import {
  useCreateProduct,
  useDeleteProduct,
  useProduct,
  useUpdateProduct,
} from "@/features/sample/api/products-api";
import { ProductForm } from "@/features/sample/components/product-form";
import { ProductStatusBadge } from "@/features/sample/components/product-status-badge";
import { errorMessage } from "@/lib/form-errors";
import { formatDateTime, formatMoney, timeZoneLabel } from "@/lib/format";
import { t } from "@/lib/i18n";

const backToList = (
  <Link to="/sample/products" className="hover:underline">
    ← Sản phẩm mẫu
  </Link>
);

export function ProductCreatePage() {
  const navigate = useNavigate();
  const create = useCreateProduct();
  return (
    <>
      <PageHeader title="Tạo sản phẩm" breadcrumb={backToList} />
      <Card>
        <CardBody>
          <ProductForm
            submitLabel={t("common.create")}
            onCancel={() => navigate({ to: "/sample/products" })}
            onSubmit={async (values) => {
              const product = await create.mutateAsync({
                ...values,
                description: values.description || null,
              });
              toast.success(`Đã tạo sản phẩm ${product.sku}`);
              await navigate({
                to: "/sample/products/$productId",
                params: { productId: product.id },
              });
            }}
          />
        </CardBody>
      </Card>
    </>
  );
}

export function ProductEditPage({ productId }: { productId: string }) {
  const navigate = useNavigate();
  const query = useProduct(productId);
  const update = useUpdateProduct(productId);
  if (query.isPending) return <LoadingState />;
  if (query.isError) {
    return isApiError(query.error, 404) ? (
      <NotFoundState />
    ) : (
      <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
    );
  }
  const product = query.data;
  return (
    <>
      <PageHeader title={`Sửa ${product.sku}`} breadcrumb={backToList} />
      <Card>
        <CardBody>
          <ProductForm
            submitLabel={t("common.save")}
            defaultValues={{ ...product, description: product.description ?? "" }}
            onCancel={() => navigate({ to: "/sample/products/$productId", params: { productId } })}
            onSubmit={async (values) => {
              try {
                await update.mutateAsync({
                  ...values,
                  description: values.description || null,
                  version: product.version,
                });
              } catch (error) {
                // Concurrent edit: refresh so the user sees the latest version.
                if (isApiError(error, 409) && error.code === "STALE_VERSION") await query.refetch();
                throw error;
              }
              toast.success(t("common.saved"));
              await navigate({ to: "/sample/products/$productId", params: { productId } });
            }}
          />
        </CardBody>
      </Card>
    </>
  );
}

export function ProductDetailPage({ productId }: { productId: string }) {
  const navigate = useNavigate();
  const { can } = useSession();
  const { default_timezone } = usePublicSettings();
  const query = useProduct(productId);
  const remove = useDeleteProduct();
  const [confirmOpen, setConfirmOpen] = useState(false);

  if (query.isPending) return <LoadingState />;
  if (query.isError) {
    return isApiError(query.error, 404) ? (
      <NotFoundState />
    ) : (
      <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
    );
  }
  const product = query.data;
  const tz = timeZoneLabel(default_timezone);

  return (
    <>
      <PageHeader
        title={product.name}
        description={`SKU ${product.sku}`}
        breadcrumb={backToList}
        actions={
          <>
            {can("sample:update") && (
              <Button asChild variant="outline">
                <Link to="/sample/products/$productId/edit" params={{ productId }}>
                  <Pencil /> {t("common.edit")}
                </Link>
              </Button>
            )}
            {can("sample:delete") && (
              <Button
                variant="danger"
                onClick={() => setConfirmOpen(true)}
                disabled={product.status === "active"}
                title={
                  product.status === "active"
                    ? "Chỉ xóa được sản phẩm đã ngừng kinh doanh"
                    : undefined
                }
              >
                <Trash2 /> {t("common.delete")}
              </Button>
            )}
          </>
        }
      />
      <Card>
        <CardBody>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted-foreground">Trạng thái</dt>
            <dd>
              <ProductStatusBadge status={product.status} />
            </dd>
            <dt className="text-muted-foreground">Giá</dt>
            <dd>{formatMoney(product.price)}</dd>
            <dt className="text-muted-foreground">Mô tả</dt>
            <dd className="whitespace-pre-wrap">{product.description || "—"}</dd>
            <dt className="text-muted-foreground">Tạo lúc ({tz})</dt>
            <dd>{formatDateTime(product.created_at, default_timezone)}</dd>
            <dt className="text-muted-foreground">Cập nhật ({tz})</dt>
            <dd>
              {formatDateTime(product.updated_at, default_timezone)} · phiên bản {product.version}
            </dd>
          </dl>
        </CardBody>
      </Card>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        destructive
        title="Xóa sản phẩm?"
        description={`Sản phẩm ${product.sku} — ${product.name} sẽ bị xóa vĩnh viễn.`}
        confirmLabel={t("common.delete")}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(productId);
            toast.success(`Đã xóa ${product.sku}`);
            await navigate({ to: "/sample/products" });
          } catch (error) {
            toast.error(errorMessage(error));
            throw error;
          }
        }}
      />
    </>
  );
}

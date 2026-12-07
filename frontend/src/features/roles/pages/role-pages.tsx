import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "@tanstack/react-router";
import { Lock, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { isApiError } from "@/api";
import { DataTable, type Column } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { ErrorState, LoadingState, NotFoundState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { useSession } from "@/features/auth";
import {
  useCreateRole,
  useDeleteRole,
  usePermissions,
  useRole,
  useRoles,
  useSetRolePermissions,
  useUpdateRole,
  type Role,
} from "@/features/roles/api/roles-api";
import { PermissionMatrix } from "@/features/roles/components/permission-matrix";
import { applyServerErrors, errorMessage } from "@/lib/form-errors";
import { t } from "@/lib/i18n";

const roleSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[a-zA-Z][a-zA-Z0-9_-]{1,49}$/, "2–50 ký tự: chữ, số, _ hoặc -, bắt đầu bằng chữ"),
  name: z.string().trim().min(1, "Vui lòng nhập tên").max(100),
  description: z.string().max(500),
});
type RoleValues = z.infer<typeof roleSchema>;

function CreateRoleDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const create = useCreateRole();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RoleValues>({
    resolver: zodResolver(roleSchema),
    defaultValues: { code: "", name: "", description: "" },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Tạo vai trò">
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (values) => {
          setFormError(null);
          try {
            const role = await create.mutateAsync({ ...values, permission_codes: [] });
            toast.success(`Đã tạo vai trò ${role.name}`);
            onOpenChange(false);
            await navigate({ to: "/roles/$roleId", params: { roleId: role.id } });
          } catch (error) {
            setFormError(applyServerErrors(error, setError, ["code", "name", "description"]));
          }
        })}
      >
        {formError && (
          <p role="alert" className="text-danger text-sm">
            {formError}
          </p>
        )}
        <FormField label="Mã vai trò" required error={errors.code?.message}>
          {(field) => <Input {...field} {...register("code")} />}
        </FormField>
        <FormField label="Tên vai trò" required error={errors.name?.message}>
          {(field) => <Input {...field} {...register("name")} />}
        </FormField>
        <FormField label="Mô tả" error={errors.description?.message}>
          {(field) => <Textarea {...field} {...register("description")} />}
        </FormField>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {t("common.create")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function RolesListPage() {
  const { can } = useSession();
  const query = useRoles();
  const remove = useDeleteRole();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Role | null>(null);

  const columns: Column<Role>[] = [
    {
      id: "name",
      header: "Vai trò",
      cell: (r) => (
        <Link
          to="/roles/$roleId"
          params={{ roleId: r.id }}
          className="text-primary font-medium hover:underline"
        >
          {r.name}
        </Link>
      ),
    },
    { id: "code", header: "Mã", cell: (r) => <code className="text-xs">{r.code}</code> },
    { id: "perms", header: "Số quyền", cell: (r) => r.permission_codes.length },
    { id: "users", header: "Người dùng", cell: (r) => r.user_count },
    {
      id: "type",
      header: "Loại",
      cell: (r) =>
        r.is_system ? <Badge tone="primary">Hệ thống</Badge> : <Badge>Tùy chỉnh</Badge>,
    },
    {
      id: "actions",
      header: t("common.actions"),
      className: "text-right",
      cell: (r) =>
        can("roles:manage") &&
        !r.is_system && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDeleting(r)}
            aria-label={`Xóa ${r.name}`}
          >
            <Trash2 />
          </Button>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Vai trò & quyền"
        description="Gán quyền theo danh mục có sẵn. Vai trò hệ thống được bảo vệ và chỉ đọc."
        actions={
          can("roles:manage") && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> {t("common.create")}
            </Button>
          )
        }
      />
      <DataTable
        caption="Danh sách vai trò"
        columns={columns}
        rows={query.data?.data}
        rowKey={(r) => r.id}
        isLoading={query.isPending}
        error={query.isError ? errorMessage(query.error) : null}
        onRetry={() => query.refetch()}
      />
      <CreateRoleDialog key={String(creating)} open={creating} onOpenChange={setCreating} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        destructive
        title="Xóa vai trò?"
        description={`Vai trò "${deleting?.name ?? ""}" sẽ bị xóa. Chỉ xóa được khi không còn người dùng nào được gán.`}
        confirmLabel={t("common.delete")}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await remove.mutateAsync(deleting.id);
            toast.success(t("common.deleted"));
          } catch (error) {
            toast.error(errorMessage(error));
            throw error;
          }
        }}
      />
    </>
  );
}

export function RoleDetailPage({ roleId }: { roleId: string }) {
  const { can, user } = useSession();
  const roleQuery = useRole(roleId);
  const permissionsQuery = usePermissions();

  if (roleQuery.isPending || permissionsQuery.isPending) return <LoadingState />;
  if (roleQuery.isError) {
    return isApiError(roleQuery.error, 404) ? (
      <NotFoundState />
    ) : (
      <ErrorState message={errorMessage(roleQuery.error)} onRetry={() => roleQuery.refetch()} />
    );
  }
  if (permissionsQuery.isError)
    return <ErrorState message={errorMessage(permissionsQuery.error)} />;

  const role = roleQuery.data;
  const readOnly = role.is_system || !can("roles:manage");
  return (
    <RoleEditor
      key={role.updated_at}
      role={role}
      readOnly={readOnly}
      permissions={permissionsQuery.data}
      grantable={new Set(user?.permissions ?? [])}
    />
  );
}

function RoleEditor({
  role,
  readOnly,
  permissions,
  grantable,
}: {
  role: Role;
  readOnly: boolean;
  permissions: Parameters<typeof PermissionMatrix>[0]["permissions"];
  grantable: Set<string>;
}) {
  const update = useUpdateRole(role.id);
  const setPermissions = useSetRolePermissions(role.id);
  const [selected, setSelected] = useState(() => new Set(role.permission_codes));
  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description);
  const [confirming, setConfirming] = useState(false);
  const changed =
    selected.size !== role.permission_codes.length ||
    role.permission_codes.some((code) => !selected.has(code));

  function toggle(code: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  return (
    <>
      <PageHeader
        title={role.name}
        description={`Mã: ${role.code} · ${role.user_count} người dùng`}
        breadcrumb={
          <Link to="/roles" className="hover:underline">
            ← Vai trò & quyền
          </Link>
        }
        actions={
          role.is_system && (
            <Badge tone="primary">
              <Lock className="mr-1 size-3" /> Vai trò hệ thống (chỉ đọc)
            </Badge>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <Card>
          <CardHeader>
            <h2 className="font-semibold">Thông tin</h2>
          </CardHeader>
          <CardBody className="space-y-4">
            <FormField label="Tên vai trò" required>
              {(field) => (
                <Input
                  {...field}
                  value={name}
                  disabled={readOnly}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </FormField>
            <FormField label="Mô tả">
              {(field) => (
                <Textarea
                  {...field}
                  value={description}
                  disabled={readOnly}
                  onChange={(e) => setDescription(e.target.value)}
                />
              )}
            </FormField>
            {!readOnly && (
              <Button
                disabled={!name.trim() || (name === role.name && description === role.description)}
                loading={update.isPending}
                onClick={async () => {
                  try {
                    await update.mutateAsync({ name, description });
                    toast.success(t("common.saved"));
                  } catch (error) {
                    toast.error(errorMessage(error));
                  }
                }}
              >
                {t("common.save")}
              </Button>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Ma trận quyền</h2>
            {!readOnly && (
              <Button size="sm" disabled={!changed} onClick={() => setConfirming(true)}>
                Lưu quyền
              </Button>
            )}
          </CardHeader>
          <CardBody>
            <PermissionMatrix
              permissions={permissions}
              selected={selected}
              onToggle={toggle}
              readOnly={readOnly}
              grantable={grantable}
            />
          </CardBody>
        </Card>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Cập nhật quyền?"
        description={`Thay đổi có hiệu lực ngay với ${role.user_count} người dùng thuộc vai trò "${role.name}".`}
        onConfirm={async () => {
          try {
            await setPermissions.mutateAsync([...selected].sort());
            toast.success(t("common.saved"));
          } catch (error) {
            toast.error(errorMessage(error));
            throw error;
          }
        }}
      />
    </>
  );
}

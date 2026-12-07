import { Pencil, Plus, Search, ShieldCheck, UserCheck, UserX } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { DataTable, type Column } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { useSession } from "@/features/auth";
import { usePublicSettings } from "@/features/settings";
import {
  PAGE_SIZE,
  useUpdateUser,
  useUsers,
  type User,
  type UserListSearch,
} from "@/features/users/api/users-api";
import {
  CreateUserDialog,
  EditUserDialog,
  UserRolesDialog,
} from "@/features/users/components/user-dialogs";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { errorMessage } from "@/lib/form-errors";
import { formatDateTime } from "@/lib/format";
import { t } from "@/lib/i18n";

type DialogState = { kind: "create" } | { kind: "edit" | "roles" | "status"; user: User } | null;

interface UsersListPageProps {
  search: UserListSearch;
  onSearchChange: (next: UserListSearch) => void;
}

export function UsersListPage({ search, onSearchChange }: UsersListPageProps) {
  const { can, user: me } = useSession();
  const { default_timezone } = usePublicSettings();
  const query = useUsers(search);
  const updateUser = useUpdateUser();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [term, setTerm] = useState(search.q ?? "");
  const debounced = useDebouncedValue(term);

  useEffect(() => {
    if ((debounced || undefined) !== search.q)
      onSearchChange({ ...search, q: debounced || undefined, page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to the debounced term
  }, [debounced]);

  const close = () => setDialog(null);
  const grantable = new Set(me?.permissions ?? []);

  const columns: Column<User>[] = [
    {
      id: "name",
      header: "Họ tên",
      sortKey: "full_name",
      cell: (u) => (
        <div>
          <div className="font-medium">{u.full_name}</div>
          <div className="text-muted-foreground text-xs">{u.email}</div>
        </div>
      ),
    },
    {
      id: "roles",
      header: "Vai trò",
      cell: (u) => (
        <div className="flex flex-wrap gap-1">
          {u.roles.length ? u.roles.map((r) => <Badge key={r.id}>{r.name}</Badge>) : "—"}
        </div>
      ),
    },
    {
      id: "status",
      header: "Trạng thái",
      cell: (u) =>
        u.status === "active" ? (
          <Badge tone="success">Hoạt động</Badge>
        ) : (
          <Badge tone="danger">Đã khóa</Badge>
        ),
    },
    {
      id: "login",
      header: "Đăng nhập gần nhất",
      cell: (u) => formatDateTime(u.last_login_at, default_timezone),
    },
    {
      id: "actions",
      header: t("common.actions"),
      className: "text-right whitespace-nowrap",
      cell: (u) => (
        <div className="flex justify-end gap-1">
          {can("users:update") && (
            <>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Sửa ${u.email}`}
                onClick={() => setDialog({ kind: "edit", user: u })}
              >
                <Pencil />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Vai trò của ${u.email}`}
                onClick={() => setDialog({ kind: "roles", user: u })}
              >
                <ShieldCheck />
              </Button>
            </>
          )}
          {can("users:update") && can("users:disable") && u.id !== me?.id && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={u.status === "active" ? `Khóa ${u.email}` : `Mở khóa ${u.email}`}
              onClick={() => setDialog({ kind: "status", user: u })}
            >
              {u.status === "active" ? <UserX /> : <UserCheck />}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Người dùng"
        description="Quản trị viên tạo tài khoản; hệ thống không mở đăng ký công khai."
        actions={
          can("users:create") && (
            <Button onClick={() => setDialog({ kind: "create" })}>
              <Plus /> {t("common.create")}
            </Button>
          )
        }
      />
      <DataTable
        caption="Danh sách người dùng"
        columns={columns}
        rows={query.data?.data}
        rowKey={(u) => u.id}
        isLoading={query.isPending}
        error={query.isError ? errorMessage(query.error) : null}
        onRetry={() => query.refetch()}
        sort={search.sort}
        onSortChange={(sort) =>
          onSearchChange({ ...search, sort: sort as UserListSearch["sort"], page: 1 })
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
                aria-label="Tìm theo email hoặc họ tên"
                placeholder="Tìm theo email hoặc họ tên…"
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
                  status: (e.target.value || undefined) as UserListSearch["status"],
                  page: 1,
                })
              }
            >
              <option value="">{t("common.all")}</option>
              <option value="active">Hoạt động</option>
              <option value="disabled">Đã khóa</option>
            </Select>
          </>
        }
      />
      {dialog?.kind === "create" && <CreateUserDialog open onOpenChange={close} />}
      {dialog?.kind === "edit" && <EditUserDialog open onOpenChange={close} user={dialog.user} />}
      {dialog?.kind === "roles" && (
        <UserRolesDialog open onOpenChange={close} user={dialog.user} grantable={grantable} />
      )}
      {dialog?.kind === "status" && (
        <ConfirmDialog
          open
          onOpenChange={close}
          destructive={dialog.user.status === "active"}
          title={dialog.user.status === "active" ? "Khóa người dùng?" : "Mở khóa người dùng?"}
          description={
            dialog.user.status === "active"
              ? `${dialog.user.email} sẽ bị đăng xuất khỏi mọi phiên và không thể đăng nhập.`
              : `${dialog.user.email} sẽ có thể đăng nhập lại.`
          }
          onConfirm={async () => {
            try {
              await updateUser.mutateAsync({
                id: dialog.user.id,
                body: { status: dialog.user.status === "active" ? "disabled" : "active" },
              });
              toast.success(t("common.saved"));
            } catch (error) {
              toast.error(errorMessage(error));
              throw error;
            }
          }}
        />
      )}
    </>
  );
}

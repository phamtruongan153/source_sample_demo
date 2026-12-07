import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useRoleOptions } from "@/features/roles";
import {
  useCreateUser,
  useSetUserRoles,
  useUpdateUser,
  type User,
} from "@/features/users/api/users-api";
import { applyServerErrors, errorMessage } from "@/lib/form-errors";
import { t } from "@/lib/i18n";

interface DialogBaseProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function FormBanner({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="bg-danger/10 text-danger rounded-md px-3 py-2 text-sm">
      {message}
    </p>
  ) : null;
}

const createSchema = z.object({
  email: z.email("Email không hợp lệ"),
  full_name: z.string().trim().min(1, "Vui lòng nhập họ tên").max(150),
  password: z.string().min(10, "Mật khẩu tối thiểu 10 ký tự").max(128),
});

export function CreateUserDialog({ open, onOpenChange }: DialogBaseProps) {
  const create = useCreateUser();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof createSchema>>({ resolver: zodResolver(createSchema) });

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Tạo người dùng"
      description="Người dùng đăng nhập bằng mật khẩu khởi tạo và nên đổi ngay sau lần đăng nhập đầu."
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (values) => {
          setFormError(null);
          try {
            await create.mutateAsync({ ...values, role_ids: [] });
            toast.success(`Đã tạo ${values.email}`);
            onOpenChange(false);
          } catch (error) {
            setFormError(applyServerErrors(error, setError, ["email", "full_name", "password"]));
          }
        })}
      >
        <FormBanner message={formError} />
        <FormField label="Email" required error={errors.email?.message}>
          {(field) => <Input type="email" autoComplete="off" {...field} {...register("email")} />}
        </FormField>
        <FormField label="Họ tên" required error={errors.full_name?.message}>
          {(field) => <Input {...field} {...register("full_name")} />}
        </FormField>
        <FormField label="Mật khẩu khởi tạo" required error={errors.password?.message}>
          {(field) => (
            <Input
              type="password"
              autoComplete="new-password"
              {...field}
              {...register("password")}
            />
          )}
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

const editSchema = z.object({
  full_name: z.string().trim().min(1, "Vui lòng nhập họ tên").max(150),
});

export function EditUserDialog({ user, ...props }: DialogBaseProps & { user: User }) {
  const update = useUpdateUser();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof editSchema>>({
    resolver: zodResolver(editSchema),
    defaultValues: { full_name: user.full_name },
  });

  return (
    <Dialog {...props} title={`Sửa ${user.email}`}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (values) => {
          setFormError(null);
          try {
            await update.mutateAsync({ id: user.id, body: values });
            toast.success(t("common.saved"));
            props.onOpenChange(false);
          } catch (error) {
            setFormError(applyServerErrors(error, setError, ["full_name"]));
          }
        })}
      >
        <FormBanner message={formError} />
        <FormField label="Họ tên" required error={errors.full_name?.message}>
          {(field) => <Input {...field} {...register("full_name")} />}
        </FormField>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => props.onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {t("common.save")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function UserRolesDialog({
  user,
  grantable,
  ...props
}: DialogBaseProps & { user: User; grantable: Set<string> }) {
  const roles = useRoleOptions(props.open);
  const setRoles = useSetUserRoles();
  const [selected, setSelected] = useState(() => new Set(user.roles.map((r) => r.id)));
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog
      {...props}
      title={`Vai trò của ${user.full_name}`}
      description="Chỉ gán được vai trò có quyền nằm trong phạm vi quyền của bạn."
    >
      {roles.isPending ? (
        <LoadingState rows={3} />
      ) : (
        <div className="space-y-4">
          <FormBanner message={error ?? (roles.isError ? errorMessage(roles.error) : null)} />
          <ul className="max-h-72 space-y-2 overflow-y-auto">
            {roles.options.map((role) => {
              const allowed = role.permission_codes.every((code) => grantable.has(code));
              const checked = selected.has(role.id);
              return (
                <li key={role.id}>
                  <label className="flex items-start gap-3 rounded-md border p-3 text-sm">
                    <input
                      type="checkbox"
                      className="accent-primary mt-0.5 size-4"
                      checked={checked}
                      disabled={!allowed && !checked}
                      onChange={() =>
                        setSelected((current) => {
                          const next = new Set(current);
                          if (next.has(role.id)) next.delete(role.id);
                          else next.add(role.id);
                          return next;
                        })
                      }
                    />
                    <span>
                      <span className="font-medium">{role.name}</span>{" "}
                      <span className="text-muted-foreground">
                        ({role.permission_codes.length} quyền)
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => props.onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              loading={setRoles.isPending}
              onClick={async () => {
                setError(null);
                try {
                  await setRoles.mutateAsync({ id: user.id, roleIds: [...selected] });
                  toast.success(t("common.saved"));
                  props.onOpenChange(false);
                } catch (err) {
                  setError(errorMessage(err));
                }
              }}
            >
              {t("common.save")}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

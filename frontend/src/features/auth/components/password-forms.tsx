import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { requestPasswordReset, resetPassword } from "@/features/auth/api/auth-api";
import { useChangePassword } from "@/features/auth/hooks/use-session";
import { applyServerErrors } from "@/lib/form-errors";

/** Mirrors the backend policy for fast feedback; the server stays authoritative. */
const MIN_PASSWORD_LENGTH = 10;
const newPassword = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Mật khẩu tối thiểu ${MIN_PASSWORD_LENGTH} ký tự`)
  .max(128, "Mật khẩu quá dài");

function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="bg-danger/10 text-danger rounded-md px-3 py-2 text-sm">
      {message}
    </p>
  );
}

const forgotSchema = z.object({ email: z.email("Email không hợp lệ") });

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const mutation = useMutation({ mutationFn: requestPasswordReset });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof forgotSchema>>({ resolver: zodResolver(forgotSchema) });

  if (sent) {
    return (
      <p role="status" className="text-sm">
        Nếu email tồn tại trong hệ thống, bạn sẽ nhận được liên kết đặt lại mật khẩu trong vài phút.
      </p>
    );
  }
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit(async (values) => {
        await mutation.mutateAsync(values).catch(() => undefined);
        // Same outcome whatever the server says: no account enumeration.
        setSent(true);
      })}
    >
      <FormField label="Email" required error={errors.email?.message}>
        {(field) => <Input type="email" autoComplete="email" {...field} {...register("email")} />}
      </FormField>
      <Button type="submit" className="w-full" loading={mutation.isPending}>
        Gửi liên kết đặt lại
      </Button>
    </form>
  );
}

const resetSchema = z
  .object({ new_password: newPassword, confirm: z.string() })
  .refine((v) => v.new_password === v.confirm, {
    path: ["confirm"],
    message: "Mật khẩu xác nhận không khớp",
  });

export function ResetPasswordForm({ token, onSuccess }: { token: string; onSuccess: () => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: resetPassword });
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema) });

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit(async ({ new_password }) => {
        setFormError(null);
        try {
          await mutation.mutateAsync({ token, new_password });
          toast.success("Đã đặt lại mật khẩu. Vui lòng đăng nhập.");
          onSuccess();
        } catch (error) {
          setFormError(applyServerErrors(error, setError, ["new_password"]));
        }
      })}
    >
      <FormError message={formError} />
      <FormField label="Mật khẩu mới" required error={errors.new_password?.message}>
        {(field) => (
          <Input
            type="password"
            autoComplete="new-password"
            {...field}
            {...register("new_password")}
          />
        )}
      </FormField>
      <FormField label="Xác nhận mật khẩu" required error={errors.confirm?.message}>
        {(field) => (
          <Input type="password" autoComplete="new-password" {...field} {...register("confirm")} />
        )}
      </FormField>
      <Button type="submit" className="w-full" loading={mutation.isPending}>
        Đặt lại mật khẩu
      </Button>
    </form>
  );
}

const changeSchema = z
  .object({
    current_password: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại"),
    new_password: newPassword,
    confirm: z.string(),
  })
  .refine((v) => v.new_password === v.confirm, {
    path: ["confirm"],
    message: "Mật khẩu xác nhận không khớp",
  });

export function ChangePasswordForm() {
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useChangePassword();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<z.infer<typeof changeSchema>>({ resolver: zodResolver(changeSchema) });

  return (
    <form
      noValidate
      className="max-w-md space-y-4"
      onSubmit={handleSubmit(async ({ current_password, new_password }) => {
        setFormError(null);
        try {
          await mutation.mutateAsync({ current_password, new_password });
          reset({ current_password: "", new_password: "", confirm: "" });
          toast.success("Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất.");
        } catch (error) {
          setFormError(applyServerErrors(error, setError, ["current_password", "new_password"]));
        }
      })}
    >
      <FormError message={formError} />
      <FormField label="Mật khẩu hiện tại" required error={errors.current_password?.message}>
        {(field) => (
          <Input
            type="password"
            autoComplete="current-password"
            {...field}
            {...register("current_password")}
          />
        )}
      </FormField>
      <FormField
        label="Mật khẩu mới"
        required
        error={errors.new_password?.message}
        hint={`Tối thiểu ${MIN_PASSWORD_LENGTH} ký tự`}
      >
        {(field) => (
          <Input
            type="password"
            autoComplete="new-password"
            {...field}
            {...register("new_password")}
          />
        )}
      </FormField>
      <FormField label="Xác nhận mật khẩu mới" required error={errors.confirm?.message}>
        {(field) => (
          <Input type="password" autoComplete="new-password" {...field} {...register("confirm")} />
        )}
      </FormField>
      <Button type="submit" loading={mutation.isPending}>
        Đổi mật khẩu
      </Button>
    </form>
  );
}

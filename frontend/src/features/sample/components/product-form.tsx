import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { applyServerErrors } from "@/lib/form-errors";
import { t } from "@/lib/i18n";

/** Client-side validation mirrors the API contract for UX; the API re-validates. */
const productFormSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2, "SKU tối thiểu 2 ký tự")
    .max(64, "SKU tối đa 64 ký tự")
    .regex(/^[A-Za-z0-9._-]+$/, "Chỉ dùng chữ, số, dấu . _ -"),
  name: z.string().trim().min(1, "Vui lòng nhập tên").max(200, "Tên tối đa 200 ký tự"),
  description: z.string().max(2000, "Mô tả tối đa 2000 ký tự"),
  status: z.enum(["active", "inactive"]),
  price: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, "Giá phải là số không âm, tối đa 2 chữ số thập phân"),
});
export type ProductFormValues = z.infer<typeof productFormSchema>;

const FIELDS = ["sku", "name", "description", "status", "price"] as const;

interface ProductFormProps {
  defaultValues?: Partial<ProductFormValues>;
  submitLabel: string;
  onSubmit: (values: ProductFormValues) => Promise<unknown>;
  onCancel: () => void;
}

export function ProductForm({ defaultValues, submitLabel, onSubmit, onCancel }: ProductFormProps) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      sku: "",
      name: "",
      description: "",
      status: "active",
      price: "",
      ...defaultValues,
    },
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await onSubmit(values);
    } catch (error) {
      setFormError(applyServerErrors(error, setError, FIELDS));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && (
        <p role="alert" className="bg-danger/10 text-danger rounded-md px-3 py-2 text-sm">
          {formError}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label="SKU"
          required
          error={errors.sku?.message}
          hint="Tự động chuyển thành chữ in hoa"
        >
          {(field) => <Input {...field} {...register("sku")} />}
        </FormField>
        <FormField label="Tên sản phẩm" required error={errors.name?.message}>
          {(field) => <Input {...field} {...register("name")} />}
        </FormField>
        <FormField label="Giá" required error={errors.price?.message}>
          {(field) => (
            <Input inputMode="decimal" placeholder="0.00" {...field} {...register("price")} />
          )}
        </FormField>
        <FormField label="Trạng thái" required error={errors.status?.message}>
          {(field) => (
            <Select {...field} {...register("status")}>
              <option value="active">Đang kinh doanh</option>
              <option value="inactive">Ngừng kinh doanh</option>
            </Select>
          )}
        </FormField>
      </div>
      <FormField label="Mô tả" error={errors.description?.message}>
        {(field) => <Textarea {...field} {...register("description")} />}
      </FormField>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={isSubmitting}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" loading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

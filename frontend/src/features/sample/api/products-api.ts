import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { api, unwrap, type Schema } from "@/api";

export type Product = Schema<"ProductRead">;
export type ProductCreate = Schema<"ProductCreate">;
export type ProductUpdate = Schema<"ProductUpdate">;

/** URL search state for the list page (validated by the router). */
export const productListSearchSchema = z.object({
  page: z.coerce.number().int().min(1).catch(1).default(1),
  q: z.string().max(100).optional().catch(undefined),
  status: z.enum(["active", "inactive"]).optional().catch(undefined),
  sort: z
    .enum(["sku", "-sku", "name", "-name", "price", "-price", "created_at", "-created_at"])
    .optional()
    .catch(undefined),
});
export type ProductListSearch = z.infer<typeof productListSearchSchema>;

export const PAGE_SIZE = 20;

/** Query keys include resource + filters so caches never mix. */
export const productKeys = {
  all: ["sample", "products"] as const,
  list: (search: ProductListSearch) => [...productKeys.all, "list", search] as const,
  detail: (id: string) => [...productKeys.all, "detail", id] as const,
};

export function useProducts(search: ProductListSearch) {
  return useQuery({
    queryKey: productKeys.list(search),
    queryFn: () =>
      unwrap(
        api.GET("/sample/products", {
          params: { query: { ...search, page_size: PAGE_SIZE } },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}

export function useProduct(id: string) {
  return useQuery({
    queryKey: productKeys.detail(id),
    queryFn: () =>
      unwrap(api.GET("/sample/products/{product_id}", { params: { path: { product_id: id } } })),
  });
}

export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ProductCreate) => unwrap(api.POST("/sample/products", { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: productKeys.all }),
  });
}

export function useUpdateProduct(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ProductUpdate) =>
      unwrap(
        api.PATCH("/sample/products/{product_id}", { params: { path: { product_id: id } }, body }),
      ),
    onSuccess: (product) => {
      queryClient.setQueryData(productKeys.detail(id), product);
      return queryClient.invalidateQueries({ queryKey: [...productKeys.all, "list"] });
    },
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.DELETE("/sample/products/{product_id}", { params: { path: { product_id: id } } }),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: productKeys.detail(id) });
      return queryClient.invalidateQueries({ queryKey: [...productKeys.all, "list"] });
    },
  });
}

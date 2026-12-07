import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { api, unwrap, type Schema } from "@/api";

export type User = Schema<"UserRead">;

export const userListSearchSchema = z.object({
  page: z.coerce.number().int().min(1).catch(1).default(1),
  q: z.string().max(100).optional().catch(undefined),
  status: z.enum(["active", "disabled"]).optional().catch(undefined),
  sort: z
    .enum(["email", "-email", "full_name", "-full_name", "created_at", "-created_at"])
    .optional()
    .catch(undefined),
});
export type UserListSearch = z.infer<typeof userListSearchSchema>;

export const PAGE_SIZE = 20;

export const userKeys = {
  all: ["users"] as const,
  list: (search: UserListSearch) => [...userKeys.all, "list", search] as const,
};

export function useUsers(search: UserListSearch) {
  return useQuery({
    queryKey: userKeys.list(search),
    queryFn: () =>
      unwrap(api.GET("/users", { params: { query: { ...search, page_size: PAGE_SIZE } } })),
    placeholderData: keepPreviousData,
  });
}

function useInvalidateUsers() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: userKeys.all });
}

export function useCreateUser() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: (body: Schema<"UserCreate">) => unwrap(api.POST("/users", { body })),
    onSuccess: invalidate,
  });
}

export function useUpdateUser() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Schema<"UserUpdate"> }) =>
      unwrap(api.PATCH("/users/{user_id}", { params: { path: { user_id: id } }, body })),
    onSuccess: invalidate,
  });
}

export function useSetUserRoles() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: ({ id, roleIds }: { id: string; roleIds: string[] }) =>
      unwrap(
        api.PUT("/users/{user_id}/roles", {
          params: { path: { user_id: id } },
          body: { role_ids: roleIds },
        }),
      ),
    onSuccess: invalidate,
  });
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap, type Schema } from "@/api";

export type Role = Schema<"RoleRead">;
export type Permission = Schema<"PermissionRead">;

export const roleKeys = {
  all: ["roles"] as const,
  list: (q?: string) => [...roleKeys.all, "list", q ?? ""] as const,
  detail: (id: string) => [...roleKeys.all, "detail", id] as const,
  permissions: ["permissions"] as const,
};

export function useRoles(q?: string) {
  return useQuery({
    queryKey: roleKeys.list(q),
    queryFn: () => unwrap(api.GET("/roles", { params: { query: { q, page_size: 100 } } })),
  });
}

/** Options for role pickers in other features (e.g. user role assignment). */
export function useRoleOptions(enabled = true) {
  const query = useQuery({
    queryKey: roleKeys.list(),
    queryFn: () => unwrap(api.GET("/roles", { params: { query: { page_size: 100 } } })),
    enabled,
  });
  return { ...query, options: query.data?.data ?? [] };
}

export function useRole(id: string) {
  return useQuery({
    queryKey: roleKeys.detail(id),
    queryFn: () => unwrap(api.GET("/roles/{role_id}", { params: { path: { role_id: id } } })),
  });
}

export function usePermissions() {
  return useQuery({
    queryKey: roleKeys.permissions,
    queryFn: () => unwrap(api.GET("/permissions")),
    staleTime: Infinity,
  });
}

export function useCreateRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Schema<"RoleCreate">) => unwrap(api.POST("/roles", { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: roleKeys.all }),
  });
}

export function useUpdateRole(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Schema<"RoleUpdate">) =>
      unwrap(api.PATCH("/roles/{role_id}", { params: { path: { role_id: id } }, body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: roleKeys.all }),
  });
}

export function useSetRolePermissions(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (permission_codes: string[]) =>
      unwrap(
        api.PUT("/roles/{role_id}/permissions", {
          params: { path: { role_id: id } },
          body: { permission_codes },
        }),
      ),
    // Permissions of the current user may have changed as well.
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export function useDeleteRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.DELETE("/roles/{role_id}", { params: { path: { role_id: id } } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: roleKeys.all }),
  });
}

/** Group `resource:action` codes into a resource → actions matrix. */
export function groupPermissions(permissions: Permission[]): Map<string, Permission[]> {
  const groups = new Map<string, Permission[]>();
  for (const permission of permissions) {
    const [resource = permission.code] = permission.code.split(":");
    groups.set(resource, [...(groups.get(resource) ?? []), permission]);
  }
  return groups;
}

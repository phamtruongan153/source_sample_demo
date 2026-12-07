import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  authKeys,
  changePassword,
  fetchSession,
  login,
  logout,
  type Me,
} from "@/features/auth/api/auth-api";

export type SessionStatus = "loading" | "authenticated" | "anonymous";

export const sessionQueryOptions = queryOptions({
  queryKey: authKeys.session,
  queryFn: fetchSession,
  staleTime: 60_000,
  retry: false,
});

/** UX-only permission check. The backend enforces every permission again. */
export function hasPermission(user: Me | null | undefined, code: string): boolean {
  return Boolean(user?.permissions.includes(code));
}

export function useSession() {
  const query = useQuery(sessionQueryOptions);
  const user = query.data ?? null;
  const status: SessionStatus = query.isPending ? "loading" : user ? "authenticated" : "anonymous";
  return {
    status,
    user,
    can: (code: string) => hasPermission(user, code),
  };
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: login,
    onSuccess: (user) => {
      // New identity: drop every cached query of a previous user.
      queryClient.clear();
      queryClient.setQueryData(authKeys.session, user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSettled: () => {
      queryClient.clear();
      queryClient.setQueryData(authKeys.session, null);
    },
  });
}

export function useChangePassword() {
  return useMutation({ mutationFn: changePassword });
}

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { useState } from "react";

import { isApiError, setUnauthorizedHandler } from "@/api";
import { createAppRouter } from "@/app/router";
import { authKeys } from "@/features/auth";

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Never retry auth/permission/validation failures; retry transient ones once.
        retry: (failureCount, error) =>
          !(isApiError(error) && error.status >= 400 && error.status < 500) && failureCount < 1,
      },
      // Mutations are never retried automatically (not all are idempotent).
      mutations: { retry: false },
    },
  });
}

export function App() {
  const [{ queryClient, router }] = useState(() => {
    const client = createQueryClient();
    const appRouter = createAppRouter(client);
    // Session expired mid-use: forget identity-bound data and go to login.
    setUnauthorizedHandler(() => {
      client.clear();
      client.setQueryData(authKeys.session, null);
      const here = appRouter.state.location.href;
      void appRouter.navigate({ to: "/login", search: { redirect: here } });
    });
    return { queryClient: client, router: appRouter };
  });

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

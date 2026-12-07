import { api, isApiError, setCsrfToken, unwrap, type Schema } from "@/api";

export type Me = Schema<"MeRead">;

export const authKeys = {
  session: ["auth", "session"] as const,
};

/** Current user (or null when signed out). Also primes the CSRF token. */
export async function fetchSession(): Promise<Me | null> {
  try {
    const me = await unwrap(api.GET("/auth/me"));
    const { csrf_token } = await unwrap(api.GET("/auth/csrf"));
    setCsrfToken(csrf_token);
    return me;
  } catch (error) {
    if (isApiError(error, 401)) {
      setCsrfToken(null);
      return null;
    }
    throw error;
  }
}

export async function login(body: Schema<"LoginRequest">): Promise<Me> {
  const response = await unwrap(api.POST("/auth/login", { body }));
  setCsrfToken(response.csrf_token);
  return response.user;
}

export async function logout(): Promise<void> {
  try {
    await api.POST("/auth/logout");
  } finally {
    setCsrfToken(null);
  }
}

export async function requestPasswordReset(body: Schema<"ForgotPasswordRequest">): Promise<void> {
  await api.POST("/auth/forgot-password", { body });
}

export async function resetPassword(body: Schema<"ResetPasswordRequest">): Promise<void> {
  await api.POST("/auth/reset-password", { body });
}

export async function changePassword(body: Schema<"ChangePasswordRequest">): Promise<void> {
  const { csrf_token } = await unwrap(api.POST("/auth/change-password", { body }));
  setCsrfToken(csrf_token);
}

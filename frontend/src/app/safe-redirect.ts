/**
 * Only same-app relative paths are accepted as post-login redirects
 * (prevents open redirects such as `//evil.example` or `https://…`).
 */
export function safeRedirect(target: string | undefined): string {
  if (!target || !target.startsWith("/") || target.startsWith("//") || target.startsWith("/\\")) {
    return "/";
  }
  return target;
}

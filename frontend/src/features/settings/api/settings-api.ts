import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap, type Schema } from "@/api";
import { DEFAULT_LOCALE, DEFAULT_TIMEZONE, PROJECT_DISPLAY_NAME } from "@/config/project";

export type SettingRead = Schema<"SettingRead">;
export type PublicSettings = Schema<"PublicSettings">;

export const settingsKeys = {
  all: ["settings"] as const,
  list: () => [...settingsKeys.all, "list"] as const,
  public: () => [...settingsKeys.all, "public"] as const,
};

const FALLBACK: PublicSettings = {
  display_name: PROJECT_DISPLAY_NAME,
  default_timezone: DEFAULT_TIMEZONE,
  default_locale: DEFAULT_LOCALE,
};

export const publicSettingsQueryOptions = queryOptions({
  queryKey: settingsKeys.public(),
  queryFn: () => unwrap(api.GET("/settings/public")),
  staleTime: 5 * 60_000,
});

/** Branding/locale/timezone with safe defaults while loading or on failure. */
export function usePublicSettings(): PublicSettings {
  const { data } = useQuery(publicSettingsQueryOptions);
  return data ?? FALLBACK;
}

export function useSettingsList() {
  return useQuery({ queryKey: settingsKeys.list(), queryFn: () => unwrap(api.GET("/settings")) });
}

export function useUpdateSetting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ key, value }: { key: string; value: unknown }) =>
      unwrap(api.PATCH("/settings/{key}", { params: { path: { key } }, body: { value } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: settingsKeys.all }),
  });
}

import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input, Select } from "@/components/ui/input";
import { useSession } from "@/features/auth";
import {
  useSettingsList,
  useUpdateSetting,
  usePublicSettings,
  type SettingRead,
} from "@/features/settings/api/settings-api";
import { errorMessage } from "@/lib/form-errors";
import { formatDateTime } from "@/lib/format";

const LABELS: Record<string, string> = {
  display_name: "Tên hiển thị",
  default_timezone: "Múi giờ mặc định",
  default_locale: "Ngôn ngữ mặc định",
};

/**
 * Browser timezone list plus the current value: browsers may list a different
 * canonical alias (Chromium lists "Asia/Saigon" for "Asia/Ho_Chi_Minh").
 */
function timeZones(current: string): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
  const zones = intl.supportedValuesOf?.("timeZone") ?? ["Asia/Ho_Chi_Minh", "Asia/Tokyo", "UTC"];
  return zones.includes(current) ? zones : [current, ...zones];
}

function SettingEditor({ setting, canEdit }: { setting: SettingRead; canEdit: boolean }) {
  const [value, setValue] = useState(String(setting.value));
  const [error, setError] = useState<string | undefined>();
  const update = useUpdateSetting();
  const { default_timezone } = usePublicSettings();
  const dirty = value !== String(setting.value);

  async function save() {
    setError(undefined);
    try {
      await update.mutateAsync({ key: setting.key, value });
      toast.success("Đã lưu cấu hình");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  let control: (field: object) => React.ReactNode;
  if (setting.key === "default_timezone") {
    control = (field) => (
      <Select
        {...field}
        value={value}
        disabled={!canEdit}
        onChange={(e) => setValue(e.target.value)}
      >
        {timeZones(String(setting.value)).map((tz) => (
          <option key={tz}>{tz}</option>
        ))}
      </Select>
    );
  } else if (setting.key === "default_locale") {
    control = (field) => (
      <Select
        {...field}
        value={value}
        disabled={!canEdit}
        onChange={(e) => setValue(e.target.value)}
      >
        <option value="vi">Tiếng Việt</option>
        <option value="en">English</option>
      </Select>
    );
  } else {
    control = (field) => (
      <Input
        {...field}
        value={value}
        disabled={!canEdit}
        maxLength={100}
        onChange={(e) => setValue(e.target.value)}
      />
    );
  }

  return (
    <div className="grid gap-3 border-b py-4 last:border-0 sm:grid-cols-[1fr_auto] sm:items-end">
      <FormField
        label={LABELS[setting.key] ?? setting.key}
        hint={setting.description}
        error={error}
        required
      >
        {control}
      </FormField>
      <div className="flex items-center gap-2">
        {setting.is_default ? (
          <Badge>Mặc định</Badge>
        ) : (
          <span className="text-muted-foreground text-xs">
            Cập nhật {formatDateTime(setting.updated_at, default_timezone)}
          </span>
        )}
        {canEdit && (
          <Button size="sm" disabled={!dirty} loading={update.isPending} onClick={save}>
            Lưu
          </Button>
        )}
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { can } = useSession();
  const query = useSettingsList();
  return (
    <>
      <PageHeader
        title="Cấu hình hệ thống"
        description="Chỉ gồm các cấu hình runtime không bí mật. Thông tin kết nối và khóa bảo mật được quản lý qua biến môi trường."
      />
      <Card>
        <CardBody>
          {query.isPending ? (
            <LoadingState rows={3} />
          ) : query.isError ? (
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          ) : (
            query.data.map((setting) => (
              <SettingEditor
                key={`${setting.key}:${String(setting.value)}`}
                setting={setting}
                canEdit={can("settings:update")}
              />
            ))
          )}
        </CardBody>
      </Card>
    </>
  );
}

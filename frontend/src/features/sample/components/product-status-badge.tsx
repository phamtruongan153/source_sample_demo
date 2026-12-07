import { Badge } from "@/components/ui/card";

export function ProductStatusBadge({ status }: { status: "active" | "inactive" }) {
  return status === "active" ? (
    <Badge tone="success">Đang kinh doanh</Badge>
  ) : (
    <Badge>Ngừng kinh doanh</Badge>
  );
}

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DataTable, type Column } from "@/components/data-table";

interface Row {
  id: string;
  name: string;
}

const columns: Column<Row>[] = [
  { id: "name", header: "Name", sortKey: "name", cell: (r) => r.name },
];

function renderTable(props: Partial<Parameters<typeof DataTable<Row>>[0]> = {}) {
  return render(
    <DataTable<Row>
      caption="Rows"
      columns={columns}
      rows={[{ id: "1", name: "Alpha" }]}
      rowKey={(r) => r.id}
      isLoading={false}
      {...props}
    />,
  );
}

describe("DataTable", () => {
  it("shows the loading state", () => {
    renderTable({ isLoading: true });
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("shows an error with retry", async () => {
    const onRetry = vi.fn();
    renderTable({ error: "Boom", onRetry });
    expect(screen.getByRole("alert")).toHaveTextContent("Boom");
    await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("shows the empty state", () => {
    renderTable({ rows: [] });
    expect(screen.getByText("Chưa có dữ liệu")).toBeInTheDocument();
  });

  it("toggles server sort ascending → descending", async () => {
    const onSortChange = vi.fn();
    const { rerender } = renderTable({ onSortChange });
    await userEvent.click(screen.getByRole("button", { name: /Name/ }));
    expect(onSortChange).toHaveBeenLastCalledWith("name");
    rerender(
      <DataTable<Row>
        caption="Rows"
        columns={columns}
        rows={[{ id: "1", name: "Alpha" }]}
        rowKey={(r) => r.id}
        isLoading={false}
        sort="name"
        onSortChange={onSortChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /Name/ }));
    expect(onSortChange).toHaveBeenLastCalledWith("-name");
  });

  it("paginates", async () => {
    const onPageChange = vi.fn();
    renderTable({ pagination: { page: 1, pageSize: 1, total: 3 }, onPageChange });
    expect(screen.getByText("Trang 1/3 · 3 bản ghi")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trước" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Sau" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});

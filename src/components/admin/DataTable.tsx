"use client";

import {
  createColumnHelper,
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
} from "@tanstack/react-table";
import type { ReactNode } from "react";

// Registered once at module scope (TanStack Table v9 requires stable features).
export const adminTableFeatures = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic, datetime: sortFn_datetime, text: sortFn_text },
});

type Features = typeof adminTableFeatures;

/** Column helper bound to the admin table features. */
export const columnHelper = <TData extends RowData>() => createColumnHelper<Features, TData>();

export type AdminColumn<TData extends RowData> = ColumnDef<Features, TData, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const PAGE_SIZES = [10, 25, 50];

/**
 * Sortable table with optional client-side pagination. Columns can set
 * `meta: { align: "right" }`. Rows come straight from TanStack Query: pass the
 * query data (or a stable empty array), never a copy kept in state.
 */
export function DataTable<TData extends RowData>({
  data,
  columns,
  getRowId,
  paginate = true,
  pageSize = 10,
  empty,
  rowClassName,
  footer,
}: {
  data: TData[];
  columns: AdminColumn<TData>[];
  getRowId: (row: TData) => string;
  paginate?: boolean;
  pageSize?: number;
  empty: ReactNode;
  rowClassName?: (row: TData) => string;
  footer?: ReactNode;
}) {
  const table = useTable({
    features: adminTableFeatures,
    columns,
    data,
    getRowId,
    manualPagination: !paginate, // off = show every row, the server pages instead
    initialState: { pagination: { pageIndex: 0, pageSize } },
    autoResetPageIndex: true,
  });

  const rows = table.getRowModel().rows;
  const { pageIndex, pageSize: size } = table.state.pagination;
  const total = data.length;

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-zinc-500">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id} className="border-b border-zinc-200 dark:border-zinc-800">
                {group.headers.map((header) => {
                  const align = (header.column.columnDef.meta as { align?: string } | undefined)?.align === "right";
                  const sorted = header.column.getIsSorted();
                  return (
                    <th key={header.id} className={`px-4 py-2 font-medium ${align ? "text-right" : ""}`} aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}>
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={`inline-flex items-center gap-1 uppercase tracking-wide hover:text-zinc-900 dark:hover:text-zinc-100 ${sorted ? "text-zinc-900 dark:text-zinc-100" : ""}`}
                        >
                          <table.FlexRender header={header} />
                          <span className="text-[10px]" aria-hidden>
                            {sorted === "asc" ? "▲" : sorted === "desc" ? "▼" : "↕"}
                          </span>
                        </button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={`border-b border-zinc-100 last:border-0 dark:border-zinc-800/60 ${rowClassName?.(row.original) ?? ""}`}>
                {row.getAllCells().map((cell) => {
                  const align = (cell.column.columnDef.meta as { align?: string } | undefined)?.align === "right";
                  return (
                    <td key={cell.id} className={`px-4 py-3 align-top ${align ? "text-right" : ""}`}>
                      <table.FlexRender cell={cell} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total === 0 && <div className="px-4 py-10 text-center text-sm text-zinc-500">{empty}</div>}

      {(paginate && total > PAGE_SIZES[0]) || footer ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-4 py-3 text-xs text-zinc-500 dark:border-zinc-800">
          {paginate && total > PAGE_SIZES[0] ? (
            <>
              <span>
                {pageIndex * size + 1}–{Math.min((pageIndex + 1) * size, total)} of {total}
              </span>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1">
                  Rows
                  <select
                    value={size}
                    onChange={(e) => table.setPageSize(Number(e.target.value))}
                    className="rounded-md border border-zinc-300 bg-white px-1.5 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    {PAGE_SIZES.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <button type="button" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()} className="rounded-md border border-zinc-200 px-2 py-1 disabled:opacity-40 dark:border-zinc-700">
                  ‹ Prev
                </button>
                <span>
                  Page {pageIndex + 1} of {table.getPageCount()}
                </span>
                <button type="button" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()} className="rounded-md border border-zinc-200 px-2 py-1 disabled:opacity-40 dark:border-zinc-700">
                  Next ›
                </button>
              </div>
            </>
          ) : (
            <span />
          )}
          {footer}
        </div>
      ) : null}
    </div>
  );
}

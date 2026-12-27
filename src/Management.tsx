import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import ArrowDown from "kubai-icons-react/line/icons/arrow-down";
import ArrowUp from "kubai-icons-react/line/icons/arrow-up";
import ArrowUpDown from "kubai-icons-react/line/icons/arrow-up-down";
import Download from "kubai-icons-react/duotone/icons/download";
import FileDown from "kubai-icons-react/duotone/icons/file-down";
import {
  clock,
  countries,
  download,
  fmt,
  freq,
  last,
  type Metric,
  period,
  regions,
  type Snapshot,
  status,
} from "./data";
import { Flag, SearchBox, searchMetrics } from "./ui";
import "./management.css";

const statuses = [
  "已获取",
  "计算值",
  "更新失败",
  "数据滞后",
  "待导入",
  "手动导入",
  "已停发",
  "暂无数据",
];
const collator = new Intl.Collator("zh-CN", {
  numeric: true,
  sensitivity: "base",
});

function MetricState({ m }: { m: Metric }) {
  return (
    <span
      className={
        m.error || m.freshness?.stale ? "metric-state warn" : "metric-state"
      }
      title={m.error || undefined}
    >
      {status(m)}
    </span>
  );
}

function metricColumns(open: (m: Metric) => void): ColumnDef<Metric>[] {
  return [
    {
      accessorKey: "region",
      header: "经济体",
      sortingFn: (a, b) =>
        collator.compare(
          countries[a.original.region].name,
          countries[b.original.region].name,
        ),
      cell: ({ row: { original: m } }) => (
        <span className="metric-region">
          <Flag r={m.region} />
          {countries[m.region].name}
        </span>
      ),
    },
    {
      accessorKey: "name",
      header: "指标",
      cell: ({ row: { original: m } }) => (
        <button
          className="metric-name"
          aria-haspopup="dialog"
          onClick={(e) => {
            e.stopPropagation();
            open(m);
          }}
        >
          {m.name}{" "}
          <span className="muted block mt-[3px] @min-[48rem]/metrics:sr-only">
            {countries[m.region].name}
            {last(m) && " · " + period(last(m)?.[0])}
          </span>
        </button>
      ),
    },
    {
      id: "latest",
      header: "最新值",
      accessorFn: (m) => last(m)?.[1],
      sortingFn: "basic",
      sortDescFirst: true,
      cell: ({ row: { original: m } }) => (
        <>
          {fmt(m, last(m)?.[1])}
          <span className="metric-context muted">
            <span className="sr-only">状态</span>
            <MetricState m={m} />
          </span>
        </>
      ),
    },
    {
      id: "status",
      header: "状态",
      accessorFn: status,
      cell: ({ row: { original: m } }) => <MetricState m={m} />,
    },
    {
      id: "freq",
      header: "频率",
      accessorFn: (m) => freq[m.freq],
      sortingFn: (a, b) =>
        "DWMQA".indexOf(a.original.freq) - "DWMQA".indexOf(b.original.freq),
    },
    {
      id: "range",
      header: "覆盖区间",
      cell: ({ row: { original: m } }) =>
        m.rows.length
          ? period(m.rows[0][0]) + " – " + period(last(m)?.[0])
          : "—",
    },
    {
      id: "count",
      header: "期数",
      accessorFn: (m) => m.rows.length,
      sortingFn: "basic",
      sortDescFirst: true,
    },
    { accessorKey: "source", header: "来源" },
    {
      id: "stamp",
      header: "最近成功检查或导入",
      accessorFn: (m) => (m.stamp ? Date.parse(m.stamp) : undefined),
      sortingFn: "basic",
      sortDescFirst: true,
      cell: ({ row }) => clock(row.original.stamp),
    },
  ];
}

export function Management({
  snap,
  open,
  region,
  setRegion,
}: {
  snap: Snapshot;
  open: (m: Metric) => void;
  region: string;
  setRegion: (s: string) => void;
}) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const data = useMemo(() => {
    const scope = Object.values(snap.metrics).filter(
      (m) =>
        (region === "ALL" || m.region === region) &&
        (!filter || status(m) === filter),
    );
    return searchMetrics(scope, q);
  }, [snap.metrics, region, filter, q]);
  useLayoutEffect(() => {
    scroll.current?.scrollTo(0, 0);
  }, [region, filter, q]);

  const columns = useMemo(() => metricColumns(open), [open]);
  const table = useReactTable({
    data,
    columns,
    getRowId: (m) => m.id,
    defaultColumn: {
      sortUndefined: "last",
      sortingFn: (a, b, id) => collator.compare(a.getValue(id), b.getValue(id)),
    },
    enableMultiSort: false,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  const { rows } = table.getRowModel();
  const [sort] = table.getState().sorting;
  const selected = rows.map((row) => row.original);
  const importable = selected.filter((m) => m.mode !== "derived");
  const withData = selected.filter((m) => m.rows.length > 0);
  return (
    <section className="panel manage">
      <search className="management-tools" aria-label="指标筛选">
        <SearchBox q={q} set={setQ} />
        <select
          aria-label="地区筛选"
          value={region}
          onChange={(e) => setRegion(e.target.value)}
        >
          <option value="ALL">全部地区</option>
          {regions.map((r) => (
            <option key={r} value={r}>
              {countries[r].name}
            </option>
          ))}
        </select>
        <select
          aria-label="状态筛选"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">全部状态</option>
          {statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <span className="muted" role="status">
          {sort && (
            <span className="sr-only">
              按{String(table.getColumn(sort.id)?.columnDef.header)}
              {sort.desc ? "降序" : "升序"}排列，
            </span>
          )}
          共 {rows.length} 项
        </span>
        {rows.length > 0 && (
          <div className="management-exports">
            {importable.length > 0 && (
              <a
                className="link"
                href={
                  "/api/export?template=true&ids=" +
                  importable.map((m) => m.id).join(",")
                }
              >
                <FileDown size={18} trigger="none" /> CSV 模板
                <span className="muted">{importable.length} 项</span>
              </a>
            )}
            {withData.length > 0 ? (
              <a className="link" href={download(withData)}>
                <Download size={18} trigger="none" /> 导出筛选结果
                <span className="muted">{withData.length} 项</span>
              </a>
            ) : (
              <span className="muted">暂无可导出记录</span>
            )}
          </div>
        )}
      </search>
      <div
        ref={scroll}
        className="metric-scroll"
        role="region"
        aria-label="指标列表"
        tabIndex={0}
        onFocus={(event) => {
          // Browsers can leave a partially visible column under the sticky header.
          if (event.target.matches("button:focus-visible")) {
            event.target.scrollIntoView({
              block: "nearest",
              inline: "nearest",
            });
          }
        }}
      >
        <table>
          <caption className="sr-only">
            各经济体宏观指标，可按列标题排序，点击指标查看详情
          </caption>
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map(({ id, column, getContext }) => {
                  const sort = column.getIsSorted();
                  const Icon =
                    sort === "asc"
                      ? ArrowUp
                      : sort === "desc"
                        ? ArrowDown
                        : ArrowUpDown;
                  const label = flexRender(
                    column.columnDef.header,
                    getContext(),
                  );
                  return (
                    <th
                      key={id}
                      scope="col"
                      aria-sort={
                        sort === "asc"
                          ? "ascending"
                          : sort === "desc"
                            ? "descending"
                            : undefined
                      }
                    >
                      {column.getCanSort() ? (
                        <button
                          type="button"
                          aria-description="可排序"
                          onClick={column.getToggleSortingHandler()}
                        >
                          {label} <Icon size={14} trigger="none" />
                        </button>
                      ) : (
                        label
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} onClick={() => open(row.original)}>
                {row.getVisibleCells().map((cell) => {
                  const value = flexRender(
                    cell.column.columnDef.cell,
                    cell.getContext(),
                  );
                  return cell.column.id === "name" ? (
                    <th key={cell.id} scope="row">
                      {value}
                    </th>
                  ) : (
                    <td key={cell.id}>{value}</td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <div className="empty">
          没有匹配的指标
          <button
            className="link"
            onClick={() => {
              setFilter("");
              setRegion("ALL");
              setQ("");
            }}
          >
            清空筛选
          </button>
        </div>
      )}
    </section>
  );
}

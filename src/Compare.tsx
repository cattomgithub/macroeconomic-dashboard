import { useMemo, useState } from "react";
import ChartLine from "kubai-icons-react/line/icons/chart-line";
import ChevronDown from "kubai-icons-react/line/icons/chevron-down";
import Download from "kubai-icons-react/duotone/icons/download";
import Expand from "kubai-icons-react/line/icons/expand";
import Table from "kubai-icons-react/line/icons/table";
import { Chart } from "./chart";
import {
  charts,
  seriesStyle,
  countries,
  download,
  fmt,
  last,
  period,
  since,
  timestamp,
  type Metric,
  type Metrics,
} from "./data";
import { InfoTip, LatestValue, Modal, Years } from "./ui";

function TrendTable({
  series,
  years,
  name,
  chart,
}: {
  series: Metric[];
  years: number;
  name: string;
  chart: (typeof charts)[number];
}) {
  const [limit, setLimit] = useState(50);
  const rows = useMemo(() => {
    const start = since(years);
    // Keep distinct frequencies separate, e.g. monthly LPR and daily rates.
    const byPeriod = new Map<string, Record<string, number>>();
    for (const m of series) {
      for (const [p, value] of m.rows) {
        if (timestamp(p) < start) continue;
        if (!byPeriod.has(p)) byPeriod.set(p, {});
        byPeriod.get(p)![m.id] = value;
      }
    }
    return Array.from(byPeriod).sort(([a], [b]) => timestamp(b) - timestamp(a));
  }, [series, years]);
  if (!rows.length) return <div className="chart empty">所选时段暂无数据</div>;
  return (
    <div
      className="chart trend-table"
      role="region"
      aria-label={name + "数据"}
      tabIndex={0}
    >
      <table>
        <caption className="sr-only">
          {name} · 近 {years} 年，破折号表示当期无观测值
        </caption>
        <thead>
          <tr>
            <th scope="col">统计期</th>
            {series.map((m) => (
              <th scope="col" key={m.id}>
                {seriesStyle(m, chart).name}
                {m.id === "US_rate" ? "上限" : m.id === "US_low" ? "下限" : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map(([p, values]) => (
            <tr key={p}>
              <th scope="row">{period(p)}</th>
              {series.map((m) => (
                <td key={m.id}>{fmt(m, values[m.id])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > limit && (
        <button className="link more" onClick={() => setLimit(limit + 100)}>
          加载更多
        </button>
      )}
    </div>
  );
}

export function Compare({
  ms,
  full = false,
  initial = 0,
}: {
  ms: Metrics;
  full?: boolean;
  initial?: number;
}) {
  const [year, setYear] = useState(5);
  const [i, setI] = useState(initial);
  const [hidden, setHidden] = useState<string[]>([]);
  const [zoom, setZoom] = useState(false);
  const [table, setTable] = useState(false);
  const chart = charts[i];
  const { name, note, ids } = chart;
  const legend = useMemo(() => ids.map((id) => ms[id]), [ids, ms]);
  const active = useMemo(
    () =>
      legend
        .filter((m) => !hidden.includes(m.id))
        .flatMap((m) => (m.id === "US_rate" ? [m, ms.US_low] : [m])),
    [ms, hidden, legend],
  );
  const latest = last(legend[0])?.[0];
  const sharedPeriod = latest && legend.every((m) => last(m)?.[0] === latest);
  const warnings = active.filter((m) => m.error || m.freshness?.stale);
  const viewLabel = table ? "切换到趋势图" : "切换到数据表";
  function body(expanded: boolean) {
    return (
      <>
        <div className="panel-header">
          <div className="chart-heading">
            <h2 aria-label={name}>
              <label className="select-title">
                {name}
                <ChevronDown size={16} trigger="none" />
                <select
                  aria-label={`趋势指标 · ${name}`}
                  value={i}
                  onChange={(e) => {
                    setHidden([]);
                    setI(Number(e.target.value));
                  }}
                >
                  {charts.map((c, j) => (
                    <option key={c.name} value={j}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </h2>
            <InfoTip note={note} />
            {sharedPeriod && <small>{period(latest)}</small>}
          </div>
          <div className="chart-actions">
            <Years value={year} change={setYear} />
            <button
              className="icon"
              aria-label={viewLabel}
              title={viewLabel}
              onClick={() => setTable(!table)}
            >
              {table ? (
                <ChartLine size={18} trigger="none" />
              ) : (
                <Table size={18} trigger="none" />
              )}
            </button>
            {(full || expanded) && (
              <a
                className="icon"
                href={download(active, year)}
                aria-label="导出图表数据"
                title="导出图表数据"
              >
                <Download size={18} trigger="none" />
              </a>
            )}
            {!expanded && (
              <button
                className="icon"
                aria-label="放大图表"
                title="放大图表"
                aria-haspopup="dialog"
                onClick={() => setZoom(true)}
              >
                <Expand size={18} trigger="none" />
              </button>
            )}
          </div>
        </div>
        <div
          className="legend"
          role="group"
          aria-label={
            ids.length > 1 && new Set(legend.map((m) => m.region)).size === 1
              ? "显示序列"
              : "显示经济体"
          }
          data-metric={ids[0]}
          data-common-period={!!sharedPeriod}
        >
          {legend.map((m) => {
            const style = seriesStyle(m, chart);
            const lower = m.id === "US_rate" ? ms.US_low : undefined;
            const metricName = lower ? countries.US.rate : m.name;
            const date = period(last(m)?.[0]);
            const selected = !hidden.includes(m.id);
            const locked = selected && hidden.length === ids.length - 1;
            return (
              <button
                key={m.id}
                aria-pressed={selected}
                aria-disabled={locked}
                title={metricName + " · " + date}
                onClick={() =>
                  !locked &&
                  setHidden(
                    selected
                      ? [...hidden, m.id]
                      : hidden.filter((id) => id !== m.id),
                  )
                }
              >
                <i
                  aria-hidden
                  className={style.symbol}
                  style={{ backgroundColor: `var(--${style.color})` }}
                />
                <span>{style.name}</span>
                <small className={sharedPeriod ? "sr-only" : undefined}>
                  {date}
                </small>
                <strong>
                  <span className="sr-only">{metricName}</span>
                  <LatestValue m={m} lower={lower} />
                </strong>
              </button>
            );
          })}
        </div>
        {warnings.length > 0 && (
          <p className="warn" role="status">
            {warnings
              .map((m) => m.name + (m.error ? "更新失败" : "数据滞后"))
              .join("、")}
            ，请核对统计期。
          </p>
        )}
        {table ? (
          <TrendTable
            key={i + "-" + year}
            series={active}
            years={year}
            name={name}
            chart={chart}
          />
        ) : (
          <Chart series={active} years={year} definition={chart} />
        )}
        {(full || expanded) && <p className="note">{note}</p>}
      </>
    );
  }
  return (
    <section
      className={"panel trend" + (full ? " full" : "")}
      aria-label={name}
    >
      {body(false)}
      {zoom && (
        <Modal title={name} close={() => setZoom(false)} wide>
          {body(true)}
        </Modal>
      )}
    </section>
  );
}

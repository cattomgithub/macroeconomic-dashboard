import { useMemo, useState } from "react";
import ChartLine from "kubai-icons-react/line/icons/chart-line";
import ChevronDown from "kubai-icons-react/line/icons/chevron-down";
import Download from "kubai-icons-react/duotone/icons/download";
import Expand from "kubai-icons-react/line/icons/expand";
import Table from "kubai-icons-react/line/icons/table";
import { Chart } from "./chart";
import {
  charts,
  chartSeries,
  countries,
  download,
  fmt,
  last,
  period,
  regions,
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
}: {
  series: Metric[];
  years: number;
  name: string;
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
                {countries[m.region].name}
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
  const [chosen, setChosen] = useState(regions);
  const [zoom, setZoom] = useState(false);
  const [table, setTable] = useState(false);
  const active = useMemo(
    () => chartSeries(ms, i, i < 4 ? chosen : regions),
    [ms, chosen, i],
  );
  const { name, note } = charts[i];
  const legend = (i < 4 ? regions : [i === 4 ? "US" : "EA"]).map(
    (r) => chartSeries(ms, i, [r])[0],
  );
  const latest = last(legend[0])?.[0];
  const sharedPeriod = latest && legend.every((m) => last(m)?.[0] === latest);
  const viewLabel = table ? "切换到趋势图" : "切换到数据表";
  function toggle(r: string) {
    setChosen(
      chosen.includes(r)
        ? chosen.filter((x) => x !== r)
        : regions.filter((x) => x === r || chosen.includes(x)),
    );
  }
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
                  aria-label="趋势指标"
                  value={i}
                  onChange={(e) => setI(Number(e.target.value))}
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
          aria-label="显示经济体"
          data-metric={charts[i].key}
          data-common-period={!!sharedPeriod}
        >
          {legend.map((m) => {
            const r = m.region;
            const lower = m.id === "US_rate" ? ms.US_low : undefined;
            const metricName = lower ? countries.US.rate : m.name;
            const date = period(last(m)?.[0]);
            const selected = i >= 4 || chosen.includes(r);
            const locked = i >= 4 || (chosen.length === 1 && selected);
            return (
              <button
                key={r}
                aria-pressed={selected}
                aria-disabled={locked}
                title={metricName + " · " + date}
                onClick={() => !locked && toggle(r)}
              >
                <i
                  aria-hidden
                  className={countries[r].symbol}
                  style={{ backgroundColor: `var(--${r})` }}
                />
                <span>{countries[r].name}</span>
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
        {table ? (
          <TrendTable
            key={i + "-" + year}
            series={active}
            years={year}
            name={name}
          />
        ) : (
          <Chart series={active} years={year} />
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

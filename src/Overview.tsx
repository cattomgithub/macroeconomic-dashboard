import { useState } from "react";
import {
  Activity,
  ArrowUpRight,
  ChartPie,
  ChartSpline,
  ChevronRight,
  Landmark,
  TrendingUp,
  TriangleAlert,
  Users,
} from "lucide-react";
import { Spark } from "./chart";
import { Compare } from "./Compare";
import {
  countries,
  fmt,
  last,
  period,
  regions,
  status,
  type Metric,
  type Metrics,
  type Snapshot,
} from "./data";
import { Change, Flag, LatestValue, matches, SearchBox, Value } from "./ui";

const icons = [Activity, TrendingUp, ChartPie, Users, Landmark, ChartSpline];
const mainIds: Record<string, string[]> = {
  US: ["US_gdp", "US_pce", "US_unemp", "US_rate", "US_10y"],
  EA: ["EA_gdp", "EA_cpi", "EA_unemp", "EA_rate", "EA_10y"],
  JP: ["JP_gdp", "JP_core", "JP_unemp", "JP_rate", "JP_10y"],
  CN: ["CN_gdp", "CN_cpi", "CN_unemp", "CN_rate", "CN_10y"],
};
type Open = (m: Metric) => void;

function Rates({ ms, open, go }: { ms: Metrics; open: Open; go: () => void }) {
  return (
    <section className="panel rates" aria-label="政策利率">
      <div className="panel-header">
        <h2>政策利率</h2>
        <button className="link" onClick={go} aria-label="查看对比，政策利率">
          查看对比 <ArrowUpRight size={16} aria-hidden />
        </button>
      </div>
      <div className="rate-list">
        {regions.map((r) => {
          const m = ms[r + "_rate"];
          return (
            <button
              className="rate"
              key={r}
              onClick={() => open(m)}
              aria-haspopup="dialog"
            >
              <Flag r={r} />
              <span>
                <b>{countries[r].name}</b>
                <small>{countries[r].rate}</small>
              </span>
              <Spark m={m} />
              <strong>
                <LatestValue m={m} lower={r === "US" ? ms.US_low : undefined} />
              </strong>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function MetricCell({ m, open }: { m: Metric; open: Open }) {
  const v = last(m),
    prev = m.rows.at(-2);
  return (
    <button className="cell" onClick={() => open(m)} aria-haspopup="dialog">
      <span className="cell-meta">
        <span className="sr-only">{countries[m.region].name} </span>
        <b>{m.group === 4 ? m.name.replace(/(\d+) 年期/, "$1Y") : m.name}</b>
        <small>
          {m.error && (
            <TriangleAlert size={13} className="warn" aria-label="更新失败" />
          )}
          {v ? period(v[0]) + (v[2] ? " · 手动" : "") : status(m)}
          {prev && <span className="previous">前值 {fmt(m, prev[1])}</span>}
        </small>
      </span>
      <Spark m={m} />
      <span className="cell-value">
        <strong>
          <Value m={m} />
        </strong>
        {prev && <Change m={m} />}
      </span>
    </button>
  );
}

export function Overview({
  snap,
  open,
  showRegion,
  showRates,
}: {
  snap: Snapshot;
  open: Open;
  showRegion: (r: string) => void;
  showRates: () => void;
}) {
  const [tab, setTab] = useState(0);
  const [q, setQ] = useState("");
  const ms = snap.metrics;
  const items = Object.values(ms).filter((m) =>
    q.trim() ? matches(m, q) : m.group === tab - 1,
  );
  return (
    <>
      <div className="top">
        <Compare ms={ms} />
        <Rates ms={ms} open={open} go={showRates} />
      </div>
      <section className="matrix" aria-label="各经济体指标">
        <div className="filters">
          <div className="tabs" role="group" aria-label="指标类别">
            {["核心指标", ...snap.groups].map((name, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={name}
                  aria-pressed={i === tab && !q.trim()}
                  onClick={() => {
                    setTab(i);
                    setQ("");
                  }}
                >
                  <Icon size={16} aria-hidden />
                  {name}
                </button>
              );
            })}
          </div>
          <SearchBox q={q} set={setQ} />
          <span className="sr-only" role="status">
            {q.trim() && `匹配 ${items.length} 项指标`}
          </span>
        </div>
        <div className="matrix-grid">
          {regions.map((r) => {
            const list =
              tab || q.trim()
                ? items.filter((m) => m.region === r)
                : mainIds[r].map((key) => ms[key]);
            return (
              <section className="panel country-panel" key={r}>
                <h2>
                  <button className="country" onClick={() => showRegion(r)}>
                    <Flag r={r} />
                    {countries[r].name}
                    <span>{r}</span>
                    <span className="sr-only">数据管理</span>
                    <ChevronRight size={17} aria-hidden />
                  </button>
                </h2>
                {list.map((m) => (
                  <MetricCell key={m.id} m={m} open={open} />
                ))}
                {!list.length && <p className="empty">无匹配指标</p>}
              </section>
            );
          })}
        </div>
        <p className="note">
          小图显示近五年走势。变动与上次观测值相比，利率用基点（bp），其他百分比用百分点。
        </p>
      </section>
    </>
  );
}

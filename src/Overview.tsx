import { useState } from "react";
import Home from "kubai-icons-react/duotone/icons/home";
import Wallet from "kubai-icons-react/duotone/icons/wallet";
import Globe from "kubai-icons-react/duotone/icons/globe";
import ChartLine from "kubai-icons-react/duotone/icons/chart-line";
import Activity from "kubai-icons-react/duotone/icons/activity";
import ArrowUpRight from "kubai-icons-react/line/icons/arrow-up-right";
import ChartArea from "kubai-icons-react/duotone/icons/chart-area";
import ChartColumnIncreasing from "kubai-icons-react/duotone/icons/chart-column-increasing";
import ChevronRight from "kubai-icons-react/line/icons/chevron-right";
import Coins from "kubai-icons-react/duotone/icons/coins";
import Landmark from "kubai-icons-react/duotone/icons/landmark";
import TriangleAlert from "kubai-icons-react/line/icons/triangle-alert";
import Users from "kubai-icons-react/duotone/icons/users";
import { Spark } from "./chart";
import { Compare } from "./Compare";
import {
  countries,
  coreRegions,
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

const icons = [
  Activity,
  ChartColumnIncreasing,
  Coins,
  Users,
  Landmark,
  ChartArea,
  Home,
  Wallet,
  Globe,
  ChartLine,
];
const mainIds: Record<string, string[]> = {
  US: ["US_gdp", "US_pce", "US_unemp", "US_rate", "US_10y"],
  EA: ["EA_gdp", "EA_cpi", "EA_unemp", "EA_rate", "EA_10y"],
  JP: ["JP_gdp", "JP_core", "JP_unemp", "JP_rate", "JP_10y"],
  CN: ["CN_gdp", "CN_cpi", "CN_unemp", "CN_rate", "CN_10y"],
};
const marketGroups = [
  {
    name: "外汇与黄金",
    ids: [
      "GL_dxy",
      "GL_usdjpy",
      "GL_eurusd",
      "GL_usdcnh",
      "GL_cnh_close",
      "GL_gold_spot",
    ],
  },
  {
    name: "能源、金属与运价",
    ids: [
      "GL_brent",
      "GL_wti",
      "EA_ttf",
      "GL_copper",
      "GL_gold",
      "GL_copper_gold",
      "GL_bdi",
    ],
  },
  {
    name: "波动率与股指",
    ids: ["GL_vix", "GL_move", "GL_sp500", "GL_nikkei", "GL_sx5e", "GL_csi300"],
  },
];
type Open = (m: Metric) => void;

function Rates({ ms, open, go }: { ms: Metrics; open: Open; go: () => void }) {
  return (
    <section className="panel rates" aria-label="政策利率">
      <div className="panel-header">
        <h2>政策利率</h2>
        <button className="link" onClick={go} aria-label="查看对比，政策利率">
          查看对比 <ArrowUpRight size={16} trigger="none" />
        </button>
      </div>
      <div className="rate-list">
        {coreRegions.map((r) => {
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
                {(m.error || m.freshness?.stale) && (
                  <small className="warn">
                    {status(m)} · {period(last(m)?.[0])}
                  </small>
                )}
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
            <TriangleAlert
              size={16}
              variant="fill"
              className="warn"
              title="更新失败"
              trigger="none"
            />
          )}
          {v ? period(v[0]) + (v[2] ? " · 手动" : "") : status(m)}
          {v && (m.error || m.freshness?.stale) && (
            <span className="warn">{status(m)}</span>
          )}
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
  const core = tab === 0 && !q.trim();
  const byMarket = !q.trim() && snap.groups[tab - 1] === "市场与风险";
  const sections = byMarket
    ? marketGroups.map((g) => ({
        name: g.name,
        region: "",
        list: g.ids.map((id) => ms[id]),
      }))
    : (core ? coreRegions : regions)
        .map((r) => ({
          name: countries[r].name,
          region: r,
          list: core
            ? mainIds[r].map((key) => ms[key])
            : items.filter((m) => m.region === r),
        }))
        .filter((section) => section.list.length);
  return (
    <>
      <div className="top">
        <Compare ms={ms} />
        <Rates ms={ms} open={open} go={showRates} />
      </div>
      <section className="matrix" aria-label="各经济体指标">
        <div className="filters">
          <div className="tabs track" role="group" aria-label="指标类别">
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
                  <Icon size={18} trigger="none" />
                  {name}
                </button>
              );
            })}
          </div>
          <SearchBox q={q} set={setQ} />
          <span className="sr-only" role="status">
            {q.trim()
              ? `匹配 ${items.length} 项指标`
              : core
                ? "核心指标"
                : `${snap.groups[tab - 1]}，共 ${items.length} 项`}
          </span>
        </div>
        {!sections.length && <p className="empty">没有匹配的指标</p>}
        <div
          className="matrix-grid"
          data-core={core}
          data-count={sections.length}
        >
          {sections.map(({ name, region: r, list }) => {
            return (
              <section className="panel country-panel" key={name}>
                <h2>
                  {r ? (
                    <button className="country" onClick={() => showRegion(r)}>
                      <Flag r={r} />
                      {name}
                      <span>{r}</span>
                      <span className="sr-only">数据管理</span>
                      <ChevronRight size={16} trigger="none" />
                    </button>
                  ) : (
                    <span className="country">{name}</span>
                  )}
                </h2>
                {list.map((m) => (
                  <MetricCell key={m.id} m={m} open={open} />
                ))}
              </section>
            );
          })}
        </div>
        <p className="note">
          小图显示近五年内的可用数据。变动与上次观测值相比，利率用基点（bp），其他百分比用百分点。
        </p>
      </section>
    </>
  );
}

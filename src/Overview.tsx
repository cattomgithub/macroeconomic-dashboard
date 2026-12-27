import { useRef, useState } from "react";
import ChevronDown from "kubai-icons-react/line/icons/chevron-down";
import ChevronRight from "kubai-icons-react/line/icons/chevron-right";
import TriangleAlert from "kubai-icons-react/line/icons/triangle-alert";
import { Spark } from "./chart";
import { Compare } from "./Compare";
import {
  countries,
  coreRegions,
  fmt,
  last,
  period,
  regions,
  since,
  status,
  timestamp,
  type Metric,
  type Metrics,
  type Snapshot,
} from "./data";
import {
  Change,
  Flag,
  InfoTip,
  LatestValue,
  rangeIssue,
  searchMetrics,
  SearchBox,
  Value,
} from "./ui";

const mainIds: Record<string, string[]> = {
  US: ["US_yoy", "US_pce", "US_unemp", "US_rate", "US_10y"],
  EA: ["EA_yoy", "EA_cpi", "EA_unemp", "EA_rate", "EA_10y"],
  JP: ["JP_yoy", "JP_core", "JP_unemp", "JP_rate", "JP_10y"],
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
  const [expanded, setExpanded] = useState(false);
  const title = "政策利率与 LPR";
  return (
    <section
      className="panel rates"
      aria-label={title}
      data-expanded={expanded}
    >
      <div className="panel-header">
        <h2>
          <span className="rates-title">{title}</span>
          <button
            className="rate-toggle"
            aria-expanded={expanded}
            aria-controls="policy-rates"
            onClick={() => setExpanded(!expanded)}
          >
            {title}
            <ChevronDown size={16} trigger="none" />
          </button>
        </h2>
        <button className="link" onClick={go} aria-label={`查看对比，${title}`}>
          查看对比 <ChevronRight size={16} trigger="none" />
        </button>
      </div>
      <div className="rate-list" id="policy-rates">
        {coreRegions.map((r) => {
          const m = ms[r + "_rate"];
          const lower = r === "US" ? ms.US_low : undefined;
          const issue = rangeIssue(m, lower);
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
                <span className="rate-period muted">
                  {period(last(m)?.[0])}
                </span>
                <small>{countries[r].rate}</small>
                {(m.error || m.freshness?.stale) && (
                  <small className="warn">{status(m)}</small>
                )}
                {issue && <small className="warn">{issue}</small>}
                {lower && (lower.error || lower.freshness?.stale) && (
                  <small className="warn">下限{status(lower)}</small>
                )}
              </span>
              <Spark m={m} />
              <strong>
                <LatestValue m={m} lower={lower} />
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
  const filters = useRef<HTMLDivElement>(null);
  const growthButton = useRef<HTMLButtonElement>(null);
  const categories = ["核心指标", ...snap.groups];
  const growth = categories.indexOf("经济增长");
  const ms = snap.metrics;
  const query = q.trim();
  const items = query
    ? searchMetrics(Object.values(ms), query)
    : Object.values(ms).filter((m) => m.group === tab - 1);
  const core = tab === 0 && !query;
  const gdpNote = "实际 GDP 同比采用美国和欧元区的季调数据、日本的原始数据。";
  const byMarket = !query && categories[tab] === "市场与风险";
  const order = query
    ? [...new Set(items.map((m) => m.region))]
    : core
      ? coreRegions
      : regions;
  const sections = byMarket
    ? marketGroups.map((g) => ({
        name: g.name,
        region: "",
        list: g.ids.map((id) => ms[id]),
      }))
    : order
        .map((r) => ({
          name: countries[r].name,
          region: r,
          list: core
            ? mainIds[r].map((key) => ms[key])
            : items.filter((m) => m.region === r),
        }))
        .filter((section) => section.list.length);
  const visible = sections.flatMap(({ list }) => list);
  const start = since(5);
  const hasSpark = visible.some((m) => {
    const row = last(m);
    return row && timestamp(row[0]) >= start;
  });
  const hasChange = visible.some((m) => m.rows.length > 1);
  function chooseCategory(i: number) {
    setTab(i);
    setQ("");
  }

  return (
    <>
      <div className="top">
        <Compare ms={ms} />
        <Rates ms={ms} open={open} go={showRates} />
      </div>
      <section className="matrix" aria-label="各经济体指标">
        <div className="filters" ref={filters}>
          <div className="tabs" role="group" aria-label="指标类别">
            {categories.map((name, i) => (
              <button
                key={name}
                ref={i === growth ? growthButton : undefined}
                aria-pressed={i === tab && !query}
                onClick={() => chooseCategory(i)}
              >
                {name}
              </button>
            ))}
          </div>
          <select
            className="category-picker"
            aria-label="指标类别"
            value={query ? "" : tab}
            onChange={(e) => chooseCategory(Number(e.target.value))}
          >
            {query && (
              <option value="" disabled>
                全部分类
              </option>
            )}
            {categories.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
          <SearchBox q={q} set={setQ} />
          <span className="sr-only" role="status">
            {query
              ? `匹配 ${visible.length} 项指标`
              : `${categories[tab]}，共 ${visible.length} 项`}
          </span>
        </div>
        {core && (
          <p className="gdp-note muted">
            <span className="gdp-explanation">{gdpNote}</span>
            <span className="gdp-short">
              实际 GDP 同比 <InfoTip note={gdpNote} />
            </span>
            {growth > 0 && (
              <button
                className="link"
                onClick={() => {
                  chooseCategory(growth);
                  const target = growthButton.current?.offsetWidth
                    ? growthButton.current
                    : filters.current?.querySelector("select");
                  target?.focus();
                }}
              >
                查看 GDP 环比与折年率
              </button>
            )}
          </p>
        )}
        {!sections.length && (
          <div className="empty">
            没有匹配的指标
            <button
              className="link"
              onClick={() => {
                chooseCategory(query ? tab : 0);
                filters.current?.querySelector("input")?.focus();
              }}
            >
              清空筛选
            </button>
          </div>
        )}
        <div className="matrix-grid" data-core={core}>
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
                <div className="metric-list">
                  {list.map((m) => (
                    <MetricCell key={m.id} m={m} open={open} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
        {(hasSpark || hasChange) && (
          <p className="note">
            {hasSpark && (
              <span className="spark-note">
                小图显示近五年内的可用数据，纵轴各自缩放。
              </span>
            )}
            {hasChange && "变动与上次观测值相比。"}
          </p>
        )}
      </section>
    </>
  );
}

import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  ChartNoAxesCombined,
  Database,
  Sun,
  Moon,
  Download,
  RefreshCw,
  ChevronDown,
  Clock3,
  Maximize2,
  ArrowUpRight,
  Search,
  Activity,
  TrendingUp,
  ChartPie,
  Users,
  Landmark,
  ChartSpline,
  Upload,
  X,
  Info,
  ArrowDownRight,
  ExternalLink,
  Check,
  TriangleAlert,
  ChevronRight,
  FileDown,
  Minus,
} from "lucide-react";
import "@fontsource-variable/inter";
import "./style.css";
import {
  charts,
  countries,
  regions,
  chartSeries,
  clock,
  period,
  fmt,
  freq,
  delta,
  last,
  status,
  download,
  api,
  timestamp,
  since,
  Metric,
  Metrics,
  Snapshot,
  Job,
  Detail,
  Imported,
} from "./data";
import { Chart, Spark } from "./chart";
const icons = [Activity, TrendingUp, ChartPie, Users, Landmark, ChartSpline];
const nav = ["全球总览", "跨区对比", "数据管理"];
const mainIds = [
  ["US_gdp", "US_pce", "US_unemp", "US_rate", "US_10y"],
  ["EA_gdp", "EA_cpi", "EA_unemp", "EA_rate", "EA_10y"],
  ["JP_gdp", "JP_core", "JP_unemp", "JP_rate", "JP_10y"],
  ["CN_gdp", "CN_cpi", "CN_unemp", "CN_rate", "CN_10y"],
];
function Flag({ r }: { r: string }) {
  return <img className="flag" src={countries[r].flag} alt="" />;
}
function Logo() {
  return (
    <div className="logo flex items-center gap-2.5">
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden>
        <defs>
          <linearGradient id="logo" x2="0.7" y2="1">
            <stop stopColor="#71d8ff" />
            <stop offset="1" stopColor="#3579ff" />
          </linearGradient>
        </defs>
        <path
          d="M2 26 11 10h6L7 29H3zM11 29 24 5h6L17 29zM21 29l9-16 4 7-5 9z"
          fill="url(#logo)"
        />
      </svg>
      MacroScope
    </div>
  );
}
function Modal({
  children,
  close,
  wide = false,
}: {
  children: React.ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={wide ? "wide" : ""}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal">
        <button className="close icon" onClick={close} aria-label="关闭">
          <X size={20} />
        </button>
        {children}
      </div>
    </dialog>
  );
}
function Years({
  value,
  change,
}: {
  value: number;
  change: (y: number) => void;
}) {
  return (
    <div className="segments">
      {[1, 3, 5].map((y) => (
        <button
          key={y}
          className={y === value ? "picked" : ""}
          onClick={() => change(y)}
        >
          {y}年
        </button>
      ))}
    </div>
  );
}
function Compare({
  ms,
  full = false,
  initial = 0,
}: {
  ms: Metrics;
  full?: boolean;
  initial?: number;
}) {
  const [year, setYear] = useState(5),
    [i, setI] = useState(initial),
    [chosen, setChosen] = useState(regions),
    [zoom, setZoom] = useState(false);
  const active = chartSeries(ms, i, i < 4 ? chosen : regions);
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <label className="selectTitle">
            {charts[i].name}
            <ChevronDown size={16} />
            <select
              aria-label="趋势指标"
              value={i}
              onChange={(e) => setI(Number(e.target.value))}
            >
              {charts.map((c, j) => (
                <option key={j} value={j}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <span className="tip" tabIndex={0} data-text={charts[i].note}>
            <Info size={15} />
          </span>
        </div>
        <div className="flex items-center gap-4">
          <Years value={year} change={setYear} />
          {!zoom && (
            <button
              className="icon expand"
              onClick={() => setZoom(true)}
              title="放大图表"
            >
              <Maximize2 size={16} />
            </button>
          )}
        </div>
      </div>
      <div className="legend flex items-center gap-6">
        {(i < 4 ? regions : [i === 4 ? "US" : "EA"]).map((r) => (
          <button
            key={r}
            aria-pressed={chosen.includes(r) || i >= 4}
            disabled={i >= 4}
            onClick={() => {
              if (!chosen.includes(r)) setChosen([...chosen, r]);
              else if (chosen.length > 1)
                setChosen(chosen.filter((x) => x !== r));
            }}
          >
            <i style={{ background: countries[r].color }} />
            {countries[r].name}
          </button>
        ))}
        {(full || zoom) && (
          <a
            href={download(active, year)}
            className="ml-auto icon"
            title="导出图表数据"
          >
            <Download size={17} />
          </a>
        )}
      </div>
      <Chart series={active} years={year} />
      {(full || zoom) && <div className="note">{charts[i].note}</div>}
    </>
  );
  return (
    <section className={"panel trend " + (full ? "full" : "")}>
      {body}
      {zoom && (
        <Modal close={() => setZoom(false)} wide>
          {body}
        </Modal>
      )}
    </section>
  );
}
function Rates({
  ms,
  open,
  go,
}: {
  ms: Metrics;
  open: (m: Metric) => void;
  go: () => void;
}) {
  return (
    <section className="panel rates">
      <div className="flex items-center justify-between">
        <h2>政策利率</h2>
        <button className="icon" title="对比政策利率" onClick={go}>
          <ArrowUpRight size={19} />
        </button>
      </div>
      <div className="rateList">
        {regions.map((r) => {
          const m = ms[r + "_rate"],
            v = last(m),
            low = last(ms.US_low);
          return (
            <button className="rate" key={r} onClick={() => open(m)}>
              <Flag r={r} />
              <div>
                <b>{countries[r].name}</b>
                <small>{countries[r].rate}</small>
              </div>
              <Spark m={m} />
              <strong>
                {r === "US" && low && low[0] === v?.[0]
                  ? fmt(ms.US_low, low[1], false) + "–"
                  : ""}
                {fmt(m, v?.[1])}
              </strong>
            </button>
          );
        })}
      </div>
    </section>
  );
}
function Change({ m }: { m: Metric }) {
  const d = delta(m);
  if (!d) return <span className="muted">—</span>;
  return (
    <span
      className={"delta " + (d.n > 0 ? "plus" : d.n < 0 ? "minus" : "")}
      title={"较上次观测 " + d.text + d.unit}
    >
      {d.n !== 0 ? (
        d.n > 0 ? (
          <ArrowUpRight size={13} />
        ) : (
          <ArrowDownRight size={13} />
        )
      ) : (
        <Minus size={12} />
      )}
      {d.n ? d.text.replace(/^[-+]/, "") : d.text}
    </span>
  );
}
function SearchBox({ q, set }: { q: string; set: (v: string) => void }) {
  return (
    <label className="search">
      <Search size={16} />
      <input
        placeholder="搜索指标"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      {q && (
        <button onClick={() => set("")} aria-label="清空搜索">
          <X size={15} />
        </button>
      )}
    </label>
  );
}
function matches(m: Metric, q: string) {
  return (m.name + m.id + m.desc + m.source + countries[m.region].name)
    .toLowerCase()
    .replaceAll(" ", "")
    .includes(q.trim().toLowerCase().replaceAll(" ", ""));
}
type Open = (m: Metric) => void;
function Matrix({
  snap,
  open,
  showRegion,
}: {
  snap: Snapshot;
  open: Open;
  showRegion: (r: string) => void;
}) {
  const [tab, setTab] = useState(0),
    [q, setQ] = useState("");
  const ms = snap.metrics;
  return (
    <section className="panel matrix">
      <div className="filters">
        <div className="tabs">
          {["核心指标", ...snap.groups].map((name, i) => {
            const Icon = icons[i];
            return (
              <button
                key={name}
                className={i === tab ? "on" : ""}
                onClick={() => {
                  setTab(i);
                  setQ("");
                }}
              >
                <Icon size={16} />
                {name}
              </button>
            );
          })}
        </div>
        <SearchBox q={q} set={setQ} />
      </div>
      <div className="matrixGrid">
        {regions.map((r, i) => {
          const items = q
            ? Object.values(ms).filter((m) => m.region === r && matches(m, q))
            : tab
              ? Object.values(ms).filter(
                  (m) => m.region === r && m.group === tab - 1,
                )
              : mainIds[i].map((k) => ms[k]);
          return (
            <div key={r} className="col">
              <button className="country" onClick={() => showRegion(r)}>
                <Flag r={r} />
                {countries[r].name}
                <span>{r}</span>
                <ChevronRight size={16} className="ml-auto" />
              </button>
              {items.map((m) => {
                const v = last(m),
                  prev = m.rows.at(-2);
                return (
                  <button className="cell" key={m.id} onClick={() => open(m)}>
                    <div
                      className="cellMeta"
                      title={
                        prev
                          ? period(prev[0]) + " 前值 " + fmt(m, prev[1])
                          : m.name
                      }
                    >
                      <b title={m.name}>
                        {m.group === 4
                          ? m.name.replace(/(\d+) 年期/, "$1Y")
                          : m.name}
                      </b>
                      <small>
                        {m.error && <TriangleAlert size={12} />}
                        {v ? period(v[0]) + (v[2] ? " · 手动" : "") : status(m)}
                        {prev && (
                          <span className="previous">
                            前值 {fmt(m, prev[1])}
                          </span>
                        )}
                      </small>
                    </div>
                    <Spark m={m} />
                    <div className="cellVal">
                      <strong>{fmt(m, v?.[1])}</strong>
                      {prev ? <Change m={m} /> : null}
                    </div>
                  </button>
                );
              })}
              {!items.length && <div className="empty">无匹配指标</div>}
            </div>
          );
        })}
      </div>
      <div className="matrixFoot">
        小图显示近五年走势。变动与上次观测值相比，利率用基点（bp），其他百分比用百分点。
      </div>
    </section>
  );
}
function Indicator({
  m,
  ms,
  close,
  showImport,
}: {
  m: Metric;
  ms: Metrics;
  close: () => void;
  showImport: () => void;
}) {
  const [data, setData] = useState<Detail>(),
    [year, setYear] = useState(5),
    [section, setSection] = useState<keyof Detail>("rows"),
    [more, setMore] = useState(30),
    [err, setErr] = useState("");
  useEffect(() => {
    api<Detail>("series/" + m.id)
      .then(setData)
      .catch((e) => setErr(e.message));
  }, [m]);
  const v = last(m),
    prev = m.rows.at(-2);
  const all = data?.[section] || [];
  const rows = (section === "rows" ? [...all].reverse() : all).filter(
    (r) => timestamp(r.period) >= since(year),
  );
  const series = m.id === "US_rate" ? [m, ms.US_low] : [m];
  const link = data?.rows.at(-1);
  return (
    <Modal close={close}>
      <div className="flex gap-2 items-center">
        <Flag r={m.region} />
        <span className="muted">
          {countries[m.region].name} / {freq[m.freq]}
        </span>
      </div>
      <h1>{m.name}</h1>
      <p className="note">{m.desc}</p>
      {(m.error || err) && <p className="warn">{m.error || err}</p>}
      {v ? (
        <>
          <div className="stats">
            <div>
              <small>
                最新值 · {period(v[0])}
                {v[2] ? " · 手动" : ""}
              </small>
              <strong>{fmt(m, v[1])}</strong>
            </div>
            <div>
              <small>前值 · {period(prev?.[0])}</small>
              <strong>{fmt(m, prev?.[1])}</strong>
            </div>
            <div>
              <small>变动{delta(m)?.unit ? " · " + delta(m)?.unit : ""}</small>
              <Change m={m} />
            </div>
          </div>
          <div className="flex justify-between items-center">
            <h2>{m.id === "US_rate" ? "目标区间 · 虚线为下限" : "历史走势"}</h2>
            <Years value={year} change={setYear} />
          </div>
          <Chart series={series} years={year} detail={series.length === 1} />
        </>
      ) : (
        <div className="empty">
          {m.mode === "ended"
            ? "原冠名已停发，可导入历史数据。"
            : "暂无可核验的公开数据，可通过 CSV 补充。"}
        </div>
      )}
      <div className="provenance">
        <p>
          来源　
          {m.url ? (
            <a
              className="link"
              href={
                link && !link.manual && link.source?.startsWith("https://")
                  ? link.source
                  : m.url
              }
              target="_blank"
              rel="noreferrer"
            >
              {m.source} <ExternalLink size={13} />
            </a>
          ) : (
            m.source
          )}
          {link?.manual ? " · 手动来源 " + link.source : ""}
        </p>
        <p>
          覆盖　
          {v
            ? period(m.rows[0][0]) +
              " – " +
              period(v[0]) +
              " · " +
              m.rows.length +
              " 期"
            : "—"}
          　 最近更新　{clock(m.stamp)}
        </p>
        <p>
          代码　{m.id}　 单位　{m.unit}
        </p>
      </div>
      <div className="flex gap-3 items-center flex-wrap historyTabs">
        {(["rows", "imports", "history"] as const).map((key, i) => (
          <button
            key={key}
            onClick={() => {
              setSection(key);
              setMore(30);
            }}
            className={section === key ? "link" : ""}
          >
            {["历史数据", "手动数据", "修订前记录"][i]}
          </button>
        ))}
        {m.mode !== "derived" && (
          <button className="ml-auto link" onClick={showImport}>
            <Upload size={14} /> 导入
          </button>
        )}
        {v && (
          <a className="link" href={download(series, year)}>
            <Download size={14} /> 导出
          </a>
        )}
      </div>
      {rows.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th>统计期</th>
              <th>数值</th>
              <th>发布日期</th>
              <th>{section === "history" ? "原入库时间" : "来源"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, more).map((r, i) => (
              <tr key={i}>
                <td>{period(r.period)}</td>
                <td>{fmt(m, r.value)}</td>
                <td>{r.published || "—"}</td>
                <td>
                  {section === "history" ? (
                    clock(r.stamp)
                  ) : r.manual ? (
                    r.source
                  ) : m.mode === "derived" ? (
                    "本地计算"
                  ) : r.source ? (
                    <a
                      className="link"
                      target="_blank"
                      rel="noreferrer"
                      href={r.source}
                    >
                      公开来源
                    </a>
                  ) : (
                    "公开来源"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="empty">此时段暂无记录</p>
      )}
      {rows.length > more && (
        <button className="link more" onClick={() => setMore(more + 100)}>
          加载更多
        </button>
      )}
    </Modal>
  );
}
function Management({
  snap,
  open,
  region,
  setRegion,
}: {
  snap: Snapshot;
  open: Open;
  region: string;
  setRegion: (s: string) => void;
}) {
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState("全部状态");
  const rows = Object.values(snap.metrics).filter(
    (m) =>
      (region === "ALL" || m.region === region) &&
      matches(m, q) &&
      (filter === "全部状态" || status(m) === filter),
  );
  return (
    <section className="panel manage">
      <div className="toolbar flex items-center gap-3 flex-wrap">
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
          {[
            "全部状态",
            "已获取",
            "计算值",
            "更新失败",
            "待导入",
            "手动导入",
            "已停发",
            "暂无数据",
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <span className="muted">{rows.length} 项</span>
        <a href="/api/export?template=true" className="link ml-auto">
          <FileDown size={16} />
          CSV 模板
        </a>
        {rows.length > 0 && (
          <a className="link" href={download(rows)}>
            <Download size={16} />
            导出筛选结果
          </a>
        )}
      </div>
      <div className="overflow-auto">
        <table>
          <thead>
            <tr>
              {[
                "经济体",
                "指标",
                "最新值",
                "状态",
                "频率",
                "覆盖区间",
                "期数",
                "来源",
                "最近成功更新",
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id} onClick={() => open(m)}>
                <td>
                  <div className="flex items-center gap-2">
                    <Flag r={m.region} />
                    {countries[m.region].name}
                  </div>
                </td>
                <td>
                  <button>{m.name}</button>
                </td>
                <td>{fmt(m, last(m)?.[1])}</td>
                <td
                  className={
                    m.error ? "warn" : m.rows.length ? "plus" : "muted"
                  }
                  title={m.error}
                >
                  {status(m)}
                </td>
                <td>{freq[m.freq]}</td>
                <td>
                  {m.rows.length
                    ? period(m.rows[0][0]) + " – " + period(last(m)?.[0])
                    : "—"}
                </td>
                <td>{m.rows.length}</td>
                <td>{m.source}</td>
                <td>{clock(m.stamp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="empty">没有匹配的指标</p>}
    </section>
  );
}
function ImportPanel({
  close,
  ms,
  complete,
}: {
  close: () => void;
  ms: Metrics;
  complete: () => void;
}) {
  const [csv, setCsv] = useState(""),
    [rows, setRows] = useState<Imported[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function upload(file?: File) {
    setError("");
    setRows([]);
    setBusy(true);
    try {
      const raw = file ? await file.text() : csv;
      const parsed = await api<Imported[]>("import?commit=" + !file, raw);
      if (file) {
        setCsv(raw);
        setRows(parsed);
      } else complete();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal close={close}>
      <h2>导入数据</h2>
      <p className="note">
        使用 UTF-8 CSV
        文件。填写指标代码、统计期和数值，空值行将跳过。百分数直接填写数字，例
        3.5。相同统计期优先展示公开值，手动值单独保存。
      </p>
      <p className="note">
        日度 YYYY-MM-DD　月度 YYYY-MM　季度 YYYY-Q1　年度 YYYY
      </p>
      <div className="flex gap-4 items-center flex-wrap">
        <a className="link" href="/api/export?template=true">
          <Download size={15} />
          下载模板
        </a>
        <input
          aria-label="选择 CSV 文件"
          type="file"
          accept=".csv"
          disabled={busy}
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
        />
      </div>
      {error && <p className="warn">{error}</p>}
      {!!rows.length && (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>指标</th>
                  <th>统计期</th>
                  <th>数值</th>
                  <th>处理方式</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id + r.period}>
                    <td>
                      {countries[ms[r.id].region].name} · {ms[r.id].name}
                    </td>
                    <td>{r.period}</td>
                    <td>{r.value}</td>
                    <td>{r.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => upload()}
          >
            确认导入 {rows.length} 条记录
          </button>
        </>
      )}
    </Modal>
  );
}
function App() {
  const [snap, setSnap] = useState<Snapshot>(),
    [job, setJob] = useState<Job>(),
    [page, setPage] = useState(0),
    [light, setLight] = useState(localStorage.theme === "light");
  const [modal, setModal] = useState(""),
    [notice, setNotice] = useState(""),
    [drop, setDrop] = useState(false),
    [region, setRegion] = useState("ALL");
  const [compare, setCompare] = useState(0);
  const reload = () =>
    api<Snapshot>("dashboard")
      .then((s) => {
        setSnap(s);
        setJob(s.job);
      })
      .catch((e) => setNotice(e.message));
  useEffect(() => {
    reload();
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("light", light);
    localStorage.theme = light ? "light" : "dark";
  }, [light]);
  useEffect(() => {
    if (!job?.running) return;
    const t = setInterval(async () => {
      try {
        const j = await api<Job>("job");
        setJob(j);
        if (!j.running) {
          await reload();
          const n = Object.keys(j.errors).length;
          setNotice(
            "刷新完成，" +
              (j.total - n) +
              " 项成功" +
              (n ? "，" + n + " 项失败，详见数据管理" : ""),
          );
        }
      } catch {
        setNotice("无法获取进度，请检查本地服务");
      }
    }, 1200);
    return () => clearInterval(t);
  }, [job?.running]);
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(""), 8000);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  const refresh = async (r: string) => {
    setDrop(false);
    try {
      setJob(await api<Job>("refresh?region=" + r, ""));
    } catch (e) {
      setNotice(String(e));
      reload();
    }
  };
  const open = (m: Metric) => setModal(m.id);
  const navigate = (i: number, r = "ALL", c = 0) => {
    setCompare(c);
    setRegion(r);
    setPage(i);
    window.scrollTo(0, 0);
  };
  if (!snap)
    return (
      <div className="empty">
        {notice || "正在读取本地数据…"}{" "}
        {notice && (
          <button className="link" onClick={reload}>
            重新加载
          </button>
        )}
      </div>
    );
  const ms = snap.metrics;
  const updated = Object.values(ms)
    .map((m) => m.stamp)
    .filter(Boolean)
    .sort()
    .at(-1);
  return (
    <>
      <header>
        <div className="wrap nav">
          <Logo />
          <nav>
            {nav.map((n, i) => {
              const Icon = [LayoutDashboard, ChartNoAxesCombined, Database][i];
              return (
                <button
                  key={n}
                  className={page === i ? "on" : ""}
                  onClick={() => navigate(i)}
                >
                  <Icon size={17} />
                  {n}
                </button>
              );
            })}
          </nav>
          <div className="right flex items-center ml-auto">
            <span className="local">
              <i />
              本地运行
            </span>
            <button
              title={light ? "深色模式" : "浅色模式"}
              className="icon"
              onClick={() => setLight(!light)}
            >
              {light ? <Moon size={18} /> : <Sun size={19} />}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="pageHead">
          <div className="flex items-center flex-wrap titleBlock">
            <h1>{["全球宏观总览", "跨区对比", "数据管理"][page]}</h1>
            <span className="muted flex items-center gap-1.5">
              <Clock3 size={14} />
              更新于 {clock(updated || "")}
            </span>
          </div>
          <div className="flex gap-3">
            {page === 2 ? (
              <button className="btn" onClick={() => setModal("import")}>
                <Upload size={16} />
                导入 CSV
              </button>
            ) : (
              <a className="btn" href="/api/export" title="导出全部数据">
                <Download size={16} />
                导出数据
              </a>
            )}
            <div className="split">
              <button
                className="btn primary"
                disabled={job?.running}
                onClick={() => refresh("ALL")}
              >
                <RefreshCw
                  className={job?.running ? "animate-spin" : ""}
                  size={15}
                />
                {job?.running ? job.done + " / " + job.total : "刷新数据"}
              </button>
              <button
                className="btn primary"
                disabled={job?.running}
                onClick={() => setDrop(!drop)}
                title="按地区刷新"
              >
                <ChevronDown size={16} />
              </button>
              {drop && (
                <>
                  <div className="back" onClick={() => setDrop(false)} />
                  <div className="menu">
                    {regions.map((r) => (
                      <button key={r} onClick={() => refresh(r)}>
                        <Flag r={r} />
                        刷新{countries[r].name}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        {page === 0 ? (
          <>
            <div className="top">
              <Compare ms={ms} />
              <Rates ms={ms} open={open} go={() => navigate(1, "ALL", 2)} />
            </div>
            <Matrix
              snap={snap}
              open={open}
              showRegion={(r) => navigate(2, r)}
            />
          </>
        ) : page === 1 ? (
          <div className="compare">
            <Compare key={compare} ms={ms} full initial={compare} />
            <div className="dual">
              <Compare ms={ms} initial={compare === 1 ? 0 : 1} />
              <Compare ms={ms} initial={3} />
            </div>
          </div>
        ) : (
          <Management
            snap={snap}
            open={open}
            region={region}
            setRegion={setRegion}
          />
        )}
      </main>
      {notice && (
        <button className="toast" onClick={() => setNotice("")}>
          <Check size={16} />
          {notice}
          <X size={15} />
        </button>
      )}
      {modal === "import" ? (
        <ImportPanel
          close={() => setModal("")}
          ms={ms}
          complete={() => {
            setModal("");
            reload();
            setNotice("已保存手动数据");
          }}
        />
      ) : (
        modal && (
          <Indicator
            m={ms[modal]}
            ms={ms}
            close={() => setModal("")}
            showImport={() => setModal("import")}
          />
        )
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

import { useEffect, useMemo, useRef, useState } from "react";
import Download from "kubai-icons-react/duotone/icons/download";
import ExternalLink from "kubai-icons-react/line/icons/external-link";
import Upload from "kubai-icons-react/duotone/icons/upload";
import { Chart } from "./chart";
import { Change, Flag, Modal, Value, Years } from "./ui";
import {
  api,
  clock,
  countries,
  delta,
  download,
  fmt,
  freq,
  last,
  period,
  since,
  timestamp,
  type Detail,
  type Metric,
  type Metrics,
} from "./data";
import "./records.css";

const sections = {
  rows: "历史数据",
  imports: "手动数据",
  history: "修订前记录",
};

export function Indicator({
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
  const v = last(m),
    prev = m.rows.at(-2);
  const summary = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<Detail>(),
    [year, setYear] = useState(() => (v && timestamp(v[0]) < since(5) ? 0 : 5)),
    [section, setSection] = useState<keyof Detail>("rows"),
    [more, setMore] = useState(30),
    [attempt, setAttempt] = useState(0),
    [err, setErr] = useState("");
  useEffect(() => {
    let active = true;
    setErr("");
    setData(undefined);
    api<Detail>("series/" + m.id)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setErr(e.message);
      });
    return () => {
      active = false;
    };
  }, [m, attempt]);
  function changeYear(next: number) {
    setYear(next);
    setMore(30);
  }
  const range = year ? `近 ${year} 年` : "全部年份";
  const all = data?.[section] || [];
  const from = since(year);
  const rows = (section === "rows" ? all.toReversed() : all).filter(
    (r) => timestamp(r.period) >= from,
  );
  const series = useMemo(
    () => (m.id === "US_rate" ? [m, ms.US_low] : [m]),
    [m, ms],
  );
  const link = data?.rows.at(-1);
  return (
    <Modal title={m.name} close={close}>
      <div className="flex gap-2 items-center">
        <Flag r={m.region} />
        <span className="muted">
          {countries[m.region].name} / {freq[m.freq]}
        </span>
      </div>
      <h2 className="detail-title">{m.name}</h2>
      <p className="note">{m.desc}</p>
      {m.error && (
        <p role="alert" className="warn">
          {m.error}
        </p>
      )}
      {m.freshness?.stale && (
        <p role="status" className="warn">
          数据滞后。最近观测期末距今 {m.freshness.days} 天，超过{" "}
          {m.freshness.limit} 天的检查阈值。请核对原始来源。
        </p>
      )}
      {v ? (
        <>
          <div className="stats">
            <div>
              <small>
                最新值 · {period(v[0])}
                {v[2] ? " · 手动" : ""}
              </small>
              <strong>
                <Value m={m} />
              </strong>
            </div>
            <div>
              <small>前值 · {period(prev?.[0])}</small>
              <strong>{prev ? <Value m={m} value={prev[1]} /> : "—"}</strong>
            </div>
            <div>
              <small>较上次观测</small>
              <Change m={m} />
            </div>
            {delta(m)?.explainRounding && (
              <small className="rounding-note">
                变动按未舍入的观测值计算，与显示值直接相减可能不同。
              </small>
            )}
          </div>
          <div className="flex flex-wrap gap-2 justify-between items-center">
            <h3>{m.id === "US_rate" ? "目标区间 · 虚线为下限" : "历史走势"}</h3>
            <Years value={year} change={changeYear} all />
          </div>
          <Chart series={series} years={year} detail={series.length === 1} />
        </>
      ) : (
        <div className="empty">
          {m.mode === "ended"
            ? "原冠名已停发，可导入历史数据。"
            : m.mode === "derived"
              ? "分项暂无共同观测期，请先补充分项数据。"
              : "暂无可核验的公开数据，可通过 CSV 补充。"}
        </div>
      )}
      <dl className="provenance">
        <dt>来源</dt>
        <dd>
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
              {m.source} <ExternalLink size={14} trigger="none" />
            </a>
          ) : (
            m.source
          )}
          {link?.manual ? " · 手动来源 " + link.source : ""}
        </dd>
        {m.inputs.length > 0 && (
          <>
            <dt>计算分项</dt>
            <dd>
              {m.inputs.map((id) => {
                const input = ms[id];
                return (
                  <div key={id}>
                    <a
                      className="link"
                      href={input.url ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {input.name} · {input.source}{" "}
                      <ExternalLink aria-hidden size={14} trigger="none" />
                    </a>
                  </div>
                );
              })}
            </dd>
          </>
        )}
        <dt>覆盖</dt>
        <dd>
          {v
            ? period(m.rows[0][0]) +
              " – " +
              period(v[0]) +
              " · " +
              m.rows.length +
              " 期"
            : "—"}
        </dd>
        <dt>{m.mode === "derived" ? "分项最早检查" : "最近检查或导入"}</dt>
        <dd>{clock(m.stamp)}</dd>
        {m.freshness && (
          <>
            <dt>观测时效</dt>
            <dd>
              {m.freshness.days ? `距最近期末 ${m.freshness.days} 天` : "本期"}{" "}
              · 超过 {m.freshness.limit} 天提示滞后
            </dd>
          </>
        )}
        <dt>代码</dt>
        <dd>
          <code>{m.id}</code> · 单位 {m.unit}
        </dd>
      </dl>
      <div className="flex gap-3 items-center flex-wrap historyTabs">
        {(["rows", "imports", "history"] as const).map(
          (key) =>
            (m.mode !== "derived" || key === "rows") && (
              <button
                key={key}
                onClick={() => {
                  setSection(key);
                  setMore(30);
                }}
                aria-pressed={section === key}
              >
                {sections[key]}
              </button>
            ),
        )}
        {m.mode !== "derived" && (
          <button className="ml-auto link" onClick={showImport}>
            <Upload size={18} trigger="none" /> 导入
          </button>
        )}
        {rows.length > 0 && (
          <a className="link" href={download([m], year, section)}>
            <Download size={18} trigger="none" /> 导出{sections[section]}
            <span className="sr-only">
              ，{m.name}，{range}，{rows.length} 条
            </span>
          </a>
        )}
      </div>
      <div className="record-count" ref={summary} tabIndex={-1}>
        {err ? (
          <>
            <span className="warn" role="alert">
              明细读取失败。{err}
            </span>
            <button
              className="link"
              onClick={() => {
                summary.current?.focus();
                setAttempt(attempt + 1);
              }}
            >
              重新读取明细
            </button>
          </>
        ) : (
          <span role="status">
            {!data
              ? "读取中…"
              : rows.length > 0
                ? `${range} · 共 ${rows.length} 条`
                : all.length > 0
                  ? `${range}暂无记录`
                  : `暂无${sections[section]}`}
          </span>
        )}
        {rows.length < all.length && (
          <button
            className="link"
            onClick={() => {
              summary.current?.focus();
              changeYear(0);
            }}
          >
            全部年份（{all.length} 条）
          </button>
        )}
      </div>
      {rows.length > 0 && (
        <div
          tabIndex={0}
          role="region"
          aria-label="记录明细"
          className="history"
        >
          <table>
            <caption className="sr-only">
              {m.name} · {sections[section]} · {range}
            </caption>
            <thead>
              <tr>
                <th scope="col">统计期</th>
                <th scope="col">数值</th>
                <th scope="col">发布日期</th>
                <th scope="col">来源</th>
                {section === "history" && <th scope="col">原入库时间</th>}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, more).map((r, i) => (
                <tr key={i}>
                  <td>{period(r.period)}</td>
                  <td>{fmt(m, r.value)}</td>
                  <td>{r.published || "—"}</td>
                  <td>
                    {r.manual ? (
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
                  {section === "history" && <td>{clock(r.stamp)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > more && (
        <button className="link more" onClick={() => setMore(more + 100)}>
          加载更多
        </button>
      )}
    </Modal>
  );
}

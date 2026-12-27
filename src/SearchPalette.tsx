import { useMemo, useState } from "react";
import { Command } from "cmdk";
import Search from "kubai-icons-react/line/icons/search";
import {
  countries,
  fmt,
  last,
  period,
  status,
  type Metric,
  type Metrics,
} from "./data";
import { Flag, searchMetrics, Modal } from "./ui";

export function SearchPalette({
  metrics,
  open,
  close,
}: {
  metrics: Metrics;
  open: (m: Metric) => void;
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState("");
  const results = useMemo(
    () => searchMetrics(Object.values(metrics), query),
    [metrics, query],
  );
  return (
    <Modal title="搜索指标" close={close}>
      <Command
        label="搜索指标"
        loop
        shouldFilter={false}
        value={selection || results[0]?.id || ""}
        onValueChange={setSelection}
      >
        <div className="command-head">
          <Search size={20} trigger="none" />
          <Command.Input
            data-autofocus
            value={query}
            onValueChange={(next) => {
              setQuery(next);
              setSelection("");
            }}
            placeholder="输入经济体、指标名称或代码"
          />
        </div>
        <Command.List label="指标搜索结果">
          <Command.Empty className="empty">没有匹配的指标</Command.Empty>
          {results.map((m) => {
            const row = last(m);
            const alert = m.error || m.freshness?.stale;
            return (
              <Command.Item key={m.id} value={m.id} onSelect={() => open(m)}>
                <Flag r={m.region} />
                <span className="result-name">
                  {m.name}
                  <small>
                    {countries[m.region].name} · <code>{m.id}</code>
                  </small>
                </span>
                <span className="result-value">
                  {row && <b>{fmt(m, row[1])}</b>}
                  <small>
                    {row && <span>{period(row[0])}</span>}
                    {(!row || alert || m.mode === "ended") && (
                      <span className={alert ? "warn" : undefined}>
                        {status(m)}
                      </span>
                    )}
                    {!!row?.[2] && <span>手动</span>}
                  </small>
                </span>
              </Command.Item>
            );
          })}
        </Command.List>
        <div className="command-help">
          <kbd>↑</kbd>
          <kbd>↓</kbd> 选择 <kbd>Enter</kbd> 查看详情 <kbd>Esc</kbd> 关闭
        </div>
      </Command>
    </Modal>
  );
}

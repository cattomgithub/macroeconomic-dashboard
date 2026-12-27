import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  autoUpdate,
  flip,
  offset,
  safePolygon,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
} from "@floating-ui/react";
import NumberFlow from "@number-flow/react";
import ArrowDownRight from "kubai-icons-react/line/icons/arrow-down-right";
import ArrowUpRight from "kubai-icons-react/line/icons/arrow-up-right";
import Globe from "kubai-icons-react/duotone/icons/globe";
import Info from "kubai-icons-react/line/icons/info";
import Search from "kubai-icons-react/line/icons/search";
import X from "kubai-icons-react/line/icons/x";
import { countries, delta, fmt, last, type Metric } from "./data";

export function Flag({ r }: { r: string }) {
  if (r === "GL")
    return (
      <Globe className="market-icon" aria-hidden size={22} trigger="none" />
    );
  return (
    <img
      className="flag"
      src={countries[r].flag}
      alt=""
      width="32"
      height="24"
    />
  );
}

export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    // Close before React removes the node, so the browser can restore focus.
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "surface wide" : "surface"}
      aria-label={title}
      closedby="any"
      onClose={close}
      onClick={(event) => {
        if (
          !("closedBy" in HTMLDialogElement.prototype) &&
          event.target === event.currentTarget
        ) {
          event.currentTarget.close();
        }
      }}
    >
      <div className="modal">
        <button
          className="close icon"
          onClick={() => ref.current?.close()}
          aria-label="关闭"
        >
          <X size={18} trigger="none" />
        </button>
        {children}
      </div>
    </dialog>
  );
}

export function InfoTip({ note }: { note: string }) {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange(next, event, reason) {
      // Dismiss the tooltip before its enclosing native dialog.
      if (reason === "escape-key") event?.preventDefault();
      setOpen(next);
    },
    placement: "bottom",
    strategy: "fixed",
    middleware: [offset(7), flip(), shift({ padding: 12 })],
    whileElementsMounted: autoUpdate,
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useHover(context, { handleClose: safePolygon(), mouseOnly: true }),
    useFocus(context),
    useClick(context),
    useDismiss(context),
    useRole(context, { role: "tooltip" }),
  ]);
  return (
    <>
      <button
        ref={refs.setReference}
        className="icon tip"
        aria-label="指标口径"
        {...getReferenceProps()}
      >
        <Info size={16} variant="fill" trigger="none" />
      </button>
      {open && (
        <span
          className="tip-note surface"
          ref={refs.setFloating}
          style={floatingStyles}
          {...getFloatingProps()}
        >
          {note}
        </span>
      )}
    </>
  );
}

export function Years({
  value,
  change,
  all = false,
}: {
  value: number;
  change: (y: number) => void;
  all?: boolean;
}) {
  return (
    <div className="segments" role="group" aria-label="时间范围">
      {(all ? [1, 3, 5, 0] : [1, 3, 5]).map((y) => (
        <button key={y} aria-pressed={y === value} onClick={() => change(y)}>
          {y ? `${y}年` : "全部"}
        </button>
      ))}
    </div>
  );
}

export function Value({
  m,
  value = last(m)?.[1],
  withUnit = true,
  animated = false,
}: {
  m: Metric;
  value?: number;
  withUnit?: boolean;
  animated?: boolean;
}) {
  if (value === undefined) return <>—</>;
  // Keep the full indicator grid lightweight. Only the chart legends and
  // headline policy rates need animated digits.
  const suffix = withUnit && m.unit !== "点" && m.unit !== "%";
  if (!animated) {
    return (
      <>
        {fmt(m, value, withUnit && !suffix)}
        {suffix && <span className="value-unit">{m.unit}</span>}
      </>
    );
  }
  return (
    <>
      <span className="sr-only">{fmt(m, value, withUnit)}</span>
      <NumberFlow
        aria-hidden="true"
        locales="en-US"
        respectMotionPreference
        value={Number(fmt(m, value, false))}
        format={{
          minimumFractionDigits: m.digits,
          maximumFractionDigits: m.digits,
          useGrouping: false,
        }}
        suffix={withUnit && m.unit === "%" ? "%" : ""}
      />
      {suffix && (
        <span className="value-unit" aria-hidden>
          {m.unit}
        </span>
      )}
    </>
  );
}

export function rangeIssue(m: Metric, lower?: Metric) {
  if (!lower) return "";
  const low = last(lower);
  const high = last(m);
  if (!high) return "暂无上限数据";
  if (!low) return "暂无下限数据";
  return low[0] === high[0] ? "" : "上下限日期不一致";
}

export function LatestValue({ m, lower }: { m: Metric; lower?: Metric }) {
  if (rangeIssue(m, lower)) {
    const high = last(m);
    return (
      <>
        {high ? "上限 " : ""}
        <Value m={m} />
      </>
    );
  }
  return (
    <>
      {lower && (
        <>
          <Value m={lower} withUnit={false} animated />–
        </>
      )}
      <Value m={m} animated />
    </>
  );
}

export function Change({ m }: { m: Metric }) {
  const d = delta(m);
  if (!d) return <span className="muted">—</span>;
  const Icon = d.n > 0 ? ArrowUpRight : ArrowDownRight;
  const direction = d.n > 0 ? "上升" : d.n < 0 ? "下降" : "持平";
  const label =
    "较 " + d.previous + " " + direction + (d.n ? d.text + d.unit : "");
  return (
    <span
      className={"delta " + (d.n > 0 ? "plus" : d.n < 0 ? "minus" : "")}
      title={label}
    >
      <span className="sr-only">{label}</span>
      <span className="change-value" aria-hidden>
        {d.n ? (
          <>
            <Icon size={14} strokeWidth={2.4} trigger="none" />
            {d.text}
            <span className="change-unit">{d.unit}</span>
          </>
        ) : (
          "持平"
        )}
      </span>
      {d.gap && (
        <span className="change-period" aria-hidden>
          较 {d.previous}
        </span>
      )}
    </span>
  );
}

export function SearchBox({ q, set }: { q: string; set: (v: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="search">
      <Search size={18} trigger="none" />
      <input
        ref={input}
        aria-label="筛选指标"
        placeholder="筛选指标"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      {q && (
        <button
          className="icon"
          aria-label="清空搜索"
          onClick={() => {
            set("");
            input.current?.focus();
          }}
        >
          <X size={16} trigger="none" />
        </button>
      )}
    </div>
  );
}

function searchScore(m: Metric, q: string) {
  const query = q.trim().toLowerCase();
  const id = m.id.toLowerCase();
  if (query === id) return 1;
  const words = query.split(/\s+/);
  const name = m.name.toLowerCase().replaceAll(" ", "");
  const region = countries[m.region].name;
  const primary = [id, name, region + name, name + region];
  if (words.every((word) => primary.some((field) => field.includes(word))))
    return primary.includes(words.join("")) ? 0.95 : 0.8;
  const secondary = [m.desc, m.source].map((text) =>
    text.toLowerCase().replaceAll(" ", ""),
  );
  const fields = [...primary, ...secondary];
  return words.every((word) => fields.some((field) => field.includes(word)))
    ? 0.25
    : 0;
}

export function searchMetrics(metrics: Metric[], q: string) {
  if (!q.trim()) return metrics;
  // A region in a methodological note is not the region of the series.
  const words = q.trim().split(/\s+/);
  const regions = Object.keys(countries).filter((r) =>
    words.includes(countries[r].name),
  );
  return metrics
    .filter((m) => !regions.length || regions.includes(m.region))
    .map((metric) => ({ metric, score: searchScore(metric, q) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ metric }) => metric);
}

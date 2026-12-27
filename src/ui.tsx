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
}: {
  value: number;
  change: (y: number) => void;
}) {
  return (
    <div className="segments track" role="group" aria-label="时间范围">
      {[1, 3, 5].map((y) => (
        <button key={y} aria-pressed={y === value} onClick={() => change(y)}>
          {y}年
        </button>
      ))}
    </div>
  );
}

export function Value({
  m,
  withUnit = true,
  animated = false,
}: {
  m: Metric;
  withUnit?: boolean;
  animated?: boolean;
}) {
  const value = last(m)?.[1];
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

export function LatestValue({ m, lower }: { m: Metric; lower?: Metric }) {
  const low = lower && last(lower);
  return (
    <>
      {lower && low && low[0] === last(m)?.[0] && (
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
  if (d.n === 0) return <span className="delta">持平</span>;
  const Icon = d.n > 0 ? ArrowUpRight : ArrowDownRight;
  const label = "较上次观测 " + d.text + d.unit;
  return (
    <span className={"delta " + (d.n > 0 ? "plus" : "minus")} title={label}>
      <Icon size={14} strokeWidth={2.4} trigger="none" />
      <span className="sr-only">{label}</span>
      <span aria-hidden>{d.text.replace(/^[-+]/, "")}</span>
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

export function matches(m: Metric, q: string) {
  const text = [countries[m.region].name, m.name, m.id, m.desc, m.source]
    .join(" ")
    .toLowerCase()
    .replaceAll(" ", "");
  return q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

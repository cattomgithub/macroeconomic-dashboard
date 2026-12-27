import { useEffect, useState, useSyncExternalStore } from "react";
import { QUALITY_PRESETS } from "@librecosta/liquid-glass";
import { useLiquidGlass } from "@librecosta/liquid-glass/react";
import {
  autoUpdate,
  flip,
  FloatingFocusManager,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from "@floating-ui/react";
import ChartBar from "kubai-icons-react/duotone/icons/chart-bar";
import ChevronDown from "kubai-icons-react/line/icons/chevron-down";
import Database from "kubai-icons-react/duotone/icons/database";
import Download from "kubai-icons-react/duotone/icons/download";
import Globe from "kubai-icons-react/duotone/icons/globe";
import Moon from "kubai-icons-react/duotone/icons/moon";
import Search from "kubai-icons-react/line/icons/search";
import Sun from "kubai-icons-react/duotone/icons/sun";
import Sync from "kubai-icons-react/duotone/icons/sync";
import Upload from "kubai-icons-react/duotone/icons/upload";
import { clock, countries, regions, type Job } from "./data";
import { Flag } from "./ui";

const pages = ["全球总览", "跨区对比", "数据管理"];
const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";

// Only the navigation lens needs a displacement map. Keep controls and text native.
const flat = matchMedia(
  "(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)",
);
function subscribeToContrast(update: () => void) {
  flat.addEventListener("change", update);
  return () => flat.removeEventListener("change", update);
}

export function Header({
  page,
  navigate,
  dark,
  toggle,
  search,
}: {
  page: number;
  navigate: (page: number) => void;
  dark: boolean;
  toggle: () => void;
  search: () => void;
}) {
  const flatMode = useSyncExternalStore(
    subscribeToContrast,
    () => flat.matches,
  );
  const { ref } = useLiquidGlass<HTMLElement>({
    enabled: !flatMode,
    options: {
      ...QUALITY_PRESETS.Fast,
      bevel: 9,
      thickness: 16,
      edgeW: 5,
      blur: 0.85,
      shade: 0.24,
    },
  });
  const themeLabel = dark ? "浅色模式" : "深色模式";
  return (
    <header data-overview={page === 0}>
      <a href="#content" className="skip">
        跳到主要内容
      </a>
      <div className="wrap nav">
        <div className="logo">
          <img src="/favicon.svg" alt="" width="34" height="34" />
          MacroScope
        </div>
        <nav ref={ref} className="track glass" aria-label="主导航">
          {pages.map((n, i) => {
            const Icon = [Globe, ChartBar, Database][i];
            return (
              <button
                key={n}
                aria-current={page === i ? "page" : undefined}
                onClick={() => navigate(i)}
              >
                <Icon size={20} trigger="none" />
                {n}
              </button>
            );
          })}
        </nav>
        <div className="tools">
          <button
            className="global-search"
            onClick={search}
            aria-label={`搜索指标 ${shortcut}`}
            aria-keyshortcuts="Control+K Meta+K"
            aria-haspopup="dialog"
          >
            <Search size={18} trigger="none" />
            <span>搜索指标</span>
            <kbd>{shortcut}</kbd>
          </button>
          <button
            aria-label={themeLabel}
            title={themeLabel}
            className="icon theme-switch"
            onClick={toggle}
          >
            {dark ? (
              <Sun size={20} trigger="none" />
            ) : (
              <Moon size={20} trigger="none" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

function Refresh({
  job,
  refresh,
}: {
  job: Job;
  refresh: (region: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: "bottom-end",
    middleware: [offset(7), flip(), shift({ padding: 12 })],
    whileElementsMounted: autoUpdate,
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context),
  ]);
  const progress = job.running ? `刷新中 ${job.done} / ${job.total}` : "";
  return (
    <div className="split primary">
      <button
        className="btn"
        disabled={job.running}
        onClick={() => refresh("ALL")}
      >
        <Sync
          className={job.running ? "motion-safe:animate-spin" : ""}
          size={18}
          trigger="none"
        />
        {progress || "刷新数据"}
      </button>
      <button
        className="btn"
        disabled={job.running}
        ref={refs.setReference}
        aria-label="按地区刷新"
        {...getReferenceProps()}
      >
        <ChevronDown size={16} trigger="none" />
      </button>
      <span className="sr-only" role="status">
        {progress}
      </span>
      {open && (
        <FloatingFocusManager context={context} modal={false}>
          <div
            className="region-picker surface"
            ref={refs.setFloating}
            style={floatingStyles}
            aria-label="按地区刷新"
            {...getFloatingProps()}
          >
            {regions.map((r) => (
              <button
                key={r}
                onClick={() => {
                  setOpen(false);
                  refresh(r);
                }}
              >
                <Flag r={r} />
                刷新{countries[r].name}
              </button>
            ))}
          </div>
        </FloatingFocusManager>
      )}
    </div>
  );
}

export function PageHead({
  page,
  updated,
  readFailed,
  job,
  refresh,
  upload,
}: {
  page: number;
  updated: string;
  readFailed: boolean;
  job: Job;
  refresh: (region: string) => void;
  upload: () => void;
}) {
  const title = page === 0 ? "全球宏观总览" : pages[page];
  useEffect(() => {
    document.title = title + " · MacroScope";
  }, [title]);
  return (
    <div className="page-head">
      <div className="title-block">
        <h1>{title}</h1>
        <span className="updated">
          <span className={readFailed ? "local warn" : "local"}>
            {readFailed ? "读取失败，显示上次数据" : "本地数据"}
          </span>
          <span>
            最近检查或导入{" "}
            <time dateTime={updated || undefined}>{clock(updated)}</time>
          </span>
        </span>
      </div>
      <div className="actions">
        {page === 2 ? (
          <button
            className="btn secondary"
            onClick={upload}
            aria-haspopup="dialog"
          >
            <Upload size={18} trigger="none" />
            导入 CSV
          </button>
        ) : (
          <a className="btn secondary" href="/api/export">
            <Download size={18} trigger="none" />
            导出全部数据
          </a>
        )}
        <Refresh job={job} refresh={refresh} />
      </div>
    </div>
  );
}

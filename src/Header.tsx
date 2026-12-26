import { useEffect, useState } from "react";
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
import {
  ChartNoAxesCombined,
  ChevronDown,
  Clock3,
  Database,
  Download,
  LayoutDashboard,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Upload,
} from "lucide-react";
import { clock, countries, regions, type Job } from "./data";
import { Flag } from "./ui";

const pages = ["全球总览", "跨区对比", "数据管理"];
const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";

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
  const themeLabel = dark ? "浅色模式" : "深色模式";
  return (
    <header>
      <a href="#content" className="skip">
        跳到主要内容
      </a>
      <div className="wrap nav">
        <div className="logo">
          <img src="/favicon.svg" alt="" width="34" height="34" />
          MacroScope
        </div>
        <nav aria-label="主导航">
          {pages.map((n, i) => {
            const Icon = [LayoutDashboard, ChartNoAxesCombined, Database][i];
            return (
              <button
                key={n}
                aria-current={page === i ? "page" : undefined}
                onClick={() => navigate(i)}
              >
                <Icon size={17} aria-hidden />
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
            <Search size={17} />
            <span>搜索指标</span>
            <kbd>{shortcut}</kbd>
          </button>
          <span className="local">
            <i />
            本地运行
          </span>
          <button
            aria-label={themeLabel}
            title={themeLabel}
            className="icon"
            onClick={toggle}
          >
            {dark ? <Sun size={19} /> : <Moon size={19} />}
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
    <div className="split">
      <button
        className="btn primary"
        disabled={job.running}
        onClick={() => refresh("ALL")}
      >
        <RefreshCw
          className={job.running ? "motion-safe:animate-spin" : ""}
          size={16}
          aria-hidden
        />
        {progress || "刷新数据"}
      </button>
      <button
        className="btn primary"
        disabled={job.running}
        ref={refs.setReference}
        aria-label="按地区刷新"
        {...getReferenceProps()}
      >
        <ChevronDown size={16} />
      </button>
      <span className="sr-only" role="status">
        {progress}
      </span>
      {open && (
        <FloatingFocusManager context={context} modal={false}>
          <div
            className="region-picker"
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
  job,
  refresh,
  upload,
}: {
  page: number;
  updated: string;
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
          <Clock3 size={14} aria-hidden />
          更新于 <time dateTime={updated || undefined}>{clock(updated)}</time>
        </span>
      </div>
      <div className="actions">
        {page === 2 ? (
          <button className="btn" onClick={upload} aria-haspopup="dialog">
            <Upload size={16} aria-hidden />
            导入 CSV
          </button>
        ) : (
          <a className="btn" href="/api/export" title="导出全部数据">
            <Download size={16} aria-hidden />
            导出数据
          </a>
        )}
        <Refresh job={job} refresh={refresh} />
      </div>
    </div>
  );
}

import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { Toaster, toast } from "sonner";
import "@fontsource-variable/inter";
import "./style.css";
import { api, type Job, type Metric, type Snapshot } from "./data";
import { ThemeContext, useTheme } from "./theme";
import { Header, PageHead } from "./Header";
import { Overview } from "./Overview";
import { ComparisonGrid } from "./Compare";
import { Indicator } from "./Indicator";
import { Modal } from "./ui";

const SearchPalette = lazy(() =>
  import("./SearchPalette").then(({ SearchPalette }) => ({
    default: SearchPalette,
  })),
);

const Management = lazy(() =>
  import("./Management").then(({ Management }) => ({ default: Management })),
);
const ImportPanel = lazy(() =>
  import("./ImportPanel").then(({ ImportPanel }) => ({ default: ImportPanel })),
);

function useDashboard() {
  const [snap, setSnap] = useState<Snapshot>();
  const [job, setJob] = useState<Job>();
  const [error, setError] = useState("");
  const latestRead = useRef(0);
  const refreshVersion = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latestRead.current;
    const version = refreshVersion.current;
    try {
      const data = await api<Snapshot>("dashboard");
      if (request !== latestRead.current) return;
      setError("");
      setSnap(data);
      // A read started before a refresh must not stop its progress polling.
      if (version === refreshVersion.current) setJob(data.job);
    } catch {
      if (request === latestRead.current)
        setError("读取失败，请检查本地服务是否正在运行。");
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);
  useEffect(() => {
    if (!job?.running) return;
    let cancelled = false;
    let timer: number;
    async function poll() {
      try {
        const progress = await api<Job>("job");
        if (cancelled) return;
        toast.dismiss("poll");
        setJob(progress);
        if (!progress.running) {
          const n = Object.keys(progress.errors).length;
          const missing = progress.unquoted?.length ?? 0;
          if (n)
            toast.warning(
              `刷新完成，${progress.total - n - missing} 项成功，${n} 项失败${missing ? `，${missing} 项未报价` : ""}`,
              {
                description: "失败的指标已保留原数据，可在数据管理中查看。",
              },
            );
          else if (missing)
            toast.info(
              `已刷新 ${progress.total - missing} 项，${missing} 项逆回购近期未报价`,
              {
                description: "未报价的期限保留最后一次公开操作记录。",
              },
            );
          else toast.success(`已刷新 ${progress.total} 项指标`);
          await reload();
          return;
        }
      } catch {
        if (cancelled) return;
        toast.error("暂时无法获取刷新进度，正在重试", {
          id: "poll",
          duration: Infinity,
        });
      }
      timer = window.setTimeout(poll, 1200);
    }
    timer = window.setTimeout(poll, 1200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [job?.running, reload]);

  async function refresh(region: string) {
    try {
      const started = await api<Job>("refresh?region=" + region, "");
      // Always check once, even when a fast job finished during the POST.
      refreshVersion.current++;
      setJob({ ...started, running: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "刷新失败");
      reload();
    }
  }
  return { snap, job, error, refresh, reload };
}

function App() {
  const { snap, job, error, refresh, reload } = useDashboard();
  const { dark, toggle } = useTheme();
  const [page, setPage] = useState(0);
  const [modal, setModal] = useState<string | { kind: "import" }>("");
  const [region, setRegion] = useState("ALL");
  const [compare, setCompare] = useState(0);
  const main = useRef<HTMLElement>(null);
  const open = useCallback((m: Metric) => setModal(m.id), []);
  const close = () => setModal("");
  // Each import has its own identity, even if another import opens before it finishes.
  const upload = () => setModal({ kind: "import" });

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !event.altKey &&
        !event.isComposing &&
        !document.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        setModal("search");
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  function navigate(i: number, r = "ALL", c = 0) {
    setCompare(c);
    setRegion(r);
    setPage(i);
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }

  const retry = error && (
    <div className="empty" role="alert">
      {error}
      <button className="link" onClick={reload}>
        重新加载
      </button>
    </div>
  );
  const loading = (
    <div className="empty" role="status">
      正在读取本地数据…
    </div>
  );
  if (!snap) return <main>{retry || loading}</main>;
  const opening = (title: string) => (
    <Modal title={title} close={close}>
      <div className="empty" role="status">
        正在打开{title}…
      </div>
    </Modal>
  );

  const ms = snap.metrics;
  const updated = Object.values(ms).reduce(
    (latest, m) => (m.stamp > latest ? m.stamp : latest),
    "",
  );
  return (
    <ThemeContext.Provider value={dark}>
      <Header
        page={page}
        navigate={navigate}
        dark={dark}
        toggle={toggle}
        search={() => setModal("search")}
      />
      <main className="wrap" ref={main} id="content" tabIndex={-1}>
        <PageHead
          page={page}
          updated={updated}
          readFailed={!!error}
          job={job ?? snap.job}
          refresh={refresh}
          upload={upload}
        />
        {retry}
        {page === 0 ? (
          <Overview
            snap={snap}
            open={open}
            showRegion={(r) => navigate(2, r)}
            showRates={() => navigate(1, "ALL", 2)}
          />
        ) : page === 1 ? (
          <ComparisonGrid key={compare} ms={ms} initial={compare} />
        ) : (
          <Suspense fallback={loading}>
            <Management
              snap={snap}
              open={open}
              region={region}
              setRegion={setRegion}
            />
          </Suspense>
        )}
      </main>
      <Toaster
        position="bottom-center"
        theme={dark ? "dark" : "light"}
        containerAriaLabel="通知"
        duration={6000}
        closeButton
        toastOptions={{ closeButtonAriaLabel: "关闭通知" }}
      />
      {modal === "search" ? (
        <Suspense fallback={opening("搜索指标")}>
          <SearchPalette metrics={ms} open={open} close={close} />
        </Suspense>
      ) : typeof modal === "object" ? (
        <Suspense fallback={opening("导入数据")}>
          <ImportPanel
            close={close}
            ms={ms}
            complete={() => {
              setModal((current) => (current === modal ? "" : current));
              reload();
              toast.success("已保存手动数据");
            }}
          />
        </Suspense>
      ) : (
        modal && (
          <Indicator m={ms[modal]} ms={ms} close={close} showImport={upload} />
        )
      )}
    </ThemeContext.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

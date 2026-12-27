import { useId, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import FileUp from "kubai-icons-react/duotone/icons/file-up";
import FileDown from "kubai-icons-react/duotone/icons/file-down";
import { ErrorCode, useDropzone } from "react-dropzone";
import { api, countries, type Imported, type Metrics } from "./data";
import { Modal } from "./ui";
import "./management.css";
import "./records.css";

type Preview = { name: string; csv: string; rows: Imported[]; etag: string };
const batchSize = 50;

async function readCsv(file: File) {
  const bytes = await file.arrayBuffer().catch(() => {
    throw new Error("无法读取文件，请重新选择。");
  });
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("无法识别文件编码，请另存为 UTF-8 CSV 后重试。");
  }
}

export function ImportPanel({
  close,
  ms,
  complete,
}: {
  close: () => void;
  ms: Metrics;
  complete: () => void;
}) {
  const [preview, setPreview] = useState<Preview>();
  const [visible, setVisible] = useState(batchSize);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const errorId = useId();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { getRootProps, getInputProps, isDragActive, isProcessing } =
    useDropzone({
      accept: { "text/csv": [".csv"] },
      multiple: false,
      maxSize: 3_000_000,
      disabled: busy,
      noKeyboard: true, // The native button already handles Space and Enter.
      onError: () => {
        setPreview(undefined);
        setError("无法读取文件，请重新选择。");
      },
      async onDrop(files, rejected) {
        setPreview(undefined);
        setError("");
        if (files.length + rejected.length > 1) {
          setError("每次只能导入一个 CSV 文件。");
          return;
        }
        if (
          rejected[0]?.errors.some((e) => e.code === ErrorCode.FileTooLarge)
        ) {
          setError("文件不可超过 3 MB，请拆分后分别导入。");
          return;
        }
        const [file] = files;
        if (!file?.name.toLowerCase().endsWith(".csv")) {
          setError("请选择扩展名为 .csv 的文件。");
          return;
        }
        setBusy(true);
        try {
          const csv = await readCsv(file);
          let etag = "";
          const rows = await api<Imported[]>("import?commit=false", csv, {
            onResponse: (response) => {
              etag = response.headers.get("ETag") ?? "";
            },
          });
          if (!etag)
            throw new Error("无法确认预览版本，请重启本地服务后重试。");
          setPreview({ name: file.name, csv, rows, etag });
          setVisible(batchSize);
        } catch (e) {
          setError(e instanceof Error ? e.message : "预览失败，请检查文件。");
        } finally {
          setBusy(false);
        }
      },
    });

  const rows = preview?.rows ?? [];
  const added = rows.filter((r) => r.action === "新增").length;
  const updated = rows.filter((r) => r.action === "更新").length;
  const unchanged = rows.length - added - updated;
  const publicCount = rows.filter((r) => r.public !== null).length;
  const changes = added + updated;

  async function save() {
    if (!preview || !changes || busy || isProcessing) return;
    setBusy(true);
    setError("");
    try {
      await api("import?commit=true", preview.csv, {
        ifMatch: preview.etag,
        onResponse: (response) => {
          if (mounted.current && response.status === 412) setPreview(undefined);
        },
      });
      complete();
    } catch (e) {
      const reason = e instanceof Error ? e.message : "请稍后重试。";
      if (mounted.current) setError("无法保存手动数据。" + reason);
      else {
        // A later native dialog may temporarily obscure the global notification.
        toast.error("无法保存 " + preview.name, {
          description: reason,
          duration: Infinity,
        });
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <Modal close={close} title="导入数据">
      <form
        className="csv-import"
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <h2>导入数据</h2>
        <p className="note">
          按模板填写指标代码、统计期和数值。百分数直接填数字，如 3.5% 填
          3.5。空值行将跳过。
        </p>
        <input
          {...getInputProps({ name: "csv", "aria-label": "选择 CSV 文件" })}
          aria-invalid={!!error && !preview}
          aria-describedby={error ? errorId : undefined}
        />
        <button
          {...getRootProps({ role: "button" })}
          type="button"
          disabled={busy || isProcessing}
          className="csv-drop"
          data-dragging={isDragActive}
          aria-describedby={error ? errorId : undefined}
        >
          <FileUp size={28} trigger="none" />
          <strong>
            {isDragActive
              ? "松开以预览文件"
              : preview
                ? "重新选择或拖入 CSV 文件"
                : "点击选择或拖入 CSV 文件"}
          </strong>
          <span className="muted">UTF-8 编码 · 最大 3 MB</span>
        </button>
        <div className="csv-instructions">
          <span>日度 / 周度 YYYY-MM-DD</span>
          <span>月度 YYYY-MM</span>
          <span>季度 YYYY-Q1</span>
          <span>年度 YYYY</span>
          <a className="link" href="/api/export?template=true">
            <FileDown size={18} trigger="none" /> 下载模板
          </a>
        </div>
        {!preview && (
          <p id={errorId} role="alert" className="warn">
            {error}
          </p>
        )}
        <p role="status" className="csv-progress">
          {busy || isProcessing
            ? busy && preview
              ? "正在保存，关闭窗口后仍会继续。"
              : "正在校验文件…"
            : preview && `${preview.name} · 预览 ${preview.rows.length} 条记录`}
        </p>
        {preview && (
          <>
            <div
              className="csv-scroll"
              role="region"
              aria-label="导入预览"
              tabIndex={0}
            >
              <table>
                <caption className="sr-only">待导入的记录和处理方式</caption>
                <thead>
                  <tr>
                    <th scope="col">指标与统计期</th>
                    <th scope="col">手动值</th>
                    <th scope="col">写入操作</th>
                    <th scope="col">优先展示</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, visible).map((r) => (
                    <tr key={r.id + r.period}>
                      <th scope="row">
                        {countries[ms[r.id].region].name} · {ms[r.id].name}
                        <small>
                          {r.period} · {ms[r.id].unit}
                        </small>
                        {r.action === "更新" &&
                          r.previous_source !== r.source && (
                            <small className="csv-change">
                              原来源 {r.previous_source || "未填写"}
                              <br />
                              新来源 {r.source || "未填写"}
                            </small>
                          )}
                        {r.action === "更新" &&
                          r.previous_published !== r.published && (
                            <small className="csv-change">
                              原发布日期 {r.previous_published || "未填写"}
                              <br />
                              新发布日期 {r.published || "未填写"}
                            </small>
                          )}
                      </th>
                      <td>
                        {r.value}
                        {r.action === "更新" && r.previous !== r.value && (
                          <small>原值 {r.previous}</small>
                        )}
                      </td>
                      <td>
                        {r.action}
                        {r.action === "更新" && r.previous === r.value && (
                          <small>数值不变</small>
                        )}
                      </td>
                      <td>
                        {r.public !== null ? `公开值 ${r.public}` : "手动值"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {preview.rows.length > visible && (
                <button
                  type="button"
                  className="link"
                  onClick={() => setVisible(visible + batchSize)}
                >
                  查看更多（已显示 {visible} 条）
                </button>
              )}
            </div>
            <div className="import-summary">
              <p>
                手动数据新增 {added} 条，更新 {updated} 条
                {unchanged > 0 && `，跳过 ${unchanged} 条未变记录`}。
              </p>
              {publicCount > 0 && (
                <p>其中 {publicCount} 条已有公开值，导入后仍优先展示公开值。</p>
              )}
              {updated > 0 && <p>旧值可在「修订前记录」查看。</p>}
            </div>
            <p id={errorId} role="alert" className="warn">
              {error}
            </p>
            {changes > 0 && (
              <button
                type="submit"
                className="btn primary"
                disabled={busy || isProcessing}
              >
                确认导入 {changes} 条手动记录
              </button>
            )}
          </>
        )}
      </form>
    </Modal>
  );
}

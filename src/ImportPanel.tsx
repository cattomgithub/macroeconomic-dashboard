import { useId, useState } from "react";
import FileUp from "kubai-icons-react/duotone/icons/file-up";
import FileDown from "kubai-icons-react/duotone/icons/file-down";
import { ErrorCode, useDropzone } from "react-dropzone";
import { api, countries, type Imported, type Metrics } from "./data";
import { Modal } from "./ui";
import "./management.css";

type Preview = { name: string; csv: string; rows: Imported[] };
const batchSize = 50;

async function readCsv(file: File) {
  const bytes = await file.arrayBuffer();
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
          const rows = await api<Imported[]>("import?commit=false", csv);
          setPreview({ name: file.name, csv, rows });
          setVisible(batchSize);
        } catch (e) {
          setError(e instanceof Error ? e.message : "预览失败，请检查文件。");
        } finally {
          setBusy(false);
        }
      },
    });

  async function save() {
    if (!preview || busy || isProcessing) return;
    setBusy(true);
    setError("");
    try {
      await api("import?commit=true", preview.csv);
      complete();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，请重试。");
    } finally {
      setBusy(false);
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
        <p id={errorId} role="alert" className="warn">
          {error}
        </p>
        <p role="status" className="csv-progress">
          {busy || isProcessing
            ? busy && preview
              ? "正在保存…"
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
                    <th scope="col">指标</th>
                    <th scope="col">统计期</th>
                    <th scope="col">数值</th>
                    <th scope="col">处理方式</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, visible).map((r) => (
                    <tr key={r.id + r.period}>
                      <th scope="row">
                        {countries[ms[r.id].region].name} · {ms[r.id].name}
                      </th>
                      <td>{r.period}</td>
                      <td>{r.value}</td>
                      <td>{r.action}</td>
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
            <p className="note">
              相同统计期优先展示公开值，手动值单独保存。确认后将写入文件内全部有效记录。
            </p>
            <button
              type="submit"
              className="btn primary"
              disabled={busy || isProcessing}
            >
              确认导入 {preview.rows.length} 条记录
            </button>
          </>
        )}
      </form>
    </Modal>
  );
}

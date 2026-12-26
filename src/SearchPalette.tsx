import { Command } from "cmdk";
import Search from "kubai-icons-react/line/icons/search";
import {
  countries,
  fmt,
  last,
  regions,
  status,
  type Metric,
  type Metrics,
} from "./data";
import { Flag, matches, Modal } from "./ui";

export function SearchPalette({
  metrics,
  open,
  close,
}: {
  metrics: Metrics;
  open: (m: Metric) => void;
  close: () => void;
}) {
  return (
    <Modal title="搜索指标" close={close}>
      <Command
        label="搜索指标"
        loop
        filter={(id, search) =>
          metrics[id] && matches(metrics[id], search) ? 1 : 0
        }
      >
        <div className="command-head">
          <Search size={20} trigger="none" />
          <Command.Input
            data-autofocus
            placeholder="输入经济体、指标名称或代码"
          />
        </div>
        <Command.List label="指标搜索结果">
          <Command.Empty className="empty">没有匹配的指标</Command.Empty>
          {regions.map((r) => (
            <Command.Group key={r} heading={countries[r].name}>
              {Object.values(metrics)
                .filter((m) => m.region === r)
                .map((m) => (
                  <Command.Item
                    key={m.id}
                    value={m.id}
                    onSelect={() => open(m)}
                  >
                    <Flag r={r} />
                    <span>{m.name}</span>
                    <code>{m.id}</code>
                    <b>{m.rows.length ? fmt(m, last(m)?.[1]) : status(m)}</b>
                  </Command.Item>
                ))}
            </Command.Group>
          ))}
        </Command.List>
        <div className="command-help">
          <kbd>↑</kbd>
          <kbd>↓</kbd> 选择 <kbd>Enter</kbd> 查看详情 <kbd>Esc</kbd> 关闭
        </div>
      </Command>
    </Modal>
  );
}

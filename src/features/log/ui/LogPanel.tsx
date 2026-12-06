import type { LogEntry, Observation } from "../../../shared/document";
import type { TrialRecord } from "../../nonlinear/model/types";
import { downloadLog } from "../lib/download";

function isExperiment(entry: LogEntry): entry is LogEntry & { experiment: TrialRecord } {
  return Boolean(entry.experiment) && typeof entry.experiment === "object";
}

function ExperimentDetails({ record }: { record: TrialRecord }) {
  return (
    <details className="nl-log-details">
      <summary>设置与判定数据（JSON）</summary>
      <pre>{JSON.stringify(record, null, 2)}</pre>
    </details>
  );
}

export function LogPanel({
  entries,
  review,
}: {
  entries: LogEntry[];
  review: (observation: Observation) => void;
}) {
  return (
    <section className="observation-log">
      <h2>
        观测日志 <button onClick={() => downloadLog(entries)}>下载日志</button>
      </h2>
      <ol>
        {entries
          .slice()
          .reverse()
          .map((entry) => {
            const experiment = isExperiment(entry) ? entry.experiment : null;
            return (
              <li key={entry.id} className={entry.result ?? (experiment ? "nl-log-experiment" : "")}>
                <span className="log-meta-row">
                  {experiment ? (
                    <span className="mono nl-log-badge" data-testid={`nl-log-badge-${experiment.seq}`}>
                      非线性实验 #{experiment.seq}
                    </span>
                  ) : (
                    <span className="mono">T+{entry.time}s</span>
                  )}
                  {experiment && (
                    <span className={`nl-log-verdict nl-verdict-${experiment.verdict}`}>
                      {experiment.label}
                    </span>
                  )}
                </span>
                <span>{entry.text}</span>
                {experiment && <ExperimentDetails record={experiment} />}
                {entry.observation && (
                  <button onClick={() => review(entry.observation!)}>复看原始观测</button>
                )}
              </li>
            );
          })}
      </ol>
    </section>
  );
}

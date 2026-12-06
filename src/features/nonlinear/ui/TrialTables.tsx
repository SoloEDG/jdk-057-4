import { FINITE_PLAN } from "../model/plan";
import { HYPOTHESIS_LABELS } from "../model/scenario";
import type { ChainResult, HypothesisId, NonlinearSettings, TrialRecord } from "../model/types";

const VERDICT_LABEL: Record<TrialRecord["verdict"], string> = {
  baseline: "基线",
  "scale-im2": "符合二阶缩放",
  "decisive-prefilter": "前置滤波鉴别",
  calibration: "注入标定一致",
  "non-discriminating": "后置无区分力",
  indeterminate: "无法判定",
  manual: "手动记录",
};

const SURVIVING_SHORT: Record<HypothesisId, string> = {
  "src-only": "真源",
  "im2-only": "二阶IM",
  "im3-only": "三阶IM",
  combo: "源+IM叠加",
};

const PRE_SHORT: Record<NonlinearSettings["prefilter"], string> = {
  bypass: "前置直通",
  band1420: "前置预选",
  notch: "前置陷波",
};
const POST_SHORT: Record<NonlinearSettings["postfilter"], string> = {
  band2: "后置接收带",
  narrow: "后置窄带",
  shifted: "后置偏置",
};

export function settingsSummary(settings: NonlinearSettings): string {
  return [
    `A=${settings.attenuationDb}dB`,
    `G=${settings.gainDb}dB`,
    PRE_SHORT[settings.prefilter],
    POST_SHORT[settings.postfilter],
    settings.injectTest ? "注入开" : "注入关",
    settings.keepSource ? "源保留" : "无源模型",
  ].join(" · ");
}

function fmtDelta(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
}

/* ---------------- 有限测试方案指南 ---------------- */

export function PlanGuide({ onApply }: { onApply: (settings: NonlinearSettings) => void }) {
  return (
    <section className="nl-plan-guide" data-testid="nl-plan-guide">
      <h3 className="nl-block-title">
        能用有限测试区分的实际设置
        <span>9 次试验 · 每次设置均可在控制台复现并记录</span>
      </h3>
      <ol className="nl-plan-list">
        {FINITE_PLAN.map((step) => (
          <li key={step.id} data-testid={`nl-plan-step-${step.id}`} className={step.indeterminate ? "nl-plan-zone" : ""}>
            <div className="nl-plan-head">
              <strong>{step.label}</strong>
              <button
                type="button"
                className="nl-apply-btn"
                data-testid={`nl-apply-${step.id}`}
                onClick={() => onApply(step.buildSettings())}
              >
                载入此设置
              </button>
            </div>
            <p>{step.expected}</p>
          </li>
        ))}
      </ol>
      <div className="nl-recommendation">
        <strong>推荐判据组合：</strong>
        <p>
          ① 衰减阶梯测斜率（二阶 −2 dB/dB vs 单源 −1 dB/dB）；② 后置窄带对照确认产物在滤波前已生成（应无变化）；
          ③ 前置双载波陷波/预选做决定性隔离（差频塌陷约 90 dB，真源残峰保留）；④ 已知双音注入标定 IIP2 范围。
          若衰减到 A≥2 dB 真源已低于检测限，则该区间标记为「无法判定」，不要用深衰减单独下结论——频率选择性前置滤波不衰减带内真源，是更安全的鉴别设置。
        </p>
      </div>
    </section>
  );
}

/* ---------------- 分量预测台账（响应范围传播） ---------------- */

const FAMILY_DOT: Record<string, string> = {
  source: "var(--nl-cyan)",
  carrier: "var(--nl-red)",
  im2: "var(--accent)",
  im3: "var(--nl-purple)",
  test: "var(--nl-green)",
};

export function ComponentLedger({ chain }: { chain: ChainResult }) {
  return (
    <section className="nl-ledger" data-testid="nl-component-ledger">
      <h3 className="nl-block-title">
        各峰幅度与响应范围预测
        <span>电平为分析仪 dBm；区间由所填 IIP2/IIP3 范围传播</span>
      </h3>
      <div className="nl-table-scroll">
        <table className="nl-table">
          <thead>
            <tr>
              <th>分量</th>
              <th>频率 MHz</th>
              <th>阶数</th>
              <th>衰减斜率</th>
              <th>预测区间 dBm</th>
              <th>模型真值 dBm</th>
              <th>带内</th>
            </tr>
          </thead>
          <tbody>
            {chain.components.map((component) => (
              <tr key={component.key}>
                <td>
                  <span className="nl-dot" style={{ background: FAMILY_DOT[component.family] }} />
                  {component.label}
                </td>
                <td className="mono">{component.frequency.toFixed(3)}</td>
                <td>{component.order === 0 ? "线性" : `${component.order} 阶`}</td>
                <td className="mono">
                  {component.order === 0 ? "−1 dB/dB" : `${component.attenuationSlope} dB/dB`}
                </td>
                <td className="mono nl-range-cell">
                  {component.rangeLowDbm.toFixed(1)} ~ {component.rangeHighDbm.toFixed(1)}
                </td>
                <td className="mono">{component.truthAnalyzerDbm.toFixed(1)}</td>
                <td>{component.inBand ? <span className="nl-tag nl-tag-in">是</span> : <span className="nl-tag">带外</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ---------------- 试验结果表 ---------------- */

export function TrialResults({ trials }: { trials: TrialRecord[] }) {
  if (!trials.length) {
    return (
      <section className="nl-results" data-testid="nl-trial-results">
        <h3 className="nl-block-title">试验记录</h3>
        <p className="nl-empty">还没有试验。运行有限鉴别方案，或调整控制台后点击「记录当前设置」。</p>
      </section>
    );
  }
  return (
    <section className="nl-results" data-testid="nl-trial-results">
      <h3 className="nl-block-title">
        每次真实设置与未被排除的解释
        <span>{trials.length} 条记录 · 同步写入观测日志并可导出 JSON</span>
      </h3>
      <div className="nl-table-scroll">
        <table className="nl-table nl-results-table">
          <thead>
            <tr>
              <th>#</th>
              <th>试验</th>
              <th>真实设置快照</th>
              <th>事件峰 dBm</th>
              <th>Δ基线</th>
              <th>判定</th>
              <th>未被排除的解释</th>
            </tr>
          </thead>
          <tbody>
            {trials.map((trial) => (
              <tr key={trial.id} className={`nl-row-${trial.verdict}`} data-testid={`nl-trial-row-${trial.seq}`}>
                <td className="mono">#{trial.seq}</td>
                <td>
                  <strong>{trial.label}</strong>
                  <div className="nl-row-message">{trial.message}</div>
                  {trial.calibration && (
                    <div className="nl-cal-line">
                      注入产物实测 {trial.calibration.measuredProductDbm.toFixed(1)} / 预测带{" "}
                      {trial.calibration.predictedLowDbm.toFixed(1)}~
                      {trial.calibration.predictedHighDbm.toFixed(1)} dBm ·{" "}
                      {trial.calibration.compatible ? "相容" : "不相容"}
                    </div>
                  )}
                </td>
                <td className="nl-settings-cell">{settingsSummary(trial.settings)}</td>
                <td className="mono">
                  {trial.measuredPeakDbm.toFixed(1)}
                  <div className={trial.detected ? "nl-detected" : "nl-not-detected"}>
                    {trial.detected ? "检出" : "低于检测限"}
                  </div>
                </td>
                <td className="mono">{fmtDelta(trial.deltaVsBaselineDb)}</td>
                <td>
                  <span className={`nl-verdict nl-verdict-${trial.verdict}`}>
                    {VERDICT_LABEL[trial.verdict]}
                  </span>
                </td>
                <td>
                  <div className="nl-surviving-chips">
                    {trial.surviving.length ? (
                      trial.surviving.map((id) => (
                        <span key={id} className="nl-chip nl-chip-survive" title={HYPOTHESIS_LABELS[id]}>
                          {SURVIVING_SHORT[id]}
                        </span>
                      ))
                    ) : (
                      <span className="nl-chip nl-chip-none">全部矛盾</span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ---------------- 各峰幅度变化矩阵（最近一次完整方案） ---------------- */

const MATRIX_PEAKS = [
  { key: "source", label: "真实源 S" },
  { key: "im2diff", label: "二阶差频 D" },
  { key: "carrier-1", label: "强载波 C1" },
  { key: "carrier-2", label: "强载波 C2" },
  { key: "im3-2f1-f2", label: "三阶 M3a" },
  { key: "test-im2diff", label: "注入二阶" },
];

function latestPlanRun(trials: TrialRecord[]): TrialRecord[] {
  let lastBaseline = -1;
  trials.forEach((trial, index) => {
    if (trial.planStepId === "baseline") lastBaseline = index;
  });
  if (lastBaseline < 0) return [];
  return trials.slice(lastBaseline).filter((trial) => trial.planStepId);
}

export function ChangeMatrix({ trials }: { trials: TrialRecord[] }) {
  const run = latestPlanRun(trials);
  if (!run.length) {
    return (
      <section className="nl-change-matrix" data-testid="nl-change-matrix">
        <h3 className="nl-block-title">测试后各峰幅度应怎样变化</h3>
        <p className="nl-empty">运行鉴别方案后，这里会给出每个峰在各测试设置下的理论预测 Δ 与仿真实测 Δ（dB，相对基线）。</p>
      </section>
    );
  }
  const presentKeys = new Set<string>();
  run.forEach((trial) => trial.changes.forEach((change) => presentKeys.add(change.peakKey)));
  const columns = MATRIX_PEAKS.filter((peak) => presentKeys.has(peak.key));

  return (
    <section className="nl-change-matrix" data-testid="nl-change-matrix">
      <h3 className="nl-block-title">
        测试后各峰幅度变化（最近一次方案）
        <span>每格上排＝理论预测 Δ，下排＝仿真实测 Δ（dB，相对①基线）</span>
      </h3>
      <div className="nl-table-scroll">
        <table className="nl-table nl-matrix-table">
          <thead>
            <tr>
              <th>测试设置</th>
              {columns.map((peak) => (
                <th key={peak.key}>{peak.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {run.map((trial) => (
              <tr key={trial.id} data-testid={`nl-matrix-row-${trial.planStepId}`}>
                <td>
                  <strong>{trial.label}</strong>
                </td>
                {columns.map((peak) => {
                  const change = trial.changes.find((c) => c.peakKey === peak.key);
                  return (
                    <td key={peak.key} className="mono nl-delta-cell">
                      <span className="nl-pred" aria-label="预测变化">
                        {fmtDelta(change?.predictedDeltaDb)}
                      </span>
                      <span
                        className={`nl-meas ${change?.detected === false ? "nl-dim" : ""}`}
                        aria-label="实测变化"
                      >
                        {fmtDelta(change?.measuredDeltaDb)}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nl-hint">
        读法：衰减行中 S/C1/C2 按 −1 dB/dB、二阶 D 按 −2 dB/dB、三阶 M3a 按 −3 dB/dB 变化；
        后置窄带行全部 ≈0（无区分力对照）；前置陷波行 C1/C2≈−45、D≈−90 而 S≈0；注入行给出已知产物的绝对电平而非 Δ。
      </p>
    </section>
  );
}

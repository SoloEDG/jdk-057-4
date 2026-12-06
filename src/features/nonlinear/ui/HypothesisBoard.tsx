import {
  HYPOTHESIS_LABELS,
  HYPOTHESIS_ORDER,
} from "../model/scenario";
import type { AttenuationZones, NonlinearSettings, ResponseRange, TrialRecord } from "../model/types";
import { hypothesisBands, summarizeTrials } from "../lib/discriminate";

const VERDICT_LABEL: Record<TrialRecord["verdict"], string> = {
  baseline: "基线",
  "scale-im2": "符合二阶缩放",
  "decisive-prefilter": "前置滤波鉴别",
  calibration: "注入标定一致",
  "non-discriminating": "后置滤波无区分力",
  indeterminate: "无法判定",
  manual: "手动记录",
};

function formatBand(band: { low: number; high: number } | null): string {
  if (!band || !Number.isFinite(band.low) || !Number.isFinite(band.high)) return "无同频预测";
  if (Math.abs(band.low - band.high) < 0.05) return `${band.low.toFixed(1)} dBm`;
  return `${band.low.toFixed(1)} ~ ${band.high.toFixed(1)} dBm`;
}

export function HypothesisBoard({
  trials,
  settings,
  range,
  zones,
}: {
  trials: TrialRecord[];
  settings: NonlinearSettings;
  range: ResponseRange;
  zones: AttenuationZones;
}) {
  const summary = summarizeTrials(trials);
  const bands = hypothesisBands(settings, range);
  const hasTrials = trials.length > 0;

  let conclusionTitle = "尚未执行鉴别试验";
  let conclusionBody =
    "先在左侧设置二/三阶响应范围与链路参数，点击「运行有限鉴别方案」。方案只用 9 次有限设置：基线、6 个衰减点（含基线共 6 档）、后置窄带对照、前置陷波、已知音注入。";
  let conclusionTone = "pending";

  if (hasTrials && summary.planComplete) {
    conclusionTitle = "鉴别完成：事件峰是「真实弱源 + 二阶差频互调」的叠加";
    conclusionBody =
      `基线峰明显高于已知弱源（约 −112 dBm），衰减中事件峰按 −2 dB/dB 的二阶律变化；` +
      `前置双载波陷波把差频压下去后，1420.340 MHz 仍残留约 −112 dBm 的真实源；注入已知双音在同频复现了与所填 IIP2 范围相容的产物。` +
      `因此 H_S 单独解释与 H_2 单独解释均被试验矛盾，H_3 被频率几何排除，H_Σ（叠加）与全部试验相容且未被排除。` +
      `衰减法的无法判定区间为 A≈${zones.indeterminate[0].toFixed(0)}–${zones.indeterminate[1].toFixed(
        0,
      )} dB（真源先于互调被噪声淹没）；该区间内的衰减设置不能用于确认源，应改用前置陷波/预选或注入校准。`;
    conclusionTone = "confirmed";
  } else if (hasTrials) {
    const done = summary.executedStepIds.length;
    conclusionTitle = `已执行 ${trials.length} 次试验（方案步骤 ${done}/9），结论 provisional`;
    conclusionBody =
      "继续运行完整方案以获得前置滤波与注入校准这两个决定性测试；也可调整控制台后「记录当前设置」补充试验。每次试验后，与测量不相容的解释会被标记排除，相容的解释保留在日志中。";
    conclusionTone = "partial";
  }

  return (
    <section className="nl-hypothesis" data-testid="nl-hypothesis-board">
      <h3 className="nl-block-title">
        事件分析：真实弱源 vs 互调解释
        <span>候选峰 1420.340 MHz · 与主应用北弧目标区同频</span>
      </h3>

      <div className={`nl-conclusion nl-conclusion-${conclusionTone}`} data-testid="nl-conclusion">
        <strong>{conclusionTitle}</strong>
        <p>{conclusionBody}</p>
      </div>

      <div className="nl-hypothesis-grid">
        {HYPOTHESIS_ORDER.map((id) => {
          const contradiction = summary.contradicting[id];
          let status: "pending" | "excluded" | "surviving" = "pending";
          if (hasTrials) status = contradiction ? "excluded" : "surviving";
          const statusText =
            status === "pending"
              ? "等待试验"
              : status === "excluded"
                ? `已排除 · 矛盾于 #${contradiction!.seq} ${contradiction!.label}`
                : summary.planComplete
                  ? "未被排除 · 与全部试验相容"
                  : "未被排除 · 与已执行试验相容";
          return (
            <article
              key={id}
              className={`nl-hyp-card nl-hyp-${id} nl-status-${status}`}
              data-testid={`nl-hyp-${id}`}
            >
              <header>
                <strong>{HYPOTHESIS_LABELS[id]}</strong>
                <span className={`nl-status-chip nl-chip-${status}`}>{statusText}</span>
              </header>
              <dl>
                <div>
                  <dt>当前控制台设置预测</dt>
                  <dd>{formatBand(bands[id])}</dd>
                </div>
                <div>
                  <dt>排除依据</dt>
                  <dd className="nl-evidence">
                    {contradiction
                      ? `首次矛盾于 #${contradiction!.seq}「${contradiction!.label}」（${VERDICT_LABEL[contradiction.verdict]}）`
                      : id === "im3-only"
                        ? "三阶产物位于 711.74 / 3549.28 MHz，几何上不在事件峰"
                        : "暂无矛盾试验"}
                  </dd>
                </div>
              </dl>
            </article>
          );
        })}
      </div>
    </section>
  );
}

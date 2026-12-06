import { useMemo, useRef, useState } from "react";
import { Controls } from "./Controls";
import { AttenuationZoneChart, SpectrumChart } from "./Charts";
import { HypothesisBoard } from "./HypothesisBoard";
import {
  ChangeMatrix,
  ComponentLedger,
  PlanGuide,
  TrialResults,
  settingsSummary,
} from "./TrialTables";
import { computeChain } from "../lib/engine";
import { buildTrial, runFinitePlan } from "../lib/discriminate";
import { downloadExperimentLog } from "../lib/download";
import {
  DEFAULT_RESPONSE_RANGE,
  DEFAULT_SETTINGS,
  DETECTION_THRESHOLD_DBM,
  EVENT_FREQUENCY,
} from "../model/scenario";
import type { NonlinearSettings, ResponseRange, TrialRecord } from "../model/types";

const FAMILY_COLOR: Record<string, string> = {
  source: "#6fd3e7",
  carrier: "#f08a7a",
  im2: "#e4c173",
  im3: "#b4a6f0",
  test: "#8fd8a8",
};

export function NonlinearLab({
  onLog,
}: {
  onLog: (record: TrialRecord, text: string) => void;
}) {
  const [range, setRange] = useState<ResponseRange>({ ...DEFAULT_RESPONSE_RANGE });
  const [settings, setSettings] = useState<NonlinearSettings>({
    ...DEFAULT_SETTINGS,
    testToneA: { ...DEFAULT_SETTINGS.testToneA },
    testToneB: { ...DEFAULT_SETTINGS.testToneB },
  });
  const [trials, setTrials] = useState<TrialRecord[]>([]);
  const seqRef = useRef(1);

  const chain = useMemo(() => computeChain(settings, range), [settings, range]);

  function logTrial(trial: TrialRecord) {
    const text = `非线性接收实验 #${trial.seq}【${trial.label}】真实设置：${settingsSummary(
      trial.settings,
    )}。${trial.message}`;
    onLog(trial, text);
  }

  function handleRunPlan() {
    const startSeq = seqRef.current;
    const records = runFinitePlan(range, startSeq);
    seqRef.current += records.length;
    setTrials((previous) => [...previous, ...records]);
    records.forEach(logTrial);
  }

  function handleRecord() {
    const baseline = trials.find((trial) => trial.planStepId === "baseline") ?? null;
    const seq = seqRef.current;
    seqRef.current += 1;
    const trial = buildTrial({
      seq,
      settings,
      range,
      kind: "manual",
      label: `手动设置试验 #${seq}`,
      baseline,
    });
    setTrials((previous) => [...previous, trial]);
    logTrial(trial);
  }

  function handleClear() {
    setTrials([]);
  }

  function handleExport() {
    if (trials.length) downloadExperimentLog(trials);
  }

  const zonePoints = trials
    .filter((trial) => trial.kind === "attenuation")
    .map((trial) => ({
      a: trial.settings.attenuationDb,
      level: trial.measuredPeakDbm,
      seq: trial.seq,
    }));

  const wideMarkers = chain.components
    .filter((component) =>
      [
        "carrier-1",
        "carrier-2",
        "source",
        "im2diff",
        "im2sum",
        "im3-2f1-f2",
        "test-a",
        "test-b",
        "test-im2diff",
      ].includes(component.key),
    )
    .map((component) => ({
      f: component.frequency,
      label: component.label.replace(/^.*?\s*/, ""),
      color: FAMILY_COLOR[component.family] ?? "#e4c173",
    }));

  return (
    <section className="nl-lab" data-testid="nonlinear-lab" aria-label="非线性接收实验">
      <div className="nl-lab-heading">
        <span className="eyebrow">NONLINEAR RECEIVER LAB / IM DISCRIMINATION</span>
        <h2>
          非线性接收实验{" "}
          <span>前端二/三阶响应范围 · 衰减 · 增益 · 前置滤波 · 已知测试音</span>
        </h2>
        <p className="nl-brief">
          两条强地面载波 <b className="nl-text-red">C1=708.600 MHz</b> 与{" "}
          <b className="nl-text-red">C2=2128.940 MHz</b> 都在 1419–1421 MHz 接收带外，
          其二阶差频 <b className="nl-text-gold">C2−C1={EVENT_FREQUENCY.toFixed(3)} MHz</b>{" "}
          恰好落入带内并与保留的真实弱天体源 S（1420.340 MHz）同频。改变后置滤波时该假峰可以毫无变化——
          因为互调在后置滤波之前的非线性前端已经生成。下面用有限测试比较两种解释，并标出衰减会淹没真源的无法判定区间。
        </p>
      </div>

      <div className="nl-layout">
        <Controls
          range={range}
          onRange={setRange}
          settings={settings}
          onSettings={setSettings}
          onRunPlan={handleRunPlan}
          onRecord={handleRecord}
          onClear={handleClear}
          onExport={handleExport}
          trialCount={trials.length}
        />

        <div className="nl-views">
          <div className="nl-chart-card">
            <div className="nl-chart-head">
              <strong>前端宽谱（非线性级输出 · 后置滤波前）</strong>
              <span>500–3700 MHz · dBm</span>
            </div>
            <SpectrumChart
              trace={chain.wideTrace}
              yMin={-150}
              yMax={0}
              xTicks={[600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800, 3000, 3200, 3400, 3600]}
              yTicks={[0, -30, -60, -90, -120, -150]}
              color="#7fa8d0"
              markers={wideMarkers}
              ariaLabel="前端宽谱，显示两条带外强载波与二三阶互调产物"
            />
            <div className="nl-legend">
              <span><i style={{ background: FAMILY_COLOR.carrier }} />强载波 C1/C2</span>
              <span><i style={{ background: FAMILY_COLOR.source }} />真实源 S</span>
              <span><i style={{ background: FAMILY_COLOR.im2 }} />二阶产物（差频/和频/倍频）</span>
              <span><i style={{ background: FAMILY_COLOR.im3 }} />三阶产物</span>
              <span><i style={{ background: FAMILY_COLOR.test }} />注入测试音</span>
            </div>
          </div>

          <div className="nl-chart-card">
            <div className="nl-chart-head">
              <strong>接收带内事件谱（经后置滤波）</strong>
              <span>1419–1421 MHz · 检测限 {DETECTION_THRESHOLD_DBM} dBm</span>
            </div>
            <SpectrumChart
              trace={chain.bandTrace}
              yMin={-130}
              yMax={-84}
              xTicks={[1419, 1419.5, 1420, 1420.5, 1421]}
              yTicks={[-90, -100, -110, -120, -130]}
              color="#e4c173"
              thresholdDbm={DETECTION_THRESHOLD_DBM}
              markers={[{ f: EVENT_FREQUENCY, label: "事件峰 1420.340", color: "#e4c173" }]}
              ariaLabel="接收带内事件谱，事件峰位于 1420.340 MHz"
            />
            <div className="nl-legend">
              <span><i style={{ background: "#e4c173" }} />事件峰（S + 二阶差频叠加）</span>
              <span><i className="nl-legend-dash" />检测限 −114 dBm</span>
              <span className="nl-legend-note">切换后置窄带（仍覆盖 1420.340）时曲线应几乎不变</span>
            </div>
          </div>

          <div className="nl-chart-card" data-testid="nl-zone-card">
            <div className="nl-chart-head">
              <strong>衰减鉴别曲线与无法判定区间</strong>
              <span>曲线随当前增益/滤波设置实时更新</span>
            </div>
            <AttenuationZoneChart zones={chain.zones} measuredPoints={zonePoints} />
            <div className="nl-legend">
              <span><i style={{ background: FAMILY_COLOR.source }} />真实源电平（−1 dB/dB）</span>
              <span><i style={{ background: FAMILY_COLOR.im2 }} />二阶差频响应范围带（−2 dB/dB）</span>
              <span className="nl-legend-zone" />
              <span>无法判定区间：真源已低于检测限而互调仍可能可测</span>
            </div>
          </div>
        </div>
      </div>

      <HypothesisBoard trials={trials} settings={settings} range={range} zones={chain.zones} />
      <ComponentLedger chain={chain} />
      <ChangeMatrix trials={trials} />
      <PlanGuide onApply={setSettings} />
      <TrialResults trials={trials} />
    </section>
  );
}

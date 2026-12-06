import {
  DETECTION_THRESHOLD_DBM,
  EVENT_FREQUENCY,
  GROUND_CARRIERS,
  HYPOTHESIS_LABELS,
  MEASURE_SIGMA_DB,
  SKY_SOURCE,
  DEFAULT_RESPONSE_RANGE,
} from "../model/scenario";
import { FINITE_PLAN } from "../model/plan";
import type {
  HypothesisId,
  PeakChange,
  ResponseRange,
  TrialRecord,
  TrialVerdict,
  NonlinearSettings,
} from "../model/types";
import {
  PLAN_BASELINE_SETTINGS,
  combineDbm,
  computeChain,
  postfilterGainDb,
  prefilterGainDb,
} from "./engine";

/* ---------------- 确定性伪随机（让每次试验的测量抖动可复现） ---------------- */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFrom(...parts: Array<string | number>): number {
  let h = 2166136261;
  for (const part of parts) {
    const text = String(part);
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  }
  return h >>> 0;
}

function jitter(seed: number, sigma: number): number {
  return (mulberry32(seed)() * 2 - 1) * sigma;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/* ---------------- 假设预测区间 ---------------- */

export type HypothesisBand = { low: number; high: number };

/**
 * 对事件峰频率 1420.340 MHz，计算四种解释在当前设置 + 所填响应范围下的
 * 预测电平区间（dBm，经完整链路）。null 表示该假设在几何上无法产生此频率。
 */
export function hypothesisBands(
  settings: NonlinearSettings,
  range: ResponseRange,
  chain?: ReturnType<typeof computeChain>,
): Record<HypothesisId, HypothesisBand | null> {
  const postAtEvent = postfilterGainDb(EVENT_FREQUENCY, settings.postfilter);
  const preSource = prefilterGainDb(SKY_SOURCE.frequency, settings.prefilter);
  const preC1 = prefilterGainDb(GROUND_CARRIERS[0].frequency, settings.prefilter);
  const preC2 = prefilterGainDb(GROUND_CARRIERS[1].frequency, settings.prefilter);
  const { gainDb: g, attenuationDb: a } = settings;

  const sourceLevel =
    g + SKY_SOURCE.levelDbm + preSource - a + postAtEvent;

  const ambientIm2 = (iip2: number) =>
    g +
    GROUND_CARRIERS[0].levelDbm +
    GROUND_CARRIERS[1].levelDbm -
    iip2 +
    preC1 +
    preC2 -
    2 * a +
    postAtEvent;

  // 注入测试双音若差频也落在事件峰，其产物按独立信号功率并入
  let testIm2Corner: { low: number; high: number } | null = null;
  if (settings.injectTest) {
    const ta = settings.testToneA;
    const tb = settings.testToneB;
    if (Math.abs(Math.abs(tb.frequency - ta.frequency) - EVENT_FREQUENCY) < 0.02) {
      const preTA = prefilterGainDb(ta.frequency, settings.prefilter);
      const preTB = prefilterGainDb(tb.frequency, settings.prefilter);
      const testIm2 = (iip2: number) =>
        g + ta.levelDbm + tb.levelDbm - iip2 + preTA + preTB - 2 * a + postAtEvent;
      testIm2Corner = {
        low: testIm2(range.iip2Max),
        high: testIm2(range.iip2Min),
      };
    }
  }

  const im2Low = combineDbm([
    ambientIm2(range.iip2Max),
    testIm2Corner?.low,
  ]);
  const im2High = combineDbm([
    ambientIm2(range.iip2Min),
    testIm2Corner?.high,
  ]);

  // 三阶：固定环境载波对的三阶产物频率不落在 1420.340；若当前分量表中有匹配则取范围带
  let im3Band: HypothesisBand | null = null;
  const im3Component = chain?.components.find(
    (c) => c.order === 3 && Math.abs(c.frequency - EVENT_FREQUENCY) < 0.05,
  );
  if (im3Component) {
    im3Band = { low: im3Component.rangeLowDbm, high: im3Component.rangeHighDbm };
  }

  return {
    "src-only": settings.keepSource ? { low: sourceLevel, high: sourceLevel } : null,
    "im2-only": { low: im2Low, high: im2High },
    "im3-only": im3Band,
    combo: settings.keepSource
      ? {
          low: combineDbm([sourceLevel, im2Low]),
          high: combineDbm([sourceLevel, im2High]),
        }
      : { low: im2Low, high: im2High },
  };
}

function survivingHypotheses(
  measured: number,
  settings: NonlinearSettings,
  range: ResponseRange,
  chain: ReturnType<typeof computeChain>,
): HypothesisId[] {
  const bands = hypothesisBands(settings, range, chain);
  const measuredLow = measured - MEASURE_SIGMA_DB;
  const measuredHigh = measured + MEASURE_SIGMA_DB;
  return (Object.keys(bands) as HypothesisId[]).filter((id) => {
    const band = bands[id];
    if (!band || !Number.isFinite(band.low) || !Number.isFinite(band.high)) return false;
    return measuredLow <= band.high && measuredHigh >= band.low;
  });
}

/* ---------------- 监测峰幅度变化 ---------------- */

const MONITORED_KEYS: Array<{ key: string; label: string }> = [
  { key: "source", label: "真实源 S" },
  { key: "im2diff", label: "二阶差频 D" },
  { key: "carrier-1", label: "强载波 C1" },
  { key: "carrier-2", label: "强载波 C2" },
  { key: "im3-2f1-f2", label: "三阶 M3a" },
];

const baselineChain = computeChain(PLAN_BASELINE_SETTINGS, DEFAULT_RESPONSE_RANGE);

function buildChanges(
  chain: ReturnType<typeof computeChain>,
  seq: number,
  baseline: TrialRecord | null,
): PeakChange[] {
  const baselineReadingByKey = new Map(
    (baseline?.changes ?? []).map((change) => [change.peakKey, change.measuredLevelDbm]),
  );
  const baselineTruthByKey = new Map(
    baselineChain.components.map((c) => [c.key, c.truthAnalyzerDbm]),
  );

  const keys = [
    ...MONITORED_KEYS,
    ...chain.components
      .filter((c) => c.key.startsWith("test-"))
      .map((c) => ({ key: c.key, label: c.label })),
  ];

  return keys.map(({ key, label }) => {
    const component = chain.components.find((c) => c.key === key);
    if (!component) {
      return {
        peakKey: key,
        peakLabel: label,
        frequency: EVENT_FREQUENCY,
        predictedDeltaDb: null,
        measuredDeltaDb: null,
        measuredLevelDbm: null,
        detected: false,
      };
    }
    const sigma = component.family === "carrier" ? 0.5 : 0.9;
    const measuredLevel = round1(
      component.truthAnalyzerDbm + jitter(seedFrom("peak", seq, key), sigma),
    );
    const baselineMeasured = baselineReadingByKey.get(key);
    const measuredDelta =
      baseline && typeof baselineMeasured === "number"
        ? round1(measuredLevel - baselineMeasured)
        : baseline
          ? null
          : 0;
    const baselineTruth = baselineTruthByKey.get(key);
    const predictedDelta =
      typeof baselineTruth === "number"
        ? round1(component.truthAnalyzerDbm - baselineTruth)
        : null;
    return {
      peakKey: key,
      peakLabel: label,
      frequency: component.frequency,
      predictedDeltaDb: predictedDelta,
      measuredDeltaDb: measuredDelta,
      measuredLevelDbm: measuredLevel,
      detected: measuredLevel >= DETECTION_THRESHOLD_DBM,
    };
  });
}

/* ---------------- 判定文案 ---------------- */

function classify(args: {
  kind: TrialRecord["kind"];
  verdictInput?: TrialVerdict;
  measured: number;
  detected: boolean;
  settings: NonlinearSettings;
  chain: ReturnType<typeof computeChain>;
  surviving: HypothesisId[];
  calibration?: TrialRecord["calibration"];
}): { verdict: TrialVerdict; message: string } {
  const { kind, measured, detected, settings, chain, surviving, calibration } = args;
  const survivorText = surviving.map((id) => HYPOTHESIS_LABELS[id]).join("；") || "无";

  if (kind === "baseline") {
    return {
      verdict: "baseline",
      message:
        `基线事件峰实测 ${measured.toFixed(1)} dBm（${detected ? "超过检测限" : "低于检测限"}）。` +
        `已知真实源电平约 −112 dBm，单源解释无法覆盖该峰；所填响应范围下二阶差频预测带与测量相容。` +
        `本次未排除：${survivorText}。`,
    };
  }

  if (kind === "attenuation") {
    const zone = chain.zones;
    const inIndeterminate =
      settings.attenuationDb >= zone.sourceLostAtDb - 0.01 || !detected;
    if (inIndeterminate) {
      return {
        verdict: "indeterminate",
        message:
          `衰减 ${settings.attenuationDb} dB：事件峰 ${measured.toFixed(1)} dBm。` +
          `该设置已进入无法判定区间（A≥${zone.sourceLostAtDb.toFixed(0)} dB 时真实源低于 ` +
          `${DETECTION_THRESHOLD_DBM} dBm 检测限，而二阶互调在响应范围角上仍可能可测）；` +
          `衰减试验只能验证 −2 dB/dB 的互调缩放，不能确认或否认同频真实源。未排除：${survivorText}。`,
      };
    }
    return {
      verdict: "scale-im2",
      message:
        `衰减 ${settings.attenuationDb} dB：事件峰变化应接近 −${2 * settings.attenuationDb} dB` +
        `（二阶律）而非 −${settings.attenuationDb} dB（单频源律），实测 ${measured.toFixed(1)} dBm，` +
        `与互调缩放一致且仍在可判定窗口内。未排除：${survivorText}。`,
    };
  }

  if (kind === "postfilter") {
    return {
      verdict: "non-discriminating",
      message:
        `后置滤波换为窄带且仍覆盖 1420.340 MHz：事件峰 ${measured.toFixed(1)} dBm，相对基线几乎不变，` +
        `说明该峰（含互调产物）在后置滤波之前已经生成；后置滤波带宽对照对两种解释均无区分力。未排除：${survivorText}。`,
    };
  }

  if (kind === "prefilter") {
    return {
      verdict: "decisive-prefilter",
      message:
        `前置双载波陷波后 C1/C2 被各抑制约 45 dB，二阶差频应塌陷约 90 dB；事件峰降至 ${measured.toFixed(
          1,
        )} dBm，与保留的真实弱源电平（约 −112 dBm）一致。纯互调作为唯一解释被排除，残峰证明真实天体源仍在。未排除：${survivorText}。`,
    };
  }

  if (kind === "injection" && calibration) {
    return {
      verdict: "calibration",
      message:
        `已知双音 ${calibration.toneAFrequency.toFixed(2)}/${calibration.toneBFrequency.toFixed(2)} MHz ` +
        `注入后，在差频 ${calibration.productFrequency.toFixed(4)} MHz 测得二阶产物 ` +
        `${calibration.measuredProductDbm.toFixed(1)} dBm，所填 IIP2 范围预测带 ` +
        `[${calibration.predictedLowDbm.toFixed(1)}, ${calibration.predictedHighDbm.toFixed(1)}] dBm，` +
        (calibration.compatible ? "二者相容，互调机制得到直接标定。" : "二者不相容，需收窄/修正响应范围。") +
        `未排除：${survivorText}。`,
    };
  }

  return {
    verdict: "manual",
    message: `当前设置下事件峰实测 ${measured.toFixed(1)} dBm；与所填响应范围比较后未排除：${survivorText}。`,
  };
}

/* ---------------- 试验构造 ---------------- */

export type BuildTrialArgs = {
  seq: number;
  settings: NonlinearSettings;
  range: ResponseRange;
  kind?: TrialRecord["kind"];
  label?: string;
  planStepId?: string;
  stepExpected?: string;
  baseline?: TrialRecord | null;
};

export function buildTrial(args: BuildTrialArgs): TrialRecord {
  const { seq, settings, range, baseline = null } = args;
  const kind = args.kind ?? "manual";
  const chain = computeChain(settings, range);

  const measuredPeak = round1(
    chain.eventTruthDbm + jitter(seedFrom("event-peak", seq), MEASURE_SIGMA_DB),
  );
  const detected = measuredPeak >= DETECTION_THRESHOLD_DBM;
  const surviving = survivingHypotheses(measuredPeak, settings, range, chain);
  const changes = buildChanges(chain, seq, baseline);

  let calibration: TrialRecord["calibration"];
  const testIm2 = chain.components.find((c) => c.key === "test-im2diff");
  if (settings.injectTest && testIm2) {
    const measuredProduct = round1(
      testIm2.truthAnalyzerDbm + jitter(seedFrom("cal-product", seq), 1.0),
    );
    const low = testIm2.rangeLowDbm;
    const high = testIm2.rangeHighDbm;
    calibration = {
      toneAFrequency: settings.testToneA.frequency,
      toneBFrequency: settings.testToneB.frequency,
      productFrequency: Math.abs(settings.testToneB.frequency - settings.testToneA.frequency),
      predictedLowDbm: low,
      predictedHighDbm: high,
      measuredProductDbm: measuredProduct,
      compatible:
        measuredProduct + MEASURE_SIGMA_DB >= low && measuredProduct - MEASURE_SIGMA_DB <= high,
    };
  }

  const { verdict, message } = classify({
    kind,
    measured: measuredPeak,
    detected,
    settings,
    chain,
    surviving,
    calibration,
  });

  const label =
    args.label ??
    (kind === "manual"
      ? `手动试验 #${seq}`
      : `${kind} #${seq}`);

  return {
    id: crypto.randomUUID(),
    seq,
    planStepId: args.planStepId,
    label,
    kind,
    settings: JSON.parse(JSON.stringify(settings)) as NonlinearSettings,
    responseRange: { ...range },
    measuredPeakDbm: measuredPeak,
    detected,
    deltaVsBaselineDb: baseline ? round1(measuredPeak - baseline.measuredPeakDbm) : null,
    changes,
    surviving,
    verdict,
    message,
    calibration,
    ranAt: Date.now(),
  };
}

/** 按有限测试方案顺序执行，返回全部试验记录（基线作为后续 Δ 参照） */
export function runFinitePlan(range: ResponseRange, startSeq: number): TrialRecord[] {
  const records: TrialRecord[] = [];
  let baseline: TrialRecord | null = null;
  FINITE_PLAN.forEach((step, index) => {
    const settings = step.buildSettings();
    const trial = buildTrial({
      seq: startSeq + index,
      settings,
      range,
      kind: step.kind,
      label: step.label,
      planStepId: step.id,
      baseline,
    });
    records.push(trial);
    if (step.id === "baseline") baseline = trial;
  });
  return records;
}

/* ---------------- 汇总：哪些解释被排除 ---------------- */

export type TrialSummary = {
  executedStepIds: string[];
  planComplete: boolean;
  ruledOut: HypothesisId[];
  survivingOverall: HypothesisId[];
  contradicting: Partial<Record<HypothesisId, TrialRecord>>;
};

export function summarizeTrials(trials: TrialRecord[]): TrialSummary {
  const executedStepIds = Array.from(
    new Set(trials.map((t) => t.planStepId).filter((id): id is string => Boolean(id))),
  );
  const planComplete = FINITE_PLAN.every((step) => executedStepIds.includes(step.id));

  const contradicting: Partial<Record<HypothesisId, TrialRecord>> = {};
  for (const trial of trials) {
    for (const id of Object.keys(HYPOTHESIS_LABELS) as HypothesisId[]) {
      if (!trial.surviving.includes(id) && !contradicting[id]) {
        contradicting[id] = trial;
      }
    }
  }
  const ruledOut = (Object.keys(HYPOTHESIS_LABELS) as HypothesisId[]).filter(
    (id) => contradicting[id],
  );
  const survivingOverall = (Object.keys(HYPOTHESIS_LABELS) as HypothesisId[]).filter(
    (id) => !contradicting[id],
  );
  return { executedStepIds, planComplete, ruledOut, survivingOverall, contradicting };
}

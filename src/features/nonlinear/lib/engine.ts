import {
  ATTENUATION_SWEEP_STEPS,
  DETECTION_THRESHOLD_DBM,
  GROUND_CARRIERS,
  NOISE_FLOOR_DBM,
  SKY_SOURCE,
  TRUTH_RESPONSE,
  EVENT_FREQUENCY,
} from "../model/scenario";
import type {
  AttenuationZones,
  ChainComponent,
  ChainResult,
  NonlinearSettings,
  PostfilterId,
  PrefilterId,
  ResponseRange,
  SpectrumTrace,
} from "../model/types";

const Z0 = 50; // 参考阻抗 Ω
const WIDE_GRID = { fMin: 500, fMax: 3700, bins: 1100 };
const BAND_GRID = { fMin: 1419, fMax: 1421, bins: 900 };

/** dBm（峰值功率）→ 正弦峰值电压 */
export function dbmToVpeak(pDbm: number): number {
  const pW = 10 ** ((pDbm - 30) / 10);
  return Math.sqrt(2 * pW * Z0);
}

/** 正弦峰值电压 → dBm（50 Ω） */
export function vpeakToDbm(v: number): number {
  const pW = (v * v) / 2 / Z0;
  return 10 * Math.log10(pW / 1e-3);
}

export function dbToVoltageGain(dB: number): number {
  return 10 ** (dB / 20);
}

export function combineDbm(levels: Array<number | undefined | null>): number {
  const powers = levels
    .filter((l): l is number => typeof l === "number" && Number.isFinite(l))
    .map((l) => 10 ** (l / 10));
  if (!powers.length) return -Infinity;
  return 10 * Math.log10(powers.reduce((sum, p) => sum + p, 0));
}

/** 平滑砖堵滤波器响应：通带 0 dB，带外按 smoothstep 过渡到 -rejectionDb */
function brickwallGainDb(
  f: number,
  low: number,
  high: number,
  transitionMHz: number,
  rejectionDb: number,
): number {
  if (f >= low && f <= high) return 0;
  const distance = f < low ? low - f : f - high;
  const s = Math.min(1, distance / transitionMHz);
  const smooth = s * s * (3 - 2 * s);
  return -rejectionDb * smooth;
}

/** 前置滤波（非线性级之前）响应，dB（电压/功率分贝同值） */
export function prefilterGainDb(f: number, id: PrefilterId): number {
  if (id === "bypass") return 0;
  if (id === "band1420") return brickwallGainDb(f, 1419, 1421, 0.6, 60);
  // 双载波陷波：在 C1/C2 频率处各 -45 dB 的高斯凹口
  const r = 45;
  const w = 0.35;
  const notch =
    -r * Math.exp(-(((f - GROUND_CARRIERS[0].frequency) / w) ** 2)) -
    r * Math.exp(-(((f - GROUND_CARRIERS[1].frequency) / w) ** 2));
  return notch;
}

/** 后置滤波（非线性产物生成之后）响应 */
export function postfilterGainDb(f: number, id: PostfilterId): number {
  if (id === "band2") return brickwallGainDb(f, 1419, 1421, 0.25, 70);
  if (id === "narrow") return brickwallGainDb(f, 1420.2, 1420.48, 0.05, 60);
  return brickwallGainDb(f, 1419.9, 1420.18, 0.05, 60); // shifted
}

/**
 * 由输入参考 IIP2 / IIP3 与线性增益标定多项式系数：
 *   v_out = a1·x + a2·x² + a3·x³
 * IIP 为双音等幅时外推截点；二阶差频分量系数为 a2·V1·V2，
 * 三阶 2f1−f2 分量系数为 (3/4)·a3·V1²·V2。
 */
export function polynomialCoefficients(iip2Dbm: number, iip3Dbm: number, gainDb: number) {
  const a1 = dbToVoltageGain(gainDb);
  const vIip2 = dbmToVpeak(iip2Dbm);
  const vIip3 = dbmToVpeak(iip3Dbm);
  return {
    a1,
    a2: a1 / vIip2,
    a3: ((4 / 3) * a1) / (vIip3 * vIip3),
  };
}

type Tone = { f: number; levelDbm: number; vCore: number };

function makeTone(frequency: number, levelDbm: number, settings: NonlinearSettings): Tone {
  const coreLevel =
    levelDbm + prefilterGainDb(frequency, settings.prefilter) - settings.attenuationDb;
  return { f: frequency, levelDbm: coreLevel, vCore: dbmToVpeak(coreLevel) };
}

type ProductSpec = {
  key: string;
  label: string;
  frequency: number;
  family: ChainComponent["family"];
  order: 0 | 2 | 3;
  slope: number;
  /** 用给定系数计算该分量在非线性级输出端（后置滤波前）的峰值电压 */
  wideVoltage: (c: ReturnType<typeof polynomialCoefficients>, tones: Tone[]) => number;
};

/** 固定的分量清单（环境双载波 + 真实源 + 它们的二/三阶产物） */
function buildProductSpecs(settings: NonlinearSettings): ProductSpec[] {
  const [c1, c2] = GROUND_CARRIERS;
  const specs: ProductSpec[] = [
    {
      key: "source",
      label: SKY_SOURCE.label,
      frequency: SKY_SOURCE.frequency,
      family: "source",
      order: 0,
      slope: -1,
      wideVoltage: (c, tones) => c.a1 * tones[0].vCore,
    },
    {
      key: "carrier-1",
      label: GROUND_CARRIERS[0].label,
      frequency: c1.frequency,
      family: "carrier",
      order: 0,
      slope: -1,
      wideVoltage: (c, tones) => c.a1 * tones[1].vCore,
    },
    {
      key: "carrier-2",
      label: GROUND_CARRIERS[1].label,
      frequency: c2.frequency,
      family: "carrier",
      order: 0,
      slope: -1,
      wideVoltage: (c, tones) => c.a1 * tones[2].vCore,
    },
    {
      key: "im2diff",
      label: "二阶差频 C2−C1（事件峰）",
      frequency: c2.frequency - c1.frequency,
      family: "im2",
      order: 2,
      slope: -2,
      wideVoltage: (c, tones) => c.a2 * tones[1].vCore * tones[2].vCore,
    },
    {
      key: "im2sum",
      label: "二阶和频 C1+C2",
      frequency: c1.frequency + c2.frequency,
      family: "im2",
      order: 2,
      slope: -2,
      wideVoltage: (c, tones) => c.a2 * tones[1].vCore * tones[2].vCore,
    },
    {
      key: "im2-2f1",
      label: "二阶倍频 2·C1",
      frequency: 2 * c1.frequency,
      family: "im2",
      order: 2,
      slope: -2,
      wideVoltage: (c, tones) => 0.5 * c.a2 * tones[1].vCore ** 2,
    },
    {
      key: "im2-2f2",
      label: "二阶倍频 2·C2",
      frequency: 2 * c2.frequency,
      family: "im2",
      order: 2,
      slope: -2,
      wideVoltage: (c, tones) => 0.5 * c.a2 * tones[2].vCore ** 2,
    },
    {
      key: "im3-2f1-f2",
      label: "三阶 2C1−C2（|·|）",
      frequency: Math.abs(2 * c1.frequency - c2.frequency),
      family: "im3",
      order: 3,
      slope: -3,
      wideVoltage: (c, tones) => 0.75 * c.a3 * tones[1].vCore ** 2 * tones[2].vCore,
    },
    {
      key: "im3-2f2-f1",
      label: "三阶 2C2−C1（|·|）",
      frequency: Math.abs(2 * c2.frequency - c1.frequency),
      family: "im3",
      order: 3,
      slope: -3,
      wideVoltage: (c, tones) => 0.75 * c.a3 * tones[2].vCore ** 2 * tones[1].vCore,
    },
  ];

  if (settings.injectTest) {
    const ta = settings.testToneA;
    const tb = settings.testToneB;
    specs.push(
      {
        key: "test-a",
        label: "注入测试音 TA",
        frequency: ta.frequency,
        family: "test",
        order: 0,
        slope: -1,
        wideVoltage: (c, tones) => c.a1 * tones[3].vCore,
      },
      {
        key: "test-b",
        label: "注入测试音 TB",
        frequency: tb.frequency,
        family: "test",
        order: 0,
        slope: -1,
        wideVoltage: (c, tones) => c.a1 * tones[4].vCore,
      },
      {
        key: "test-im2diff",
        label: "测试音二阶差频 TA−TB",
        frequency: Math.abs(tb.frequency - ta.frequency),
        family: "test",
        order: 2,
        slope: -2,
        wideVoltage: (c, tones) => c.a2 * tones[3].vCore * tones[4].vCore,
      },
    );
  }
  return specs;
}

function hash01(n: number): number {
  const h = Math.sin(n * 127.31 + 311.17) * 43758.5453;
  return h - Math.floor(h);
}

function buildTrace(
  grid: { fMin: number; fMax: number; bins: number },
  components: ChainComponent[],
  levelKey: "truthAnalyzerDbm" | "truthWideDbm",
  widthFactor: number,
  salt: number,
): SpectrumTrace {
  const step = (grid.fMax - grid.fMin) / grid.bins;
  const width = step * widthFactor;
  const noisePower = 10 ** (NOISE_FLOOR_DBM / 10);
  const bins: number[] = [];
  for (let i = 0; i < grid.bins; i++) {
    const f = grid.fMin + (i + 0.5) * step;
    // 确定性噪声起伏（约 ±3 dB）
    const ripple = 10 ** (((hash01(i + salt * 97.13) - 0.5) * 6) / 10);
    let power = noisePower * ripple;
    for (const component of components) {
      const level = component[levelKey];
      if (!Number.isFinite(level)) continue;
      const d = (f - component.frequency) / width;
      if (Math.abs(d) > 4) continue;
      power += 10 ** (level / 10) * Math.exp(-d * d);
    }
    bins.push(10 * Math.log10(power));
  }
  return { fMin: grid.fMin, fMax: grid.fMax, bins };
}

/** 计算衰减轴上的鉴别曲线与无法判定区间（其余链路设置取当前值） */
export function computeZones(settings: NonlinearSettings, range: ResponseRange): AttenuationZones {
  const threshold = DETECTION_THRESHOLD_DBM;
  const postAtEvent = postfilterGainDb(EVENT_FREQUENCY, settings.postfilter);
  const preS = prefilterGainDb(SKY_SOURCE.frequency, settings.prefilter);
  const pre1 = prefilterGainDb(GROUND_CARRIERS[0].frequency, settings.prefilter);
  const pre2 = prefilterGainDb(GROUND_CARRIERS[1].frequency, settings.prefilter);
  const g = settings.gainDb;

  const sourceAt = (a: number) =>
    g + SKY_SOURCE.levelDbm + preS - a + postAtEvent;
  const im2At = (a: number, iip2: number) =>
    g +
    GROUND_CARRIERS[0].levelDbm +
    GROUND_CARRIERS[1].levelDbm -
    iip2 +
    pre1 +
    pre2 -
    2 * a +
    postAtEvent;

  const sourceAt0 = sourceAt(0);
  const strongAt0 = im2At(0, range.iip2Min); // IIP2 越小 → 互调越强
  const weakAt0 = im2At(0, range.iip2Max);

  const sourceLostAt = Math.max(0, sourceAt0 - threshold);
  const im2StrongGoneAt = Math.max(0, (strongAt0 - threshold) / 2);
  const im2WeakGoneAt = Math.max(0, (weakAt0 - threshold) / 2);

  const curve = Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * 24;
    return {
      a: Math.round(a * 10) / 10,
      sourceDbm: sourceAt(a),
      im2StrongDbm: im2At(a, range.iip2Min),
      im2WeakDbm: im2At(a, range.iip2Max),
    };
  });

  const indeterminate: [number, number] = [sourceLostAt, im2StrongGoneAt];
  return {
    sourceLostAtDb: sourceLostAt,
    im2SuppressedStrongAtDb: im2StrongGoneAt,
    im2SuppressedWeakAtDb: im2WeakGoneAt,
    indeterminate,
    decidableWindow: [0, sourceLostAt],
    curve,
    thresholdDbm: threshold,
    noiseFloorDbm: NOISE_FLOOR_DBM,
  };
}

/** 完整链路计算：分量电平（真值 + 响应范围带）、两张谱、衰减区间 */
export function computeChain(settings: NonlinearSettings, range: ResponseRange): ChainResult {
  const coreTones: Tone[] = [
    makeTone(SKY_SOURCE.frequency, SKY_SOURCE.levelDbm, settings),
    makeTone(GROUND_CARRIERS[0].frequency, GROUND_CARRIERS[0].levelDbm, settings),
    makeTone(GROUND_CARRIERS[1].frequency, GROUND_CARRIERS[1].levelDbm, settings),
  ];
  if (settings.injectTest) {
    coreTones.push(
      makeTone(settings.testToneA.frequency, settings.testToneA.levelDbm, settings),
      makeTone(settings.testToneB.frequency, settings.testToneB.levelDbm, settings),
    );
  }

  const specs = buildProductSpecs(settings);
  const truthCoeffs = polynomialCoefficients(
    TRUTH_RESPONSE.iip2True,
    TRUTH_RESPONSE.iip3True,
    settings.gainDb,
  );
  const strongIip2 = polynomialCoefficients(range.iip2Min, range.iip3Min, settings.gainDb);
  const weakIip2 = polynomialCoefficients(range.iip2Max, range.iip3Max, settings.gainDb);
  const strongIip3 = polynomialCoefficients(range.iip2Min, range.iip3Min, settings.gainDb);
  const weakIip3 = polynomialCoefficients(range.iip2Max, range.iip3Max, settings.gainDb);

  const components: ChainComponent[] = specs.map((spec) => {
    const wideTruth = vpeakToDbm(Math.max(1e-12, spec.wideVoltage(truthCoeffs, coreTones)));
    const postGain = postfilterGainDb(spec.frequency, settings.postfilter);
    const analyzerTruth = wideTruth + postGain;

    let rangeLow = analyzerTruth;
    let rangeHigh = analyzerTruth;
    if (spec.order === 2) {
      // 二阶分量只随 IIP2 范围变化
      const wideStrong = vpeakToDbm(Math.max(1e-12, spec.wideVoltage(strongIip2, coreTones)));
      const wideWeak = vpeakToDbm(Math.max(1e-12, spec.wideVoltage(weakIip2, coreTones)));
      rangeHigh = wideStrong + postGain; // IIP2 下限 → 产物最强
      rangeLow = wideWeak + postGain;
    } else if (spec.order === 3) {
      const wideStrong = vpeakToDbm(Math.max(1e-12, spec.wideVoltage(strongIip3, coreTones)));
      const wideWeak = vpeakToDbm(Math.max(1e-12, spec.wideVoltage(weakIip3, coreTones)));
      rangeHigh = wideStrong + postGain;
      rangeLow = wideWeak + postGain;
    }

    return {
      key: spec.key,
      label: spec.label,
      frequency: spec.frequency,
      family: spec.family,
      order: spec.order,
      truthAnalyzerDbm: analyzerTruth,
      truthWideDbm: wideTruth,
      rangeLowDbm: Math.min(rangeLow, rangeHigh),
      rangeHighDbm: Math.max(rangeLow, rangeHigh),
      inBand: spec.frequency >= 1419 && spec.frequency <= 1421,
      attenuationSlope: spec.slope,
    };
  });

  const byKey = (key: string) => components.find((c) => c.key === key);
  const source = settings.keepSource ? byKey("source") : undefined;
  const im2 = byKey("im2diff");
  const testIm2 = settings.injectTest ? byKey("test-im2diff") : undefined;
  const eventContributors = {
    source: source?.truthAnalyzerDbm,
    im2: im2?.truthAnalyzerDbm,
    testIm2: testIm2?.truthAnalyzerDbm,
  };
  const eventTruthDbm = combineDbm([
    eventContributors.source,
    eventContributors.im2,
    eventContributors.testIm2,
  ]);

  const wideTrace = buildTrace(WIDE_GRID, components, "truthWideDbm", 0.95, 1);
  const bandTrace = buildTrace(BAND_GRID, components, "truthAnalyzerDbm", 5, 7);
  const zones = computeZones(settings, range);

  return { components, wideTrace, bandTrace, zones, eventTruthDbm, eventContributors };
}

/** 规范基线链路（鉴别方案的第 1 步，也是所有 Δ 的参照） */
export const PLAN_BASELINE_SETTINGS: NonlinearSettings = {
  attenuationDb: 0,
  gainDb: 20,
  prefilter: "bypass",
  postfilter: "band2",
  keepSource: true,
  injectTest: false,
  testToneA: { id: "test-a", frequency: GROUND_CARRIERS[0].frequency, levelDbm: -38 },
  testToneB: { id: "test-b", frequency: GROUND_CARRIERS[1].frequency, levelDbm: -34 },
};

export { ATTENUATION_SWEEP_STEPS };

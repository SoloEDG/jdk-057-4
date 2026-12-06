import type {
  HypothesisId,
  NonlinearSettings,
  PostfilterId,
  PrefilterId,
  ResponseRange,
  TestTone,
} from "./types";

/** 接收带（与主应用默认调谐一致） */
export const RECEIVE_BAND = { center: 1420, span: 2, low: 1419, high: 1421 } as const;

/** 待鉴别的事件窄带峰频率：两条地面强载波的二阶差频恰好落在这里 */
export const EVENT_FREQUENCY = 1420.34;

/** 保留的真实弱天体源（对应主应用北弧目标区 1420.34 MHz 那条） */
export const SKY_SOURCE = {
  id: "sky-source",
  label: "真实弱天体源 S",
  frequency: EVENT_FREQUENCY,
  levelDbm: -132,
} as const;

/**
 * 两条很强的地面载波，都在 1419–1421 接收带之外（一条 UHF、一条 ~2.1 GHz），
 * 但前端宽带非线性把它们混出的二阶差频精确送到 1420.340 MHz。
 */
export const GROUND_CARRIERS = [
  {
    id: "carrier-1",
    label: "地面强载波 C1",
    frequency: 708.6,
    levelDbm: -34,
    band: "UHF 地面载波",
  },
  {
    id: "carrier-2",
    label: "地面强载波 C2",
    frequency: 2128.94,
    levelDbm: -30,
    band: "2.1 GHz 地面载波",
  },
] as const;

export const CARRIER_DIFFERENCE =
  GROUND_CARRIERS[1].frequency - GROUND_CARRIERS[0].frequency; // 1420.34

/** 合成仪器内置的“真实前端”截点（分析时不直接使用，只用于产生测量值） */
export const TRUTH_RESPONSE: ResponseRange & { iip2True: number; iip3True: number } = {
  iip2Min: 46,
  iip2Max: 64,
  iip3Min: 2,
  iip3Max: 14,
  iip2True: 54,
  iip3True: 8,
};

/** 操作者输入的前端二、三阶响应范围默认值 */
export const DEFAULT_RESPONSE_RANGE: ResponseRange = {
  iip2Min: 46,
  iip2Max: 64,
  iip3Min: 2,
  iip3Max: 14,
};

export const DEFAULT_TEST_TONE_A: TestTone = { id: "test-a", frequency: 708.6, levelDbm: -38 };
export const DEFAULT_TEST_TONE_B: TestTone = { id: "test-b", frequency: 2128.94, levelDbm: -34 };

export const DEFAULT_SETTINGS: NonlinearSettings = {
  attenuationDb: 0,
  gainDb: 20,
  prefilter: "bypass",
  postfilter: "band2",
  keepSource: true,
  injectTest: false,
  testToneA: { ...DEFAULT_TEST_TONE_A },
  testToneB: { ...DEFAULT_TEST_TONE_B },
};

/** 有限衰减扫描的离散设置（dB）——有限测试而非连续扫描 */
export const ATTENUATION_SWEEP_STEPS = [0, 2, 4, 6, 8, 12] as const;

/** 分析仪噪声底与候选检测限（dBm / 频格） */
export const NOISE_FLOOR_DBM = -120;
export const DETECTION_THRESHOLD_DBM = -114;
/** 单次峰测量的 1σ 抖动（dB） */
export const MEASURE_SIGMA_DB = 1.1;

export const PREFILTER_LABELS: Record<PrefilterId, string> = {
  bypass: "宽带直通（带外载波全通过）",
  band1420: "1420 MHz 预选带通（带外抑制 60 dB）",
  notch: "双载波陷波（708.60 / 2128.94，各 −45 dB）",
};

export const POSTFILTER_LABELS: Record<PostfilterId, string> = {
  band2: "接收带通 1419.00–1421.00 MHz",
  narrow: "后置窄带 1420.20–1420.48 MHz（仍覆盖事件峰）",
  shifted: "偏置窄带 1419.90–1420.18 MHz（避开事件峰）",
};

export const HYPOTHESIS_LABELS: Record<HypothesisId, string> = {
  "src-only": "H_S：事件峰只是真实弱天体源",
  "im2-only": "H_2：事件峰只是 C1/C2 二阶差频互调",
  "im3-only": "H_3：事件峰来自三阶互调产物",
  combo: "H_Σ：真实源 + 二阶差频互调叠加",
};

export const HYPOTHESIS_ORDER: HypothesisId[] = [
  "src-only",
  "im2-only",
  "im3-only",
  "combo",
];

export function clampRange(range: ResponseRange): ResponseRange {
  const iip2Min = Math.min(range.iip2Min, range.iip2Max);
  const iip2Max = Math.max(range.iip2Min, range.iip2Max);
  const iip3Min = Math.min(range.iip3Min, range.iip3Max);
  const iip3Max = Math.max(range.iip3Min, range.iip3Max);
  return { iip2Min, iip2Max, iip3Min, iip3Max };
}

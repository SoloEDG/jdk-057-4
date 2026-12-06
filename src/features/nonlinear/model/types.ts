// 非线性接收实验：领域模型类型

export type PrefilterId = "bypass" | "band1420" | "notch";
export type PostfilterId = "band2" | "narrow" | "shifted";

export type TestTone = {
  id: string;
  frequency: number; // MHz
  levelDbm: number; // 注入电平（前端参考面，dBm）
};

/** 一次实验的真实链路设置（每次试验都会原样写入日志） */
export type NonlinearSettings = {
  /** 前端输入衰减器，dB，作用于非线性级之前 */
  attenuationDb: number;
  /** 非线性前端线性增益，dB */
  gainDb: number;
  prefilter: PrefilterId;
  postfilter: PostfilterId;
  /** 实验谱中是否保留那条真实弱天体源 */
  keepSource: boolean;
  /** 是否注入已知测试双音 */
  injectTest: boolean;
  testToneA: TestTone;
  testToneB: TestTone;
};

/** 前端二、三阶响应范围（以输入参考 IIP2 / IIP3 区间表示，dBm） */
export type ResponseRange = {
  iip2Min: number;
  iip2Max: number;
  iip3Min: number;
  iip3Max: number;
};

export type ComponentFamily = "source" | "carrier" | "im2" | "im3" | "test";

/** 频谱中的一个理论分量（ tone budget ） */
export type ChainComponent = {
  key: string;
  label: string;
  frequency: number;
  family: ComponentFamily;
  order: 0 | 2 | 3; // 0 = 线性分量
  /** 内置真值器件在该设置下、经后置滤波后的分析仪读数（dBm，不含随机噪声） */
  truthAnalyzerDbm: number;
  /** 经非线性级与增益、但未经后置滤波的前端宽谱电平（dBm） */
  truthWideDbm: number;
  /** 用户填写响应范围传播出的预测区间（经后置滤波，dBm） */
  rangeLowDbm: number;
  rangeHighDbm: number;
  /** 是否落在当前接收带 1419–1421 MHz 内 */
  inBand: boolean;
  /** 该分量的缩放律（每 +1 dB 输入衰减，电平变化的 dB 数） */
  attenuationSlope: number;
};

export type SpectrumTrace = {
  fMin: number;
  fMax: number;
  bins: number[]; // 每个频格的电平 dBm（含噪声与峰展宽）
};

export type ZoneCurvePoint = {
  a: number;
  sourceDbm: number;
  im2StrongDbm: number; // 响应范围中最强二阶产物（IIP2 下限）
  im2WeakDbm: number; // 最弱二阶产物（IIP2 上限）
};

export type AttenuationZones = {
  /** 真实源电平降到检测限以下的衰减量 */
  sourceLostAtDb: number;
  /** 最强二阶差频降到检测限以下的衰减量（按响应范围最有利角） */
  im2SuppressedStrongAtDb: number;
  /** 最弱二阶差频降到检测限以下的衰减量 */
  im2SuppressedWeakAtDb: number;
  /** 无法判定区间 [起点, 终点]：真源已被淹没而互调仍可能可测 */
  indeterminate: [number, number];
  /** 衰减法仍可同时保住真源的窗口 [0, 起点] */
  decidableWindow: [number, number];
  curve: ZoneCurvePoint[];
  thresholdDbm: number;
  noiseFloorDbm: number;
};

export type ChainResult = {
  components: ChainComponent[];
  wideTrace: SpectrumTrace;
  bandTrace: SpectrumTrace;
  zones: AttenuationZones;
  /** 事件峰频率处的合成电平（源 + 二阶差频功率叠加，真值） */
  eventTruthDbm: number;
  eventContributors: { source?: number; im2?: number; testIm2?: number };
};

export type HypothesisId = "src-only" | "im2-only" | "im3-only" | "combo";

export type TrialKind =
  | "baseline"
  | "attenuation"
  | "postfilter"
  | "prefilter"
  | "injection"
  | "manual";

export type TrialVerdict =
  | "baseline"
  | "scale-im2"
  | "decisive-prefilter"
  | "calibration"
  | "non-discriminating"
  | "indeterminate"
  | "manual";

/** 单个峰在一次试验中的幅度变化记录（预测 vs 仿真实测） */
export type PeakChange = {
  peakKey: string;
  peakLabel: string;
  frequency: number;
  predictedDeltaDb: number | null;
  measuredDeltaDb: number | null;
  measuredLevelDbm: number | null;
  detected: boolean;
};

/** 一次真实执行的试验记录（完整序列化后写入日志与导出文件） */
export type TrialRecord = {
  id: string;
  seq: number;
  planStepId?: string;
  label: string;
  kind: TrialKind;
  settings: NonlinearSettings;
  responseRange: ResponseRange;
  /** 事件峰 1420.340 MHz 的实测电平（含确定性测量抖动，dBm） */
  measuredPeakDbm: number;
  detected: boolean;
  /** 相对基线试验的事件峰变化 */
  deltaVsBaselineDb: number | null;
  /** 各监测峰的幅度变化 */
  changes: PeakChange[];
  /** 本次试验后仍与测量相容、未被排除的解释 */
  surviving: HypothesisId[];
  verdict: TrialVerdict;
  message: string;
  /** 注入校准的专项读数 */
  calibration?: {
    toneAFrequency: number;
    toneBFrequency: number;
    productFrequency: number;
    predictedLowDbm: number;
    predictedHighDbm: number;
    measuredProductDbm: number;
    compatible: boolean;
  };
  ranAt: number;
};

export type PlanStep = {
  id: string;
  label: string;
  kind: TrialKind;
  /** 这一步的实际设置（相对当前默认链路的完整快照） */
  buildSettings: () => NonlinearSettings;
  /** 给操作者看的预期幅度变化 */
  expected: string;
  /** 该步是否落在/穿过无法判定区间 */
  indeterminate?: boolean;
};

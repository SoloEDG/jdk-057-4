import { ATTENUATION_SWEEP_STEPS, DEFAULT_TEST_TONE_A, DEFAULT_TEST_TONE_B } from "./scenario";
import type { PlanStep } from "./types";
import { PLAN_BASELINE_SETTINGS } from "../lib/engine";
import type { NonlinearSettings } from "./types";

const baseline = (): NonlinearSettings => ({
  ...PLAN_BASELINE_SETTINGS,
  testToneA: { ...PLAN_BASELINE_SETTINGS.testToneA },
  testToneB: { ...PLAN_BASELINE_SETTINGS.testToneB },
});

/**
 * 能用有限次测试区分「真实弱源」与「互调假峰」的实际设置序列。
 * 每一步都是可在控制台原样复现的真实设置。
 */
export const FINITE_PLAN: PlanStep[] = [
  {
    id: "baseline",
    label: "① 基线复现",
    kind: "baseline",
    buildSettings: baseline,
    expected:
      "A=0 dB、G=20 dB、前置宽带直通、后置 1419–1421 带通。事件峰 = 真实源(≈−112 dBm) + 二阶差频(随 IIP2 范围约 −90…−108 dBm) 叠加，记录基线 M0。",
  },
  ...ATTENUATION_SWEEP_STEPS.filter((a) => a > 0).map<PlanStep>((a) => ({
    id: `att-${a}`,
    label: `② 输入衰减 ${a} dB`,
    kind: "attenuation",
    buildSettings: () => ({ ...baseline(), attenuationDb: a }),
    expected:
      `各峰功率域变化：真实源/强载波 −${a} dB（1 阶）；二阶差频 −${2 * a} dB（2 阶）；三阶产物 −${3 * a} dB（3 阶）。` +
      (a >= 2
        ? ` 注意：A≥2 dB 后真实源已低于 −114 dBm 检测限，本步落在无法判定区间，只能验证互调缩放，不能再确认源。`
        : ""),
    indeterminate: a >= 2,
  })),
  {
    id: "post-narrow",
    label: "③ 后置窄带对照",
    kind: "postfilter",
    buildSettings: () => ({ ...baseline(), postfilter: "narrow" }),
    expected:
      "后置滤波换为 1420.20–1420.48 MHz 窄带，1420.340 仍在通带内：真实源与差频峰幅度变化均应 <1–2 dB。假峰毫无变化即证明它在后置滤波之前已经生成。",
  },
  {
    id: "pre-notch",
    label: "④ 前置双载波陷波",
    kind: "prefilter",
    buildSettings: () => ({ ...baseline(), prefilter: "notch" }),
    expected:
      "前置滤波对 C1/C2 各抑制 45 dB：强载波各降 45 dB；二阶差频幅度 ∝ H(C1)·H(C2)，功率峰应降约 90 dB；带内真实源不受影响（0 dB）。事件峰应回落到 ≈−112 dBm 的真源电平并仍可检出。",
  },
  {
    id: "inject-cal",
    label: "⑤ 已知双音注入校准",
    kind: "injection",
    buildSettings: () => ({
      ...baseline(),
      injectTest: true,
      testToneA: { ...DEFAULT_TEST_TONE_A },
      testToneB: { ...DEFAULT_TEST_TONE_B },
    }),
    expected:
      "注入已知音 TA=708.600 MHz/−38 dBm、TB=2128.940 MHz/−34 dBm，差频 = 1420.340 MHz。测得的二阶产物电平应落在所填 IIP2 范围（46–64 dBm）传播的预测带内，直接标定二阶段响应并复现假峰成因。",
  },
];

export const PLAN_STEP_IDS = FINITE_PLAN.map((step) => step.id);

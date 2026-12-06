export { NonlinearLab } from "./ui/NonlinearLab";
export { computeChain } from "./lib/engine";
export { hypothesisBands, runFinitePlan, buildTrial, summarizeTrials } from "./lib/discriminate";
export { downloadExperimentLog } from "./lib/download";
export { FINITE_PLAN } from "./model/plan";
export {
  DEFAULT_SETTINGS,
  DEFAULT_RESPONSE_RANGE,
  PREFILTER_LABELS,
  POSTFILTER_LABELS,
  HYPOTHESIS_LABELS,
  HYPOTHESIS_ORDER,
  EVENT_FREQUENCY,
  GROUND_CARRIERS,
  SKY_SOURCE,
  DETECTION_THRESHOLD_DBM,
  NOISE_FLOOR_DBM,
  ATTENUATION_SWEEP_STEPS,
} from "./model/scenario";
export type {
  NonlinearSettings,
  ResponseRange,
  TrialRecord,
  HypothesisId,
  ChainResult,
  AttenuationZones,
  PlanStep,
  PeakChange,
} from "./model/types";

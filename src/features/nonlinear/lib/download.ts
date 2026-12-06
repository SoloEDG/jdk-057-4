import type { TrialRecord } from "../model/types";

export function downloadExperimentLog(trials: TrialRecord[]) {
  const payload = {
    version: 1,
    experiment: "nonlinear-receiver",
    exportedAt: new Date().toISOString(),
    trialCount: trials.length,
    trials,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = "nonlinear-experiment-log.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

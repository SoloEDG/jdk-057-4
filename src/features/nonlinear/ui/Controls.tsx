import {
  DEFAULT_TEST_TONE_A,
  DEFAULT_TEST_TONE_B,
  PREFILTER_LABELS,
  POSTFILTER_LABELS,
  clampRange,
} from "../model/scenario";
import type { NonlinearSettings, ResponseRange, TestTone } from "../model/types";

type ControlsProps = {
  range: ResponseRange;
  onRange: (next: ResponseRange) => void;
  settings: NonlinearSettings;
  onSettings: (next: NonlinearSettings) => void;
  onRunPlan: () => void;
  onRecord: () => void;
  onClear: () => void;
  onExport: () => void;
  trialCount: number;
  planRunning?: boolean;
};

function NumberField({
  ariaLabel,
  testId,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  ariaLabel: string;
  testId: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="nl-number-field">
      <span>
        {ariaLabel}
        <em>{unit}</em>
      </span>
      <input
        aria-label={ariaLabel}
        data-testid={testId}
        type="number"
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(value) ? value : ""}
        onChange={(event) => {
          const parsed = Number.parseFloat(event.target.value);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
      />
    </label>
  );
}

function ChainDiagram({ settings }: { settings: NonlinearSettings }) {
  const nodes = [
    { name: "信号输入", detail: "S + C1 + C2" },
    { name: "前置滤波", detail: PREFILTER_LABELS[settings.prefilter].split("（")[0] },
    { name: "输入衰减", detail: `${settings.attenuationDb} dB` },
    { name: "非线性前端", detail: "a₂ / a₃" },
    { name: "增益", detail: `${settings.gainDb} dB` },
    { name: "后置滤波", detail: POSTFILTER_LABELS[settings.postfilter].split(" ")[0] },
    { name: "事件分析", detail: "1420.340 MHz" },
  ];
  return (
    <div className="nl-chain" aria-label="接收链路顺序">
      {nodes.map((node, index) => (
        <div className="nl-chain-cell" key={node.name}>
          <div className={`nl-chain-node ${node.name === "非线性前端" ? "nl-chain-core" : ""}`}>
            <strong>{node.name}</strong>
            <span>{node.detail}</span>
          </div>
          {index < nodes.length - 1 && <span className="nl-chain-arrow">→</span>}
        </div>
      ))}
    </div>
  );
}

export function Controls({
  range,
  onRange,
  settings,
  onSettings,
  onRunPlan,
  onRecord,
  onClear,
  onExport,
  trialCount,
}: ControlsProps) {
  const patch = (partial: Partial<NonlinearSettings>) => onSettings({ ...settings, ...partial });
  const patchTone = (which: "testToneA" | "testToneB", partial: Partial<TestTone>) =>
    patch({ [which]: { ...settings[which], ...partial } } as Partial<NonlinearSettings>);

  return (
    <div className="nl-controls" data-testid="nl-controls">
      <ChainDiagram settings={settings} />

      <fieldset className="nl-fieldset">
        <legend>前端二 / 三阶响应范围（输入参考截点）</legend>
        <div className="nl-number-grid">
          <NumberField
            ariaLabel="二阶响应 IIP2 下限"
            testId="nl-iip2-min"
            value={range.iip2Min}
            min={0}
            max={120}
            step={1}
            unit="dBm"
            onChange={(v) => onRange(clampRange({ ...range, iip2Min: v }))}
          />
          <NumberField
            ariaLabel="二阶响应 IIP2 上限"
            testId="nl-iip2-max"
            value={range.iip2Max}
            min={0}
            max={120}
            step={1}
            unit="dBm"
            onChange={(v) => onRange(clampRange({ ...range, iip2Max: v }))}
          />
          <NumberField
            ariaLabel="三阶响应 IIP3 下限"
            testId="nl-iip3-min"
            value={range.iip3Min}
            min={-40}
            max={60}
            step={1}
            unit="dBm"
            onChange={(v) => onRange(clampRange({ ...range, iip3Min: v }))}
          />
          <NumberField
            ariaLabel="三阶响应 IIP3 上限"
            testId="nl-iip3-max"
            value={range.iip3Max}
            min={-40}
            max={60}
            step={1}
            unit="dBm"
            onChange={(v) => onRange(clampRange({ ...range, iip3Max: v }))}
          />
        </div>
        <p className="nl-hint">
          范围用于把每个互调产物传播成预测电平带；测量由内置合成前端（IIP2≈54、IIP3≈8 dBm）产生。
        </p>
      </fieldset>

      <fieldset className="nl-fieldset">
        <legend>链路设置（每次记录都会原样写入日志）</legend>
        <label className="nl-slider-label">
          输入衰减（非线性级之前）
          <output data-testid="nl-attenuation-value">{settings.attenuationDb} dB</output>
          <input
            aria-label="输入衰减"
            data-testid="nl-attenuation"
            type="range"
            min={0}
            max={40}
            step={1}
            value={settings.attenuationDb}
            onChange={(event) => patch({ attenuationDb: +event.target.value })}
          />
        </label>
        <label className="nl-slider-label">
          前端增益
          <output data-testid="nl-gain-value">{settings.gainDb} dB</output>
          <input
            aria-label="前端增益"
            data-testid="nl-gain"
            type="range"
            min={10}
            max={30}
            step={1}
            value={settings.gainDb}
            onChange={(event) => patch({ gainDb: +event.target.value })}
          />
        </label>
        <label>
          前置滤波
          <select
            aria-label="前置滤波"
            data-testid="nl-prefilter"
            value={settings.prefilter}
            onChange={(event) => patch({ prefilter: event.target.value as NonlinearSettings["prefilter"] })}
          >
            {(Object.keys(PREFILTER_LABELS) as Array<keyof typeof PREFILTER_LABELS>).map((id) => (
              <option key={id} value={id}>
                {PREFILTER_LABELS[id]}
              </option>
            ))}
          </select>
        </label>
        <label>
          后置滤波
          <select
            aria-label="后置滤波"
            data-testid="nl-postfilter"
            value={settings.postfilter}
            onChange={(event) => patch({ postfilter: event.target.value as NonlinearSettings["postfilter"] })}
          >
            {(Object.keys(POSTFILTER_LABELS) as Array<keyof typeof POSTFILTER_LABELS>).map((id) => (
              <option key={id} value={id}>
                {POSTFILTER_LABELS[id]}
              </option>
            ))}
          </select>
        </label>
        <label className="check nl-check">
          <input
            aria-label="保留真实弱天体源"
            data-testid="nl-keep-source"
            type="checkbox"
            checked={settings.keepSource}
            onChange={(event) => patch({ keepSource: event.target.checked })}
          />
          保留真实弱天体源 S（1420.340 MHz，约 −112 dBm）
        </label>
      </fieldset>

      <fieldset className="nl-fieldset">
        <legend>已知测试音注入</legend>
        <label className="check nl-check">
          <input
            aria-label="注入已知测试音"
            data-testid="nl-inject"
            type="checkbox"
            checked={settings.injectTest}
            onChange={(event) => patch({ injectTest: event.target.checked })}
          />
          注入已知测试双音（穿过同一前置滤波与非线性级）
        </label>
        <div className={`nl-tone-grid ${settings.injectTest ? "" : "nl-dimmed"}`}>
          {(["testToneA", "testToneB"] as const).map((which, index) => {
            const tone = settings[which];
            const defaultTone = index === 0 ? DEFAULT_TEST_TONE_A : DEFAULT_TEST_TONE_B;
            return (
              <div className="nl-tone-row" key={which}>
                <strong>TA / TB</strong>
                <input
                  aria-label={`测试音${index === 0 ? "A" : "B"}频率`}
                  data-testid={`nl-tone-${index === 0 ? "a" : "b"}-freq`}
                  type="number"
                  min={100}
                  max={3000}
                  step={0.01}
                  value={tone.frequency}
                  onChange={(event) => {
                    const v = Number.parseFloat(event.target.value);
                    if (Number.isFinite(v)) patchTone(which, { frequency: v });
                  }}
                />
                <input
                  aria-label={`测试音${index === 0 ? "A" : "B"}电平`}
                  data-testid={`nl-tone-${index === 0 ? "a" : "b"}-level`}
                  type="number"
                  min={-70}
                  max={0}
                  step={1}
                  value={tone.levelDbm}
                  onChange={(event) => {
                    const v = Number.parseFloat(event.target.value);
                    if (Number.isFinite(v)) patchTone(which, { levelDbm: v });
                  }}
                />
                <span className="nl-tone-unit">MHz / dBm</span>
                <button
                  type="button"
                  className="nl-tone-reset"
                  onClick={() => patch({ [which]: { ...defaultTone } } as Partial<NonlinearSettings>)}
                  title="恢复为复刻地面双音"
                >
                  复刻
                </button>
              </div>
            );
          })}
        </div>
      </fieldset>

      <div className="nl-actions">
        <button
          type="button"
          className="primary full nl-run-plan"
          data-testid="nl-run-plan"
          onClick={onRunPlan}
        >
          运行有限鉴别方案（9 次试验）
        </button>
        <div className="nl-action-row">
          <button type="button" data-testid="nl-record" onClick={onRecord}>
            记录当前设置
          </button>
          <button type="button" data-testid="nl-export" onClick={onExport} disabled={trialCount === 0}>
            导出实验日志
          </button>
        </div>
        <button type="button" className="subtle full" data-testid="nl-clear" onClick={onClear} disabled={trialCount === 0}>
          清空试验记录（共享观测日志保留）
        </button>
        <p className="nl-hint nl-note">
          本地合成仿真，不消耗主观测 120 s 时段；每次执行的真实设置与未排除解释都会写入右侧「观测日志」并可随日志下载。
        </p>
      </div>
    </div>
  );
}

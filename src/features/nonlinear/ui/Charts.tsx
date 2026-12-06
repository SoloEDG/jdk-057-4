import { useEffect, useRef } from "react";
import type { AttenuationZones, SpectrumTrace } from "../model/types";
import { ATTENUATION_SWEEP_STEPS, DETECTION_THRESHOLD_DBM } from "../model/scenario";

const W = 980;
const COLORS = {
  grid: "#26374f",
  axis: "#9baac0",
  gold: "#e4c173",
  cyan: "#6fd3e7",
  red: "#f08a7a",
  purple: "#b4a6f0",
  green: "#8fd8a8",
  threshold: "#f3aa99",
  plotBg: "#0c1526",
};

type Marker = { f: number; label: string; color: string };

function useCanvasDraw(draw: (ctx: CanvasRenderingContext2D) => void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    draw(ctx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

type Frame = ReturnType<typeof plotFrame>;

function plotFrame(
  ctx: CanvasRenderingContext2D,
  height: number,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
) {
  const padL = 54;
  const padR = 18;
  const padT = 20;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = height - padT - padB;
  const xOf = (f: number) => padL + ((f - xMin) / (xMax - xMin)) * plotW;
  const yOf = (v: number) =>
    padT + ((yMax - Math.max(yMin, Math.min(yMax, v))) / (yMax - yMin)) * plotH;
  return { padL, padR, padT, padB, plotW, plotH, xOf, yOf };
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  height: number,
  frame: Frame,
  xTicks: number[],
  yTicks: number[],
) {
  const { padL, padR, padT, plotW, plotH, xOf, yOf } = frame;
  ctx.fillStyle = COLORS.plotBg;
  ctx.fillRect(padL, padT, plotW, plotH);
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  ctx.font = "10px 'IBM Plex Mono', Consolas, monospace";
  ctx.fillStyle = COLORS.axis;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const yt of yTicks) {
    const y = yOf(yt);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    ctx.fillText(String(yt), padL - 7, y);
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (const xt of xTicks) {
    const x = xOf(xt);
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + plotH);
    ctx.stroke();
    ctx.fillText(String(xt), x, padT + plotH + 7);
  }
  ctx.strokeStyle = "#3d5170";
  ctx.strokeRect(padL, padT, plotW, plotH);
  ctx.fillStyle = COLORS.axis;
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText("MHz", W - padR - 26, height - 2);
  ctx.save();
  ctx.translate(13, padT + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.fillText("电平 dBm", 0, 0);
  ctx.restore();
}

function drawTracePath(
  ctx: CanvasRenderingContext2D,
  trace: SpectrumTrace,
  frame: Frame,
  color: string,
  fill: boolean,
) {
  const { xOf, yOf, padT, plotH } = frame;
  const step = (trace.fMax - trace.fMin) / trace.bins.length;
  ctx.beginPath();
  trace.bins.forEach((value, i) => {
    const f = trace.fMin + (i + 0.5) * step;
    const x = xOf(f);
    const y = yOf(value);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.lineJoin = "round";
  ctx.stroke();
  if (fill) {
    ctx.lineTo(xOf(trace.fMax), padT + plotH);
    ctx.lineTo(xOf(trace.fMin), padT + plotH);
    ctx.closePath();
    const gradient = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    gradient.addColorStop(0, color + "33");
    gradient.addColorStop(1, color + "00");
    ctx.fillStyle = gradient;
    ctx.fill();
  }
}

function drawThreshold(ctx: CanvasRenderingContext2D, frame: Frame, value: number) {
  const { padL, plotW, yOf } = frame;
  const y = yOf(value);
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = COLORS.threshold;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(padL, y);
  ctx.lineTo(padL + plotW, y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = COLORS.threshold;
  ctx.font = "10px 'PingFang SC', sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(`检测限 ${value} dBm`, padL + 6, y - 3);
}

function drawMarkers(ctx: CanvasRenderingContext2D, frame: Frame, markers: Marker[]) {
  const { padT, plotH, padL, padR, xOf } = frame;
  markers.forEach((marker, index) => {
    const x = xOf(marker.f);
    if (x < padL - 2 || x > W - padR + 2) return;
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = marker.color + "88";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);
    const labelY = padT + 12 + (index % 2) * 13;
    ctx.font = "10px 'IBM Plex Mono', 'PingFang SC', monospace";
    const width = ctx.measureText(marker.label).width + 10;
    const labelX = Math.max(padL + 2, Math.min(W - padR - width - 2, x - width / 2));
    ctx.fillStyle = "#0c1526e6";
    ctx.fillRect(labelX, labelY - 10, width, 15);
    ctx.fillStyle = marker.color;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(marker.label, labelX + 5, labelY - 2);
  });
}

type SpectrumChartProps = {
  trace: SpectrumTrace;
  yMin: number;
  yMax: number;
  xTicks: number[];
  yTicks: number[];
  color: string;
  markers?: Marker[];
  thresholdDbm?: number;
  height?: number;
  ariaLabel: string;
};

export function SpectrumChart({
  trace,
  yMin,
  yMax,
  xTicks,
  yTicks,
  color,
  markers = [],
  thresholdDbm,
  height = 250,
  ariaLabel,
}: SpectrumChartProps) {
  const ref = useCanvasDraw((ctx) => {
    const frame = plotFrame(ctx, height, trace.fMin, trace.fMax, yMin, yMax);
    drawGrid(ctx, height, frame, xTicks, yTicks);
    drawTracePath(ctx, trace, frame, color, true);
    if (thresholdDbm !== undefined) drawThreshold(ctx, frame, thresholdDbm);
    drawMarkers(ctx, frame, markers);
  }, [trace, yMin, yMax, xTicks.join(","), yTicks.join(","), color, markers, thresholdDbm, height]);
  return (
    <canvas
      ref={ref}
      width={W}
      height={height}
      className="nl-canvas"
      role="img"
      aria-label={ariaLabel}
      data-testid="nl-spectrum-canvas"
    />
  );
}

type AttenuationChartProps = {
  zones: AttenuationZones;
  measuredPoints: Array<{ a: number; level: number; seq: number }>;
};

export function AttenuationZoneChart({ zones, measuredPoints }: AttenuationChartProps) {
  const height = 268;
  const xMin = 0;
  const xMax = 24;
  const yMin = -150;
  const yMax = -80;
  const ref = useCanvasDraw((ctx) => {
    const frame = plotFrame(ctx, height, xMin, xMax, yMin, yMax);
    const { padT, plotH, padL, plotW, xOf, yOf } = frame;
    drawGrid(ctx, height, frame, [0, 4, 8, 12, 16, 20, 24], [
      -80, -90, -100, -110, -120, -130, -140, -150,
    ]);

    // 衰减扫描离散步长
    ctx.strokeStyle = "#2c3f5c";
    ctx.setLineDash([2, 5]);
    for (const step of ATTENUATION_SWEEP_STEPS) {
      const x = xOf(step);
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 无法判定区间阴影
    const [zoneLo, zoneHi] = zones.indeterminate;
    if (zoneHi > zoneLo) {
      const x0 = xOf(zoneLo);
      const x1 = xOf(zoneHi);
      ctx.fillStyle = "rgba(228,193,115,0.16)";
      ctx.fillRect(x0, padT, x1 - x0, plotH);
      ctx.strokeStyle = COLORS.gold;
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x0, padT, x1 - x0, plotH);
      ctx.setLineDash([]);
      ctx.fillStyle = COLORS.gold;
      ctx.font = "11px 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(`无法判定区间 ${zoneLo.toFixed(0)}–${zoneHi.toFixed(0)} dB`, (x0 + x1) / 2, padT + 6);
    }

    // 二阶互调响应范围带
    const curve = zones.curve;
    ctx.beginPath();
    curve.forEach((p, i) => {
      const x = xOf(p.a);
      const y = yOf(p.im2StrongDbm);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    curve
      .slice()
      .reverse()
      .forEach((p) => ctx.lineTo(xOf(p.a), yOf(p.im2WeakDbm)));
    ctx.closePath();
    ctx.fillStyle = "rgba(228,193,115,0.16)";
    ctx.fill();

    const drawCurve = (
      key: "sourceDbm" | "im2StrongDbm" | "im2WeakDbm",
      color: string,
      dash: number[] = [],
      width = 1.6,
    ) => {
      ctx.beginPath();
      curve.forEach((p, i) => {
        const x = xOf(p.a);
        const y = yOf(p[key]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    drawCurve("im2WeakDbm", COLORS.gold, [5, 4]);
    drawCurve("im2StrongDbm", COLORS.gold);
    drawCurve("sourceDbm", COLORS.cyan, [], 2.2);
    drawThreshold(ctx, frame, DETECTION_THRESHOLD_DBM);

    // 交点
    const crossings = [
      { a: zones.sourceLostAtDb, color: COLORS.cyan, label: "真源淹没点" },
      { a: zones.im2SuppressedStrongAtDb, color: COLORS.gold, label: "强互调消失点" },
    ];
    for (const cross of crossings) {
      const x = xOf(cross.a);
      const y = yOf(DETECTION_THRESHOLD_DBM);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = cross.color;
      ctx.fill();
      ctx.fillStyle = cross.color;
      ctx.font = "10px 'PingFang SC', sans-serif";
      ctx.textAlign = cross.a > 12 ? "right" : "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(`${cross.label} A≈${cross.a.toFixed(1)}`, x + (cross.a > 12 ? -7 : 7), y - 6);
    }

    // 已执行衰减试验实测点
    for (const point of measuredPoints) {
      const x = xOf(point.a);
      const y = yOf(point.level);
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.gold;
      ctx.fill();
      ctx.strokeStyle = "#0c1526";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#f4e3b8";
      ctx.font = "bold 10px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(`#${point.seq}`, x, y - 8);
    }

    ctx.fillStyle = COLORS.axis;
    ctx.font = "11px 'PingFang SC', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText("输入衰减 A (dB)，其余链路保持方案基线", padL + plotW / 2, height - 1);
  }, [zones, measuredPoints]);
  return (
    <canvas
      ref={ref}
      width={W}
      height={height}
      className="nl-canvas"
      role="img"
      aria-label="衰减鉴别曲线与无法判定区间图"
      data-testid="nl-zone-chart"
    />
  );
}

export const NL_CHART_COLORS = COLORS;

import fs from "node:fs";
import path from "node:path";
import type { DetectCrashResponse, PredictionClass, SensorSample } from "@rescuenet/shared-types";

interface TreeData {
  children_left: number[];
  children_right: number[];
  feature: number[];
  threshold: number[];
  value: number[][];
}

interface RfModelArtifact {
  model_name: string;
  model_version: string;
  dataset_provenance: string;
  classes: PredictionClass[];
  feature_names: string[];
  scaler_mean: number[];
  scaler_scale: number[];
  trees: TreeData[];
}

const LIMITATIONS_NOTICE =
  "Probability estimate from experimental crash-detection model; not proof of a collision " +
  "and not a certified safety system. Trained/evaluated on synthetic & controlled datasets.";

let cachedModel: RfModelArtifact | null = null;
let cachedEvalSummary: Record<string, unknown> | null = null;

function resolveAsset(relPaths: string[]): string | null {
  for (const p of relPaths) {
    const abs = path.resolve(process.cwd(), p);
    if (fs.existsSync(abs)) return abs;
  }
  return null;
}

function loadModel(): RfModelArtifact | null {
  if (cachedModel) return cachedModel;
  const p = resolveAsset([
    "netlify/functions/rf_model.json",
    "rf_model.json",
    "../../netlify/functions/rf_model.json",
  ]);
  if (!p) return null;
  cachedModel = JSON.parse(fs.readFileSync(p, "utf-8")) as RfModelArtifact;
  return cachedModel;
}

function loadEvalSummary(): Record<string, unknown> | null {
  if (cachedEvalSummary) return cachedEvalSummary;
  const p = resolveAsset([
    "services/ai-engine/artifacts/evaluation_report.json",
    "../../services/ai-engine/artifacts/evaluation_report.json",
  ]);
  if (!p) return null;
  const parsed = JSON.parse(fs.readFileSync(p, "utf-8")) as { models?: Record<string, unknown> };
  cachedEvalSummary = parsed.models ?? null;
  return cachedEvalSummary;
}

function percentile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (q / 100) * (sorted.length - 1);
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function std(values: number[]): number {
  if (values.length === 0) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((acc, v) => acc + (v - m) ** 2, 0) / values.length);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function extractWindowFeatures(samples: SensorSample[], samplingHz = 20): Record<string, number> {
  const ax = samples.map((s) => clamp(Number(s.accel_x), -200, 200));
  const ay = samples.map((s) => clamp(Number(s.accel_y), -200, 200));
  const az = samples.map((s) => clamp(Number(s.accel_z), -200, 200));
  const gx = samples.map((s) => clamp(Number(s.gyro_x ?? 0), -50, 50));
  const gy = samples.map((s) => clamp(Number(s.gyro_y ?? 0), -50, 50));
  const gz = samples.map((s) => clamp(Number(s.gyro_z ?? 0), -50, 50));
  const speed = samples.map((s) => Number(s.speed_mps ?? 0));
  const tMs = samples.map((s) => Number(s.t_ms));

  const accelMag = ax.map((v, i) => Math.sqrt(v ** 2 + ay[i] ** 2 + az[i] ** 2));
  const azDyn = az.map((v) => v - 9.80665);
  const linMag = ax.map((v, i) => Math.sqrt(v ** 2 + ay[i] ** 2 + azDyn[i] ** 2));
  const gyroMag = gx.map((v, i) => Math.sqrt(v ** 2 + gy[i] ** 2 + gz[i] ** 2));

  const dtClean: number[] = [];
  for (let i = 1; i < tMs.length; i++) {
    const d = tMs[i] - tMs[i - 1];
    dtClean.push(d > 1 ? d : 1000 / Math.max(samplingHz, 1));
  }
  const dtMeanMs = dtClean.length > 0 ? mean(dtClean) : 50;

  let maxJerk = 0;
  for (let i = 1; i < linMag.length; i++) {
    const dtSec = (dtClean[i - 1] ?? 50) / 1000;
    const j = Math.abs(linMag[i] - linMag[i - 1]) / dtSec;
    if (j > maxJerk) maxJerk = j;
  }

  return {
    peak_linear_accel_mss: Math.max(...linMag),
    mean_accel_mag_mss: mean(accelMag),
    std_accel_mag_mss: std(accelMag),
    p95_linear_accel_mss: percentile(linMag, 95),
    max_jerk_mss_s: maxJerk,
    rms_linear_accel_mss: Math.sqrt(mean(linMag.map((v) => v ** 2))),
    max_gyro_rps: Math.max(...gyroMag),
    mean_gyro_rps: mean(gyroMag),
    std_gyro_rps: std(gyroMag),
    mean_speed_mps: mean(speed),
    min_speed_mps: Math.min(...speed),
    speed_drop_mps: speed.length >= 2 ? Math.max(speed[0] - speed[speed.length - 1], 0) : 0,
    high_impact_samples: linMag.filter((v) => v >= 20).length,
    moderate_impact_samples: linMag.filter((v) => v >= 8 && v < 20).length,
    accel_x_abs_max: Math.max(...ax.map(Math.abs)),
    accel_y_abs_max: Math.max(...ay.map(Math.abs)),
    accel_z_dyn_abs_max: Math.max(...azDyn.map(Math.abs)),
    dt_mean_ms: dtMeanMs,
  };
}

function predictTreeProba(tree: TreeData, scaledVec: number[]): number[] {
  let node = 0;
  while (tree.children_left[node] !== -1 && tree.children_right[node] !== -1) {
    const featIdx = tree.feature[node];
    if (scaledVec[featIdx] <= tree.threshold[node]) {
      node = tree.children_left[node];
    } else {
      node = tree.children_right[node];
    }
  }
  const counts = tree.value[node];
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  return counts.map((c) => c / total);
}

export function evaluateSensorWindow(samples: SensorSample[], samplingHz = 20): DetectCrashResponse {
  const feats = extractWindowFeatures(samples, samplingHz);
  const peakLin = feats.peak_linear_accel_mss;
  const maxGyro = feats.max_gyro_rps;
  const meanSpeed = feats.mean_speed_mps;

  if (peakLin < 1.2 && maxGyro < 0.25 && meanSpeed < 0.8) {
    return {
      predicted_class: "normal_movement",
      confidence_score: 0.99,
      class_probabilities: {
        normal_movement: 0.99,
        sudden_braking: 0.005,
        rough_road_impact: 0.004,
        possible_collision: 0.001,
      },
      peak_linear_accel_mss: Number(peakLin.toFixed(3)),
      max_gyro_rps: Number(maxGyro.toFixed(3)),
      impact_gate_passed: false,
      stationary_suppressed: true,
      requires_confirmation: false,
      model_name: "rescuenet_stationary_gate",
      model_version: "1.0.0",
      explanation_summary: `Device appears stationary (peak linear accel ${peakLin.toFixed(2)} m/s^2, max gyro ${maxGyro.toFixed(2)} rad/s). Crash triggers suppressed.`,
      limitations_notice: LIMITATIONS_NOTICE,
    };
  }

  const model = loadModel();
  let probs: Record<PredictionClass, number>;
  let modelName = "untrained_physics_fallback";
  let modelVersion = "0.1.0";

  if (model) {
    const scaled = model.feature_names.map((fname, idx) => {
      const raw = feats[fname] ?? 0;
      const scale = model.scaler_scale[idx] || 1;
      return (raw - model.scaler_mean[idx]) / scale;
    });
    const accum = new Array<number>(model.classes.length).fill(0);
    for (const tree of model.trees) {
      const p = predictTreeProba(tree, scaled);
      for (let i = 0; i < p.length; i++) accum[i] += p[i];
    }
    const nTrees = model.trees.length || 1;
    const rawProbs: Record<string, number> = {};
    model.classes.forEach((cls, idx) => {
      rawProbs[cls] = Number((accum[idx] / nTrees).toFixed(4));
    });
    probs = rawProbs as Record<PredictionClass, number>;
    modelName = model.model_name;
    modelVersion = model.model_version;
  } else {
    const collisionScore = 1 / (1 + Math.exp(-(0.18 * (peakLin - 24) + 0.4 * (maxGyro - 2))));
    const roughScore = Math.max(0.05, Math.min(0.7, (1 - collisionScore) * (peakLin / 30)));
    const brakeScore = Math.max(0.05, Math.min(0.5, (feats.speed_drop_mps / 15) * (1 - collisionScore)));
    const normalScore = Math.max(0.01, 1 - collisionScore - roughScore * 0.5 - brakeScore * 0.5);
    const total = normalScore + brakeScore + roughScore + collisionScore;
    probs = {
      normal_movement: Number((normalScore / total).toFixed(4)),
      sudden_braking: Number((brakeScore / total).toFixed(4)),
      rough_road_impact: Number((roughScore / total).toFixed(4)),
      possible_collision: Number((collisionScore / total).toFixed(4)),
    };
  }

  const predCls = (Object.keys(probs) as PredictionClass[]).reduce((a, b) =>
    probs[a] >= probs[b] ? a : b,
  );
  const conf = probs[predCls];
  const impactGatePassed = peakLin >= 24.0 && (probs.possible_collision ?? 0) >= 0.7;
  const requiresConfirmation = predCls === "possible_collision" && impactGatePassed;

  return {
    predicted_class: predCls,
    confidence_score: Number(conf.toFixed(4)),
    class_probabilities: probs,
    peak_linear_accel_mss: Number(peakLin.toFixed(3)),
    max_gyro_rps: Number(maxGyro.toFixed(3)),
    impact_gate_passed: impactGatePassed,
    stationary_suppressed: false,
    requires_confirmation: requiresConfirmation,
    model_name: modelName,
    model_version: modelVersion,
    explanation_summary:
      `Window classified as '${predCls}' (p=${conf.toFixed(2)}). ` +
      `Peak linear accel: ${peakLin.toFixed(2)} m/s^2 (gate >= 24.0 m/s^2: ${peakLin >= 24 ? "PASS" : "NO"}), ` +
      `max angular rate: ${maxGyro.toFixed(2)} rad/s, max jerk: ${feats.max_jerk_mss_s.toFixed(1)} m/s^3.`,
    limitations_notice: LIMITATIONS_NOTICE,
  };
}

export function getAiHealth() {
  const model = loadModel();
  const evalSummary = loadEvalSummary();
  return {
    artifact_loaded: Boolean(model),
    model_name: model?.model_name ?? "untrained_physics_fallback",
    model_version: model?.model_version ?? "0.1.0",
    dataset_provenance: model?.dataset_provenance ?? "No trained artifact loaded",
    evaluation_summary: evalSummary,
    limitations_notice: LIMITATIONS_NOTICE,
  };
}

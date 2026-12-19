// Score change sparks: a small burst at the word when a learning event is
// recorded, red for a penalty (hint, slow), green for a reward (clean).
import type { LearningEventKind } from "./learning/types";
import { getJpVocabSettings } from "./settings";
import { prefersReducedMotion } from "../utils/misc";

export const SPARK_CONFIG = {
  count: 12,
  durationMs: 1000,
  /** px/s, picked per spark between min and max */
  minSpeed: 60,
  maxSpeed: 140,
  /** px/s², pulls the sparks back down */
  gravity: 320,
  /** keyframes per spark, enough for a smooth arc */
  steps: 10,
};

export type SparkKeyframe = { x: number; y: number; opacity: number };

/** Positions along a thrown arc: up/out first, then down, fading out. */
export function sparkKeyframes(
  angle: number,
  speed: number,
  config: typeof SPARK_CONFIG = SPARK_CONFIG,
): SparkKeyframe[] {
  const seconds = config.durationMs / 1000;
  const vx = Math.cos(angle) * speed;
  const vy = Math.sin(angle) * speed;
  const frames: SparkKeyframe[] = [];
  for (let i = 0; i <= config.steps; i++) {
    const t = (i / config.steps) * seconds;
    frames.push({
      x: vx * t,
      y: vy * t + 0.5 * config.gravity * t * t,
      opacity: 1 - i / config.steps,
    });
  }
  return frames;
}

export function isPenalty(kind: LearningEventKind): boolean {
  return kind !== "clean";
}

/** Burst at the test word with this index, if sparks are on. */
export function burstAtWord(index: number, kind: LearningEventKind): void {
  if (!getJpVocabSettings().sparks || prefersReducedMotion()) return;
  const word = document.querySelector<HTMLElement>(
    `#words .word[data-wordindex="${index}"]`,
  );
  // no Web Animations API (eg. jsdom): no sparks
  if (word === null || typeof word.animate !== "function") return;
  const rect = word.getBoundingClientRect();
  const originX = rect.left + rect.width / 2;
  const originY = rect.top + rect.height / 2;
  const color = isPenalty(kind) ? "bg-jp-unfamiliar" : "bg-jp-familiar";

  for (let i = 0; i < SPARK_CONFIG.count; i++) {
    // mostly upwards: between up-left and up-right, plus some jitter
    const angle =
      -Math.PI +
      (Math.PI * (i + 0.5)) / SPARK_CONFIG.count +
      (Math.random() - 0.5) * 0.4;
    const speed =
      SPARK_CONFIG.minSpeed +
      Math.random() * (SPARK_CONFIG.maxSpeed - SPARK_CONFIG.minSpeed);
    const spark = document.createElement("div");
    spark.className = `pointer-events-none fixed z-50 size-1.5 rounded-full ${color}`;
    spark.style.left = `${originX}px`;
    spark.style.top = `${originY}px`;
    document.body.appendChild(spark);
    const animation = spark.animate(
      sparkKeyframes(angle, speed).map((f) => ({
        transform: `translate(${f.x}px, ${f.y}px)`,
        opacity: f.opacity,
      })),
      { duration: SPARK_CONFIG.durationMs, easing: "linear" },
    );
    animation.onfinish = () => spark.remove();
    animation.oncancel = () => spark.remove();
  }
}

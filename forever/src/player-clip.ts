import { animationWindow, type Cue } from "./cues.ts";
import type { Motion } from "./driver.ts";
import type { Unit } from "./log.ts";
import type { PreviousPose } from "./skin.ts";

export type MotionAt = (unit: Unit, time: number) => Motion | undefined;
type Sequence = { id: number; duration: number; variation: number; speed: number; blendMs: number };
type Window = ReturnType<typeof animationWindow>;
type PlayerPose = Omit<PreviousPose, "age">;
const gaits = { stand:[0], backpedal:[13,4], walk:[4], run:[5], sprint:[143,5] };

// Match the animation to the reconstructed inputs. An uncalibrated clip
// uses its native clock, otherwise distance determines the stride.
function clip(sequences: readonly Sequence[], scale: number, motion: Motion, elapsed: number,
              action: Window): PlayerPose {
  if (motion.phase.gait === "stand")
    return action ? {id:action.id, elapsed:action.elapsed} : {id:0, elapsed};
  for (const id of gaits[motion.phase.gait]) {
    const sequence = sequences.find(s => s.id === id && !s.variation && s.duration > 0);
    if (!sequence) continue;
    const clock = sequence.speed > 0 ? motion.yards*1000/(sequence.speed*scale) : motion.elapsed;
    return {id, elapsed:clock, upper:action};
  }
  return {id:0, elapsed, upper:action};
}

// Reconstruct the outgoing pose at each interruption, including its partially
// completed transition. No pose depends on which frames the renderer visited.
// Stop at life, coverage or form boundaries. Bound work for malformed event
// streams where many actions could repeatedly interrupt one another.
export function playerClip(unit: Unit, sequences: readonly Sequence[], scale: number, cues: Cue[],
                           motionAt: MotionAt, origin: number, motion: Motion, window: Window,
                           time: number, depth = 0): PlayerPose {
  const action = window && time < window.end ? window : undefined;
  const current = clip(sequences, scale, motion, time-origin, action);
  const change = window ? action ? window.start : window.end : -Infinity;
  const boundary = Math.max(motion.phase.start, change);
  const age = time - boundary;
  if (depth >= 12 || boundary <= origin || age < 0) return current;
  const blend = (id: number) => sequences.find(s => s.id === id && !s.variation)?.blendMs ?? 0;
  if (age >= Math.max(150, blend(current.id), action ? blend(action.id) : 0)) return current;

  const before = boundary - .001;
  const previous = motionAt(unit, before);
  if (!previous) return current;
  const prior = playerClip(unit, sequences, scale, cues, motionAt, origin, previous,
    animationWindow(cues, before, sequences), before, depth+1);
  // An arm-only change must never freeze a running player's legs.
  if (motion.phase.start < boundary && motion.phase.gait !== "stand" && current.id === prior.id)
    prior.elapsed = current.elapsed;
  current.previous = {...prior, age};
  return current;
}

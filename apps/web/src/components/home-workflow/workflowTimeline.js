const durations = [
  ["printing", 15.8], ["completed", .65], ["lifting", .8], ["transferring", 1.5],
  ["arriving", .62], ["showcase", 4.6], ["resetting", 1.4],
];
export const cycleDuration = durations.reduce((sum, [, length]) => sum + length, 0);
export const ease = amount => amount * amount * (3 - 2 * amount);
export const liftHeight = .38;

export function workflowState(time) {
  let elapsed = Math.max(0, time) % cycleDuration;
  for (const [phase, duration] of durations) {
    if (elapsed < duration) {
      const progress = elapsed / duration;
      return { phase, progress, printed: phase === "printing" ? progress : 1 };
    }
    elapsed -= duration;
  }
  return { phase: "printing", progress: 0, printed: 0 };
}

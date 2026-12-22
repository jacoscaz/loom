
interface PressureLevel {
  /** Share of the model's maximum context size beyond which the level applies. */
  threshold: number;
  message: string;
}

/** Highest level first. */
const PRESSURE_LEVELS: PressureLevel[] = [
  {
    threshold: 0.75,
    message: 'Compaction required: this session has grown beyond 75% of the maximum context size. Compact it now using the session_compact tool, before doing anything else.',
  },
  {
    threshold: 0.5,
    message: 'Compaction suggested: this session has grown beyond 50% of the maximum context size. Compact it using the session_compact tool at the next convenient time, such as when changing topic or completing a task.',
  },
];

const getThreshold = (prompt_size: number, max_context_size: number): number => {
  return PRESSURE_LEVELS.find(level => prompt_size > level.threshold * max_context_size)?.threshold ?? 0;
};

/**
 * Returns the message for the highest threshold crossed by a session whose
 * prompt went from `previous_size` to `current_size` tokens, if any. Sessions
 * that stay beyond a threshold are not reminded of it, while those that shrink
 * and grow back are.
 */
export const getPressureMessage = (previous_size: number, current_size: number, max_context_size: number): string | undefined => {
  const current = getThreshold(current_size, max_context_size);
  if (current <= getThreshold(previous_size, max_context_size)) {
    return undefined;
  }
  return PRESSURE_LEVELS.find(level => level.threshold === current)?.message;
};

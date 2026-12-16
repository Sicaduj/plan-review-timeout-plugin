/** Timeout bounds, definitions, and parsing shared by Host and Client. */
import type { TimeoutGroup, TimeoutKind, TimeoutUnit } from './types.ts'

/** Longest delay a platform timer schedules exactly (2^31 - 1 ms). */
export const MAX_TIMEOUT_MS = 2_147_483_647

/** One timeout setting's fixed definition. */
export interface TimeoutDefinition {
  kind: TimeoutKind
  group: TimeoutGroup
  unit: TimeoutUnit
  defaultValue: number
  minValue: number
  maxValue: number
  allowUnlimited?: boolean
}

/** Complete ordered catalog of settings the plugin exposes. */
export const TIMEOUT_DEFINITIONS: readonly TimeoutDefinition[] = [
  {
    kind: 'plan-review', group: 'planReview', unit: 'ms',
    defaultValue: 120_000, minValue: 10_000, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'shell-timeout', group: 'shell', unit: 'ms',
    defaultValue: 120_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'shell-max-timeout', group: 'shell', unit: 'ms',
    defaultValue: 600_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'shell-grace', group: 'shell', unit: 'ms',
    defaultValue: 3_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'ptc-timeout', group: 'ptc', unit: 'ms',
    defaultValue: 120_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'ptc-max-timeout', group: 'ptc', unit: 'ms',
    defaultValue: 600_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'ptc-stop-grace', group: 'ptc', unit: 'ms',
    defaultValue: 3_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'ptc-termination-grace', group: 'ptc', unit: 'ms',
    defaultValue: 3_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'ask-user-timeout', group: 'tools', unit: 'seconds',
    defaultValue: 120, minValue: 1, maxValue: 2_147_483, allowUnlimited: true,
  },
  {
    kind: 'fs-search-timeout', group: 'tools', unit: 'ms',
    defaultValue: 30_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'fs-search-grace', group: 'tools', unit: 'ms',
    defaultValue: 3_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'jobs-wait-timeout', group: 'tools', unit: 'ms',
    defaultValue: 30_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'jobs-max-wait-timeout', group: 'tools', unit: 'ms',
    defaultValue: 600_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'mcp-tool-call-timeout', group: 'mcp', unit: 'ms',
    defaultValue: 60_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'mcp-startup-timeout', group: 'mcp', unit: 'ms',
    defaultValue: 30_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'mcp-close-timeout', group: 'mcp', unit: 'ms',
    defaultValue: 5_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'workspace-files-timeout', group: 'services', unit: 'ms',
    defaultValue: 30_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'plugin-manager-inspect-timeout', group: 'services', unit: 'ms',
    defaultValue: 20_000, minValue: 1_000, maxValue: MAX_TIMEOUT_MS,
  },
  {
    kind: 'plugin-market-fetch-timeout', group: 'services', unit: 'ms',
    defaultValue: 15_000, minValue: 1, maxValue: MAX_TIMEOUT_MS,
  },
]

const DEFINITIONS_BY_KIND = new Map<TimeoutKind, TimeoutDefinition>(TIMEOUT_DEFINITIONS.map(definition => [definition.kind, definition]))

/** Look up one timeout definition by its kind. */
export function timeoutDefinition(kind: TimeoutKind): TimeoutDefinition {
  const definition = DEFINITIONS_BY_KIND.get(kind)
  if (definition === undefined) throw new Error(`Unknown timeout setting kind: ${kind}`)
  return definition
}

/** Whether a numeric value is a whole number accepted by one timeout definition. */
export function isTimeoutValue(kind: TimeoutKind, value: unknown): value is number {
  const definition = timeoutDefinition(kind)
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return false
  if (definition.allowUnlimited === true && value === -1) return true
  return value >= definition.minValue && value <= definition.maxValue
}

/** Whether a value schedules a platform timer as written. */
export function isTimerDelay(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isSafeInteger(value)
    && value >= 1
    && value <= MAX_TIMEOUT_MS
}

/**
 * Parse a decimal whole-number draft without accepting exponent notation,
 * signs (except the allowed -1 unlimited value), whitespace, leading zeroes,
 * or rounded values.
 */
export function parseTimeoutDraft(kind: TimeoutKind, text: string): number | undefined {
  if (timeoutDefinition(kind).allowUnlimited === true && text === '-1') return -1
  if (!/^[1-9]\d*$/.test(text)) return undefined
  const value = Number(text)
  return isTimeoutValue(kind, value) ? value : undefined
}

/** Plan-review default in milliseconds. */
export const DEFAULT_PLAN_REVIEW_TIMEOUT_MS = timeoutDefinition('plan-review').defaultValue
/** Plan-review minimum in milliseconds. */
export const MIN_PLAN_REVIEW_TIMEOUT_MS = timeoutDefinition('plan-review').minValue
/** Plan-review maximum in milliseconds. */
export const MAX_PLAN_REVIEW_TIMEOUT_MS = timeoutDefinition('plan-review').maxValue

/** Backwards-compatible plan-review range check. */
export function isPlanReviewTimeout(value: unknown): value is number {
  return isTimeoutValue('plan-review', value)
}

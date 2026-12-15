/** Timeout bounds, definitions, and parsing shared by Host and Client. */
import type { TimeoutGroup, TimeoutKind, TimeoutUnit } from './types.ts';
/** Longest delay a platform timer schedules exactly (2^31 - 1 ms). */
export declare const MAX_TIMEOUT_MS = 2147483647;
/** One timeout setting's fixed definition. */
export interface TimeoutDefinition {
    kind: TimeoutKind;
    group: TimeoutGroup;
    unit: TimeoutUnit;
    defaultValue: number;
    minValue: number;
    maxValue: number;
    allowUnlimited?: boolean;
}
/** Complete ordered catalog of settings the plugin exposes. */
export declare const TIMEOUT_DEFINITIONS: readonly TimeoutDefinition[];
/** Look up one timeout definition by its kind. */
export declare function timeoutDefinition(kind: TimeoutKind): TimeoutDefinition;
/** Whether a numeric value is a whole number accepted by one timeout definition. */
export declare function isTimeoutValue(kind: TimeoutKind, value: unknown): value is number;
/** Whether a value schedules a platform timer as written. */
export declare function isTimerDelay(value: unknown): value is number;
/**
 * Parse a decimal whole-number draft without accepting exponent notation,
 * signs (except the allowed -1 unlimited value), whitespace, leading zeroes,
 * or rounded values.
 */
export declare function parseTimeoutDraft(kind: TimeoutKind, text: string): number | undefined;
/** Plan-review default in milliseconds. */
export declare const DEFAULT_PLAN_REVIEW_TIMEOUT_MS: number;
/** Plan-review minimum in milliseconds. */
export declare const MIN_PLAN_REVIEW_TIMEOUT_MS: number;
/** Plan-review maximum in milliseconds. */
export declare const MAX_PLAN_REVIEW_TIMEOUT_MS: number;
/** Backwards-compatible plan-review range check. */
export declare function isPlanReviewTimeout(value: unknown): value is number;
//# sourceMappingURL=timeout.d.ts.map
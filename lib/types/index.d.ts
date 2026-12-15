/**
 * Configurable lifetime for the `exit_plan_mode` plan review plus a catalog
 * of DeepSeek Harness timeout settings. The plan-review wrapper arms a
 * cooperative deadline for the plan-review tool call; the other settings are
 * read and written on their owning Loader rows (including preset-scoped tool
 * rows and per-server MCP rows) through the profile configuration editor.
 *
 * @module @deepseek-ai/dsh-experimental-plan-review-timeout
 */
import type { Context } from '@deepseek-ai/cordis';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import z from '@deepseek-ai/schemastery';
import type { SetTimeoutSettingRequest, TimeoutSettingSnapshot, TimeoutSettingsSnapshot } from './types.ts';
export type * from './types.ts';
export { DEFAULT_PLAN_REVIEW_TIMEOUT_MS, MAX_PLAN_REVIEW_TIMEOUT_MS, MIN_PLAN_REVIEW_TIMEOUT_MS, } from './timeout.ts';
/**
 * Deadline classification code owned by this plugin. Scoping {@link timeoutOf}
 * to it keeps a nested outer deadline from being misread as this plugin's own
 * expiry.
 */
export declare const PLAN_REVIEW_TIMEOUT = "PLAN_REVIEW_TIMEOUT";
/** Cordis plugin name used by loader diagnostics. */
export declare const name = "plan-review-timeout";
/** The Cordis services this plugin reads. */
export declare const inject: string[];
/** Validated Loader configuration of this plugin. */
export interface Config {
    /** Plan-review wait in milliseconds before an unanswered review is dismissed. */
    timeoutMs: number;
}
export declare const Config: z<Config>;
/** Register the settings service and the plan-review deadline wrapper. */
export declare function apply(ctx: Context, config: Config): void;
declare module '@deepseek-ai/cordis' {
    interface Context {
        /** Configurable DeepSeek Harness timeouts, shared by the settings UI and the plan-review wrapper. */
        planReviewTimeout: PlanReviewTimeoutController;
    }
}
/**
 * Serve the timeout catalog and bound the plan-review wait. Every timeout is
 * read and written on its owning configuration row; the plan-review timeout
 * also enforces its own deadline around `exit_plan_mode`.
 */
export declare class PlanReviewTimeoutController extends TypertRemoteService {
    private readonly config;
    constructor(ctx: Context, config: Config);
    /**
     * Read every exposed timeout setting with its metadata, bounds, and the
     * current effective value for this profile.
     * @param signal - browser or tool cancellation before the read.
     * @returns all settings in catalog order.
     */
    get(signal: AbortSignal): TimeoutSettingsSnapshot;
    /**
     * Persist one timeout value on its owning row(s) through ordinary Loader
     * reconciliation. A fresh read confirms the effective value; when only that
     * confirmation read fails the accepted request is returned marked
     * unconfirmed.
     * @param request - setting instance id and whole-number replacement value.
     * @param signal - cancellation checked before the non-cancellable configuration write starts.
     * @returns a confirmed fresh effective read, or the accepted value marked unconfirmed.
     */
    set(request: SetTimeoutSettingRequest, signal: AbortSignal): Promise<TimeoutSettingSnapshot>;
    private metadataOf;
    private entries;
    private activeEntriesFrom;
    private activeEntryFrom;
    private activeEntry;
    private activeEntries;
    private configurationRow;
    private readRowFieldValue;
    private readRowNumber;
    private readRowString;
    private presetConfig;
    private presetHasPlugin;
    private readPresetPluginNumber;
    private pluginLocations;
    private readPluginLocations;
    private editRowEntries;
    private writePluginLocations;
    private buildCatalog;
    /**
     * Arm the configured review deadline around the plan-review call. The
     * wrapper swaps a deadline-derived signal onto the execution so the
     * blocking review reaches quiescence when the wait expires, then restores
     * the caller's own signal so post-execute listeners never see the deadline
     * signal. Expiry settles the call exactly like a dismissed review: the
     * unapproved outcome, the dismissal turn marker, and the plan mode state
     * that remains active.
     *
     * @param exec - around-dispatch view of the executing call.
     * @param next - the rest of the dispatch chain, including the tool body.
     * @returns the delegated result unchanged, or the dismissal outcome when
     *   this plugin's deadline expired first.
     */
    private boundReview;
    /**
     * The duration enforced for new reviews: the live row when readable, else
     * the loaded configuration. A resolved duration only needs to schedule a
     * platform timer; the tighter settings-card bounds govern user input, while
     * configuration itself is validated where it is written or loaded.
     */
    private enforcedTimeoutMs;
    /** The entry's effective value first, then the explicit and inherited layers, else the loaded configuration. */
    private resolveTimeoutMs;
    private tryConfiguration;
    private configuration;
}
//# sourceMappingURL=index.d.ts.map
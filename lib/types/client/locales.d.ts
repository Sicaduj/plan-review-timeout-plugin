/** Locale-owned copy for the timeout settings card and page. */
import type { TimeoutKind } from '../types.ts';
/** Dictionary namespace for this plugin. */
export declare const NS = "planReviewTimeout";
/** English copy and key source. */
export declare const en: {
    title: string;
    nav: string;
    description: string;
    groupPlanReview: string;
    groupShell: string;
    groupPtc: string;
    groupTools: string;
    groupMcp: string;
    groupServices: string;
    range: string;
    rangeUnlimited: string;
    unitMs: string;
    unitSeconds: string;
    invalid: string;
    invalidUnlimited: string;
    loading: string;
    loadFailed: string;
    retry: string;
    refresh: string;
    save: string;
    saving: string;
    saved: string;
    saveFailed: string;
    saveUnconfirmed: string;
    saveUnknown: string;
    reset: string;
    resetStaged: string;
    unavailable: string;
    kindPlanReviewLabel: string;
    kindPlanReviewDescription: string;
    kindShellTimeoutLabel: string;
    kindShellTimeoutDescription: string;
    kindShellMaxTimeoutLabel: string;
    kindShellMaxTimeoutDescription: string;
    kindShellGraceLabel: string;
    kindShellGraceDescription: string;
    kindPtcTimeoutLabel: string;
    kindPtcTimeoutDescription: string;
    kindPtcMaxTimeoutLabel: string;
    kindPtcMaxTimeoutDescription: string;
    kindPtcStopGraceLabel: string;
    kindPtcStopGraceDescription: string;
    kindPtcTerminationGraceLabel: string;
    kindPtcTerminationGraceDescription: string;
    kindAskUserTimeoutLabel: string;
    kindAskUserTimeoutDescription: string;
    kindFsSearchTimeoutLabel: string;
    kindFsSearchTimeoutDescription: string;
    kindFsSearchGraceLabel: string;
    kindFsSearchGraceDescription: string;
    kindJobsWaitTimeoutLabel: string;
    kindJobsWaitTimeoutDescription: string;
    kindJobsMaxWaitTimeoutLabel: string;
    kindJobsMaxWaitTimeoutDescription: string;
    kindMcpToolCallTimeoutLabel: string;
    kindMcpToolCallTimeoutDescription: string;
    kindMcpStartupTimeoutLabel: string;
    kindMcpStartupTimeoutDescription: string;
    kindMcpCloseTimeoutLabel: string;
    kindMcpCloseTimeoutDescription: string;
    kindWorkspaceFilesTimeoutLabel: string;
    kindWorkspaceFilesTimeoutDescription: string;
    kindPluginManagerInspectTimeoutLabel: string;
    kindPluginManagerInspectTimeoutDescription: string;
    kindPluginMarketFetchTimeoutLabel: string;
    kindPluginMarketFetchTimeoutDescription: string;
};
/** Locale dictionary key union. */
export type PlanReviewTimeoutLocaleKey = keyof typeof en;
/** Mapping from a timeout kind to its label and description locale keys. */
export declare const kindCopy: Record<TimeoutKind, {
    label: PlanReviewTimeoutLocaleKey;
    description: PlanReviewTimeoutLocaleKey;
}>;
/** Mapping from group ids to their localized headings. */
export declare const groupCopy: Record<string, PlanReviewTimeoutLocaleKey>;
/** Simplified Chinese copy. */
export declare const zh: Record<PlanReviewTimeoutLocaleKey, string>;
//# sourceMappingURL=locales.d.ts.map
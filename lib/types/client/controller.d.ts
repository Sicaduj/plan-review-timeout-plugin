/** Staged browser state over the shared Host timeout catalog operations. */
import { type SnapshotStore } from '@deepseek-ai/dsh-client-store';
import type { TypertClientRemote } from '@deepseek-ai/dsh-typert-protocol';
import type { TimeoutGroup, TimeoutKind, TimeoutUnit } from '../types.ts';
/** Generated Client methods for this plugin's own Remote namespace. */
export type PlanReviewTimeoutRemote = TypertClientRemote['planReviewTimeout'];
/** One write that needs a fresh read before another write may be attempted. */
export interface TimeoutConfirmationIssue {
    kind: 'unconfirmed' | 'unknown';
    value: number;
}
/** Staged editor state for one timeout setting. */
export interface TimeoutSettingState {
    id: string;
    kind: TimeoutKind;
    group: TimeoutGroup;
    detail?: string;
    unit: TimeoutUnit;
    defaultValue: number;
    minValue: number;
    maxValue: number;
    allowUnlimited: boolean;
    available: boolean;
    unavailableReason?: string;
    value: number;
    draft: string;
    saving: boolean;
    saved: boolean;
    resetStaged: boolean;
    saveError: string | undefined;
    confirmationIssue: TimeoutConfirmationIssue | undefined;
}
/** Complete catalog snapshot published to the slot renderer. */
export interface TimeoutSettingsState {
    load: {
        kind: 'loading';
    } | {
        kind: 'ready';
    } | {
        kind: 'error';
        message: string;
    };
    order: string[];
    settings: Record<string, TimeoutSettingState>;
}
/** Actions and observable state bound by the slot renderer. */
export interface PlanReviewTimeoutFace {
    readonly hooks: {
        readonly planReviewTimeout: SnapshotStore<TimeoutSettingsState>;
    };
    edit(id: string, text: string): void;
    reset(id: string): void;
    save(id: string): Promise<void>;
    retry(id?: string): Promise<void>;
}
/** Own pending calls and staged state for one Client plugin lifetime. */
export declare class PlanReviewTimeoutController {
    private readonly remote;
    private readonly store;
    private readonly lifetime;
    private readonly pending;
    private readGeneration;
    private disposed;
    constructor(remote: PlanReviewTimeoutRemote);
    /** Bind state and actions without exposing the Remote service to the component. */
    inject(): PlanReviewTimeoutFace;
    /** Start the initial authoritative read; the card shows loading until it settles. */
    load(): Promise<void>;
    /** Re-read one setting after an unconfirmed or unknown write without discarding other drafts. */
    private refresh;
    /** Cancel pending Remote calls and wait for their settlement before unmounting the namespace. */
    dispose(): Promise<void>;
    private edit;
    private reset;
    private save;
    private track;
}
//# sourceMappingURL=controller.d.ts.map
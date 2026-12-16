import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { TimeoutSettingsState } from './controller.ts';
/** Copy seat and staged state one panel render reads. */
export interface PlanReviewTimeoutPanelProps {
    t: PropsLocale<'planReviewTimeout'>['t'];
    state: TimeoutSettingsState;
    edit(id: string, text: string): void;
    reset(id: string): void;
    save(id: string): void;
    retry(id?: string): void;
}
/** Render loading, failure, or grouped timeout settings. */
export declare function PlanReviewTimeoutPanel(props: PlanReviewTimeoutPanelProps): import("react").JSX.Element;
//# sourceMappingURL=PlanReviewTimeoutPanel.d.ts.map
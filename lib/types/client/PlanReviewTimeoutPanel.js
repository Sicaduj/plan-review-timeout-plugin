import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/** Multi-setting editor body shared by the Plugins card and the Settings section. */
import { useId } from 'react';
import { parseTimeoutDraft } from "../timeout.js";
import { groupCopy, kindCopy } from "./locales.js";
import css from './PlanReviewTimeoutCard.module.css';
function formatNumber(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
/** One timeout setting with visible description, range, and staged editor. */
function TimeoutSettingRow(props) {
    const { t, setting } = props;
    const fieldId = useId();
    const invalidId = `${fieldId}-invalid`;
    const copy = kindCopy[setting.kind];
    const label = setting.detail === undefined ? t(copy.label) : `${setting.detail} · ${t(copy.label)}`;
    const unit = t(setting.unit === 'seconds' ? 'unitSeconds' : 'unitMs');
    const min = formatNumber(setting.minValue);
    const max = formatNumber(setting.maxValue);
    const defaultValue = formatNumber(setting.defaultValue);
    const range = setting.allowUnlimited
        ? t('rangeUnlimited', { min, max, default: defaultValue, unit })
        : t('range', { min, max, default: defaultValue, unit });
    const parsed = parseTimeoutDraft(setting.kind, setting.draft);
    const invalid = setting.available && parsed === undefined;
    const dirty = setting.draft !== String(setting.value);
    const issue = setting.confirmationIssue;
    const confirmationMessage = issue === undefined
        ? undefined
        : issue.kind === 'unconfirmed'
            ? t('saveUnconfirmed', { value: formatNumber(issue.value), unit })
            : t('saveUnknown', { value: formatNumber(issue.value), unit });
    const invalidMessage = setting.allowUnlimited
        ? t('invalidUnlimited', { max, unit })
        : t('invalid', { min, max, unit });
    return (_jsxs("section", { className: css.setting, "aria-label": label, children: [_jsxs("div", { className: css.settingHeader, children: [_jsx("label", { className: css.settingLabel, htmlFor: fieldId, children: label }), _jsx("p", { className: css.settingDescription, children: t(copy.description) }), _jsx("p", { className: css.range, children: range })] }), setting.available
                ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: css.settingControls, children: [_jsx("input", { id: fieldId, className: css.input, type: "text", inputMode: "numeric", autoComplete: "off", value: setting.draft, disabled: setting.saving, "aria-invalid": invalid, "aria-describedby": invalid ? invalidId : undefined, onChange: (event) => { props.onEdit(event.currentTarget.value); } }), _jsx("button", { type: "button", className: css.secondaryButton, disabled: setting.saving, onClick: props.onReset, children: t('reset') }), _jsx("button", { type: "button", className: css.saveButton, disabled: invalid || !dirty || setting.saving || issue !== undefined, onClick: props.onSave, children: setting.saving ? t('saving') : t('save') })] }), invalid ? _jsx("p", { id: invalidId, className: css.error, role: "alert", children: invalidMessage }) : null, setting.resetStaged ? _jsx("p", { className: css.status, role: "status", children: t('resetStaged') }) : null, confirmationMessage === undefined ? null : (_jsxs("div", { className: css.settingControls, children: [_jsx("p", { className: css.status, role: "alert", children: confirmationMessage }), _jsx("button", { type: "button", className: css.secondaryButton, onClick: props.onRetry, children: t('refresh') })] })), setting.saveError === undefined ? null : (_jsxs("p", { className: css.error, role: "alert", children: [issue === undefined ? t('saveFailed', { label }) : null, " ", setting.saveError] })), setting.saved ? (_jsx("p", { className: css.success, role: "status", children: t('saved', { label, value: formatNumber(setting.value), unit }) })) : null] }))
                : (_jsxs("p", { className: css.status, role: "status", children: [t('unavailable'), setting.unavailableReason === undefined ? '' : ` ${setting.unavailableReason}`] }))] }));
}
/** Render loading, failure, or grouped timeout settings. */
export function PlanReviewTimeoutPanel(props) {
    const { t, state } = props;
    if (state.load.kind === 'loading') {
        return (_jsx("div", { className: css.panel, children: _jsx("p", { className: css.status, role: "status", children: t('loading') }) }));
    }
    if (state.load.kind === 'error') {
        return (_jsxs("div", { className: css.panel, children: [_jsxs("p", { className: css.error, role: "alert", children: [t('loadFailed'), " ", state.load.message] }), _jsx("button", { type: "button", className: css.secondaryButton, onClick: () => { props.retry(); }, children: t('retry') })] }));
    }
    const groups = new Map();
    for (const id of state.order) {
        const setting = state.settings[id];
        if (setting === undefined)
            continue;
        const list = groups.get(setting.group) ?? [];
        list.push(setting);
        groups.set(setting.group, list);
    }
    return (_jsx("div", { className: css.panel, children: [...groups.entries()].map(([group, settings]) => (_jsxs("section", { className: css.group, children: [_jsx("h3", { className: css.groupTitle, children: t(groupCopy[group] ?? 'groupServices') }), settings.map(setting => (_jsx(TimeoutSettingRow, { t: t, setting: setting, onEdit: (text) => { props.edit(setting.id, text); }, onReset: () => { props.reset(setting.id); }, onSave: () => { props.save(setting.id); }, onRetry: () => { props.retry(setting.id); } }, setting.id)))] }, group))) }));
}
//# sourceMappingURL=PlanReviewTimeoutPanel.js.map
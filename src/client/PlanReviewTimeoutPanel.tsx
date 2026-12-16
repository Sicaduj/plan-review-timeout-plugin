/** Multi-setting editor body shared by the Plugins card and the Settings section. */
import { useId } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { parseTimeoutDraft } from '../timeout.ts'
import type { TimeoutSettingState, TimeoutSettingsState } from './controller.ts'
import { groupCopy, kindCopy } from './locales.ts'
import css from './PlanReviewTimeoutCard.module.css'

/** Copy seat and staged state one panel render reads. */
export interface PlanReviewTimeoutPanelProps {
  t: PropsLocale<'planReviewTimeout'>['t']
  state: TimeoutSettingsState
  edit(id: string, text: string): void
  reset(id: string): void
  save(id: string): void
  retry(id?: string): void
}

function formatNumber(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

interface SettingRowProps {
  t: PropsLocale<'planReviewTimeout'>['t']
  setting: TimeoutSettingState
  onEdit(text: string): void
  onReset(): void
  onSave(): void
  onRetry(): void
}

/** One timeout setting with visible description, range, and staged editor. */
function TimeoutSettingRow(props: SettingRowProps) {
  const { t, setting } = props
  const fieldId = useId()
  const invalidId = `${fieldId}-invalid`
  const copy = kindCopy[setting.kind]
  const label = setting.detail === undefined ? t(copy.label) : `${setting.detail} · ${t(copy.label)}`
  const unit = t(setting.unit === 'seconds' ? 'unitSeconds' : 'unitMs')
  const min = formatNumber(setting.minValue)
  const max = formatNumber(setting.maxValue)
  const defaultValue = formatNumber(setting.defaultValue)
  const range = setting.allowUnlimited
    ? t('rangeUnlimited', { min, max, default: defaultValue, unit })
    : t('range', { min, max, default: defaultValue, unit })
  const parsed = parseTimeoutDraft(setting.kind, setting.draft)
  const invalid = setting.available && parsed === undefined
  const dirty = setting.draft !== String(setting.value)
  const issue = setting.confirmationIssue
  const confirmationMessage = issue === undefined
    ? undefined
    : issue.kind === 'unconfirmed'
      ? t('saveUnconfirmed', { value: formatNumber(issue.value), unit })
      : t('saveUnknown', { value: formatNumber(issue.value), unit })
  const invalidMessage = setting.allowUnlimited
    ? t('invalidUnlimited', { max, unit })
    : t('invalid', { min, max, unit })
  return (
    <section className={css.setting} aria-label={label}>
      <div className={css.settingHeader}>
        <label className={css.settingLabel} htmlFor={fieldId}>{label}</label>
        <p className={css.settingDescription}>{t(copy.description)}</p>
        <p className={css.range}>{range}</p>
      </div>
      {setting.available
        ? (
          <>
            <div className={css.settingControls}>
              <input
                id={fieldId}
                className={css.input}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={setting.draft}
                disabled={setting.saving}
                aria-invalid={invalid}
                aria-describedby={invalid ? invalidId : undefined}
                onChange={(event) => { props.onEdit(event.currentTarget.value) }}
              />
              <button type="button" className={css.secondaryButton} disabled={setting.saving} onClick={props.onReset}>
                {t('reset')}
              </button>
              <button
                type="button"
                className={css.saveButton}
                disabled={invalid || !dirty || setting.saving || issue !== undefined}
                onClick={props.onSave}
              >
                {setting.saving ? t('saving') : t('save')}
              </button>
            </div>
            {invalid ? <p id={invalidId} className={css.error} role="alert">{invalidMessage}</p> : null}
            {setting.resetStaged ? <p className={css.status} role="status">{t('resetStaged')}</p> : null}
            {confirmationMessage === undefined ? null : (
              <div className={css.settingControls}>
                <p className={css.status} role="alert">{confirmationMessage}</p>
                <button type="button" className={css.secondaryButton} onClick={props.onRetry}>
                  {t('refresh')}
                </button>
              </div>
            )}
            {setting.saveError === undefined ? null : (
              <p className={css.error} role="alert">
                {issue === undefined ? t('saveFailed', { label }) : null} {setting.saveError}
              </p>
            )}
            {setting.saved ? (
              <p className={css.success} role="status">
                {t('saved', { label, value: formatNumber(setting.value), unit })}
              </p>
            ) : null}
          </>
        )
        : (
          <p className={css.status} role="status">
            {t('unavailable')}{setting.unavailableReason === undefined ? '' : ` ${setting.unavailableReason}`}
          </p>
        )}
    </section>
  )
}

/** Render loading, failure, or grouped timeout settings. */
export function PlanReviewTimeoutPanel(props: PlanReviewTimeoutPanelProps) {
  const { t, state } = props
  if (state.load.kind === 'loading') {
    return (
      <div className={css.panel}>
        <p className={css.status} role="status">{t('loading')}</p>
      </div>
    )
  }
  if (state.load.kind === 'error') {
    return (
      <div className={css.panel}>
        <p className={css.error} role="alert">{t('loadFailed')} {state.load.message}</p>
        <button type="button" className={css.secondaryButton} onClick={() => { props.retry() }}>
          {t('retry')}
        </button>
      </div>
    )
  }
  const groups = new Map<string, TimeoutSettingState[]>()
  for (const id of state.order) {
    const setting = state.settings[id]
    if (setting === undefined) continue
    const list = groups.get(setting.group) ?? []
    list.push(setting)
    groups.set(setting.group, list)
  }
  return (
    <div className={css.panel}>
      {[...groups.entries()].map(([group, settings]) => (
        <section key={group} className={css.group}>
          <h3 className={css.groupTitle}>{t(groupCopy[group] ?? 'groupServices')}</h3>
          {settings.map(setting => (
            <TimeoutSettingRow
              key={setting.id}
              t={t}
              setting={setting}
              onEdit={(text) => { props.edit(setting.id, text) }}
              onReset={() => { props.reset(setting.id) }}
              onSave={() => { props.save(setting.id) }}
              onRetry={() => { props.retry(setting.id) }}
            />
          ))}
        </section>
      ))}
    </div>
  )
}

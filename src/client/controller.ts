/** Staged browser state over the shared Host timeout catalog operations. */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { RemoteResult, TypertClientRemote } from '@deepseek-ai/dsh-typert-protocol'
import { parseTimeoutDraft } from '../timeout.ts'
import type {
  TimeoutGroup, TimeoutKind, TimeoutSettingSnapshot, TimeoutSettingsSnapshot, TimeoutUnit,
} from '../types.ts'

/** Generated Client methods for this plugin's own Remote namespace. */
export type PlanReviewTimeoutRemote = TypertClientRemote['planReviewTimeout']

/** One write that needs a fresh read before another write may be attempted. */
export interface TimeoutConfirmationIssue {
  kind: 'unconfirmed' | 'unknown'
  value: number
}

/** Staged editor state for one timeout setting. */
export interface TimeoutSettingState {
  id: string
  kind: TimeoutKind
  group: TimeoutGroup
  detail?: string
  unit: TimeoutUnit
  defaultValue: number
  minValue: number
  maxValue: number
  allowUnlimited: boolean
  available: boolean
  unavailableReason?: string
  value: number
  draft: string
  saving: boolean
  saved: boolean
  resetStaged: boolean
  saveError: string | undefined
  confirmationIssue: TimeoutConfirmationIssue | undefined
}

/** Complete catalog snapshot published to the slot renderer. */
export interface TimeoutSettingsState {
  load: { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string }
  order: string[]
  settings: Record<string, TimeoutSettingState>
}

/** Actions and observable state bound by the slot renderer. */
export interface PlanReviewTimeoutFace {
  readonly hooks: { readonly planReviewTimeout: SnapshotStore<TimeoutSettingsState> }
  edit(id: string, text: string): void
  reset(id: string): void
  save(id: string): Promise<void>
  retry(id?: string): Promise<void>
}

function stateFromSnapshot(snapshot: TimeoutSettingSnapshot): TimeoutSettingState {
  return {
    id: snapshot.id,
    kind: snapshot.kind,
    group: snapshot.group,
    ...(snapshot.detail === undefined ? {} : { detail: snapshot.detail }),
    unit: snapshot.unit,
    defaultValue: snapshot.defaultValue,
    minValue: snapshot.minValue,
    maxValue: snapshot.maxValue,
    allowUnlimited: snapshot.allowUnlimited === true,
    available: snapshot.available,
    ...(snapshot.unavailableReason === undefined ? {} : { unavailableReason: snapshot.unavailableReason }),
    value: snapshot.value,
    draft: String(snapshot.value),
    saving: false,
    saved: false,
    resetStaged: false,
    saveError: undefined,
    confirmationIssue: undefined,
  }
}

/** Own pending calls and staged state for one Client plugin lifetime. */
export class PlanReviewTimeoutController {
  private readonly store = createSnapshotStore<TimeoutSettingsState>({
    load: { kind: 'loading' },
    order: [],
    settings: {},
  })
  private readonly lifetime = new AbortController()
  private readonly pending = new Set<Promise<unknown>>()
  private readGeneration = 0
  private disposed = false

  constructor(private readonly remote: PlanReviewTimeoutRemote) {}

  /** Bind state and actions without exposing the Remote service to the component. */
  inject(): PlanReviewTimeoutFace {
    return {
      hooks: { planReviewTimeout: this.store },
      edit: (id, text) => { this.edit(id, text) },
      reset: (id) => { this.reset(id) },
      save: (id) => this.save(id),
      retry: (id) => id === undefined ? this.load() : this.refresh(id),
    }
  }

  /** Start the initial authoritative read; the card shows loading until it settles. */
  async load(): Promise<void> {
    if (this.disposed) return
    const generation = ++this.readGeneration
    this.store.update(state => {
      state.load = { kind: 'loading' }
      state.order = []
      state.settings = {}
    })
    const task = this.remote.get(this.lifetime.signal)
    this.track(task)
    let result: RemoteResult<TimeoutSettingsSnapshot>
    try { result = await task } catch (error: unknown) {
      if (!this.disposed && generation === this.readGeneration) {
        const message = error instanceof Error ? error.message : String(error)
        this.store.update(state => { state.load = { kind: 'error', message } })
      }
      return
    }
    if (this.disposed || generation !== this.readGeneration) return
    if (!result.ok) {
      this.store.update(state => { state.load = { kind: 'error', message: result.error.message } })
      return
    }
    this.store.update(state => {
      const settings: Record<string, TimeoutSettingState> = {}
      const order: string[] = []
      for (const snapshot of result.value.settings) {
        settings[snapshot.id] = stateFromSnapshot(snapshot)
        order.push(snapshot.id)
      }
      state.load = { kind: 'ready' }
      state.order = order
      state.settings = settings
    })
  }

  /** Re-read one setting after an unconfirmed or unknown write without discarding other drafts. */
  private async refresh(id: string): Promise<void> {
    if (this.disposed) return
    const generation = ++this.readGeneration
    const task = this.remote.get(this.lifetime.signal)
    this.track(task)
    let result: RemoteResult<TimeoutSettingsSnapshot>
    try { result = await task } catch (error: unknown) {
      if (!this.disposed && generation === this.readGeneration) {
        const message = error instanceof Error ? error.message : String(error)
        this.store.update(state => {
          const setting = state.settings[id]
          if (setting !== undefined) setting.saveError = message
        })
      }
      return
    }
    if (this.disposed || generation !== this.readGeneration) return
    if (!result.ok) {
      this.store.update(state => {
        const setting = state.settings[id]
        if (setting !== undefined) setting.saveError = result.error.message
      })
      return
    }
    const snapshot = result.value.settings.find(candidate => candidate.id === id)
    this.store.update(state => {
      if (snapshot === undefined) return
      state.settings[id] = stateFromSnapshot(snapshot)
    })
  }

  /** Cancel pending Remote calls and wait for their settlement before unmounting the namespace. */
  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    this.lifetime.abort()
    await Promise.allSettled([...this.pending])
  }

  private edit(id: string, text: string): void {
    if (this.disposed) return
    this.store.update(state => {
      const setting = state.settings[id]
      if (setting === undefined || setting.saving) return
      setting.draft = text
      setting.saved = false
      setting.resetStaged = false
      setting.saveError = undefined
    })
  }

  private reset(id: string): void {
    if (this.disposed) return
    this.store.update(state => {
      const setting = state.settings[id]
      if (setting === undefined || setting.saving) return
      setting.draft = String(setting.defaultValue)
      setting.saved = false
      setting.resetStaged = setting.value !== setting.defaultValue
      setting.saveError = undefined
    })
  }

  private async save(id: string): Promise<void> {
    const snapshot = this.store.getSnapshot()
    const setting = snapshot.settings[id]
    if (this.disposed || setting === undefined || setting.saving
      || setting.confirmationIssue !== undefined || !setting.available) return
    const value = parseTimeoutDraft(setting.kind, setting.draft)
    if (value === undefined || setting.draft === String(setting.value)) return
    this.store.update(state => {
      const current = state.settings[id]
      if (current === undefined) return
      current.saving = true
      current.saved = false
      current.resetStaged = false
      current.saveError = undefined
    })
    const task = this.remote.set({ id, value }, this.lifetime.signal)
    this.track(task)
    let result: RemoteResult<TimeoutSettingSnapshot>
    try { result = await task } catch (error: unknown) {
      if (!this.disposed) {
        this.store.update(state => {
          const current = state.settings[id]
          if (current === undefined) return
          current.saving = false
          current.saveError = error instanceof Error ? error.message : String(error)
          current.confirmationIssue = { kind: 'unknown', value }
        })
      }
      return
    }
    if (this.disposed) return
    if (!result.ok) {
      const businessFailure = result.error.code === 'timeoutSettings/invalid'
        || result.error.code === 'timeoutSettings/unavailable'
        || result.error.code === 'timeoutSettings/save-failed'
      this.store.update(state => {
        const current = state.settings[id]
        if (current === undefined) return
        current.saving = false
        current.saveError = result.error.message
        current.confirmationIssue = businessFailure ? undefined : { kind: 'unknown', value }
      })
      return
    }
    const view = result.value
    this.store.update(state => {
      const current = state.settings[id]
      if (current === undefined) return
      current.available = view.available
      if (view.detail !== undefined) current.detail = view.detail
      current.value = view.value
      current.draft = String(view.value)
      current.defaultValue = view.defaultValue
      current.minValue = view.minValue
      current.maxValue = view.maxValue
      current.allowUnlimited = view.allowUnlimited === true
      current.saving = false
      current.saved = view.confirmation === 'confirmed'
      current.resetStaged = false
      current.saveError = view.confirmationError
      current.confirmationIssue = view.confirmation === 'unconfirmed'
        ? { kind: 'unconfirmed', value: view.value }
        : undefined
    })
  }

  private track(task: Promise<RemoteResult<unknown>>): void {
    this.pending.add(task)
    void Promise.allSettled([task]).then(() => { this.pending.delete(task) })
  }
}

/**
 * Configurable lifetime for the `exit_plan_mode` plan review plus a catalog
 * of DeepSeek Harness timeout settings. The plan-review wrapper arms a
 * cooperative deadline for the plan-review tool call; the other settings are
 * read and written on their owning Loader rows (including preset-scoped tool
 * rows and per-server MCP rows) through the profile configuration editor.
 *
 * @module @deepseek-ai/dsh-experimental-plan-review-timeout
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-config-editor'
import { deadline, timeoutOf } from '@deepseek-ai/dsh-timeout'
import type { ToolDispatchExecution, ToolExecutionResult, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import z from '@deepseek-ai/schemastery'
import {
  DEFAULT_PLAN_REVIEW_TIMEOUT_MS, MAX_PLAN_REVIEW_TIMEOUT_MS, MIN_PLAN_REVIEW_TIMEOUT_MS,
  isTimerDelay, isTimeoutValue, timeoutDefinition,
} from './timeout.ts'
import type { TimeoutDefinition } from './timeout.ts'
import type {
  SetTimeoutSettingRequest, TimeoutKind, TimeoutSettingSnapshot, TimeoutSettingsSnapshot,
} from './types.ts'

export type * from './types.ts'
export {
  DEFAULT_PLAN_REVIEW_TIMEOUT_MS,
  MAX_PLAN_REVIEW_TIMEOUT_MS,
  MIN_PLAN_REVIEW_TIMEOUT_MS,
} from './timeout.ts'

/** Loader entry id of this plugin's own configuration row. */
const ENTRY_ID = 'plan-review-timeout'

/** Loader entry name of this plugin's own configuration row. */
const PACKAGE_NAME = '@deepseek-ai/dsh-experimental-plan-review-timeout'

/** The plan-review tool whose review wait this plugin bounds. */
const EXIT_PLAN_MODE = 'exit_plan_mode'

/** Package names and row ids for the non-plan-review timeout settings. */
const SHELL_PACKAGES = new Set(['@deepseek-ai/dsh-bash-sandbox', '@deepseek-ai/dsh-pwsh-sandbox'])
const PTC_PACKAGE = '@deepseek-ai/dsh-ptc-runtime-node'
const PTC_ID = 'ptc-runtime'
const PRESET_PACKAGE = '@deepseek-ai/dsh-agent-preset'
const ASK_USER_PACKAGE = '@deepseek-ai/dsh-tool-ask-user'
const FS_SEARCH_PACKAGE = '@deepseek-ai/dsh-tool-fs-search'
const JOBS_PACKAGE = '@deepseek-ai/dsh-tool-jobs'
const MCP_SERVER_PACKAGE = '@deepseek-ai/dsh-mcp-manager/server'
const WORKSPACE_FILES_PACKAGE = '@deepseek-ai/dsh-api-workspace-files'
const WORKSPACE_FILES_ID = 'workspace-files'
const PLUGIN_MANAGER_PACKAGE = '@deepseek-ai/dsh-plugin-manager'
const PLUGIN_MANAGER_ID = 'plugin-manager'
const PLUGIN_MARKET_PACKAGE = '@deepseek-ai/dsh-plugin-market'
const PLUGIN_MARKET_ID = 'plugin-market'

/** MCP server row fields and their timeout kinds. */
const MCP_FIELDS: ReadonlyArray<readonly [TimeoutKind, string]> = [
  ['mcp-tool-call-timeout', 'toolCallTimeoutMs'],
  ['mcp-startup-timeout', 'startupTimeoutMs'],
  ['mcp-close-timeout', 'closeTimeoutMs'],
]

/**
 * Deadline classification code owned by this plugin. Scoping {@link timeoutOf}
 * to it keeps a nested outer deadline from being misread as this plugin's own
 * expiry.
 */
export const PLAN_REVIEW_TIMEOUT = 'PLAN_REVIEW_TIMEOUT'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'plan-review-timeout'

/** The Cordis services this plugin reads. */
export const inject = ['configEditor', 'tools', 'typert']

/** Validated Loader configuration of this plugin. */
export interface Config {
  /** Plan-review wait in milliseconds before an unanswered review is dismissed. */
  timeoutMs: number
}

export const Config: z<Config> = z.object({
  timeoutMs: z.number().step(1).min(MIN_PLAN_REVIEW_TIMEOUT_MS).max(MAX_PLAN_REVIEW_TIMEOUT_MS)
    .default(DEFAULT_PLAN_REVIEW_TIMEOUT_MS),
})

/** Model-facing text replacing the plan-review call when its wait expires. */
function timedOutContent(timeoutMs: number): { type: 'text'; text: string }[] {
  return [{
    type: 'text',
    text: 'The user dismissed the plan review to reply in their own words; plan mode remains active. '
      + `The review wait expired after ${timeoutMs}ms without a decision, so the plan was not approved. `
      + 'Do not present the plan again until the user asks; end your response.',
  }]
}

/** Register the settings service and the plan-review deadline wrapper. */
export function apply(ctx: Context, config: Config): void {
  new PlanReviewTimeoutController(ctx, config)
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Configurable DeepSeek Harness timeouts, shared by the settings UI and the plan-review wrapper. */
    planReviewTimeout: PlanReviewTimeoutController
  }
}

type ConfigEditorService = Context['configEditor']
type ConfigEntry = ReturnType<ConfigEditorService['entries']>[number]
type ConfigRow = ReturnType<ConfigEditorService['configuration']>[number]

/** One timeout setting resolved against the current profile rows. */
interface CatalogTarget {
  id: string
  kind: TimeoutKind
  detail?: string
  definition: TimeoutDefinition
  available: boolean
  unavailableReason?: string
  read(): number
  write(value: number): Promise<void>
}

/** Location of a tool plugin config either as a top-level row or inside an agent preset. */
type PluginLocation =
  | { type: 'row'; rowId: string; packageName: string }
  | { type: 'preset'; rowId: string }

interface RowRef {
  rowId: string
  packageName: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Unwrap a volatile config reference and return its plain value. */
function unwrapValue(value: unknown): unknown {
  if (isRecord(value) && typeof value.get === 'function') {
    try {
      return unwrapValue((value.get as () => unknown).call(value))
    } catch {
      return undefined
    }
  }
  return value
}

function numberValue(value: unknown): number | undefined {
  const plain = unwrapValue(value)
  return typeof plain === 'number' && Number.isFinite(plain) ? plain : undefined
}

function stringValue(value: unknown): string | undefined {
  const plain = unwrapValue(value)
  return typeof plain === 'string' && plain.length > 0 ? plain : undefined
}

function readField(container: unknown, field: string): unknown {
  if (!isRecord(container) || !Object.hasOwn(container, field)) return undefined
  return container[field]
}

function findPluginRow(rows: unknown, packageName: string): Record<string, unknown> | undefined {
  if (!Array.isArray(rows)) return undefined
  for (const candidate of rows) {
    if (!isRecord(candidate)) continue
    if (candidate.name === packageName) return candidate
    if (candidate.group === true && Array.isArray(candidate.config)) {
      const nested = findPluginRow(candidate.config, packageName)
      if (nested !== undefined) return nested
    }
  }
  return undefined
}

function updatePluginRows(
  rows: readonly unknown[],
  packageName: string,
  fields: Record<string, unknown>,
): { rows: unknown[]; changed: boolean } {
  let changed = false
  const nextRows = rows.map((candidate) => {
    if (!isRecord(candidate)) return candidate
    let next = candidate
    if (candidate.name === packageName) {
      const config = isRecord(candidate.config) ? candidate.config : {}
      next = { ...candidate, config: { ...config, ...fields } }
      changed = true
    } else if (candidate.group === true && Array.isArray(candidate.config)) {
      const nested = updatePluginRows(candidate.config, packageName, fields)
      if (nested.changed) {
        next = { ...candidate, config: nested.rows }
        changed = true
      }
    }
    return next
  })
  return { rows: nextRows, changed }
}

function applyPresetPluginFields(
  current: Record<string, unknown>,
  packageName: string,
  fields: Record<string, unknown>,
): Record<string, unknown> {
  if (!Array.isArray(current.plugins)) return current
  const updated = updatePluginRows(current.plugins, packageName, fields)
  if (!updated.changed) return current
  return { ...current, plugins: updated.rows }
}

/**
 * Serve the timeout catalog and bound the plan-review wait. Every timeout is
 * read and written on its owning configuration row; the plan-review timeout
 * also enforces its own deadline around `exit_plan_mode`.
 */
export class PlanReviewTimeoutController extends TypertRemoteService {
  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'planReviewTimeout', { namespace: 'planReviewTimeout' })
    ctx.effect(
      () => ctx.on('tools/execute', (exec, next) => this.boundReview(exec, next)),
      'plan-review-timeout: plan-review deadline',
    )
  }

  /**
   * Read every exposed timeout setting with its metadata, bounds, and the
   * current effective value for this profile.
   * @param signal - browser or tool cancellation before the read.
   * @returns all settings in catalog order.
   */
  @Remote
  get(signal: AbortSignal): TimeoutSettingsSnapshot {
    signal.throwIfAborted()
    const settings = this.buildCatalog().map((target) => {
      let value = target.definition.defaultValue
      if (target.available) {
        try {
          value = target.read()
        } catch {
          value = target.definition.defaultValue
        }
      }
      return {
        ...this.metadataOf(target),
        value,
        confirmation: 'confirmed' as const,
      }
    })
    return { settings }
  }

  /**
   * Persist one timeout value on its owning row(s) through ordinary Loader
   * reconciliation. A fresh read confirms the effective value; when only that
   * confirmation read fails the accepted request is returned marked
   * unconfirmed.
   * @param request - setting instance id and whole-number replacement value.
   * @param signal - cancellation checked before the non-cancellable configuration write starts.
   * @returns a confirmed fresh effective read, or the accepted value marked unconfirmed.
   */
  @Remote
  async set(request: SetTimeoutSettingRequest, signal: AbortSignal): Promise<TimeoutSettingSnapshot> {
    signal.throwIfAborted()
    const catalog = this.buildCatalog()
    const target = catalog.find(candidate => candidate.id === request.id)
    if (target === undefined) {
      throw new RemoteError('timeoutSettings/invalid', `Unknown timeout setting: ${request.id}`, {})
    }
    if (!target.available) {
      throw new RemoteError(
        'timeoutSettings/unavailable',
        target.unavailableReason ?? `The timeout setting ${request.id} is not available in this profile`,
        {},
      )
    }
    if (!isTimeoutValue(target.kind, request.value)) {
      const definition = target.definition
      const unit = definition.unit === 'seconds' ? 'seconds' : 'milliseconds'
      const range = definition.allowUnlimited === true
        ? `-1, or a whole number from ${definition.minValue} to ${definition.maxValue} ${unit}`
        : `a whole number from ${definition.minValue} to ${definition.maxValue} ${unit}`
      throw new RemoteError('timeoutSettings/invalid', `value must be ${range}`, {})
    }
    try {
      await target.write(request.value)
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new RemoteError('timeoutSettings/save-failed', `The timeout setting could not be saved: ${reason}`, {})
    }
    try {
      const fresh = this.buildCatalog().find(candidate => candidate.id === request.id)
      if (fresh === undefined || !fresh.available) {
        throw new Error('The timeout setting is no longer available after the write')
      }
      const value = fresh.read()
      return {
        ...this.metadataOf(fresh),
        value,
        confirmation: 'confirmed',
      }
    } catch (error: unknown) {
      return {
        ...this.metadataOf(target),
        value: request.value,
        confirmation: 'unconfirmed',
        confirmationError: error instanceof Error ? error.message : String(error),
      }
    }
  }

  private metadataOf(target: CatalogTarget): Omit<TimeoutSettingSnapshot, 'value' | 'confirmation'> {
    const definition = target.definition
    return {
      id: target.id,
      kind: target.kind,
      group: definition.group,
      ...(target.detail === undefined ? {} : { detail: target.detail }),
      unit: definition.unit,
      defaultValue: definition.defaultValue,
      minValue: definition.minValue,
      maxValue: definition.maxValue,
      ...(definition.allowUnlimited === true ? { allowUnlimited: true } : {}),
      available: target.available,
      ...(target.unavailableReason === undefined ? {} : { unavailableReason: target.unavailableReason }),
    }
  }

  private entries(): ConfigEntry[] {
    return this.ctx.configEditor.entries()
  }

  private activeEntriesFrom(entries: readonly ConfigEntry[]): ConfigEntry[] {
    return entries.filter(entry => entry.fiber?.isReady === true && !entry.disabled)
  }

  private activeEntryFrom(entries: readonly ConfigEntry[], rowId: string, packageName: string): ConfigEntry | undefined {
    return this.activeEntriesFrom(entries).find(entry =>
      entry.options.id === rowId && entry.options.name === packageName)
  }

  private activeEntry(rowId: string, packageName: string): ConfigEntry | undefined {
    return this.activeEntryFrom(this.entries(), rowId, packageName)
  }

  private activeEntries(): ConfigEntry[] {
    return this.activeEntriesFrom(this.entries())
  }

  private configurationRow(entry: ConfigEntry): ConfigRow | undefined {
    try {
      return this.ctx.configEditor.configuration().find(candidate =>
        candidate.entry === entry
        || (candidate.entry.options.id === entry.options.id && candidate.entry.options.name === entry.options.name))
    } catch {
      return undefined
    }
  }

  private readRowFieldValue(entry: ConfigEntry, field: string): unknown {
    const layers: unknown[] = [
      entry.fiber?.effectiveConfig,
      entry.options.config,
    ]
    for (const layer of layers) {
      const value = readField(layer, field)
      if (value !== undefined) return unwrapValue(value)
    }
    const row = this.configurationRow(entry)
    if (row !== undefined) {
      const override = readField(row.override, field)
      if (override !== undefined) return unwrapValue(override)
      const inherited = readField(row.inherited, field)
      if (inherited !== undefined) return unwrapValue(inherited)
    }
    return undefined
  }

  private readRowNumber(entry: ConfigEntry, field: string, fallback: number): number {
    const value = numberValue(this.readRowFieldValue(entry, field))
    return value ?? fallback
  }

  private readRowString(entry: ConfigEntry, field: string, fallback: string): string {
    return stringValue(this.readRowFieldValue(entry, field)) ?? fallback
  }

  private presetConfig(entry: ConfigEntry): Record<string, unknown> | undefined {
    for (const candidate of [entry.options.config, entry.fiber?.effectiveConfig]) {
      if (isRecord(candidate) && Array.isArray(candidate.plugins)) return candidate
    }
    return undefined
  }

  private presetHasPlugin(entry: ConfigEntry, packageName: string): boolean {
    return findPluginRow(this.presetConfig(entry)?.plugins, packageName) !== undefined
  }

  private readPresetPluginNumber(entry: ConfigEntry, packageName: string, field: string, fallback: number): number {
    const row = findPluginRow(this.presetConfig(entry)?.plugins, packageName)
    if (row === undefined) return fallback
    return numberValue(readField(row.config, field)) ?? fallback
  }

  private pluginLocations(entries: readonly ConfigEntry[], packageName: string): PluginLocation[] {
    const locations: PluginLocation[] = []
    for (const entry of this.activeEntriesFrom(entries)) {
      if (entry.options.name === packageName) {
        locations.push({ type: 'row', rowId: entry.options.id, packageName })
      } else if (entry.options.name === PRESET_PACKAGE && this.presetHasPlugin(entry, packageName)) {
        locations.push({ type: 'preset', rowId: entry.options.id })
      }
    }
    return locations
  }

  private readPluginLocations(
    locations: readonly PluginLocation[],
    packageName: string,
    field: string,
    fallback: number,
  ): number {
    for (const location of locations) {
      if (location.type === 'preset') {
        const entry = this.activeEntry(location.rowId, PRESET_PACKAGE)
        if (entry === undefined) continue
        return this.readPresetPluginNumber(entry, packageName, field, fallback)
      }
      const entry = this.activeEntry(location.rowId, location.packageName)
      if (entry === undefined) continue
      return this.readRowNumber(entry, field, fallback)
    }
    return fallback
  }

  private async editRowEntries(refs: readonly RowRef[], field: string, value: number): Promise<void> {
    for (const ref of refs) {
      const fresh = this.activeEntry(ref.rowId, ref.packageName)
      if (fresh === undefined) throw new Error(`Configuration row ${ref.rowId} is no longer active`)
      await this.ctx.configEditor.edit(fresh, current => ({ ...current, [field]: value }))
    }
  }

  private async writePluginLocations(
    locations: readonly PluginLocation[],
    packageName: string,
    fields: Record<string, unknown>,
  ): Promise<void> {
    for (const location of locations) {
      if (location.type === 'preset') {
        const fresh = this.activeEntry(location.rowId, PRESET_PACKAGE)
        if (fresh === undefined) throw new Error(`Configuration row ${location.rowId} is no longer active`)
        await this.ctx.configEditor.edit(fresh, current =>
          applyPresetPluginFields(current, packageName, fields))
      } else {
        const fresh = this.activeEntry(location.rowId, location.packageName)
        if (fresh === undefined) throw new Error(`Configuration row ${location.rowId} is no longer active`)
        await this.ctx.configEditor.edit(fresh, current => ({ ...current, ...fields }))
      }
    }
  }

  private buildCatalog(): CatalogTarget[] {
    const entries = this.entries()
    const catalog: CatalogTarget[] = []

    const pushRow = (kind: TimeoutKind, rowId: string, packageName: string, field: string): void => {
      const definition = timeoutDefinition(kind)
      const entry = this.activeEntryFrom(entries, rowId, packageName)
      const available = entry !== undefined
      catalog.push({
        id: kind,
        kind,
        definition,
        available,
        ...(available ? {} : { unavailableReason: `The ${rowId} configuration row is not active in this profile.` }),
        read: () => {
          const fresh = this.activeEntry(rowId, packageName)
          return fresh === undefined ? definition.defaultValue : this.readRowNumber(fresh, field, definition.defaultValue)
        },
        write: async (value) => {
          await this.editRowEntries([{ rowId, packageName }], field, value)
        },
      })
    }

    const pushShell = (kind: TimeoutKind, field: string): void => {
      const definition = timeoutDefinition(kind)
      const shellEntries = this.activeEntriesFrom(entries).filter(entry => SHELL_PACKAGES.has(entry.options.name))
      const available = shellEntries.length > 0
      catalog.push({
        id: kind,
        kind,
        definition,
        available,
        ...(available ? {} : { unavailableReason: 'No active bash-sandbox or pwsh-sandbox configuration row exists in this profile.' }),
        read: () => {
          const fresh = this.activeEntries().find(entry => SHELL_PACKAGES.has(entry.options.name))
          return fresh === undefined ? definition.defaultValue : this.readRowNumber(fresh, field, definition.defaultValue)
        },
        write: async (value) => {
          const fresh = this.activeEntries().filter(entry => SHELL_PACKAGES.has(entry.options.name))
          if (fresh.length === 0) throw new Error('No active shell configuration row exists in this profile')
          await this.editRowEntries(
            fresh.map(entry => ({ rowId: entry.options.id, packageName: entry.options.name })),
            field,
            value,
          )
        },
      })
    }

    const pushPlugin = (
      kind: TimeoutKind,
      packageName: string,
      readField: string,
      fieldsFor: (value: number) => Record<string, unknown>,
      missingReason: string,
    ): void => {
      const definition = timeoutDefinition(kind)
      const locations = this.pluginLocations(entries, packageName)
      const available = locations.length > 0
      catalog.push({
        id: kind,
        kind,
        definition,
        available,
        ...(available ? {} : { unavailableReason: missingReason }),
        read: () => this.readPluginLocations(locations, packageName, readField, definition.defaultValue),
        write: async (value) => {
          await this.writePluginLocations(locations, packageName, fieldsFor(value))
        },
      })
    }

    pushRow('plan-review', ENTRY_ID, PACKAGE_NAME, 'timeoutMs')

    pushShell('shell-timeout', 'timeoutMs')
    pushShell('shell-max-timeout', 'maxTimeoutMs')
    pushShell('shell-grace', 'graceMs')

    pushRow('ptc-timeout', PTC_ID, PTC_PACKAGE, 'timeoutMs')
    pushRow('ptc-max-timeout', PTC_ID, PTC_PACKAGE, 'maxTimeoutMs')
    pushRow('ptc-stop-grace', PTC_ID, PTC_PACKAGE, 'stopGraceMs')
    pushRow('ptc-termination-grace', PTC_ID, PTC_PACKAGE, 'graceMs')

    pushPlugin(
      'ask-user-timeout',
      ASK_USER_PACKAGE,
      'timeout',
      value => ({ mode: 'timed', timeout: value }),
      'No active ask_user_question tool row exists in this profile.',
    )
    pushPlugin(
      'fs-search-timeout',
      FS_SEARCH_PACKAGE,
      'timeoutMs',
      value => ({ timeoutMs: value }),
      'No active file-search tool row exists in this profile.',
    )
    pushPlugin(
      'fs-search-grace',
      FS_SEARCH_PACKAGE,
      'graceMs',
      value => ({ graceMs: value }),
      'No active file-search tool row exists in this profile.',
    )
    pushPlugin(
      'jobs-wait-timeout',
      JOBS_PACKAGE,
      'waitTimeoutMs',
      value => ({ waitTimeoutMs: value }),
      'No active jobs tool row exists in this profile.',
    )
    pushPlugin(
      'jobs-max-wait-timeout',
      JOBS_PACKAGE,
      'maxWaitTimeoutMs',
      value => ({ maxWaitTimeoutMs: value }),
      'No active jobs tool row exists in this profile.',
    )

    const mcpEntries = this.activeEntriesFrom(entries).filter(entry => entry.options.name === MCP_SERVER_PACKAGE)
    for (const entry of mcpEntries) {
      const rowId = entry.options.id
      const serverName = this.readRowString(entry, 'serverName', rowId)
      for (const [kind, field] of MCP_FIELDS) {
        const definition = timeoutDefinition(kind)
        catalog.push({
          id: `mcp:${rowId}:${field}`,
          kind,
          detail: serverName,
          definition,
          available: true,
          read: () => {
            const fresh = this.activeEntry(rowId, MCP_SERVER_PACKAGE)
            return fresh === undefined ? definition.defaultValue : this.readRowNumber(fresh, field, definition.defaultValue)
          },
          write: async (value) => {
            await this.editRowEntries([{ rowId, packageName: MCP_SERVER_PACKAGE }], field, value)
          },
        })
      }
    }

    pushRow('workspace-files-timeout', WORKSPACE_FILES_ID, WORKSPACE_FILES_PACKAGE, 'timeoutMs')
    pushRow('plugin-manager-inspect-timeout', PLUGIN_MANAGER_ID, PLUGIN_MANAGER_PACKAGE, 'inspectTimeoutMs')
    pushRow('plugin-market-fetch-timeout', PLUGIN_MARKET_ID, PLUGIN_MARKET_PACKAGE, 'fetchTimeoutMs')

    return catalog
  }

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
  private async boundReview(exec: ToolDispatchExecution, next: () => Promise<ToolExecutionResult>): Promise<ToolExecutionResult> {
    if (exec.name !== EXIT_PLAN_MODE) return await next()
    const timeoutMs = this.enforcedTimeoutMs()
    using d = deadline(exec.signal, timeoutMs, PLAN_REVIEW_TIMEOUT)
    const upstream = exec.signal
    exec.signal = d.signal
    try {
      const result = await next()
      if (timeoutOf(d.signal, PLAN_REVIEW_TIMEOUT) === undefined) {
        return result
      }
      (exec as ToolRunContext).concludeTurn()
      return {
        isError: false,
        value: { approved: false },
        content: timedOutContent(timeoutMs),
      }
    } finally {
      exec.signal = upstream
    }
  }

  /**
   * The duration enforced for new reviews: the live row when readable, else
   * the loaded configuration. A resolved duration only needs to schedule a
   * platform timer; the tighter settings-card bounds govern user input, while
   * configuration itself is validated where it is written or loaded.
   */
  private enforcedTimeoutMs(): number {
    const row = this.tryConfiguration()
    const resolved = row === undefined ? undefined : this.resolveTimeoutMs(row)
    return isTimerDelay(resolved) ? resolved : this.config.timeoutMs
  }

  /** The entry's effective value first, then the explicit and inherited layers, else the loaded configuration. */
  private resolveTimeoutMs(row: {
    entry: { fiber?: { effectiveConfig?: unknown } }
    inherited: Record<string, unknown>
    override: Record<string, unknown>
  }): unknown {
    const effective = row.entry.fiber?.effectiveConfig
    const hasEffectiveTimeoutMs = typeof effective === 'object' && effective !== null && 'timeoutMs' in effective
    return hasEffectiveTimeoutMs
      ? (effective as { timeoutMs: unknown }).timeoutMs
      : row.override.timeoutMs ?? row.inherited.timeoutMs ?? this.config.timeoutMs
  }

  private tryConfiguration() {
    try {
      return this.configuration()
    } catch {
      return undefined
    }
  }

  private configuration() {
    const row = this.ctx.configEditor.configuration().find(candidate =>
      candidate.entry.options.id === ENTRY_ID && candidate.entry.options.name === PACKAGE_NAME)
    if (row === undefined) {
      throw new RemoteError('timeoutSettings/unavailable', 'The plan review timeout configuration is not available in this profile', {})
    }
    return row
  }
}

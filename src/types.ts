/** JSON values shared by the Host Remote methods and their browser client. */
import type {} from '@deepseek-ai/dsh-typert-protocol'

/** Timeout units accepted by one setting. */
export type TimeoutUnit = 'ms' | 'seconds'

/** UI groups for timeout settings. */
export type TimeoutGroup = 'planReview' | 'shell' | 'ptc' | 'tools' | 'mcp' | 'services'

/** Stable kinds of timeout settings this plugin exposes. */
export type TimeoutKind =
  | 'plan-review'
  | 'shell-timeout'
  | 'shell-max-timeout'
  | 'shell-grace'
  | 'ptc-timeout'
  | 'ptc-max-timeout'
  | 'ptc-stop-grace'
  | 'ptc-termination-grace'
  | 'ask-user-timeout'
  | 'fs-search-timeout'
  | 'fs-search-grace'
  | 'jobs-wait-timeout'
  | 'jobs-max-wait-timeout'
  | 'mcp-tool-call-timeout'
  | 'mcp-startup-timeout'
  | 'mcp-close-timeout'
  | 'workspace-files-timeout'
  | 'plugin-manager-inspect-timeout'
  | 'plugin-market-fetch-timeout'

/** One timeout setting with its effective value, definition, and write confirmation. */
export interface TimeoutSettingSnapshot {
  /** Stable instance id, unique among the settings of this profile. */
  id: string
  /** Definition kind used for labels, descriptions, and validation. */
  kind: TimeoutKind
  /** UI group the setting belongs to. */
  group: TimeoutGroup
  /** Optional instance detail such as an MCP server name. */
  detail?: string
  /** Effective whole-number value in the declared unit. */
  value: number
  /** Unit the value, bounds, and default use. */
  unit: TimeoutUnit
  /** Reset value in the declared unit. */
  defaultValue: number
  /** Smallest accepted whole-number value. */
  minValue: number
  /** Largest accepted whole-number value. */
  maxValue: number
  /** Whether the value may also be -1 for an unlimited wait. */
  allowUnlimited?: boolean
  /** Whether the setting's owning row is active in this profile. */
  available: boolean
  /** Why an unavailable setting cannot be edited. */
  unavailableReason?: string
  /** Whether the effective value was read after the write, or the write was committed without confirmation. */
  confirmation: 'confirmed' | 'unconfirmed'
  /** Confirmation failure after a committed write; absent for a confirmed effective read. */
  confirmationError?: string
}

/** All timeout settings exposed by the plugin for the active profile. */
export interface TimeoutSettingsSnapshot {
  settings: TimeoutSettingSnapshot[]
}

/** Request to persist one timeout setting. */
export interface SetTimeoutSettingRequest {
  /** Setting instance id returned by get. */
  id: string
  /** Whole-number replacement value in the setting's unit. */
  value: number
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The requested value is not a whole number within the setting's bounds. */
    'timeoutSettings/invalid': Record<string, never>
    /** The active profile cannot address the requested timeout setting. */
    'timeoutSettings/unavailable': Record<string, never>
    /** The configuration editor rejected or failed the write. */
    'timeoutSettings/save-failed': Record<string, never>
  }
}

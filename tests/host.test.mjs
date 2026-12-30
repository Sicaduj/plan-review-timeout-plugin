import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { apply, PlanReviewTimeoutController } from '../lib/index.js'
import { TIMEOUT_DEFINITIONS } from '../lib/types/timeout.js'

const contexts = []
afterEach(async () => { await Promise.all(contexts.splice(0).map(ctx => ctx.fiber.dispose())) })

const ENTRY_ID = 'plan-review-timeout'
const PACKAGE_NAME = '@deepseek-ai/dsh-experimental-plan-review-timeout'
const PRESET_PACKAGE = '@deepseek-ai/dsh-agent-preset'
const ASK_USER_PACKAGE = '@deepseek-ai/dsh-tool-ask-user'
const FS_SEARCH_PACKAGE = '@deepseek-ai/dsh-tool-fs-search'
const JOBS_PACKAGE = '@deepseek-ai/dsh-tool-jobs'
const MCP_SERVER_PACKAGE = '@deepseek-ai/dsh-mcp-manager/server'
const WORKSPACE_FILES_PACKAGE = '@deepseek-ai/dsh-api-workspace-files'
const PLUGIN_MANAGER_PACKAGE = '@deepseek-ai/dsh-plugin-manager'
const PLUGIN_MARKET_PACKAGE = '@deepseek-ai/dsh-plugin-market'

function standardEntries(options = {}) {
  return [
    { id: ENTRY_ID, name: PACKAGE_NAME, config: { timeoutMs: options.timeoutMs ?? 120000 } },
    {
      id: 'pwsh-sandbox', name: '@deepseek-ai/dsh-pwsh-sandbox',
      config: { timeoutMs: 600000, maxTimeoutMs: 600000, graceMs: 3000 },
    },
    {
      id: 'bash-sandbox', name: '@deepseek-ai/dsh-bash-sandbox',
      config: { timeoutMs: 60000, maxTimeoutMs: 600000, graceMs: 3000 }, disabled: true,
    },
    {
      id: 'ptc-runtime', name: '@deepseek-ai/dsh-ptc-runtime-node',
      config: { timeoutMs: 120000, maxTimeoutMs: 600000, stopGraceMs: 3000, graceMs: 3000 },
    },
    {
      id: 'preset-standard', name: PRESET_PACKAGE,
      config: {
        id: 'standard',
        order: 1,
        marker: { __jsExpr: "process.platform === 'win32'" },
        plugins: [
          { id: 'tool-ask-user', name: ASK_USER_PACKAGE },
          { id: 'tool-fs-search', name: FS_SEARCH_PACKAGE, config: { sampleOverCapGlobResults: false } },
          { id: 'tool-jobs', name: JOBS_PACKAGE },
        ],
      },
    },
    {
      id: 'preset-ptc', name: PRESET_PACKAGE,
      config: {
        id: 'ptc',
        order: 2,
        plugins: [
          { id: 'tool-ask-user', name: ASK_USER_PACKAGE, config: {} },
          { id: 'tool-fs-search', name: FS_SEARCH_PACKAGE },
          {
            id: 'delegation', name: 'cordis:group', group: true,
            config: [{ id: 'tool-jobs', name: JOBS_PACKAGE, config: { maxWaitTimeoutMs: 600000 } }],
          },
        ],
      },
    },
    {
      id: 'mcp-server-rea', name: MCP_SERVER_PACKAGE,
      config: { serverName: 'rea', transport: 'stdio', command: 'node', args: ['mcp'] },
    },
    {
      id: 'mcp-server-cua-driver', name: MCP_SERVER_PACKAGE,
      config: { serverName: 'cua-driver', transport: 'stdio', command: 'node' },
    },
    { id: 'workspace-files', name: WORKSPACE_FILES_PACKAGE, config: {} },
    { id: 'plugin-manager', name: PLUGIN_MANAGER_PACKAGE, config: {} },
    ...(options.withPluginMarket === false
      ? []
      : [{ id: 'plugin-market', name: PLUGIN_MARKET_PACKAGE, config: {} }]),
  ]
}

function fixture(options = {}) {
  const ctx = new Context()
  contexts.push(ctx)
  const entries = new Map()
  const specs = options.entries ?? standardEntries(options)
  for (const spec of specs) {
    const config = structuredClone(spec.config ?? {})
    const entry = {
      options: { id: spec.id, name: spec.name, config },
      ...(spec.disabled === true
        ? { disabled: true }
        : { fiber: { isReady: true, effectiveConfig: structuredClone(config) } }),
    }
    entries.set(spec.id, entry)
  }
  const edits = []
  const state = { failedRead: false, edited: false }
  const editor = {
    entries: () => {
      if (options.failReadAfterEdit === true && state.edited) throw new Error('entries unavailable')
      return [...entries.values()]
    },
    configuration: () => {
      if (options.configurationError === true) throw new Error('configuration unavailable')
      return [...entries.values()].map(entry => ({
        entry,
        inherited: structuredClone(entry.inherited ?? {}),
        override: structuredClone(entry.options.config ?? {}),
        inserted: false,
      }))
    },
    edit: async (candidate, change) => {
      if (options.editError !== undefined) throw options.editError
      const entry = entries.get(candidate.options.id) ?? candidate
      const before = structuredClone(entry.options.config ?? {})
      const inherited = structuredClone(entry.inherited ?? {})
      const next = change(before, inherited)
      entry.options.config = structuredClone(next)
      if (entry.fiber !== undefined) entry.fiber.effectiveConfig = structuredClone(next)
      edits.push({ id: entry.options.id, before, after: structuredClone(next) })
      state.edited = true
      if (options.failReadAfterEdit === true) state.failedRead = true
    },
  }
  ctx.provide('configEditor', editor)
  ctx.provide('tools', { register: () => () => {} })
  const controller = new PlanReviewTimeoutController(ctx, { timeoutMs: options.timeoutMs ?? 120000 })
  return { controller, ctx, editor, entries, edits, state }
}

const signal = () => new AbortController().signal
const findSetting = (snapshot, idOrKind) =>
  snapshot.settings.find(setting => setting.id === idOrKind || setting.kind === idOrKind)

function exitExec(upstream) {
  const calls = { concludeTurn: 0, swapped: [] }
  const exec = {
    name: 'exit_plan_mode',
    arguments: {},
    signal: upstream,
    concludeTurn() { calls.concludeTurn++ },
  }
  return { exec, calls }
}

const ABORT_RESULT = {
  isError: true,
  content: [{ type: 'text', text: 'Error: ask_user_question was cancelled' }],
  error: { message: 'ask_user_question was cancelled', info: { name: 'UserQuestionError', code: 'ASK_ABORTED' } },
}

describe('Host timeout catalog', () => {
  it('lists all selected timeout settings with bounds, defaults, units, and effective values', () => {
    const b = fixture()
    const snapshot = b.controller.get(signal())
    const kinds = snapshot.settings.map(setting => setting.kind)
    for (const definition of TIMEOUT_DEFINITIONS) assert.ok(kinds.includes(definition.kind), definition.kind)
    assert.equal(snapshot.settings.filter(setting => setting.kind === 'mcp-tool-call-timeout').length, 2)
    assert.equal(findSetting(snapshot, 'plan-review').value, 120000)
    assert.equal(findSetting(snapshot, 'shell-timeout').value, 600000)
    assert.equal(findSetting(snapshot, 'shell-grace').value, 3000)
    assert.equal(findSetting(snapshot, 'ptc-stop-grace').value, 3000)
    assert.equal(findSetting(snapshot, 'ptc-termination-grace').value, 3000)
    const ask = findSetting(snapshot, 'ask-user-timeout')
    assert.equal(ask.value, 120)
    assert.equal(ask.unit, 'seconds')
    assert.equal(ask.minValue, 1)
    assert.equal(ask.maxValue, 2147483)
    assert.equal(ask.allowUnlimited, true)
    assert.equal(findSetting(snapshot, 'fs-search-timeout').value, 30000)
    assert.equal(findSetting(snapshot, 'fs-search-grace').value, 3000)
    assert.equal(findSetting(snapshot, 'jobs-wait-timeout').value, 30000)
    assert.equal(findSetting(snapshot, 'jobs-max-wait-timeout').value, 600000)
    const mcp = snapshot.settings.find(setting => setting.id === 'mcp:mcp-server-rea:toolCallTimeoutMs')
    assert.equal(mcp.detail, 'rea')
    assert.equal(mcp.value, 60000)
    assert.equal(snapshot.settings.find(setting => setting.id === 'mcp:mcp-server-rea:startupTimeoutMs').value, 30000)
    assert.equal(snapshot.settings.find(setting => setting.id === 'mcp:mcp-server-rea:closeTimeoutMs').value, 5000)
    assert.equal(findSetting(snapshot, 'workspace-files-timeout').value, 30000)
    assert.equal(findSetting(snapshot, 'plugin-manager-inspect-timeout').value, 20000)
    assert.equal(findSetting(snapshot, 'plugin-manager-inspect-timeout').minValue, 1000)
    assert.equal(findSetting(snapshot, 'plugin-market-fetch-timeout').value, 15000)
    for (const setting of snapshot.settings) {
      assert.equal(setting.confirmation, 'confirmed')
      assert.ok(setting.maxValue >= setting.minValue)
      assert.ok(setting.defaultValue >= setting.minValue && setting.defaultValue <= setting.maxValue)
    }
  })

  it('marks a setting unavailable when its owning row is absent and rejects writes to it', () => {
    const b = fixture({ withPluginMarket: false })
    const snapshot = b.controller.get(signal())
    const market = findSetting(snapshot, 'plugin-market-fetch-timeout')
    assert.equal(market.available, false)
    assert.match(market.unavailableReason, /plugin-market/)
    assert.equal(market.value, 15000)
    assert.rejects(b.controller.set({ id: market.id, value: 20000 }, signal()), error =>
      error.code === 'timeoutSettings/unavailable')
    assert.equal(b.edits.length, 0)
  })

  it('treats a row whose Cordis fiber is not ready as inactive', async () => {
    const b = fixture()
    b.entries.get('plugin-market').fiber.isReady = false
    const market = findSetting(b.controller.get(signal()), 'plugin-market-fetch-timeout')
    assert.equal(market.available, false)
    assert.match(market.unavailableReason, /plugin-market/)
    await assert.rejects(b.controller.set({ id: market.id, value: 20000 }, signal()), error =>
      error.code === 'timeoutSettings/unavailable')
    assert.equal(b.edits.length, 0)
  })

  it('updates shell settings on the active row and preserves sibling fields', async () => {
    const b = fixture()
    const result = await b.controller.set({ id: 'shell-timeout', value: 900000 }, signal())
    assert.equal(result.value, 900000)
    assert.equal(result.confirmation, 'confirmed')
    const row = b.entries.get('pwsh-sandbox')
    assert.deepEqual(row.options.config, { timeoutMs: 900000, maxTimeoutMs: 600000, graceMs: 3000 })
    assert.deepEqual(b.entries.get('bash-sandbox').options.config,
      { timeoutMs: 60000, maxTimeoutMs: 600000, graceMs: 3000 })
  })

  it('updates PTC timeout, maximum, stop grace, and termination grace fields', async () => {
    const b = fixture()
    for (const [id, field, value] of [
      ['ptc-timeout', 'timeoutMs', 45000],
      ['ptc-max-timeout', 'maxTimeoutMs', 900000],
      ['ptc-stop-grace', 'stopGraceMs', 1500],
      ['ptc-termination-grace', 'graceMs', 2500],
    ]) {
      const result = await b.controller.set({ id, value }, signal())
      assert.equal(result.value, value)
      assert.equal(b.entries.get('ptc-runtime').options.config[field], value)
    }
    assert.deepEqual(b.entries.get('ptc-runtime').options.config,
      { timeoutMs: 45000, maxTimeoutMs: 900000, stopGraceMs: 1500, graceMs: 2500 })
  })

  it('writes preset-scoped tool settings across matching presets and preserves nested config and JS expressions', async () => {
    const b = fixture()
    await b.controller.set({ id: 'ask-user-timeout', value: -1 }, signal())
    for (const presetId of ['preset-standard', 'preset-ptc']) {
      const plugins = b.entries.get(presetId).options.config.plugins
      const ask = JSON.stringify(plugins).includes('"mode":"timed"')
      assert.equal(ask, true)
    }
    const standard = b.entries.get('preset-standard').options.config
    assert.deepEqual(standard.marker, { __jsExpr: "process.platform === 'win32'" })
    const askRow = standard.plugins.find(row => row.name === ASK_USER_PACKAGE)
    assert.deepEqual(askRow.config, { mode: 'timed', timeout: -1 })

    await b.controller.set({ id: 'fs-search-timeout', value: 45000 }, signal())
    await b.controller.set({ id: 'fs-search-grace', value: 1200 }, signal())
    assert.deepEqual(b.entries.get('preset-standard').options.config.plugins
      .find(row => row.name === FS_SEARCH_PACKAGE).config,
      { sampleOverCapGlobResults: false, timeoutMs: 45000, graceMs: 1200 })
    assert.deepEqual(b.entries.get('preset-ptc').options.config.plugins
      .find(row => row.name === FS_SEARCH_PACKAGE).config,
      { timeoutMs: 45000, graceMs: 1200 })

    await b.controller.set({ id: 'jobs-wait-timeout', value: 40000 }, signal())
    await b.controller.set({ id: 'jobs-max-wait-timeout', value: 500000 }, signal())
    const standardJobs = b.entries.get('preset-standard').options.config.plugins
      .find(row => row.name === JOBS_PACKAGE)
    assert.deepEqual(standardJobs.config, { waitTimeoutMs: 40000, maxWaitTimeoutMs: 500000 })
    const group = b.entries.get('preset-ptc').options.config.plugins.find(row => row.group === true)
    assert.deepEqual(group.config[0].config, { maxWaitTimeoutMs: 500000, waitTimeoutMs: 40000 })
  })

  it('writes MCP timeouts on each server row and keeps server configuration', async () => {
    const b = fixture()
    const id = 'mcp:mcp-server-rea:toolCallTimeoutMs'
    const result = await b.controller.set({ id, value: 120000 }, signal())
    assert.equal(result.value, 120000)
    const config = b.entries.get('mcp-server-rea').options.config
    assert.equal(config.toolCallTimeoutMs, 120000)
    assert.equal(config.serverName, 'rea')
    assert.equal(config.command, 'node')
    assert.deepEqual(config.args, ['mcp'])
    await b.controller.set({ id: 'mcp:mcp-server-rea:startupTimeoutMs', value: 60000 }, signal())
    await b.controller.set({ id: 'mcp:mcp-server-rea:closeTimeoutMs', value: 8000 }, signal())
    assert.equal(b.entries.get('mcp-server-rea').options.config.startupTimeoutMs, 60000)
    assert.equal(b.entries.get('mcp-server-rea').options.config.closeTimeoutMs, 8000)
    assert.equal(b.entries.get('mcp-server-cua-driver').options.config.toolCallTimeoutMs, undefined)
  })

  it('updates workspace, plugin manager, and plugin market timeouts', async () => {
    const b = fixture()
    for (const [id, rowId, field, value] of [
      ['workspace-files-timeout', 'workspace-files', 'timeoutMs', 45000],
      ['plugin-manager-inspect-timeout', 'plugin-manager', 'inspectTimeoutMs', 30000],
      ['plugin-market-fetch-timeout', 'plugin-market', 'fetchTimeoutMs', 25000],
    ]) {
      const result = await b.controller.set({ id, value }, signal())
      assert.equal(result.value, value)
      assert.equal(b.entries.get(rowId).options.config[field], value)
    }
  })

  it('accepts exact bounds and rejects invalid values without editing', async () => {
    const b = fixture()
    for (const definition of TIMEOUT_DEFINITIONS) {
      const setting = findSetting(b.controller.get(signal()), definition.kind)
      if (setting.available) {
        assert.equal((await b.controller.set({ id: setting.id, value: setting.minValue }, signal())).value, setting.minValue)
        assert.equal((await b.controller.set({ id: setting.id, value: setting.maxValue }, signal())).value, setting.maxValue)
      }
    }
    const before = b.edits.length
    const ask = findSetting(b.controller.get(signal()), 'ask-user-timeout')
    assert.equal((await b.controller.set({ id: ask.id, value: -1 }, signal())).value, -1)
    const afterAsk = b.edits.length
    assert.ok(afterAsk > before)
    for (const [id, value] of [
      ['plan-review', 9999], ['plan-review', 2147483648], ['shell-timeout', 0],
      ['shell-timeout', 1.5], ['ask-user-timeout', 0], ['ask-user-timeout', 2147484],
      ['plugin-manager-inspect-timeout', 999],
    ]) {
      await assert.rejects(b.controller.set({ id, value }, signal()), error =>
        error.code === 'timeoutSettings/invalid'
        && /milliseconds|seconds/.test(error.message))
    }
    await assert.rejects(b.controller.set({ id: 'unknown-setting', value: 1000 }, signal()), error =>
      error.code === 'timeoutSettings/invalid')
    assert.equal(b.edits.length, afterAsk)
  })

  it('reports committed-but-unconfirmed when the fresh confirmation read fails', async () => {
    const b = fixture({ failReadAfterEdit: true })
    const result = await b.controller.set({ id: 'shell-timeout', value: 45000 }, signal())
    assert.equal(result.confirmation, 'unconfirmed')
    assert.equal(result.value, 45000)
    assert.match(result.confirmationError, /entries unavailable/)
    assert.equal(b.entries.get('pwsh-sandbox').options.config.timeoutMs, 45000)
  })

  it('surfaces editor failure and never reports success', async () => {
    const b = fixture({ editError: new Error('read-only profile') })
    await assert.rejects(b.controller.set({ id: 'shell-timeout', value: 60000 }, signal()), error =>
      error.code === 'timeoutSettings/save-failed' && error.message.includes('read-only profile'))
    assert.equal(b.edits.length, 0)
  })

  it('honors cancellation before a write', async () => {
    const b = fixture()
    await assert.rejects(
      b.controller.set({ id: 'shell-timeout', value: 60000 }, AbortSignal.abort(new Error('cancelled'))),
      /cancelled/,
    )
    assert.equal(b.edits.length, 0)
  })
})

describe('Plan-review deadline wrapper', () => {
  it('delegates every other tool unchanged without swapping its signal', async () => {
    const b = fixture({ timeoutMs: 25 })
    const upstream = signal()
    const expected = { isError: false, value: { approved: true }, content: [] }
    const result = await ctx_dispatch(b, { name: 'read', signal: upstream }, async () => expected)
    assert.equal(result, expected)
  })

  it('returns the delegated result unchanged and restores the caller signal when answered before the deadline', async () => {
    const b = fixture({ timeoutMs: 60000 })
    const upstream = signal()
    const { exec, calls } = exitExec(upstream)
    const approved = { isError: false, value: { approved: true }, content: [{ type: 'text', text: 'Plan approved' }] }
    const result = await ctx_dispatch(b, exec, async () => approved)
    assert.equal(result, approved)
    assert.equal(exec.signal, upstream)
    assert.equal(calls.concludeTurn, 0)
  })

  it('settles an expired review like a dismissal and concludes the turn', async () => {
    const b = fixture({ timeoutMs: 25 })
    const upstream = signal()
    const { exec, calls } = exitExec(upstream)
    const result = await ctx_dispatch(b, exec, () => new Promise((resolve) => {
      exec.signal.addEventListener('abort', () => { resolve(ABORT_RESULT) }, { once: true })
    }))
    assert.equal(result.isError, false)
    assert.deepEqual(result.value, { approved: false })
    assert.equal(result.content.length, 1)
    assert.ok(result.content[0].text.includes('The review wait expired after 25ms'))
    assert.ok(result.content[0].text.includes('plan mode remains active'))
    assert.equal(calls.concludeTurn, 1)
    assert.equal(exec.signal, upstream)
  })

  it('prefers the live configured duration over the loaded configuration', async () => {
    const b = fixture({ timeoutMs: 600000 })
    b.entries.get(ENTRY_ID).fiber.effectiveConfig.timeoutMs = 25
    const upstream = signal()
    const { exec } = exitExec(upstream)
    const result = await ctx_dispatch(b, exec, () => new Promise((resolve) => {
      exec.signal.addEventListener('abort', () => { resolve(ABORT_RESULT) }, { once: true })
    }))
    assert.ok(result.content[0].text.includes('expired after 25ms'))
  })

  it('falls back to the loaded duration when the configuration row is unreadable', async () => {
    const b = fixture({ timeoutMs: 25, configurationError: true })
    const upstream = signal()
    const { exec } = exitExec(upstream)
    const result = await ctx_dispatch(b, exec, () => new Promise((resolve) => {
      exec.signal.addEventListener('abort', () => { resolve(ABORT_RESULT) }, { once: true })
    }))
    assert.ok(result.content[0].text.includes('expired after 25ms'))
  })
})

function ctx_dispatch(b, exec, next) {
  return b.ctx.waterfall('tools/execute', exec, next)
}

describe('Cordis 4.3 compatibility', () => {
  it('constructs the Remote service through the current root-symbol Context', () => {
    const ctx = new Context()
    contexts.push(ctx)
    ctx.provide('configEditor', { entries: () => [], configuration: () => [] })
    ctx.provide('tools', { register: () => () => {} })
    apply(ctx, { timeoutMs: 120000 })
    assert.equal(Object.hasOwn(ctx, 'root'), false)
    assert.ok(Reflect.get(ctx, 'planReviewTimeout'))
  })
})

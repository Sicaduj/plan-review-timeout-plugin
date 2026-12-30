import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'

const root = join(import.meta.dirname, '..')
const read = path => readFileSync(join(root, path), 'utf8')
const manifest = JSON.parse(read('package.json'))
const client = read('lib/client.js')
const host = read('lib/index.js')
const hostRemote = read('lib/typert.host.js')

describe('standalone bundle artifacts', () => {
  it('declares the market-eligible package, real bundle patch, display resources, and built exports', () => {
    assert.equal(manifest.name, '@deepseek-ai/dsh-experimental-plan-review-timeout')
    assert.notEqual(manifest.private, true)
    assert.equal(manifest.version, '1.4.0')
    assert.equal(manifest.engines.dsh, '^0.4.1-alpha.1')
    assert.equal(manifest.repository.url, 'git+https://github.com/Sicaduj/plan-review-timeout-plugin.git')
    assert.ok(manifest.homepage.startsWith('https://'))
    assert.ok(manifest.keywords.includes('exit-plan-mode'))
    assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
    assert.equal(manifest.dsh.client.platform, 'web')
    assert.equal(manifest.exports['./icon'], './icon.svg')
    for (const subpath of ['.', './client', './remote', './typert', './types']) {
      assert.ok(manifest.exports[subpath], `missing export ${subpath}`)
      const target = manifest.exports[subpath].default
      if (target !== undefined) assert.ok(statSync(join(root, target)).isFile(), target)
    }
    for (const locale of ['en', 'zh']) {
      const metadata = JSON.parse(read(`locale/${locale}.json`))
      assert.ok(metadata.meta.title.length > 0)
      assert.ok(metadata.meta.description.length > 0)
    }
  })

  it('inserts only the intended Host+Client package row with its default timeout', () => {
    assert.equal(read('cordis.patch.yml'),
      "- insert:\n    - id: plan-review-timeout\n      name: '@deepseek-ai/dsh-experimental-plan-review-timeout'\n      config:\n        timeoutMs: 120000\n")
  })

  it('ships a small original SVG without external resources or script', () => {
    const icon = read('icon.svg')
    assert.ok(icon.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'))
    assert.ok(icon.includes('viewBox="0 0 64 64"'))
    assert.ok(!/(?:<script|href=|xlink:href=)/.test(icon))
    assert.ok(statSync(join(root, 'icon.svg')).size <= 256 * 1024)
  })

  it('emits the expected module-loader id and only allowed browser module requests', () => {
    assert.ok(client.includes('window.__ModuleLoader__.load('))
    assert.ok(client.includes('@deepseek-ai/dsh-experimental-plan-review-timeout'))
    const requests = [...client.matchAll(/\brequire\("([^"]+)"\)/g)].map(match => match[1]).sort()
    assert.deepEqual(requests, ['@deepseek-ai/dsh-client-store', 'react', 'react/jsx-runtime', 'zod'])
    assert.ok(client.includes('meta:()=>({stylesheets:'))
    assert.ok(client.includes('"src/client/PlanReviewTimeoutCard.module.css":{text:context=>'))
    assert.ok(client.includes('ctx.remote.$mount'))
    assert.ok(client.includes('remote.planReviewTimeout'))
    assert.ok(client.includes('remote:planReviewTimeout'))
    assert.ok(read('src/client/mount.ts').includes("'remote:planReviewTimeout'"))
    assert.ok(!read('src/client/mount.ts').includes("'remote.planReviewTimeout'"))
    assert.ok(client.includes('plugins.item'))
  })

  it('generates matching get/set Remote descriptors and strict request codecs', () => {
    assert.ok(hostRemote.includes("'planReviewTimeout/get'"))
    assert.ok(hostRemote.includes("'planReviewTimeout/set'"))
    assert.ok(hostRemote.includes("service: 'planReviewTimeout'"))
    assert.ok(hostRemote.includes('strictObject'))
    assert.ok(hostRemote.includes("'confirmation'"))
    assert.ok(hostRemote.includes("'unconfirmed'"))
    assert.ok(hostRemote.includes('SetTimeoutSettingRequest'))
    assert.ok(hostRemote.includes('TimeoutSettingsSnapshot'))
    const declarations = read('lib/typert.remote-client.d.ts')
    assert.ok(declarations.includes("'planReviewTimeout': TypertRemoteNamespace$"))
    assert.ok(declarations.includes('get: (signal?: AbortSignal)'))
    assert.ok(declarations.includes('set: (request: SetTimeoutSettingRequest'))
    assert.ok(declarations.includes("import type { SetTimeoutSettingRequest, TimeoutSettingSnapshot, TimeoutSettingsSnapshot } from '@deepseek-ai/dsh-experimental-plan-review-timeout/types'"))
  })

  it('ships descriptions, ranges, and defaults for every timeout in both locales', () => {
    for (const text of [
      'Timeout settings',
      'Shell command timeout',
      'PTC execution timeout',
      'Ask-user timeout',
      'File search timeout',
      'MCP tool call timeout',
      'Workspace file search timeout',
      'Plugin manager inspect timeout',
      'Plugin market fetch timeout',
      'Default deadline for shell commands run by the bash or pwsh sandbox when a call does not specify its own timeout.',
      'Upper bound for any shell command timeout request; larger per-call timeouts are capped to this value.',
      'Time a timed-out shell process receives between SIGTERM and SIGKILL before it is forcibly terminated.',
      'Foreground wait for ask_user_question before automatic continuation. Saving this setting enables timed mode in agent presets; -1 waits without a timeout.',
      'Deadline for grep and glob workspace searches across active agent presets.',
      'Per-call timeout for tool and resource requests sent to this MCP server.',
      'Range: {min}–{max} {unit} · Default: {default} {unit}',
      'Range: 1–{max} {unit}, or -1 for unlimited · Default: {default} {unit}',
      'Enter a whole number from {min} to {max} {unit}.',
      'Enter a whole number from 1 to {max} {unit}, or -1 for unlimited.',
      '超时设置',
      '范围：{min}–{max} {unit} · 默认值：{default} {unit}',
    ]) assert.ok(client.includes(text), `missing built UI behavior/copy: ${text}`)
  })

  it('defines a label, description, and bounds for every exposed timeout kind', () => {
    const localeSource = read('src/client/locales.ts')
    for (const key of [
      'kindPlanReviewLabel', 'kindPlanReviewDescription',
      'kindShellTimeoutLabel', 'kindShellTimeoutDescription',
      'kindShellMaxTimeoutLabel', 'kindShellMaxTimeoutDescription',
      'kindShellGraceLabel', 'kindShellGraceDescription',
      'kindPtcTimeoutLabel', 'kindPtcTimeoutDescription',
      'kindPtcMaxTimeoutLabel', 'kindPtcMaxTimeoutDescription',
      'kindPtcStopGraceLabel', 'kindPtcStopGraceDescription',
      'kindPtcTerminationGraceLabel', 'kindPtcTerminationGraceDescription',
      'kindAskUserTimeoutLabel', 'kindAskUserTimeoutDescription',
      'kindFsSearchTimeoutLabel', 'kindFsSearchTimeoutDescription',
      'kindFsSearchGraceLabel', 'kindFsSearchGraceDescription',
      'kindJobsWaitTimeoutLabel', 'kindJobsWaitTimeoutDescription',
      'kindJobsMaxWaitTimeoutLabel', 'kindJobsMaxWaitTimeoutDescription',
      'kindMcpToolCallTimeoutLabel', 'kindMcpToolCallTimeoutDescription',
      'kindMcpStartupTimeoutLabel', 'kindMcpStartupTimeoutDescription',
      'kindMcpCloseTimeoutLabel', 'kindMcpCloseTimeoutDescription',
      'kindWorkspaceFilesTimeoutLabel', 'kindWorkspaceFilesTimeoutDescription',
      'kindPluginManagerInspectTimeoutLabel', 'kindPluginManagerInspectTimeoutDescription',
      'kindPluginMarketFetchTimeoutLabel', 'kindPluginMarketFetchTimeoutDescription',
    ]) {
      const occurrences = localeSource.split(key).length - 1
      assert.ok(occurrences >= 3, `expected English, Chinese, and mapping entries for ${key}`)
    }
    const timeoutSource = read('src/timeout.ts')
    for (const kind of [
      'plan-review', 'shell-timeout', 'shell-max-timeout', 'shell-grace',
      'ptc-timeout', 'ptc-max-timeout', 'ptc-stop-grace', 'ptc-termination-grace',
      'ask-user-timeout', 'fs-search-timeout', 'fs-search-grace',
      'jobs-wait-timeout', 'jobs-max-wait-timeout',
      'mcp-tool-call-timeout', 'mcp-startup-timeout', 'mcp-close-timeout',
      'workspace-files-timeout', 'plugin-manager-inspect-timeout', 'plugin-market-fetch-timeout',
    ]) assert.ok(timeoutSource.includes(`kind: '${kind}'`), kind)
    for (const kind of [
      'plan-review', 'shell-timeout', 'shell-max-timeout', 'shell-grace',
      'ptc-timeout', 'ptc-max-timeout', 'ptc-stop-grace', 'ptc-termination-grace',
      'ask-user-timeout', 'fs-search-timeout', 'fs-search-grace',
      'jobs-wait-timeout', 'jobs-max-wait-timeout',
      'mcp-tool-call-timeout', 'mcp-startup-timeout', 'mcp-close-timeout',
      'workspace-files-timeout', 'plugin-manager-inspect-timeout', 'plugin-market-fetch-timeout',
    ]) assert.ok(localeSource.includes(`'${kind}': { label:`), kind)
  })

  it('ships read ordering and committed-unconfirmed guards in the rebuilt browser output', () => {
    assert.ok(client.includes('readGeneration'))
    assert.ok(client.includes('generation!==this.readGeneration'))
    assert.ok(client.includes('confirmationIssue'))
    assert.ok(client.includes('view.confirmation'))
    assert.ok(client.includes('unconfirmed'))
    assert.ok(client.includes('timeoutSettings/save-failed'))
    assert.ok(client.includes('The write outcome is unknown.'))
    assert.ok(client.includes('The write was committed, but the effective value could not be confirmed.'))
    assert.ok(client.includes('Refresh before another write.'))
    assert.ok(client.includes('minValue'))
    assert.ok(client.includes('maxValue'))
    assert.ok(client.includes('defaultValue'))
  })

  it('registers a first-class settings-options entry beside the Plugins card', () => {
    assert.ok(client.includes('settings.section'))
    assert.ok(client.includes('settings.section.icon'))
    assert.ok(client.includes('PlanReviewTimeoutSection'))
    assert.ok(client.includes('PlanReviewTimeoutSectionIcon'))
    assert.ok(client.includes('PlanReviewTimeoutPanel'))
    assert.ok(client.includes('nav:`Timeouts`') || client.includes('nav:"Timeouts"'))
    assert.ok(client.includes('viewBox:'))
    const registrations = [...client.matchAll(/id:`plan-review-timeout`/g)].length + [...client.matchAll(/id:"plan-review-timeout"/g)].length
    assert.ok(registrations >= 2, 'section id must be shared by the composition and its icon')
  })

  it('ships the namespace plugin form so apply runs before the Remote service', () => {
    assert.ok(host.includes('export { Config,'))
    assert.ok(!host.includes('as default'))
    assert.ok(host.includes('apply'))
    assert.ok(host.includes('inject'))
  })

  it('ships the plan-review deadline wrapper and its dismissal outcome', () => {
    assert.ok(host.includes('"exit_plan_mode"'))
    assert.ok(host.includes('"PLAN_REVIEW_TIMEOUT"'))
    assert.ok(host.includes('deadline(exec.signal, timeoutMs, PLAN_REVIEW_TIMEOUT)'))
    assert.ok(host.includes('timeoutOf(d.signal, "PLAN_REVIEW_TIMEOUT")'))
    assert.ok(host.includes('exec.concludeTurn()'))
    assert.ok(host.includes('approved: false'))
    assert.ok(host.includes('The review wait expired after'))
    assert.ok(host.includes('Do not present the plan again until the user asks'))
    assert.ok(host.includes('timeoutSettings/invalid'))
    assert.ok(host.includes('timeoutSettings/unavailable'))
    assert.ok(host.includes('timeoutSettings/save-failed'))
    assert.ok(host.includes('2147483647'))
    assert.ok(host.includes('mcp-manager/server'))
    assert.ok(host.includes('dsh-agent-preset'))
    assert.ok(host.includes('tool-ask-user'))
    assert.ok(host.includes('tool-fs-search'))
    assert.ok(host.includes('tool-jobs'))
    assert.ok(host.includes('workspace-files'))
    assert.ok(host.includes('plugin-market'))
  })

  it('enforces the disclosed bounds in the shared Host and Client logic', () => {
    const timeout = read('lib/types/timeout.js')
    assert.ok(timeout.includes('DEFAULT_PLAN_REVIEW_TIMEOUT_MS'))
    assert.ok(timeout.includes('TIMEOUT_DEFINITIONS'))
    assert.ok(timeout.includes('shell-timeout'))
    assert.ok(timeout.includes('plugin-market-fetch-timeout'))
    assert.ok(timeout.includes('ask-user-timeout'))
    assert.ok(read('src/timeout.ts').includes('10_000'))
    assert.ok(read('src/timeout.ts').includes('2_147_483_647'))
  })

  it('uses theme tokens rather than literal colors in component styles', () => {
    const css = read('src/client/PlanReviewTimeoutCard.module.css')
    assert.ok(!/(?:#[\da-f]{3,8}\b|\brgba?\(|:\s*(?:white|black)\b)/i.test(css))
    for (const token of ['--dsw-alias-bg-base', '--dsw-alias-bg-overlay', '--dsw-alias-border-l2', '--dsw-alias-label-primary', '--dsw-alias-state-error-primary']) {
      assert.ok(css.includes(`var(${token})`), token)
    }
  })
})

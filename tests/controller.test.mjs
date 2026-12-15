import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { PlanReviewTimeoutController } from '../lib/types/client/controller.js'
import { parseTimeoutDraft, timeoutDefinition } from '../lib/types/timeout.js'

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function view(kind, value, overrides = {}) {
  const definition = timeoutDefinition(kind)
  return {
    id: overrides.id ?? kind,
    kind,
    group: definition.group,
    ...(overrides.detail === undefined ? {} : { detail: overrides.detail }),
    value,
    unit: definition.unit,
    defaultValue: definition.defaultValue,
    minValue: definition.minValue,
    maxValue: definition.maxValue,
    ...(definition.allowUnlimited === true ? { allowUnlimited: true } : {}),
    available: overrides.available ?? true,
    ...(overrides.unavailableReason === undefined ? {} : { unavailableReason: overrides.unavailableReason }),
    confirmation: 'confirmed',
  }
}

function remoteFixture(settings = [
  view('shell-timeout', 600000),
  view('ask-user-timeout', 120),
  view('fs-search-timeout', 30000),
]) {
  const calls = { get: [], set: [] }
  const current = settings.map(item => ({ ...item }))
  const remote = {
    get: async signal => { calls.get.push(signal); return { ok: true, value: { settings: current.map(item => ({ ...item })) } } },
    set: async (request, signal) => {
      calls.set.push([request, signal])
      const item = current.find(candidate => candidate.id === request.id)
      if (item !== undefined) item.value = request.value
      return { ok: true, value: { ...(item ?? view('shell-timeout', request.value)), id: request.id, value: request.value, confirmation: 'confirmed' } }
    },
  }
  return { remote, calls }
}

describe('Client timeout catalog controller', () => {
  it('publishes loading before adopting authoritative values and bounds', async () => {
    const b = remoteFixture()
    const controller = new PlanReviewTimeoutController(b.remote)
    const face = controller.inject()
    assert.equal(face.hooks.planReviewTimeout.getSnapshot().load.kind, 'loading')
    await controller.load()
    const state = face.hooks.planReviewTimeout.getSnapshot()
    assert.equal(state.load.kind, 'ready')
    assert.deepEqual(state.order, ['shell-timeout', 'ask-user-timeout', 'fs-search-timeout'])
    assert.equal(state.settings['shell-timeout'].read ?? state.settings['shell-timeout'].value, 600000)
    assert.equal(state.settings['shell-timeout'].draft, '600000')
    assert.equal(state.settings['shell-timeout'].minValue, 1)
    assert.equal(state.settings['shell-timeout'].maxValue, 2147483647)
    assert.equal(state.settings['ask-user-timeout'].unit, 'seconds')
    assert.equal(state.settings['ask-user-timeout'].allowUnlimited, true)
    assert.equal(b.calls.get.length, 1)
    await controller.dispose()
  })

  it('stages Reset to the setting default without writing and saves only on explicit Save', async () => {
    const b = remoteFixture()
    const controller = new PlanReviewTimeoutController(b.remote)
    const face = controller.inject()
    await controller.load()
    face.reset('shell-timeout')
    let state = face.hooks.planReviewTimeout.getSnapshot()
    assert.equal(state.settings['shell-timeout'].draft, '120000')
    assert.equal(state.settings['shell-timeout'].resetStaged, true)
    assert.equal(b.calls.set.length, 0)
    await face.save('shell-timeout')
    assert.deepEqual(b.calls.set.map(call => call[0]), [{ id: 'shell-timeout', value: 120000 }])
    state = face.hooks.planReviewTimeout.getSnapshot()
    assert.equal(state.settings['shell-timeout'].saved, true)
    assert.equal(state.settings['shell-timeout'].saving, false)
    assert.equal(state.settings['fs-search-timeout'].draft, '30000')
    await controller.dispose()
  })

  it('does not claim a reset needs saving when the value is already the default', async () => {
    const b = remoteFixture([view('shell-timeout', 120000)])
    const controller = new PlanReviewTimeoutController(b.remote)
    const face = controller.inject()
    await controller.load()
    face.edit('shell-timeout', '600000')
    face.reset('shell-timeout')
    assert.equal(face.hooks.planReviewTimeout.getSnapshot().settings['shell-timeout'].resetStaged, false)
    await face.save('shell-timeout')
    assert.equal(b.calls.set.length, 0)
    await controller.dispose()
  })

  it('shows saving while the write is pending and publishes success only after acceptance', async () => {
    const b = remoteFixture([view('shell-timeout', 120000)])
    const pending = deferred()
    b.remote.set = () => pending.promise
    const controller = new PlanReviewTimeoutController(b.remote)
    const face = controller.inject()
    await controller.load()
    face.edit('shell-timeout', '600000')
    const saving = face.save('shell-timeout')
    let state = face.hooks.planReviewTimeout.getSnapshot()
    assert.equal(state.settings['shell-timeout'].saving, true)
    assert.equal(state.settings['shell-timeout'].saved, false)
    pending.resolve({ ok: true, value: view('shell-timeout', 600000) })
    await saving
    state = face.hooks.planReviewTimeout.getSnapshot()
    assert.equal(state.settings['shell-timeout'].saving, false)
    assert.equal(state.settings['shell-timeout'].saved, true)
    assert.equal(state.settings['shell-timeout'].draft, '600000')
    await controller.dispose()
  })

  it('keeps the draft and permits retry after a known business save failure', async () => {
    const b = remoteFixture([view('shell-timeout', 120000)])
    let writes = 0
    b.remote.set = async () => {
      writes++
      return { ok: false, error: { code: 'timeoutSettings/save-failed', message: 'profile is read-only' } }
    }
    const controller = new PlanReviewTimeoutController(b.remote)
    const face = controller.inject()
    await controller.load()
    face.edit('shell-timeout', '600000')
    await face.save('shell-timeout')
    let state = face.hooks.planReviewTimeout.getSnapshot()
    assert.equal(state.settings['shell-timeout'].draft, '600000')
    assert.equal(state.settings['shell-timeout'].saved, false)
    assert.equal(state.settings['shell-timeout'].saving, false)
    assert.equal(state.settings['shell-timeout'].saveError, 'profile is read-only')
    assert.equal(state.settings['shell-timeout'].confirmationIssue, undefined)
    await face.save('shell-timeout')
    assert.equal(writes, 2)
    await controller.dispose()
  })

  for (const code of ['timeoutSettings/invalid', 'timeoutSettings/unavailable', 'gateway/internal']) {
    it(`routes ${code} through ${code.startsWith('timeoutSettings') ? 'business failure' : 'unknown outcome'} handling`, async () => {
      const b = remoteFixture([view('shell-timeout', 120000)])
      b.remote.set = async () => ({ ok: false, error: { code, message: `${code} outcome` } })
      const controller = new PlanReviewTimeoutController(b.remote)
      const face = controller.inject()
      await controller.load()
      face.edit('shell-timeout', '600000')
      await face.save('shell-timeout')
      const state = face.hooks.planReviewTimeout.getSnapshot().settings['shell-timeout']
      assert.equal(state.saveError, `${code} outcome`)
      assert.equal(state.confirmationIssue === undefined, code.startsWith('timeoutSettings'))
      await controller.dispose()
    })
  }

  it('preserves a committed-unconfirmed write, blocks repeat save, and confirms on explicit refresh', async () => {
    const b = remoteFixture([view('shell-timeout', 120000), view('fs-search-timeout', 30000)])
    let writes = 0
    b.remote.set = async (request) => {
      writes++
      return {
        ok: true,
        value: {
          ...view('shell-timeout', request.value),
          confirmation: 'unconfirmed',
          confirmationError: 'confirmation read failed',
        },
      }
    }
    const controller = new PlanReviewTimeoutController(b.remote)
    const face = controller.inject()
    await controller.load()
    face.edit('shell-timeout', '600000')
    face.edit('fs-search-timeout', '45000')
    await face.save('shell-timeout')
    let state = face.hooks.planReviewTimeout.getSnapshot()
    assert.equal(state.settings['shell-timeout'].saved, false)
    assert.deepEqual(state.settings['shell-timeout'].confirmationIssue, { kind: 'unconfirmed', value: 600000 })
    assert.equal(state.settings['shell-timeout'].saveError, 'confirmation read failed')
    assert.equal(state.settings['fs-search-timeout'].draft, '45000')
    await face.save('shell-timeout')
    assert.equal(writes, 1)
    b.remote.get = async () => ({
      ok: true,
      value: { settings: [view('shell-timeout', 600000), view('fs-search-timeout', 30000)] },
    })
    await face.retry('shell-timeout')
    state = face.hooks.planReviewTimeout.getSnapshot()
    assert.equal(state.settings['shell-timeout'].confirmationIssue, undefined)
    assert.equal(state.settings['shell-timeout'].value, 600000)
    assert.equal(state.settings['fs-search-timeout'].draft, '45000')
    await controller.dispose()
  })

  it('exposes transport failures for both reading and saving', async () => {
    const b = remoteFixture([view('shell-timeout', 120000)])
    b.remote.get = async () => { throw new Error('disconnected') }
    const controller = new PlanReviewTimeoutController(b.remote)
    await controller.load()
    let state = controller.inject().hooks.planReviewTimeout.getSnapshot()
    assert.deepEqual(state.load, { kind: 'error', message: 'disconnected' })
    b.remote.get = async () => ({ ok: true, value: { settings: [view('shell-timeout', 120000)] } })
    await controller.load()
    b.remote.set = async () => { throw new Error('write disconnected') }
    const face = controller.inject()
    face.edit('shell-timeout', '600000')
    await face.save('shell-timeout')
    state = face.hooks.planReviewTimeout.getSnapshot()
    assert.equal(state.settings['shell-timeout'].saveError, 'write disconnected')
    assert.deepEqual(state.settings['shell-timeout'].confirmationIssue, { kind: 'unknown', value: 600000 })
    await controller.dispose()
  })

  it('ignores an older read success that settles after a newer success', async () => {
    const older = deferred(), newer = deferred(), reads = [older, newer]
    const controller = new PlanReviewTimeoutController({ get: () => reads.shift().promise, set: async () => { throw new Error('unexpected set') } })
    const face = controller.inject()
    const oldLoad = controller.load(), newLoad = controller.load()
    newer.resolve({ ok: true, value: { settings: [view('shell-timeout', 300000)] } })
    await newLoad
    older.resolve({ ok: true, value: { settings: [view('shell-timeout', 60000)] } })
    await oldLoad
    assert.equal(face.hooks.planReviewTimeout.getSnapshot().settings['shell-timeout'].value, 300000)
    await controller.dispose()
  })

  for (const draft of ['', '0', '-1', '1.5', '1e2', ' 120000', '120000 ', '0120000', '2147483648']) {
    it(`does not save invalid shell draft ${JSON.stringify(draft)}`, async () => {
      const b = remoteFixture([view('shell-timeout', 120000)])
      const controller = new PlanReviewTimeoutController(b.remote)
      const face = controller.inject()
      await controller.load()
      face.edit('shell-timeout', draft)
      await face.save('shell-timeout')
      assert.equal(b.calls.set.length, 0)
      assert.equal(face.hooks.planReviewTimeout.getSnapshot().settings['shell-timeout'].saving, false)
      await controller.dispose()
    })
  }

  it('accepts -1 only for the ask-user timeout and enforces per-setting units and bounds', () => {
    assert.equal(parseTimeoutDraft('shell-timeout', '1'), 1)
    assert.equal(parseTimeoutDraft('shell-timeout', '2147483647'), 2147483647)
    assert.equal(parseTimeoutDraft('shell-timeout', '2147483648'), undefined)
    assert.equal(parseTimeoutDraft('ask-user-timeout', '-1'), -1)
    assert.equal(parseTimeoutDraft('ask-user-timeout', '120'), 120)
    assert.equal(parseTimeoutDraft('ask-user-timeout', '2147483'), 2147483)
    assert.equal(parseTimeoutDraft('ask-user-timeout', '2147484'), undefined)
    assert.equal(parseTimeoutDraft('ask-user-timeout', '0'), undefined)
    assert.equal(parseTimeoutDraft('plugin-manager-inspect-timeout', '999'), undefined)
    assert.equal(parseTimeoutDraft('plugin-manager-inspect-timeout', '1000'), 1000)
    assert.equal(parseTimeoutDraft('ptc-stop-grace', '2500'), 2500)
  })

  it('does not save unavailable settings', async () => {
    const unavailable = {
      ...view('plugin-market-fetch-timeout', 15000),
      available: false,
      unavailableReason: 'row not active',
    }
    const b = remoteFixture([unavailable])
    const controller = new PlanReviewTimeoutController(b.remote)
    const face = controller.inject()
    await controller.load()
    face.edit('plugin-market-fetch-timeout', '20000')
    await face.save('plugin-market-fetch-timeout')
    assert.equal(b.calls.set.length, 0)
    const state = face.hooks.planReviewTimeout.getSnapshot().settings['plugin-market-fetch-timeout']
    assert.equal(state.available, false)
    assert.equal(state.unavailableReason, 'row not active')
    await controller.dispose()
  })

  it('cancels and joins pending work without adopting a late result', async () => {
    const pending = deferred()
    let querySignal
    const controller = new PlanReviewTimeoutController({
      get: signal => { querySignal = signal; return pending.promise },
      set: async () => { throw new Error('unexpected set') },
    })
    const loading = controller.load()
    const disposing = controller.dispose()
    assert.equal(querySignal.aborted, true)
    pending.resolve({ ok: true, value: { settings: [view('shell-timeout', 300000)] } })
    await Promise.all([loading, disposing])
    assert.equal(controller.inject().hooks.planReviewTimeout.getSnapshot().load.kind, 'loading')
  })
})

# Changelog

## 1.4.0 — 2026-12-29

Compatibility release for DeepSeek Harness 0.4.1-alpha.1.

### Compatibility

- Raise the DSH requirement from `^0.3.0-rc.2` to `^0.4.1-alpha.1` so the plugin targets 0.4.1-alpha.1 and later 0.4.x releases.
- Upgrade `@deepseek-ai/dsh-timeout`, `@deepseek-ai/dsh-typert-protocol`, and the development `@deepseek-ai/dsh-*` packages to 0.4.1-alpha.1, `@deepseek-ai/schemastery` to 3.21.1-alpha.1, and align the Cordis peer dependency with `~4.3.1-alpha.1`.
- Migrate the Client Remote namespace association from `remote.planReviewTimeout` to the Cordis 4.3 `remote:planReviewTimeout` key in `ctx.inject()`, keeping dotted property access on `ctx.remote`.
- Treat a configuration row as active only when its Cordis fiber reports `isReady`, matching the 0.4.1 config editor and excluding loading, unloading, and disposed fibers.

### Build

- Regenerate the Typert Host and Remote artifacts with the 0.4.1-alpha.1 generator, recompile Host and Client TypeScript, and rebuild the Host and browser bundles with the 0.4.1-alpha.1 `clientBundle` preset.

### Verification

- All 54 tests pass against the 0.4.1-alpha.1 packages, including checks for the new engine requirement, the associated service key, and fiber-readiness filtering.

### Upgrade note

The plugin's timeout catalog, defaults, bounds, and editor behavior are unchanged. Installations still on DSH 0.3.x should stay on plugin 1.3.0.

## 1.3.0 — 2026-12-15

Expand the plugin from the plan-review timeout into a grouped DeepSeek Harness timeout settings page.

### Added

- A timeout catalog with descriptions, units, minimum, maximum, and default values for 18 additional timeout fields:
  - Shell: `bash-sandbox` / `pwsh-sandbox` `timeoutMs`, `maxTimeoutMs`, and `graceMs`.
  - PTC: `ptc-runtime` `timeoutMs`, `maxTimeoutMs`, `stopGraceMs`, and `graceMs`.
  - Tools across active agent presets: `tool-ask-user` `timeout` (seconds, including `-1` for unlimited and timed-mode activation), `tool-fs-search` `timeoutMs` and `graceMs`, and `tool-jobs` `waitTimeoutMs` and `maxWaitTimeoutMs`.
  - MCP servers: `toolCallTimeoutMs`, `startupTimeoutMs`, and `closeTimeoutMs` per active MCP server row.
  - Services: `workspace-files` `timeoutMs`, `plugin-manager` `inspectTimeoutMs`, and `plugin-market` `fetchTimeoutMs`.
- Grouped Timeouts settings page and Plugins card with per-setting staged drafts, validation, Reset, Save, confirmation, retry, and unavailable-row states.
- Host writes that preserve sibling configuration fields, update all matching agent presets (including nested groups and `!!js` expressions), and expose each MCP server's settings separately.
- English and Chinese labels and descriptions for every timeout setting, with visible range and default text on every row.

### Changed

- Renamed the Settings entry from **Plan review** to **Timeouts** and updated plugin market metadata to describe the wider timeout catalog.
- Generalized the Remote API to return all settings and accept `{ id, value }` writes; the plan-review timeout remains enforced by the `tools/execute` deadline wrapper.

### Verification

- Regenerated Typert artifacts, compiled Host and Client TypeScript, rebuilt the client and Host bundles, and passed all 53 tests.
- Tests cover every selected setting's bounds and defaults, row updates, preset-scoped and nested writes, MCP per-server writes, unavailable rows, staged editing, invalid drafts, confirmation failures, and the plan-review deadline wrapper.

### Upgrade note

The plugin still requires DSH `^0.3.0-rc.2`. Existing plan-review timeout configuration and behavior are unchanged.

## 1.2.0 — 2026-12-15

Compatibility release for DeepSeek Harness 0.3.0-rc.2.

### Compatibility

- Raise the DSH requirement from `*` to `^0.3.0-rc.2` so the plugin targets 0.3.0-rc.2 and later 0.3.x releases.
- Upgrade `@deepseek-ai/dsh-timeout` and `@deepseek-ai/dsh-typert-protocol` to 0.3.0-rc.2, `@deepseek-ai/schemastery` to 3.20.0, and align the Cordis peer dependency with `~4.2.0`.
- Remove the `ctx.root` compatibility shim; the Host service now uses the current `@deepseek-ai/dsh-typert-protocol` root-context API directly.

### Client

- Rebuild the browser bundle with the 0.3.0-rc.2 `clientBundle` preset. The compiled stylesheet is delivered through the module loader's `meta.stylesheets` metadata instead of an old-style injected `<style>` element.
- Update React to 19.3.1 and the React type definitions to 19.3, matching the Web client's React 19 module table.
- Move `@deepseek-ai/dsh-client-ui-slots` type imports and locale augmentation to the recommended `/client` specifier.

### Verification

- Regenerate the Typert Host artifacts with the 0.3.0-rc.2 generator, recompile Host and Client TypeScript, and rebuild the bundles.
- All 62 tests pass, including checks for the new engine requirement, client module metadata, and Cordis 4.2 compatibility.

### Upgrade note

The plugin's settings and behavior are unchanged: `timeoutMs` defaults to 120,000 ms with a 10,000–2,147,483,647 ms range, edited from Settings → Plan review or the Plugins settings card. Installations still on DSH releases before 0.3.0-rc.2 should stay on plugin 1.1.0.

## 1.1.0 — 2026-11-14

- Add the Plan review entry to the Settings options menu beside the shared staged editor and Plugins card.

## 1.0.2 — 2026-11-14

- Add the runtime Cordis root shim for the published Typert protocol dependency.

## 1.0.1 — 2026-11-14

- Fix root-context resolution against checkout-based Cordis builds.

## 1.0.0 — 2026-11-14

- Initial release: configurable `exit_plan_mode` plan-review timeout with Settings and Plugins UI.

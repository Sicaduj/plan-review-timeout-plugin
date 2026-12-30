# Timeout settings plugin

A private, standalone Host + Client bundle for DeepSeek Harness. It adds a **Timeouts** entry to the Settings options menu and a matching card on the Plugins settings page. The page lists DeepSeek Harness timeout settings with a description, allowed range, default, and staged editor for each one.

The original `exit_plan_mode` plan-review timeout remains enforced by the plugin itself. The other settings write to the owning DeepSeek Harness configuration rows through `configEditor.edit`, preserving each row's other fields.

## Implemented timeout settings

Every setting shows its description, unit, minimum, maximum, and default in the UI. The table lists the 18 additional timeout fields (17 selected entries, with the PTC stop and termination grace split into two fields) plus the original plan-review timeout:

| Setting | Owning configuration | Unit | Default | Minimum | Maximum |
|---|---|---|---:|---:|---:|
| Plan review timeout | `plan-review-timeout` → `timeoutMs` | ms | 120,000 | 10,000 | 2,147,483,647 |
| Shell command timeout | active `bash-sandbox` / `pwsh-sandbox` → `timeoutMs` | ms | 120,000 | 1 | 2,147,483,647 |
| Maximum shell command timeout | active `bash-sandbox` / `pwsh-sandbox` → `maxTimeoutMs` | ms | 600,000 | 1 | 2,147,483,647 |
| Shell termination grace | active `bash-sandbox` / `pwsh-sandbox` → `graceMs` | ms | 3,000 | 1 | 2,147,483,647 |
| PTC execution timeout | `ptc-runtime` → `timeoutMs` | ms | 120,000 | 1 | 2,147,483,647 |
| Maximum PTC execution timeout | `ptc-runtime` → `maxTimeoutMs` | ms | 600,000 | 1 | 2,147,483,647 |
| PTC stop grace | `ptc-runtime` → `stopGraceMs` | ms | 3,000 | 1 | 2,147,483,647 |
| PTC termination grace | `ptc-runtime` → `graceMs` | ms | 3,000 | 1 | 2,147,483,647 |
| Ask-user timeout | active `tool-ask-user` rows in agent presets → `timeout` | seconds | 120 | 1 or -1 (unlimited) | 2,147,483 |
| File search timeout | active `tool-fs-search` rows in agent presets → `timeoutMs` | ms | 30,000 | 1 | 2,147,483,647 |
| File search termination grace | active `tool-fs-search` rows in agent presets → `graceMs` | ms | 3,000 | 1 | 2,147,483,647 |
| Job output default wait | active `tool-jobs` rows in agent presets → `waitTimeoutMs` | ms | 30,000 | 1 | 2,147,483,647 |
| Job output maximum wait | active `tool-jobs` rows in agent presets → `maxWaitTimeoutMs` | ms | 600,000 | 1 | 2,147,483,647 |
| MCP tool call timeout | each active MCP server row → `toolCallTimeoutMs` | ms | 60,000 | 1 | 2,147,483,647 |
| MCP startup timeout | each active MCP server row → `startupTimeoutMs` | ms | 30,000 | 1 | 2,147,483,647 |
| MCP close timeout | each active MCP server row → `closeTimeoutMs` | ms | 5,000 | 1 | 2,147,483,647 |
| Workspace file search timeout | `workspace-files` → `timeoutMs` | ms | 30,000 | 1 | 2,147,483,647 |
| Plugin manager inspect timeout | `plugin-manager` → `inspectTimeoutMs` | ms | 20,000 | 1,000 | 2,147,483,647 |
| Plugin market fetch timeout | `plugin-market` → `fetchTimeoutMs` | ms | 15,000 | 1 | 2,147,483,647 |

Saving the ask-user setting also enables `mode: timed` on the matching `tool-ask-user` rows so the timeout takes effect. The MCP settings appear once per active MCP server row and include the server name in the label. A setting whose owning row is absent from the profile is shown with its description, range, and default as unavailable, and rejects writes.

## Behavior

### Plan review timeout

`exit_plan_mode` presents the completed plan and blocks for the user's approve/keep-planning decision. This plugin bounds that review wait with a configurable duration. When the wait expires before a decision, the review settles exactly like a dismissed review: the plan is **not** approved, the review closes, the turn ends, and plan mode stays active. The model receives plan-mode's standard dismissal sentence, so it does not re-present the plan in a loop. A review already under way keeps the duration that was configured when it started; saved changes apply to the next review.

### Staged editing and persistence

Each setting has its own staged input, Reset, Save, validation message, and status line. Saving a setting calls the Host Remote operation, which edits the owning configuration row or rows through `configEditor.edit` and then performs a fresh confirmation read. Overlapping reads are generation-gated so stale success or failure cannot replace a newer result.

If an edit commits but the fresh confirmation read fails, the result preserves the accepted value as **committed but unconfirmed** and requires an explicit refresh before another write. Gateway, cancellation, and unknown transport outcomes are held for refresh rather than reported as definite save failures; only known business failures may be retried immediately. Unavailable rows are never written.

Preset-scoped tool settings (ask-user, file search, jobs) are written to every active agent preset that contains the matching tool row, including rows nested in groups. Other configuration in those preset definitions, including `!!js` expressions, is preserved.

## Duration bounds

- All millisecond settings accept whole numbers within the bounds shown in the table above.
- The generic timer maximum is **2,147,483,647 ms** (2^31 − 1, about 24.8 days).
- Plan review remains **10,000 ms to 2,147,483,647 ms**, default **120,000 ms**.
- The ask-user timeout uses **seconds**, accepts **1 to 2,147,483 seconds**, and additionally accepts **-1** for unlimited waiting; its default is **120 seconds**.
- The plugin manager inspect timeout enforces a **1,000 ms** minimum; all other millisecond settings accept whole numbers from **1 ms** upward.

## Package contents

- `src/index.ts`: Typert Remote Host service, timeout catalog target resolution, `tools/execute` deadline wrapper for `exit_plan_mode`, and configuration read/write.
- `src/timeout.ts`: shared timeout definitions, bounds, defaults, and draft parsing.
- `src/types.ts`: wire values shared by the Host Remote methods and the browser client.
- `src/client/`: generated-Remote mount, staged controller, shared grouped editor, Plugins card, Settings section and navigation icon, styles, and English/Chinese dictionaries.
- `lib/`: built Host and browser artifacts plus generated `/typert` and `/remote` contributions.
- `cordis.patch.yml`: Loader insertion for the bundle, with the 120,000 ms plan-review default.
- `locale/en.json`, `locale/zh.json`, and `icon.svg`: Plugin Manager display metadata and original artwork.
- `tests/`: focused behavior and artifact checks.
- `CHANGELOG.md`: release notes and compatibility history.

## Build and test

The package uses the sibling DeepSeek Harness checkout at `../deepseek-harness` for its compiler references and the `clientBundle` preset. Install development dependencies only with lifecycle scripts disabled:

```sh
pnpm install --ignore-scripts
pnpm run generate:typert
pnpm run compile
pnpm run bundle
pnpm test
```

No installation, profile edit, or runtime configuration change is performed by these commands. Installation and live browser verification are separate integration steps performed by the integrator.

## Install through Discover (plugin market)

The package declares `dsh.bundle`, is not private, and requires DSH `^0.4.1-alpha.1` through `engines.dsh`, so the DSH plugin market generator (`@deepseek-ai/dsh-plugin-market-generator`) lists its Git source in a market index:

1. Tag releases as `vX.Y.Z` (a `v1.0.0` tag lists version 1.0.0); the default-branch commit lists the manifest's current version too.
2. Generate an index from a source list containing this repository URL with `@deepseek-ai/dsh-plugin-market-generator`, and publish the `index.json` over https.
3. Add that index URL as an index source in DSH's Discover page; the entry installs the bundle from the pinned Git commit through guided plugin installation.

The index and detail reads use the reader's Git credential configuration for this private repository, so installation and long-description pages need a machine that can already clone it.

The published market index for this bundle is a secret GitHub gist (unlisted, fetched without credentials):

```text
https://gist.githubusercontent.com/Sicaduj/ab306b08059ad421d74270f7dece403d/raw/index.json
```

To publish a new version: tag `vX.Y.Z`, push the tag, re-run the market generator over `plugins.txt` containing this repository URL, and replace the gist's `index.json` with `gh gist edit ab306b08059ad421d74270f7dece403d index.json`. The Discover index source URL stays the same.

Two build-environment notes:

- `pnpm-workspace.yaml` pins `rolldown` to `1.1.1`, the version the checkout's own toolchain resolves for tsdown.
- `tsdown.config.ts` wraps the shared `clientBundle` preset's style-factory hook to return the plain `{ code, map }` plugin-protocol form instead of its native MagicString instance, which the installed rolldown binding refuses to serialize (it reports only `Missing field code`). The factory only edits the trailing style marker, so that rewrite needs no source map.

## Model Experience

No model-visible tool or prompt section is added. The only model-visible effect is the tool result of a timed-out `exit_plan_mode` call, which reuses plan-mode's existing dismissal sentence ("The user dismissed the plan review to reply in their own words; plan mode remains active.") plus the expired-wait note. The turn ends exactly as a user dismissal would. Other timeout settings change only the deadlines DeepSeek Harness already enforces.

## Compatibility

- Target DSH `0.4.1-alpha.1` and later `0.4.x` releases (`engines.dsh: "^0.4.1-alpha.1"`).
- Cordis `~4.3.1-alpha.1` compatibility: the Client injects the associated service as `remote:planReviewTimeout` (dotted `ctx.remote.planReviewTimeout` property access is unchanged), and the Host treats a configuration row as active only while its fiber reports `isReady`.
- The client bundle uses the current `clientBundle` preset, so its compiled stylesheet is carried in the module loader's `meta` metadata rather than injected as an old-style style element, and it runs against the Web client's React 19 module table.
- Client imports use the current `/client` package specifiers for `dsh-client-ui-slots`, `dsh-client-ui-settings`, `dsh-client-ui-plugin-manager`, `dsh-client-locale`, and `dsh-api-remotes`.
- The Host bundle uses the published `@deepseek-ai/dsh-typert-protocol` 0.4.1-alpha.1 root-context API; the earlier pre-0.2.2-rc.2 `ctx.root` compatibility shim is no longer needed and has been removed.

## Known limitations and deferred work

- The plugin targets a profile whose Loader entries are reachable through `configEditor`. Settings whose owning rows are absent, such as `plugin-market` when its bundle is not loaded, remain visible as unavailable until the row exists.
- Preset-scoped tool settings are written to the active agent-preset definitions (including nested groups) that contain the matching tool row.
- A plan-review timeout concludes the turn as a dismissal; a future revision could instead surface a "plan review expired" transcript row so the user can resume with one click.
- Cross-field constraints enforced by DeepSeek Harness rows (for example a jobs maximum below its default wait) are validated by the owning plugin when the configuration row reloads and are reported as save failures.

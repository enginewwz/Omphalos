# Omphalos experiment switcher

This package adds **Baseline** / **Main** buttons to the conversation header and keeps only one Omphalos implementation active at a time. It is meant for side-by-side UI experiments, not production use.

## Setup

The two map entries must be registered as Loader entries. In the isolated development environment, use this dev patch with absolute paths for the current checkout:

```yaml
- insert:
    - id: omphalos-main
      name: '/absolute/path/to/repo/plugin/index.js'
      config:
        isolateSessions: true
    - id: omphalos-baseline
      name: '/absolute/path/to/repo/plugin-baseline/index.js'
      disabled: true
    - id: omphalos-experiment
      name: '/absolute/path/to/repo/plugin-experiment/index.js'
```

The switcher reads and toggles those Loader entries directly. It does not use the DSH plugin manager. Restart the Host after changing the patch.

## Switching

- The New Session row shows **Baseline** and **Main** buttons before the first message; after the conversation starts they also appear in the header.
- The switcher disables the other implementation before enabling the selected one. Both client modules therefore never compete for the same tab or tool registration.
- After switching, the switcher tries to open the existing `omphalos` tab again.
- The mode is runtime-only. A Host restart returns to the initial state from the patch (Main enabled, Baseline disabled by the example above).

## Isolation

- Main state: `$DSH_HOME/omphalos/sessions`, tool `omphalos`, API `/omphalos/api`.
- Baseline state: `$DSH_HOME/omphalos-baseline/sessions`, tool `omphalos_baseline`, API `/omphalos-baseline/api`.
- With `isolateSessions: true` on the Main entry, the repository-level organization cache is skipped. Each session invokes the model and gets its own module partition instead of reusing another session's result.
- The Baseline implementation has no repository organization cache and is already session-scoped.
- Code edits still happen in the target repository. For experiments where multiple participants edit Jinja or markdown-it, use separate repository copies or worktrees for each participant, and reset between conditions.

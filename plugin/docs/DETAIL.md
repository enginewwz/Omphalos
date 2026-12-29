# Omphalos

Omphalos is a session-scoped 2.5D code map for DeepSeek Harness. It adds a map view beside the conversation; it does not open another chat. The map is built from the session's working directory and is intended to be maintained by the conversation itself.

## Use

1. Open the **Map** action in the conversation header, or pick **Omphalos** from the right sidebar guide.
2. The first opening attaches the map to the current session, scans the working directory, and asks the current session model to partition the project into modules. The request keeps the session model's reasoning effort and allows a 16k-token output budget; an empty or token-limited response is reported and can be retried. The result is cached per repository. If the model is unavailable or fails, the map falls back to a directory view and offers a retry.
3. The model can use the `omphalos` tool while the map is attached.
4. Closing the tab does not detach the map. **Detach** stops model updates and keeps the saved state.

## Add to chat

After selecting a module, file, function, folder, or cluster, the footer exposes **Add to chat**. It appends plain text such as `[Omphalos module "Client UI" | selector: "group:client_ui"]` after the main conversation input's current caret/selection, keeps existing text, and focuses the input. The type and selector tell the agent what kind of object the user means; the reference is not sent automatically, so the user can type a question after it.

## Latest and archive

- **Latest** is the layer the model keeps updating. The `omphalos` tool only writes this layer.
- **Archive** is a user-controlled, read-only snapshot. It does not exist until the first save. While viewing the archive, editing actions such as expand/collapse, hiding, recoloring, clustering, and description generation are disabled.
- The toolbar switches between viewing Latest and Archive.
- **Save Latest to archive** overwrites the archive with Latest; **Restore archive to Latest** overwrites Latest with the archive and displays Latest. Neither operation merges; both ask for confirmation before overwriting, and the UI shows when the archive was saved.
- Saving is disabled while viewing the archive; switch to Latest first. The toolbar offers **Repartition modules** (disabled while viewing the archive or while a partition is running; it confirms when a module grouping already exists) to call the current session model again. A state migrated from an older version can use it to enter the new default view.
- The old `auto` / `manual` layers are gone. Reading a v1 state maps `auto` to `latest` and `manual` to `archive`.

## Default display

- Grouping: the model's first module partition, at most 16 leaf modules, with parent modules for related modules. Parent modules are containers; leaf modules start collapsed as blocks.
- Area: `moduleSize = sqrt(lines of code × files)`, with displayed leaf-module areas constrained to a 4× ratio.
- Height: model-judged `importance` (0–1).
- Color: hierarchical rainbow module colors by default; on a git repository, the first display uses `hotness` from the most recent 50 non-merge commits.
- Sort: lines of code, descending.
- Granularity: leaf modules. Expanding a leaf module reveals its files; the **Functions** default-level button expands files and loads functions lazily.
- The toolbar **default level** buttons (Modules/Files/Functions) reset the map to that level's default expansion; the **Lock** button makes block clicks select only, without expanding or collapsing (the footer expand/collapse button is disabled too).

The model can change these mappings, group the project into named hierarchical modules, assign relevance or importance scores, change colors, expand/collapse, focus/hide branches, expand functions, attach notes, and so on. Relevance uses `scores` (0–1); structural importance uses `importance` (0–1). `mapping.color: "score"` displays the relevance gradient; `mapping.height: "importance"` displays importance height. `hotness` is recent commit churn and `functions` is the per-file function count. Emphasis, style, relevance, importance, and edit marks on directories/groups inherit to descendants; notes are exact to the selector.

### Palette button

The toolbar palette button switches between **Use default palette** and **Restore previous palette**. The default palette is the module rainbow; the previous palette is the color configuration saved before the current one (for example git hotness, the relevance gradient, or exact color overrides). The summary shows whether the current palette is default or custom; when no previous palette exists the button appears disabled and explains why.

### Clusters (experimental)

The first module partition also asks the model for at most four independent parts, for example implementation, tests, documentation, and configuration. Cluster view is off by default. The **Clusters** button displays each part as a separate rectangular platform; the cluster selector isolates one cluster or shows all. Each file is assigned to exactly one cluster by its longest matching path prefix; a leaf module whose files span clusters appears in each with its own portion, while selection/hover are scoped to the clicked platform. The cluster dropdown lists only the clusters currently displayed: hiding documents removes an empty documentation cluster from the dropdown and showing documents restores it. Users or the agent can change `clustering.parts`, toggle the view, or choose the active cluster.

## Model interaction

- When the user asks a question about the project, the agent by default assigns `scores` to relevant modules and sets `mapping.color = "score"`, turning the map into a relevance gradient. `settings.relevanceColoring: false` disables this.
- Before editing files, the agent marks expected targets with `marks` kind `planned`; after editing it switches them to `changed`. The default colors are amber and green, changeable through `settings.plannedColor` / `settings.changedColor`; `settings.changeHighlighting: false` disables the behavior. Collapsed modules inherit highlights and relevance from their files.
- The limit of 16 leaf modules applies only to the first partition. Later the user can ask the agent for a different granularity or more submodules; the agent updates `grouping` without that limit.
- `omphalos` actions are `inspect`, `update` (Latest only), and `toggle-palette`. `grouping.groups` is a flat list; `parent` references a parent module id. Leaf modules contain path prefixes; parent modules contain no paths.
- When the user names an exact color or height, the agent uses `style`; ordinary emphasis uses `emphasis`; notes use `notes`.
- `settings` controls the automatic behaviors and colors. `clustering` controls the experimental cluster view.

## State

Per-session state is stored at:

```text
$DSH_HOME/omphalos/sessions/<sessionId>.json
```

The first-partition cache is stored per repository at:

```text
$DSH_HOME/omphalos/repos/<hash>.json
```

Both are plain JSON and can be inspected or edited directly. The UI polls the host and reflects changes. The model tool, buttons, and manual edits operate on the same per-session state. State includes:

- `latest` / `archive` layers with `mapping`, `grouping`, `granularity`, `viewLevel`, `locked`, `scores`, `importance`, `style`, `marks`, `settings`, `clustering`, `palette`, `notes`, expansion, visibility, and focus;
- an `organization` status (idle, working, done, failed, and whether the result came from cache or migration).

Directory trees are derived from the working directory. File contents are used to count lines and types; function counts use Universal Ctags for `functions` height, while function cells are expanded on demand.

## Known limits

- The first partition, relevance coloring, edit highlights, and description generation require the current session model.
- Function granularity depends on the installed Universal Ctags grammar; files without function tags remain file-level leaves.
- Metrics are line/byte counts, function counts, recent git churn, and model-assigned relevance/importance; there is no full language semantic analysis.
- Clusters assign each file to one cluster by its longest matching path prefix; a leaf module whose files span clusters appears in each with its own portion, and cross-cluster file dependencies are not modelled. The first partition has at most four parts, and the cluster view is off by default.
- `hotness` counts file changes in the most recent 50 non-merge commits; it is not a full churn analysis.
- The map is a view; it cannot edit source code.
- Geometry uses a WebGL depth buffer for per-pixel visibility; labels, notes, marks, and selection outlines are Canvas overlays. Hovering, selecting, zooming (0.2–16×), panning, fitting, a drag-mode toggle, a top-view toggle, and a click-lock toggle are available. Top view no longer applies front/back occlusion: floors are selected by vertical nesting level (deeper containers win) with leaves still taking priority, and leaf labels/outlines are not culled. Rotate mode uses horizontal drag for yaw and vertical drag for elevation, with no roll; rotation orbits the current view centre. In top view rotation changes yaw only (the floor plane rotates) and does not change elevation or exit top view. Pan mode moves the target while the view centre remains the pivot. Container floors are raised slightly by nesting level and drawn as translucent backdrops without depth writes. Zero-height leaves receive a small minimum height. Outside top view, label and highlight anchors are culled when a nearer opaque leaf face covers them. Top-face labels consider block size, zoom, and label length and display at 70% of the computed size (minimum 8px). A browser with WebGL is required; an unavailable WebGL context shows a notice. Layout uses a squarified treemap with a 24:1 area-ratio legibility floor between siblings; the 4× leaf-module ceiling is applied in the host. Grouping/cluster container floors no longer draw white-pill structural labels in any view; only block-top text labels remain (collapsed folders/files keep their label). A layer can hide Markdown/text documentation files. Selecting a file, folder, module, or function exposes a "Generate description" action that asks the current session model and saves the result as that block's note.

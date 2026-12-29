# Omphalos

Omphalos is a session-scoped 2.5D code map for DeepSeek Harness. It adds a map view beside the conversation; it does not open another chat. The map is built from the session's working directory and is intended to be maintained by the conversation itself.

## Use

1. Open the **Map** action in the conversation header, or pick **Omphalos** from the right sidebar guide.
2. The first opening attaches the map to the current session and scans the working directory.
3. The model can use the `omphalos` tool while the map is attached. Opening a map also makes the tool available in the next model step.
4. Closing the tab does not detach the map. **Detach** stops model updates and keeps the saved state.

## Layers

- **Auto** holds proactive annotations made by the model.
- **Manual** holds explicit user-requested presentation changes.
- Use the layer switch in the map toolbar to choose what is displayed.
- **Auto → Manual** and **Manual → Auto** perform one-time copies. The target layer is replaced; the active layer does not change. The two layers are independent otherwise.

An explicit request such as “make this red” is written to Manual with `activate: true`; an unprompted relevance or edit marker is written to Auto. A directory/group selector applies its emphasis, style, and score to descendant leaf cells.

## Default display

- Grouping: working-directory tree.
- Area: lines of code.
- Height: function count (Universal Ctags).
- Color: file type.
- Sort: lines of code, descending.
- Granularity: files only. Function cells are loaded lazily with Universal Ctags when a file is expanded in `Functions` granularity.

The model can change these mappings, group files into named modules, assign relevance scores, sort by score, focus or hide branches, and expand functions. Scores are the model/user-defined criterion (0–1); use `height: "score"` or `sort: "score"` to surface them. Height can also use `height: "functions"` for the per-file function count parsed by Universal Ctags. The model or the user can attach notes to blocks; selecting a block shows its note in the footer. Hiding affects the map only and never modifies source files.

## State

State is stored per session at:

```text
$DSH_HOME/omphalos/sessions/<sessionId>.json
```

It is plain JSON and can be inspected or edited directly. The UI polls the host and reflects changes. The model tool, the buttons, and manual JSON edits all operate on the same per-session state. Defaults apply when a layer is created; an existing persisted layer keeps its saved mapping.

The tree is derived from the working directory; the state stores presentation, grouping, annotations, scores, notes, expansion, and visibility. File contents are used to count lines and types; function counts are parsed with Universal Ctags for the default height mapping, while function cells are expanded on demand.

## Known limits

- Function granularity depends on the installed Universal Ctags grammar for the file language. Files without function tags remain file-level leaves.
- Metrics are line/byte counts, not a full language semantic analysis. Scores let the model encode richer criteria.
- The map is a view; it cannot edit source code.
- Geometry is rendered with a WebGL depth buffer for per-pixel visibility; labels, notes and selection outlines are canvas overlays. Hovering, selecting, zooming (0.2–16×), panning, fitting, a single drag-mode toggle and a top-view toggle are available. Top view selects blocks by their flat footprint so perspective occlusion does not hide targets. Rotate mode uses horizontal drag for direction/yaw and vertical drag for elevation, with no roll; rotation orbits the current view centre. Pan mode moves the target while the view centre remains the orbit/pivot point. Container floors are raised slightly by nesting level, drawn as translucent backdrops without depth writes and with separate alpha blending so nested floors remain visible, and hit-tested only after leaf blocks. Zero-height leaves receive a small minimum height so their top faces do not coincide with the base plane. Label and highlight anchors are culled when a nearer opaque leaf face covers them; transparent container floors do not hide labels. Labels are clamped to 8–22px and scale within that range. A browser with WebGL support is required. Layout uses a squarified treemap with a 24:1 area-ratio legibility floor between siblings; the ratio floor affects visual layout only. Tiny blocks use an ellipsis for long names. Expanded folders and expanded function-container files do not draw the parent white pill over their children; collapsed folders and files keep their label, and grouping containers keep their structural label. A layer can also hide Markdown/text documentation files with its document filter. Selecting a file, folder, or function exposes a "Generate description" action that asks the current session model, grounds the answer in the scope context, and saves the result as that block's note. It requires a live session model.

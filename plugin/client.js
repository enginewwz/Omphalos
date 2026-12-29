// Browser half of Omphalos: right-sidebar map tab, header action, and canvas renderer.
window.__ModuleLoader__.load({
  id: 'dsh-omphalos',
  factory(require) {
    const React = require('react')
    const { useEffect, useMemo, useRef, useState } = React
    const h = React.createElement
    const NAMESPACE = 'omphalos'
    const API = '/omphalos/api'
    const TAB_ID = 'dsh-omphalos'
    const TAB_KIND = 'omphalos'
    const EMPHASIS_COLORS = { focus: '#22d3ee', related: '#a78bfa', context: '#f59e0b' }

    const DICT = {
      en: {
        'header': 'Map',
        'header.tooltip': 'Open Omphalos for this session',
        'tab.title': 'Omphalos',
        'guide.description': 'Session-scoped 2.5D code map',
        'loading': 'Loading map…',
        'error.title': 'Omphalos is unavailable',
        'error.retry': 'Retry',
        'error.attach': 'Could not attach the map',
        'error.session': 'This tab has no session.',
        'layer.label': 'View',
        'layer.latest': 'Latest',
        'layer.archive': 'Archive',
        'save': 'Save Latest to archive',
        'save.tooltip': 'Overwrite the archive with the Latest map',
        'restore': 'Restore archive to Latest',
        'restore.tooltip': 'Overwrite Latest with the saved archive',
        'archive.none.tooltip': 'No archive yet. Save Latest to archive first.',
        'archive.savedAt': 'Archive saved {time}',
        'archive.readonly': 'Viewing the archive. It is read-only; restore it to Latest to edit.',
        'archive.readonly.saved': 'Viewing the archive (saved {time}). It is read-only; restore it to Latest to edit.',
        'save.done': 'Archive updated',
        'restore.done': 'Latest restored from archive',
        'save.confirm': 'Overwrite the archive with the current Latest map?',
        'restore.confirm': 'Overwrite Latest with the archive? This cannot be undone.',
        'save.readonly.tooltip': 'Switch to Latest to save it to the archive.',
        'palette.default': 'Use default palette',
        'palette.previous': 'Restore previous palette',
        'palette.tooltip.default': 'Switch to the default module rainbow palette',
        'palette.tooltip.previous': 'Switch back to the previous color scheme',
        'palette.tooltip.none': 'No previous color scheme yet',
        'palette.done': 'Palette switched',
        'palette.label': 'Palette',
        'palette.current.default': 'default',
        'palette.current.custom': 'custom',
        'cluster.toggle': 'Clusters',
        'cluster.tooltip': 'Toggle the experimental cluster platforms',
        'cluster.active': 'Cluster view',
        'cluster.all': 'All clusters',
        'cluster.focus': 'Show only this cluster',
        'cluster.showAll': 'Show all clusters',
        'cluster.unavailable': 'No cluster partition is available yet. Repartition modules to create one.',
        'cluster.done': 'Cluster view updated',
        'refresh': 'Refresh',
        'refresh.tooltip': 'Rescan files and metrics',
        'detach': 'Detach',
        'detach.tooltip': 'Stop model updates for this session. The map is kept.',
        'mapping.area': 'Area',
        'mapping.height': 'Height',
        'mapping.color': 'Color',
        'mapping.sort': 'Sort',
        'mapping.grouping': 'Grouping',
        'metric.loc': 'LoC',
        'metric.bytes': 'bytes',
        'metric.score': 'score',
        'metric.functions': 'function count',
        'metric.moduleSize': 'module size',
        'metric.importance': 'importance',
        'metric.hotness': 'recent churn',
        'metric.fileType': 'file type',
        'metric.module': 'module',
        'metric.name': 'name',
        'grouping.directory': 'working directory',
        'grouping.groups': 'model modules',
        'level.label': 'Default level',
        'level.module': 'Modules',
        'level.file': 'Files',
        'level.function': 'Functions',
        'level.tooltip': 'Reset the map to this default level of detail',
        'lock.off': 'Lock',
        'lock.on': 'Locked',
        'lock.tooltip.off': 'Prevent clicks from expanding or collapsing blocks',
        'lock.tooltip.on': 'Clicks no longer expand or collapse blocks; click to unlock',
        'documents.hide': 'Hide docs',
        'documents.show': 'Show docs',
        'documents.tooltip': 'Hide or show Markdown/text documentation in the active layer',
        'stats.files': '{count} files',
        'stats.loc': '{count} LoC',
        'stats.functions': '{count} functions',
        'stats.hidden': '{count} hidden',
        'canvas.aria': '2.5D code map. Click a block to inspect it. Click a folder or module to collapse or expand it.',
        'fit': 'Fit',
        'fit.tooltip': 'Reset zoom and pan',
        'drag.pan': 'Drag: move',
        'drag.rotate': 'Drag: rotate',
        'drag.tooltip': 'Toggle what dragging does: move the map, or rotate (left/right = direction, up/down = elevation)',
        'top': 'Top',
        'top.tooltip': 'Switch to a top-down view so every block can be selected without occlusion',
        'detail.note': 'Added information',
        'legend.emphasis': 'Emphasis',
        'emphasis.focus': 'Focus',
        'emphasis.related': 'Related',
        'emphasis.context': 'Context',
        'legend.marks': 'Highlights',
        'legend.more': '+{count} more',
        'mark.planned': 'Planned change',
        'mark.changed': 'Changed',
        'empty.noFiles': 'No files are visible in this layer. Restore hidden entries, turn off the document filter, or refresh the map.',
        'webgl.unavailable': 'WebGL is unavailable in this browser, so the 3D blocks cannot be drawn.',
        'detail.hint': 'Click a block to inspect it. Click a folder or module to collapse or expand it.',
        'detail.functionHint': 'Use the Functions default level to show function cells.',
        'detail.moduleHint': 'This module is collapsed. Expand it to show its files.',
        'detail.clusterHint': 'Use the cluster selector to show all clusters or one at a time.',
        'detail.hide': 'Hide from map',
        'detail.expand': 'Expand',
        'detail.collapse': 'Collapse',
        'detail.showFunctions': 'Show functions',
        'detail.hideFunctions': 'Hide functions',
        'detail.noFunctions': 'No function cells are available for this file.',
        'detail.selector': 'Selector',
        'detail.kind': 'Kind',
        'detail.emphasis': 'Emphasis',
        'detail.score': 'Score',
        'detail.importance': 'Importance',
        'detail.mark': 'Highlight',
        'detail.type': 'Type',
        'detail.folder': 'Folder',
        'describe.action': 'Generate description',
        'describe.regenerate': 'Regenerate description',
        'describe.working': 'Generating…',
        'describe.tooltip': 'Use the session model to generate a description for the selected scope and save it as its note.',
        'describe.done': 'Description generated.',
        'chat.add': 'Add to chat',
        'chat.tooltip': 'Insert this Omphalos object as text into the main conversation input',
        'chat.added': 'Added to the conversation input',
        'chat.failed': 'Could not add the object to the conversation input',
        'chat.unavailable': 'The main conversation input is unavailable',
        'hidden.title': 'Hidden ({count})',
        'hidden.show': 'Restore',
        'hidden.more': '+{count} more',
        'group.other': 'Other',
        'kind.file': 'file',
        'kind.dir': 'folder',
        'kind.group': 'module',
        'kind.cluster': 'cluster',
        'kind.function': 'function',
        'kind.root': 'workspace',
        'attach.title': 'Attach Omphalos to this session',
        'attach.body': 'The map is built from the session working directory. While attached, the model can annotate what matters and keep the map in step with edits.',
        'attach.action': 'Attach',
        'attach.note': 'The model can use the map tool in subsequent turns.',
        'organize.working': 'The model is partitioning the project into modules…',
        'organize.working.detail': 'This happens once per repository. The directory view is shown if it fails.',
        'organize.failed': 'Initial module partition failed; showing the directory view instead.',
        'organize.retry': 'Retry partition',
        'organize.repartition': 'Repartition modules',
        'organize.repartition.tooltip': 'Ask the session model to partition the project again',
        'organize.repartition.confirm': 'Ask the model to repartition the project and replace the current module grouping?',
        'error.dismiss': 'Dismiss',
      },
      zh: {
        'header': '地图',
        'header.tooltip': '打开当前会话的 Omphalos',
        'tab.title': 'Omphalos',
        'guide.description': '会话级 2.5D 代码地图',
        'loading': '正在加载地图…',
        'error.title': 'Omphalos 暂不可用',
        'error.retry': '重试',
        'error.attach': '无法启用地图',
        'error.session': '当前标签页没有会话。',
        'layer.label': '视图',
        'layer.latest': '最新',
        'layer.archive': '存档',
        'save': '保存最新到存档',
        'save.tooltip': '用最新内容覆盖存档',
        'restore': '恢复存档到最新',
        'restore.tooltip': '用存档内容覆盖最新',
        'archive.none.tooltip': '还没有存档，请先把最新保存到存档',
        'archive.savedAt': '存档保存于 {time}',
        'archive.readonly': '正在查看存档。存档只读；恢复到最新后才能修改。',
        'archive.readonly.saved': '正在查看存档（保存于 {time}）。存档只读；恢复到最新后才能修改。',
        'save.done': '已保存到存档',
        'restore.done': '已用存档覆盖最新',
        'save.confirm': '用当前最新内容覆盖存档？',
        'restore.confirm': '用存档覆盖最新？此操作不可撤销。',
        'save.readonly.tooltip': '切到最新后才能保存到存档',
        'palette.default': '使用默认配色',
        'palette.previous': '恢复上次配色',
        'palette.tooltip.default': '切换到默认的模块彩虹配色',
        'palette.tooltip.previous': '切换回上一次的配色方案',
        'palette.tooltip.none': '还没有可恢复的上次配色',
        'palette.done': '配色已切换',
        'palette.label': '配色',
        'palette.current.default': '默认',
        'palette.current.custom': '自定义',
        'cluster.toggle': '聚类',
        'cluster.tooltip': '切换实验性的聚类平台视图',
        'cluster.active': '聚类视图',
        'cluster.all': '全部聚类',
        'cluster.focus': '只看此聚类',
        'cluster.showAll': '显示全部聚类',
        'cluster.unavailable': '还没有聚类划分；重新划分模块后会生成。',
        'cluster.done': '聚类视图已更新',
        'refresh': '刷新',
        'refresh.tooltip': '重新扫描文件和指标',
        'detach': '脱离',
        'detach.tooltip': '停止模型更新当前会话；地图保留',
        'mapping.area': '面积',
        'mapping.height': '高度',
        'mapping.color': '颜色',
        'mapping.sort': '排序',
        'mapping.grouping': '分组',
        'metric.loc': '代码量',
        'metric.bytes': '字节',
        'metric.score': '相关度',
        'metric.functions': '函数数量',
        'metric.moduleSize': '模块规模',
        'metric.importance': '重要性',
        'metric.hotness': '近期热度',
        'metric.fileType': '文件类型',
        'metric.module': '模块',
        'metric.name': '名称',
        'grouping.directory': '工作目录',
        'grouping.groups': '模型模块',
        'level.label': '默认粒度',
        'level.module': '模块',
        'level.file': '文件',
        'level.function': '函数',
        'level.tooltip': '按这个默认粒度重新展开/收回地图',
        'lock.off': '锁定',
        'lock.on': '已锁定',
        'lock.tooltip.off': '启用后点击块不再展开或收回',
        'lock.tooltip.on': '点击块不再展开或收回；再次点击解锁',
        'documents.hide': '隐藏文档',
        'documents.show': '显示文档',
        'documents.tooltip': '在当前图层隐藏或显示 Markdown/文本等文档文件',
        'stats.files': '{count} 个文件',
        'stats.loc': '{count} 行',
        'stats.functions': '{count} 个函数',
        'stats.hidden': '{count} 个隐藏项',
        'canvas.aria': '2.5D 代码地图。点击块可查看，点击目录或模块可折叠或展开。',
        'fit': '适配',
        'fit.tooltip': '重置缩放和平移',
        'drag.pan': '拖动：移动',
        'drag.rotate': '拖动：旋转',
        'drag.tooltip': '切换拖动方式：移动地图，或旋转（左右=方位，上下=仰角）',
        'top': '俯视',
        'top.tooltip': '切换到俯视图，此时各块按平面位置选择，不再被前方柱体遮挡',
        'detail.note': '附加信息',
        'legend.emphasis': '标注',
        'emphasis.focus': '重点',
        'emphasis.related': '相关',
        'emphasis.context': '背景',
        'legend.marks': '高亮',
        'legend.more': '还有 {count} 项',
        'mark.planned': '计划修改',
        'mark.changed': '已修改',
        'empty.noFiles': '当前图层没有可见文件。请恢复隐藏项、关闭文档过滤或刷新地图。',
        'webgl.unavailable': '当前浏览器不支持 WebGL，无法绘制立体块。',
        'detail.hint': '点击块查看；点击目录或模块折叠或展开。',
        'detail.functionHint': '使用“函数”默认粒度按钮可显示函数块。',
        'detail.moduleHint': '模块当前已折叠；展开后显示其中的文件。',
        'detail.clusterHint': '使用聚类选择器查看全部聚类，或一次只看一个聚类。',
        'detail.hide': '从地图隐藏',
        'detail.expand': '展开',
        'detail.collapse': '折叠',
        'detail.showFunctions': '显示函数',
        'detail.hideFunctions': '收起函数',
        'detail.noFunctions': '这个文件没有可用的函数块。',
        'detail.selector': '选择器',
        'detail.kind': '类型',
        'detail.emphasis': '标注',
        'detail.score': '相关度',
        'detail.importance': '重要性',
        'detail.mark': '高亮',
        'detail.type': '文件类型',
        'detail.folder': '目录',
        'describe.action': '生成描述',
        'describe.regenerate': '重新生成描述',
        'describe.working': '生成中…',
        'describe.tooltip': '用当前会话模型为选中的范围生成描述，并保存为该块的附加信息。',
        'describe.done': '描述已生成。',
        'chat.add': '添加到对话',
        'chat.tooltip': '把这个 Omphalos 对象作为文字加入主对话输入框',
        'chat.added': '已加入主对话输入框',
        'chat.failed': '无法加入主对话输入框',
        'chat.unavailable': '当前主对话输入框不可用',
        'hidden.title': '已隐藏（{count}）',
        'hidden.show': '恢复',
        'hidden.more': '还有 {count} 项',
        'group.other': '未分组',
        'kind.file': '文件',
        'kind.dir': '目录',
        'kind.group': '模块',
        'kind.cluster': '聚类',
        'kind.function': '函数',
        'kind.root': '工作区',
        'attach.title': '为当前会话启用 Omphalos',
        'attach.body': '地图按会话工作目录构建。启用后，模型可以在后续对话中标注相关模块，并随代码改动更新视图。',
        'attach.action': '启用',
        'attach.note': '启用后，模型可在之后的对话中使用地图工具。',
        'organize.working': '模型正在把项目划分为模块…',
        'organize.working.detail': '每个仓库只自动划分一次。失败时会回退为目录视图。',
        'organize.failed': '初始模块划分失败，已回退为目录视图。',
        'organize.retry': '重试划分',
        'organize.repartition': '重新划分模块',
        'organize.repartition.tooltip': '让当前会话模型重新划分项目',
        'organize.repartition.confirm': '让模型重新划分项目并替换当前模块分组？',
        'error.dismiss': '关闭',
      },
    }

    const CSS = `
.omphalos-header-button {
  align-items: center;
  background: transparent;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  display: inline-flex;
  font: inherit;
  font-size: 12px;
  gap: 4px;
  height: 28px;
  padding: 0 7px;
  white-space: nowrap;
}
.omphalos-header-button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.omphalos-header-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.omphalos-page {
  background: var(--dsw-alias-bg-base);
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  font-size: var(--dsh-content-font-size-secondary, 12px);
  height: 100%;
  line-height: 1.4;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  position: relative;
}
.omphalos-bar {
  align-items: center;
  border-bottom: 0.5px solid var(--dsw-alias-border-l3);
  box-sizing: border-box;
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  padding: 8px 10px;
}
.omphalos-bar-sub { gap: 4px 8px; }
.omphalos-segment {
  background: var(--dsw-alias-bg-layer-2);
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm);
  display: inline-flex;
  padding: 2px;
}
.omphalos-segment-button {
  appearance: none;
  background: transparent;
  border: 0;
  border-radius: calc(var(--dsw-radius-sm) - 2px);
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  line-height: 1.35;
  padding: 3px 8px;
}
.omphalos-segment-button[aria-pressed="true"] {
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-stroke, 0 0 0 0.5px var(--dsw-alias-border-l3));
}
.omphalos-segment-button[aria-disabled="true"] { cursor: default; opacity: 0.45; }
.omphalos-btn {
  appearance: none;
  background: transparent;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm);
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  line-height: 1.35;
  padding: 3px 7px;
}
.omphalos-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.omphalos-btn[aria-pressed="true"] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.omphalos-btn:focus-visible, .omphalos-segment-button:focus-visible, .omphalos-select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.omphalos-btn:disabled { cursor: default; opacity: 0.45; }
.omphalos-btn[aria-disabled="true"] { cursor: default; opacity: 0.45; }
.omphalos-btn-quiet { border-color: transparent; }
.omphalos-spacer { flex: 1 1 auto; min-width: 0; }
.omphalos-summary { color: var(--dsw-alias-label-tertiary); display: flex; flex-wrap: wrap; font-size: 11px; gap: 3px 8px; min-width: 0; }
.omphalos-summary strong { color: var(--dsw-alias-label-secondary); font-weight: 500; }
.omphalos-select {
  appearance: auto;
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 11px;
  padding: 2px 5px;
}
.omphalos-field { align-items: center; color: var(--dsw-alias-label-tertiary); display: inline-flex; font-size: 11px; gap: 4px; }
.omphalos-canvas-wrap {
  background: var(--dsw-alias-bg-base);
  flex: 1 1 auto;
  isolation: isolate;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  position: relative;
}
.omphalos-map { color: var(--dsw-alias-label-primary); inset: 0; position: absolute; }
.omphalos-canvas { cursor: grab; display: block; height: 100%; position: relative; touch-action: none; user-select: none; width: 100%; z-index: 1; }
.omphalos-gl-canvas { display: block; height: 100%; inset: 0; pointer-events: none; position: absolute; width: 100%; z-index: 0; }
.omphalos-canvas:active { cursor: grabbing; }
.omphalos-legend {
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm);
  bottom: 10px;
  box-shadow: var(--dsw-elevation-soft);
  color: var(--dsw-alias-label-secondary);
  display: flex;
  flex-direction: column;
  font-size: 10px;
  gap: 5px;
  left: 10px;
  max-width: calc(100% - 174px);
  overflow-wrap: anywhere;
  padding: 6px 8px;
  pointer-events: none;
  position: absolute;
  z-index: 2;
}
.omphalos-legend-row { align-items: center; display: flex; flex-wrap: wrap; gap: 4px 9px; }
.omphalos-legend-label { color: var(--dsw-alias-label-tertiary); }
.omphalos-swatch { border-radius: 2px; display: inline-block; height: 8px; margin-right: 3px; vertical-align: -1px; width: 8px; }
.omphalos-mark-line { border-top: 2px solid currentColor; display: inline-block; height: 0; margin-right: 3px; vertical-align: middle; width: 12px; }
.omphalos-mark-line-planned { border-top-style: dashed; }
.omphalos-gradient { border: 0.5px solid var(--dsw-alias-border-l3); border-radius: 3px; height: 6px; width: 84px; }
.omphalos-view-actions { background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-sm); bottom: 10px; display: flex; gap: 2px; padding: 2px; position: absolute; right: 10px; z-index: 2; }
.omphalos-tooltip {
  background: var(--dsw-alias-tooltip-bg);
  border-radius: var(--dsw-radius-sm);
  box-shadow: var(--dsw-elevation-soft);
  color: var(--dsw-alias-tooltip-label);
  font-size: 11px;
  max-width: 240px;
  overflow-wrap: anywhere;
  padding: 6px 8px;
  pointer-events: none;
  position: absolute;
  z-index: 3;
}
.omphalos-tooltip-title { font-weight: 600; margin-bottom: 2px; }
.omphalos-tooltip-line { opacity: 0.78; }
.omphalos-empty {
  align-items: center;
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  inset: 0;
  justify-content: center;
  padding: 24px;
  pointer-events: none;
  position: absolute;
  text-align: center;
  z-index: 1;
}
.omphalos-canvas-note {
  align-items: center;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary);
  display: flex;
  inset: 0;
  justify-content: center;
  padding: 24px;
  position: absolute;
  text-align: center;
  z-index: 3;
}
.omphalos-footer {
  border-top: 0.5px solid var(--dsw-alias-border-l3);
  box-sizing: border-box;
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 6px;
  max-height: 190px;
  min-height: 0;
  overflow: auto;
  padding: 8px 10px;
}
.omphalos-footer-head { align-items: flex-start; display: flex; gap: 8px; min-width: 0; }
.omphalos-footer-title { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 600; overflow-wrap: anywhere; }
.omphalos-footer-path { color: var(--dsw-alias-label-tertiary); font-size: 10px; overflow-wrap: anywhere; }
.omphalos-footer-actions { align-items: center; display: flex; flex-wrap: wrap; gap: 4px; margin-left: auto; }
.omphalos-meta { color: var(--dsw-alias-label-tertiary); display: flex; flex-wrap: wrap; gap: 3px 9px; font-size: 10px; }
.omphalos-note { border-left: 2px solid var(--dsw-alias-border-l4); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.45; overflow-wrap: anywhere; padding-left: 8px; white-space: pre-wrap; }
.omphalos-note-title { color: var(--dsw-alias-label-tertiary); font-size: 10px; margin-bottom: 2px; }
.omphalos-hint { color: var(--dsw-alias-label-tertiary); font-size: 11px; }
.omphalos-hidden-head { align-items: center; color: var(--dsw-alias-label-tertiary); display: flex; font-size: 10px; gap: 4px; }
.omphalos-hidden-list { display: flex; flex-wrap: wrap; gap: 4px; }
.omphalos-chip {
  appearance: none;
  background: transparent;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 999px;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  padding: 2px 7px;
}
.omphalos-chip:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.omphalos-message { border-bottom: 0.5px solid var(--dsw-alias-border-l3); font-size: 11px; overflow-wrap: anywhere; padding: 5px 10px; }
.omphalos-message-row { align-items: center; display: flex; flex-wrap: wrap; gap: 6px; }
.omphalos-message-error { color: var(--dsw-alias-state-error-primary); }
.omphalos-message-notice { color: var(--dsw-alias-label-secondary); }
.omphalos-organize {
  align-items: center;
  background: var(--dsw-alias-bg-base);
  display: flex;
  flex-direction: column;
  gap: 6px;
  inset: 0;
  justify-content: center;
  padding: 24px;
  position: absolute;
  text-align: center;
  z-index: 2;
}
.omphalos-organize-title { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 600; }
.omphalos-organize-detail { color: var(--dsw-alias-label-tertiary); max-width: 280px; }
.omphalos-organize-spinner {
  animation: omphalos-spin 0.9s linear infinite;
  border: 2px solid var(--dsw-alias-border-l3);
  border-radius: 50%;
  border-top-color: var(--dsw-alias-brand-primary);
  height: 18px;
  width: 18px;
}
@keyframes omphalos-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .omphalos-organize-spinner { animation: none; }
}
.omphalos-state {
  align-items: center;
  color: var(--dsw-alias-label-tertiary);
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 10px;
  justify-content: center;
  min-height: 0;
  padding: 28px 20px;
  text-align: center;
}
.omphalos-state-title { color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 600; }
.omphalos-state-body { max-width: 340px; }
.omphalos-state-note { color: var(--dsw-alias-label-tertiary); font-size: 11px; }
.omphalos-state-error { color: var(--dsw-alias-state-error-primary); max-width: 360px; overflow-wrap: anywhere; }
.omphalos-primary {
  background: var(--dsw-alias-button-primary-fill);
  border: 0;
  border-radius: var(--dsw-radius-sm);
  color: var(--dsw-alias-label-primary-inverted);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  padding: 6px 12px;
}
.omphalos-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.omphalos-primary:disabled { cursor: default; opacity: 0.5; }
`

    function api(path, options = {}) {
      return fetch(API + path, {
        credentials: 'same-origin',
        cache: 'no-store',
        ...options,
        headers: {
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers ?? {}),
        },
      }).then(async response => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`)
        return data
      })
    }

    function encodeQuery(values) {
      const query = new URLSearchParams()
      for (const [key, value] of Object.entries(values)) query.set(key, String(value))
      return query.toString()
    }

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function formatCount(value) {
      const number = Number(value) || 0
      if (number >= 1_000_000) return `${(number / 1_000_000).toFixed(1)}m`
      if (number >= 10_000) return `${(number / 1000).toFixed(1)}k`
      return String(Math.round(number))
    }

    function findNode(node, selector, clusterId) {
      if (!node) return undefined
      if (node.selector === selector && (clusterId === undefined || clusterId === null || node.clusterId === clusterId)) {
        return node
      }
      for (const child of node.children ?? []) {
        const result = findNode(child, selector, clusterId)
        if (result !== undefined) return result
      }
      return undefined
    }

    function labelFor(node, t) {
      return node.other ? t('group.other') : String(node.label ?? '')
    }

    function kindLabel(kind, t) {
      const key = `kind.${kind}`
      return t(key)
    }

    function mapReferenceText(node, t) {
      if (!node || typeof node.selector !== 'string' || node.selector === '') return ''
      const type = node.kind === 'group' ? 'module' : node.kind === 'dir' ? 'folder' : node.kind
      return `[Omphalos ${type} ${JSON.stringify(labelFor(node, t))} | selector: ${JSON.stringify(node.selector)}] `
    }

    let colorProbeCanvas
    const colorCache = new Map()

    function rgbOf(value) {
      const key = String(value ?? '')
      if (colorCache.has(key)) return colorCache.get(key)
      if (colorProbeCanvas === undefined) {
        colorProbeCanvas = document.createElement('canvas')
        colorProbeCanvas.width = 1
        colorProbeCanvas.height = 1
      }
      const context = colorProbeCanvas.getContext('2d', { willReadFrequently: true })
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = '#000000'
      context.fillStyle = key
      context.fillRect(0, 0, 1, 1)
      const data = context.getImageData(0, 0, 1, 1).data
      const rgb = [data[0], data[1], data[2]]
      colorCache.set(key, rgb)
      return rgb
    }

    function rgba(value, alpha) {
      const [r, g, b] = Array.isArray(value) ? value : rgbOf(value)
      return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha))})`
    }

    function cssToRgba(value) {
      if (Array.isArray(value)) return [value[0] / 255, value[1] / 255, value[2] / 255, 1]
      const match = /^rgba?\(([^)]+)\)$/.exec(String(value ?? '').trim())
      if (!match) return [0, 0, 0, 1]
      const parts = match[1].split(',').map(Number)
      if (parts.length < 3 || parts.some(part => Number.isNaN(part))) return [0, 0, 0, 1]
      return [parts[0] / 255, parts[1] / 255, parts[2] / 255, parts.length > 3 ? parts[3] : 1]
    }

    function shade(value, factor) {
      const [r, g, b] = Array.isArray(value) ? value : rgbOf(value)
      return [r * factor, g * factor, b * factor]
    }

    function luminance(rgb) {
      const convert = channel => {
        const value = channel / 255
        return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * convert(rgb[0]) + 0.7152 * convert(rgb[1]) + 0.0722 * convert(rgb[2])
    }

    function contrastingText(color) {
      const rgb = Array.isArray(color) ? color : rgbOf(color)
      return luminance(rgb) > 0.48 ? '#111111' : '#ffffff'
    }

    function pointInPolygon(x, y, polygon) {
      let inside = false
      if (!polygon || polygon.length < 3) return false
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i].x
        const yi = polygon[i].y
        const xj = polygon[j].x
        const yj = polygon[j].y
        const intersects = ((yi > y) !== (yj > y))
          && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || Number.EPSILON) + xi)
        if (intersects) inside = !inside
      }
      return inside
    }

    function convexHull(points) {
      const sorted = [...points].sort((left, right) => left.x - right.x || left.y - right.y)
      if (sorted.length <= 2) return sorted
      const cross = (origin, a, b) => (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x)
      const lower = []
      for (const point of sorted) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop()
        lower.push(point)
      }
      const upper = []
      for (let index = sorted.length - 1; index >= 0; index -= 1) {
        const point = sorted[index]
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop()
        upper.push(point)
      }
      lower.pop()
      upper.pop()
      return lower.concat(upper)
    }

    function truncate(context, text, width) {
      if (width <= 0) return ''
      if (context.measureText(text).width <= width) return text
      let low = 0
      let high = text.length
      while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if (context.measureText(`${text.slice(0, middle)}…`).width <= width) low = middle
        else high = middle - 1
      }
      return low === 0 ? '' : `${text.slice(0, low)}…`
    }

    function axisLabel(t, metric) {
      return t(`metric.${metric}`)
    }

    function headerStats(payload, t) {
      const stats = payload.stats
      const parts = [
        t('stats.files', { count: formatCount(stats.visibleFiles) }),
        t('stats.loc', { count: formatCount(stats.visibleLoc) }),
      ]
      if (stats.visibleFunctions > 0) parts.push(t('stats.functions', { count: formatCount(stats.visibleFunctions) }))
      return parts.join(' · ')
    }

    const DEFAULT_YAW = -0.4
    // Match the former 2.5D look exactly: the old projection had a base
    // depth coefficient of 0.44 and a height coefficient of 0.42. Here that
    // is an orthographic camera with elevation asin(0.44), where the geometry
    // height is scaled so the projected height still contributes 0.42.
    const DEFAULT_ELEVATION = Math.asin(0.44)
    const HEIGHT_WORLD = 0.42 / Math.cos(DEFAULT_ELEVATION)
    const FLOOR_ELEVATION_WORLD = 0.0015
    const MIN_ELEVATION = 0.1
    const MAX_ELEVATION = 1.35
    const MIN_ZOOM = 0.2
    const MAX_ZOOM = 16
    const TOP_ELEVATION = Math.PI / 2 - 0.001
    const MAX_AREA_RATIO = 24
    const CLUSTER_PLATFORM_GAP = 0.03
    const MIN_HEIGHT_NORM = 0.1
    const ZERO_LEAF_HEIGHT_NORM = Math.min(MIN_HEIGHT_NORM / 2, 0.06)
    const MIN_LABEL_FONT = 8
    // Labels grow with the block's projected screen size (and therefore with
    // zoom), clamped between these screen-space limits.
    const MAX_LABEL_FONT = 56
    const TOP_LABEL_SCALE = 0.7
    const ROTATE_YAW_SPEED = 0.008
    const ROTATE_ELEVATION_SPEED = 0.006
    const FIT_PADDING = 20

    function cameraBasis(yaw, elevation) {
      const cy = Math.cos(yaw)
      const sy = Math.sin(yaw)
      const ce = Math.cos(elevation)
      const se = Math.sin(elevation)
      return {
        right: [cy, sy, 0],
        up: [-sy * se, cy * se, ce],
        forward: [sy * ce, -cy * ce, se],
      }
    }

    // Limit the max/min block area ratio before laying out children. This is a
    // legibility floor only; the reported metric values stay untouched.
    function visualWeights(children) {
      const raw = children.map(child => Math.max(Number(child.area) || 0, 0.000000001))
      const maximum = Math.max(...raw)
      const floor = maximum / MAX_AREA_RATIO
      return raw.map(value => Math.max(value, floor))
    }

    function squarify(children, weights, rect) {
      const result = new Array(children.length)
      const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)
      const totalArea = Math.max(0, rect.w * rect.h)
      const areas = weights.map(weight => totalArea * weight / totalWeight)
      const remaining = { ...rect }
      const rowIndices = []
      const rowAreas = []
      let index = 0

      function rowWorst(values) {
        if (values.length === 0) return Number.POSITIVE_INFINITY
        const side = Math.min(remaining.w, remaining.h)
        if (side <= 0) return Number.POSITIVE_INFINITY
        const sum = values.reduce((total, value) => total + value, 0)
        const max = Math.max(...values)
        const min = Math.min(...values)
        if (sum <= 0 || min <= 0) return Number.POSITIVE_INFINITY
        return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min))
      }

      function layoutRow() {
        if (rowAreas.length === 0) return
        const sum = rowAreas.reduce((total, value) => total + value, 0)
        if (remaining.w >= remaining.h) {
          const width = remaining.h > 0 ? sum / remaining.h : 0
          let y = remaining.y
          for (let item = 0; item < rowIndices.length; item += 1) {
            const height = width > 0 ? rowAreas[item] / width : 0
            result[rowIndices[item]] = { x: remaining.x, y, w: width, h: height }
            y += height
          }
          remaining.x += width
          remaining.w = Math.max(0, remaining.w - width)
        } else {
          const height = remaining.w > 0 ? sum / remaining.w : 0
          let x = remaining.x
          for (let item = 0; item < rowIndices.length; item += 1) {
            const width = height > 0 ? rowAreas[item] / height : 0
            result[rowIndices[item]] = { x, y: remaining.y, w: width, h: height }
            x += width
          }
          remaining.y += height
          remaining.h = Math.max(0, remaining.h - height)
        }
        rowIndices.length = 0
        rowAreas.length = 0
      }

      while (index < areas.length) {
        const next = areas[index]
        if (rowAreas.length > 0) {
          const before = rowWorst(rowAreas)
          const after = rowWorst([...rowAreas, next])
          if (after > before) layoutRow()
        }
        rowIndices.push(index)
        rowAreas.push(next)
        index += 1
      }
      layoutRow()
      return result
    }

    function buildMapLayout(root) {
      const leaves = []
      function layoutNode(node, rect, level, parent) {
        const entry = {
          node,
          rect,
          level,
          parent,
          children: [],
        }
        const children = Array.isArray(node.children) ? node.children : []
        if (children.length > 0) {
          const pad = level === 0 ? 0 : Math.min(rect.w, rect.h) * 0.036
          const inner = {
            x: rect.x + pad,
            y: rect.y + pad,
            w: Math.max(0, rect.w - pad * 2),
            h: Math.max(0, rect.h - pad * 2),
          }
          const weights = visualWeights(children)
          const childRects = squarify(children, weights, inner)
          const clusterGap = level === 0 && children.some(child => child.kind === 'cluster')
            ? Math.min(inner.w, inner.h) * CLUSTER_PLATFORM_GAP
            : 0
          for (const [index, child] of children.entries()) {
            const rect = childRects[index] ?? inner
            const separated = clusterGap > 0
              ? {
                  x: rect.x + clusterGap,
                  y: rect.y + clusterGap,
                  w: Math.max(0, rect.w - clusterGap * 2),
                  h: Math.max(0, rect.h - clusterGap * 2),
                }
              : rect
            entry.children.push(layoutNode(child, separated, level + 1, entry))
          }
        } else if (node.kind !== 'root') {
          leaves.push(entry)
        }
        return entry
      }
      const rootEntry = layoutNode(root, { x: 0, y: 0, w: 1, h: 1 }, 0, null)
      let maxRaw = 0
      for (const leaf of leaves) {
        const raw = Math.max(0, Number(leaf.node.height) || 0) * Math.max(0.01, Number(leaf.node.heightFactor) || 1)
        leaf.rawHeight = raw
        if (raw > maxRaw) maxRaw = raw
      }
      for (const leaf of leaves) {
        leaf.heightNorm = maxRaw > 0 && leaf.rawHeight > 0
          ? MIN_HEIGHT_NORM + (1 - MIN_HEIGHT_NORM) * (leaf.rawHeight / maxRaw) ** 0.64
          : ZERO_LEAF_HEIGHT_NORM
      }
      const maxHeight = leaves.reduce((maximum, leaf) => Math.max(maximum, leaf.heightNorm), 0)
      return { rootEntry, leaves, maxHeight, maxRaw }
    }

    function readTokenColor(wrapper, token) {
      const probe = document.createElement('span')
      probe.style.position = 'absolute'
      probe.style.visibility = 'hidden'
      probe.style.pointerEvents = 'none'
      probe.style.color = `var(${token})`
      wrapper.appendChild(probe)
      let value = ''
      try {
        value = getComputedStyle(probe).color
      } finally {
        probe.remove()
      }
      return value
    }

    function readTheme(wrapper) {
      const style = getComputedStyle(wrapper)
      return {
        text: style.color,
        textRgb: rgbOf(style.color),
        bg: readTokenColor(wrapper, '--dsw-alias-bg-base') || style.backgroundColor,
        bgRgb: rgbOf(readTokenColor(wrapper, '--dsw-alias-bg-base') || style.backgroundColor),
        accent: readTokenColor(wrapper, '--dsw-alias-brand-primary') || style.color,
        accentRgb: rgbOf(readTokenColor(wrapper, '--dsw-alias-brand-primary') || style.color),
        fontFamily: style.fontFamily || 'system-ui, sans-serif',
      }
    }

    function projectRect(project, rect, z = 0) {
      return [
        project(rect.x, rect.y, z),
        project(rect.x + rect.w, rect.y, z),
        project(rect.x + rect.w, rect.y + rect.h, z),
        project(rect.x, rect.y + rect.h, z),
      ]
    }

    function polygonPath(context, polygon) {
      context.beginPath()
      for (const [index, point] of polygon.entries()) {
        if (index === 0) context.moveTo(point.x, point.y)
        else context.lineTo(point.x, point.y)
      }
      context.closePath()
    }

    function boundsOfPolygon(polygon) {
      let minX = Number.POSITIVE_INFINITY
      let maxX = Number.NEGATIVE_INFINITY
      let minY = Number.POSITIVE_INFINITY
      let maxY = Number.NEGATIVE_INFINITY
      for (const point of polygon) {
        minX = Math.min(minX, point.x)
        maxX = Math.max(maxX, point.x)
        minY = Math.min(minY, point.y)
        maxY = Math.max(maxY, point.y)
      }
      return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
    }

    function findHit(x, y, hits) {
      // Leaves win over container floors.
      for (let index = hits.length - 1; index >= 0; index -= 1) {
        const hit = hits[index]
        if (hit.floor) continue
        if (pointInPolygon(x, y, hit.polygon)) return hit.node
      }
      // Among nested floors, the deeper container is the more specific target.
      // Depth ordering would make a nearer parent floor block a far child floor
      // even in top view, where front/back occlusion does not apply.
      let best = null
      for (const hit of hits) {
        if (!hit.floor) continue
        if (!pointInPolygon(x, y, hit.polygon)) continue
        if (
          best === null
          || hit.level > best.level
          || (hit.level === best.level && hit.order > best.order)
        ) {
          best = hit
        }
      }
      return best?.node ?? null
    }

    function Legend({ payload, t }) {
      const legend = payload?.legend
      const layer = payload?.layer
      if (!legend) return null
      const items = []
      if (legend.kind === 'metric') {
        const stops = Array.isArray(legend.stops) && legend.stops.length > 0
          ? legend.stops
          : [legend.low, legend.high]
        items.push(h('div', { className: 'omphalos-legend-row', key: 'metric' },
          h('span', { className: 'omphalos-legend-label' }, `${t('mapping.color')}: ${t('metric.' + legend.metric)}`),
          h('span', {
            className: 'omphalos-gradient',
            style: { background: `linear-gradient(90deg, ${stops.join(', ')})` },
          }),
          h('span', null, `${formatCount(legend.min)}–${formatCount(legend.max)}`),
        ))
      } else {
        items.push(h('div', { className: 'omphalos-legend-row', key: 'entries' },
          h('span', { className: 'omphalos-legend-label' }, t('mapping.color')),
          ...(legend.entries ?? []).map(entry => h('span', { key: entry.key },
            h('span', { className: 'omphalos-swatch', style: { background: entry.color } }),
            entry.key === 'other' ? t('group.other') : entry.label,
          )),
          legend.total > (legend.entries?.length ?? 0)
            && h('span', { key: 'more', className: 'omphalos-legend-label' },
              t('legend.more', { count: legend.total - (legend.entries?.length ?? 0) })),
        ))
      }
      if (layer?.emphasis && Object.keys(layer.emphasis).length > 0) {
        items.push(h('div', { className: 'omphalos-legend-row', key: 'emphasis' },
          h('span', { className: 'omphalos-legend-label' }, t('legend.emphasis')),
          h('span', null, h('span', { className: 'omphalos-swatch', style: { background: EMPHASIS_COLORS.focus } }), t('emphasis.focus')),
          h('span', null, h('span', { className: 'omphalos-swatch', style: { background: EMPHASIS_COLORS.related } }), t('emphasis.related')),
        ))
      }
      const markKinds = new Set(Object.values(layer?.marks ?? {}))
      const plannedColor = layer?.settings?.plannedColor ?? '#f59e0b'
      const changedColor = layer?.settings?.changedColor ?? '#22c55e'
      if (markKinds.size > 0) {
        const markItems = []
        if (markKinds.has('planned')) {
          markItems.push(h('span', { key: 'planned' },
            h('span', {
              className: 'omphalos-mark-line omphalos-mark-line-planned',
              style: { color: plannedColor },
            }),
            t('mark.planned'),
          ))
        }
        if (markKinds.has('changed')) {
          markItems.push(h('span', { key: 'changed' },
            h('span', {
              className: 'omphalos-mark-line',
              style: { color: changedColor },
            }),
            t('mark.changed'),
          ))
        }
        items.push(h('div', { className: 'omphalos-legend-row', key: 'marks' },
          h('span', { className: 'omphalos-legend-label' }, t('legend.marks')),
          ...markItems,
        ))
      }
      return h('div', { className: 'omphalos-legend', 'aria-hidden': false }, items)
    }

    function MapCanvas({
      payload, selected, selectedCluster, locked, lockDisabled, onToggleLock, t, otherLabel, onActivate,
    }) {
      const wrapRef = useRef(null)
      const canvasRef = useRef(null)
      const glCanvasRef = useRef(null)
      const glStateRef = useRef(null)
      const viewRef = useRef({
        yaw: DEFAULT_YAW,
        elevation: DEFAULT_ELEVATION,
        target: { x: 0.5, y: 0.5, z: 0 },
        zoom: 1,
        ready: false,
      })
      const dragModeRef = useRef('pan')
      const hitsRef = useRef([])
      const geometryRef = useRef(new Map())
      const dragRef = useRef(null)
      const themeRef = useRef({
        text: '#111111',
        textRgb: [17, 17, 17],
        bg: '#ffffff',
        bgRgb: [255, 255, 255],
        accent: '#22d3ee',
        accentRgb: [34, 211, 238],
        fontFamily: 'system-ui, sans-serif',
      })
      const drawRef = useRef(() => {})
      const [size, setSize] = useState({ w: 0, h: 0 })
      const [hover, setHover] = useState(null)
      const [pointer, setPointer] = useState({ x: 0, y: 0 })
      const [themeVersion, setThemeVersion] = useState(0)
      const [dragMode, setDragMode] = useState('pan')
      const [glUnavailable, setGlUnavailable] = useState(false)
      const [topView, setTopView] = useState(false)
      const topViewRef = useRef(false)
      const previousElevationRef = useRef(DEFAULT_ELEVATION)
      const layout = useMemo(() => buildMapLayout(payload.tree), [payload.tree])

      function cameraSetup(view) {
        const worldHeight = layout.maxHeight * HEIGHT_WORLD
        const center = { x: 0.5, y: 0.5, z: worldHeight / 2 }
        const target = view.ready ? view.target : center
        const radius = Math.max(0.0001, Math.hypot(0.5, 0.5, worldHeight / 2))
        const fitScale = Math.max(0.001, (Math.min(size.w, size.h) / 2 - FIT_PADDING) / radius)
        return {
          worldHeight,
          center,
          target,
          radius,
          fitScale,
          scale: fitScale * view.zoom,
          basis: cameraBasis(view.yaw, view.elevation),
        }
      }

      useEffect(() => {
        const wrap = wrapRef.current
        if (!wrap) return undefined
        const update = () => {
          const rect = wrap.getBoundingClientRect()
          const next = { w: Math.round(rect.width), h: Math.round(rect.height) }
          setSize(previous => previous.w === next.w && previous.h === next.h ? previous : next)
        }
        update()
        const observer = new ResizeObserver(update)
        observer.observe(wrap)
        return () => observer.disconnect()
      }, [])

      useEffect(() => {
        const wrap = wrapRef.current
        if (!wrap) return undefined
        const refreshTheme = () => {
          themeRef.current = readTheme(wrap)
          setThemeVersion(value => value + 1)
        }
        refreshTheme()
        const observer = new MutationObserver(refreshTheme)
        observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme', 'class', 'style'] })
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ds-dark-theme', 'class', 'style', 'data-platform'] })
        const media = window.matchMedia?.('(prefers-color-scheme: dark)')
        media?.addEventListener?.('change', refreshTheme)
        return () => {
          observer.disconnect()
          media?.removeEventListener?.('change', refreshTheme)
        }
      }, [])

      useEffect(() => {
        const canvas = glCanvasRef.current
        if (!canvas) return undefined
        // Blending produces premultiplied RGB; let the browser composite it as such.
        const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true })
        if (!gl) {
          setGlUnavailable(true)
          glStateRef.current = { gl: null }
          return undefined
        }
        const compile = (type, source) => {
          const shader = gl.createShader(type)
          gl.shaderSource(shader, source)
          gl.compileShader(shader)
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const message = gl.getShaderInfoLog(shader)
            gl.deleteShader(shader)
            throw new Error(`Omphalos WebGL shader failed: ${message}`)
          }
          return shader
        }
        const vertex = compile(gl.VERTEX_SHADER, `
          attribute vec3 a_position;
          attribute vec4 a_color;
          varying vec4 v_color;
          void main() {
            gl_Position = vec4(a_position, 1.0);
            v_color = a_color;
          }
        `)
        const fragment = compile(gl.FRAGMENT_SHADER, `
          precision mediump float;
          varying vec4 v_color;
          void main() {
            gl_FragColor = v_color;
          }
        `)
        const program = gl.createProgram()
        gl.attachShader(program, vertex)
        gl.attachShader(program, fragment)
        gl.linkProgram(program)
        gl.deleteShader(vertex)
        gl.deleteShader(fragment)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          const message = gl.getProgramInfoLog(program)
          gl.deleteProgram(program)
          throw new Error(`Omphalos WebGL program failed: ${message}`)
        }
        const buffer = gl.createBuffer()
        const lineBuffer = gl.createBuffer()
        glStateRef.current = {
          gl,
          program,
          position: gl.getAttribLocation(program, 'a_position'),
          color: gl.getAttribLocation(program, 'a_color'),
          buffer,
          lineBuffer,
        }
        return () => {
          gl.deleteBuffer(buffer)
          gl.deleteBuffer(lineBuffer)
          gl.deleteProgram(program)
          if (glStateRef.current?.gl === gl) glStateRef.current = null
        }
      }, [])

      function renderGeometry(floorFaces, leafFaces) {
        const state = glStateRef.current
        if (!state?.gl) return
        const glCanvas = glCanvasRef.current
        if (!glCanvas) return
        const gl = state.gl
        const dpr = Math.max(1, window.devicePixelRatio || 1)
        const pixelWidth = Math.max(1, Math.round(size.w * dpr))
        const pixelHeight = Math.max(1, Math.round(size.h * dpr))
        if (glCanvas.width !== pixelWidth || glCanvas.height !== pixelHeight) {
          glCanvas.width = pixelWidth
          glCanvas.height = pixelHeight
        }
        gl.viewport(0, 0, pixelWidth, pixelHeight)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
        const faces = [...floorFaces, ...leafFaces]
        if (faces.length === 0) return
        let minDepth = Number.POSITIVE_INFINITY
        let maxDepth = Number.NEGATIVE_INFINITY
        for (const face of faces) {
          for (const point of face.polygon) {
            if (point.depth < minDepth) minDepth = point.depth
            if (point.depth > maxDepth) maxDepth = point.depth
          }
        }
        const span = Math.max(1e-6, maxDepth - minDepth)
        const clipPoint = point => [
          (point.x / size.w) * 2 - 1,
          1 - (point.y / size.h) * 2,
          // Farther points have a larger clip z. The default LESS test keeps the nearest.
          2 * ((maxDepth - point.depth) / span) - 1,
        ]
        const pushVertex = (target, position, color) => {
          target.push(position[0], position[1], position[2], color[0], color[1], color[2], color[3])
        }
        const drawGroup = (group, writeDepth = true) => {
          const triangles = []
          const lines = []
          for (const face of group) {
            const points = face.polygon.map(clipPoint)
            const fill = cssToRgba(face.fill)
            const stroke = cssToRgba(face.stroke)
            for (let index = 1; index < points.length - 1; index += 1) {
              pushVertex(triangles, points[0], fill)
              pushVertex(triangles, points[index], fill)
              pushVertex(triangles, points[index + 1], fill)
            }
            for (let index = 0; index < points.length; index += 1) {
              pushVertex(lines, points[index], stroke)
              pushVertex(lines, points[(index + 1) % points.length], stroke)
            }
          }
          gl.useProgram(state.program)
          gl.enable(gl.DEPTH_TEST)
          gl.depthFunc(gl.LESS)
          gl.depthMask(writeDepth)
          gl.enable(gl.BLEND)
          // Straight-alpha source into a premultiplied canvas needs separate
          // alpha factors; using blendFunc would square alpha and hide floors.
          gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
          gl.disable(gl.CULL_FACE)
          gl.bindBuffer(gl.ARRAY_BUFFER, state.buffer)
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(triangles), gl.DYNAMIC_DRAW)
          gl.enableVertexAttribArray(state.position)
          gl.vertexAttribPointer(state.position, 3, gl.FLOAT, false, 28, 0)
          gl.enableVertexAttribArray(state.color)
          gl.vertexAttribPointer(state.color, 4, gl.FLOAT, false, 28, 12)
          gl.enable(gl.POLYGON_OFFSET_FILL)
          gl.polygonOffset(1, 1)
          gl.drawArrays(gl.TRIANGLES, 0, triangles.length / 7)
          gl.disable(gl.POLYGON_OFFSET_FILL)
          gl.bindBuffer(gl.ARRAY_BUFFER, state.lineBuffer)
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lines), gl.DYNAMIC_DRAW)
          gl.enableVertexAttribArray(state.position)
          gl.vertexAttribPointer(state.position, 3, gl.FLOAT, false, 28, 0)
          gl.enableVertexAttribArray(state.color)
          gl.vertexAttribPointer(state.color, 4, gl.FLOAT, false, 28, 12)
          gl.lineWidth(1)
          gl.drawArrays(gl.LINES, 0, lines.length / 7)
        }
        // Floors are translucent backdrops. Let nested floors blend and do
        // not let them write depth, otherwise they can disappear under the
        // per-pixel box depth buffer.
        drawGroup(floorFaces, false)
        drawGroup(leafFaces, true)
      }

      function draw() {
        const canvas = canvasRef.current
        if (!canvas || size.w <= 0 || size.h <= 0) return
        const context = canvas.getContext('2d')
        if (!context) return
        const dpr = Math.max(1, window.devicePixelRatio || 1)
        const pixelWidth = Math.max(1, Math.round(size.w * dpr))
        const pixelHeight = Math.max(1, Math.round(size.h * dpr))
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth
          canvas.height = pixelHeight
        }
        context.setTransform(dpr, 0, 0, dpr, 0, 0)
        context.clearRect(0, 0, size.w, size.h)
        hitsRef.current = []
        geometryRef.current = new Map()

        const leaves = layout.leaves
        if (leaves.length === 0) {
          renderGeometry([], [])
          return
        }
        const theme = themeRef.current
        const view = viewRef.current
        if (!view.ready) {
          view.target = { x: 0.5, y: 0.5, z: layout.maxHeight * HEIGHT_WORLD / 2 }
          view.ready = true
        }
        const camera = cameraSetup(view)
        const target = camera.target
        const scale = camera.scale
        const basis = camera.basis
        const project = (x, y, z) => {
          const dx = x - target.x
          const dy = (1 - y) - target.y
          const dz = z - target.z
          const camX = dx * basis.right[0] + dy * basis.right[1]
          const camY = dx * basis.up[0] + dy * basis.up[1] + dz * basis.up[2]
          const depth = dx * basis.forward[0] + dy * basis.forward[1] + dz * basis.forward[2]
          return {
            x: size.w / 2 + camX * scale,
            y: size.h / 2 - camY * scale,
            depth,
          }
        }
        const entryBaseDepth = entry => project(
          entry.rect.x + entry.rect.w / 2,
          entry.rect.y + entry.rect.h / 2,
          0,
        ).depth
        const hits = []
        const floorFaces = []
        const leafFaces = []
        const geometry = new Map()
        let order = 0

        const remember = (entry, type, polygon, hitPolygon, hitDepth = entryBaseDepth(entry)) => {
          const record = geometry.get(entry.node.selector) ?? { node: entry.node }
          if (type === 'floor') record.floor = polygon
          else record.top = polygon
          geometry.set(entry.node.selector, record)
          hits.push({
            node: entry.node,
            polygon: hitPolygon,
            order,
            level: entry.level,
            depth: hitDepth,
            floor: type === 'floor',
          })
          order += 1
        }

        const paintLabel = ({ node, polygon }) => {
          const bounds = boundsOfPolygon(polygon)
          const label = node.other ? otherLabel : String(node.label ?? '')
          if (!label) return
          if (labelOccluded(node, polygon)) return
          context.save()
          polygonPath(context, polygon)
          context.clip()
          if (bounds.w < 22 || bounds.h < 11) {
            context.restore()
            return
          }
          const maxWidth = Math.max(8, bounds.w - 8)
          const baseFontSize = Math.max(
            MIN_LABEL_FONT,
            Math.min(MAX_LABEL_FONT, Math.floor(Math.min(bounds.w / 7, bounds.h / 2.5))),
          )
          let fontSize = Math.max(MIN_LABEL_FONT, Math.floor(baseFontSize * TOP_LABEL_SCALE))
          context.font = `500 ${fontSize}px ${theme.fontFamily}`
          const fullWidth = context.measureText(label).width
          if (fullWidth > maxWidth && fullWidth > 0) {
            fontSize = Math.max(MIN_LABEL_FONT, Math.floor(fontSize * maxWidth / fullWidth))
            context.font = `500 ${fontSize}px ${theme.fontFamily}`
          }
          const text = truncate(context, label, maxWidth)
          if (text !== '') {
            context.fillStyle = contrastingText(node.color ?? '#94a3b8')
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.fillText(text, bounds.x + bounds.w / 2, bounds.y + bounds.h / 2)
          }
          context.restore()
        }

        const faceDepth = polygon => polygon.reduce((sum, point) => sum + point.depth, 0) / polygon.length

        // Depth is affine in screen space for this orthographic camera, so a
        // face can be tested at the exact label anchor instead of comparing
        // centroids of faces with very different sizes.
        const depthPlane = polygon => {
          if (!polygon || polygon.length < 3) return null
          const origin = polygon[0]
          for (let first = 1; first < polygon.length - 1; first += 1) {
            for (let second = first + 1; second < polygon.length; second += 1) {
              const a = polygon[first].x - origin.x
              const b = polygon[first].y - origin.y
              const c = polygon[first].depth - origin.depth
              const d = polygon[second].x - origin.x
              const e = polygon[second].y - origin.y
              const f = polygon[second].depth - origin.depth
              const determinant = a * e - b * d
              if (Math.abs(determinant) < 1e-7) continue
              const A = (c * e - b * f) / determinant
              const B = (a * f - c * d) / determinant
              return [A, B, origin.depth - A * origin.x - B * origin.y]
            }
          }
          return null
        }

        const depthAt = (plane, fallback, x, y) => plane === null
          ? fallback
          : plane[0] * x + plane[1] * y + plane[2]

        const labelOccluded = (node, polygon) => {
          // Top view has no front/back occlusion; only vertical nesting matters.
          if (topViewRef.current) return false
          const bounds = boundsOfPolygon(polygon)
          const x = bounds.x + bounds.w / 2
          const y = bounds.y + bounds.h / 2
          const labelPlane = depthPlane(polygon)
          const depth = depthAt(labelPlane, faceDepth(polygon), x, y)
          // Transparent container floors are backdrops; they should not hide
          // labels. Only opaque leaf geometry is allowed to occlude text.
          for (const face of leafFaces) {
            if (face.node === node || !pointInPolygon(x, y, face.polygon)) continue
            if (!face.depthPlane) face.depthPlane = depthPlane(face.polygon)
            if (depthAt(face.depthPlane, face.depth, x, y) > depth + 0.0001) return true
          }
          return false
        }

        const paintHighlight = (node, polygon) => {
          if (!polygon) return
          const outline = (lineWidth, alpha, dash = []) => {
            context.save()
            polygonPath(context, polygon)
            context.strokeStyle = rgba(theme.accentRgb, alpha)
            context.lineWidth = lineWidth
            context.lineJoin = 'round'
            context.setLineDash(dash)
            context.stroke()
            context.restore()
          }
          if (node.focused) outline(1.5, 0.9, [4, 3])
          if (
            hover?.selector === node.selector
            && (hover.clusterId ?? null) === (node.clusterId ?? null)
          ) {
            outline(1.5, 0.8)
          }
          if (selected === node.selector && (
            selectedCluster === undefined || selectedCluster === null || node.clusterId === selectedCluster
          )) {
            context.save()
            polygonPath(context, polygon)
            context.strokeStyle = rgba(theme.accentRgb, 0.22)
            context.lineWidth = 8
            context.lineJoin = 'round'
            context.stroke()
            context.restore()
            outline(2.4, 1)
          }
        }

        const paintMark = (node, polygon) => {
          if (!polygon || !node.markColor) return
          context.save()
          polygonPath(context, polygon)
          context.fillStyle = rgba(node.markColor, 0.22)
          context.fill()
          context.strokeStyle = rgba(node.markColor, 0.95)
          context.lineWidth = 2.2
          context.lineJoin = 'round'
          if (node.markKind === 'planned') context.setLineDash([6, 4])
          context.stroke()
          context.restore()
        }

        const drawFloor = entry => {
          if (entry.node.kind === 'root') return
          const floorZ = Math.min(0.02, Math.max(0.0005, entry.level * FLOOR_ELEVATION_WORLD))
          const polygon = projectRect(project, entry.rect, floorZ)
          const own = entry.node.ownEmphasis
          const ownColor = entry.node.ownColor ?? (own ? EMPHASIS_COLORS[own] : undefined)
          const fill = ownColor ? rgba(ownColor, 0.1) : rgba(theme.textRgb, 0.035 + Math.min(0.05, entry.level * 0.006))
          const stroke = ownColor ? rgba(ownColor, 0.8) : rgba(theme.textRgb, 0.1)
          floorFaces.push({
            polygon,
            fill,
            stroke,
            lineWidth: ownColor ? 1.2 : 0.7,
            depth: faceDepth(polygon),
            node: entry.node,
            top: false,
          })
          remember(entry, 'floor', polygon, polygon, entryBaseDepth(entry))
          paintHighlight(entry.node, polygon)
        }

        const drawLeaf = entry => {
          const node = entry.node
          const top = projectRect(project, entry.rect, entry.heightNorm * HEIGHT_WORLD)
          const bottom = projectRect(project, entry.rect, 0)
          const color = rgbOf(node.color ?? '#94a3b8')
          const topCenterY = top.reduce((sum, point) => sum + point.y, 0) / top.length
          const factors = [0.72, 0.86, 0.6, 0.72]
          const visibleSides = []
          const faceStart = leafFaces.length
          for (let index = 0; index < 4; index += 1) {
            const next = (index + 1) % 4
            // Only the top edge decides which vertical faces point at the
            // camera. Comparing the bottom edge makes tall boxes show their
            // far faces, which looks like broken perspective.
            const edgeMidY = (top[index].y + top[next].y) / 2
            if (edgeMidY <= topCenterY) continue
            visibleSides.push(index)
            const polygon = [bottom[index], bottom[next], top[next], top[index]]
            leafFaces.push({
              polygon,
              fill: rgba(shade(color, factors[index]), 1),
              stroke: rgba(shade(color, 0.48), 0.55),
              lineWidth: 0.6,
              depth: faceDepth(polygon),
              node,
              top: false,
            })
          }
          leafFaces.push({
            polygon: top,
            fill: rgba(color, 1),
            stroke: rgba(shade(color, 0.5), 0.55),
            lineWidth: 0.7,
            depth: faceDepth(top),
            node,
            top: true,
          })
          const hitPoints = [...top]
          for (const index of visibleSides) {
            hitPoints.push(bottom[index], bottom[(index + 1) % 4])
          }
          const hitPolygon = convexHull(hitPoints)
          const hitDepth = Math.max(0, ...leafFaces.slice(faceStart).map(face => face.depth))
          remember(entry, 'top', top, hitPolygon, hitDepth)
        }

        // Flatten the hierarchy for painting. Sorting by the depth of each
        // flat footprint avoids the old hierarchy bug where every child of a
        // folder was forced to one depth: a collapsed directory could then be
        // painted over a sibling's subdirectory that was actually nearer.
        const floorEntries = []
        const leafEntries = []
        const collectEntries = entry => {
          if (entry.node.kind === 'root') {
            for (const child of entry.children) collectEntries(child)
            return
          }
          if (entry.children.length > 0) {
            floorEntries.push(entry)
            for (const child of entry.children) collectEntries(child)
            return
          }
          leafEntries.push(entry)
        }
        collectEntries(layout.rootEntry)

        floorEntries
          .sort((left, right) => entryBaseDepth(left) - entryBaseDepth(right))
          .forEach(drawFloor)
        leafEntries
          .sort((left, right) => entryBaseDepth(left) - entryBaseDepth(right))
          .forEach(drawLeaf)
        leafFaces
          .sort((left, right) => left.depth - right.depth)
          .forEach(face => {
            if (face.top) {
              const occluded = labelOccluded(face.node, face.polygon)
              if (!occluded) paintMark(face.node, face.polygon)
              paintLabel({ node: face.node, polygon: face.polygon })
              if (!occluded) paintHighlight(face.node, face.polygon)
            }
          })
        renderGeometry(floorFaces, leafFaces)

        hits.sort((left, right) => left.depth - right.depth || left.order - right.order)
        hitsRef.current = hits
        geometryRef.current = geometry
      }

      drawRef.current = draw

      useEffect(() => {
        drawRef.current()
      }, [layout, selected, selectedCluster, hover?.selector, hover?.clusterId, size.w, size.h, themeVersion, otherLabel])

      useEffect(() => {
        const canvas = canvasRef.current
        if (!canvas) return undefined
        const onWheel = event => {
          event.preventDefault()
          const rect = canvas.getBoundingClientRect()
          const x = event.clientX - rect.left
          const y = event.clientY - rect.top
          const current = viewRef.current
          const camera = cameraSetup(current)
          const factor = Math.exp(-event.deltaY * 0.0014)
          const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, current.zoom * factor))
          if (nextZoom === current.zoom) return
          // Zoom around the pointer while keeping the camera target at the
          // view centre. The target shifts toward the point under the cursor.
          const a = (x - size.w / 2) / camera.scale
          const b = (size.h / 2 - y) / camera.scale
          const amount = 1 - 1 / (nextZoom / current.zoom)
          const target = {
            x: current.target.x + amount * (a * camera.basis.right[0] + b * camera.basis.up[0]),
            y: current.target.y + amount * (a * camera.basis.right[1] + b * camera.basis.up[1]),
            z: current.target.z + amount * (b * camera.basis.up[2]),
          }
          viewRef.current = { ...current, zoom: nextZoom, target }
          drawRef.current()
        }
        canvas.addEventListener('wheel', onWheel, { passive: false })
        return () => canvas.removeEventListener('wheel', onWheel)
      }, [layout, size.w, size.h])

      const localPoint = event => {
        const rect = canvasRef.current.getBoundingClientRect()
        return { x: event.clientX - rect.left, y: event.clientY - rect.top }
      }

      const hitAt = point => findHit(point.x, point.y, hitsRef.current)

      const onPointerDown = event => {
        if (event.button !== 0) return
        const point = localPoint(event)
        dragRef.current = {
          pointerId: event.pointerId,
          startX: point.x,
          startY: point.y,
          lastX: point.x,
          lastY: point.y,
          moved: false,
        }
        event.currentTarget.setPointerCapture?.(event.pointerId)
      }

      const onPointerMove = event => {
        const point = localPoint(event)
        const drag = dragRef.current
        if (drag && drag.pointerId === event.pointerId) {
          const distance = Math.hypot(point.x - drag.startX, point.y - drag.startY)
          if (!drag.moved && distance > 3) {
            drag.moved = true
            setHover(null)
          }
          if (drag.moved) {
            if (dragModeRef.current === 'rotate') {
              const view = viewRef.current
              const deltaY = point.y - drag.lastY
              let nextElevation
              if (topViewRef.current) {
                // In top view only yaw changes; vertical drag must not tilt the
                // view or exit top view.
                nextElevation = TOP_ELEVATION
              } else {
                nextElevation = Math.max(MIN_ELEVATION, Math.min(MAX_ELEVATION,
                  view.elevation + deltaY * ROTATE_ELEVATION_SPEED))
              }
              viewRef.current = {
                ...view,
                // Dragging left turns the map left, matching direct manipulation.
                yaw: view.yaw - (point.x - drag.lastX) * ROTATE_YAW_SPEED,
                elevation: nextElevation,
              }
            } else {
              const view = viewRef.current
              const camera = cameraSetup(view)
              const dx = point.x - drag.lastX
              const dy = point.y - drag.lastY
              viewRef.current = {
                ...view,
                target: {
                  x: view.target.x - dx / camera.scale * camera.basis.right[0] + dy / camera.scale * camera.basis.up[0],
                  y: view.target.y - dx / camera.scale * camera.basis.right[1] + dy / camera.scale * camera.basis.up[1],
                  z: view.target.z + dy / camera.scale * camera.basis.up[2],
                },
              }
            }
            drag.lastX = point.x
            drag.lastY = point.y
            setPointer(point)
            drawRef.current()
            return
          }
        }
        setPointer(point)
        const node = hitAt(point)
        setHover(previous => (
          previous?.selector === node?.selector
          && (previous?.clusterId ?? null) === (node?.clusterId ?? null)
            ? previous
            : node
        ))
      }

      const finishPointer = event => {
        const drag = dragRef.current
        if (drag && drag.pointerId === event.pointerId) {
          event.currentTarget.releasePointerCapture?.(event.pointerId)
          dragRef.current = null
          if (!drag.moved) {
            const point = localPoint(event)
            const node = hitAt(point)
            if (node) onActivate(node)
          }
        }
      }

      const onPointerLeave = () => {
        if (!dragRef.current) setHover(null)
      }

      const cancelPointer = event => {
        const drag = dragRef.current
        if (drag && drag.pointerId === event.pointerId) {
          event.currentTarget.releasePointerCapture?.(event.pointerId)
          dragRef.current = null
        }
        setHover(null)
      }

      const fit = () => {
        const view = viewRef.current
        viewRef.current = {
          ...view,
          target: { x: 0.5, y: 0.5, z: layout.maxHeight * HEIGHT_WORLD / 2 },
          zoom: 1,
          ready: true,
        }
        drawRef.current()
      }

      const toggleTopView = () => {
        const view = viewRef.current
        setHover(null)
        if (topViewRef.current) {
          viewRef.current = { ...view, elevation: previousElevationRef.current }
          topViewRef.current = false
          setTopView(false)
        } else {
          previousElevationRef.current = view.elevation
          viewRef.current = { ...view, elevation: TOP_ELEVATION }
          topViewRef.current = true
          setTopView(true)
        }
        drawRef.current()
      }

      const toggleDragMode = () => {
        const next = dragModeRef.current === 'pan' ? 'rotate' : 'pan'
        dragModeRef.current = next
        setDragMode(next)
        setHover(null)
      }

      const tooltip = hover ? (() => {
        const node = hover
        const label = labelFor(node, t)
        const lines = []
        if (node.selector && node.selector !== label) lines.push(node.selector)
        const meta = [`${t('stats.loc', { count: formatCount(node.loc) })}`]
        if (node.kind === 'dir') meta.push(t('detail.type') + ' ' + t('detail.folder'))
        else if (node.fileType) meta.push(t('detail.type') + ' ' + node.fileType)
        if (node.emphasis) meta.push(t('detail.emphasis') + ' ' + t(`emphasis.${node.emphasis}`))
        if (node.score > 0) meta.push(t('detail.score') + ' ' + node.score.toFixed(2))
        if (node.importance > 0) meta.push(t('detail.importance') + ' ' + Number(node.importance).toFixed(2))
        if (node.markKind) meta.push(t('detail.mark') + ' ' + t(`mark.${node.markKind}`))
        lines.push(meta.join(' · '))
        const left = pointer.x > size.w - 190 ? Math.max(8, pointer.x - 230) : pointer.x + 12
        const top = Math.min(pointer.y + 12, Math.max(8, size.h - 78))
        return h('div', {
          className: 'omphalos-tooltip',
          style: { left, top },
        },
          h('div', { className: 'omphalos-tooltip-title' }, label),
          lines.map((line, index) => h('div', { className: 'omphalos-tooltip-line', key: index }, line)),
        )
      })() : null

      return h('div', { className: 'omphalos-map', ref: wrapRef },
        h('canvas', { ref: glCanvasRef, className: 'omphalos-gl-canvas', 'aria-hidden': true }),
        h('canvas', {
          ref: canvasRef,
          className: 'omphalos-canvas',
          role: 'img',
          'aria-label': t('canvas.aria'),
          onPointerDown,
          onPointerMove,
          onPointerUp: finishPointer,
          onPointerCancel: cancelPointer,
          onPointerLeave,
        }),
        tooltip,
        glUnavailable && h('div', { className: 'omphalos-canvas-note', role: 'status' }, t('webgl.unavailable')),
        h(Legend, { payload, t }),
        h('div', { className: 'omphalos-view-actions' },
          h('button', {
            type: 'button',
            className: 'omphalos-btn',
            title: t('top.tooltip'),
            'aria-pressed': topView,
            onClick: toggleTopView,
          }, t('top')),
          h('button', {
            type: 'button',
            className: 'omphalos-btn',
            title: t(locked ? 'lock.tooltip.on' : 'lock.tooltip.off'),
            'aria-pressed': locked === true,
            disabled: lockDisabled === true,
            onClick: onToggleLock,
          }, t(locked ? 'lock.on' : 'lock.off')),
          h('button', {
            type: 'button',
            className: 'omphalos-btn',
            title: t('drag.tooltip'),
            'aria-pressed': dragMode === 'rotate',
            onClick: toggleDragMode,
          }, t(dragMode === 'rotate' ? 'drag.rotate' : 'drag.pan')),
          h('button', {
            type: 'button',
            className: 'omphalos-btn',
            title: t('fit.tooltip'),
            onClick: fit,
          }, t('fit')),
        ),
      )
    }

    function OmphalosBody(props) {
      const {
        sessionId, t, getLocale, inputActions, focusComposer,
      } = props
      const tabInfo = props.useTabInfo()
      const visible = tabInfo?.tab?.visible !== false
      const [data, setData] = useState(null)
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [selected, setSelected] = useState(null)
      const [selectedCluster, setSelectedCluster] = useState(null)
      const [describing, setDescribing] = useState(false)
      const [retryToken, setRetryToken] = useState(0)
      const busyRef = useRef(false)
      const loadingRef = useRef(true)
      const tRef = useRef(t)
      tRef.current = t

      useEffect(() => {
        let cancelled = false
        setData(null)
        setSelected(null)
        setSelectedCluster(null)
        setError('')
        setNotice('')
        setLoading(true)
        loadingRef.current = true
        if (!sessionId) {
          setError(tRef.current('error.session'))
          setLoading(false)
          loadingRef.current = false
          return () => { cancelled = true }
        }
        ;(async () => {
          try {
            let next = await api(`/view?${encodeQuery({ sessionId })}`)
            if (next.exists === false) {
              next = await api('/attach', {
                method: 'POST',
                body: JSON.stringify({ sessionId }),
              })
            }
            if (!cancelled) {
              setData(next)
              setError('')
            }
          } catch (cause) {
            if (!cancelled) setError(messageOf(cause))
          } finally {
            if (!cancelled) {
              setLoading(false)
              loadingRef.current = false
            }
          }
        })()
        return () => { cancelled = true }
      }, [sessionId, retryToken])

      useEffect(() => {
        if (!visible) return undefined
        let cancelled = false
        const timer = window.setInterval(async () => {
          if (busyRef.current || loadingRef.current) return
          try {
            const next = await api(`/view?${encodeQuery({ sessionId })}`)
            if (!cancelled) {
              setData(next)
              setError('')
            }
          } catch (cause) {
            if (!cancelled) setError(messageOf(cause))
          }
        }, 2000)
        return () => {
          cancelled = true
          window.clearInterval(timer)
        }
      }, [sessionId, visible])

      useEffect(() => {
        setSelected(null)
        setSelectedCluster(null)
      }, [data?.activeLayer, sessionId])

      useEffect(() => {
        if (!notice) return undefined
        const timer = window.setTimeout(() => setNotice(''), 4000)
        return () => window.clearTimeout(timer)
      }, [notice])

      useEffect(() => {
        if (!selected || data?.tree === undefined) return
        const found = findNode(data.tree, selected, selectedCluster)
        if (found === undefined) {
          setSelected(null)
          setSelectedCluster(null)
        } else if (selectedCluster === null && found.clusterId) {
          setSelectedCluster(found.clusterId)
        }
      }, [data, selected, selectedCluster])

      const activeLayer = data?.activeLayer ?? 'latest'
      const readOnlyArchive = activeLayer === 'archive'
      const node = selected ? findNode(data?.tree, selected, selectedCluster) : undefined

      async function runAction(task, options = {}) {
        if (busyRef.current) return undefined
        busyRef.current = true
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const next = await task()
          if (next !== undefined) setData(next)
          if (options.clearSelection === true) {
            setSelected(null)
            setSelectedCluster(null)
          }
          return next
        } catch (cause) {
          setError(messageOf(cause))
          return undefined
        } finally {
          busyRef.current = false
          setBusy(false)
        }
      }

      function applyPatch(patch, options = {}) {
        if (!data) return
        if (readOnlyArchive) {
          setNotice(t('archive.readonly'))
          return
        }
        return runAction(() => api('/apply', {
          method: 'POST',
          body: JSON.stringify({ sessionId, layer: activeLayer, patch, activate: options.activate === true }),
        }), options)
      }

      function switchLayer(target) {
        if (!data || target === data.activeLayer) return
        if (target === 'archive' && data.hasArchive !== true) {
          setNotice(t('archive.none.tooltip'))
          return
        }
        setSelected(null)
        setSelectedCluster(null)
        return runAction(() => api('/apply', {
          method: 'POST',
          body: JSON.stringify({ sessionId, layer: target, patch: {}, activate: true }),
        }))
      }

      function saveToArchive() {
        if (!data || readOnlyArchive) return
        if (data.hasArchive === true && typeof window !== 'undefined'
          && typeof window.confirm === 'function' && !window.confirm(t('save.confirm'))) {
          return
        }
        return runAction(async () => {
          const next = await api('/save', {
            method: 'POST',
            body: JSON.stringify({ sessionId }),
          })
          setNotice(t('save.done'))
          return next
        })
      }

      function restoreFromArchive() {
        if (!data) return
        if (data.hasArchive !== true) {
          setNotice(t('archive.none.tooltip'))
          return
        }
        if (typeof window !== 'undefined'
          && typeof window.confirm === 'function' && !window.confirm(t('restore.confirm'))) {
          return
        }
        setSelected(null)
        setSelectedCluster(null)
        return runAction(async () => {
          const next = await api('/restore', {
            method: 'POST',
            body: JSON.stringify({ sessionId }),
          })
          setNotice(t('restore.done'))
          return next
        }, { clearSelection: true })
      }

      function togglePalette() {
        if (!data || readOnlyArchive) return
        const palette = data.layer?.palette ?? { mode: 'default', previous: null }
        if (palette.mode === 'default' && !palette.previous) {
          setNotice(t('palette.tooltip.none'))
          return
        }
        return runAction(async () => {
          const next = await api('/palette', {
            method: 'POST',
            body: JSON.stringify({ sessionId, layer: data.activeLayer }),
          })
          setNotice(t('palette.done'))
          return next
        })
      }

      function setDisplayLevel(level) {
        if (!data || busyRef.current || readOnlyArchive || data.organization?.status === 'working') return
        if (!['module', 'file', 'function'].includes(level)) return
        return runAction(() => api('/level', {
          method: 'POST',
          body: JSON.stringify({ sessionId, level }),
        }))
      }

      function toggleLock() {
        if (!data || readOnlyArchive || data.organization?.status === 'working') return
        return applyPatch({ locked: data.layer?.locked !== true })
      }

      function toggleClustering() {
        if (!data) return
        const parts = data.layer?.clustering?.parts ?? []
        if (parts.length === 0) return
        return applyPatch({ clustering: { enabled: data.layer.clustering?.enabled !== true } })
      }

      function setClusterActive(value) {
        if (!data) return
        return applyPatch({ clustering: { active: value === '' ? null : value } })
      }

      function organizeMap() {
        if (!data || readOnlyArchive) return
        return runAction(() => api('/organize', {
          method: 'POST',
          body: JSON.stringify({ sessionId }),
        }))
      }

      function repartitionModules() {
        if (!data || readOnlyArchive) return
        if (data.layer.grouping.mode === 'groups' && typeof window !== 'undefined'
          && typeof window.confirm === 'function' && !window.confirm(t('organize.repartition.confirm'))) {
          return
        }
        return runAction(() => api('/organize', {
          method: 'POST',
          body: JSON.stringify({ sessionId, force: true }),
        }))
      }

      function refreshMap() {
        return runAction(() => api('/refresh', {
          method: 'POST',
          body: JSON.stringify({ sessionId }),
        }))
      }

      function detachMap() {
        setSelected(null)
        setSelectedCluster(null)
        return runAction(() => api('/detach', {
          method: 'POST',
          body: JSON.stringify({ sessionId }),
        }), { clearSelection: true })
      }

      function attachMap() {
        return runAction(() => api('/attach', {
          method: 'POST',
          body: JSON.stringify({ sessionId }),
        }), { clearSelection: true })
      }

      function toggleNode(target) {
        setSelected(target.selector)
        setSelectedCluster(target.clusterId ?? null)
        if (!data || busyRef.current || readOnlyArchive) return
        const layer = data.layer
        if (layer.locked === true) return
        let patch
        if (target.kind === 'dir' || target.kind === 'group') {
          patch = layer.collapsed.includes(target.selector)
            ? { expand: [target.selector] }
            : { collapse: [target.selector] }
        } else if (target.kind === 'file' && layer.granularity === 'function') {
          patch = layer.expanded.includes(target.selector)
            ? { collapse: [target.selector] }
            : { expand: [target.selector] }
        } else {
          return
        }
        runAction(() => api('/apply', {
          method: 'POST',
          body: JSON.stringify({ sessionId, layer: data.activeLayer, patch }),
        }))
      }

      function hideNode(target) {
        return applyPatch({ hide: [target.selector] }, { clearSelection: true })
      }

      function restoreHidden(selector) {
        return applyPatch({ show: [selector] })
      }

      function toggleDocuments() {
        if (!data) return
        return applyPatch({ filters: { hideDocuments: data.layer.filters?.hideDocuments !== true } })
      }

      async function generateDescription() {
        if (!node || busyRef.current || readOnlyArchive) return
        setDescribing(true)
        try {
          await runAction(async () => {
            const next = await api('/describe', {
              method: 'POST',
              body: JSON.stringify({
                sessionId,
                selector: node.selector,
                locale: typeof getLocale === 'function' ? getLocale() : 'en',
              }),
            })
            setNotice(t('describe.done'))
            return next
          })
        } finally {
          setDescribing(false)
        }
      }

      function addSelectedToChat() {
        if (!node) return
        if (
          inputActions === undefined
          || typeof inputActions.captureInsertion !== 'function'
          || typeof inputActions.insertText !== 'function'
        ) {
          setError(t('chat.unavailable'))
          return
        }
        const reference = mapReferenceText(node, t)
        if (reference === '') return
        try {
          const selection = inputActions.captureInsertion()
          const at = typeof selection?.end === 'number' ? selection.end : 0
          const span = { ...(selection ?? {}), start: at, end: at }
          const inserted = inputActions.insertText(`${at > 0 ? ' ' : ''}${reference}`, span)
          if (!inserted) {
            setNotice('')
            setError(t('chat.failed'))
            return
          }
        } catch {
          setNotice('')
          setError(t('chat.failed'))
          return
        }
        setError('')
        setNotice(t('chat.added'))
        if (typeof focusComposer === 'function') focusComposer(sessionId)
      }

      function toggleSelected() {
        if (node) toggleNode(node)
      }

      function renderMessage() {
        if (!error && !notice) return null
        return h('div', {
          className: `omphalos-message ${error ? 'omphalos-message-error' : 'omphalos-message-notice'}`,
          role: error ? 'alert' : 'status',
        }, error || notice)
      }

      function renderOrganizationFailure() {
        if (activeLayer !== 'latest' || data?.organization?.status !== 'failed') return null
        return h('div', {
          className: 'omphalos-message omphalos-message-error',
          role: 'alert',
        },
          h('div', { className: 'omphalos-message-row' },
            h('span', null, t('organize.failed')),
            h('button', {
              type: 'button',
              className: 'omphalos-btn',
              disabled: busy,
              onClick: organizeMap,
            }, t('organize.retry')),
          ),
          data.organization.error && h('div', { className: 'omphalos-hint' }, String(data.organization.error)),
        )
      }

      function renderArchiveNotice() {
        if (activeLayer !== 'archive') return null
        let time = ''
        if (Number.isFinite(data?.archiveUpdatedAt)) {
          try {
            time = new Date(data.archiveUpdatedAt).toLocaleString()
          } catch {
            time = ''
          }
        }
        return h('div', {
          className: 'omphalos-message omphalos-message-notice',
          role: 'status',
        }, t(time === '' ? 'archive.readonly' : 'archive.readonly.saved', { time }))
      }

      if (!sessionId) {
        return h('div', { className: 'omphalos-page' },
          h('div', { className: 'omphalos-state' },
            h('div', { className: 'omphalos-state-title' }, t('error.title')),
            h('div', { className: 'omphalos-state-error' }, t('error.session')),
          ),
        )
      }

      if (loading && data === null) {
        return h('div', { className: 'omphalos-page' },
          h('div', { className: 'omphalos-state' }, h('div', null, t('loading'))),
        )
      }

      if (data === null) {
        return h('div', { className: 'omphalos-page' },
          h('div', { className: 'omphalos-state' },
            h('div', { className: 'omphalos-state-title' }, t('error.title')),
            error && h('div', { className: 'omphalos-state-error' }, error),
            h('button', {
              type: 'button',
              className: 'omphalos-primary',
              onClick: () => setRetryToken(value => value + 1),
            }, t('error.retry')),
          ),
        )
      }

      if (data.attached !== true) {
        return h('div', { className: 'omphalos-page' },
          renderMessage(),
          h('div', { className: 'omphalos-state' },
            h('div', { className: 'omphalos-state-title' }, t('attach.title')),
            h('div', { className: 'omphalos-state-body' }, t('attach.body')),
            h('div', { className: 'omphalos-state-note' }, t('attach.note')),
            h('button', {
              type: 'button',
              className: 'omphalos-primary',
              disabled: busy,
              onClick: attachMap,
            }, busy ? t('loading') : t('attach.action')),
            error && h('div', { className: 'omphalos-state-error' }, error),
          ),
        )
      }

      const layer = data.layer
      const stats = data.stats
      const selectedNode = node
      const hasChildren = data.tree.children.length > 0
      const otherLabel = t('group.other')
      const hiddenItems = data.hiddenItems ?? []
      const sortArrow = layer.sortDir === 'asc' ? '↑' : '↓'
      let archiveTime = ''
      if (data.hasArchive === true && Number.isFinite(data.archiveUpdatedAt)) {
        try {
          archiveTime = new Date(data.archiveUpdatedAt).toLocaleString()
        } catch {
          archiveTime = ''
        }
      }
      const palette = layer.palette ?? { mode: 'default', previous: null }
      const paletteDefault = palette.mode === 'default'
      const paletteDisabled = paletteDefault && !palette.previous
      const paletteLabelKey = paletteDefault && palette.previous ? 'palette.previous' : 'palette.default'
      const paletteTooltipKey = paletteDisabled
        ? 'palette.tooltip.none'
        : paletteDefault
          ? 'palette.tooltip.previous'
          : 'palette.tooltip.default'
      const clustering = layer.clustering ?? { enabled: false, active: null, parts: [] }
      const clusterParts = clustering.parts ?? []
      const clusteringEnabled = clustering.enabled === true && clusterParts.length > 0
      const clusteringAvailable = clusterParts.length > 0
      const renderedClusterIds = new Set(
        clusteringEnabled
          ? (data.tree?.children ?? [])
            .filter(child => child.kind === 'cluster' && typeof child.clusterId === 'string')
            .map(child => child.clusterId)
          : [],
      )
      const renderedClusterParts = clusteringEnabled
        ? clusterParts.filter(part => renderedClusterIds.has(part.id))
        : clusterParts
      const clusterSelectValue = renderedClusterParts.some(part => part.id === clustering.active)
        ? clustering.active
        : ''
      const organizationWorking = data.organization?.status === 'working'
      const showOrganizeOverlay = data.activeLayer === 'latest' && organizationWorking
      const selectedMeta = selectedNode
        ? [
            kindLabel(selectedNode.kind, t),
            t('stats.loc', { count: formatCount(selectedNode.loc) }),
            selectedNode.kind === 'dir'
              ? `${t('detail.type')} ${t('detail.folder')}`
              : selectedNode.fileType && selectedNode.fileType !== 'none'
                ? `${t('detail.type')} ${selectedNode.fileType}`
                : null,
            selectedNode.emphasis ? `${t('detail.emphasis')} ${t(`emphasis.${selectedNode.emphasis}`)}` : null,
            selectedNode.score > 0 ? `${t('detail.score')} ${Number(selectedNode.score).toFixed(2)}` : null,
            selectedNode.importance > 0 ? `${t('detail.importance')} ${Number(selectedNode.importance).toFixed(2)}` : null,
            selectedNode.markKind ? `${t('detail.mark')} ${t(`mark.${selectedNode.markKind}`)}` : null,
          ].filter(Boolean)
        : []
      const isFolder = selectedNode && (selectedNode.kind === 'dir' || selectedNode.kind === 'group')
      const isCluster = selectedNode && selectedNode.kind === 'cluster'
      const isFileTree = selectedNode && selectedNode.kind === 'file'
      const showFileToggle = isFileTree && layer.granularity === 'function'
      const folderCollapsed = isFolder ? layer.collapsed.includes(selectedNode.selector) : false
      const functionsOpen = isFileTree ? layer.expanded.includes(selectedNode.selector) : false
      const hideDocuments = layer.filters?.hideDocuments === true
      const locked = layer.locked === true
      const lockDisabled = busy || organizationWorking || readOnlyArchive

      return h('div', { className: 'omphalos-page' },
        h('div', { className: 'omphalos-bar' },
          h('div', { className: 'omphalos-segment', role: 'group', 'aria-label': t('layer.label') },
            ['latest', 'archive'].map(name => h('button', {
              key: name,
              type: 'button',
              className: 'omphalos-segment-button',
              'aria-pressed': activeLayer === name,
              disabled: busy,
              'aria-disabled': name === 'archive' && data.hasArchive !== true ? 'true' : undefined,
              title: name === 'archive'
                ? (data.hasArchive !== true
                  ? t('archive.none.tooltip')
                  : archiveTime === '' ? undefined : t('archive.savedAt', { time: archiveTime }))
                : undefined,
              onClick: () => switchLayer(name),
            }, t(`layer.${name}`))),
          ),
          h('button', {
            type: 'button',
            className: 'omphalos-btn',
            disabled: busy || organizationWorking || readOnlyArchive,
            title: t(readOnlyArchive ? 'save.readonly.tooltip' : 'save.tooltip'),
            onClick: saveToArchive,
          }, t('save')),
          h('button', {
            type: 'button',
            className: 'omphalos-btn',
            disabled: busy || organizationWorking,
            'aria-disabled': data.hasArchive !== true ? 'true' : undefined,
            title: t(data.hasArchive === true ? 'restore.tooltip' : 'archive.none.tooltip'),
            onClick: restoreFromArchive,
          }, t('restore')),
          h('span', { className: 'omphalos-spacer' }),
          h('button', {
            type: 'button',
            className: 'omphalos-btn',
            disabled: busy,
            title: t('refresh.tooltip'),
            onClick: refreshMap,
          }, t('refresh')),
          h('button', {
            type: 'button',
            className: 'omphalos-btn',
            disabled: busy,
            title: t('detach.tooltip'),
            onClick: detachMap,
          }, t('detach')),
        ),
        h('div', { className: 'omphalos-bar omphalos-bar-sub' },
          h('div', { className: 'omphalos-summary' },
            h('span', null, h('strong', null, t('mapping.area')), ' ', t(`metric.${layer.mapping.area}`)),
            h('span', null, h('strong', null, t('mapping.height')), ' ', t(`metric.${layer.mapping.height}`)),
            h('span', null, h('strong', null, t('mapping.color')), ' ', t(`metric.${layer.mapping.color}`)),
            h('span', null, h('strong', null, t('mapping.sort')), ' ', t(`metric.${layer.sort}`), sortArrow),
            h('span', null, h('strong', null, t('mapping.grouping')), ' ', t(`grouping.${layer.grouping.mode}`)),
            h('span', null, h('strong', null, t('palette.label')), ' ', t(paletteDefault ? 'palette.current.default' : 'palette.current.custom')),
            h('span', null, headerStats(data, t)),
          ),
          h('button', {
            type: 'button',
            className: 'omphalos-btn',
            disabled: busy || organizationWorking || readOnlyArchive,
            title: t(readOnlyArchive ? 'archive.readonly' : 'documents.tooltip'),
            'aria-pressed': hideDocuments,
            onClick: toggleDocuments,
          }, t(hideDocuments ? 'documents.show' : 'documents.hide')),
          h('button', {
            type: 'button',
            className: 'omphalos-btn',
            disabled: busy || organizationWorking || readOnlyArchive,
            'aria-disabled': paletteDisabled ? 'true' : undefined,
            title: t(readOnlyArchive ? 'archive.readonly' : paletteTooltipKey),
            onClick: togglePalette,
          }, t(paletteLabelKey)),
          !readOnlyArchive
            && data.organization?.status !== 'failed' && data.organization?.status !== 'working'
            && h('button', {
              type: 'button',
              className: 'omphalos-btn',
              disabled: busy,
              title: t('organize.repartition.tooltip'),
              onClick: repartitionModules,
            }, t('organize.repartition')),
          h('button', {
            type: 'button',
            className: 'omphalos-btn',
            disabled: busy || organizationWorking || readOnlyArchive || !clusteringAvailable,
            title: t(!clusteringAvailable
              ? 'cluster.unavailable'
              : readOnlyArchive ? 'archive.readonly' : 'cluster.tooltip'),
            'aria-pressed': clusteringEnabled,
            onClick: toggleClustering,
          }, t('cluster.toggle')),
          clusteringEnabled && h('label', { className: 'omphalos-field' },
            h('span', null, t('cluster.active')),
            h('select', {
              className: 'omphalos-select',
              value: clusterSelectValue,
              disabled: busy || organizationWorking || readOnlyArchive,
              onChange: event => setClusterActive(event.target.value),
            },
              h('option', { value: '' }, t('cluster.all')),
              ...renderedClusterParts.map(part => h('option', { key: part.id, value: part.id }, part.label)),
            ),
          ),
          h('span', { className: 'omphalos-spacer' }),
          h('div', {
            className: 'omphalos-segment',
            role: 'group',
            'aria-label': t('level.label'),
          },
            ['module', 'file', 'function'].map(level => h('button', {
              key: level,
              type: 'button',
              className: 'omphalos-segment-button',
              'aria-pressed': layer.viewLevel === level,
              disabled: busy || organizationWorking || readOnlyArchive,
              title: t('level.tooltip'),
              onClick: () => setDisplayLevel(level),
            }, t(`level.${level}`))),
          ),
        ),
        renderArchiveNotice(),
        renderOrganizationFailure(),
        renderMessage(),
        h('div', { className: 'omphalos-canvas-wrap' },
          showOrganizeOverlay
            ? h('div', { className: 'omphalos-organize', role: 'status' },
              h('div', { className: 'omphalos-organize-spinner', 'aria-hidden': true }),
              h('div', { className: 'omphalos-organize-title' }, t('organize.working')),
              h('div', { className: 'omphalos-organize-detail' }, t('organize.working.detail')),
            )
            : h(MapCanvas, {
              key: sessionId,
              payload: data,
              selected,
              selectedCluster,
              locked,
              lockDisabled,
              onToggleLock: toggleLock,
              t,
              otherLabel,
              onActivate: toggleNode,
            }),
          !hasChildren && !showOrganizeOverlay && h('div', { className: 'omphalos-empty' }, t('empty.noFiles')),
        ),
        h('div', { className: 'omphalos-footer' },
          selectedNode
            ? h(React.Fragment, null,
              h('div', { className: 'omphalos-footer-head' },
                h('div', null,
                  h('div', { className: 'omphalos-footer-title' }, labelFor(selectedNode, t)),
                  h('div', { className: 'omphalos-footer-path' }, selectedNode.selector),
                ),
                h('div', { className: 'omphalos-footer-actions' },
                  h('button', {
                    type: 'button',
                    className: 'omphalos-btn',
                    disabled: inputActions === undefined || organizationWorking,
                    title: t('chat.tooltip'),
                    onClick: addSelectedToChat,
                  }, t('chat.add')),
                  (isFolder || showFileToggle) && h('button', {
                    type: 'button',
                    className: 'omphalos-btn',
                    disabled: busy || organizationWorking || readOnlyArchive || locked,
                    onClick: toggleSelected,
                  }, isFolder
                    ? t(folderCollapsed ? 'detail.expand' : 'detail.collapse')
                    : t(functionsOpen ? 'detail.hideFunctions' : 'detail.showFunctions')),
                  isCluster && h('button', {
                    type: 'button',
                    className: 'omphalos-btn',
                    disabled: busy || organizationWorking || readOnlyArchive,
                    onClick: () => applyPatch({
                      clustering: {
                        active: clustering.active === selectedNode.clusterId ? null : selectedNode.clusterId,
                      },
                    }),
                  }, t(clustering.active === selectedNode.clusterId ? 'cluster.showAll' : 'cluster.focus')),
                  !isCluster && h('button', {
                    type: 'button',
                    className: 'omphalos-btn',
                    disabled: busy || organizationWorking || readOnlyArchive,
                    title: t('describe.tooltip'),
                    onClick: generateDescription,
                  }, describing ? t('describe.working') : selectedNode.note ? t('describe.regenerate') : t('describe.action')),
                  !isCluster && h('button', {
                    type: 'button',
                    className: 'omphalos-btn',
                    disabled: busy || organizationWorking || readOnlyArchive,
                    onClick: () => hideNode(selectedNode),
                  }, t('detail.hide')),
                ),
              ),
              h('div', { className: 'omphalos-meta' }, ...selectedMeta.map((entry, index) => h('span', { key: index }, entry))),
              selectedNode.note && h('div', { className: 'omphalos-note' },
                h('div', { className: 'omphalos-note-title' }, t('detail.note')),
                h('div', null, selectedNode.note),
              ),
              selectedNode.kind === 'file' && layer.granularity === 'file' && h('div', { className: 'omphalos-hint' }, t('detail.functionHint')),
              selectedNode.kind === 'file' && functionsOpen && selectedNode.children.length === 0
                && h('div', { className: 'omphalos-hint' }, t('detail.noFunctions')),
              selectedNode.kind === 'group' && selectedNode.isModuleLeaf && folderCollapsed
                && h('div', { className: 'omphalos-hint' }, t('detail.moduleHint')),
              isCluster && h('div', { className: 'omphalos-hint' }, t('detail.clusterHint')),
            )
            : h('div', { className: 'omphalos-hint' }, t('detail.hint')),
          hiddenItems.length > 0 && h(React.Fragment, null,
            h('div', { className: 'omphalos-hidden-head' }, t('hidden.title', { count: hiddenItems.length })),
            h('div', { className: 'omphalos-hidden-list' },
              ...hiddenItems.map(item => h('button', {
                key: item.selector,
                type: 'button',
                className: 'omphalos-chip',
                disabled: busy || organizationWorking || readOnlyArchive,
                title: `${t('hidden.show')}: ${item.selector}`,
                onClick: () => restoreHidden(item.selector),
              }, item.label || item.selector)),
            ),
          ),
        ),
      )
    }

    function OmphalosIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 36 36',
        fill: 'none',
        'aria-hidden': true,
        focusable: 'false',
      },
        h('path', { d: 'M5 19 L8 16 L14 16 L11 19 Z', fill: '#93c5fd' }),
        h('path', { d: 'M5 19 H11 V27 H5 Z', fill: '#3b82f6' }),
        h('path', { d: 'M11 19 L14 16 V24 L11 27 Z', fill: '#1d4ed8' }),
        h('path', { d: 'M14 12 L17 9 L23 9 L20 12 Z', fill: '#67e8f9' }),
        h('path', { d: 'M14 12 H20 V27 H14 Z', fill: '#06b6d4' }),
        h('path', { d: 'M20 12 L23 9 V24 L20 27 Z', fill: '#0e7490' }),
        h('path', { d: 'M23 16 L26 13 L32 13 L29 16 Z', fill: '#fde68a' }),
        h('path', { d: 'M23 16 H29 V27 H23 Z', fill: '#f59e0b' }),
        h('path', { d: 'M29 16 L32 13 V24 L29 27 Z', fill: '#b45309' }),
      )
    }

    function HeaderAction({ open, t }) {
      return h('button', {
        type: 'button',
        className: 'omphalos-header-button',
        title: t('header.tooltip'),
        'aria-label': t('header.tooltip'),
        onClick: open,
      },
        h(OmphalosIcon, { size: 14 }),
        t('header'),
      )
    }

    function apply(ctx) {
      const t = ctx.locale.bind(NAMESPACE)

      ctx.effect(() => ctx.locale.register(NAMESPACE, DICT), 'omphalos: locale')

      ctx.effect(() => {
        const previous = document.getElementById('dsh-omphalos-style')
        if (previous) previous.remove()
        const style = document.createElement('style')
        style.id = 'dsh-omphalos-style'
        style.dataset.plugin = 'dsh-omphalos'
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'omphalos: styles')

      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: TAB_ID,
        kind: TAB_KIND,
        title: () => t('tab.title'),
        guide: [{
          id: 'open',
          order: 35,
          title: () => t('tab.title'),
          description: () => t('guide.description'),
          icon: OmphalosIcon,
        }],
      }), 'omphalos: tab type')

      ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
        name: 'conversation.session.header.actions',
        id: TAB_ID,
        order: 15,
        locale: NAMESPACE,
        inject: () => ({ open: () => ctx.sidebarRight.openTab(TAB_KIND) }),
      }, HeaderAction)), 'omphalos: header action')

      let focusComposer = null
      ctx.inject(['conversation', 'sessions'], scope => {
        const focus = sessionId => {
          const binding = scope.sessions.binding(sessionId)
          if (binding === undefined) return false
          try {
            scope.conversation.input.for(binding.ctx).focus()
            return true
          } catch {
            return false
          }
        }
        focusComposer = focus
        scope.effect?.(() => () => {
          if (focusComposer === focus) focusComposer = null
        }, 'omphalos: composer focus')
      })

      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: TAB_ID,
        locale: NAMESPACE,
        inject: () => ({
          getLocale: () => ctx.locale.getLocale().active,
          focusComposer: sessionId => focusComposer !== null && focusComposer(sessionId),
        }),
      }, OmphalosBody)), 'omphalos: tab body')
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply,
    }
  },
})

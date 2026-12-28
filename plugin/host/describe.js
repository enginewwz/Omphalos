import { readFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'
import { isDocumentationFile } from './view.js'

const MAX_NOTE_LENGTH = 4000
const MAX_FILES = 8
const MAX_FILE_CHARS = 7000
const MAX_TOTAL_CHARS = 24000
const MAX_LISTED_FILES = 120

const LANGUAGE_NAMES = new Map([
  ['zh', 'Simplified Chinese'],
  ['en', 'English'],
  ['ja', 'Japanese'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['de', 'German'],
  ['ru', 'Russian'],
  ['pt', 'Portuguese'],
])

export function findViewNode(node, selector) {
  if (!node) return undefined
  if (node.selector === selector) return node
  for (const child of node.children ?? []) {
    const result = findViewNode(child, selector)
    if (result !== undefined) return result
  }
  return undefined
}

function selectedFilePaths({ base, state, view, node, selector }) {
  if (node?.kind === 'file' || node?.kind === 'function') return [node.path]
  if (node?.kind === 'group') {
    const id = selector.startsWith('group:') ? selector.slice(6) : ''
    const groups = state.layers[state.activeLayer].grouping.groups
    if (id === 'other') {
      return [...base.files.keys()].filter(path => !groups.some(group =>
        group.paths.some(prefix => path === prefix || path.startsWith(`${prefix}/`))))
    }
    const group = groups.find(entry => entry.id === id)
    if (group !== undefined) {
      const paths = []
      const visitGroup = entry => {
        for (const path of entry.paths) paths.push(path)
        for (const child of groups) {
          if (child.parent === entry.id) visitGroup(child)
        }
      }
      visitGroup(group)
      return paths
    }
    const paths = []
    const visit = entry => {
      if (entry?.kind === 'file' || entry?.kind === 'function') {
        if (entry.path) paths.push(entry.path)
        return
      }
      for (const child of entry?.children ?? []) visit(child)
    }
    visit(node)
    return paths
  }
  if (node?.kind === 'dir') {
    const prefix = `${node.path}/`
    return [...base.files.keys()].filter(path => path === node.path || path.startsWith(prefix))
  }
  if (node?.kind === 'root') return [...base.files.keys()]
  if (typeof selector === 'string') {
    const path = selector.split('#')[0]
    if (base.files.has(path)) return [path]
  }
  return []
}

function fileSummary(file) {
  const parts = []
  if (file.loc) parts.push(`${file.loc} LOC`)
  if (file.functionCount !== undefined) parts.push(`${file.functionCount} functions`)
  if (file.fileType) parts.push(file.fileType)
  return parts.length > 0 ? ` (${parts.join(', ')})` : ''
}

function splitLines(text, limit) {
  if (text.length <= limit) return text
  return `${text.slice(0, Math.max(0, limit)).replace(/\s+$/, '')}\n… (truncated)`
}

export async function buildDescriptionPrompt({ base, view, state, selector, locale = 'en' }) {
  const node = findViewNode(view.tree, selector)
  if (node === undefined) throw new Error(`the selected scope is not visible: ${selector}`)
  const hideDocuments = state.layers[state.activeLayer].filters?.hideDocuments === true
  const paths = [...new Set(selectedFilePaths({ base, state, view, node, selector }))]
    .filter(path => base.files.has(path))
    .filter(path => !(hideDocuments && isDocumentationFile(base.files.get(path))))
    .sort((left, right) => {
      const a = base.files.get(left)
      const b = base.files.get(right)
      return (Number(b?.loc) || 0) - (Number(a?.loc) || 0)
    })
  const files = paths.map(path => base.files.get(path)).filter(Boolean)
  const lines = [
    'Scope in the code map:',
    `- label: ${node.label ?? ''}`,
    `- selector: ${selector}`,
    `- kind: ${node.kind ?? 'unknown'}`,
    `- files: ${files.length}`,
  ]
  if (node.kind === 'file' && node.path) lines.push(`- path: ${node.path}`)
  if (node.kind === 'dir' && node.path) lines.push(`- path: ${node.path}`)
  if (node.fileType) lines.push(`- dominant file type: ${node.fileType}`)
  if (Number.isFinite(Number(node.loc))) lines.push(`- lines of code: ${Number(node.loc)}`)
  if (Number.isFinite(Number(node.functions))) lines.push(`- functions: ${Number(node.functions)}`)
  if (Number.isFinite(Number(node.fileCount))) lines.push(`- files in scope: ${Number(node.fileCount)}`)
  if (Array.isArray(node.children) && node.children.length > 0) {
    const names = node.children.slice(0, 24).map(child => child.label).filter(Boolean)
    if (names.length > 0) lines.push(`- immediate children: ${names.join(', ')}${node.children.length > 24 ? ', …' : ''}`)
  }
  if (files.length > 0) {
    lines.push('', 'Files in this scope:')
    for (const file of files.slice(0, MAX_LISTED_FILES)) {
      lines.push(`- ${file.path}${fileSummary(file)}`)
    }
    if (files.length > MAX_LISTED_FILES) lines.push(`- … and ${files.length - MAX_LISTED_FILES} more`)
  }
  let remaining = MAX_TOTAL_CHARS
  const excerpts = []
  for (const file of files.slice(0, MAX_FILES)) {
    if (remaining <= 0) break
    const absolute = resolve(base.cwd, file.path)
    const rel = relative(base.cwd, absolute)
    if (rel === '' || isAbsolute(rel) || rel.startsWith('..')) continue
    let text
    try {
      text = await readFile(absolute, 'utf8')
    } catch {
      continue
    }
    if (text.includes('\u0000')) continue
    const clipped = splitLines(text, Math.min(MAX_FILE_CHARS, remaining))
    if (clipped.trim() === '') continue
    remaining -= clipped.length
    excerpts.push(`--- ${file.path} ---\n${clipped}`)
  }
  if (excerpts.length > 0) {
    lines.push('', 'Source excerpts:', ...excerpts)
  } else {
    lines.push('', 'No readable source excerpt was available for this scope.')
  }
  const language = LANGUAGE_NAMES.get(String(locale).toLowerCase().split('-')[0]) ?? 'English'
  const system = [
    'You are annotating one scope in a 2.5D code map of a software project.',
    'Write a concise, useful description of this scope using only the supplied context.',
    'Aim for 1-3 sentences. Explain what the scope is responsible for; for a folder, summarize its main pieces.',
    'Do not invent files, behavior, or requirements. Do not use Markdown headings, bullets, or a preamble.',
    'Return only the description text.',
    `Write in ${language}.`,
  ].join(' ')
  return { system, user: lines.join('\n'), label: node.label ?? selector }
}

export async function generateScopeDescription({
  service,
  sessionId,
  selector,
  locale = 'en',
  selection,
  stream,
  logger = console,
}) {
  if (typeof selector !== 'string' || selector.trim() === '') throw new Error('selector is required')
  if (!selection || typeof selection.provider !== 'string' || typeof selection.model !== 'string') {
    throw new Error('the session model is unavailable')
  }
  if (typeof stream !== 'function') throw new Error('description generation is unavailable')
  const inspector = await service.inspect(sessionId)
  if (inspector.state.activeLayer === 'archive') {
    throw new Error('the archive is read-only; restore it to Latest to edit it')
  }
  const prompt = await buildDescriptionPrompt({
    base: inspector.base,
    view: inspector.view,
    state: inspector.state,
    selector: selector.trim(),
    locale,
  })
  let description = ''
  for await (const chunk of stream({
    provider: selection.provider,
    model: selection.model,
    ...(typeof selection.reasoningEffort === 'string' ? { reasoningEffort: selection.reasoningEffort } : {}),
    system: prompt.system,
    messages: [{
      role: 'user',
      content: [{ type: 'text', text: prompt.user }],
    }],
    maxTokens: 800,
    temperature: 0.2,
    purpose: 'vibe-map-description',
  })) {
    if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') description += chunk.text
    if (chunk?.type === 'finish' && (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted')) {
      const message = chunk.reason?.failure?.message || 'the model did not finish the description'
      throw new Error(message)
    }
  }
  const text = description.trim()
  if (text === '') throw new Error('the model returned an empty description')
  const note = text.slice(0, MAX_NOTE_LENGTH).trimEnd()
  logger.info?.('vibe-map: generated description for %s (%s)', selector, prompt.label)
  return service.apply(sessionId, {
    layer: inspector.state.activeLayer,
    patch: { notes: [{ path: selector.trim(), text: note }] },
  })
}

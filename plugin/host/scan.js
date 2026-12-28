import { execFile } from 'node:child_process'
import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, extname, join, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { baseName, cleanPath, isChildPath, toPosix } from './util.js'

const execFileAsync = promisify(execFile)

export const MAX_FILES = 8000
const MAX_FILE_BYTES = 2 * 1024 * 1024
const MAX_CTAGS_BUFFER = 8 * 1024 * 1024
const CTAGS_TIMEOUT_MS = 20_000
const HOTNESS_COMMIT_LIMIT = 50

const IGNORED_DIRS = new Set([
  '.git', '.hg', '.svn', '.dsh', 'node_modules', 'bower_components',
  'dist', 'build', 'out', 'coverage', '.next', '.nuxt', '.cache', '.turbo',
  '.venv', 'venv', '__pycache__', '.pytest_cache', '.mypy_cache', 'target',
])

const BINARY_EXTENSIONS = new Set([
  '7z', 'a', 'avi', 'bin', 'bmp', 'class', 'db', 'dll', 'dmg', 'doc', 'docx',
  'dylib', 'exe', 'flac', 'gif', 'gz', 'ico', 'jar', 'jpeg', 'jpg', 'mov', 'mp3',
  'mp4', 'o', 'ogg', 'otf', 'pdf', 'png', 'pyc', 'so', 'sqlite', 'tar', 'tif',
  'tiff', 'ttf', 'wav', 'webm', 'webp', 'woff', 'woff2', 'xls', 'xlsx', 'xz',
  'zip', 'zst',
])

const SPECIAL_TYPES = new Map([
  ['dockerfile', 'docker'],
  ['makefile', 'make'],
  ['justfile', 'make'],
  ['gemfile', 'ruby'],
  ['rakefile', 'ruby'],
  ['procfile', 'config'],
])

const TYPE_ALIASES = new Map([
  ['cjs', 'js'], ['mjs', 'js'], ['jsx', 'js'],
  ['mts', 'ts'], ['cts', 'ts'], ['tsx', 'ts'],
  ['pyw', 'py'], ['pyi', 'py'],
  ['cc', 'cpp'], ['cxx', 'cpp'], ['hpp', 'cpp'], ['hh', 'cpp'], ['c++', 'cpp'],
  ['htm', 'html'], ['xhtml', 'html'],
  ['sh', 'shell'], ['bash', 'shell'], ['zsh', 'shell'], ['fish', 'shell'],
  ['yml', 'yaml'],
  ['mdx', 'md'], ['markdown', 'md'],
  ['scss', 'css'], ['sass', 'css'], ['less', 'css'],
])

export function fileTypeOf(name) {
  const lower = String(name).toLowerCase()
  if (SPECIAL_TYPES.has(lower)) return SPECIAL_TYPES.get(lower)
  const extension = extname(lower).slice(1)
  if (extension === '') return 'none'
  return TYPE_ALIASES.get(extension) ?? extension
}

export function dominantType(typeCounts) {
  let best = 'none'
  let bestCount = -1
  for (const [type, count] of Object.entries(typeCounts ?? {})) {
    if (count > bestCount || (count === bestCount && type < best)) {
      best = type
      bestCount = count
    }
  }
  return best
}

/** Run ctags over one source file and return function-like tags. */
export async function readFunctions(cwd, filePath) {
  const absolute = resolve(cwd, filePath)
  if (!isChildPath(cwd, absolute)) return []
  try {
    const { stdout } = await execFileAsync('ctags', [
      '--quiet',
      '--output-format=json',
      '--sort=no',
      '--fields=+n',
      '--fields=+l',
      '-f', '-',
      filePath,
    ], {
      cwd,
      timeout: CTAGS_TIMEOUT_MS,
      maxBuffer: MAX_CTAGS_BUFFER,
    })
    return parseCtags(stdout)
  } catch {
    return []
  }
}

const RESERVED_NAMES = new Set([
  'if', 'for', 'while', 'switch', 'catch', 'try', 'else', 'return', 'await',
  'with', 'case', 'do', 'new', 'typeof', 'function', 'class',
])

function parseCtags(stdout) {
  const tags = []
  for (const line of String(stdout).split('\n')) {
    if (line.trim() === '') continue
    let tag
    try {
      tag = JSON.parse(line)
    } catch {
      continue
    }
    if (!tag || tag._type !== 'tag') continue
    const kind = String(tag.kind ?? '')
    if (!['function', 'method', 'generator'].includes(kind)) continue
    const name = String(tag.name ?? '')
    if (name === '' || RESERVED_NAMES.has(name)) continue
    const lineNumber = Number(tag.line)
    if (!Number.isSafeInteger(lineNumber) || lineNumber < 1) continue
    tags.push({
      name,
      scope: typeof tag.scope === 'string' ? tag.scope : '',
      line: lineNumber,
    })
  }
  tags.sort((left, right) => left.line - right.line || left.name.localeCompare(right.name))
  return tags
}

export function buildFunctions(fileNode) {
  const tags = fileNode._functionTags ?? []
  const fileEnd = Math.max(1, fileNode.loc || 1)
  const seen = new Set()
  const functions = []
  for (const [index, tag] of tags.entries()) {
    if (functions.length >= 500) break
    const next = tags[index + 1]?.line ?? (fileEnd + 1)
    const end = Math.max(tag.line, Math.min(fileEnd, next - 1))
    const label = tag.scope ? `${tag.scope}.${tag.name}` : tag.name
    const selector = `${fileNode.path}#${tag.name}@${tag.line}`
    if (seen.has(selector)) continue
    seen.add(selector)
    functions.push({
      id: `fn:${selector}`,
      selector,
      kind: 'function',
      label,
      name: tag.name,
      path: fileNode.path,
      fileType: fileNode.fileType,
      module: fileNode.module,
      loc: Math.max(1, end - tag.line + 1),
      bytes: 0,
      line: tag.line,
      endLine: end,
      children: [],
    })
  }
  return functions
}

export async function ensureFunctions(cwd, fileNode) {
  if (fileNode.children.length > 0) {
    if (fileNode.functionCount === undefined) fileNode.functionCount = fileNode.children.length
    return fileNode.children
  }
  if (fileNode._functionsLoaded) return fileNode.children
  if (!fileNode._functionsPromise) {
    fileNode._functionsPromise = readFunctions(cwd, fileNode.path).then(tags => {
      fileNode._functionTags = tags
      fileNode.children = buildFunctions(fileNode)
      fileNode.functionCount = fileNode.children.length
      fileNode._functionsLoaded = true
      return fileNode.children
    }).finally(() => {
      fileNode._functionsPromise = undefined
    })
  }
  return fileNode._functionsPromise
}

async function listWithGit(cwd) {
  const { stdout } = await execFileAsync('git', [
    'ls-files', '-z', '--cached', '--others', '--exclude-standard',
  ], { cwd, maxBuffer: 32 * 1024 * 1024, timeout: 20_000 })
  const entries = stdout.split('\0').filter(Boolean).map(toPosix)
  return [...new Set(entries)]
}

/**
 * Count how many of the most recent non-merge commits touched each file.
 * This is a lightweight proxy for "hot spots" and is only used for display.
 */
async function readGitHotness(cwd) {
  const marker = '__VIBEMAP_COMMIT__'
  try {
    const { stdout } = await execFileAsync('git', [
      'log',
      '-z',
      '-n', String(HOTNESS_COMMIT_LIMIT),
      '--no-merges',
      `--pretty=format:%x00${marker}%x00`,
      '--name-only',
      '--relative',
      '--no-renames',
    ], { cwd, maxBuffer: 32 * 1024 * 1024, timeout: 20_000 })
    const counts = new Map()
    let commits = 0
    for (const token of stdout.split('\0')) {
      if (token === '') continue
      if (token.trim() === marker) {
        commits += 1
        continue
      }
      // With -z, git separates every path with NUL and prints the first path
      // of each commit after a newline. Do not trim the rest of the token:
      // spaces can legitimately belong to a filename, and -z keeps non-ASCII
      // paths unquoted regardless of core.quotePath (which matters on Windows).
      const raw = token.startsWith('\n') ? token.slice(1) : token
      if (raw === '') continue
      const path = cleanPath(toPosix(raw))
      if (path === '') continue
      counts.set(path, (counts.get(path) ?? 0) + 1)
    }
    if (commits === 0) return { available: false, commits: 0, files: counts }
    return { available: true, commits, files: counts }
  } catch {
    return { available: false, commits: 0, files: new Map() }
  }
}

async function walkDirectory(cwd, relative = '', output = []) {
  if (output.length > MAX_FILES) return output
  const absolute = join(cwd, relative)
  let entries
  try {
    entries = await readdir(absolute, { withFileTypes: true })
  } catch {
    return output
  }
  entries.sort((left, right) => left.name.localeCompare(right.name))
  for (const entry of entries) {
    if (output.length > MAX_FILES) break
    if (entry.isSymbolicLink()) continue
    const next = relative === '' ? entry.name : `${relative}/${entry.name}`
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue
      await walkDirectory(cwd, next, output)
    } else if (entry.isFile()) {
      output.push(next)
    }
  }
  return output
}

async function listFiles(cwd) {
  let paths
  let mode = 'git'
  try {
    paths = await listWithGit(cwd)
  } catch {
    mode = 'walk'
    paths = await walkDirectory(cwd)
  }
  paths = paths
    .map(cleanPath)
    .filter(path => path !== '')
    .filter(path => !path.split('/').some(segment => IGNORED_DIRS.has(segment)))
    .sort((left, right) => left.localeCompare(right))
  if (paths.length > MAX_FILES) {
    paths = paths.slice(0, MAX_FILES)
    return { paths, mode, truncated: true }
  }
  return { paths, mode, truncated: false }
}

function readFileMetric(content) {
  if (content.includes('\0')) return undefined
  if (content === '') return { loc: 0 }
  let loc = 0
  for (let index = 0; index < content.length; index += 1) {
    if (content.charCodeAt(index) === 10) loc += 1
  }
  if (!content.endsWith('\n')) loc += 1
  return { loc }
}

async function readSourceFile(cwd, relativePath) {
  const absolute = resolve(cwd, relativePath)
  if (!isChildPath(cwd, absolute)) return undefined
  let info
  try {
    info = await stat(absolute)
  } catch {
    return undefined
  }
  if (!info.isFile() || info.size > MAX_FILE_BYTES) return undefined
  const extension = extname(relativePath).toLowerCase().slice(1)
  if (BINARY_EXTENSIONS.has(extension)) return undefined
  let buffer
  try {
    buffer = await readFile(absolute)
  } catch {
    return undefined
  }
  const text = buffer.toString('utf8')
  const metric = readFileMetric(text)
  if (metric === undefined) return undefined
  return {
    loc: metric.loc,
    bytes: buffer.byteLength,
    fileType: fileTypeOf(basename(relativePath)),
  }
}

export async function scanRepository(cwd, options = {}) {
  const absoluteCwd = resolve(cwd)
  const { paths, mode, truncated } = await listFiles(absoluteCwd)
  const warnings = []
  if (truncated) warnings.push(`file list truncated at ${MAX_FILES} files`)
  if (mode === 'walk') warnings.push('git ls-files unavailable; used directory walk without .gitignore')
  const hotnessPromise = readGitHotness(absoluteCwd)

  const root = {
    id: 'root',
    selector: '',
    kind: 'root',
    label: baseName(absoluteCwd) || absoluteCwd,
    path: '',
    loc: 0,
    bytes: 0,
    children: [],
    fileCount: 0,
    typeCounts: {},
    hotness: 0,
  }
  const byPath = new Map()
  const directories = new Map([['', root]])
  const files = new Map()

  for (const relativePath of paths) {
    if (!isChildPath(absoluteCwd, resolve(absoluteCwd, relativePath))) continue
    const metric = await readSourceFile(absoluteCwd, relativePath)
    if (metric === undefined) continue
    const segments = relativePath.split('/')
    const fileName = segments[segments.length - 1]
    let parent = root
    for (const [index, segment] of segments.slice(0, -1).entries()) {
      const dirPath = segments.slice(0, index + 1).join('/')
      let node = directories.get(dirPath)
      if (node === undefined) {
        node = {
          id: `dir:${dirPath}`,
          selector: dirPath,
          kind: 'dir',
          label: segment,
          path: dirPath,
          loc: 0,
          bytes: 0,
          children: [],
          fileCount: 0,
          typeCounts: {},
          hotness: 0,
        }
        directories.set(dirPath, node)
        byPath.set(dirPath, node)
        parent.children.push(node)
      }
      parent = node
    }
    const fileNode = {
      id: `file:${relativePath}`,
      selector: relativePath,
      kind: 'file',
      label: fileName,
      path: relativePath,
      fileType: metric.fileType,
      module: segments[0] ?? fileName,
      loc: metric.loc,
      bytes: metric.bytes,
      children: [],
      fileCount: 1,
      typeCounts: { [metric.fileType]: 1 },
      hotness: 0,
    }
    files.set(relativePath, fileNode)
    byPath.set(relativePath, fileNode)
    parent.children.push(fileNode)
  }

  const hotness = await hotnessPromise
  for (const [path, count] of hotness.files) {
    const file = files.get(path)
    if (file !== undefined && count > 0) file.hotness = count
  }

  function aggregate(node) {
    if (node.kind === 'file') return
    let loc = 0
    let bytes = 0
    let fileCount = 0
    let totalHotness = 0
    const typeCounts = {}
    for (const child of node.children) {
      if (child.kind === 'dir') aggregate(child)
      loc += child.loc
      bytes += child.bytes
      fileCount += child.fileCount
      totalHotness += child.hotness ?? 0
      for (const [type, count] of Object.entries(child.typeCounts ?? {})) {
        typeCounts[type] = (typeCounts[type] ?? 0) + count
      }
    }
    node.loc = loc
    node.bytes = bytes
    node.fileCount = fileCount
    node.typeCounts = typeCounts
    node.hotness = totalHotness
  }
  aggregate(root)

  const stats = {
    files: files.size,
    directories: Math.max(0, directories.size - 1),
    loc: root.loc,
    bytes: root.bytes,
    fileTypes: Object.keys(root.typeCounts).sort(),
  }
  return {
    root,
    files,
    directories,
    byPath,
    cwd: absoluteCwd,
    mode,
    truncated,
    warnings,
    scannedAt: Date.now(),
    stats,
    git: {
      available: hotness.available,
      commits: hotness.commits,
      window: HOTNESS_COMMIT_LIMIT,
    },
  }
}

/** Add functions to an individual file node, caching them on the node. */
export async function loadFunctionsInto(cwd, fileNode) {
  if (fileNode.kind !== 'file') return []
  return ensureFunctions(cwd, fileNode)
}

export function resolveInside(cwd, relative) {
  const absolute = resolve(cwd, relative)
  if (!isChildPath(cwd, absolute)) throw new Error(`path escapes workspace: ${relative}`)
  return absolute
}

export function relativeFromAbsolute(cwd, absolutePath) {
  if (!isChildPath(cwd, absolutePath)) return undefined
  return toPosix(absolutePath.slice(cwd.length).replace(/^[/\\]+/, ''))
}

export { sep }

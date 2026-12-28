import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, posix } from 'node:path'

export const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function toPosix(value) {
  return String(value).replaceAll('\\', '/')
}

export function cleanPath(value) {
  const raw = String(value ?? '').trim().replaceAll('\\', '/')
  if (raw === '') return ''
  const cleaned = posix.normalize(raw).replace(/^\.\//, '').replace(/\/+$/, '')
  if (cleaned === '.' || cleaned === '..' || cleaned.startsWith('../') || cleaned.startsWith('/')) return ''
  return cleaned
}

export function isChildPath(parent, candidate) {
  const base = toPosix(parent).replace(/\/+$/, '')
  const target = toPosix(candidate)
  return target === base || target.startsWith(`${base}/`)
}

export function baseName(value) {
  const parts = String(value ?? '').split('/').filter(Boolean)
  return parts[parts.length - 1] ?? ''
}

export function validateSessionId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._:-]+$/.test(value)) {
    throw new Error('invalid sessionId')
  }
  return value
}

export async function readJsonFile(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if (error && error.code === 'ENOENT') return undefined
    throw error
  }
}

export async function writeJsonAtomic(file, value) {
  await mkdir(dirname(file), { recursive: true })
  const temporary = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await rename(temporary, file)
}

export function contentText(blocks) {
  if (!Array.isArray(blocks)) return ''
  return blocks
    .filter(block => block && block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('\n')
}

export function formatNumber(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '0'
  if (number >= 1_000_000) return `${(number / 1_000_000).toFixed(1)}m`
  if (number >= 10_000) return `${(number / 1000).toFixed(1)}k`
  return String(Math.round(number))
}

// Ark CLI adapter. The CLI owns the login and token refresh, so the plugin never
// reads, stores, or prints credentials.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createRequire } from 'node:module'
import { accessSync, constants, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

const execFileAsync = promisify(execFile)
const require = createRequire(import.meta.url)

const CLI_TIMEOUT_MS = 30_000
const MAX_BUFFER_BYTES = 8 * 1024 * 1024
const DAY_MS = 86_400_000

const BUNDLED_PLATFORM = { darwin: 'darwin', linux: 'linux', win32: 'win32' }[process.platform]
const BUNDLED_ARCH = { x64: 'x64', arm64: 'arm64' }[process.arch]
const BUNDLED_BINARY_PLATFORM = { darwin: 'darwin', linux: 'linux', win32: 'windows' }[process.platform]
const BUNDLED_BINARY_ARCH = { x64: 'amd64', arm64: 'arm64' }[process.arch]

export const REFRESH_MS = 3 * 60_000
export const RETRY_MS = 60_000

export class ArkCliError extends Error {
  constructor(code, cause) {
    super(code)
    this.name = 'ArkCliError'
    this.code = code
    this.cause = cause
  }
}

let bundledCliResolved = false
let bundledCli = null

function findBundledCli() {
  if (bundledCliResolved) return bundledCli
  bundledCliResolved = true
  if (!BUNDLED_PLATFORM || !BUNDLED_ARCH || !BUNDLED_BINARY_PLATFORM || !BUNDLED_BINARY_ARCH) return null

  const packageName = `@volcengine/ark-cli-${BUNDLED_PLATFORM}-${BUNDLED_ARCH}`
  try {
    const packageJson = require.resolve(`${packageName}/package.json`)
    const executable = join(
      dirname(packageJson),
      'bin',
      `arkcli-${BUNDLED_BINARY_PLATFORM}-${BUNDLED_BINARY_ARCH}${BUNDLED_PLATFORM === 'win32' ? '.exe' : ''}`,
    )
    if (!existsSync(executable)) return null
    if (process.platform !== 'win32') accessSync(executable, constants.X_OK)
    bundledCli = executable
  } catch {}
  return bundledCli
}

export function resolveArkInvocation(args) {
  const env = { ...process.env, ARKCLI_NO_UPDATE_NOTIFIER: '1' }
  if (process.env.ARKCLI_BIN) return { command: process.env.ARKCLI_BIN, args, env }
  const bundled = findBundledCli()
  if (bundled !== null) return { command: bundled, args, env }
  return { command: 'arkcli', args, env }
}

function firstJsonObject(text) {
  const value = String(text ?? '').replace(/^\uFEFF/, '').trim()
  if (value === '') return null
  try {
    return JSON.parse(value)
  } catch {}
  const start = value.indexOf('{')
  const end = value.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(value.slice(start, end + 1))
  } catch {
    return null
  }
}

function errorText(error) {
  const stderr = String(error?.stderr ?? '')
  const parsed = firstJsonObject(stderr)
  const detail = String(parsed?.error?.message ?? parsed?.message ?? '')
  return `${stderr}\n${detail}\n${String(error?.message ?? '')}`
}

function classifyCliError(error) {
  if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') return 'aborted'
  if (error?.code === 'ENOENT') return 'missing-cli'
  if (error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return 'failed'
  if (error?.killed || error?.code === 'ETIMEDOUT' || /timed?\s*out/i.test(String(error?.message ?? ''))) return 'timeout'

  const text = errorText(error)
  if (/profile\b[^\n]*\bnot found|not logged in|login required|please (?:run )?login|auth(?:entication)? (?:failed|expired)|unauthori[sz]ed|token (?:expired|invalid)|\b401\b|未登录|请先登录/i.test(text)) {
    return 'not-logged-in'
  }
  if (/not subscribed|no (?:active )?subscription|未开通|未订阅|套餐未开通/i.test(text)) return 'not-subscribed'
  if (/access ?denied|forbidden|permission denied|not authorized|无权限|权限不足|\b403\b/i.test(text)) return 'permission'
  return 'failed'
}

export async function runArk(args, { signal } = {}) {
  const invocation = resolveArkInvocation(args)
  try {
    const { stdout } = await execFileAsync(invocation.command, invocation.args, {
      encoding: 'utf8',
      timeout: CLI_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER_BYTES,
      env: invocation.env,
      windowsHide: true,
      signal,
    })
    const parsed = firstJsonObject(stdout)
    if (parsed === null) throw new ArkCliError('failed')
    return parsed
  } catch (error) {
    if (error instanceof ArkCliError) throw error
    throw new ArkCliError(classifyCliError(error), error)
  }
}

function finiteNumber(value, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function normalizeWindow(period) {
  const total = Math.max(0, finiteNumber(period?.total))
  const used = Math.max(0, finiteNumber(period?.used))
  const suppliedPercent = finiteNumber(period?.percent, Number.NaN)
  const percent = Number.isFinite(suppliedPercent)
    ? Math.max(0, suppliedPercent)
    : total > 0 ? (used / total) * 100 : 0
  return {
    label: String(period?.label ?? ''),
    used,
    total,
    percent,
    resetAt: typeof period?.reset_at === 'string' ? period.reset_at : null,
    remaining: Math.max(0, total - used),
    over: Math.max(0, used - total),
  }
}

export function parsePlan(plan) {
  const items = Array.isArray(plan?.items) ? plan.items : []
  const item = items.find((entry) => entry?.product === 'agent-plan') ?? items[0]
  if (item === undefined || item?.subscribed === false) throw new ArkCliError('not-subscribed')

  const periods = Array.isArray(item.periods) ? item.periods : []
  const find = (...labels) => periods.find((period) => labels.includes(String(period?.label ?? '').toLowerCase()))
  const monthly = find('monthly', 'month') ?? periods[periods.length - 1]
  const weekly = find('weekly', 'week')
  const fiveHour = find('5h', 'fivehour', 'five_hour', '5hour')
  if (monthly === undefined) throw new ArkCliError('failed')

  return {
    tier: String(item.tier ?? item.plan_tier ?? ''),
    edition: String(item.edition ?? ''),
    monthly: normalizeWindow(monthly),
    weekly: normalizeWindow(weekly),
    fiveHour: normalizeWindow(fiveHour),
  }
}

function formatLocalDate(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function shiftedMonthDate(iso, delta) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''))
  if (match === null) return null
  const target = new Date(Number(match[1]), Number(match[2]) - 1 + delta, 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  return new Date(target.getFullYear(), target.getMonth(), Math.min(Number(match[3]), lastDay))
}

function dayDistance(start, end) {
  const a = Date.parse(`${start}T00:00:00Z`)
  const b = Date.parse(`${end}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0
  return Math.round((b - a) / DAY_MS)
}

export function usageRange(monthly, now = new Date()) {
  const end = formatLocalDate(now)
  const fromReset = shiftedMonthDate(monthly?.resetAt, -1)
  const start = fromReset === null
    ? new Date(now.getFullYear(), now.getMonth(), 1)
    : fromReset
  let startText = formatLocalDate(start)
  if (startText > end) startText = end
  // The official API allows at most 31 days per request.
  if (dayDistance(startText, end) > 30) startText = formatLocalDate(new Date(now.getTime() - 30 * DAY_MS))
  return { start: startText, end }
}

export function parseDetails(document) {
  const rows = document?.details ?? document?.Details
  return Array.isArray(rows) ? rows : []
}

export function aggregateDetails(rows) {
  const byName = new Map()
  let totalTokens = 0
  let totalImages = 0
  let totalOther = 0

  for (const row of rows) {
    const name = String(row?.object_name ?? row?.ObjectName ?? '').trim()
    const usage = finiteNumber(row?.usage ?? row?.Usage, Number.NaN)
    if (name === '' || !Number.isFinite(usage) || usage < 0) continue
    let entry = byName.get(name)
    if (entry === undefined) {
      entry = { name, tokens: 0, images: 0, other: 0 }
      byName.set(name, entry)
    }
    const unit = String(row?.unit ?? row?.Unit ?? '').toLowerCase()
    if (unit === 'tokens' || unit === 'token') {
      entry.tokens += usage
      totalTokens += usage
    } else if (unit === 'images' || unit === 'image') {
      entry.images += usage
      totalImages += usage
    } else {
      entry.other += usage
      totalOther += usage
    }
  }

  const models = [...byName.values()]
    .filter((entry) => entry.tokens > 0 || entry.images > 0 || entry.other > 0)
    .sort((a, b) => (b.tokens - a.tokens) || (b.images - a.images) || (b.other - a.other) || a.name.localeCompare(b.name))
  return { models, totalTokens, totalImages, totalOther }
}

export async function fetchSnapshot({ signal, now = new Date() } = {}) {
  const planDocument = await runArk(['usage', 'plan', '--product', 'agent-plan', '--format', 'json'], { signal })
  const plan = parsePlan(planDocument)
  const range = usageRange(plan.monthly, now)

  let aggregate = { models: [], totalTokens: 0, totalImages: 0, totalOther: 0 }
  let modelErrorCode = null
  try {
    const detailDocument = await runArk(
      ['usage', 'plan-details', '--start', range.start, '--end', range.end, '--format', 'json'],
      { signal },
    )
    aggregate = aggregateDetails(parseDetails(detailDocument))
  } catch (error) {
    if (error?.code === 'aborted') throw error
    modelErrorCode = typeof error?.code === 'string' ? error.code : 'failed'
  }

  return {
    fetchedAt: now.getTime(),
    tier: plan.tier,
    edition: plan.edition,
    windows: {
      fiveHour: plan.fiveHour,
      weekly: plan.weekly,
      monthly: plan.monthly,
    },
    period: range,
    models: {
      rows: aggregate.models.slice(0, 20),
      modelCount: aggregate.models.length,
      totalTokens: aggregate.totalTokens,
      totalImages: aggregate.totalImages,
      totalOther: aggregate.totalOther,
      errorCode: modelErrorCode,
    },
  }
}

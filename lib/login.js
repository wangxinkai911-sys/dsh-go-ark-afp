// Ark CLI handles the SSO flow. The plugin only exposes the pairing link (and
// a QR code) and keeps the CLI process alive until the browser finishes.
import { spawn } from 'node:child_process'
import qrcode from 'qrcode-generator'
import { resolveArkInvocation } from './ark.js'

const LOGIN_TTL_MS = 10 * 60_000
const CODE_TTL_MS = 2 * 60_000
const MAX_OUTPUT_CHARS = 32 * 1024
const LOGIN_HOSTS = new Set(['ark.volcengine.com', 'signin.volcengine.com'])
const ANSI = /\u001B(?:\[[0-?]*[ -/]*[@-~]|[@-_])/g

function emptyState() {
  return { status: 'idle', url: '', qr: '', errorCode: null, startedAt: 0 }
}

let state = emptyState()
let child = null
let expiryTimer = null
let generation = 0
const listeners = new Set()

function snapshot() {
  return { ...state }
}

function notify() {
  const value = snapshot()
  for (const listener of [...listeners]) {
    try {
      listener(value)
    } catch {}
  }
}

function setState(patch) {
  state = { ...state, ...patch }
  notify()
}

export function getLoginState() {
  return snapshot()
}

export function subscribeLogin(listener) {
  listeners.add(listener)
  try {
    listener(snapshot())
  } catch {}
  return () => {
    listeners.delete(listener)
  }
}

function stripAnsi(text) {
  return String(text ?? '').replace(ANSI, '').replace(/\r/g, '')
}

function appendOutput(current, chunk) {
  const next = current + stripAnsi(chunk)
  return next.length > MAX_OUTPUT_CHARS ? next.slice(-MAX_OUTPUT_CHARS) : next
}

function extractLoginUrl(text) {
  const matches = stripAnsi(text).match(/https:\/\/[^\s"'<>]+/g) ?? []
  for (const raw of matches) {
    const candidate = raw.replace(/[).,;]+$/, '')
    if (candidate.length > 2048) continue
    try {
      const parsed = new URL(candidate)
      if (parsed.protocol === 'https:' && LOGIN_HOSTS.has(parsed.hostname)) return candidate
    } catch {}
  }
  return ''
}

function makeQr(url) {
  if (url === '' || url.length > 2048) return ''
  try {
    const qr = qrcode(0, 'M')
    qr.addData(url)
    qr.make()
    return qr.createDataURL(4, 8)
  } catch {
    return ''
  }
}

function withUrl(url) {
  return { url, qr: makeQr(url) }
}

function looksLikeAuthorizePending(text) {
  return /"stage"\s*:\s*"authorize_pending"/.test(text)
}

function loginErrorCode(text, phaseTwo = false) {
  if (/过期|expired|timeout|Time out/i.test(text)) return 'expired'
  if (!phaseTwo) return 'failed'
  if (/没有待完成|会话不存在|no pending|session not found|TTL/i.test(text)) return 'expired'
  if (/base64|解码失败|invalid|无效|state 不匹配|token/i.test(text)) return 'code-failed'
  return 'failed'
}

function clearExpiry() {
  if (expiryTimer !== null) {
    clearTimeout(expiryTimer)
    expiryTimer = null
  }
}

function armExpiry(gen, ms, code) {
  clearExpiry()
  expiryTimer = setTimeout(() => {
    if (gen !== generation) return
    generation += 1
    stopProcess()
    state = { ...emptyState(), status: 'error', errorCode: code }
    notify()
  }, ms)
  expiryTimer.unref?.()
}

function stopProcess() {
  const proc = child
  child = null
  if (proc !== null) {
    try {
      proc.kill('SIGTERM')
    } catch {}
  }
}

export function cancelLogin() {
  generation += 1
  clearExpiry()
  stopProcess()
  state = emptyState()
  notify()
}

export function startLogin({ force = false } = {}) {
  if (!force && ['starting', 'waiting', 'verifying', 'needs-code'].includes(state.status)) return snapshot()
  clearExpiry()
  stopProcess()
  generation += 1
  const gen = generation
  state = { ...emptyState(), status: 'starting', startedAt: Date.now() }
  notify()

  let output = ''
  let settled = false
  let proc
  try {
    const invocation = resolveArkInvocation(['auth', 'login', '--no-browser'])
    proc = spawn(invocation.command, invocation.args, {
      env: invocation.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
  } catch (error) {
    setState({ status: 'error', errorCode: error?.code === 'ENOENT' ? 'missing-cli' : 'failed' })
    return snapshot()
  }
  child = proc

  const onData = (chunk) => {
    if (gen !== generation) return
    output = appendOutput(output, chunk)
    if (state.url === '') {
      const url = extractLoginUrl(output)
      if (url !== '') setState({ status: 'waiting', ...withUrl(url) })
    }
  }
  proc.stdout?.on('data', onData)
  proc.stderr?.on('data', onData)

  proc.on('error', (error) => {
    if (gen !== generation || settled) return
    settled = true
    child = null
    setState({ status: 'error', errorCode: error?.code === 'ENOENT' ? 'missing-cli' : 'failed', url: '', qr: '' })
  })
  proc.on('close', (code) => {
    if (gen !== generation || settled) return
    settled = true
    child = null
    clearExpiry()
    if (code !== 0) {
      setState({ status: 'error', errorCode: loginErrorCode(output), url: '', qr: '' })
      return
    }
    if (looksLikeAuthorizePending(output)) {
      const url = state.url || extractLoginUrl(output)
      if (url === '') {
        setState({ status: 'error', errorCode: 'failed', url: '', qr: '' })
        return
      }
      setState({ status: 'needs-code', ...withUrl(url), errorCode: null })
      armExpiry(gen, LOGIN_TTL_MS, 'expired')
      return
    }
    setState({ status: 'success', url: '', qr: '', errorCode: null })
  })

  armExpiry(gen, LOGIN_TTL_MS, 'expired')
  return snapshot()
}

export function completeLogin(rawCode) {
  if (state.status !== 'needs-code') return false
  const code = String(rawCode ?? '').replace(/\s+/g, '')
  if (code === '' || code.length > 500) return false

  clearExpiry()
  stopProcess()
  generation += 1
  const gen = generation
  const url = state.url
  const qr = state.qr
  state = { ...emptyState(), status: 'verifying', url, qr, startedAt: state.startedAt }
  notify()

  let output = ''
  let settled = false
  let proc
  try {
    const invocation = resolveArkInvocation(['auth', 'login', '--no-browser', '--code', code])
    proc = spawn(invocation.command, invocation.args, {
      env: invocation.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
  } catch (error) {
    setState({ status: 'needs-code', errorCode: error?.code === 'ENOENT' ? 'missing-cli' : 'code-failed' })
    return false
  }
  child = proc

  const onData = (chunk) => {
    if (gen !== generation) return
    output = appendOutput(output, chunk)
  }
  proc.stdout?.on('data', onData)
  proc.stderr?.on('data', onData)

  proc.on('error', (error) => {
    if (gen !== generation || settled) return
    settled = true
    child = null
    setState({ status: 'needs-code', errorCode: error?.code === 'ENOENT' ? 'missing-cli' : 'code-failed' })
  })
  proc.on('close', (code) => {
    if (gen !== generation || settled) return
    settled = true
    child = null
    clearExpiry()
    if (code === 0) {
      setState({ status: 'success', url: '', qr: '', errorCode: null })
      return
    }
    const errorCode = loginErrorCode(output, true)
    if (errorCode === 'expired') {
      setState({ status: 'error', errorCode: 'expired', url: '', qr: '' })
    } else {
      setState({ status: 'needs-code', errorCode: errorCode === 'failed' ? 'code-failed' : errorCode })
    }
  })

  armExpiry(gen, CODE_TTL_MS, 'code-failed')
  return true
}

import { fetchSnapshot, REFRESH_MS, RETRY_MS } from './ark.js'
import { getLoginState, subscribeLogin } from './login.js'

let cached = null
let lastError = null
let pending = null
let controller = null
let loading = false
let nextRetryAt = 0
const listeners = new Set()

function state() {
  return { data: cached, errorCode: lastError, loading, login: getLoginState() }
}

function notify() {
  const snapshot = state()
  for (const listener of [...listeners]) {
    try {
      listener(snapshot)
    } catch {}
  }
}

export function refresh(force = true) {
  if (pending !== null) return pending
  if (!force && cached !== null && Date.now() - cached.fetchedAt < REFRESH_MS) return Promise.resolve(cached)
  if (!force && Date.now() < nextRetryAt) return Promise.resolve(cached)

  const ac = new AbortController()
  controller = ac
  loading = true
  nextRetryAt = 0
  notify()

  const task = fetchSnapshot({ signal: ac.signal })
    .then((data) => {
      cached = data
      lastError = null
      return data
    })
    .catch((error) => {
      if (error?.code !== 'aborted') {
        lastError = typeof error?.code === 'string' ? error.code : 'failed'
        nextRetryAt = Date.now() + RETRY_MS
      }
      return null
    })
    .finally(() => {
      if (controller === ac) {
        controller = null
        pending = null
        loading = false
        notify()
      }
    })

  pending = task
  return task
}

export function ensureFresh(force = false) {
  if (!force && ['starting', 'waiting', 'needs-code', 'verifying'].includes(getLoginState().status)) {
    return Promise.resolve(cached)
  }
  return refresh(force)
}

export function subscribe(listener) {
  listeners.add(listener)
  try {
    listener(state())
  } catch {}
  void ensureFresh()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      // A checker, a closing panel, or a hidden strip should not leave a CLI
      // process running in the background.
      controller?.abort()
      controller = null
      pending = null
      loading = false
    }
  }
}

export function currentState() {
  return state()
}

let previousLoginStatus = getLoginState().status

subscribeLogin((login) => {
  const previous = previousLoginStatus
  previousLoginStatus = login.status
  if (login.status === 'success' && previous !== 'success') {
    if (listeners.size > 0) {
      // A login attempt may overlap an older retry that still uses the expired
      // session. Drop that request so the next query sees the new credentials.
      controller?.abort()
      controller = null
      pending = null
      loading = false
      void refresh(true)
    }
  }
  notify()
})

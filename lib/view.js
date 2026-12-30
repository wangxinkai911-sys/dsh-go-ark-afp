const BRAND_ZH = '方舟 Agent Plan'
const BRAND_EN = 'Ark Agent Plan'

function isEnglish(locale) {
  return String(locale ?? '').toLowerCase().startsWith('en')
}

function pick(isEn, zh, en) {
  return isEn ? en : zh
}

function numberTag(isEn) {
  return isEn ? 'en-US' : 'zh-CN'
}

function formatNumber(value, isEn, maximumFractionDigits = 0) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return new Intl.NumberFormat(numberTag(isEn), { maximumFractionDigits }).format(n)
}

function formatCompact(value, isEn) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return new Intl.NumberFormat(numberTag(isEn), { notation: 'compact', maximumFractionDigits: 1 }).format(n)
}

function formatPercent(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return `${n.toFixed(1)}%`
}

function usageTone(percent) {
  if (!Number.isFinite(Number(percent))) return 'good'
  if (Number(percent) >= 100) return 'bad'
  if (Number(percent) >= 80) return 'warn'
  return 'good'
}

function formatReset(resetAt, isEn, detailed = false) {
  if (resetAt === null || resetAt === undefined) return '—'
  const date = new Date(resetAt)
  if (!Number.isFinite(date.getTime())) return '—'
  const options = detailed
    ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
    : { month: 'short', day: 'numeric' }
  return new Intl.DateTimeFormat(numberTag(isEn), options).format(date)
}

function formatDay(isoDate, isEn) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate ?? ''))
  if (match === null) return String(isoDate ?? '—')
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return new Intl.DateTimeFormat(numberTag(isEn), { month: 'short', day: 'numeric' }).format(date)
}

function errorText(code, isEn) {
  switch (code) {
    case 'missing-cli':
      return pick(isEn, '未找到可用的 Ark CLI。插件自带它，若仍缺失请重新安装插件。', 'No usable Ark CLI was found. The plugin bundles it; reinstall the plugin if it is still missing.')
    case 'not-logged-in':
      return pick(isEn, 'Ark CLI 未登录。点「登录 Ark」，用浏览器打开链接或扫码完成登录。', 'Ark CLI is not signed in. Tap “Sign in to Ark” and finish in the browser or with a QR code.')
    case 'not-subscribed':
      return pick(isEn, '当前账号没有可用的 Agent Plan 套餐，可以切换到其他 Ark 账号。', 'No Agent Plan subscription is available for this account. Try another Ark account.')
    case 'permission':
      return pick(isEn, '当前账号没有读取 Agent Plan 用量的权限，可以切换到其他 Ark 账号。', 'This account cannot read Agent Plan usage. Try another Ark account.')
    case 'timeout':
      return pick(isEn, 'Ark CLI 响应超时，请稍后刷新。', 'Ark CLI timed out. Refresh again in a moment.')
    case 'aborted':
      return pick(isEn, '正在读取 Ark CLI…', 'Reading Ark CLI…')
    default:
      return pick(isEn, '读取失败，请检查网络后再刷新。', 'Could not read usage. Check the network and refresh.')
  }
}

function loginOf(state) {
  return state.login ?? { status: 'idle', url: '', qr: '', errorCode: null }
}

function loginActive(login) {
  return ['starting', 'waiting', 'needs-code', 'verifying'].includes(login.status)
}

function accountLine(state, data, isEn) {
  const login = loginOf(state)
  switch (login.status) {
    case 'starting':
      return pick(isEn, '正在获取 Ark 登录链接…', 'Getting an Ark sign-in link…')
    case 'waiting':
      return pick(isEn, '等待浏览器登录…', 'Waiting for browser sign-in…')
    case 'needs-code':
      return login.errorCode === 'code-failed'
        ? pick(isEn, '授权码未通过，请重试。', 'That code did not work. Try again.')
        : pick(isEn, '等待授权码…', 'Waiting for the authorization code…')
    case 'verifying':
      return pick(isEn, '正在完成登录…', 'Completing sign-in…')
    case 'error':
      if (login.errorCode === 'expired') return pick(isEn, '登录已过期，请重新获取链接。', 'Sign-in expired. Get a new link.')
      if (login.errorCode === 'missing-cli') return pick(isEn, '缺少 Ark CLI，无法登录。', 'Ark CLI is unavailable.')
      return pick(isEn, '登录失败，请重试。', 'Sign-in failed. Try again.')
    case 'success':
      if (data === null && state.loading) return pick(isEn, '登录成功，正在刷新用量…', 'Signed in. Refreshing usage…')
      break
    default:
      break
  }
  if (data !== null) {
    if (state.errorCode === 'not-logged-in') return pick(isEn, 'Ark CLI 未登录', 'Ark CLI not signed in')
    return pick(isEn, 'Ark CLI 已登录', 'Ark CLI signed in')
  }
  switch (state.errorCode) {
    case 'missing-cli':
      return pick(isEn, '缺少 Ark CLI', 'Ark CLI unavailable')
    case 'not-logged-in':
      return pick(isEn, 'Ark CLI 未登录', 'Ark CLI not signed in')
    case 'not-subscribed':
      return pick(isEn, '已登录，但没有 Agent Plan 套餐', 'Signed in, but no Agent Plan')
    case 'permission':
      return pick(isEn, '没有用量查看权限', 'No usage permission')
    case 'timeout':
      return pick(isEn, '用量读取超时', 'Usage request timed out')
    case 'failed':
      return pick(isEn, '用量读取失败', 'Usage read failed')
    default:
      return pick(isEn, '正在读取用量…', 'Reading usage…')
  }
}

function loginHint(state, isEn) {
  const login = loginOf(state)
  switch (login.status) {
    case 'starting':
      return pick(isEn, '正在向 Ark CLI 请求登录链接…', 'Requesting a sign-in link from Ark CLI…')
    case 'waiting':
      return pick(isEn, '在浏览器打开链接，或扫描二维码；完成后这里会自动刷新。', 'Open the link in a browser or scan the QR code; this panel refreshes after sign-in.')
    case 'needs-code':
      if (login.errorCode === 'code-failed') {
        return pick(isEn, '授权码无效或过期，请重新输入，或取消后获取新链接。', 'The code is invalid or expired. Enter it again, or cancel and get a new link.')
      }
      return pick(isEn, '浏览器登录后复制页面上的授权码，再点「输入授权码」。', 'Copy the authorization code shown by the browser, then tap “Enter code”.')
    case 'verifying':
      return pick(isEn, '正在用授权码完成登录…', 'Completing sign-in with the code…')
    case 'error':
      if (login.errorCode === 'code-failed') return pick(isEn, '授权码无效或过期，请重新输入，或取消后获取新链接。', 'The code is invalid or expired. Enter it again, or cancel and get a new link.')
      if (login.errorCode === 'expired') return pick(isEn, '登录链接已过期，请重新获取。', 'The sign-in link expired. Get a new one.')
      if (login.errorCode === 'missing-cli') return pick(isEn, '找不到可用的 Ark CLI，请重新安装插件。', 'No usable Ark CLI was found. Reinstall the plugin.')
      return pick(isEn, '登录没有完成，请重试。', 'Sign-in did not complete. Try again.')
    case 'success':
      return state.data === null ? pick(isEn, '登录成功，正在刷新 AFP 用量…', 'Signed in. Refreshing AFP usage…') : ''
    default:
      if (state.data === null && state.errorCode === 'not-logged-in') {
        return pick(isEn, '点「登录 Ark」，用浏览器打开链接或扫码完成登录。', 'Tap “Sign in to Ark” to open a link or scan a QR code.')
      }
      if (state.data === null && state.errorCode === 'missing-cli') {
        return pick(isEn, '插件自带 Ark CLI，若没装上请重新安装插件。', 'The plugin bundles Ark CLI; reinstall the plugin if it is missing.')
      }
      if (state.data === null && state.errorCode === 'not-subscribed') {
        return pick(isEn, '可以点「切换 Ark 账号」登录另一个账号。', 'Tap “Switch Ark account” to sign in with another account.')
      }
      return ''
  }
}

function loginQrItems(state, isEn) {
  const login = loginOf(state)
  if (login.url === '' || login.qr === '') return []
  return [
    {
      src: login.qr,
      alt: pick(isEn, 'Ark 登录二维码', 'Ark sign-in QR code'),
      caption: pick(isEn, '扫码或点按打开登录页', 'Scan or tap to open sign-in'),
      action: 'open-login',
    },
  ]
}

function button(label, action, icon) {
  return { label, action, icon }
}

function actionItems(state, data, isEn) {
  const login = loginOf(state)
  const refresh = button(pick(isEn, '刷新', 'Refresh'), 'refresh', 'refresh')
  if (login.status === 'waiting') {
    const items = []
    if (login.url !== '') {
      items.push(button(pick(isEn, '打开登录链接', 'Open link'), 'open-login', 'link'))
      items.push(button(pick(isEn, '复制登录链接', 'Copy link'), 'copy-login', 'copy'))
    }
    items.push(button(pick(isEn, '取消登录', 'Cancel'), 'cancel-login', 'remove'))
    items.push(refresh)
    return items.slice(0, 4)
  }
  if (login.status === 'needs-code') {
    return [
      button(pick(isEn, '打开登录链接', 'Open link'), 'open-login', 'link'),
      button(pick(isEn, '输入授权码', 'Enter code'), 'enter-code', 'edit'),
      button(pick(isEn, '取消登录', 'Cancel'), 'cancel-login', 'remove'),
      refresh,
    ]
  }
  if (login.status === 'starting' || login.status === 'verifying') {
    return [button(pick(isEn, '取消登录', 'Cancel'), 'cancel-login', 'remove'), refresh]
  }
  if (login.status === 'error') {
    return [
      button(pick(isEn, login.errorCode === 'expired' ? '重新获取链接' : '重新登录', login.errorCode === 'expired' ? 'New link' : 'Sign in again'), 'login', 'account'),
      refresh,
    ]
  }
  if (state.errorCode === 'missing-cli') return [refresh]
  if (login.status === 'success' && data === null) return [refresh]
  if (state.errorCode === 'not-logged-in' || state.errorCode === 'not-subscribed' || state.errorCode === 'permission') {
    const label = state.errorCode === 'not-subscribed' || state.errorCode === 'permission'
      ? pick(isEn, '切换 Ark 账号', 'Switch account')
      : pick(isEn, '登录 Ark', 'Sign in to Ark')
    return [button(label, 'login', 'account'), refresh]
  }
  return [refresh, button(pick(isEn, data === null ? '登录 Ark' : '重新登录', data === null ? 'Sign in to Ark' : 'Sign in again'), 'login', 'account')]
}

export function stripData(state, locale) {
  const isEn = isEnglish(locale)
  const data = state.data
  const login = loginOf(state)
  if (data === null) {
    if (loginActive(login)) {
      return {
        text: login.status === 'needs-code'
          ? pick(isEn, 'AFP 等授权码', 'AFP code needed')
          : pick(isEn, 'AFP 登录中', 'AFP signing in'),
      }
    }
    if (login.status === 'error') {
      return { text: pick(isEn, 'AFP 登录失败', 'AFP sign-in failed'), tone: 'bad' }
    }
    if (login.status === 'success' && state.loading) {
      return { text: pick(isEn, 'AFP 读取中', 'AFP loading') }
    }
    if (state.loading || state.errorCode === null) {
      return { text: pick(isEn, 'AFP 读取中', 'AFP loading') }
    }
    const text = {
      'missing-cli': pick(isEn, 'AFP 缺 Ark CLI', 'AFP needs Ark CLI'),
      'not-logged-in': pick(isEn, 'AFP 未登录 Ark', 'AFP login needed'),
      'not-subscribed': pick(isEn, '未开通 Agent Plan', 'No Agent Plan'),
      permission: pick(isEn, 'AFP 无权限', 'AFP permission needed'),
      timeout: pick(isEn, 'AFP 查询超时', 'AFP timeout'),
      failed: pick(isEn, 'AFP 读取失败', 'AFP read failed'),
    }[state.errorCode] ?? pick(isEn, 'AFP 读取失败', 'AFP read failed')
    return { text, tone: 'bad' }
  }

  const monthly = data.windows.monthly
  const percent = formatPercent(monthly.percent)
  const remaining = formatNumber(monthly.remaining, isEn, 0)
  return {
    text: pick(isEn, `AFP 月 ${percent}｜余 ${remaining}`, `AFP ${percent} · ${remaining}`),
    tone: state.errorCode === null ? usageTone(monthly.percent) : 'warn',
  }
}

function windowCaption(window, kind, isEn) {
  if (window === undefined || window.total <= 0) return pick(isEn, '暂无额度数据', 'No quota data')
  const reset = formatReset(window.resetAt, isEn, kind === 'fiveHour')
  const resetText = pick(isEn, `${reset}重置`, `resets ${reset}`)
  if (kind === 'monthly') {
    return pick(
      isEn,
      `已用 ${formatPercent(window.percent)} · ${resetText}`,
      `${formatPercent(window.percent)} used · ${resetText}`,
    )
  }
  return pick(
    isEn,
    `已用 ${formatNumber(window.used, isEn, 1)} / ${formatNumber(window.total, isEn, 0)} AFP · ${resetText}`,
    `${formatNumber(window.used, isEn, 1)} / ${formatNumber(window.total, isEn, 0)} AFP · ${resetText}`,
  )
}

function notice(state, data, isEn) {
  const login = loginOf(state)
  if (data === null) {
    if (loginActive(login)) {
      return {
        text: pick(isEn, '登录完成后会自动刷新 AFP 用量。', 'AFP usage refreshes automatically after sign-in.'),
        tone: 'info',
      }
    }
    if (login.status === 'success' && state.loading) {
      return { text: pick(isEn, '正在刷新 AFP 用量…', 'Refreshing AFP usage…'), tone: 'info' }
    }
    if (state.loading || state.errorCode === null) {
      return { text: pick(isEn, '正在读取 Ark CLI…', 'Reading Ark CLI…'), tone: 'info' }
    }
    return { text: errorText(state.errorCode, isEn), tone: 'bad' }
  }
  if (state.errorCode !== null) {
    return {
      text: pick(isEn, '刷新失败，显示的是上次数据。点刷新重试。', 'Refresh failed; showing the previous data. Tap Refresh to try again.'),
      tone: 'warn',
    }
  }
  if (data.models.errorCode !== null) {
    return {
      text: pick(isEn, '模型明细读取失败，AFP 额度是最新的。', 'Model details failed to load; the AFP quota is current.'),
      tone: 'warn',
    }
  }
  if (data.models.modelCount === 0) {
    return {
      text: pick(isEn, '本期暂无模型调用明细；官方明细约有 0.5–1 天延迟。', 'No model usage details in this period yet; official details lag by about 0.5–1 day.'),
      tone: 'info',
    }
  }
  return {
    text: pick(isEn, '数据来自 Ark CLI；模型明细约延迟 0.5–1 天，显示 Token / 图片数。', 'From Ark CLI; model details lag by about 0.5–1 day and show tokens / images.'),
    tone: 'info',
  }
}

function planLine(data, isEn) {
  if (data === null) return ''
  const tier = data.tier === '' ? 'Agent Plan' : `${data.tier.charAt(0).toUpperCase()}${data.tier.slice(1)}`
  const start = formatDay(data.period.start, isEn)
  return pick(isEn, `${tier} 套餐 · 本期自 ${start}`, `${tier} plan · since ${start}`)
}

function modelRows(data, isEn) {
  if (data === null) return []
  return data.models.rows.slice(0, 8).map((row) => [
    row.name,
    row.tokens > 0 ? formatCompact(row.tokens, isEn) : '—',
    row.images > 0 ? formatNumber(row.images, isEn, 0) : '—',
  ])
}

function modelHint(data, isEn) {
  if (data === null) return pick(isEn, '等待读取模型明细…', 'Waiting for model details…')
  if (data.models.errorCode !== null) return pick(isEn, '模型明细暂时不可用', 'Model details are unavailable')
  if (data.models.modelCount === 0) return pick(isEn, '本期暂无调用明细', 'No usage in this period')
  if (data.models.modelCount > 8) {
    return pick(isEn, `显示前 8 个，共 ${data.models.modelCount} 个模型`, `Top 8 of ${data.models.modelCount} models`)
  }
  return pick(isEn, `${data.models.modelCount} 个模型`, `${data.models.modelCount} models`)
}

function tokenTotal(data, isEn) {
  if (data === null || data.models.errorCode !== null) return '—'
  return formatCompact(data.models.totalTokens, isEn)
}

function imageTotal(data, isEn) {
  if (data === null || data.models.errorCode !== null) return '—'
  return formatNumber(data.models.totalImages, isEn, 0)
}

export function panelData(state, locale) {
  const isEn = isEnglish(locale)
  const data = state.data
  const monthly = data?.windows.monthly
  const weekly = data?.windows.weekly
  const fiveHour = data?.windows.fiveHour
  const monthlyUsed = monthly?.used ?? 0
  const monthlyTotal = monthly?.total > 0 ? monthly.total : 1
  const monthlyRemaining = monthly?.remaining ?? 0
  const info = notice(state, data, isEn)

  return {
    accountLine: accountLine(state, data, isEn),
    loginHintText: loginHint(state, isEn),
    loginQrItems: loginQrItems(state, isEn),
    actionItems: actionItems(state, data, isEn),
    monthlyUsed,
    monthlyMax: monthlyTotal,
    monthlyUsedText: data === null ? '—' : `${formatNumber(monthlyUsed, isEn, 1)} AFP`,
    monthlyRemainText: data === null ? '—' : `${formatNumber(monthlyRemaining, isEn, 1)} AFP`,
    monthlyCaption: data === null ? pick(isEn, '等待读取', 'Waiting') : windowCaption(monthly, 'monthly', isEn),
    monthlyTone: usageTone(monthly?.percent),
    weeklyUsed: weekly?.used ?? 0,
    weeklyMax: weekly?.total > 0 ? weekly.total : 1,
    weeklyCaption: data === null ? pick(isEn, '等待读取', 'Waiting') : windowCaption(weekly, 'weekly', isEn),
    weeklyTone: usageTone(weekly?.percent),
    fiveHourUsed: fiveHour?.used ?? 0,
    fiveHourMax: fiveHour?.total > 0 ? fiveHour.total : 1,
    fiveHourCaption: data === null ? pick(isEn, '等待读取', 'Waiting') : windowCaption(fiveHour, 'fiveHour', isEn),
    fiveHourTone: usageTone(fiveHour?.percent),
    planLine: planLine(data, isEn),
    modelTokenText: tokenTotal(data, isEn),
    modelImageText: imageTotal(data, isEn),
    modelRows: modelRows(data, isEn),
    modelHint: modelHint(data, isEn),
    noticeText: info.text,
    noticeTone: info.tone,
  }
}

export function panelView(locale) {
  const isEn = isEnglish(locale)
  return {
    v: 2,
    type: 'stack',
    title: isEn ? BRAND_EN : BRAND_ZH,
    accent: 'orange',
    children: [
      {
        type: 'text',
        text: { $: 'data.accountLine' },
        style: { size: 'caption', weight: 'semibold' },
      },
      {
        type: 'gallery',
        items: { $: 'data.loginQrItems' },
        columns: 2,
        aspect: 1,
      },
      {
        type: 'text',
        text: { $: 'data.loginHintText' },
        tone: 'muted',
        style: { size: 'caption' },
      },
      {
        type: 'row',
        children: [
          {
            type: 'metric',
            label: isEn ? 'Used this period' : '本期已用',
            value: { $: 'data.monthlyUsedText' },
            caption: isEn ? 'Included AFP' : '套餐内 AFP',
            tone: { $: 'data.monthlyTone' },
          },
          {
            type: 'metric',
            label: isEn ? 'Remaining' : '本期剩余',
            value: { $: 'data.monthlyRemainText' },
            caption: isEn ? 'Monthly window' : '月额度窗口',
            tone: { $: 'data.monthlyTone' },
          },
        ],
      },
      {
        type: 'progress',
        value: { $: 'data.monthlyUsed' },
        max: { $: 'data.monthlyMax' },
        label: isEn ? 'Monthly window' : '月额度',
        caption: { $: 'data.monthlyCaption' },
        tone: { $: 'data.monthlyTone' },
      },
      {
        type: 'progress',
        value: { $: 'data.weeklyUsed' },
        max: { $: 'data.weeklyMax' },
        label: isEn ? 'Weekly window' : '周额度',
        caption: { $: 'data.weeklyCaption' },
        tone: { $: 'data.weeklyTone' },
      },
      {
        type: 'progress',
        value: { $: 'data.fiveHourUsed' },
        max: { $: 'data.fiveHourMax' },
        label: isEn ? '5-hour window' : '5 小时窗口',
        caption: { $: 'data.fiveHourCaption' },
        tone: { $: 'data.fiveHourTone' },
      },
      { type: 'text', text: { $: 'data.planLine' }, tone: 'muted' },
      {
        type: 'text',
        text: isEn ? 'Model usage (tokens / images)' : '模型调用量（Token / 图片）',
        style: { size: 'subtitle', weight: 'bold' },
      },
      {
        type: 'row',
        children: [
          {
            type: 'metric',
            label: 'Token',
            value: { $: 'data.modelTokenText' },
            caption: isEn ? 'this billing period' : '本计费周期',
          },
          {
            type: 'metric',
            label: isEn ? 'Images' : '图片',
            value: { $: 'data.modelImageText' },
            caption: isEn ? 'generated images' : '生成图片数',
          },
        ],
      },
      { type: 'text', text: { $: 'data.modelHint' }, tone: 'muted' },
      {
        type: 'table',
        columns: [
          { label: isEn ? 'Model' : '模型', align: 'start' },
          { label: 'Token', align: 'end' },
          { label: isEn ? 'Images' : '图片', align: 'end' },
        ],
        rows: { $: 'data.modelRows' },
      },
      {
        type: 'callout',
        text: { $: 'data.noticeText' },
        tone: { $: 'data.noticeTone' },
      },
      {
        type: 'actions',
        items: { $: 'data.actionItems' },
      },
    ],
  }
}

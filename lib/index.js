import { ensureFresh, refresh, subscribe } from './store.js'
import { cancelLogin, completeLogin, getLoginState, startLogin } from './login.js'
import { panelData, panelView, stripData } from './view.js'

export const name = 'dsh-go-ark-afp'

const TICK_MS = 60_000

export function apply(ctx) {
  ctx.inject(['dshGo'], (ctx) => {
    ctx.dshGo.strip('afp-strip', (scope, emit, caps) => {
      const unsubscribe = subscribe((state) => emit(stripData(state, caps.locale)))
      const timer = setInterval(() => void ensureFresh(), TICK_MS)
      return () => {
        clearInterval(timer)
        unsubscribe()
      }
    })

    ctx.dshGo.panel('afp-panel', {
      view: (scope, caps) => panelView(caps.locale),
      data: (scope, emit, caps) => {
        const unsubscribe = subscribe((state) => emit(panelData(state, caps.locale)))
        const timer = setInterval(() => void ensureFresh(), TICK_MS)
        return () => {
          clearInterval(timer)
          unsubscribe()
        }
      },
      actions: {
        refresh: (scope, event) => {
          const isEn = String(event.locale ?? '').toLowerCase().startsWith('en')
          void refresh(true)
          return { toast: isEn ? 'Refreshing AFP usage' : '正在刷新 AFP 用量' }
        },
        login: (scope, event) => {
          const isEn = String(event.locale ?? '').toLowerCase().startsWith('en')
          startLogin()
          return { toast: isEn ? 'Getting a sign-in link' : '正在获取登录链接' }
        },
        'open-login': (scope, event) => {
          const isEn = String(event.locale ?? '').toLowerCase().startsWith('en')
          const url = getLoginState().url
          if (url === '') return { toast: isEn ? 'Get a sign-in link first' : '请先获取登录链接' }
          return { link: url }
        },
        'copy-login': (scope, event) => {
          const isEn = String(event.locale ?? '').toLowerCase().startsWith('en')
          const url = getLoginState().url
          if (url === '') return { toast: isEn ? 'Get a sign-in link first' : '请先获取登录链接' }
          return { copy: url, toast: isEn ? 'Sign-in link copied' : '已复制登录链接' }
        },
        'cancel-login': (scope, event) => {
          const isEn = String(event.locale ?? '').toLowerCase().startsWith('en')
          cancelLogin()
          return { toast: isEn ? 'Sign-in cancelled' : '已取消登录' }
        },
        'enter-code': (scope, event) => {
          const isEn = String(event.locale ?? '').toLowerCase().startsWith('en')
          if (getLoginState().status !== 'needs-code') {
            return { toast: isEn ? 'Sign-in is not waiting for a code' : '当前不需要授权码' }
          }
          return {
            type: 'prompt',
            action: 'login-code',
            title: isEn ? 'Ark sign-in code' : '粘贴 Ark 授权码',
            description: isEn
              ? 'Paste the base64 code shown after browser sign-in.'
              : '粘贴浏览器登录成功后显示的 base64 授权码。',
            submitLabel: isEn ? 'Sign in' : '完成登录',
            fields: [
              {
                name: 'code',
                type: 'text',
                label: isEn ? 'Authorization code' : '授权码',
                required: true,
                placeholder: isEn ? 'base64 code' : 'base64 授权码',
                maxLength: 500,
              },
            ],
          }
        },
        'login-code': (scope, event) => {
          const isEn = String(event.locale ?? '').toLowerCase().startsWith('en')
          if (event.value?.submitted !== true) {
            return { toast: isEn ? 'Sign-in cancelled' : '已取消登录' }
          }
          const code = String(event.value?.values?.code ?? '').trim()
          if (code === '') {
            return { toast: isEn ? 'Paste the authorization code first' : '先粘贴授权码' }
          }
          if (code.length > 500) {
            return { toast: isEn ? 'The authorization code is too long' : '授权码太长' }
          }
          if (getLoginState().status !== 'needs-code') {
            return { toast: isEn ? 'Get a new sign-in link first' : '请先获取新的登录链接' }
          }
          if (!completeLogin(code)) {
            return { toast: isEn ? 'Sign-in is not waiting for a code' : '当前不需要授权码' }
          }
          return { toast: isEn ? 'Completing sign-in' : '正在完成登录' }
        },
      },
    })
  })
}

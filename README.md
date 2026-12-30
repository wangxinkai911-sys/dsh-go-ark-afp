# dsh-go-ark-afp

给 dsh-go 手机原生界面用的火山方舟 Agent Plan 用量插件。

GitHub：[wangxinkai911-sys/dsh-go-ark-afp](https://github.com/wangxinkai911-sys/dsh-go-ark-afp)

## 显示位置

- 输入框上方的状态条：月 AFP 已用百分比和剩余值。
- 原生面板：Ark 账号登录、5 小时/周/月三档 AFP 进度、本期按模型调用量（Token / 图片数），以及刷新按钮。
  - 对话详情页「插件」页签
  - 全部功能里的「方舟 AFP 与调用量」
  - 聊天页的输入框上方「插件」弹层
  - 直接点状态条也会打开面板

## 登录

1. 面板点「登录 Ark」。
2. 面板会显示登录二维码和「打开登录链接」「复制登录链接」按钮。
3. 用浏览器打开链接，或让另一台设备扫码完成火山引擎登录。
4. 登录完成后插件会自动刷新 AFP 用量。

如果本机无法使用浏览器回调，Ark CLI 会走无浏览器授权码流程：此时面板会多出「输入授权码」，
粘贴浏览器页面上的 base64 授权码即可。整个流程不需要切到终端，也不需要手动运行 `arkcli auth login`。
登录凭据由 Ark CLI 保存在本机，插件自身不读取、不保存、不显示 AK/SK 或 API Key。

## 数据来源

使用 Ark CLI，不保存或显示 AK/SK、API Key：

```sh
arkcli usage plan --product agent-plan --format json
arkcli usage plan-details --start <本计费周期开始日> --end <今天> --format json
```

状态条和面板共用 3 分钟缓存；刷新按钮会立刻重查。模型明细官方约有 0.5–1 天延迟。
个人版 Agent Plan 的官方模型明细只返回 Token 数和图片数，不返回请求次数，因此面板按
Token / 图片数展示「模型调用量」。

## 内置 Ark CLI 与依赖

插件通过 npm 可选依赖自带各平台的 Ark CLI 二进制，优先使用内置版本；找不到内置版本时
回退到系统 PATH 上的 `arkcli`。二维码由 `qrcode-generator` 在本地生成，不请求外部二维码服务。

支持的平台：Linux / macOS / Windows 的 x64 与 arm64。若当前平台没有内置二进制，且系统也没有
`arkcli`，面板会提示缺少 Ark CLI。

安装（当前 profile 为 web）：

```sh
git clone https://github.com/wangxinkai911-sys/dsh-go-ark-afp.git
cd dsh-go-ark-afp
pnpm install --ignore-scripts
dsh plugin --profile web add "$PWD"
```

修改 `lib/` 后，在 dsh-go 的「引擎」页重启引擎；只改 `package.json` 清单会自动重读。

## 许可证

MIT，见 [LICENSE](LICENSE)。

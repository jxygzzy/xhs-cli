---
name: xhs-cli
description: 使用本机的 xhs-cli 小红书命令行工具，在 macOS 上执行无头二维码登录、会话管理、搜索笔记/用户、获取笔记详情/评论、下载素材、互动操作、通知查询和创作者已发布列表。当用户提到小红书、xhs、xiaohongshu、笔记抓取、无头二维码登录、OpenClaw 调 xhs-cli、搜索笔记/用户、获取评论、下载图文视频、creator published、raw 接口时使用。
metadata:
  openclaw:
    emoji: "📕"
    requires:
      bins: ["node"]
      os: ["darwin"]
---

# xhs-cli

优先使用本机项目：

- CLI 根目录：`/Users/zhuzhaoyang/dev/xhs-cli`
- 入口：`/Users/zhuzhaoyang/dev/xhs-cli/dist/index.js`

只在用户明确要操作小红书，或当前任务明显需要小红书登录/抓取/互动时使用。

## 基本规则

- 默认输出是 JSON，优先直接解析 stdout。
- 对于小红书任务，优先且默认只使用 `xhs-cli`。
- 不要自动改用 OpenClaw 自带浏览器、网页抓取工具或远程调试浏览器会话。
- 除非用户明确要求“打开浏览器页面人工操作”，否则禁止用浏览器工具替代 `xhs-cli`。
- 先检查会话：`node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js session status`
- 如果 `authenticated == true`，不要再触发任何登录命令。
- 如果未登录：
  - 优先无头二维码：`session qr-create`
  - 然后用 `session qr-status --wait-seconds 30`
  - 手机号链路可用：`sms-zones`、`sms-send`、`sms-login`
  - `session login` 只允许在用户明确要求“打开真实浏览器登录”时调用，平时禁止自动调用。
- Web 侧高层命令现在优先走无头链路，正常情况下不应弹出有头浏览器。
- Web 侧高层命令已经封装好了，优先用高层命令，不要先走 `raw`。
- 只有高层命令没覆盖的接口，才使用 `raw get` 或 `raw post`。
- 如果某条 `xhs-cli` 命令失败，不要自动退回浏览器抓取；先把 CLI 的错误原样返回或让用户决定下一步。

## 无头二维码登录

生成二维码 PNG：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js session qr-create
```

返回字段重点看：

- `data.qr_id`
- `data.code`
- `data.login_url`
- `data.png_path`
- `data.png_data_url`

查询二维码状态：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js session qr-status --qr-id <qr_id> --code <code>
```

如果用户刚刚扫码，优先带等待参数，这样 CLI 会尝试把正式登录态落到本地会话：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js session qr-status --qr-id <qr_id> --code <code> --wait-seconds 30
```

状态判断：

- `body.data.code_status == 0`：未扫码/等待中
- 其他状态：继续查看返回 JSON 原文
- `authenticated == true`：说明已经把正式登录态写入 `session.json`

如果用户只是要二维码图片，直接返回 `png_path`，必要时补充 `png_data_url`。

## 手机验证码登录

区号列表：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js session sms-zones
```

尝试发短信验证码：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js session sms-send --phone <手机号> --zone 86
```

尝试短信验证码登录：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js session sms-login --phone <手机号> --code <验证码> --zone 86
```

注意：

- 小红书短信登录前通常还有 `redcaptcha` 风控校验
- 当前命令已经把接口接上，但服务端可能直接返回 `406`
- 遇到 `406` 时，不要伪装成“验证码错了”，应明确说明是前置风控未通过
- 若登录成功，CLI 会自动把会话写入本地 `session.json`

## 常用命令

当前账号：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js me
```

搜索笔记：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js search notes --keyword "<关键词>" --count 10
```

搜索用户：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js search users --keyword "<关键词>" --count 10
```

获取笔记详情：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js note get --url "<完整笔记链接>"
```

获取笔记评论：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js note comments --url "<完整笔记链接>" --count 50
```

下载笔记素材：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js note download --url "<完整笔记链接>"
```

获取用户已发布笔记：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js user posts --url "<完整用户链接>" --count 20
```

获取创作者后台已发布：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js creator published
```

## 互动命令

点赞/取消点赞：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js note like --note-id <note_id>
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js note like --note-id <note_id> --off
```

收藏/取消收藏：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js note collect --note-id <note_id>
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js note collect --note-id <note_id> --off
```

发表评论：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js note comment --note-id <note_id> --content "<评论>"
```

关注/取消关注：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js user follow --user-id <user_id>
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js user follow --user-id <user_id> --off
```

## Raw 模式

GET：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js raw get --scope web --path '<path>'
```

POST：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js raw post --scope web --path '<path>' --json '<json>'
```

Creator：

```bash
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js raw get --scope creator --path '<path>'
node /Users/zhuzhaoyang/dev/xhs-cli/dist/index.js raw post --scope creator --path '<path>' --json '<json>'
```

## 边界

当前高层命令还没有封装：

- 创作者图文上传
- 创作者视频上传
- 创作者正式发布笔记

遇到这类需求时，先不要虚构命令；优先告知用户当前需要继续补 `raw creator` 或后续扩展 `xhs-cli`。

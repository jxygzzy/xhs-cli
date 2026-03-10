# xhs-cli

基于 `Spider_XHS` 的能力范围，以及你本地 `xhs-mcp-server` 的 Web 注入方案，整理出的 macOS 小红书命令行工具。

目标不是做 GUI，而是提供稳定的 CLI 命令，后续方便交给 `openclaw` 直接调度。

这个目录现在已经可以直接作为独立 git 仓库使用，并且包含了 OpenClaw skill 的随仓版本。

## 当前实现

- 会话管理
  - 浏览器登录
  - 无头生成登录二维码 PNG
  - 无头查询二维码状态
  - 获取手机号登录区号
  - 尝试发送短信验证码
  - 尝试短信验证码登录
  - 本地 profile 持久化
  - session 状态查询
  - session 清理
- Web 侧能力
  - 首页频道
  - 首页 feed
  - 搜索笔记
  - 搜索用户
  - 获取笔记详情
  - 获取笔记评论
  - 下载笔记图片/视频
  - 点赞/取消点赞
  - 收藏/取消收藏
  - 发表评论
  - 获取用户详情
  - 获取用户发布/点赞/收藏笔记
  - 关注/取消关注
  - 获取通知消息
- Creator 侧能力
  - 获取创作者后台已发布笔记列表
- 兜底能力
  - `raw get`
  - `raw post`

## 设计说明

- Web API:
  - 通过无头 Chromium 加载小红书页面
  - 再调用站内 webpack 内部请求客户端 `dJ.get/post`
  - 这样可以避免大多数 Web 命令拉起有头浏览器
- Creator API:
  - 直接使用本地签名脚本发起请求
- 输出:
  - 默认 stdout 输出 JSON
  - 结构固定为 `{ ok, data }` 或 `{ ok, error }`

这套格式更适合给 `openclaw` 做命令编排。

## 环境要求

- macOS
- Node.js 22+
- 已安装 Chromium 内核浏览器
  - 默认优先查找 `/Applications/Google Chrome.app`
  - 也支持 `--browser-path`
  - 也支持环境变量 `XHS_CLI_BROWSER_PATH`

## 安装

```bash
cd /Users/zhuzhaoyang/dev/xhs-cli
npm install
npm run build
```

开发模式：

```bash
npm run dev -- --help
```

编译后运行：

```bash
node dist/index.js --help
```

## 仓库结构

```text
xhs-cli/
├── src/                     # TypeScript 源码
├── assets/                  # 签名脚本与注入扩展
├── scripts/
│   └── install-openclaw-skill.sh
├── skills/
│   └── openclaw/
│       └── xhs-cli/
│           └── SKILL.md
├── README.md
├── LICENSE
├── package.json
└── tsconfig.json
```

## 安装 OpenClaw Skill

仓库内已经带了 OpenClaw skill 源文件：

[skills/openclaw/xhs-cli/SKILL.md](/Users/zhuzhaoyang/dev/xhs-cli/skills/openclaw/xhs-cli/SKILL.md)

安装到 `~/.openclaw/skills`：

```bash
cd /Users/zhuzhaoyang/dev/xhs-cli
bash scripts/install-openclaw-skill.sh
```

## 首次登录

```bash
node dist/index.js session login
```

说明：

- 会打开真实浏览器窗口
- 你手动完成扫码/验证码/登录
- 检测到真实非游客登录态后会自动保存 session
- 默认 session 目录：
  - `~/Library/Application Support/xhs-cli`

补充说明：

- 现在大部分 Web 抓取命令已经走无头链路
- 正常情况下，OpenClaw 调这些命令时不应再弹出有头浏览器
- 仍然可能打开有头浏览器的场景主要是：
  - `session login`
  - 你明确要求人工可视化操作

如果你不想打开真实窗口，也可以直接无头生成二维码：

```bash
node dist/index.js session qr-create
```

返回结果里会包含：

- `qr_id`
- `code`
- `login_url`
- `png_path`
- `png_data_url`

查询二维码状态：

```bash
node dist/index.js session qr-status --qr-id 634961773072838757 --code 885727
```

推荐在扫码后这样调用，让 CLI 额外等待一段时间并自动把登录态写入 `session.json`：

```bash
node dist/index.js session qr-status --qr-id 634961773072838757 --code 885727 --wait-seconds 30
```

手机号登录区号：

```bash
node dist/index.js session sms-zones
```

尝试发送短信验证码：

```bash
node dist/index.js session sms-send --phone 13800138000 --zone 86
```

尝试使用短信验证码登录：

```bash
node dist/index.js session sms-login --phone 13800138000 --code 123456 --zone 86
```

说明：

- 这条链路前面有小红书风控验证码
- 我已经把命令接上了，但服务端经常会先返回 `406`
- `406` 一般表示短信链路前置风控还没通过，不是 CLI 本身报错
- 命令会原样返回服务端 JSON，方便后续接 OpenClaw 编排

查看状态：

```bash
node dist/index.js session status
```

清理会话：

```bash
node dist/index.js session clear
node dist/index.js session clear --profile
```

## 常用命令

获取当前账号：

```bash
node dist/index.js me
```

搜索笔记：

```bash
node dist/index.js search notes --keyword 旅游 --count 10
```

搜索用户：

```bash
node dist/index.js search users --keyword 摄影 --count 10
```

获取笔记详情：

```bash
node dist/index.js note get --url 'https://www.xiaohongshu.com/explore/xxxxx?xsec_token=...&xsec_source=pc_feed'
```

获取笔记评论：

```bash
node dist/index.js note comments --url 'https://www.xiaohongshu.com/explore/xxxxx?xsec_token=...&xsec_source=pc_feed' --count 50
```

下载笔记素材：

```bash
node dist/index.js note download --url 'https://www.xiaohongshu.com/explore/xxxxx?xsec_token=...&xsec_source=pc_feed'
```

获取用户已发布笔记：

```bash
node dist/index.js user posts --url 'https://www.xiaohongshu.com/user/profile/xxxxx?xsec_token=...&xsec_source=pc_feed' --count 20
```

关注用户：

```bash
node dist/index.js user follow --user-id 64c3f392000000002b009e45
```

取消关注：

```bash
node dist/index.js user follow --user-id 64c3f392000000002b009e45 --off
```

获取创作者已发布笔记：

```bash
node dist/index.js creator published
```

## Raw 模式

当高层命令还没覆盖某个接口时，可以直接走 `raw`。

GET:

```bash
node dist/index.js raw get --scope web --path '/api/sns/web/v1/homefeed/category'
```

POST:

```bash
node dist/index.js raw post --scope web --path '/api/sns/web/v1/feed' --json '{"source_note_id":"xxx","image_formats":["jpg","webp","avif"],"extra":{"need_body_topic":"1"},"xsec_source":"pc_feed","xsec_token":"xxx"}'
```

Creator GET:

```bash
node dist/index.js raw get --scope creator --path '/web_api/sns/v5/creator/note/user/posted?tab=0'
```

## 给 OpenClaw 调用的建议

- 统一使用 JSON stdout 解析
- 长链路先调用 `session status`
- 未登录时触发 `session login`
- 搜索命令拿到 `note_id`、`xsec_token`、`user_id` 后，再串后续命令
- 对于暂未封装的 creator/发布接口，优先走 `raw`

## 当前边界

以下能力还没有在公开代码基础上做成高层命令：

- 创作者图文/视频上传
- 创作者正式发布笔记

原因很直接：

- `Spider_XHS` README 写了支持上传
- 但公开仓库没有给出完整可复用的上传/发布实现
- 目前能确认的 creator 公开能力只有“查询已发布”

所以这里保留了 `raw creator` 作为兜底入口，后续如果你要，我可以继续沿 `burdock/v2/note/post` / `web_api/sns/v2/note` 这条线把发布链路补上。

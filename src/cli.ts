import { Command } from "commander";
import {
  createHeadlessQrLogin,
  getLoginZones,
  getHeadlessQrStatus,
  inspectSessionAuth,
  loginWithBrowser,
  loginWithSmsCode,
  sendSmsCode
} from "./browser";
import { XhsApiClient } from "./api";
import { ensureBrowserPath, getRuntimeDoctorReport } from "./runtime";
import { XhsService } from "./service";
import { clearSession, getAppPaths, initAppHome, loadSession } from "./state";
import { runCommand } from "./output";

function buildService() {
  return new XhsService(new XhsApiClient());
}

function addOutputOption(command: Command): Command {
  return command.option("--output-file <path>", "额外保存 JSON 输出到文件");
}

export function createCli(): Command {
  const program = new Command();
  program
    .name("xhs-cli")
    .description("可被 OpenClaw 调度的小红书 CLI，默认输出结构化 JSON")
    .version("0.1.0");

  addOutputOption(
    program
      .command("setup")
      .description("自动安装 Chromium 运行时并初始化本地目录")
      .option("--browser-path <path>", "手动指定浏览器可执行文件")
      .option("--with-deps", "Linux 下尝试通过 Playwright 安装系统依赖")
  ).action(async (options) =>
    runCommand(
      async () => {
        const appPaths = initAppHome();
        const browser = await ensureBrowserPath({
          explicit: options.browserPath,
          autoInstall: true,
          withDeps: Boolean(options.withDeps)
        });
        return {
          app_home: appPaths.homeDir,
          profile_dir: appPaths.profileDir,
          browser_path: browser.browserPath,
          browser_source: browser.source
        };
      },
      options.outputFile
    )
  );

  addOutputOption(
    program.command("doctor").description("检查运行环境与会话状态")
  ).action(async (options) =>
    runCommand(
      async () => {
        const sessionState = loadSession();
        const auth = await inspectSessionAuth(sessionState);
        return {
          runtime: getRuntimeDoctorReport(),
          session: {
            has_session: Boolean(sessionState),
            saved_at: sessionState?.savedAt ?? null,
            browser_path: sessionState?.browserPath ?? null,
            authenticated: auth.authenticated,
            auth_state: auth.authState
          }
        };
      },
      options.outputFile
    )
  );

  const session = program.command("session").description("登录与会话管理");

  addOutputOption(
    session
      .command("login")
      .description("打开浏览器完成登录，登录成功后自动保存 cookie")
      .option("--browser-path <path>", "手动指定浏览器可执行文件")
      .option("--wait-seconds <seconds>", "最长等待秒数", "300")
      .option("--keep-open", "检测到登录成功后不主动关闭浏览器")
  ).action(async (options) =>
    runCommand(
      () =>
        loginWithBrowser({
          browserPath: options.browserPath,
          waitSeconds: Number(options.waitSeconds),
          keepOpen: Boolean(options.keepOpen)
        }),
      options.outputFile
    )
  );

  addOutputOption(
    session
      .command("qr-create")
      .description("无头创建登录二维码，并保存为 PNG")
      .option("--browser-path <path>", "手动指定浏览器可执行文件")
      .option("--qr-png-path <path>", "二维码 PNG 输出路径")
  ).action(async (options) =>
    runCommand(
      () =>
        createHeadlessQrLogin({
          browserPath: options.browserPath,
          qrPngPath: options.qrPngPath
        }),
      options.outputFile
    )
  );

  addOutputOption(
    session
      .command("qr-status")
      .description("查询二维码登录状态")
      .requiredOption("--qr-id <id>", "二维码 ID")
      .requiredOption("--code <code>", "二维码 code")
      .option("--wait-seconds <seconds>", "扫码后额外等待登录态切换秒数", "20")
      .option("--browser-path <path>", "手动指定浏览器可执行文件")
  ).action(async (options) =>
    runCommand(
      () =>
        getHeadlessQrStatus({
          qrId: options.qrId,
          code: options.code,
          waitSeconds: Number(options.waitSeconds),
          browserPath: options.browserPath
        }),
      options.outputFile
    )
  );

  addOutputOption(
    session
      .command("sms-zones")
      .description("获取手机号登录可用区号列表")
      .option("--browser-path <path>", "手动指定浏览器可执行文件")
  ).action(async (options) =>
    runCommand(
      () =>
        getLoginZones({
          browserPath: options.browserPath
        }),
      options.outputFile
    )
  );

  addOutputOption(
    session
      .command("sms-send")
      .description("尝试发送短信验证码")
      .requiredOption("--phone <phone>", "手机号")
      .option("--zone <zone>", "区号", "86")
      .option("--type <type>", "登录类型", "login")
      .option("--browser-path <path>", "手动指定浏览器可执行文件")
  ).action(async (options) =>
    runCommand(
      () =>
        sendSmsCode({
          phone: options.phone,
          zone: options.zone,
          type: options.type,
          browserPath: options.browserPath
        }),
      options.outputFile
    )
  );

  addOutputOption(
    session
      .command("sms-login")
      .description("尝试使用短信验证码登录")
      .requiredOption("--phone <phone>", "手机号")
      .requiredOption("--code <code>", "短信验证码")
      .option("--zone <zone>", "区号", "86")
      .option("--type <type>", "登录类型", "login")
      .option("--browser-path <path>", "手动指定浏览器可执行文件")
  ).action(async (options) =>
    runCommand(
      () =>
        loginWithSmsCode({
          phone: options.phone,
          code: options.code,
          zone: options.zone,
          type: options.type,
          browserPath: options.browserPath
        }),
      options.outputFile
    )
  );

  addOutputOption(
    session.command("status").description("查看当前本地会话状态")
  ).action(async (options) =>
    runCommand(
      async () => {
        const sessionState = loadSession();
        const appPaths = getAppPaths();
        const auth = await inspectSessionAuth(sessionState);
        return {
          home_dir: appPaths.homeDir,
          profile_dir: appPaths.profileDir,
          session_file: appPaths.sessionFile,
          has_session: Boolean(sessionState),
          cookie_count: sessionState?.cookies.length ?? 0,
          saved_at: sessionState?.savedAt ?? null,
          browser_path: sessionState?.browserPath ?? null,
          authenticated: auth.authenticated,
          auth_state: auth.authState
        };
      },
      options.outputFile
    )
  );

  addOutputOption(
    session
      .command("clear")
      .description("清除会话文件；加 --profile 会连浏览器持久化目录一起删掉")
      .option("--profile", "同时删除 Chromium profile")
  ).action(async (options) =>
    runCommand(
      async () => {
        clearSession(Boolean(options.profile));
        return { cleared: true, profile_removed: Boolean(options.profile) };
      },
      options.outputFile
    )
  );

  addOutputOption(program.command("me").description("获取当前登录账号信息")).action(
    async (options) => runCommand(() => buildService().getSelfInfo(), options.outputFile)
  );

  const feed = program.command("feed").description("首页 feed 相关能力");
  addOutputOption(feed.command("categories").description("获取首页频道列表")).action(
    async (options) =>
      runCommand(() => buildService().getHomefeedCategories(), options.outputFile)
  );
  addOutputOption(
    feed
      .command("home")
      .description("拉取首页 feed")
      .option("--category <category>", "频道 ID", "homefeed_recommend")
      .option("--count <count>", "数量", "20")
  ).action(async (options) =>
    runCommand(
      () => buildService().getHomefeed(options.category, Number(options.count)),
      options.outputFile
    )
  );

  const search = program.command("search").description("搜索");
  addOutputOption(
    search
      .command("notes")
      .description("搜索笔记")
      .requiredOption("--keyword <keyword>", "关键词")
      .option("--count <count>", "数量", "20")
      .option("--sort <sort>", "general | time_descending | popularity_descending", "general")
      .option("--note-type <type>", "0=全部 1=视频 2=图文", "0")
  ).action(async (options) =>
    runCommand(
      () =>
        buildService().searchNotes({
          keyword: options.keyword,
          count: Number(options.count),
          sort: options.sort,
          noteType: Number(options.noteType)
        }),
      options.outputFile
    )
  );
  addOutputOption(
    search
      .command("users")
      .description("搜索用户")
      .requiredOption("--keyword <keyword>", "关键词")
      .option("--count <count>", "数量", "10")
  ).action(async (options) =>
    runCommand(
      () => buildService().searchUsers(options.keyword, Number(options.count)),
      options.outputFile
    )
  );

  const note = program.command("note").description("笔记相关能力");
  addOutputOption(
    note
      .command("get")
      .description("获取笔记详情")
      .option("--url <url>", "完整笔记链接")
      .option("--note-id <id>", "笔记 ID")
      .option("--xsec-token <token>", "xsec_token")
      .option("--xsec-source <source>", "xsec_source", "pc_feed")
  ).action(async (options) =>
    runCommand(
      () =>
        buildService().getNoteDetail({
          url: options.url,
          noteId: options.noteId,
          xsecToken: options.xsecToken,
          xsecSource: options.xsecSource
        }),
      options.outputFile
    )
  );
  addOutputOption(
    note
      .command("comments")
      .description("获取笔记评论")
      .option("--url <url>", "完整笔记链接")
      .option("--note-id <id>", "笔记 ID")
      .option("--xsec-token <token>", "xsec_token")
      .option("--count <count>", "-1 表示全部", "20")
  ).action(async (options) =>
    runCommand(
      () =>
        buildService().getNoteComments({
          url: options.url,
          noteId: options.noteId,
          xsecToken: options.xsecToken,
          count: Number(options.count)
        }),
      options.outputFile
    )
  );
  addOutputOption(
    note
      .command("download")
      .description("下载笔记图片/视频")
      .option("--url <url>", "完整笔记链接")
      .option("--note-id <id>", "笔记 ID")
      .option("--xsec-token <token>", "xsec_token")
      .option("--xsec-source <source>", "xsec_source", "pc_feed")
      .option("--dir <dir>", "下载目录")
  ).action(async (options) =>
    runCommand(
      () =>
        buildService().downloadNoteMedia({
          url: options.url,
          noteId: options.noteId,
          xsecToken: options.xsecToken,
          xsecSource: options.xsecSource,
          dir: options.dir
        }),
      options.outputFile
    )
  );
  addOutputOption(
    note
      .command("like")
      .description("点赞或取消点赞")
      .requiredOption("--note-id <id>", "笔记 ID")
      .option("--off", "取消点赞")
  ).action(async (options) =>
    runCommand(
      () => buildService().likeNote(options.noteId, !options.off),
      options.outputFile
    )
  );
  addOutputOption(
    note
      .command("collect")
      .description("收藏或取消收藏")
      .requiredOption("--note-id <id>", "笔记 ID")
      .option("--off", "取消收藏")
  ).action(async (options) =>
    runCommand(
      () => buildService().collectNote(options.noteId, !options.off),
      options.outputFile
    )
  );
  addOutputOption(
    note
      .command("comment")
      .description("发表评论")
      .requiredOption("--note-id <id>", "笔记 ID")
      .requiredOption("--content <text>", "评论内容")
  ).action(async (options) =>
    runCommand(
      () => buildService().commentNote(options.noteId, options.content),
      options.outputFile
    )
  );

  const user = program.command("user").description("用户相关能力");
  addOutputOption(
    user
      .command("info")
      .description("获取用户详情")
      .requiredOption("--user-id <id>", "用户 ID")
  ).action(async (options) =>
    runCommand(() => buildService().getUserInfo(options.userId), options.outputFile)
  );
  addOutputOption(
    user
      .command("posts")
      .description("获取用户已发布笔记")
      .option("--url <url>", "完整用户链接")
      .option("--user-id <id>", "用户 ID")
      .option("--xsec-token <token>", "xsec_token")
      .option("--xsec-source <source>", "xsec_source", "pc_feed")
      .option("--count <count>", "-1 表示全部", "20")
  ).action(async (options) =>
    runCommand(
      () =>
        buildService().listUserPosts({
          url: options.url,
          userId: options.userId,
          xsecToken: options.xsecToken,
          xsecSource: options.xsecSource,
          count: Number(options.count)
        }),
      options.outputFile
    )
  );
  addOutputOption(
    user
      .command("likes")
      .description("获取用户点赞笔记")
      .option("--url <url>", "完整用户链接")
      .option("--user-id <id>", "用户 ID")
      .option("--xsec-token <token>", "xsec_token")
      .option("--xsec-source <source>", "xsec_source", "pc_feed")
      .option("--count <count>", "-1 表示全部", "20")
  ).action(async (options) =>
    runCommand(
      () =>
        buildService().listUserLikes({
          url: options.url,
          userId: options.userId,
          xsecToken: options.xsecToken,
          xsecSource: options.xsecSource,
          count: Number(options.count)
        }),
      options.outputFile
    )
  );
  addOutputOption(
    user
      .command("collects")
      .description("获取用户收藏笔记")
      .option("--url <url>", "完整用户链接")
      .option("--user-id <id>", "用户 ID")
      .option("--xsec-token <token>", "xsec_token")
      .option("--xsec-source <source>", "xsec_source", "pc_feed")
      .option("--count <count>", "-1 表示全部", "20")
  ).action(async (options) =>
    runCommand(
      () =>
        buildService().listUserCollects({
          url: options.url,
          userId: options.userId,
          xsecToken: options.xsecToken,
          xsecSource: options.xsecSource,
          count: Number(options.count)
        }),
      options.outputFile
    )
  );
  addOutputOption(
    user
      .command("follow")
      .description("关注或取消关注用户")
      .requiredOption("--user-id <id>", "用户 ID")
      .option("--off", "取消关注")
  ).action(async (options) =>
    runCommand(
      () => buildService().followUser(options.userId, !options.off),
      options.outputFile
    )
  );

  const notify = program.command("notify").description("消息通知");
  for (const kind of ["likes", "mentions", "connections"] as const) {
    addOutputOption(
      notify
        .command(kind)
        .description(`获取 ${kind} 通知`)
        .option("--count <count>", "数量", "20")
        .option("--cursor <cursor>", "游标", "")
    ).action(async (options) =>
      runCommand(
        () =>
          buildService().getNotifications(kind, Number(options.count), options.cursor),
        options.outputFile
      )
    );
  }

  const creator = program.command("creator").description("创作者平台能力");
  addOutputOption(
    creator
      .command("published")
      .description("获取创作者平台已发布笔记列表")
      .option("--page <page>", "页码，不传则按平台默认")
  ).action(async (options) =>
    runCommand(
      () =>
        buildService().creatorPublished(
          options.page === undefined ? undefined : Number(options.page)
        ),
      options.outputFile
    )
  );

  const raw = program.command("raw").description("直接调用带签名接口");
  addOutputOption(
    raw
      .command("get")
      .description("发起 GET 请求")
      .requiredOption("--scope <scope>", "web | creator")
      .requiredOption("--path <path>", "接口 path，必须包含 query 时直接写在 path 里")
  ).action(async (options) =>
    runCommand(
      () => buildService().raw(options.scope, "GET", options.path),
      options.outputFile
    )
  );
  addOutputOption(
    raw
      .command("post")
      .description("发起 POST 请求")
      .requiredOption("--scope <scope>", "web | creator")
      .requiredOption("--path <path>", "接口 path")
      .requiredOption("--json <json>", "JSON 字符串")
  ).action(async (options) =>
    runCommand(
      () =>
        buildService().raw(
          options.scope,
          "POST",
          options.path,
          JSON.parse(options.json)
        ),
      options.outputFile
    )
  );

  return program;
}

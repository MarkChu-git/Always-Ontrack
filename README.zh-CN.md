<p align="center">
  <img src="./assets/brand/logo.svg" alt="" width="96" />
</p>

<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/wordmark-dark.svg" />
    <img src="./assets/brand/wordmark-light.svg" alt="Always Ontrack" width="300" />
  </picture>
</h1>

<p align="center">
  面向 Agent 的 Monash OnTrack / Doubtfire CLI 与 TUI
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/ontrack-cli"><img src="https://img.shields.io/npm/v/ontrack-cli?style=flat-square&label=npm&labelColor=000000&color=171717" alt="npm" /></a>
  <a href="https://github.com/MarkChu-git/Always-Ontrack/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/MarkChu-git/Always-Ontrack/ci.yml?branch=master&style=flat-square&label=ci&labelColor=000000" alt="CI" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-171717?style=flat-square&labelColor=000000" alt="Apache-2.0" /></a>
</p>

<p align="center">
  <a href="./README.md">English</a> · <a href="https://ontrack.hanyang.app">网站</a> · <a href="https://ontrack.hanyang.app/docs/start/">文档</a> · <a href="https://ontrack.hanyang.app/changelog">更新日志</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/cover-dark.jpg" />
    <img src="./assets/brand/cover-light.jpg" alt="Always Ontrack. Never miss a task again." width="880" />
  </picture>
</p>

DDL 和导师的反馈都在 OnTrack 里。现在打开终端就能看到，也可以让 Agent 替你盯着。

## 功能概览

| | |
| --- | --- |
| **登录一次** | 用本机浏览器，或在终端输入用户名和密码。登录方式允许时，会话静默续期。 |
| **查看学习数据** | 单元、任务、截止日期和下一步该做什么：运行 `ontrack` 全屏查看，或用 `projects`、`units`、`tasks`、`inbox`、`task show` 逐项列出。 |
| **跟踪反馈** | 用 `feedback list` 看导师写了什么，或开着 `feedback watch`、`watch`，新反馈一到就能看到。 |
| **文件收发** | 用 `pdf` 和 `task resources` 下载任务说明、资料和自己的提交；用 `submission upload` 上传，默认只做预检，加 `--confirm` 才真正发送。 |
| **交给 Agent 驱动** | [发一段话](#交给你的-coding-agent)，Agent 就会自己装好。输入输出都是 JSON，不确认就不会提交任何东西。 |
| **排障** | `doctor` 检查你的环境并告诉你怎么修；`discover --probe` 查看你的账号能访问 OnTrack 的哪些部分。 |

## 交给你的 coding agent

把下面这段发给 Claude Code、Codex、Cursor，或任何能运行命令的 Agent：

```text
帮我安装并设置 ontrack-cli，它是 Monash OnTrack 的命令行工具。
1. 运行 `bun --version`。没有 Bun 或版本低于 1.5.0，就先安装或升级。
2. 运行 `bun add --global ontrack-cli`，再确认 `ontrack --help` 能用。
3. 让我自己在终端运行 `ontrack login`，等我说登录好了再继续。
   不要向我要密码或 MFA 验证码。
4. 运行 `ontrack agent list` 看看你能调用什么，然后列出我的课程。
除非我要求，不要提交文件，也不要修改任务状态。
用法：https://ontrack.hanyang.app/docs/agent-calls.md
```

装好后直接问就行：“这周有什么要交？”“导师对 D4 说了什么？”“把 P3 的任务说明下载下来。”

Agent 发 JSON，也收到 JSON：

```bash
ontrack agent list                  # 能调用什么
ontrack agent describe task.show    # 某个命令怎么调用
ontrack agent call projects.list --input-json '{}'
ontrack agent call tasks.list --input-json '{"project_id":87}' \
  --fields abbreviation,status,due_date --limit 20 --compact
```

最后一行的参数让输出更短，更省 token。更多用法见
[Set up your agent](https://ontrack.hanyang.app/docs/agents/)（英文）。

## 安装

需要 Bun `1.5.0` 或更高版本，支持 macOS、Linux 与 Windows。

```bash
bun add --global ontrack-cli
```

安装后即可使用 `ontrack` 命令。从源码运行见
[docs/development.md](docs/development.md)（英文）。

## 快速开始

1. 登录——`ontrack login` 会询问方式：本机打开浏览器（推荐），或在终端输入
   用户名和密码:

   ```bash
   ontrack login
   ```

2. 查看当前账号并列出你的数据:

   ```bash
   ontrack whoami
   ontrack projects
   ontrack units
   ontrack tasks
   ```

3. 查看某个具体任务（批量选择器同样可用:`--abbr P1,D4`、`--all-tasks`）:

   ```bash
   ontrack task show --project-id 87 --abbr D4
   ```

4. 查看反馈、实时消息并下载 PDF:

   ```bash
   ontrack feedback list --project-id 87 --abbr D4
   ontrack feedback watch --project-id 87 --abbr D4
   ontrack pdf task --project-id 87 --abbr D4
   ontrack pdf submission --project-id 87 --abbr D4
   ```

5. 先预检，再确认上传（不带 `--confirm` 时只做安全预检，不发送写请求）:

   ```bash
   ontrack submission upload --project-id 87 --abbr D4 --file ./report.pdf
   ontrack submission upload --project-id 87 --abbr D4 --file ./report.pdf --confirm
   ```

在终端里不带参数运行 `ontrack` 会打开[全屏界面](https://ontrack.hanyang.app/docs/app/)。在 Windows 与 musl Linux
上打开的是编号菜单。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/app-dark.jpg" />
    <img src="./assets/brand/app-light.jpg" alt="全屏任务列表，任务按状态分组。" width="880" />
  </picture>
</p>

## 文档

其余内容都在 **[ontrack.hanyang.app/docs](https://ontrack.hanyang.app/docs/start/)**（英文）：
[登录](https://ontrack.hanyang.app/docs/sign-in/)、[提交作业](https://ontrack.hanyang.app/docs/submit/)、[全部命令](https://ontrack.hanyang.app/docs/commands/)、
[设置](https://ontrack.hanyang.app/docs/settings/)、[故障排查](https://ontrack.hanyang.app/docs/troubleshooting/)。

## 开发

环境搭建、测试与项目结构见 [docs/development.md](docs/development.md)（英文）。

## 许可证

[Apache-2.0](./LICENSE)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/cover-dark.jpg" />
    <img src="./assets/brand/cover-light.jpg" alt="Always Ontrack——不再错过任何任务。面向 Agent 的 Monash OnTrack / Doubtfire 命令行。" width="880" />
  </picture>
</p>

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
  <a href="./README.md">English</a> · <a href="docs/authentication.md">认证</a> · <a href="docs/agent-usage.md">Agent 使用</a> · <a href="docs/commands.md">命令</a> · <a href="docs/workflows.md">工作流</a> · <a href="docs/troubleshooting.md">故障排查</a> · <a href="docs/development.md">开发</a>
</p>

`ontrack-cli` 把 Monash OnTrack 中常见的登录、查看任务、跟踪反馈、下载 PDF、上传
submission 等操作统一到一个命令面（`ontrack <command>`），默认面向 Monash OnTrack
站点（`https://ontrack.infotech.monash.edu/api`）。主要接口是版本化、可发现 Schema
的 Agent 协议；人类表格与交互启动器继续复用同一执行引擎。

## 功能概览

| | |
| --- | --- |
| **登录一次** | 本机浏览器、与任意已登录浏览器配对，或在终端输入用户名和密码。登录方式允许时，会话静默续期。 |
| **查看学习数据** | `projects`、`units`、`tasks`、`inbox`、`task show`；不带参数运行 `ontrack` 进入全屏 TUI。 |
| **跟踪反馈** | `feedback list`、`feedback watch`、`watch`。 |
| **文件收发** | `pdf task`、`pdf submission`、`task resources`、`submission upload`、`submission upload-new-files`。上传默认只做预检，加 `--confirm` 才真正发送。 |
| **交给 Agent 驱动** | 版本化的 `ontrack.agent/v1` 协议：Schema 可发现、输出有界、写操作幂等。 |
| **排障** | `doctor`、`discover`、`discover --probe`。 |

## 安装

运行环境:HTTP CLI 需要 Bun `1.3.14+`（实验性 Lightpanda provider 额外
要求 Bun `1.4.0+`）；macOS / Linux / Windows（Lightpanda spike 目前仅限
macOS/Linux——在实现可执行文件 ACL 校验前，Windows 一律 fail closed）；需要手动安装
经过审核的浏览器 runtime 时，请保证网络可用。

全局安装（推荐）:

```bash
bun add --global ontrack-cli
```

安装后提供 `ontrack` 命令入口。也可以从源码运行:

```bash
bun install
bun run build
bun dist/cli.js auth-method   # 或: bun run dev -- auth-method
```

## 快速开始

下面是一套最短、最稳的上手路径。

1. 登录——`ontrack login` 会询问方式：本机打开浏览器（推荐）、配对（任意已登录
   浏览器），或在终端输入用户名和密码:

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

在交互式终端中不带参数运行 `ontrack` 会打开全屏 TUI。使用
`ontrack welcome` 可进入旧的编号启动器。端到端流程见
[docs/workflows.md](docs/workflows.md)（英文）。

## Agent-first 使用方式

### 原生 caller-first 接口

新的 Agent 集成应使用显式的 caller-first 接口。它接收一个有大小上限的
JSON object，不会把 JSON 转译成人类 CLI flag。`agent call` 在 stdout 输出恰好一个
`ontrack.agent/v1` envelope；`agent stream` 对每个有边界 frame 输出一行 NDJSON envelope：

```bash
ontrack agent list
ontrack agent describe task.show
ontrack agent call auth.status --input-json '{}'
ontrack agent call projects.list --input-json '{}'
ontrack agent call unit.show --input-json '{"project_id":87}'
ontrack agent call tutorials.status --input-json '{"project_id":87}'
ontrack agent call tasks.list --input-json '{"project_id":87}'
ontrack agent call task.show \
  --input-json '{"project_id":87,"abbreviation":["D4"]}'
ontrack agent call task.prerequisites \
  --input-json '{"project_id":87,"abbreviation":"D4"}'
ontrack agent call feedback.list \
  --input-json '{"project_id":87,"abbreviation":"D4"}'
ontrack agent stream feedback.watch \
  --input-json '{"project_id":87,"abbreviation":"D4","interval_seconds":15,"history":30}'
ontrack agent call plan.show \
  --input-json '{"project_id":87,"include_beyond_target":false}'
ontrack agent call submission.status \
  --input-json '{"project_id":87,"abbreviation":"D4"}'
ontrack agent call task.resources \
  --input-json '{"project_id":87,"abbreviation":["D4"],"out_dir":"downloads"}'
ontrack agent call pdf.task \
  --input-json '{"project_id":87,"abbreviation":"D4","out_dir":"downloads"}'
ontrack agent call pdf.submission \
  --input-json '{"project_id":87,"abbreviation":"D4","out_dir":"downloads"}'
```

应先调用 `projects.list`，再使用返回的 `project_id` 读取同一项目的 `unit.show`、
`tutorials.status` 与 `tasks.list` 投影，最后选择一个 Task Definition 进行任务级
读取。也可以使用 `--input -` 读取有大小上限的非交互 stdin。

#### 原生命令目录

| 命令 | 安全投影或操作 |
| --- | --- |
| `auth.status` | 本地认证生命周期元数据 |
| `projects.list` | PII 最小化的项目目录 |
| `unit.show` | project-scoped Student Unit View |
| `tutorials.status` | tutorial stream 与变更策略状态 |
| `tasks.list` | project-scoped Student Task View catalogue |
| `task.show` | definition-first 的任务详情 |
| `task.prerequisites` | 单个任务的 prerequisite 状态 |
| `feedback.list` | 单个任务有边界、无人员信息的 feedback timeline |
| `feedback.watch` | 可取消且有边界的 feedback 增量流 |
| `task.resources` | definition-first 的资源 artifact 与元数据 |
| `pdf.task` | 单个 Task Definition 的 task-sheet PDF artifact |
| `pdf.submission` | 单个已就绪 submission PDF 的 artifact |
| `plan.show` | definition-first 的计划与日期来源视图 |
| `submission.status` | definition-first 的 submission 生命周期状态 |

每个命令都返回有边界、经 PII 最小化的投影。任务级读取使用 definition-first 的
Student Task View，即使项目的 `tasks` 数组为空，也能从 unit 的 task-definition
catalogue 发现任务；下载命令在写入前校验 artifact；畸形或相互冲突的输入 alias 一律
fail closed。更广泛的旧命令仍通过 `--output agent-json` compatibility Adapter 提供，
裸 `--json` 继续保持原有 raw shape。

### 发现协议

原生调用方应发现可执行接口，而不是解析帮助文本：

```bash
ontrack agent list                    # 索引：输入名和行字段，不含 schema
ontrack agent describe pdf.submission # 单个命令的完整 schema
ontrack agent list --full             # 一次给出全部 schema（约 37 KB）
```

只取要读的内容。以下参数对所有 `agent call` 生效：

```bash
# 追加在上面的 tasks.list 调用之后
  --fields abbreviation,status,due_date --limit 20 --compact
```

`--fields` 只保留指定字段，`--limit` 与 `--offset` 对行分页，`--compact` 把行输出为
`{"columns":[...],"rows":[[...]]}` 并省略空的 envelope 成员。对一个 40 个任务的 unit，
一次典型会话的输出从约 77 KB 降到约 8 KB（`bun run bench:tokens`）。

各命令的具体行为、`ontrack.agent/v1` envelope 与 next actions、结构化输入、鉴权、watch
流以及基于幂等键的安全写操作详见
[docs/agent-usage.md](docs/agent-usage.md)（英文）。

## 认证

`ontrack login` 在交互式终端里会推荐本机打开浏览器（可静默续期），配对或终端
用户名/密码仍可作为另两个选项。`--pair` / `--auto` / `--sso` 跳过询问。配对把
凭证端到端加密传回；`--auto` 能拿到可静默续期的 refresh cookie；`--sso` 在
终端输入用户名密码，由隐藏浏览器填写 Okta。这两种方式都在 CLI 自己保留的私有
浏览器 profile 里登录，Okta 能在多次登录之间认出这台机器。手动 redirect URL 导入与直接
`--auth-token` 登录作为后备路径保留。配对得到的会话拿不到 refresh cookie——能续期
的凭证是浏览器里的 HttpOnly cookie，任何书签都读不到它，所以配对会话只能活到
access token 过期为止，`login` 会明确提示这一点。
全部登录流程、会话缓存位置、登录输出与退出登录详见
[docs/authentication.md](docs/authentication.md)（英文）。

## 命令参考

| 命令 | 作用 |
| --- | --- |
| `ontrack` | 在交互式终端中打开全屏任务 TUI |
| `ontrack welcome` | 旧的编号启动器，支持引导选择任务 |
| `ontrack login` / `logout` / `whoami` | 交互登录（本机 / 配对 / 终端）、清理会话、查看缓存账号 |
| `ontrack auth-method` / `auth status` / `auth ensure` | 认证方式与 credential 生命周期 |
| `ontrack projects` / `units` / `tasks` / `inbox` | 列出项目、课程和任务数据 |
| `ontrack task show` / `task resources` / `task set-status` | 任务详情、资源压缩包、学生侧状态流转 |
| `ontrack feedback list` / `feedback watch` / `watch` | 反馈读取与实时跟踪 |
| `ontrack pdf task` / `pdf submission` | 下载 task 与 submission PDF |
| `ontrack submission upload` / `upload-new-files` | 默认 dry-run；`--confirm` 才单次 dispatch |
| `ontrack doctor` / `discover` / `discover --probe` | 诊断与接口发现 |
| `ontrack capabilities` / `schema` | Agent 协议发现（compatibility Adapter） |

包含全部 flag 与安全说明的完整参考见 [docs/commands.md](docs/commands.md)（英文）。

## 环境变量

Lightpanda 是显式、仅本地、无凭证的实验；闸门条件与公开页面探测命令见
[docs/development.md](docs/development.md#lightpanda-experiment)（英文）。

<details>
<summary>全部环境变量</summary>

| 环境变量 | 作用 | 备注 |
| --- | --- | --- |
| `ONTRACK_BASE_URL` | 覆盖默认 API base URL | 默认值为 Monash OnTrack API |
| `ONTRACK_RELAY_URL` | 覆盖配对中继 base URL | 置空则完全禁用配对；除 loopback 外要求 https |
| `ONTRACK_BROWSER_PATH` | 指定 SSO 自动化使用的 Chromium 系浏览器可执行文件 | 未启用 Lightpanda 实验时使用 |
| `ONTRACK_BROWSER` | 仅在同时满足两道 Lightpanda 闸门时设为 `lightpanda` | 无凭证兼容性 spike；真实登录 fail closed |
| `ONTRACK_EXPERIMENTAL_LIGHTPANDA` | 设为 `1` 以确认启用 Lightpanda 实验 | 必须与 `ONTRACK_BROWSER=lightpanda` 同时设置 |
| `ONTRACK_LIGHTPANDA_PATH` | 经过审核的本地 Lightpanda 二进制绝对路径 | 实验必需；CLI 不会从 `PATH` 自动发现 Lightpanda |
| `ONTRACK_SSO_PROFILE` | 设为 `ephemeral` 则每次都用一次性浏览器登录 | 默认保留私有 SSO 浏览器 profile，让 Okta 认出这台机器；`ontrack logout` 会删除它 |
| `ONTRACK_ENABLE_SYSTEM_BROWSER_PROFILE` | 显式允许读取系统浏览器 profile 以发现凭据 | 默认关闭；请勿用于共享/不受信任 profile |
| `ONTRACK_BROWSER_USER_DATA_DIR` | 覆盖 Chromium/Chrome 用户数据根目录 | 仅在 `ONTRACK_ENABLE_SYSTEM_BROWSER_PROFILE=1` 时生效 |
| `ONTRACK_BROWSER_PROFILE_DIR` | 覆盖用户数据根目录下的 profile 目录名 | 仅在显式启用 profile 复用时生效；默认 `Default` |
| `FORCE_COLOR` | 强制终端彩色输出 | 例如 `FORCE_COLOR=1` |
| `NO_COLOR` | 关闭彩色输出 | 适合日志或 CI 等纯文本环境 |
| `XDG_CONFIG_HOME` | 控制 Linux/macOS 配置根目录 | 影响 session 存储路径 |
| `APPDATA` | Windows 配置根目录 | 影响 session 存储路径 |

</details>

## 当前边界

当前版本已经支持真实账号驱动的高频读能力、反馈实时跟踪、PDF 下载和上传操作，但
仍然保持了比较克制的写能力范围。

目前已支持：登录；读取课程、项目、任务、inbox；读取评论与实时反馈流；下载
task / submission PDF；上传 submission；上传 new evidence / new files；上传后附带
评论；学生侧任务状态流转（`task set-status`）。

当前没有扩展到的方向：更复杂的 staff workflow mutation、长期
持久化 watch 去重状态。

如果你准备继续扩展，这个仓库最核心的入口文件是 [cli.ts](src/cli.ts)，最关键的
协议层在 [api.ts](src/lib/api.ts)。

## 故障排查与开发

全部已知问题与修复方法——列课程 403、inbox 回退、找不到浏览器可执行文件、
`419 Authentication Timeout`、任务缩写歧义、上传 key 不匹配、无颜色高亮——见
[docs/troubleshooting.md](docs/troubleshooting.md)（英文）。

本地环境、测试、coverage 门槛、真实账号烟测与 Lightpanda spike 见
[docs/development.md](docs/development.md)（英文）。

## 许可证

[Apache-2.0](./LICENSE)

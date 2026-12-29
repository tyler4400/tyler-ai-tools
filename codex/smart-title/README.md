# Codex Smart Title

面向 macOS 的 Codex 桌面端插件。每轮正常对话结束后，通过异步 Stop Hook 调用 Google Gemini API 判断是否需要更新侧边栏标题，主对话不需要额外命名指令或工具调用。

## 环境前提与限制

本插件为个人 macOS 工作流设计，运行时依赖以下固定本机环境（并非通用跨平台插件）：

- **macOS**：依赖 `/usr/bin/lockf` 实现进程间互斥锁。
- **ChatGPT Desktop（含 Codex）**：`hooks/hooks.json` 直接调用 `/Applications/ChatGPT.app/Contents/Resources/node` 及内置 Codex CLI。
- **共享 `agy-smart-title` 源码与配置**：
  - 配置文件固定读取 `~/.gemini/antigravity/plugin_data/agy-smart-title/config.json`（不复制密钥、不写入 agy 文件）。
  - 必须启用官方 Google Gemini API（`provider: "gemini-api"` 且 `baseUrl: "https://generativelanguage.googleapis.com/v1beta"`）。
  - **关键路径要求**：`config.json` 中的 `promptFile` 必须解析到本机 `~/Tools/agy-smart-title/prompts/prefix-zh.md`（注意：`agy-smart-title` 默认的 `config.example.json` 指向 `~/.gemini/config/plugins/agy-smart-title/prompts/prefix-zh.md`，若未改成 `~/Tools/agy-smart-title/prompts/prefix-zh.md`，本插件会出于严格校验返回 `rules-invalid` 并跳过调用）。

## 使用范围

- 新旧本地用户主聊天均在下一次正常回复后接管。只查询本次触发的线程，不扫描或批量改名。
- 跳过 CLI、子 Agent、自动任务、临时会话、工具创建的聊天、附属会话和分叉。没有真实用户文本、回合取消、同一回合重复触发或已有更新回合时不写入。
- 使用 [agy-smart-title 的命名规则](https://github.com/tyler4400/agy-smart-title/blob/0f508a8fade370a9e7b86dc355eadf96791f8efc/prompts/prefix-zh.md) 生成 `前缀｜主体`。已有标题贴合主线时保持不动，进入实现等阶段时允许更新前缀。
- 初次接管时公开接口不能区分既有手改与自动标题。想保留的聊天可以先锁定。接管后发现标题不同于插件记录值时自动锁定，之后不调用模型，直到显式解锁。改名生效需要桌面端保存成功。
- 独立 App Server 写入后会读回核实。桌面侧边栏可能稍后刷新。最后一次复查与写入之间仍有竞态，无法保证原子条件更新。

## 数据与外发说明

发送给 Google Gemini 官方接口的内容包含命名规范、可用的当前标题和清洗后的对话摘录。默认读取用户发言及助手最终回答，摘录最多 16,000 字符。长会话优先保留开头四轮与最近 128 轮，再通过 agy 的摘要算法压缩。系统或开发者指令、附件和工具输出不进入摘录。代码块、常见凭据、链接查询参数及部分本地路径会被过滤，但无法识别所有隐私、商业信息或用户粘贴的敏感内容。涉及不宜外发的内容时，请先 `pause` 或 `lock` 对应聊天。

模型、冷却与额度均以本机 `agy-smart-title` 的 `config.json` 为准（例如主模型 `gemini-3.5-flash-lite`、备用 `gemini-3.1-flash-lite`、每聊天冷却 120 秒、每小时/每日调用上限等）。Codex 侧单独维护调用计数，与 agy 两端合计可能超过单端配置限额；重试同样计入额度。冷却期间跳过本轮，后续新消息会再次检查。无定时任务或常驻进程。

状态保存在 `$CODEX_HOME/smart-title`（默认 `~/.codex/smart-title`）。状态文件保存会话 ID、标题基线、内容摘要散列、更新时间和调用计数，保留最近 400 条未锁定记录和全部手动锁定记录。活动日志只记录时间、会话 ID、操作和原因，不记录聊天正文、密钥或标题；达到 1 MiB 时保留一份轮转日志。

## 常用命令

在 `~/Tools/tyler-ai-tools/codex/smart-title` 目录执行（将 `<threadId>` 替换为本地聊天 UUID）。解锁会把当时的标题设为新基线，下一次正常回复再决定是否命名：

```sh
node plugins/codex-smart-title/main.mjs status
node plugins/codex-smart-title/main.mjs logs
node plugins/codex-smart-title/main.mjs pause
node plugins/codex-smart-title/main.mjs resume
node plugins/codex-smart-title/main.mjs lock <threadId>
node plugins/codex-smart-title/main.mjs unlock <threadId>
```

## 安装与维护

Codex Marketplace 清单位于仓库根目录 [`.agents/plugins/marketplace.json`](../../.agents/plugins/marketplace.json)。首次安装时在**仓库根目录**执行，并在 Codex 桌面端 **Settings → Hooks** 审核 `codex-smart-title` 的异步 Stop Hook：

```sh
# 在仓库根目录（~/Tools/tyler-ai-tools）执行
codex plugin marketplace add .
codex plugin add codex-smart-title@tyler-title-lab

# 在本目录（codex/smart-title）运行离线测试
node --test
```

`node scripts/sync-agy.mjs`（在 `codex/smart-title` 目录执行）从本机已提交的 `~/Tools/agy-smart-title` 代码同步 vendored 依赖和 MIT 许可，同步时仅为摘要注入和模型返回格式校验增加适配点；命名规则始终直接读取 `~/Tools/agy-smart-title/prompts/prefix-zh.md`。上游代码变更后应复核差异、运行 `node --test`、更新插件版本并重新安装审核。

[正式版验证记录](VALIDATION.md)

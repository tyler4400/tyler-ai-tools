# tyler-ai-tools

个人自用的 AI 客户端工具、插件与阅读样式合集，按宿主工具分目录管理。

## 目录结构

| 目录 | 宿主 | 说明 |
| --- | --- | --- |
| [`codex/smart-title`](codex/smart-title/) | Codex Desktop (macOS) | 异步 Stop Hook，通过 Gemini API 与统一命名规范自动维护侧边栏标题，并保护手动改名 |
| [`codex/style-launcher`](codex/style-launcher/) | Codex Desktop (macOS) | macOS 样式启动器源码、图标、构建脚本及配套「A · 珊瑚石墨」桌面阅读主题 |
| [`chatgpt/coral-graphite`](chatgpt/coral-graphite/) | ChatGPT Web (Stylus) | 深色模式回答区「珊瑚石墨」阅读样式（正文、标题、行内代码、代码块与表格） |
| [`cursor`](cursor/) | Cursor / Grok Build | 预留目录，后续纳入 Cursor / Grok Build 相关插件、主题与脚本 |

根目录的 [`.agents/plugins/marketplace.json`](.agents/plugins/marketplace.json) 同时作为 Codex 插件 Marketplace（`tyler-title-lab`）的清单入口。

## 独立维护的相关仓库

以下单平台公开插件仓库因独立发布或 Fork 上游关系，继续以独立仓库维护：

- [`tyler4400/agy-smart-title`](https://github.com/tyler4400/agy-smart-title) — Antigravity 会话智能标题插件（`codex/smart-title` 复用其共享配置、命名规范与 vendored 核心模块）
- [`tyler4400/tyler-claude-mods`](https://github.com/tyler4400/tyler-claude-mods) — Claude Code 插件合集（`status-card`、`session-title`、`dark-bg`）

## 许可

仓库原创内容采用 [MIT License](LICENSE)。第三方组件（vendored `agy-smart-title` 与内嵌 `JetBrains Mono` 字体）遵循各自许可，详见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

# Codex 样式启动器 & 珊瑚石墨主题

面向 macOS 的 Codex（ChatGPT Desktop）样式启动器源码、自定义图标与配套的「A · 珊瑚石墨」桌面阅读主题。将启动等待与主题注入拆成两步，避免 `Codex Theme Switcher` 直接带 `--launch` 时的 7 秒连接超时问题。

## 包含内容

- [`launcher.cjs`](launcher.cjs) — 核心启动逻辑：检测/复用 CDP 端口、温和退出旧实例并带 `--remote-debugging-port` 重启 `/Applications/ChatGPT.app`、调用 `codex-theme apply` 并轮询回读验证，诊断日志写入 `~/Library/Logs/CodexStyleLauncher/last-run.json`。
- [`main.applescript`](main.applescript) — macOS 启动器入口脚本，依次查找 ChatGPT 内置 Node、Homebrew/系统 Node 或 nvm Node，执行 `launcher.cjs` 并在失败时弹窗提示。
- [`assets/CodexStyle.icns`](assets/CodexStyle.icns) — 启动器应用图标。
- [`build-app.sh`](build-app.sh) — 使用 `osacompile`、`PlistBuddy` 与 ad-hoc `codesign` 一键编译打包到 `~/Applications/Codex 样式启动器.app`。
- [`themes/coral-graphite.json`](themes/coral-graphite.json) — 配套 Codex 桌面端阅读主题「A · 珊瑚石墨」（v1.2.0，ID：`b4e5f620-92c0-48ca-8408-f1e281ce04a1`），覆盖助手 Markdown 正文、行内代码、表格与 WebStorm One Dark Vivid 风格代码块，并内嵌 JetBrains Mono 字体。

## 前置依赖

- macOS 与 `/Applications/ChatGPT.app`（含 Codex Desktop）。
- 第三方开源应用 [Codex Theme Switcher](https://github.com/irons163/codex-theme-switcher)（安装至 `~/Applications/CodexThemeSwitcher.app` 或 `/Applications/CodexThemeSwitcher.app`）。

## 安装与构建

在 `codex/style-launcher` 目录执行：

```sh
# 1. 导入「A · 珊瑚石墨」主题到 Codex Theme Switcher（若本机已存在同 ID 主题可跳过）
~/Applications/CodexThemeSwitcher.app/Contents/Helpers/codex-theme install --input themes/coral-graphite.json

# 2. 构建并安装到 ~/Applications/Codex 样式启动器.app（也可传入自定义目标路径）
./build-app.sh
```

可选环境变量（直接用 Node 调试 `launcher.cjs` 时可用）：

- `CODEX_STYLE_THEME_ID`：覆盖默认主题 UUID（默认 `b4e5f620-92c0-48ca-8408-f1e281ce04a1`）。
- `CODEX_APP_PATH`：覆盖 ChatGPT.app 路径（默认 `/Applications/ChatGPT.app`）。
- `CODEX_THEME_CLI`：覆盖 `codex-theme` CLI 路径。

## 许可说明

- 启动器源码、构建脚本与 `CodexStyle.icns` 遵循仓库根目录 [MIT License](../../LICENSE)。
- `themes/coral-graphite.json` 内嵌的 `JetBrains Mono`（Version 2.304，Regular & Italic）遵循 **SIL Open Font License 1.1**，完整文本见 [`themes/OFL.txt`](themes/OFL.txt) 并已同时内嵌于主题 CSS 注释中。

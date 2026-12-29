# ChatGPT · 珊瑚石墨（Coral Graphite）

面向 `chatgpt.com` 深色模式的回答区阅读样式（Stylus UserCSS）：优化正文排版、标题层级、行内代码、代码块高亮与表格样式，保留网页原生代码工具栏与邮件等引用卡片。

![样式预览](样式预览.jpg)

## 安装方法

只需安装单个文件：[`chatgpt-coral-graphite.user.css`](chatgpt-coral-graphite.user.css)。

### 方法一：直接拖入 Stylus 管理页（推荐）

1. 在 Chrome 中安装并打开 **Stylus** 扩展，点击 **管理 / Manage** 进入样式管理页。
2. 将本地的 `chatgpt-coral-graphite.user.css` 直接拖入 Stylus 管理页中央区域（不要拖到浏览器地址栏）。
3. 核对名称为 **ChatGPT · 珊瑚石墨** 后点击 **安装样式 / Install style**。
4. 切换到 `chatgpt.com` 深色模式对话页并刷新。

### 方法二：新建 UserCSS 后粘贴

1. 打开 Stylus 的 **管理 / Manage** 页面。
2. 勾选 **as UserCSS / 作为 UserCSS**，再点击 **编写新样式 / Write new style**。
3. 复制 [`chatgpt-coral-graphite.user.css`](chatgpt-coral-graphite.user.css) 全部内容（保留开头 `/* ==UserStyle==` 与末尾大括号），全选覆盖粘贴并保存。
4. 返回 ChatGPT 深色模式页面刷新。

## 作用范围与自定义变量

- **深色模式限定**：仅在 ChatGPT 深色模式生效，浅色模式不覆盖。
- **范围限定**：覆盖首页、普通聊天及 GPT / 项目聊天中的 assistant Markdown 回答区；侧栏、输入框、用户消息以及 Codex 云端 / 设置页不受影响。
- **可调变量**：可在 Stylus 编辑器顶部直接调整 `--coral-body-size`（默认 `16px`）、`--coral-body-line`（默认 `1.72`）、`--coral-code-size`（默认 `14px`）、`--coral-code-line`（默认 `1.68`）等变量；文件末尾内嵌的 Base64 字体数据请勿修改。
- **恢复默认**：在 Stylus 管理页禁用或删除 **ChatGPT · 珊瑚石墨** 即可。

## 字体与许可说明

- 本样式内嵌了 `JetBrains Mono`（Version 2.304，Regular & Italic），无需外部字体请求，遵循 **SIL Open Font License 1.1**，完整许可文本见 [`OFL.txt`](OFL.txt) 并同时附于 `chatgpt-coral-graphite.user.css` 注释中。
- 样式代码本身遵循仓库根目录 [MIT License](../../LICENSE)。

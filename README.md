# Ymind

简体中文桌面思维导图编辑器。首屏是一张干净的空白画布（`画布 1` 的「中心主题」），点击左上方的新建按钮或按 Ctrl+N 可随时从空白中心主题重新开始。编辑和转换都在本机完成。

![Ymind 工作区](docs/workspace.png)

## 运行

在项目目录中使用 PowerShell。开发和测试使用 Node.js 24 与 npm 11。首次启动桌面版时，Electron 会按需下载 Windows 运行时。

```powershell
npm install
npm run dev
```

| 命令 | 用途 |
| --- | --- |
| `npm run dev` 或 `npm run dev:electron` | 编译主进程和预加载脚本，启动本地 Vite 和 Electron。修改 Electron 文件后重新运行 |
| `npm run dev:web` | 在浏览器中访问 http://127.0.0.1:5173，使用文件选择器和下载功能 |
| `npm run build` | 检查 TypeScript，生成 `dist-electron/` 和 `dist/` |
| `npm start` | 使用上次构建的文件启动 Electron |
| `npm test` | 运行 Vitest 单元测试（工作簿、Markdown、恢复、导出、演说幻灯片、公式与贴纸、AI 提示词与结构化解析器） |
| `npm run test:web` | 构建后运行浏览器交互测试，覆盖编辑、导出、演说、右键菜单、贴纸、公式、语音、附件和 AI 助手；测试会启动本地 OpenAI 兼容 Mock 服务，无需真实密钥。默认使用本机 Chrome，也可将环境变量 `BROWSER_CHANNEL` 设为 `msedge` |
| `npm run test:desktop` | 构建后在临时用户目录启动 Electron 窗口，自动选择临时测试文件，验证标题、预加载桥、原生另存为、读写、右键菜单、扩展内容往返、AI 助手 IPC、专注和演说模式（全屏检查期间窗口会短暂显示） |
| `npm run dist` 或 `npm run dist:win` | 构建 Windows x64 的 NSIS 安装程序和便携版，输出到 `release/` |
| `npm run dist:mac` | 在 macOS 上构建 DMG 和 ZIP（默认当前 Mac 架构，加 `-- --arm64 --x64` 同时构建两种架构） |
| `npm run icon:render` | 用本机 Chrome 把 `public/mark.svg` 重新渲染为 1024×1024 的 `public/ymind.png`（macOS 图标来源，`BROWSER_CHANNEL=msedge` 可改用 Edge） |

首次打包需要联网下载 electron-builder 依赖的 Electron 运行时与 NSIS 工具。项目未配置代码签名证书。

## Windows 安装与分发

在 Windows 上运行 `npm run dist`（等同于 `npm run dist:win`）会先执行类型检查与 Vite 构建，再用 electron-builder 在 `release/` 生成两个 x64 产物：

| 文件 | 说明 |
| --- | --- |
| `release/Ymind-1.0.1-setup.exe` | NSIS 安装程序。非一键安装，可选择安装目录（默认按当前用户安装），创建桌面和开始菜单的 `Ymind` 快捷方式，并注册 `.xmind` 文件关联；开始菜单 `Ymind` 文件夹里另有「卸载 Ymind.lnk」卸载入口；卸载不删除用户数据（最近文件、自定义模板、AI 设置等） |
| `release/Ymind-1.0.1-portable.exe` | 便携版单文件，不写入安装目录和注册表 |

分发时把这两个文件发给用户即可。当前未配置 Windows 代码签名证书，首次运行安装程序时 SmartScreen 可能提示「Windows 已保护你的电脑」，点击「更多信息 → 仍要运行」继续。

安装版注册 `.xmind` 关联后，双击 `.xmind` 即可在 Ymind 中打开；若 Ymind 已在运行，会交给现有窗口加载。便携版不会注册关联，但仍可在资源管理器的「打开方式」中选择它、在命令行中把 `.xmind` 路径传给程序，或把 `.xmind` 拖到 exe 上启动，也支持 `.json`、`.md` 和 `.markdown`。`release/win-unpacked/Ymind.exe` 是未压缩目录，用于快速验证，不用于分发。

## macOS 打包与安装（含未签名应用首次打开提示）

macOS 产物需要在 Mac 上构建（electron-builder 的 DMG 打包依赖 `hdiutil`、`codesign` 等 macOS 原生工具，无法在 Windows 上交叉生成）。在 Mac 上执行：

```bash
npm ci
npm run dist:mac                      # 只构建当前 Mac 架构
npm run dist:mac -- --arm64 --x64     # 同时构建 Apple Silicon 与 Intel 版本
```

产物输出到 `release/`：

- `Ymind-1.0.1-arm64.dmg`、`Ymind-1.0.1-x64.dmg`
- `Ymind-1.0.1-arm64.zip`、`Ymind-1.0.1-x64.zip`

打开 DMG 后，把 `Ymind.app` 拖进 `Applications` 文件夹即可。应用图标来自 1024×1024 的 `public/ymind.png`（由 `public/mark.svg` 渲染），electron-builder 在 macOS 上会自动把它转换为 `.icns`，不需要在 Windows 上预先生成。应用把 `.xmind` 声明为可编辑文档类型；主要窗口关闭后应用仍留在 Dock，点击 Dock 图标或在访达中再次打开 `.xmind` 会重建窗口并载入文件。

当前 `build.mac` 使用 `identity: "-"` 与 `hardenedRuntime: false`，只做 ad-hoc 签名，没有 Developer ID 证书，也没有经过 Apple 公证，因此首次打开会被 Gatekeeper 拦截并提示「无法打开，因为无法验证开发者」之类的信息：

1. 在「应用程序」中按住 Control 点击（右键）`Ymind.app`，选择「打开」，在弹窗里再点一次「打开」。macOS 15 及更新版本可能不再提供这个按钮，请改用第 2 步。
2. 打开「系统设置 → 隐私与安全性」，在安全性一栏找到被阻止的 Ymind，点击「仍要打开」并按提示输入密码确认。
3. 若提示应用「已损坏」（手动搬运 Apple Silicon 构建时可能遇到），可移除隔离属性并重新做 ad-hoc 签名后再从应用程序文件夹打开：

   ```bash
   xattr -dr com.apple.quarantine /Applications/Ymind.app
   sudo codesign --force --deep --sign - /Applications/Ymind.app
   ```

正式对外发布建议配置 Apple Developer ID 证书并公证：通过 `CSC_LINK` / `CSC_KEY_PASSWORD`（或 `CSC_NAME`）和 `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID` 等环境变量提供凭据，把 `build.mac.identity` 改为真实证书名，并移除 `hardenedRuntime: false` 以启用 hardened runtime 和公证。

## GitHub Actions 自动构建

`.github/workflows/release.yml` 在推送 `v*` 标签（例如 `git tag v1.0.1 && git push origin v1.0.1`）或在 Actions 页面手动执行 `workflow_dispatch` 时触发。两个矩阵作业（`fail-fast: false`）都会运行 `npm ci` 和 `npm test`：

- `windows-latest`：运行 `npm run dist:win`，上传 `Ymind-*.exe`（NSIS 安装程序与便携版）；
- `macos-15-intel`：运行 `npm run dist:mac -- --arm64 --x64`，上传 `Ymind-*.dmg` 和 `Ymind-*.zip`。

两个作业都设置 `CSC_IDENTITY_AUTO_DISCOVERY=false` 跳过查找代码签名证书，macOS 仍按 `build.mac.identity: "-"` 做 ad-hoc 签名。产物先以 Actions Artifacts（`ymind-windows-x64`、`ymind-macos`，保留 30 天）形式提供下载；推送标签时，只要构建矩阵的结果为 `success` 或 `failure`（一个平台失败不会阻止另一个平台上传产物），`publish` 作业就会用 `softprops/action-gh-release@v2` 创建或更新 GitHub Release，并附上已上传的 `.exe`、`.dmg` 和 `.zip` 文件。`workflow_dispatch` 只构建，不发布 Release。

## 编辑

- 双击主题编辑文字。选中主题后用 Tab 新增子主题、Enter 新增同级主题，按 Delete 或 Backspace 删除。按 / 展开或折叠。Ctrl+Z 和 Ctrl+Y 分别撤销和重做当前画布的主题编辑。
- 拖动主题调整顺序或父子关系，按住 Ctrl 点击多个主题，可对选中的同级主题添加概要或外框。创建关联线时先选起点，点击「关联线」，再点击终点。按 Esc 取消。
- 拖动画布空白处平移，滚轮缩放。页脚可适应画布、居中，点击百分比恢复 100%。点击「大纲」可按名称筛选并跳转，Ctrl+F 搜索主题。
- 在右侧「画布」切换布局、主题和连线。「节点」可设置形状、边框、颜色、文字、图标、备注、标签、图片和链接。部分布局使用固定的连线方式。
- 双击底部标签页重命名，从标签页箭头菜单复制或删除画布。新建、删除画布以及画布外观设置不在主题编辑的撤销记录中。
- Ctrl+O 打开文件，也可直接拖入 .xmind、.json 或 .md / .markdown。Markdown 会作为未保存的新工作簿导入（标题取文件名），Ctrl+S 另存为 .xmind，不会覆盖原 .md。Ctrl+S 保存，Ctrl+Shift+S 另存为。浏览器会下载新副本。桌面版采用同目录临时文件写入后替换原文件，关闭未保存文档会提示。
- 文件菜单会列出最近打开的 .xmind / .json（最多 10 个），可直接点开或清空记录。未保存的改动会在约 2.5 秒后自动备份到本机，页脚显示「已自动备份 HH:mm」；下次启动若发现有效备份，顶部会询问是否恢复。保存、新建或打开其它文件后备份自动清除。
- macOS 使用系统原生菜单「Ymind / 文件 / 编辑 / 窗口」：编辑菜单的撤销、重做、剪切、复制、粘贴、全选通过系统 role 工作，所有输入框和文本域都能正常使用标准编辑快捷键；文件菜单提供 ⌘N、⌘O、⌘S、⇧⌘S、⌘P 与「关闭窗口」。工具栏和右键菜单里的快捷键标签会随平台切换（macOS 显示 ⌘S、⇧⌘S、⌫ 等，Windows 保持 Ctrl+S、Delete 等原样）。

## 右键菜单与扩展内容

- 在主题上右键打开主题菜单：插入子主题 / 同级主题，复制、剪切、粘贴、删除，展开或收起分支，添加概要、外框、关联线，以及编辑备注、标签、贴纸插画、数学公式、语音备注和文件附件。右键会先激活该主题；中心主题不可剪切、删除或插入同级主题，概要和外框对中心主题与概要节点不可用。在画布空白处右键可居中、适应画布、展开/收起全部、撤销/重做、进入专注或演说模式。菜单会避开窗口边缘，点击外部、按 Esc 或滚动滚轮即关闭，主题上原本的浏览器右键菜单会被屏蔽。
- 工具栏的「贴纸」打开 24 枚内置矢量插画，分为办公计划、协作创意、状态标记三类（每类 8 枚：火箭、靶心、灯泡、日历、奖杯、趋势图、清单、闹钟；团队、大脑创意、演示板、喇叭、握手、盾牌、齿轮、定位；火焰、星光、皇冠、爱心、点赞、警示、指南针、书签）。点击贴纸会把对应的 SVG 图片放到所选主题上，可随图片和 PDF 导出，也会写入 .xmind 并在演说模式中显示。
- 工具栏「公式」打开 LaTeX 数学公式面板：输入或点选常用预设，实时 KaTeX 预览，语法有误时显示中文提示。「应用」把 LaTeX 保存到主题（画布上显示 fx 徽标，演说模式重新排版渲染）；「插入为公式图片」还会生成高清透明 PNG 放到主题图片上，使公式在画布和所有图片导出中直接可见。
- 工具栏「语音」可调用麦克风录音（显示实时计时，再次点击停止并保存为 WebM），也可导入 MP3 / WAV / M4A / OGG / WebM（不超过 8 MB）。无法访问麦克风或权限被拒绝时会提示检查权限或改为导入文件。音频显示文件名、时长和播放控件，可导出或删除。
- 工具栏「附件」可添加任意类型的本地文件（单个不超过 10 MB，每个主题最多 10 个），列表显示文件名与大小，可保存到本地或删除。桌面版「保存」通过系统另存为对话框写入，拒绝可执行脚本类扩展名并使用临时文件原子替换；浏览器中回退为普通下载。
- 贴纸、公式、语音和附件都会写入 `cn.ymind.editor` 扩展字段，并兼容读取旧版 `cn.zhitu.editor` 扩展，在 .xmind 和 .json 之间往返保存。音频和附件在 .xmind 中存放为 `resources/audio-<uid>.<ext>` 与 `resources/att-<id>-<文件名>` 并登记到 `manifest.json`；JSON 中直接内嵌 base64。SVG 贴纸以 `xap:resources/…svg` 图片保存。外部文件中的未知扩展字段不会被当作可执行内容。

![贴纸、公式、语音备注与文件附件](docs/smoke-parity-features.png)

## 专注与演说

- 点击工具栏的「专注」或按 F11 / Ctrl+Shift+F 进入专注模式：工具栏、侧栏、画布标签、恢复提示和小地图都会隐藏，画布铺满整个窗口。右上角的半透明胶囊可「适应画布」「居中」或「退出专注 (Esc)」，悬停时更清晰。Tab、Enter、Delete、Ctrl+Z / Ctrl+Y、Ctrl+S、拖拽和缩放平移等编辑操作照常可用。正在编辑节点文字或创建关联线时，Esc 不会退出专注模式；先完成或按 Enter 提交文字、取消关联线，再按 Esc 返回。
- 点击工具栏的「演说」或按 F5（编辑文字时不会触发）进入演说模式。它按当前画布生成封面、一级分支和专题幻灯片：二级主题的子主题较多、带有图片或长备注时，会单独生成一页专题，避免内容挤在一页。演说模式沿用画布主题的强调色，默认跟随画布明暗（深邃黑画布默认深色演说），并可随时切换深色 / 浅色演说。
- 演说模式中，→ / ↓ / PageDown / 空格 / Enter 下一页，← / ↑ / PageUp 上一页，Home / End 跳到首尾页，G 打开或关闭缩略图概览，Esc 先关闭概览、再退出演说。底部控制条可翻页、切换概览、切换深色 / 浅色、切换全屏和退出；幻灯片内容超出一屏时可在页内上下滚动。退出演说会恢复编辑界面并退出全屏。

## AI 助手

- 工具栏的「AI 助手」打开右侧抽屉，含「AI 创作」与「模型设置」两个标签页。支持 DeepSeek、通义千问（DashScope 兼容模式）、OpenAI、Kimi / Moonshot、自定义 OpenAI 兼容接口，以及免费离线的本地 Ollama。
- 在「模型设置」选择预设（会自动填入 Base URL 与默认模型）、填写模型名称和 API Key，点「测试连接」确认真实可用后再「保存设置」。Ollama 不需要 API Key，先在本机运行 `ollama serve` 并拉取模型（默认 `qwen2.5:7b`）。自定义接口需兼容 `POST {Base URL}/chat/completions`。
- 「AI 创作」可输入主题或粘贴文章 / 会议笔记：「生成新导图」在确认后替换当前工作簿，「生成为新画布」保留现有内容并追加 Sheet。选中主题后还可使用「扩展子节点」「归纳为概要」「补充备注解释」「精简润色」「中英互译」；主题右键菜单也有前三项的快捷入口。扩展会直接插入为所选主题的子节点；概要写入所选主题的 generalization（中心主题写入备注）。
- 桌面版在主进程发起 HTTPS 请求（不受浏览器 CORS 限制），请求 60 秒超时；配置保存在 `userData/ai-config.json`，系统加密可用时 API Key 经 Electron `safeStorage` 加密后保存，界面只显示掩码。浏览器回退把配置保存在 `localStorage['ymind:ai-config']`（密钥为明文），AI 请求由浏览器直接发出，需要接口允许跨域。
- 所有 AI 操作只修改当前工作簿，仍需手动保存；「生成新导图」遵循未保存改动的确认提示。

## 文件兼容性

- Xmind、JSON 和 Markdown 导出包含所有画布，PNG、SVG 和 PDF 导出当前画布。Markdown 使用缩进列表，备注用引用块表示；导入时识别 `#` 到 `######` 标题、嵌套列表、引用备注、标签、行内链接、`**概要**` 和 `---` 分隔的多画布，导出的 Markdown 可再次导入。PDF 将高分辨率 PNG 按原始比例嵌入带留白的单页，中文、图标和主题颜色与画布一致。
- `src/utils/xmindCodec.ts` 用 JSZip 读取和生成 Zen 工作簿，处理标题、附属主题、纯文本备注、标签、标记、链接、概要、分组外框、关联线、布局、嵌入位图（PNG / GIF / JPEG / WebP / SVG）以及本应用保存的公式、语音备注和文件附件。常用文字、颜色和边框写入主题样式，应用专用设置保存在扩展字段中。旧版 Xmind 8 XML 以基本层级导入，再保存为现代格式。
- 没有启用富文本插件，节点文字始终是纯文本。不同编辑器的布局和主题可能不同。Xmind 原生的「附件」链接、私有扩展、富文本排版、关联线控制点和加密文件不保证保留。处理包含这些内容的文件时，请先另存副本。部分外部标记仅保留 ID。仅打开 HTTP 和 HTTPS 网页链接。
- 桌面端单个导入文件上限 128 MiB，读取工作簿内容、图像、音频和附件时检查声明的解压大小，合计上限 192 MiB。插入图片支持 PNG、JPEG、GIF、WebP 和内置 SVG 贴纸，每张最多 12 MiB；语音备注最多 8 MiB；附件单个最多 10 MiB、每个主题最多 10 个。

## 源码索引

| 位置 | 职责 |
| --- | --- |
| `electron/main.ts`、`launch.ts`、`preload.ts`、`api.ts` | 沙箱窗口、单实例与命令行/双击打开、受限 IPC、原生文件对话框与读写 |
| `electron/ai.ts`、`aiCore.ts` | 主进程 AI 请求、60 秒超时、中文错误翻译、`safeStorage` 加密配置与 IPC |
| `src/App.tsx`、`model.ts` | 工作簿、活动画布、选择、未保存状态与操作协调 |
| `src/components/MindMapCanvas.tsx` | simple-mind-map 插件、渲染、缩放、小地图和事件 |
| `src/components/AiPanel.tsx`、`Toolbar.tsx` | AI 助手抽屉（创作 / 模型设置）与工具栏入口 |
| `src/components/` 中的其他面板 | 工具栏、大纲、检查器、画布标签页和演说模式遮罩 |
| `src/utils/aiPrompts.ts`、`aiTree.ts`、`ai.ts` | AI 预设与提示词、结构化响应解析、树编辑工具、浏览器 fetch 回退 |
| `src/utils/` 中的其他文件 | Xmind 和 JSON 转换、Markdown、演说幻灯片生成、全屏回退、浏览器与桌面文件操作 |
| `src/utils/platform.ts`、`scripts/render-icon.mjs`、`.github/workflows/release.yml` | 平台快捷键标签、图标 PNG 渲染，以及 Windows + macOS 自动构建工作流 |
| `tests/`、`scripts/` | 单元测试以及浏览器和桌面交互验证（含本地 OpenAI 兼容 Mock 服务） |

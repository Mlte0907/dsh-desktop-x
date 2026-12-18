# 桌面更新插件（dsh-desktop-x-update）

面向 **macOS Intel (x64) 社区构建** 的 DSH 更新提示插件。它只使用 DSH 的插件扩展点，不修改 DSH 上游源码，也不修改 DSH 的应用包。

## 功能

- Host 端优先读取 `https://github.com/Mlte0907/dsh-desktop-x/releases.atom`，按版本号从新到旧检查对应 Release 的 `deepseek-harness-<版本>-mac-x64-unsigned.dmg.sha256` 与 DMG（HEAD 取大小），只选择确实带有 `mac-x64` DMG 的 Release，并按版本号选最新。若 Atom 请求失败或找不到候选，再回退到 `https://api.github.com/repos/Mlte0907/dsh-desktop-x/releases?per_page=30`。
- 将 GitHub Release 版本与当前 DSH 版本（`DSH_INSTALL_DIR/package.json` 的 `version`）比较，显示是否有可用更新。
- 在 DSH 设置中新增 **桌面更新** 页面：当前版本、最新版本、上次检查时间、检查按钮、Release 名称、DMG 文件名/大小/SHA-256、发布说明、DMG 下载和 Release 页面链接。
- 有更新时在 `shell.overlay` 注册一个顶部居中的提示，带 **下载 DMG**、**发布页面** 和 **稍后**。点“稍后”只对当前版本记住关闭状态；下个版本仍会提示。提示会明确说明下载后仍需手动安装。
- 支持中英文字典、设置导航图标和插件图标。

## 安装与使用

这是本仓库里的本地插件包，目录为：

```text
plugins/dsh-desktop-x-update
```

安装到当前 DSH profile 后，重新加载/重启 DSH，或者直接在插件页确认它已启用。打开 **设置 → 桌面更新** 即可使用；有更新时不需要打开设置页，右下角会显示提示。

当前环境可以用插件管理器以该目录为 target 安装本地 bundle。安装/启用会改变当前 DSH profile，这是正常的插件安装，不属于修改 DSH 上游。

## 网络与隐私

- 仅 Host 端访问公开的 GitHub Releases：Atom feed、直接 Release 资源链接（GitHub 会重定向到 release-assets.githubusercontent.com），以及失败时的 GitHub REST API 回退；不会发送本机数据，也不需要 GitHub token。
- 没有常驻更新进程；请求由 Host 插件代码按需发起。结果在内存中缓存 6 小时；手动“检查更新”会强制重新请求。网络错误缓存 1 分钟。
- 检查只是读取 Release 元数据/校验文件；点击“下载 DMG”会通过发布链接由系统/浏览器下载。Atom + 直接资源走 CDN，避免匿名 GitHub API 每小时 60 次的限流；如果回退到 REST API 并且达到限流，会显示错误，稍后重试即可。
- 单个 HTTP 请求超时 15 秒，整次检查超时 45 秒；一次最多探测 5 个候选 Release。如果 `.sha256` 文件缺失但 DMG 本身可通过 HEAD 确认存在，仍会提供更新，只是校验值显示为缺失。

## 当前限制

- **只检测、提示和打开发布/下载链接。不会自动替换正在运行的应用。** 下载 DMG 后仍需手动安装。一次性自动安装助手不在本版本内。
- 只适用于 `darwin` + `x64` 的 dsh-desktop-x 社区构建。官方 Apple Silicon（M 系列）版本有自己的官方签名与内置更新，请使用官方版本；本插件不会为其提供社区 DMG。
- 不适用于 Linux/Windows 或官方 M 系列 arm64 应用。
- 社区构建为 unsigned/ad-hoc，首次安装或手动更新仍需按现有安装说明绕过 Gatekeeper；本插件不改变签名状态。
- 版本要求：`engines.dsh` 为 `^0.3.0-rc.3`。DSH 跨到不兼容的新版本时，需要重新验证插件接口与打包。
- 当前版本取自 DSH 运行时的 `@deepseek-ai/dsh` 包版本（优先 `DSH_INSTALL_DIR`，缺失时从 Host 启动参数推导）；在这个桌面构建中它与桌面 app 版本一致，后续打包流程需要继续保持两者一致。

## 目录结构

```text
index.js                 Host 插件：GitHub 检查、版本比较、/api 路由
client.js                Client 插件：设置页、更新提示、中英字典
cordis.patch.yml         插件 bundle 的 loader patch
locale/{zh,en}.json      插件管理器的标题和描述
icon.svg                 插件图标
test/update.test.mjs     Host 逻辑与路由单元测试
```

## 开发检查

```sh
node --check index.js
node --check client.js
node --test test/*.test.mjs
```

## 卸载/停用

在 **插件** 页面停用或移除 `dsh-desktop-x-update` 即可。插件使用 Cordis 的资源清理机制：路由、字典、设置页、图标和 overlay 都会随插件卸载释放；没有系统 launchd 或后台更新服务需要清理。已记住的“稍后”状态只存在浏览器的 localStorage 中，可以通过清除该键恢复提示。

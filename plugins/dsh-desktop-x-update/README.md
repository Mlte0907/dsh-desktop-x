# 桌面更新插件（dsh-desktop-x-update）

面向 **macOS Intel (x64) 社区构建** 的 DSH 更新提示与一键升级插件。它只使用 DSH 的插件扩展点，**不修改 DSH 上游源码**；升级时替换的是本机 `/Applications/DeepSeek Harness.app`，不是改代码。

当前插件版本：`0.2.1`。

## 功能

- Host 端优先读取 `https://github.com/Mlte0907/dsh-desktop-x/releases.atom`，按版本号从新到旧检查对应 Release 的 `deepseek-harness-<版本>-mac-x64-unsigned.dmg.sha256` 与 DMG（HEAD 取大小），选择确实带有 `mac-x64` DMG 的最新 Release。若 Atom 请求失败或找不到候选，再回退到 `https://api.github.com/repos/Mlte0907/dsh-desktop-x/releases?per_page=30`。
- 将 GitHub Release 版本与当前 DSH 版本（`DSH_INSTALL_DIR/package.json` 的 `version`）比较，显示是否有可用更新。
- 在 DSH 设置中新增 **桌面更新** 页面：当前版本、最新版本、上次检查时间、检查按钮、Release 信息、DMG 文件名/大小/SHA-256、发布说明，以及升级/手动下载入口。
- 有更新时在 `shell.overlay` 注册一个顶部居中的提示，带 **一键升级**、**发布页面** 和 **稍后**。点“稍后”只对当前版本记住关闭状态；下个版本仍会提示。
- **一键升级**：点击后 Host 下载并校验 DMG，然后由一个一次性安装助手请求 DSH 正常退出、替换 `/Applications/DeepSeek Harness.app`、清除 quarantine 并重新打开。不需要用户先手动下载或拖拽应用。
- 支持中英文字典、设置导航图标和插件图标。

## 怎么用

- 更新提示出现时，直接点 **一键升级**；也可以到 **设置 → 桌面更新** 点同样的一键升级按钮。
- 界面会依次显示：准备更新 → 下载更新（百分比与字节数） → 校验 SHA-256 → 准备安装 → 等待 DSH 退出 → 安装并重启。应用退出后页面会关闭，新版本启动后插件仍然安装在此 profile 中。
- 如果 DSH 有运行中的 agent/后台任务或已挂起的定时提醒，DSH 自身会在退出前弹出确认框；请选择 **“退出”**，助手才会继续安装。这里复用的是 DSH 原生的退出保护，不会静默中断任务。
- 如果选择 **“取消”**，DSH 会保持运行；助手会等待到 120 秒超时后放弃，不替换应用。**但这期间如果 DSH 又退出（例如手动退出或崩溃），助手仍可能继续安装**；不想更新请让 DSH 保持运行到超时报错，再重新操作。
- 也保留 **手动下载 DMG** 链接；如果点击它或直接去 Releases 下载，仍然按原来的方式手动安装。
- 如果下载或安装失败而应用仍在运行，界面会显示错误原因与日志路径；若应用已退出且旧版成功重启，旧版启动后也会读取结果文件显示原因。若连回滚也失败，应用不会自动重开，会写日志并尽量发系统通知，此时需要按日志和 `/Applications` 中保留的备份手动恢复。退出等待超时后重新点击“重试安装”即可，已完成校验的 DMG 会复用，不必重新下载 311MB。

## 一键升级的实现

1. Host 将 DMG 下载到 `~/Library/Caches/dsh-desktop-x-update/`，验证长度和 SHA-256；重试时若缓存文件仍然匹配会直接复用。没有 SHA-256 的发布不会自动安装。
2. 校验通过后，Host 把 `helper/install-mac.sh` 和编译好的原生 `dsh-desktop-x-quit`（x86_64）复制到缓存目录，然后以 detached 方式启动助手。Host 只是插件进程，不负责替换应用。
3. 助手先重新校验 DMG，再调用原生 quit 工具（`NSRunningApplication.terminate()`）向 DSH 主进程发起正常退出请求；之后等待主进程与 Host 退出（主进程 120 秒、Host 30 秒）。
4. 应用退出后，助手只读挂载 DMG，检查新 app 的版本、bundle identifier 与 x86_64 架构，复制到 `/Applications` 内的临时 staging bundle；把旧 app 改名为备份、把新 app 移入正式路径，清除 `com.apple.quarantine`，再用干净的用户环境 `open` 启动（会清掉从 Host 继承的 `ELECTRON_RUN_AS_NODE`、`DSH_*` 等环境变量，否则 Electron 会以 Node 模式启动并立刻退出）；确认新进程启动并持续运行后删除备份。
5. 任何安装阶段失败都会先尝试把旧 app 放回原路径、写入错误结果，再重新打开旧 app；如果回滚也失败，会写入 `rollback-failed`、保留备份并写日志（结果码不会是原始错误），同时尽量用系统通知提醒。结果和阶段会写到 `~/Library/Caches/dsh-desktop-x-update/install-result.env`，日志在 `~/Library/Logs/dsh-desktop-x-update/install.log`。

## 权限与限制

- 只适用于 `darwin` + `x64` 的 dsh-desktop-x 社区构建；官方 Apple Silicon（M 系列）版本有自己的官方签名与内置更新，请使用官方版本。
- 只操作通过当前运行中的打包 Electron app 推导出的 `.app` bundle（当前为 `/Applications/DeepSeek Harness.app`）。从 `/Volumes` 或 App Translocation 路径运行的 app 会拒绝一键安装。
- 需要当前用户对 app 所在的 `/Applications` 有写权限（本机 app 属主为 `xiaoxin`，已确认可写）。**不会请求管理员密码**；如果写到其他只读位置或无权限，会给出 `permission-denied` 错误并保持原 app 不动。
- 当前版本仍不包含可选的 Computer Use helper 公证流程；升级后 TCC 权限（辅助功能、屏幕录制、麦克风等）可能因 ad-hoc 签名变化而需要重新授权。这是 unsigned 构建本身的限制，不由本插件改变。
- 首次安装仍需按现有说明绕过 Gatekeeper；本插件不会改变 app 的签名状态。
- 更新校验依靠同一次 GitHub Release 的 SHA-256 文件与 HTTPS 分发；没有独立于 GitHub 的代码签名或 Ed25519 更新签名。若 GitHub 仓库或发布流程被攻破，一键升级会安装该发布中的 DMG。请保护好 GitHub 账号与发布权限。
- 只支持当前 macOS Intel 版本；不适用于 Linux/Windows 或 arm64。
- 版本要求：`engines.dsh` 为 `>=0.3.0-rc.3 <0.5.0-0`。DSH 跨到不兼容的新版本时，需要重新验证插件接口与打包。
- 当前版本取自 DSH 运行时的 `@deepseek-ai/dsh` 包版本（优先 `DSH_INSTALL_DIR`，缺失时从 Host 启动参数推导）；在这个桌面构建中它与桌面 app 版本一致，后续打包流程需要继续保持两者一致。

## 网络与隐私

- 仅 Host 端访问公开的 GitHub Releases：Atom feed、直接 Release 资源链接（GitHub 重定向到 release-assets.githubusercontent.com），以及失败时的 GitHub REST API 回退；不会发送本机数据，也不需要 GitHub token。
- 没有常驻更新进程；检查由 Host 插件按需发起，结果在内存中缓存 6 小时；手动“检查更新”会强制重新请求。网络错误缓存 1 分钟。
- 单个检查请求超时 15 秒，整次检查超时 45 秒；一次最多探测 5 个候选 Release。如果 `.sha256` 缺失但 DMG 本身可通过 HEAD 确认存在，检查仍会提示更新，但一键升级会拒绝启动并提示手动下载。
- 下载走 GitHub Release 资源链接，超时 30 分钟；文件保存到用户缓存目录（权限 0600），成功后保留以支持失败重试；下次开始新安装时会清理同目录下其他 `.dmg` 和残留 `.part` 文件。

## 目录结构

```text
index.js                 Host 插件：更新检查、版本比较、/api 路由与安装路由注册
installer.js             下载、SHA-256 校验、缓存复用、启动一次性助手与安装状态
client.js                Client 插件：设置页、更新提示、一键升级进度、中英字典
helper/install-mac.sh     一次性安装脚本：退出等待、挂载、替换、回滚、重启
helper/dsh-desktop-x-quit.m  原生退出请求源码（AppKit）
helper/dsh-desktop-x-quit    编译后的 x86_64 退出请求工具
cordis.patch.yml         插件 bundle 的 loader patch
locale/{zh,en}.json      插件管理器的标题和描述
icon.svg                 插件图标
test/update.test.mjs     更新检查、路由与安装路由单元测试
test/installer.test.mjs  下载/校验/缓存/助手启动单元测试
```

## 开发检查

```sh
node --check index.js
node --check installer.js
node --check client.js
bash -n helper/install-mac.sh
node --test test/*.test.mjs
```

原生退出工具可重新编译：

```sh
xcrun clang -fobjc-arc -framework AppKit -O2 \
  -o helper/dsh-desktop-x-quit helper/dsh-desktop-x-quit.m
codesign --force --sign - helper/dsh-desktop-x-quit
```

## 卸载/停用

在 **插件** 页面停用或移除 `dsh-desktop-x-update` 即可。插件使用 Cordis 的资源清理机制：路由、字典、设置页、图标和 overlay 都会随插件卸载释放；没有系统 launchd 或后台更新服务。当前**没有取消按钮**：下载期间退出 DSH 或停用插件会结束 Host 下载（不会启动安装助手）；下载中断留下的 `.part` 文件可手动删除，或等下次开始安装时清理。已记住的“稍后”状态只存在浏览器的 localStorage 中，可以通过清除该键恢复提示。安装助手仅在用户点击一键升级后运行；一旦启动，即使停用插件，正在进行的那次安装仍会完成或回滚。

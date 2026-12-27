# DeepSeek Harness 桌面端（dsh-desktop-x）

**本仓库不是 DeepSeek Harness 本体，也不改动上游代码**；它是一个**独立自动构建 + 发布仓库**（**不需要任何 `deepseek-harness` fork**），每 4 小时自动检查上游 [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)（MIT）的新版 `dsh-v*` tag 并同步构建 **Linux (x64)** 与 **macOS Intel (x64)** 桌面端安装包：

- **Linux (`x64`)**：基于可干净 `git apply` 的补丁 `patches/dsh-linux-desktop-support.patch` 在 `ubuntu-latest` 构建 **AppImage + deb + rpm**，并发布到 Releases、带 GPG 签名的 GitHub Pages **APT 软件源**及未签名的 DNF 软件源。
- **macOS Intel (`x64`)**：直接在 `macos-15-intel` 上**零补丁**构建上游 `package:desktop:mac:x64:unsigned`，产出 **DMG + SHA-256** 到同一 `dsh-v*` Release，并自动同步 **Homebrew Cask**（`Casks/deepseek-harness.rb`）。

**不做分支**；**不改上游**；**安装包下载者不跑源码编译**；**应用数据统一保存在每用户 `~/.dsh`**。

---

## Linux (x64) 安装

```sh
# 一键脚本（自动判 apt/dnf，系统级，需管理员；脚本见 install.sh，先看一眼更稳）
curl -fsSL https://raw.githubusercontent.com/Mlte0907/dsh-desktop-x/master/install.sh | sudo bash

# APT 源（Ubuntu/Debian，系统级 + 后续 apt upgrade）
sudo mkdir -p /etc/apt/keyrings && curl -fsSL https://Mlte0907.github.io/dsh-desktop-x/dsh-repo.asc | sudo gpg --dearmor -o /etc/apt/keyrings/dsh-repo.gpg && echo "deb [signed-by=/etc/apt/keyrings/dsh-repo.gpg arch=amd64] https://Mlte0907.github.io/dsh-desktop-x/apt stable main" | sudo tee /etc/apt/sources.list.d/dsh-repo.list >/dev/null && sudo apt update && sudo apt install deepseek-harness

# DNF 源（Fedora/openSUSE，系统级 + 后续 dnf upgrade）
sudo dnf install -y --repofrompath=dsh,https://Mlte0907.github.io/dsh-desktop-x/rpm deepseek-harness

# 直接装包（系统级，不加源）：从 Releases 下载后
sudo apt install ./deepseek-harness-<版本>-linux-amd64-unsigned.deb   # 或 sudo dnf install ./deepseek-harness-<版本>-linux-x86_64-unsigned.rpm

# AppImage（纯用户级，免安装，应用内点升级）：下载 *.AppImage → chmod +x → 运行
```

> [!NOTE]
> 若此前通过旧仓库名 `dsh-linux-desktop` 配置过 APT/DNF 软件源，由于 GitHub Pages 域名路径不会自动 301 重定向，请重新执行一次上方的新 `install.sh` 命令刷新软件源地址；已安装的 `~/.dsh` 数据不受影响。

**安装级别**：软件源 / 直接装包 = **系统级**（sudo，但不要求用 root 跑应用）；AppImage = **纯用户级**；**应用数据都在每用户 `~/.dsh`，不丢**。**菜单图标、应用图标随包自动装；是否出现在"桌面"不自动**（包不放 `~/Desktop` 快捷方式，看应用菜单）。**中文菜单**：应用设置/系统语言选 **中文（zh-CN）**，菜单显示「应用 / 编辑 / …」。

### Linux 升级与卸载

```sh
# 升级
sudo apt update && sudo apt upgrade     # apt 源 / .deb
sudo dnf upgrade                         # dnf 源 / .rpm
# AppImage / deb / rpm：也可在应用内点升级（deb 走 pkexec+dpkg，rpm 走 pkexec+dnf）

# 卸载
sudo apt purge deepseek-harness          # 或 sudo dnf remove deepseek-harness；AppImage 删文件
sudo rm -f /etc/apt/sources.list.d/dsh-repo.list /etc/apt/keyrings/dsh-repo.gpg /etc/yum.repos.d/deepseek-harness.repo
rm -rf ~/.dsh                            # 可选：清数据（否则保留）
```

---

## macOS Intel (x64) 安装

支持 **macOS 11+ (Intel x86_64)**，无 Apple Developer ID 签名（ad-hoc 本地签名）。

### 方式一：一键安装脚本（无需 Homebrew，推荐）

```sh
curl -fsSL https://raw.githubusercontent.com/Mlte0907/dsh-desktop-x/master/install-macos.sh | bash
```

脚本会自动拉取最新 Release 的 `*-mac-x64-unsigned.dmg`、校验 SHA-256、安装 `DeepSeek Harness.app` 到 `/Applications` 并清除 `com.apple.quarantine` 隔离标记。

### 方式二：Homebrew Cask

```sh
brew tap Mlte0907/dsh https://github.com/Mlte0907/dsh-desktop-x
brew install --cask --no-quarantine Mlte0907/dsh/deepseek-harness
```

### 方式三：手动下载 DMG

1. 从 [Releases](https://github.com/Mlte0907/dsh-desktop-x/releases) 下载 `deepseek-harness-<版本>-mac-x64-unsigned.dmg`。
2. 挂载后将 `DeepSeek Harness.app` 拖入 `/Applications`。
3. 首次打开若被 Gatekeeper 提示「无法验证开发者」或「已损坏」，在终端执行：
   ```sh
   xattr -dr com.apple.quarantine "/Applications/DeepSeek Harness.app"
   ```

> [!IMPORTANT]
> 由于未配置 Apple Developer ID 签名与公证，macOS unsigned 版本的**内置**自动更新不可用，也不包含需公证的 Computer Use 辅助程序；可手动升级，或安装下方的一键升级插件。

### 更新与一键升级插件（实验性）

本仓库新增一个不改 DSH 上游的本地插件 [`plugins/dsh-desktop-x-update`](plugins/dsh-desktop-x-update/README.md)。安装到 DSH profile 后：

- 在 **设置 → 桌面更新** 查看当前/最新版本、SHA-256 与发布说明；
- 有新版 macOS Intel DMG 时在 DSH 顶部显示更新提示；点击 **一键升级** 会下载并校验 DMG、正常退出 DSH、替换应用并重启；
- 不直接覆盖用户配置；如 DSH 有运行中任务或定时提醒，会先使用 DSH 自己的退出确认（请选择“退出”继续）。也保留 **手动下载 DMG** 和 Release 页面链接。

适用于 macOS Intel (x64) 社区构建和 DSH `>=0.3.0-rc.3 <0.5.0-0`。需要当前用户对 `/Applications/DeepSeek Harness.app` 有写权限，不弹管理员授权；不适用于官方 Apple Silicon（M 系列）版本。更新包仍是 unsigned/ad-hoc，首次安装仍需按现有方式绕过 Gatekeeper，TCC 权限可能在更新后要求重新授权。详细流程、回滚与限制见插件 README。

### macOS 升级与卸载

```sh
# 升级（Homebrew）
brew upgrade --cask deepseek-harness

# 升级（无 Homebrew）
curl -fsSL https://raw.githubusercontent.com/Mlte0907/dsh-desktop-x/master/install-macos.sh | bash

# 卸载
brew uninstall --cask deepseek-harness   # 或直接移除 "/Applications/DeepSeek Harness.app"
rm -rf ~/.dsh                            # 可选：清数据（否则保留）
```

---

## 文件

- `.github/workflows/linux-desktop.yml` — Linux x64 自动构建 + Releases + APT/DNF 软件源流水线
- `.github/workflows/macos-intel-desktop.yml` — macOS Intel (x64) 零补丁自动构建 + 架构校验 + Cask 更新流水线
- `patches/dsh-linux-desktop-support.patch` — Linux 支持补丁（`git apply` 可干净应用到上游 `dsh-v*` tag）
- `Casks/deepseek-harness.rb` — Homebrew Cask 定义（由 CI 自动更新版本与 SHA-256）
- `install.sh` — Linux 一键安装脚本
- `install-macos.sh` — macOS Intel 一键安装脚本
- `plugins/dsh-desktop-x-update/` — 实验性 DSH 更新与一键升级插件（Host 检测 + 一次性安装助手 + Client 设置页/提示，不改上游）
- `README.md` — 本介绍

## 许可证

上游 MIT（Copyright (c) 2026 DeepSeek）；本附加层同样 MIT。

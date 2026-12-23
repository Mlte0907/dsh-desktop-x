# macOS 签名/公证与自动更新

本文说明 `.github/workflows/macos-intel-signed-desktop.yml` 的配置、验证和切换步骤。当前仓库默认的自动发布仍是 unsigned DMG；本工作流先通过 `workflow_dispatch` 手动验证，验收通过后再切换 schedule 和 Cask。

## 为什么 unsigned 版没有自动更新

上游的 Desktop 更新器只有在应用内存在 `Contents/Resources/app-update.yml` 时才启用。unsigned 打包会刻意忽略发布配置，不写 `app-update.yml`，也不产出更新 ZIP/清单；同时 Squirrel.Mac 不接受 ad-hoc 签名的更新。因此现有的 unsigned DMG 只能由用户手动升级，不是开关或缓存问题。

上游的自动检查默认是静默的：发现新版本后在账户行/侧栏显示“更新可用”，手动“检查更新…”会显示检查结果；下载和安装都需要用户确认。这个工作流恢复的是这套机制，不会在后台自动弹窗或自动下载。

## 这个工作流做什么

1. 在 `macos-15-intel` runner 上检出指定的上游 tag，执行上游的签名/公证打包（`package:desktop:mac:x64`）。
2. 先用同一套签名凭据构建、公证并暂存 Computer Use helper，再构建应用（与上游签名流程一致）。
3. 校验签名、Team ID、公证票据、Gatekeeper 评估、app-update.yml、稳定通道清单和 x64 架构。
4. 产出：
   - `deepseek-harness-<version>-mac-x64.dmg` 与 `.sha256`（GitHub Release / 手动安装）
   - `stable-mac.yml`、更新 ZIP 及其 blockmap（VPS 更新源）
5. 可以按输入把更新源部署到 VPS；发布到 GitHub Release 需要显式打开 `publish_release`。

签名版会包含已公证的 Computer Use helper；之前为 unsigned 版临时配置过 `cua-macos.helperPath` 的机器，在安装签名版后应移除这个覆盖，让应用使用自带的 helper。

## 一、准备 Apple Developer 凭据

需要 Apple Developer Program 会员资格和一个 **Developer ID Application** 证书。

1. 在 Apple Developer 后台创建 Developer ID Application 证书，导出为带密码的 `.p12`。
2. 记录 Team ID（10 位大写字母/数字）。
3. 推荐创建 App Store Connect API Key（`.p8`），记录 Key ID 和 Issuer ID；也可以改用 Apple ID + app-specific password + Team ID。
4. 签名身份名称取证书的通用名称并**去掉前缀**。例如：

   ```text
   security find-identity -v -p codesigning
   1) XXXX "Developer ID Application: Example Corp (TEAMID1234)"

   MACOS_SIGNING_IDENTITY="Example Corp (TEAMID1234)"
   ```

工作流把凭据写成临时 `.env.macos`（权限 0600，任务结束/失败后清理）。值和路径由 Node `util.parseEnv` 读取；值不能包含换行，且不能同时包含单引号、双引号和反斜杠。建议 `.p12` 导出密码使用字母数字和常见符号，不要包含引号或反斜杠。认证方式二选一：

- API Key：`APPLE_NOTARY_KEY_P8`、`APPLE_NOTARY_KEY_ID`、`APPLE_NOTARY_ISSUER`
- Apple ID：`APPLE_ID`、`APPLE_APP_SPECIFIC_PASSWORD`、`APPLE_TEAM_ID`（未设时回退到 `MACOS_TEAM_ID`）

## 二、GitHub 变量和 Secrets

仓库变量（`Settings → Secrets and variables → Actions → Variables`）：

| 变量 | 示例 | 说明 |
|---|---|---|
| `MACOS_UPDATE_ORIGIN` | `https://updates.jinlange.top` | 更新源 HTTPS origin，不能带路径或结尾斜杠 |
| `MACOS_UPDATE_RELEASE_ID` | 32 位小写十六进制 | 稳定频道固定 ID。写进客户端的更新 URL，后续不能随意更换 |
| `VPS_FEED_ROOT` | `/var/www/dsh-desktop-x/updates` | VPS 上更新源根目录，和 nginx 的 `root` 一致 |
| `VPS_SSH_PORT` | `22` | 可选，默认 22 |
| `MACOS_APP_ID` | `com.deepseek.harness` | 可选。默认沿用当前 unsigned 应用 ID；改变会触发应用身份/权限迁移 |

Secrets（`Actions → Secrets`）：

| Secret | 说明 |
|---|---|
| `MACOS_DEVELOPER_ID_P12` | Developer ID Application `.p12` 的 base64 |
| `MACOS_DEVELOPER_ID_P12_PASSWORD` | 导出 `.p12` 时设置的密码（非空） |
| `MACOS_SIGNING_IDENTITY` | 证书通用名称，去掉 `Developer ID Application: ` 前缀 |
| `MACOS_TEAM_ID` | 10 位 Team ID |
| `APPLE_NOTARY_KEY_P8` | `.p8` 内容（可 base64，也可直接贴 PEM 文本） |
| `APPLE_NOTARY_KEY_ID` | API Key ID |
| `APPLE_NOTARY_ISSUER` | API Issuer ID |
| `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID` | 使用 Apple ID 公证时的备选组 |
| `VPS_SSH_HOST` | VPS 主机名或 IP |
| `VPS_SSH_USER` | 仅有更新目录写权限的部署用户 |
| `VPS_SSH_PRIVATE_KEY` | 该用户的 SSH 私钥（建议单独生成一对 ed25519） |
| `VPS_KNOWN_HOSTS` | VPS 主机公钥（`ssh-keyscan` 结果；需先核对指纹） |

示例命令（在仓库根目录执行；把示例值换掉）：

```sh
# 生成一个固定/测试 feed ID；稳定 ID 只生成一次并长期保留
node -e "console.log(require('node:crypto').randomBytes(16).toString('hex'))"

gh variable set MACOS_UPDATE_ORIGIN --body "https://updates.jinlange.top" -R Mlte0907/dsh-desktop-x
gh variable set MACOS_UPDATE_RELEASE_ID --body "<stable-32hex>" -R Mlte0907/dsh-desktop-x
gh variable set VPS_FEED_ROOT --body "/var/www/dsh-desktop-x/updates" -R Mlte0907/dsh-desktop-x

# .p12 以 base64 交给 secret
base64 -i developer-id.p12 | gh secret set MACOS_DEVELOPER_ID_P12 -R Mlte0907/dsh-desktop-x
gh secret set MACOS_DEVELOPER_ID_P12_PASSWORD -R Mlte0907/dsh-desktop-x
gh secret set MACOS_SIGNING_IDENTITY --body "Example Corp (TEAMID1234)" -R Mlte0907/dsh-desktop-x
gh secret set MACOS_TEAM_ID --body "TEAMID1234" -R Mlte0907/dsh-desktop-x
base64 -i AuthKey_XXXX.p8 | gh secret set APPLE_NOTARY_KEY_P8 -R Mlte0907/dsh-desktop-x
gh secret set APPLE_NOTARY_KEY_ID --body "XXXX" -R Mlte0907/dsh-desktop-x
gh secret set APPLE_NOTARY_ISSUER --body "00000000-0000-0000-0000-000000000000" -R Mlte0907/dsh-desktop-x

# 专用部署密钥（公钥放到 VPS 的 ~/.ssh/authorized_keys）
ssh-keygen -t ed25519 -f dsh-deploy -N '' -C dsh-desktop-x-feed
gh secret set VPS_SSH_PRIVATE_KEY -R Mlte0907/dsh-desktop-x < dsh-deploy
ssh-keyscan -p 22 -t ed25519 updates.jinlange.top > known_hosts   # 核对指纹后再设置
gh secret set VPS_KNOWN_HOSTS -R Mlte0907/dsh-desktop-x < known_hosts
```

不要把 `.p12`、`.p8`、私钥或密码提交到仓库，也不要贴到对话里。GitHub Actions 会自动遮盖 secret 值；构建日志还会经过上游脱敏。

## 三、VPS 更新源

1. DNS 为更新 host 添加 A/AAAA 记录指向 VPS；申请并安装 TLS 证书。
2. 创建部署用户和目录，例如 `/var/www/dsh-desktop-x/updates`，让部署用户可写、nginx 可读。
3. 以 [`deploy/nginx/updates.conf.example`](../deploy/nginx/updates.conf.example) 为基础配置 nginx：
   - `server_name` 和证书路径改成实际值；
   - `root` 等于 `VPS_FEED_ROOT`；
   - `/api/v0/check_client_update` 必须返回 HTTP 200 的 `{"code":0,"data":{"biz_code":0,"biz_data":null}}`，不能重定向、不能走 SPA fallback、不要加缓存；
   - `stable-mac.yml` 不缓存；ZIP/DMG/blockmap 可以长缓存；
   - 工作流会先把二进制传到 `.../feeds/mac-x64/`，再把清单写到 `stable-mac.yml.tmp`，最后 `mv` 成 `stable-mac.yml`。nginx 需要拒绝 `.tmp` 访问。
4. 放行 VPS 防火墙的 443（以及 SSH 端口）。

工作流发布到：

```text
<MACOS_UPDATE_ORIGIN>/dsh-desk/<MACOS_UPDATE_RELEASE_ID>/feeds/mac-x64/stable-mac.yml
<MACOS_UPDATE_ORIGIN>/dsh-desk/<MACOS_UPDATE_RELEASE_ID>/feeds/mac-x64/<更新 ZIP>
<MACOS_UPDATE_ORIGIN>/api/v0/check_client_update
```

这里的 `test` 部署方式只影响更新源路径和强更策略；签名安装包保持官方品牌。上游只有 `test` 允许自定义 HTTPS origin（production 固定为 `download.deepseek.com`），所以工作流使用 `DSH_DESKTOP_AUTO_UPDATE_ENV=test`，并把 `DOWNLOAD_TEST_RELEASE_ID` 固定成社区频道 ID。不要为每个版本换这个 ID，否则已安装客户端仍会访问旧路径。

部署前可检查：

```sh
curl -sS "<MACOS_UPDATE_ORIGIN>/api/v0/check_client_update?scenario=launch"
curl -sSI "<MACOS_UPDATE_ORIGIN>/dsh-desk/<feed-id>/feeds/mac-x64/stable-mac.yml"
```

## 四、手动运行与 staging 验收

合并前可以在分支上手动触发（该 workflow 文件必须已经在该分支；用 `gh workflow run ... --ref <branch>`）；下面命令里的 `--ref master` 在合并前换成自己的分支名，例如 `--ref macos-signed-auto-update`。发布到 Release 必须在 `master` 且 `publish_release=true`，并且构建版本等于 tag 版本。

1. **构建 staging 版本 A**（不发布 Release，只部署到 staging feed）：

   ```sh
   gh workflow run macos-intel-signed-desktop.yml --ref master \
     -f tag=dsh-v0.3.0-rc.4 \
     -f feed_release_id=<staging-32hex> \
     -f deploy_feed=true \
     -f publish_release=false
   ```

   从该次运行的 Actions artifact `macos-signed-release-<run_id>` 取签名 DMG，手动安装到 Intel Mac。首次从 unsigned 切到签名版必须手动安装一次。

2. **构建 staging 版本 B**（同一 staging feed ID，版本必须更大）：

   ```sh
   gh workflow run macos-intel-signed-desktop.yml --ref master \
     -f tag=dsh-v0.3.0-rc.4 \
     -f build_version=0.3.0-rc.4.test.1 \
     -f feed_release_id=<staging-32hex> \
     -f deploy_feed=true \
     -f publish_release=false
   ```

   等 B 部署完成，在 A 中触发“检查更新…”或等待自动检查。应看到更新可用；确认后下载、校验、重启并安装，重新打开后版本变为 B。自动检查有随机抖动，不会立即弹窗；手动检查更适合验收。

   如果构建成功但 feed 部署失败，重跑时加 `-f force=true`：Release 里已存在同名签名 DMG 时，默认的状态检查会跳过构建。

3. 检查更新源：

   ```sh
   curl -sS "<MACOS_UPDATE_ORIGIN>/dsh-desk/<staging-32hex>/feeds/mac-x64/stable-mac.yml"
   ```

   确认 `version` 是 B、`files[].url` 指向同目录 ZIP 且 sha512 存在；ZIP 和 YAML 必须同时可访问，清单绝不能先于 ZIP 更新。

验收通过后再进入稳定发布：

1. 用 `MACOS_UPDATE_RELEASE_ID` 指向固定的稳定 ID，在 `master` 上以 tag 版本构建，设置 `deploy_feed=true`、`publish_release=true`。
2. 同步更新 `README.md`、`Casks/deepseek-harness.rb` 和 `install-macos.sh`，让新用户和旧用户都能拿到首个签名版；在 Release notes 里写明旧 unsigned 用户需手动安装一次。
3. 给本工作流加上 `schedule`，并停用/改为手动旧的 unsigned workflow；否则两个流水线会各自更新 Cask/Release。

## 五、安全与回退

- 工作流把 `.p12`、`.p8`、SSH 私钥和 `.env.macos` 放在临时目录，并在结束时清理；构建日志不打印 secret。下载的 Actions artifact 只包含签名产物，不包含签名材料。
- 签名失败的构建不会部署 feed，也不会发布 Release；稳定 feed 的 YAML 最后上传并原子替换，旧版本 ZIP 保留。
- 回退时恢复上一版 `stable-mac.yml`，保留已有 ZIP；不要把较旧版本伪装成更高版本。回退签名/公证失败只需停用本工作流，旧的 unsigned 发布仍在。
- 所有签名版本必须保持同一个 Team ID 和同一个应用 ID；更换 Team ID 会破坏 Squirrel 的更新信任，更换应用 ID 会导致旧应用不被替换。

## 六、常见问题

- **“missing required secret” / “缺少 VPS_...”**：先把上面的变量和 Secrets 配齐。
- **`.env.macos` 编码失败**：某个 secret 含换行，或同时含单引号/双引号/反斜杠。换一个不含这些组合的 `.p12` 密码，或调整证书名称。
- **公证失败**：检查 `APPLE_NOTARY_KEY_ID`、`APPLE_NOTARY_ISSUER`、`.p8` 文件、Team ID 和 Apple 服务网络；预览失败不能当作通过。
- **Mac 自动检查没有显示更新**：确认已安装的是签名版、`app-update.yml` 指向正在使用的 feed ID、`stable-mac.yml` 的版本确实更高、应用没有被 Gatekeeper 拦截。用“检查更新…”立即触发，不要只等后台轮询。
- **状态页/策略接口报错或弹登录**：确认 `<origin>/api/v0/check_client_update` 直接返回 200 的 no-force JSON；不要重定向，也不要让测试鉴权弹窗。此静态接口就是用于满足 test 环境的策略查询。
- **更新源 404/403/502**：确认 nginx 的 `root`、证书、目录权限和 `VPS_FEED_ROOT` 一致；确认 ZIP 与 YAML 在同一目录或 YAML 的绝对 URL 指向更新源。
- **runner 磁盘/时间不够**：签名和两个架构的 CUA helper 公证较耗时、占空间。先依赖现有磁盘清理；仍不足时改用自维护的 Intel macOS runner，并给工作流更大的超时时间。

## 七、已知限制

- 上游的自动更新检查不是“发现即弹窗/自动下载”。如果产品要求后台自动弹窗或完全自动安装，需要改上游行为，另开变更。
- 本仓库使用上游 `test` 部署的固定 release ID 作为社区更新频道；如果上游改变 test 环境的 URL 或策略约定，需要同步调整工作流。
- 未签名的旧版本没有 updater，不能自己升级到第一个签名版；必须手动安装一次。

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

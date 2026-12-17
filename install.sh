#!/usr/bin/env bash
# DeepSeek Harness Linux 桌面端（dsh-desktop-x, 独立构建仓库）一键安装。
# 用法（一行，系统级，需要管理员）：
#   curl -fsSL https://raw.githubusercontent.com/Mlte0907/dsh-desktop-x/master/install.sh | sudo bash
# 本脚本只负责：加软件源 + 导入 GPG + 安装 deepseek-harness。升级后续用 apt/dnf。
set -euo pipefail

BASE="https://Mlte0907.github.io/dsh-desktop-x"
PKG="deepseek-harness"

if command -v apt-get >/dev/null 2>&1; then
  install -d /etc/apt/keyrings
  curl -fsSL "$BASE/dsh-repo.asc" | gpg --dearmor -o /etc/apt/keyrings/dsh-repo.gpg
  printf 'deb [signed-by=/etc/apt/keyrings/dsh-repo.gpg arch=amd64] %s/apt stable main\n' "$BASE" \
    > /etc/apt/sources.list.d/dsh-repo.list
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y "$PKG"
  echo "OK: $PKG installed (apt source: $BASE/apt). Upgrade later: sudo apt update && sudo apt upgrade"
elif command -v dnf >/dev/null 2>&1; then
  curl -fsSL "$BASE/rpm/deepseek-harness.repo" -o /etc/yum.repos.d/deepseek-harness.repo
  dnf install -y "$PKG"
  echo "OK: $PKG installed (dnf source: $BASE/rpm). Upgrade later: sudo dnf upgrade"
elif command -v yum >/dev/null 2>&1; then
  curl -fsSL "$BASE/rpm/deepseek-harness.repo" -o /etc/yum.repos.d/deepseek-harness.repo
  yum install -y "$PKG"
  echo "OK: $PKG installed. Upgrade later: sudo yum update"
else
  echo "Unsupported package manager. See https://github.com/Mlte0907/dsh-desktop-x" >&2
  exit 1
fi

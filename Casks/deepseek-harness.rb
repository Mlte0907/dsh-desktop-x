cask "deepseek-harness" do
  version "0.4.0-alpha.1"
  sha256 "b25c60eda2b3de9ae0a96b67626cde97211eaac73585685666a06c13c7fcfa8d"

  url "https://github.com/Mlte0907/dsh-desktop-x/releases/download/dsh-v#{version}/deepseek-harness-#{version}-mac-x64-unsigned.dmg",
      verified: "github.com/Mlte0907/dsh-desktop-x/"
  name "DeepSeek Harness"
  desc "Desktop shell for DeepSeek Harness (Intel macOS unsigned community build)"
  homepage "https://github.com/deepseek-ai/deepseek-harness"

  depends_on arch: :intel
  depends_on macos: ">= :big_sur"

  app "DeepSeek Harness.app"

  zap trash: [
    "~/Library/Application Support/@deepseek-ai/dsh-desktop",
    "~/Library/Application Support/DeepSeek Harness",
    "~/Library/Caches/com.deepseek.harness",
    "~/Library/Caches/com.deepseek.harness.ShipIt",
    "~/Library/Logs/DeepSeek Harness",
    "~/Library/Preferences/com.deepseek.harness.plist",
    "~/Library/Saved Application State/com.deepseek.harness.savedState",
  ]

  caveats <<~EOS
    This build is ad-hoc signed (unsigned release). If Gatekeeper blocks first launch, run:
      xattr -dr com.apple.quarantine "/Applications/DeepSeek Harness.app"
    Or install with --no-quarantine.
    In-app auto-update is disabled on unsigned macOS builds; upgrade via:
      brew upgrade --cask deepseek-harness
  EOS
end

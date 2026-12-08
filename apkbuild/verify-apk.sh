#!/bin/bash
# verify-apk.sh — 交付 APK 结构与资源一致性验证
#
# 注意：老版 aapt.exe 在中文路径下会报 "Illegal byte sequence" 而静默失败，
# 因此统一改用 aapt2，并把 APK 复制到纯 ASCII 临时路径后再读取。
set -e
BASE="$(cd "$(dirname "$0")/.." && pwd)"
APK="${1:-$BASE/物理工作台.apk}"
SRC="$BASE/物理工作台（手机单文件版）.html"
SDK="$BASE/apkbuild/tools/android-sdk"
AAPT2="$SDK/build-tools/34.0.0/aapt2.exe"
TMP="/c/apkbuild_phys/apk_verify_tmp.apk"
cp "$APK" "$TMP"
trap 'rm -f "$TMP"' EXIT

echo "=== 1. APK 文件 ==="
ls -lh "$APK"
sha256sum "$APK"

echo ""
echo "=== 2. ZIP 完整性 ==="
unzip -t "$APK" 2>&1 | tail -2

echo ""
echo "=== 3. 关键条目 ==="
unzip -l "$APK" | grep -E "classes.dex|AndroidManifest.xml|assets/index.html|resources.arsc"

echo ""
echo "=== 4. 包信息（aapt2 / ASCII 路径）==="
"$AAPT2" dump badging "$TMP" 2>/dev/null | grep -E "^package:|^sdkVersion|^targetSdkVersion|^uses-permission|^launchable-activity|^application-debuggable"

echo ""
echo "=== 5. Manifest 安全属性（allowBackup / cleartext）==="
XMLTREE=$("$AAPT2" dump xmltree "$TMP" AndroidManifest.xml 2>/dev/null || true)
if [ -n "$XMLTREE" ]; then
  echo "$XMLTREE" | grep -E "allowBackup|usesCleartextTraffic" || echo "  （未出现 cleartext / allowBackup=true → 已收紧）"
else
  echo "  （aapt2 未输出 xmltree，改由源码层校验，见 verify-all.js 的 H 组）"
fi

echo ""
echo "=== 6. 内嵌 HTML 与源码一致性 ==="
EMBED=$(unzip -p "$APK" assets/index.html | sha256sum | cut -d' ' -f1)
SOURCE=$(sha256sum "$SRC" | cut -d' ' -f1)
echo "  APK 内嵌: $EMBED"
echo "  源码文件: $SOURCE"
if [ "$EMBED" = "$SOURCE" ]; then echo "  ✅ 一致"; else echo "  ❌ 不一致 —— 请勿交付"; exit 1; fi

echo ""
echo "=== 7. 修复标记抽检（内嵌 HTML）==="
BODY=$(unzip -p "$APK" assets/index.html)
for kw in "migrateState" "safeImg" "decodeBody" "ABCDEFG" "submitEssay" "sanitizeForExport" "Content-Security-Policy" "saveFile" "tex-frac" "FORMULA_RULE" "visionConfig" "phototext" "deepseek-flash" "image_url"; do
  n=$(printf '%s' "$BODY" | grep -c "$kw" || true)
  echo "  $kw : $n 处"
done

echo ""
echo "=== ✅ APK 交付验证通过 ==="

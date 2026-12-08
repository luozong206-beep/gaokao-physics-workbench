#!/bin/bash
# build.sh — 物理工作台一键可重复构建（幂等）
#
# 流程：幂等重建 HTML → 同步到纯 ASCII 目录 → 回归验证 → Gradle 出包 → APK 交付验证
# 采用纯 ASCII 路径 C:/apkbuild_phys 是因为中文路径下 AGP/aapt2 会找不到 android.jar。
# 所有修复规则集中在 apkbuild/fixes/，唯一输入是 fixes/baseline.html。
set -e
BASE="$(cd "$(dirname "$0")/.." && pwd)"
ASCII="${PHYS_ASCII_DIR:-/c/apkbuild_phys}"

echo "===== [1/5] 幂等重建 HTML（从 baseline + 规则文件）====="
node "$BASE/apkbuild/fixes/apply-all.js"
node "$BASE/apkbuild/build-web.js"

echo ""
echo "===== [2/5] 同步源码到纯 ASCII 构建目录 ====="
cp "$BASE/物理工作台（手机单文件版）.html" "$BASE/apkbuild/app/src/main/assets/index.html"
cp "$BASE/物理工作台（手机单文件版）.html" "$ASCII/app/src/main/assets/index.html"
mkdir -p "$ASCII/app/src/main/java/com/qingcheng/physics"
cp "$BASE"/apkbuild/app/src/main/java/com/qingcheng/physics/*.java "$ASCII/app/src/main/java/com/qingcheng/physics/"
rm -rf "$ASCII/app/src/main/res"
cp -r "$BASE/apkbuild/app/src/main/res" "$ASCII/app/src/main/res"
cp "$BASE/apkbuild/app/src/main/AndroidManifest.xml" "$ASCII/app/src/main/AndroidManifest.xml"
cp "$BASE/apkbuild/app/build.gradle" "$ASCII/app/build.gradle"
sha256sum "$BASE/物理工作台（手机单文件版）.html" "$ASCII/app/src/main/assets/index.html"

echo ""
echo "===== [3/5] 全面回归验证 ====="
node "$BASE/apkbuild/verify-all.js"

echo ""
echo "===== [4/5] Gradle assembleDebug ====="
cd "$ASCII"
JAVA_HOME="C:/apkbuild_phys/tools/jdk-17.0.2" \
ANDROID_HOME="C:/apkbuild_phys/tools/android-sdk" \
ANDROID_SDK_ROOT="C:/apkbuild_phys/tools/android-sdk" \
PATH="C:/apkbuild_phys/tools/jdk-17.0.2/bin:$PATH" \
./tools/gradle-8.9/bin/gradle.bat --no-daemon clean assembleDebug   # clean 防止增量打包残留 300KB 对齐填充
cp "$ASCII/app/build/outputs/apk/debug/app-debug.apk" "$BASE/物理工作台.apk"
cp "$ASCII/app/build/outputs/apk/debug/app-debug.apk" "$ASCII/final.apk"

echo ""
echo "===== [5/5] APK 交付验证 ====="
bash "$BASE/apkbuild/verify-apk.sh"

echo ""
echo "===== ✅ BUILD_OK ====="
ls -lh "$BASE/物理工作台.apk"

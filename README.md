# 物理工作台 · 高考物理全离线复习系统

面向高中物理一轮至三轮冲刺的**零后端全离线复习工作台**，同步提供 **单文件 HTML**、**PWA 在线网页应用** 与 **Android APK** 三端产物，内置完整教材知识树、千题真题/名校模拟题库、全离线 KaTeX 竖式公式排版引擎与交互物理实验室。

🔗 **在线体验（PWA 免下载直接用）**：[https://luozong206-beep.github.io/gaokao-physics-workbench/pwa/](https://luozong206-beep.github.io/gaokao-physics-workbench/pwa/)  
📦 **直接下载完整安装包（Releases）**：[前往 Releases v7.0.2 下载完整通用版 APK](https://github.com/luozong206-beep/gaokao-physics-workbench/releases)

---

## 界面预览

| 学习总览 | 考点竖式分数与电路图解 | 高考真题原图与拍照判分 | 深色模式核心方程快训 |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/01-home.png" width="190" alt="学习总览"/> | <img src="docs/screenshots/02-kp-formula.png" width="190" alt="考点竖式公式排版"/> | <img src="docs/screenshots/03-real-question.png" width="190" alt="高考真题原图与纸面拍照判分"/> | <img src="docs/screenshots/04-lab-dark.png" width="190" alt="深色模式大题列方程快训"/> |

---

## 核心特性

### 1. 原生 Android 架构与 1,174 道全离线题库（v7.0.2）
- **原生 Kotlin + Jetpack Compose + Room 重构（`android-app/`）**：采用分层架构（`data/` / `domain/` / `ui/` / `feature_vision/`），集成离线 OpenCV + ONNX 文档矫正与 PP-OCRv4 识别模块，默认只构建**单个完整通用版安装包**（`app-debug-universal.apk`，全 ABI + 视觉模型直装）。
- **6 册全覆盖 + 130 张教材级矢量概念图**：涵盖必修一至必修三、选择性必修一至选择性必修三，共 **111 个核心考点**（**130 张 KP SVG 图解**，v7.0.2 参考 `PhysDraw` / `stem-illustration-skill` / `ComponentLibrary` / `patatrac` / `janosh/diagrams` 规范全面修正受力分析、左手定则、开普勒焦点、玻尔能级间距、偶极子等势面、棱镜色散、布朗运动、单缝衍射不确定关系等图解，并通过严格 XML 与物理回归单测校验）、关联公式（**47 条**）、核心实验（**16 个**）与速查手册（**6 类**）。
- **1,174 道题库全部考点全覆盖**：
  - **69 道高考真题**：原卷配图离线嵌入，支持直接在原图上画受力/轨迹草稿与模型动画演示；
  - **46 道原创矢量仿真题**：全内联自适应 SVG 图示，跟随浅色/深色主题自动切换配色；
  - **1,059 道各省名校模拟题**：覆盖全部 111 个核心考点，内置数值/单位/有效数字自动判分与 `PhysDiag` 参数联动示意图生成引擎。

### 2. 全离线印刷级公式排版（KaTeX v0.16.11）
- 内嵌 **20 个 KaTeX `.woff2` 数学字体**，断网环境下在老旧 WebView 与手机端均保持完整印刷排版。
- 全面升级竖式分式渲染（`\frac`），支持嵌套分式、根式、多行推导（`aligned` / `cases`）、物理中文下标与除法表达式自动规整，消除 `÷` 与 `/` 混排断行问题。

### 3. 交互物理实验室与高阶提分工具
- **物理图像与模型仿真**：运动/电磁/电路图像联动（`v-t` / `Φ-t` / `U-I`）、等效电路步进揉直、静/动临界条件显微镜、公式极限沙盘、多过程能量与动量实时柱状账本、磁偏转轨迹探索、电路接线与器材量程匹配。
- **专项思维训练**：核心方程踩分快训、物理中的数学卡点专训、异常实验现象反推故障、多过程因果多米诺推演、母题微扰对比、双参考系对照、机械波多解穷举与光路临界器、考场跳题决策模拟、费米数量级快估赛。
- **记忆调度与护眼闭环打印**：按艾宾浩斯间隔调度复习错题；支持导出**护眼米黄底双栏 A4 试卷**并附带离线 SVG 二维码与题目示意图。

### 4. AI 助教与纸面拍照识图判分（自愿配置）
- **密钥全存本地、不内置第三方凭据**：Android 端使用系统 Keystore 加密存储用户自填 API Key，兼容 DeepSeek / OpenAI / 通义 / 智谱等标准接口。
- **纸笔演算拍照批改**：计算题与实验题支持在纸面作答后拍照或从相册选图，由视觉模型按高考采分点分步批改并定位首个出错步骤，自动归集至同病灶靶向专练。
- **备份脱敏隔离**：支持带校验和的 JSON 导入/导出，导出备份自动剥离 API Key 与原始照片数据。

---

## 三端使用方式

| 形态 | 获取方式 | 适用场景 |
|---|---|---|
| **PWA 在线网页版** | 直接打开 [在线访问入口](https://luozong206-beep.github.io/gaokao-physics-workbench/pwa/) | 无需安装，手机/电脑浏览器点开即用，支持“添加到主屏幕”离线缓存 |
| **单文件 HTML 版** | 下载根目录 `物理工作台（手机单文件版）.html` 或从 [Releases](https://github.com/luozong206-beep/gaokao-physics-workbench/releases) 获取 | 约 4 MB，微信/QQ 发到手机用浏览器直接打开，零依赖永久离线运行 |
| **Android 安装包** | 下载根目录 `物理工作台.apk` 或从 [Releases](https://github.com/luozong206-beep/gaokao-physics-workbench/releases) 获取 | Android 5.0+（`minSdk 21` / `targetSdk 34`），支持相机直拍、桌面小组件、本地复习通知与语音讲解 |

---

## 目录结构

```text
.
├── README.md
├── docs/screenshots/                 # README 展示截图
├── 物理工作台（手机单文件版）.html   # 主单文件应用（含全量题库、SVG 与离线字体）
├── 物理工作台.apk                    # 已编译 Debug 安装包（可直接真机安装）
├── 真机装机检查清单.md               # Android 端安装与功能回归核对清单
├── pwa/                              # 可离线缓存安装的 PWA 静态站点产物
│   ├── index.html
│   ├── manifest.webmanifest
│   ├── sw.js
│   ├── icon-192.png
│   └── icon-512.png
└── apkbuild/                         # 工程源码、幂等构建规则与自动化测试
    ├── build.sh                      # 一键幂等重建 HTML / PWA / APK 并校验
    ├── build-web.js                  # PWA 站点生成脚本
    ├── verify-all.js                 # 512 项全量自动化回归测试套件
    ├── audit-svg.js                  # 176 组 SVG 渲染与安全审计脚本
    ├── verify-apk.sh                 # APK 签名与内嵌 HTML SHA-256 一致性校验
    ├── fonts/                        # KaTeX 离线字体资源
    ├── fixes/
    │   ├── baseline.html             # 基础 HTML 模板
    │   ├── apply-all.js              # 幂等规则构建器（校验脚本编译与 ES5 兼容性）
    │   ├── rules-*.txt               # 分模块增量演进规则（1,382 条原子替换）
    │   └── figs/                     # 高考真题原卷图片素材
    └── app/                          # Android Studio / Gradle 原生壳源码
```

---

## 本地构建与自动化验证

### 环境要求
- **Node.js**（推荐 v18+，仅使用标准内置模块，无外部 `npm` 依赖）
- **Microsoft Edge / Chromium**（仅运行 SVG 无头视觉审计时需要）
- **JDK 17 + Android SDK 34 + Gradle 8.9**（仅重新编译 Android APK 时需要）

### 1. 幂等重建单文件 HTML 与 PWA
```bash
# 从 baseline + rules-*.txt 重建 HTML（自动校验脚本语法编译与 ES5 WebView 兼容性）
node apkbuild/fixes/apply-all.js

# 重新生成 pwa/ 目录产物
node apkbuild/build-web.js
```

### 2. 运行全量回归测试与 SVG 审计
```bash
# 运行全部 512 项功能、数据、公式排版、AI 状态与安全校验
node apkbuild/verify-all.js

# 运行全库 SVG 图元合规审计
node apkbuild/audit-svg.js
```

### 3. 重建原生 Android 完整安装包（默认仅生成 1 个通用 APK）
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-native-android.ps1
```
脚本会自动执行 `verify-core.js`、`sync-to-android.js`、镜像至纯 ASCII 目录 `C:\apkbuild_phys\native_app`、运行全部 `:app:testDebugUnitTest` 单元测试，并仅输出 `dist/app-debug-universal.apk`（含全 ABI 与 `feature_vision` 离线视觉模型，可直接真机安装）。

### 4. 旧版单文件壳构建（保留兼容）
> 若工作目录路径含中文字符，AGP / `aapt2` 可能出现路径解析异常，可参考 `apkbuild/build.sh` 同步至纯 ASCII 目录（如 `/c/apkbuild_phys`）后编译：

```bash
bash apkbuild/build.sh
```

---

## 开源说明
- 内嵌公式排版引擎采用 [KaTeX](https://katex.org/)（MIT License）。
- 本项目题库、解析与物理交互实验模型用于高中物理学习与教学研习交流。

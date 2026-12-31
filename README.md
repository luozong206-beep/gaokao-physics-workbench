# 物理工作台 · 高考物理全离线原生复习系统（v7.0.3）

**简体中文** | [English](README_EN.md)

[![Release](https://img.shields.io/github/v/release/luozong206-beep/gaokao-physics-workbench?label=Release&color=2563EB)](https://github.com/luozong206-beep/gaokao-physics-workbench/releases/latest)
[![Platform](https://img.shields.io/badge/Android-7.0%2B-3DDC84?logo=android&logoColor=white)](https://github.com/luozong206-beep/gaokao-physics-workbench/releases/tag/v7.0.3)
[![Tech](https://img.shields.io/badge/Kotlin-Jetpack%20Compose-7F52FF?logo=kotlin&logoColor=white)](#目录结构)
[![Offline](https://img.shields.io/badge/100%25-%E5%85%A8%E7%A6%BB%E7%BA%BF%E9%9B%B6%E5%B9%BF%E5%91%8A-0F766E)](#核心特性v703)
[![License](https://img.shields.io/github/license/luozong206-beep/gaokao-physics-workbench?color=475569)](LICENSE)

面向高中物理一轮至三轮冲刺的**零后端全离线复习工作台**。自 **v7.0.0** 起全面重构为 **原生 Android 应用（Kotlin + Jetpack Compose + Room + OpenCV + ONNX Runtime）**，内置人教版 6 册完整知识树、**130 张教材级 SVG 物理概念图**、**1,174 道高考真题/仿真/名校模拟题库（69 张矢量题图 + 36 张精修原卷图，可练题 0 缺图）**、**KaTeX v0.16.11 全离线竖式公式排版引擎**、**端侧离线拍题识图流水线** 与 **27 项交互物理实验室**。

📦 **直接下载完整安装包（推荐，Android 7.0+）**：[前往 Releases v7.0.3 下载页面](https://github.com/luozong206-beep/gaokao-physics-workbench/releases/tag/v7.0.3) ｜ [直接下载 `app-debug-universal.apk`（125.34 MB）](https://github.com/luozong206-beep/gaokao-physics-workbench/releases/download/v7.0.3/app-debug-universal.apk)  
🖨️ **免费离线出卷工具（物理老师 / 家教推荐，免下载即开即用）**：[打开双栏 A4 出卷器（`paper-builder/`）](https://luozong206-beep.github.io/gaokao-physics-workbench/paper-builder/) — 一键组卷、无损双栏 A4 PDF 导出、独立教师答案页、自动排除隔离题、生成与 Android App 100% 互通的 `PHYSQ1` 二维码口令  
🔗 **浏览器轻量体验（PWA 旧版网页体验入口）**：[https://luozong206-beep.github.io/gaokao-physics-workbench/pwa/](https://luozong206-beep.github.io/gaokao-physics-workbench/pwa/)

> **下载说明**：自 v7.0.2 起默认**仅打包生成 1 个完整通用版安装包** `app-debug-universal.apk`（含全 ABI 原生库 + `feature_vision` 离线 OpenCV/ONNX 视觉模型 + Debug 签名，手机下载后可直接安装）。因超过 GitHub 代码目录单文件 100 MB 限制，安装包托管在 **Releases → Assets** 中，**不在右侧 Packages 栏**。

---

## v7.0.2 原生界面预览

以下 6 张截图均为 **v7.0.2（Build 52）原生 Android 安装包**实机运行截取：

| 学习总览（浅纸水墨） | 6 册立体教材书架与知识图谱 | v7.0.2 教材级物理 SVG 概念图 |
| :---: | :---: | :---: |
| <img src="docs/screenshots/01-home.png" width="230" alt="学习总览"/> | <img src="docs/screenshots/02-knowledge-books.png" width="230" alt="6 册立体教材书架"/> | <img src="docs/screenshots/03-kp-svg-detail.png" width="230" alt="斜面受力分析 SVG 概念图"/> |

| 题库精练与模拟考场 | 高考真题原卷配图精练 | 全能交互物理实验室（深墨观象） |
| :---: | :---: | :---: |
| <img src="docs/screenshots/04-practice-hub.png" width="230" alt="题库精练与模拟考场"/> | <img src="docs/screenshots/05-real-question.png" width="230" alt="2022 广东高考真题原图"/> | <img src="docs/screenshots/06-lab-dark.png" width="230" alt="深色模式交互物理实验室"/> |

---

## 核心特性（v7.0.3）

### 1. 原生 Android 架构与双主题极简设计
- **分层原生工程（`android-app/`）**：基于 **Kotlin + Jetpack Compose + Material 3 + Room + DataStore + WorkManager + CameraX** 构建，数据层 / 领域引擎 / UI 彻底解耦，无网页打包壳卡顿。
- **双主题视觉系统**：内置 **浅纸水墨（Light Paper & Ink）** 与 **深墨观象（Dark Observatory）** 主题、悬浮毛玻璃导航栏与 3D 立体教材书架；全应用采用矢量图标，遵循标题零 Emoji 极简规范。
- **丝滑公式混排**：简单公式与物理量下标由原生 `NativeMathFormatter` 120Hz 直出（零 WebView 开销）；复杂 2D 公式、嵌套分式与 SVG 图解按需路由至离线 **KaTeX v0.16.11**（内嵌 20 个 `.woff2` 数学字体）。

### 2. 6 册知识体系 & 130 张教材级 SVG 物理概念图
- 完整覆盖人教版 **必修一至必修三、选择性必修一至选择性必修三**，共 **111 个核心考点**、**47 条必背公式**、**16 个高考核心实验** 与 **6 类速查手册**。
- **v7.0.2 概念图全面重绘修正（109 / 130 张替换）**：参考 GitHub 开源物理绘图规范（`PhysDraw`、`stem-illustration-skill`、`ComponentLibrary`、`patatrac`、`janosh/diagrams`），修正全部已知物理与几何错误：
  - **力学与运动学**：斜面受力分析严格竖直 `G` / 垂直斜面 `N` / 沿斜面 `f` 与正交分解、`v-t` 梯形面积与正负面积、圆周切向速度、刹车 `v=0` 停住、三力平衡闭合三角形、轻绳/弹簧瞬时性、`f-F` 静动摩擦突变曲线。
  - **曲线、圆周、天体与功和能**：曲线运动合力指向凹侧、平抛速度合成切线、拱桥与竖直面圆周、开普勒椭圆真实焦点与等面积扇形、霍曼变轨切线转移、双星共质心同周期旋转、滑块木板相对位移生热、汽车恒加速启动与 `½v²-h` 实验图。
  - **电磁学**：偶极子等势面（围绕两电荷闭环 + 零等势中垂线）、金属空腔静电屏蔽 `E内=0`、左手定则（`B×, I→ ⇒ F↑`）、右手安培定则、闭合导轨右手定则与焦耳热、测电源电动势 `U-I` 截距斜率、小灯泡 `I-U` 非线性曲线、螺旋测微器读数示例及升/降压变压器与感抗容抗图。
  - **动量、振动波、光学与近代物理**：碰撞/反冲动画方向修正、焊死弹簧振子缩放动画、机械波完整波长 `λ` 与质点原地竖直振动、多普勒偏心圆波面、凸透镜精确薄透镜三条特殊光线、三棱镜白光色散、布朗运动折线、玻尔氢原子真实 `-13.6/n²` 能级间距、卢瑟福 α 粒子斥力散射、光电效应与卢瑟福核反应方程、`⁵⁶Fe` 比结合能曲线及海森堡单缝衍射不确定关系。
- **严格自动化护栏**：全部 130 张 SVG 通过 `DocumentBuilderFactory` 严格 XML 解析、209 个全局唯一且颜色匹配的 `<marker>` ID 校验（兼容 Android API 24 WebView，无 `context-stroke`），零裸 LaTeX 与原始下划线残留。

### 3. 1,174 道全离线题库与精准判分闭环
- **全题型覆盖**：**69 道高考真题**（19 道矢量重绘 + 36 张精修原卷图离线嵌入、支持原图画草稿与动画演示）、**46 道原创矢量仿真题**、**1,059 道各省名校模拟题**。
- **v7.0.3 题库配图与交互深度精修**：逐图复核并重绘 **13 张残缺/模糊/缺失元件真题扫描图**、重写 **43 张原有题库 SVG** 并补齐 `M0352`/`M0502` 缺失图像（可练题 **0 缺图预检告警**），修正 `S028` 左手定则电流方向、`S029` 切向速度与洛伦兹力、`S035` 全反射介质上下顺序、动态物理演示引擎及 4 处题干/解析数据缺陷；原生端新增深色模式原卷纸垫高对比度与矢量图 **1x–4x 双指缩放/双击复位**，A4 PDF 导出升级支持椭圆、变换组、双向箭头、圆弧与贝塞尔曲线。
- **519 小问高精度自动判分**：支持科学计数法（如 `5.4×10⁻²³`）、多单位换算、IEEE-754 边界容差与无量纲单位校验，杜绝错误单位与数量级误判。
- **科学复习闭环**：
  - 统一整卷计时计分（`paperScorePct` 与已答正确率分离）及超时/手动交卷幂等保存；
  - 到期错题自动锁提示并配对未做迁移变式题，防盲目背答案；
  - 父子练习栈，支持跳转到关联实验室/变式题后无缝保留原卷草稿与倒计时；
  - 错因标签随筛选条件动态联动；**15 道争议题**已完成题干修订并保持隔离标记待复核。

### 4. 端侧离线视觉拍题（`feature_vision`）
- 集成 **OpenCV + ONNX Runtime** 端侧模型：`quad_detect.onnx` 四角检测与透视矫正 → 红蓝笔迹自动擦除 → **PP-OCRv4**（`ocr_det.onnx` + `ocr_rec.onnx`）检测与文字识别 → 多栏试卷自动切题。
- **拍照错题归档闭环**：自动推荐关联考点、基于 bigram Jaccard 相似度去重合并、支持自定义复习间隔与艾宾浩斯调度（`1→3→7→15→30` 天）。

### 5. 27 项交互物理实验室 & A4 双栏试卷导出
- **真机硬件实验**：调用手机加速度计、陀螺仪与麦克风 16kHz FFT 实时频谱，实测超失重与声学多普勒效应。
- **虚拟仿真与刻意练习**：打点纸带逐差法、游标卡尺/螺旋测微器精读、伏安法实物连线、器材选型匹配、等效电路化简、大题只列核心方程快训、多过程能量账本、磁偏转轨迹等共 **27 个交互模块**。
- **护眼双栏 A4 PDF 导出**：自动预检缺失配图与残缺小问，修复全部 191 道小数小问截断问题，附离线二维码 `PHYSQ1` 支持试卷口令分享导入。

### 6. 本地隐私与 JSON v3 备份
- **零内置第三方密钥**：AI 助教 / 拍题精讲（兼容 DeepSeek / OpenAI / 通义 / 智谱等）由用户自愿填报 API Key，通过 **Android Keystore** 加密存于本机。
- **JSON v3 脱敏备份**：包含学习进度、错题调度与拍照错题复习状态，自动剥离密钥与原图，导入前提供差异预览并可选合并/覆盖。

---

## 获取与使用方式

| 形态 | 获取方式 | 环境要求 | 说明 |
| :--- | :--- | :--- | :--- |
| **Android 原生完整版（推荐）** | [Releases v7.0.3 下载 `app-debug-universal.apk`](https://github.com/luozong206-beep/gaokao-physics-workbench/releases/download/v7.0.3/app-debug-universal.apk) | Android 7.0+（`minSdk 24` / `targetSdk 34`） | **唯一完整安装包（125.34 MB）**，含全 ABI + 离线 OpenCV/ONNX 视觉模型，下载直装 |
| **PWA 网页在线预览版** | [在线打开 PWA](https://luozong206-beep.github.io/gaokao-physics-workbench/pwa/) | 现代手机/桌面浏览器 | 轻量浏览器体验版（旧版单文件核心，不含原生相机视觉模型与传感器实验室） |
| **历史单文件 HTML 版** | 仓库根目录 `物理工作台（手机单文件版）.html` | 任意现代浏览器 | 历史 v6.0.1 全离线单文件归档版 |

---

## 目录结构

```text
.
├── README.md
├── docs/screenshots/                 # v7.0.2 原生 Android 实机运行截图（6 张）
├── scripts/
│   └── build-native-android.ps1      # 一键校验 + 同步 + 单测 + 仅产出单个完整通用 APK
├── shared-core/                      # 跨端共享数据、公式引擎与物理图解核心
│   ├── db/                           # books.json(130 SVG)、questions.json(1174 题)、manifest.json 等
│   ├── assets/katex/                 # KaTeX v0.16.11 及 20 个离线 .woff2 数学字体
│   ├── physics-stage/                # formula-host.html、stage-theme.css、27 个实验 JS 模块
│   └── scripts/
│       ├── upgrade-kp-svgs.js        # v7.0.2 教材级 KP 物理 SVG 参数化生成与校验脚本
│       ├── upgrade-question-figs.js  # v7.0.3 题库 69 张矢量图重绘、纠偏与数据修复脚本
│       ├── verify-core.js            # 38 项核心数据、字体、JS 编译、KP 与题库 SVG 回归校验
│       └── sync-to-android.js        # 自动同步 shared-core -> android-app/app/src/main/assets
├── android-app/                      # 原生 Android Gradle 工程（Kotlin + Jetpack Compose）
│   ├── app/                          # 主应用（UI / Room / 判分与复习引擎 / PDF / Keystore）
│   └── feature_vision/               # 离线视觉模块（OpenCV + ONNX Runtime + PP-OCRv4 模型）
├── pwa/                              # 历史 PWA 静态站点产物
├── apkbuild/                         # 历史 v6.0.1 单文件构建规则归档
└── 真机装机检查清单.md                # 真机安装与功能回归核对清单
```

---

## 本地构建与自动化测试

### 环境要求
- **JDK 17 + Android SDK 34 + Gradle 8.9**
- **Node.js v18+**（仅使用标准内置模块，无外部 `npm` 依赖）

### 1. 一键构建单个完整安装包（默认仅输出 `dist/app-debug-universal.apk`）
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-native-android.ps1
```
脚本将自动执行：
1. `node shared-core/scripts/verify-core.js`（**38 / 38** 通过）；
2. `node shared-core/scripts/sync-to-android.js`（同步资源至 `android-app/app/src/main/assets`）；
3. 镜像工程至纯 ASCII 构建目录 `C:\apkbuild_phys\native_app`（规避中文路径 `aapt2` 问题）；
4. 执行 `:app:testDebugUnitTest`（**20 / 20** 通过，含 130 张 KP SVG 与 69 张题库 SVG 严格 XML、跨文件 ID 互斥、PDF 0 缺图预检与物理回归断言）；
5. 执行 `:app:packageDebugUniversalApk`，并自动清理其他多余拆包，确保 `dist/` **仅保留 1 个完整通用安装包**。

### 2. 单独重生成并校验 KP 物理概念图
```bash
node shared-core/scripts/upgrade-kp-svgs.js
node shared-core/scripts/verify-core.js
node shared-core/scripts/sync-to-android.js
```

---

## 版本演进

- **v7.0.3（Build 53）**：全量视觉复检并修复题库配图（13 张残缺/模糊真题扫描图矢量重绘、43 张原有题库 SVG 重写、补齐 `M0352`/`M0502` 缺失图实现可练题 0 缺图、修补 `R128.jpg` 与 14 张原卷图白边、修正 `S028` 左手定则等物理错误与 4 处数据缺陷）；升级 `phys-diag.js`/`phys-anim.js`/`formula-host.html` 动态演示引擎；优化原生深色模式原卷纸垫、矢量图 1x–4x 双指缩放手势拦截与 A4 PDF 矢量渲染引擎；自动化校验扩充至 `verify-core.js` **38 / 38** 与 JUnit **20 / 20**。
- **v7.0.2（Build 52）**：参照 GitHub 开源物理绘图规范全面重绘修正 **109 / 130** 张 KP SVG 概念图，新增严格 XML + 物理几何 JUnit 回归测试；改为默认仅产出单个完整通用 APK 并发布至 Releases；全面刷新 README 与 6 张原生实机界面预览。
- **v7.0.1（Build 51）**：修复嵌套 `\mathrm{}` LaTeX 泄漏、191 道小数小问截断、519 小问判分容差与无量纲校验、整卷统一计分、父子练习栈、到期错题锁提示迁移配对、拍照错题自动推荐/去重/艾宾浩斯调度、JSON v3 导入预览与 15 道隔离题修订。
- **v7.0.0**：全面重构为原生 Android（Kotlin + Jetpack Compose + Room + OpenCV + ONNX Runtime），上线浅纸水墨 / 深墨观象双主题与离线拍题视觉流水线。
- **v6.0.1**：历史单文件 HTML + PWA + WebView 壳版本。

---

## 开源致谢与规范参考
- 公式排版引擎：[KaTeX](https://katex.org/)（MIT License）
- 端侧文档矫正与 OCR：[OpenCV](https://opencv.org/)、[ONNX Runtime](https://onnxruntime.ai/)、[PaddleOCR (PP-OCRv4)](https://github.com/PaddlePaddle/PaddleOCR)
- 物理概念 SVG 绘图规范参考：[PhysDraw](https://github.com/syed-nazmus-sakib/PhysDraw)、[stem-illustration-skill](https://github.com/liangdabiao/stem-illustration-skill)、[ComponentLibrary](https://github.com/amv213/ComponentLibrary)、[patatrac](https://github.com/ZaninDavide/patatrac)、[janosh/diagrams](https://github.com/janosh/diagrams)
- 本项目题库、解析与交互实验模型仅用于高中物理学习与教学研习交流。

---

## 开源协议

本项目源代码基于 [MIT License](LICENSE) 开源，欢迎学习、交流与贡献改进；题库、真题配图与解析内容仅用于高中物理学习与教学研习交流，第三方依赖组件遵循其各自开源协议。

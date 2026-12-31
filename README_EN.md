# Physics Workbench — Offline-First Native Android Physics Study & Exam Suite (v7.0.3)

[简体中文](README.md) | **English**

[![Release](https://img.shields.io/github/v/release/luozong206-beep/gaokao-physics-workbench?label=Release&color=2563EB)](https://github.com/luozong206-beep/gaokao-physics-workbench/releases/latest)
[![Platform](https://img.shields.io/badge/Android-7.0%2B-3DDC84?logo=android&logoColor=white)](https://github.com/luozong206-beep/gaokao-physics-workbench/releases/tag/v7.0.3)
[![Tech](https://img.shields.io/badge/Kotlin-Jetpack%20Compose-7F52FF?logo=kotlin&logoColor=white)](#architecture)
[![Offline](https://img.shields.io/badge/100%25-Offline--First-0F766E)](#key-features)
[![License](https://img.shields.io/github/license/luozong206-beep/gaokao-physics-workbench?color=475569)](LICENSE)

An **offline-first, zero-backend, ad-free** high school physics workbench for China's Gaokao exam—rebuilt natively with **Kotlin + Jetpack Compose + Room + OpenCV + ONNX Runtime**. It ships with a 6-volume textbook curriculum tree, **130 textbook-grade SVG physics concept diagrams**, **1,174 questions** (including 69 vector-redrawn diagrams + 36 cleaned exam scans), **offline KaTeX v0.16.11 math typesetting**, an **on-device OCR photo-to-mistake pipeline**, **27 interactive physics labs**, and a **standalone offline dual-column A4 exam paper builder** for teachers and tutors.

- **Download Complete Universal APK (Android 7.0+)**: [Releases v7.0.3](https://github.com/luozong206-beep/gaokao-physics-workbench/releases/tag/v7.0.3) | [Direct Download `app-debug-universal.apk` (125.34 MB)](https://github.com/luozong206-beep/gaokao-physics-workbench/releases/download/v7.0.3/app-debug-universal.apk)
- **Standalone Offline A4 Exam Paper Builder (For Teachers & Tutors)**: [Launch `paper-builder/`](https://luozong206-beep.github.io/gaokao-physics-workbench/paper-builder/) — one-click dual-column A4 PDF export, separate teacher answer sheets, zero missing-figure preflight, and Android-compatible `PHYSQ1` QR share codes
- **Lightweight Browser Demo (Legacy PWA)**: [Launch `pwa/`](https://luozong206-beep.github.io/gaokao-physics-workbench/pwa/)

> **Packaging Note**: Only **one** complete universal APK (`app-debug-universal.apk`) is published per release (all ABIs + bundled `feature_vision` OpenCV/ONNX models + debug signature). Because it exceeds GitHub's 100 MB git object limit, it is hosted under **Releases -> Assets**.

---

## Screenshots (v7.0.3 Native Android)

| Home Overview (Light Paper) | 3D Textbook Bookshelf | Textbook-Grade Physics SVG |
| :---: | :---: | :---: |
| <img src="docs/screenshots/01-home.png" width="230" alt="Home Overview"/> | <img src="docs/screenshots/02-knowledge-books.png" width="230" alt="Textbook Bookshelf"/> | <img src="docs/screenshots/03-kp-svg-detail.png" width="230" alt="Incline Free-Body SVG"/> |

| Practice Hub & Mock Exam | Exam Question with Original Figure | Interactive Labs (Dark Mode) |
| :---: | :---: | :---: |
| <img src="docs/screenshots/04-practice-hub.png" width="230" alt="Practice Hub"/> | <img src="docs/screenshots/05-real-question.png" width="230" alt="Real Exam Question"/> | <img src="docs/screenshots/06-lab-dark.png" width="230" alt="Dark Observatory Labs"/> |

---

## Key Features

### 1. Native Android Architecture & Hybrid Math Rendering
- **Layered Native App (`android-app/`)**: Built with **Kotlin, Jetpack Compose, Material 3, Room, DataStore, WorkManager, and CameraX**. Supports **Light Paper & Ink** and **Dark Observatory** themes with zero emojis in headers.
- **120 Hz Hybrid Math Engine**: Linear equations and simple subscripts render natively via `NativeMathFormatter` (zero WebView overhead); complex 2D LaTeX and animated SVGs route to a pooled offline **KaTeX v0.16.11** engine (20 bundled `.woff2` fonts).

### 2. 6-Volume Curriculum & 130 Verified Physics SVG Diagrams
- Covers all 6 mandatory & elective high school physics volumes: **111 knowledge points**, **47 core formulas**, **16 key experiments**, and **6 quick-reference handbooks**.
- **Strict Automated Guards**: All 130 knowledge-point SVGs and 69 question-bank SVGs pass strict XML parsing (`DocumentBuilderFactory`), globally unique `<marker>` ID checks across `books.json` + `questions.json` (Android API 24 WebView safe), zero raw LaTeX/underscore leaks, and physics geometry assertions (vertical gravity, Left-Hand Rule directions, Bohr `-13.6/n²` spacing, dipole equipotentials, total internal reflection media order).

### 3. On-Device Vision Pipeline (`feature_vision`)
- Runs **OpenCV + ONNX Runtime** fully offline on the phone:
  - `quad_detect.onnx` corner detection & perspective dewarp
  - Red/blue pen ink removal (preserving black print)
  - **PP-OCRv4** (`ocr_det.onnx` + `ocr_rec.onnx`) text detection & recognition
  - Multi-column exam slicing -> automatic topic suggestion -> bigram Jaccard deduplication -> spaced-repetition scheduling (`1->3->7->15->30` days).

### 4. Standalone Offline Exam Paper Builder (`paper-builder/`)
- Zero-backend browser tool built directly on `shared-core/` data so teachers and tutors can open it once and use it **offline** via Service Worker:
  - 5 one-click paper presets (`14-question mock`, `Mechanics 8`, `EM 8`, `Lab 6`, `Random 10`)
  - Live filters by source, question type, volume, figure availability, and keyword (auto-excludes quarantined items)
  - Lossless vector **dual-column or single-column A4 PDF** printing with configurable workspace height and separate teacher answer/rubric pages
  - Byte-for-byte **Android-compatible `PHYSQ1` CRC-32 share codes & SVG QR codes** for instant import into the mobile app (and reverse import back into the web builder).

### 5. 27 Interactive Physics Labs & Privacy-First Design
- **Real Hardware Labs**: Accelerometer/gyroscope experiments and live 16 kHz microphone **FFT spectrum** for Doppler & sound-wave exploration.
- **Virtual Labs**: Ticker-tape analysis, vernier caliper / micrometer reading, circuit wiring, core-equation speed drills, magnetic deflection, and more.
- **Zero Embedded Keys**: Optional BYO AI tutor keys (DeepSeek / OpenAI-compatible) are encrypted locally with **Android Keystore (AES-256-GCM)**. Full JSON v3 export/import strips photos and API keys automatically.

---

## Architecture

```text
.
├── android-app/            # Native Android Gradle project (Kotlin + Jetpack Compose + Room)
│   ├── app/                # UI, Domain Engines, PDF Vector Exporter, Keystore Vault
│   └── feature_vision/     # Offline OpenCV + ONNX Runtime + PP-OCRv4 models
├── shared-core/            # Cross-platform curriculum DB, KaTeX assets, SVG & lab scripts
│   ├── db/                 # books.json (130 SVGs), questions.json (1,174 items), figs/
│   ├── assets/katex/       # Offline KaTeX v0.16.11 + 20 woff2 fonts
│   ├── physics-stage/      # Dynamic simulation JS, QR generator, math renderer
│   └── scripts/            # verify-core.js (38 checks), sync-to-android.js, SVG generators
├── paper-builder/          # Standalone offline dual-column A4 exam builder (GitHub Pages)
├── pwa/                    # Legacy single-file PWA build
└── scripts/
    └── build-native-android.ps1  # Verify -> Sync -> Test (20/20) -> Single Universal APK
```

---

## Local Build & Verification

Requires **JDK 17**, **Android SDK 34**, **Gradle 8.9**, and **Node.js 18+** (zero external `npm` dependencies):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-native-android.ps1
```

Automatically runs:
1. `node shared-core/scripts/verify-core.js` (**38 / 38** passing)
2. `node shared-core/scripts/sync-to-android.js`
3. `:app:testDebugUnitTest` (**20 / 20** passing, including strict XML & physics regression suites)
4. `:app:packageDebugUniversalApk` -> outputs a single complete `dist/app-debug-universal.apk`

---

## Acknowledgments

- [KaTeX](https://katex.org/) (MIT License)
- [OpenCV](https://opencv.org/), [ONNX Runtime](https://onnxruntime.ai/), [PaddleOCR (PP-OCRv4)](https://github.com/PaddlePaddle/PaddleOCR)
- Physics SVG conventions inspired by [PhysDraw](https://github.com/syed-nazmus-sakib/PhysDraw), [stem-illustration-skill](https://github.com/liangdabiao/stem-illustration-skill), [ComponentLibrary](https://github.com/amv213/ComponentLibrary), [patatrac](https://github.com/ZaninDavide/patatrac), and [janosh/diagrams](https://github.com/janosh/diagrams).

## License

Source code is licensed under the [MIT License](LICENSE). Exam questions, original scans, and explanations are included solely for high school physics study and educational reference.

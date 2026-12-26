param(
    [switch]$SkipSync,
    [switch]$Release,
    [switch]$Bundle,
    [switch]$BaseOnly,
    [switch]$Universal,
    [switch]$Clean
)

$ErrorActionPreference = "Stop"

$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$SrcApp = Join-Path $Root "android-app"
$PureAsciiBuild = "C:\apkbuild_phys\native_app"
$Tools = "C:\apkbuild_phys\tools"

$env:JAVA_HOME = Join-Path $Tools "jdk-17.0.2"
$env:ANDROID_HOME = Join-Path $Tools "android-sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:GRADLE_USER_HOME = "C:\apkbuild_phys\gradle_home"
$env:Path = "$($env:JAVA_HOME)\bin;$($env:ANDROID_HOME)\platform-tools;$($Tools)\gradle-8.9\bin;$env:Path"

$GradleBat = Join-Path $Tools "gradle-8.9\bin\gradle.bat"

if (-not $SkipSync) {
    $nodeExe = (Get-Command node -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue)
    if (-not $nodeExe) {
        $candidates = @(
            "C:\Program Files\nodejs\node.exe",
            "C:\Program Files (x86)\nodejs\node.exe",
            "C:\nodejs\node.exe",
            "C:\tools\nodejs\node.exe"
        )
        $nodeExe = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    }
    if ($nodeExe) {
        Write-Host "[1/4] Syncing shared-core -> android-app/app/src/main/assets..." -ForegroundColor Cyan
        & $nodeExe (Join-Path $Root "shared-core\scripts\verify-core.js")
        if ($LASTEXITCODE -ne 0) { throw "verify-core.js failed" }
        & $nodeExe (Join-Path $Root "shared-core\scripts\sync-to-android.js")
        if ($LASTEXITCODE -ne 0) { throw "sync-to-android.js failed" }
    } else {
        Write-Host "[1/4] Note: node.exe not in PATH; keeping already-synced assets in android-app/app/src/main/assets." -ForegroundColor Yellow
    }
}

Write-Host "[2/4] Mirroring android-app to pure-ASCII directory $PureAsciiBuild..." -ForegroundColor Cyan
if ($Clean -and (Test-Path $PureAsciiBuild)) {
    Remove-Item -Recurse -Force $PureAsciiBuild
}
New-Item -ItemType Directory -Force -Path $PureAsciiBuild | Out-Null

& robocopy $SrcApp $PureAsciiBuild /MIR /XD ".gradle" "build" "app\build" "feature_vision\build" ".idea" /NFL /NDL /NJH /NJS /NP
if ($LASTEXITCODE -ge 8) {
    throw "robocopy failed with exit code $LASTEXITCODE"
}

"sdk.dir=C:\\apkbuild_phys\\tools\\android-sdk" | Set-Content -Encoding ASCII (Join-Path $PureAsciiBuild "local.properties")

# Default: build ONLY the single complete installable universal APK (all ABIs + vision models + debug signature)
$isDefaultUniversal = (-not $Bundle -and -not $Release -and -not $BaseOnly)
$useUniversal = ($Universal -or $isDefaultUniversal)
$buildTask = if ($Bundle) { "bundleRelease" } elseif ($useUniversal -and $Release) { "packageReleaseUniversalApk" } elseif ($useUniversal) { "packageDebugUniversalApk" } elseif ($Release) { "assembleRelease" } else { "assembleDebug" }
Write-Host "[3/4] Running Gradle (:app:testDebugUnitTest :app:$buildTask)..." -ForegroundColor Cyan
Push-Location $PureAsciiBuild
try {
    & $GradleBat --no-daemon --console=plain --stacktrace ":app:testDebugUnitTest" ":app:$buildTask"
    if ($LASTEXITCODE -ne 0) {
        throw "Gradle build failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

Write-Host "[4/4] Collecting build artifacts..." -ForegroundColor Cyan
$DistDir = Join-Path $Root "dist"
New-Item -ItemType Directory -Force -Path $DistDir | Out-Null

if ($Bundle) {
    $Src = Get-ChildItem (Join-Path $PureAsciiBuild "app\build\outputs\bundle\release") -Filter "*.aab" | Select-Object -First 1
} elseif ($useUniversal -and $Release) {
    $Src = Get-ChildItem (Join-Path $PureAsciiBuild "app\build\outputs\apk_from_bundle\release") -Filter "*.apk" | Select-Object -First 1
} elseif ($useUniversal) {
    $Src = Get-ChildItem (Join-Path $PureAsciiBuild "app\build\outputs\apk_from_bundle\debug") -Filter "*.apk" | Select-Object -First 1
} elseif ($Release) {
    $Src = Get-ChildItem (Join-Path $PureAsciiBuild "app\build\outputs\apk\release") -Filter "*.apk" | Select-Object -First 1
} else {
    $Src = Get-ChildItem (Join-Path $PureAsciiBuild "app\build\outputs\apk\debug") -Filter "*.apk" | Select-Object -First 1
}

if (-not $Src) { throw "Build output not found" }
# Keep ONLY the single complete APK when running default universal build
if ($isDefaultUniversal) {
    Get-ChildItem $DistDir -File | Where-Object { $_.Name -ne $Src.Name } | Remove-Item -Force
}
$Dst = Join-Path $DistDir $Src.Name
Copy-Item -Force $Src.FullName $Dst
$sizeMb = [Math]::Round($Src.Length / 1MB, 2)
Write-Host "SUCCESS! Built single artifact at: $Dst ($sizeMb MB)" -ForegroundColor Green

# ============================================================
#  错题铺 · 新电脑初始化脚本
#  用法（在仓库根目录）：
#    powershell -ExecutionPolicy Bypass -File scripts\Setup-NewPC.ps1
#
#  它会做五件事：
#   1. 检查 Node / Git 是否就绪
#   2. 生成 seed.local.json（三个账号，密码自己填）
#   3. 检查 vlm_config.json（AI 的 Key）
#   4. 可选：从线上拉取最新数据
#   5. 可选：直接启动服务
# ============================================================
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host ""
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "   错题铺 · 新电脑初始化" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "目录: $root"
Write-Host ""

# ---------- 1. 环境检查 ----------
Write-Host "[1/5] 检查运行环境..." -ForegroundColor Yellow
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    Write-Host "  [X] 未找到 Node.js" -ForegroundColor Red
    Write-Host "      请先安装 LTS 版：https://nodejs.org" -ForegroundColor Red
    Read-Host "按回车退出"
    exit 1
}
$nv = (& node -v)
Write-Host "  [OK] Node $nv"
$git = Get-Command git -ErrorAction SilentlyContinue
if ($git) {
    Write-Host ("  [OK] " + (& git --version))
} else {
    Write-Host "  [!] 未找到 Git（只影响提交代码，不影响本地运行）" -ForegroundColor Yellow
}
Write-Host ""

# ---------- 2. seed.local.json ----------
Write-Host "[2/5] 账号配置 seed.local.json" -ForegroundColor Yellow
$seed = Join-Path $root 'seed.local.json'
if (Test-Path $seed) {
    Write-Host "  [OK] 已存在，跳过"
} else {
    Write-Host "  未找到。需要录入三个账号（用户名/密码/姓名必须与线上一致，否则看不到已同步的题目）"
    Write-Host ""
    $students = @()
    for ($i = 1; $i -le 2; $i++) {
        Write-Host "  --- 学生 $i ---" -ForegroundColor Gray
        $un = Read-Host "    用户名（如 yaoyao）"
        $pw = Read-Host "    密码"
        $nm = Read-Host "    姓名（如 阿遥）"
        $gr = Read-Host "    年级（如 初二）"
        $sch = Read-Host "    学校"
        $students += [ordered]@{
            id = "u$i"; username = $un; password = $pw; name = $nm
            role = 'student'; grade = $gr; school = $sch
        }
    }
    Write-Host "  --- 家长（管理员）---" -ForegroundColor Gray
    $an  = Read-Host "    用户名（如 sier）"
    $ap  = Read-Host "    密码"
    $anm = Read-Host "    姓名（如 思迩）"
    $admin = [ordered]@{
        id = 'u3'; username = $an; password = $ap; name = $anm
        role = 'admin'; grade = ''; school = '家长·教练'
    }
    $all = @($students[0], $students[1], $admin)
    $json = $all | ConvertTo-Json -Depth 5
    Set-Content -Path $seed -Value $json -Encoding UTF8
    Write-Host "  [OK] 已生成 seed.local.json（该文件被 .gitignore 排除，不会进仓库）" -ForegroundColor Green
}
Write-Host ""

# ---------- 3. vlm_config.json ----------
Write-Host "[3/5] AI 配置 vlm_config.json" -ForegroundColor Yellow
$vlm = Join-Path $root 'vlm_config.json'
if (Test-Path $vlm) {
    Write-Host "  [OK] 已存在，跳过"
} else {
    Copy-Item (Join-Path $root 'vlm_config.example.json') $vlm
    Write-Host "  已从模板复制，需要填入 apiKey 与 model（推理接入点 ID）" -ForegroundColor Yellow
    Write-Host "  文件位置：$vlm"
    $open = Read-Host "  现在打开记事本编辑吗？(y/n)"
    if ($open -eq 'y') { notepad $vlm }
}
Write-Host ""

# ---------- 4. 拉线上数据 ----------
Write-Host "[4/5] 从线上拉取最新数据" -ForegroundColor Yellow
Write-Host "  说明：线上是唯一事实源。拉取会把线上题库同步到本地，本地旧的 data.json 会自动备份。"
$pull = Read-Host "  现在拉取吗？(y/n)"
if ($pull -eq 'y') {
    & node (Join-Path $root 'pull-online-data.js')
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  [!] 拉取失败：多为 seed.local.json 里的 admin 用户名/密码不对，或分享码失效" -ForegroundColor Red
    }
} else {
    Write-Host "  已跳过。稍后可手动执行：node pull-online-data.js" -ForegroundColor Gray
}
Write-Host ""

# ---------- 5. 启动 ----------
Write-Host "[5/5] 启动服务" -ForegroundColor Yellow
$run = Read-Host "  现在启动吗？(y/n)"
if ($run -eq 'y') {
    Write-Host ""
    Write-Host "  启动后浏览器打开： http://localhost:8899" -ForegroundColor Cyan
    Write-Host "  停止服务：在这个窗口按 Ctrl+C" -ForegroundColor Gray
    Write-Host ""
    & node (Join-Path $root 'server.js')
} else {
    Write-Host "  手动启动： cd $root" -ForegroundColor Gray
    Write-Host "            node server.js" -ForegroundColor Gray
}

Write-Host ""
Write-Host "完成。更多说明见 docs\迁移到新电脑.md" -ForegroundColor Cyan

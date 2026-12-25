# Install CtrlPen for this Windows user. Safe to run again to update it.
# Needs a built app: run `npm run build` first. Offers to install uv (https://docs.astral.sh/uv/) if it is missing.
# The setup file passes the answers and reads what went wrong from ErrorFile.
param([string]$Name, [string]$Preset, [switch]$Yes, [string]$ErrorFile)
$ErrorActionPreference = 'Stop'
trap {
    if ($ErrorFile) { [IO.File]::WriteAllText($ErrorFile, "$_") }
    Write-Host "$_" -ForegroundColor Red
    exit 1
}
. (Join-Path $PSScriptRoot 'common.ps1')

$source = Split-Path (Split-Path $PSScriptRoot)
$dist = Join-Path $source 'dist'
if (-not (Test-Path (Join-Path $dist 'index.html'))) { throw "The app is not built: $dist is missing. Run 'npm run build' first." }
Install-Uv -Yes:$Yes

Stop-Helper
New-Item -ItemType Directory -Force -Path $PenPrinterHome | Out-Null
foreach ($part in 'app', 'windows') {
    $target = Join-Path $PenPrinterHome $part
    if (Test-Path $target) { Remove-Item -Recurse -Force $target }
}
Copy-Item -Recurse $dist (Join-Path $PenPrinterHome 'app')
Copy-Item -Recurse $PSScriptRoot (Join-Path $PenPrinterHome 'windows')

# Keep .venv when updating, so only what changed is downloaded.
New-Item -ItemType Directory -Force -Path $HelperDir | Out-Null
$src = Join-Path $HelperDir 'src'
if (Test-Path $src) { Remove-Item -Recurse -Force $src }
foreach ($item in 'src', 'pyproject.toml', 'uv.lock', 'README.md', 'LICENSE') {
    Copy-Item -Recurse -Force (Join-Path (Split-Path $PSScriptRoot) $item) $HelperDir
}
# uv reports progress on stderr, which PowerShell would take for a failure.
$ErrorActionPreference = 'Continue'
& uv sync --project $HelperDir --no-dev --frozen --no-editable --reinstall-package pen-printer --quiet
$failed = $LASTEXITCODE -ne 0
$ErrorActionPreference = 'Stop'
if ($failed) { throw 'uv could not install the print helper.' }

$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($StartupLink)
$link.TargetPath = Join-Path $HelperDir '.venv\Scripts\pythonw.exe'
$link.Arguments = '-m pen_printer'
$link.WorkingDirectory = $PenPrinterHome
$link.Description = 'Opens pages printed to a pen plotter'
$link.Save()

# In the Start menu: opens the app in Edge or Chrome, and starts the helper if it isn't running.
$menu = $shell.CreateShortcut($MenuLink)
$menu.TargetPath = $link.TargetPath
$menu.Arguments = '-m pen_printer --open'
$menu.WorkingDirectory = $PenPrinterHome
$menu.IconLocation = Join-Path $PenPrinterHome 'app\favicon.ico'
$menu.Description = 'Print to a pen plotter'
$menu.Save()

if (@(Read-Plotters).Count -eq 0) {
    if (-not $Name) { $Name = Read-Host 'Name for your plotter in the print dialog (for example AX4 Plotter)' }
    if (-not $Preset) { $Preset = Read-Host 'Machine preset (for example ax4, 4xidraw, eleksdraw, grbl-plotter, axidraw-v3)' }
    $id = ($Name.ToLowerInvariant() -replace '[^a-z0-9]+', '-').Trim('-')
    if (-not $id) { $id = 'plotter' } # a name without any plain letters
    $id = $id.Substring(0, [Math]::Min(40, $id.Length)).Trim('-')
    & (Join-Path $PenPrinterHome 'windows\add-plotter.ps1') -Id $id -Name $Name -Preset $Preset
}

Start-Process -FilePath $link.TargetPath -ArgumentList $link.Arguments -WorkingDirectory $PenPrinterHome
for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    try {
        Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:8737/' | Out-Null
        Write-Host 'CtrlPen is installed and waiting for prints. To open it yourself, look for CtrlPen in the Start menu.'
        exit 0
    }
    catch { }
}
throw "The print helper did not start. See $(Join-Path $PenPrinterHome 'helper.log')."

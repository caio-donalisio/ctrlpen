# Remove CtrlPen: its printers, the print helper, the startup entry and its files.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

foreach ($plotter in @(Read-Plotters)) {
    & (Join-Path $PSScriptRoot 'remove-plotter.ps1') -Id $plotter.id
}
Stop-Helper
foreach ($link in $StartupLink, $MenuLink) { if (Test-Path $link) { Remove-Item $link } }
Set-Location $env:TEMP
foreach ($part in 'app', 'helper', 'jobs', 'plotters.json', 'helper.log', 'helper.log.1', 'windows') {
    $target = Join-Path $PenPrinterHome $part
    if (Test-Path $target) { Remove-Item -Recurse -Force $target }
}
if ((Test-Path $PenPrinterHome) -and -not (Get-ChildItem -Force $PenPrinterHome)) { Remove-Item $PenPrinterHome }
Write-Host 'CtrlPen is removed. Drawings you saved in the browser are still there, and so is uv.'

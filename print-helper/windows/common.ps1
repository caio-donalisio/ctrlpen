# Shared by the plotter scripts: the plotter list and the call into the elevated script.
$PenPrinterHome = Join-Path $env:LOCALAPPDATA 'PenPrinter'
$PlottersFile = Join-Path $PenPrinterHome 'plotters.json'
$HelperDir = Join-Path $PenPrinterHome 'helper'
$StartupLink = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\Pen Printer.lnk'

# Only processes started from our own folder; the launcher's child Python is stopped with it.
function Stop-Helper {
    Get-CimInstance Win32_Process -Filter "Name='pythonw.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($HelperDir) -and $_.CommandLine.Contains('-m pen_printer') } |
        # Through cmd: a child that went with its parent is reported on stderr, which would stop us.
        ForEach-Object { & cmd.exe /c "taskkill /PID $($_.ProcessId) /T /F >nul 2>&1" }
    Start-Sleep -Milliseconds 500
}

function Read-Plotters {
    if (-not (Test-Path $PlottersFile)) { return @() }
    $parsed = Get-Content -Raw -Encoding UTF8 $PlottersFile | ConvertFrom-Json
    return @($parsed | ForEach-Object { $_ })
}

function Write-Plotters([object[]]$Plotters) {
    New-Item -ItemType Directory -Force -Path $PenPrinterHome | Out-Null
    $json = ConvertTo-Json -InputObject @($Plotters) -Depth 3
    # Replace in one step, so the helper never reads a half-written list.
    $tmp = "$PlottersFile.tmp"
    [IO.File]::WriteAllText($tmp, $json, (New-Object Text.UTF8Encoding $false))
    Move-Item -Force $tmp $PlottersFile
}

function Invoke-PrinterAdmin([string]$Action, [string]$Id, [string]$Name) {
    $script = Join-Path $PSScriptRoot 'printer-admin.ps1'
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Action $Action -Id $Id -Name `"$Name`" -UserSid $sid"
    try {
        $p = Start-Process powershell.exe -Verb RunAs -ArgumentList $arguments -Wait -PassThru
    }
    catch { throw 'Administrator approval was not given. Nothing was changed.' }
    if ($p.ExitCode -ne 0) { throw 'Windows could not change the printer. Nothing was saved.' }
}

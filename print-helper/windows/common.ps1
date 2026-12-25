# Shared by the plotter scripts: the plotter list and the call into the elevated script.
$PenPrinterHome = Join-Path $env:LOCALAPPDATA 'PenPrinter'
$PlottersFile = Join-Path $PenPrinterHome 'plotters.json'
$HelperDir = Join-Path $PenPrinterHome 'helper'
$StartupLink = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\Pen Printer.lnk'
$MenuLink = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\CtrlPen.lnk'

# The print helper runs on uv. Offer to install it, so nobody has to open PowerShell for that.
function Install-Uv([switch]$Yes) {
    # A window keeps the PATH it was opened with, so look at the current one too.
    $update = { $env:Path = (@($env:Path) + ('User', 'Machine' | ForEach-Object { [Environment]::GetEnvironmentVariable('Path', $_) })) -join ';' }
    . $update
    if (Get-Command uv -ErrorAction SilentlyContinue) { return }
    $byHand = 'Install it from https://docs.astral.sh/uv/ and run this again.'
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw "CtrlPen needs uv, a free tool that runs its print helper. $byHand" }
    $answer = if ($Yes) { 'y' } else { Read-Host 'CtrlPen needs uv, a free tool that runs its print helper. Install it now from Microsoft''s winget catalog? [Y/n]' }
    if ($answer -and $answer.Trim() -notmatch '^(y|yes|s|sim)$') { throw "uv was not installed. $byHand" }
    & winget install -e --id astral-sh.uv --source winget | Out-Host
    . $update
    if (-not (Get-Command uv -ErrorAction SilentlyContinue)) { throw "uv could not be installed. $byHand" }
}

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

# This folder can be changed by any program the user runs, and the approval prompt may stay open for a
# while. So the elevated side reads the script once, checks that it is the one we read before asking,
# and runs what it read.
function Get-AdminCommand([string]$Script, [string]$Action, [string]$Id, [string]$Name, [string]$UserSid) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $hash = [BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($Script)))
    # PowerShell also ends a string at curly quotes, so let it do the escaping.
    $path = [Management.Automation.Language.CodeGeneration]::EscapeSingleQuotedStringContent($Script)
    # Windows' own modules only: the user's module folder comes first otherwise, and anyone can write there.
    return "`$env:PSModulePath = [Environment]::GetFolderPath('System') + '\WindowsPowerShell\v1.0\Modules'; " +
        "`$b = [IO.File]::ReadAllBytes('$path'); " +
        "if ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash(`$b)) -ne '$hash') { exit 3 }; " +
        "& ([scriptblock]::Create([Text.Encoding]::UTF8.GetString(`$b).TrimStart([char]0xFEFF))) " +
        "-Action '$Action' -Id '$Id' -Name '$Name' -UserSid '$UserSid'"
}

function Invoke-PrinterAdmin([string]$Action, [string]$Id, [string]$Name) {
    # Also the only thing between a hand-edited plotter list and the elevated command line.
    if ($Action -notin 'add', 'remove' -or $Id -cnotmatch '^[a-z0-9-]{1,40}\z' -or $Name -notmatch '^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,59}\z') {
        throw 'The plotter has a name or id that is not allowed. Nothing was changed.'
    }
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $command = Get-AdminCommand (Join-Path $PSScriptRoot 'printer-admin.ps1') $Action $Id $Name $sid
    $shell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    try {
        $p = Start-Process $shell -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -Command `"$command`"" -Wait -PassThru
    }
    catch { throw 'Administrator approval was not given. Nothing was changed.' }
    if ($p.ExitCode -eq 3) { throw 'The administrator script changed while waiting for approval. Nothing was changed.' }
    if ($p.ExitCode -ne 0) { throw 'Windows could not change the printer. Nothing was saved.' }
}

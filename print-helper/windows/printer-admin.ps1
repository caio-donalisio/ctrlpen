# Elevated half of add-plotter.ps1 / remove-plotter.ps1. Touches only the printer, its port and
# its spool folder. A printer counts as ours only when it prints to this plotter's spool file.
param(
    [Parameter(Mandatory)][ValidateSet('add', 'remove')][string]$Action,
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]{1,40}$')][string]$Id,
    [Parameter(Mandatory)][ValidatePattern('^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,59}$')][string]$Name
)
$ErrorActionPreference = 'Stop'
$driver = 'Microsoft Print To PDF'
$spoolDir = Join-Path $env:ProgramData "PenPrinter\spool\$Id"
$port = Join-Path $spoolDir 'print.pdf'

try {
    $printer = Get-Printer -Name $Name -ErrorAction SilentlyContinue
    if ($printer -and $printer.PortName -ne $port) {
        throw "A printer named '$Name' already exists and does not belong to plotter '$Id'."
    }
    if ($Action -eq 'add') {
        New-Item -ItemType Directory -Force -Path $spoolDir | Out-Null
        # S-1-5-32-545 is the built-in Users group in every Windows language. (OI)(CI)M = Modify.
        & icacls.exe $spoolDir /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Could not set permissions on $spoolDir." }
        if (-not (Get-PrinterPort -Name $port -ErrorAction SilentlyContinue)) {
            Add-PrinterPort -Name $port
        }
        if (-not $printer) {
            Add-Printer -Name $Name -DriverName $driver -PortName $port
        }
    }
    else {
        if ($printer) { Remove-Printer -Name $Name }
        if (Get-PrinterPort -Name $port -ErrorAction SilentlyContinue) {
            Remove-PrinterPort -Name $port
        }
    }
    exit 0
}
catch {
    Write-Host "ERROR: $_" -ForegroundColor Red
    Read-Host 'Press Enter to close'
    exit 1
}

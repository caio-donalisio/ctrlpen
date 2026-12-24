# Elevated half of add-plotter.ps1 / remove-plotter.ps1. Touches only the printer, its port and
# its spool folder. A printer counts as ours only when it prints to this plotter's spool file.
param(
    [Parameter(Mandatory)][ValidateSet('add', 'remove')][string]$Action,
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]{1,40}$')][string]$Id,
    [Parameter(Mandatory)][ValidatePattern('^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,59}$')][string]$Name,
    [Parameter(Mandatory)][ValidatePattern('^S-1-[0-9-]{1,180}$')][string]$UserSid
)
$ErrorActionPreference = 'Stop'
$driver = 'Microsoft Print To PDF'
$root = Join-Path $env:ProgramData 'PenPrinter'
$spoolRoot = Join-Path $root 'spool'
$spoolDir = Join-Path $spoolRoot $Id
$port = Join-Path $spoolDir 'print.pdf'

# Any user can create folders in ProgramData, so a folder that is already there may be a trap: a
# junction would send our permission changes somewhere else. Trust only real folders that
# administrators own, and never change the permissions of a folder we did not just create.
function Test-TrustedFolder([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
    if (-not $item) { return $false }
    if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "$Path is not a normal folder. Nothing was changed."
    }
    $owner = (Get-Acl -LiteralPath $Path).GetOwner([Security.Principal.SecurityIdentifier]).Value
    if ($owner -notin 'S-1-5-18', 'S-1-5-32-544') {
        throw "$Path was not created by this installer. Nothing was changed."
    }
    return $true
}

function New-ProtectedFolder([string]$Path, [string]$UserGrant) {
    if (Test-TrustedFolder $Path) { return }
    New-Item -ItemType Directory -Path $Path | Out-Null
    & icacls.exe $Path /setowner '*S-1-5-32-544' /L | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not set the owner of $Path." }
    & icacls.exe $Path /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' $UserGrant /L | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not protect $Path." }
}

try {
    $printer = Get-Printer -Name $Name -ErrorAction SilentlyContinue
    if ($printer -and $printer.PortName -ne $port) {
        throw "A printer named '$Name' already exists and does not belong to plotter '$Id'."
    }
    if ($Action -eq 'add') {
        # Users may pass through the parents; only this user can read or write the print files.
        New-ProtectedFolder $root '*S-1-5-32-545:RX'
        New-ProtectedFolder $spoolRoot '*S-1-5-32-545:RX'
        New-ProtectedFolder $spoolDir "*${UserSid}:(OI)(CI)M"
        $rules = (Get-Acl -LiteralPath $spoolDir).GetAccessRules($true, $false, [Security.Principal.SecurityIdentifier])
        if ($UserSid -notin $rules.IdentityReference.Value) {
            throw "Plotter '$Id' was set up by another Windows user. Choose a different id."
        }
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

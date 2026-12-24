# Add a Windows printer for one plotter. Safe to run again.
# Example: .\add-plotter.ps1 -Id ax4 -Name 'AX4 Plotter' -Preset ax4
param(
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]{1,40}$')][string]$Id,
    [Parameter(Mandatory)][ValidatePattern('^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,59}$')][string]$Name,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9-]{1,80}$')][string]$Preset
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

$plotters = @(Read-Plotters)
$old = $plotters | Where-Object { $_.id -ceq $Id }
if ($old -and $old.name -ne $Name) {
    throw "Plotter '$Id' already exists as '$($old.name)'. Remove it first to rename it."
}
if ($plotters | Where-Object { $_.id -cne $Id -and $_.name -eq $Name }) {
    throw "Another plotter is already named '$Name'."
}

Invoke-PrinterAdmin -Action add -Id $Id -Name $Name
$entry = [pscustomobject]@{ id = $Id; name = $Name; preset = $Preset }
Write-Plotters (@($plotters | Where-Object { $_.id -cne $Id }) + $entry)
Write-Host "'$Name' is ready in the Windows print dialog."

# Remove one plotter's Windows printer and list entry. Spooled files stay on disk.
param([Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]{1,40}$')][string]$Id)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

$plotters = @(Read-Plotters)
$plotter = $plotters | Where-Object { $_.id -ceq $Id }
if (-not $plotter) { throw "There is no plotter with id '$Id'." }

Invoke-PrinterAdmin -Action remove -Id $Id -Name $plotter.name
Write-Plotters @($plotters | Where-Object { $_.id -cne $Id })
Write-Host "Removed '$($plotter.name)'. Its spool folder is still at $env:ProgramData\PenPrinter\spool\$Id"

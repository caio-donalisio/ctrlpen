# Try the setup file on a clean Windows with administrator rights, as GitHub's machines are:
# install, print a page, update, uninstall.
param([Parameter(Mandatory)][string]$Setup)
$ErrorActionPreference = 'Stop'
$home8737 = Join-Path $env:LOCALAPPDATA 'PenPrinter'
if (Test-Path $home8737) { throw 'CtrlPen is already on this computer. This test would remove it.' }
$log = Join-Path $env:TEMP 'ctrlpen-setup.log'
$menu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\CtrlPen.lnk'
$name = 'Test Plotter'

function Assert([bool]$Ok, [string]$What) {
    if ($Ok) { Write-Host "ok: $What"; return }
    if (Test-Path $log) { Get-Content $log -Tail 60 }
    Get-Content (Join-Path $home8737 'helper.log') -ErrorAction SilentlyContinue
    throw "FAILED: $What"
}
function Run([string]$Exe, [string]$Arguments) {
    $p = Start-Process $Exe $Arguments -PassThru
    if (-not $p.WaitForExit(420000)) { $p.Kill(); Assert $false "$Exe finished in time" }
    return $p.ExitCode
}
$quiet = "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=`"$log`""

Assert ((Run $Setup "$quiet /PLOTTERNAME=`"bad;name`"") -ne 0) 'a name that is not allowed is refused'
Assert (-not (Test-Path $home8737)) 'and nothing was installed'

Assert ((Run $Setup "$quiet /PLOTTERNAME=`"$name`" /PRESET=ax4") -eq 0) 'installs'
$plotters = Get-Content -Raw (Join-Path $home8737 'plotters.json')
Assert ($plotters -match 'test-plotter' -and $plotters -match '"ax4"') 'the plotter is listed with its preset'
Assert ([bool](Get-Printer -Name $name -ErrorAction SilentlyContinue)) 'Windows has the printer'
Assert (Test-Path $menu) 'CtrlPen is in the Start menu'
Assert ((Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:8737/').StatusCode -eq 200) 'the app answers'

'Hello plotter' | Out-Printer -Name $name
for ($i = 0; $i -lt 60 -and -not (Get-ChildItem (Join-Path $home8737 'jobs\*\page-1.kgz') -ErrorAction SilentlyContinue); $i++) { Start-Sleep 1 }
Assert ([bool](Get-ChildItem (Join-Path $home8737 'jobs\*\page-1.kgz') -ErrorAction SilentlyContinue)) 'a printed page is converted'

Assert ((Run $Setup $quiet) -eq 0) 'updates without asking again'
Assert ((Get-Content -Raw (Join-Path $home8737 'plotters.json')) -eq $plotters) 'the update keeps the plotter'

$entry = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object DisplayName -like 'CtrlPen*'
Assert ([bool]$entry) 'CtrlPen is among the installed apps'
# The uninstaller continues in a copy of itself, so wait for the result instead.
Run ($entry.UninstallString.Trim('"')) '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' | Out-Null
for ($i = 0; $i -lt 60 -and (Test-Path $home8737); $i++) { Start-Sleep 1 }
Assert (-not (Test-Path $home8737) -and -not (Test-Path $menu)) 'uninstalling removes the files'
Assert (-not (Get-Printer -Name $name -ErrorAction SilentlyContinue)) 'and the printer'

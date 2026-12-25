; The Windows setup file. It carries the release ZIP and runs the install script inside it.
; After tools/package.mjs, on Windows: iscc /DVersion=1.2.3 tools\setup.iss
#define Numeric Pos("-", Version) ? Copy(Version, 1, Pos("-", Version) - 1) : Version

[Setup]
AppId={{0D3235F2-0ECF-4E81-B3BA-C4B0CDDBCDE4}
AppName=CtrlPen
AppVersion={#Version}
AppVerName=CtrlPen {#Version}
AppPublisher=CtrlPen contributors
AppPublisherURL=https://github.com/caio-donalisio/ctrlpen
AppSupportURL=https://github.com/caio-donalisio/ctrlpen/issues
VersionInfoVersion={#Numeric}
MinVersion=10.0
; Installs for one user. Only adding the printer asks for administrator approval.
PrivilegesRequired=lowest
ArchitecturesInstallIn64BitMode=x64compatible
DefaultDirName={localappdata}\Programs\CtrlPen
DisableDirPage=yes
DisableProgramGroupPage=yes
OutputDir=..\release
OutputBaseFilename=CtrlPen-Setup-{#Version}
SetupIconFile=..\dist\favicon.ico
UninstallDisplayIcon={localappdata}\PenPrinter\app\favicon.ico
WizardStyle=modern

[Files]
Source: "..\release\ctrlpen-{#Version}.zip"; Flags: dontcopy nocompression
Source: "..\release\ctrlpen-{#Version}\*.txt"; DestDir: "{app}"
Source: "..\release\ctrlpen-{#Version}\LICENSE"; DestDir: "{app}"

[Run]
Filename: "{localappdata}\PenPrinter\helper\.venv\Scripts\pythonw.exe"; Parameters: "-m pen_printer --open"; \
  WorkingDir: "{localappdata}\PenPrinter"; Description: "Open CtrlPen"; Flags: postinstall nowait skipifsilent

[Code]
var
  PresetPage: TInputOptionWizardPage;
  NamePage: TInputQueryWizardPage;

function PresetId(I: Integer): String;
begin
  case I of
    0: Result := 'ax4';
    1: Result := '4xidraw';
    2: Result := 'eleksdraw';
    3: Result := 'grbl-plotter';
  else
    Result := 'axidraw-v3';
  end;
end;

procedure InitializeWizard;
var
  I: Integer;
  Preset: String;
begin
  PresetPage := CreateInputOptionPage(wpWelcome, 'Your plotter', 'Which plotter do you have?',
    'If it works with Candle, LaserGRBL or Universal Gcode Sender, it is a GRBL plotter. You can add more plotters later.', True, False);
  PresetPage.Add('AX4');
  PresetPage.Add('4xiDraw');
  PresetPage.Add('EleksDraw');
  PresetPage.Add('Another GRBL plotter');
  PresetPage.Add('AxiDraw V3 or compatible');
  Preset := ExpandConstant('{param:preset|grbl-plotter}');
  for I := 0 to 4 do
    if PresetId(I) = Preset then PresetPage.SelectedValueIndex := I;
  NamePage := CreateInputQueryPage(PresetPage.ID, 'Name', 'What should the printer be called?',
    'This is the name you choose in the print dialog of any app.');
  NamePage.Add('Name:', False);
  NamePage.Values[0] := ExpandConstant('{param:plottername|My Plotter}');
end;

{ An update keeps the plotters that are already there. }
function HasPlotter: Boolean;
var
  Text: AnsiString;
begin
  Result := LoadStringFromFile(ExpandConstant('{localappdata}\PenPrinter\plotters.json'), Text) and (Pos('"id"', String(Text)) > 0);
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := ((PageID = PresetPage.ID) or (PageID = NamePage.ID)) and HasPlotter;
end;

{ The name goes on a command line, so nothing but letters, digits and a few signs. }
function NameAllowed(Name: String): Boolean;
var
  I: Integer;
begin
  Result := (Length(Name) >= 1) and (Length(Name) <= 60) and (Pos(Copy(Name, 1, 1), ' ._-') = 0);
  for I := 1 to Length(Name) do
    if not (((Name[I] >= 'a') and (Name[I] <= 'z')) or ((Name[I] >= 'A') and (Name[I] <= 'Z')) or
      ((Name[I] >= '0') and (Name[I] <= '9')) or ((Ord(Name[I]) >= $C0) and (Ord(Name[I]) <= $24F)) or
      (Pos(Name[I], ' ._-') > 0)) then
      Result := False;
end;

function NextButtonClick(PageID: Integer): Boolean;
begin
  Result := True;
  if PageID = NamePage.ID then begin
    NamePage.Values[0] := Trim(NamePage.Values[0]);
    Result := NameAllowed(NamePage.Values[0]);
    if not Result then
      SuppressibleMsgBox('Use letters, numbers, spaces, dots and hyphens, up to 60 characters, starting with a letter or a number.', mbError, MB_OK, IDOK);
  end;
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo, MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
begin
  Result := '';
  if not HasPlotter then
    Result := 'Printer to add:' + NewLine + Space + NamePage.Values[0] + NewLine +
      Space + 'Windows will ask for administrator approval, only for this.' + NewLine + NewLine;
  Result := Result + 'Downloaded while installing:' + NewLine + Space + 'Python and the packages that read your pages' + NewLine +
    Space + 'uv, the free tool that gets them, if you don''t have it' + NewLine + NewLine +
    'A black window shows the progress. It can take a few minutes.';
end;

function PowerShell(Arguments: String; var Code: Integer): Boolean;
begin
  Result := Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), '-NoProfile -ExecutionPolicy Bypass ' + Arguments,
    ExpandConstant('{tmp}'), SW_SHOWNORMAL, ewWaitUntilTerminated, Code) and (Code = 0);
end;

{ Text returned from here is shown to the user, and nothing more is installed. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
  Folder, Arguments, ErrorFile: String;
  Reason: AnsiString;
begin
  Result := '';
  ExtractTemporaryFile('ctrlpen-{#Version}.zip');
  Folder := ExpandConstant('{tmp}\files');
  if not PowerShell('-Command "$ProgressPreference = ''SilentlyContinue''; Expand-Archive -LiteralPath ''' +
    ExpandConstant('{tmp}\ctrlpen-{#Version}.zip') + ''' -DestinationPath ''' + Folder + '''"', Code) then begin
    Result := 'The files could not be unpacked.';
    exit;
  end;
  ErrorFile := ExpandConstant('{tmp}\error.txt');
  Arguments := '-File "' + Folder + '\ctrlpen-{#Version}\print-helper\windows\install.ps1" -Yes -ErrorFile "' + ErrorFile + '"';
  if not HasPlotter then begin
    if not NameAllowed(NamePage.Values[0]) then begin
      Result := 'The name of the plotter is not allowed.';
      exit;
    end;
    Arguments := Arguments + ' -Name "' + NamePage.Values[0] + '" -Preset ' + PresetId(PresetPage.SelectedValueIndex);
  end;
  if not PowerShell(Arguments, Code) then begin
    if LoadStringFromFile(ErrorFile, Reason) then Result := UTF8Decode(Reason);
    if Result = '' then Result := 'CtrlPen could not be installed.';
  end;
end;

{ Removes the printers and files first; if that fails, CtrlPen stays in the list of installed apps. }
function InitializeUninstall: Boolean;
var
  Code: Integer;
  Script: String;
begin
  Script := ExpandConstant('{localappdata}\PenPrinter\windows\uninstall.ps1');
  Result := not FileExists(Script);
  if not Result then begin
    Result := PowerShell('-File "' + Script + '"', Code);
    if not Result then
      SuppressibleMsgBox('CtrlPen could not be removed. Administrator approval is needed to remove the printer.', mbError, MB_OK, IDOK);
  end;
end;

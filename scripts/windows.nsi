Unicode true
RequestExecutionLevel user
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!ifndef CAPTURE
Var Updating
!endif
!ifdef SETUP
!include "MUI2.nsh"
!endif
!ifdef PREVIEW
 !define BRAND "Veylpack Preview"
!else
 !define BRAND "Veylpack"
!endif
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${BRAND}"
Name "${BRAND}"
Icon "..\assets\icon.ico"
!define MUI_ICON "..\assets\icon.ico"
!define MUI_UNICON "..\assets\icon.ico"
BrandingText "${BRAND} ${VERSION}"
SetCompressor zlib
InstallDir "$LOCALAPPDATA\${BRAND}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Veylpack"
VIAddVersionKey "ProductVersion" "${VERSION}.0"
VIAddVersionKey "CompanyName" "xHenryx"
VIAddVersionKey "FileDescription" "Veylpack for Windows"
VIAddVersionKey "LegalCopyright" "Copyright (c) 2026 xHenryx and Veylpack contributors"
VIAddVersionKey "FileVersion" "${VERSION}"
!ifdef SETUP
 !ifdef CAPTURE
  OutFile "..\out\make-uninstaller.exe"
  SilentInstall silent
 !else
  OutFile "${DELIVERY}\Veylpack_Setup.exe"
 !endif
 !insertmacro MUI_PAGE_WELCOME
 !insertmacro MUI_PAGE_INSTFILES
 !define MUI_FINISHPAGE_RUN "$INSTDIR\app\Veylpack.exe"
 !insertmacro MUI_PAGE_FINISH
 !ifdef CAPTURE
  !insertmacro MUI_UNPAGE_CONFIRM
  !insertmacro MUI_UNPAGE_INSTFILES
 !endif
!else
 SilentInstall silent
 OutFile "${DELIVERY}\Veylpack.exe"
!endif
!ifdef SETUP
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Italian"
!endif

; Only directories created and marked by this installer may be retired.
!macro CleanManaged name
 IfFileExists "$INSTDIR\${name}\.veylpack-runtime" 0 +2
 RMDir /r "$INSTDIR\${name}"
!macroend

Section
!ifdef CAPTURE
 WriteUninstaller "$EXEDIR\Uninstall.exe"
!else
 SetShellVarContext current
 StrCpy $INSTDIR "$LOCALAPPDATA\${BRAND}"
 System::Call 'kernel32::CreateMutexW(p 0,i 0,w "Local\VeylpackExtract") p .r0 ?e'
 Pop $1
 ${If} $1 == 183
   Abort
 ${EndIf}
 ${GetParameters} $0
 ClearErrors
 ${GetOptions} $0 "/UPDATE" $1
 ${IfNot} ${Errors}
  StrCpy $Updating "1"
 ${EndIf}
 ClearErrors
 CreateDirectory "$INSTDIR"
 IfFileExists "$INSTDIR\app\Veylpack.exe" inspect
 IfFileExists "$INSTDIR\.previous\.veylpack-runtime" 0 stage
 Rename "$INSTDIR\.previous" "$INSTDIR\app"
 inspect:
 IfFileExists "$INSTDIR\app\.veylpack-runtime" 0 blocked
 FileOpen $2 "$INSTDIR\app\.veylpack-runtime" r
 FileRead $2 $3
 FileClose $2
 StrCmp $3 "${IDENTITY}" 0 stage
 IfFileExists "$INSTDIR\app\resources\app.asar" 0 stage
 IfFileExists "$INSTDIR\app\Veylpack.exe" done
 stage:
 !insertmacro CleanManaged ".staging"
 !insertmacro CleanManaged ".previous"
 IfFileExists "$INSTDIR\.staging\*.*" blocked
 IfFileExists "$INSTDIR\.previous\*.*" blocked
 SetOutPath "$INSTDIR\.staging"
 ClearErrors
 FileOpen $2 "$INSTDIR\.staging\.veylpack-runtime" w
 FileWrite $2 "${IDENTITY}"
 FileClose $2
 File /r "..\out\win-unpacked\*.*"
 IfErrors blocked
 SetOutPath "$INSTDIR"
 IfFileExists "$INSTDIR\app\.veylpack-runtime" 0 commit
 ClearErrors
 Rename "$INSTDIR\app" "$INSTDIR\.previous"
 IfErrors blocked
 commit:
 ClearErrors
 Rename "$INSTDIR\.staging" "$INSTDIR\app"
 IfErrors 0 done
 Rename "$INSTDIR\.previous" "$INSTDIR\app"
 blocked:
 MessageBox MB_OK|MB_ICONSTOP "Close Veylpack and check available disk space before retrying." /SD IDOK
 SetErrorLevel 1
 Quit
 done:
 !insertmacro CleanManaged ".previous"
 SetOutPath "$INSTDIR\app"
!ifdef SETUP
 ; The verified installer supplies unchanged blocks to the next upgrade.
 CreateDirectory "$INSTDIR\updates"
 System::Call 'kernel32::CopyFileW(w "$EXEPATH", w "$INSTDIR\updates\setup.base", i 0) i.r1'
 SetOutPath "$INSTDIR"
 !ifdef SIGNED_INNER
  File "..\out\signed-inner\Uninstall.exe"
 !else
  File "..\out\Uninstall.exe"
 !endif
 SetOutPath "$INSTDIR\app"
 CreateShortcut "$DESKTOP\${BRAND}.lnk" "$INSTDIR\app\Veylpack.exe"
 CreateShortcut "$SMPROGRAMS\${BRAND}.lnk" "$INSTDIR\app\Veylpack.exe"
 WriteRegStr HKCU "${UNKEY}" "DisplayName" "${BRAND}"
 WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\app\Veylpack.exe"
 WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
 WriteRegStr HKCU "${UNKEY}" "Publisher" "xHenryx"
 WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
 WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
 WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
 WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
!else
 System::Call 'kernel32::SetEnvironmentVariableW(w "VEYLPACK_PORTABLE",w "$EXEPATH") i.r1'
 StrCmp $Updating 1 +2
 Exec '"$INSTDIR\app\Veylpack.exe"'
!endif
!endif
SectionEnd

!ifdef CAPTURE
Section "Uninstall"
 SetShellVarContext current
 StrCpy $INSTDIR "$LOCALAPPDATA\${BRAND}"
 SetOutPath "$TEMP"
 IfFileExists "$INSTDIR\app\.veylpack-runtime" 0 cleanup
 ClearErrors
 Rename "$INSTDIR\app" "$INSTDIR\.previous"
 IfErrors 0 cleanup
 MessageBox MB_OK|MB_ICONSTOP "Close Veylpack before uninstalling." /SD IDOK
 SetErrorLevel 1
 Quit
 cleanup:
 !insertmacro CleanManaged ".previous"
 !insertmacro CleanManaged ".staging"
 Delete "$DESKTOP\${BRAND}.lnk"
 Delete "$SMPROGRAMS\${BRAND}.lnk"
 DeleteRegKey HKCU "${UNKEY}"
 MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION "Permanently delete your collection, saved session, preferences, downloads and all local Veylpack data? Choose No to keep them." /SD IDNO IDNO keep
 RMDir /r "$INSTDIR\profile"
 keep:
 Delete "$INSTDIR\updates\setup.base"
 Delete "$INSTDIR\offline-source"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
SectionEnd
!endif

; Uninstall retains the profile by default. Explicit cleanup is limited to Electron data and updater downloads.
!include FileFunc.nsh
Var UnTarget
Var UnHome
Var UnOfficialHome
Var UnIdentity
Var UnProgressWindow
Var InstallerDark
Var InstallerDpi

; The helper refuses unsafe roots, the installation and the Harness home, and never descends into reparse points;
; a locked file leaves residue and never fails the uninstall. customUnInit extracts window-frame.dll first.
Function un.RemoveData
  System::Call '$PLUGINSDIR\window-frame.dll::UninstallRemoveDataV2(w "$UnTarget", w "$INSTDIR", w "$UnHome", w "$UnOfficialHome") ?c'
FunctionEnd

Function un.CleanData
  ${If} ${isUpdated}
    Return
  ${EndIf}
  ; The installer runs an older uninstaller with /KEEP_APP_DATA when replacing it from another directory.
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/KEEP_APP_DATA" $R1
  ${IfNot} ${Errors}
    Return
  ${EndIf}
  StrCpy $R1 0
  System::Call '$PLUGINSDIR\window-frame.dll::UninstallDeleteAppDataRequested() i.R1 ?c'
  ${If} $R1 != 1
    Return
  ${EndIf}
  ; Match the independent DSHU launcher; the official DSH_HOME is not this product's data root.
  ReadEnvStr $UnHome DSH_UNCENSORED_HOME
  ${If} $UnHome == ""
    StrCpy $UnHome "$PROFILE\.dsh-uncensored"
  ${EndIf}
  ; The official home is retained too, even if the user placed it inside a DSHU data candidate.
  ReadEnvStr $UnOfficialHome DSH_HOME
  ${If} $UnOfficialHome == ""
    StrCpy $UnOfficialHome "$PROFILE\.dsh"
  ${EndIf}
  ClearErrors
  StrCpy $UnTarget "$APPDATA\${PRODUCT_FILENAME}"
  Call un.RemoveData
  !ifdef APP_PACKAGE_NAME
  !if "${APP_PACKAGE_NAME}" != "@deepseek-ai/dsh-desktop"
    ; Electron derives user data from the package name; a scoped name nests it one directory deeper.
    StrCpy $UnTarget "$APPDATA\${APP_PACKAGE_NAME}"
    Call un.RemoveData
    System::Call '$PLUGINSDIR\window-frame.dll::UninstallRemoveEmptyParents(w "$UnTarget", w "$APPDATA") ?c'
  !endif
  !endif
  StrCpy $UnTarget "$LOCALAPPDATA\${DSH_UPDATER_CACHE_NAME}"
  Call un.RemoveData
FunctionEnd

Function un.ResolveTheme
  StrCpy $InstallerDark 0
  StrCpy $1 "auto"
  ${GetParameters} $0
  ${GetOptions} $0 "/THEME=" $2
  ${IfNot} ${Errors}
    StrCpy $1 $2
  ${EndIf}
  ${If} $1 == "dark"
    StrCpy $InstallerDark 1
    Return
  ${EndIf}
  ${If} $1 == "light"
    Return
  ${EndIf}
  ClearErrors
  ReadRegDWORD $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Themes\Personalize" "AppsUseLightTheme"
  ${If} ${Errors}
    StrCpy $0 1
  ${EndIf}
  ${If} $0 == 0
    StrCpy $InstallerDark 1
  ${EndIf}
FunctionEnd

; The window is one fixed frame that the native pages fill; uninstaller-ui.h paints the same logical size.
Function un.UninstallerGuiInit
  ${If} ${Silent}
    Return
  ${EndIf}
  HideWindow
  System::Call 'user32::SetWindowLongW(p $HWNDPARENT, i -16, i 0x800A0000)'
  System::Call 'user32::GetDC(p $HWNDPARENT) p.r0'
  System::Call 'gdi32::GetDeviceCaps(p r0, i 88) i.s'
  Pop $InstallerDpi
  System::Call 'user32::ReleaseDC(p $HWNDPARENT, p r0)'
  System::Call 'kernel32::MulDiv(i 540, i $InstallerDpi, i 96) i.r1'
  System::Call 'kernel32::MulDiv(i 432, i $InstallerDpi, i 96) i.r2'
  System::Call 'user32::GetSystemMetrics(i 0) i.r3'
  System::Call 'user32::GetSystemMetrics(i 1) i.r4'
  IntOp $3 $3 - $1
  IntOp $3 $3 / 2
  IntOp $4 $4 - $2
  IntOp $4 $4 / 2
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r3, i r4, i r1, i r2, i 0x34)'
  System::Call '$PLUGINSDIR\window-frame.dll::InstallerApplyFrame(p $HWNDPARENT) i.r0 ?c'
  ${If} $0 < 0
    MessageBox MB_OK|MB_ICONSTOP "$(INSTALLER_UI_ERROR)"
    SetErrorLevel 2
    Quit
  ${EndIf}
  StrCpy $UnIdentity "$(UNINSTALLER_EDITION)$\n$(UNINSTALLER_PRODUCT)$\n$(UNINSTALLER_VERSION_LABEL)$\n${DSHU_DISPLAY_VERSION}"
FunctionEnd

; The confirm page runs its own loop; it skips itself once the application is closed.
Function un.ConfirmPage
  ShowWindow $HWNDPARENT 5
  ${Do}
    System::Call '$PLUGINSDIR\window-frame.dll::UninstallerConfirm(p $HWNDPARENT, w "$UnIdentity$\n$(UNINSTALLER_CONFIRM_TITLE)$\n$(UNINSTALLER_CONFIRM_BODY)$\n$(UNINSTALLER_CONFIRM_PRIMARY)$\n$(UNINSTALLER_CANCEL)", w "$PLUGINSDIR\whale.png", i $InstallerDark, i $InstallerDpi) i.r0 ?c'
    ${If} $0 == 0
      SetErrorLevel 0
      Quit
    ${EndIf}
    ${If} $0 < 0
      MessageBox MB_OK|MB_ICONSTOP "$(INSTALLER_UI_ERROR)"
      SetErrorLevel 2
      Quit
    ${EndIf}
    Call un.checkAppRunning
    ${If} $R1 == 1
      ${Break}
    ${EndIf}
  ${Loop}
  Abort
FunctionEnd

Function un.ShowProgress
  System::Call '$PLUGINSDIR\window-frame.dll::UninstallerShowProgress(p $HWNDPARENT, w "$UnIdentity$\n$(UNINSTALLER_PROGRESS_TITLE)$\n$(UNINSTALLER_PROGRESS_STATUS)", w "$PLUGINSDIR\whale.png", i $InstallerDark, i $InstallerDpi) p.r0 ?c'
  StrCpy $UnProgressWindow $0
FunctionEnd

; The finished animation hands over to the finish page, which ends the uninstaller.
Function un.FinishPage
  ${If} $UnProgressWindow != 0
    System::Call '$PLUGINSDIR\window-frame.dll::UninstallerFinishProgress(p $UnProgressWindow) i.r0 ?c'
    System::Call 'user32::DestroyWindow(p $UnProgressWindow)'
  ${EndIf}
  System::Call '$PLUGINSDIR\window-frame.dll::UninstallerFinish(p $HWNDPARENT, w "$UnIdentity$\n$(UNINSTALLER_FINISH_TITLE)$\n$(UNINSTALLER_FINISH_BODY)$\n$(INSTALLER_REPOSITORY)$\n${DSHU_REPOSITORY_URL}$\n$(UNINSTALLER_CLOSE)", w "$PLUGINSDIR\whale.png", i $InstallerDark, i $InstallerDpi) ?c'
  SetErrorLevel 0
  Quit
FunctionEnd

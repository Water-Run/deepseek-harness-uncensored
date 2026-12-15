!include "LogicLib.nsh"
!include "${__FILEDIR__}\restart-banner.nsh"
!include "FileFunc.nsh"
!define INSTALLER_SOURCE_DIR "${__FILEDIR__}\..\installer"
!define /ifndef INSTALLER_BUILD_DIR "${__FILEDIR__}\..\.desktop-build\targets\win-x64\installer-ui"
!define DSHU_REPOSITORY_URL "https://github.com/Water-Run/deepseek-harness-uncensored"

ManifestDPIAware true
!ifndef BUILD_UNINSTALLER
  !define MUI_CUSTOMFUNCTION_GUIINIT InstallerGuiInit
  !define DSHU_CLOSE_TITLE "$(INSTALLER_PRODUCT_TITLE)"
!else
  !define MUI_CUSTOMFUNCTION_UNGUIINIT un.UninstallerGuiInit
  !define DSHU_CLOSE_TITLE "$(INSTALLER_UNINSTALL_TITLE)"
!endif

!macro InstallerRejectInk
  ${IfNot} ${Silent}
    System::Call 'user32::SetPropW(p $HWNDPARENT, w "HarnessInstaller.Failed", p 1)'
  ${EndIf}
!macroend

!macro customInstallerStageFailed
  !insertmacro InstallerRejectInk
  MessageBox MB_OK|MB_ICONSTOP "$(INSTALLER_FAILED)" /SD IDOK
!macroend

!macro customHeader
  !define /ifndef INSTALLER_STRINGS_FILE "${INSTALLER_BUILD_DIR}\strings.nsh"
  !include "${INSTALLER_STRINGS_FILE}"
  !define /ifndef DSHU_DISPLAY_VERSION "${VERSION}"
  !ifdef BUILD_UNINSTALLER
    UninstallCaption "$(INSTALLER_UNINSTALL_TITLE)"
    BrandingText " "
    SetFont "Segoe UI" 9
    !ifdef LANG_SIMPCHINESE
      SetFont /LANG=${LANG_SIMPCHINESE} "Microsoft YaHei UI" 9
    !endif
    !include "${INSTALLER_SOURCE_DIR}\uninstall.nsh"
  !endif
  !ifndef BUILD_UNINSTALLER
    Caption "$(INSTALLER_PRODUCT_TITLE)"
    !include "${INSTALLER_SOURCE_DIR}\theme.nsh"
    !include "${INSTALLER_SOURCE_DIR}\pages.nsh"
    !include "${INSTALLER_SOURCE_DIR}\lifecycle.nsh"
    Function InstallerCheckAppRunning
      !insertmacro customCheckAppRunning
    FunctionEnd
  !endif
!macroend

!macro customInit
  ${If} ${isForAllUsers}
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(INSTALLER_PER_USER)" /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  ReadRegStr $0 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $0 != ""
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(INSTALLER_PER_USER)" /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  !insertmacro setInstallModePerUser
  StrCpy $hasPerMachineInstallation 0
  StrCpy $hasPerUserInstallation 1
  StrCpy $InstallerPath $INSTDIR
  StrCpy $InstallerTheme "auto"
  ${GetParameters} $0
  ${GetOptions} $0 "/THEME=" $1
  ${IfNot} ${Errors}
    ${If} $1 == "light"
    ${OrIf} $1 == "dark"
    ${OrIf} $1 == "auto"
      StrCpy $InstallerTheme $1
    ${Else}
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(INSTALLER_THEME_ERROR)" /SD IDOK
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
  Call InstallerResolveTheme
  InitPluginsDir
  File "/oname=$PLUGINSDIR\brand.bmp" "${INSTALLER_BUILD_DIR}\brand.bmp"
  File "/oname=$PLUGINSDIR\brand-2x.bmp" "${INSTALLER_BUILD_DIR}\brand-2x.bmp"
  File "/oname=$PLUGINSDIR\brand-dark.bmp" "${INSTALLER_BUILD_DIR}\brand-dark.bmp"
  File "/oname=$PLUGINSDIR\brand-dark-2x.bmp" "${INSTALLER_BUILD_DIR}\brand-dark-2x.bmp"
  File "/oname=$PLUGINSDIR\tile-story.png" "${INSTALLER_BUILD_DIR}\tile-story.png"
  File "/oname=$PLUGINSDIR\window-frame.dll" "${INSTALLER_BUILD_DIR}\window-frame.dll"
  Call InstallerRequireCurrentVersion
  ${If} ${Silent}
  ${AndIf} ${isUpdated}
  ${AndIf} ${isForceRun}
    !insertmacro ShowRestartBanner
  ${EndIf}
  ${If} ${Silent}
    ; An interactive run checks the application when the welcome page is left.
    Call InstallerCheckAppRunning
    Call InstallerPreflight
    ${If} $InstallerError != ""
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
!macroend

!macro customInstallMode
  !ifdef BUILD_UNINSTALLER
    ; The stock progress page is created after this page; the native page covers it.
    SetAutoClose true
    Call un.ShowProgress
  !endif
  ; Preserve the directory selected on the custom welcome page.
  StrCpy $installMode CurrentUser
  SetShellVarContext current
  Abort
!macroend

!macro customWelcomePage
  Page custom InstallerWelcome InstallerWelcomeLeave
!macroend

!macro customUnInit
  InitPluginsDir
  ; A silent run checks the application before this point, which already loaded and locked the helper.
  IfFileExists "$PLUGINSDIR\window-frame.dll" +2 0
  File "/oname=$PLUGINSDIR\window-frame.dll" "${INSTALLER_BUILD_DIR}\window-frame.dll"
  File "/oname=$PLUGINSDIR\whale.png" "${INSTALLER_BUILD_DIR}\whale.png"
  ${GetParameters} $0
  ${GetOptions} $0 "/THEME=" $1
  ${IfNot} ${Errors}
    ${If} $1 != "light"
    ${AndIf} $1 != "dark"
    ${AndIf} $1 != "auto"
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(INSTALLER_THEME_ERROR)" /SD IDOK
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
  Call un.ResolveTheme
!macroend

!macro customUnWelcomePage
  UninstPage custom un.ConfirmPage
!macroend

!macro customUninstallPage
  UninstPage custom un.FinishPage
!macroend

!macro customUnInstall
  Call un.CleanData
  !ifdef MENU_FILENAME
    !insertmacro RemoveUninstallLinks
    ClearErrors
  !endif
!macroend

!macro customPageAfterChangeDir
  !define MUI_PAGE_CUSTOMFUNCTION_PRE InstallerBeforeInstall
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW InstallerProgressShow
!macroend

!macro customFinishPage
  Page custom InstallerFinish InstallerFinishLeave
!macroend

; Installation work publishes stage changes without disturbing the NSIS caller.
!macro InstallerPublishStage Stage
  ; Extraction owns the stack and error flag across these callbacks.
  Push $0
  StrCpy $0 0
  ${If} ${Errors}
    StrCpy $0 1
  ${EndIf}
  System::Store /NOUNLOAD "S"
  System::Call /NOUNLOAD 'user32::SetPropW(p $HWNDPARENT, w "HarnessInstaller.Stage", p ${Stage})'
  System::Store "L"
  ${If} $0 == 1
    SetErrors
  ${Else}
    ClearErrors
  ${EndIf}
  Pop $0
!macroend

!macro customInstallerExtract Archive
  !insertmacro InstallerPublishStage 1
  System::Store /NOUNLOAD "S"
  System::Call /NOUNLOAD '$PLUGINSDIR\window-frame.dll::InstallerExtract(p $HWNDPARENT, w "$PLUGINSDIR\dsh-7za.exe", w "${Archive}", w "$INSTDIR", w "$PLUGINSDIR\extract.log") i.s ?c'
  System::Store "L"
  Pop $R0
  ; The failure report owns 7-Zip's UTF-8 output; the details view only needs the result code.
  StrCpy $R1 "$R0"
!macroend

; The report outlives $PLUGINSDIR so a user can send it; silent installs keep only the file. The updater cache
; directory is never an installation target and leaves with the application on uninstall.
; The directory smoke fixture predefines DSH_INSTALLER_LOG_DIR to keep reports inside its scratch tree.
!ifndef DSH_INSTALLER_LOG_DIR
  !define DSH_INSTALLER_LOG_DIR "$LOCALAPPDATA\${DSH_UPDATER_CACHE_NAME}\installer-logs"
!endif

; GetTime already pads the day, month, minute and second.
!macro InstallerReportTimestamp
  ${GetTime} "" "L" $0 $1 $2 $3 $4 $5 $6
  StrLen $3 $4
  ${If} $3 == 1
    StrCpy $4 "0$4"
  ${EndIf}
  StrCpy $0 "$2$1$0-$4$5$6"
!macroend

!macro customInstallerExtractFailed Archive
  !insertmacro InstallerRejectInk
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  !insertmacro InstallerReportTimestamp
  StrCpy $0 "${DSH_INSTALLER_LOG_DIR}\extract-failure-$0.log"
  StrCpy $1 1
  ${If} ${Silent}
    StrCpy $1 0
  ${EndIf}
  System::Call '$PLUGINSDIR\window-frame.dll::InstallerReportExtractFailure(p $HWNDPARENT, i R0, w "${Archive}", w "$dshNewDirectory", w "$PLUGINSDIR\extract.log", w r0, i r1, w "$(^SetupCaption)", w "$(INSTALLER_EXTRACT_FAILED)", w "$(INSTALLER_EXTRACT_HINT)", w "$(INSTALLER_EXTRACT_COPY)", w "$(INSTALLER_EXTRACT_EXPAND)", w "$(INSTALLER_EXTRACT_COLLAPSE)", w "$(INSTALLER_EXTRACT_SAVED)", w "$(INSTALLER_EXTRACT_UNSAVED)", w "$(INSTALLER_EXTRACT_COPIED)") i.r2 ?c'
  ${If} $2 == 1
    DetailPrint $0
  ${EndIf}
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend

; A running application blocks the operation: a silent run refuses, an interactive one offers to close it.
; $R1 reports whether the caller may continue.
!macro customCheckAppRunning
  !ifdef BUILD_UNINSTALLER
    ; un.onInit reaches this before customUnInit; the uninstall pages reach it with the helper already loaded.
    InitPluginsDir
    IfFileExists "$PLUGINSDIR\window-frame.dll" +2 0
    File "/oname=$PLUGINSDIR\window-frame.dll" "${INSTALLER_BUILD_DIR}\window-frame.dll"
  !endif
  StrCpy $R1 1
  System::Call '$PLUGINSDIR\window-frame.dll::InstallerFindProcess(w "$INSTDIR\${APP_EXECUTABLE_FILENAME}") i.R0 ?c'
  ${If} $R0 == 0
    ${If} ${isUpdated}
      ; An update lets the application close itself before anything else.
      StrCpy $R2 0
      ${DoWhile} $R0 == 0
        Sleep 250
        System::Call '$PLUGINSDIR\window-frame.dll::InstallerFindProcess(w "$INSTDIR\${APP_EXECUTABLE_FILENAME}") i.R0 ?c'
        IntOp $R2 $R2 + 1
        ${If} $R2 >= 40
          ${ExitDo}
        ${EndIf}
      ${Loop}
    ${EndIf}
  ${EndIf}
  ${If} $R0 < 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(INSTALLER_UI_ERROR)" /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  ${If} $R0 == 0
    ${If} ${Silent}
      SetErrorLevel 2
      Quit
    ${EndIf}
    System::Call '$PLUGINSDIR\window-frame.dll::InstallerPromptCloseApp(p $HWNDPARENT, w "$INSTDIR\${APP_EXECUTABLE_FILENAME}", w "${DSHU_CLOSE_TITLE}$\n$(INSTALLER_CLOSE_HEADING)$\n$(INSTALLER_CLOSE_DETAIL)$\n$(INSTALLER_CLOSE_CONFIRM)$\n$(INSTALLER_CLOSE_CANCEL)$\n$(INSTALLER_CLOSE_CLOSING)$\n$(INSTALLER_CLOSE_FAILED)", i $InstallerDark, i $InstallerDpi) i.R1 ?c'
  ${EndIf}
!macroend

!macro customInstallerDirectoryFailed
  !insertmacro InstallerRejectInk
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  !insertmacro InstallerReportTimestamp
  StrCpy $0 "$dshDirectoryLogDirectory\directory-failure-$0.log"
  StrCpy $1 1
  ${If} ${Silent}
    StrCpy $1 0
  ${EndIf}
  StrCpy $3 "$(INSTALLER_DIRECTORY_HINT)"
  ${If} $dshRestoreError != 0
    StrCpy $3 "$(INSTALLER_DIRECTORY_RESTORE_HINT)"
  ${ElseIf} $dshDirectoryError == 145
  ${AndIf} $dshDirectoryDestination == ""
    StrCpy $3 "$(INSTALLER_PATH_OWNERSHIP)"
  ${EndIf}
  System::Call '$PLUGINSDIR\window-frame.dll::InstallerReportDirectoryFailure(p $HWNDPARENT, i $dshDirectoryError, w "$dshDirectorySource", w "$dshDirectoryDestination", i $dshRestoreError, w "$dshOldDirectory", w "$PLUGINSDIR\directory-operations.log", w r0, i r1, w "$(^SetupCaption)", w "$(INSTALLER_DIRECTORY_FAILED)", w r3, w "$(INSTALLER_EXTRACT_COPY)", w "$(INSTALLER_EXTRACT_EXPAND)", w "$(INSTALLER_EXTRACT_COLLAPSE)", w "$(INSTALLER_EXTRACT_SAVED)", w "$(INSTALLER_EXTRACT_UNSAVED)", w "$(INSTALLER_EXTRACT_COPIED)") i.r2 ?c'
  ${If} $2 == 1
    DetailPrint $0
  ${EndIf}
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend

!ifndef BUILD_UNINSTALLER
  !macro InstallerWriteFailureLog Kind Details
    Push $0
    Push $1
    Push $2
    StrCpy $2 "${Details}"
    ClearErrors
    CreateDirectory "$dshDirectoryLogDirectory"
    System::Call 'ole32::CoCreateGuid(g .r0) i.r1'
    ${If} $1 == 0
      ClearErrors
      FileOpen $1 "$dshDirectoryLogDirectory\${Kind}-$0.log" w
      ${IfNot} ${Errors}
        FileWriteUTF16LE /BOM $1 "$2$\r$\n"
        FileClose $1
      ${EndIf}
    ${EndIf}
    Pop $2
    Pop $1
    Pop $0
  !macroend
  !macro customInstallerInvalidPayload
    !insertmacro InstallerRejectInk
    !insertmacro InstallerWriteFailureLog "payload-failure" "Invalid staged application file ($dshDirectoryError): $dshDirectorySource"
    MessageBox MB_OK|MB_ICONSTOP "$(INSTALLER_FAILED)$\r$\n$\r$\n$dshDirectorySource" /SD IDOK
  !macroend
  ; Keep the installation marker on repair, relocation and upgrade. Legacy installs keep version-only acknowledgement.
  !macro customStageWelcome NewId
    Push $1
    Push $2
    Push $3
    Call InstallerRegisteredDirectory
    ${If} $1 == ""
      StrCpy $3 "${NewId}"
    ${ElseIf} ${FileExists} "$1\resources\dshu-welcome.id"
      ClearErrors
      FileOpen $2 "$1\resources\dshu-welcome.id" r
      IfErrors welcome_stage_failed
      FileRead $2 $3 39
      FileClose $2
      IfErrors welcome_stage_failed
    ${Else}
      Goto welcome_staged
    ${EndIf}
    ClearErrors
    FileOpen $2 "$dshNewDirectory\resources\dshu-welcome.id" w
    IfErrors welcome_stage_failed
    FileWrite $2 "$3"
    FileClose $2
    IfErrors welcome_stage_failed
    Goto welcome_staged
    welcome_stage_failed:
      Call dshRollbackDirectories
      !insertmacro customInstallerStageFailed
      SetErrorLevel 2
      Quit
    welcome_staged:
    Pop $3
    Pop $2
    Pop $1
  !macroend
  !include "${__FILEDIR__}\installer-directories.nsh"

  ; The upstream template can clear its error flag while writing later metadata.
  !macro InstallerVerifyRegistration
    Push $1
    Push $2
    StrCpy $2 "InstallLocation"
    ReadRegStr $1 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" "InstallLocation"
    StrCmp $1 "$INSTDIR" 0 registration_failed
    StrCpy $2 "UninstallString"
    ReadRegStr $1 SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
    StrCmp $1 '"$INSTDIR\${UNINSTALL_FILENAME}" /currentuser' 0 registration_failed
    StrCpy $2 "QuietUninstallString"
    ReadRegStr $1 SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "QuietUninstallString"
    StrCmp $1 '"$INSTDIR\${UNINSTALL_FILENAME}" /currentuser /S' 0 registration_failed

    ; Standard uninstall-entry metadata for inventory tools.
    ClearErrors
    StrCpy $2 "Uninstall InstallLocation"
    WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
    IfErrors registration_failed
    StrCpy $2 "DisplayVersion"
    WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion" "${DSHU_DISPLAY_VERSION}"
    IfErrors registration_failed
    !ifdef MENU_FILENAME
      StrCpy $2 "Start Menu"
      CreateDirectory "$SMPROGRAMS\${MENU_FILENAME}"
      IfErrors registration_failed
      !insertmacro RemoveUninstallLinks
      ClearErrors
      StrCpy $1 "$SMPROGRAMS\${MENU_FILENAME}\$(UNINSTALLER_CONFIRM_PRIMARY) ${PRODUCT_NAME}.lnk"
      CreateShortcut "$1" "$INSTDIR\${UNINSTALL_FILENAME}" "/currentuser" "$INSTDIR\${UNINSTALL_FILENAME}" 0
      IfErrors registration_failed
      System::Call '$PLUGINSDIR\window-frame.dll::InstallerSetShortcutAppId(w r1, w "${APP_ID}.Uninstall") i.r2 ?c'
      ${If} $2 < 0
        StrCpy $2 "Uninstaller shortcut AppID"
        Goto registration_failed
      ${EndIf}
    !endif
    Goto registration_verified

    registration_failed:
    ; Registration may be partial. Keep the promoted payload and any old backup.
    StrCpy $dshRecoveryStopped "1"
    StrCpy $1 ""
    ${If} $dshOldMoved == "1"
      StrCpy $1 $dshOldDirectory
    ${EndIf}
    !insertmacro InstallerRejectInk
    !insertmacro InstallerWriteFailureLog "registration-failure" "Incomplete installer registration: $2$\r$\nInstallation: $INSTDIR$\r$\nPreserved backup: $1"
    MessageBox MB_OK|MB_ICONSTOP "$(INSTALLER_FAILED)$\r$\n$\r$\n$INSTDIR$\r$\n$1" /SD IDOK
    Pop $2
    Pop $1
    SetErrorLevel 2
    Quit

    registration_verified:
    Pop $2
    Pop $1
  !macroend
!endif

!macro customInstall
  Push $0
  StrCpy $0 0
  ${If} ${Errors}
    StrCpy $0 1
  ${EndIf}
  !insertmacro InstallerPublishStage 4
  !insertmacro InstallerVerifyRegistration
  !insertmacro dshFinishDirectories
  ${If} $RestartStatusJob != ""
  ${AndIf} $RestartStatusJob != 0
    System::Call 'kernel32::CloseHandle(p $RestartStatusJob)'
    StrCpy $RestartStatusJob 0
  ${EndIf}
  ${If} $0 == 1
    SetErrors
  ${Else}
    ClearErrors
  ${EndIf}
  Pop $0
!macroend

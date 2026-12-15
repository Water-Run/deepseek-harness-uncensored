Var InstallerProgressWindow

Function InstallerRequireCurrentVersion
    ReadRegStr $0 HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
    ${If} $0 == ""
        Call InstallerRegisteredDirectory
        ${If} $1 == ""
            Return
        ${EndIf}
    ${EndIf}
    System::Call '$PLUGINSDIR\window-frame.dll::InstallerCheckVersion(w r0, w "${VERSION}") i.r1 ?c'
    ${If} $1 == 0
        Return
    ${EndIf}
    ${If} $1 == 1
        StrCpy $2 "downgrade"
        MessageBox MB_OK|MB_ICONEXCLAMATION "$(INSTALLER_DOWNGRADE)$\r$\n$0 → ${DSHU_DISPLAY_VERSION}" /SD IDOK
    ${Else}
        StrCpy $2 "invalid-version"
        MessageBox MB_OK|MB_ICONEXCLAMATION "$(INSTALLER_VERSION_UNKNOWN)" /SD IDOK
    ${EndIf}
    CreateDirectory "${DSH_INSTALLER_LOG_DIR}"
    FileOpen $3 "${DSH_INSTALLER_LOG_DIR}\version-check.log" w
    ${IfNot} ${Errors}
        FileWrite $3 "reason=$2$\r$\ncandidate=${DSHU_DISPLAY_VERSION}$\r$\n"
        FileClose $3
    ${EndIf}
    SetErrorLevel 2
    Quit
FunctionEnd

Function InstallerGuiInit
    HideWindow
    System::Call 'user32::SetWindowLongW(p $HWNDPARENT, i -16, i 0x800A0000)'
    System::Call 'user32::GetDC(p $HWNDPARENT) p.r0'
    System::Call 'gdi32::GetDeviceCaps(p r0, i 88) i.s'
    Pop $InstallerDpi
    System::Call 'user32::ReleaseDC(p $HWNDPARENT, p r0)'
    System::Call 'kernel32::MulDiv(i ${INSTALLER_WIDTH}, i $InstallerDpi, i 96) i.s'
    Pop $InstallerSize
    System::Call 'kernel32::MulDiv(i ${INSTALLER_HEIGHT}, i $InstallerDpi, i 96) i.s'
    Pop $InstallerHeight
    System::Call 'user32::GetSystemMetrics(i 0) i.r0'
    System::Call 'user32::GetSystemMetrics(i 1) i.r1'
    IntOp $0 $0 - $InstallerSize
    IntOp $0 $0 / 2
    IntOp $1 $1 - $InstallerHeight
    IntOp $1 $1 / 2
    System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r0, i r1, i $InstallerSize, i $InstallerHeight, i 0x34)'
    System::Call '$PLUGINSDIR\window-frame.dll::InstallerApplyFrame(p $HWNDPARENT) i.r0 ?c'
    ${If} $0 < 0
        MessageBox MB_OK|MB_ICONSTOP "$(INSTALLER_UI_ERROR)"
        SetErrorLevel 2
        Quit
    ${EndIf}
    GetDlgItem $0 $HWNDPARENT 1
    ShowWindow $0 0
    GetDlgItem $0 $HWNDPARENT 2
    ShowWindow $0 0
    GetDlgItem $0 $HWNDPARENT 3
    ShowWindow $0 0
    GetDlgItem $0 $HWNDPARENT 1028
    ShowWindow $0 0
    GetDlgItem $0 $HWNDPARENT 1256
    ShowWindow $0 0
FunctionEnd

Function InstallerWelcome
    ${If} ${isUpdated}
        Abort
    ${EndIf}
    StrCpy $InstallerPhase "welcome"
    Call InstallerCreate
FunctionEnd

Function InstallerBeforeInstall
    SetAutoClose true
    Call InstallerPreflight
    ${If} $InstallerError != ""
        MessageBox MB_OK|MB_ICONEXCLAMATION "$InstallerError" /SD IDOK
        SetErrorLevel 2
        Quit
    ${EndIf}
    Call InstallerCheckAppRunning
    ${If} $R1 != 1
        SetErrorLevel 2
        Quit
    ${EndIf}
FunctionEnd

Function InstallerProgressShow
    ; Only the stock worker executes installation; this overlay runs on the UI thread.
    ShowWindow $mui.InstFilesPage 0
    System::Call '$PLUGINSDIR\window-frame.dll::InstallerShowProgress(p $HWNDPARENT, p $mui.InstFilesPage.ProgressBar, i $InstallerDark, i $InstallerDpi, i $InstallerControlHover, i $InstallerControlPressed, w "$PLUGINSDIR\tile-story.png", i ${INSTALLER_TILE_COLUMNS}, i ${INSTALLER_TILE_FRAMES}, w "$(INSTALLER_SLOGAN)", w "$(INSTALLER_NATIVE_PROGRESS)", w "$(INSTALLER_PROGRESS_EXTRACT)", w "$(INSTALLER_PROGRESS_COPY)", w "$(INSTALLER_PROGRESS_REGISTER)", w "$(INSTALLER_PROGRESS_CLEAN)", w "${DSHU_DISPLAY_VERSION}", w "${DSHU_KERNEL}", w "${DSHU_PURGE}", w "$(INSTALLER_BUSY)", w "$(UNINSTALLER_VERSION_LABEL)", w "$(INSTALLER_FAILED)") p.s ?c'
    Pop $InstallerProgressWindow
    ${If} $InstallerProgressWindow == 0
        MessageBox MB_OK|MB_ICONSTOP "$(INSTALLER_UI_ERROR)"
        SetErrorLevel 2
        Quit
    ${EndIf}
    System::Call 'user32::SetPropW(p $HWNDPARENT, w "HarnessInstaller.Ready", p 1)'
    ShowWindow $HWNDPARENT 5
FunctionEnd

Function .onInstFailed
    !insertmacro InstallerRejectInk
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(INSTALLER_FAILED)" /SD IDOK
    SetErrorLevel 2
    Quit
FunctionEnd

Function InstallerFinish
    System::Call '$PLUGINSDIR\window-frame.dll::InstallerFinishProgress(p $InstallerProgressWindow) i.r0 ?c'
    ${If} $0 == 0
        Quit
    ${EndIf}
    System::Call 'user32::DestroyWindow(p $InstallerProgressWindow)'
    StrCpy $InstallerTheme "dark"
    Call InstallerResolveTheme
    StrCpy $InstallerPhase "success"
    Call InstallerCreate
FunctionEnd

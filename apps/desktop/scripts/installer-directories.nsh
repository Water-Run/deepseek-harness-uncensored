!include "LogicLib.nsh"

Var dshFinalDirectory
Var dshRegisteredDirectory
Var dshNewDirectory
Var dshOldDirectory
Var dshOldMoved
Var dshNewMoved
Var dshDirectoryError
Var dshDirectorySource
Var dshDirectoryDestination
Var dshRestoreError
Var dshDirectoryLogDirectory
Var dshRecoveryStopped

; MoveFileEx preserves the destination and exposes the Windows error before rollback changes it.
; Open files inside a directory can make its rename return access denied (5).
!macro dshDirectoryOperation SOURCE DESTINATION RESULT PHASE
  Push $0
  Push $1
  Push $2
  StrCpy $0 0
  ${Do}
    ${If} "${DESTINATION}" == ""
      System::Call 'kernel32::RemoveDirectoryW(w "${SOURCE}") i.r1 ?e'
    ${Else}
      System::Call 'kernel32::MoveFileExW(w "${SOURCE}", w "${DESTINATION}", i 0) i.r1 ?e'
    ${EndIf}
    Pop ${RESULT}
    ${If} "${DESTINATION}" == ""
      ${If} ${RESULT} == 2
      ${OrIf} ${RESULT} == 3
        StrCpy $1 1
      ${EndIf}
    ${EndIf}
    ${If} $1 != 0
      StrCpy ${RESULT} 0
      ${ExitDo}
    ${EndIf}
    ClearErrors
    FileOpen $2 "$PLUGINSDIR\directory-operations.log" a
    ${IfNot} ${Errors}
      FileSeek $2 0 END
      FileWrite $2 "${PHASE}: Windows error: ${RESULT}$\r$\n"
      FileClose $2
    ${EndIf}
    ${If} ${RESULT} != 5
    ${AndIf} ${RESULT} != 32
    ${AndIf} ${RESULT} != 33
      ${ExitDo}
    ${EndIf}
    IntOp $0 $0 + 1
    ${If} $0 >= 10
      ${ExitDo}
    ${EndIf}
    IntOp $1 $0 * 250
    Sleep $1
  ${Loop}
  Pop $2
  Pop $1
  Pop $0
!macroend

!macro dshReportDirectoryFailure
  ${If} $dshRestoreError != 0
    StrCpy $dshRecoveryStopped "1"
  ${EndIf}
  !ifmacrodef customInstallerDirectoryFailed
    !insertmacro customInstallerDirectoryFailed
  !else
    DetailPrint "Directory operation failed ($dshDirectoryError): $dshDirectorySource -> $dshDirectoryDestination; restore error: $dshRestoreError"
  !endif
!macroend

!macro dshExtractPayload FILE
  !ifmacrodef customInstallerExtract
    !insertmacro customInstallerExtract "${FILE}"
  !else
    nsExec::ExecToStack '"$PLUGINSDIR\dsh-7za.exe" x -y -bd -bb0 "-o$INSTDIR" "${FILE}"'
    Pop $R0
    Pop $R1
  !endif
  ${If} $R0 != 0
    DetailPrint $R1
    Call dshRollbackDirectories
    !ifmacrodef customInstallerExtractFailed
      !insertmacro customInstallerExtractFailed "${FILE}"
    !else
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(decompressionFailed)" /SD IDOK
    !endif
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend

!macro dshStageApplication
  !ifdef DSH_INSTALLER_LOG_DIR
    ; electron-builder defines the cache name after including our function bodies, before this section expands.
    StrCpy $dshDirectoryLogDirectory "${DSH_INSTALLER_LOG_DIR}"
  !endif
  StrCpy $dshFinalDirectory $INSTDIR
  System::Call 'ole32::CoCreateGuid(g .r0) i .r1'
  ${If} $1 != 0
    !ifmacrodef customInstallerStageFailed
      !insertmacro customInstallerStageFailed
    !endif
    SetErrorLevel 2
    Quit
  ${EndIf}
  StrCpy $dshNewDirectory "$INSTDIR.new-$0"
  !ifmacrodef customStageWelcome
    Var /GLOBAL dshWelcomeId
    StrCpy $dshWelcomeId $0
  !endif
  StrCpy $dshOldDirectory "$INSTDIR.old-$0"
  StrCpy $dshOldMoved ""
  StrCpy $dshNewMoved ""
  StrCpy $dshDirectoryError 0
  StrCpy $dshRestoreError 0
  StrCpy $dshRecoveryStopped ""
  ClearErrors
  CreateDirectory $dshNewDirectory
  ${If} ${Errors}
    !ifmacrodef customInstallerStageFailed
      !insertmacro customInstallerStageFailed
    !endif
    SetErrorLevel 2
    Quit
  ${EndIf}
  File /oname=$PLUGINSDIR\dsh-7za.exe "${DSH_SEVENZIP_PATH}"
  StrCpy $INSTDIR $dshNewDirectory
  SetOutPath $INSTDIR
  !insertmacro installApplicationFiles
  !ifmacrodef customStageWelcome
    !insertmacro customStageWelcome $dshWelcomeId
  !endif
  File /oname=nsis-installer-COPYING.txt "${DSH_NSIS_COPYING}"
  File "${DSH_STDUTILS_SOURCE}"
  File "${DSH_UAC_LICENSE}"
  !ifdef DSH_SEVENZIP_LICENSE_DIR
    File /oname=7zip-installer-LICENSE.txt "${DSH_SEVENZIP_LICENSE_DIR}\LICENSE.txt"
    File /oname=7zip-installer-COPYING.txt "${DSH_SEVENZIP_LICENSE_DIR}\COPYING"
  !endif
  !ifdef UNINSTALLER_ICON
    File /oname=uninstallerIcon.ico "${UNINSTALLER_ICON}"
  !endif
  Push "${APP_EXECUTABLE_FILENAME}"
  Call dshCheckStagedFile
  Push "resources\app.asar"
  Call dshCheckStagedFile
  Push "${UNINSTALL_FILENAME}"
  Call dshCheckStagedFile
  Push "resources\runtime\primary-runtime\dependencies\kuna\bin\kuna.exe"
  Call dshCheckStagedFile
  StrCpy $INSTDIR $dshFinalDirectory
  SetOutPath $PLUGINSDIR
!macroend

; A valid 7-Zip stream can omit required files. Reject it before stopping or moving the old app.
Function dshCheckStagedFile
  Exch $0
  Push $1
  Push $2
  Push $3
  Push $4
  StrCpy $dshDirectorySource "$dshNewDirectory\$0"
  ; WIN32_FILE_ATTRIBUTE_DATA contains nine DWORDs, with the two file-size words last.
  System::Alloc 36
  Pop $1
  ${If} $1 == 0
    StrCpy $dshDirectoryError 8
  ${Else}
    System::Call 'kernel32::GetFileAttributesExW(w "\\?\$dshDirectorySource", i 0, p r1) i.r2 ?e'
    Pop $dshDirectoryError
    ${If} $2 != 0
      System::Call '*$1(i.r2, i, i, i, i, i, i, i.r3, i.r4)'
      IntOp $2 $2 & 0x410 ; FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT
      StrCpy $dshDirectoryError 0
      ${If} $2 != 0
        StrCpy $dshDirectoryError 13
      ${ElseIf} $3 == 0
      ${AndIf} $4 == 0
        StrCpy $dshDirectoryError 13
      ${EndIf}
    ${ElseIf} $dshDirectoryError == 0
      StrCpy $dshDirectoryError 13
    ${EndIf}
    System::Free $1
  ${EndIf}
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
  ${If} $dshDirectoryError != 0
    DetailPrint "Invalid staged application file ($dshDirectoryError): $dshDirectorySource"
    Call dshRollbackDirectories
    !ifmacrodef customInstallerInvalidPayload
      !insertmacro customInstallerInvalidPayload
    !endif
    SetErrorLevel 2
    Quit
  ${EndIf}
FunctionEnd

Function .onGUIEnd
  Call dshCleanupDirectories
FunctionEnd

Function dshCleanupDirectories
  ${If} $dshRecoveryStopped == "1"
    Return
  ${EndIf}
  ${If} $dshFinalDirectory != ""
    Call dshRollbackDirectories
  ${EndIf}
FunctionEnd

; Only directories created or renamed by this installer are removed during rollback.
Function dshRollbackDirectories
  SetOutPath $PLUGINSDIR
  ${If} $dshNewMoved == "1"
    ; A locked file can prevent renaming the complete promoted directory.
    StrCpy $dshDirectorySource $dshFinalDirectory
    StrCpy $dshDirectoryDestination $dshNewDirectory
    !insertmacro dshDirectoryOperation "$dshDirectorySource" "$dshDirectoryDestination" $dshRestoreError "demote"
    ${If} $dshRestoreError != 0
      StrCpy $dshDirectoryError $dshRestoreError
      !insertmacro dshReportDirectoryFailure
      Return
    ${EndIf}
    StrCpy $dshNewMoved ""
  ${EndIf}
  ${If} $dshOldMoved == "1"
    !insertmacro dshDirectoryOperation "$dshOldDirectory" "$dshFinalDirectory" $dshRestoreError "restore"
    ${If} $dshRestoreError != 0
      ; Leave the complete backup in place if another process prevents restoration.
      StrCpy $dshRecoveryStopped "1"
      DetailPrint $dshOldDirectory
      RMDir /r "\\?\$dshNewDirectory"
      Return
    ${EndIf}
    StrCpy $dshOldMoved ""
  ${EndIf}
  ${If} $dshNewDirectory != ""
    RMDir /r "\\?\$dshNewDirectory"
  ${EndIf}
  StrCpy $INSTDIR $dshFinalDirectory
FunctionEnd

Function dshPromoteDirectories
  !ifmacrodef InstallerPublishStage
    !insertmacro InstallerPublishStage 2
  !endif
  ; SetOutPath opens a directory handle; release it before either rename.
  SetOutPath $PLUGINSDIR
  ClearErrors
  ${If} $dshRegisteredDirectory == $dshFinalDirectory
  ${AndIf} ${FileExists} "$dshFinalDirectory\*.*"
    StrCpy $dshDirectorySource $dshFinalDirectory
    StrCpy $dshDirectoryDestination $dshOldDirectory
    !insertmacro dshDirectoryOperation "$dshDirectorySource" "$dshDirectoryDestination" $dshDirectoryError "backup"
    ${If} $dshDirectoryError != 0
      Call dshRollbackDirectories
      !insertmacro dshReportDirectoryFailure
      SetErrors
      Return
    ${EndIf}
    StrCpy $dshOldMoved "1"
  ${Else}
    ; A fresh destination may be absent or empty. Removing it atomically refuses a late arrival.
    StrCpy $dshDirectorySource $dshFinalDirectory
    StrCpy $dshDirectoryDestination ""
    !insertmacro dshDirectoryOperation "$dshDirectorySource" "" $dshDirectoryError "remove-empty"
    ${If} $dshDirectoryError != 0
      Call dshRollbackDirectories
      !insertmacro dshReportDirectoryFailure
      SetErrors
      Return
    ${EndIf}
  ${EndIf}
  ClearErrors
  StrCpy $dshDirectorySource $dshNewDirectory
  StrCpy $dshDirectoryDestination $dshFinalDirectory
  !insertmacro dshDirectoryOperation "$dshDirectorySource" "$dshDirectoryDestination" $dshDirectoryError "promote"
  ${If} $dshDirectoryError != 0
    Call dshRollbackDirectories
    !insertmacro dshReportDirectoryFailure
    SetErrors
    Return
  ${EndIf}
  StrCpy $dshNewMoved "1"
  SetOutPath $dshFinalDirectory
  !ifmacrodef InstallerPublishStage
    !insertmacro InstallerPublishStage 3
  !endif
  ClearErrors
FunctionEnd

!macro dshFinishDirectories
  StrCpy $dshNewMoved ""
  ${If} $dshOldMoved == "1"
    RMDir /r "\\?\$dshOldDirectory"
    StrCpy $dshOldMoved ""
  ${EndIf}
!macroend

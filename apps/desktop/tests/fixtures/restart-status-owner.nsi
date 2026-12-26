; A private owner lets the test interrupt either process without touching an installation.
Unicode true
RequestExecutionLevel user
SilentInstall silent
OutFile "${OWNER_EXE}"
Icon "${__FILEDIR__}\..\..\resources\icon-windows.ico"
!include "LogicLib.nsh"
!include "${BANNER_INCLUDE}"
LoadLanguageFile "${NSISDIR}\Contrib\Language files\English.nlf"
LangString INSTALLER_UPDATE_WAIT ${LANG_ENGLISH} "Installing the $\"update$\". The app will restart automatically when it's ready."
Var InstallerTheme
Section
  InitPluginsDir
  File "/oname=$PLUGINSDIR\window-frame.dll" "${STATUS_DLL}"
  StrCpy $InstallerTheme "dark"
  IfFileExists "$EXEDIR\light" 0 +2
    StrCpy $InstallerTheme "light"
  SetOutPath "$EXEDIR\install-root"
  SetErrors
  !insertmacro ShowRestartBanner
  !insertmacro ShowRestartBanner
  IfErrors +3
    SetErrorLevel 3
    Quit
  StrCpy $0 0
  wait:
    IfFileExists "$EXEDIR\release-directory" 0 still_owned
    SetOutPath "$EXEDIR"
    FileOpen $1 "$EXEDIR\directory-released" w
    FileClose $1
  still_owned:
    IfFileExists "$EXEDIR\finish-owner" done
    Sleep 50
    IntOp $0 $0 + 1
    IntCmp $0 400 timeout wait timeout
  timeout:
    SetErrorLevel 4
    Quit
  done:
    SetErrorLevel 0
SectionEnd

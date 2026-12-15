; Logical pixels, shared with the native installer panels.
!define INSTALLER_WIDTH 780
!define INSTALLER_HEIGHT 484
!define INSTALLER_TILE_COLUMNS 12
!define INSTALLER_TILE_FRAMES 144
!define INSTALLER_LINK_X 342
!define INSTALLER_LINK_Y 406
!define INSTALLER_LINK_WIDTH 138
!define INSTALLER_LINK_HEIGHT 24
!define INSTALLER_BUTTON_X 578
!define INSTALLER_BUTTON_Y 394
!define INSTALLER_BUTTON_WIDTH 164
!define INSTALLER_BUTTON_HEIGHT 46
!define INSTALLER_BUTTON_DIAMETER 16
!define INSTALLER_STATUS_Y 342
!define INSTALLER_STATUS_HEIGHT 46
!define INSTALLER_FONT "Microsoft YaHei UI"
!define INSTALLER_BUTTON_FONT_SIZE 16
!define INSTALLER_STATUS_FONT_SIZE 14
; GDI+ ARGB values; GDI text uses COLORREF below.
!define INSTALLER_PRIMARY 0xFF0F1115
!define INSTALLER_PRIMARY_HOVER 0xFF2D3135
!define INSTALLER_PRIMARY_PRESSED 0xFF000000
!define INSTALLER_CONTROL_HOVER 0xFFEEF0F2
!define INSTALLER_CONTROL_PRESSED 0xFFD4DBE9
!define INSTALLER_DARK_CONTROL_HOVER 0xFF303034
!define INSTALLER_DARK_CONTROL_PRESSED 0xFF45454B
!define INSTALLER_TRACK_COLOR 0xFFE9ECF2
!define INSTALLER_TEXT_COLORREF 0x15110F

Var InstallerTheme
Var InstallerDark
Var InstallerBgHex
Var InstallerTextHex
Var InstallerBgArgb
Var InstallerBgColorref
Var InstallerTextColorref
Var InstallerPrimary
Var InstallerPrimaryHover
Var InstallerPrimaryPressed
Var InstallerControlHover
Var InstallerControlPressed
Var InstallerTrack
Var InstallerButtonText
Var InstallerBorder

; SetCtlColors accepts only compile-time colors; choose between the two native palettes.
!macro InstallerControlColors HANDLE
    ${If} $InstallerTheme == "dark"
        SetCtlColors ${HANDLE} FFFFFF 151517
    ${Else}
        SetCtlColors ${HANDLE} 0F1115 FFFFFF
    ${EndIf}
!macroend

Function InstallerResolveTheme
    ${If} $InstallerTheme == "auto"
        ClearErrors
        ReadRegDWORD $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Themes\Personalize" "AppsUseLightTheme"
        ${If} ${Errors}
            StrCpy $0 1
        ${EndIf}
        ${If} $0 == 0
            StrCpy $InstallerTheme "dark"
        ${Else}
            StrCpy $InstallerTheme "light"
        ${EndIf}
    ${EndIf}
    ${If} $InstallerTheme == "dark"
        StrCpy $InstallerDark 1
        StrCpy $InstallerBgHex "151517"
        StrCpy $InstallerTextHex "FFFFFF"
        StrCpy $InstallerBgArgb 0xFF151517
        StrCpy $InstallerBgColorref 0x171515
        StrCpy $InstallerTextColorref 0xFFFFFF
        StrCpy $InstallerPrimary 0xFFF9FAFB
        StrCpy $InstallerPrimaryHover 0xFFE9ECF2
        StrCpy $InstallerPrimaryPressed 0xFFD4DBE9
        StrCpy $InstallerControlHover ${INSTALLER_DARK_CONTROL_HOVER}
        StrCpy $InstallerControlPressed ${INSTALLER_DARK_CONTROL_PRESSED}
        StrCpy $InstallerTrack 0xFF61666B
        StrCpy $InstallerButtonText 0x15110F
        StrCpy $InstallerBorder 0xFF61666B
    ${Else}
        StrCpy $InstallerDark 0
        StrCpy $InstallerBgHex "FFFFFF"
        StrCpy $InstallerTextHex "0F1115"
        StrCpy $InstallerBgArgb 0xFFFFFFFF
        StrCpy $InstallerBgColorref 0xFFFFFF
        StrCpy $InstallerTextColorref ${INSTALLER_TEXT_COLORREF}
        StrCpy $InstallerPrimary ${INSTALLER_PRIMARY}
        StrCpy $InstallerPrimaryHover ${INSTALLER_PRIMARY_HOVER}
        StrCpy $InstallerPrimaryPressed ${INSTALLER_PRIMARY_PRESSED}
        StrCpy $InstallerControlHover ${INSTALLER_CONTROL_HOVER}
        StrCpy $InstallerControlPressed ${INSTALLER_CONTROL_PRESSED}
        StrCpy $InstallerTrack ${INSTALLER_TRACK_COLOR}
        StrCpy $InstallerButtonText 0xFFFFFF
        StrCpy $InstallerBorder 0xFFBBC0C8
    ${EndIf}
FunctionEnd

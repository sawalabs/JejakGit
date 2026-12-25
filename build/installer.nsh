; JejakGit custom NSIS hooks for electron-builder (MUI2 assisted installer)
; Do NOT redefine MUI_ICON, MUI_UNICON, MUI_HEADERIMAGE*, or MUI_WELCOMEFINISHPAGE_BITMAP here
; because NsisTarget.js sets them automatically from package.json "build.nsis".

!ifndef BUILD_UNINSTALLER
  Var /GLOBAL OptDesktopShortcut
  Var /GLOBAL OptContextMenu
  Var /GLOBAL JejakGitOptionsPage
  Var /GLOBAL JejakGitChkDesktop
  Var /GLOBAL JejakGitChkContextMenu
!endif

!macro customHeader
  BrandingText "JejakGit  •  v${VERSION}"
!macroend

!macro customInit
  StrCpy $OptDesktopShortcut "1"
  StrCpy $OptContextMenu "1"
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to JejakGit"
  !define MUI_WELCOMEPAGE_TITLE_3LINES
  !define MUI_WELCOMEPAGE_TEXT "Desktop Git Client built for speed and clarity:$\r$\n$\r$\n  •  Multi-repo Tab Groups & visual Git graph$\r$\n  •  Integrated Working Tree & Quick Diff$\r$\n  •  AI Commit Generator with MCP support$\r$\n$\r$\nClick Next to choose your install location."
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customPageAfterChangeDir
  Function JejakGitOptionsPre
    ${if} ${isUpdated}
      Abort
    ${endif}

    !insertmacro MUI_HEADER_TEXT "Windows Integrations" "Choose optional shortcuts and Explorer integrations for JejakGit."
    nsDialogs::Create 1018
    Pop $JejakGitOptionsPage
    ${If} $JejakGitOptionsPage == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0u 6u 290u 18u "Select the integrations you would like to enable:"
    Pop $R0

    ${NSD_CreateCheckbox} 8u 32u 280u 16u "Create Desktop shortcut"
    Pop $JejakGitChkDesktop
    ${If} $OptDesktopShortcut == "1"
      ${NSD_Check} $JejakGitChkDesktop
    ${EndIf}

    ${NSD_CreateCheckbox} 8u 54u 280u 16u 'Add "Open with JejakGit" to folder right-click menu'
    Pop $JejakGitChkContextMenu
    ${If} $OptContextMenu == "1"
      ${NSD_Check} $JejakGitChkContextMenu
    ${EndIf}

    ${NSD_CreateLabel} 20u 74u 270u 28u "Registers cleanly for your current Windows user (HKCU, no administrator elevation required). Your existing settings in %APPDATA%\JejakGit are preserved."
    Pop $R1

    nsDialogs::Show
  FunctionEnd

  Function JejakGitOptionsLeave
    ${NSD_GetState} $JejakGitChkDesktop $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $OptDesktopShortcut "1"
    ${Else}
      StrCpy $OptDesktopShortcut "0"
    ${EndIf}

    ${NSD_GetState} $JejakGitChkContextMenu $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $OptContextMenu "1"
    ${Else}
      StrCpy $OptContextMenu "0"
    ${EndIf}
  FunctionEnd

  PageEx custom
    PageCallbacks JejakGitOptionsPre JejakGitOptionsLeave
    Caption " "
  PageExEnd
!macroend

!macro customInstall
  ${If} $OptDesktopShortcut == "0"
    WinShell::UninstShortcut "$newDesktopLink"
    Delete "$newDesktopLink"
  ${EndIf}

  ${If} $OptContextMenu == "1"
    WriteRegStr HKCU "Software\Classes\Directory\shell\JejakGit" "" "Open with JejakGit"
    WriteRegStr HKCU "Software\Classes\Directory\shell\JejakGit" "Icon" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
    WriteRegStr HKCU "Software\Classes\Directory\shell\JejakGit\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'

    WriteRegStr HKCU "Software\Classes\Directory\Background\shell\JejakGit" "" "Open with JejakGit"
    WriteRegStr HKCU "Software\Classes\Directory\Background\shell\JejakGit" "Icon" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
    WriteRegStr HKCU "Software\Classes\Directory\Background\shell\JejakGit\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%V"'
  ${Else}
    DeleteRegKey HKCU "Software\Classes\Directory\shell\JejakGit"
    DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\JejakGit"
  ${EndIf}

  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend

!macro customFinishPage
  Function JejakGitLaunchApp
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  !define MUI_FINISHPAGE_TITLE "JejakGit is ready"
  !define MUI_FINISHPAGE_TEXT "Your desktop Git workspace has been installed."
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_TEXT "Launch JejakGit"
  !define MUI_FINISHPAGE_RUN_FUNCTION "JejakGitLaunchApp"
  !insertmacro MUI_PAGE_FINISH
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\Directory\shell\JejakGit"
  DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\JejakGit"
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'

  ${IfNot} ${Silent}
  ${AndIfNot} ${isUpdated}
    ${If} ${FileExists} "$APPDATA\JejakGit\*.*"
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also remove saved JejakGit settings and tab history?" IDNO jejakgit_skip_appdata
      SetShellVarContext current
      RMDir /r "$APPDATA\JejakGit"
      jejakgit_skip_appdata:
    ${EndIf}
  ${EndIf}
!macroend

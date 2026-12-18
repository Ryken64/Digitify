; Digitify's own words on the Windows installer's Welcome and Finish pages (D-352). Tauri's installer
; script includes this file before its pages are made, so these take the place of the usual texts.

!define MUI_WELCOMEPAGE_TITLE "Welcome to Digitify ${VERSION}"
!define MUI_WELCOMEPAGE_TITLE_3LINES
!define MUI_WELCOMEPAGE_TEXT "Your media library and universal game launcher: books, comics, movies, series, music and pictures in one place, and every game you have, started from Arcade.$\r$\n$\r$\nDigitify installs for you alone and needs no account. Your library stays on this computer.$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_TITLE "Digitify is ready"
!define MUI_FINISHPAGE_TEXT "Digitify ${VERSION} is installed.$\r$\n$\r$\nOpen it to bring in your media and find your games. Its manual is waiting in Library, Books."
!define MUI_FINISHPAGE_RUN_TEXT "Open Digitify now"

; Installing another version over the one there (D-369): the installer can uninstall the old one
; first, which takes away its desktop shortcut and its "Start with your computer" entry. What was
; there is noted as the installer opens (DigitifyNoteBefore, in English.nsh, which also chooses "Do
; not uninstall" for another version) and put back once the new version is in.
Var DigitifyRunEntry
Var DigitifyHadDesktop
!define MUI_CUSTOMFUNCTION_GUIINIT DigitifyNoteBefore

!macro NSIS_HOOK_POSTINSTALL
  ${If} $DigitifyRunEntry != ""
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
    ${If} $0 == ""
      WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}" $DigitifyRunEntry
    ${EndIf}
  ${EndIf}
  ${If} $DigitifyHadDesktop = 1
    ${IfNot} ${FileExists} "$DESKTOP\${PRODUCTNAME}.lnk"
      CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
      !insertmacro SetLnkAppUserModelId "$DESKTOP\${PRODUCTNAME}.lnk"
    ${EndIf}
  ${EndIf}
!macroend

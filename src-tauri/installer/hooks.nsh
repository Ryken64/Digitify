; Digitify's own words on the Windows installer's Welcome and Finish pages (D-352). Tauri's installer
; script includes this file before its pages are made, so these take the place of the usual texts.

!define MUI_WELCOMEPAGE_TITLE "Welcome to Digitify ${VERSION}"
!define MUI_WELCOMEPAGE_TITLE_3LINES
!define MUI_WELCOMEPAGE_TEXT "Your media library and universal game launcher: books, comics, movies, series, music and pictures in one place, and every game you have, started from Arcade.$\r$\n$\r$\nDigitify installs for you alone and needs no account. Your library stays on this computer.$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_TITLE "Digitify is ready"
!define MUI_FINISHPAGE_TEXT "Digitify ${VERSION} is installed.$\r$\n$\r$\nOpen it to bring in your media and find your games. Its manual is waiting in Library, Books."
!define MUI_FINISHPAGE_RUN_TEXT "Open Digitify now"

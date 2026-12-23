; Ymind NSIS customisations (included by electron-builder via build.nsis.include).
;
; The Start Menu folder is created from build.nsis.menuCategory ("Ymind").
; Add a dedicated uninstaller shortcut next to the regular Ymind shortcut so
; users can uninstall from the Start Menu without digging through Settings.

!macro customInstall
  CreateDirectory "$SMPROGRAMS\Ymind"
  CreateShortCut "$SMPROGRAMS\Ymind\卸载 Ymind.lnk" "$INSTDIR\${UNINSTALL_FILENAME}"
!macroend

; Runs before electron-builder removes its own shortcuts, so only delete the
; extra link here. electron-builder then deletes "${SHORTCUT_NAME}.lnk" and
; removes the now-empty "$SMPROGRAMS\Ymind" folder.
!macro customUnInstall
  Delete "$SMPROGRAMS\Ymind\卸载 Ymind.lnk"
!macroend

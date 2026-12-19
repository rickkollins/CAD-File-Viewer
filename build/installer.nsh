; Adds "Open with CAD File Viewer" to the Explorer right-click menu for
; .stl, .3mf and .obj files, and lists the app under "Open with".
; It does not change the default app for these file types.
; SHCTX is HKCU for per-user installs and HKLM for per-machine installs.

!macro CadAddVerb EXT
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${EXT}\shell\CADFileViewer" "" "Open with CAD File Viewer"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${EXT}\shell\CADFileViewer" "Icon" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${EXT}\shell\CADFileViewer\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr SHCTX "Software\Classes\${EXT}\OpenWithList\${APP_EXECUTABLE_FILENAME}" "" ""
  WriteRegStr SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" "${EXT}" ""
!macroend

!macro CadRemoveVerb EXT
  DeleteRegKey SHCTX "Software\Classes\SystemFileAssociations\${EXT}\shell\CADFileViewer"
  DeleteRegKey SHCTX "Software\Classes\${EXT}\OpenWithList\${APP_EXECUTABLE_FILENAME}"
!macroend

!macro customInstall
  WriteRegStr SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}" "FriendlyAppName" "${PRODUCT_NAME}"
  WriteRegStr SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\DefaultIcon" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  !insertmacro CadAddVerb ".stl"
  !insertmacro CadAddVerb ".3mf"
  !insertmacro CadAddVerb ".obj"
  ; Tell Explorer that file associations changed (SHCNE_ASSOCCHANGED).
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  !insertmacro CadRemoveVerb ".stl"
  !insertmacro CadRemoveVerb ".3mf"
  !insertmacro CadRemoveVerb ".obj"
  DeleteRegKey SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

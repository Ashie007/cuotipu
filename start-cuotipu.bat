@echo off
rem Taohuadao Cuotipu - manual start script (foreground window, double-click to run)
rem Autostart on boot uses autostart.js via scheduled task "TaohuadaoCuotipuAutostart".
rem This bat is for manual start / debugging only.
rem Project dir migrated on 2026.09.17 - always run from THIS directory.

cd /d "C:\Users\LENOVO\WorkBuddy\2026-09-17-09-41-52\taohuadao-cuotipu"
set PORT=8899
"C:\Users\LENOVO\.workbuddy\binaries\node\versions\22.22.2-3\node.exe" server.js

@echo off
rem Taohuadao Cuotipu - manual start script (foreground window, double-click to run)
rem Autostart on boot uses autostart.js via scheduled task "TaohuadaoCuotipuAutostart".
rem This bat is for manual start / debugging only.
rem Project dir migrated on 2026.12.02 to F:\repos\cuotipu - always run from THIS directory.
rem Autostart on boot uses autostart.js via scheduled task "TaohuadaoCuotipuAutostart".
rem This bat is for manual start / debugging only.

cd /d "F:\repos\cuotipu"
set PORT=8899
"C:\Users\LENOVO\.workbuddy\binaries\node\versions\22.22.2-6\node.exe" server.js

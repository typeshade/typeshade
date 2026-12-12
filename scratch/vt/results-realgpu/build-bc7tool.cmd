@echo off
rem usage: run after tools/fetch-bc7enc.sh has downloaded tools/vendor. Needs VS 2022 Build Tools.
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul || exit /b 1
cd /d "%~dp0"
if not exist ..\tools\bin mkdir ..\tools\bin
if not exist local\obj mkdir local\obj
cl /nologo /O2 /I..\tools\vendor /Folocal\obj\ /Fe..\tools\bin\bc7tool.exe bc7tool-win.c ..\tools\vendor\bc7enc.c

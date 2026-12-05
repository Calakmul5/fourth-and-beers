@echo off
setlocal EnableExtensions
rem rc.bat v1.0.0 c1.0.0. Starts an interactive Claude Code session on this repo with Remote Control on: you can type in
rem this window and the same session shows on the phone (Claude app, Code, "Leaderboard - Fourth and Beers").
rem Deploys go through deploy.bat only. Cloned from the Wearable repo rc.bat v0.3.0.
rem   rc.bat              pull main if it is clean, then start the session
rem   rc.bat --no-pull    start without pulling
rem   rc.bat --install    start this at every logon (a launcher in the Startup folder, no admin needed)
rem   rc.bat --uninstall  remove that launcher
rem Sessions start in Auto. This repo has no .claude\settings.json ask rules yet, so nothing forces a prompt
rem before deploy.bat, git commit or git push. CLAUDE.md rules still apply.
rem When a session ends, a new one starts after 20 seconds unless you press N. Closing the window stops it too.

rem Run from a copy in %TEMP%. cmd reads a batch file as it goes, so a git pull or an edit that changes this
rem file while it runs would break it. The copy is never touched by git.
if /i "%~1"=="--from-temp" goto main
copy /y "%~f0" "%TEMP%\fab-leaderboard-rc.bat" >nul
if errorlevel 1 (
  echo Could not copy rc.bat to %TEMP%.
  exit /b 1
)
"%TEMP%\fab-leaderboard-rc.bat" --from-temp "%~dp0." %1

:main
set "REPO=%~2"
set "OPT=%~3"
cd /d "%REPO%"
if errorlevel 1 (
  echo Cannot open %REPO%
  exit /b 1
)
set "LAUNCHER=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\fab-leaderboard-remote-control.cmd"
if /i "%OPT%"=="--install" goto install
if /i "%OPT%"=="--uninstall" goto uninstall

where claude >nul 2>nul
if errorlevel 1 (
  echo claude is not on PATH. Install Claude Code, then run this again.
  exit /b 1
)
if /i "%OPT%"=="--no-pull" goto serve

where git >nul 2>nul
if errorlevel 1 (
  echo git is not on PATH. No pull.
  goto serve
)
set "BR="
for /f "delims=" %%b in ('git symbolic-ref --short HEAD 2^>nul') do set "BR=%%b"
if /i not "%BR%"=="main" (
  echo On branch %BR%, not main. No pull.
  goto serve
)
set "DIRTY="
for /f "delims=" %%l in ('git status --porcelain --untracked-files^=no') do set "DIRTY=1"
if defined DIRTY (
  echo Uncommitted changes on main. No pull.
  goto serve
)
echo Pulling main...
git pull --ff-only origin main
if errorlevel 1 echo Pull failed. Starting anyway. Fix it here before the next deploy plan.

:serve
title Leaderboard - Fourth and Beers
color 0B
:loop
claude --permission-mode auto --remote-control "Leaderboard - Fourth and Beers"
echo.
choice /c YN /t 20 /d Y /m "Session ended. Start a new one (it starts by itself in 20 seconds)"
if errorlevel 2 exit /b 0
goto loop

:install
> "%LAUNCHER%" echo @start "Leaderboard - Fourth and Beers" /d "%REPO%" cmd /k rc.bat
if errorlevel 1 (
  echo Could not write %LAUNCHER%
  exit /b 1
)
echo Installed: %LAUNCHER%
echo rc.bat now starts at every logon. Run rc.bat now to start it this time.
exit /b 0

:uninstall
if exist "%LAUNCHER%" del "%LAUNCHER%"
echo Removed: %LAUNCHER%
exit /b 0

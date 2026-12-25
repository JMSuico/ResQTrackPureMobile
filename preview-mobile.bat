@echo off
setlocal enabledelayedexpansion
title ResQTrack Mobile ^& Shared Engine Dev Launcher

REM Options loaded in interactive menu:
REM   1..7 Emulator/Rebuild/Refresh/CLI/Tests/Exit/Shared DB
REM   8    Wireless Debug Connectivity (Real Android Device)
REM   9    USB Connector Connectivity (Real Android Device + Dev Mode Detector)
REM   0/O  Launch Existing Emulator & Run Latest Build (Fresh APK if needed + Clear Metro)
if /I "%~1"=="wireless" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview-mobile.ps1" -WirelessDebug
) else if /I "%~1"=="usb" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview-mobile.ps1" -UsbDebug
) else if /I "%~1"=="o" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview-mobile.ps1" -FreshEmulator
) else if /I "%~1"=="0" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview-mobile.ps1" -FreshEmulator
) else if /I "%~1"=="fresh" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview-mobile.ps1" -FreshEmulator
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview-mobile.ps1" %*
)
set "EXIT_CODE=%ERRORLEVEL%"

if "%~1"=="" (
    pause
) else if not "%EXIT_CODE%"=="0" (
    echo [X] Launcher exited with code %EXIT_CODE%.
    pause
)

exit /b %EXIT_CODE%

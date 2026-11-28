@echo off
rem ASCII-only stub: Chinese UI lives in start.ps1 (UTF-8 BOM) to avoid cmd codepage issues.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1"
if errorlevel 1 pause

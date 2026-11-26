@echo off
title AI Forensic Data Recovery System
cd /d "%~dp0"
python run.py %*
if errorlevel 1 pause

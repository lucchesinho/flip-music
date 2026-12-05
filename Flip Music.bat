@echo off
title Flip Music
cd /d "%~dp0"
echo Flip Music ligado. Feche esta janela para desligar.
node servidor.mjs --abrir
if errorlevel 1 pause

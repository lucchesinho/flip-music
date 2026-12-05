@echo off
title Lucchese Stem
cd /d "%~dp0"
echo Lucchese Stem ligado. Feche esta janela para desligar.
node servidor.mjs --abrir
if errorlevel 1 pause

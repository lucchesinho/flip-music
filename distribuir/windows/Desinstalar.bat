@echo off
title Desinstalar o Lucchese Stem
set "DESTINO=%LOCALAPPDATA%\Programs\Lucchese Stem"
rem roda de uma copia fora da pasta, para conseguir apagar a pasta inteira
if /i not "%~dp0"=="%TEMP%\" (
  copy /y "%~f0" "%TEMP%\Desinstalar-Lucchese-Stem.bat" >nul
  "%TEMP%\Desinstalar-Lucchese-Stem.bat"
  exit /b
)
echo Isto apaga o Lucchese Stem e as musicas guardadas nele.
choice /m "Continuar"
if errorlevel 2 exit /b
curl -s -m 3 -X POST http://127.0.0.1:8160/api/sair >nul 2>&1
timeout /t 2 /nobreak >nul
powershell -NoProfile -Command "foreach ($p in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) { Remove-Item -LiteralPath (Join-Path $p 'Lucchese Stem.lnk'), (Join-Path $p 'Desinstalar Lucchese Stem.lnk') -ErrorAction SilentlyContinue }"
rmdir /s /q "%DESTINO%"
echo Pronto, o Lucchese Stem foi removido.
pause

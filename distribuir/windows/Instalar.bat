@echo off
title Instalando o Lucchese Stem
set "DESTINO=%LOCALAPPDATA%\Programs\Lucchese Stem"
echo Instalando o Lucchese Stem so para o seu usuario, sem pedir administrador...
curl -s -m 3 -X POST http://127.0.0.1:8160/api/sair >nul 2>&1
robocopy "%~dp0app" "%DESTINO%" /E /NFL /NDL /NJH /NJS /NP >nul
if %errorlevel% geq 8 (
  echo Nao consegui copiar os arquivos. Extraia o ZIP inteiro antes de instalar.
  pause
  exit /b 1
)
rem tira a marca de "baixado da internet" so dos arquivos do programa, e cria os atalhos
powershell -NoProfile -Command "Get-ChildItem -LiteralPath $env:DESTINO -Recurse -File | Unblock-File; $w = New-Object -ComObject WScript.Shell; $menu = [Environment]::GetFolderPath('Programs'); foreach ($p in @([Environment]::GetFolderPath('Desktop'), $menu)) { $l = $w.CreateShortcut((Join-Path $p 'Lucchese Stem.lnk')); $l.TargetPath = Join-Path $env:DESTINO 'Lucchese Stem.bat'; $l.WorkingDirectory = $env:DESTINO; $l.IconLocation = Join-Path $env:DESTINO 'icone.ico'; $l.Save() }; $l = $w.CreateShortcut((Join-Path $menu 'Desinstalar Lucchese Stem.lnk')); $l.TargetPath = Join-Path $env:DESTINO 'Desinstalar.bat'; $l.Save()"
echo.
echo Pronto! Abra pelo atalho "Lucchese Stem" na area de trabalho.
pause

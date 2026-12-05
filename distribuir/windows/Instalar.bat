@echo off
title Instalando o Flip Music
set "DESTINO=%LOCALAPPDATA%\Programs\Flip Music"
echo Instalando o Flip Music so para o seu usuario, sem pedir administrador...
curl -s -m 3 -X POST http://127.0.0.1:8160/api/sair >nul 2>&1
robocopy "%~dp0app" "%DESTINO%" /E /NFL /NDL /NJH /NJS /NP >nul
if %errorlevel% geq 8 (
  echo Nao consegui copiar os arquivos. Extraia o ZIP inteiro antes de instalar.
  pause
  exit /b 1
)
rem quem tinha o Lucchese Stem (nome antigo): as musicas vem junto e a versao antiga sai
set "ANTIGO=%LOCALAPPDATA%\Programs\Lucchese Stem"
if exist "%ANTIGO%\servidor.mjs" (
  robocopy "%ANTIGO%\musicas" "%DESTINO%\musicas" /E /NFL /NDL /NJH /NJS /NP >nul
  powershell -NoProfile -Command "foreach ($p in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) { Remove-Item -LiteralPath (Join-Path $p 'Lucchese Stem.lnk'), (Join-Path $p 'Desinstalar Lucchese Stem.lnk') -ErrorAction SilentlyContinue }"
  rmdir /s /q "%ANTIGO%"
)
rem tira a marca de "baixado da internet" so dos arquivos do programa, e cria os atalhos
powershell -NoProfile -Command "Get-ChildItem -LiteralPath $env:DESTINO -Recurse -File | Unblock-File; $w = New-Object -ComObject WScript.Shell; $menu = [Environment]::GetFolderPath('Programs'); foreach ($p in @([Environment]::GetFolderPath('Desktop'), $menu)) { $l = $w.CreateShortcut((Join-Path $p 'Flip Music.lnk')); $l.TargetPath = Join-Path $env:DESTINO 'Flip Music.bat'; $l.WorkingDirectory = $env:DESTINO; $l.IconLocation = Join-Path $env:DESTINO 'icone.ico'; $l.Save() }; $l = $w.CreateShortcut((Join-Path $menu 'Desinstalar Flip Music.lnk')); $l.TargetPath = Join-Path $env:DESTINO 'Desinstalar.bat'; $l.Save()"
echo.
echo Pronto! Abra pelo atalho "Flip Music" na area de trabalho.
pause

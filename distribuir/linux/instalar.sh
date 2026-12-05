#!/bin/sh
# Instala só para o seu usuário, sem senha de administrador.
set -e
DESTINO="$HOME/.local/share/flip-music"
AQUI="$(cd "$(dirname "$0")" && pwd)"
curl -s -m 3 -X POST http://127.0.0.1:8160/api/sair >/dev/null 2>&1 || true
mkdir -p "$DESTINO" "$HOME/.local/share/applications"
cp -R "$AQUI/app/." "$DESTINO/"
# quem tinha o Lucchese Stem (nome antigo): as músicas vêm junto e a versão antiga sai
ANTIGO="$HOME/.local/share/lucchese-stem"
if [ -f "$ANTIGO/servidor.mjs" ]; then
  [ -d "$ANTIGO/musicas" ] && mkdir -p "$DESTINO/musicas" && cp -R "$ANTIGO/musicas/." "$DESTINO/musicas/"
  rm -rf "$ANTIGO" "$HOME/.local/share/applications/lucchese-stem.desktop"
fi
cat > "$HOME/.local/share/applications/flip-music.desktop" <<FIM
[Desktop Entry]
Type=Application
Name=Flip Music
Comment=Separe e misture voz, bateria, baixo e melodia
Exec=$DESTINO/flip-music.sh
Icon=$DESTINO/icone.png
Terminal=true
Categories=AudioVideo;Audio;
FIM
echo "Pronto! Procure \"Flip Music\" no menu de aplicativos."

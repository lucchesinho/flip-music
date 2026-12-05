#!/bin/sh
# Instala só para o seu usuário, sem senha de administrador.
set -e
DESTINO="$HOME/.local/share/lucchese-stem"
AQUI="$(cd "$(dirname "$0")" && pwd)"
curl -s -m 3 -X POST http://127.0.0.1:8160/api/sair >/dev/null 2>&1 || true
mkdir -p "$DESTINO" "$HOME/.local/share/applications"
cp -R "$AQUI/app/." "$DESTINO/"
cat > "$HOME/.local/share/applications/lucchese-stem.desktop" <<FIM
[Desktop Entry]
Type=Application
Name=Lucchese Stem
Comment=Separe e misture voz, bateria, baixo e melodia
Exec=$DESTINO/lucchese-stem.sh
Icon=$DESTINO/icone.png
Terminal=true
Categories=AudioVideo;Audio;
FIM
echo "Pronto! Procure \"Lucchese Stem\" no menu de aplicativos."

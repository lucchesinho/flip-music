#!/bin/sh
echo "Isto apaga o Lucchese Stem e as músicas guardadas nele. Continuar? (s/n)"
read r
[ "$r" = s ] || exit 0
curl -s -m 3 -X POST http://127.0.0.1:8160/api/sair >/dev/null 2>&1
rm -rf "$HOME/.local/share/lucchese-stem" "$HOME/.local/share/applications/lucchese-stem.desktop"
echo "Pronto, o Lucchese Stem foi removido."

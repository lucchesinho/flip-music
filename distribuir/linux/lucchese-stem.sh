#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="$PWD/runtime:$PATH" LUCCHESE_PYTHON=nenhum
echo "Lucchese Stem ligado. Feche esta janela para desligar."
exec runtime/node servidor.mjs --abrir

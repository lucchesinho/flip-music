#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="$PWD/runtime:$PATH" LUCCHESE_PYTHON=nenhum
echo "Flip Music ligado. Feche esta janela para desligar."
exec runtime/node servidor.mjs --abrir

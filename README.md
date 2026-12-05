# Lucchese Stem

Toque qualquer música separada em **voz, bateria, baixo e melodia** e mexa no volume de cada parte, num aparelho 3D flutuante.
Feito pela **Fellas Inc.** Inspirado no Stem Player, da Kano Computing e Kanye West (sem ligação oficial).

## Baixar

Na página de [Releases](../../releases/latest):

- **Windows 10 e 11:** `Lucchese-Stem-Windows.zip`
- **Linux 64 bits:** `Lucchese-Stem-Linux.tar.gz`
- **Android 8 ou mais novo (64 bits):** `Lucchese-Stem-Android.apk`

## Instalar no Windows

1. Clique com o botão direito no ZIP e escolha **Extrair tudo**.
2. Abra a pasta extraída e dê dois cliques em **Instalar**.
   Se o Windows avisar que o arquivo veio da internet, clique em **Mais informações** e depois em **Executar assim mesmo**.
3. Abra pelo atalho **Lucchese Stem** na área de trabalho.

Para desinstalar: Menu Iniciar → **Desinstalar Lucchese Stem**.

## Instalar no Linux

1. Extraia o arquivo e abra a pasta `lucchese-stem`.
2. Clique com o botão direito num espaço vazio, escolha **Abrir no terminal** e digite `sh instalar.sh`.
3. Procure **Lucchese Stem** no menu de aplicativos.

Para desinstalar: `sh ~/.local/share/lucchese-stem/desinstalar.sh`

## Instalar no Android

1. Baixe o `Lucchese-Stem-Android.apk` no celular e toque nele.
2. Se o Android pedir, permita **instalar apps desta fonte** (só para o navegador que baixou).
3. Abra o **Lucchese Stem** pelo ícone. No celular, separar uma música demora bem mais que no PC: deixe o app aberto.

## Usar

- Busque pelo nome, cole um link do YouTube ou clique em **Abrir arquivo** para usar uma música do seu computador.
- Deslize nas trilhas de luz, ou use o teclado: as duas teclas de cada trilha aparecem embaixo do nome (a de cima sobe, a de baixo desce). Espaço toca e pausa.
- A primeira separação de cada música leva mais ou menos o tempo da própria música.
- A janela preta (ou o terminal) que abre junto é o motor do programa: feche ela para desligar.

## Segurança

- Instala só no seu usuário, sem pedir administrador.
- O programa só atende o próprio computador (`127.0.0.1`): nenhum outro aparelho ou site consegue acessar.
- Nada é enviado para fora. A internet só é usada para buscar e baixar as músicas que você escolhe.
- Nenhum programa caseiro: só componentes oficiais (Node.js, yt-dlp, Deno, FFmpeg, ONNX Runtime e o Demucs da Meta), cada um conferido pela assinatura SHA-256 que o próprio projeto publica. A lista fica em `app/LICENCAS.txt` e as assinaturas dos pacotes em `SHA256SUMS.txt`.
- Os pacotes foram verificados pelo Windows Defender antes de publicar.

## Para quem programa

`node distribuir/baixar.mjs <pasta>` baixa e confere os componentes, `python distribuir/exportar.py ia/modelo.onnx` gera o modelo a partir dos pesos oficiais e `node distribuir/montar.mjs <pasta> <saída>` monta os pacotes. Testes: `npm test`.

"""Separa músicas em voz, bateria, baixo e melodia. Fica ligado: lê um pedido JSON por linha e responde do mesmo jeito."""
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import torch
from demucs.apply import apply_model
from demucs.pretrained import get_model

SR = 44100
modelo = get_model("htdemucs").eval()
placa = "cuda" if torch.cuda.is_available() else "cpu"


def ler(arquivo):
    cmd = ["ffmpeg", "-v", "error", "-i", arquivo, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"]
    bruto = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, check=True).stdout
    return torch.from_numpy(np.frombuffer(bruto, np.float32).copy().reshape(-1, 2).T)


def gravar(som, arquivo):
    # grava ao lado e troca: se cair no meio, não sobra arquivo pela metade
    tmp = arquivo + ".tmp"
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", str(SR), "-i", "-",
           "-c:a", "aac", "-aac_coder", "fast", "-b:a", "192k", "-f", "mp4", tmp]
    subprocess.run(cmd, input=som.T.contiguous().numpy().tobytes(), check=True)
    os.replace(tmp, arquivo)


def passar(entrada, meia):
    # meia precisão é quase duas vezes mais rápida
    with torch.no_grad(), torch.autocast(placa, dtype=torch.float16, enabled=meia and placa == "cuda"):
        return apply_model(modelo, entrada[None], device=placa, shifts=0, overlap=0.15)[0].float().cpu()


def separar(arquivo, saidas):
    mix = ler(arquivo)
    media, desvio = mix.mean(), mix.std() + 1e-8
    entrada = (mix - media) / desvio
    for tentativa in range(4):
        partes = passar(entrada, meia=tentativa == 0)
        # a placa AMD às vezes devolve NaN ou lixo; partes boas somadas refazem a música
        if torch.isfinite(partes).all() and (partes.sum(0) - entrada).std() < 0.3:
            break
    else:
        raise RuntimeError("a placa de vídeo devolveu resultado inválido 4 vezes")
    partes = partes * desvio
    voz, bateria, baixo = (partes[modelo.sources.index(n)] for n in ("vocals", "drums", "bass"))
    # a melodia é o que sobra, então as quatro juntas devolvem a música original
    sons = {"voz": voz, "bateria": bateria, "baixo": baixo, "melodia": mix - voz - bateria - baixo}
    with ThreadPoolExecutor() as juntas:
        list(juntas.map(lambda nome: gravar(sons[nome], saidas[nome]), sons))


# a primeira passada prepara a placa e demora; melhor agora do que na primeira música
passar(torch.randn(2, SR * 10), meia=True)

for linha in sys.stdin:
    pedido = json.loads(linha)
    try:
        separar(pedido["arquivo"], pedido["saidas"])
        resposta = {"ok": True}
    except Exception as e:  # um arquivo ruim não derruba o separador
        resposta = {"ok": False, "erro": repr(e)}
    print(json.dumps(resposta), flush=True)

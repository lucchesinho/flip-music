"""Gera ia/modelo.onnx a partir dos pesos oficiais do htdemucs (Meta). Uso: python distribuir/exportar.py ia/modelo.onnx

O espectro (FFT) fica fora do modelo, no separar.mjs e no Separador.java: dentro dele gastaria 5 GB de memória.
Os pesos são guardados em meia precisão e voltam a 32 bits ao abrir.
"""
import sys

import torch
from demucs.pretrained import get_model
from torch.nn.utils import parametrize
from torch.onnx._internal.torchscript_exporter import onnx_proto_utils

N = 343980  # 7,8 s a 44,1 kHz
onnx_proto_utils._add_onnxscript_fn = lambda proto, _: proto  # só serve a operações próprias, que aqui não há, e pediria o pacote onnx
torch.backends.mha.set_fastpath_enabled(False)
modelo = get_model("htdemucs").models[0].eval()


class Cheia(torch.nn.Module):
    def forward(self, x):
        return x.float()


class Miolo(torch.nn.Module):
    """O forward do HTDemucs, recebendo o espectro pronto e devolvendo os dois ramos antes de somar."""

    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, mix, espectro):
        m = self.m
        guardado = {}
        m._spec = lambda x: x
        m._magnitude = lambda z: espectro
        m._mask = lambda z, x: x

        def ispec(z, length):
            guardado["freq"] = z
            return torch.zeros(1)

        m._ispec = ispec
        tempo = m(mix)  # com o ramo de frequência zerado, sobra o de tempo
        return tempo, guardado["freq"]


if __name__ == "__main__":
    mix = torch.randn(1, 2, N) * 0.1
    z = modelo._spec(mix)
    esp = modelo._magnitude(z)
    with torch.no_grad():
        certo = modelo(mix)
    ispec, mask = modelo._ispec, modelo._mask
    miolo = Miolo(modelo)
    with torch.no_grad():
        tempo, freq = miolo(mix, esp)
        assert (tempo + ispec(mask(z, freq), N) - certo).abs().max() < 1e-4
    for sub in list(modelo.modules()):
        for nome, p in list(sub.named_parameters(recurse=False)):
            if p.numel() > 4096:
                p.data = p.data.half()
                parametrize.register_parametrization(sub, nome, Cheia(), unsafe=True)
    with torch.no_grad():
        torch.onnx.export(miolo, (mix, esp), sys.argv[1], input_names=["mix", "espectro"], output_names=["tempo", "freq"],
                          opset_version=17, dynamo=False, do_constant_folding=False)
    print(tempo.shape, freq.shape)

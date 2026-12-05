# Modelo do celular: Open-Unmix umxhq (MIT; pesos oficiais do Zenodo, hash conferido) -> ia/celular.onnx.
# Uso: python distribuir/celular.py ia/celular.onnx  (precisa de torch, openunmix e onnxruntime)
import sys, torch
from openunmix import umxhq_spec, model as M
orig = torch.hub.load_state_dict_from_url
torch.hub.load_state_dict_from_url = lambda url, **k: orig(url, check_hash=True, **k)  # o nome do arquivo traz o começo do SHA-256
alvos = umxhq_spec(targets=["vocals", "drums", "bass", "other"])

import torch.nn.functional as F
def passo(self, x):  # o forward do OpenUnmix, mesmas contas, mas sem fixar o número de quadros
    x = x.permute(3, 0, 1, 2); mix = x
    x = x[..., : self.nb_bins] + self.input_mean
    x = x * self.input_scale
    x = torch.tanh(self.bn1(self.fc1(x.reshape(-1, 2 * self.nb_bins))).reshape(-1, 1, self.hidden_size))
    x = torch.cat([x, self.lstm(x)[0]], -1)
    x = F.relu(self.bn2(self.fc2(x.reshape(-1, x.shape[-1]))))
    x = self.bn3(self.fc3(x)).reshape(-1, 1, 2, self.nb_output_bins) * self.output_scale + self.output_mean
    return (F.relu(x) * mix).permute(1, 2, 3, 0)
M.OpenUnmix.forward = passo
class Mascara(torch.nn.Module):
    def __init__(s):
        super().__init__(); s.m = torch.nn.ModuleList(alvos.values())
    def forward(s, mag):  # (1,2,2049,T)
        v = torch.stack([m(mag) for m in s.m])  # (4,1,2,2049,T)
        return (v / (1e-10 + v.sum(0, keepdim=True)))[:, 0]  # (4,2,2049,T): voz, bateria, baixo, outros
m = Mascara().eval()
x = torch.rand(1, 2, 2049, 50)
torch.onnx.export(m, (x,), sys.argv[1] + ".tmp", input_names=["mag"], output_names=["mascara"],
                  dynamic_axes={"mag": {3: "T"}, "mascara": {3: "T"}}, opset_version=17, dynamo=False)
# pesos em int8: 4x menor e mais rápido no celular; a diferença para o fp32 é menor que a do próprio modelo entre um pedaço e outro
from onnxruntime.quantization import quantize_dynamic, QuantType
quantize_dynamic(sys.argv[1] + ".tmp", sys.argv[1], weight_type=QuantType.QInt8)
__import__("os").remove(sys.argv[1] + ".tmp")

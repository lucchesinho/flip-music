"""Desdobra os pesos do modelo.onnx de meia precisão para 32 bits, já no arquivo.
Uso: python distribuir/pesos32.py ia/modelo.onnx  (precisa do pacote onnx)

O exportar.py guarda os pesos pela metade, com um Cast para 32 bits; o ONNX Runtime não resolve
esse Cast ao abrir e o refaz a cada pedaço da música: assim o modelo fica o dobro do tamanho,
mas separa mais que o dobro de rápido.
"""
import os
import sys

import numpy as np
import onnx
from onnx import numpy_helper

arquivo = sys.argv[1]
m = onnx.load(arquivo)
g = m.graph
iniciais = {i.name: i for i in g.initializer}
for no in list(g.node):
    if no.op_type == "Cast" and no.input[0] in iniciais and no.attribute[0].i == onnx.TensorProto.FLOAT:
        g.initializer.append(numpy_helper.from_array(numpy_helper.to_array(iniciais[no.input[0]]).astype(np.float32), no.output[0]))
        g.node.remove(no)
usados = {n for no in g.node for n in no.input}
for i in [i for i in g.initializer if i.name not in usados]:
    g.initializer.remove(i)
assert not any(i.data_type == onnx.TensorProto.FLOAT16 for i in g.initializer), "sobrou peso em meia precisão"
onnx.save(m, arquivo + ".tmp")
os.replace(arquivo + ".tmp", arquivo)
print("ok", arquivo, os.path.getsize(arquivo) // 1_000_000, "MB")

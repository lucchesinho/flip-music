import { analisarRitmo, desenharOnda } from './ritmo.js';

// partes em 16 bits gastam metade da memória; a folga de 2x evita cortar picos
const FOLGA = 2;
function compactar(c, n) {
  const r = new Int16Array(n); // mesmo tamanho da música, com silêncio se faltar
  for (let i = Math.min(n, c.length); i--;) r[i] = Math.max(-32768, Math.min(32767, c[i] * 32768 / FOLGA));
  return r;
}

onmessage = ({ data: { L, R, sr, n } }) => {
  if (n) {
    const { picos } = desenharOnda(L, R, sr); // para as luzes reagirem a cada parte
    const p = { L: compactar(L, n), R: compactar(R, n), escala: FOLGA / 32768, picos };
    return postMessage(p, [p.L.buffer, p.R.buffer, picos.buffer]);
  }
  const r = { ...analisarRitmo(L, R, sr), ...desenharOnda(L, R, sr), L, R };
  postMessage(r, [L.buffer, R.buffer, r.picos.buffer, r.graves.buffer]);
};

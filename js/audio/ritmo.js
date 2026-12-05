// Análise da faixa: andamento, posição das batidas, volume médio e desenho da onda.
export const PICOS_POR_S = 150;
const QPS = 200; // quadros por segundo da envoltória

function envoltoria(L, R, sr) {
  const n = Math.floor(L.length / sr * QPS);
  const ataque = new Float32Array(n);
  const k = 1 - Math.exp(-2 * Math.PI * 150 / sr);
  let grave = 0, sg = 0, sa = 0, i = 0;
  const g = new Float32Array(n), a = new Float32Array(n);
  for (let q = 0; q < n; q++) {
    let eg = 0, ea = 0;
    const fim = Math.floor((q + 1) * sr / QPS), total = fim - i;
    for (; i < fim; i++) {
      const x = (L[i] + R[i]) / 2;
      grave += (x - grave) * k;
      eg += grave * grave;
      ea += (x - grave) * (x - grave);
    }
    sg += (Math.sqrt(eg / total) - sg) * 0.4;
    sa += (Math.sqrt(ea / total) - sa) * 0.4;
    g[q] = Math.log1p(40 * sg);
    a[q] = Math.log1p(40 * sa);
    if (q > 2) ataque[q] = Math.max(0, g[q] - g[q - 3]) + 0.35 * Math.max(0, a[q] - a[q - 3]);
  }
  return ataque;
}

/** Dobra a música inteira sobre um período: quanto mais concentrado, mais certo o período. */
function dobrar(env, periodo, casas = 64) {
  const h = new Float32Array(casas), passo = casas / periodo;
  for (let q = 0, f = 0; q < env.length; q++) {
    h[f | 0] += env[q];
    f += passo;
    if (f >= casas) f -= casas;
  }
  const s = h.map((v, i) => v + 0.6 * (h[(i + 1) % casas] + h[(i + casas - 1) % casas]));
  return { h: s, nota: s.reduce((t, v) => t + v * v, 0) };
}

// shortcut: supõe andamento fixo; banda ao vivo que acelera sai da grade. Grade variável se isso incomodar.
export function analisarRitmo(L, R, sr) {
  const env = envoltoria(L, R, sr);
  const media = env.reduce((t, v) => t + v, 0) / (env.length || 1);
  if (env.length < QPS * 4 || media < 1e-6) return { bpm: 120, inicio: 0 };

  const atrasoMax = Math.ceil(QPS * 60 / 70 * 4) + 1;
  const ac = new Float32Array(atrasoMax + 1);
  for (let d = 20; d <= atrasoMax; d++) {
    let s = 0;
    for (let q = d; q < env.length; q++) s += (env[q] - media) * (env[q - d] - media);
    ac[d] = s / (env.length - d);
  }
  const em = (x) => { const i = x | 0; return ac[i] + (ac[i + 1] - ac[i]) * (x - i); };
  let bpm = 120, melhor = -Infinity;
  for (let b = 70; b <= 180; b += 0.25) {
    const p = QPS * 60 / b;
    const nota = (em(p) + em(2 * p) + 0.5 * em(3 * p) + em(4 * p)) * Math.exp(-0.5 * (Math.log2(b / 118) / 0.7) ** 2);
    if (nota > melhor) { melhor = nota; bpm = b; }
  }

  const base = bpm;
  melhor = -Infinity;
  for (let r = -0.015; r <= 0.015; r += 0.0001) {
    const { nota } = dobrar(env, QPS * 60 / (base * (1 + r)));
    if (nota > melhor) { melhor = nota; bpm = base * (1 + r); }
  }
  // estúdio quase sempre grava em andamento inteiro
  if (Math.abs(bpm - Math.round(bpm)) < 0.04) bpm = Math.round(bpm);
  const { h } = dobrar(env, QPS * 60 / bpm);
  return { bpm, inicio: h.indexOf(Math.max(...h)) / h.length * 60 / bpm };
}

export function desenharOnda(L, R, sr) {
  const n = Math.ceil(L.length / sr * PICOS_POR_S);
  const picos = new Uint8Array(n), graves = new Uint8Array(n);
  const k = 1 - Math.exp(-2 * Math.PI * 180 / sr);
  let grave = 0, soma = 0, i = 0;
  for (let p = 0; p < n; p++) {
    let m = 0, mg = 0;
    for (const fim = Math.min(L.length, Math.floor((p + 1) * sr / PICOS_POR_S)); i < fim; i++) {
      const x = (L[i] + R[i]) / 2;
      grave += (x - grave) * k;
      soma += x * x;
      m = Math.max(m, Math.abs(x));
      mg = Math.max(mg, Math.abs(grave));
    }
    picos[p] = Math.min(255, m * 255);
    graves[p] = Math.min(255, mg * 255);
  }
  return { picos, graves, rms: Math.sqrt(soma / (L.length || 1)) };
}

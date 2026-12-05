// Separa sem Python: o Demucs (ia/modelo.onnx) roda na CPU e o espectro, que ficou fora do modelo, é feito aqui.
// Refaz o apply_model + _spec/_ispec do demucs (htdemucs, sem shifts). O teste compara com o Demucs de verdade.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { rename } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const SR = 44100, N = 343980, NFFT = 4096, HOP = 1024, F = NFFT / 2, T = Math.ceil(N / HOP);
const BORDA = HOP / 2 * 3; // o _spec do demucs começa 1,5 salto antes do pedaço
const SOBRA = 0.15; // sobreposição entre pedaços, a mesma do separar.py
const ESCALA = Math.sqrt(NFFT); // stft "normalized" do torch
const JANELA = Float64Array.from({ length: NFFT }, (_, n) => 0.5 - 0.5 * Math.cos(2 * Math.PI * n / NFFT));
const ENVELOPE = 1.5; // soma das janelas ao quadrado com salto de 1/4: constante no miolo

const BITS = Math.log2(NFFT);
const INVERTIDO = Uint16Array.from({ length: NFFT }, (_, i) => { let r = 0; for (let b = 0; b < BITS; b++) r |= ((i >> b) & 1) << (BITS - 1 - b); return r; });
const COS = Float64Array.from({ length: F }, (_, i) => Math.cos(2 * Math.PI * i / NFFT));
const SEN = Float64Array.from({ length: F }, (_, i) => Math.sin(2 * Math.PI * i / NFFT));

/** FFT complexa no lugar, tamanho NFFT. Sem a divisão por NFFT na volta. */
export function fft(re, im, volta = false) {
  for (let i = 0; i < NFFT; i++) {
    const j = INVERTIDO[i];
    if (j > i) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let tam = 2; tam <= NFFT; tam *= 2) {
    const meio = tam / 2, passo = NFFT / tam;
    for (let i = 0; i < NFFT; i += tam) {
      for (let k = 0; k < meio; k++) {
        const c = COS[k * passo], s = volta ? SEN[k * passo] : -SEN[k * passo], a = i + k, b = a + meio;
        const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}

/** O que o _spec + _magnitude do demucs entregam ao modelo: [1, 4, F, T], real e imaginário de cada lado. */
export function espectro(lados) {
  const saida = new Float32Array(4 * F * T), re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  lados.forEach((x, c) => {
    for (let f = 0; f < T; f++) {
      for (let n = 0; n < NFFT; n++) {
        const j = f * HOP - BORDA + n; // fora do pedaço, espelha (pad "reflect")
        re[n] = x[j < 0 ? -j : j >= N ? 2 * (N - 1) - j : j] * JANELA[n];
        im[n] = 0;
      }
      fft(re, im);
      for (let k = 0; k < F; k++) {
        saida[(2 * c * F + k) * T + f] = re[k] / ESCALA;
        saida[((2 * c + 1) * F + k) * T + f] = im[k] / ESCALA;
      }
    }
  });
  return saida;
}

/** O _mask + _ispec do demucs para uma fonte e um lado: volta do espectro [F, T] (real, imag) ao som. */
export function somDe(freq, base, saida) {
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT), acc = new Float64Array(N);
  for (let f = 0; f < T; f++) {
    for (let k = 0; k < F; k++) { re[k] = freq[base + k * T + f]; im[k] = freq[base + (F + k) * T + f]; }
    re[F] = im[F] = 0;
    for (let k = 1; k < F; k++) { re[NFFT - k] = re[k]; im[NFFT - k] = -im[k]; }
    fft(re, im, true);
    for (let n = 0; n < NFFT; n++) {
      const j = f * HOP - BORDA + n;
      if (j >= 0 && j < N) acc[j] += re[n] / NFFT * ESCALA * JANELA[n];
    }
  }
  for (let j = 0; j < N; j++) saida[j] += acc[j] / ENVELOPE;
}

let sessao = null;
/** Quanto da separação em andamento já foi, de 0 a 1; null sem nada separando. */
export let progresso = null;
async function abrirModelo() {
  const { default: ort } = await import('onnxruntime-node');
  return { ort, s: await ort.InferenceSession.create(fileURLToPath(new URL('modelo.onnx', import.meta.url)), {
    graphOptimizationLevel: 'all',
    intraOpNumThreads: Math.max(1, availableParallelism() - 2), // dois núcleos livres: o PC não trava enquanto separa
  }) };
}

/** Passa o modelo num pedaço de N amostras por lado. Devolve [fonte][lado] das fontes pedidas, já somando os dois ramos. */
async function passar(lados, fontes) {
  const { ort, s } = await (sessao ??= abrirModelo());
  const mix = new Float32Array(2 * N);
  mix.set(lados[0]); mix.set(lados[1], N);
  const r = await s.run({ mix: new ort.Tensor('float32', mix, [1, 2, N]), espectro: new ort.Tensor('float32', espectro(lados), [1, 4, F, T]) });
  const tempo = r.tempo.data, freq = r.freq.data;
  return fontes.map((fonte) => [0, 1].map((c) => {
    const som = tempo.slice((fonte * 2 + c) * N, (fonte * 2 + c + 1) * N);
    somDe(freq, (fonte * 4 + 2 * c) * F * T, som);
    return som;
  }));
}

/** O apply_model do demucs: pedaços de N com sobreposição, juntos com peso em triângulo. Ordem das fontes: bateria, baixo, outros, voz. */
export async function separarSom(lados, fontes = [0, 1, 2, 3]) {
  const L = lados[0].length, passo = Math.floor((1 - SOBRA) * N), meio = Math.floor(N / 2);
  const peso = Float32Array.from({ length: N }, (_, i) => (i < meio ? i + 1 : N - i) / Math.max(meio, N - meio));
  const saida = fontes.map(() => [new Float32Array(L), new Float32Array(L)]), soma = new Float32Array(L);
  for (let ini = 0; ini < L; ini += passo) {
    const tam = Math.min(N, L - ini), inicio = ini - Math.floor((N - tam) / 2); // pedaço curto vai centrado, com vizinhos em volta
    const pedaco = lados.map((x) => {
      const p = new Float32Array(N), de = Math.max(0, inicio), ate = Math.min(L, inicio + N);
      p.set(x.subarray(de, ate), de - inicio);
      return p;
    });
    progresso = ini / L;
    const r = await passar(pedaco, fontes), corte = Math.floor((N - tam) / 2);
    fontes.forEach((_, i) => [0, 1].forEach((c) => {
      const o = saida[i][c], v = r[i][c];
      for (let k = 0; k < tam; k++) o[ini + k] += v[corte + k] * peso[k];
    }));
    for (let k = 0; k < tam; k++) soma[ini + k] += peso[k];
  }
  for (const par of saida) for (const o of par) for (let k = 0; k < L; k++) o[k] /= soma[k];
  return saida;
}

function ffmpeg(args, entrada) {
  const p = spawn('ffmpeg', ['-v', 'error', ...args], { windowsHide: true, stdio: [entrada ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
  let erros = '';
  p.stderr.on('data', (d) => { erros = (erros + d).slice(-2000); });
  const fim = new Promise((ok, falha) => {
    p.on('error', () => falha(new Error('Não achei o ffmpeg.')));
    p.on('close', (c) => (c === 0 ? ok() : falha(new Error(`ffmpeg: ${erros}`))));
  });
  return { p, fim };
}

export async function ler(arquivo) {
  const { p, fim } = ffmpeg(['-i', arquivo, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-']);
  const partes = [];
  p.stdout.on('data', (d) => partes.push(d));
  await fim;
  let b = Buffer.concat(partes);
  if (b.byteOffset % 4) b = new Uint8Array(b); // Float32Array precisa começar alinhado
  const junto = new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 8) * 2);
  const lados = [new Float32Array(junto.length / 2), new Float32Array(junto.length / 2)];
  for (let i = 0; i < lados[0].length; i++) { lados[0][i] = junto[2 * i]; lados[1][i] = junto[2 * i + 1]; }
  return lados;
}

async function gravar(lados, arquivo) {
  // grava ao lado e troca: se cair no meio, não sobra arquivo pela metade
  const tmp = arquivo + '.tmp', { p, fim } = ffmpeg(['-y', '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-i', '-', '-c:a', 'aac', '-b:a', '192k', '-f', 'mp4', tmp], true);
  p.stdin.on('error', () => {}); // a queda do ffmpeg aparece no fim
  const BLOCO = 65536;
  for (let i = 0; i < lados[0].length; i += BLOCO) {
    const n = Math.min(BLOCO, lados[0].length - i), junto = new Float32Array(2 * n);
    for (let k = 0; k < n; k++) { junto[2 * k] = lados[0][i + k]; junto[2 * k + 1] = lados[1][i + k]; }
    if (!p.stdin.write(Buffer.from(junto.buffer))) await Promise.race([once(p.stdin, 'drain'), fim]);
  }
  p.stdin.end();
  await fim;
  await rename(tmp, arquivo);
}

/** Já deixa o modelo aberto, para a primeira música não esperar por isso. */
export function aquecer() { (sessao ??= abrirModelo()).catch((e) => { console.error(e); sessao = null; }); }

export async function separar(arquivo, saidas) {
  const mix = await ler(arquivo), L = mix[0].length;
  if (!L) throw new Error('arquivo sem som');
  if (L > 10 * 60 * SR) throw new Error('mais de 10 minutos'); // a memória não daria
  let soma = 0, soma2 = 0;
  for (const x of mix) for (const v of x) { soma += v; soma2 += v * v; }
  const media = soma / (2 * L), desvio = Math.sqrt(Math.max(0, soma2 / (2 * L) - media * media) * (2 * L) / (2 * L - 1)) + 1e-8;
  const entrada = mix.map((x) => x.map((v) => (v - media) / desvio));
  let bateria, baixo, voz;
  try { [bateria, baixo, voz] = await separarSom(entrada, [0, 1, 3]); } finally { progresso = null; }
  for (const par of [bateria, baixo, voz]) for (const x of par) for (let k = 0; k < L; k++) x[k] *= desvio;
  // a melodia é o que sobra, então as quatro juntas devolvem a música original
  const melodia = mix.map((x, c) => x.map((v, k) => v - voz[c][k] - bateria[c][k] - baixo[c][k]));
  const sons = { voz, bateria, baixo, melodia };
  for (const nome of Object.keys(sons)) await gravar(sons[nome], saidas[nome]);
}

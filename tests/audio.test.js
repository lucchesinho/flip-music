import test from 'node:test';
import assert from 'node:assert/strict';
import { analisarRitmo, desenharOnda, PICOS_POR_S } from '../js/audio/ritmo.js';
import { DIRECOES, EFEITOS, TRILHA, onde, valorEm } from '../js/config/aparelho.js';
import { limparLink } from '../servidor.mjs';

const SR = 44100;
function bateria(bpm, inicio, dur = 60) {
  const x = new Float32Array(SR * dur);
  const somar = (t, f) => { for (let i = Math.round(t * SR), j = 0; j < SR * 0.15 && i < x.length; i++, j++) x[i] += f(j / SR); };
  for (let b = 0, t = inicio; t < dur; t = inicio + ++b * 60 / bpm) {
    somar(t, (s) => 0.8 * Math.sin(2 * Math.PI * 55 * s) * Math.exp(-s * 25));
    somar(t + 30 / bpm, (s) => 0.15 * (Math.random() - 0.5) * Math.exp(-s * 60));
    if (b % 2) somar(t, (s) => 0.4 * (Math.random() - 0.5) * Math.exp(-s * 25));
  }
  return x;
}

for (const [bpm, inicio] of [[92.4, 0.31], [110, 0.05], [128, 0.2], [140, 0.4], [174, 0.1]]) {
  test(`acha ${bpm} bpm e o lugar da batida`, () => {
    const x = bateria(bpm, inicio), r = analisarRitmo(x, x, SR);
    const oitava = [0.5, 1, 2].find((o) => Math.abs(r.bpm * o - bpm) < 0.06);
    assert.ok(oitava, `achou ${r.bpm}`);
    const p = 60 / bpm, erro = ((r.inicio - inicio) % p + 1.5 * p) % p - p / 2;
    assert.ok(Math.abs(erro) < 0.025, `batida fora por ${erro}s`);
  });
}

test('silêncio e faixa curta não quebram', () => {
  const x = new Float32Array(SR * 10);
  assert.equal(analisarRitmo(x, x, SR).bpm, 120);
  assert.equal(analisarRitmo(x.subarray(0, 100), x.subarray(0, 100), SR).bpm, 120);
  assert.equal(desenharOnda(x, x, SR).picos.length, 10 * PICOS_POR_S);
});

test('links', () => {
  const alvo = 'https://www.youtube.com/watch?v=abc';
  for (const l of ['https://youtu.be/abc?si=1', 'https://music.youtube.com/watch?v=abc&list=x', 'https://m.youtube.com/shorts/abc']) assert.equal(limparLink(l), alvo);
  for (const l of ['file:///c:/x', '--exec calc', 'https://open.spotify.com/track/1']) assert.throws(() => limparLink(l));
  assert.equal(limparLink('arquivo:0123456789abcdef0123'), 'arquivo:0123456789abcdef0123');
  for (const l of ['arquivo:../x', 'arquivo:0123']) assert.throws(() => limparLink(l));
});

test('toca-discos: anda, repete o loop, gira para trás e para no fim', async () => {
  let Prato;
  Object.assign(globalThis, { sampleRate: SR, currentTime: 0, AudioWorkletProcessor: class { port = { postMessage() {} }; }, registerProcessor: (_, c) => { Prato = c; } });
  await import('../js/audio/prato.worklet.js');
  const p = new Prato(), L = Float32Array.from({ length: SR }, (_, i) => Math.sin(i / 20));
  const rodar = (s) => { let m = 0; for (let i = 0; i < s * SR / 128; i++) { const o = [new Float32Array(128), new Float32Array(128)]; p.process([], [o]); for (const v of o[0]) { assert.ok(Number.isFinite(v)); m = Math.max(m, Math.abs(v)); } } return m; };
  p.receber({ tipo: 'disco', L, R: L });
  p.receber({ tipo: 'tocar', pos: 0.1, t: 0 });
  assert.ok(rodar(0.1) > 0.5);
  assert.ok(Math.abs(p.pos / SR - 0.2) < 0.005);
  p.receber({ tipo: 'loop', loop: [0.2, 0.3] });
  rodar(1);
  assert.ok(p.pos / SR >= 0.199 && p.pos / SR <= 0.301);
  p.receber({ tipo: 'loop', loop: null });
  p.receber({ tipo: 'mao', pos: 0.05 });
  rodar(0.2);
  assert.ok(Math.abs(p.pos / SR - 0.05) < 0.001);
  assert.ok(rodar(0.05) < 0.01, 'disco segurado fica mudo');
  // partes: somadas dão a música, e a que está desligada some
  const meio = Int16Array.from(L, (v) => v * 8192), ler = () => p.ler('L', SR * 0.5);
  const inteira = ler();
  p.receber({ tipo: 'partes', partes: [0, 1].map(() => ({ L: meio, R: meio })), escala: 2 / 32768 });
  assert.ok(Math.abs(ler() - inteira) < 0.001);
  p.receber({ tipo: 'ganhos', ganhos: [1, 0] });
  rodar(0.1);
  assert.ok(Math.abs(ler() - inteira / 2) < 0.001);
  p.receber({ tipo: 'mao', pos: null });
  rodar(1.2);
  assert.equal(p.tocando, false);
  assert.equal(p.pos, SR);
});


test('toque: cada trilha no seu lugar, muda junto do centro e cheia na borda', () => {
  assert.equal(onde(0, 0), 'centro');
  assert.equal(onde(1.6, 1.6), null);
  DIRECOES.forEach(([dx, dz], i) => {
    const em = (r) => [dx * r, dz * r];
    assert.equal(onde(...em(1.6)), i);
    assert.equal(valorEm(i, ...em(TRILHA.inicio - 0.2)), 0);
    assert.equal(valorEm(i, ...em(TRILHA.fim + 0.2)), 1);
    assert.ok(Math.abs(valorEm(i, ...em((TRILHA.inicio + TRILHA.fim) / 2)) - 0.5) < 1e-9);
  });
  for (const e of EFEITOS) for (const v of [0, 0.25, 0.5, 1]) assert.ok(e.texto(v));
});

test('o espectro do separador na CPU vai e volta sem perder o som', async () => {
  const { espectro, somDe } = await import('../ia/cpu.mjs');
  const N = 343980, F = 2048, T = Math.ceil(N / 1024);
  const lados = [0, 1].map((c) => Float32Array.from({ length: N }, (_, i) => Math.sin(i * (0.01 + c * 0.003)) * 0.5));
  const esp = espectro(lados), volta = new Float32Array(N);
  somDe(esp, 2 * F * T, volta); // lado direito
  let erro = 0;
  // nas pontas o demucs também não fecha: faltam quadros ali, e o modelo compensa
  for (let k = 4096; k < N - 4096; k++) erro = Math.max(erro, Math.abs(volta[k] - lados[1][k]));
  assert.ok(erro < 1e-4, `erro ${erro}`);
});

test('controle pelo celular só aceita os comandos conhecidos', async () => {
  const { comandoValido, ARQUIVO } = await import('../controle.mjs');
  for (const f of ['index.html', 'js/main.js', 'lib/three.module.js', 'js/audio/analise.worker.js', 'css/estilo.css']) assert.ok(ARQUIVO.test(f), f);
  for (const f of ['servidor.mjs', 'musicas/discos.json', 'js/../servidor.mjs', 'js/..', '../x.js', 'js//a.js']) assert.ok(!ARQUIVO.test(f), f);
  assert.deepEqual(comandoValido({ tipo: 'volume', i: 2, v: 0.5, x: 1 }), { tipo: 'volume', i: 2, v: 0.5 });
  assert.deepEqual(comandoValido({ tipo: 'tocar', i: 9 }), { tipo: 'tocar' });
  assert.deepEqual(comandoValido({ tipo: 'ir', v: 0.5, i: 7 }), { tipo: 'ir', v: 0.5 });
  for (const c of [null, {}, { tipo: 'sair' }, { tipo: 'volume', i: 4, v: 0 }, { tipo: 'efeito', i: 0, v: 2 }, { tipo: 'volume', i: '0', v: 0 }, { tipo: 'efeito', i: 1, v: NaN }, { tipo: 'ir', v: 3 }]) assert.equal(comandoValido(c), null);
});

// Uma música por vez, dividida em quatro partes com volume próprio, mais filtro, eco, velocidade e loop.
import { LOOPS, PARTES, RITMO_MAX } from '../config/aparelho.js';
import { PICOS_POR_S } from './ritmo.js';

const VOLUME_ALVO = 0.17; // todas as músicas tocam com volume parecido

export async function criarTocador() {
  // 48 kHz fixos: placa de som em 96 kHz dobraria a memória sem ganho no que vem da internet
  const ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 });
  await ctx.audioWorklet.addModule('js/audio/prato.worklet.js');
  const no = new AudioWorkletNode(ctx, 'prato', { numberOfInputs: 0, outputChannelCount: [2] });
  const trim = new GainNode(ctx), corteAlto = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 20000, Q: 1 });
  const corteBaixo = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 10, Q: 1 }), geral = new GainNode(ctx);
  const limite = new DynamicsCompressorNode(ctx, { threshold: -4, knee: 2, ratio: 20, attack: 0.002, release: 0.12 });
  const eco = new GainNode(ctx, { gain: 0 }), atraso = new DelayNode(ctx, { maxDelayTime: 2, delayTime: 0.35 }), retorno = new GainNode(ctx, { gain: 0.3 });
  [no, trim, corteAlto, corteBaixo, geral, limite, new GainNode(ctx, { gain: 0.85 }), ctx.destination].reduce((a, b) => a.connect(b));
  corteBaixo.connect(eco).connect(atraso).connect(retorno).connect(atraso);
  atraso.connect(geral);
  const suave = (param, v) => param.setTargetAtTime(v, ctx.currentTime, 0.012);

  const t = {
    ctx, musica: null, partes: null, volumes: PARTES.map(() => 1), tocando: false, loop: 0,
  };
  let pos = 0, vel = 0, quando = 0, ritmo = 1, trecho = null, seq = 0;
  const enviar = (m, passar = []) => no.port.postMessage(m, passar);
  // saltos levam um número: respostas antigas do áudio não desfazem o que a página já mostrou
  const saltar = (m, p) => { enviar({ ...m, seq: ++seq }); pos = Math.max(0, Math.min(p, t.musica.duracao)); quando = ctx.currentTime; };
  no.port.onmessage = ({ data }) => { if (data.seq >= seq) { ({ pos, vel, t: quando } = data); t.tocando = data.tocando; } };
  const batida = () => 60 / t.musica.bpm;

  t.posicao = () => {
    const p = pos + vel * Math.max(0, Math.min(0.1, ctx.currentTime - quando));
    return trecho && t.tocando && p >= trecho[1] && pos < trecho[1] ? p - (trecho[1] - trecho[0]) : p;
  };
  t.tocar = () => {
    if (!t.musica) return;
    ctx.resume();
    if (t.tocando) { t.tocando = false; enviar({ tipo: 'parar', seq: ++seq }); return; }
    const p = t.posicao() >= t.musica.duracao - 0.05 ? 0 : t.posicao();
    saltar({ tipo: 'tocar', pos: p, t: ctx.currentTime }, p);
    t.tocando = true;
    vel = ritmo;
  };
  t.ir = (p) => {
    if (!t.musica) return;
    t.efeitos.loop(0);
    saltar({ tipo: 'ir', pos: p }, p);
  };
  t.volume = (i, v) => {
    t.volumes[i] = v;
    if (t.partes) enviar({ tipo: 'ganhos', ganhos: t.volumes.map((x) => x ** 1.6) });
  };
  /** Força do som da parte i neste instante, de 0 a 1, para as luzes. */
  t.nivel = (i) => (t.partes?.[i].picos[Math.floor(t.posicao() * PICOS_POR_S)] ?? 0) / (t.partes?.[i].maximo ?? 1);

  // cada efeito recebe a posição da trilha, de 0 a 1
  t.efeitos = {
    filtro(v) {
      const x = v * 2 - 1;
      suave(corteAlto.frequency, x < 0 ? 20000 * (150 / 20000) ** -x : 20000);
      suave(corteBaixo.frequency, x > 0 ? 20 * 300 ** x : 10);
    },
    ritmo(v) {
      ritmo = 1 + (v * 2 - 1) * RITMO_MAX;
      enviar({ tipo: 'ritmo', ritmo });
      if (t.musica) suave(atraso.delayTime, Math.min(1.9, 0.75 * batida() / ritmo));
    },
    eco(v) { suave(eco.gain, v * 0.8); suave(retorno.gain, 0.3 + v * 0.35); },
    loop(v) {
      const n = LOOPS[Math.round(v * (LOOPS.length - 1))];
      if (!t.musica || n === t.loop) return;
      const { inicio } = t.musica, ini = trecho?.[0] ?? Math.max(0, inicio + Math.floor((t.posicao() - inicio) / batida()) * batida());
      trecho = n ? [ini, ini + n * batida()] : null;
      t.loop = n;
      enviar({ tipo: 'loop', loop: trecho });
    },
  };

  /** Lê e analisa um arquivo; com "n", só o compacta com esse número de amostras. */
  async function abrir(arquivo, n) {
    const r = await fetch(arquivo);
    if (!r.ok) throw new Error('O arquivo da música sumiu da pasta.');
    const som = await ctx.decodeAudioData(await r.arrayBuffer()).catch(() => { throw new Error('Não consegui ler esse áudio.'); });
    const L = som.getChannelData(0).slice(), R = som.getChannelData(Math.min(1, som.numberOfChannels - 1)).slice();
    const dado = await new Promise((ok, falha) => {
      const w = new Worker('js/audio/analise.worker.js', { type: 'module' });
      w.onmessage = ({ data }) => { w.terminate(); ok(data); };
      w.onerror = () => { w.terminate(); falha(new Error('Não consegui analisar essa música.')); };
      w.postMessage({ L, R, sr: som.sampleRate, n }, [L.buffer, R.buffer]);
    });
    return { ...dado, duracao: som.duration };
  }
  /** valeAinda: evita que uma música pedida antes tome o lugar de outra pedida depois. */
  t.porMusica = async (info, valeAinda) => {
    const a = await abrir(info.arquivo);
    if (!valeAinda()) return;
    t.efeitos.loop(0);
    t.musica = { ...info, duracao: a.duracao, amostras: a.L.length, bpm: a.bpm, inicio: a.inicio };
    t.partes = null;
    trim.gain.value = Math.max(0.3, Math.min(2.5, VOLUME_ALVO / (a.rms || 1)));
    enviar({ tipo: 'disco', L: a.L, R: a.R, seq: ++seq }, [a.L.buffer, a.R.buffer]);
    t.tocando = false;
    vel = 0;
    saltar({ tipo: 'ir', pos: 0 }, 0);
    suave(atraso.delayTime, Math.min(1.9, 0.75 * batida() / ritmo));
  };
  /** Troca a música inteira pelas partes separadas, sem parar de tocar. */
  t.porPartes = async (arquivos, valeAinda) => {
    const partes = [];
    for (const { id } of PARTES) {
      partes.push(await abrir(arquivos[id], t.musica.amostras));
      if (!valeAinda()) return;
    }
    enviar({ tipo: 'partes', partes: partes.map(({ L, R }) => ({ L, R })), escala: partes[0].escala }, partes.flatMap(({ L, R }) => [L.buffer, R.buffer]));
    t.partes = partes.map(({ picos }) => ({ picos, maximo: picos.reduce((m, v) => Math.max(m, v), 12) }));
    t.volume(0, t.volumes[0]);
  };
  return t;
}

// Toca-discos: lê a faixa em qualquer velocidade, para frente ou para trás.
const FADE = 256; // amostras de transição a cada salto, contra estalos
const FREIO = 0.1; // s, quanto o prato demora a parar
const GANHO = 0.006; // s, para mudar o volume das partes sem estalo
const MAO = 0.009; // s, suavização do movimento da mão

class Prato extends AudioWorkletProcessor {
  constructor() {
    super();
    Object.assign(this, { partes: null, escala: 1, n: 0, pos: 0, vel: 0, ritmo: 1, tocando: false, mao: null, suave: 0, loop: null, antiga: 0, fade: 0, seq: 0, quadro: 0 });
    this.port.onmessage = ({ data }) => this.receber(data);
  }

  receber(m) {
    if (m.seq) this.seq = m.seq;
    switch (m.tipo) {
      case 'disco': Object.assign(this, { partes: [{ L: m.L, R: m.R, g: 1, alvo: 1 }], escala: 1, n: m.L.length, pos: 0, vel: 0, tocando: false, mao: null, loop: null, fade: 0 }); break;
      // troca a música inteira pelas partes dela, sem mexer na posição
      case 'partes': this.partes = m.partes.map((p) => ({ ...p, g: 1, alvo: 1 })); this.escala = m.escala; break;
      case 'ganhos': m.ganhos.forEach((g, i) => { if (this.partes?.[i]) this.partes[i].alvo = g; }); break;
      // "t" é o instante em que a página calculou a posição: desconta o atraso da mensagem
      case 'tocar':
        this.saltar((m.pos + (currentTime - m.t) * this.ritmo) * sampleRate);
        this.tocando = true;
        this.vel = this.ritmo;
        break;
      case 'parar': this.tocando = false; if (m.seco) { this.saltar(this.pos); this.vel = 0; } break;
      case 'ir': this.saltar(m.pos * sampleRate); break;
      case 'mover': this.saltar(this.pos + m.delta * sampleRate); break;
      case 'ritmo': this.ritmo = m.ritmo; break;
      case 'loop': this.loop = m.loop && m.loop.map((s) => s * sampleRate); break;
      case 'mao':
        if (m.pos === null) { this.mao = null; break; }
        if (this.mao === null) this.suave = this.pos;
        this.mao = this.limitar(m.pos * sampleRate);
        break;
    }
    this.avisar();
  }

  limitar(p) { return Math.max(0, Math.min(this.n, p)); }

  saltar(p) {
    this.antiga = this.pos;
    this.velAntiga = this.vel;
    this.fade = FADE;
    this.pos = this.limitar(p);
  }

  ler(lado, p) {
    const i = Math.floor(p);
    if (i < 1 || i + 2 >= this.n) return 0;
    const f = p - i;
    let s = 0;
    for (const parte of this.partes) {
      if (parte.g < 1e-4) continue;
      const c = parte[lado], a = c[i - 1], b = c[i], d = c[i + 1], e = c[i + 2];
      s += parte.g * (b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a))));
    }
    return s * this.escala;
  }

  avisar() {
    this.port.postMessage({ pos: this.pos / sampleRate, vel: this.vel, tocando: this.tocando, t: currentTime, seq: this.seq });
  }

  process(_, [[esq, dir]]) {
    if (!this.partes) return true;
    const kMao = 1 - Math.exp(-1 / (MAO * sampleRate)), kFreio = 1 - Math.exp(-1 / (FREIO * sampleRate));
    if (this.vel === 0 && !this.tocando && this.mao === null && !this.fade) return true;
    const kGanho = 1 - Math.exp(-1 / (GANHO * sampleRate));
    for (let i = 0; i < esq.length; i++) {
      for (const p of this.partes) p.g += (p.alvo - p.g) * kGanho;
      if (this.mao !== null) {
        this.suave += (this.mao - this.suave) * kMao;
        const passo = (this.suave - this.pos) * kMao;
        this.vel = Math.abs(passo) < 1e-5 ? 0 : passo;
        this.pos += passo;
      } else if (this.tocando) {
        this.vel = this.ritmo;
        this.pos += this.vel;
      } else {
        this.vel -= this.vel * kFreio;
        if (Math.abs(this.vel) < 0.002) this.vel = 0;
        this.pos = this.limitar(this.pos + this.vel);
      }
      if (this.loop && this.mao === null && this.tocando && this.pos >= this.loop[1]) this.saltar(this.pos - (this.loop[1] - this.loop[0]));
      if (this.pos >= this.n && this.mao === null) { this.pos = this.n; this.vel = 0; this.tocando = false; }
      const g = Math.min(1, Math.abs(this.vel) * 12); // disco parado não solta som
      let l = this.ler('L', this.pos) * g, r = this.ler('R', this.pos) * g;
      if (this.fade) {
        const f = this.fade-- / FADE, ga = Math.min(1, Math.abs(this.velAntiga) * 12) * f;
        l = l * (1 - f) + this.ler('L', this.antiga) * ga;
        r = r * (1 - f) + this.ler('R', this.antiga) * ga;
        this.antiga += this.velAntiga;
      }
      esq[i] = l;
      dir[i] = r;
    }
    if (++this.quadro % 6 === 0 || this.vel === 0) this.avisar();
    return true;
  }
}
registerProcessor('prato', Prato);

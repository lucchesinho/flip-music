// O Flip Music em 2D com cara de relevo: plástico bege de PC dos anos 90, tampa com tela de tubo e o play,
// e as quatro trilhas como sliders de LED. Em pé no celular; aberto de lado em tela deitada (PC).
// Só redesenha quando alguma luz muda.
import { DIRECOES, TRILHA } from '../config/aparelho.js';

const TINTA = '#4d4636'; // contorno do plástico
const LONGE = { x: 99, z: 99 }; // fora de qualquer trilha: onde() devolve null

export function criarCena(canvas, rodape) {
  const g = canvas.getContext('2d');
  const cores = DIRECOES.map(() => '#fff'), forcas = new Float32Array(4 * TRILHA.luzes);
  let centro = 0, sujo = true;
  // medidas na tela, refeitas em ajustar(): W é a largura da tampa e do corpo
  let W = 1, esq = 0, topo = 0, tampa = 0, corpoX = 0, base = 0, cima = 0, baixo = 0, play = [0, 0], deitado = false;
  const coluna = (i) => corpoX + W * (0.17 + i * 0.22);
  const NOMES = 56; // altura dos nomes embaixo dos sliders

  function ajustar() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const alto = 50, livre = Math.max(h * 0.4, h - rodape.offsetHeight - 20) - alto - NOMES; // alto: o título
    deitado = w > h && w >= 700;
    if (deitado) {
      // tampa à esquerda, corpo à direita
      W = Math.min(w * 0.9 / 2.08, livre / 0.92, 460);
      esq = (w - 2.08 * W) / 2;
      corpoX = esq + 1.08 * W;
      base = alto + (livre - 0.92 * W) / 2;
      topo = base + 0.1 * W;
    } else {
      W = Math.min(w * 0.86, livre / 1.7, 420);
      esq = corpoX = (w - W) / 2;
      topo = alto + (livre - 1.7 * W) / 2;
      base = topo + 0.78 * W;
    }
    tampa = topo + 0.72 * W;
    cima = base + 0.1 * W; // valor 1 das trilhas
    baixo = base + 0.76 * W; // valor 0
    play = [esq + W / 2, topo + 0.6 * W];
    sujo = true;
  }
  const olheiro = new ResizeObserver(ajustar);
  olheiro.observe(canvas);
  olheiro.observe(rodape);
  ajustar();

  const degrade = (y0, y1, paradas) => { const d = g.createLinearGradient(0, y0, 0, y1); paradas.forEach(([p, c]) => d.addColorStop(p, c)); return d; };
  const bola = (x, y, r, cor) => { g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fillStyle = cor; g.fill(); };
  /** Peça de plástico com relevo: sombra embaixo, luz na borda de cima, escuro na de baixo. */
  function plastico(x, y, w, h, r, claro = '#efe9d8', escuro = '#c9bfa5') {
    g.beginPath();
    g.roundRect(x + 2, y + 6, w, h, r);
    g.fillStyle = '#0000004d';
    g.fill();
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fillStyle = degrade(y, y + h, [[0, claro], [1, escuro]]);
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = TINTA;
    g.stroke();
    g.beginPath();
    g.roundRect(x + 3, y + 3, w - 6, h - 6, Math.max(0, r - 3));
    g.strokeStyle = degrade(y, y + h, [[0, '#ffffffcc'], [0.5, '#ffffff00'], [1, '#00000033']]);
    g.lineWidth = 3;
    g.stroke();
  }
  /** Buraco no plástico: escuro em cima, luz embaixo. */
  function vao(x, y, w, h, r, fundo) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fillStyle = fundo;
    g.fill();
    g.strokeStyle = degrade(y, y + h, [[0, '#00000066'], [1, '#ffffffaa']]);
    g.lineWidth = 2.5;
    g.stroke();
  }

  function desenhar() {
    const { clientWidth: w, clientHeight: h } = canvas;
    g.fillStyle = degrade(0, h, [[0, '#2b2620'], [1, '#4a4036']]);
    g.fillRect(0, 0, w, h);
    // tampa com a tela de tubo
    plastico(esq, topo, W, tampa - topo, W * 0.07);
    const tx = esq + W * 0.08, ty = topo + W * 0.06, tw = W * 0.84, th = W * 0.38;
    vao(tx - 5, ty - 5, tw + 10, th + 10, W * 0.04, '#bdb49b');
    g.beginPath();
    g.roundRect(tx, ty, tw, th, W * 0.03);
    g.fillStyle = degrade(ty, ty + th, [[0, '#3b5468'], [1, '#1b2531']]);
    g.fill();
    g.fillStyle = '#b9e3ff';
    g.font = `600 ${Math.round(W * 0.045)}px monospace`;
    g.fillText('FLIP MUSIC', tx + W * 0.03, ty + W * 0.065);
    // na tela, uma barrinha por trilha, do tamanho do que está aceso
    DIRECOES.forEach((_, i) => {
      let soma = 0;
      for (let k = 0; k < TRILHA.luzes; k++) soma += Math.min(1, forcas[i * TRILHA.luzes + k]);
      const bh = (th - W * 0.12) * soma / TRILHA.luzes, bw = tw / 4 - W * 0.05;
      g.fillStyle = cores[i];
      if (bh > 0.5) g.fillRect(tx + W * 0.03 + i * tw / 4, ty + th - W * 0.03 - bh, bw, bh);
    });
    // linhas de tubo e o reflexo do vidro
    g.fillStyle = '#00000026';
    for (let y = ty; y < ty + th; y += 3) g.fillRect(tx, y, tw, 1);
    g.fillStyle = degrade(ty, ty + th, [[0, '#ffffff22'], [0.4, '#ffffff00']]);
    g.fillRect(tx, ty, tw, th);
    // marca em baixo relevo e o vão do play, cujo anel acende na batida (o botão é o #tocar da página)
    vao(play[0] - W * 0.12, play[1] - W * 0.065, W * 0.24, W * 0.13, W * 0.065, '#a39a82');
    g.globalAlpha = Math.min(1, centro * 1.3);
    bola(esq + W * 0.9, topo + W * 0.6, W * 0.022, '#ff5a3c');
    g.globalAlpha = 1;
    // dobradiça
    if (deitado) plastico(esq + W * 0.995, topo + W * 0.1, W * 0.09, W * 0.52, W * 0.035, '#bdb49b', '#8f8670');
    else plastico(esq + W * 0.12, tampa - W * 0.005, W * 0.76, W * 0.07, W * 0.035, '#bdb49b', '#8f8670');
    // corpo de baixo com os quatro sliders de LED
    plastico(corpoX, base, W, W * 0.92, W * 0.07);
    for (let k = 0; k < 9; k++) bola(corpoX + W * (0.06 + (k % 3) * 0.025), base + W * (0.82 + Math.floor(k / 3) * 0.025), W * 0.007, '#6d6656');
    g.font = `700 ${Math.round(W * 0.042)}px Georgia, serif`;
    g.textAlign = 'right';
    g.fillStyle = '#ffffffaa';
    g.fillText('FLIP MUSIC', corpoX + W * 0.94 + 1, base + W * 0.875 + 1);
    g.fillStyle = '#7a7160';
    g.fillText('FLIP MUSIC', corpoX + W * 0.94, base + W * 0.875);
    g.textAlign = 'start';
    DIRECOES.forEach((_, i) => {
      const x = coluna(i), lw = W * 0.1;
      vao(x - lw / 2, cima - lw / 2, lw, baixo - cima + lw, lw / 2, '#5a5446');
      for (let k = 0; k < TRILHA.luzes; k++) {
        const f = Math.min(1, forcas[i * TRILHA.luzes + k]), y = baixo - (baixo - cima) * k / (TRILHA.luzes - 1);
        bola(x, y, W * 0.03, '#2e2a22');
        if (f < 0.02) continue;
        g.globalAlpha = f * 0.35;
        bola(x, y, W * 0.06, cores[i]);
        g.globalAlpha = Math.min(1, f * 1.4);
        bola(x, y, W * 0.026, cores[i]);
        bola(x - W * 0.008, y - W * 0.009, W * 0.008, '#ffffffcc'); // brilho do LED
        g.globalAlpha = 1;
      }
    });
  }

  // muda pouco a pouco: só redesenha quando a diferença aparece na tela
  const mudar = (antigo, novo) => { if (Math.abs(antigo - novo) <= 0.03) return antigo; sujo = true; return novo; };
  return {
    aparelho: {
      pintar(i, cor) { if (cores[i] !== cor) { cores[i] = cor; sujo = true; } },
      acender(i, k, f) { const n = i * TRILHA.luzes + k; forcas[n] = mudar(forcas[n], f); },
      centro(f) { centro = mudar(centro, f); },
    },
    /**
     * Converte o dedo para o ponto equivalente no disco do PC, para os controles de sempre
     * (onde() e valorEm()) funcionarem: slider i de baixo (0) para cima (1) vira a trilha i do centro para a borda.
     */
    tocado(x, y) {
      const r = canvas.getBoundingClientRect(), px = x - r.left, py = y - r.top;
      if (Math.hypot(px - play[0], py - play[1]) < W * 0.13) return { x: 0, z: 0 };
      const i = DIRECOES.findIndex((_, i) => Math.abs(px - coluna(i)) < W * 0.1);
      if (i < 0 || py < cima - W * 0.08 || py > baixo + W * 0.08) return LONGE;
      const t = (baixo - py) / (baixo - cima), d = TRILHA.inicio + (TRILHA.fim - TRILHA.inicio) * t, [dx, dz] = DIRECOES[i];
      return { x: dx * d, z: dz * d };
    },
    /** Sem trilha, o play; com trilha, embaixo do slider dela. */
    naTela(i) {
      const r = canvas.getBoundingClientRect();
      if (i === undefined) return [r.left + play[0], r.top + play[1]];
      // os nomes se abrem um pouco além das colunas: "Velocidade" é comprido
      const meio = corpoX + W / 2, passo = Math.max(W * 0.22, matchMedia('(pointer: coarse)').matches ? 88 : 112);
      return [r.left + meio + (i - 1.5) * passo, r.top + base + W * 0.92 + NOMES / 2 + 4];
    },
    olhar() {},
    quadro() { if (sujo) { sujo = false; desenhar(); } },
  };
}

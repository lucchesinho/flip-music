// Controle pelo celular (uso pessoal): só existe quando o servidor foi aberto com --controle.
import { EFEITOS } from '../config/aparelho.js';

/** No PC: obedece o celular e conta para ele como está tudo. */
export async function ligarRemoto(controles) {
  const r = await fetch('/api/controle').catch(() => null);
  if (!r?.ok) return;
  const eventos = new EventSource('/api/controle/eventos');
  let antes = '';
  const relogio = setInterval(() => {
    const s = JSON.stringify(controles.estado());
    if (s === antes) return;
    antes = s;
    fetch('/api/controle/estado', { method: 'POST', body: s }).catch(() => {});
  }, 250);
  eventos.onmessage = (e) => {
    const c = JSON.parse(e.data);
    if (c.tipo !== 'saia') return controles.aplicar(c);
    eventos.close(); // outra janela do Lucchese Stem assumiu o controle
    clearInterval(relogio);
  };
}

/**
 * No celular: finge ser o tocador para os controles de sempre, mas manda tudo para o PC
 * e mostra o que o PC conta. Os caminhos são relativos ao link com o código.
 */
export function criarTocadorRemoto() {
  const fila = new Map();
  let indo = false, mexido = 0, desde = performance.now(), base = 0;
  // só o último valor de cada trilha importa: com o dedo deslizando, não empilha pedidos
  async function mandar(c) {
    mexido = performance.now();
    fila.set(c.tipo + (c.i ?? ''), c);
    if (indo) return;
    indo = true;
    while (fila.size) {
      const [k, v] = fila.entries().next().value;
      fila.delete(k);
      await fetch('comando', { method: 'POST', body: JSON.stringify(v) }).catch(() => {});
    }
    indo = false;
  }
  const t = {
    ctx: { resume() {} }, musica: null, partes: null, volumes: [1, 1, 1, 1], tocando: false, loop: 0,
    separando: false, carregando: false, erroPartes: null,
    volume(i, v) { t.volumes[i] = v; mandar({ tipo: 'volume', i, v }); },
    efeitos: Object.fromEntries(EFEITOS.map((e, i) => [e.id, (v) => mandar({ tipo: 'efeito', i, v })])),
    tocar() { t.tocando = !t.tocando; desde = performance.now(); mandar({ tipo: 'tocar' }); },
    ir(s) { base = s; desde = performance.now(); if (t.musica) mandar({ tipo: 'ir', v: Math.min(1, Math.max(0, s / t.musica.duracao)) }); },
    // shortcut: sem a velocidade do PC, a posição entre uma notícia e outra anda em ritmo normal
    posicao: () => Math.min(t.musica?.duracao ?? 0, base + (t.tocando ? (performance.now() - desde) / 1000 : 0)),
    nivel: () => 0.4, // shortcut: as luzes não seguem o som da música no celular
    /** Começa a perguntar ao PC como estão as coisas. */
    ligar(controles) {
      const perguntar = async () => {
        try {
          const e = await (await fetch('estado', { cache: 'no-store' })).json();
          Object.assign(t, { tocando: e.tocando, loop: e.loop, separando: e.separando, carregando: e.carregando, partes: e.prontas || null });
          t.erroPartes = e.prontas ? null : 'Ainda estou separando essa música no PC.';
          if (JSON.stringify(e.musica) !== JSON.stringify(t.musica)) t.musica = e.musica;
          base = e.pos;
          desde = performance.now();
          // enquanto o dedo mexe, vale o que está na tela
          if (performance.now() - mexido > 1200) {
            if (e.volumes) t.volumes = e.volumes;
            if (e.efeitos) controles.mostrar(e.efeitos);
          }
        } catch { /* o PC some e volta: tenta de novo */ }
        setTimeout(perguntar, 400);
      };
      perguntar();
    },
  };
  return t;
}

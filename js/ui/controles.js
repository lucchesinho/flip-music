// Toque nas trilhas, nomes em volta do aparelho, teclado e luzes.
import { DIRECOES, EFEITOS, LOOPS, PARTES, TRILHA, onde, valorEm } from '../config/aparelho.js';

const $ = (id) => document.getElementById(id);
const pct = (v) => (v ? `${Math.round(v * 100)}%` : 'mudo');

export function criarControles({ canvas, cena, tocador, avisar }) {
  const efeitos = EFEITOS.map((e) => e.padrao), { aparelho } = cena;
  let modo = 'partes', antesDoSolo = null;
  const trilhas = () => (modo === 'partes' ? PARTES : EFEITOS);
  const valor = (i) => (modo === 'partes' ? tocador.volumes[i] : efeitos[i]);

  function definir(i, v) {
    if (modo === 'partes') {
      if (!tocador.partes) return avisar(!tocador.musica ? 'Escolha uma música primeiro.' : tocador.erroPartes ?? 'Ainda estou separando essa música.');
      antesDoSolo = null;
      tocador.volume(i, v < 0.04 ? 0 : v > 0.96 ? 1 : v);
    } else {
      const { id, passos, padrao } = EFEITOS[i];
      if (id === 'loop' && !tocador.musica) return avisar('Escolha uma música primeiro.');
      if (passos) v = Math.round(v * passos) / passos;
      if (padrao === 0.5 && Math.abs(v - 0.5) < 0.04) v = 0.5; // encaixe no meio
      efeitos[i] = v;
      tocador.efeitos[id](v);
    }
    escrever();
  }
  /** Nome da parte: só ela, ou todas de volta. Nome do efeito: volta ao normal. */
  function clicarNome(i) {
    if (modo === 'efeitos') return definir(i, EFEITOS[i].padrao);
    if (!tocador.partes) return definir(i, 1);
    const sozinha = antesDoSolo?.i === i, guardados = antesDoSolo?.volumes ?? [...tocador.volumes];
    PARTES.forEach((_, j) => tocador.volume(j, sozinha ? guardados[j] : Number(j === i)));
    antesDoSolo = sozinha ? null : { i, volumes: guardados };
    escrever();
  }

  const nomes = DIRECOES.map((_, i) => {
    const caixa = document.createElement('div'), nome = document.createElement('button'), barra = document.createElement('input'), texto = document.createElement('span'), teclas = document.createElement('small');
    caixa.className = 'nome';
    nome.type = 'button';
    nome.onclick = () => clicarNome(i);
    Object.assign(barra, { type: 'range', className: 'oculto', min: 0, max: 1, step: 0.05, oninput: () => definir(i, +barra.value) });
    teclas.className = 'teclas';
    teclas.setAttribute('aria-hidden', 'true'); // já está no "Como usar"
    caixa.append(nome, texto, teclas, barra);
    $('nomes').append(caixa);
    return { caixa, nome, barra, texto, teclas };
  });
  function escrever() {
    nomes.forEach(({ caixa, nome, barra, texto, teclas }, i) => {
      const t = trilhas()[i], v = valor(i), dito = modo === 'partes' ? pct(v) : t.texto(v);
      nome.textContent = t.nome;
      const k = (modo === 'partes' ? 0 : 4) + i;
      teclas.innerHTML = `<kbd>${'QWERTYUI'[k]}</kbd>+ <kbd>${'ASDFGHJK'[k]}</kbd>−`;
      nome.title = modo === 'partes' ? `Ouvir só ${t.nome.toLowerCase()}, ou tudo de novo` : 'Voltar ao normal';
      texto.textContent = dito;
      barra.step = t.passos ? 1 / t.passos : 0.05;
      barra.value = v;
      barra.setAttribute('aria-label', t.nome);
      barra.setAttribute('aria-valuetext', dito);
      caixa.classList.toggle('sozinha', modo === 'partes' && antesDoSolo?.i === i);
      aparelho.pintar(i, t.cor);
    });
    for (const b of document.querySelectorAll('[data-modo]')) b.setAttribute('aria-pressed', b.dataset.modo === modo);
  }
  function trocarModo(m) { modo = m; escrever(); }
  for (const b of document.querySelectorAll('[data-modo]')) b.onclick = () => trocarModo(b.dataset.modo);
  function tocar() {
    if (!tocador.musica) return avisar('Escolha uma música primeiro.');
    tocador.tocar();
  }
  $('tocar').onclick = tocar;
  $('zerar').onclick = () => {
    EFEITOS.forEach((e, i) => { efeitos[i] = e.padrao; tocador.efeitos[e.id](e.padrao); });
    PARTES.forEach((_, i) => tocador.volume(i, 1));
    antesDoSolo = null;
    escrever();
    avisar('Tudo de volta ao normal.');
  };

  // um dedo por trilha: dá para mexer em várias ao mesmo tempo
  const dedos = new Map();
  const mexer = (i, e) => { const p = cena.tocado(e.clientX, e.clientY); if (p) definir(i, valorEm(i, p.x, p.z)); };
  canvas.addEventListener('pointerdown', (e) => {
    const p = e.button === 0 && cena.tocado(e.clientX, e.clientY), lugar = p ? onde(p.x, p.z) : null;
    if (lugar === null) return;
    if (lugar === 'centro') return tocar();
    canvas.setPointerCapture(e.pointerId);
    dedos.set(e.pointerId, lugar);
    mexer(lugar, e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dedos.has(e.pointerId)) return mexer(dedos.get(e.pointerId), e);
    const p = cena.tocado(e.clientX, e.clientY);
    canvas.style.cursor = p && onde(p.x, p.z) !== null ? 'pointer' : '';
  });
  canvas.addEventListener('lostpointercapture', (e) => dedos.delete(e.pointerId));
  addEventListener('pointermove', (e) => { if (!e.buttons && e.pointerType === 'mouse') cena.olhar(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1); });

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.target.type === 'search' || document.querySelector('dialog[open]')) return;
    const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
    // uma coluna do teclado por trilha, de cima sobe e de baixo desce: Q/A a R/F nas partes, T/G a I/K nos efeitos
    const sobe = 'QWERTYUI'.indexOf(e.code.slice(3)), desce = 'ASDFGHJK'.indexOf(e.code.slice(3)), n = e.code.startsWith('Key') ? Math.max(sobe, desce) : -1;
    if (n >= 0) {
      const d = n % 4, { luzes } = TRILHA;
      trocarModo(n < 4 ? 'partes' : 'efeitos');
      const v = valor(d) * luzes;
      definir(d, Math.max(0, Math.min(luzes, sobe >= 0 ? Math.floor(v + 0.001) + 1 : Math.ceil(v - 0.001) - 1)) / luzes);
    }
    else if (i >= 0) { if (modo !== 'partes') trocarModo('partes'); definir(i, tocador.volumes[i] ? 0 : 1); }
    else if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); tocar(); }
  });

  const linha = $('linha'), relogio = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  linha.oninput = () => { if (tocador.musica) tocador.ir(linha.value * tocador.musica.duracao); };
  let mostrado = '', tocando = null, musica = null;
  escrever();

  return {
    /** Pedido do controle pelo celular: volume ou efeito de uma trilha, tocar, pular ou zerar. */
    aplicar({ tipo, i, v }) {
      if (tipo === 'tocar') return tocar();
      if (tipo === 'ir') return tocador.musica && tocador.ir(v * tocador.musica.duracao);
      if (tipo === 'zerar') return $('zerar').click();
      trocarModo(tipo === 'volume' ? 'partes' : 'efeitos');
      definir(i, v);
    },
    /** O que o celular mostra. */
    estado: () => {
      const m = tocador.musica;
      return {
        musica: m && { titulo: m.titulo, artista: m.artista, duracao: m.duracao, bpm: m.bpm, inicio: m.inicio },
        pos: m ? Math.round(tocador.posicao() * 10) / 10 : 0, tocando: tocador.tocando, loop: tocador.loop,
        separando: !!tocador.separando, carregando: !!tocador.carregando, prontas: !!tocador.partes,
        volumes: tocador.volumes, efeitos,
      };
    },
    /** No celular: mostra os efeitos como estão no PC. */
    mostrar(valores) {
      if (valores.every((v, i) => v === efeitos[i])) return;
      valores.forEach((v, i) => { efeitos[i] = v; });
      escrever();
    },
    /** A cada quadro: luzes, nomes presos ao aparelho, tempo e botão do centro. */
    quadro(t) {
      const separando = tocador.separando || tocador.carregando;
      DIRECOES.forEach((_, i) => {
        const som = tocador.tocando ? tocador.nivel(i) : 0;
        for (let k = 0; k < TRILHA.luzes; k++) {
          let f;
          if (modo === 'partes' && separando) f = 0.75 * Math.max(0, Math.cos(t * 5 - k * 0.9 - i * Math.PI / 2)) ** 3;
          else if (modo === 'partes' && !tocador.partes) f = 0.12;
          else {
            const cheia = Math.max(0, Math.min(1, valor(i) * TRILHA.luzes - k));
            f = cheia * (modo === 'efeitos' ? 0.7 : tocador.tocando ? 0.3 + 0.95 * som ** 0.8 : 0.45);
          }
          aparelho.acender(i, k, f);
        }
        const [x, y] = cena.naTela(i);
        nomes[i].caixa.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
      });
      const m = tocador.musica, pos = m ? tocador.posicao() : 0;
      // o anel do centro pisca na batida
      const b = m ? (pos - m.inicio) * m.bpm / 60 : 0;
      aparelho.centro(tocador.tocando ? 0.12 + 0.6 * Math.exp(-4 * (b - Math.floor(b))) : 0.1);
      const [x, y] = cena.naTela();
      $('tocar').style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
      if (tocador.tocando !== tocando) {
        tocando = tocador.tocando;
        $('tocar').classList.toggle('tocando', tocando);
        $('tocar').setAttribute('aria-label', tocando ? 'Pausar' : 'Tocar');
      }
      if (m !== musica) {
        musica = m;
        $('titulo').textContent = m.titulo;
        $('artista').textContent = m.artista;
        linha.disabled = false;
      }
      // pular na música desfaz o loop: a trilha acompanha
      const l = LOOPS.indexOf(tocador.loop) / (LOOPS.length - 1), il = EFEITOS.findIndex((e) => e.id === 'loop');
      if (efeitos[il] !== l) { efeitos[il] = l; escrever(); }
      const tempo = m ? `${relogio(pos)} / ${relogio(m.duracao)}` : '';
      if (tempo !== mostrado) {
        mostrado = $('tempo').textContent = tempo;
        linha.setAttribute('aria-valuetext', tempo);
        linha.value = m ? pos / m.duracao : 0;
        linha.style.setProperty('--cheio', `${linha.value * 100}%`);
      }
    },
  };
}

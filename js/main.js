import { criarTocador } from './audio/tocador.js';
import { LEVE } from './config/aparelho.js';
import { criarControles } from './ui/controles.js';
import { criarMusicas } from './ui/musicas.js';
import { criarTocadorRemoto, ligarRemoto } from './ui/remoto.js';

// no PC, o Flip em 3D; no celular e em PC fraco, o desenho 2D, que é bem mais leve
const { criarCena } = await import(LEVE ? './cena/plana.js' : './cena/flip.js');
const aviso = document.getElementById('aviso'), canvas = document.getElementById('cena');
let some;
function avisar(texto, ms = 3500) {
  clearTimeout(some);
  aviso.textContent = texto;
  aviso.hidden = false;
  some = setTimeout(() => { aviso.hidden = true; }, ms);
}

try {
  // aberto pelo link do controle, no celular: o aparelho é o mesmo, mas quem toca é o PC
  const noCelular = 'controle' in document.body.dataset;
  const tocador = noCelular ? criarTocadorRemoto() : await criarTocador(), cena = criarCena(canvas, document.getElementById('barra'));
  const controles = criarControles({ canvas, cena, tocador, avisar });
  if (noCelular) tocador.ligar(controles);
  else {
    criarMusicas({ tocador, avisar });
    ligarRemoto(controles);
  }
  // o navegador só libera o som depois do primeiro gesto
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => tocador.ctx.resume());
  document.getElementById('ajuda').onclick = () => document.getElementById('como').showModal();

  let antes = performance.now();
  const quadro = (agora) => {
    // no celular, 30 quadros por segundo bastam e deixam sobrar processador para o resto
    if (LEVE && agora - antes < 30) return requestAnimationFrame(quadro);
    cena.quadro(agora / 1000, Math.min(0.05, (agora - antes) / 1000));
    controles.quadro(agora / 1000);
    antes = agora;
    requestAnimationFrame(quadro);
  };
  requestAnimationFrame(quadro);
  if (location.hash === '#teste') window.stem = { tocador, cena };
} catch (e) {
  console.error(e);
  avisar('Não consegui ligar o aparelho. Atualize o navegador ou a placa de vídeo e tente de novo.', 1e9);
}

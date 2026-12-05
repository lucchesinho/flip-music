// Busca por link ou nome e a lista de músicas.
const el = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; };
const ehLink = (t) => /^https?:\/\/\S+$/i.test(t);
const tempo = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');

async function api(caminho, opcoes) {
  const r = await fetch(`/api/${caminho}`, opcoes).catch(() => { throw new Error('O Lucchese Stem foi desligado. Abra de novo pelo atalho.'); });
  const dado = await r.json();
  if (!r.ok) throw new Error(dado.erro);
  return dado;
}

export function criarMusicas({ tocador, avisar }) {
  const barra = document.getElementById('barra'), campo = document.getElementById('texto'), lista = document.getElementById('musicas');
  let busca = 0, pedido = 0;

  /** url: link ou música já guardada; arquivo: música do próprio aparelho, que sobe primeiro. */
  async function escolher(url, arquivo) {
    const meu = ++pedido, vale = () => meu === pedido;
    fechar();
    campo.value = '';
    Object.assign(tocador, { carregando: true, separando: false, erroPartes: null });
    avisar(arquivo ? 'Abrindo o arquivo…' : 'Buscando a música…', 60000);
    try {
      if (arquivo) url = (await api(`enviar?nome=${encodeURIComponent(arquivo.name)}`, { method: 'POST', body: arquivo })).url;
      const info = await api(`carregar?url=${encodeURIComponent(url)}`, { method: 'POST' });
      if (!vale()) return;
      await tocador.porMusica(info, vale);
      if (!vale()) return;
      tocador.carregando = false;
      tocador.separando = true;
      tocador.tocar();
      avisar('Tocando. Separando voz, bateria, baixo e melodia…', 120000);
      // separar demora (no celular, bem mais): mostra quanto já foi
      const vigia = setInterval(async () => {
        const { p } = await api('progresso').catch(() => ({}));
        if (vale() && typeof p === 'number') avisar(`Tocando. Separando voz, bateria, baixo e melodia… ${Math.round(p * 100)}%`, 120000);
      }, 2000);
      try {
        await tocador.porPartes(await api(`separar?url=${encodeURIComponent(url)}`, { method: 'POST' }), vale);
      } finally { clearInterval(vigia); }
      if (vale()) avisar('Pronto: deslize o dedo nas trilhas de luz.');
    } catch (e) {
      if (!vale()) return;
      tocador.erroPartes = e.message;
      avisar(e.message, 8000);
    } finally {
      if (vale()) tocador.carregando = tocador.separando = false;
    }
  }

  const item = (m) => el('li', {}, el('button', { type: 'button', onclick: () => escolher(m.url) },
    el('b', { textContent: m.titulo }), el('time', { textContent: tempo(m.duracao) }), el('small', { textContent: m.artista })));
  const secao = (titulo, itens) => [el('h2', { textContent: titulo }), el('ul', {}, ...itens.map(item))];

  function fechar() { busca++; lista.hidden = true; campo.blur(); } // sem foco no campo, os atalhos voltam a valer
  async function abrir(procurar) {
    const t = campo.value.trim(), meu = ++busca;
    lista.hidden = false;
    try {
      if (ehLink(t)) return lista.replaceChildren(...secao('Link colado', [{ titulo: 'Tocar este link', artista: t, url: t }]));
      if (procurar && t) {
        lista.replaceChildren(el('p', { textContent: 'Procurando…' }));
        const achados = await api(`buscar?q=${encodeURIComponent(t)}`);
        if (meu !== busca) return;
        return lista.replaceChildren(...(achados.length ? secao(`Resultados para “${t}”`, achados) : [el('p', { textContent: 'Nada encontrado. Tente outro nome.' })]));
      }
      const suas = await api('discos');
      if (meu !== busca) return;
      if (suas.length) lista.replaceChildren(...secao('Você já tocou', suas));
      else lista.hidden = true;
    } catch (e) {
      if (meu === busca) lista.replaceChildren(el('p', { textContent: e.message }));
    }
  }

  const escolhido = document.getElementById('arquivo');
  escolhido.addEventListener('change', () => { if (escolhido.files[0]) escolher(null, escolhido.files[0]); escolhido.value = ''; });
  for (const ev of ['focus', 'click']) campo.addEventListener(ev, () => { if (lista.hidden) abrir(false); });
  campo.addEventListener('input', () => { if (!campo.value || ehLink(campo.value.trim())) abrir(false); });
  document.getElementById('busca').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = campo.value.trim();
    if (ehLink(t)) escolher(t);
    else abrir(true);
  });
  addEventListener('pointerdown', (e) => { if (!lista.hidden && !barra.contains(e.target)) fechar(); });
  barra.addEventListener('keydown', (e) => { if (e.key === 'Escape') fechar(); });
}

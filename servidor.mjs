// Servidor local: entrega a página e usa o yt-dlp para trazer a música do link.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readFileSync } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aquecer, progresso, separar } from './ia/separador.mjs';

const PORTA = Number(process.env.PORT ?? 8160);
const RAIZ = fileURLToPath(new URL('.', import.meta.url));
const MUSICAS = join(RAIZ, 'musicas');
const CATALOGO = join(MUSICAS, 'discos.json');
const MINUTOS_MAX = 15; // a faixa inteira fica descomprimida na memória
const MINUTOS_PARTES = 10; // separada, ela ocupa o dobro disso
const MB_ARQUIVO = 200; // música enviada do próprio aparelho
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg',
  '.webm': 'audio/webm', '.opus': 'audio/ogg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.flac': 'audio/flac',
};

const baixados = existsSync(CATALOGO) ? JSON.parse(readFileSync(CATALOGO, 'utf8')) : {};
const emAndamento = new Map();
let controle = null; // só com --controle

/** Reduz os vários formatos de link do YouTube a um só, para não baixar duas vezes. */
export function limparLink(texto) {
  if (/^arquivo:[0-9a-f]{20}$/.test(texto)) return texto; // música enviada do aparelho
  let u;
  try { u = new URL(texto); } catch { throw new Error('Esse link não parece válido.'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('O link precisa começar com http ou https.');
  const site = u.hostname.replace(/^(www|m|music)\./, '');
  if (site === 'open.spotify.com') throw new Error('O Spotify não libera o áudio. Digite o nome da música na busca.');
  const id = site === 'youtu.be' ? u.pathname.slice(1)
    : site === 'youtube.com' ? u.searchParams.get('v') ?? u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1] : null;
  return id ? `https://www.youtube.com/watch?v=${encodeURIComponent(id)}` : u.href;
}

function ytdlp(args) {
  return new Promise((ok, falha) => {
    const p = spawn('yt-dlp', ['--ignore-config', '--no-warnings', '--encoding', 'utf-8', ...args], { windowsHide: true });
    const saida = [], erros = [];
    p.stdout.on('data', (d) => saida.push(d));
    p.stderr.on('data', (d) => erros.push(d));
    p.on('error', () => falha(new Error('Não achei o yt-dlp neste computador.')));
    p.on('close', (codigo) => {
      if (codigo === 0) return ok(Buffer.concat(saida).toString('utf8'));
      const erro = Buffer.concat(erros).toString('utf8');
      console.error(erro);
      falha(new Error(/DRM/.test(erro) ? 'Esse site protege o áudio. Tente o mesmo som no YouTube.'
        : /Unsupported URL/.test(erro) ? 'Não achei música nesse link.'
        : /unavailable|Private|removed/i.test(erro) ? 'Esse vídeo não está disponível.'
        : 'Não consegui baixar essa música. Tente outro link.'));
    });
  });
}

async function baixar(url) {
  const saida = await ytdlp([
    '--no-playlist', '--playlist-items', '1', '--match-filter', `!is_live & duration<=?${MINUTOS_MAX * 60}`,
    '-f', 'bestaudio[ext=m4a]/bestaudio[ext=mp3]/bestaudio/best', '--write-thumbnail', '--convert-thumbnails', 'jpg',
    '-o', join(MUSICAS, '%(extractor)s-%(id).60s.%(ext)s'), '--restrict-filenames', '--no-simulate',
    '--print', 'after_move:%(.{title,track,artist,uploader,duration,filepath})j', '--', url,
  ]);
  if (!saida.trim()) throw new Error(`Só dá para tocar faixas de até ${MINUTOS_MAX} minutos, e não ao vivo.`);
  const i = JSON.parse(saida.trim().split('\n').at(-1));
  const arquivo = basename(i.filepath);
  const capa = arquivo.slice(0, -extname(arquivo).length) + '.jpg';
  baixados[url] = {
    url, titulo: i.track ?? i.title, artista: i.artist ?? i.uploader ?? '', duracao: i.duration ?? null,
    arquivo: `musicas/${arquivo}`, capa: existsSync(join(MUSICAS, capa)) ? `musicas/${capa}` : null,
  };
  await gravarCatalogo();
  return baixados[url];
}

let gravacao = Promise.resolve();
function gravarCatalogo() {
  // um de cada vez, ao lado e trocando no fim, para uma queda no meio não estragar o catálogo
  const vez = gravacao.then(async () => {
    await writeFile(CATALOGO + '.tmp', JSON.stringify(baixados, null, 1));
    await rename(CATALOGO + '.tmp', CATALOGO);
  });
  gravacao = vez.catch(() => {});
  return vez;
}

function partesDe({ arquivo }) {
  const base = arquivo.slice(0, -extname(arquivo).length);
  return Object.fromEntries(['voz', 'bateria', 'baixo', 'melodia'].map((n) => [n, `${base}-${n}.m4a`]));
}

async function criarPartes(disco, partes) {
  if (disco.duracao > MINUTOS_PARTES * 60) throw new Error(`Só separo a voz de faixas de até ${MINUTOS_PARTES} minutos.`);
  await separar(join(RAIZ, disco.arquivo), Object.fromEntries(Object.entries(partes).map(([n, a]) => [n, join(RAIZ, a)])));
  return partes;
}

function obterPartes(texto) {
  const url = limparLink(texto), disco = baixados[url], chave = `partes ${url}`;
  if (!disco) throw new Error('Carregue a música antes de separar.');
  const partes = partesDe(disco);
  if (Object.values(partes).every((a) => existsSync(join(RAIZ, a)))) return partes;
  if (!emAndamento.has(chave)) emAndamento.set(chave, criarPartes(disco, partes).finally(() => emAndamento.delete(chave)));
  return emAndamento.get(chave);
}

/** Guarda a música que veio do próprio aparelho. O nome no disco é a assinatura do conteúdo: o mesmo arquivo não entra duas vezes. */
async function receber(req, nome) {
  const ext = extname(nome).toLowerCase();
  if (!['.mp3', '.m4a', '.wav', '.flac', '.ogg', '.opus', '.webm'].includes(ext)) throw new Error('Use um arquivo de música: MP3, M4A, WAV, FLAC ou OGG.');
  if (Number(req.headers['content-length']) > MB_ARQUIVO * 1e6) throw new Error(`O arquivo pode ter até ${MB_ARQUIVO} MB.`);
  const tmp = join(MUSICAS, `envio-${randomUUID()}.tmp`), hash = createHash('sha256');
  let tamanho = 0;
  try {
    await new Promise((ok, falha) => {
      const saida = createWriteStream(tmp).on('error', falha).on('finish', ok);
      req.on('error', falha).on('data', (d) => {
        tamanho += d.length;
        if (tamanho > MB_ARQUIVO * 1e6) { req.destroy(); return falha(new Error(`O arquivo pode ter até ${MB_ARQUIVO} MB.`)); }
        hash.update(d);
      }).pipe(saida);
    });
    if (!tamanho) throw new Error('O arquivo veio vazio.');
    const url = `arquivo:${hash.digest('hex').slice(0, 20)}`, arquivo = `${url.replace(':', '-')}${ext}`;
    await rename(tmp, join(MUSICAS, arquivo));
    baixados[url] = { url, titulo: basename(nome, extname(nome)).slice(0, 120) || 'Sem nome', artista: 'Do seu aparelho', duracao: null, arquivo: `musicas/${arquivo}`, capa: null };
    await gravarCatalogo();
    return baixados[url];
  } finally {
    await rm(tmp, { force: true });
  }
}

function carregar(texto) {
  const url = limparLink(texto);
  const pronto = baixados[url];
  if (pronto && existsSync(join(RAIZ, pronto.arquivo))) return pronto;
  if (url.startsWith('arquivo:')) throw new Error('Esse arquivo sumiu. Abra ele de novo.');
  if (!emAndamento.has(url)) emAndamento.set(url, baixar(url).finally(() => emAndamento.delete(url)));
  return emAndamento.get(url);
}

async function buscar(termo) {
  if (!termo.trim()) return [];
  const { entries } = JSON.parse(await ytdlp(['--flat-playlist', '-J', '--', `ytsearch12:${termo.slice(0, 200)}`]));
  return entries.filter((e) => e.duration && e.duration <= MINUTOS_MAX * 60).map((e) => ({
    url: limparLink(e.url), titulo: e.title, artista: e.channel ?? e.uploader ?? '', duracao: e.duration,
  }));
}

/** As que a pessoa já escolheu, da mais nova para a mais antiga. */
const listar = () => Object.values(baixados).reverse();

async function arquivo(caminho, res) {
  const rel = normalize(decodeURIComponent(caminho)).replace(/^[\\/]+/, '') || 'index.html';
  const abs = join(RAIZ, rel);
  if (!abs.startsWith(RAIZ) || rel.split(sep).some((p) => p.startsWith('.')) || !TIPOS[extname(abs)]) throw Object.assign(new Error(), { code: 'ENOENT' });
  const { size } = await stat(abs);
  res.writeHead(200, { 'content-type': TIPOS[extname(abs)], 'content-length': size, 'cache-control': 'no-cache' });
  createReadStream(abs).on('error', () => res.destroy()).pipe(res);
}

export const servidor = createServer(async (req, res) => {
  const json = (codigo, dado) => res.writeHead(codigo, { 'content-type': TIPOS['.json'] }).end(JSON.stringify(dado));
  // só esta página fala com o servidor: outro site aberto no navegador não pode mandar baixar nada
  const deFora = !['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site']);
  const { host } = req.headers;
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host ?? '')) return json(403, { erro: 'Acesso negado.' });
  try {
    const u = new URL(req.url, `http://${host}`);
    if (u.pathname.startsWith('/api/')) {
      if (deFora) return json(403, { erro: 'Acesso negado.' });
      if (controle && u.pathname.startsWith('/api/controle')) return controle(req, res, u);
      if (u.pathname === '/api/sair' && req.method === 'POST') { json(200, {}); return setTimeout(() => process.exit(0), 100); }
      if (u.pathname === '/api/discos') return json(200, listar());
      if (u.pathname === '/api/progresso') return json(200, { p: await progresso() });
      if (u.pathname === '/api/buscar') return json(200, await buscar(u.searchParams.get('q') ?? ''));
      if (u.pathname === '/api/enviar' && req.method === 'POST') return json(200, await receber(req, u.searchParams.get('nome') ?? ''));
      if (u.pathname === '/api/carregar' && req.method === 'POST') return json(200, await carregar(u.searchParams.get('url') ?? ''));
      if (u.pathname === '/api/separar' && req.method === 'POST') return json(200, await obterPartes(u.searchParams.get('url') ?? ''));
      return json(404, { erro: 'Não existe.' });
    }
    await arquivo(u.pathname, res);
  } catch (e) {
    if (e.code === 'ENOENT' || e instanceof URIError) return json(404, { erro: 'Não existe.' });
    json(502, { erro: e.message });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const endereco = `http://127.0.0.1:${PORTA}`;
  // abre em janela própria: Edge no Windows; no Linux, o navegador padrão
  const abrir = () => process.argv.includes('--abrir') && (process.platform === 'win32'
    ? spawn('cmd', ['/c', 'start', '', 'msedge', `--app=${endereco}`, '--start-maximized'], { windowsHide: true })
    : spawn('xdg-open', [endereco], { stdio: 'ignore', detached: true }).on('error', () => console.log(`Abra ${endereco} no navegador.`)).unref());
  await mkdir(MUSICAS, { recursive: true });
  // abrir de novo sempre vale a versão mais nova: pede para a que já estava ligada sair
  servidor.on('error', async (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    await fetch(`${endereco}/api/sair`, { method: 'POST' }).catch(() => {});
    setTimeout(() => servidor.listen(PORTA, '127.0.0.1'), 600);
  });
  servidor.on('listening', async () => {
    console.log(`Lucchese Stem em ${endereco}`);
    // só depois de a versão antiga sair: ela ainda segura a porta do controle
    if (process.argv.includes('--controle')) controle = (await import('./controle.mjs')).ligarControle();
    abrir();
    aquecer();
  });
  servidor.listen(PORTA, '127.0.0.1');
}

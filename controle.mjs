// Controle pelo celular, de uso pessoal: só liga com --controle e não vai nos instaladores.
// Abre uma segunda porta na rede de casa; só quem tem o link com o código secreto consegue usar.
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';

const COMANDOS = { volume: 'trilha', efeito: 'trilha', ir: 'valor', tocar: '', zerar: '' }; // o que cada um leva
// no celular abre o mesmo aparelho do PC: só estes arquivos saem pela rede
export const ARQUIVO = /^(index\.html|icone\.ico|(css|js|lib)(\/[\w-]+(\.[\w-]+)*)+)$/; // pontos só entre letras: nada de ".."
const TIPOS = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', ico: 'image/x-icon' };

/** Valida o que vem do celular: só esses comandos, trilha 0 a 3 e valor 0 a 1. */
export function comandoValido(c) {
  if (!c || !(c.tipo in COMANDOS)) return null;
  const leva = COMANDOS[c.tipo];
  if (!leva) return { tipo: c.tipo };
  if (typeof c.v !== 'number' || !(c.v >= 0 && c.v <= 1)) return null;
  if (leva === 'valor') return { tipo: c.tipo, v: c.v };
  if (![0, 1, 2, 3].includes(c.i)) return null;
  return { tipo: c.tipo, i: c.i, v: c.v };
}

function lerCorpo(req) {
  return new Promise((ok, falha) => {
    let corpo = '';
    req.on('data', (d) => { corpo += d; if (corpo.length > 20000) { req.destroy(); falha(new Error('grande demais')); } });
    req.on('end', () => ok(corpo)).on('error', falha);
  });
}

export function ligarControle(porta = 8161) {
  const codigo = randomBytes(8).toString('hex').slice(0, 10);
  let pc = null; // só a janela aberta por último obedece
  let estado = '{}';
  const rede = createServer(async (req, res) => {
    const [, cod, ...resto] = new URL(req.url, 'http://x').pathname.split('/'), acao = resto.join('/');
    if (cod !== codigo) return res.writeHead(404).end();
    if (!resto.length) return res.writeHead(302, { location: `/${codigo}/` }).end(); // os caminhos da página são relativos
    if (acao === '' || ARQUIVO.test(acao)) {
      const nome = acao || 'index.html';
      let dado = await readFile(new URL(nome, import.meta.url)).catch(() => null);
      if (!dado || !TIPOS[nome.split('.').pop()]) return res.writeHead(404).end();
      if (nome === 'index.html') dado = String(dado).replace('<body>', '<body data-controle>');
      return res.writeHead(200, { 'content-type': TIPOS[nome.split('.').pop()], 'cache-control': 'no-cache' }).end(dado);
    }
    if (acao === 'estado') return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(estado);
    if (acao === 'comando' && req.method === 'POST') {
      let c = null;
      try { c = comandoValido(JSON.parse(await lerCorpo(req))); } catch { /* fica null */ }
      if (!c) return res.writeHead(400).end();
      pc?.write(`data: ${JSON.stringify(c)}\n\n`);
      return res.writeHead(204).end();
    }
    res.writeHead(404).end();
  });
  rede.listen(porta, '0.0.0.0', () => {
    const ips = Object.values(networkInterfaces()).flat().filter((r) => r.family === 'IPv4' && !r.internal)
      .map((r) => r.address).sort((a, b) => b.startsWith('192.168.') - a.startsWith('192.168.')); // o Wi-Fi de casa costuma ser 192.168
    console.log('\nControle pelo celular (no mesmo Wi-Fi), abra no navegador do celular:');
    for (const ip of ips) console.log(`  http://${ip}:${porta}/${codigo}`);
    console.log('Se o Windows perguntar sobre o firewall, permita só em "redes privadas".\n');
  });
  /** A parte que a página do PC usa, pela porta local de sempre. */
  return async (req, res, u) => {
    if (u.pathname === '/api/controle') return res.writeHead(200).end('{}');
    if (u.pathname === '/api/controle/eventos') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      if (pc) pc.end('data: {"tipo":"saia"}\n\n');
      pc = res;
      req.on('close', () => { if (pc === res) pc = null; });
      return;
    }
    if (u.pathname === '/api/controle/estado' && req.method === 'POST') { estado = await lerCorpo(req); return res.writeHead(204).end(); }
    res.writeHead(404).end();
  };
}

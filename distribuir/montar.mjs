// Monta os pacotes de Windows e Linux só com o app e os componentes que o baixar.mjs conferiu.
// Uso: node distribuir/montar.mjs <pasta dos baixados> <pasta de saída>
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const [BAIXADOS, SAIDA] = process.argv.slice(2);
const RAIZ = fileURLToPath(new URL('..', import.meta.url)), AQUI = fileURLToPath(new URL('.', import.meta.url));
const TAR_WIN = 'C:/Windows/System32/tar.exe', TAR_GNU = 'C:/Program Files/Git/usr/bin/tar.exe', GZIP = 'C:/Program Files/Git/usr/bin/gzip.exe';
const APP = ['index.html', 'css', 'js', 'lib', 'servidor.mjs', 'package.json', 'icone.ico', 'ia/cpu.mjs', 'ia/separador.mjs', 'ia/modelo.onnx'];
const ORT = 'node_modules/onnxruntime-node', COMUM = 'node_modules/onnxruntime-common';
const versao = JSON.parse(readFileSync(join(RAIZ, ORT, 'package.json'), 'utf8')).version;

const ALVOS = {
  windows: {
    pasta: 'Lucchese Stem', app: 'app', plataforma: 'win32',
    node: ['node-v24.22.0-win-x64.zip', 'node-v24.22.0-win-x64/node.exe'],
    ytdlp: 'yt-dlp.exe', deno: ['deno-x86_64-pc-windows-msvc.zip', 'deno.exe'],
    ffmpeg: ['ffmpeg-master-latest-win64-lgpl.zip', 'ffmpeg-master-latest-win64-lgpl/bin/ffmpeg.exe'],
    fora: ['Instalar.bat'], dentro: ['Lucchese Stem.bat', 'Desinstalar.bat'],
  },
  linux: {
    pasta: 'lucchese-stem', app: 'app', plataforma: 'linux',
    node: ['node-v24.22.0-linux-x64.tar.xz', 'node-v24.22.0-linux-x64/bin/node'],
    ytdlp: 'yt-dlp_linux', deno: ['deno-x86_64-unknown-linux-gnu.zip', 'deno'],
    ffmpeg: ['ffmpeg-master-latest-linux64-lgpl.tar.xz', 'ffmpeg-master-latest-linux64-lgpl/bin/ffmpeg'],
    fora: ['instalar.sh'], dentro: ['lucchese-stem.sh', 'desinstalar.sh'],
  },
};

const LICENCAS = `Lucchese Stem, da Fellas Inc. Inspirado no Stem Player, da Kano Computing e Kanye West; sem ligação oficial.

Componentes, todos das fontes oficiais, cada um conferido pela assinatura SHA-256 que o próprio projeto publica:
- Node.js 24 (licença MIT): https://nodejs.org
- yt-dlp (Unlicense): https://github.com/yt-dlp/yt-dlp
- Deno, usado pelo yt-dlp (MIT): https://deno.com
- FFmpeg, versão LGPL de https://github.com/BtbN/FFmpeg-Builds (LGPL 2.1; código-fonte em https://ffmpeg.org)
- ONNX Runtime ${versao}, do npm (MIT): https://onnxruntime.ai
- Demucs / HTDemucs, pesos oficiais da Meta convertidos para ONNX (MIT): https://github.com/facebookresearch/demucs
- three.js (MIT): https://threejs.org

Assinaturas conferidas:
`;

const ler = (a) => readFileSync(join(BAIXADOS, a));
const crlf = (t) => t.replace(/\r?\n/g, '\r\n');

function extrair(arquivo, dentro, destino) {
  const tmp = join(SAIDA, 'tmp');
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  execFileSync(TAR_WIN, ['-xf', join(BAIXADOS, arquivo), '-C', tmp, ...dentro]);
  for (const d of dentro) cpSync(join(tmp, d), join(destino, d.split('/').at(-1)));
  rmSync(tmp, { recursive: true, force: true });
}

function arquivos(pasta) {
  return readdirSync(pasta, { recursive: true }).map((f) => join(pasta, f)).filter((f) => statSync(f).isFile());
}

mkdirSync(SAIDA, { recursive: true });
const sums = [];
for (const [nome, a] of Object.entries(ALVOS)) {
  const base = join(SAIDA, nome), topo = join(base, a.pasta), app = join(topo, a.app), runtime = join(app, 'runtime');
  rmSync(base, { recursive: true, force: true });
  mkdirSync(runtime, { recursive: true });
  for (const f of APP) cpSync(join(RAIZ, f), join(app, f), { recursive: true });
  // só o ONNX Runtime da plataforma, sem os aceleradores de placa de vídeo (DirectML travou a RX 7600)
  cpSync(join(RAIZ, COMUM), join(app, COMUM), { recursive: true });
  for (const f of ['package.json', 'dist']) cpSync(join(RAIZ, ORT, f), join(app, ORT, f), { recursive: true });
  const bin = `bin/napi-v6/${a.plataforma}/x64`;
  for (const f of readdirSync(join(RAIZ, ORT, bin))) {
    if (!/directml|dxcompiler/i.test(f)) cpSync(join(RAIZ, ORT, bin, f), join(app, ORT, bin, f));
  }
  extrair(a.node[0], [a.node[1]], runtime);
  extrair(a.deno[0], [a.deno[1]], runtime);
  extrair(a.ffmpeg[0], a.ffmpeg.slice(1), runtime);
  cpSync(join(BAIXADOS, a.ytdlp), join(runtime, nome === 'windows' ? 'yt-dlp.exe' : 'yt-dlp'));
  for (const f of a.dentro) writeFileSync(join(app, f), nome === 'windows' ? crlf(readFileSync(join(AQUI, nome, f), 'utf8')) : readFileSync(join(AQUI, nome, f)));
  for (const f of a.fora) writeFileSync(join(topo, f), nome === 'windows' ? crlf(readFileSync(join(AQUI, nome, f), 'utf8')) : readFileSync(join(AQUI, nome, f)));
  const leia = readFileSync(join(AQUI, nome, 'LEIA-ME.txt'), 'utf8');
  writeFileSync(join(topo, 'LEIA-ME.txt'), nome === 'windows' ? crlf(leia) : leia);
  const lic = LICENCAS + ler('conferidos.txt').toString();
  writeFileSync(join(app, 'LICENCAS.txt'), nome === 'windows' ? crlf(lic) : lic);

  let pacote;
  if (nome === 'windows') {
    pacote = join(SAIDA, 'Lucchese-Stem-Windows.zip');
    rmSync(pacote, { force: true });
    execFileSync(TAR_WIN, ['-a', '-cf', pacote, '-C', base, a.pasta]);
  } else {
    // ícone em PNG para o menu do Linux
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(RAIZ, 'icone.ico'), '-frames:v', '1', join(app, 'icone.png')]);
    const rel = (f) => relative(base, f).replaceAll('\\', '/');
    const exec = new Set([...a.fora.map((f) => join(topo, f)), ...a.dentro.filter((f) => f.endsWith('.sh')).map((f) => join(app, f)), ...arquivos(runtime)]);
    const todos = arquivos(topo), tar = join(SAIDA, 'Lucchese-Stem-Linux.tar');
    writeFileSync(join(SAIDA, 'comuns.txt'), todos.filter((f) => !exec.has(f)).map(rel).join('\n'));
    writeFileSync(join(SAIDA, 'exec.txt'), [...exec].map(rel).join('\n'));
    rmSync(tar, { force: true });
    rmSync(tar + '.gz', { force: true });
    const gnu = (args) => execFileSync(TAR_GNU, ['--force-local', '--owner=0', '--group=0', '--numeric-owner', '-C', base.replaceAll('\\', '/'), ...args]);
    gnu(['--mode=644', '-cf', 'Lucchese-Stem-Linux.tar', '-T', 'comuns.txt'].map((x) => (x.endsWith('.txt') || x.endsWith('.tar') ? `${SAIDA.replaceAll('\\', '/')}/${x}` : x)));
    gnu(['--mode=755', '-rf', `${SAIDA.replaceAll('\\', '/')}/Lucchese-Stem-Linux.tar`, '-T', `${SAIDA.replaceAll('\\', '/')}/exec.txt`]);
    execFileSync(GZIP, ['-9', tar]);
    pacote = tar + '.gz';
    rmSync(join(SAIDA, 'comuns.txt'));
    rmSync(join(SAIDA, 'exec.txt'));
  }
  const h = createHash('sha256').update(readFileSync(pacote)).digest('hex');
  sums.push(`${h}  ${pacote.split(/[\\/]/).at(-1)}`);
  console.log('ok', pacote, (statSync(pacote).size / 1e6).toFixed(0), 'MB');
}
writeFileSync(join(SAIDA, 'SHA256SUMS.txt'), sums.join('\n') + '\n');

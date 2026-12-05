// Baixa os componentes das fontes oficiais e só aceita o que bate com a assinatura SHA-256 publicada por cada projeto.
// Uso: node distribuir/baixar.mjs <pasta>
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const PASTA = process.argv[2];
const NODE = 'v24.22.0', YTDLP = '2026.11.23';
const gh = (repo, versao) => `https://github.com/${repo}/releases/${versao === 'latest' ? 'latest/download' : `download/${versao}`}`;
const pegar = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r; };
const texto = async (url) => (await pegar(url)).text();
/** Lista "assinatura  arquivo" publicada junto com os arquivos. */
const daLista = (url) => async (nome) => (await texto(url)).split('\n').map((l) => l.trim().split(/\s+\*?/)).find((l) => l[1] === nome)?.[0];
const deno = async (nome) => (await texto(`${gh('denoland/deno', 'latest')}/${nome}.sha256sum`)).match(/\b[0-9a-f]{64}\b/i)?.[0];

const site = `https://nodejs.org/dist/${NODE}`, yt = gh('yt-dlp/yt-dlp', YTDLP), ff = gh('BtbN/FFmpeg-Builds', 'latest');
const LISTA = [
  [site, `node-${NODE}-win-x64.zip`, daLista(`${site}/SHASUMS256.txt`)],
  [site, `node-${NODE}-linux-x64.tar.xz`, daLista(`${site}/SHASUMS256.txt`)],
  [yt, 'yt-dlp.exe', daLista(`${yt}/SHA2-256SUMS`)],
  [yt, 'yt-dlp_linux', daLista(`${yt}/SHA2-256SUMS`)],
  [gh('denoland/deno', 'latest'), 'deno-x86_64-pc-windows-msvc.zip', deno],
  [gh('denoland/deno', 'latest'), 'deno-x86_64-unknown-linux-gnu.zip', deno],
  [ff, 'ffmpeg-master-latest-win64-lgpl.zip', daLista(`${ff}/checksums.sha256`)],
  [ff, 'ffmpeg-master-latest-linux64-lgpl.tar.xz', daLista(`${ff}/checksums.sha256`)],
];

async function sha256(arquivo) {
  const h = createHash('sha256');
  for await (const d of createReadStream(arquivo)) h.update(d);
  return h.digest('hex');
}

await mkdir(PASTA, { recursive: true });
const conferidos = [];
for (const [base, nome, assinatura] of LISTA) {
  const destino = join(PASTA, nome), certa = (await assinatura(nome))?.toLowerCase();
  if (!certa) throw new Error(`Sem assinatura publicada para ${nome}`);
  if (!existsSync(destino) || await sha256(destino) !== certa) {
    await pipeline(Readable.fromWeb((await pegar(`${base}/${nome}`)).body), createWriteStream(destino + '.parte'));
    if (await sha256(destino + '.parte') !== certa) throw new Error(`Assinatura não bate: ${nome}`);
    await rename(destino + '.parte', destino);
  }
  console.log('ok', nome);
  conferidos.push(`${certa}  ${base}/${nome}`);
}
await writeFile(join(PASTA, 'conferidos.txt'), conferidos.join('\n') + '\n');

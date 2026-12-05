// Conversa com o separar.py: um processo só, que carrega a IA uma vez e atende um pedido de cada vez.
// Sem esse Python (no instalador), separa na CPU com o cpu.mjs.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

// Python que já tem torch (com a placa AMD) e demucs
const PYTHON = process.env.LUCCHESE_PYTHON ?? join(homedir(), 'video-station/.venv/Scripts/python.exe');
let processo = null, responder = null, fila = Promise.resolve();

function ligar() {
  const p = spawn(PYTHON, [fileURLToPath(new URL('separar.py', import.meta.url))], { windowsHide: true });
  let erros = '';
  p.stderr.on('data', (d) => { erros = (erros + d).slice(-3000); });
  p.stdin.on('error', () => {}); // a queda do processo já é tratada no 'close'
  createInterface({ input: p.stdout }).on('line', (l) => { if (l.startsWith('{')) responder?.(JSON.parse(l)); });
  const caiu = () => { if (processo === p) processo = null; responder?.({ ok: false, erro: erros || 'não abriu' }); };
  p.on('error', caiu);
  p.on('close', caiu);
  return p;
}

/** Já deixa a IA carregada, para a primeira música não esperar por isso. */
export function aquecer() { if (existsSync(PYTHON)) processo ??= ligar(); else import('./cpu.mjs').then((c) => c.aquecer()).catch(console.error); }

/** De 0 a 1 enquanto separa na CPU; null no Python (ele não conta) ou parado. */
export async function progresso() { return existsSync(PYTHON) ? null : (await import('./cpu.mjs')).progresso; }

export function separar(arquivo, saidas) {
  const vez = fila.then(async () => {
    if (!existsSync(PYTHON)) {
      try { return await (await import('./cpu.mjs')).separar(arquivo, saidas); } catch (e) { console.error(e); throw new Error('Não consegui separar a voz dessa música.'); }
    }
    processo ??= ligar();
    const r = await new Promise((ok) => {
      responder = ok;
      processo.stdin.write(JSON.stringify({ arquivo, saidas }) + '\n');
    });
    responder = null;
    if (r.ok) return;
    console.error(r.erro);
    throw new Error('Não consegui separar a voz dessa música.');
  });
  fila = vez.catch(() => {});
  return vez;
}

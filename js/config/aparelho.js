// Medidas do aparelho, cores e o que cada trilha faz. O 3D, o toque e os nomes na tela saem daqui.
export const COR = { fundo: '#594838', corpo: '#b9a188' };
export const CORPO = { raio: 3, cima: 0.8, baixo: 0.62, curva: 2.6 };
export const TRILHA = { inicio: 1.0, fim: 2.32, meia: 0.3, fundo: 0.1, luzes: 4 };
export const CENTRO = { raio: 0.56, vao: 0.07, fundo: 0.07 };
export const NOMES_A = 3.75; // distância dos nomes até o centro
export const CAMERA = { fov: 30, posicao: [0, 10.4, 9.6], alvo: [0, 0, 0.55], aspecto: 1.25 };
export const FLUTUAR = { altura: 0.13, periodo: 5.5, inclinar: 0.14, base: 0.12 };

// celular (dedo em vez de mouse) ou PC com até 4 núcleos: menos detalhe no 3D para rodar liso nos aparelhos fracos
export const LEVE = typeof matchMedia === 'function' && (matchMedia('(pointer: coarse)').matches || navigator.hardwareConcurrency <= 4);

export const DIRECOES = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // cima, direita, baixo, esquerda
export const PARTES = [
  { id: 'voz', nome: 'Voz', cor: '#ff4a3d' }, { id: 'bateria', nome: 'Bateria', cor: '#ffb52e' },
  { id: 'baixo', nome: 'Baixo', cor: '#2f8dff' }, { id: 'melodia', nome: 'Melodia', cor: '#3ddc84' },
];
export const RITMO_MAX = 0.3; // velocidade de -30% a +30%
export const LOOPS = [0, 8, 4, 2, 1]; // batidas, do fim da trilha apagada à cheia
const pct = (v) => `${Math.round(v * 100)}%`;
export const EFEITOS = [
  { id: 'filtro', nome: 'Filtro', cor: '#fff0d8', padrao: 0.5, texto: (v) => (v === 0.5 ? 'normal' : v < 0.5 ? `abafado ${pct(1 - v * 2)}` : `fino ${pct(v * 2 - 1)}`) },
  { id: 'ritmo', nome: 'Velocidade', cor: '#fff0d8', padrao: 0.5, texto: (v) => (v === 0.5 ? 'normal' : `${v > 0.5 ? '+' : '−'}${Math.abs((v * 2 - 1) * RITMO_MAX * 100).toFixed(0)}%`) },
  { id: 'eco', nome: 'Eco', cor: '#fff0d8', padrao: 0, texto: pct },
  { id: 'loop', nome: 'Loop', cor: '#fff0d8', padrao: 0, passos: LOOPS.length - 1, texto: (v) => { const n = LOOPS[Math.round(v * (LOOPS.length - 1))]; return n ? `${n} batida${n > 1 ? 's' : ''}` : 'desligado'; } },
];

const limitar = (v) => Math.max(0, Math.min(1, v));
/** O que há em (x, z) na face do aparelho: 'centro', o número da trilha ou null. */
export function onde(x, z) {
  if (Math.hypot(x, z) < CENTRO.raio + CENTRO.vao) return 'centro';
  const i = DIRECOES.findIndex(([dx, dz]) => {
    const ao = x * dx + z * dz, fora = Math.abs(x * dz - z * dx);
    return ao > TRILHA.inicio - 0.4 && ao < TRILHA.fim + 0.5 && fora < TRILHA.meia + 0.12;
  });
  return i < 0 ? null : i;
}
/** Valor de 0 a 1 para o dedo em (x, z) na trilha i: apagada junto do centro, cheia na borda. */
export const valorEm = (i, x, z) => limitar((x * DIRECOES[i][0] + z * DIRECOES[i][1] - TRILHA.inicio) / (TRILHA.fim - TRILHA.inicio));

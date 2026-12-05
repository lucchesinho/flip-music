// O disco de silicone: uma superfície só, com as trilhas afundadas na malha e as luzes brilhando por dentro.
import * as THREE from '../../lib/three.module.js';
import { CENTRO, COR, CORPO, DIRECOES, LEVE, TRILHA } from '../config/aparelho.js';

const LUZES = DIRECOES.flatMap(([dx, dz]) => Array.from({ length: TRILHA.luzes }, (_, k) => {
  const r = TRILHA.inicio + (TRILHA.fim - TRILHA.inicio) * k / (TRILHA.luzes - 1);
  return new THREE.Vector2(dx * r, dz * r);
}));
const degrau = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Quanto a superfície afunda em (x, z). */
function relevo(x, z) {
  let f = 0;
  for (const [dx, dz] of DIRECOES) {
    const ao = Math.max(TRILHA.inicio, Math.min(TRILHA.fim, x * dx + z * dz));
    const d = Math.hypot(x - dx * ao, z - dz * ao);
    f = Math.max(f, TRILHA.fundo * (1 - degrau(TRILHA.meia * 0.45, TRILHA.meia * 1.1, d)));
  }
  return Math.max(f, CENTRO.fundo * (1 - degrau(0, CENTRO.vao * 1.4, Math.abs(Math.hypot(x, z) - CENTRO.raio))));
}

function superficie(altura, aneis, voltas, comRelevo) {
  const { raio, curva } = CORPO, sinal = Math.sign(altura), pontos = [0, altura, 0], indices = [];
  for (let a = 1; a <= aneis; a++) {
    const f = a / aneis * Math.PI / 2, r = raio * Math.sin(f) ** (2 / curva), y = altura * Math.max(0, Math.cos(f)) ** (2 / curva);
    for (let v = 0; v < voltas; v++) {
      const g = v / voltas * 2 * Math.PI, x = r * Math.cos(g), z = r * Math.sin(g);
      pontos.push(x, y - (comRelevo ? relevo(x, z) : 0), z);
      const p = 1 + (a - 1) * voltas + v, q = 1 + (a - 1) * voltas + (v + 1) % voltas;
      const tri = a === 1 ? [[0, q, p]] : [[p - voltas, q - voltas, p], [q - voltas, q, p]];
      for (const [i, j, k] of tri) indices.push(i, ...(sinal > 0 ? [j, k] : [k, j]));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pontos, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function criarAparelho() {
  const u = {
    uLuz: { value: LUZES }, uForca: { value: new Float32Array(LUZES.length) },
    uCor: { value: DIRECOES.map(() => new THREE.Color()) }, uCentro: { value: 0 },
  };
  const silicone = { color: COR.corpo, roughness: 0.62, sheen: 0.6, sheenRoughness: 0.5, sheenColor: '#ffe6c4' };
  // no celular, sem o brilho aveludado: o material simples custa bem menos por pixel
  const Material = LEVE ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial, base = LEVE ? { color: silicone.color, roughness: silicone.roughness } : silicone;
  const material = new Material(base);
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLocal;
      uniform vec2 uLuz[${LUZES.length}];
      uniform float uForca[${LUZES.length}], uCentro;
      uniform vec3 uCor[4];`)
      .replace('#include <emissivemap_fragment>', `
      for (int i = 0; i < ${LUZES.length}; i++) {
        vec2 d = vLocal.xz - uLuz[i];
        float q = dot(d, d);
        // miolo quase branco e halo colorido, como LED atrás de silicone
        vec3 cor = uCor[i / ${TRILHA.luzes}];
        // onde há luz por dentro, o bege pesa menos e a cor fica limpa
        diffuseColor.rgb *= 1. - .8 * min(1., uForca[i] * 1.6) * exp(-q * 14.);
        totalEmissiveRadiance += uForca[i] * (mix(cor, vec3(1.), .1) * 1.5 * exp(-q * 34.) + cor * .6 * exp(-q * 9.) + cor * .07 * exp(-q * 1.6));
      }
      float anel = length(vLocal.xz) - ${CENTRO.raio.toFixed(3)};
      totalEmissiveRadiance += uCentro * vec3(1., .86, .66) * exp(-anel * anel * 260.);`);
  };
  const grupo = new THREE.Group();
  grupo.add(new THREE.Mesh(LEVE ? superficie(CORPO.cima, 110, 224, true) : superficie(CORPO.cima, 190, 384, true), material));
  grupo.add(new THREE.Mesh(superficie(-CORPO.baixo, 24, 96, false), new Material(base)));
  return {
    grupo,
    pintar(i, cor) { u.uCor.value[i].set(cor); },
    acender(i, k, forca) { u.uForca.value[i * TRILHA.luzes + k] = forca; },
    centro(forca) { u.uCentro.value = forca; },
  };
}

import * as THREE from '../../lib/three.module.js';
import { CAMERA, COR, CORPO, DIRECOES, FLUTUAR, LEVE, NOMES_A } from '../config/aparelho.js';
import { criarAparelho } from './aparelho.js';

function sombraMacia() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d'), d = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [p, a] of [[0, 0.75], [0.45, 0.55], [0.75, 0.15], [1, 0]]) d.addColorStop(p, `rgba(22,14,7,${a})`);
  g.fillStyle = d;
  g.fillRect(0, 0, 256, 256);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0.5, -2.4, 0.2);
  return m;
}

/** rodape: elemento que cobre a parte de baixo; o aparelho fica no meio do que sobra. */
export function criarCena(canvas, rodape) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LEVE, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  const cena = new THREE.Scene(), aparelho = criarAparelho(), sombra = sombraMacia(), { grupo } = aparelho;
  cena.background = new THREE.Color(COR.fundo);
  const luz = new THREE.DirectionalLight('#fff6ea', 2.1), contra = new THREE.DirectionalLight('#ffdcb8', 0.5);
  luz.position.set(-5, 7, -2.5);
  contra.position.set(6, 2, 5);
  cena.add(grupo, sombra, luz, contra, new THREE.HemisphereLight('#fff8ee', '#5c4a3c', 0.75));

  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 1, 60), alvo = new THREE.Vector3(...CAMERA.alvo);
  function ajustar() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, LEVE ? 1 : 1.75)); // na tela do celular, 1 já fica nítido e custa 3x menos
    renderer.setSize(w, h, false);
    const livre = Math.max(h * 0.4, h - rodape.offsetHeight - 20);
    camera.aspect = w / h;
    camera.setViewOffset(w, h, 0, (h - livre) / 2, w, h);
    camera.position.set(...CAMERA.posicao).sub(alvo).multiplyScalar(Math.max(h / livre, CAMERA.aspecto / camera.aspect)).add(alvo);
    camera.lookAt(alvo);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  const olheiro = new ResizeObserver(ajustar);
  olheiro.observe(canvas);
  olheiro.observe(rodape);
  ajustar();

  const raio = new THREE.Raycaster(), ponto = new THREE.Vector2(), inversa = new THREE.Matrix4(), v3 = new THREE.Vector3();
  const face = new THREE.Plane(new THREE.Vector3(0, 1, 0), -CORPO.cima * 0.85);
  const parado = matchMedia('(prefers-reduced-motion: reduce)'), mouse = { x: 0, y: 0, ax: 0, ay: 0 };
  return {
    aparelho,
    /** Ponto do aparelho sob o mouse, ou null fora dele. */
    tocado(x, y) {
      const r = canvas.getBoundingClientRect();
      raio.setFromCamera(ponto.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), camera);
      raio.ray.applyMatrix4(inversa.copy(grupo.matrixWorld).invert());
      return raio.ray.intersectPlane(face, v3) && { x: v3.x, z: v3.z };
    },
    /** Lugar na tela de um ponto do aparelho; sem trilha, o centro. */
    naTela(i) {
      const [dx, dz] = DIRECOES[i] ?? [0, 0], r = canvas.getBoundingClientRect();
      v3.set(dx * NOMES_A, i === undefined ? CORPO.cima : 0, dz * NOMES_A).applyMatrix4(grupo.matrixWorld).project(camera);
      return [r.left + (v3.x + 1) / 2 * r.width, r.top + (1 - v3.y) / 2 * r.height];
    },
    olhar(x, y) { mouse.ax = x; mouse.ay = y; },
    quadro(t, dt) {
      const k = Math.min(1, dt * 3.5), onda = parado.matches ? 0 : Math.sin(t / FLUTUAR.periodo * 2 * Math.PI);
      mouse.x += (mouse.ax - mouse.x) * k;
      mouse.y += (mouse.ay - mouse.y) * k;
      grupo.position.y = onda * FLUTUAR.altura;
      grupo.rotation.set(FLUTUAR.base + mouse.y * FLUTUAR.inclinar + onda * 0.012, 0, -mouse.x * FLUTUAR.inclinar);
      grupo.updateMatrixWorld();
      sombra.scale.setScalar(9.4 + onda * 0.5);
      sombra.material.opacity = 0.85 - onda * 0.1;
      renderer.render(cena, camera);
    },
  };
}

import * as THREE from 'three';

/**
 * A small prefiltered environment for the ship materials: deep-space gradient, a warm
 * sun glare in the direction of the scene's sun light, and the planet's blue-grey bulk
 * below. It gives the metallic hulls something to reflect so PBR plating reads in the
 * game's lighting (only ship materials use it; the rest of the scene is unchanged).
 */
export function makeSpaceEnvironment(renderer: THREE.WebGLRenderer, sunDir: THREE.Vector3): THREE.Texture {
  const scene = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 48, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { sun: { value: sunDir.clone().normalize() }, planet: { value: new THREE.Vector3(-0.45, -0.68, -0.58).normalize() } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 sun; uniform vec3 planet;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float up = d.y * 0.5 + 0.5;
        vec3 col = mix(vec3(0.035, 0.03, 0.028), vec3(0.05, 0.065, 0.11), smoothstep(0.2, 0.9, up));
        float s = max(dot(d, sun), 0.0);
        col += vec3(1.0, 0.92, 0.8) * (pow(s, 200.0) * 12.0 + pow(s, 12.0) * 0.5 + pow(s, 3.0) * 0.08);
        float p = max(dot(d, planet), 0.0);
        col = mix(col, vec3(0.16, 0.19, 0.24), smoothstep(0.82, 0.9, p));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(geo, mat));
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.02);
  pm.dispose();
  geo.dispose();
  mat.dispose();
  return rt.texture;
}

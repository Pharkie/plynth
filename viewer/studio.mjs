// The standard lighting stays unchanged. Each named setup adds a little
// local contrast at joints and recesses using a depth pass over opaque parts.
export const presets = {
  default: { key: 1.3, fill: 0.6, amb: 1, temp: 5600, sun: [-0.45, -0.7, 1], exposure: 1.05, shadow: 0.28, ao: 0 },
  studio: { key: 1.5, fill: 0.75, amb: 0.85, temp: 5400, sun: [-0.9, -0.55, 1], exposure: 1.1, shadow: 0.22, ao: 1.25 },
  product: { key: 1.1, fill: 1, amb: 1.3, temp: 6300, sun: [0.35, -0.5, 1.4], exposure: 1.2, shadow: 0.18, ao: 1 },
  dramatic: { key: 2.6, fill: 0.15, amb: 0.3, temp: 3900, sun: [-1.3, 0.4, 0.7], exposure: 0.95, shadow: 0.38, ao: 1.6 },
  cool: { key: 1.8, fill: 0.45, amb: 0.75, temp: 7900, sun: [1, -0.8, 0.95], exposure: 1.1, shadow: 0.25, ao: 1.2 },
};

export function presetName(name) {
  if (!Object.hasOwn(presets, name)) throw new Error("--preset must be " + Object.keys(presets).join(", "));
  return name;
}

// Cheap screen-space ambient occlusion. Reconstruct positions in camera space
// for both projections. The nearer neighbour on each axis avoids estimating a
// normal across a silhouette. Ignore distant surfaces and the empty background.
export function occlusion(THREE, renderer, scene, clips) {
  const depth = new THREE.DepthTexture(1, 1);
  const target = new THREE.WebGLRenderTarget(1, 1, { depthTexture: depth });
  const material = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, clippingPlanes: clips, colorWrite: false });
  const size = new THREE.Vector2();
  const uniforms = { depths: { value: depth }, pixel: { value: new THREE.Vector2() },
    inverseProjection: { value: null }, strength: { value: 0 } };
  const pass = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: false,
    // Darken existing colour only. A transparent PNG keeps its original alpha.
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: `
      varying vec2 coord;
      void main() { coord = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D depths;
      uniform mat4 inverseProjection;
      uniform vec2 pixel;
      uniform float strength;
      vec3 point(vec2 uv) {
        float z = texture2D(depths, uv).r;
        vec4 p = inverseProjection * vec4(uv * 2. - 1., z * 2. - 1., 1.);
        return p.xyz / p.w;
      }
      vec3 slope(vec3 p, vec2 stepUV) {
        vec3 a = point(coord + stepUV) - p, b = p - point(coord - stepUV);
        return abs(a.z) < abs(b.z) ? a : b;
      }
      void main() {
        if (texture2D(depths, coord).r >= 1.) discard;
        vec3 p = point(coord);
        vec3 dx = slope(p, vec2(pixel.x, 0.)), dy = slope(p, vec2(0., pixel.y));
        vec3 n = normalize(cross(dx, dy));
        float radius = max(0.0001, min(length(dx), length(dy)) * 0.035 / pixel.y);
        float shade = 0.;
        for (int i = 0; i < 16; i++) {
          float a = float(i) * 2.399963;
          vec2 offset = vec2(cos(a), sin(a)) * pixel * (1.5 + float(i) * 0.001 / pixel.y);
          vec3 delta = point(coord + offset) - p;
          float d = max(length(delta), 0.00001);
          shade += max(dot(n, delta) / d - 0.09, 0.) * (1. - smoothstep(0., radius, d));
        }
        gl_FragColor = vec4(0., 0., 0., min(0.5, strength * shade / 16.));
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pass);
  quad.frustumCulled = false;
  const screen = new THREE.Camera();
  return (camera, strength) => {
    renderer.getDrawingBufferSize(size);
    const scale = Math.min(1, 2048 / Math.max(size.x, size.y));
    target.setSize(Math.max(1, Math.round(size.x * scale)), Math.max(1, Math.round(size.y * scale)));
    uniforms.pixel.value.set(1 / target.width, 1 / target.height);
    uniforms.inverseProjection.value = camera.projectionMatrixInverse;
    uniforms.strength.value = strength;
    const layers = camera.layers.mask;
    try {
      camera.layers.set(1);
      scene.overrideMaterial = material;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(null);
      scene.overrideMaterial = null;
      camera.layers.mask = layers;
    }
    renderer.autoClear = false;
    try { renderer.render(quad, screen); } finally { renderer.autoClear = true; }
  };
}

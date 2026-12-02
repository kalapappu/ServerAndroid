import React, { useEffect, useRef, useState } from 'react';
import { Box, Minus, Plus, RotateCcw, X } from 'lucide-react';

export type Preview3DShape = 'frame' | 'mug' | 'tote';

interface Preview3DProps {
  designImageUrl: string | null;
  onClose: () => void;
}

interface MeshPart {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
  color: [number, number, number];
  useTexture: boolean;
  shininess: number;
  specularStrength: number;
}

interface GpuPart {
  posBuf: WebGLBuffer;
  normBuf: WebGLBuffer;
  uvBuf: WebGLBuffer;
  idxBuf: WebGLBuffer;
  count: number;
  color: [number, number, number];
  useTexture: boolean;
  shininess: number;
  specularStrength: number;
}

const VERTEX_SHADER_SRC = `
  attribute vec3 aPosition;
  attribute vec3 aNormal;
  attribute vec2 aUv;

  uniform mat4 uMvp;
  uniform mat4 uModel;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vec4 worldPos = uModel * vec4(aPosition, 1.0);
    vWorldPos = worldPos.xyz;
    vNormal = normalize((uModel * vec4(aNormal, 0.0)).xyz);
    vUv = aUv;
    gl_Position = uMvp * vec4(aPosition, 1.0);
  }
`;

const FRAGMENT_SHADER_SRC = `
  precision mediump float;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  uniform vec3 uBaseColor;
  uniform float uUseTexture;
  uniform float uHasTexture;
  uniform float uShininess;
  uniform float uSpecularStrength;
  uniform vec3 uCameraPos;
  uniform sampler2D uSampler;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCameraPos - vWorldPos);

    // Key warm studio light + cool cyan rim fill
    vec3 keyDir = normalize(vec3(2.2, 2.8, 3.0));
    vec3 fillDir = normalize(vec3(-2.6, 1.0, 1.8));

    float diffKey = max(dot(N, keyDir), 0.0);
    float diffFill = max(dot(N, fillDir), 0.0);

    vec3 halfKey = normalize(keyDir + V);
    float spec = pow(max(dot(N, halfKey), 0.0), uShininess) * uSpecularStrength;

    vec3 baseCol = uBaseColor;
    if (uUseTexture > 0.5 && uHasTexture > 0.5) {
      vec4 tex = texture2D(uSampler, vUv);
      baseCol = mix(uBaseColor, tex.rgb, tex.a);
    }

    vec3 ambient = baseCol * 0.42;
    vec3 diffuse = baseCol * (diffKey * 0.62 * vec3(1.0, 0.98, 0.94) + diffFill * 0.24 * vec3(0.84, 0.95, 1.0));
    vec3 specular = vec3(1.0, 0.99, 0.97) * spec;

    vec3 finalColor = clamp(ambient + diffuse + specular, 0.0, 1.0);
    gl_FragColor = vec4(finalColor, 1.0);
  }
`;

// Minimal 4x4 matrix math (column-major for WebGL)
function mat4Identity(): Float32Array {
  const m = new Float32Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

function mat4Perspective(fovRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) * nf;
  m[11] = -1;
  m[14] = 2 * far * near * nf;
  return m;
}

function mat4Translate(x: number, y: number, z: number): Float32Array {
  const m = mat4Identity();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}

function mat4RotateX(rad: number): Float32Array {
  const m = mat4Identity();
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  m[5] = c;
  m[6] = s;
  m[9] = -s;
  m[10] = c;
  return m;
}

function mat4RotateY(rad: number): Float32Array {
  const m = mat4Identity();
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  m[0] = c;
  m[2] = -s;
  m[8] = s;
  m[10] = c;
  return m;
}

function createEmptyPart(
  color: [number, number, number],
  useTexture: boolean,
  shininess = 28,
  specularStrength = 0.2
): MeshPart {
  return {
    positions: [],
    normals: [],
    uvs: [],
    indices: [],
    color,
    useTexture,
    shininess,
    specularStrength,
  };
}

function pushQuad(
  part: MeshPart,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  n: [number, number, number],
  uv0: [number, number] = [0, 1],
  uv1: [number, number] = [1, 1],
  uv2: [number, number] = [1, 0],
  uv3: [number, number] = [0, 0]
) {
  const base = part.positions.length / 3;
  part.positions.push(...p0, ...p1, ...p2, ...p3);
  part.normals.push(...n, ...n, ...n, ...n);
  part.uvs.push(...uv0, ...uv1, ...uv2, ...uv3);
  part.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function pushBox(
  part: MeshPart,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number
) {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y0 = cy - h / 2;
  const y1 = cy + h / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;
  // Front
  pushQuad(part, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  // Back
  pushQuad(part, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
  // Right
  pushQuad(part, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
  // Left
  pushQuad(part, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
  // Top
  pushQuad(part, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
  // Bottom
  pushQuad(part, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
}

function buildFramedArtGeometry(): MeshPart[] {
  // Outer dark oak/walnut frame bars
  const framePart = createEmptyPart([0.16, 0.14, 0.13], false, 36, 0.25);
  const w = 1.44;
  const h = 1.84;
  const d = 0.12;
  const border = 0.09;
  // Top, Bottom, Left, Right frame bars
  pushBox(framePart, 0, h / 2 - border / 2, 0, w, border, d);
  pushBox(framePart, 0, -h / 2 + border / 2, 0, w, border, d);
  pushBox(framePart, -w / 2 + border / 2, 0, 0, border, h - border * 2, d);
  pushBox(framePart, w / 2 - border / 2, 0, 0, border, h - border * 2, d);
  // Backing panel
  pushBox(framePart, 0, 0, -0.025, w - border * 1.4, h - border * 1.4, 0.04);

  // Cream mat board recessed slightly inside frame
  const matPart = createEmptyPart([0.96, 0.95, 0.92], false, 12, 0.05);
  const mw = w - border * 2;
  const mh = h - border * 2;
  pushQuad(
    matPart,
    [-mw / 2, -mh / 2, 0.025],
    [mw / 2, -mh / 2, 0.025],
    [mw / 2, mh / 2, 0.025],
    [-mw / 2, mh / 2, 0.025],
    [0, 0, 1]
  );

  // Textured artwork quad centered on the mat
  const artPart = createEmptyPart([0.98, 0.98, 0.98], true, 48, 0.22);
  const aw = mw * 0.82;
  const ah = mh * 0.84;
  pushQuad(
    artPart,
    [-aw / 2, -ah / 2, 0.032],
    [aw / 2, -ah / 2, 0.032],
    [aw / 2, ah / 2, 0.032],
    [-aw / 2, ah / 2, 0.032],
    [0, 0, 1],
    [0, 1],
    [1, 1],
    [1, 0],
    [0, 0]
  );

  return [framePart, matPart, artPart];
}

function buildCeramicMugGeometry(): MeshPart[] {
  const ceramicPart = createEmptyPart([0.95, 0.94, 0.92], false, 64, 0.45);
  const wrapPart = createEmptyPart([0.96, 0.96, 0.95], true, 56, 0.35);

  const segs = 40;
  const radius = 0.62;
  const innerRadius = 0.54;
  const height = 1.42;
  const yBottom = -height / 2;
  const yTop = height / 2;

  // Outer cylinder — front 210 deg arc mapped cleanly with design texture, rest pure ceramic
  const wrapHalfAngle = (105 * Math.PI) / 180;
  for (let i = 0; i < segs; i++) {
    const a0 = -Math.PI + (i / segs) * Math.PI * 2;
    const a1 = -Math.PI + ((i + 1) / segs) * Math.PI * 2;
    const mid = (a0 + a1) * 0.5;
    const sin0 = Math.sin(a0);
    const cos0 = Math.cos(a0);
    const sin1 = Math.sin(a1);
    const cos1 = Math.cos(a1);

    const p0: [number, number, number] = [radius * sin0, yBottom, radius * cos0];
    const p1: [number, number, number] = [radius * sin1, yBottom, radius * cos1];
    const p2: [number, number, number] = [radius * sin1, yTop, radius * cos1];
    const p3: [number, number, number] = [radius * sin0, yTop, radius * cos0];
    const n: [number, number, number] = [Math.sin(mid), 0, Math.cos(mid)];

    const inWrap = mid >= -wrapHalfAngle && mid <= wrapHalfAngle;
    if (inWrap) {
      const u0 = (a0 + wrapHalfAngle) / (wrapHalfAngle * 2);
      const u1 = (a1 + wrapHalfAngle) / (wrapHalfAngle * 2);
      pushQuad(wrapPart, p0, p1, p2, p3, n, [u0, 0.96], [u1, 0.96], [u1, 0.04], [u0, 0.04]);
    } else {
      pushQuad(ceramicPart, p0, p1, p2, p3, n);
    }

    // Inner hollow cylinder wall (facing inward)
    const ip0: [number, number, number] = [innerRadius * sin1, yBottom + 0.08, innerRadius * cos1];
    const ip1: [number, number, number] = [innerRadius * sin0, yBottom + 0.08, innerRadius * cos0];
    const ip2: [number, number, number] = [innerRadius * sin0, yTop, innerRadius * cos0];
    const ip3: [number, number, number] = [innerRadius * sin1, yTop, innerRadius * cos1];
    pushQuad(ceramicPart, ip0, ip1, ip2, ip3, [-Math.sin(mid), 0, -Math.cos(mid)]);

    // Top rim ring
    pushQuad(
      ceramicPart,
      [radius * sin0, yTop, radius * cos0],
      [radius * sin1, yTop, radius * cos1],
      [innerRadius * sin1, yTop, innerRadius * cos1],
      [innerRadius * sin0, yTop, innerRadius * cos0],
      [0, 1, 0]
    );

    // Inner floor & outer base disc triangles via degenerate quad
    pushQuad(
      ceramicPart,
      [0, yBottom + 0.08, 0],
      [innerRadius * sin0, yBottom + 0.08, innerRadius * cos0],
      [innerRadius * sin1, yBottom + 0.08, innerRadius * cos1],
      [0, yBottom + 0.08, 0],
      [0, 1, 0]
    );
    pushQuad(
      ceramicPart,
      [0, yBottom, 0],
      [radius * sin1, yBottom, radius * cos1],
      [radius * sin0, yBottom, radius * cos0],
      [0, yBottom, 0],
      [0, -1, 0]
    );
  }

  // Curved C-Handle on the right (+X side)
  const handleSteps = 16;
  const ringSegs = 10;
  const tubeR = 0.085;
  const handleCenterX = radius - 0.02;
  const handleRx = 0.42;
  const handleRy = 0.44;
  const ringPoints: Array<Array<[number, number, number]>> = [];
  const ringCenters: Array<[number, number, number]> = [];

  for (let i = 0; i <= handleSteps; i++) {
    const t = -Math.PI * 0.48 + (i / handleSteps) * Math.PI * 0.96;
    const cx = handleCenterX + Math.cos(t) * handleRx;
    const cy = Math.sin(t) * handleRy;
    ringCenters.push([cx, cy, 0]);

    // Tangent in XY plane
    const tx = -Math.sin(t) * handleRx;
    const ty = Math.cos(t) * handleRy;
    const tLen = Math.hypot(tx, ty) || 1;
    // Outward normal in XY plane
    const nx = ty / tLen;
    const ny = -tx / tLen;

    const ring: Array<[number, number, number]> = [];
    for (let j = 0; j < ringSegs; j++) {
      const phi = (j / ringSegs) * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      ring.push([cx + nx * cosP * tubeR, cy + ny * cosP * tubeR, sinP * tubeR]);
    }
    ringPoints.push(ring);
  }

  for (let i = 0; i < handleSteps; i++) {
    const r0 = ringPoints[i];
    const r1 = ringPoints[i + 1];
    const c0 = ringCenters[i];
    for (let j = 0; j < ringSegs; j++) {
      const jn = (j + 1) % ringSegs;
      const p0 = r0[j];
      const p1 = r1[j];
      const p2 = r1[jn];
      const p3 = r0[jn];
      const nx = (p0[0] + p3[0]) * 0.5 - c0[0];
      const ny = (p0[1] + p3[1]) * 0.5 - c0[1];
      const nz = (p0[2] + p3[2]) * 0.5 - c0[2];
      const len = Math.hypot(nx, ny, nz) || 1;
      pushQuad(ceramicPart, p0, p1, p2, p3, [nx / len, ny / len, nz / len]);
    }
  }

  return [ceramicPart, wrapPart];
}

function buildToteBagGeometry(): MeshPart[] {
  // Natural unbleached heavy canvas cloth
  const clothPart = createEmptyPart([0.92, 0.88, 0.8], false, 10, 0.06);
  const strapPart = createEmptyPart([0.85, 0.79, 0.69], false, 10, 0.05);
  const artPart = createEmptyPart([0.92, 0.88, 0.8], true, 12, 0.06);

  // Main gusseted bag body
  const bw = 1.48;
  const bh = 1.62;
  const bd = 0.24;
  const yCenter = -0.22;
  pushBox(clothPart, 0, yCenter, 0, bw, bh, bd);

  // Top stitched hem strip
  pushBox(clothPart, 0, yCenter + bh / 2 - 0.05, 0, bw + 0.02, 0.1, bd + 0.015);

  // Front print area textured with user's design
  const pw = bw * 0.72;
  const ph = bh * 0.64;
  const pz = bd / 2 + 0.012;
  const py = yCenter - 0.03;
  pushQuad(
    artPart,
    [-pw / 2, py - ph / 2, pz],
    [pw / 2, py - ph / 2, pz],
    [pw / 2, py + ph / 2, pz],
    [-pw / 2, py + ph / 2, pz],
    [0, 0, 1],
    [0, 1],
    [1, 1],
    [1, 0],
    [0, 0]
  );

  // Twin arched cotton shoulder straps (front & back)
  const strapSegs = 14;
  const strapW = 0.1;
  const strapT = 0.025;
  const archSpanX = 0.36;
  const archHeight = 0.62;
  const baseTopY = yCenter + bh / 2 - 0.04;

  for (const zOff of [bd / 2 - 0.03, -bd / 2 + 0.03]) {
    for (let i = 0; i < strapSegs; i++) {
      const a0 = Math.PI - (i / strapSegs) * Math.PI;
      const a1 = Math.PI - ((i + 1) / strapSegs) * Math.PI;
      const x0 = Math.cos(a0) * archSpanX;
      const y0 = baseTopY + Math.sin(a0) * archHeight;
      const x1 = Math.cos(a1) * archSpanX;
      const y1 = baseTopY + Math.sin(a1) * archHeight;
      const cx = (x0 + x1) * 0.5;
      const cy = (y0 + y1) * 0.5;
      const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.03;
      const wBox = Math.max(strapW * 0.75, Math.abs(x1 - x0) + 0.075);
      const hBox = Math.max(0.075, Math.abs(y1 - y0) + 0.045);
      pushBox(strapPart, cx, cy, zOff, Math.min(wBox, segLen + 0.08), hBox, strapT);
    }
  }

  return [clothPart, strapPart, artPart];
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function Preview3D({ designImageUrl, onClose }: Preview3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [shape, setShape] = useState<Preview3DShape>('frame');
  const [webglError, setWebglError] = useState<string | null>(null);

  // Camera state stored in ref for zero-lag on-demand rendering
  const camRef = useRef({
    yaw: 0.35,
    pitch: 0.16,
    distance: 4.1,
    dragging: false,
    lastX: 0,
    lastY: 0,
    isVisible: true,
  });

  // WebGL resources stored in ref for clean teardown & on-demand redraw
  const glStateRef = useRef<{
    gl: WebGLRenderingContext;
    program: WebGLProgram;
    vShader: WebGLShader;
    fShader: WebGLShader;
    texture: WebGLTexture | null;
    hasTexture: boolean;
    gpuParts: GpuPart[];
    locs: {
      aPosition: number;
      aNormal: number;
      aUv: number;
      uMvp: WebGLUniformLocation | null;
      uModel: WebGLUniformLocation | null;
      uBaseColor: WebGLUniformLocation | null;
      uUseTexture: WebGLUniformLocation | null;
      uHasTexture: WebGLUniformLocation | null;
      uShininess: WebGLUniformLocation | null;
      uSpecularStrength: WebGLUniformLocation | null;
      uCameraPos: WebGLUniformLocation | null;
      uSampler: WebGLUniformLocation | null;
    };
  } | null>(null);

  const renderFrameRef = useRef<() => void>(() => undefined);

  const clearGpuParts = (gl: WebGLRenderingContext, parts: GpuPart[]) => {
    for (const p of parts) {
      gl.deleteBuffer(p.posBuf);
      gl.deleteBuffer(p.normBuf);
      gl.deleteBuffer(p.uvBuf);
      gl.deleteBuffer(p.idxBuf);
    }
  };

  const uploadShapeGeometry = (nextShape: Preview3DShape) => {
    const st = glStateRef.current;
    if (!st) return;
    const { gl } = st;
    clearGpuParts(gl, st.gpuParts);

    const meshParts =
      nextShape === 'mug'
        ? buildCeramicMugGeometry()
        : nextShape === 'tote'
          ? buildToteBagGeometry()
          : buildFramedArtGeometry();

    const gpuParts: GpuPart[] = [];
    for (const part of meshParts) {
      const posBuf = gl.createBuffer();
      const normBuf = gl.createBuffer();
      const uvBuf = gl.createBuffer();
      const idxBuf = gl.createBuffer();
      if (!posBuf || !normBuf || !uvBuf || !idxBuf) continue;

      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(part.positions), gl.STATIC_DRAW);

      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(part.normals), gl.STATIC_DRAW);

      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(part.uvs), gl.STATIC_DRAW);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(part.indices), gl.STATIC_DRAW);

      gpuParts.push({
        posBuf,
        normBuf,
        uvBuf,
        idxBuf,
        count: part.indices.length,
        color: part.color,
        useTexture: part.useTexture,
        shininess: part.shininess,
        specularStrength: part.specularStrength,
      });
    }

    st.gpuParts = gpuParts;
  };

  // Initialize Raw WebGL1 context ONCE on mount & full teardown on unmount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = (canvas.getContext('webgl', {
      antialias: true,
      alpha: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: false,
    }) ||
      canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;

    if (!gl) {
      setWebglError(
        'Aapke PC/browser par WebGL 3D support available nahi hai — koi masla nahi, neeche 2D Mockup Studio bilkul normal aur fast kaam kar raha hai.'
      );
      return;
    }

    const vShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vShader || !fShader) {
      setWebglError('3D shader initialize nahi ho saka — 2D Mockup Studio use karein.');
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setWebglError('3D program start nahi ho saka — 2D Mockup Studio use karein.');
      return;
    }
    gl.attachShader(program, vShader);
    gl.attachShader(program, fShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vShader);
      gl.deleteShader(fShader);
      setWebglError('3D preview link nahi ho saka — 2D Mockup Studio use karein.');
      return;
    }

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // 1x1 white placeholder pixel until design texture uploads
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));

    const locs = {
      aPosition: gl.getAttribLocation(program, 'aPosition'),
      aNormal: gl.getAttribLocation(program, 'aNormal'),
      aUv: gl.getAttribLocation(program, 'aUv'),
      uMvp: gl.getUniformLocation(program, 'uMvp'),
      uModel: gl.getUniformLocation(program, 'uModel'),
      uBaseColor: gl.getUniformLocation(program, 'uBaseColor'),
      uUseTexture: gl.getUniformLocation(program, 'uUseTexture'),
      uHasTexture: gl.getUniformLocation(program, 'uHasTexture'),
      uShininess: gl.getUniformLocation(program, 'uShininess'),
      uSpecularStrength: gl.getUniformLocation(program, 'uSpecularStrength'),
      uCameraPos: gl.getUniformLocation(program, 'uCameraPos'),
      uSampler: gl.getUniformLocation(program, 'uSampler'),
    };

    glStateRef.current = {
      gl,
      program,
      vShader,
      fShader,
      texture,
      hasTexture: false,
      gpuParts: [],
      locs,
    };

    const syncCanvasBufferSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      // Strict cap: max 720x540 drawing buffer for lightweight laptops
      const targetW = Math.max(240, Math.min(720, Math.round((rect.width || 640) * dpr)));
      const targetH = Math.max(180, Math.min(540, Math.round((rect.height || 360) * dpr)));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    // On-demand single-frame renderer (ZERO idle animation loop!)
    const renderFrame = () => {
      const st = glStateRef.current;
      if (!st || !camRef.current.isVisible || document.hidden) return;
      syncCanvasBufferSize();

      const { gl: g, program: prog, locs: l } = st;
      g.viewport(0, 0, canvas.width, canvas.height);
      // Midnight studio background (#0c1322)
      g.clearColor(0.047, 0.075, 0.133, 1.0);
      g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
      g.enable(g.DEPTH_TEST);
      g.enable(g.CULL_FACE);
      g.cullFace(g.BACK);

      g.useProgram(prog);

      const aspect = canvas.width / Math.max(1, canvas.height);
      const proj = mat4Perspective((40 * Math.PI) / 180, aspect, 0.1, 40.0);
      const view = mat4Translate(0, 0, -camRef.current.distance);
      const rotX = mat4RotateX(camRef.current.pitch);
      const rotY = mat4RotateY(camRef.current.yaw);
      const model = mat4Multiply(rotX, rotY);
      const mvp = mat4Multiply(proj, mat4Multiply(view, model));

      g.uniformMatrix4fv(l.uMvp, false, mvp);
      g.uniformMatrix4fv(l.uModel, false, model);
      g.uniform3f(l.uCameraPos, 0, 0, camRef.current.distance);
      g.uniform1f(l.uHasTexture, st.hasTexture ? 1.0 : 0.0);

      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, st.texture);
      g.uniform1i(l.uSampler, 0);

      for (const part of st.gpuParts) {
        g.uniform3f(l.uBaseColor, part.color[0], part.color[1], part.color[2]);
        g.uniform1f(l.uUseTexture, part.useTexture ? 1.0 : 0.0);
        g.uniform1f(l.uShininess, part.shininess);
        g.uniform1f(l.uSpecularStrength, part.specularStrength);

        g.bindBuffer(g.ARRAY_BUFFER, part.posBuf);
        g.enableVertexAttribArray(l.aPosition);
        g.vertexAttribPointer(l.aPosition, 3, g.FLOAT, false, 0, 0);

        g.bindBuffer(g.ARRAY_BUFFER, part.normBuf);
        g.enableVertexAttribArray(l.aNormal);
        g.vertexAttribPointer(l.aNormal, 3, g.FLOAT, false, 0, 0);

        g.bindBuffer(g.ARRAY_BUFFER, part.uvBuf);
        g.enableVertexAttribArray(l.aUv);
        g.vertexAttribPointer(l.aUv, 2, g.FLOAT, false, 0, 0);

        g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, part.idxBuf);
        g.drawElements(g.TRIANGLES, part.count, g.UNSIGNED_SHORT, 0);
      }
    };

    renderFrameRef.current = renderFrame;
    uploadShapeGeometry(shape);
    renderFrame();

    // Pause rendering when off-screen or tab hidden
    const onVisChange = () => {
      if (!document.hidden && camRef.current.isVisible) {
        renderFrame();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined' && containerRef.current) {
      io = new IntersectionObserver(
        (entries) => {
          const visible = entries.some((entry) => entry.isIntersecting);
          camRef.current.isVisible = visible;
          if (visible && !document.hidden) {
            renderFrame();
          }
        },
        { threshold: 0.05 }
      );
      io.observe(containerRef.current);
    }

    const onResize = () => renderFrame();
    window.addEventListener('resize', onResize);

    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('resize', onResize);
      io?.disconnect();

      const st = glStateRef.current;
      if (st) {
        clearGpuParts(st.gl, st.gpuParts);
        if (st.texture) st.gl.deleteTexture(st.texture);
        st.gl.deleteProgram(st.program);
        st.gl.deleteShader(st.vShader);
        st.gl.deleteShader(st.fShader);
        const loseExt = st.gl.getExtension('WEBGL_lose_context');
        loseExt?.loseContext();
        glStateRef.current = null;
      }
    };
  }, []);

  // Re-upload geometry when user switches between Framed Art / Ceramic Mug / Tote Bag
  useEffect(() => {
    if (!glStateRef.current) return;
    uploadShapeGeometry(shape);
    renderFrameRef.current();
  }, [shape]);

  // Upload user's current design image as WebGL texture whenever design changes
  useEffect(() => {
    const st = glStateRef.current;
    if (!st) return;

    if (!designImageUrl) {
      st.hasTexture = false;
      renderFrameRef.current();
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled || !glStateRef.current) return;
      const { gl, texture } = glStateRef.current;
      if (!texture) return;
      // Draw onto an offscreen 512x512 square canvas (power-of-two friendly & lightweight for WebGL1)
      const texCanvas = document.createElement('canvas');
      texCanvas.width = 512;
      texCanvas.height = 512;
      const ctx = texCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 512, 512);
        const scale = Math.min(512 / Math.max(1, img.naturalWidth), 512 / Math.max(1, img.naturalHeight));
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(img, (512 - dw) / 2, (512 - dh) / 2, dw, dh);
      }

      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texCanvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      glStateRef.current.hasTexture = true;
      renderFrameRef.current();
    };
    img.onerror = () => {
      if (cancelled || !glStateRef.current) return;
      glStateRef.current.hasTexture = false;
      renderFrameRef.current();
    };
    img.src = designImageUrl;

    return () => {
      cancelled = true;
    };
  }, [designImageUrl]);

  // Pointer drag + wheel zoom handlers (render ONLY on user input)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    camRef.current.dragging = true;
    camRef.current.lastX = e.clientX;
    camRef.current.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!camRef.current.dragging) return;
    const dx = e.clientX - camRef.current.lastX;
    const dy = e.clientY - camRef.current.lastY;
    camRef.current.lastX = e.clientX;
    camRef.current.lastY = e.clientY;
    camRef.current.yaw += dx * 0.011;
    camRef.current.pitch = Math.max(-1.15, Math.min(1.15, camRef.current.pitch + dy * 0.011));
    renderFrameRef.current();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    camRef.current.dragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.28 : -0.28;
    camRef.current.distance = Math.max(2.4, Math.min(7.0, camRef.current.distance + delta));
    renderFrameRef.current();
  };

  const adjustZoom = (delta: number) => {
    camRef.current.distance = Math.max(2.4, Math.min(7.0, camRef.current.distance + delta));
    renderFrameRef.current();
  };

  const resetCamera = () => {
    camRef.current.yaw = 0.35;
    camRef.current.pitch = 0.16;
    camRef.current.distance = 4.1;
    renderFrameRef.current();
  };

  return (
    <div
      ref={containerRef}
      className="bg-white border border-cyan-500/40 rounded-xl p-4 space-y-3 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Box className="w-4 h-4 text-cyan-500 shrink-0" />
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              3D Product Preview (Optional · Lightweight WebGL1)
            </h3>
            <p className="text-[11px] text-slate-500">
              Drag karke 360° ghumayein · Mouse wheel ya +/- se zoom karein · Zero idle CPU · 2D Export untouched
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
        >
          <X className="w-3.5 h-3.5" />
          <span>Close 3D</span>
        </button>
      </div>

      {/* 3 Shape Switcher + Zoom/Reset Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { id: 'frame', label: 'Framed Wall Art' },
              { id: 'mug', label: 'Ceramic Mug' },
              { id: 'tote', label: 'Tote Bag' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setShape(item.id)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                shape === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => adjustZoom(-0.35)}
            aria-label="Zoom in 3D preview"
            className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            title="Zoom In"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(0.35)}
            aria-label="Zoom out 3D preview"
            className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            title="Zoom Out"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetCamera}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {webglError ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-6 text-center text-xs text-amber-900">
          {webglError}
        </div>
      ) : (
        <div className="rounded-lg overflow-hidden border border-slate-200 bg-[#0c1322] relative">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className="w-full h-[320px] sm:h-[360px] block cursor-grab active:cursor-grabbing touch-none"
          />
          <div className="absolute bottom-2 left-2.5 px-2 py-0.5 rounded bg-slate-900/75 text-[10px] text-cyan-300 font-medium pointer-events-none">
            Drag to Rotate · Scroll to Zoom · On-Demand Render
          </div>
        </div>
      )}
    </div>
  );
}

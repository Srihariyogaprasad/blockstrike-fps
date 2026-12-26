"use client";

import { useEffect, useRef } from "react";

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.,0.)), f.x),
             mix(hash21(i + vec2(0.,1.)), hash21(i + vec2(1.,1.)), f.x), f.y);
}
float fbm(vec2 p) {
  float value = 0.0, amp = 0.52;
  mat2 rot = mat2(1.62, 1.18, -1.18, 1.62);
  for (int i = 0; i < 5; i++) {
    value += amp * noise2(p);
    p = rot * p + 17.13;
    amp *= 0.5;
  }
  return value;
}
void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution;
  float aspect = u_resolution.x / u_resolution.y;
  vec2 p = vec2(uv.x * aspect, uv.y);
  float time = u_time;
  vec3 color = mix(vec3(0.039,0.075,0.13), vec3(0.059,0.184,0.29), smoothstep(0.0,0.58,uv.y));
  color = mix(color, vec3(0.086,0.137,0.239), smoothstep(0.62,1.0,uv.y) * 0.75);
  float horizon = exp(-pow((uv.y - 0.12) / 0.24, 2.0));
  color += vec3(0.018,0.045,0.055) * horizon;

  vec2 slowFlow = vec2(time * 0.009, -time * 0.004);
  vec2 domain = p + vec2(sin(time * 0.023 + p.y * 2.0) * 0.045, cos(time * 0.018 + p.x * 1.4) * 0.018);
  float cloudA = fbm(domain * vec2(1.25, 1.8) + slowFlow);
  float cloudB = fbm(domain * vec2(2.7, 3.1) - slowFlow * 0.7 + vec2(cloudA * 0.8));
  float highDetail = fbm(domain * vec2(6.2, 5.0) + vec2(cloudB * 1.7, time * 0.006));

  // Irregular, gently leaning folds are shaped by several noise scales rather than a repeated stripe grid.
  float foldPhase = domain.x * 16.5 + (cloudA - 0.5) * 22.0 + (cloudB - 0.5) * 15.0 + (uv.y - 0.5) * (cloudB - 0.5) * 12.0;
  float foldLight = 0.48 + 0.52 * pow(max(0.0, 0.5 + 0.5 * sin(foldPhase)), 1.7);
  float veil = smoothstep(0.28, 0.63, cloudA) * (0.42 + 0.58 * smoothstep(0.22, 0.76, cloudB));
  float filament = smoothstep(0.36, 0.78, highDetail);
  float curtainBase = 0.34 + (cloudA - 0.5) * 0.1 + sin(domain.x * 3.1 + cloudB * 4.0) * 0.025;
  float curtainTop = 0.88 + (cloudB - 0.5) * 0.08;
  float curtainShape = smoothstep(curtainBase, curtainBase + 0.13, uv.y) * (1.0 - smoothstep(curtainTop - 0.12, curtainTop, uv.y));
  float luminous = foldLight * veil * (0.58 + filament * 0.42) * curtainShape;
  float breathe = 0.96 + 0.04 * sin(time * 0.22 + cloudA * 4.0);
  float greenCenter = 0.43 + (cloudA - 0.5) * 0.065;
  float cyanCenter = 0.59 + (cloudB - 0.5) * 0.07;
  float violetCenter = 0.755 + (highDetail - 0.5) * 0.045;
  float greenBand = exp(-pow((uv.y - greenCenter) / 0.12, 2.0));
  float cyanBand = exp(-pow((uv.y - cyanCenter) / 0.14, 2.0));
  float violetBand = exp(-pow((uv.y - violetCenter) / 0.09, 2.0));
  color += vec3(0.045, 0.72, 0.39) * luminous * greenBand * 0.54 * breathe;
  color += vec3(0.035, 0.48, 0.68) * luminous * cyanBand * 0.32 * breathe;
  color += vec3(0.34, 0.09, 0.43) * luminous * violetBand * 0.15;

  vec2 starCell = floor(uv * vec2(aspect * 210.0, 120.0));
  float star = step(0.9978, hash21(starCell));
  float twinkle = 0.72 + 0.28 * sin(time * 0.8 + hash21(starCell + 7.0) * 6.28);
  color += vec3(0.62,0.78,0.9) * star * twinkle * smoothstep(0.32,0.75,uv.y) * (1.0 - luminous * 0.7);

  float grain = (hash21(gl_FragCoord.xy + fract(time * 0.13) * 91.0) - 0.5) * 0.026;
  color += vec3(grain);
  outColor = vec4(color, 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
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

export default function CursorAura() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = reducedQuery.matches;
    let frame = 0;
    let startTime = 0;

    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false });
    const vertex = gl ? compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER) : null;
    const fragment = gl ? compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER) : null;
    const program = gl && vertex && fragment ? gl.createProgram() : null;
    if (gl && program && vertex && fragment) {
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
    }
    const webglReady = Boolean(gl && program && gl.getProgramParameter(program, gl.LINK_STATUS));
    let context2d: CanvasRenderingContext2D | null = null;

    if (webglReady && gl && program) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
      gl.useProgram(program);
      const position = gl.getAttribLocation(program, "a_position");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    } else {
      // WebGL2 unavailable: use a small noise-rendered image and let the canvas scale it.
      context2d = canvas.getContext("2d");
    }

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, context2d ? 0.32 : 1.35);
      canvas.width = Math.max(240, Math.floor(window.innerWidth * ratio));
      canvas.height = Math.max(160, Math.floor(window.innerHeight * ratio));
      if (gl && webglReady) gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const hash = (x: number, y: number) => {
      const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return value - Math.floor(value);
    };
    const noise = (x: number, y: number) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
      return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
    };

    const render2d = (time: number, focusX: number, focusY: number) => {
      if (!context2d) return;
      const width = canvas.width, height = canvas.height;
      const image = context2d.createImageData(width, height);
      const data = image.data;
      for (let py = 0; py < height; py++) {
        const y = 1 - py / height;
        for (let px = 0; px < width; px++) {
          const x = px / width;
          const warpedY = y + focusY;
          const warpA = noise(x * 2 + focusX + time * 0.00009, warpedY * 2.2);
          const warpB = noise(x * 4 - time * 0.00005, warpedY * 3.4) + noise(x * 7 + warpA, warpedY * 5) * 0.35;
          const phase = (x + focusX) * 36 + (warpA - 0.5) * 24 + (warpB - 0.5) * 15 + (y - 0.5) * (warpB - 0.5) * 12;
          const pleat = 0.48 + 0.52 * Math.pow(Math.max(0, 0.5 + 0.5 * Math.sin(phase)), 1.7);
          const veil = Math.max(0, Math.min(1, (warpA - 0.27) / 0.36)) * (0.42 + 0.58 * Math.max(0, Math.min(1, (warpB - 0.2) / 0.55)));
          const wisps = 0.58 + noise(x * 9 + warpB * 2, y * 6) * 0.42;
          const base = 0.34 + (warpA - 0.5) * 0.1 + Math.sin(x * 4 + warpB * 4) * 0.025;
          const edge = Math.max(0, Math.min(1, (y - base) / 0.13)) * Math.max(0, Math.min(1, (0.9 - y) / 0.13));
          const emission = pleat * veil * wisps * edge;
          const g = Math.exp(-Math.pow((y - (0.43 + (warpA - 0.5) * 0.065)) / 0.12, 2)) * emission;
          const c = Math.exp(-Math.pow((y - (0.59 + (warpB - 0.5) * 0.07)) / 0.14, 2)) * emission;
          const v = Math.exp(-Math.pow((y - (0.755 + (warpA - 0.5) * 0.045)) / 0.09, 2)) * emission;
          const grain = (hash(px + Math.floor(time * 0.03), py) - 0.5) * 6.5;
          const i = (py * width + px) * 4;
          data[i] = 10 + g * 12 + c * 3 + v * 8 + grain;
          data[i + 1] = 29 + g * 144 + c * 82 + v * 18 + grain;
          data[i + 2] = 51 + g * 72 + c * 124 + v * 78 + grain;
          data[i + 3] = 255;
        }
      }
      context2d.putImageData(image, 0, 0);
    };

    const draw = (time: number) => {
      if (!startTime) startTime = time;
      const elapsed = reducedMotion ? 0 : time - startTime;
      if (gl && webglReady && program) {
        gl.useProgram(program);
        gl.uniform2f(gl.getUniformLocation(program, "u_resolution"), canvas.width, canvas.height);
        gl.uniform1f(gl.getUniformLocation(program, "u_time"), elapsed * 0.001);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        render2d(
          elapsed,
          Math.sin(elapsed * 0.00018) * 0.08,
          Math.cos(elapsed * 0.00012) * 0.035
        );
      }
      if (!reducedMotion) frame = window.requestAnimationFrame(draw);
    };

    const updateReduced = () => {
      reducedMotion = reducedQuery.matches;
      window.cancelAnimationFrame(frame);
      startTime = 0;
      frame = window.requestAnimationFrame(draw);
    };
    reducedQuery.addEventListener("change", updateReduced);
    window.addEventListener("resize", resize);
    resize();
    frame = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(frame);
      reducedQuery.removeEventListener("change", updateReduced);
      window.removeEventListener("resize", resize);
      if (gl && program) gl.deleteProgram(program);
      if (gl && vertex) gl.deleteShader(vertex);
      if (gl && fragment) gl.deleteShader(fragment);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 print:hidden"
      style={{ width: "100vw", height: "100vh" }}
    />
  );
}

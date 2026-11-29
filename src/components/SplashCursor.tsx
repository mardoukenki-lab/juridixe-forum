import { useEffect, useRef } from 'react';

export interface SplashCursorProps {
  /** Enable cycling rainbow colors */
  rainbow?: boolean;
  /** Splat radius multiplier (default: 1) */
  size?: number;
  /** Pointer velocity force multiplier (default: 1) */
  force?: number;
  /** Vorticity / swirl intensity (default: 3) */
  swirl?: number;
  /** Trail persistence multiplier (default: 1) */
  trail?: number;
  /** Trigger an extra fluid splash on pointer down / click */
  clickSplash?: boolean;
  /** Constrain canvas & pointer tracking to parent container instead of fixed viewport */
  contained?: boolean;
  /** Simulation resolution */
  simResolution?: number;
  /** Dye resolution */
  dyeResolution?: number;
  className?: string;
}

interface ColorRGB {
  r: number;
  g: number;
  b: number;
}

interface PointerState {
  id: number;
  texcoordX: number;
  texcoordY: number;
  prevTexcoordX: number;
  prevTexcoordY: number;
  deltaX: number;
  deltaY: number;
  down: boolean;
  moved: boolean;
  color: ColorRGB;
}

interface FBO {
  texture: WebGLTexture;
  fbo: WebGLFramebuffer;
  width: number;
  height: number;
  texelSizeX: number;
  texelSizeY: number;
  attach: (id: number) => number;
}

interface DoubleFBO {
  width: number;
  height: number;
  texelSizeX: number;
  texelSizeY: number;
  read: FBO;
  write: FBO;
  swap: () => void;
}

interface FormatSpec {
  internalFormat: number;
  format: number;
}

function HSVtoRGB(h: number, s: number, v: number): ColorRGB {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);

  switch (i % 6) {
    case 0:
      return { r: v, g: t, b: p };
    case 1:
      return { r: q, g: v, b: p };
    case 2:
      return { r: p, g: v, b: t };
    case 3:
      return { r: p, g: q, b: v };
    case 4:
      return { r: t, g: p, b: v };
    default:
      return { r: v, g: p, b: q };
  }
}

function generateRainbowColor(hueOffset?: number): ColorRGB {
  const hue = hueOffset !== undefined ? ((hueOffset % 1) + 1) % 1 : Math.random();
  const c = HSVtoRGB(hue, 0.85, 1.0);
  return {
    r: c.r * 0.22,
    g: c.g * 0.22,
    b: c.b * 0.22,
  };
}

function getBrandColor(): ColorRGB {
  // Subtle Juridixe sapphire / gold palette when rainbow is disabled
  const palette: ColorRGB[] = [
    { r: 0.02, g: 0.14, b: 0.28 },
    { r: 0.08, g: 0.25, b: 0.45 },
    { r: 0.48, g: 0.36, b: 0.12 },
  ];
  return palette[Math.floor(Math.random() * palette.length)];
}

export default function SplashCursor({
  rainbow = true,
  size = 1,
  force = 1,
  swirl = 3,
  trail = 1,
  clickSplash = true,
  contained = false,
  simResolution = 128,
  dyeResolution = 768,
  className = '',
}: SplashCursorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const maybeCanvas = canvasRef.current;
    if (!maybeCanvas) return;
    const canvas: HTMLCanvasElement = maybeCanvas;

    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const hostElement: HTMLElement | Window = contained
      ? (canvas.parentElement ?? window)
      : window;

    const config = {
      SIM_RESOLUTION: simResolution,
      DYE_RESOLUTION: dyeResolution,
      DENSITY_DISSIPATION: Math.max(0.6, 3.2 / Math.max(0.25, trail)),
      VELOCITY_DISSIPATION: 2.0,
      PRESSURE: 0.1,
      PRESSURE_ITERATIONS: 20,
      CURL: swirl,
      SPLAT_RADIUS: 0.22 * Math.max(0.2, size),
      SPLAT_FORCE: 6000 * Math.max(0.1, force),
      SHADING: true,
      COLOR_UPDATE_SPEED: 10,
      BACK_COLOR: { r: 0, g: 0, b: 0 },
      TRANSPARENT: true,
    };

    const params: WebGLContextAttributes = {
      alpha: true,
      depth: false,
      stencil: false,
      antialias: false,
      preserveDrawingBuffer: false,
      premultipliedAlpha: false,
    };

    let gl: WebGL2RenderingContext | WebGLRenderingContext | null = canvas.getContext('webgl2', params) as
      | WebGL2RenderingContext
      | null;
    const isWebGL2 = Boolean(gl);
    if (!gl) {
      gl =
        (canvas.getContext('webgl', params) as WebGLRenderingContext | null) ||
        (canvas.getContext('experimental-webgl', params) as WebGLRenderingContext | null);
    }
    if (!gl) return;

    const ctx = gl;

    let halfFloatExt: OES_texture_half_float | null = null;
    let supportLinearFiltering: unknown = null;

    if (isWebGL2) {
      (ctx as WebGL2RenderingContext).getExtension('EXT_color_buffer_float');
      supportLinearFiltering = ctx.getExtension('OES_texture_float_linear');
    } else {
      halfFloatExt = ctx.getExtension('OES_texture_half_float');
      supportLinearFiltering = ctx.getExtension('OES_texture_half_float_linear');
    }

    const halfFloatTexType = isWebGL2
      ? (ctx as WebGL2RenderingContext).HALF_FLOAT
      : (halfFloatExt?.HALF_FLOAT_OES ?? ctx.UNSIGNED_BYTE);

    function supportRenderTextureFormat(internalFormat: number, format: number, type: number): boolean {
      const texture = ctx.createTexture();
      if (!texture) return false;
      ctx.bindTexture(ctx.TEXTURE_2D, texture);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.NEAREST);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MAG_FILTER, ctx.NEAREST);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE);
      ctx.texImage2D(ctx.TEXTURE_2D, 0, internalFormat, 4, 4, 0, format, type, null);

      const fbo = ctx.createFramebuffer();
      if (!fbo) {
        ctx.deleteTexture(texture);
        return false;
      }
      ctx.bindFramebuffer(ctx.FRAMEBUFFER, fbo);
      ctx.framebufferTexture2D(ctx.FRAMEBUFFER, ctx.COLOR_ATTACHMENT0, ctx.TEXTURE_2D, texture, 0);
      const status = ctx.checkFramebufferStatus(ctx.FRAMEBUFFER);

      ctx.bindFramebuffer(ctx.FRAMEBUFFER, null);
      ctx.deleteFramebuffer(fbo);
      ctx.deleteTexture(texture);
      return status === ctx.FRAMEBUFFER_COMPLETE;
    }

    function getSupportedFormat(internalFormat: number, format: number, type: number): FormatSpec | null {
      if (!supportRenderTextureFormat(internalFormat, format, type)) {
        if (isWebGL2) {
          const gl2 = ctx as WebGL2RenderingContext;
          if (internalFormat === gl2.R16F) return getSupportedFormat(gl2.RG16F, gl2.RG, type);
          if (internalFormat === gl2.RG16F) return getSupportedFormat(gl2.RGBA16F, gl2.RGBA, type);
        }
        return null;
      }
      return { internalFormat, format };
    }

    let formatRGBA: FormatSpec | null = null;
    let formatRG: FormatSpec | null = null;
    let formatR: FormatSpec | null = null;

    if (isWebGL2) {
      const gl2 = ctx as WebGL2RenderingContext;
      formatRGBA = getSupportedFormat(gl2.RGBA16F, gl2.RGBA, halfFloatTexType);
      formatRG = getSupportedFormat(gl2.RG16F, gl2.RG, halfFloatTexType);
      formatR = getSupportedFormat(gl2.R16F, gl2.RED, halfFloatTexType);
    } else {
      formatRGBA = getSupportedFormat(ctx.RGBA, ctx.RGBA, halfFloatTexType);
      formatRG = formatRGBA;
      formatR = formatRGBA;
    }

    if (!formatRGBA || !formatRG || !formatR) {
      return;
    }

    const filteringSupported = Boolean(supportLinearFiltering);

    function compileShader(type: number, source: string, keywords?: string[]): WebGLShader | null {
      const prefix = keywords?.length ? keywords.map((k) => `#define ${k}\n`).join('') : '';
      const shader = ctx.createShader(type);
      if (!shader) return null;
      ctx.shaderSource(shader, prefix + source);
      ctx.compileShader(shader);
      if (!ctx.getShaderParameter(shader, ctx.COMPILE_STATUS)) {
        ctx.deleteShader(shader);
        return null;
      }
      return shader;
    }

    function createProgram(vertexShader: WebGLShader | null, fragmentShader: WebGLShader | null): WebGLProgram | null {
      if (!vertexShader || !fragmentShader) return null;
      const program = ctx.createProgram();
      if (!program) return null;
      ctx.attachShader(program, vertexShader);
      ctx.attachShader(program, fragmentShader);
      ctx.linkProgram(program);
      if (!ctx.getProgramParameter(program, ctx.LINK_STATUS)) {
        ctx.deleteProgram(program);
        return null;
      }
      return program;
    }

    function getUniforms(program: WebGLProgram): Record<string, WebGLUniformLocation | null> {
      const uniforms: Record<string, WebGLUniformLocation | null> = {};
      const count = ctx.getProgramParameter(program, ctx.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < count; i++) {
        const info = ctx.getActiveUniform(program, i);
        if (info) {
          uniforms[info.name] = ctx.getUniformLocation(program, info.name);
        }
      }
      return uniforms;
    }

    class Program {
      program: WebGLProgram;
      uniforms: Record<string, WebGLUniformLocation | null>;

      constructor(vertexShader: WebGLShader, fragmentShader: WebGLShader) {
        const prog = createProgram(vertexShader, fragmentShader);
        if (!prog) throw new Error('WebGL program creation failed');
        this.program = prog;
        this.uniforms = getUniforms(prog);
      }

      bind() {
        ctx.useProgram(this.program);
      }
    }

    class Material {
      vertexShader: WebGLShader;
      fragmentShaderSource: string;
      programs: Record<number, WebGLProgram> = {};
      activeProgram: WebGLProgram | null = null;
      uniforms: Record<string, WebGLUniformLocation | null> = {};

      constructor(vertexShader: WebGLShader, fragmentShaderSource: string) {
        this.vertexShader = vertexShader;
        this.fragmentShaderSource = fragmentShaderSource;
      }

      setKeywords(keywords: string[]) {
        let hash = 0;
        for (const kw of keywords) {
          for (let i = 0; i < kw.length; i++) {
            hash = (hash * 31 + kw.charCodeAt(i)) | 0;
          }
        }
        let program = this.programs[hash];
        if (!program) {
          const frag = compileShader(ctx.FRAGMENT_SHADER, this.fragmentShaderSource, keywords);
          const created = createProgram(this.vertexShader, frag);
          if (!created) return;
          program = created;
          this.programs[hash] = program;
        }
        if (program === this.activeProgram) return;
        this.uniforms = getUniforms(program);
        this.activeProgram = program;
      }

      bind() {
        if (this.activeProgram) {
          ctx.useProgram(this.activeProgram);
        }
      }
    }

    const baseVertexShader = compileShader(
      ctx.VERTEX_SHADER,
      `
      precision highp float;
      attribute vec2 aPosition;
      varying vec2 vUv;
      varying vec2 vL;
      varying vec2 vR;
      varying vec2 vT;
      varying vec2 vB;
      uniform vec2 texelSize;
      void main () {
        vUv = aPosition * 0.5 + 0.5;
        vL = vUv - vec2(texelSize.x, 0.0);
        vR = vUv + vec2(texelSize.x, 0.0);
        vT = vUv + vec2(0.0, texelSize.y);
        vB = vUv - vec2(0.0, texelSize.y);
        gl_Position = vec4(aPosition, 0.0, 1.0);
      }
      `
    );

    const copyShader = compileShader(
      ctx.FRAGMENT_SHADER,
      `
      precision mediump float;
      precision mediump sampler2D;
      varying highp vec2 vUv;
      uniform sampler2D uTexture;
      void main () {
        gl_FragColor = texture2D(uTexture, vUv);
      }
      `
    );

    const clearShader = compileShader(
      ctx.FRAGMENT_SHADER,
      `
      precision mediump float;
      precision mediump sampler2D;
      varying highp vec2 vUv;
      uniform sampler2D uTexture;
      uniform float value;
      void main () {
        gl_FragColor = value * texture2D(uTexture, vUv);
      }
      `
    );

    const displayShaderSource = `
      precision highp float;
      precision highp sampler2D;
      varying vec2 vUv;
      varying vec2 vL;
      varying vec2 vR;
      varying vec2 vT;
      varying vec2 vB;
      uniform sampler2D uTexture;
      uniform vec2 texelSize;

      vec3 linearToGamma (vec3 color) {
        color = max(color, vec3(0));
        return max(1.055 * pow(color, vec3(0.416666667)) - 0.055, vec3(0));
      }

      void main () {
        vec3 c = texture2D(uTexture, vUv).rgb;
        #ifdef SHADING
          vec3 lc = texture2D(uTexture, vL).rgb;
          vec3 rc = texture2D(uTexture, vR).rgb;
          vec3 tc = texture2D(uTexture, vT).rgb;
          vec3 bc = texture2D(uTexture, vB).rgb;
          float dx = length(rc) - length(lc);
          float dy = length(tc) - length(bc);
          vec3 n = normalize(vec3(dx, dy, length(texelSize)));
          vec3 l = vec3(0.0, 0.0, 1.0);
          float diffuse = clamp(dot(n, l) + 0.7, 0.7, 1.0);
          c *= diffuse;
        #endif
        float maxC = max(c.r, max(c.g, c.b));
        float a = clamp(maxC * 0.72, 0.0, 0.65);
        vec3 outColor = linearToGamma(clamp(c * 1.35, 0.0, 1.0));
        gl_FragColor = vec4(outColor, a);
      }
    `;

    const splatShader = compileShader(
      ctx.FRAGMENT_SHADER,
      `
      precision highp float;
      precision highp sampler2D;
      varying vec2 vUv;
      uniform sampler2D uTarget;
      uniform float aspectRatio;
      uniform vec3 color;
      uniform vec2 point;
      uniform float radius;
      void main () {
        vec2 p = vUv - point.xy;
        p.x *= aspectRatio;
        vec3 splat = exp(-dot(p, p) / radius) * color;
        vec3 base = texture2D(uTarget, vUv).xyz;
        gl_FragColor = vec4(base + splat, 1.0);
      }
      `
    );

    const advectionShader = compileShader(
      ctx.FRAGMENT_SHADER,
      `
      precision highp float;
      precision highp sampler2D;
      varying vec2 vUv;
      uniform sampler2D uVelocity;
      uniform sampler2D uSource;
      uniform vec2 texelSize;
      uniform vec2 dyeTexelSize;
      uniform float dt;
      uniform float dissipation;

      vec4 bilerp (sampler2D sam, vec2 uv, vec2 tsize) {
        vec2 st = uv / tsize - 0.5;
        vec2 iuv = floor(st);
        vec2 fuv = fract(st);
        vec4 a = texture2D(sam, (iuv + vec2(0.5, 0.5)) * tsize);
        vec4 b = texture2D(sam, (iuv + vec2(1.5, 0.5)) * tsize);
        vec4 c = texture2D(sam, (iuv + vec2(0.5, 1.5)) * tsize);
        vec4 d = texture2D(sam, (iuv + vec2(1.5, 1.5)) * tsize);
        return mix(mix(a, b, fuv.x), mix(c, d, fuv.x), fuv.y);
      }

      void main () {
        #ifdef MANUAL_FILTERING
          vec2 coord = vUv - dt * bilerp(uVelocity, vUv, texelSize).xy * texelSize;
          vec4 result = bilerp(uSource, coord, dyeTexelSize);
        #else
          vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * texelSize;
          vec4 result = texture2D(uSource, coord);
        #endif
        float decay = 1.0 + dissipation * dt;
        gl_FragColor = result / decay;
      }
      `,
      filteringSupported ? undefined : ['MANUAL_FILTERING']
    );

    const divergenceShader = compileShader(
      ctx.FRAGMENT_SHADER,
      `
      precision mediump float;
      precision mediump sampler2D;
      varying highp vec2 vUv;
      varying highp vec2 vL;
      varying highp vec2 vR;
      varying highp vec2 vT;
      varying highp vec2 vB;
      uniform sampler2D uVelocity;
      void main () {
        float L = texture2D(uVelocity, vL).x;
        float R = texture2D(uVelocity, vR).x;
        float T = texture2D(uVelocity, vT).y;
        float B = texture2D(uVelocity, vB).y;
        vec2 C = texture2D(uVelocity, vUv).xy;
        if (vL.x < 0.0) { L = -C.x; }
        if (vR.x > 1.0) { R = -C.x; }
        if (vT.y > 1.0) { T = -C.y; }
        if (vB.y < 0.0) { B = -C.y; }
        float div = 0.5 * (R - L + T - B);
        gl_FragColor = vec4(div, 0.0, 0.0, 1.0);
      }
      `
    );

    const curlShader = compileShader(
      ctx.FRAGMENT_SHADER,
      `
      precision mediump float;
      precision mediump sampler2D;
      varying highp vec2 vUv;
      varying highp vec2 vL;
      varying highp vec2 vR;
      varying highp vec2 vT;
      varying highp vec2 vB;
      uniform sampler2D uVelocity;
      void main () {
        float L = texture2D(uVelocity, vL).y;
        float R = texture2D(uVelocity, vR).y;
        float T = texture2D(uVelocity, vT).x;
        float B = texture2D(uVelocity, vB).x;
        float vorticity = R - L - T + B;
        gl_FragColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);
      }
      `
    );

    const vorticityShader = compileShader(
      ctx.FRAGMENT_SHADER,
      `
      precision highp float;
      precision highp sampler2D;
      varying vec2 vUv;
      varying vec2 vL;
      varying vec2 vR;
      varying vec2 vT;
      varying vec2 vB;
      uniform sampler2D uVelocity;
      uniform sampler2D uCurl;
      uniform float curl;
      uniform float dt;
      void main () {
        float L = texture2D(uCurl, vL).x;
        float R = texture2D(uCurl, vR).x;
        float T = texture2D(uCurl, vT).x;
        float B = texture2D(uCurl, vB).x;
        float C = texture2D(uCurl, vUv).x;
        vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
        force /= length(force) + 0.0001;
        force *= curl * C;
        force.y *= -1.0;
        vec2 velocity = texture2D(uVelocity, vUv).xy;
        velocity += force * dt;
        velocity = min(max(velocity, -1000.0), 1000.0);
        gl_FragColor = vec4(velocity, 0.0, 1.0);
      }
      `
    );

    const pressureShader = compileShader(
      ctx.FRAGMENT_SHADER,
      `
      precision mediump float;
      precision mediump sampler2D;
      varying highp vec2 vUv;
      varying highp vec2 vL;
      varying highp vec2 vR;
      varying highp vec2 vT;
      varying highp vec2 vB;
      uniform sampler2D uPressure;
      uniform sampler2D uDivergence;
      void main () {
        float L = texture2D(uPressure, vL).x;
        float R = texture2D(uPressure, vR).x;
        float T = texture2D(uPressure, vT).x;
        float B = texture2D(uPressure, vB).x;
        float C = texture2D(uPressure, vUv).x;
        float divergence = texture2D(uDivergence, vUv).x;
        float pressure = (L + R + B + T - divergence) * 0.25;
        gl_FragColor = vec4(pressure, 0.0, 0.0, 1.0);
      }
      `
    );

    const gradientSubtractShader = compileShader(
      ctx.FRAGMENT_SHADER,
      `
      precision mediump float;
      precision mediump sampler2D;
      varying highp vec2 vUv;
      varying highp vec2 vL;
      varying highp vec2 vR;
      varying highp vec2 vT;
      varying highp vec2 vB;
      uniform sampler2D uPressure;
      uniform sampler2D uVelocity;
      void main () {
        float L = texture2D(uPressure, vL).x;
        float R = texture2D(uPressure, vR).x;
        float T = texture2D(uPressure, vT).x;
        float B = texture2D(uPressure, vB).x;
        vec2 velocity = texture2D(uVelocity, vUv).xy;
        velocity.xy -= vec2(R - L, T - B);
        gl_FragColor = vec4(velocity, 0.0, 1.0);
      }
      `
    );

    if (
      !baseVertexShader ||
      !copyShader ||
      !clearShader ||
      !splatShader ||
      !advectionShader ||
      !divergenceShader ||
      !curlShader ||
      !vorticityShader ||
      !pressureShader ||
      !gradientSubtractShader
    ) {
      return;
    }

    const vbo = ctx.createBuffer();
    const ebo = ctx.createBuffer();
    ctx.bindBuffer(ctx.ARRAY_BUFFER, vbo);
    ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), ctx.STATIC_DRAW);
    ctx.bindBuffer(ctx.ELEMENT_ARRAY_BUFFER, ebo);
    ctx.bufferData(ctx.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), ctx.STATIC_DRAW);
    ctx.vertexAttribPointer(0, 2, ctx.FLOAT, false, 0, 0);
    ctx.enableVertexAttribArray(0);

    function blit(target: FBO | null) {
      if (target === null) {
        ctx.viewport(0, 0, ctx.drawingBufferWidth, ctx.drawingBufferHeight);
        ctx.bindFramebuffer(ctx.FRAMEBUFFER, null);
      } else {
        ctx.viewport(0, 0, target.width, target.height);
        ctx.bindFramebuffer(ctx.FRAMEBUFFER, target.fbo);
      }
      ctx.drawElements(ctx.TRIANGLES, 6, ctx.UNSIGNED_SHORT, 0);
    }

    function createFBO(w: number, h: number, internalFormat: number, format: number, type: number, param: number): FBO {
      ctx.activeTexture(ctx.TEXTURE0);
      const texture = ctx.createTexture()!;
      ctx.bindTexture(ctx.TEXTURE_2D, texture);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, param);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MAG_FILTER, param);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE);
      ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE);
      ctx.texImage2D(ctx.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);

      const fbo = ctx.createFramebuffer()!;
      ctx.bindFramebuffer(ctx.FRAMEBUFFER, fbo);
      ctx.framebufferTexture2D(ctx.FRAMEBUFFER, ctx.COLOR_ATTACHMENT0, ctx.TEXTURE_2D, texture, 0);
      ctx.viewport(0, 0, w, h);
      ctx.clear(ctx.COLOR_BUFFER_BIT);

      const texelSizeX = 1.0 / w;
      const texelSizeY = 1.0 / h;
      return {
        texture,
        fbo,
        width: w,
        height: h,
        texelSizeX,
        texelSizeY,
        attach(id: number) {
          ctx.activeTexture(ctx.TEXTURE0 + id);
          ctx.bindTexture(ctx.TEXTURE_2D, texture);
          return id;
        },
      };
    }

    function createDoubleFBO(
      w: number,
      h: number,
      internalFormat: number,
      format: number,
      type: number,
      param: number
    ): DoubleFBO {
      let fbo1 = createFBO(w, h, internalFormat, format, type, param);
      let fbo2 = createFBO(w, h, internalFormat, format, type, param);
      return {
        width: w,
        height: h,
        texelSizeX: fbo1.texelSizeX,
        texelSizeY: fbo1.texelSizeY,
        get read() {
          return fbo1;
        },
        set read(value) {
          fbo1 = value;
        },
        get write() {
          return fbo2;
        },
        set write(value) {
          fbo2 = value;
        },
        swap() {
          const temp = fbo1;
          fbo1 = fbo2;
          fbo2 = temp;
        },
      };
    }

    const copyProgram = new Program(baseVertexShader, copyShader);
    const clearProgram = new Program(baseVertexShader, clearShader);
    const splatProgram = new Program(baseVertexShader, splatShader);
    const advectionProgram = new Program(baseVertexShader, advectionShader);
    const divergenceProgram = new Program(baseVertexShader, divergenceShader);
    const curlProgram = new Program(baseVertexShader, curlShader);
    const vorticityProgram = new Program(baseVertexShader, vorticityShader);
    const pressureProgram = new Program(baseVertexShader, pressureShader);
    const gradientSubtractProgram = new Program(baseVertexShader, gradientSubtractShader);
    const displayMaterial = new Material(baseVertexShader, displayShaderSource);
    displayMaterial.setKeywords(config.SHADING ? ['SHADING'] : []);

    function getResolution(resolution: number) {
      let aspectRatio = ctx.drawingBufferWidth / Math.max(1, ctx.drawingBufferHeight);
      if (aspectRatio < 1) aspectRatio = 1.0 / aspectRatio;
      const min = Math.round(resolution);
      const max = Math.round(resolution * aspectRatio);
      if (ctx.drawingBufferWidth > ctx.drawingBufferHeight) {
        return { width: max, height: min };
      }
      return { width: min, height: max };
    }

    function resizeCanvas() {
      const rect = contained && canvas.parentElement
        ? canvas.parentElement.getBoundingClientRect()
        : { width: window.innerWidth, height: window.innerHeight };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetWidth = Math.max(1, Math.floor(rect.width * dpr));
      const targetHeight = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        return true;
      }
      return false;
    }

    resizeCanvas();

    const linearParam = filteringSupported ? ctx.LINEAR : ctx.NEAREST;

    let simRes = getResolution(config.SIM_RESOLUTION);
    let dyeRes = getResolution(config.DYE_RESOLUTION);

    let dye = createDoubleFBO(
      dyeRes.width,
      dyeRes.height,
      formatRGBA.internalFormat,
      formatRGBA.format,
      halfFloatTexType,
      linearParam
    );
    let velocity = createDoubleFBO(
      simRes.width,
      simRes.height,
      formatRG.internalFormat,
      formatRG.format,
      halfFloatTexType,
      linearParam
    );
    let divergence = createFBO(
      simRes.width,
      simRes.height,
      formatR.internalFormat,
      formatR.format,
      halfFloatTexType,
      ctx.NEAREST
    );
    let curl = createFBO(
      simRes.width,
      simRes.height,
      formatR.internalFormat,
      formatR.format,
      halfFloatTexType,
      ctx.NEAREST
    );
    let pressure = createDoubleFBO(
      simRes.width,
      simRes.height,
      formatR.internalFormat,
      formatR.format,
      halfFloatTexType,
      ctx.NEAREST
    );

    function resizeFBO(
      target: FBO,
      w: number,
      h: number,
      internalFormat: number,
      format: number,
      type: number,
      param: number
    ) {
      const newFBO = createFBO(w, h, internalFormat, format, type, param);
      copyProgram.bind();
      ctx.uniform1i(copyProgram.uniforms.uTexture, target.attach(0));
      blit(newFBO);
      return newFBO;
    }

    function resizeDoubleFBO(
      target: DoubleFBO,
      w: number,
      h: number,
      internalFormat: number,
      format: number,
      type: number,
      param: number
    ) {
      if (target.width === w && target.height === h) return target;
      target.read = resizeFBO(target.read, w, h, internalFormat, format, type, param);
      target.write = createFBO(w, h, internalFormat, format, type, param);
      target.width = w;
      target.height = h;
      target.texelSizeX = 1.0 / w;
      target.texelSizeY = 1.0 / h;
      return target;
    }

    function initFramebuffers() {
      simRes = getResolution(config.SIM_RESOLUTION);
      dyeRes = getResolution(config.DYE_RESOLUTION);
      ctx.disable(ctx.BLEND);
      dye = resizeDoubleFBO(
        dye,
        dyeRes.width,
        dyeRes.height,
        formatRGBA!.internalFormat,
        formatRGBA!.format,
        halfFloatTexType,
        linearParam
      );
      velocity = resizeDoubleFBO(
        velocity,
        simRes.width,
        simRes.height,
        formatRG!.internalFormat,
        formatRG!.format,
        halfFloatTexType,
        linearParam
      );
      divergence = createFBO(
        simRes.width,
        simRes.height,
        formatR!.internalFormat,
        formatR!.format,
        halfFloatTexType,
        ctx.NEAREST
      );
      curl = createFBO(
        simRes.width,
        simRes.height,
        formatR!.internalFormat,
        formatR!.format,
        halfFloatTexType,
        ctx.NEAREST
      );
      pressure = createDoubleFBO(
        simRes.width,
        simRes.height,
        formatR!.internalFormat,
        formatR!.format,
        halfFloatTexType,
        ctx.NEAREST
      );
    }

    function correctRadius(radius: number) {
      const aspectRatio = canvas.width / Math.max(1, canvas.height);
      return aspectRatio > 1 ? radius * aspectRatio : radius;
    }

    function splat(x: number, y: number, dx: number, dy: number, color: ColorRGB) {
      splatProgram.bind();
      ctx.uniform1i(splatProgram.uniforms.uTarget, velocity.read.attach(0));
      ctx.uniform1f(splatProgram.uniforms.aspectRatio, canvas.width / Math.max(1, canvas.height));
      ctx.uniform2f(splatProgram.uniforms.point, x, y);
      ctx.uniform3f(splatProgram.uniforms.color, dx, dy, 0.0);
      ctx.uniform1f(splatProgram.uniforms.radius, correctRadius(config.SPLAT_RADIUS / 100.0));
      blit(velocity.write);
      velocity.swap();

      ctx.uniform1i(splatProgram.uniforms.uTarget, dye.read.attach(0));
      ctx.uniform3f(splatProgram.uniforms.color, color.r, color.g, color.b);
      blit(dye.write);
      dye.swap();
    }

    let hueCursor = Math.random();
    const pointer: PointerState = {
      id: -1,
      texcoordX: 0,
      texcoordY: 0,
      prevTexcoordX: 0,
      prevTexcoordY: 0,
      deltaX: 0,
      deltaY: 0,
      down: false,
      moved: false,
      color: rainbow ? generateRainbowColor(hueCursor) : getBrandColor(),
    };

    function nextColor(): ColorRGB {
      if (rainbow) {
        hueCursor += 0.06;
        return generateRainbowColor(hueCursor);
      }
      return getBrandColor();
    }

    function getLocalCoords(clientX: number, clientY: number) {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      const x = (clientX - rect.left) / width;
      const y = 1.0 - (clientY - rect.top) / height;
      return { x, y };
    }

    function correctDeltaX(delta: number) {
      const aspectRatio = canvas.width / Math.max(1, canvas.height);
      return aspectRatio < 1 ? delta * aspectRatio : delta;
    }

    function correctDeltaY(delta: number) {
      const aspectRatio = canvas.width / Math.max(1, canvas.height);
      return aspectRatio > 1 ? delta / aspectRatio : delta;
    }

    function onPointerDown(e: PointerEvent) {
      if (!clickSplash) return;
      const { x, y } = getLocalCoords(e.clientX, e.clientY);
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      pointer.down = true;
      pointer.texcoordX = x;
      pointer.texcoordY = y;
      pointer.prevTexcoordX = x;
      pointer.prevTexcoordY = y;
      const burstColor = nextColor();
      const angle = Math.random() * Math.PI * 2;
      const strength = 220 * Math.max(0.25, force);
      splat(
        x,
        y,
        Math.cos(angle) * strength,
        Math.sin(angle) * strength,
        { r: burstColor.r * 2.2, g: burstColor.g * 2.2, b: burstColor.b * 2.2 }
      );
    }

    function onPointerMove(e: PointerEvent) {
      const { x, y } = getLocalCoords(e.clientX, e.clientY);
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      pointer.prevTexcoordX = pointer.texcoordX || x;
      pointer.prevTexcoordY = pointer.texcoordY || y;
      pointer.texcoordX = x;
      pointer.texcoordY = y;
      pointer.deltaX = correctDeltaX(pointer.texcoordX - pointer.prevTexcoordX);
      pointer.deltaY = correctDeltaY(pointer.texcoordY - pointer.prevTexcoordY);
      pointer.moved = Math.abs(pointer.deltaX) > 0 || Math.abs(pointer.deltaY) > 0;
    }

    function onPointerUp() {
      pointer.down = false;
    }

    const eventTarget = hostElement as EventTarget;
    eventTarget.addEventListener('pointerdown', onPointerDown as EventListener);
    eventTarget.addEventListener('pointermove', onPointerMove as EventListener);
    window.addEventListener('pointerup', onPointerUp);

    const onWindowResize = () => {
      if (resizeCanvas()) {
        initFramebuffers();
      }
    };

    let resizeObserver: ResizeObserver | null = null;
    if (contained && canvas.parentElement && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (resizeCanvas()) {
          initFramebuffers();
        }
      });
      resizeObserver.observe(canvas.parentElement);
    } else {
      window.addEventListener('resize', onWindowResize);
    }

    let lastUpdateTime = Date.now();
    let colorUpdateTimer = 0;
    let rafId = 0;

    function step(dt: number) {
      ctx.disable(ctx.BLEND);

      curlProgram.bind();
      ctx.uniform2f(curlProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
      ctx.uniform1i(curlProgram.uniforms.uVelocity, velocity.read.attach(0));
      blit(curl);

      vorticityProgram.bind();
      ctx.uniform2f(vorticityProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
      ctx.uniform1i(vorticityProgram.uniforms.uVelocity, velocity.read.attach(0));
      ctx.uniform1i(vorticityProgram.uniforms.uCurl, curl.attach(1));
      ctx.uniform1f(vorticityProgram.uniforms.curl, config.CURL);
      ctx.uniform1f(vorticityProgram.uniforms.dt, dt);
      blit(velocity.write);
      velocity.swap();

      divergenceProgram.bind();
      ctx.uniform2f(divergenceProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
      ctx.uniform1i(divergenceProgram.uniforms.uVelocity, velocity.read.attach(0));
      blit(divergence);

      clearProgram.bind();
      ctx.uniform1i(clearProgram.uniforms.uTexture, pressure.read.attach(0));
      ctx.uniform1f(clearProgram.uniforms.value, config.PRESSURE);
      blit(pressure.write);
      pressure.swap();

      pressureProgram.bind();
      ctx.uniform2f(pressureProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
      ctx.uniform1i(pressureProgram.uniforms.uDivergence, divergence.attach(0));
      for (let i = 0; i < config.PRESSURE_ITERATIONS; i++) {
        ctx.uniform1i(pressureProgram.uniforms.uPressure, pressure.read.attach(1));
        blit(pressure.write);
        pressure.swap();
      }

      gradientSubtractProgram.bind();
      ctx.uniform2f(gradientSubtractProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
      ctx.uniform1i(gradientSubtractProgram.uniforms.uPressure, pressure.read.attach(0));
      ctx.uniform1i(gradientSubtractProgram.uniforms.uVelocity, velocity.read.attach(1));
      blit(velocity.write);
      velocity.swap();

      advectionProgram.bind();
      ctx.uniform2f(advectionProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
      if (!filteringSupported) {
        ctx.uniform2f(advectionProgram.uniforms.dyeTexelSize, velocity.texelSizeX, velocity.texelSizeY);
      }
      const velocityId = velocity.read.attach(0);
      ctx.uniform1i(advectionProgram.uniforms.uVelocity, velocityId);
      ctx.uniform1i(advectionProgram.uniforms.uSource, velocityId);
      ctx.uniform1f(advectionProgram.uniforms.dt, dt);
      ctx.uniform1f(advectionProgram.uniforms.dissipation, config.VELOCITY_DISSIPATION);
      blit(velocity.write);
      velocity.swap();

      if (!filteringSupported) {
        ctx.uniform2f(advectionProgram.uniforms.dyeTexelSize, dye.texelSizeX, dye.texelSizeY);
      }
      ctx.uniform1i(advectionProgram.uniforms.uVelocity, velocity.read.attach(0));
      ctx.uniform1i(advectionProgram.uniforms.uSource, dye.read.attach(1));
      ctx.uniform1f(advectionProgram.uniforms.dissipation, config.DENSITY_DISSIPATION);
      blit(dye.write);
      dye.swap();
    }

    function render() {
      ctx.blendFunc(ctx.SRC_ALPHA, ctx.ONE_MINUS_SRC_ALPHA);
      ctx.enable(ctx.BLEND);
      ctx.clearColor(0, 0, 0, 0);
      ctx.clear(ctx.COLOR_BUFFER_BIT);

      displayMaterial.bind();
      if (config.SHADING) {
        ctx.uniform2f(
          displayMaterial.uniforms.texelSize,
          1.0 / Math.max(1, ctx.drawingBufferWidth),
          1.0 / Math.max(1, ctx.drawingBufferHeight)
        );
      }
      ctx.uniform1i(displayMaterial.uniforms.uTexture, dye.read.attach(0));
      blit(null);
    }

    function update() {
      const now = Date.now();
      let dt = (now - lastUpdateTime) / 1000;
      dt = Math.min(dt, 0.016666);
      lastUpdateTime = now;

      if (resizeCanvas()) {
        initFramebuffers();
      }

      colorUpdateTimer += dt * config.COLOR_UPDATE_SPEED;
      if (colorUpdateTimer >= 1) {
        colorUpdateTimer = colorUpdateTimer % 1;
        pointer.color = nextColor();
      }

      if (pointer.moved) {
        pointer.moved = false;
        splat(
          pointer.texcoordX,
          pointer.texcoordY,
          pointer.deltaX * config.SPLAT_FORCE,
          pointer.deltaY * config.SPLAT_FORCE,
          pointer.color
        );
      }

      step(dt);
      render();
      rafId = requestAnimationFrame(update);
    }

    rafId = requestAnimationFrame(update);

    return () => {
      cancelAnimationFrame(rafId);
      eventTarget.removeEventListener('pointerdown', onPointerDown as EventListener);
      eventTarget.removeEventListener('pointermove', onPointerMove as EventListener);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onWindowResize);
      resizeObserver?.disconnect();
    };
  }, [rainbow, size, force, swirl, trail, clickSplash, contained, simResolution, dyeResolution]);

  return (
    <div
      aria-hidden="true"
      className={`${contained ? 'absolute inset-0' : 'fixed inset-0'} z-0 pointer-events-none overflow-hidden ${className}`}
    >
      <canvas ref={canvasRef} className="w-full h-full block pointer-events-none" />
    </div>
  );
}

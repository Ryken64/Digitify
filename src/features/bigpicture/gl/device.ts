import type { Mat4, Vec3 } from "./math";

/**
 * A thin hand on WebGL2 (D-390): programs whose uniforms are set by name, meshes, and the pictures drawn
 * into on the way to the screen. Nothing here knows what Big Picture is.
 */

type Gl = WebGL2RenderingContext;

export class Program {
  readonly id: WebGLProgram;
  private readonly places = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private readonly gl: Gl,
    vertex: string,
    fragment: string,
  ) {
    const id = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(id, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(id);
    this.id = id;
  }

  /** Asked once everything has been handed to the driver, so programs build side by side. */
  check() {
    const { gl, id } = this;
    if (gl.getProgramParameter(id, gl.LINK_STATUS)) return;
    const logs = (gl.getAttachedShaders(id) ?? []).map((shader) => gl.getShaderInfoLog(shader)).filter(Boolean);
    throw new Error(`Big Picture's shaders: ${[...logs, gl.getProgramInfoLog(id)].join("\n")}`);
  }

  use() {
    this.gl.useProgram(this.id);
    return this;
  }
  private at(name: string) {
    let place = this.places.get(name);
    if (place === undefined) {
      place = this.gl.getUniformLocation(this.id, name);
      this.places.set(name, place);
    }
    return place;
  }
  i(name: string, v: number) {
    this.gl.uniform1i(this.at(name), v);
    return this;
  }
  f(name: string, v: number) {
    this.gl.uniform1f(this.at(name), v);
    return this;
  }
  v2(name: string, x: number, y: number) {
    this.gl.uniform2f(this.at(name), x, y);
    return this;
  }
  v3(name: string, v: Vec3) {
    this.gl.uniform3f(this.at(name), v[0], v[1], v[2]);
    return this;
  }
  xyz(name: string, x: number, y: number, z: number) {
    this.gl.uniform3f(this.at(name), x, y, z);
    return this;
  }
  v4(name: string, x: number, y: number, z: number, w: number) {
    this.gl.uniform4f(this.at(name), x, y, z, w);
    return this;
  }
  list(name: string, size: 1 | 3 | 4, values: Float32Array) {
    const at = this.at(name);
    if (size === 1) this.gl.uniform1fv(at, values);
    else if (size === 3) this.gl.uniform3fv(at, values);
    else this.gl.uniform4fv(at, values);
    return this;
  }
  m4(name: string, m: Mat4) {
    this.gl.uniformMatrix4fv(this.at(name), false, m);
    return this;
  }
  picture(name: string, unit: number, texture: WebGLTexture | null) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
    this.gl.uniform1i(this.at(name), unit);
    return this;
  }
}

/** A shape kept on the graphics card; with `instances`, drawn many times at once from a list. */
export class Mesh {
  readonly vao: WebGLVertexArrayObject;
  private readonly count: number;
  private readonly wide: boolean;
  private instances: WebGLBuffer | null = null;

  constructor(
    private readonly gl: Gl,
    attributes: { size: number; data: number[] }[],
    index: number[],
    /** Four numbers each, so many for one instance. */
    perInstance = 0,
  ) {
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    attributes.forEach(({ size, data }, location) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    });
    if (perInstance) {
      this.instances = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
      for (let i = 0; i < perInstance; i++) {
        const location = attributes.length + i;
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, 4, gl.FLOAT, false, perInstance * 16, i * 16);
        gl.vertexAttribDivisor(location, 1);
      }
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    this.wide = attributes[0].data.length / attributes[0].size > 65535;
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.wide ? new Uint32Array(index) : new Uint16Array(index), gl.STATIC_DRAW);
    this.count = index.length;
    gl.bindVertexArray(null);
  }

  draw() {
    const { gl } = this;
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.count, this.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
  }

  drawMany(list: Float32Array, floats: number, instances: number) {
    if (!instances) return;
    const { gl } = this;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, list.subarray(0, floats), gl.STREAM_DRAW);
    gl.drawElementsInstanced(gl.TRIANGLES, this.count, this.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0, instances);
  }
}

/** A slab's outline and its rounded edges: see SLAB_VS. */
export function slab(gl: Gl, corner = 6, edge = 3, perInstance = 0): Mesh {
  const corners: number[] = [0, 0, 0, 0, 0, 0, 0, 0];
  const edges: number[] = [0, 1, 1, 0, -1, -1];
  const index: number[] = [];
  const round = 4 * (corner + 1);
  const ring = (cos: number, sin: number, face: number) => {
    [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ].forEach(([x, y], quarter) => {
      for (let i = 0; i <= corner; i++) {
        const a = (quarter + i / corner) * (Math.PI / 2);
        corners.push(x, y, Math.cos(a), Math.sin(a));
        edges.push(cos, sin, face);
      }
    });
  };
  for (let i = 0; i <= edge; i++) {
    const a = (1 - i / edge) * (Math.PI / 2);
    ring(Math.cos(a), Math.sin(a), 1);
  }
  for (let i = 0; i <= edge; i++) {
    const a = (i / edge) * (Math.PI / 2);
    ring(Math.cos(a), -Math.sin(a), -1);
  }
  const rings = 2 * (edge + 1);
  for (let i = 0; i < round; i++) {
    const next = (i + 1) % round;
    index.push(0, 2 + i, 2 + next);
    for (let r = 0; r < rings - 1; r++) {
      const a = 2 + r * round;
      const b = a + round;
      index.push(a + i, b + i, b + next, a + i, b + next, a + next);
    }
    const last = 2 + (rings - 1) * round;
    index.push(1, last + next, last + i);
  }
  return new Mesh(gl, [{ size: 4, data: corners }, { size: 3, data: edges }], index, perInstance);
}

/** A disc with a hole: see DISC_VS. */
export function disc(gl: Gl, around = 96): Mesh {
  const corners: number[] = [];
  const edges: number[] = [];
  const index: number[] = [];
  const rings: [number, number, number][] = [
    [0, 1, 0],
    [1, 1, 0],
    [1, 0, 1],
    [1, 0, -1],
    [1, -1, 0],
    [0, -1, 0],
    [0, 0, -1],
    [0, 0, 1],
  ];
  for (const [out, face, side] of rings) {
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2;
      corners.push(Math.cos(a), Math.sin(a), out, face);
      edges.push(side, 0, 0);
    }
  }
  for (const r of [0, 2, 4, 6]) {
    for (let i = 0; i < around; i++) {
      const n = (i + 1) % around;
      const a = r * around;
      const b = a + around;
      index.push(a + i, b + i, b + n, a + i, b + n, a + n);
    }
  }
  return new Mesh(gl, [{ size: 4, data: corners }, { size: 3, data: edges }], index);
}

/** A cube with rounded edges and corners: the corner each point belongs to, and which way it bulges. */
export function roundCube(gl: Gl, steps: number, perInstance = 0): Mesh {
  const sides: number[] = [];
  const dirs: number[] = [];
  const index: number[] = [];
  const n = 2 * (steps + 1);
  for (let axis = 0; axis < 3; axis++) {
    for (const face of [1, -1]) {
      const start = sides.length / 3;
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const place = (k: number): [number, number] => (k <= steps ? [-1, Math.tan((-1 + k / steps) * (Math.PI / 4))] : [1, Math.tan(((k - steps - 1) / steps) * (Math.PI / 4))]);
          const [su, tu] = place(i);
          const [sv, tv] = place(j);
          const side = [0, 0, 0];
          const dir = [0, 0, 0];
          side[axis] = face;
          side[u] = su;
          side[v] = sv;
          dir[axis] = face;
          dir[u] = tu;
          dir[v] = tv;
          const l = Math.hypot(dir[0], dir[1], dir[2]);
          sides.push(...side);
          dirs.push(dir[0] / l, dir[1] / l, dir[2] / l);
        }
      }
      for (let j = 0; j < n - 1; j++) {
        for (let i = 0; i < n - 1; i++) {
          const a = start + j * n + i;
          const [b, c, d] = [a + 1, a + n + 1, a + n];
          if (face > 0) index.push(a, b, c, a, c, d);
          else index.push(a, c, b, a, d, c);
        }
      }
    }
  }
  return new Mesh(gl, [{ size: 3, data: sides }, { size: 3, data: dirs }], index, perInstance);
}

/** A picture drawn into, and used in the next step. */
export class Target {
  readonly frame: WebGLFramebuffer;
  readonly texture: WebGLTexture;
  width = 0;
  height = 0;
  constructor(
    private readonly gl: Gl,
    private readonly half: boolean,
  ) {
    this.frame = gl.createFramebuffer()!;
    this.texture = gl.createTexture()!;
  }
  size(width: number, height: number) {
    if (width === this.width && height === this.height) return;
    const { gl } = this;
    this.width = width;
    this.height = height;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (this.half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [name, value] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    ])
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
  }
}

/** Where the scene is drawn: smoothed edges, and depth. */
export class Scene {
  readonly frame: WebGLFramebuffer;
  private readonly color: WebGLRenderbuffer;
  private readonly depth: WebGLRenderbuffer;
  width = 0;
  height = 0;
  private samples = -1;
  constructor(
    private readonly gl: Gl,
    private readonly half: boolean,
  ) {
    this.frame = gl.createFramebuffer()!;
    this.color = gl.createRenderbuffer()!;
    this.depth = gl.createRenderbuffer()!;
  }
  size(width: number, height: number, samples: number) {
    if (width === this.width && height === this.height && samples === this.samples) return;
    const { gl } = this;
    this.width = width;
    this.height = height;
    this.samples = samples;
    const format = this.half ? gl.RGBA16F : gl.SRGB8_ALPHA8;
    const most = Math.min(samples, gl.getParameter(gl.MAX_SAMPLES) as number);
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.color);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, most, format, width, height);
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, most, gl.DEPTH_COMPONENT24, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.color);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
  }
  /** Copies what's drawn so far into a picture. */
  into(target: Target) {
    const { gl } = this;
    target.size(this.width, this.height);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.frame);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.frame);
    gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
  }
}

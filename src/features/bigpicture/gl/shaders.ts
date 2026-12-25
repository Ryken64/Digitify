/**
 * The shaders of Big Picture's 3D (D-390), all of them Digitify's own. The things are lit by a dark
 * studio (soft boxes above and beside, the section's colour from behind) worked out in the shader,
 * so there are no pictures of light to load; colours are added up as light and turned back into
 * screen colours at the end, with a soft bloom.
 */

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

/** What every shader of the scene knows: the camera, the time, the section's colour, where the lights are. */
const SCENE = `
uniform mat4 uCamera;
uniform vec2 uScreen;
uniform vec3 uEye;
uniform float uTime;
uniform vec3 uTint;
uniform vec2 uLights;
`;

/** What scrolls is seen through a window of the page, and fades at its edges: left, right, bottom and top. */
const WINDOW = `
uniform vec4 uWindow;
uniform vec4 uSoft;
float window() {
  vec4 d = vec4(gl_FragCoord.x - uWindow.x, uWindow.y - gl_FragCoord.x, gl_FragCoord.y - uWindow.z, uWindow.w - gl_FragCoord.y);
  vec4 a = clamp(d / uSoft, 0.0, 1.0);
  return a.x * a.y * a.z * a.w;
}
`;

/** The studio around the things, by direction: what shiny ones reflect. */
const STUDIO = `
float panel(vec2 q, vec2 at, vec2 size, float soft) {
  vec2 d = abs(q - at) - size;
  return smoothstep(soft, -soft, max(d.x, d.y));
}
vec3 studio(vec3 d, float rough) {
  float up = d.y * 0.5 + 0.5;
  vec3 c = mix(vec3(0.010, 0.012, 0.020), vec3(0.070, 0.082, 0.120), pow(up, 1.7));
  vec2 q = d.xy / (abs(d.z) + 0.42);
  float soft = 0.05 + rough * 0.6;
  float front = smoothstep(-0.25, 0.15, d.z);
  // Two panes of a big window of light, above and a little to the left.
  float w = panel(q, vec2(-0.62, 1.02) + uLights, vec2(0.34, 0.30), soft) + panel(q, vec2(0.16, 1.02) + uLights, vec2(0.34, 0.30), soft);
  // A tall strip at the right.
  float s = panel(q, vec2(1.42, 0.05) + uLights * 0.6, vec2(0.10, 0.85), soft);
  c += w * vec3(1.05, 1.02, 0.98) * 1.25 * front;
  c += s * vec3(0.75, 0.88, 1.0) * 0.85 * front;
  // The section's colour, from below and behind.
  c += uTint * (pow(clamp(0.35 - d.y * 0.8, 0.0, 1.0), 2.0) * 0.55 + pow(clamp(-d.z, 0.0, 1.0), 2.0) * 0.5);
  return c;
}
float fresnel(float facing, float base) {
  return base + (1.0 - base) * pow(1.0 - clamp(facing, 0.0, 1.0), 5.0);
}
vec3 rainbow(float t) {
  return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

export const FULLSCREEN_VS = `${HEAD}
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// ---------------------------------------------------------------------------------------------
// Behind everything: black, with a grid that lives. Every press and move sends a ring through it.

export const BACK_FS = `${HEAD}
${SCENE}
in vec2 vUv;
out vec4 outColor;
uniform float uGrid;
uniform float uCell;
uniform vec2 uDrift;
uniform vec4 uRings[8];
uniform float uMusic;
uniform float uBands[24];
uniform vec3 uSides[4];
uniform float uSpread;
${STUDIO}
void main() {
  // The grid is a wall far behind the page.
  float depth = 2.1;
  vec2 p = (vUv - 0.5) * uScreen;
  vec2 w = p * depth + uDrift;
  float unit = uScreen.y;
  float glow = 0.0;
  vec2 push = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    vec4 r = uRings[i];
    if (r.w <= 0.0) continue;
    vec2 d = p - r.xy;
    float away = length(d) / unit;
    float front = r.z * 1.15;
    float ring = exp(-pow((away - front) * 9.0, 2.0)) * r.w * exp(-r.z * 2.3);
    glow += ring;
    push += normalize(d + 0.001) * ring * uCell * 0.55;
  }
  w += push;
  vec2 cell = w / uCell;
  vec2 line = abs(fract(cell - 0.5) - 0.5) / fwidth(cell);
  float lines = 1.0 - min(min(line.x, line.y), 1.0);
  vec2 knot = abs(fract(cell - 0.5) - 0.5) * uCell;
  float dots = smoothstep(uCell * 0.05, 0.0, max(knot.x, knot.y));
  // It fades toward the edges, and breathes.
  vec2 n = (vUv - 0.5) * 2.0;
  float middle = exp(-dot(n * vec2(0.78, 0.92), n * vec2(0.78, 0.92)) * 1.15);
  float breathe = 0.72 + 0.28 * noise(cell * 0.16 + uTime * 0.05);
  float level = 0.0;
  if (uMusic > 0.0) {
    float at = clamp(abs(n.x) * 0.98, 0.0, 0.999) * 23.0;
    int band = int(at);
    level = mix(uBands[band], uBands[min(band + 1, 23)], fract(at)) * uMusic;
    level *= smoothstep(1.0, 0.0, abs(n.y) / max(0.05, level * 1.25));
  }
  glow = min(glow, 1.0) * 0.62;
  vec3 c = uTint * lines * (0.09 * middle * breathe + glow * 0.62 + level * 0.3) * uGrid;
  c += (uTint * 0.6 + 0.25) * dots * (0.09 * middle * breathe + glow * 0.6 + level * 0.36) * uGrid;
  // A haze of the section's colour low in the room, drifting.
  float haze = noise(n * 1.4 + vec2(uTime * 0.03, -uTime * 0.02)) * 0.6 + noise(n * 3.1 - uTime * 0.04) * 0.4;
  c += uTint * (0.004 + 0.016 * haze * haze) * exp(-dot(n, n) * 0.8);
  c += uTint * 0.050 * exp(-pow((n.y + 1.22) * 1.9, 2.0)) * (0.6 + 0.6 * haze);
  // Around the cube, each side in the colour of the section that way.
  if (uSpread > 0.0) {
    float a = uSpread * (0.7 + 0.5 * haze);
    c += pow(uSides[0], vec3(1.2)) * 0.030 * a * exp(-pow((1.12 - n.x) * 2.1, 2.0) - n.y * n.y * 1.6);
    c += pow(uSides[1], vec3(1.2)) * 0.030 * a * exp(-pow((1.12 + n.x) * 2.1, 2.0) - n.y * n.y * 1.6);
    c += pow(uSides[2], vec3(1.2)) * 0.022 * a * exp(-pow((1.15 - n.y) * 2.3, 2.0) - n.x * n.x * 2.6);
    c += pow(uSides[3], vec3(1.2)) * 0.022 * a * exp(-pow((1.15 + n.y) * 2.3, 2.0) - n.x * n.x * 2.6);
  }
  outColor = vec4(c, 1.0);
}`;

// ---------------------------------------------------------------------------------------------
// The things: slabs of any size with rounded corners and edges, discs, and what's printed on them.

/** A slab's place from its corner, its outline and its edge, so its corners stay round at any size. */
export const SLAB_VS = `${HEAD}
${SCENE}
layout(location = 0) in vec4 aCorner; // the corner it belongs to (x, y), the outline's direction there
layout(location = 1) in vec3 aEdge;   // the edge's own rounding: outwards, toward its face, and which face (1 front, -1 back)
uniform mat4 uModel;
uniform vec3 uHalf;
uniform float uRadius;
uniform float uBevel;
uniform vec4 uBend; // a page's or a cover's curl: how much, and where it starts
out vec3 vPos;
out vec3 vNormal;
out vec3 vLocal;
out vec3 vSide;
void main() {
  float r = min(uRadius, min(uHalf.x, uHalf.y));
  float b = min(uBevel, min(uHalf.z, r));
  vec2 xy = aCorner.xy * (uHalf.xy - r) + aCorner.zw * (r - b + b * aEdge.x);
  vec3 p = vec3(xy, aEdge.z * (uHalf.z - b) + b * aEdge.y);
  vec3 n = normalize(vec3(aCorner.zw * aEdge.x, aEdge.y) + vec3(0.0, 0.0, 1e-5));
  if (uBend.x != 0.0) {
    float t = clamp((p.x + uHalf.x) / (2.0 * uHalf.x), 0.0, 1.0);
    p.z += uBend.x * t * t * uHalf.x;
    n = normalize(n + vec3(-uBend.x * t, 0.0, 0.0) * sign(n.z));
  }
  vLocal = p;
  vSide = n;
  vec4 world = uModel * vec4(p, 1.0);
  vPos = world.xyz;
  vNormal = mat3(uModel) * n;
  gl_Position = uCamera * world;
}`;

/** A disc with its hole: a ring of points in and out, on both faces. */
export const DISC_VS = `${HEAD}
${SCENE}
layout(location = 0) in vec4 aCorner; // direction (x, y), 0 at the hole or 1 at the rim, the face (1, -1) or its wall (0)
layout(location = 1) in vec3 aEdge;   // the wall's own side of the thickness
uniform mat4 uModel;
uniform vec3 uHalf;
uniform float uRadius;
out vec3 vPos;
out vec3 vNormal;
out vec3 vLocal;
out vec3 vSide;
void main() {
  float r = mix(uRadius, uHalf.x, aCorner.z);
  vec3 p = vec3(aCorner.xy * r, (aCorner.w == 0.0 ? aEdge.x : aCorner.w) * uHalf.z);
  vec3 n = aCorner.w == 0.0 ? vec3(aCorner.xy * (aCorner.z * 2.0 - 1.0), 0.0) : vec3(0.0, 0.0, aCorner.w);
  vLocal = p;
  vSide = n;
  vec4 world = uModel * vec4(p, 1.0);
  vPos = world.xyz;
  vNormal = mat3(uModel) * n;
  gl_Position = uCamera * world;
}`;

export const THING_FS = `${HEAD}
${SCENE}
in vec3 vPos;
in vec3 vNormal;
in vec3 vLocal;
in vec3 vSide;
out vec4 outColor;
uniform vec3 uHalf;
uniform int uMaterial;   // see MATERIAL in things.ts
uniform vec3 uColor;     // what it's made of
uniform vec3 uColor2;    // its band, or its pages
uniform float uGloss;
uniform float uAlpha;
uniform float uLit;      // 0 at rest to 1 selected
uniform float uDim;      // others step back while one is chosen
uniform float uSweep;    // a band of light crossing it
uniform float uInset;    // the print's margin, in pixels
uniform sampler2D uPrint;
uniform vec4 uCrop;      // the picture's part shown: size, then where it starts
uniform float uWhole;    // with Fit: all of the picture shows, on a card of a colour of its own (D-405)
uniform vec3 uMat;
uniform vec2 uPrintBox;  // and how far in the picture's own box begins
uniform float uHasPrint;
uniform sampler2D uSpine; // what its spine has printed
uniform float uHasSpine;
uniform sampler2D uBack;  // what its back has of its own (D-401)
uniform float uHasBack;
uniform float uTurn;     // a disc's own turning
${WINDOW}
${STUDIO}
vec3 print(vec2 at) {
  vec2 uv = uCrop.zw + at * uCrop.xy;
  if (uWhole > 0.5) {
    // Its own edges, and its box's: a soft line however it's turned.
    vec2 far = min(min(uv, 1.0 - uv) / max(fwidth(uv), 1e-6), min(at - uPrintBox, 1.0 - uPrintBox - at) / max(fwidth(at), 1e-6));
    vec2 inside = clamp(far + 0.5, 0.0, 1.0);
    // The card, with the picture's shadow on it.
    float beyond = -min(far.x, far.y);
    vec3 behind = uMat * (1.10 - 0.42 * at.y) * (0.58 + 0.42 * smoothstep(0.0, 18.0, beyond));
    behind = mix(behind, uMat * 1.5 + 0.06, smoothstep(1.6, 0.8, abs(beyond - 0.9)));
    return mix(behind, texture(uPrint, clamp(uv, 0.0, 1.0)).rgb, inside.x * inside.y);
  }
  return texture(uPrint, uv).rgb;
}
void main() {
  float seenThrough = window();
  if (seenThrough <= 0.0) discard;
  vec3 n = normalize(vNormal);
  vec3 eye = normalize(uEye - vPos);
  if (!gl_FrontFacing) n = -n;
  vec3 r = reflect(-eye, n);
  float facing = dot(n, eye);
  // Light from above and in front, wrapped around so the dark side isn't black.
  float key = clamp(dot(n, normalize(vec3(-0.30, 0.62, 0.72))) * 0.5 + 0.5, 0.0, 1.0);
  float lit = 0.30 + 0.86 * key * key;
  vec3 base = uColor;
  float gloss = uGloss;
  float rough = 0.35;
  float alpha = uAlpha;
  vec3 extra = vec3(0.0);
  vec2 box = uHalf.xy - uInset;
  vec2 at = vec2(vLocal.x + box.x, box.y - vLocal.y) / (2.0 * box);
  bool front = vSide.z > 0.72;
  bool onPrint = front && at.x >= 0.0 && at.y >= 0.0 && at.x <= 1.0 && at.y <= 1.0;
  if (uMaterial == 1 || uMaterial == 9) {
    // A cover on what it covers: a case's sleeve (1), a book's board or a booklet (9).
    if (onPrint && uHasPrint > 0.5) {
      base = print(at);
      // The paper darkens a hair where it meets the plastic.
      vec2 rim = min(at, 1.0 - at) * 2.0 * box;
      base *= 0.86 + 0.14 * smoothstep(0.0, 3.0, min(rim.x, rim.y));
    } else if (vSide.x < -0.6) {
      // Its spine: a paper of its own behind a case's plastic, or the board itself, solid and sharp (D-405).
      vec2 sp = vec2(vLocal.z / uHalf.z, (uHalf.y - vLocal.y) / (2.0 * uHalf.y));
      float side = uMaterial == 1 ? 0.80 : 1.0;
      float ends = uMaterial == 1 ? uInset / (2.0 * uHalf.y) : 0.0;
      vec2 q = vec2(sp.x / side * 0.5 + 0.5, (sp.y - ends) / (1.0 - 2.0 * ends));
      vec2 far = min(q, 1.0 - q) / max(fwidth(q), 1e-6);
      float on = clamp(min(far.x, far.y) + 0.5, 0.0, 1.0);
      if (uMaterial == 9) on = 1.0;
      vec3 paper = uHasSpine > 0.5 ? texture(uSpine, clamp(q, 0.0, 1.0)).rgb : uColor2;
      base = mix(uColor, paper, on);
    } else if (vSide.z < -0.72 && uHasBack > 0.5) {
      if (at.x >= 0.0 && at.y >= 0.0 && at.x <= 1.0 && at.y <= 1.0) {
        base = texture(uBack, vec2(1.0 - at.x, at.y)).rgb;
        vec2 rim = min(at, 1.0 - at) * 2.0 * box;
        base *= 0.86 + 0.14 * smoothstep(0.0, 3.0, min(rim.x, rim.y));
      }
    } else if (vSide.z < -0.72 && uHasPrint > 0.5) {
      // Its back without a picture of its own: its paper, a little darker toward its foot.
      base = uColor2 * (0.80 - 0.25 * clamp(at.y, 0.0, 1.0));
    } else if (uMaterial == 9 && uHasPrint > 0.5 && abs(vSide.z) < 0.72) {
      // A box's other sides are of the same card.
      base = uColor2 * 0.86;
    }
    if (uMaterial == 1 && vSide.x > -0.6 && abs(vSide.z) < 0.4) {
      // Where the case's two halves meet.
      base *= 0.35 + 0.65 * smoothstep(0.4, 1.3, abs(vLocal.z));
    }
  } else if (uMaterial == 8) {
    // A record: black, grooved, its label in the middle.
    float rr = length(vLocal.xy) / uHalf.x;
    float ca = cos(uTurn);
    float sa = sin(uTurn);
    vec2 turned = mat2(ca, -sa, sa, ca) * vLocal.xy;
    vec2 dir = normalize(vLocal.xy + 1e-4);
    if (rr < 0.36) {
      base = uHasPrint > 0.5 ? print(vec2(turned.x, -turned.y) / (0.72 * uHalf.x) + 0.5) : uColor2;
      gloss = 0.1;
    } else {
      base = vec3(0.012);
      float groove = 0.75 + 0.25 * sin(rr * uHalf.x * 2.6);
      vec2 lean = normalize(vec2(0.55, 0.85));
      float wedge = pow(abs(dot(dir, lean)), 34.0) + 0.4 * pow(abs(dot(dir, vec2(-lean.y, lean.x))), 60.0);
      extra += vec3(0.34, 0.36, 0.42) * wedge * groove + uTint * wedge * 0.15;
      gloss = 0.35;
    }
  } else if (uMaterial == 2) {
    // Pages: paper in front, their edges ruled fine at the sides.
    float leaf = abs(vSide.z) > 0.5 ? 1.0 : 0.80 + 0.20 * step(0.45, fract(vLocal.z * 1.35 + 0.2 * noise(vec2(vLocal.y * 0.05, 1.0))));
    base = uColor2 * leaf;
    if (front) {
      // Lines of text on the page that shows when it opens.
      float rows = step(0.5, fract(at.y * 24.0)) * step(0.10, at.x) * step(at.x, 0.62 + 0.28 * hash21(vec2(floor(at.y * 24.0), 3.0))) * step(0.12, at.y) * step(at.y, 0.88);
      base *= 1.0 - rows * 0.35;
      base *= 0.62 + 0.38 * smoothstep(0.0, 0.16, at.x);
    }
    gloss = 0.02;
  } else if (uMaterial == 3) {
    // A disc: its print, clear by the hole, and the colours light breaks into on it.
    float rr = length(vLocal.xy) / uHalf.x;
    float ca = cos(uTurn);
    float sa = sin(uTurn);
    vec2 turned = mat2(ca, -sa, sa, ca) * vLocal.xy;
    vec2 duv = vec2(turned.x, -turned.y) / (2.0 * uHalf.x) + 0.5;
    bool label = vSide.z > 0.5 && uHasPrint > 0.5 && rr > 0.33 && rr < 0.975;
    vec3 metal = uColor2;
    base = label ? print(duv) : metal;
    if (rr < 0.31) { base = vec3(0.75, 0.80, 0.86); alpha *= 0.42; }
    vec2 dir = normalize(vLocal.xy + 1e-4);
    vec2 lean = normalize(r.xy + vec2(0.35, 0.55));
    float wedge = pow(abs(dot(dir, lean)), 26.0) + 0.55 * pow(abs(dot(dir, vec2(-lean.y, lean.x))), 44.0);
    float amount = label ? 0.30 : 1.0;
    extra += rainbow(rr * 1.6 + dot(dir, lean) * 0.35 + r.y * 0.6) * wedge * amount * 0.9;
    gloss = label ? 0.35 : 0.8;
  } else if (uMaterial == 4) {
    // Clear plastic: hardly there but for what it reflects.
    vec3 seen = studio(r, 0.05);
    float edge = pow(1.0 - clamp(facing, 0.0, 1.0), 3.0);
    vec3 c = seen * (0.35 + 0.65 * fresnel(facing, 0.06)) + uColor * edge * 0.35 + uTint * uLit * edge * 0.6;
    float a = clamp(0.05 + edge * 0.5 + max(max(seen.r, seen.g), seen.b) * 0.35, 0.0, 0.85);
    outColor = vec4(c * uDim, a) * uAlpha * seenThrough;
    return;
  } else if (uMaterial == 5) {
    // A little screen: the picture gives its own light.
    if (onPrint && uHasPrint > 0.5) {
      vec3 pic = print(at);
      vec2 c = at - 0.5;
      extra += pic * (0.90 + 0.22 * uLit) * (1.0 - dot(c, c) * 0.35);
      base = vec3(0.0);
      lit = 0.0;
      gloss = 0.30;
    }
  } else if (uMaterial == 6) {
    // A photo's print, matt.
    if (onPrint && uHasPrint > 0.5) base = print(at);
    gloss = 0.05;
  } else if (uMaterial == 7) {
    // Brushed metal.
    rough = 0.25 + 0.15 * hash21(floor(vLocal.xy * vec2(0.4, 3.0)));
    vec3 seen = studio(r, rough);
    vec3 c = uColor * (0.25 + seen * 2.2 + lit * 0.25) + uTint * uLit * pow(1.0 - clamp(facing, 0.0, 1.0), 2.0);
    outColor = vec4(c * uDim, 1.0) * uAlpha * seenThrough;
    return;
  }
  vec3 c = base * lit;
  float f = fresnel(facing, 0.045) * gloss * 2.0 + gloss * 0.06;
  c += studio(r, rough * (1.0 - gloss)) * f;
  c += extra;
  // Chosen: the section's light catches its edges, and a band of light crosses it.
  float rimLight = pow(1.0 - clamp(facing, 0.0, 1.0), 2.4);
  c += uTint * rimLight * (0.10 + 1.25 * uLit);
  float edge = smoothstep(0.95, 0.55, abs(vSide.z)) ;
  c += (uTint * 0.75 + 0.25) * edge * uLit * 0.55;
  if (uSweep > 0.0 && uSweep < 1.0) {
    float along = (vLocal.x / uHalf.x + vLocal.y / uHalf.y * 0.6) * 0.5;
    float band = exp(-pow((along - mix(-1.3, 1.3, uSweep)) * 5.5, 2.0));
    c += band * (0.20 + 0.28 * uTint);
  }
  outColor = vec4(c * uDim, 1.0) * alpha * seenThrough;
}`;

// ---------------------------------------------------------------------------------------------
// The pieces: little cubes, thousands at once. Icons, letters and sparks are made of them.

export const PIECE_VS = `${HEAD}
${SCENE}
layout(location = 0) in vec3 aSide;
layout(location = 1) in vec3 aDir;
layout(location = 2) in vec4 iPlace;  // x, y, z, half its size
layout(location = 3) in vec4 iTurn;   // a quaternion
layout(location = 4) in vec4 iColor;  // light, and how much it glows
layout(location = 5) in vec4 iMore;   // its picture (or -1), opacity, how deep it is, its roundness
out vec3 vPos;
out vec3 vNormal;
out vec3 vSide;
out vec3 vLocal;
out vec4 vColor;
out vec2 vMore;
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 half3 = vec3(iPlace.w, iPlace.w, iPlace.w * iMore.z);
  float r = iPlace.w * iMore.w;
  vec3 p = aSide * (half3 - r) + aDir * r;
  vLocal = p / iPlace.w;
  vSide = aDir;
  vec3 world = iPlace.xyz + turn(iTurn, p);
  vPos = world;
  vNormal = turn(iTurn, aDir);
  vColor = iColor;
  vMore = iMore.xy;
  gl_Position = uCamera * vec4(world, 1.0);
}`;

export const PIECE_FS = `${HEAD}
${SCENE}
in vec3 vPos;
in vec3 vNormal;
in vec3 vSide;
in vec3 vLocal;
in vec4 vColor;
in vec2 vMore;
out vec4 outColor;
uniform sampler2D uAtlas;
${WINDOW}
${STUDIO}
void main() {
  float seenThrough = window();
  if (seenThrough <= 0.0) discard;
  vec3 n = normalize(vNormal);
  vec3 eye = normalize(uEye - vPos);
  vec3 r = reflect(-eye, n);
  float key = clamp(dot(n, normalize(vec3(-0.30, 0.62, 0.72))) * 0.5 + 0.5, 0.0, 1.0);
  vec3 base = vColor.rgb;
  if (vMore.x >= 0.0 && abs(vSide.z) > 0.7) {
    // Its tenths say how much of its own colour it has instead of the cover.
    float tile = floor(vMore.x + 0.02);
    vec2 cell = vec2(mod(tile, 8.0), floor(tile / 8.0));
    vec2 at = clamp(vec2(vLocal.x, -vLocal.y) * 0.5 + 0.5, 0.04, 0.96);
    vec3 pic = texture(uAtlas, (cell + at) / 8.0).rgb;
    base = mix(base, pic, 0.82 * (1.0 - clamp((vMore.x - tile) / 0.9, 0.0, 1.0)));
  }
  vec3 c = base * (0.24 + 0.95 * key * key);
  float f = fresnel(dot(n, eye), 0.05);
  c += studio(r, 0.12) * f * 1.6;
  c += base * vColor.a * 1.5;
  c += uTint * pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 2.5) * 0.35;
  outColor = vec4(c, 1.0) * vMore.y * seenThrough;
}`;

// ---------------------------------------------------------------------------------------------
// The glass cube. Its inside is drawn first, then what's in it, then its near faces, which bend
// what's behind them.

export const CUBE_VS = `${HEAD}
${SCENE}
layout(location = 0) in vec3 aSide;
layout(location = 1) in vec3 aDir;
uniform mat4 uModel;
uniform vec3 uHalf;
uniform float uRadius;
out vec3 vPos;
out vec3 vNormal;
out vec3 vLocal;
out vec3 vDir;
out vec4 vClip;
void main() {
  vec3 p = aSide * (uHalf - uRadius) + aDir * uRadius;
  vLocal = p / uHalf;
  vDir = aDir;
  vec4 world = uModel * vec4(p, 1.0);
  vPos = world.xyz;
  vNormal = mat3(uModel) * aDir;
  vClip = uCamera * world;
  gl_Position = vClip;
}`;

export const CUBE_FS = `${HEAD}
${SCENE}
in vec3 vPos;
in vec3 vNormal;
in vec3 vLocal;
in vec3 vDir;
in vec4 vClip;
out vec4 outColor;
uniform bool uInside;
uniform float uAlpha;
uniform float uPulse;
uniform float uSmall;   // in its corner: more colour and thicker lines, so it still reads
uniform vec3 uFaces[6]; // each side's section: +x, -x, +y, -y, +z, -z
uniform sampler2D uBehind;
${STUDIO}
vec3 smoke(vec3 p) {
  // Each side's colour, strongest by it, drifting like ink in water.
  vec3 q = p + 0.22 * vec3(noise(p.yz * 1.7 + uTime * 0.11), noise(p.zx * 1.7 - uTime * 0.09), noise(p.xy * 1.7 + uTime * 0.07)) - 0.11;
  vec3 a = max(q, 0.0);
  vec3 b = max(-q, 0.0);
  a = a * a * a;
  b = b * b * b;
  vec3 c = uFaces[0] * a.x + uFaces[1] * b.x + uFaces[2] * a.y + uFaces[3] * b.y + uFaces[4] * a.z * 0.55 + uFaces[5] * b.z * 0.55;
  return c / (0.35 + a.x + b.x + a.y + b.y + (a.z + b.z) * 0.55);
}
void main() {
  vec3 n = normalize(vNormal);
  vec3 eye = normalize(uEye - vPos);
  if (uInside) n = -n;
  float facing = clamp(dot(n, eye), 0.0, 1.0);
  vec3 r = reflect(-eye, n);
  // How near this is to a rounded edge: 0 on a flat face, 1 along the edge.
  vec3 ad = abs(normalize(vDir));
  float top = max(ad.x, max(ad.y, ad.z));
  float edge = smoothstep(0.985, 0.72, top);
  float corner = smoothstep(0.80, 0.58, top);
  vec3 ink = smoke(vLocal);
  // Denser toward the edges of each face, clear in the middle.
  vec3 al = abs(vLocal);
  float hi = max(al.x, max(al.y, al.z));
  float mid = al.x + al.y + al.z - hi - min(al.x, min(al.y, al.z));
  float dense = max(smoothstep(0.30, 1.0, mid), uSmall * 0.62);
  vec3 shine = studio(r, 0.04 + 0.2 * uSmall);
  float f = fresnel(facing, 0.05);
  vec3 iris = rainbow(facing * 0.9 + dot(vLocal, vec3(0.35, 0.25, 0.15)) + uTime * 0.02);
  if (uInside) {
    vec3 c = ink * (0.10 + 0.32 * dense) + shine * 0.10 + mix(ink, iris, 0.35) * edge * 0.42;
    float a = clamp(0.10 + 0.30 * dense + edge * 0.45, 0.0, 1.0);
    outColor = vec4(c, a) * uAlpha;
    return;
  }
  vec2 uv = vClip.xy / vClip.w * 0.5 + 0.5;
  // The bent light: more at the edges, each colour a little further than the last.
  vec2 bend = (n.xy * (0.010 + 0.085 * edge) - vLocal.xy * 0.010) * uAlpha;
  vec3 seen = vec3(texture(uBehind, uv - bend * 0.92).r, texture(uBehind, uv - bend).g, texture(uBehind, uv - bend * 1.10).b);
  vec3 c = seen * mix(vec3(0.94), 0.55 + ink * 1.4, 0.35 + 0.5 * dense);
  c += ink * (0.035 + 0.34 * dense) * (1.0 + uPulse * 0.8 + uSmall * 1.1);
  c += shine * (0.16 + f * 1.1);
  // Thin bright lines where the faces meet, like a soap film.
  float hair = exp(-pow((top - 0.86) * mix(24.0, 5.0, uSmall), 2.0)) * (1.0 - 0.45 * uSmall) + 0.6 * exp(-pow((top - 0.965) * 42.0, 2.0)) * (1.0 - uSmall);
  c += (mix(vec3(0.85), iris, 0.62) * 0.85 + ink * 0.7) * hair * (0.55 + 0.45 * uPulse + 0.55 * f);
  c += corner * iris * 0.12;
  outColor = vec4(mix(seen, c, uAlpha), 1.0);
}`;

// ---------------------------------------------------------------------------------------------
// Words drawn on a plane (the cube's sides), and soft lights.

export const WORDS_VS = `${HEAD}
${SCENE}
uniform mat4 uModel;
uniform vec2 uSize;
out vec2 vUv;
void main() {
  vec2 p = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1);
  vUv = vec2(p.x, 1.0 - p.y);
  gl_Position = uCamera * (uModel * vec4((p - 0.5) * uSize, 0.0, 1.0));
}`;

export const WORDS_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uPrint;
uniform vec3 uColor;
uniform float uAlpha;
void main() {
  // White letters over their shadow; they're kept multiplied by how much of them there is, as light isn't.
  vec4 p = texture(uPrint, vUv);
  outColor = vec4(uColor * pow(p.r, 0.4545), p.a) * uAlpha;
}`;

/** The frame around what's chosen, gliding from one thing to the next: bright corners, a light running round it. */
export const FRAME_FS = `${HEAD}
${SCENE}
${WINDOW}
in vec2 vUv;
out vec4 outColor;
uniform vec2 uSize;
uniform vec2 uBox;
uniform float uRound;
uniform float uAlpha;
uniform float uThick;
float shape(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
void main() {
  vec2 p = (vec2(vUv.x, 1.0 - vUv.y) - 0.5) * uSize;
  float d = shape(p, uBox, uRound);
  float line = smoothstep(uThick * 0.5 + 0.9, uThick * 0.5 - 0.4, abs(d));
  float haloOut = exp(-max(d, 0.0) / (uThick * 3.4)) * smoothstep(13.0, 3.0, d / uThick) * step(0.0, d);
  float haloIn = exp(d / (uThick * 2.0)) * step(d, 0.0);
  // Bright at the corners, thin along the sides.
  vec2 near = (uBox - abs(p)) / min(uBox.x, uBox.y);
  float corner = smoothstep(0.62, 0.10, max(near.x, near.y));
  float a = atan(p.y / uBox.y, p.x / uBox.x);
  float run = pow(0.5 + 0.5 * cos(a * 2.0 - uTime * 2.1), 14.0);
  float level = 0.16 + 0.95 * corner + 0.75 * run;
  vec3 c = mix(uTint, vec3(1.0), 0.55 + 0.3 * corner) * line * level * 1.35;
  c += uTint * (haloOut * 0.42 + haloIn * 0.10) * (0.45 + 0.75 * corner + 0.5 * run);
  outColor = vec4(c * uAlpha * window(), 0.0);
}`;

/** A soft round light. */
export const GLOW_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform vec3 uColor;
uniform float uAlpha;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = max(0.0, 1.0 - dot(p, p));
  outColor = vec4(uColor * d * d * uAlpha, 0.0);
}`;

// ---------------------------------------------------------------------------------------------
// The panes: what's pressed and read sits on them. Slabs of dark glass as big as the page says.

export const PANE_VS = `${HEAD}
${SCENE}
layout(location = 0) in vec4 aCorner;
layout(location = 1) in vec3 aEdge;
layout(location = 2) in vec4 iPlace;  // x, y, z, how thick
layout(location = 3) in vec4 iSize;   // half its width and height, its corners' radius, its edges'
layout(location = 4) in vec4 iColor;  // its light, and how full of it it is
layout(location = 5) in vec4 iState;  // chosen, on, opacity, how solid
out vec3 vPos;
out vec3 vNormal;
out vec3 vLocal;
out vec3 vSide;
flat out vec4 vSize;
flat out vec4 vColor;
flat out vec4 vState;
void main() {
  float r = min(iSize.z, min(iSize.x, iSize.y));
  float b = min(iSize.w, min(iPlace.w * 0.5, r));
  vec3 half3 = vec3(iSize.xy, iPlace.w * 0.5);
  vec2 xy = aCorner.xy * (half3.xy - r) + aCorner.zw * (r - b + b * aEdge.x);
  vec3 p = vec3(xy, aEdge.z * (half3.z - b) + b * aEdge.y);
  vec3 n = normalize(vec3(aCorner.zw * aEdge.x, aEdge.y) + vec3(0.0, 0.0, 1e-5));
  vLocal = p;
  vSide = n;
  vNormal = n;
  vPos = iPlace.xyz + p;
  vSize = vec4(half3, r);
  vColor = iColor;
  vState = iState;
  gl_Position = uCamera * vec4(vPos, 1.0);
}`;

export const PANE_FS = `${HEAD}
${SCENE}
in vec3 vPos;
in vec3 vNormal;
in vec3 vLocal;
in vec3 vSide;
flat in vec4 vSize;
flat in vec4 vColor;
flat in vec4 vState;
out vec4 outColor;
${WINDOW}
${STUDIO}
void main() {
  float seenThrough = window();
  if (seenThrough <= 0.0) discard;
  vec3 n = normalize(vNormal);
  vec3 eye = normalize(uEye - vPos);
  vec3 r = reflect(-eye, n);
  vec2 at = vLocal.xy / vSize.xy;
  float chosen = vState.x;
  float on = vState.y;
  float full = vColor.a;
  float f = fresnel(dot(n, eye), 0.05);
  // Glass with the section's colour poured in: deeper at the bottom, lighter at the top edge.
  float fall = clamp(at.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 deep = vColor.rgb * (0.035 + 0.09 * full);
  vec3 high = vColor.rgb * (0.10 + 0.42 * full) + 0.012;
  vec3 c = mix(deep, high, pow(fall, 1.5));
  c += vColor.rgb * exp(-pow((at.y + 1.0) * 2.2, 2.0)) * 0.10 * (0.4 + full);
  c = mix(c, vColor.rgb * (0.42 + 0.40 * fall) + 0.02, on);
  c += vColor.rgb * chosen * (0.16 + 0.22 * fall);
  c += studio(r, 0.10) * (0.05 + f * 0.8);
  // A gloss over its upper half, ending in a curve.
  float curve = at.y - 0.10 + 0.16 * at.x * at.x;
  float gloss = smoothstep(0.0, 1.5 / max(6.0, vSize.y), curve) * smoothstep(0.55, 0.98, vSide.z);
  c += (vColor.rgb * 0.55 + 0.16) * gloss * (0.035 + 0.10 * on + 0.07 * chosen + 0.05 * full) * (0.35 + 0.65 * smoothstep(0.0, 1.0, at.y));
  // However light its colour (Profile's yellow), the words on it stay easy to read: a button's white ones, and more so a panel's softer ones.
  float light = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float most = mix(0.040, 0.092, max(on, chosen) * (1.0 - smoothstep(0.028, 0.05, vSize.y / uScreen.y)));
  c *= light < most ? 1.0 : (most + most * (1.0 - exp((most - light) / most))) / light;
  // Its edge, a thin line of light.
  float side = 1.0 - smoothstep(0.55, 0.98, vSide.z);
  c += (vColor.rgb * 0.9 + 0.10) * side * (0.30 + 0.34 * clamp(vSide.y + 0.4, 0.0, 1.0)) * (0.55 + 1.7 * chosen + 0.8 * on);
  float alpha = mix(0.62, 0.94, clamp(full + on + chosen * 0.5, 0.0, 1.0));
  // What opens over the page lets hardly anything of it through, or its words would cross those behind.
  alpha = max(max(alpha, side * 0.9), vState.w * 0.985);
  outColor = vec4(c, alpha) * vState.z * seenThrough;
}`;

/** Part of a picture into another. */
export const COPY_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uFrom;
uniform vec4 uPart;
void main() {
  outColor = vec4(texture(uFrom, uPart.zw + vUv * uPart.xy).rgb, 1.0);
}`;

// ---------------------------------------------------------------------------------------------
// From light to the screen.

export const DOWN_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uFrom;
uniform vec2 uStep;
uniform float uFirst;
vec3 take(vec2 uv) {
  vec3 c = clamp(texture(uFrom, uv).rgb, 0.0, 24.0);
  if (uFirst > 0.5) {
    // Only what's brighter than a lit page blooms; and one stray bright dot doesn't flicker.
    float l = max(c.r, max(c.g, c.b));
    c *= smoothstep(0.55, 1.35, l);
    c /= 1.0 + l * 0.35;
  }
  return c;
}
void main() {
  vec3 c = take(vUv) * 4.0;
  c += take(vUv + uStep * vec2(-1.0, -1.0)) + take(vUv + uStep * vec2(1.0, -1.0)) + take(vUv + uStep * vec2(-1.0, 1.0)) + take(vUv + uStep * vec2(1.0, 1.0));
  outColor = vec4(c / 8.0, 1.0);
}`;

export const UP_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uFrom;
uniform vec2 uStep;
void main() {
  vec3 c = texture(uFrom, vUv + uStep * vec2(-2.0, 0.0)).rgb + texture(uFrom, vUv + uStep * vec2(2.0, 0.0)).rgb + texture(uFrom, vUv + uStep * vec2(0.0, 2.0)).rgb + texture(uFrom, vUv + uStep * vec2(0.0, -2.0)).rgb;
  c += (texture(uFrom, vUv + uStep * vec2(-1.0, 1.0)).rgb + texture(uFrom, vUv + uStep * vec2(1.0, 1.0)).rgb + texture(uFrom, vUv + uStep * vec2(1.0, -1.0)).rgb + texture(uFrom, vUv + uStep * vec2(-1.0, -1.0)).rgb) * 2.0;
  outColor = vec4(c / 12.0, 1.0);
}`;

export const FINISH_FS = `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uFrom;
uniform sampler2D uBloom;
uniform float uBloomLevel;
uniform float uFade;
uniform float uFlash;
uniform float uSeed;
float grain(vec2 p) {
  p = fract(p * vec2(443.897, 441.423) + uSeed);
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}
void main() {
  vec3 c = texture(uFrom, vUv).rgb;
  if (uBloomLevel > 0.0) c += texture(uBloom, vUv).rgb * uBloomLevel;
  c = c * uFade + uFlash;
  // Pictures keep their colours; only the brightest light is rounded off.
  vec3 over = max(c - 0.72, 0.0);
  c = min(c, 0.72) + over / (1.0 + over * 1.9) ;
  vec2 n = vUv * 2.0 - 1.0;
  c *= 1.0 - 0.16 * dot(n * n, n * n);
  vec3 s = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // A breath of grain, so the dark never shows in steps.
  s += (grain(gl_FragCoord.xy) + grain(gl_FragCoord.yx + 7.0) - 1.0) / 255.0;
  outColor = vec4(s, 1.0);
}`;

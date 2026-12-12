const vertexShader = `
attribute vec2 position;
varying vec2 point;
void main() {
  point = position;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const fragmentShader = `
precision mediump float;
varying vec2 point;
uniform sampler2D earth;
uniform float rotation;
void main() {
  float radius = dot(point, point);
  if (radius > 1.0) discard;
  vec3 normal = vec3(point, sqrt(1.0 - radius));
  float tilt = 0.45;
  vec3 sphere = vec3(normal.x, normal.y * cos(tilt) + normal.z * sin(tilt),
                      normal.z * cos(tilt) - normal.y * sin(tilt));
  float longitude = atan(sphere.x, sphere.z) / 6.2831853 + 0.5 + rotation;
  float latitude = acos(clamp(sphere.y, -1.0, 1.0)) / 3.14159265;
  vec3 ground = texture2D(earth, vec2(fract(longitude), latitude)).rgb;
  float water = smoothstep(0.04, 0.16, ground.b - max(ground.r, ground.g));
  ground = mix(ground, ground + vec3(0.0, 0.18, 0.29), water * 0.8);
  float sun = max(0.0, dot(normal, normalize(vec3(-0.7, 0.8, 1.1))));
  float atmosphere = pow(1.0 - normal.z, 3.4);
  vec3 color = mix(ground * (0.62 + 0.64 * sun), vec3(0.45, 0.83, 1.0), 0.81 * atmosphere);
  gl_FragColor = vec4(color, 1.0);
}`;

export function createEarthRenderer(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, powerPreference: "low-power" });
  if (!gl) return null;
  const program = gl.createProgram();
  if (!program) return null;
  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vertex || !fragment) return null;
  gl.shaderSource(vertex, vertexShader);
  gl.shaderSource(fragment, fragmentShader);
  gl.compileShader(vertex);
  gl.compileShader(fragment);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  if (!buffer || !texture) {
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
  gl.uniform1i(gl.getUniformLocation(program, "earth"), 0);
  const rotation = gl.getUniformLocation(program, "rotation");
  return {
    draw(turn: number) {
      const size = Math.max(1, Math.min(760, Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio, 1.6))));
      if (canvas.width !== size) canvas.width = canvas.height = size;
      gl.viewport(0, 0, size, size);
      gl.uniform1f(rotation, (0.17 + turn) % 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}

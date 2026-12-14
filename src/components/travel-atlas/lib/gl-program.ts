type GL = WebGLRenderingContext;
function shader(gl: GL, kind: number, source: string) {
  const sh = gl.createShader(kind);
  if (!sh) {
    throw new Error('Shader allocation failed');
  }
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(message ?? 'Shader compile failed');
  }
  return sh;
}

export function linkProgram(
  gl: GL,
  vertexSource: string,
  fragmentSource: string
) {
  const p = gl.createProgram();
  if (!p) {
    throw new Error('Program allocation failed');
  }
  const vertex = shader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = shader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  gl.attachShader(p, vertex);
  gl.attachShader(p, fragment);
  gl.linkProgram(p);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    gl.deleteProgram(p);
    throw new Error('WebGL program link failed');
  }
  return p;
}

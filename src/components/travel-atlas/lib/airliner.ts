import { loadEyelids } from '@/components/travel-atlas/lib/eyelids';
import { linkProgram } from '@/components/travel-atlas/lib/gl-program';

const HALF_PLATE = 24;
const EYE_DISTANCE = 100;

const VERTEX = `
attribute vec3 point, normal;
attribute float finish;
uniform mat3 view;
varying vec3 pos, n, surface;
varying float material;
void main(){
  vec3 p=view*point;
  float w=1.+p.z/${EYE_DISTANCE.toFixed(1)};
  gl_Position=vec4(p.xy/${HALF_PLATE.toFixed(1)},p.z/50.,w);
  pos=point; surface=p; n=view*normal; material=finish;
}`;
const FRAGMENT = `
precision highp float;
varying vec3 pos,n,surface;
varying float material;
uniform vec3 key;
uniform float exposure;
uniform vec3 zenith;
float band(float x,float a,float b,float feather){
  return smoothstep(a-feather,a,x)*(1.-smoothstep(b,b+feather,x));
}
void main(){
  vec3 N=normalize(n), V=normalize(vec3(0.,0.,-100.)-surface);
  if(dot(N,V)<0.) N=-N;
  vec3 base=vec3(.75,.80,.85);
  float metal=.35, emission=0.;
  if(material<.5){
    if(abs(pos.x)<2.1){
      float upper=smoothstep(-1.12,-.68,pos.y);
      base=mix(vec3(.073,.12,.18),base,upper);
      float stripe=pos.y+.017*pos.z-.58*smoothstep(8.,17.,-pos.z);
      base=mix(base,vec3(.075,.18,.26),band(stripe,-.94,-.48,.04));
      base=mix(base,vec3(.77,.45,.19),band(stripe,-.50,-.39,.03));
      float side=smoothstep(1.36,1.86,abs(pos.x));
      float run=band(pos.z,-11.0,12.2,.14);
      float aperture=1.-smoothstep(.17,.31,length(vec2((fract((pos.z+.1)/.94)-.5)*1.26,(pos.y-.42)*2.1)));
      float window=side*run*aperture;
      base=mix(base,vec3(.53,.45,.32),window);
      emission=window*(.27+.28*fract(sin(floor((pos.z+.1)/.94)*19.13)*453.21));
      float glass=band(pos.z,13.0,16.9,.09)*band(pos.y,.24,1.10,.11)*smoothstep(.34,.71,abs(pos.x));
      glass*=smoothstep(.055,.12,abs(fract((pos.z-13.)/1.02)-.5));
      base=mix(base,vec3(.044,.088,.13),glass);
    }
  }else if(material<1.5){
    base=vec3(.52,.60,.69);
    float chord=pos.z+abs(pos.x)*.58;
    float lip=band(chord,3.04,3.80,.12);
    base=mix(base,vec3(.72,.76,.82),lip);
    float flap=band(chord,-.92,-.78,.055)*smoothstep(2.,4.,abs(pos.x));
    base*=1.-.29*flap;
    metal=.50;
  }else if(material<2.5){
    base=mix(vec3(.055,.115,.19),vec3(.26,.42,.49),smoothstep(2.,7.5,pos.y));
    float ribbon=pos.z+pos.y*.71;
    base=mix(base,vec3(.83,.51,.24),band(ribbon,-12.50,-11.78,.06));
    base=mix(base,vec3(.86,.78,.62),band(ribbon,-12.86,-12.66,.04));
  }else if(material<3.5){base=vec3(.70,.74,.80);metal=.9;}
  else if(material<5.5){base=vec3(.095,.13,.16);metal=.62;}
  else {base=material<6.5 ? vec3(.97,.11,.055) : material<7.5 ? vec3(.09,.77,.52) : vec3(.88,.89,.86); emission=1.;}
  float keyLight=max(0.,dot(N,key));
  float fresnel=pow(1.-max(dot(N,V),0.),3.4);
  float glint=pow(max(dot(N,normalize(key+V)),0.),49.);
  vec3 reflection=reflect(-V,N);
  // Reflect the horizon in world space as the camera turns under the wings.
  float facet=dot(reflection,zenith);
  float horizon=exp(-abs(facet-.04)*12.);
  float softbox=exp(-abs(facet-.46)*4.0)*(.35+.65*max(0.,dot(reflection,key)));
  vec3 env=horizon*vec3(.42,.46,.55)+softbox*vec3(.27,.32,.40);
  env+=vec3(.21,.105,.04)*max(0.,-facet);
  float up=dot(N,zenith);
  float root=exp(-abs(abs(pos.x)-2.)*1.7)*band(pos.z,-6.,3.,1.5);
  float pylon=exp(-abs(abs(pos.x)-6.15))*band(pos.z,-2.,2.,1.)*max(0.,-up);
  float contact=1.-.37*root-.45*pylon;
  vec3 light=vec3(.18,.21,.27)+vec3(.96,.83,.66)*keyLight+vec3(.10,.15,.20)*max(up,0.);
  light+=vec3(.20,.10,.044)*max(0.,-up);
  vec3 reflected=base*light+(metal+.17)*env+metal*glint*vec3(.91,.80,.68)+fresnel*vec3(.24,.30,.36);
  vec3 color=exposure*contact*reflected+emission*base;
  gl_FragColor=vec4(color,1.);
}`;

export async function loadAircraft(signal: AbortSignal) {
  const response = await fetch('/travel-atlas/aircraft.wasm', { signal });
  if (!response.ok) {
    throw new Error('Aircraft module unavailable');
  }
  const { instance } = await WebAssembly.instantiate(
    await response.arrayBuffer(),
    { math: { sin: Math.sin, cos: Math.cos } }
  );
  const { memory, build, points, elements, count, render } = instance.exports;
  if (
    !(memory instanceof WebAssembly.Memory) ||
    typeof build !== 'function' ||
    typeof points !== 'function' ||
    typeof elements !== 'function' ||
    typeof count !== 'function' ||
    typeof render !== 'function'
  ) {
    throw new Error('Invalid aircraft renderer');
  }
  const vertices = new Float32Array(memory.buffer, build(), points() * 7);
  const indices = new Uint16Array(memory.buffer, elements(), count());
  const frame = new Float32Array(memory.buffer, render(0, 0, 0, 0, 0), 17);
  return {
    vertices,
    indices,
    frame,
    pose: render,
    lids: loadEyelids(instance.exports),
  };
}

export function createAirliner(
  onContextLost: (event: Event) => void,
  aircraft: Awaited<ReturnType<typeof loadAircraft>>
) {
  const canvas = document.createElement('canvas');
  canvas.dataset.airframe = 'twinjet';
  const context = canvas.getContext('webgl', {
    alpha: true,
    antialias: true,
    depth: true,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power',
  });
  if (!context) {
    throw new Error('Airframe WebGL unavailable');
  }
  const gl = context;
  canvas.addEventListener('webglcontextlost', onContextLost);
  const program = linkProgram(gl, VERTEX, FRAGMENT);
  const { vertices, indices, frame, pose } = aircraft;
  const buffer = gl.createBuffer(),
    indexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  for (const [name, size, offset] of [
    ['point', 3, 0],
    ['normal', 3, 12],
    ['finish', 1, 24],
  ] as const) {
    const id = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(id);
    gl.vertexAttribPointer(id, size, gl.FLOAT, false, 28, offset);
  }
  gl.enable(gl.DEPTH_TEST);
  const matrix = gl.getUniformLocation(program, 'view'),
    key = gl.getUniformLocation(program, 'key'),
    exposure = gl.getUniformLocation(program, 'exposure');
  const basis = frame.subarray(0, 9);
  const zenith = gl.getUniformLocation(program, 'zenith');
  function render(
    span: number,
    ratio: number,
    yaw: number,
    angle: number,
    bank: number,
    bearing: number,
    eye: number
  ) {
    const pixels = Math.min(768, Math.ceil(span * ratio * 1.28));
    if (canvas.width !== pixels || canvas.height !== pixels) {
      canvas.width = canvas.height = pixels;
      gl.viewport(0, 0, pixels, pixels);
    }
    pose(yaw, angle, bank, bearing, eye);
    gl.uniformMatrix3fv(matrix, false, basis);
    gl.uniform3f(key, frame[9], frame[10], frame[11]);
    gl.uniform1f(exposure, frame[12]);
    gl.uniform3f(zenith, 0, Math.cos(angle), -Math.sin(angle));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    return canvas;
  }
  function outlet(side: number, plate: number) {
    const offset = side < 0 ? 13 : 15;
    return { x: frame[offset] * plate, y: frame[offset + 1] * plate };
  }
  return {
    render,
    outlet,
    destroy() {
      canvas.removeEventListener('webglcontextlost', onContextLost);
      gl.deleteBuffer(indexBuffer);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

export type Airliner = ReturnType<typeof createAirliner>;

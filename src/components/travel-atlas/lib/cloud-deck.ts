import {
  anchorHeight,
  axisX,
  LENS,
  RAD,
  type Frame,
} from '@/components/travel-atlas/lib/flight';
import { linkProgram } from '@/components/travel-atlas/lib/gl-program';

const FAR_SAMPLES = 12;
const VERTEX = `
attribute vec2 corner;
varying vec2 screen;
void main(){screen=corner;gl_Position=vec4(corner,0.,1.);}`;

const FRAGMENT = `
precision highp float;
varying vec2 screen;
uniform sampler2D deck, detail;
uniform float detailGain;
uniform vec2 axis, lens, tilt, compass, course;
uniform float travel, crossing, seed, flow;

vec2 tile(float z,vec2 xy){
  vec2 cell=vec2(mod(z,8.),floor(z/8.));
  return (cell+(fract(xy)*128.+1.)/130.)/vec2(8.,4.);
}
vec3 sampleAir(vec3 point){
  float z=clamp(point.z*32.-.5,0.,31.), layer=floor(z);
  vec2 xy=point.xy/6.8;
  return mix(texture2D(deck,tile(layer,xy)).rgb,
    texture2D(deck,tile(min(31.,layer+1.),xy)).rgb,fract(z));
}
void main(){
  // Pack the far and near halves of the same view into one draw. The jet flies between them.
  float foreground=step(0.,screen.x);
  vec2 film=(vec2((screen.x+1.-foreground)*2.-1.,screen.y)-axis)*lens;
  float along=tilt.x+film.y*tilt.y;
  vec3 ray=normalize(vec3(film.x*compass.x+along*compass.y,
    along*compass.x-film.x*compass.y,film.y*tilt.x-tilt.y));
  vec2 origin=vec2(seed*13.7+.18,seed*9.3+.71);
  vec2 normal=vec2(course.y,-course.x);
  vec2 drift=origin+2.65*travel*course+vec2(.51,.86)*.025*flow+normal*.08;
  vec3 eye=vec3(drift,mix(1.28,-.19,smoothstep(.015,.98,travel)));
  // Compress the vertical extent so the billows lie in a shallow layer.
  ray.z*=1.52;
  // Bound the march to the slab. After breaking through, downward rays see the city directly.
  float dz=abs(ray.z)<.001?(ray.z<0.?-.001:.001):ray.z;
  vec2 hit=(vec2(0.,1.)-eye.z)/dz;
  float near=max(0.,min(hit.x,hit.y)), far=min(4.8,max(hit.x,hit.y));
  const float jetDepth=.58;
  if(foreground>.5){far=min(far,jetDepth);}else{near=max(near,jetDepth);}
  if(far<=near){gl_FragColor=vec4(0.);return;}
  float samples=foreground>.5?4.:${FAR_SAMPLES.toFixed(1)};
  float stepKm=(far-near)/samples, transmission=1.;
  // Stagger strata along the ray so adjacent layers cannot imprint the same grid.
  float phase=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 scatter=vec3(0.);
  // The two banks bend with the prevailing wind. Compute the horizontal
  // ray once, instead of projecting every sample into the wind frame.
  vec2 wind=vec2(dot(ray.xy,course),dot(ray.xy,normal));
  vec2 start=vec2(dot(drift-origin,course),dot(drift-origin,normal));
  for(int i=0;i<${FAR_SAMPLES};i++){
    if(float(i)>=samples || transmission<.008){break;}
    float jitter=.44+.12*fract(phase+float(i)*.618034);
    float t=near+(float(i)+jitter)*stepKm;
    vec3 p=eye+ray*t;
    // Displace the top and base together in the wind frame. Empty cells
    // still trace to clear sky because the outer slices contain no density.
    vec2 billow=texture2D(detail,(p.xy+vec2(.31,-.29)*p.z)*.47).rg;
    p.z+=.095*detailGain*(billow.r-.42);
    vec3 air=sampleAir(p);
    if(air.r<.004){continue;}
    vec2 light=air.gb/air.r;
    air.r*=mix(1.,.44+.98*billow.r,detailGain);
    light.x=clamp(light.x+detailGain*(billow.g-.30*billow.r)*.40,0.,1.);
    vec2 at=start+t*wind;
    float seam=.15*sin(at.x*2.2+.5)+.17*(light.x-.5);
    float banks=smoothstep(.03,.50,abs(at.y-seam));
    float fade=1.-smoothstep(2.4,4.8,t);
    float scatterStep=1.-exp(-4.7*air.r*mix(.12,1.,banks)*fade*stepKm);
    vec3 moon=mix(vec3(.045,.067,.113),vec3(.58,.69,.84),light.x);
    vec3 city=vec3(.34,.159,.064)*light.y*(1.-.73*light.x);
    scatter+=transmission*scatterStep*(moon+city);
    transmission*=1.-scatterStep;
  }
  gl_FragColor=vec4(scatter,1.-transmission)*crossing;
}`;

export function createCloudDeck(
  gl: WebGLRenderingContext,
  bitmap: ImageBitmap,
  detail: WebGLTexture | null
) {
  const layer = document.createElement('canvas');
  const brush = layer.getContext('2d');
  if (!brush) {
    throw new Error('Cloud surface unavailable');
  }
  const program = linkProgram(gl, VERTEX, FRAGMENT);
  const volume = gl.createTexture();
  const triangle = gl.createBuffer();
  if (!volume || !triangle) {
    gl.deleteTexture(volume);
    gl.deleteBuffer(triangle);
    gl.deleteProgram(program);
    throw new Error('Cloud volume unavailable');
  }
  gl.bindTexture(gl.TEXTURE_2D, volume);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, bitmap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const vertex = gl.getAttribLocation(program, 'corner');
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  );
  const u = Object.fromEntries(
    [
      'deck',
      'detail',
      'detailGain',
      'axis',
      'lens',
      'tilt',
      'compass',
      'course',
      'travel',
      'crossing',
      'seed',
      'flow',
    ].map(key => [key, gl.getUniformLocation(program, key)])
  );
  return {
    layer,
    draw(frame: Frame, w: number, h: number) {
      if (frame.cloudCrossing <= 0.001) {
        return;
      }
      const ratio = Math.min(
        0.6,
        400 / w,
        300 / h,
        Math.floor(gl.drawingBufferWidth / 2) / w,
        gl.drawingBufferHeight / h
      );
      const width = 2 * Math.max(1, Math.round(w * ratio)),
        height = Math.max(1, Math.round(h * ratio));
      if (layer.width !== width || layer.height !== height) {
        layer.width = width;
        layer.height = height;
        brush.globalCompositeOperation = 'copy';
      }
      const camera = frame.camera,
        pitch = camera.pitch * RAD,
        bearing = camera.bearing * RAD;
      gl.viewport(0, 0, width, height);
      gl.disable(gl.BLEND);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
      gl.enableVertexAttribArray(vertex);
      gl.vertexAttribPointer(vertex, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, volume);
      gl.uniform1i(u.deck, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, detail ?? volume);
      gl.uniform1i(u.detail, 1);
      gl.uniform1f(u.detailGain, detail ? 1 : 0);
      gl.uniform2f(
        u.axis,
        (2 * axisX(w, h, camera)) / w - 1,
        1 - 2 * anchorHeight(w, h, camera)
      );
      gl.uniform2f(u.lens, w / (h * LENS), 1 / LENS);
      gl.uniform2f(u.tilt, Math.cos(pitch), Math.sin(pitch));
      gl.uniform2f(u.compass, Math.cos(bearing), Math.sin(bearing));
      const inbound = frame.cloudBearing * RAD;
      gl.uniform2f(u.course, Math.sin(inbound), Math.cos(inbound));
      gl.uniform1f(u.travel, frame.descentCloudTravel);
      gl.uniform1f(u.crossing, frame.cloudCrossing);
      gl.uniform1f(u.seed, frame.airSeed);
      gl.uniform1f(u.flow, frame.airFlow);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Copy the two depths together before the opaque terrain pass reuses the buffer.
      brush.drawImage(
        gl.canvas,
        0,
        gl.drawingBufferHeight - height,
        width,
        height,
        0,
        0,
        width,
        height
      );
      gl.disableVertexAttribArray(vertex);
      gl.enable(gl.BLEND);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    },
    destroy() {
      gl.deleteBuffer(triangle);
      gl.deleteTexture(volume);
      gl.deleteProgram(program);
    },
  };
}

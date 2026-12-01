import {
  anchorHeight,
  axisX,
  DESCENT_AT,
  EARTH_KM,
  LENS,
  RAD,
  type Camera,
  type Look,
} from '@/components/travel-atlas/lib/flight';
import { linkProgram } from '@/components/travel-atlas/lib/gl-program';
import source from '@/components/travel-atlas/model/energy-source.json';
import opening from '@/components/travel-atlas/model/opening.json';

const RELEASE = 1.7;
const START_SCALE_KM = 0.55;
const SPREAD_RATE =
  Math.log1p((Math.PI * EARTH_KM) / START_SCALE_KM) / (DESCENT_AT - RELEASE);

const VERTEX = `
attribute vec2 corner;
varying vec2 screen;
void main(){screen=corner;gl_Position=vec4(corner,0.,1.);}
`;

const FRAGMENT = `
precision highp float;
varying vec2 screen;
const float R=${EARTH_KM.toFixed(1)}, PI=3.14159265, scaleKm=${START_SCALE_KM.toFixed(3)}, rate=${SPREAD_RATE.toFixed(8)};
uniform vec3 hub;
uniform vec2 axis, lens, tilt, compass, eyeLat, aim;
uniform float rangeKm, clock, meshLimb;
uniform sampler2D circuits, globe;
uniform vec3 citySheet, districtSheet, coastSheet;
uniform float eyeLon;
float delayAt(float az){
  return .016*sin(5.*az+1.05*sin(3.*az))+.008*cos(13.*az+.32*clock)+.003*sin(29.*az-.53*clock);
}
float swell(float az){
  return smoothstep(.08,.91,.53+.28*sin(az*3.-.65*clock)+.25*cos(az*7.+sin(az*2.)+.38*clock));
}
float reached(float km){return log(1.+km/scaleKm)/rate;}
float band(float x,float width){float v=x/width;return exp(-v*v);}
float fadeOut(){return 1.-smoothstep(2.87,${(DESCENT_AT - RELEASE).toFixed(2)},clock);}
vec3 surfaceFront(float az,float age,float km){
  float gust=swell(az);
  float phase=age-delayAt(az);
  float crest=band(phase,.010+.008/(1.+km));
  float shoulder=band(phase-.018,.040);
  // Delay the folds along each great circle so the wake lies behind the crest.
  float curl=.5+.5*sin(5.*az+.8*sin(3.*az)-.44*clock);
  float trail=.047+.076*gust+.029*curl;
  float ribbon=band(phase-trail,.013+.017*gust);
  float silk=pow(.5+.5*cos(18.*az+2.8*sin(7.*az)+8.*phase-.58*clock),3.);
  float thread=band(phase-trail-.027-.014*curl,.009);
  vec3 teal=vec3(.032,.60,.69), violet=vec3(.44,.26,.84);
  vec3 dye=mix(teal,violet,smoothstep(.32,.91,gust+.14*curl));
  float wake=smoothstep(.025,.11,phase)*exp(-max(0.,phase)*5.);
  return vec3(1.,.86,.63)*crest*(.59+.49*gust)
    +teal*shoulder*(.25+.48*gust)
    +dye*(ribbon*(.31+.66*silk)+thread*(.13+.48*silk)+wake*.17)*(.29+.94*gust);
}

float coverage(vec2 uv){
  vec2 edge=min(uv,1.-uv);
  return smoothstep(0.,.075,min(edge.x,edge.y));
}
vec3 streets(vec2 packedUV,float capacity,float distanceKm,float age,float aspect){
  vec3 data=texture2D(circuits,packedUV).rgb;
  // The road clock follows connected junctions and can never overtake the surface front.
  float pathKm=capacity*data.g/max(data.r,.001);
  float elapsed=clock-reached(max(distanceKm,pathKm))-.085;
  float gate=smoothstep(.022,.12,age)*smoothstep(-.10,.035,elapsed);
  float lead=band(elapsed-.055,.089), runner=band(elapsed-.49,.087);
  float embers=exp(-max(0.,elapsed)*1.68);
  vec3 copper=vec3(.95,.34,.077), gold=vec3(1.,.74,.35), diamond=vec3(.88,.98,1.);
  float junction=smoothstep(.21,.85,data.b);
  float relay=band(elapsed-.12,.105)+.44*band(elapsed-.52,.125);
  vec3 current=data.r*(gold*(1.93*lead+.88*runner)+copper*1.17*embers);
  return gate*aspect*(current+gold*min(data.b,.22)*2.1*(lead+.55*embers)
    +junction*(diamond*2.4*relay+gold*.58*embers));
}

void main(){
  vec2 film=(screen-axis)*lens;
  vec3 ray=normalize(vec3(film.x,tilt.x+film.y*tilt.y,film.y*tilt.x-tilt.y));
  // Intersect the same sphere and off-axis lens as the terrain. The conjugate
  // form keeps metre-scale streets stable beside a globe thousands of km wide.
  float eyeUp=rangeKm*tilt.y, eyeAlong=-rangeKm*tilt.x;
  float b=eyeAlong*ray.y+(R+eyeUp)*ray.z;
  float c=rangeKm*(rangeKm+2.*R*tilt.y), discriminant=b*b-c;
  if(b>=0. || discriminant<=0.)discard;
  float root=sqrt(discriminant), incidence=root/R;
  if(incidence<=meshLimb)discard;
  float rayKm=c/(-b+root);
  float along=eyeAlong+rayKm*ray.y, right=rayKm*ray.x;
  vec2 en=vec2(right*compass.x+along*compass.y,along*compass.x-right*compass.y);
  float up=eyeUp+rayKm*ray.z;
  vec3 offset=vec3(en,up)-hub;
  float distanceKm=2.*R*asin(min(1.,length(offset)/(2.*R)));
  float age=clock-reached(distanceKm);
  float release=smoothstep(-.27,0.,clock);
  float finish=fadeOut()*smoothstep(meshLimb,2.*meshLimb,incidence);
  vec3 normal=vec3(hub.xy/R,1.+hub.z/R);
  vec3 east=normalize(cross(vec3(0.,eyeLat.x,eyeLat.y),normal));
  vec2 tangent=vec2(dot(offset,east),dot(offset,cross(normal,east)));
  float ignition=release*exp(-max(0.,clock)*3.2);
  vec3 light=ignition*(vec3(1.,.93,.76)*1.48*exp(-distanceKm*17.)+
    vec3(.93,.40,.14)*.69*exp(-distanceKm*3.2));
  float spark=release*band(clock-.035,.185)*exp(-distanceKm*2.);
  light+=vec3(1.,.68,.34)*spark*exp(-abs(dot(tangent,vec2(.32,.947)))*28.);
  if(age<-.17 || age>3.3){gl_FragColor=vec4(light*finish,0.);return;}
  vec2 radial=tangent/max(.001,length(tangent));
  float sector=dot(radial,aim);
  float aspect=clamp(1.+sector*.90,.48,1.85);
  float az=atan(radial.y,radial.x+.00001);
  light+=smoothstep(-.02,.09,clock)*aspect*surfaceFront(az,age,distanceKm);

  float sinLat=clamp((en.y*eyeLat.x+(R+up)*eyeLat.y)/R,-.999999,.999999);
  float lon=eyeLon+atan(en.x,(R+up)*eyeLat.x-en.y*eyeLat.y);
  vec2 coord=vec2(lon,-.5*log((1.+sinLat)/(1.-sinLat)));
  vec2 cityUV=(coord-citySheet.xy)*citySheet.z;
  vec2 districtUV=(coord-districtSheet.xy)*districtSheet.z;
  vec2 coastUV=(coord-coastSheet.xy)*coastSheet.z;
  float city=(1.-smoothstep(15.,44.,rangeKm))*coverage(cityUV);
  float district=(1.-city)*(1.-smoothstep(70.,155.,rangeKm))*coverage(districtUV);
  float coast=(1.-city-district)*smoothstep(47.,130.,rangeKm)*coverage(coastUV);
  if(city>.001)light+=city*streets(cityUV*.5,18.,distanceKm,age,aspect);
  if(district>.001)light+=district*streets((districtUV+vec2(1.,0.))*.5,80.,distanceKm,age,aspect);
  if(coast>.001)light+=coast*streets(coastUV*vec2(1.,.5)+vec2(0.,.5),560.,distanceKm,age,aspect);
  float orbital=smoothstep(72.,215.,rangeKm);
  if(orbital>0. && age>0.){
    vec3 night=texture2D(globe,vec2(fract(.5+lon/(2.*PI)),.5-asin(sinLat)/PI)).rgb;
    float towns=smoothstep(.19,.77,dot(night,vec3(.30,.52,.18)));
    light+=orbital*towns*aspect*vec3(.93,.49,.19)*smoothstep(0.,.2,age)*exp(-age*1.65);
  }
  gl_FragColor=vec4(light*finish,0.);
}`;

function sheetBounds(tile: number[]) {
  const [z, x, y, span] = tile;
  const unit = (2 * Math.PI) / 2 ** z;
  return new Float32Array([
    x * unit - Math.PI,
    y * unit - Math.PI,
    1 / (span * unit),
  ]);
}

export function createEnergyWave(
  gl: WebGLRenderingContext,
  streets: WebGLTexture,
  meshLimb: number
) {
  const program = linkProgram(gl, VERTEX, FRAGMENT);
  const vertex = gl.getAttribLocation(program, 'corner');
  const triangle = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  );
  const u = Object.fromEntries(
    [
      'circuits',
      'globe',
      'citySheet',
      'districtSheet',
      'coastSheet',
      'hub',
      'axis',
      'lens',
      'tilt',
      'compass',
      'eyeLat',
      'aim',
      'eyeLon',
      'rangeKm',
      'clock',
      'meshLimb',
    ].map(name => [name, gl.getUniformLocation(program, name)])
  );
  gl.useProgram(program);
  gl.uniform1i(u.circuits, 0);
  gl.uniform1i(u.globe, 1);
  gl.uniform1f(u.meshLimb, meshLimb);
  gl.uniform3fv(u.citySheet, sheetBounds(opening.tile));
  gl.uniform3fv(u.districtSheet, sheetBounds(opening.region.tile));
  gl.uniform3fv(u.coastSheet, sheetBounds(opening.coast.tile));
  return {
    draw(
      cam: Camera,
      w: number,
      h: number,
      time: number,
      look: Look,
      earth: WebGLTexture | null
    ) {
      const lat = cam.lat * RAD,
        deltaLat = (source.lat - cam.lat) * RAD,
        deltaLon = (source.lon - cam.lon) * RAD;
      const originCos = Math.cos(source.lat * RAD),
        halfLon = Math.sin(deltaLon / 2) ** 2;
      const north =
        Math.sin(deltaLat) + Math.sin(lat) * originCos * 2 * halfLon;
      const sag =
        Math.sin(deltaLat / 2) ** 2 + Math.cos(lat) * originCos * halfLon;
      const tilt = cam.pitch * RAD,
        bearing = cam.bearing * RAD,
        cb = Math.cos(bearing),
        sb = Math.sin(bearing);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
      gl.enableVertexAttribArray(vertex);
      gl.vertexAttribPointer(vertex, 2, gl.FLOAT, false, 0, 0);
      gl.uniform3f(
        u.hub,
        EARTH_KM * originCos * Math.sin(deltaLon),
        EARTH_KM * north,
        -2 * EARTH_KM * sag
      );
      gl.uniform2f(
        u.axis,
        (2 * axisX(w, h, cam)) / w - 1,
        1 - 2 * anchorHeight(w, h, cam)
      );
      gl.uniform2f(u.lens, w / (h * LENS), 1 / LENS);
      gl.uniform2f(u.tilt, Math.cos(tilt), Math.sin(tilt));
      gl.uniform2f(u.compass, cb, sb);
      gl.uniform2f(u.eyeLat, Math.cos(lat), Math.sin(lat));
      gl.uniform2f(
        u.aim,
        look.x * cb - look.y * sb,
        -look.x * sb - look.y * cb
      );
      gl.uniform1f(u.eyeLon, cam.lon * RAD);
      gl.uniform1f(u.rangeKm, cam.range);
      gl.uniform1f(u.clock, time - RELEASE);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, streets);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, earth);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disableVertexAttribArray(vertex);
    },
    destroy() {
      gl.deleteTexture(streets);
      gl.deleteBuffer(triangle);
      gl.deleteProgram(program);
    },
  };
}

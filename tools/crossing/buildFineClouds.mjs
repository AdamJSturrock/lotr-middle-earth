#!/usr/bin/env node
/**
 * Write the shaders of public/crossing/fineClouds.mjs ahead of time.
 *
 *   node tools/crossing/buildFineClouds.mjs
 *
 * The cloud shapes (cloudDensity) and the light taps towards the sun are AllWeatherJS's own GLSL, read from the reviewed
 * checkout and left as they are. The marching loop, the colours and the history step below are this world's. The library's
 * assembler turns both into WGSL here, so no transpiler reaches the browser.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { COMMIT, DEFAULT_REF, hasReference } from './buildAllWeatherSky.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
export const OUTPUT = join(ROOT, 'public/crossing/fineCloudsWgsl.mjs');

/** Inputs of the library's volume that its density never reads. */
const UNUSED = ['groundWind', 'charge', 'flashPoint', 'solarDir', 'moonDir', 'lightMix', 'horizonColor', 'night', 'haze', 'clearDay',
  'rainfall', 'clock', 'rainFront', 'airSpeed'];

function trim(glsl) {
  return glsl.replace(/uniform\s+((?:highp\s+)?\w+)\s+([^;]+);/g, (line, type, names) => {
    const kept = names.split(',').map((n) => n.trim()).filter((n) => !UNUSED.includes(n));
    return kept.length ? `uniform ${type} ${kept.join(',')};` : '';
  });
}

/** The deck as seen from below: premultiplied light in rgb, what is left of the sky behind it in alpha. */
const trace = (volume, shape) => /* glsl */`
precision highp float;
varying vec2 uvSky;
uniform mat4 cameraBasis;
uniform float aspect,tanFov,jitter,sampleBudget;
uniform vec2 pixelSize,offset;
uniform int steps,lightSteps;
uniform vec3 litColour,lowColour,highColour,farColour;
${trim(volume)}
${shape}
float sunlight(vec3 p,float h,float solarRise,float density,int taps){
  float tau=1.27*density;
  float d=6.4;
  for(int i=0;i<6;i++){
    if(i>=taps)break;
    float y=h+d*solarRise/layerDepth;
    if(y>=1.||y<0.)break;
    float mass=cloudDensity(p+sunDir*d,y,float(i)*.445,i<2&&taps>3);
    tau+=mass*(d*.835+6.);
    if(tau>126.)break;
    d=1.81*d+6.;
  }
  return .060*tau;
}
// Three orders of scattering, as in the library, with this world's sunlit and shaded cloud colours in place of its beam and
// blue fill. The narrow forward lobe is what lights the edges around a dark belly when the sun is low.
vec3 lightCloud(float depth,float localDensity,float h,float mu,float front,float ceiling){
  float facing=max(mu,0.);
  vec3 penetration=exp(-depth*vec3(1.06,.376,.098));
  float rim=pow(facing,11.)*.22+pow(facing,132.)*.8+pow(facing,690.)*.8;
  float lobe=.74+.135*mu*mu+rim;
  float scatter=dot(penetration,vec3(2.1*lobe,.59+.224*rim,.095));
  float softened=.78+.22*smoothstep(.0,.48,localDensity);
  float shadow=1.-.392*smoothstep(.15,.83,ceiling);
  vec3 ambient=mix(lowColour*.46,highColour*.46,smoothstep(.026,.68,h));
  ambient+=litColour*.17*exp(-.302*depth)*localDensity;
  return ambient*shadow*(1.-front*.1)+litColour*scatter*softened*(.64-.17*front);
}
void main(){
  vec2 screen=(uvSky+pixelSize*offset)*2.-1.;
  vec3 ray=normalize(mat3(cameraBasis)*vec3(screen*vec2(aspect,1.)*tanFov,-1.));
  float h=dot(skyAxis,ray),mu=dot(sunDir,ray);
  // Below this the deck is faded out anyway, and grazing rays cost the most: they meet cloud at nearly every step.
  if(h<.004){gl_FragColor=vec4(0.,0.,0.,1.);return;}
  vec2 bounds=cloudRange(heightASL,h,1.e7);
  float halfPixel=pixelSize.y*tanFov*1.4;
  float trans=1.;
  vec3 colour=vec3(0.);
  float span=bounds.y-bounds.x;
  float n=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+jitter);
  if(span>0.){
    float slope=dot(skyAxis,sunDir);
    float front=smoothstep(.43,.93,cloud);
    float stepSize=span/float(steps);
    float distance=bounds.x+stepSize*(.054+.892*n);
    float lateral=halfPixel*(bounds.x+span*.245);
    float spacing=span/sampleBudget;
    float filterLevel=clamp(log2(max(spacing/14.,lateral*.57))*.55,0.,2.77);
    float absorb=cloudExtinction();
    for(int i=0;i<96;i++){
      if(i>=steps||trans<.01)break;
      float y=cloudLevel(distance,h,heightASL);
      vec3 p=origin+ray*distance;
      float density=cloudDensity(p,y,filterLevel,true);
      if(density>.002){
        float mass=1.-exp(-density*stepSize*absorb);
        float solarRise=slope+distance*(mu-h*slope)/airRadius;
        // Beyond a few kilometres a cloud is a pixel or two across. Two taps towards the sun light it as well as four.
        bool far=distance>4200.;
        float lightDepth=sunlight(p,y,solarRise,density,far?2:lightSteps);
        float ceiling=far?density:cloudDensity(p+skyAxis*33.,y+33./layerDepth,.83,false);
        vec3 radiance=lightCloud(lightDepth,density,y,mu,front,ceiling);
        // Distance takes a cloud towards the haze it stands in.
        float air=exp(-distance*(.000075+.00008*front+.00006*(1.-smoothstep(.02,.16,h))));
        radiance=mix(farColour,radiance,air);
        colour+=trans*mass*radiance;
        trans*=1.-mass;
      }
      distance+=stepSize;
    }
  }
  // Let the lowest clouds sink into the haze instead of ending at a line.
  float low=smoothstep(.004,.06,h);
  gl_FragColor=vec4(colour*low,1.-(1.-trans)*low);
}`;

/** Put the half-resolution frame over earlier ones, moved to where the deck stood then. */
const blend = /* glsl */`
precision highp float;
varying vec2 uvSky;
uniform sampler2D presentFrame,previousFrame;
uniform mat4 cameraBasis;
uniform mat3 worldToPrevious;
uniform vec3 moved;
uniform vec2 oldLens,pixelSize,offset,scale;
uniform float aspect,tanFov,retention,deck;
vec4 tap(vec2 p){
  return texture2D(presentFrame,scale*clamp(p,pixelSize*.5,1.-pixelSize*.5));
}
void main(){
  vec2 p=uvSky-offset*pixelSize;
  vec4 now=tap(p);
  vec2 ds=pixelSize*.5;
  vec4 a=tap(p+vec2(ds.x,ds.y));
  vec4 b=tap(p+vec2(-ds.x,ds.y));
  vec4 c=tap(p-vec2(ds.x,ds.y));
  vec4 d=tap(p-vec2(-ds.x,ds.y));
  vec4 mean=(a+b+c+d)*.25;
  if(retention<=0.){gl_FragColor=mix(now,mean,.38);return;}
  // The march is dithered so that any small neighbourhood holds an even spread of depths. Average over one.
  now=mix(now,mean,.62);
  vec4 low=min(min(a,b),min(c,d));
  vec4 high=max(max(a,b),max(c,d));
  vec3 ray=normalize(mat3(cameraBasis)*vec3((uvSky*2.-1.)*vec2(aspect,1.)*tanFov,-1.));
  // All clouds here stand in one deck, so its height over a curved ground gives their distance.
  float rise=max(ray.y,0.);
  float reach=(sqrt(rise*rise*1.764e9+84000.*deck)-rise*42000.);
  vec3 prev=worldToPrevious*(ray*reach+moved);
  vec2 q=.5+oldLens*prev.xy/max(.01,-prev.z);
  vec2 margin=min(q,1.-q);
  if(prev.z>=0.||min(margin.x,margin.y)<=0.){gl_FragColor=now;return;}
  vec4 history=texture2D(previousFrame,q);
  // Low sun makes neighbouring samples differ a lot. Give the average room, or that noise stays as a weave.
  vec4 guard=(high-low)*.85+.1*mean+.012;
  vec4 limited=clamp(history,low-guard,high+guard);
  vec2 local=fract(p/pixelSize)-.5;
  float contribution=1.-smoothstep(.0,.62,dot(local,local));
  float miss=length(limited-history)/(length(mean.rgb)+.14);
  float reuse=retention-.167*contribution;
  reuse*=1.-.6*smoothstep(.06,.42,miss);
  gl_FragColor=mix(now,limited,reuse);
}`;

export async function buildFineClouds(ref = DEFAULT_REF) {
  const here = pathToFileURL(join(ROOT, 'package.json')).href, inside = pathToFileURL(ref).href + '/';
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const outside = context.parentURL?.startsWith(inside) && /^three(\/|$)/.test(specifier);
      return next(specifier, outside ? { ...context, parentURL: here } : context);
    },
  });
  try {
    const from = (file) => import(pathToFileURL(join(ref, 'src', file)).href);
    const [{ volumeUniforms, cloudShape }, { assembleSkyShader }, T] = await Promise.all([
      from('clouds/density.js'), from('gpu/assemble.js'), import('three'),
    ]);
    const list = (bindings) => '[\n' + bindings.map((b) => `      { name: '${b.name}', type: '${b.type}' },`).join('\n') + '\n    ]';
    const passes = Object.entries({ fineClouds: trace(volumeUniforms, cloudShape), fineBlend: blend }).map(([name, source]) => {
      const { wgsl, controls, images } = assembleSkyShader(source, name);
      if (/`|\$\{/.test(wgsl)) throw new Error('WGSL would need escaping');
      const text = wgsl.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
      return `  ${name}: {\n    controls: ${list(controls)},\n    images: ${list(images)},\n    wgsl: /* wgsl */\`\n${text}\n\`,\n  },`;
    });
    return [
      '// Generated by tools/crossing/buildFineClouds.mjs. Do not edit by hand.',
      `// Cloud density and light taps from AllWeatherJS (https://github.com/maxliebscher/AllWeatherJS) at commit ${COMMIT}:`,
      '// MIT License, Copyright (c) 2026 Max Liebscher and AllWeatherJS contributors. See allweather-LICENSE.txt.',
      `// Translated with the GLSL to WGSL transpiler of Three.js r${T.REVISION}.`,
      'export const finePasses = {', ...passes, '};', '',
    ].join('\n');
  } finally {
    hooks.deregister();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!hasReference()) throw new Error(`Check out AllWeatherJS at ${COMMIT} in ${DEFAULT_REF} first`);
  const text = await buildFineClouds(), same = existsSync(OUTPUT) && readFileSync(OUTPUT, 'utf8') === text;
  if (!same) writeFileSync(OUTPUT, text);
  console.log(`${OUTPUT} ${same ? 'is up to date' : 'written'} (${Math.round(text.length / 1024)} KB)`);
}

// Copied verbatim from AllWeatherJS (https://github.com/maxliebscher/AllWeatherJS), src/prepare.js at commit 4876307.
// MIT License, Copyright (c) 2026 Max Liebscher and AllWeatherJS contributors. See ../allweather-LICENSE.txt.
import {bakeSky} from './clouds/bake.js';
import {airSize} from './weather/solar-air.js';
import {volumeWidth} from './clouds/noise.js';

// The arrays can be cached or distributed by the host. Textures, in
// contrast, belong to a renderer and are never shared across contexts.
export function checkFields({daylight,noise}){
  if(!(daylight instanceof Uint8Array)||daylight.length!==4*airSize.view*airSize.sun*airSize.back||
    !(noise instanceof Uint8Array)||noise.length!==2*volumeWidth**3){
    throw new TypeError('Expected RGBA8 daylight and RG8 volume data from prepareSky()');
  }
}
let task;
export function prepareSky({worker=true}={}){
  if(!worker||typeof Worker==='undefined')return Promise.resolve().then(bakeSky);
  if(!task){
    task=new Promise((resolve,reject)=>{
      const job=new Worker(new URL('./clouds/bake-worker.js',import.meta.url),{type:'module'});
      job.onmessage=e=>{job.terminate();resolve(e.data)};
      job.onerror=e=>{job.terminate();reject(new Error(e.message||'Sky worker unavailable'))};
    }).catch(()=>bakeSky());
  }
  return task;
}

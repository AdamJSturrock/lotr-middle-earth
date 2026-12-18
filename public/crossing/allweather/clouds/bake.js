// Copied verbatim from AllWeatherJS (https://github.com/maxliebscher/AllWeatherJS), src/clouds/bake.js at commit 4876307.
// MIT License, Copyright (c) 2026 Max Liebscher and AllWeatherJS contributors. See ../../allweather-LICENSE.txt.
import {makeCloudNoise} from './noise.js';
import {bakeDaylight} from '../weather/solar-air.js';

export function bakeSky(){
  return {daylight:bakeDaylight(),noise:makeCloudNoise()};
}

// Copied verbatim from AllWeatherJS (https://github.com/maxliebscher/AllWeatherJS), src/clouds/bake-worker.js at commit 4876307.
// MIT License, Copyright (c) 2026 Max Liebscher and AllWeatherJS contributors. See ../../allweather-LICENSE.txt.
import {bakeSky} from './bake.js';

const fields=bakeSky();
self.postMessage(fields,[fields.daylight.buffer,fields.noise.buffer]);

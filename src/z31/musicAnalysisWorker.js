import {analyzeMusic} from './musicAnalysis.js';

self.onmessage = event => {
  try {
    const {samples, sampleRate} = event.data;
    const result = analyzeMusic(samples, sampleRate);
    self.postMessage(result, [result.beatTimes.buffer, result.energy.buffer]);
  } catch (error) {
    self.postMessage({status: 'error', message: error.message || 'Music analysis failed'});
  }
};

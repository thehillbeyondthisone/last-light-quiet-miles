import {renderFerryTracks} from './ferryRadio.js';

const tracks=renderFerryTracks();
self.postMessage(tracks,tracks.flat().map(channel=>channel.buffer));

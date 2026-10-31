import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createJourneyLayout} from '../src/z31/journeyLayout.js';

const destination=new URL('./journey/route-layout.json',import.meta.url);
await mkdir(new URL('./journey/',import.meta.url),{recursive:true});
const layout=createJourneyLayout();
await writeFile(destination,JSON.stringify(layout));
console.log(`Journey layout: ${fileURLToPath(destination)} (${layout.segments.length} road segments)`);

import fs from 'node:fs/promises';import assert from 'node:assert/strict';import path from 'node:path';
const records=process.argv[2],before=JSON.parse(await fs.readFile(path.join(records,'before.json'))),after=JSON.parse(await fs.readFile(path.join(records,'after-move.json')));
assert.equal(after.fileCount,before.fileCount);assert.equal(after.byteCount,before.byteCount);assert.deepEqual(after.entries,before.entries);
const summary={verifiedAt:new Date().toISOString(),oldPath:before.root,newPath:after.root,fileCount:after.fileCount,byteCount:after.byteCount,entryCount:after.entryCount,allContentsAndFileTimestampsMatch:true};await fs.writeFile(path.join(records,'hash-verification.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));

import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = process.argv[2];
if (!output) throw Error('Specify a new output directory');
const dest = resolve(output);
await mkdir(dest); // Never overlay a previous build or another application's routes.
const copy = async (source, target=source) => {
  const path = resolve(dest, target);
  await mkdir(dirname(path), {recursive:true});
  await copyFile(resolve(root, source), path);
};
for (const path of [
  'package.json','package-lock.json','tsconfig.json',
  'src/core/http.ts','src/core/index.ts','src/core/oauth.ts','src/core/serialize.ts','src/core/server.ts',
  'src/alltracks/http.ts','src/alltracks/server.ts','adapters/alltracks/entry.ts',
]) await copy(path);
await mkdir(resolve(dest,'api'));
await writeFile(resolve(dest,'api/alltracks.ts'), 'export { default } from "../adapters/alltracks/entry.js";\n');
await mkdir(resolve(dest,'public'));
await writeFile(resolve(dest,'public/index.html'), '<!doctype html><title>AllTracks MCP</title>AllTracks public trails\n');
await writeFile(resolve(dest,'vercel.json'), JSON.stringify({
  framework:null, buildCommand:'npm run build', outputDirectory:'public',
  rewrites:[{source:'/mcp/public',destination:'/api/alltracks'}],
},null,2)+'\n');

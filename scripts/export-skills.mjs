import {mkdir,copyFile,lstat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../skills/',import.meta.url));
if(process.argv.length!==3)throw Error('Usage: node scripts/export-skills.mjs NEW_OUTPUT_DIRECTORY');
const dest=resolve(process.argv[2]);
await mkdir(dest);
for(const name of ['icevent','cantop-tour','icevent-audit','icevent-events','icevent-components','icevent-finance']){
 const source=join(root,name,'SKILL.md');
 if(!(await lstat(source)).isFile())throw Error('Invalid skill source');
 await mkdir(join(dest,name));
 await copyFile(source,join(dest,name,'SKILL.md'));
}
await mkdir(join(dest,'cantop-tour','references'));
const schema=join(root,'cantop-tour','references','tour-draft.schema.json');
if(!(await lstat(schema)).isFile())throw Error('Invalid schema source');
await copyFile(schema,join(dest,'cantop-tour','references','tour-draft.schema.json'));
console.log('Exported icevent, cantop-tour, icevent-audit, icevent-events, icevent-components and icevent-finance to '+dest);

// Demo records are seeded in-memory by src/index.js so the hackathon workflow
// can start without MongoDB. This script documents and validates the sample set.
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../index.js',import.meta.url),'utf8');
const checks=[['30 demo donors',/for\(let i=0;i<30;i\+\+\)/],['5 demo hospitals',/hospital\$\{i\+1\}@lifelink\.demo/],['5 demo blood banks',/bank\$\{i\+1\}@lifelink\.demo/],['all blood groups',/const groups=\['O\+','O-','A\+','A-','B\+','B-','AB\+','AB-'\]/]];
for(const [label,re] of checks){if(!re.test(source))throw new Error(`Missing seed requirement: ${label}`);console.log(`✓ ${label}`)}
console.log('Demo data is seeded automatically at API startup.');

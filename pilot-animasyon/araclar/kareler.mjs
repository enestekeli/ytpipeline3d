// Tek paketlemeyle birden çok kontrol karesi alır: node araclar/kareler.mjs BinaKatalog cikti/kareler 150 600 ...
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';
import path from 'node:path';
import fs from 'node:fs';

const [kimlik, klasor, ...kareler] = process.argv.slice(2);
fs.mkdirSync(klasor, {recursive: true});
const paket = await bundle({entryPoint: path.resolve('src/index.tsx')});
const kompozisyon = await selectComposition({serveUrl: paket, id: kimlik});
for (const kare of kareler.map(Number)) {
	const cikti = path.join(klasor, `kare-${String(kare).padStart(5, '0')}.png`);
	await renderStill({composition: kompozisyon, serveUrl: paket, output: cikti, frame: kare, scale: 0.5});
	console.log(cikti);
}

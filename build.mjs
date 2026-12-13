// Builds index.html for GitHub Pages: src/app.html + compiled Tailwind CSS + embedded fonts.
//   npm install && npm run build
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

execSync('npx tailwindcss -i src/tailwind.css -o .build.css --minify', { stdio: 'inherit' });
const css = readFileSync('src/fonts.css', 'utf8') + readFileSync('.build.css', 'utf8');
const html = readFileSync('src/app.html', 'utf8');
if (!html.includes('/*TAILWIND*/')) throw new Error('marker /*TAILWIND*/ missing in src/app.html');
writeFileSync('index.html', html.replace('/*TAILWIND*/', () => css));
console.log('index.html written', Math.round(html.length / 1024), 'KB source');

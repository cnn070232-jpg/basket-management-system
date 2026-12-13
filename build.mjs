// Builds the site into dist/: index.html (src/app.html + Tailwind CSS + embedded fonts),
// config.js, the pinned supabase-js and fflate, and the Excel writer (src/xlsx.js). Vercel runs this on every push (see vercel.json).
//   npm install && npm run build
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';

execSync('npx tailwindcss -i src/tailwind.css -o .build.css --minify', { stdio: 'inherit' });
const css = readFileSync('src/fonts.css', 'utf8') + readFileSync('.build.css', 'utf8');
const html = readFileSync('src/app.html', 'utf8');
if (!html.includes('/*TAILWIND*/')) throw new Error('marker /*TAILWIND*/ missing in src/app.html');
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/vendor', { recursive: true });
writeFileSync('dist/index.html', html.replace('/*TAILWIND*/', () => css));
copyFileSync('config.js', 'dist/config.js');
copyFileSync('vendor/supabase-js-2.120.0.js', 'dist/vendor/supabase-js-2.120.0.js');
copyFileSync('vendor/fflate-0.8.4.js', 'dist/vendor/fflate-0.8.4.js');
copyFileSync('src/xlsx.js', 'dist/xlsx.js');
rmSync('.build.css', { force: true });
console.log('dist/ ready');

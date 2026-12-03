// Makes the QR code the website shows on desktop (site/img/get-qr.svg): it opens /get.html, which sends a phone to the right
// store. The result is committed, like the other site images; run it again only if the site address changes:
//   node scripts/make-qr.mjs [https://example.org/Discores/]      (from the app folder; uses the qrcode package that
//   react-native-qrcode-svg already brings in)
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

const site = (process.argv[2] || 'https://bsav0016.github.io/Discores/').replace(/\/?$/, '/');
const svg = await QRCode.toString(`${site}get.html`, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#14201a', light: '#ffffff' } });
const out = fileURLToPath(new URL('../../site/img/get-qr.svg', import.meta.url));
mkdirSync(fileURLToPath(new URL('../../site/img', import.meta.url)), { recursive: true });
writeFileSync(out, svg);
console.log(`site/img/get-qr.svg written for ${site}get.html (${svg.length} bytes)`);

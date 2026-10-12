// Copies the barcode reader's WebAssembly file into public/ so the web app serves it itself.
// Browsers without a built-in barcode detector (Safari on iPhone) need it to scan;
// by default it would be downloaded from a third-party CDN instead.
const fs = require('fs');
const path = require('path');

const source = require.resolve('zxing-wasm/reader/zxing_reader.wasm', {
  paths: [path.dirname(require.resolve('barcode-detector'))],
});
fs.copyFileSync(source, path.join(__dirname, '..', 'public', 'zxing_reader.wasm'));

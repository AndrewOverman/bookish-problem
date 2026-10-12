import { setZXingModuleOverrides } from 'barcode-detector/ponyfill';

// Browsers without a built-in barcode detector (Safari on iPhone) scan with a WebAssembly
// reader. Serve it from our own site (copied by scripts/copy-zxing-wasm.js) instead of a CDN,
// so scanning doesn't depend on a third party and the service worker can cache it.
setZXingModuleOverrides({
  locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? '/zxing_reader.wasm' : prefix + path),
});

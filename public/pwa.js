// Install prompt and service worker, loaded by index.html before the app.
// Android fires this before the app has mounted; keep it so the install hint can use it.
window.addEventListener('beforeinstallprompt', function (event) {
  event.preventDefault();
  window.__installPrompt = event;
});
// Skip the service worker on localhost so it never caches the dev server.
if ('serviceWorker' in navigator && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js');
  });
}

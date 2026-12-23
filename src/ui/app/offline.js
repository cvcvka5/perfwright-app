// The hosted copy stays in the browser, so it opens without a network and can be installed.

// only the hosted build links a manifest; the single file and the desktop app have nothing to register
if (document.querySelector('link[rel="manifest"]') && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('sw.js').catch(() => {});

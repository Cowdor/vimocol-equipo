/* Vimocol · corre el optimizador fuera de la pantalla para que no se congele */
importScripts('cortes-motor.js');
self.onmessage = function (e) {
  const { id, entrada, opciones } = e.data;
  try {
    const r = self.VimocolCortes.resolver(entrada, opciones);
    self.postMessage({ id, ok: true, r });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};

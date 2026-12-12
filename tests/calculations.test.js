const test = require('node:test');
const assert = require('node:assert/strict');
const Calculations = require('../js/calculations.js');

test('totals keep USD and CUP separate and calculate cost and profit', () => {
  const items = [
    { moneda: 'USD', cant: 2, precioTia: 5.25, costo: 3 },
    { moneda: 'CUP', cant: 3, precioTia: 800, costo: 500 }
  ];

  assert.deepEqual(Calculations.totVisita(items, 'USD'), {
    uds: 2, cobrado: 10.5, costo: 6, ganancia: 4.5
  });
  assert.deepEqual(Calculations.totVisita(items, 'CUP'), {
    uds: 3, cobrado: 2400, costo: 1500, ganancia: 900
  });
  assert.deepEqual(Calculations.totVisita(items), {
    uds: 5, cobrado: 2410.5, costo: 1506, ganancia: 904.5
  });
});

test('product stats report recovered investment and remaining margin', () => {
  const producto = { cantidad: 5, costo: 2.5, precioTia: 4 };
  const vendido = { uds: 2, cobrado: 8, costo: 5 };

  assert.deepEqual(Calculations.stats(producto, vendido), {
    vendido: 2,
    quedan: 3,
    cobrado: 8,
    recuperado: 5,
    ganancia: 3,
    inversion: 12.5,
    pendienteTia: 12,
    pendienteCosto: 7.5,
    gananciaPendiente: 4.5,
    margenU: 1.5,
    margenPct: 60,
    progreso: 0.4
  });
});

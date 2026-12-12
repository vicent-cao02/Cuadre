const test = require('node:test');
const assert = require('node:assert/strict');
global.Calculations = require('../js/calculations.js');
const Store = require('../js/store.js');

let storageKeys;
function loadFixture(data) {
  global.localStorage = {
    getItem: key => {
      storageKeys.push(key);
      return key === 'dayibazar:data:v1' ? JSON.stringify(data) : null;
    },
    setItem: key => storageKeys.push(key)
  };
  storageKeys = [];
  return Store.load();
}

test('loading v1 data preserves records and normalizes legacy currencies/settings', () => {
  const state = loadFixture({
    version: 1,
    settings: { moneda: 'CUP', reparto: 50, ultimaCopia: '2025-01-01' },
    productos: [
      { id: 'usd-product', moneda: 'USD', cantidad: 4 },
      { id: 'cup-product', moneda: 'unknown', cantidad: 3 }
    ],
    visitas: [{
      id: 'visit',
      fecha: '2025-01-02',
      items: [
        { pid: 'usd-product', moneda: 'USD', cant: 1 },
        { pid: 'cup-product', cant: 2 }
      ]
    }],
    borrador: { fecha: '2025-01-03' }
  });

  assert.equal(state.productos.length, 2);
  assert.equal(state.productos[1].moneda, 'USD');
  assert.deepEqual(state.visitas[0].items.map(item => item.moneda), ['USD', 'USD']);
  assert.deepEqual(state.settings, { ultimaCopia: '2025-01-01' });
  assert.deepEqual(state.borrador, { fecha: '2025-01-03' });
});

test('v1 storage key and export compatibility remain unchanged', () => {
  const state = loadFixture({ productos: [], visitas: [] });
  assert.equal(Store.save(), true);
  assert.equal(Store.state, state);
  assert.deepEqual(storageKeys, ['dayibazar:data:v1', 'dayibazar:data:v1']);
  assert.equal(JSON.parse(Store.exportar()).app, 'dayibazar');
});

test('store delegates visit totals without combining currencies', () => {
  const total = Store.totVisita({
    items: [
      { moneda: 'USD', cant: 1, precioTia: 5, costo: 3 },
      { moneda: 'CUP', cant: 2, precioTia: 700, costo: 400 }
    ]
  }, 'USD');

  assert.deepEqual(total, { uds: 1, cobrado: 5, costo: 3, ganancia: 2 });
});

test('adding stock keeps the product id, averages remaining cost, and preserves past sale costs', () => {
  loadFixture({
    productos: [{
      id: 'perfume',
      nombre: 'Perfume Azul',
      moneda: 'USD',
      cantidad: 5,
      costo: 10,
      precioTia: 20
    }],
    visitas: [{
      id: 'visit',
      fecha: '2025-02-01',
      creado: 1,
      items: [{ pid: 'perfume', nombre: 'Perfume Azul', moneda: 'USD', cant: 2, precioTia: 20, costo: 10 }]
    }]
  });

  assert.equal(Store.buscarProducto(' perfume   azul ', 'USD').id, 'perfume');
  assert.equal(Store.buscarProducto('Perfume Azul', 'CUP'), undefined);
  assert.equal(Store.guardarProducto({
    nombre: 'PERFUME azul',
    moneda: 'USD',
    cantidad: 1,
    costo: 12,
    precioTia: 20
  }), false);

  assert.equal(Store.agregarStock('perfume', {
    cantidad: 3,
    costo: 16,
    precioTia: 25,
    fecha: '2025-02-02',
    nota: 'Reposición'
  }), true);

  const producto = Store.producto('perfume');
  assert.equal(Store.state.productos.length, 1);
  assert.equal(producto.cantidad, 8);
  assert.equal(producto.costo, 13);
  assert.equal(producto.ultimoCosto, 16);
  assert.equal(producto.precioTia, 25);
  assert.deepEqual(producto.entradas, [{
    fecha: '2025-02-02',
    cantidad: 3,
    costo: 16,
    precioTia: 25,
    nota: 'Reposición'
  }]);
  assert.equal(Store.state.visitas[0].items[0].costo, 10);
  assert.equal(Store.stats(producto).quedan, 6);
  assert.equal(Store.stats(producto).inversion, 98);
  assert.equal(Store.stats(producto).ganancia, 20);
});

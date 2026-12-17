const test = require('node:test');
const assert = require('node:assert/strict');
const Calculations = require('../js/calculations.js');

test('parseImporte entiende separadores de miles y decimales escritos a mano', () => {
  const casos = [
    ['1500', 1500], ['1,500', 1500], ['1.500', 1500],
    ['1.500,50', 1500.5], ['1,500.50', 1500.5],
    ['12,5', 12.5], ['0,05', 0.05], ['1.234.567,89', 1234567.89],
    ['$25.00', 25], ['  30 CUP ', 30], ['.50', 0.5], ['-12,50', -12.5]
  ];
  for (const [texto, esperado] of casos) {
    assert.equal(Calculations.parseImporte(texto), esperado, `texto: ${texto}`);
  }
  for (const malo of ['', 'abc', '1,2,3', '12..3', '$', '1.2.3']) {
    assert.ok(Number.isNaN(Calculations.parseImporte(malo)), `debe ser NaN: ${malo}`);
  }
});

test('el bug del 1,500 queda cerrado: 1500 CUP al 20 % da 1800 CUP y no 1.80', () => {
  const costo = Calculations.parseImporte('1,500');
  const precio = costo * 1.2;
  assert.equal(precio, 1800);
  assert.equal(Calculations.aCentavos('1,500'), 150000);
  assert.equal(Calculations.aCentavos('1.500,50'), 150050);
});

test('los importes se guardan en céntimos enteros y aguantan miles de unidades', () => {
  assert.equal(Calculations.aCentavos(0.1 + 0.2), 30);
  assert.equal(Calculations.aCentavos('0.29'), 29);
  const total = Calculations.importePorCantidad(33, 100000); // 33 céntimos × 100.000 uds
  assert.equal(total, 3300000);
  assert.ok(Number.isSafeInteger(total));
  assert.equal(Calculations.importePorCantidad(1299, 12345), 16036155);
  assert.ok(Number.isNaN(Calculations.aCentavos('no-numero')));
});

test('totalesVentas separa USD y CUP sin convertir y calcula la ganancia bruta', () => {
  const lineas = [
    { moneda: 'USD', cantidad: 2, precioDuenoC: 525, costoUnitC: 300 },
    { moneda: 'CUP', cantidad: 3, precioDuenoC: 80000, costoUnitC: 50000 },
    { moneda: 'USD', cantidad: 1, precioDuenoC: 525, costoUnitC: 300 }
  ];
  assert.deepEqual(Calculations.totalesVentas(lineas, 'USD'), {
    uds: 3, ventasC: 1575, costoVentasC: 900, gananciaBrutaC: 675
  });
  assert.deepEqual(Calculations.totalesVentas(lineas, 'CUP'), {
    uds: 3, ventasC: 240000, costoVentasC: 150000, gananciaBrutaC: 90000
  });
  const todo = Calculations.totalesVentas(lineas);
  assert.equal(todo.ventasC, 241575);
  assert.equal(todo.gananciaBrutaC, 90675);
});

test('porcentaje y totales de pagos', () => {
  assert.equal(Calculations.porcentaje(50, 200), 25);
  assert.ok(Number.isNaN(Calculations.porcentaje(1, 0)));
  const pagos = [
    { moneda: 'USD', montoC: 1200 }, { moneda: 'CUP', montoC: 50000 }, { moneda: 'USD', montoC: 300 }
  ];
  assert.equal(Calculations.totalesPagos(pagos, 'USD'), 1500);
  assert.equal(Calculations.totalesPagos(pagos), 51500);
});

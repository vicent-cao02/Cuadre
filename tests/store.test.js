const test = require('node:test');
const assert = require('node:assert/strict');
global.Calculations = require('../js/calculations.js');

function crearLocalStorage(inicial = {}) {
  const datos = new Map(Object.entries(inicial));
  return {
    getItem: k => (datos.has(k) ? datos.get(k) : null),
    setItem: (k, v) => { datos.set(k, String(v)); },
    removeItem: k => { datos.delete(k); },
    clear: () => datos.clear(),
    _datos: datos
  };
}

function nuevoStore(inicial) {
  global.localStorage = crearLocalStorage(inicial);
  delete require.cache[require.resolve('../js/store.js')];
  const S = require('../js/store.js');
  S.load();
  return S;
}

const USD = 'USD';
const PUNTO = 'punto-principal';

function productoBase(S, extra = {}) {
  return S.guardarProducto({ nombre: 'Perfume', moneda: USD, costoPromC: 1000, precioDuenoC: 1500, precioPuntoC: 2500, ...extra });
}

test('migración v1: conserva productos, visitas, cobros, stock y totales en las dos monedas', () => {
  const v1 = {
    version: 1,
    settings: { ultimaCopia: '2025-01-01' },
    productos: [
      { id: 'a', nombre: 'Perfume Azul', moneda: 'USD', cantidad: 5, costo: 10, precioTia: 15, fecha: '2026-12-01', nota: '', creado: 1 },
      { id: 'b', nombre: 'Jabón', moneda: 'CUP', cantidad: 10, costo: 300, precioTia: 500, fecha: '2026-12-01', nota: '', creado: 2 }
    ],
    visitas: [{
      id: 'v1', fecha: '2026-12-16', creado: 3, nota: '', items: [
        { pid: 'a', nombre: 'Perfume Azul', moneda: 'USD', cant: 1, precioTia: 15, costo: 10 },
        { pid: 'b', nombre: 'Jabón', moneda: 'CUP', cant: 10, precioTia: 500, costo: 300 }
      ]
    }],
    borrador: { fecha: '2026-12-17', cant: { a: 1 } }
  };
  const S = nuevoStore({ 'dayibazar:data:v1': JSON.stringify(v1) });

  assert.equal(S.state.version, 2);
  assert.equal(S.state.puntos.length, 1);
  assert.equal(S.state.ventas.length, 2);
  assert.equal(S.state.pagos.length, 2);
  assert.equal(S.state.settings.ultimaCopia, '2025-01-01');
  const usd = S.resumenGlobal().porMoneda.USD;
  const cup = S.resumenGlobal().porMoneda.CUP;
  assert.equal(usd.ventasC, 1500);
  assert.equal(usd.gananciaBrutaC, 500);
  assert.equal(usd.deudaC, 0); // la v1 daba las visitas por cobradas
  assert.equal(cup.ventasC, 500000);
  assert.equal(cup.gananciaBrutaC, 200000);
  assert.equal(S.stockProducto('a').enPunto, 4);
  assert.equal(S.stockProducto('b').enPunto, 0);
  assert.deepEqual(S.invariantes(), []);
  const guardado = JSON.parse(global.localStorage.getItem('cuadre:data:v2'));
  assert.equal(guardado.version, 2);
});

test('compra → entrega → visita: stock, costo, ganancia, cobro y deuda por separado', () => {
  const S = nuevoStore();
  const p = productoBase(S);
  S.registrarCompra({ productoId: p.id, cantidad: 10, costoUnitC: 1000, fecha: '2026-12-01' });
  S.registrarEntrega({ puntoId: PUNTO, fecha: '2026-12-02', items: [{ productoId: p.id, cantidad: 8 }] });
  let st = S.stockProducto(p.id);
  assert.equal(st.almacen, 2);
  assert.equal(st.enPunto, 8);

  const vis = S.registrarVisita({
    puntoId: PUNTO, fecha: '2026-12-03',
    lineas: [{ productoId: p.id, vendidas: 3, devueltas: 1 }],
    pagos: { USD: 3000 }
  });
  st = S.stockProducto(p.id);
  assert.equal(st.almacen, 3);
  assert.equal(st.enPunto, 4);
  const r = S.resumenPunto(PUNTO).porMoneda.USD;
  assert.equal(r.ventasC, 4500);
  assert.equal(r.costoVentasC, 3000);
  assert.equal(r.gananciaBrutaC, 1500);
  assert.equal(r.pagosC, 3000);
  assert.equal(r.deudaC, 1500);
  assert.equal(r.mercanciaPuntoC, 6000); // 4 uds × tu precio 1500
  assert.equal(r.mercanciaPuntoCostoC, 4000);
  assert.equal(S.state.visitas.length, 1);
  assert.equal(S.state.ventas[0].visitaId, vis.id);
  assert.deepEqual(S.invariantes(), []);
});

test('el costo promedio pondera lo que queda y la nueva entrada', () => {
  const S = nuevoStore();
  const p = productoBase(S);
  S.registrarCompra({ productoId: p.id, cantidad: 10, costoUnitC: 1000 });
  S.registrarCompra({ productoId: p.id, cantidad: 5, costoUnitC: 1600 });
  assert.equal(S.producto(p.id).costoPromC, 1200);
  assert.equal(S.stockProducto(p.id).total, 15);
  assert.equal(S.invariantes().length, 0);
});

test('no se puede vender más de lo que hay en el punto y la visita fallida no deja restos', () => {
  const S = nuevoStore();
  const p = productoBase(S);
  S.registrarCompra({ productoId: p.id, cantidad: 10, costoUnitC: 1000 });
  S.registrarEntrega({ puntoId: PUNTO, items: [{ productoId: p.id, cantidad: 5 }] });

  assert.throws(() => S.registrarVenta({ puntoId: PUNTO, productoId: p.id, cantidad: 6 }), /No hay suficientes/);
  assert.equal(S.state.ventas.length, 0);
  assert.throws(() => S.registrarVisita({
    puntoId: PUNTO, lineas: [{ productoId: p.id, vendidas: 4, devueltas: 2 }]
  }), /solo hay 5/);
  assert.equal(S.state.visitas.length, 0);
  assert.equal(S.state.ventas.length, 0);
  assert.equal(S.stockProducto(p.id).enPunto, 5);
});

test('deuda pendiente, cobro parcial y pago de más (saldo a favor)', () => {
  const S = nuevoStore();
  const p = productoBase(S);
  S.registrarCompra({ productoId: p.id, cantidad: 10, costoUnitC: 1000 });
  S.registrarEntrega({ puntoId: PUNTO, items: [{ productoId: p.id, cantidad: 5 }] });
  S.registrarVenta({ puntoId: PUNTO, productoId: p.id, cantidad: 3 }); // 4500
  assert.equal(S.resumenPunto(PUNTO).porMoneda.USD.deudaC, 4500);

  S.registrarPago({ puntoId: PUNTO, moneda: USD, montoC: 2000 });
  assert.equal(S.resumenPunto(PUNTO).porMoneda.USD.deudaC, 2500);
  S.registrarPago({ puntoId: PUNTO, moneda: USD, montoC: 3000 });
  assert.equal(S.resumenPunto(PUNTO).porMoneda.USD.deudaC, -500);
  assert.equal(S.resumenGlobal().porMoneda.USD.deudaC, -500);
});

test('corregir una visita anula la anterior y deja el historial inmutable', () => {
  const S = nuevoStore();
  const p = productoBase(S);
  S.registrarCompra({ productoId: p.id, cantidad: 10, costoUnitC: 1000 });
  S.registrarEntrega({ puntoId: PUNTO, items: [{ productoId: p.id, cantidad: 8 }] });
  const vieja = S.registrarVisita({
    puntoId: PUNTO, fecha: '2026-12-03',
    lineas: [{ productoId: p.id, vendidas: 3 }], pagos: { USD: 4500 }
  });
  const nueva = S.registrarVisita({
    puntoId: PUNTO, fecha: '2026-12-03',
    lineas: [{ productoId: p.id, vendidas: 4, devueltas: 0 }], pagos: { USD: 3000 },
    reemplazaA: vieja.id
  });

  assert.equal(nueva.reemplazaA, vieja.id);
  assert.equal(S.state.visitas.length, 2);
  assert.equal(S.state.visitas.find(v => v.id === vieja.id).anulada, true);
  assert.equal(S.state.visitas.find(v => v.id === nueva.id).anulada, undefined);
  for (const x of S.state.ventas.concat(S.state.pagos)) {
    if (x.visitaId === vieja.id) assert.equal(x.anulada, true);
  }
  assert.equal(S.resumenGlobal().porMoneda.USD.ventasC, 6000);
  assert.equal(S.resumenGlobal().porMoneda.USD.deudaC, 3000);
  assert.equal(S.stockProducto(p.id).enPunto, 4);
  assert.deepEqual(S.invariantes(), []);
});

test('anular un pago o una venta recalcula todo y conserva el registro', () => {
  const S = nuevoStore();
  const p = productoBase(S);
  S.registrarCompra({ productoId: p.id, cantidad: 10, costoUnitC: 1000 });
  S.registrarEntrega({ puntoId: PUNTO, items: [{ productoId: p.id, cantidad: 5 }] });
  const venta = S.registrarVenta({ puntoId: PUNTO, productoId: p.id, cantidad: 2 });
  const pago = S.registrarPago({ puntoId: PUNTO, moneda: USD, montoC: 3000 });
  assert.equal(S.resumenPunto(PUNTO).porMoneda.USD.deudaC, 0);

  S.anular('venta', venta.id, 'Error');
  assert.equal(S.resumenPunto(PUNTO).porMoneda.USD.ventasC, 0);
  assert.equal(S.resumenPunto(PUNTO).porMoneda.USD.deudaC, -3000);
  assert.equal(S.stockProducto(p.id).enPunto, 5);
  assert.equal(S.state.ventas.length, 1);
  assert.equal(S.state.ventas[0].anulada, true);

  S.anular('pago', pago.id, 'Error');
  assert.equal(S.resumenPunto(PUNTO).porMoneda.USD.deudaC, 0);
  assert.equal(S.state.pagos[0].anulada, true);
});

test('gastos, mermas y devoluciones: afectan donde deben y no donde no', () => {
  const S = nuevoStore();
  const p = productoBase(S);
  S.registrarCompra({ productoId: p.id, cantidad: 20, costoUnitC: 1000 });
  S.registrarEntrega({ puntoId: PUNTO, items: [{ productoId: p.id, cantidad: 10 }] });
  S.registrarVenta({ puntoId: PUNTO, productoId: p.id, cantidad: 4 });

  S.registrarGasto({ moneda: USD, montoC: 500, categoria: 'transporte', fecha: '2026-12-05' });
  let g = S.resumenGlobal().porMoneda.USD;
  assert.equal(g.gananciaBrutaC, 2000);
  assert.equal(g.gastosC, 500);
  assert.equal(g.gananciaNetaC, 1500);

  S.registrarMerma({ productoId: p.id, puntoId: PUNTO, cantidad: 1, motivo: 'Dañado' });
  assert.equal(S.stockProducto(p.id).enPunto, 5);
  S.registrarDevolucion({ puntoId: PUNTO, productoId: p.id, cantidad: 2, motivo: 'No se vendió' });
  const st = S.stockProducto(p.id);
  assert.equal(st.enPunto, 3);
  assert.equal(st.almacen, 12);
  assert.equal(st.total, 15);
  assert.equal(S.resumenGlobal().porMoneda.USD.ventasC, 6000); // la devolución no cambia lo vendido
  assert.deepEqual(S.invariantes(), []);
});

test('varios puntos: stock, deuda y precios independientes; moneda distinta', () => {
  const S = nuevoStore();
  const p = productoBase(S);
  const p2 = S.guardarPunto({ nombre: 'Tienda de Ana', direccion: 'Calle 1', contacto: '555', frecuenciaDias: 14 });
  S.guardarProducto({ nombre: 'Jabón', moneda: 'CUP', costoPromC: 30000, precioDuenoC: 50000, precioPuntoC: 70000 });
  const jab = S.buscarProducto('Jabón', 'CUP');
  S.registrarCompra({ productoId: p.id, cantidad: 10, costoUnitC: 1000 });
  S.registrarCompra({ productoId: jab.id, cantidad: 10, costoUnitC: 30000 });
  S.registrarEntrega({ puntoId: PUNTO, items: [{ productoId: p.id, cantidad: 6 }] });
  S.registrarEntrega({ puntoId: p2.id, items: [{ productoId: p.id, cantidad: 2 }, { productoId: jab.id, cantidad: 5 }] });
  S.registrarVenta({ puntoId: p2.id, productoId: p.id, cantidad: 1 });
  S.registrarVenta({ puntoId: p2.id, productoId: jab.id, cantidad: 2 });

  assert.equal(S.stockEnPunto(PUNTO, p.id), 6);
  assert.equal(S.stockEnPunto(p2.id, p.id), 1);
  assert.equal(S.stockProducto(p.id).enPunto, 7);
  assert.equal(S.resumenPunto(p2.id).porMoneda.USD.deudaC, 1500);
  assert.equal(S.resumenPunto(p2.id).porMoneda.CUP.deudaC, 100000);
  assert.equal(S.resumenPunto(PUNTO).porMoneda.USD.deudaC, 0);
  assert.equal(S.resumenPunto(p2.id).porMoneda.CUP.mercanciaPuntoC, 3 * 50000);
  assert.equal(p2.frecuenciaDias, 14);
  assert.deepEqual(S.invariantes(), []);
});

test('exportar, analizar, importar: la copia válida se restaura y la inválida no toca nada', () => {
  const S = nuevoStore();
  const p = productoBase(S);
  S.registrarCompra({ productoId: p.id, cantidad: 4, costoUnitC: 1000 });
  S.registrarEntrega({ puntoId: PUNTO, items: [{ productoId: p.id, cantidad: 2 }] });
  S.registrarVenta({ puntoId: PUNTO, productoId: p.id, cantidad: 1 });
  const json = S.exportar();
  assert.equal(JSON.parse(json).app, 'cuadre');
  const analisis = S.analizarCopia(json);
  assert.equal(analisis.ok, true);
  assert.equal(analisis.cifras.productos, 1);
  assert.equal(analisis.cifras.ventas, 1);
  assert.equal(analisis.cifras.porMoneda.USD.deudaC, 1500);

  S.reiniciar();
  assert.equal(S.state.productos.length, 0);
  S.importar(json);
  assert.equal(S.state.productos.length, 1);
  assert.equal(S.resumenGlobal().porMoneda.USD.deudaC, 1500);

  assert.throws(() => S.importar('{"no":"es una copia"}'), /copia|Falta/i);
  assert.throws(() => S.importar(JSON.stringify({ ...JSON.parse(json), version: 999 })), /versión más nueva/);
  assert.equal(S.state.productos.length, 1);
});

test('rechaza fechas futuras y permite deshacer una reinicialización', () => {
  const S = nuevoStore();
  const p = productoBase(S);
  assert.throws(() => S.registrarCompra({
    productoId: p.id, cantidad: 2, costoUnitC: 1000, fecha: '2099-01-01'
  }), /fecha futura/);

  S.crearDeshacer('reinicio de prueba');
  S.reiniciar();
  assert.equal(S.state.productos.length, 0);
  S.deshacer();
  assert.equal(S.state.productos.length, 1);
  assert.deepEqual(S.invariantes(), []);
});

test('un fallo de almacenamiento no permite dar una operación por guardada', () => {
  const datos = new Map();
  global.localStorage = {
    getItem: k => datos.has(k) ? datos.get(k) : null,
    setItem: () => { throw new Error('cuota llena'); },
    removeItem: k => datos.delete(k),
    clear: () => datos.clear()
  };
  delete require.cache[require.resolve('../js/store.js')];
  const S = require('../js/store.js');
  S.load();

  assert.throws(() => S.guardarProducto({
    nombre: 'Sin guardar', moneda: USD, costoPromC: 1000, precioDuenoC: 1500, precioPuntoC: 2500
  }), /No se pudo guardar/);
  assert.ok(S.ultimoErrorGuardado);
});

test('fusionar dos dispositivos: une por id y gana el cambio más reciente', () => {
  const S = nuevoStore();
  const p = productoBase(S);
  const paquete = JSON.parse(S.exportar());
  S.registrarCompra({ productoId: p.id, cantidad: 3, costoUnitC: 1000 });

  const otro = JSON.parse(S.exportar());
  otro.productos[0].nombre = 'Perfume Renombrado';
  otro.productos[0].actualizado = Date.now() + 5000;
  otro.puntos.push({ id: 'pto-2', nombre: 'Punto 2', frecuenciaDias: 7, creado: 1, actualizado: 1 });
  const res = S.fusionarEstado(otro);
  assert.equal(S.producto(p.id).nombre, 'Perfume Renombrado');
  assert.ok(S.state.puntos.some(x => x.id === 'pto-2'));
  assert.ok(res.anadidos >= 1);
  assert.ok(res.actualizados >= 1);
  assert.equal(S.state.compras.length, 1);
  assert.deepEqual(S.invariantes(), []);

  // una copia v1 también se puede fusionar (se migra antes)
  const v1 = { version: 1, productos: [], visitas: [] };
  const r2 = S.importarSincronizacion(JSON.stringify(v1));
  assert.ok(r2 && typeof r2.anadidos === 'number');
});

test('validaciones: precios, duplicados, moneda con movimientos y stock del almacén', () => {
  const S = nuevoStore();
  assert.throws(() => S.guardarProducto({ nombre: 'X', moneda: USD, costoPromC: 100, precioDuenoC: 200, precioPuntoC: 100 }), /mayor o igual/);
  const p = productoBase(S);
  assert.throws(() => productoBase(S, { nombre: 'Perfume' }), /Ya existe/);
  assert.throws(() => S.registrarEntrega({ puntoId: PUNTO, items: [{ productoId: p.id, cantidad: 1 }] }), /almacén/);
  S.registrarCompra({ productoId: p.id, cantidad: 2, costoUnitC: 1000 });
  assert.throws(() => S.guardarProducto({ id: p.id, nombre: 'Perfume', moneda: 'CUP', costoPromC: 1000, precioDuenoC: 1500, precioPuntoC: 2500 }), /moneda/);
  assert.throws(() => S.registrarCompra({ productoId: p.id, cantidad: 0, costoUnitC: 1000 }), /unidades/);
  assert.throws(() => S.registrarGasto({ moneda: USD, montoC: 0 }), /monto/);
});

test('importar datos corruptos detecta importes no válidos', () => {
  const S = nuevoStore();
  const bueno = JSON.parse(S.exportar());
  bueno.productos.push({ id: 'x', nombre: 'Malo', moneda: 'USD', costoPromC: 'mucho', precioDuenoC: 100, precioPuntoC: 200, creado: 1, actualizado: 1 });
  const an = S.analizarCopia(JSON.stringify(bueno));
  assert.equal(an.ok, false);
  assert.match(an.error, /no válido|inválidos/);
});

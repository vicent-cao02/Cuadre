/* Cálculos puros del dominio: sin acceso al almacenamiento ni a la interfaz. */
const Calculations = (() => {
  'use strict';

  function totVisita(items, moneda) {
    const total = items.filter(item => !moneda || item.moneda === moneda).reduce(
      (sum, item) => {
        sum.uds += item.cant;
        sum.cobrado += item.cant * item.precioTia;
        sum.costo += item.cant * item.costo;
        return sum;
      },
      { uds: 0, cobrado: 0, costo: 0 }
    );
    total.ganancia = total.cobrado - total.costo;
    return total;
  }

  function ventas(visitas) {
    const totals = new Map();
    for (const visita of visitas) {
      for (const item of visita.items) {
        const total = totals.get(item.pid) || { uds: 0, cobrado: 0, costo: 0 };
        total.uds += item.cant;
        total.cobrado += item.cant * item.precioTia;
        total.costo += item.cant * item.costo;
        totals.set(item.pid, total);
      }
    }
    return totals;
  }

  function stats(producto, vendido) {
    const total = vendido || { uds: 0, cobrado: 0, costo: 0 };
    const quedan = Math.max(0, producto.cantidad - total.uds);
    const margenU = producto.precioTia - producto.costo;
    return {
      vendido: total.uds,
      quedan,
      cobrado: total.cobrado,
      recuperado: total.costo,
      ganancia: total.cobrado - total.costo,
      inversion: total.costo + quedan * producto.costo,
      pendienteTia: quedan * producto.precioTia,
      pendienteCosto: quedan * producto.costo,
      gananciaPendiente: quedan * margenU,
      margenU,
      margenPct: producto.costo > 0 ? (margenU / producto.costo) * 100 : 0,
      progreso: producto.cantidad > 0 ? total.uds / producto.cantidad : 0
    };
  }

  return { totVisita, ventas, stats };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Calculations;

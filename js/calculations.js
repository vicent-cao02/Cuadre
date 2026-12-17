/* Cuadre — cálculos puros del dominio.
 * Los importes se guardan en céntimos enteros (USD y CUP, cada uno en su moneda).
 * Aquí no se toca ni el almacenamiento ni la interfaz.
 */
const Calculations = (() => {
  'use strict';

  const MONEDAS = ['USD', 'CUP'];

  /* ---------- Importes escritos por una persona ---------- */

  // Acepta "1500", "1,500", "1.500", "1.500,50", "1,500.50", "12,5"...
  // Un separador seguido de exactamente 3 cifras se interpreta como separador de miles
  // cuando el número encaja con el patrón de agrupación (1.500, 12.345...).
  function parseImporte(valor) {
    if (typeof valor === 'number') return Number.isFinite(valor) ? valor : NaN;
    let s = String(valor ?? '').trim().replace(/\s+/g, '').replace(/[$€]/g, '');
    s = s.replace(/CUP|USD/gi, '');
    if (!s) return NaN;
    let negativo = false;
    if (s[0] === '-') {
      negativo = true;
      s = s.slice(1);
    }
    if (!/^[0-9.,]+$/.test(s)) return NaN;

    const tieneComa = s.includes(',');
    const tienePunto = s.includes('.');
    if (tieneComa && tienePunto) {
      const decimal = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
      const miles = decimal === ',' ? '.' : ',';
      const partes = s.split(decimal);
      if (partes.length !== 2 || !/^\d+$/.test(partes[1])) return NaN;
      const entera = partes[0].split(miles).join('');
      if (!/^\d+$/.test(entera)) return NaN;
      s = entera + '.' + partes[1];
    } else if (tieneComa || tienePunto) {
      const sep = tieneComa ? ',' : '.';
      const grupos = s.split(sep);
      if (grupos.length > 2) {
        if (!grupos.every((g, i) => (i === 0 ? /^\d{1,3}$/.test(g) : /^\d{3}$/.test(g)))) return NaN;
        s = grupos.join('');
      } else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) {
        s = grupos.join('');
      } else {
        s = s.replace(',', '.');
      }
    }
    const n = Number(s);
    if (!Number.isFinite(n)) return NaN;
    return negativo ? -n : n;
  }

  // Importe → céntimos enteros. NaN si el texto no es un importe.
  function aCentavos(valor) {
    const n = typeof valor === 'string' ? parseImporte(valor) : Number(valor);
    if (!Number.isFinite(n)) return NaN;
    return Math.round(n * 100);
  }

  function deCentavos(centimos) {
    return Math.round(Number(centimos) || 0) / 100;
  }

  function esCentavosValidos(n) {
    return Number.isSafeInteger(n);
  }

  // Cantidad × céntimos. La cantidad debe ser un entero no negativo.
  function importePorCantidad(centimos, cantidad) {
    const a = Number(centimos);
    const b = Number(cantidad);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
    return Math.round(a * b);
  }

  function porcentaje(parte, base) {
    if (!Number.isFinite(parte) || !Number.isFinite(base) || base === 0) return NaN;
    return (parte / base) * 100;
  }

  /* ---------- Ventas ---------- */

  // Totales de una lista de líneas (ventas o items de una visita).
  // Cada línea: { cantidad, precioDuenoC, costoUnitC, moneda }
  function totalesVentas(lineas, moneda) {
    const out = { uds: 0, ventasC: 0, costoVentasC: 0, gananciaBrutaC: 0 };
    for (const l of lineas || []) {
      if (moneda && l.moneda !== moneda) continue;
      const cant = Number(l.cantidad) || 0;
      out.uds += cant;
      out.ventasC += importePorCantidad(l.precioDuenoC, cant);
      out.costoVentasC += importePorCantidad(l.costoUnitC, cant);
    }
    out.gananciaBrutaC = out.ventasC - out.costoVentasC;
    return out;
  }

  function totalesPagos(pagos, moneda) {
    let total = 0;
    for (const p of pagos || []) {
      if (moneda && p.moneda !== moneda) continue;
      total += Number(p.montoC) || 0;
    }
    return total;
  }

  return {
    MONEDAS,
    parseImporte,
    aCentavos,
    deCentavos,
    esCentavosValidos,
    importePorCantidad,
    porcentaje,
    totalesVentas,
    totalesPagos
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Calculations;

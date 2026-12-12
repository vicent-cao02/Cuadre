/* Cuadre — capa de datos.
 * Todo se guarda en el propio móvil (localStorage), sin conexión.
 * Más adelante esta capa se puede cambiar por una base de datos compartida
 * con el punto de venta sin tocar las pantallas.
 */
const Store = (() => {
  'use strict';

  const KEY = 'dayibazar:data:v1';
  // Cada producto lleva su moneda. Nunca se convierte entre monedas:
  // lo que se compra en pesos se cobra en pesos y lo que se compra en dólares, en dólares.
  const MONEDAS = ['USD', 'CUP'];

  const fresh = () => ({
    version: 1,
    settings: { ultimaCopia: null },
    productos: [], // { id, nombre, moneda, cantidad, costo, precioTia, fecha, nota, creado }
    visitas: [],   // { id, fecha, items:[{ pid, nombre, moneda, cant, precioTia, costo }], nota, creado }
    borrador: null // visita a medio registrar
  });

  const api = { state: fresh() };

  function normalizar(d) {
    const base = fresh();
    const productos = (Array.isArray(d.productos) ? d.productos : []).map(p => ({
      ...p,
      moneda: MONEDAS.includes(p.moneda) ? p.moneda : 'USD'
    }));
    const monedaDe = pid => (productos.find(p => p.id === pid) || {}).moneda || 'USD';
    const visitas = (Array.isArray(d.visitas) ? d.visitas : []).map(v => ({
      ...v,
      items: (v.items || []).map(it => ({ ...it, moneda: MONEDAS.includes(it.moneda) ? it.moneda : monedaDe(it.pid) }))
    }));
    const settings = { ...base.settings, ...(d.settings || {}) };
    delete settings.moneda;
    delete settings.reparto;
    return { ...base, ...d, settings, productos, visitas };
  }

  api.load = () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) api.state = normalizar(JSON.parse(raw));
    } catch (e) {
      console.warn('No se pudieron leer los datos', e);
    }
    return api.state;
  };

  api.save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(api.state));
      return true;
    } catch (e) {
      console.error('No se pudieron guardar los datos', e);
      return false;
    }
  };

  api.MONEDAS = MONEDAS;

  // Monedas que tienen al menos un producto, en orden fijo (USD, CUP).
  api.monedasUsadas = () => MONEDAS.filter(m => api.state.productos.some(p => p.moneda === m));

  api.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* ---------- Productos ---------- */

  api.producto = id => api.state.productos.find(p => p.id === id);

  const claveNombre = nombre =>
    String(nombre ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleLowerCase();

  api.buscarProducto = (nombre, moneda) => {
    const clave = claveNombre(nombre);
    return api.state.productos.find(p => p.moneda === moneda && claveNombre(p.nombre) === clave);
  };

  api.guardarProducto = datos => {
    if (datos.id) {
      const p = api.producto(datos.id);
      if (!p || api.state.productos.some(x => x.id !== p.id && x.moneda === datos.moneda && claveNombre(x.nombre) === claveNombre(datos.nombre))) return false;
      Object.assign(p, datos, { actualizado: Date.now() });
    } else {
      if (api.buscarProducto(datos.nombre, datos.moneda)) return false;
      api.state.productos.push({ ...datos, id: api.uid(), creado: Date.now() });
    }
    return api.save();
  };

  api.agregarStock = (id, entrada) => {
    const p = api.producto(id);
    const cantidad = Number(entrada.cantidad);
    const costo = Number(entrada.costo);
    const precioTia = Number(entrada.precioTia);
    if (
      !p ||
      !Number.isInteger(cantidad) ||
      cantidad < 1 ||
      !Number.isFinite(costo) ||
      !(costo > 0) ||
      !Number.isFinite(precioTia) ||
      !(precioTia > 0)
    ) return false;

    const quedan = api.stats(p).quedan;
    const total = quedan + cantidad;
    p.costo = total ? (p.costo * quedan + costo * cantidad) / total : costo;
    p.cantidad += cantidad;
    p.precioTia = precioTia;
    p.ultimoCosto = costo;
    p.entradas = Array.isArray(p.entradas) ? p.entradas : [];
    p.entradas.push({
      fecha: entrada.fecha,
      cantidad,
      costo,
      precioTia,
      nota: String(entrada.nota ?? '').trim()
    });
    p.actualizado = Date.now();
    return api.save();
  };

  api.borrarProducto = id => {
    api.state.productos = api.state.productos.filter(p => p.id !== id);
    return api.save();
  };

  /* ---------- Visitas ---------- */

  // Cada línea guarda el precio y el costo del momento de la venta,
  // así cambiar un precio después no altera lo que ya se cobró.
  api.guardarVisita = v => {
    const nueva = { ...v, id: api.uid(), creado: Date.now() };
    api.state.visitas.push(nueva);
    api.state.borrador = null;
    api.save();
    return nueva;
  };

  api.borrarVisita = id => {
    api.state.visitas = api.state.visitas.filter(v => v.id !== id);
    return api.save();
  };

  api.ordenVisitas = (a, b) => b.fecha.localeCompare(a.fecha) || b.creado - a.creado;

  // Totales de una visita. Con `moneda` solo cuenta esa moneda.
  api.totVisita = (v, moneda) => Calculations.totVisita(v.items, moneda);

  /* ---------- Cálculos ---------- */

  function ventas() {
    return Calculations.ventas(api.state.visitas);
  }

  // Visitas seguidas (desde la más reciente) en las que este producto no se vendió.
  function visitasSinVenta(p) {
    const vs = api.state.visitas.filter(v => v.fecha >= p.fecha).sort(api.ordenVisitas);
    let n = 0;
    for (const v of vs) {
      if (v.items.some(it => it.pid === p.id && it.cant > 0)) break;
      n++;
    }
    return n;
  }

  api.stats = (p, vm = ventas()) => {
    return { ...Calculations.stats(p, vm.get(p.id)), sinVenta: visitasSinVenta(p) };
  };

  // Totales de una visita separados por moneda: { USD: {...}, CUP: {...} } (solo las que aparecen).
  api.totPorMoneda = v => {
    const out = {};
    for (const m of MONEDAS) if (v.items.some(it => it.moneda === m)) out[m] = api.totVisita(v, m);
    return out;
  };

  api.todos = moneda => {
    const vm = ventas();
    return api.state.productos.filter(p => !moneda || p.moneda === moneda).map(p => ({ p, s: api.stats(p, vm) }));
  };

  api.resumen = moneda => {
    const r = {
      inversion: 0, cobrado: 0, recuperado: 0, ganancia: 0,
      entregadas: 0, vendidas: 0, quedan: 0,
      pendienteTia: 0, pendienteCosto: 0, gananciaPendiente: 0
    };
    for (const { p, s } of api.todos(moneda)) {
      r.inversion += s.inversion;
      r.cobrado += s.cobrado;
      r.recuperado += s.recuperado;
      r.ganancia += s.ganancia;
      r.entregadas += p.cantidad;
      r.vendidas += s.vendido;
      r.quedan += s.quedan;
      r.pendienteTia += s.pendienteTia;
      r.pendienteCosto += s.pendienteCosto;
      r.gananciaPendiente += s.gananciaPendiente;
    }
    return r;
  };

  // Últimos n meses (incluye meses sin ventas), del más antiguo al más reciente.
  api.porMes = (n = 6, moneda) => {
    const meses = [];
    const d = new Date();
    d.setDate(15);
    for (let i = n - 1; i >= 0; i--) {
      const x = new Date(d.getFullYear(), d.getMonth() - i, 15);
      meses.push({ ym: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`, cobrado: 0, ganancia: 0, uds: 0 });
    }
    for (const v of api.state.visitas) {
      const m = meses.find(x => x.ym === v.fecha.slice(0, 7));
      if (!m) continue;
      const t = api.totVisita(v, moneda);
      m.cobrado += t.cobrado;
      m.ganancia += t.ganancia;
      m.uds += t.uds;
    }
    return meses;
  };

  /* ---------- Copias de seguridad ---------- */

  api.exportar = () =>
    JSON.stringify({ app: 'dayibazar', exportado: new Date().toISOString(), ...api.state }, null, 2);

  api.importar = texto => {
    const d = JSON.parse(texto);
    if (!d || !Array.isArray(d.productos) || !Array.isArray(d.visitas)) {
      throw new Error('El archivo no es una copia válida de Cuadre');
    }
    delete d.app;
    delete d.exportado;
    api.state = normalizar(d);
    api.save();
  };

  api.reiniciar = () => {
    api.state = fresh();
    api.save();
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();

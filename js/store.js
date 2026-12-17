/* Cuadre — capa de datos v2.
 *
 * Modelo operativo:
 *   productos → compras → entregas → puntos → visitas → ventas → pagos → gastos...
 *
 * Todo el dinero se guarda en CÉNTIMOS ENTEROS (USD y CUP, nunca se convierten).
 * Cada registro lleva creado/actualizado para poder fusionar dos dispositivos.
 * Los registros nunca se borran: se marcan como anulados (historial inmutable).
 *
 * Los datos viven en localStorage; la app funciona sin conexión.
 */
const Store = (() => {
  'use strict';

  const Calc = typeof Calculations !== 'undefined' ? Calculations : require('./calculations.js');
  const VERSION = 2;
  const KEY = 'cuadre:data:v2';
  const LEGACY_KEY = 'dayibazar:data:v1';
  const MONEDAS = Calc.MONEDAS;
  const COLECCIONES = ['puntos', 'productos', 'compras', 'entregas', 'visitas', 'ventas', 'devoluciones', 'pagos', 'gastos', 'mermas'];
  const PUNTO_PRINCIPAL = 'punto-principal';

  let seq = 0;
  const ahora = () => Date.now();
  function uid(prefijo = 'r') {
    seq = (seq + 1) % 1296;
    return `${prefijo}_${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  function hoyISO() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }

  const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
  function esFecha(s) {
    return typeof s === 'string' && RE_FECHA.test(s) && !Number.isNaN(new Date(s + 'T12:00:00').getTime());
  }
  function fechaOFallback(s) {
    return esFecha(s) ? s : hoyISO();
  }
  function fechaValida(s) {
    const fecha = String(s || '').trim();
    exigir(esFecha(fecha), 'La fecha no es válida');
    exigir(fecha <= hoyISO(), 'No puedes registrar una operación con fecha futura');
    return fecha;
  }

  function esMoneda(m) {
    return MONEDAS.includes(m);
  }
  function numEnt(n) {
    return typeof n === 'number' && Number.isInteger(n) && n >= 0;
  }
  function esTextoId(v) {
    return typeof v === 'string' && v.length > 0;
  }
  function exigir(cond, mensaje) {
    if (!cond) throw new Error(mensaje);
  }
  function clon(x) {
    return JSON.parse(JSON.stringify(x));
  }

  /* ---------- Estado inicial ---------- */

  function puntoInicial() {
    const t = ahora();
    return {
      id: PUNTO_PRINCIPAL,
      nombre: 'Punto principal',
      direccion: '',
      contacto: '',
      frecuenciaDias: 7,
      nota: '',
      creado: t,
      actualizado: t
    };
  }

  function fresh() {
    return {
      version: VERSION,
      settings: { ultimaCopia: null, deviceId: null, modo: 'dueno', puntoActivo: null, tema: 'auto', ultimaSync: null },
      puntos: [puntoInicial()],
      productos: [],
      compras: [],
      entregas: [],
      visitas: [],
      ventas: [],
      devoluciones: [],
      pagos: [],
      gastos: [],
      mermas: [],
      operaciones: []
    };
  }

  const api = {
    state: fresh(),
    VERSION,
    KEY,
    LEGACY_KEY,
    MONEDAS,
    errorCarga: null,
    ultimoErrorGuardado: null
  };

  /* ---------- Normalización ---------- */

  function normalizarV2(d) {
    const out = fresh();
    out.settings = { ...out.settings, ...(d.settings && typeof d.settings === 'object' ? d.settings : {}) };
    for (const col of COLECCIONES) {
      out[col] = Array.isArray(d[col]) ? d[col].filter(x => x && typeof x === 'object').map(x => ({ ...x })) : [];
    }
    out.operaciones = Array.isArray(d.operaciones) ? d.operaciones.filter(x => x && typeof x === 'object').map(x => ({ ...x })) : [];
    out.version = VERSION;

    for (const col of COLECCIONES) {
      for (const r of out[col]) {
        if (!esTextoId(r.id)) r.id = uid(col.slice(0, 3));
        if (!numEnt(r.creado)) r.creado = r.creado || 0;
        if (!numEnt(r.actualizado)) r.actualizado = r.creado || 0;
      }
    }
    return out;
  }

  /* Convierte los datos de la versión 1 (productos + visitas) al modelo v2.
   * - Crea el punto principal.
   * - Cada producto se convierte en producto + compra + entrega inicial.
   * - Cada visita antigua se convierte en visita + ventas + un pago por el total
   *   (la versión 1 daba las ventas por cobradas al guardarlas).
   */
  function migrarV1(d) {
    const t = ahora();
    const s = fresh();
    s.settings = { ...s.settings, ...(d.settings && typeof d.settings === 'object' ? d.settings : {}) };
    s.puntos = [puntoInicial()];
    for (const col of COLECCIONES) if (col !== 'puntos') s[col] = [];

    const productos = new Map();
    const productosRaw = Array.isArray(d.productos) ? d.productos : [];
    let n = 0;
    for (const p of productosRaw) {
      if (!p || typeof p !== 'object') continue;
      const moneda = esMoneda(p.moneda) ? p.moneda : 'USD';
      const id = esTextoId(p.id) ? p.id : uid('prod');
      const cantidad = Math.max(0, Math.floor(Number(p.cantidad) || 0));
      const costo = Math.max(0, Math.round((Number(p.costo) || 0) * 100));
      const precio = Math.max(0, Math.round((Number(p.precioTia || p.precio) || 0) * 100));
      const fecha = fechaOFallback(p.fecha);
      const creado = numEnt(p.creado) ? p.creado : t;
      const producto = {
        id, nombre: String(p.nombre || 'Producto'), moneda,
        costoPromC: costo, precioDuenoC: precio, precioPuntoC: precio,
        nota: p.nota || '', creado, actualizado: numEnt(p.actualizado) ? p.actualizado : creado
      };
      s.productos.push(producto);
      productos.set(id, producto);
      n++;
      if (cantidad > 0) {
        s.compras.push({
          id: uid('c'), fecha, productoId: id, cantidad, costoUnitC: costo,
          nota: 'Saldo inicial migrado de la versión 1', creado, actualizado: creado
        });
        s.entregas.push({
          id: uid('e'), fecha, puntoId: PUNTO_PRINCIPAL,
          items: [{ productoId: id, cantidad }],
          nota: 'Entrega inicial migrada de la versión 1', creado, actualizado: creado
        });
      }
    }

    const visitasRaw = Array.isArray(d.visitas) ? d.visitas : [];
    for (const v of visitasRaw) {
      if (!v || typeof v !== 'object') continue;
      const creado = numEnt(v.creado) ? v.creado : t;
      const fecha = fechaOFallback(v.fecha);
      const visitaId = esTextoId(v.id) ? v.id : uid('vis');
      s.visitas.push({ id: visitaId, fecha, puntoId: PUNTO_PRINCIPAL, nota: v.nota || '', creado, actualizado: creado, migrada: true });
      const totales = {};
      const items = Array.isArray(v.items) ? v.items : [];
      let i = 0;
      for (const it of items) {
        if (!it || typeof it !== 'object') continue;
        const cantidad = Math.max(0, Math.floor(Number(it.cant) || 0));
        if (!(cantidad > 0)) continue;
        const pid = esTextoId(it.pid) ? it.pid : 'prod-migrado-' + visitaId + '-' + i;
        let producto = productos.get(pid);
        if (!producto) {
          const monedaIt = esMoneda(it.moneda) ? it.moneda : 'USD';
          producto = {
            id: pid, nombre: String(it.nombre || 'Producto'), moneda: monedaIt,
            costoPromC: Math.round((Number(it.costo) || 0) * 100),
            precioDuenoC: Math.round((Number(it.precioTia) || 0) * 100),
            precioPuntoC: Math.round((Number(it.precioTia) || 0) * 100),
            nota: 'Producto recuperado de una visita antigua', creado, actualizado: creado
          };
          s.productos.push(producto);
          productos.set(pid, producto);
        }
        const precioDuenoC = Math.max(0, Math.round((Number(it.precioTia) || 0) * 100));
        const costoUnitC = Math.max(0, Math.round((Number(it.costo) || 0) * 100));
        const moneda = esMoneda(it.moneda) ? it.moneda : producto.moneda;
        s.ventas.push({
          id: uid('v'), fecha, puntoId: PUNTO_PRINCIPAL, visitaId, productoId: pid,
          nombre: String(it.nombre || producto.nombre), moneda, cantidad,
          precioDuenoC, precioPuntoC: precioDuenoC, costoUnitC,
          creado: creado + i, actualizado: creado + i
        });
        totales[moneda] = (totales[moneda] || 0) + Calc.importePorCantidad(precioDuenoC, cantidad);
        i++;
      }
      for (const [moneda, montoC] of Object.entries(totales)) {
        if (!(montoC > 0)) continue;
        s.pagos.push({
          id: uid('p'), fecha, puntoId: PUNTO_PRINCIPAL, visitaId, moneda, montoC,
          nota: 'Pago registrado al migrar la versión 1', creado: creado + 1, actualizado: creado + 1
        });
      }
    }

    s.operaciones.push({ id: uid('op'), ts: t, tipo: 'migracion', texto: `Datos migrados de la versión 1 (${n} productos)` });
    return s;
  }

  function esV1(d) {
    return d && typeof d === 'object' && Array.isArray(d.productos) && Array.isArray(d.visitas) &&
      !Array.isArray(d.puntos) && (d.version === undefined || d.version === 1);
  }

  function normalizar(d) {
    if (!d || typeof d !== 'object') throw new Error('El archivo no contiene datos de Cuadre');
    if (esV1(d)) return migrarV1(d);
    return normalizarV2(d);
  }

  /* ---------- Carga y guardado ---------- */

  api.load = () => {
    api.errorCarga = null;
    api.ultimoErrorGuardado = null;
    try {
      const raw2 = localStorage.getItem(KEY);
      if (raw2) {
        api.state = normalizarV2(JSON.parse(raw2));
      } else {
        const raw1 = localStorage.getItem(LEGACY_KEY);
        if (raw1) {
          api.state = migrarV1(JSON.parse(raw1));
          guardarCambio();
        } else {
          api.state = fresh();
        }
      }
      if (!api.state.settings.deviceId) {
        api.state.settings.deviceId = uid('dev');
        guardarCambio();
      }
    } catch (e) {
      api.errorCarga = e;
      // No se llama a save(): así no se sobrescribe un almacén que no se pudo leer.
    }
    return api.state;
  };

  api.save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(api.state));
      api.ultimoErrorGuardado = null;
      return true;
    } catch (e) {
      api.ultimoErrorGuardado = e;
      return false;
    }
  };

  function guardarCambio() {
    if (!api.save()) throw new Error('No se pudo guardar en este teléfono. Revisa el almacenamiento y vuelve a intentarlo.');
  }

  api.uid = uid;

  /* ---------- Bitácora de operaciones ---------- */

  function registrarOperacion(tipo, texto) {
    api.state.operaciones.push({ id: uid('op'), ts: ahora(), tipo, texto: String(texto || '') });
    // La bitácora no crece sin fin en el JSON: se conservan las últimas 3000.
    if (api.state.operaciones.length > 3000) api.state.operaciones.splice(0, api.state.operaciones.length - 3000);
  }

  api.operaciones = () => api.state.operaciones;

  let deshacerSnapshot = null;
  let deshacerTexto = '';

  api.crearDeshacer = texto => {
    deshacerSnapshot = JSON.stringify(api.state);
    deshacerTexto = String(texto || 'Cambio');
  };

  api.puedeDeshacer = () => deshacerSnapshot !== null;
  api.textoDeshacer = () => deshacerTexto;
  api.deshacer = () => {
    exigir(deshacerSnapshot, 'No hay una acción que deshacer');
    api.state = JSON.parse(deshacerSnapshot);
    deshacerSnapshot = null;
    deshacerTexto = '';
    guardarCambio();
    return api.state;
  };

  /* ---------- Búsquedas básicas ---------- */

  api.producto = id => api.state.productos.find(p => p.id === id);
  api.punto = id => api.state.puntos.find(p => p.id === id);
  api.puntosActivos = () => api.state.puntos;

  const claveNombre = nombre =>
    String(nombre ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
      .replace(/\s+/g, ' ').toLocaleLowerCase();

  api.buscarProducto = (nombre, moneda) => {
    const clave = claveNombre(nombre);
    return api.state.productos.find(p => p.moneda === moneda && claveNombre(p.nombre) === clave);
  };

  /* ---------- Stock ---------- */

  const activo = r => r && !r.anulada;

  api.stockProducto = productoId => {
    const out = { comprado: 0, entregado: 0, vendido: 0, devuelto: 0, mermado: 0, almacen: 0, enPunto: 0, total: 0, porPunto: {} };
    for (const c of api.state.compras) if (activo(c) && c.productoId === productoId) out.comprado += c.cantidad || 0;
    for (const e of api.state.entregas) if (activo(e)) {
      for (const it of e.items || []) if (it.productoId === productoId) {
        out.entregado += it.cantidad || 0;
        out.porPunto[e.puntoId] = (out.porPunto[e.puntoId] || 0) + (it.cantidad || 0);
      }
    }
    for (const v of api.state.ventas) if (activo(v) && v.productoId === productoId) {
      out.vendido += v.cantidad || 0;
      if (out.porPunto[v.puntoId] !== undefined) out.porPunto[v.puntoId] -= v.cantidad || 0;
    }
    for (const d of api.state.devoluciones) if (activo(d) && d.productoId === productoId) {
      out.devuelto += d.cantidad || 0;
      if (out.porPunto[d.puntoId] !== undefined) out.porPunto[d.puntoId] -= d.cantidad || 0;
    }
    for (const m of api.state.mermas) if (activo(m) && m.productoId === productoId) {
      out.mermado += m.cantidad || 0;
      if (m.puntoId && out.porPunto[m.puntoId] !== undefined) out.porPunto[m.puntoId] -= m.cantidad || 0;
    }
    out.enPunto = Object.values(out.porPunto).reduce((a, b) => a + b, 0);
    out.almacen = out.comprado - out.entregado + out.devuelto - Object.values(api.state.mermas)
      .filter(m => activo(m) && m.productoId === productoId && !m.puntoId)
      .reduce((a, m) => a + (m.cantidad || 0), 0);
    out.total = out.almacen + out.enPunto;
    return out;
  };

  api.stockEnPunto = (puntoId, productoId) => api.stockProducto(productoId).porPunto[puntoId] || 0;

  api.inventarioPunto = puntoId => {
    const filas = [];
    for (const p of api.state.productos) {
      const c = api.stockEnPunto(puntoId, p.id);
      if (c > 0) filas.push({ producto: p, cantidad: c });
    }
    return filas;
  };

  /* ---------- Cuentas ---------- */

  function porMonedaVacia() {
    return {
      ventasC: 0, costoVentasC: 0, gananciaBrutaC: 0, uds: 0,
      pagosC: 0, deudaC: 0, gastosC: 0, gananciaNetaC: 0,
      mercanciaPuntoC: 0, mercanciaPuntoCostoC: 0, almacenCostoC: 0, comprasC: 0,
      devueltasUds: 0, mermasUds: 0
    };
  }

  api.monedasUsadas = () => {
    const usadas = new Set();
    for (const p of api.state.productos) usadas.add(p.moneda);
    for (const v of api.state.ventas) if (activo(v)) usadas.add(v.moneda);
    for (const p of api.state.pagos) if (activo(p)) usadas.add(p.moneda);
    for (const g of api.state.gastos) if (activo(g)) usadas.add(g.moneda);
    return MONEDAS.filter(m => usadas.has(m));
  };

  api.resumenPunto = puntoId => {
    const out = { puntoId, porMoneda: {}, ultimaVisita: null, visitas: 0 };
    for (const m of MONEDAS) {
      const r = porMonedaVacia();
      for (const v of api.state.ventas) {
        if (!activo(v) || v.puntoId !== puntoId || v.moneda !== m) continue;
        r.uds += v.cantidad;
        r.ventasC += Calc.importePorCantidad(v.precioDuenoC, v.cantidad);
        r.costoVentasC += Calc.importePorCantidad(v.costoUnitC, v.cantidad);
      }
      r.gananciaBrutaC = r.ventasC - r.costoVentasC;
      for (const p of api.state.pagos) if (activo(p) && p.puntoId === puntoId && p.moneda === m) r.pagosC += p.montoC;
      for (const g of api.state.gastos) if (activo(g) && g.puntoId === puntoId && g.moneda === m) r.gastosC += g.montoC;
      for (const d of api.state.devoluciones) if (activo(d) && d.puntoId === puntoId) {
        const p = api.producto(d.productoId);
        if (p && p.moneda === m) r.devueltasUds += d.cantidad;
      }
      for (const x of api.state.mermas) if (activo(x) && x.puntoId === puntoId) {
        const p = api.producto(x.productoId);
        if (p && p.moneda === m) r.mermasUds += x.cantidad;
      }
      for (const p of api.state.productos) {
        if (p.moneda !== m) continue;
        const c = api.stockEnPunto(puntoId, p.id);
        if (!c) continue;
        r.mercanciaPuntoC += Calc.importePorCantidad(p.precioDuenoC, c);
        r.mercanciaPuntoCostoC += Calc.importePorCantidad(p.costoPromC, c);
      }
      r.deudaC = r.ventasC - r.pagosC;
      r.gananciaNetaC = r.gananciaBrutaC - r.gastosC;
      out.porMoneda[m] = r;
    }
    const vs = api.state.visitas.filter(v => activo(v) && v.puntoId === puntoId).sort((a, b) => b.fecha.localeCompare(a.fecha));
    out.visitas = vs.length;
    out.ultimaVisita = vs.length ? vs[0].fecha : null;
    return out;
  };

  api.resumenGlobal = () => {
    const out = { porMoneda: {} };
    for (const m of MONEDAS) {
      const r = porMonedaVacia();
      for (const v of api.state.ventas) {
        if (!activo(v) || v.moneda !== m) continue;
        r.uds += v.cantidad;
        r.ventasC += Calc.importePorCantidad(v.precioDuenoC, v.cantidad);
        r.costoVentasC += Calc.importePorCantidad(v.costoUnitC, v.cantidad);
      }
      r.gananciaBrutaC = r.ventasC - r.costoVentasC;
      for (const p of api.state.pagos) if (activo(p) && p.moneda === m) r.pagosC += p.montoC;
      for (const g of api.state.gastos) if (activo(g) && g.moneda === m) r.gastosC += g.montoC;
      for (const c of api.state.compras) if (activo(c)) {
        const p = api.producto(c.productoId);
        if (p && p.moneda === m) r.comprasC += Calc.importePorCantidad(c.costoUnitC, c.cantidad);
      }
      for (const p of api.state.productos) {
        if (p.moneda !== m) continue;
        const st = api.stockProducto(p.id);
        r.mercanciaPuntoC += Calc.importePorCantidad(p.precioDuenoC, st.enPunto);
        r.mercanciaPuntoCostoC += Calc.importePorCantidad(p.costoPromC, st.enPunto);
        r.almacenCostoC += Calc.importePorCantidad(p.costoPromC, st.almacen);
      }
      for (const d of api.state.devoluciones) if (activo(d)) {
        const p = api.producto(d.productoId);
        if (p && p.moneda === m) r.devueltasUds += d.cantidad;
      }
      for (const x of api.state.mermas) if (activo(x)) {
        const p = api.producto(x.productoId);
        if (p && p.moneda === m) r.mermasUds += x.cantidad;
      }
      r.deudaC = r.ventasC - r.pagosC;
      r.gananciaNetaC = r.gananciaBrutaC - r.gastosC;
      out.porMoneda[m] = r;
    }
    return out;
  };

  api.deudaPunto = (puntoId, moneda) => api.resumenPunto(puntoId).porMoneda[moneda].deudaC;

  api.porMes = (n, moneda) => {
    const meses = [];
    const d = new Date();
    d.setDate(15);
    for (let i = n - 1; i >= 0; i--) {
      const x = new Date(d.getFullYear(), d.getMonth() - i, 15);
      meses.push({ ym: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`, ventasC: 0, gananciaBrutaC: 0, gastosC: 0, gananciaNetaC: 0, uds: 0 });
    }
    for (const v of api.state.ventas) {
      if (!activo(v) || v.moneda !== moneda) continue;
      const m = meses.find(x => x.ym === v.fecha.slice(0, 7));
      if (!m) continue;
      m.uds += v.cantidad;
      m.ventasC += Calc.importePorCantidad(v.precioDuenoC, v.cantidad);
      m.gananciaBrutaC += Calc.importePorCantidad(v.precioDuenoC - v.costoUnitC, v.cantidad);
    }
    for (const g of api.state.gastos) {
      if (!activo(g) || g.moneda !== moneda) continue;
      const m = meses.find(x => x.ym === g.fecha.slice(0, 7));
      if (m) m.gastosC += g.montoC;
    }
    for (const m of meses) m.gananciaNetaC = m.gananciaBrutaC - m.gastosC;
    return meses;
  };

  api.topProductos = (moneda, n = 3) => {
    const mapa = new Map();
    for (const v of api.state.ventas) {
      if (!activo(v) || v.moneda !== moneda) continue;
      const x = mapa.get(v.productoId) || { productoId: v.productoId, uds: 0, ventasC: 0, gananciaC: 0 };
      x.uds += v.cantidad;
      x.ventasC += Calc.importePorCantidad(v.precioDuenoC, v.cantidad);
      x.gananciaC += Calc.importePorCantidad(v.precioDuenoC - v.costoUnitC, v.cantidad);
      mapa.set(v.productoId, x);
    }
    return [...mapa.values()].filter(x => x.gananciaC > 0).sort((a, b) => b.gananciaC - a.gananciaC).slice(0, n)
      .map(x => ({ ...x, producto: api.producto(x.productoId) }));
  };

  /* ---------- Productos ---------- */

  api.guardarProducto = datos => {
    const t = ahora();
    const nombre = String(datos.nombre ?? '').trim();
    exigir(nombre, 'Ponle un nombre al producto');
    exigir(esMoneda(datos.moneda), 'Elige una moneda válida');
    const costoPromC = datos.costoPromC ?? 0;
    const precioDuenoC = datos.precioDuenoC ?? 0;
    const precioPuntoC = datos.precioPuntoC ?? precioDuenoC;
    exigir(numEnt(costoPromC) && Number.isSafeInteger(costoPromC), 'El costo no es válido');
    exigir(numEnt(precioDuenoC) && precioDuenoC > 0, 'Escribe tu precio de venta');
    exigir(numEnt(precioPuntoC) && precioPuntoC > 0, 'Escribe el precio en el punto de venta');
    exigir(precioPuntoC >= precioDuenoC, 'El precio del punto debe ser mayor o igual que tu precio');

    const existente = api.state.productos.find(p => p.id !== datos.id && p.moneda === datos.moneda && claveNombre(p.nombre) === claveNombre(nombre));
    exigir(!existente, `Ya existe un producto "${existente ? existente.nombre : ''}" en ${datos.moneda}`);

    if (datos.id) {
      const p = api.producto(datos.id);
      exigir(p, 'El producto no existe');
      if (p.moneda !== datos.moneda) {
        const movimientos = ['compras', 'entregas', 'ventas', 'devoluciones', 'mermas']
          .some(col => api.state[col].some(r => activo(r) && (r.productoId === p.id || (r.items || []).some(it => it.productoId === p.id))));
        exigir(!movimientos, 'Ya tiene movimientos: la moneda no se puede cambiar');
      }
      p.nombre = nombre;
      p.moneda = datos.moneda;
      p.precioDuenoC = precioDuenoC;
      p.precioPuntoC = precioPuntoC;
      p.costoPromC = costoPromC;
      if (datos.nota !== undefined) p.nota = String(datos.nota || '').trim();
      p.actualizado = t;
      registrarOperacion('producto.editar', `Producto actualizado: ${nombre}`);
      guardarCambio();
      return p;
    }

    const p = {
      id: uid('prod'), nombre, moneda: datos.moneda,
      costoPromC, precioDuenoC, precioPuntoC,
      nota: String(datos.nota || '').trim(), creado: t, actualizado: t
    };
    api.state.productos.push(p);
    registrarOperacion('producto.crear', `Producto creado: ${nombre}`);
    guardarCambio();
    return p;
  };

  api.borrarProducto = id => {
    const p = api.producto(id);
    exigir(p, 'El producto no existe');
    const tieneMov = ['compras', 'entregas', 'ventas', 'devoluciones', 'mermas']
      .some(col => api.state[col].some(r => r.productoId === id || (r.items || []).some(it => it.productoId === id)));
    exigir(!tieneMov, 'Tiene movimientos registrados: no se puede eliminar');
    api.state.productos = api.state.productos.filter(x => x.id !== id);
    registrarOperacion('producto.borrar', `Producto eliminado: ${p.nombre}`);
    guardarCambio();
    return true;
  };

  /* ---------- Puntos ---------- */

  api.guardarPunto = datos => {
    const t = ahora();
    const nombre = String(datos.nombre ?? '').trim();
    exigir(nombre, 'Ponle un nombre al punto de venta');
    const frecuenciaDias = datos.frecuenciaDias === undefined || datos.frecuenciaDias === '' ? 7 : Number(datos.frecuenciaDias);
    exigir(Number.isInteger(frecuenciaDias) && frecuenciaDias >= 1, 'La frecuencia de visita debe ser de 1 día o más');

    if (datos.id) {
      const p = api.punto(datos.id);
      exigir(p, 'El punto de venta no existe');
      p.nombre = nombre;
      p.direccion = String(datos.direccion ?? p.direccion ?? '').trim();
      p.contacto = String(datos.contacto ?? p.contacto ?? '').trim();
      p.frecuenciaDias = frecuenciaDias;
      p.nota = String(datos.nota ?? p.nota ?? '').trim();
      p.actualizado = t;
      registrarOperacion('punto.editar', `Punto actualizado: ${nombre}`);
      guardarCambio();
      return p;
    }
    const p = {
      id: uid('pto'), nombre, direccion: String(datos.direccion || '').trim(), contacto: String(datos.contacto || '').trim(),
      frecuenciaDias, nota: String(datos.nota || '').trim(), creado: t, actualizado: t
    };
    api.state.puntos.push(p);
    registrarOperacion('punto.crear', `Punto creado: ${nombre}`);
    guardarCambio();
    return p;
  };

  /* ---------- Compras ---------- */

  api.registrarCompra = datos => {
    const t = ahora();
    const p = api.producto(datos.productoId);
    exigir(p, 'Elige un producto');
    const cantidad = Number(datos.cantidad);
    exigir(Number.isInteger(cantidad) && cantidad >= 1, 'Las unidades deben ser un número entero mayor que 0');
    const costoUnitC = datos.costoUnitC;
    exigir(numEnt(costoUnitC) && Number.isSafeInteger(costoUnitC), 'Escribe el costo por unidad');
    const fecha = datos.fecha ? fechaValida(datos.fecha) : hoyISO();

    const stock = api.stockProducto(p.id);
    const previas = Math.max(0, stock.total);
    const promedio = previas + cantidad > 0 ? Math.round((p.costoPromC * previas + costoUnitC * cantidad) / (previas + cantidad)) : costoUnitC;
    const compra = {
      id: uid('c'), fecha, productoId: p.id, cantidad, costoUnitC,
      nota: String(datos.nota || '').trim(), creado: t, actualizado: t
    };
    api.state.compras.push(compra);
    p.costoPromC = promedio;
    p.actualizado = t;
    registrarOperacion('compra.registrar', `Compra: ${p.nombre} · ${cantidad} uds`);
    guardarCambio();
    return compra;
  };

  /* ---------- Entregas ---------- */

  api.registrarEntrega = datos => {
    const t = ahora();
    const punto = api.punto(datos.puntoId);
    exigir(punto, 'Elige un punto de venta');
    const items = Array.isArray(datos.items) ? datos.items : [];
    const limpios = [];
    for (const it of items) {
      const cantidad = Number(it.cantidad) || 0;
      if (!(cantidad > 0)) continue;
      exigir(Number.isInteger(cantidad), 'Las cantidades deben ser enteras');
      const p = api.producto(it.productoId);
      exigir(p, 'Producto inexistente');
      const stock = api.stockProducto(p.id);
      exigir(stock.almacen >= cantidad, `No hay suficientes unidades de "${p.nombre}" en tu almacén (tienes ${stock.almacen})`);
      limpios.push({ productoId: p.id, cantidad });
    }
    exigir(limpios.length > 0, 'Marca al menos un producto para entregar');
    const entrega = {
      id: uid('e'), fecha: datos.fecha ? fechaValida(datos.fecha) : hoyISO(), puntoId: punto.id, items: limpios,
      nota: String(datos.nota || '').trim(), creado: t, actualizado: t
    };
    api.state.entregas.push(entrega);
    registrarOperacion('entrega.registrar', `Entrega a ${punto.nombre}: ${limpios.length} producto(s)`);
    guardarCambio();
    return entrega;
  };

  /* ---------- Ventas ---------- */

  api.registrarVenta = datos => {
    const t = ahora();
    const p = api.producto(datos.productoId);
    exigir(p, 'Elige un producto');
    const punto = api.punto(datos.puntoId);
    exigir(punto, 'Elige un punto de venta');
    const cantidad = Number(datos.cantidad);
    exigir(Number.isInteger(cantidad) && cantidad >= 1, 'Las unidades deben ser un número entero mayor que 0');
    const disponible = api.stockEnPunto(punto.id, p.id);
    exigir(cantidad <= disponible, `No hay suficientes unidades en ${punto.nombre}: quedan ${disponible}`);

    const precioDuenoC = datos.precioDuenoC ?? p.precioDuenoC;
    const precioPuntoC = datos.precioPuntoC ?? p.precioPuntoC;
    const costoUnitC = datos.costoUnitC ?? p.costoPromC;
    exigir(numEnt(precioDuenoC) && precioDuenoC > 0, 'El precio no es válido');
    exigir(numEnt(precioPuntoC) && precioPuntoC >= 0, 'El precio del punto no es válido');
    exigir(numEnt(costoUnitC), 'El costo no es válido');

    const venta = {
      id: uid('v'), fecha: datos.fecha ? fechaValida(datos.fecha) : hoyISO(), puntoId: punto.id,
      productoId: p.id, nombre: p.nombre, moneda: p.moneda, cantidad,
      precioDuenoC, precioPuntoC, costoUnitC,
      visitaId: datos.visitaId || null, nota: String(datos.nota || '').trim(),
      origen: datos.origen || 'dueno', creado: t, actualizado: t
    };
    api.state.ventas.push(venta);
    registrarOperacion('venta.registrar', `Venta: ${p.nombre} · ${cantidad} uds en ${punto.nombre}`);
    guardarCambio();
    return venta;
  };

  /* ---------- Devoluciones, pagos, gastos, mermas ---------- */

  api.registrarDevolucion = datos => {
    const t = ahora();
    const p = api.producto(datos.productoId);
    exigir(p, 'Elige un producto');
    const punto = api.punto(datos.puntoId);
    exigir(punto, 'Elige un punto de venta');
    const cantidad = Number(datos.cantidad);
    exigir(Number.isInteger(cantidad) && cantidad >= 1, 'Las unidades deben ser un número entero mayor que 0');
    const disponible = api.stockEnPunto(punto.id, p.id);
    exigir(cantidad <= disponible, `En ${punto.nombre} solo hay ${disponible} uds de "${p.nombre}"`);
    const d = {
      id: uid('dev'), fecha: datos.fecha ? fechaValida(datos.fecha) : hoyISO(), puntoId: punto.id, productoId: p.id,
      cantidad, motivo: String(datos.motivo || '').trim(), visitaId: datos.visitaId || null,
      creado: t, actualizado: t
    };
    api.state.devoluciones.push(d);
    registrarOperacion('devolucion.registrar', `Devolución: ${p.nombre} · ${cantidad} uds de ${punto.nombre}`);
    guardarCambio();
    return d;
  };

  api.registrarPago = datos => {
    const t = ahora();
    const punto = api.punto(datos.puntoId);
    exigir(punto, 'Elige un punto de venta');
    exigir(esMoneda(datos.moneda), 'Elige una moneda');
    const montoC = datos.montoC;
    exigir(numEnt(montoC) && montoC > 0, 'Escribe un monto mayor que 0');
    const pago = {
      id: uid('p'), fecha: datos.fecha ? fechaValida(datos.fecha) : hoyISO(), puntoId: punto.id, moneda: datos.moneda,
      montoC, nota: String(datos.nota || '').trim(), visitaId: datos.visitaId || null,
      creado: t, actualizado: t
    };
    api.state.pagos.push(pago);
    registrarOperacion('pago.registrar', `Cobro: ${punto.nombre} · ${montoC / 100} ${datos.moneda}`);
    guardarCambio();
    return pago;
  };

  api.registrarGasto = datos => {
    const t = ahora();
    exigir(esMoneda(datos.moneda), 'Elige una moneda');
    const montoC = datos.montoC;
    exigir(numEnt(montoC) && montoC > 0, 'Escribe un monto mayor que 0');
    if (datos.puntoId) exigir(api.punto(datos.puntoId), 'El punto no existe');
    const g = {
      id: uid('g'), fecha: datos.fecha ? fechaValida(datos.fecha) : hoyISO(), moneda: datos.moneda, montoC,
      categoria: String(datos.categoria || 'otro').trim() || 'otro',
      puntoId: datos.puntoId || null, nota: String(datos.nota || '').trim(),
      creado: t, actualizado: t
    };
    api.state.gastos.push(g);
    registrarOperacion('gasto.registrar', `Gasto: ${g.categoria} · ${montoC / 100} ${datos.moneda}`);
    guardarCambio();
    return g;
  };

  api.registrarMerma = datos => {
    const t = ahora();
    const p = api.producto(datos.productoId);
    exigir(p, 'Elige un producto');
    const cantidad = Number(datos.cantidad);
    exigir(Number.isInteger(cantidad) && cantidad >= 1, 'Las unidades deben ser un número entero mayor que 0');
    if (datos.puntoId) exigir(api.punto(datos.puntoId), 'El punto no existe');
    const disponible = datos.puntoId ? api.stockEnPunto(datos.puntoId, p.id) : api.stockProducto(p.id).almacen;
    exigir(cantidad <= disponible, `Solo hay ${disponible} uds disponibles de "${p.nombre}"`);
    const m = {
      id: uid('m'), fecha: datos.fecha ? fechaValida(datos.fecha) : hoyISO(), puntoId: datos.puntoId || null, productoId: p.id,
      cantidad, motivo: String(datos.motivo || '').trim(), costoUnitC: p.costoPromC,
      creado: t, actualizado: t
    };
    api.state.mermas.push(m);
    registrarOperacion('merma.registrar', `Merma: ${p.nombre} · ${cantidad} uds`);
    guardarCambio();
    return m;
  };

  /* ---------- Visitas ---------- */

  function anularVisitaInterna(id, motivo, t) {
    const v = api.state.visitas.find(x => x.id === id);
    if (!v) throw new Error('La visita no existe');
    if (v.anulada) throw new Error('La visita ya está anulada');
    v.anulada = true;
    v.motivoAnulacion = motivo || '';
    v.actualizado = t;
    for (const col of ['ventas', 'devoluciones', 'pagos']) {
      for (const r of api.state[col]) {
        if (r.visitaId === id && !r.anulada) {
          r.anulada = true;
          r.motivoAnulacion = motivo || '';
          r.actualizado = t;
        }
      }
    }
    return v;
  }

  // lineas: [{ productoId, vendidas, devueltas }]
  // pagos: { USD: centavos, CUP: centavos }  (0 u omitido = sin pago)
  api.registrarVisita = datos => {
    const respaldo = JSON.stringify(api.state);
    const t = ahora();
    try {
      const punto = api.punto(datos.puntoId);
      exigir(punto, 'Elige un punto de venta');
      const fecha = datos.fecha ? fechaValida(datos.fecha) : hoyISO();

      if (datos.reemplazaA) anularVisitaInterna(datos.reemplazaA, 'Corregida por una visita nueva', t);

      const lineas = Array.isArray(datos.lineas) ? datos.lineas : [];
      const porProducto = new Map();
      for (const l of lineas) {
        const pid = l.productoId;
        const p = api.producto(pid);
        exigir(p, 'Producto inexistente en la visita');
        const vendidas = Number(l.vendidas) || 0;
        const devueltas = Number(l.devueltas) || 0;
        exigir(Number.isInteger(vendidas) && vendidas >= 0, 'Las unidades vendidas deben ser enteras');
        exigir(Number.isInteger(devueltas) && devueltas >= 0, 'Las unidades devueltas deben ser enteras');
        const acc = porProducto.get(pid) || { productoId: pid, vendidas: 0, devueltas: 0 };
        acc.vendidas += vendidas;
        acc.devueltas += devueltas;
        porProducto.set(pid, acc);
      }
      for (const acc of porProducto.values()) {
        const p = api.producto(acc.productoId);
        const disponible = api.stockEnPunto(punto.id, acc.productoId);
        const total = acc.vendidas + acc.devueltas;
        exigir(total <= disponible, `En ${punto.nombre} solo hay ${disponible} uds de "${p.nombre}" (intentas ${total})`);
      }

      const pagos = datos.pagos && typeof datos.pagos === 'object' ? datos.pagos : {};
      for (const [m, monto] of Object.entries(pagos)) {
        if (!monto) continue;
        exigir(esMoneda(m), 'Moneda de pago no válida');
        exigir(Number.isSafeInteger(monto) && monto > 0, 'El monto pagado no es válido');
      }

      const visita = {
        id: uid('vis'), fecha, puntoId: punto.id, nota: String(datos.nota || '').trim(),
        reemplazaA: datos.reemplazaA || null, creado: t, actualizado: t
      };
      api.state.visitas.push(visita);

      for (const acc of porProducto.values()) {
        if (acc.vendidas > 0) {
          const p = api.producto(acc.productoId);
          api.state.ventas.push({
            id: uid('v'), fecha, puntoId: punto.id, visitaId: visita.id,
            productoId: p.id, nombre: p.nombre, moneda: p.moneda, cantidad: acc.vendidas,
            precioDuenoC: p.precioDuenoC, precioPuntoC: p.precioPuntoC, costoUnitC: p.costoPromC,
            nota: '', origen: 'visita', creado: t, actualizado: t
          });
        }
        if (acc.devueltas > 0) {
          api.state.devoluciones.push({
            id: uid('dev'), fecha, puntoId: punto.id, visitaId: visita.id,
            productoId: acc.productoId, cantidad: acc.devueltas, motivo: 'Devolución en visita',
            creado: t, actualizado: t
          });
        }
      }
      for (const [m, monto] of Object.entries(pagos)) {
        if (!monto) continue;
        api.state.pagos.push({
          id: uid('p'), fecha, puntoId: punto.id, visitaId: visita.id, moneda: m, montoC: monto,
          nota: 'Pago de la visita', creado: t, actualizado: t
        });
      }
      if (datos.reemplazaA) {
        const vieja = api.state.visitas.find(x => x.id === datos.reemplazaA);
        if (vieja) vieja.reemplazadaPor = visita.id;
      }
      registrarOperacion('visita.registrar', `Visita guardada en ${punto.nombre}`);
      guardarCambio();
      return visita;
    } catch (e) {
      api.state = JSON.parse(respaldo);
      throw e;
    }
  };

  api.anularVisita = (id, motivo) => {
    const t = ahora();
    const v = anularVisitaInterna(id, motivo, t);
    registrarOperacion('visita.anular', `Visita anulada del ${v.fecha}`);
    guardarCambio();
    return v;
  };

  api.anular = (tipo, id, motivo) => {
    const mapa = { venta: 'ventas', pago: 'pagos', gasto: 'gastos', merma: 'mermas', devolucion: 'devoluciones' };
    const col = mapa[tipo];
    exigir(col, 'Tipo de registro no anulable');
    const r = api.state[col].find(x => x.id === id);
    exigir(r, 'El registro no existe');
    if (r.anulada) throw new Error('Ya está anulado');
    r.anulada = true;
    r.motivoAnulacion = motivo || '';
    r.actualizado = ahora();
    const errores = api.invariantes();
    if (errores.length) {
      r.anulada = false;
      delete r.motivoAnulacion;
      throw new Error('No se puede anular: dejaría el inventario en negativo');
    }
    registrarOperacion('anular', `${tipo} anulada: ${id}`);
    guardarCambio();
    return r;
  };

  /* ---------- Invariantes ---------- */

  api.invariantes = () => {
    const errores = [];
    for (const p of api.state.productos) {
      const s = api.stockProducto(p.id);
      if (s.almacen < 0) errores.push(`${p.nombre}: almacén negativo (${s.almacen})`);
      if (s.enPunto < 0) errores.push(`${p.nombre}: en puntos negativo (${s.enPunto})`);
      for (const [pid, c] of Object.entries(s.porPunto)) if (c < 0) errores.push(`${p.nombre}: negativo en punto (${c})`);
      if (!numEnt(p.costoPromC) || !numEnt(p.precioDuenoC) || !numEnt(p.precioPuntoC)) errores.push(`${p.nombre}: importes no válidos`);
    }
    for (const v of api.state.ventas) if (activo(v)) {
      if (!numEnt(v.cantidad) || !numEnt(v.precioDuenoC) || !numEnt(v.costoUnitC)) errores.push(`Venta ${v.id}: datos no válidos`);
    }
    return errores;
  };

  /* ---------- Validación de copias ---------- */

  api.validarEstado = estado => {
    const errores = [];
    if (!estado || typeof estado !== 'object') return ['El estado no es un objeto'];
    if (!Array.isArray(estado.productos)) errores.push('Falta la lista de productos');
    if (!Array.isArray(estado.visitas)) errores.push('Falta la lista de visitas');
    const ids = new Set();
    for (const col of COLECCIONES) {
      if (!Array.isArray(estado[col])) continue;
      for (const r of estado[col]) {
        if (!r || !esTextoId(r.id)) errores.push(`${col}: registro sin id`);
        else {
          if (ids.has(col + ':' + r.id)) errores.push(`${col}: id duplicado ${r.id}`);
          ids.add(col + ':' + r.id);
        }
      }
    }
    for (const p of estado.productos || []) {
      if (!String(p.nombre || '').trim()) errores.push('Producto sin nombre');
      if (!esMoneda(p.moneda)) errores.push(`Producto ${p.nombre || ''}: moneda no válida`);
      for (const campo of ['costoPromC', 'precioDuenoC', 'precioPuntoC']) {
        if (!Number.isSafeInteger(p[campo]) || p[campo] < 0) errores.push(`Producto ${p.nombre || ''}: ${campo} no válido`);
      }
    }
    const puntos = new Set((estado.puntos || []).map(p => p.id));
    for (const v of estado.ventas || []) {
      if (!puntos.has(v.puntoId)) errores.push(`Venta ${v.id}: punto inexistente`);
      if (!(estado.productos || []).some(p => p.id === v.productoId)) errores.push(`Venta ${v.id}: producto inexistente`);
      if (!Number.isInteger(v.cantidad) || v.cantidad < 1) errores.push(`Venta ${v.id}: cantidad no válida`);
      if (!Number.isSafeInteger(v.precioDuenoC) || v.precioDuenoC < 0) errores.push(`Venta ${v.id}: precio no válido`);
    }
    for (const p of estado.pagos || []) {
      if (!puntos.has(p.puntoId)) errores.push(`Pago ${p.id}: punto inexistente`);
      if (!esMoneda(p.moneda)) errores.push(`Pago ${p.id}: moneda no válida`);
      if (!Number.isSafeInteger(p.montoC) || p.montoC <= 0) errores.push(`Pago ${p.id}: monto no válido`);
    }
    for (const g of estado.gastos || []) {
      if (!esMoneda(g.moneda)) errores.push(`Gasto ${g.id}: moneda no válida`);
      if (!Number.isSafeInteger(g.montoC) || g.montoC <= 0) errores.push(`Gasto ${g.id}: monto no válido`);
    }
    for (const c of estado.compras || []) {
      if (!Number.isInteger(c.cantidad) || c.cantidad < 1) errores.push(`Compra ${c.id}: cantidad no válida`);
      if (!Number.isSafeInteger(c.costoUnitC) || c.costoUnitC < 0) errores.push(`Compra ${c.id}: costo no válido`);
    }
    for (const e of estado.entregas || []) {
      if (!puntos.has(e.puntoId)) errores.push(`Entrega ${e.id}: punto inexistente`);
      for (const it of e.items || []) {
        if (!(estado.productos || []).some(p => p.id === it.productoId)) errores.push(`Entrega ${e.id}: producto inexistente`);
        if (!Number.isInteger(it.cantidad) || it.cantidad < 1) errores.push(`Entrega ${e.id}: cantidad no válida`);
      }
    }
    return errores;
  };

  api.cifrasEstado = estado => {
    const ventas = (estado.ventas || []).filter(activo);
    const pagos = (estado.pagos || []).filter(activo);
    const gastos = (estado.gastos || []).filter(activo);
    const por = {};
    for (const m of MONEDAS) {
      const v = ventas.filter(x => x.moneda === m).reduce((s, x) => s + Calc.importePorCantidad(x.precioDuenoC, x.cantidad), 0);
      const p = pagos.filter(x => x.moneda === m).reduce((s, x) => s + x.montoC, 0);
      const g = gastos.filter(x => x.moneda === m).reduce((s, x) => s + x.montoC, 0);
      if (v || p || g) por[m] = { ventasC: v, pagosC: p, deudaC: v - p, gastosC: g };
    }
    return {
      productos: (estado.productos || []).length, puntos: (estado.puntos || []).length,
      visitas: (estado.visitas || []).length, ventas: ventas.length,
      pagos: pagos.length, gastos: gastos.length, porMoneda: por
    };
  };

  /* ---------- Exportar / importar ---------- */

  api.exportar = () =>
    JSON.stringify({ app: 'cuadre', exportado: new Date().toISOString(), ...api.state }, null, 2);

  function preparar(texto) {
    let d;
    try {
      d = typeof texto === 'string' ? JSON.parse(texto) : texto;
    } catch (e) {
      throw new Error('El archivo no es un JSON válido');
    }
    if (!d || typeof d !== 'object' || !Array.isArray(d.productos) || !Array.isArray(d.visitas)) {
      throw new Error('El archivo no es una copia válida de Cuadre');
    }
    const declarada = Number(d.version);
    if (declarada && declarada > VERSION) throw new Error('La copia viene de una versión más nueva de Cuadre');
    const estado = normalizar(d);
    const errores = api.validarEstado(estado);
    if (errores.length) throw new Error('La copia tiene datos inválidos: ' + errores[0]);
    return estado;
  }

  api.analizarCopia = texto => {
    try {
      const estado = preparar(texto);
      return { ok: true, cifras: api.cifrasEstado(estado), estado };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  };

  api.importar = texto => {
    const estado = preparar(texto);
    api.state = estado;
    registrarOperacion('importar', 'Copia restaurada');
    guardarCambio();
    return true;
  };

  api.reiniciar = () => {
    api.state = fresh();
    guardarCambio();
    return api.state;
  };

  /* ---------- Fusión entre dispositivos ---------- */

  function fusionarColeccion(local, remota) {
    const mapa = new Map();
    let anadidos = 0, actualizados = 0;
    for (const r of local || []) mapa.set(r.id, r);
    for (const r of remota || []) {
      const actual = mapa.get(r.id);
      if (!actual) {
        mapa.set(r.id, { ...r });
        anadidos++;
      } else if ((Number(r.actualizado) || 0) > (Number(actual.actualizado) || 0)) {
        mapa.set(r.id, { ...r });
        actualizados++;
      }
    }
    return { lista: [...mapa.values()], anadidos, actualizados };
  }

  api.fusionarEstado = remoto => {
    const nuevo = normalizarV2(remoto);
    const res = { anadidos: 0, actualizados: 0 };
    for (const col of COLECCIONES) {
      const m = fusionarColeccion(api.state[col], nuevo[col]);
      api.state[col] = m.lista;
      res.anadidos += m.anadidos;
      res.actualizados += m.actualizados;
    }
    const ops = fusionarColeccion(api.state.operaciones, nuevo.operaciones || []);
    api.state.operaciones = ops.lista.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    res.anadidos += ops.anadidos;
    api.state.settings.ultimaSync = new Date().toISOString();
    if (nuevo.settings && nuevo.settings.ultimaCopia && (!api.state.settings.ultimaCopia || nuevo.settings.ultimaCopia > api.state.settings.ultimaCopia)) {
      api.state.settings.ultimaCopia = nuevo.settings.ultimaCopia;
    }
    registrarOperacion('fusionar', `Paquete fusionado: +${res.anadidos} registros nuevos`);
    guardarCambio();
    res.conflictos = api.invariantes();
    return res;
  };

  api.importarSincronizacion = texto => {
    let d;
    try { d = typeof texto === 'string' ? JSON.parse(texto) : texto; } catch (e) { throw new Error('El archivo no es un JSON válido'); }
    if (!d || typeof d !== 'object') throw new Error('El paquete no es válido');
    const estado = esV1(d) ? migrarV1(d) : normalizarV2(d.state || d);
    return api.fusionarEstado(estado);
  };

  api.exportarSincronizacion = () => api.exportar();

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();

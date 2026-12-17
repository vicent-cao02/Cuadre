/* Cuadre v2 — pantallas e interacción. */
(() => {
  'use strict';

  const S = Store;
  const C = Calculations;
  S.load();

  /* ---------- Utilidades ---------- */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = s =>
    String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const norm = s =>
    String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const r1 = n => Math.round(n * 10) / 10;
  const r2 = n => Math.round(n * 100) / 100;
  const pct = n => (Number.isFinite(n) ? `${r1(n).toLocaleString('en-US')}%` : '—');
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const NOMBRE_MONEDA = { USD: 'Dólares', CUP: 'Pesos' };
  const MONEDAS = S.MONEDAS;

  const hoy = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  };
  const fechaCorta = iso => {
    const d = new Date(String(iso || '') + 'T12:00:00');
    return Number.isNaN(d.getTime()) ? String(iso || '') : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const nombreMes = (ym, corto = false) => {
    const d = new Date(ym + '-15T12:00:00');
    if (Number.isNaN(d.getTime())) return ym;
    return d.toLocaleDateString('es-ES', corto ? { month: 'short' } : { month: 'long', year: 'numeric' }).replace('.', '');
  };
  const diasDesde = iso => {
    const d = new Date(String(iso || '') + 'T12:00:00');
    if (Number.isNaN(d.getTime())) return null;
    return Math.floor((Date.now() - d.getTime()) / 864e5);
  };
  const fechaHora = iso => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  };

  function money(centimos, cur = 'USD') {
    const v = Math.round(Number(centimos) || 0);
    const abs = Math.abs(v) / 100;
    const txt = abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (cur === 'CUP') return (v < 0 ? '-' : '') + txt + ' CUP';
    return (v < 0 ? '-$' : '$') + txt;
  }
  const signed = (centimos, cur) => (centimos > 0 ? '+' : '') + money(centimos, cur);

  function importeDesdeInput(valor) {
    const n = C.parseImporte(valor);
    if (!Number.isFinite(n)) return NaN;
    return Math.round(n * 100);
  }
  function enteroDesdeInput(valor) {
    const n = Number(String(valor ?? '').replace(',', '.'));
    return Number.isFinite(n) ? Math.floor(n) : NaN;
  }

  function aplicarTema() {
    const t = S.state.settings.tema || 'auto';
    if (t === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  }

  function toast(msg, accion = null) {
    const t = $('#toast');
    t.textContent = msg;
    if (accion) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = accion.texto;
      btn.addEventListener('click', accion.onClick);
      t.appendChild(btn);
    }
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2800);
  }

  /* ---------- Hojas modales accesibles ---------- */

  let ultimoFoco = null;

  function openSheet(html, mount) {
    const panel = $('#sheet .sheet-panel');
    if (!panel) return;
    if (!ultimoFoco) ultimoFoco = document.activeElement;
    panel.innerHTML = html;
    panel.setAttribute('tabindex', '-1');
    $('#sheet').classList.remove('hidden');
    document.body.classList.add('noscroll');
    panel.scrollTop = 0;
    if (mount) mount(panel);
    requestAnimationFrame(() => {
      $$('input[type="date"]', panel).forEach(input => input.max = hoy());
      const first = panel.querySelector('input:not([type="hidden"]):not([disabled]), select, textarea, button');
      if (first) first.focus({ preventScroll: true });
      else panel.focus({ preventScroll: true });
    });
  }

  function closeSheet() {
    const sheet = $('#sheet');
    if (!sheet || sheet.classList.contains('hidden')) return;
    sheet.classList.add('hidden');
    document.body.classList.remove('noscroll');
    const panel = $('#sheet .sheet-panel');
    if (panel) panel.innerHTML = '';
    if (ultimoFoco && typeof ultimoFoco.focus === 'function') {
      try { ultimoFoco.focus({ preventScroll: true }); } catch (_) {}
    }
    ultimoFoco = null;
  }

  const sheetHead = titulo =>
    `<div class="sheet-head"><h2 id="sheet-title">${titulo}</h2><button type="button" class="icon-btn" data-action="close" aria-label="Cerrar">✕</button></div>`;

  function errorForm(panel, e) {
    const el = panel.querySelector('.form-error');
    if (el) {
      el.textContent = e && e.message ? e.message : String(e);
      el.hidden = false;
    }
    toast(e && e.message ? e.message : 'No se pudo guardar');
  }

  /* ---------- Navegación ---------- */

  const ui = {
    tab: 'resumen',
    mon: null,
    puntoVer: null,
    movFiltro: 'todo',
    prodBuscar: '',
    calc: { moneda: 'USD', costo: '', margen: '20', precio: '', punto: '', cant: '' }
  };

  const TITULOS = {
    resumen: 'Resumen',
    puntos: 'Puntos de venta',
    punto: 'Punto de venta',
    registrar: 'Registrar',
    movimientos: 'Movimientos',
    productos: 'Productos',
    precios: 'Calcular precio',
    mas: 'Más'
  };

  function go(tab) {
    ui.tab = tab;
    if (tab !== 'punto') ui.puntoVer = null;
    closeSheet();
    render();
    window.scrollTo(0, 0);
  }

  function abrirPunto(id) {
    ui.puntoVer = id;
    ui.tab = 'punto';
    closeSheet();
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    const modoPunto = S.state.settings.modo === 'punto';
    document.body.classList.toggle('modo-punto', modoPunto);
    if (S.errorCarga) {
      $('#title').textContent = 'Cuadre';
      $('#view').innerHTML = `<section class="alert bad">
        <b>No se pudieron leer los datos guardados</b>
        <p>${esc(S.errorCarga.message || String(S.errorCarga))}. No se ha sobrescrito nada.</p>
        <p class="small">Descarga los datos crudos para guardarlos antes de seguir.</p>
        <button class="btn small" data-action="descargar-crudo">Descargar datos crudos</button>
      </section>`;
      return;
    }
    if (modoPunto) {
      $('#title').textContent = 'Punto de venta';
      $$('.tabbar button').forEach(b => b.classList.remove('active'));
      $('#view').innerHTML = avisoGuardado() + vPuntoVenta();
      return;
    }

    const vistas = {
      resumen: vResumen, puntos: vPuntos, punto: vPunto, registrar: vRegistrar,
      movimientos: vMovimientos, productos: vProductos, precios: vPrecios, mas: vMas
    };
    if (!vistas[ui.tab]) ui.tab = 'resumen';
    let titulo = TITULOS[ui.tab] || 'Cuadre';
    if (ui.tab === 'punto') {
      const p = S.punto(ui.puntoVer);
      if (!p) { ui.tab = 'puntos'; ui.puntoVer = null; }
      else titulo = p.nombre;
    }
    $('#title').textContent = titulo;
    const activo = ui.tab === 'punto' ? 'puntos' : (ui.tab === 'productos' || ui.tab === 'precios') ? 'mas' : ui.tab;
    $$('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === activo));
    $('#view').innerHTML = avisoGuardado() + vistas[ui.tab]();
    if (ui.tab === 'precios') bindPrecios();
    if (ui.tab === 'productos') bindBuscarProductos();
    if (ui.tab === 'movimientos') bindBuscarMovimientos();
  }

  function avisoGuardado() {
    if (!S.ultimoErrorGuardado) return '';
    return `<div class="alert bad" role="alert"><b>No se pudo guardar en este teléfono</b>
      <p>El almacenamiento está lleno o bloqueado. Puedes exportar una copia de tus datos desde Ajustes.</p></div>`;
  }

  function estadoConexion() {
    const online = navigator.onLine !== false;
    return `<div class="connbar ${online ? 'on' : 'off'}"><i></i>${online ? 'En línea' : 'Sin conexión'}
      <span>·</span> <span>Los datos se guardan en este teléfono</span>
      <span class="conn-sync">${S.state.settings.ultimaSync ? 'Sincronizado ' + fechaHora(S.state.settings.ultimaSync) : 'Sin sincronizar con otros dispositivos'}</span></div>`;
  }

  /* ---------- Resumen ---------- */

  function avisoCopia() {
    const st = S.state.settings;
    if (!S.state.productos.length) return '';
    if (st.ultimaCopia && diasDesde(st.ultimaCopia) < 14) return '';
    const dias = st.ultimaCopia ? diasDesde(st.ultimaCopia) : null;
    return `<div class="notice">
      <div><b>Haz una copia de seguridad</b><br><span>${
        st.ultimaCopia ? `La última fue hace ${dias} días.` : 'Los datos solo están en este móvil.'
      }</span></div>
      <button class="btn small" data-action="copia">Copiar</button>
    </div>`;
  }

  function vBienvenida() {
    return `<section class="empty">
      <div class="empty-art" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/></svg>
      </div>
      <h2>Empecemos</h2>
      <p>Registra tu primer producto con su costo, tu precio y el precio del punto de venta. Después podrás comprar mercancía, entregarla y anotar las ventas.</p>
      <button class="btn primary block" data-action="nuevo-producto">Añadir mi primer producto</button>
      <button class="btn ghost block" data-action="go" data-tab="precios">Calcular un precio de venta</button>
    </section>
    ${estadoConexion()}`;
  }

  function primerosPasos() {
    const hayProducto = S.state.productos.length > 0;
    const hayCompra = S.state.compras.some(r => !r.anulada);
    const hayEntrega = S.state.entregas.some(r => !r.anulada);
    const hayVisita = S.state.visitas.some(r => !r.anulada);
    if (hayVisita || !hayProducto) return '';
    const paso = (ok, txt) => `<li class="${ok ? 'done' : ''}"><i>${ok ? '✓' : ''}</i><span>${txt}</span></li>`;
    const accion = !hayCompra
      ? '<button class="btn small primary" data-action="abrir-compra">Registrar compra</button>'
      : !hayEntrega
        ? '<button class="btn small primary" data-action="abrir-entrega">Entregar mercancía</button>'
        : '<button class="btn small primary" data-action="nueva-visita">Crear primera visita</button>';
    return `<section class="card onboarding">
      <h3>Primeros pasos</h3>
      <ol class="steps">
        ${paso(hayProducto, 'Crea tus productos con tus dos precios')}
        ${paso(hayCompra, 'Registra una compra: añade unidades a tu almacén')}
        ${paso(hayEntrega, 'Entrega mercancía a un punto de venta')}
        ${paso(hayVisita, 'Anota la primera visita: ventas, devoluciones y cobro')}
      </ol>
      ${accion}
    </section>`;
  }

  function vResumen() {
    if (!S.state.productos.length) return vBienvenida();

    const usadasBase = S.monedasUsadas();
    const usadas = usadasBase.length ? usadasBase : ['USD'];
    if (!usadas.includes(ui.mon)) ui.mon = usadas[0];
    const M = ui.mon;
    const m$ = c => money(c, M);
    const g = S.resumenGlobal().porMoneda[M];
    const deuda = g.deudaC;

    let html = avisoCopia() + estadoConexion();
    if (usadas.length > 1) {
      html += `<div class="seg mon" role="group" aria-label="Ver cuentas en">${usadas.map(m =>
        `<button type="button" class="${m === M ? 'on' : ''}" data-action="ver-moneda" data-m="${m}">${NOMBRE_MONEDA[m]} (${m})</button>`).join('')}</div>`;
    }
    html += primerosPasos();
    html += `<section class="card hero">
      <p class="eyebrow">${deuda >= 0 ? 'Por cobrar · te deben' : 'Saldo a tu favor'}</p>
      <p class="hero-num">${m$(Math.abs(deuda))}</p>
      <p class="muted small">${deuda >= 0
        ? `Has vendido ${m$(g.ventasC)} y te han pagado ${m$(g.pagosC)}.`
        : `Te han pagado ${m$(g.pagosC)} por ${m$(g.ventasC)} en ventas.`}</p>
      <div class="legend boxed">
        <div><i class="dot inv"></i>Vendido a mi precio<strong>${m$(g.ventasC)}</strong></div>
        <div><i class="dot gan"></i>Cobrado<strong>${m$(g.pagosC)}</strong></div>
      </div>
    </section>`;

    html += `<section class="grid2">
      ${stat('Mercancía en puntos', m$(g.mercanciaPuntoC), `A tu precio · costo ${m$(g.mercanciaPuntoCostoC)}`)}
      ${stat('En mi almacén', m$(g.almacenCostoC), 'Valor a costo')}
      ${stat('Ganancia bruta', m$(g.gananciaBrutaC), 'Ventas − costo de lo vendido', 'gan')}
      ${stat('Ganancia neta', m$(g.gananciaNetaC), `Después de ${m$(g.gastosC)} de gastos`, 'gan')}
    </section>`;

    html += `<section class="card">
      <h3>Cómo va el dinero</h3>
      <dl class="account">
        <div><dt>Ventas a mi precio</dt><dd>${m$(g.ventasC)}</dd></div>
        <div class="sub"><dt>− Costo de lo vendido</dt><dd>−${m$(g.costoVentasC)}</dd></div>
        <div class="total"><dt>= Ganancia bruta</dt><dd>${m$(g.gananciaBrutaC)}</dd></div>
        <div class="sub"><dt>− Gastos</dt><dd>−${m$(g.gastosC)}</dd></div>
        <div class="total"><dt>= Ganancia neta</dt><dd>${m$(g.gananciaNetaC)}</dd></div>
        <div class="sub"><dt>Cobrado</dt><dd>${m$(g.pagosC)}</dd></div>
        <div class="total"><dt>Por cobrar</dt><dd>${m$(g.deudaC)}</dd></div>
      </dl>
      <p class="muted small">Unidades vendidas: <b>${g.uds}</b> · devueltas: ${g.devueltasUds} · mermas: ${g.mermasUds}</p>
    </section>`;

    if (S.state.ventas.some(v => !v.anulada)) html += graficaMeses(M);

    const filas = S.state.puntos.map(p => ({ p, r: S.resumenPunto(p.id) }));
    if (filas.length) {
      html += `<div class="section-title">Puntos de venta</div>
        <section class="card list-plain">
          ${filas.slice(0, 6).map(({ p, r }) => {
            const deudaP = r.porMoneda[M].deudaC;
            const ment = r.porMoneda[M].mercanciaPuntoC;
            return `<button class="pt-row" data-action="abrir-punto" data-id="${esc(p.id)}">
              <span class="pt-name">${esc(p.nombre)}<small>${r.ultimaVisita ? 'Última visita: ' + fechaCorta(r.ultimaVisita) : 'Sin visitas todavía'}</small></span>
              <span class="pt-money"><b class="${deudaP > 0 ? 'txt-bad' : ''}">${deudaP > 0 ? m$(deudaP) : deudaP < 0 ? m$(-deudaP) + ' a favor' : 'Al día'}</b><small>Mercancía ${m$(ment)}</small></span>
            </button>`;
          }).join('')}
        </section>
        <button class="link small" data-action="go" data-tab="puntos">Ver todos los puntos →</button>`;
    }

    const top = S.topProductos(M, 3);
    if (top.length) {
      html += `<div class="section-title">Lo que más ganancia te ha dejado</div>
        <section class="card list-plain">
          ${top.map((x, i) => x.producto ? `<div class="rank">
            <span class="rank-n">${i + 1}</span>
            <span class="rank-name">${esc(x.producto.nombre)}<small>${x.uds} vendidos</small></span>
            <b class="txt-gan">${m$(x.gananciaC)}</b>
          </div>` : '').join('')}
        </section>`;
    }
    return html;
  }

  const stat = (titulo, valor, nota, cls = '') =>
    `<div class="card stat ${cls}"><small>${titulo}</small><strong>${valor}</strong><span>${nota}</span></div>`;

  function graficaMeses(M) {
    const meses = S.porMes(6, M);
    const vals = meses.map(m => m.gananciaNetaC);
    const max = Math.max(1, ...vals);
    const min = Math.min(0, ...vals);
    const etiqueta = meses.map(m => `${nombreMes(m.ym)}: ${money(m.gananciaNetaC, M)}`).join('; ');
    return `<section class="card">
      <h3>Ganancia neta por mes</h3>
      <div class="chart" role="img" aria-label="Ganancia neta de los últimos seis meses. ${esc(etiqueta)}">
        ${meses.map(m => {
          const g = m.gananciaNetaC;
          const h = g >= 0 ? Math.round(g / max * 100) : Math.round(Math.abs(g) / Math.max(1, Math.abs(min)) * 100);
          return `<div class="col">
            <span class="col-track"><span class="col-bar ${g < 0 ? 'neg' : ''}" style="height:${h}%"></span></span>
            <span class="col-label">${nombreMes(m.ym, true)}</span>
          </div>`;
        }).join('')}
      </div>
      <p class="chart-readout">Último mes: ventas ${money(meses[meses.length - 1].ventasC, M)} · ganancia neta <b>${money(meses[meses.length - 1].gananciaNetaC, M)}</b></p>
    </section>`;
  }

  /* ---------- Puntos de venta ---------- */

  function deudaLineas(r) {
    const partes = [];
    for (const m of MONEDAS) {
      const d = r.porMoneda[m].deudaC;
      if (d > 0) partes.push(money(d, m));
      else if (d < 0) partes.push(money(-d, m) + ' a favor');
    }
    return partes.length ? partes.join(' · ') : 'Al día';
  }

  function vPuntos() {
    const pts = S.state.puntos;
    if (!pts.length) {
      return `<section class="empty"><h2>Sin puntos de venta</h2>
        <p>Crea el lugar donde dejas la mercancía en consignación.</p>
        <button class="btn primary block" data-action="nuevo-punto">Crear punto de venta</button></section>`;
    }
    return `<button class="btn primary block" data-action="nuevo-punto">+ Nuevo punto de venta</button>
      ${pts.map(p => {
        const r = S.resumenPunto(p.id);
        const dias = r.ultimaVisita ? diasDesde(r.ultimaVisita) : null;
        const toca = dias === null || dias >= (p.frecuenciaDias || 7);
        const deudaTxt = deudaLineas(r);
        return `<button class="card point-card" data-action="abrir-punto" data-id="${esc(p.id)}">
          <span class="row-between"><b class="point-name">${esc(p.nombre)}</b>${toca ? '<span class="badge warn">Toca visita</span>' : ''}</span>
          ${p.direccion || p.contacto ? `<span class="muted small">${esc([p.direccion, p.contacto].filter(Boolean).join(' · '))}</span>` : ''}
          <span class="point-debt ${r.porMoneda[MONEDAS[0]].deudaC > 0 ? 'has' : ''}">${esc(deudaTxt)}</span>
          <span class="muted small">${r.ultimaVisita ? `Última visita ${fechaCorta(r.ultimaVisita)} (hace ${dias} días)` : 'Todavía sin visitas'} · cada ${p.frecuenciaDias || 7} días</span>
          <span class="point-meta"><span>Mercancía: ${MONEDAS.filter(m => r.porMoneda[m].mercanciaPuntoC).map(m => money(r.porMoneda[m].mercanciaPuntoC, m)).join(' · ') || money(0)}</span><span>${r.visitas} visitas</span></span>
        </button>`;
      }).join('')}`;
  }

  function vPunto() {
    const p = S.punto(ui.puntoVer);
    if (!p) return '<p class="muted center pad">Ese punto ya no existe.</p>';
    const r = S.resumenPunto(p.id);
    const inv = S.inventarioPunto(p.id);
    const dias = r.ultimaVisita ? diasDesde(r.ultimaVisita) : null;
    const visitas = S.state.visitas.filter(v => v.puntoId === p.id).sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.creado || 0) - (a.creado || 0)).slice(0, 4);

    let html = `<button class="link small back" data-action="go" data-tab="puntos">← Puntos de venta</button>
      <section class="card">
        <h3>${esc(p.nombre)}</h3>
        ${p.direccion ? `<p class="muted small">${esc(p.direccion)}</p>` : ''}
        ${p.contacto ? `<p class="muted small">Contacto: ${esc(p.contacto)}</p>` : ''}
        <p class="muted small">${r.ultimaVisita ? `Última visita: ${fechaCorta(r.ultimaVisita)} (hace ${dias} días)` : 'Todavía sin visitas'} · Visitar cada ${p.frecuenciaDias || 7} días</p>
        ${p.nota ? `<p class="muted small">${esc(p.nota)}</p>` : ''}
        <div class="row-actions">
          <button class="btn small primary" data-action="nueva-visita" data-punto="${esc(p.id)}">Nueva visita</button>
          <button class="btn small" data-action="abrir-pago" data-punto="${esc(p.id)}">Cobrar</button>
          <button class="btn small" data-action="abrir-entrega" data-punto="${esc(p.id)}">Entregar</button>
          <button class="btn small" data-action="editar-punto" data-id="${esc(p.id)}">Editar</button>
        </div>
      </section>`;

    for (const m of MONEDAS) {
      const rm = r.porMoneda[m];
      if (!rm.ventasC && !rm.pagosC && !rm.mercanciaPuntoC && !rm.gastosC) continue;
      html += `<section class="card">
        <h3>Cuenta en ${NOMBRE_MONEDA[m].toLowerCase()}</h3>
        <dl class="account">
          <div><dt>Vendido a mi precio</dt><dd>${money(rm.ventasC, m)}</dd></div>
          <div class="sub"><dt>− Cobrado</dt><dd>−${money(rm.pagosC, m)}</dd></div>
          <div class="total"><dt>${rm.deudaC >= 0 ? 'Por cobrar' : 'Saldo a favor'}</dt><dd>${money(Math.abs(rm.deudaC), m)}</dd></div>
          <div><dt>Mercancía en este punto</dt><dd>${money(rm.mercanciaPuntoC, m)}</dd></div>
          <div class="sub"><dt>Costo de esa mercancía</dt><dd>${money(rm.mercanciaPuntoCostoC, m)}</dd></div>
          ${rm.devueltasUds ? `<div class="sub"><dt>Unidades devueltas</dt><dd>${rm.devueltasUds}</dd></div>` : ''}
          ${rm.mermasUds ? `<div class="sub"><dt>Unidades perdidas</dt><dd>${rm.mermasUds}</dd></div>` : ''}
        </dl>
      </section>`;
    }

    html += `<div class="section-title">Mercancía en este punto</div>`;
    if (!inv.length) {
      html += `<section class="card"><p class="muted small">No hay mercancía de tu propiedad en este punto.</p>
        <button class="btn small" data-action="abrir-entrega" data-punto="${esc(p.id)}">Entregar mercancía</button></section>`;
    } else {
      html += `<section class="card list-plain">${inv.map(({ producto, cantidad }) => `
        <div class="inv-row">
          <div class="inv-info">
            <strong>${esc(producto.nombre)}</strong>
            <span class="muted small">${cantidad} uds · mi precio ${money(producto.precioDuenoC, producto.moneda)} · en el punto ${money(producto.precioPuntoC, producto.moneda)}</span>
          </div>
          <button class="btn small" data-action="abrir-venta" data-punto="${esc(p.id)}" data-producto="${esc(producto.id)}">Vender</button>
        </div>`).join('')}</section>`;
    }

    html += `<div class="section-title">Últimas visitas</div>`;
    html += visitas.length
      ? visitas.map(v => `<button class="card visit-link" data-action="editar-visita" data-id="${esc(v.id)}">
          <span><b>${fechaCorta(v.fecha)}</b><small>${v.anulada ? 'Anulada' : 'Toca para corregir'}</small></span>
          <b>${(() => { const d = datosVisita(v); return d.uds ? plural(d.uds, 'ud', 'uds') : 'Sin ventas'; })()}</b>
        </button>`).join('')
      : '<p class="muted small pad">Aún no has registrado visitas en este punto.</p>';

    return html;
  }

  /* ---------- Registrar ---------- */

  function vRegistrar() {
    if (!S.state.productos.length) {
      return `<section class="empty"><h2>Primero, tus productos</h2>
        <p>Añade un producto para poder comprar, entregar y vender.</p>
        <button class="btn primary block" data-action="nuevo-producto">Añadir producto</button></section>`;
    }
    const pts = S.state.puntos;
    const accesos = [...pts].map(p => {
      const r = S.resumenPunto(p.id);
      const dias = r.ultimaVisita ? diasDesde(r.ultimaVisita) : null;
      return { p, dias, vencida: dias === null || dias >= (p.frecuenciaDias || 7) };
    }).sort((a, b) => (b.vencida ? 1 : 0) - (a.vencida ? 1 : 0)).slice(0, 4);

    return `${estadoConexion()}
      <button class="btn primary block big-btn" data-action="nueva-visita">+ Nueva visita</button>
      ${accesos.length ? `<div class="section-title">Accesos rápidos</div>
        <div class="chips">${accesos.map(({ p, vencida }) =>
          `<button class="chip ${vencida ? 'on' : ''}" data-action="nueva-visita" data-punto="${esc(p.id)}">${esc(p.nombre)}</button>`).join('')}</div>` : ''}
      <div class="section-title">¿Qué quieres registrar?</div>
      <section class="actions-grid">
        ${accion('abrir-venta', '$', 'Venta rápida', 'Vendió algo sin esperar la visita')}
        ${accion('abrir-entrega', '→', 'Entrega', 'Mercancía que llevas a un punto')}
        ${accion('abrir-pago', '↓', 'Cobro o abono', 'Lo que te pagó el punto')}
        ${accion('abrir-compra', '↑', 'Compra', 'Entrada de mercancía a tu almacén')}
        ${accion('abrir-devolucion', '↩', 'Devolución', 'Mercancía que vuelve del punto')}
        ${accion('abrir-gasto', '−', 'Gasto', 'Transporte, reparto u otro')}
        ${accion('abrir-merma', '!', 'Merma o pérdida', 'Dañado, perdido o faltante')}
      </section>`;
  }

  const accion = (action, ico, titulo, sub) =>
    `<button class="action-card" data-action="${action}"><span class="act-ico" aria-hidden="true">${ico}</span>
      <span class="act-txt"><b>${titulo}</b><small>${sub}</small></span></button>`;

  /* ---------- Movimientos ---------- */

  function datosVisita(v) {
    const ventas = S.state.ventas.filter(x => x.visitaId === v.id);
    const devoluciones = S.state.devoluciones.filter(x => x.visitaId === v.id);
    const pagos = S.state.pagos.filter(x => x.visitaId === v.id);
    const act = lista => lista.filter(x => !x.anulada);
    const va = act(ventas), da = act(devoluciones), pa = act(pagos);
    const porMoneda = {};
    for (const m of MONEDAS) {
      const ventasM = va.filter(x => x.moneda === m);
      const ventasC = ventasM.reduce((s, x) => s + C.importePorCantidad(x.precioDuenoC, x.cantidad), 0);
      const pagosC = pa.filter(x => x.moneda === m).reduce((s, x) => s + x.montoC, 0);
      if (ventasC || pagosC) porMoneda[m] = { ventasC, pagosC, uds: ventasM.reduce((s, x) => s + x.cantidad, 0) };
    }
    return { ventas, devoluciones, pagos, va, da, pa, uds: va.reduce((s, x) => s + x.cantidad, 0), ventasC: Object.values(porMoneda).reduce((s, x) => s + x.ventasC, 0), pagosC: Object.values(porMoneda).reduce((s, x) => s + x.pagosC, 0), porMoneda };
  }

  function cardVisita(v) {
    const p = S.punto(v.puntoId);
    const d = datosVisita(v);
    const por = Object.entries(d.porMoneda).map(([m, x]) =>
      `<span>${money(x.ventasC, m)}${x.pagosC ? ` · pagó ${money(x.pagosC, m)}` : ''}</span>`).join('');
    const lineas = d.va.map(x => `<li><span>${esc(x.nombre || (S.producto(x.productoId) || {}).nombre || 'Producto')} <span class="muted">× ${x.cantidad}</span></span><span>${money(C.importePorCantidad(x.precioDuenoC, x.cantidad), x.moneda)}</span></li>`).join('');
    const devs = d.da.map(x => `<li><span>Devolución: ${esc((S.producto(x.productoId) || {}).nombre || 'Producto')} × ${x.cantidad}</span></li>`).join('');
    const pagos = d.pa.map(x => `<li><span>Pago recibido</span><span>${money(x.montoC, x.moneda)}</span></li>`).join('');
    const textoBuscar = norm([p ? p.nombre : '', v.nota || '', ...d.va.map(x => x.nombre || ''), 'visita'].join(' '));
    return `<details class="card visit ${v.anulada ? 'anulada' : ''}" data-buscar="${esc(textoBuscar)}">
      <summary>
        <div><b>${fechaCorta(v.fecha)}</b><span class="muted small">${esc(p ? p.nombre : 'Punto')} · ${d.uds ? plural(d.uds, 'ud vendida', 'uds vendidas') : 'Sin ventas'}${v.anulada ? ' · Anulada' : ''}</span></div>
        <div class="right">${por || `<b>${money(0)}</b>`}</div>
      </summary>
      ${d.uds ? `<ul class="lines">${lineas}</ul>` : '<p class="muted small">Sin ventas en esta visita.</p>'}
      ${devs ? `<ul class="lines">${devs}</ul>` : ''}
      ${pagos ? `<ul class="lines lines-pay">${pagos}</ul>` : ''}
      ${v.nota ? `<p class="small">“${esc(v.nota)}”</p>` : ''}
      ${v.anulada ? '<p class="small txt-bad">Visita anulada. Sus ventas ya no cuentan.</p>' : `<div class="row-actions">
        <button class="btn small" data-action="compartir-visita" data-id="${esc(v.id)}">Compartir</button>
        <button class="btn small" data-action="editar-visita" data-id="${esc(v.id)}">Corregir</button>
        <button class="btn small danger-ghost" data-action="anular-visita" data-id="${esc(v.id)}">Anular</button>
      </div>`}
    </details>`;
  }

  const TIPO_EVENTO = { venta: 'venta', pago: 'cobro', gasto: 'gasto', compra: 'compra', entrega: 'entrega', devolucion: 'devolucion', merma: 'merma' };

  function eventosMovimientos() {
    const ev = [];
    for (const v of S.state.visitas) ev.push({ tipo: 'visita', id: v.id, fecha: v.fecha, creado: v.creado || 0, obj: v });
    for (const v of S.state.ventas) if (!v.visitaId) ev.push({ tipo: 'venta', id: v.id, fecha: v.fecha, creado: v.creado || 0, obj: v });
    for (const p of S.state.pagos) if (!p.visitaId) ev.push({ tipo: 'pago', id: p.id, fecha: p.fecha, creado: p.creado || 0, obj: p });
    for (const g of S.state.gastos) ev.push({ tipo: 'gasto', id: g.id, fecha: g.fecha, creado: g.creado || 0, obj: g });
    for (const d of S.state.devoluciones) if (!d.visitaId) ev.push({ tipo: 'devolucion', id: d.id, fecha: d.fecha, creado: d.creado || 0, obj: d });
    for (const m of S.state.mermas) ev.push({ tipo: 'merma', id: m.id, fecha: m.fecha, creado: m.creado || 0, obj: m });
    for (const e of S.state.entregas) ev.push({ tipo: 'entrega', id: e.id, fecha: e.fecha, creado: e.creado || 0, obj: e });
    for (const c of S.state.compras) ev.push({ tipo: 'compra', id: c.id, fecha: c.fecha, creado: c.creado || 0, obj: c });
    return ev.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || b.creado - a.creado);
  }

  function cardEvento(ev) {
    const o = ev.obj;
    const p = o.puntoId ? S.punto(o.puntoId) : null;
    const prod = o.productoId ? S.producto(o.productoId) : null;
    const anulada = !!o.anulada;
    let ico = '$', titulo = '', sub = '', monto = '', buscar = '';
    if (ev.tipo === 'venta') {
      ico = '$'; titulo = `Venta · ${prod ? prod.nombre : o.nombre || 'Producto'}`;
      sub = `${p ? p.nombre + ' · ' : ''}${o.cantidad} uds · ${money(o.precioDuenoC, o.moneda)} c/u`;
      monto = money(C.importePorCantidad(o.precioDuenoC, o.cantidad), o.moneda);
      buscar = [p && p.nombre, prod && prod.nombre, o.nombre, 'venta'].join(' ');
    } else if (ev.tipo === 'pago') {
      ico = '↓'; titulo = `Cobro · ${p ? p.nombre : ''}`;
      sub = fechaCorta(o.fecha) + (o.nota ? ' · ' + o.nota : '');
      monto = money(o.montoC, o.moneda);
      buscar = [p && p.nombre, 'cobro', o.nota].join(' ');
    } else if (ev.tipo === 'gasto') {
      ico = '−'; titulo = `Gasto · ${o.categoria}`;
      sub = (p ? p.nombre + ' · ' : '') + fechaCorta(o.fecha) + (o.nota ? ' · ' + o.nota : '');
      monto = '−' + money(o.montoC, o.moneda);
      buscar = [p && p.nombre, 'gasto', o.categoria, o.nota].join(' ');
    } else if (ev.tipo === 'compra') {
      ico = '↑'; titulo = `Compra · ${prod ? prod.nombre : 'Producto'}`;
      sub = `${o.cantidad} uds × ${money(o.costoUnitC, prod ? prod.moneda : o.moneda || 'USD')}`;
      monto = money(C.importePorCantidad(o.costoUnitC, o.cantidad), prod ? prod.moneda : 'USD');
      buscar = [prod && prod.nombre, 'compra', o.nota].join(' ');
    } else if (ev.tipo === 'entrega') {
      ico = '→'; titulo = `Entrega · ${p ? p.nombre : ''}`;
      sub = (o.items || []).map(it => { const pr = S.producto(it.productoId); return `${pr ? pr.nombre : 'Producto'} × ${it.cantidad}`; }).join(' · ');
      buscar = [p && p.nombre, 'entrega', ...(o.items || []).map(it => (S.producto(it.productoId) || {}).nombre || '')].join(' ');
    } else if (ev.tipo === 'devolucion') {
      ico = '↩'; titulo = `Devolución · ${prod ? prod.nombre : 'Producto'}`;
      sub = `${p ? p.nombre + ' · ' : ''}${o.cantidad} uds${o.motivo ? ' · ' + o.motivo : ''}`;
      buscar = [p && p.nombre, prod && prod.nombre, 'devolucion', o.motivo].join(' ');
    } else if (ev.tipo === 'merma') {
      ico = '!'; titulo = `Merma · ${prod ? prod.nombre : 'Producto'}`;
      sub = `${o.cantidad} uds${p ? ' · ' + p.nombre : ' · almacén'}${o.motivo ? ' · ' + o.motivo : ''}`;
      monto = o.costoUnitC !== undefined ? money(C.importePorCantidad(o.costoUnitC, o.cantidad), prod ? prod.moneda : 'USD') : '';
      buscar = [p && p.nombre, prod && prod.nombre, 'merma', o.motivo].join(' ');
    }
    const anulable = !anulada && ['venta', 'pago', 'gasto', 'devolucion', 'merma'].includes(ev.tipo);
    return `<article class="card event ${anulada ? 'anulada' : ''}" data-buscar="${esc(norm(buscar))}">
      <div class="ev-ico" aria-hidden="true">${ico}</div>
      <div class="ev-main">
        <b>${esc(titulo)}</b>
        <span class="muted small">${esc(sub)}</span>
      </div>
      <div class="ev-right">${monto ? `<b>${monto}</b>` : ''}${anulada ? '<span class="badge">Anulada</span>' : anulable ? `<button class="link small" data-action="anular-registro" data-tipo="${TIPO_EVENTO[ev.tipo]}" data-id="${esc(ev.id)}">Anular</button>` : ''}</div>
    </article>`;
  }

  function vMovimientos() {
    const evs = eventosMovimientos();
    if (!evs.length) return '<p class="muted center pad">Aún no hay movimientos. Empieza registrando una compra o una visita.</p>';
    const filtros = [['todo', 'Todo'], ['visitas', 'Visitas'], ['cobros', 'Cobros'], ['gastos', 'Gastos'], ['otros', 'Otros']];
    const enFiltro = ev => {
      if (ui.movFiltro === 'todo') return true;
      if (ui.movFiltro === 'visitas') return ev.tipo === 'visita';
      if (ui.movFiltro === 'cobros') return ev.tipo === 'pago';
      if (ui.movFiltro === 'gastos') return ev.tipo === 'gasto';
      return ['venta', 'compra', 'entrega', 'devolucion', 'merma'].includes(ev.tipo);
    };
    return `<input type="search" id="mov-buscar" class="search" placeholder="Buscar por punto o producto…" autocomplete="off">
      <div class="chips" role="group" aria-label="Filtrar movimientos">${filtros.map(([k, t]) =>
        `<button type="button" class="chip ${ui.movFiltro === k ? 'on' : ''}" data-action="filtrar-mov" data-f="${k}">${t}</button>`).join('')}</div>
      ${evs.filter(enFiltro).map(ev => ev.tipo === 'visita' ? cardVisita(ev.obj) : cardEvento(ev)).join('')}
      <p class="muted center small hidden" id="mov-vacio">Ningún movimiento coincide.</p>`;
  }

  function bindBuscarMovimientos() {
    const input = $('#mov-buscar');
    if (!input) return;
    const filtrar = () => {
      const q = norm(input.value);
      let visibles = 0;
      $$('#view [data-buscar]').forEach(el => {
        const ok = !q || el.dataset.buscar.includes(q);
        el.classList.toggle('hidden', !ok);
        if (ok) visibles++;
      });
      const vacio = $('#mov-vacio');
      if (vacio) vacio.classList.toggle('hidden', visibles > 0);
    };
    input.addEventListener('input', filtrar);
  }

  /* ---------- Productos ---------- */

  function vProductos() {
    const prods = S.state.productos;
    if (!prods.length) {
      return `<button class="btn primary block" data-action="nuevo-producto">+ Nuevo producto</button>
        <p class="muted center pad">Aún no hay productos. Añade el primero con su costo y sus dos precios.</p>`;
    }
    return `<button class="btn primary block" data-action="nuevo-producto">+ Nuevo producto</button>
      <button class="link small back" data-action="go" data-tab="mas">← Más</button>
      <input type="search" id="buscar" class="search" placeholder="Buscar producto…" value="${esc(ui.prodBuscar)}" autocomplete="off">
      ${prods.map(cardProducto).join('')}
      <p class="muted center pad hidden" id="sin-resultados">Ningún producto coincide.</p>`;
  }

  function cardProducto(p) {
    const st = S.stockProducto(p.id);
    const mp = n => money(n, p.moneda);
    const gan = p.precioDuenoC - p.costoPromC;
    const margen = p.costoPromC > 0 ? (gan / p.costoPromC) * 100 : NaN;
    const enPuntos = MONEDAS.length ? st.enPunto : 0;
    return `<article class="card prod" data-nombre="${esc(norm(p.nombre))}">
      <div class="row-between"><h3>${esc(p.nombre)}</h3><span class="badge cur">${p.moneda}</span></div>
      <div class="price-grid">
        <div><small>Costo</small><b>${mp(p.costoPromC)}</b></div>
        <div><small>Mi precio</small><b>${mp(p.precioDuenoC)}</b></div>
        <div><small>Precio en el punto</small><b>${mp(p.precioPuntoC)}</b></div>
      </div>
      <p class="price-line"><span class="badge ${gan > 0 ? 'gan' : 'bad'}">Tu ganancia ${signed(gan, p.moneda)} · ${pct(margen)}</span>
        <span class="muted small">El punto gana ${signed(p.precioPuntoC - p.precioDuenoC, p.moneda)}</span></p>
      <div class="kv3">
        <div><small>Mi almacén</small><b>${st.almacen}</b></div>
        <div><small>En puntos</small><b>${enPuntos}</b></div>
        <div><small>Vendidos</small><b>${st.vendido}</b></div>
      </div>
      <div class="row-actions">
        <button class="btn small" data-action="editar-producto" data-id="${esc(p.id)}">Editar</button>
        <button class="btn small" data-action="abrir-compra" data-producto="${esc(p.id)}">+ Compra</button>
        <button class="btn small" data-action="abrir-entrega" data-producto="${esc(p.id)}">Entregar</button>
      </div>
    </article>`;
  }

  function bindBuscarProductos() {
    const input = $('#buscar');
    if (!input) return;
    const filtrar = () => {
      ui.prodBuscar = input.value;
      const q = norm(input.value);
      let visibles = 0;
      $$('.prod').forEach(c => {
        const ok = !q || c.dataset.nombre.includes(q);
        c.classList.toggle('hidden', !ok);
        if (ok) visibles++;
      });
      const vacio = $('#sin-resultados');
      if (vacio) vacio.classList.toggle('hidden', visibles > 0);
    };
    input.addEventListener('input', filtrar);
    if (ui.prodBuscar) filtrar();
  }

  /* ---------- Precios ---------- */

  function vPrecios() {
    const c = ui.calc;
    const pre = c.moneda === 'CUP' ? 'CUP' : '$';
    return `<button class="link small back" data-action="go" data-tab="mas">← Más</button>
      <section class="card">
        <div class="seg mon" role="group" aria-label="Moneda">${MONEDAS.map(m =>
          `<button type="button" class="${m === c.moneda ? 'on' : ''}" data-ccur="${m}">${NOMBRE_MONEDA[m]} (${m})</button>`).join('')}</div>
        <label>Precio de compra (por unidad)
          <span class="money-in"><i>${pre}</i><input id="c-costo" inputmode="decimal" value="${esc(c.costo)}" placeholder="0.00" autocomplete="off"></span></label>
        <div class="row2">
          <label>Mi ganancia %<span class="money-in suf"><input id="c-margen" inputmode="decimal" value="${esc(c.margen)}" placeholder="20" autocomplete="off"><i>%</i></span></label>
          <label>Mi precio<span class="money-in"><i>${pre}</i><input id="c-precio" inputmode="decimal" value="${esc(c.precio)}" placeholder="0.00" autocomplete="off"></span></label>
        </div>
      </section>
      <div id="c-out"></div>
      <section class="card">
        <label>Precio en el punto de venta (opcional)
          <span class="money-in"><i>${pre}</i><input id="c-punto" inputmode="decimal" value="${esc(c.punto)}" placeholder="Mayor que mi precio" autocomplete="off"></span></label>
        <label>Unidades (opcional)<input id="c-cant" type="number" inputmode="numeric" min="1" value="${esc(c.cant)}" placeholder="Para ver el total del lote"></label>
      </section>
      <section class="card tips"><h3>Recuerda</h3>
        <ul><li>Tu precio es lo que te paga el punto. El precio en el punto es lo que paga el cliente final.</li>
        <li>La ganancia del punto es la diferencia entre los dos precios; no es tuya ni entra en tus cuentas.</li></ul></section>`;
  }

  function calcLeer() {
    const c = ui.calc;
    return { costo: C.parseImporte(c.costo), precio: C.parseImporte(c.precio), punto: C.parseImporte(c.punto), cant: Number(c.cant) };
  }

  function calcOut() {
    const c = ui.calc;
    const { costo, precio, punto, cant } = calcLeer();
    const mc = n => money(Math.round(n * 100), c.moneda);
    if (!(costo > 0) || !(precio > 0)) return '<p class="muted center pad">Escribe el precio de compra y tu precio para ver tu ganancia.</p>';
    const gan = precio - costo;
    if (gan <= 0) return `<section class="alert bad"><b>Así pierdes dinero</b><p>Vendes a ${mc(precio)} algo que te costó ${mc(costo)}.</p></section>`;
    let extra = '';
    if (punto > 0) {
      extra = punto >= precio
        ? `<p class="small">El punto gana <b>${mc(punto - precio)}</b> por unidad (${pct(((punto - precio) / precio) * 100)} sobre tu precio).</p>`
        : '<p class="small txt-bad">El precio del punto es menor que el tuyo: el punto perdería dinero.</p>';
    }
    return `<section class="card result">
      <div class="kv2">
        <div><small>Ganas por unidad</small><b class="big txt-gan">${mc(gan)}</b><span>${pct((gan / costo) * 100)} sobre la compra</span></div>
        <div><small>Tu margen</small><b class="big">${pct((gan / precio) * 100)}</b><span>sobre tu precio</span></div>
      </div>
      ${Number.isFinite(cant) && cant > 0 ? `<div class="mini-sum boxed">
        <span>Inviertes<b>${mc(costo * cant)}</b></span><span>Cobrarás<b>${mc(precio * cant)}</b></span><span>Ganarás<b class="txt-gan">${mc(gan * cant)}</b></span></div>` : ''}
      ${extra}
      <button class="btn primary block" data-action="calc-crear">Crear producto con estos precios</button>
    </section>`;
  }

  function bindPrecios() {
    const c = ui.calc;
    const costo = $('#c-costo'), margen = $('#c-margen'), precio = $('#c-precio'), punto = $('#c-punto'), cant = $('#c-cant');
    if (!costo) return;
    const repintar = () => { $('#c-out').innerHTML = calcOut(); };
    const syncDesdeMargen = () => {
      const co = C.parseImporte(costo.value), ma = C.parseImporte(margen.value);
      if (co > 0 && Number.isFinite(ma)) precio.value = String(r2(co * (1 + ma / 100)));
    };
    const syncDesdePrecio = () => {
      const co = C.parseImporte(costo.value), pr = C.parseImporte(precio.value);
      if (co > 0 && pr > 0) margen.value = String(r1((pr / co - 1) * 100));
    };
    costo.addEventListener('input', () => { c.costo = costo.value; if (margen.value !== '') syncDesdeMargen(); c.precio = precio.value; repintar(); });
    margen.addEventListener('input', () => { c.margen = margen.value; syncDesdeMargen(); c.precio = precio.value; repintar(); });
    precio.addEventListener('input', () => { c.precio = precio.value; syncDesdePrecio(); c.margen = margen.value; repintar(); });
    punto.addEventListener('input', () => { c.punto = punto.value; repintar(); });
    cant.addEventListener('input', () => { c.cant = cant.value; repintar(); });
    $$('[data-ccur]').forEach(b => b.addEventListener('click', () => { c.moneda = b.dataset.ccur; render(); }));
    repintar();
  }

  /* ---------- Más ---------- */

  function vMas() {
    const st = S.state.settings;
    const ops = S.state.operaciones || [];
    return `${estadoConexion()}
      <section class="menu">
        <button class="menu-item" data-action="go" data-tab="productos"><b>Productos</b><small>Catálogo, costos, tus dos precios y stock</small></button>
        <button class="menu-item" data-action="go" data-tab="precios"><b>Calcular precio</b><small>Costo → tu precio → precio del punto</small></button>
        <button class="menu-item" data-action="ajustes"><b>Ajustes y copias</b><small>Copia, restaurar, sincronizar, tema y modo punto</small></button>
        <button class="menu-item" data-action="ayuda"><b>Cómo funciona Cuadre</b><small>Mercancía pendiente, cobros, deudas y gastos</small></button>
      </section>
      <section class="card">
        <h3>Tus datos</h3>
        <p class="muted small">${S.state.productos.length} productos · ${S.state.puntos.length} puntos · ${S.state.visitas.length} visitas · ${S.state.ventas.filter(v => !v.anulada).length} ventas · ${S.state.operaciones.length} operaciones registradas</p>
        <p class="muted small">Última copia: ${st.ultimaCopia ? fechaCorta(st.ultimaCopia) : 'nunca'} · Última sincronización: ${st.ultimaSync ? fechaHora(st.ultimaSync) : 'nunca'}</p>
      </section>
      <p class="muted center small">Cuadre · Tu reventa, en claro · funciona sin conexión</p>`;
  }

  function ayuda() {
    openSheet(`${sheetHead('Cómo funciona Cuadre')}
      <div class="ayuda">
        <p><b>Mercancía pendiente</b> es lo que tienes en los puntos y todavía no se ha vendido. Se valora a tu precio y a costo.</p>
        <p><b>Por cobrar</b> es lo que ya se vendió y el punto aún no te ha pagado. Un punto puede pagar una parte: queda un cobro parcial.</p>
        <p><b>Tu precio</b> es lo que te paga el punto por unidad. <b>Precio en el punto</b> es lo que paga el cliente final. La diferencia es del punto y no entra en tus cuentas.</p>
        <p><b>Compra</b> → <b>Entrega</b> → <b>Visita</b>. La compra te suma stock en el almacén; la entrega lo pasa a un punto; la visita registra ventas, devoluciones y pagos.</p>
        <p><b>Gastos</b> (transporte, reparto…) se restan de tu ganancia bruta para dar la ganancia neta. <b>Mermas</b> son unidades dañadas o perdidas: bajan el stock sin contar como venta.</p>
        <p>Las visitas y registros no se borran: se anulan y quedan en el historial. Puedes corregir una visita: la anterior queda anulada y se guarda la nueva.</p>
        <p>El enlace de la app es público, pero <b>tus datos se guardan solo en este teléfono</b> y no se suben a GitHub.</p>
      </div>
      <button class="btn primary block" data-action="close">Entendido</button>`);
  }

  /* ---------- Formularios: puntos y productos ---------- */

  function monedaSeg(nombre, actual) {
    return `<div class="seg mon" data-moneda-group role="group" aria-label="Moneda">${MONEDAS.map(m =>
      `<button type="button" class="${m === actual ? 'on' : ''}" data-moneda="${m}">${NOMBRE_MONEDA[m]} (${m})</button>`).join('')}
      <input type="hidden" name="${nombre}" value="${actual}"></div>`;
  }

  function bindMonedaSeg(panel) {
    for (const group of $$('[data-moneda-group]', panel)) {
      const hidden = group.querySelector('input[type=hidden]');
      $$('[data-moneda]', group).forEach(b => b.addEventListener('click', () => {
        hidden.value = b.dataset.moneda;
        $$('[data-moneda]', group).forEach(x => x.classList.toggle('on', x === b));
      }));
    }
  }

  function abrirPuntoForm(id) {
    const p = id ? S.punto(id) : null;
    const v = p || { nombre: '', direccion: '', contacto: '', frecuenciaDias: 7, nota: '' };
    openSheet(`${sheetHead(p ? 'Editar punto de venta' : 'Nuevo punto de venta')}
      <form id="f-punto" class="form" novalidate>
        <label>Nombre<input name="nombre" value="${esc(v.nombre)}" placeholder="Ej: Tienda de Ana" autocomplete="off"></label>
        <label>Dirección<input name="direccion" value="${esc(v.direccion || '')}" placeholder="Opcional" autocomplete="off"></label>
        <label>Contacto<input name="contacto" value="${esc(v.contacto || '')}" placeholder="Teléfono o persona" autocomplete="off"></label>
        <label>Frecuencia de visita (días)<input name="frecuenciaDias" type="number" inputmode="numeric" min="1" step="1" value="${esc(v.frecuenciaDias || 7)}"></label>
        <label>Nota<input name="nota" value="${esc(v.nota || '')}" placeholder="Opcional"></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary block">${p ? 'Guardar cambios' : 'Crear punto'}</button>
        ${p ? `<button type="button" class="btn danger-ghost block" data-action="abrir-punto" data-id="${esc(p.id)}">Ver punto</button>` : ''}
      </form>`, panel => {
      bindMonedaSeg(panel);
      const f = $('#f-punto', panel);
      f.addEventListener('submit', e => {
        e.preventDefault();
        try {
          const guardado = S.guardarPunto({
            ...(p ? { id: p.id } : {}),
            nombre: f.nombre.value, direccion: f.direccion.value, contacto: f.contacto.value,
            frecuenciaDias: f.frecuenciaDias.value, nota: f.nota.value
          });
          closeSheet(); render(); toast(p ? 'Punto actualizado' : 'Punto creado');
          return guardado;
        } catch (err) { errorForm(panel, err); }
      });
    });
  }

  function abrirProductoForm(id, pre = null) {
    const p = id ? S.producto(id) : null;
    const v = p || Object.assign({ nombre: '', moneda: 'USD', costoPromC: 0, precioDuenoC: 0, precioPuntoC: 0, nota: '' }, pre || {});
    const costo = v.costoPromC ? r2(v.costoPromC / 100) : '';
    const pd = v.precioDuenoC ? r2(v.precioDuenoC / 100) : '';
    const pp = v.precioPuntoC ? r2(v.precioPuntoC / 100) : '';
    openSheet(`${sheetHead(p ? 'Editar producto' : 'Nuevo producto')}
      <form id="f-prod" class="form" novalidate>
        <label>Nombre<input name="nombre" value="${esc(v.nombre)}" placeholder="Ej: Perfume Carolina Herrera 100 ml" autocomplete="off"></label>
        <div class="field"><span class="field-label">Moneda</span>${monedaSeg('moneda', v.moneda)}</div>
        ${p
          ? `<p class="hint">Costo promedio actual: <b>${money(p.costoPromC, p.moneda)}</b>. Se actualiza con cada compra.</p>`
          : `<label>Costo por unidad<span class="money-in"><i>$</i><input name="costo" inputmode="decimal" value="${costo}" placeholder="0.00" autocomplete="off"></span></label>
             <label>Unidades de la primera compra (opcional)<input name="cantidadInicial" type="number" inputmode="numeric" min="1" step="1" placeholder="Ej: 20"></label>`}
        <label>Mi precio <small class="muted">— lo que te paga el punto</small><span class="money-in"><i>$</i><input name="precioDueno" inputmode="decimal" value="${pd}" placeholder="0.00" autocomplete="off"></span></label>
        <label>Precio en el punto de venta <small class="muted">— lo que paga el cliente</small><span class="money-in"><i>$</i><input name="precioPunto" inputmode="decimal" value="${pp}" placeholder="0.00" autocomplete="off"></span></label>
        <div id="prod-preview" class="preview"></div>
        <label>Nota (opcional)<input name="nota" value="${esc(v.nota || '')}" placeholder="Proveedor, tallas, colores…" autocomplete="off"></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary block">${p ? 'Guardar cambios' : 'Añadir producto'}</button>
        ${p ? `<button type="button" class="btn danger-ghost block" data-action="borrar-producto" data-id="${esc(p.id)}">Eliminar producto</button>` : ''}
      </form>`, panel => {
      bindMonedaSeg(panel);
      const f = $('#f-prod', panel);
      const preview = () => {
        const co = importeDesdeInput(f.costo ? f.costo.value : costo);
        const du = importeDesdeInput(f.precioDueno.value);
        const pu = importeDesdeInput(f.precioPunto.value);
        const box = $('#prod-preview', panel);
        if (!(du > 0)) { box.className = 'preview'; box.textContent = 'Escribe tu precio y el precio en el punto de venta.'; return; }
        const gan = du - (co || 0);
        box.className = 'preview ' + (gan > 0 ? 'ok' : 'bad');
        box.innerHTML = `Tu ganancia: <b>${money(gan, f.moneda.value)}</b> por unidad${co > 0 ? ` (${pct((gan / co) * 100)} sobre el costo)` : ''}.<br>El punto gana: <b>${money(pu - du, f.moneda.value)}</b> por unidad.`;
      };
      if (f.costo) f.costo.addEventListener('input', preview);
      f.precioDueno.addEventListener('input', preview);
      f.precioPunto.addEventListener('input', preview);
      preview();
      f.addEventListener('submit', e => {
        e.preventDefault();
        try {
          const moneda = f.moneda.value;
          const du = importeDesdeInput(f.precioDueno.value);
          const pu = importeDesdeInput(f.precioPunto.value);
          if (!(du > 0)) throw new Error('Escribe tu precio de venta');
          if (!(pu > 0)) throw new Error('Escribe el precio en el punto de venta');
          if (pu < du) throw new Error('El precio del punto debe ser mayor o igual que tu precio');
          const costoNuevo = p ? p.costoPromC : importeDesdeInput(f.costo.value || '0');
          if (!Number.isFinite(costoNuevo)) throw new Error('Revisa el costo por unidad');
          const guardado = S.guardarProducto({
            ...(p ? { id: p.id } : {}), nombre: f.nombre.value, moneda,
            costoPromC: costoNuevo, precioDuenoC: du, precioPuntoC: pu, nota: f.nota.value
          });
          const cantIni = p ? 0 : enteroDesdeInput(f.cantidadInicial ? f.cantidadInicial.value : '');
          if (cantIni > 0) S.registrarCompra({ productoId: guardado.id, cantidad: cantIni, costoUnitC: costoNuevo, fecha: hoy(), nota: 'Compra inicial' });
          closeSheet(); render(); toast(p ? 'Cambios guardados' : 'Producto añadido');
        } catch (err) { errorForm(panel, err); }
      });
    });
  }

  /* ---------- Formularios: operaciones ---------- */

  function selectPuntos(nombre, seleccionado) {
    return `<label>Punto de venta<select name="${nombre}">${S.state.puntos.map(p =>
      `<option value="${esc(p.id)}" ${p.id === seleccionado ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></label>`;
  }

  function abrirCompraForm(productoId) {
    if (!S.state.productos.length) return toast('Crea primero un producto');
    const pid = productoId || (S.state.productos[0] || {}).id;
    const p = S.producto(pid);
    openSheet(`${sheetHead('Registrar compra')}
      <form id="f-compra" class="form" novalidate>
        <label>Producto<select name="productoId">${S.state.productos.map(x =>
          `<option value="${esc(x.id)}" ${x.id === pid ? 'selected' : ''}>${esc(x.nombre)} · ${x.moneda}</option>`).join('')}</select></label>
        <p class="hint" id="compra-info"></p>
        <div class="row2">
          <label>Unidades<input name="cantidad" type="number" inputmode="numeric" min="1" step="1" placeholder="20"></label>
          <label>Costo por unidad<span class="money-in"><i>$</i><input name="costo" inputmode="decimal" placeholder="0.00" autocomplete="off"></span></label>
        </div>
        <label>Fecha<input name="fecha" type="date" value="${hoy()}"></label>
        <label>Nota (opcional)<input name="nota" placeholder="Proveedor, factura…" autocomplete="off"></label>
        <p class="hint">El costo promedio se recalcula ponderando lo que queda y esta entrada.</p>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary block">Guardar compra</button>
      </form>`, panel => {
      const f = $('#f-compra', panel);
      const info = () => {
        const pr = S.producto(f.productoId.value) || p;
        const st = S.stockProducto(pr.id);
        $('#compra-info', panel).textContent = `Stock total actual: ${st.total} · en almacén ${st.almacen} · en puntos ${st.enPunto} · costo promedio ${money(pr.costoPromC, pr.moneda)}`;
      };
      f.productoId.addEventListener('change', info);
      info();
      f.addEventListener('submit', e => {
        e.preventDefault();
        try {
          const pr = S.producto(f.productoId.value);
          const cantidad = enteroDesdeInput(f.cantidad.value);
          if (!(cantidad >= 1)) throw new Error('Escribe cuántas unidades compraste');
          const costo = importeDesdeInput(f.costo.value);
          if (!Number.isFinite(costo) || costo < 0) throw new Error('Escribe el costo por unidad');
          S.registrarCompra({ productoId: pr.id, cantidad, costoUnitC: costo, fecha: f.fecha.value || hoy(), nota: f.nota.value });
          closeSheet(); render(); toast('Compra registrada');
        } catch (err) { errorForm(panel, err); }
      });
    });
  }

  function abrirEntregaForm(puntoId, productoId) {
    if (!S.state.productos.length) return toast('Crea primero un producto');
    const puntoSel = puntoId || ui.puntoVer || (S.state.puntos[0] || {}).id;
    if (!puntoSel) return toast('Crea primero un punto de venta');
    const filas = S.state.productos.map(p => ({ p, st: S.stockProducto(p.id) })).filter(x => x.st.almacen > 0);
    openSheet(`${sheetHead('Entregar mercancía a un punto')}
      <form id="f-entrega" class="form" novalidate>
        ${selectPuntos('puntoId', puntoSel)}
        <label>Fecha<input name="fecha" type="date" value="${hoy()}"></label>
        ${filas.length ? `<div class="section-title">¿Cuánto entregas?</div>
        <section class="card list-plain">${filas.map(({ p, st }) => `<div class="vrow">
          <div class="vrow-info"><strong>${esc(p.nombre)}</strong><span class="muted small">En almacén: ${st.almacen} · ${money(p.precioDuenoC, p.moneda)} c/u</span></div>
          <input class="qty" name="e_${esc(p.id)}" type="number" inputmode="numeric" min="0" max="${st.almacen}" step="1" placeholder="0" aria-label="Unidades de ${esc(p.nombre)}" ${p.id === productoId ? 'autofocus' : ''}>
        </div>`).join('')}</section>`
        : `<p class="alert warn">No tienes mercancía en el almacén. Registra una compra primero.</p>`}
        <label>Nota (opcional)<input name="nota" placeholder="Ej: entrega del lunes" autocomplete="off"></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary block">Guardar entrega</button>
      </form>`, panel => {
      const f = $('#f-entrega', panel);
      f.addEventListener('submit', e => {
        e.preventDefault();
        try {
          const items = [];
          for (const p of S.state.productos) {
            const input = f.elements['e_' + p.id];
            if (!input) continue;
            const c = enteroDesdeInput(input.value);
            if (c > 0) items.push({ productoId: p.id, cantidad: c });
          }
          if (!items.length) throw new Error('Escribe al menos una cantidad a entregar');
          S.registrarEntrega({ puntoId: f.puntoId.value, items, fecha: f.fecha.value || hoy(), nota: f.nota.value });
          closeSheet(); render(); toast('Entrega registrada');
        } catch (err) { errorForm(panel, err); }
      });
    });
  }

  function abrirVentaForm(puntoId, productoId) {
    const puntos = S.state.puntos;
    if (!puntos.length) return toast('Crea primero un punto de venta');
    const ps = puntoId || ui.puntoVer || puntos[0].id;
    const conStock = S.state.productos.filter(p => S.stockEnPunto(ps, p.id) > 0);
    if (!conStock.length) return toast('Ese punto no tiene mercancía para vender');
    const pid = conStock.some(p => p.id === productoId) ? productoId : conStock[0].id;
    const prod = S.producto(pid);
    openSheet(`${sheetHead('Venta rápida')}
      <form id="f-venta" class="form" novalidate>
        ${selectPuntos('puntoId', ps)}
        <label>Producto<select name="productoId">${conStock.map(p =>
          `<option value="${esc(p.id)}" ${p.id === pid ? 'selected' : ''}>${esc(p.nombre)} · ${money(p.precioDuenoC, p.moneda)} c/u</option>`).join('')}</select></label>
        <p class="hint" id="venta-info"></p>
        <div class="row2">
          <label>Unidades<input name="cantidad" type="number" inputmode="numeric" min="1" step="1" value="1"></label>
          <label>Fecha<input name="fecha" type="date" value="${hoy()}"></label>
        </div>
        <label>Nota (opcional)<input name="nota" placeholder="Ej: venta suelta" autocomplete="off"></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary block">Guardar venta</button>
      </form>`, panel => {
      const f = $('#f-venta', panel);
      const info = () => {
        const pr = S.producto(f.productoId.value);
        $('#venta-info', panel).textContent = `Quedan ${S.stockEnPunto(f.puntoId.value, pr.id)} uds aquí. Te corresponde ${money(pr.precioDuenoC, pr.moneda)} por unidad; en el punto se vende a ${money(pr.precioPuntoC, pr.moneda)}.`;
      };
      f.productoId.addEventListener('change', info); f.puntoId.addEventListener('change', () => { closeSheet(); abrirVentaForm(f.puntoId.value, f.productoId.value); });
      info();
      f.addEventListener('submit', e => {
        e.preventDefault();
        try {
          const pr = S.producto(f.productoId.value);
          const cantidad = enteroDesdeInput(f.cantidad.value);
          if (!(cantidad >= 1)) throw new Error('Escribe al menos una unidad');
          S.registrarVenta({ puntoId: f.puntoId.value, productoId: pr.id, cantidad, fecha: f.fecha.value || hoy(), nota: f.nota.value, origen: 'dueno' });
          closeSheet(); render(); toast('Venta registrada');
        } catch (err) { errorForm(panel, err); }
      });
    });
  }

  function abrirPagoForm(puntoId, moneda) {
    if (!S.state.puntos.length) return toast('Crea primero un punto de venta');
    const ps = puntoId || ui.puntoVer || S.state.puntos[0].id;
    const r = S.resumenPunto(ps);
    const mon = moneda || (MONEDAS.find(m => r.porMoneda[m].deudaC > 0) || 'USD');
    openSheet(`${sheetHead('Registrar cobro o abono')}
      <form id="f-pago" class="form" novalidate>
        ${selectPuntos('puntoId', ps)}
        <p class="hint" id="pago-deuda">${MONEDAS.map(m => `${m}: ${money(r.porMoneda[m].deudaC, m)}`).join(' · ')}</p>
        ${monedaSeg('moneda', mon)}
        <label>Monto recibido<span class="money-in"><i>$</i><input name="monto" inputmode="decimal" placeholder="0.00" autocomplete="off"></span></label>
        <label>Fecha<input name="fecha" type="date" value="${hoy()}"></label>
        <label>Nota (opcional)<input name="nota" placeholder="Efectivo, transferencia…" autocomplete="off"></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary block">Guardar cobro</button>
      </form>`, panel => {
      bindMonedaSeg(panel);
      const f = $('#f-pago', panel);
      f.puntoId.addEventListener('change', () => { closeSheet(); abrirPagoForm(f.puntoId.value, f.moneda.value); });
      f.addEventListener('submit', e => {
        e.preventDefault();
        try {
          const monto = importeDesdeInput(f.monto.value);
          if (!(monto > 0)) throw new Error('Escribe el monto que te pagó');
          S.registrarPago({ puntoId: f.puntoId.value, moneda: f.moneda.value, montoC: monto, fecha: f.fecha.value || hoy(), nota: f.nota.value });
          closeSheet(); render(); toast('Cobro registrado');
        } catch (err) { errorForm(panel, err); }
      });
    });
  }

  function abrirGastoForm(puntoId) {
    openSheet(`${sheetHead('Registrar gasto')}
      <form id="f-gasto" class="form" novalidate>
        <div class="row2">
          <label>Categoría<select name="categoria"><option value="transporte">Transporte</option><option value="reparto">Reparto</option><option value="otro">Otro</option></select></label>
          <label>Monto<span class="money-in"><i>$</i><input name="monto" inputmode="decimal" placeholder="0.00" autocomplete="off"></span></label>
        </div>
        ${monedaSeg('moneda', 'USD')}
        <label>Punto (opcional)<select name="puntoId"><option value="">— General —</option>${S.state.puntos.map(p => `<option value="${esc(p.id)}" ${p.id === puntoId ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></label>
        <label>Fecha<input name="fecha" type="date" value="${hoy()}"></label>
        <label>Nota (opcional)<input name="nota" placeholder="Detalle del gasto" autocomplete="off"></label>
        <p class="hint">Los gastos se restan de la ganancia bruta para obtener tu ganancia neta.</p>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary block">Guardar gasto</button>
      </form>`, panel => {
      bindMonedaSeg(panel);
      const f = $('#f-gasto', panel);
      f.addEventListener('submit', e => {
        e.preventDefault();
        try {
          const monto = importeDesdeInput(f.monto.value);
          if (!(monto > 0)) throw new Error('Escribe un monto');
          S.registrarGasto({ moneda: f.moneda.value, montoC: monto, categoria: f.categoria.value, puntoId: f.puntoId.value || null, fecha: f.fecha.value || hoy(), nota: f.nota.value });
          closeSheet(); render(); toast('Gasto registrado');
        } catch (err) { errorForm(panel, err); }
      });
    });
  }

  function abrirMermaForm(productoId) {
    if (!S.state.productos.length) return toast('Crea primero un producto');
    const pid = productoId || S.state.productos[0].id;
    openSheet(`${sheetHead('Registrar merma o pérdida')}
      <form id="f-merma" class="form" novalidate>
        <label>Producto<select name="productoId">${S.state.productos.map(p =>
          `<option value="${esc(p.id)}" ${p.id === pid ? 'selected' : ''}>${esc(p.nombre)} · ${p.moneda}</option>`).join('')}</select></label>
        <label>¿Dónde estaba?<select name="puntoId"><option value="">En mi almacén</option>${S.state.puntos.map(p => `<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join('')}</select></label>
        <p class="hint" id="merma-info"></p>
        <div class="row2">
          <label>Unidades<input name="cantidad" type="number" inputmode="numeric" min="1" step="1" placeholder="1"></label>
          <label>Fecha<input name="fecha" type="date" value="${hoy()}"></label>
        </div>
        <label>Motivo<input name="motivo" placeholder="Dañado, perdido, faltante…" autocomplete="off"></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary block">Guardar merma</button>
      </form>`, panel => {
      const f = $('#f-merma', panel);
      const info = () => {
        const pr = S.producto(f.productoId.value);
        const disp = f.puntoId.value ? S.stockEnPunto(f.puntoId.value, pr.id) : S.stockProducto(pr.id).almacen;
        $('#merma-info', panel).textContent = `Disponible en ese lugar: ${disp} uds.`;
      };
      f.productoId.addEventListener('change', info); f.puntoId.addEventListener('change', info); info();
      f.addEventListener('submit', e => {
        e.preventDefault();
        try {
          const cantidad = enteroDesdeInput(f.cantidad.value);
          if (!(cantidad >= 1)) throw new Error('Escribe al menos una unidad');
          S.registrarMerma({ productoId: f.productoId.value, puntoId: f.puntoId.value || null, cantidad, motivo: f.motivo.value, fecha: f.fecha.value || hoy() });
          closeSheet(); render(); toast('Merma registrada');
        } catch (err) { errorForm(panel, err); }
      });
    });
  }

  function abrirDevolucionForm(puntoId, productoId) {
    const ps = puntoId || ui.puntoVer || (S.state.puntos[0] || {}).id;
    if (!ps) return toast('Crea primero un punto de venta');
    const inv = S.inventarioPunto(ps);
    if (!inv.length) return toast('Ese punto no tiene mercancía para devolver');
    const pid = inv.some(x => x.producto.id === productoId) ? productoId : inv[0].producto.id;
    openSheet(`${sheetHead('Registrar devolución')}
      <form id="f-dev" class="form" novalidate>
        ${selectPuntos('puntoId', ps)}
        <label>Producto<select name="productoId">${inv.map(({ producto }) =>
          `<option value="${esc(producto.id)}" ${producto.id === pid ? 'selected' : ''}>${esc(producto.nombre)} · hay ${S.stockEnPunto(ps, producto.id)}</option>`).join('')}</select></label>
        <div class="row2">
          <label>Unidades<input name="cantidad" type="number" inputmode="numeric" min="1" step="1" placeholder="1"></label>
          <label>Fecha<input name="fecha" type="date" value="${hoy()}"></label>
        </div>
        <label>Motivo<input name="motivo" placeholder="No se vendió, dañado…" autocomplete="off"></label>
        <p class="hint">La mercancía vuelve del punto a tu almacén. No cambia lo que te deben.</p>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary block">Guardar devolución</button>
      </form>`, panel => {
      const f = $('#f-dev', panel);
      f.puntoId.addEventListener('change', () => { closeSheet(); abrirDevolucionForm(f.puntoId.value); });
      f.addEventListener('submit', e => {
        e.preventDefault();
        try {
          const cantidad = enteroDesdeInput(f.cantidad.value);
          if (!(cantidad >= 1)) throw new Error('Escribe al menos una unidad');
          S.registrarDevolucion({ puntoId: f.puntoId.value, productoId: f.productoId.value, cantidad, motivo: f.motivo.value, fecha: f.fecha.value || hoy() });
          closeSheet(); render(); toast('Devolución registrada');
        } catch (err) { errorForm(panel, err); }
      });
    });
  }

  /* ---------- Visita ---------- */

  function abrirVisitaForm(puntoId, visitaId) {
    const v = visitaId ? S.state.visitas.find(x => x.id === visitaId) : null;
    if (visitaId && (!v || v.anulada)) return toast('Esa visita no está disponible para corregir');
    if (!S.state.puntos.length) return toast('Crea primero un punto de venta');
    const ps = v ? v.puntoId : (puntoId || ui.puntoVer || S.state.puntos[0].id);
    const punto = S.punto(ps);
    if (!punto) return toast('Ese punto no existe');

    const datosViejos = v ? datosVisita(v) : null;
    const antiguo = { vendidas: {}, devueltas: {} };
    if (datosViejos) {
      for (const x of datosViejos.va) antiguo.vendidas[x.productoId] = (antiguo.vendidas[x.productoId] || 0) + x.cantidad;
      for (const x of datosViejos.da) antiguo.devueltas[x.productoId] = (antiguo.devueltas[x.productoId] || 0) + x.cantidad;
    }

    const filas = [];
    for (const p of S.state.productos) {
      const disp = S.stockEnPunto(ps, p.id);
      const vend = antiguo.vendidas[p.id] || 0;
      const dev = antiguo.devueltas[p.id] || 0;
      if (disp + vend + dev <= 0) continue;
      filas.push({ p, disp, dispTotal: disp + vend + dev, vend, dev });
    }
    if (!filas.length) {
      openSheet(`${sheetHead('Nueva visita')}
        <p class="muted">${esc(punto.nombre)} no tiene mercancía. Primero entrega algo.</p>
        <button class="btn primary block" data-action="abrir-entrega" data-punto="${esc(ps)}">Entregar mercancía</button>`);
      return;
    }

    const filaHtml = f => `<div class="vrow" data-pid="${esc(f.p.id)}" data-precio="${f.p.precioDuenoC}" data-moneda="${f.p.moneda}">
        <div class="vrow-info"><strong>${esc(f.p.nombre)}</strong>
          <span class="muted small">Tiene ${f.dispTotal} · te paga ${money(f.p.precioDuenoC, f.p.moneda)} c/u</span>
          <button type="button" class="link small" data-vender-todo="${f.dispTotal}">Los vendió todos</button></div>
        <div class="vrow-nums">
          <label>Vendió<input class="qty" data-vend="${esc(f.p.id)}" type="number" inputmode="numeric" min="0" max="${f.dispTotal}" step="1" value="${f.vend || ''}" placeholder="0"></label>
          <label>Devolvió<input class="qty" data-dev="${esc(f.p.id)}" type="number" inputmode="numeric" min="0" max="${f.dispTotal}" step="1" value="${f.dev || ''}" placeholder="0"></label>
        </div>
      </div>`;

    const monedasConVenta = MONEDAS.filter(m => filas.some(f => f.p.moneda === m));
    const pagoPrevio = {};
    if (datosViejos) for (const x of datosViejos.pa) pagoPrevio[x.moneda] = (pagoPrevio[x.moneda] || 0) + x.montoC;
    const pagosPreviosTotal = Object.values(pagoPrevio).reduce((s, x) => s + (Number(x) || 0), 0);
    let ventasPreviasTotal = 0;
    if (datosViejos) for (const x of datosViejos.va) ventasPreviasTotal += x.cantidad * x.precioDuenoC;
    const pagoCompleto = v ? pagosPreviosTotal === ventasPreviasTotal : true;

    openSheet(`${sheetHead(v ? 'Corregir visita' : 'Nueva visita')}
      <form id="f-visita" class="form" novalidate>
        ${v ? `<p class="muted small">${esc(punto.nombre)} · ${fechaCorta(v.fecha)}. Al guardar, la visita anterior quedará anulada y esta será la válida.</p>
          <label>Fecha<input name="fecha" type="date" value="${esc(v.fecha)}"></label>`
          : `<label>Punto de venta<select name="puntoId">${S.state.puntos.map(p =>
              `<option value="${esc(p.id)}" ${p.id === ps ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></label>
            <label>Fecha<input name="fecha" type="date" value="${esc(hoy())}"></label>`}
        <div class="section-title">¿Cuánto vendió de cada producto?</div>
        <section class="card list-plain">${filas.map(filaHtml).join('')}</section>
        <section class="card">
          <div id="visita-total" class="visit-total"></div>
          <label class="check"><input type="checkbox" id="visita-pago-total" ${pagoCompleto ? 'checked' : ''}> Me pagó todo lo de esta visita</label>
          <div id="visita-pagos">
            ${monedasConVenta.map(m => `<label>Me pagó en ${NOMBRE_MONEDA[m].toLowerCase()} (${m})
              <span class="money-in"><i>$</i><input data-pago="${m}" inputmode="decimal" value="${pagoPrevio[m] ? r2(pagoPrevio[m] / 100) : ''}" placeholder="0.00" autocomplete="off"></span></label>`).join('')}
          </div>
          <label>Nota (opcional)<textarea name="nota" rows="2" placeholder="Ej: dice que el perfume grande está caro">${esc(v ? v.nota : '')}</textarea></label>
        </section>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary block">${v ? 'Guardar corrección' : 'Guardar visita'}</button>
      </form>`, panel => {
      const f = $('#f-visita', panel);
      const pagoTotal = $('#visita-pago-total', panel);
      const pagosWrap = $('#visita-pagos', panel);
      const sumaPagos = o => Object.values(o).reduce((s, x) => s + (Number(x) || 0), 0);

      const calcular = () => {
        const porM = {}; let uds = 0;
        $$('[data-vend]', panel).forEach(inp => {
          const row = inp.closest('.vrow');
          const c = enteroDesdeInput(inp.value);
          if (c > 0) {
            const m = row.dataset.moneda;
            porM[m] = (porM[m] || 0) + c * Number(row.dataset.precio);
            uds += c;
          }
        });
        return { porM, uds };
      };
      const actualizar = () => {
        const { porM, uds } = calcular();
        const lineas = MONEDAS.filter(m => porM[m]).map(m => `<strong>${money(porM[m], m)}</strong>`).join(' · ') || money(0);
        $('#visita-total', panel).innerHTML = `<span class="cap">${uds ? plural(uds, 'ud vendida', 'uds vendidas') : 'Sin ventas'}</span> · te debe pagar ${lineas}`;
        if (pagoTotal.checked) {
          pagosWrap.classList.add('hidden');
          for (const m of MONEDAS) {
            const inp = panel.querySelector(`[data-pago="${m}"]`);
            if (inp) inp.value = porM[m] ? r2(porM[m] / 100) : '';
          }
        } else pagosWrap.classList.remove('hidden');
      };
      pagoTotal.addEventListener('change', actualizar);
      $$('[data-vend], [data-dev]', panel).forEach(inp => inp.addEventListener('input', actualizar));
      $$('[data-vender-todo]', panel).forEach(b => b.addEventListener('click', () => {
        const row = b.closest('.vrow');
        const inp = $('[data-vend]', row);
        inp.value = b.dataset.venderTodo;
        actualizar();
      }));
      actualizar();

      if (!v) f.puntoId.addEventListener('change', () => { closeSheet(); abrirVisitaForm(f.puntoId.value); });

      f.addEventListener('submit', e => {
        e.preventDefault();
        try {
          const lineas = [];
          for (const row of $$('.vrow', panel)) {
            const pid = row.dataset.pid;
            const vendidas = enteroDesdeInput(($('[data-vend]', row) || {}).value) || 0;
            const devueltas = enteroDesdeInput(($('[data-dev]', row) || {}).value) || 0;
            if (vendidas < 0 || devueltas < 0) throw new Error('Las cantidades no pueden ser negativas');
            if (vendidas || devueltas) lineas.push({ productoId: pid, vendidas, devueltas });
          }
          const pagos = {};
          if (pagoTotal.checked) {
            const { porM } = calcular();
            for (const m of MONEDAS) if (porM[m] > 0) pagos[m] = porM[m];
          } else {
            for (const m of MONEDAS) {
              const inp = panel.querySelector(`[data-pago="${m}"]`);
              const v = importeDesdeInput(inp ? inp.value : '');
              if (v > 0) pagos[m] = v;
            }
          }
          const nueva = S.registrarVisita({
            fecha: f.fecha.value || hoy(), puntoId: ps, lineas, pagos,
            nota: f.nota.value, ...(v ? { reemplazaA: v.id } : {})
          });
          closeSheet(); ui.tab = 'movimientos'; ui.puntoVer = null; render(); window.scrollTo(0, 0);
          toast(v ? 'Visita corregida' : 'Visita guardada');
        } catch (err) { errorForm(panel, err); }
      });
    });
  }

  /* ---------- Ajustes ---------- */

  let importPendiente = null;

  function descargar(texto, nombre) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function descargarTexto(texto, nombre, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + texto], { type: tipo }));
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function csv(valor) {
    let s = String(valor ?? '');
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportarCSV() {
    const lineas = [['Tipo', 'Fecha', 'ID', 'Nombre', 'Punto', 'Moneda', 'Cantidad', 'Monto', 'Nota']];
    for (const p of S.state.productos) lineas.push(['Producto', fechaCorta(p.creado ? new Date(p.creado).toISOString().slice(0, 10) : ''), p.id, p.nombre, '', p.moneda, '', '', p.nota || '']);
    for (const v of S.state.visitas.filter(x => !x.anulada)) lineas.push(['Visita', v.fecha, v.id, '', (S.punto(v.puntoId) || {}).nombre || '', '', '', '', v.nota || '']);
    for (const g of S.state.gastos.filter(x => !x.anulada)) lineas.push(['Gasto', g.fecha, g.id, g.categoria, (S.punto(g.puntoId) || {}).nombre || '', g.moneda, '', r2(g.montoC / 100), g.nota || '']);
    for (const p of S.state.pagos.filter(x => !x.anulada)) lineas.push(['Pago', p.fecha, p.id, '', (S.punto(p.puntoId) || {}).nombre || '', p.moneda, '', r2(p.montoC / 100), p.nota || '']);
    for (const v of S.state.ventas.filter(x => !x.anulada)) lineas.push(['Venta', v.fecha, v.id, v.nombre, (S.punto(v.puntoId) || {}).nombre || '', v.moneda, v.cantidad, r2(C.importePorCantidad(v.precioDuenoC, v.cantidad) / 100), v.nota || '']);
    descargarTexto(lineas.map(row => row.map(csv).join(',')).join('\r\n'), `cuadre-${hoy()}.csv`, 'text/csv;charset=utf-8');
    toast('CSV exportado');
  }

  async function exportarCopia() {
    const json = S.exportar();
    const name = `cuadre-copia-${hoy()}.json`;
    const marcar = () => {
      S.state.settings.ultimaCopia = hoy();
      S.save();
      render();
      toast('Copia guardada');
    };
    try {
      const file = new File([json], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Copia Cuadre' });
        marcar();
        return;
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
    descargar(json, name);
    marcar();
  }

  async function exportarSync() {
    const json = S.exportar();
    descargar(json, `cuadre-sync-${hoy()}.json`);
    S.state.settings.ultimaSync = new Date().toISOString();
    S.save();
    render();
    toast('Paquete de sincronización exportado');
  }

  function abrirAjustes() {
    const st = S.state.settings;
    const tema = st.tema || 'auto';
    openSheet(`${sheetHead('Ajustes')}
      <div class="form">
        <p class="muted small">Cada producto va en su moneda (<b>USD</b> o <b>CUP</b>). Las cuentas se llevan por separado y nunca se convierten.</p>

        <h3>Apariencia</h3>
        <div class="seg" role="group" aria-label="Tema">
          ${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']].map(([k, t]) =>
            `<button type="button" class="${tema === k ? 'on' : ''}" data-tema="${k}">${t}</button>`).join('')}
        </div>

        <h3>Modo de uso</h3>
        <p class="muted small">Dueño: control total. Punto de venta: solo ve su mercancía y registra ventas.</p>
        <div class="row-actions">
          <button type="button" class="btn small ${st.modo !== 'punto' ? 'primary' : ''}" data-action="modo-dueno">Dueño</button>
          <button type="button" class="btn small ${st.modo === 'punto' ? 'primary' : ''}" data-action="modo-punto">Punto de venta…</button>
        </div>

        <h3>Copia de seguridad</h3>
        <p class="muted small">Los datos se guardan solo en este móvil. ${
          st.ultimaCopia ? `Última copia: ${fechaCorta(st.ultimaCopia)}.` : 'Todavía no has hecho ninguna copia.'
        } Puedes mandártela por WhatsApp o Telegram.</p>
        <button type="button" class="btn block" data-action="copia">Hacer copia</button>
        <label class="btn ghost block file">Restaurar desde una copia<input type="file" id="a-import" accept="application/json,.json"></label>

        <h3>Hoja de cálculo</h3>
        <p class="muted small">Exporta productos, visitas, ventas, pagos y gastos a CSV para Excel o Google Sheets.</p>
        <button type="button" class="btn block" data-action="exportar-csv">Exportar CSV</button>
        <p class="muted small" id="storage-info">Calculando espacio usado…</p>

        <h3>Sincronizar con otro dispositivo</h3>
        <p class="muted small">Sin servidor: exporta un paquete y ábrelo en el otro teléfono. Al recibirlo se <b>fusionan</b> los cambios (gana el último cambio de cada registro). ${st.ultimaSync ? 'Última sincronización: ' + fechaHora(st.ultimaSync) + '.' : 'Aún no has sincronizado.'}</p>
        <button type="button" class="btn block" data-action="sync-export">Exportar paquete de sincronización</button>
        <label class="btn ghost block file">Recibir paquete y fusionar<input type="file" id="a-sync" accept="application/json,.json"></label>

        <h3>Privacidad</h3>
        <p class="muted small">Tus cuentas viven solo en el almacenamiento de este navegador; no hay cuentas ni servidor de Cuadre. La web es pública y GitHub Pages puede registrar la visita como cualquier web. Ojo: todo lo publicado en <b>vicent-cao02.github.io</b> comparte el mismo origen y podría leer este almacenamiento.</p>

        <h3>Zona peligrosa</h3>
        <button type="button" class="btn danger-ghost block" data-action="reiniciar">Borrar todos los datos</button>
        <p class="muted small center">Cuadre · Tu reventa, en claro · funciona sin conexión</p>
      </div>`, panel => {
      $$('[data-tema]', panel).forEach(b => b.addEventListener('click', () => {
        S.state.settings.tema = b.dataset.tema; S.save(); aplicarTema();
        $$('[data-tema]', panel).forEach(x => x.classList.toggle('on', x === b));
      }));
      if (navigator.storage && navigator.storage.estimate) {
        navigator.storage.estimate().then(info => {
          const usado = Number(info.usage) || 0;
          const cuota = Number(info.quota) || 0;
          const mb = n => `${(n / 1024 / 1024).toFixed(2)} MB`;
          const el = $('#storage-info', panel);
          if (el) el.textContent = cuota ? `Cuadre y este sitio usan ${mb(usado)} de ${mb(cuota)} disponibles.` : `Cuadre usa aproximadamente ${mb(usado)} en este navegador.`;
        }).catch(() => {});
      }
      $('#a-import', panel).addEventListener('change', async e => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const txt = await file.text();
          const an = S.analizarCopia(txt);
          if (!an.ok) { toast(an.error); return; }
          importPendiente = txt;
          const c = an.cifras;
          const por = Object.entries(c.porMoneda).map(([m, x]) => `<span>${m}: ventas ${money(x.ventasC, m)} · cobrado ${money(x.pagosC, m)} · por cobrar ${money(x.deudaC, m)}</span>`).join('');
          openSheet(`${sheetHead('Revisar copia antes de restaurar')}
            <p>Esta copia tiene <b>${c.productos} productos</b>, <b>${c.puntos} puntos</b>, <b>${c.visitas} visitas</b> y <b>${c.ventas} ventas</b>.</p>
            <div class="mini-sum boxed">${por || '<span>Sin totales</span>'}</div>
            <p class="small">Restaurarla <b>reemplaza todos los datos actuales</b> de este teléfono. Si no estás seguro, haz antes una copia.</p>
            <button class="btn primary block" data-action="confirmar-importar">Restaurar esta copia</button>
            <button class="btn block" data-action="ajustes">Cancelar</button>`);
        } catch (err) { toast(err.message || String(err)); }
      });
      $('#a-sync', panel).addEventListener('change', async e => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const txt = await file.text();
          const res = S.importarSincronizacion(txt);
          closeSheet(); render();
          toast(`Sincronizado: ${res.anadidos} nuevos, ${res.actualizados} actualizados`);
          if (res.conflictos.length) {
            alert('Sincronizado con avisos:\n' + res.conflictos.slice(0, 8).join('\n'));
          }
        } catch (err) { toast(err.message || String(err)); }
      });
    });
  }

  async function importarCopiaConfirmada() {
    if (!importPendiente) return;
    try {
      S.importar(importPendiente);
      importPendiente = null;
      closeSheet(); go('resumen');
      toast('Datos restaurados');
    } catch (err) { toast(err.message || String(err)); }
  }

  /* ---------- Modo punto de venta ---------- */

  function vPuntoVenta() {
    const p = S.punto(S.state.settings.puntoActivo);
    if (!p) return `<section class="card"><p>No hay un punto seleccionado.</p><button class="btn primary" data-action="salir-modo-punto">Volver al modo dueño</button></section>`;
    const inv = S.inventarioPunto(p.id);
    const r = S.resumenPunto(p.id);
    const tot = m => r.porMoneda[m];
    const publico = {};
    for (const v of S.state.ventas) {
      if (!v.anulada && v.puntoId === p.id) publico[v.moneda] = (publico[v.moneda] || 0) + C.importePorCantidad(v.precioPuntoC, v.cantidad);
    }
    let html = `<section class="card">
      <p class="eyebrow">Estás en modo punto de venta</p>
      <h2>${esc(p.nombre)}</h2>
      <p class="muted small">Solo ves tu mercancía y puedes registrar ventas. No puedes cambiar precios, inventario del dueño ni ver sus ganancias.</p>
    </section>`;
    html += `<div class="section-title">Mi mercancía</div>`;
    html += inv.length ? inv.map(({ producto, cantidad }) => `<article class="card pos-card">
      <div class="row-between"><h3>${esc(producto.nombre)}</h3><span class="badge">${cantidad} uds</span></div>
      <p class="muted small">Precio al público: <b>${money(producto.precioPuntoC, producto.moneda)}</b></p>
      <button class="btn primary small" data-action="pos-vender" data-id="${esc(producto.id)}">Registrar venta</button>
    </article>`).join('') : '<p class="muted center pad">No tienes mercancía por vender.</p>';
    if (inv.length) html += `<p class="muted small center">Toque «Registrar venta» para descontar del inventario y anotar lo que se vendió.</p>`;
    html += `<section class="card"><h3>Cuentas con el dueño</h3>${MONEDAS.filter(m => tot(m).ventasC || tot(m).pagosC).map(m => `
      <dl class="account">
        <div><dt>Vendido al público</dt><dd>${money(publico[m] || 0, m)}</dd></div>
        <div class="sub"><dt>Le corresponde al dueño</dt><dd>${money(tot(m).ventasC, m)}</dd></div>
        <div class="total"><dt>Le debes</dt><dd>${money(tot(m).deudaC, m)}</dd></div>
      </dl>`).join('') || '<p class="muted small">Todavía no hay ventas.</p>'}
      <button class="btn small" data-action="salir-modo-punto">Volver al modo dueño</button>
    </section>`;
    return html;
  }

  function abrirVentaPos(productoId) {
    const p = S.producto(productoId);
    const puntoId = S.state.settings.puntoActivo;
    if (!p) return;
    const disp = S.stockEnPunto(puntoId, p.id);
    openSheet(`${sheetHead('Registrar venta')}
      <form id="f-pos" class="form" novalidate>
        <p><b>${esc(p.nombre)}</b></p>
        <p class="muted small">Quedan ${disp} uds · precio al público ${money(p.precioPuntoC, p.moneda)}</p>
        <label>Unidades<input name="cantidad" type="number" inputmode="numeric" min="1" max="${disp}" step="1" value="1"></label>
        <label>Fecha<input name="fecha" type="date" value="${hoy()}"></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary block">Guardar venta</button>
      </form>`, panel => {
      const f = $('#f-pos', panel);
      f.addEventListener('submit', e => {
        e.preventDefault();
        try {
          const cantidad = enteroDesdeInput(f.cantidad.value);
          if (!(cantidad >= 1)) throw new Error('Escribe al menos una unidad');
          S.registrarVenta({ puntoId, productoId: p.id, cantidad, fecha: f.fecha.value || hoy(), origen: 'punto' });
          closeSheet(); render(); toast('Venta registrada');
        } catch (err) { errorForm(panel, err); }
      });
    });
  }

  /* ---------- Acciones globales ---------- */

  function confirmarYHacer(msg, fn) {
    if (!confirm(msg)) return;
    try { fn(); render(); } catch (e) { toast(e.message || String(e)); }
  }

  const actions = {
    go: t => go(t.dataset.tab),
    close: closeSheet,
    ajustes: () => {
      if (S.state.settings.modo === 'punto') {
        if (!confirm('¿Salir del modo punto de venta y volver al modo dueño?')) return;
        S.state.settings.modo = 'dueno';
        S.save(); render();
        return;
      }
      abrirAjustes();
    },
    ayuda,
    'ver-moneda': t => { ui.mon = t.dataset.m; render(); },
    copia: exportarCopia,
    'exportar-csv': exportarCSV,
    'sync-export': exportarSync,
    'confirmar-importar': importarCopiaConfirmada,
    'nuevo-producto': () => abrirProductoForm(),
    'editar-producto': t => abrirProductoForm(t.dataset.id),
    'borrar-producto': t => {
      const p = S.producto(t.dataset.id);
      if (!p) return;
      confirmarYHacer(`¿Eliminar "${p.nombre}"?`, () => {
        S.crearDeshacer('producto eliminado');
        S.borrarProducto(p.id);
        closeSheet();
        toast('Producto eliminado', { texto: 'Deshacer', onClick: () => { try { S.deshacer(); closeSheet(); render(); toast('Producto restaurado'); } catch (err) { toast(err.message); } } });
      });
    },
    'abrir-compra': t => abrirCompraForm(t.dataset.producto),
    'abrir-entrega': t => abrirEntregaForm(t.dataset.punto, t.dataset.producto),
    'abrir-venta': t => abrirVentaForm(t.dataset.punto, t.dataset.producto),
    'abrir-pago': t => abrirPagoForm(t.dataset.punto),
    'abrir-gasto': t => abrirGastoForm(t.dataset.punto),
    'abrir-merma': t => abrirMermaForm(t.dataset.producto),
    'abrir-devolucion': t => abrirDevolucionForm(t.dataset.punto, t.dataset.producto),
    'nueva-visita': t => abrirVisitaForm(t.dataset.punto),
    'editar-visita': t => abrirVisitaForm(null, t.dataset.id),
    'anular-visita': t => {
      const v = S.state.visitas.find(x => x.id === t.dataset.id);
      if (!v) return;
      confirmarYHacer('¿Anular esta visita? Se guardará en el historial como anulada y sus ventas, devoluciones y pagos dejarán de contar.', () => {
        S.crearDeshacer('visita anulada');
        S.anularVisita(v.id, 'Anulada desde Movimientos'); toast('Visita anulada');
      });
    },
    'anular-registro': t => {
      confirmarYHacer('¿Anular este registro? Quedará guardado en el historial como anulado.', () => {
        S.anular(t.dataset.tipo, t.dataset.id, 'Anulado desde Movimientos'); toast('Registro anulado');
      });
    },
    'compartir-visita': t => compartirVisita(t.dataset.id),
    'nuevo-punto': () => abrirPuntoForm(),
    'editar-punto': t => abrirPuntoForm(t.dataset.id),
    'abrir-punto': t => abrirPunto(t.dataset.id),
    'filtrar-mov': t => { ui.movFiltro = t.dataset.f; render(); },
    'modo-dueno': () => { S.state.settings.modo = 'dueno'; S.save(); closeSheet(); render(); },
    'modo-punto': () => {
      if (!S.state.puntos.length) return toast('Crea primero un punto de venta');
      openSheet(`${sheetHead('¿Qué punto de venta es?')}
        <p class="muted small">Esta pantalla solo mostrará su mercancía y permitirá registrar ventas.</p>
        ${S.state.puntos.map(p => `<button class="btn block" data-action="entrar-modo-punto" data-id="${esc(p.id)}">${esc(p.nombre)}</button>`).join('')}`);
    },
    'entrar-modo-punto': t => {
      S.state.settings.modo = 'punto';
      S.state.settings.puntoActivo = t.dataset.id;
      S.save(); closeSheet(); ui.tab = 'resumen'; render(); window.scrollTo(0, 0);
      const url = new URL(location.href);
      url.searchParams.set('punto', t.dataset.id);
      history.replaceState({}, '', url);
    },
    'salir-modo-punto': () => {
      S.state.settings.modo = 'dueno';
      S.state.settings.puntoActivo = null;
      S.save(); render();
      const url = new URL(location.href);
      url.searchParams.delete('punto');
      history.replaceState({}, '', url);
    },
    'pos-vender': t => abrirVentaPos(t.dataset.id),
    'calc-crear': () => {
      const c = ui.calc;
      const costo = C.parseImporte(c.costo), precio = C.parseImporte(c.precio), punto = C.parseImporte(c.punto) || 0;
      if (!(costo >= 0) || !(precio > 0)) return toast('Completa el costo y tu precio');
      abrirProductoForm(null, {
        moneda: c.moneda, costoPromC: Math.round(costo * 100), precioDuenoC: Math.round(precio * 100),
        precioPuntoC: Math.round(Math.max(precio, punto) * 100)
      });
    },
    'descargar-crudo': () => {
      try {
        const raw = localStorage.getItem(S.KEY) || localStorage.getItem(S.LEGACY_KEY) || '';
        descargar(raw, 'cuadre-datos-crudos.txt');
      } catch (err) { toast(err.message || String(err)); }
    },
    reiniciar: () => {
      if (!confirm('¿Borrar TODOS los datos: productos, puntos, compras, ventas, visitas y pagos? Podrás deshacer inmediatamente.')) return;
      if (!confirm('¿Seguro? Te recomiendo hacer antes una copia de seguridad.')) return;
      S.crearDeshacer('datos reiniciados');
      S.reiniciar(); closeSheet(); go('resumen');
      toast('Datos borrados', { texto: 'Deshacer', onClick: () => { try { S.deshacer(); closeSheet(); render(); toast('Datos restaurados'); } catch (err) { toast(err.message); } } });
    }
  };

  async function compartirVisita(id) {
    const v = S.state.visitas.find(x => x.id === id);
    if (!v) return;
    const d = datosVisita(v);
    const p = S.punto(v.puntoId);
    const lineas = d.va.map(it => `• ${it.nombre || (S.producto(it.productoId) || {}).nombre || 'Producto'}: ${it.cantidad} × ${money(it.precioDuenoC, it.moneda)} = ${money(C.importePorCantidad(it.precioDuenoC, it.cantidad), it.moneda)}`);
    const totales = Object.entries(d.porMoneda).map(([m, x]) => `Total en ${NOMBRE_MONEDA[m].toLowerCase()}: ${money(x.ventasC, m)}`);
    const text = [`Cuadre — ${fechaCorta(v.fecha)}`, p ? p.nombre : '', '', ...(lineas.length ? lineas : ['Sin ventas en esta visita']), '', ...totales].join('\n');
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('Copiado. Pégalo en WhatsApp'); }
    catch (_) { prompt('Copia este texto:', text); }
  }

  /* ---------- Eventos globales ---------- */

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const fn = actions[t.dataset.action];
    if (!fn) return;
    e.preventDefault();
    try {
      const r = fn(t, e);
      if (r && typeof r.catch === 'function') r.catch(err => toast(err.message || String(err)));
    } catch (err) { console.error(err); toast(err.message || 'Algo salió mal'); }
  });

  document.addEventListener('keydown', e => {
    const sheet = $('#sheet');
    const abierto = sheet && !sheet.classList.contains('hidden');
    if (e.key === 'Escape') { closeSheet(); return; }
    if (!abierto) return;
    if (e.key === 'Tab') {
      const focos = $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', sheet)
        .filter(el => el.offsetParent !== null);
      if (!focos.length) return;
      const first = focos[0], last = focos[focos.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  window.addEventListener('online', () => { if (S.state.settings.modo !== 'punto') render(); });
  window.addEventListener('offline', () => { if (S.state.settings.modo !== 'punto') render(); });

  /* ---------- Arranque ---------- */

  aplicarTema();
  const puntoUrl = new URL(location.href).searchParams.get('punto');
  if (puntoUrl && S.punto(puntoUrl)) {
    S.state.settings.modo = 'punto';
    S.state.settings.puntoActivo = puntoUrl;
    S.save();
  }
  if (S.state.settings.modo === 'punto' && !S.punto(S.state.settings.puntoActivo)) {
    S.state.settings.modo = 'dueno';
    S.state.settings.puntoActivo = null;
    S.save();
  }
  render();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(error => console.error('No se pudo registrar el service worker', error));
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();

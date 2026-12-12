/* Cuadre — pantallas e interacción. */
(() => {
  'use strict';

  const S = Store;
  S.load();

  /* ---------- Utilidades ---------- */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = s =>
    String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const num = v => {
    const n = parseFloat(String(v ?? '').replace(/[\s$]/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : NaN;
  };
  const r1 = n => Math.round(n * 10) / 10;
  const r2 = n => Math.round(n * 100) / 100;
  const NOMBRE_MONEDA = { USD: 'Dólares', CUP: 'Pesos' };
  const money = (n, cur = 'USD') => {
    const v = r2(n || 0);
    const abs = Math.abs(v);
    if (cur === 'CUP') {
      return (v < 0 ? '-' : '') + abs.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' CUP';
    }
    return (v < 0 ? '-$' : '$') + abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  const signed = (n, cur) => (n > 0 ? '+' : '') + money(n, cur);
  // Varias monedas juntas, sin convertir: "$120.00 + 5,500 CUP".
  const moneyMulti = (por, campo, sep = ' + ') => {
    const partes = Object.entries(por).filter(([, t]) => t[campo]).map(([m, t]) => money(t[campo], m));
    return partes.length ? partes.join(sep) : money(0);
  };
  const prefijo = cur => (cur === 'CUP' ? 'CUP' : '$');
  const segMoneda = (actual, attr) =>
    `<div class="seg mon" role="group" aria-label="Moneda">${S.MONEDAS.map(
      m => `<button type="button" class="${m === actual ? 'on' : ''}" ${attr}="${m}">${NOMBRE_MONEDA[m]} (${m})</button>`
    ).join('')}</div>`;
  const pct = n => (Number.isFinite(n) ? `${r1(n).toLocaleString('en-US')}%` : '—');
  const hoy = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  };
  const fecha = iso =>
    new Date(iso + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  const nombreMes = (ym, corto = false) =>
    new Date(ym + '-15T12:00:00').toLocaleDateString('es-ES', corto ? { month: 'short' } : { month: 'long', year: 'numeric' });
  const diasDesde = iso => Math.floor((Date.now() - new Date(iso + 'T12:00:00')) / 864e5);

  const MARGENES = [10, 15, 20, 25, 30, 40];

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2400);
  }

  function openSheet(html, mount) {
    const panel = $('#sheet .sheet-panel');
    panel.innerHTML = html;
    $('#sheet').classList.remove('hidden');
    document.body.classList.add('noscroll');
    panel.scrollTop = 0;
    if (mount) mount(panel);
  }

  function closeSheet() {
    $('#sheet').classList.add('hidden');
    document.body.classList.remove('noscroll');
  }

  const sheetHead = titulo =>
    `<div class="sheet-head"><h2>${titulo}</h2><button type="button" class="icon-btn" data-action="close" aria-label="Cerrar">✕</button></div>`;

  /* Precio de compra ⇄ % de ganancia ⇄ precio de venta, siempre sincronizados. */
  function enlazarPrecio({ costo, margen, precio, getCosto, onChange }) {
    const syncPrecio = () => {
      const c = getCosto();
      const m = num(margen.value);
      if (c > 0 && Number.isFinite(m)) precio.value = r2(c * (1 + m / 100));
    };
    const syncMargen = () => {
      const c = getCosto();
      const p = num(precio.value);
      margen.value = c > 0 && p > 0 ? r1((p / c - 1) * 100) : '';
    };
    const costoCambio = () => {
      if (margen.value !== '') syncPrecio();
      else syncMargen();
      onChange();
    };
    costo.addEventListener('input', costoCambio);
    margen.addEventListener('input', () => {
      syncPrecio();
      onChange();
    });
    precio.addEventListener('input', () => {
      syncMargen();
      onChange();
    });
    return {
      costoCambio,
      setMargen(m) {
        margen.value = m;
        syncPrecio();
        onChange();
      }
    };
  }

  const chipsMargen = actual =>
    `<div class="chips">${MARGENES.map(
      x => `<button type="button" class="chip ${Number(actual) === x ? 'on' : ''}" data-mk="${x}">${x}%</button>`
    ).join('')}</div>`;

  function marcarChips(panel, valor) {
    $$('[data-mk]', panel).forEach(b => b.classList.toggle('on', Number(b.dataset.mk) === num(valor)));
  }

  /* ---------- Navegación ---------- */

  const ui = {
    tab: 'resumen',
    buscar: '',
    mesSel: null,
    mon: null, // moneda que se ve en el Resumen
    calc: { moneda: 'USD', costo: '', margen: '20', precio: '', cant: '', mercado: '', res: null }
  };

  const TITULOS = {
    resumen: 'Resumen',
    productos: 'Productos',
    visita: 'Visita al punto de venta',
    historial: 'Historial',
    precios: 'Calcular precio'
  };

  function go(tab) {
    ui.tab = tab;
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    $('#title').textContent = TITULOS[ui.tab];
    $$('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
    const vistas = { resumen: vResumen, productos: vProductos, visita: vVisita, historial: vHistorial, precios: vPrecios };
    $('#view').innerHTML = vistas[ui.tab]();
    document.body.classList.toggle('con-paybar', ui.tab === 'visita' && !!$('#paybar'));
    const binds = { resumen: bindResumen, productos: bindProductos, visita: bindVisita, precios: bindPrecios };
    if (binds[ui.tab]) binds[ui.tab]();
  }

  /* ---------- Resumen ---------- */

  const stat = (titulo, valor, nota, cls = '') =>
    `<div class="card stat ${cls}"><small>${titulo}</small><strong>${valor}</strong><span>${nota}</span></div>`;

  function avisoCopia() {
    const st = S.state.settings;
    if (!S.state.productos.length) return '';
    if (st.ultimaCopia && diasDesde(st.ultimaCopia) < 14) return '';
    return `<div class="notice">
      <div><b>Haz una copia de seguridad</b><br><span>${
        st.ultimaCopia ? `La última fue hace ${diasDesde(st.ultimaCopia)} días.` : 'Los datos solo están en este móvil.'
      }</span></div>
      <button class="btn small" data-action="copia">Copiar</button>
    </div>`;
  }

  function vResumen() {
    const todos = S.todos();
    if (!todos.length) {
      return `<section class="empty">
        <div class="empty-art" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/></svg>
        </div>
        <h2>Empecemos</h2>
        <p>Registra el primer lote que entregas en consignación: cuántas unidades son, cuánto te costaron y a qué precio se venderán.</p>
        <button class="btn primary block" data-action="nuevo-producto">Añadir el primer producto</button>
        <button class="btn ghost block" data-action="go" data-tab="precios">Calcular un precio de venta</button>
      </section>`;
    }

    const usadas = S.monedasUsadas();
    if (!usadas.includes(ui.mon)) ui.mon = usadas[0];
    const M = ui.mon;
    const m$ = n => money(n, M);
    const r = S.resumen(M);
    const partRec = r.cobrado > 0 ? (r.recuperado / r.cobrado) * 100 : 0;
    const progInv = r.inversion > 0 ? (r.recuperado / r.inversion) * 100 : 0;
    const margenMedio = r.recuperado > 0 ? (r.ganancia / r.recuperado) * 100 : NaN;
    const deM = S.todos(M);
    const lentos = todos.filter(x => x.s.quedan > 0 && x.s.sinVenta >= 3);
    const perdidas = todos.filter(x => x.s.quedan > 0 && x.s.margenU <= 0);
    const ultima = [...S.state.visitas].sort(S.ordenVisitas)[0];
    const orden = [...todos.filter(x => x.s.quedan > 0), ...todos.filter(x => x.s.quedan === 0)];
    const top = deM.filter(x => x.s.ganancia > 0).sort((a, b) => b.s.ganancia - a.s.ganancia).slice(0, 3);

    return `
      ${avisoCopia()}
      ${usadas.length > 1 ? `<div class="seg mon" role="group" aria-label="Ver cuentas en">${usadas
        .map(m => `<button type="button" class="${m === M ? 'on' : ''}" data-action="ver-moneda" data-m="${m}">${NOMBRE_MONEDA[m]} (${m})</button>`)
        .join('')}</div>` : ''}
      <section class="card hero">
        <p class="eyebrow">Has cobrado en total${usadas.length > 1 ? ` · en ${NOMBRE_MONEDA[M].toLowerCase()}` : ''}</p>
        <p class="hero-num">${m$(r.cobrado)}</p>
        ${
          r.cobrado > 0
            ? `<div class="split" aria-hidden="true">
                 <span class="s-inv" style="width:${partRec}%"></span><span class="s-gan" style="width:${100 - partRec}%"></span>
               </div>
               <div class="legend">
                 <div><i class="dot inv"></i>Inversión recuperada<strong>${m$(r.recuperado)}</strong></div>
                 <div><i class="dot gan"></i>Tu ganancia<strong>${m$(r.ganancia)}</strong><small>${pct(margenMedio)} sobre lo invertido</small></div>
               </div>`
            : `<p class="muted">Todavía no hay ventas. Cuando vayas a verla, apunta lo que vendió en <b>Visita</b>.</p>`
        }
      </section>

      <section class="grid2">
        ${stat('En el punto de venta', `${r.quedan} uds`, `Valen ${m$(r.pendienteTia)} a tu precio`)}
        ${stat('Ganancia por llegar', m$(r.gananciaPendiente), 'Si se vende todo lo que queda', 'gan')}
        ${stat('Inversión por recuperar', m$(r.pendienteCosto), 'Tu dinero que sigue en mercancía')}
        ${stat('Unidades vendidas', `${r.vendidas} / ${r.entregadas}`, `${pct(r.entregadas ? (r.vendidas / r.entregadas) * 100 : 0)} de lo entregado`)}
      </section>

      <section class="card">
        <div class="row-between"><h3>Inversión recuperada</h3><strong>${pct(progInv)}</strong></div>
        <div class="bar"><span style="width:${Math.min(100, progInv)}%"></span></div>
        <p class="muted small">${m$(r.recuperado)} de ${m$(r.inversion)} invertidos</p>
      </section>

      ${S.state.visitas.length ? graficaMeses(M) : ''}

      ${
        lentos.length
          ? `<section class="alert warn">
              <b>Se están moviendo lento</b>
              <p>${lentos.map(x => esc(x.p.nombre)).join(', ')} ${lentos.length > 1 ? 'llevan' : 'lleva'} 3 visitas o más sin venderse. Bajar un poco el precio te ayuda a recuperar el dinero y volver a invertirlo.</p>
            </section>`
          : ''
      }
      ${
        perdidas.length
          ? `<section class="alert bad">
              <b>Precio por debajo del costo</b>
              <p>${perdidas.map(x => esc(x.p.nombre)).join(', ')}: con el precio actual pierdes dinero en cada unidad.</p>
            </section>`
          : ''
      }

      ${
        top.length
          ? `<div class="section-title">Lo que más ganancia te ha dejado</div>
             <section class="card list-plain">
               ${top
                 .map(
                   ({ p, s }, i) => `<button class="rank" data-action="editar-producto" data-id="${p.id}">
                     <span class="rank-n">${i + 1}</span>
                     <span class="rank-name">${esc(p.nombre)}<small>${s.vendido} vendidos · ${pct(s.margenPct)} de margen</small></span>
                     <b class="txt-gan">${m$(s.ganancia)}</b>
                   </button>`
                 )
                 .join('')}
             </section>`
          : ''
      }

      <div class="row-between section-title"><span>Productos</span><button class="link" data-action="go" data-tab="productos">Ver todos</button></div>
      <section class="card list-plain">
        ${orden.slice(0, 6).map(miniProducto).join('')}
      </section>

      ${ultima ? `<div class="section-title">Última visita</div>${cardVisita(ultima, false)}` : ''}
    `;
  }

  /* Gráfica de ganancia por mes (una sola serie). Tocar una barra muestra su detalle. */
  function graficaMeses(M) {
    const meses = S.porMes(6, M);
    const max = Math.max(...meses.map(m => m.ganancia), 0);
    if (ui.mesSel == null || !meses.some(m => m.ym === ui.mesSel)) ui.mesSel = meses[meses.length - 1].ym;
    return `<section class="card">
      <h3>Tu ganancia por mes</h3>
      <p class="chart-readout" id="mes-readout">${lecturaMes(meses.find(m => m.ym === ui.mesSel), M)}</p>
      <div class="chart" role="img" aria-label="Ganancia de los últimos 6 meses">
        ${meses
          .map(m => {
            const h = max > 0 ? Math.max(0, (m.ganancia / max) * 100) : 0;
            return `<button class="col ${m.ym === ui.mesSel ? 'sel' : ''}" data-ym="${m.ym}" aria-label="${nombreMes(m.ym)}: ${money(m.ganancia, M)}">
              <span class="col-track"><span class="col-bar" style="height:${h}%"></span></span>
              <span class="col-label">${nombreMes(m.ym, true).replace('.', '')}</span>
            </button>`;
          })
          .join('')}
      </div>
    </section>`;
  }

  const lecturaMes = (m, M) =>
    `<span class="cap">${nombreMes(m.ym)}</span> · Ganancia <b>${money(m.ganancia, M)}</b> · Cobrado ${money(m.cobrado, M)} · ${m.uds} uds`;

  function bindResumen() {
    const meses = S.porMes(6, ui.mon);
    $$('.chart .col').forEach(b =>
      b.addEventListener('click', () => {
        ui.mesSel = b.dataset.ym;
        $$('.chart .col').forEach(x => x.classList.toggle('sel', x === b));
        $('#mes-readout').innerHTML = lecturaMes(meses.find(m => m.ym === ui.mesSel), ui.mon);
      })
    );
  }

  function miniProducto({ p, s }) {
    return `<button class="mini" data-action="editar-producto" data-id="${p.id}">
      <div class="row-between"><span class="mini-name">${esc(p.nombre)}</span><span class="muted small">${
        s.quedan === 0 ? 'Agotado' : `Quedan ${s.quedan}`
      }</span></div>
      <div class="bar thin"><span style="width:${s.progreso * 100}%"></span></div>
    </button>`;
  }

  /* ---------- Productos ---------- */

  function vProductos() {
    const todos = S.todos();
    const nuevo = `<button class="btn primary block" data-action="nuevo-producto">+ Nuevo producto</button>`;
    if (!todos.length) {
      return `${nuevo}<p class="muted center pad">Aún no hay productos. Añade el primer lote que entregas en consignación.</p>`;
    }
    const activos = todos.filter(x => x.s.quedan > 0);
    const agotados = todos.filter(x => x.s.quedan === 0);
    return `
      ${nuevo}
      ${
        todos.length > 4
          ? `<input type="search" id="buscar" class="search" placeholder="Buscar producto…" value="${esc(ui.buscar)}" autocomplete="off">`
          : ''
      }
      ${activos.length ? `<div class="section-title grupo">En el punto de venta · ${activos.length}</div>${activos.map(cardProducto).join('')}` : ''}
      ${agotados.length ? `<div class="section-title grupo">Vendidos por completo · ${agotados.length}</div>${agotados.map(cardProducto).join('')}` : ''}
      <p class="muted center pad hidden" id="sin-resultados">Ningún producto coincide.</p>
    `;
  }

  function bindProductos() {
    const input = $('#buscar');
    if (!input) return;
    const filtrar = () => {
      ui.buscar = input.value;
      const q = input.value.trim().toLowerCase();
      let visibles = 0;
      $$('.prod').forEach(c => {
        const ok = !q || c.dataset.nombre.includes(q);
        c.classList.toggle('hidden', !ok);
        if (ok) visibles++;
      });
      $$('.grupo').forEach(g => g.classList.toggle('hidden', !!q));
      $('#sin-resultados').classList.toggle('hidden', visibles > 0);
    };
    input.addEventListener('input', filtrar);
    if (ui.buscar) filtrar();
  }

  function cardProducto({ p, s }) {
    const mp = n => money(n, p.moneda);
    const badge =
      s.quedan === 0
        ? '<span class="badge ok">Agotado</span>'
        : s.sinVenta >= 3
          ? '<span class="badge warn">Lento</span>'
          : '';
    return `<article class="card prod" data-action="editar-producto" data-id="${p.id}" data-nombre="${esc(p.nombre.toLowerCase())}">
      <div class="row-between"><h3>${esc(p.nombre)}</h3><span class="badges"><span class="badge cur">${p.moneda}</span>${badge}</span></div>
      <p class="price-line">
        <span><small>Compra</small>${mp(p.costo)}</span>
        <span class="arrow" aria-hidden="true">→</span>
        <span><small>Venta</small><b>${mp(p.precioTia)}</b></span>
        <span class="badge ${s.margenU > 0 ? 'gan' : 'bad'}">${signed(s.margenU, p.moneda)} · ${pct(s.margenPct)}</span>
      </p>
      <div class="bar"><span style="width:${s.progreso * 100}%"></span></div>
      <div class="kv3">
        <div><small>Entregados</small><b>${p.cantidad}</b></div>
        <div><small>Vendidos</small><b>${s.vendido}</b></div>
        <div><small>Quedan</small><b>${s.quedan}</b></div>
      </div>
      <div class="kv3">
        <div><small>Cobrado</small><b>${mp(s.cobrado)}</b></div>
        <div><small>Ganancia</small><b class="txt-gan">${mp(s.ganancia)}</b></div>
        <div><small>Por cobrar</small><b>${mp(s.pendienteTia)}</b></div>
      </div>
      ${p.nota ? `<p class="muted small">${esc(p.nota)}</p>` : ''}
      <div class="row-actions">
        <button class="btn small" data-action="agregar-stock" data-id="${p.id}">+ Agregar stock</button>
      </div>
    </article>`;
  }

  function formProducto(p = null, pre = {}, stock = false) {
    const edit = !!p && !stock;
    const vend = edit ? S.stats(p).vendido : 0;
    const quedan = stock ? S.stats(p).quedan : 0;
    const v = p
      ? {
          ...p,
          cantidad: stock ? '' : p.cantidad,
          costo: stock ? (p.ultimoCosto ?? p.costo) : p.costo,
          fecha: stock ? hoy() : p.fecha,
          nota: stock ? '' : p.nota
        }
      : {
          nombre: pre.nombre ?? '',
          cantidad: pre.cantidad ?? '',
          costo: pre.costo ?? '',
          precioTia: pre.precioTia ?? '',
          moneda: pre.moneda ?? 'USD',
          fecha: hoy(),
          nota: pre.nota ?? ''
        };
    const margenIni = v.costo > 0 && v.precioTia > 0 ? r1((v.precioTia / v.costo - 1) * 100) : '';

    openSheet(
      `${sheetHead(stock ? 'Agregar stock' : edit ? 'Editar producto' : 'Nuevo producto')}
      <form id="fp" class="form" novalidate>
        <div class="field">
          <span class="field-label">¿En qué moneda lo compraste y lo cobras?</span>
          ${stock ? `<span class="badge cur">${v.moneda}</span>` : segMoneda(v.moneda, 'data-cur')}
          ${edit && vend ? '<p class="hint">Ya tiene ventas registradas: la moneda no se puede cambiar.</p>' : ''}
        </div>
        ${
          stock
            ? `<label>Producto<input value="${esc(v.nombre)}" disabled></label>
               <p class="hint">Quedan ${quedan} unidades. El nuevo costo se promediará con lo que queda; las ventas anteriores no cambian.</p>`
            : `<label>Producto<input name="nombre" value="${esc(v.nombre)}" placeholder="Ej: Perfume Carolina Herrera 100 ml" autocomplete="off"></label>`
        }
        <div class="row2">
          <label>Unidades<input name="cantidad" type="number" inputmode="numeric" min="1" step="1" value="${esc(v.cantidad)}" placeholder="20"></label>
          <label>${stock ? 'Fecha de entrada' : 'Fecha de entrega'}<input name="fecha" type="date" value="${esc(v.fecha)}"></label>
        </div>
        ${edit && vend ? `<p class="hint">Ya se han vendido ${vend}; no puedes poner menos unidades.</p>` : ''}
        <div class="seg" role="group" aria-label="Cómo escribir el precio de compra">
          <button type="button" class="on" data-modo="u">Compra por unidad</button>
          <button type="button" data-modo="t">Compra del lote entero</button>
        </div>
        <label><span id="lbl-costo">Precio de compra (cada uno)</span>
          <span class="money-in ${v.moneda === 'CUP' ? 'cup' : ''}"><i>${prefijo(v.moneda)}</i><input name="costo" inputmode="decimal" value="${esc(v.costo === '' ? '' : r2(v.costo))}" placeholder="0.00" autocomplete="off"></span>
        </label>
        <div class="row2 tight">
          <label>Tu ganancia %
            <span class="money-in suf"><input name="margen" inputmode="decimal" value="${esc(margenIni)}" placeholder="20" autocomplete="off"><i>%</i></span>
          </label>
          <label>Precio de venta
            <span class="money-in ${v.moneda === 'CUP' ? 'cup' : ''}"><i>${prefijo(v.moneda)}</i><input name="precioTia" inputmode="decimal" value="${esc(v.precioTia)}" placeholder="0.00" autocomplete="off"></span>
          </label>
        </div>
        ${chipsMargen(margenIni)}
        <div id="fp-preview" class="preview"></div>
        <label>${stock ? 'Nota de esta entrada (opcional)' : 'Nota (opcional)'}<input name="nota" value="${esc(v.nota)}" placeholder="Proveedor, tallas, colores…" autocomplete="off"></label>
        ${
          stock && p.entradas?.length
            ? `<details><summary>Entradas anteriores (${p.entradas.length})</summary><ul class="plain-list">${[...p.entradas].reverse().map(x => `<li>${esc(x.fecha || '')} · ${x.cantidad} uds · ${money(x.costo, p.moneda)} c/u${x.nota ? ` · ${esc(x.nota)}` : ''}</li>`).join('')}</ul></details>`
            : ''
        }
        <button class="btn primary block">${stock ? 'Guardar entrada' : edit ? 'Guardar cambios' : 'Añadir producto'}</button>
        ${
          edit
            ? `<button type="button" class="btn block" data-action="agregar-stock" data-id="${p.id}">+ Agregar stock</button>
               <button type="button" class="btn danger-ghost block" data-action="borrar-producto" data-id="${p.id}">Eliminar producto</button>`
            : ''
        }
      </form>`,
      panel => {
        const f = $('#fp', panel);
        let modo = 'u';
        let cur = v.moneda;
        const mf = n => money(n, cur);

        $$('[data-cur]', panel).forEach(b =>
          b.addEventListener('click', () => {
            if (edit && vend) return toast('Ya tiene ventas: la moneda no se puede cambiar');
            cur = b.dataset.cur;
            $$('[data-cur]', panel).forEach(x => x.classList.toggle('on', x === b));
            $$('.money-in:not(.suf)', panel).forEach(el => {
              el.classList.toggle('cup', cur === 'CUP');
              el.querySelector('i').textContent = prefijo(cur);
            });
            preview();
          })
        );

        const costoU = () => {
          const cant = num(f.cantidad.value);
          const c = num(f.costo.value);
          return modo === 't' ? (cant > 0 ? c / cant : NaN) : c;
        };

        const preview = () => {
          marcarChips(panel, f.margen.value);
          const cant = num(f.cantidad.value);
          const costo = costoU();
          const precio = num(f.precioTia.value);
          const box = $('#fp-preview', panel);
          if (stock && !(cant > 0)) {
            box.className = 'preview';
            box.textContent = 'Escribe cuántas unidades vas a agregar para calcular el nuevo costo promedio.';
            return;
          }
          if (!(costo > 0) || !(precio > 0)) {
            box.className = 'preview';
            box.innerHTML =
              modo === 't' && !(cant > 0)
                ? 'Escribe las unidades para saber cuánto te costó cada una.'
                : 'Escribe el precio de compra y elige tu % de ganancia o el precio de venta.';
            return;
          }
          const promedio = stock && cant > 0 ? (p.costo * quedan + costo * cant) / (quedan + cant) : costo;
          const inversion = stock ? p.costo * quedan + costo * cant : costo * cant;
          const m = precio - promedio;
          box.className = 'preview ' + (m > 0 ? 'ok' : 'bad');
          box.innerHTML =
            (stock
              ? `Costo promedio tras la entrada: <b>${mf(promedio)}</b> por unidad.<br>`
              : modo === 't'
                ? `Cada unidad te costó <b>${mf(costo)}</b>.<br>`
                : '') +
            (m > 0
              ? `Ganas <b>${mf(m)}</b> por unidad.` +
                (cant > 0
                  ? `<div class="mini-sum"><span>${stock ? 'Inventario invertido' : 'Inviertes'}<b>${mf(inversion)}</b></span><span>Cobrarás<b>${mf(precio * (stock ? quedan + cant : cant))}</b></span><span>Ganarás<b class="txt-gan">${mf(m * (stock ? quedan + cant : cant))}</b></span></div>`
                  : '')
              : `Con este precio <b>pierdes ${mf(-m)}</b> en cada unidad.`);
        };

        const link = enlazarPrecio({
          costo: f.costo,
          margen: f.margen,
          precio: f.precioTia,
          getCosto: costoU,
          onChange: preview
        });

        f.cantidad.addEventListener('input', () => (modo === 't' ? link.costoCambio() : preview()));

        $$('[data-modo]', panel).forEach(b =>
          b.addEventListener('click', () => {
            if (b.dataset.modo === modo) return;
            const cant = num(f.cantidad.value);
            const c = num(f.costo.value);
            // Convertimos lo escrito para no perderlo al cambiar de modo.
            if (c > 0 && cant > 0) f.costo.value = r2(b.dataset.modo === 't' ? c * cant : c / cant);
            modo = b.dataset.modo;
            $$('[data-modo]', panel).forEach(x => x.classList.toggle('on', x === b));
            $('#lbl-costo', panel).textContent = modo === 't' ? 'Lo que pagaste por todo el lote' : 'Precio de compra (cada uno)';
            preview();
          })
        );

        $$('[data-mk]', panel).forEach(b =>
          b.addEventListener('click', () => {
            if (!(costoU() > 0)) {
              toast('Primero escribe el precio de compra');
              f.costo.focus();
              return;
            }
            link.setMargen(b.dataset.mk);
          })
        );

        preview();

        f.addEventListener('submit', e => {
          e.preventDefault();
          const cant = num(f.cantidad.value);
          const costo = costoU();
          const precio = num(f.precioTia.value);
          const nombre = stock ? p.nombre : f.nombre.value.trim();
          if (!nombre) return toast('Ponle un nombre al producto');
          if (!(cant >= 1) || !Number.isInteger(cant)) return toast('Las unidades deben ser un número entero');
          if (cant < vend) return toast(`Ya se vendieron ${vend}; no puedes poner menos`);
          if (!(costo > 0)) return toast('Revisa el precio de compra');
          if (!(precio > 0)) return toast('Revisa el precio de venta');

          const guardarStock = producto => {
            const quedanActuales = S.stats(producto).quedan;
            const promedio = (producto.costo * quedanActuales + costo * cant) / (quedanActuales + cant);
            if (precio <= promedio && !confirm('El precio de venta es igual o menor que el costo promedio después de esta entrada: perderías dinero. ¿Guardar de todas formas?')) return;
            if (!S.agregarStock(producto.id, {
              cantidad: cant,
              costo,
              precioTia: precio,
              fecha: f.fecha.value || hoy(),
              nota: f.nota.value.trim()
            })) return toast('No se pudo guardar la entrada de stock');
            closeSheet();
            render();
            toast('Stock agregado al producto');
          };

          if (stock) return guardarStock(p);

          const existente = !edit && S.buscarProducto(nombre, cur);
          if (existente) {
            if (!confirm(`"${existente.nombre}" ya existe en ${cur}. ¿Quieres sumar estas ${cant} unidades a su inventario en vez de crear un duplicado?`)) {
              return toast('No se creó un duplicado. Puedes cambiar el nombre o sumar el inventario.');
            }
            return guardarStock(existente);
          }

          if (precio <= costo && !confirm('El precio de venta es igual o menor que el de compra: perderías dinero. ¿Guardar de todas formas?')) return;
          if (!S.guardarProducto({
            ...(edit ? { id: p.id } : {}),
            nombre,
            cantidad: cant,
            costo,
            precioTia: precio,
            moneda: cur,
            fecha: f.fecha.value || hoy(),
            nota: f.nota.value.trim()
          })) return toast('No se pudo guardar: revisa si ya existe un producto con ese nombre y moneda');
          closeSheet();
          render();
          toast(edit ? 'Cambios guardados' : 'Producto añadido');
        });
      }
    );
  }

  /* ---------- Visita ---------- */

  function borrador() {
    if (!S.state.borrador) S.state.borrador = { fecha: hoy(), cant: {}, nota: '' };
    return S.state.borrador;
  }

  function vVisita() {
    if (!S.state.productos.length) {
      return `<section class="empty"><h2>Sin productos</h2><p>Primero añade lo que has entregado en consignación.</p>
        <button class="btn primary block" data-action="nuevo-producto">Añadir producto</button></section>`;
    }
    const lista = S.todos().filter(x => x.s.quedan > 0);
    if (!lista.length) {
      return `<section class="empty"><h2>Todo vendido</h2><p>No quedan productos pendientes en este punto. Cuando entregues más, añádelos en Productos.</p>
        <button class="btn primary block" data-action="nuevo-producto">Añadir producto</button></section>`;
    }

    const d = borrador();
    for (const id of Object.keys(d.cant)) {
      const x = lista.find(y => y.p.id === id);
      if (!x) delete d.cant[id];
      else d.cant[id] = Math.min(d.cant[id], x.s.quedan);
    }

    return `
      <section class="card">
        <label>Fecha de la visita<input type="date" id="v-fecha" value="${esc(d.fecha)}"></label>
      </section>
      <div class="section-title">¿Cuántos vendió de cada uno?</div>
      <section class="card list-plain">
        ${lista
          .map(
            ({ p, s }) => `<div class="vrow ${d.cant[p.id] > 0 ? 'has' : ''}" data-id="${p.id}" data-max="${s.quedan}">
              <div class="vrow-info">
                <strong>${esc(p.nombre)}</strong>
                <span class="muted small">Tenía ${s.quedan} · ${money(p.precioTia, p.moneda)} c/u</span>
                <button type="button" class="link small" data-todos>Los vendió todos</button>
              </div>
              <div class="stepper">
                <button type="button" data-step="-1" aria-label="Menos">−</button>
                <input type="number" inputmode="numeric" min="0" max="${s.quedan}" value="${d.cant[p.id] || 0}" aria-label="Vendidos de ${esc(p.nombre)}">
                <button type="button" data-step="1" aria-label="Más">+</button>
              </div>
            </div>`
          )
          .join('')}
      </section>
      <section class="card">
        <label>Nota (opcional)<textarea id="v-nota" rows="2" placeholder="Ej: dice que el perfume grande está caro">${esc(d.nota)}</textarea></label>
      </section>
      <div class="paybar" id="paybar"></div>
    `;
  }

  function bindVisita() {
    if (!$('#paybar')) return;
    const d = borrador();

    const set = (row, n) => {
      const max = Number(row.dataset.max);
      n = Math.max(0, Math.min(max, Math.floor(Number(n) || 0)));
      d.cant[row.dataset.id] = n;
      $('input', row).value = n;
      row.classList.toggle('has', n > 0);
      S.save();
      paybar();
    };

    $$('.vrow').forEach(row => {
      const input = $('input', row);
      $$('[data-step]', row).forEach(b => b.addEventListener('click', () => set(row, Number(input.value) + Number(b.dataset.step))));
      input.addEventListener('change', () => set(row, input.value));
      input.addEventListener('focus', () => input.select());
      $('[data-todos]', row).addEventListener('click', () => set(row, row.dataset.max));
    });

    $('#v-fecha').addEventListener('change', e => {
      d.fecha = e.target.value || hoy();
      S.save();
    });
    $('#v-nota').addEventListener('input', e => {
      d.nota = e.target.value;
      S.save();
    });
    paybar();
  }

  function itemsBorrador() {
    const d = borrador();
    return Object.entries(d.cant)
      .filter(([, c]) => c > 0)
      .map(([pid, cant]) => {
        const p = S.producto(pid);
        return p ? { pid, nombre: p.nombre, moneda: p.moneda, cant, precioTia: p.precioTia, costo: p.costo } : null;
      })
      .filter(Boolean);
  }

  function paybar() {
    const v = { items: itemsBorrador() };
    const t = S.totVisita(v);
    const por = S.totPorMoneda(v);
    const lineas = Object.keys(por).length
      ? Object.entries(por)
          .map(
            ([m, x]) => `<strong>${money(x.cobrado, m)}</strong>
              <span>Inversión ${money(x.costo, m)} · <b class="txt-gan">Ganancia ${money(x.ganancia, m)}</b></span>`
          )
          .join('')
      : `<strong>${money(0)}</strong>`;
    $('#paybar').innerHTML = `
      <div class="pay-info">
        <small>${t.uds ? `Vendió ${t.uds} ud${t.uds > 1 ? 's' : ''} · te tiene que pagar` : 'Te tiene que pagar'}</small>
        ${lineas}
      </div>
      <button class="btn primary" data-action="guardar-visita">Guardar</button>`;
  }

  function guardarVisita() {
    const d = borrador();
    const items = itemsBorrador();
    if (
      !items.length &&
      !confirm('No has marcado ventas. ¿Guardar la visita como "sin ventas"? Sirve para detectar productos que se mueven lento.')
    )
      return;
    const v = S.guardarVisita({ fecha: d.fecha || hoy(), items, nota: (d.nota || '').trim() });
    go('resumen');
    recibo(v);
  }

  function textoRecibo(v) {
    const por = S.totPorMoneda(v);
    const lineas = v.items.map(
      it => `• ${it.nombre}: ${it.cant} × ${money(it.precioTia, it.moneda)} = ${money(it.cant * it.precioTia, it.moneda)}`
    );
    const totales = Object.entries(por).map(([m, t]) => `Total en ${NOMBRE_MONEDA[m].toLowerCase()}: ${money(t.cobrado, m)}`);
    return [`Cuadre — ${fecha(v.fecha)}`, '', ...(lineas.length ? lineas : ['Sin ventas en esta visita']), '', ...totales].join('\n');
  }

  async function compartirRecibo(id) {
    const v = S.state.visitas.find(x => x.id === id);
    if (!v) return;
    const text = textoRecibo(v);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast('Copiado. Pégalo en WhatsApp');
    } catch {
      prompt('Copia este texto:', text);
    }
  }

  function lineasVisita(v) {
    if (!v.items.length) return '<p class="muted small">Sin ventas en esta visita.</p>';
    return `<ul class="lines">${v.items
      .map(
        it => `<li><span>${esc(it.nombre)} <span class="muted">× ${it.cant}</span></span><span>${money(it.cant * it.precioTia, it.moneda)}</span></li>`
      )
      .join('')}</ul>`;
  }

  function recibo(v) {
    const por = S.totPorMoneda(v);
    const bloques = Object.entries(por)
      .map(
        ([m, t]) => `<div class="total-line"><span>Te pagó en ${NOMBRE_MONEDA[m].toLowerCase()}</span><strong>${money(t.cobrado, m)}</strong></div>
        <div class="legend boxed">
          <div><i class="dot inv"></i>Inversión recuperada<strong>${money(t.costo, m)}</strong></div>
          <div><i class="dot gan"></i>Tu ganancia<strong>${money(t.ganancia, m)}</strong></div>
        </div>`
      )
      .join('');
    openSheet(`
      ${sheetHead('Visita guardada')}
      <p class="muted">${fecha(v.fecha)}</p>
      ${lineasVisita(v)}
      ${bloques || `<div class="total-line"><span>Total que te pagó</span><strong>${money(0)}</strong></div>`}
      <button class="btn primary block" data-action="compartir-recibo" data-id="${v.id}">Compartir resumen</button>
      <p class="hint center">El mensaje solo lleva lo vendido y el total, no tu ganancia.</p>
    `);
  }

  /* ---------- Historial ---------- */

  function cardVisita(v, conAcciones = true) {
    const t = S.totVisita(v);
    const por = S.totPorMoneda(v);
    return `<details class="card visit">
      <summary>
        <div><b>${fecha(v.fecha)}</b><span class="muted small">${t.uds ? `${t.uds} uds vendidas` : 'Sin ventas'}</span></div>
        <div class="right">${
          Object.keys(por).length
            ? Object.entries(por)
                .map(([m, x]) => `<b>${money(x.cobrado, m)}</b><span class="small txt-gan">${x.ganancia ? signed(x.ganancia, m) : ''}</span>`)
                .join('')
            : `<b>${money(0)}</b>`
        }</div>
      </summary>
      ${lineasVisita(v)}
      ${Object.entries(por)
        .map(([m, x]) => `<p class="small muted">${NOMBRE_MONEDA[m]}: inversión recuperada ${money(x.costo, m)} · ganancia ${money(x.ganancia, m)}</p>`)
        .join('')}
      ${v.nota ? `<p class="small">“${esc(v.nota)}”</p>` : ''}
      ${
        conAcciones
          ? `<div class="row-actions">
              <button class="btn small" data-action="compartir-recibo" data-id="${v.id}">Compartir</button>
              <button class="btn small danger-ghost" data-action="borrar-visita" data-id="${v.id}">Borrar</button>
            </div>`
          : ''
      }
    </details>`;
  }

  function vHistorial() {
    const V = [...S.state.visitas].sort(S.ordenVisitas);
    if (!V.length) return `<p class="muted center pad">Aún no hay visitas. Registra aquí cada revisión de ventas y cobros.</p>`;
    const meses = new Map();
    for (const v of V) {
      const k = v.fecha.slice(0, 7);
      if (!meses.has(k)) meses.set(k, []);
      meses.get(k).push(v);
    }
    return [...meses]
      .map(([ym, vs]) => {
        const tot = {};
        for (const v of vs) {
          for (const [m, t] of Object.entries(S.totPorMoneda(v))) {
            tot[m] = tot[m] || { c: 0, g: 0 };
            tot[m].c += t.cobrado;
            tot[m].g += t.ganancia;
          }
        }
        const totTxt = Object.entries(tot)
          .map(([m, t]) => `<span>${money(t.c, m)} · <b class="txt-gan">${signed(t.g, m)}</b></span>`)
          .join('');
        return `<div class="month-head"><span>${nombreMes(ym)}</span><span class="month-tot">${totTxt}</span></div>
          ${vs.map(v => cardVisita(v)).join('')}`;
      })
      .join('');
  }

  /* ---------- Calculadora de precio (enfocada en ti) ---------- */

  function vPrecios() {
    const c = ui.calc;
    const cls = c.moneda === 'CUP' ? 'cup' : '';
    const pre = prefijo(c.moneda);
    return `
      <section class="card">
        ${segMoneda(c.moneda, 'data-ccur')}
        <label>Precio de compra (por unidad)
          <span class="money-in big ${cls}"><i>${pre}</i><input id="c-costo" inputmode="decimal" value="${esc(c.costo)}" placeholder="0.00" autocomplete="off"></span>
        </label>
        <label>Tu ganancia %
          <span class="money-in suf"><input id="c-margen" inputmode="decimal" value="${esc(c.margen)}" placeholder="20" autocomplete="off"><i>%</i></span>
        </label>
        ${chipsMargen(c.margen)}
        <label>Precio de venta
          <span class="money-in big ${cls}"><i>${pre}</i><input id="c-precio" inputmode="decimal" value="${esc(c.precio)}" placeholder="0.00" autocomplete="off"></span>
        </label>
        <p class="hint">Puedes escribir el % y te da el precio, o escribir el precio y te dice qué % ganas.</p>
        <label>Unidades (opcional)
          <input id="c-cant" type="number" inputmode="numeric" min="1" value="${esc(c.cant)}" placeholder="Para ver el total del lote">
        </label>
      </section>
      <div id="c-out">${calcOut()}</div>
      <details class="card market" ${c.mercado ? 'open' : ''}>
        <summary><b>Comprobar con el precio del mercado</b><span class="muted small">¿Queda margen para el punto de venta?</span></summary>
        <label>Precio al que se vende en el mercado
          <span class="money-in ${cls}"><i>${pre}</i><input id="c-mercado" inputmode="decimal" value="${esc(c.mercado)}" placeholder="Lo que cobra la competencia" autocomplete="off"></span>
        </label>
        <div id="c-mkt">${mercadoOut()}</div>
      </details>
      <section class="card tips">
        <h3>Ideas para poner precio</h3>
        <ul>
          <li><b>Mira primero el mercado.</b> Si tu precio de venta y el margen del punto superan lo que paga la gente, será difícil vender.</li>
          <li><b>Mejor ganar poco y vender rápido</b> que tener la mercancía parada: el dinero que recuperas lo vuelves a invertir.</li>
          <li><b>Si un producto lleva varias visitas sin venderse</b> (la app lo marca como <i>Lento</i>), bájale el precio.</li>
        </ul>
      </section>
    `;
  }

  function calcOut() {
    const mc = n => money(n, ui.calc.moneda);
    const C = num(ui.calc.costo);
    const P = num(ui.calc.precio);
    const N = num(ui.calc.cant);
    ui.calc.res = null;
    if (!(C > 0) || !(P > 0)) {
      return `<p class="muted center pad">Escribe el precio de compra y tu % de ganancia.</p>`;
    }
    const g = P - C;
    if (g <= 0) {
      return `<section class="alert bad"><b>Así pierdes dinero</b><p>Vendes a ${mc(P)} algo que te costó ${mc(C)}: pierdes ${mc(-g)} por unidad.</p></section>`;
    }
    ui.calc.res = { costo: C, precioTia: P, moneda: ui.calc.moneda, cantidad: N > 0 && Number.isInteger(N) ? N : '' };
    return `
      <section class="card result">
        <div class="kv2">
          <div><small>Vendes a</small><b class="big">${mc(P)}</b></div>
          <div><small>Ganas por unidad</small><b class="big txt-gan">${mc(g)}</b><span>${pct((g / C) * 100)} sobre la compra</span></div>
        </div>
        ${
          N > 0
            ? `<div class="mini-sum boxed">
                 <span>Inviertes<b>${mc(C * N)}</b></span>
                 <span>Cobrarás<b>${mc(P * N)}</b></span>
                 <span>Ganarás<b class="txt-gan">${mc(g * N)}</b></span>
               </div>`
            : ''
        }
        <button class="btn primary block" data-action="calc-crear">Crear producto con este precio</button>
      </section>`;
  }

  function mercadoOut() {
    const mc = n => money(n, ui.calc.moneda);
    const C = num(ui.calc.costo);
    const P = num(ui.calc.precio);
    const M = num(ui.calc.mercado);
    if (!(M > 0) || !(C > 0)) return `<p class="muted small">Escribe el precio del mercado para ver cuánto margen queda en el punto de venta.</p>`;
    if (M <= C) return `<p class="txt-bad small"><b>El mercado paga menos que tu compra.</b> Este producto no conviene: busca otro proveedor o cambia de producto.</p>`;
    const pMax = M / 1.2;
    const tieneP = P > 0;
    const margenPunto = tieneP ? M - P : NaN;
    return `
      ${
        tieneP
          ? margenPunto > 0
            ? `<p>Quedan <b>${mc(margenPunto)}</b> por unidad para el punto de venta (${pct((margenPunto / P) * 100)} sobre lo que te paga).</p>`
            : `<p class="txt-bad"><b>No queda margen para el punto de venta</b>: tu precio ya es igual o mayor que el del mercado.</p>`
          : ''
      }
      ${
        pMax > C
          ? `<p class="small muted">Para dejar al menos un 20% de margen en el punto, ofrece el producto por <b>${mc(pMax)}</b> como máximo: eso te deja un ${pct((pMax / C - 1) * 100)}.</p>
             <button type="button" class="btn small" id="c-usar-max">Usar ${mc(r2(pMax))}</button>`
          : `<p class="small muted">Con este precio de mercado no hay espacio para el margen del punto y tu ganancia.</p>`
      }`;
  }

  function bindPrecios() {
    const panel = $('#view');
    const costo = $('#c-costo');
    const margen = $('#c-margen');
    const precio = $('#c-precio');

    const actualizar = () => {
      ui.calc.costo = costo.value;
      ui.calc.margen = margen.value;
      ui.calc.precio = precio.value;
      marcarChips(panel, margen.value);
      $('#c-out').innerHTML = calcOut();
      $('#c-mkt').innerHTML = mercadoOut();
      bindUsarMax();
    };

    const link = enlazarPrecio({ costo, margen, precio, getCosto: () => num(costo.value), onChange: actualizar });

    const bindUsarMax = () => {
      const b = $('#c-usar-max');
      if (b)
        b.addEventListener('click', () => {
          precio.value = r2(num(ui.calc.mercado) / 1.2);
          precio.dispatchEvent(new Event('input'));
        });
    };

    $$('[data-mk]', panel).forEach(b => b.addEventListener('click', () => link.setMargen(b.dataset.mk)));
    $$('[data-ccur]', panel).forEach(b =>
      b.addEventListener('click', () => {
        ui.calc.moneda = b.dataset.ccur;
        render();
      })
    );
    $('#c-cant').addEventListener('input', e => {
      ui.calc.cant = e.target.value;
      $('#c-out').innerHTML = calcOut();
    });
    $('#c-mercado').addEventListener('input', e => {
      ui.calc.mercado = e.target.value;
      $('#c-mkt').innerHTML = mercadoOut();
      bindUsarMax();
    });

    // Si hay costo y % pero falta el precio (p. ej. al venir desde un producto), lo calculamos.
    if (num(costo.value) > 0 && margen.value !== '' && !(num(precio.value) > 0)) link.costoCambio();
    bindUsarMax();
  }

  /* ---------- Ajustes y copias ---------- */

  async function exportar() {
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
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    marcar();
  }

  function ajustes() {
    const st = S.state.settings;
    openSheet(
      `${sheetHead('Ajustes')}
      <div class="form">
        <p class="muted small">Cada producto va en su moneda (<b>USD</b> o <b>CUP</b>). Las cuentas se llevan por separado y nunca se convierten.</p>

        <h3>Copia de seguridad</h3>
        <p class="muted small">Los datos se guardan solo en este móvil. ${
          st.ultimaCopia ? `Última copia: ${fecha(st.ultimaCopia)}.` : 'Todavía no has hecho ninguna copia.'
        } Puedes mandártela por WhatsApp o Telegram.</p>
        <button type="button" class="btn block" data-action="copia">Hacer copia</button>
        <label class="btn ghost block file">Restaurar desde una copia<input type="file" id="a-import" accept="application/json,.json"></label>

        <h3>Zona peligrosa</h3>
        <button type="button" class="btn danger-ghost block" data-action="reiniciar">Borrar todos los datos</button>
        <p class="muted small center">Cuadre · Tu reventa, en claro · funciona sin conexión</p>
      </div>`,
      panel => {
        $('#a-import', panel).addEventListener('change', async e => {
          const file = e.target.files[0];
          if (!file) return;
          try {
            const texto = await file.text();
            if (!confirm('Esto reemplaza todos los datos actuales por los de la copia. ¿Continuar?')) return;
            S.importar(texto);
            closeSheet();
            render();
            toast('Datos restaurados');
          } catch (err) {
            toast(err.message || 'No se pudo leer el archivo');
          }
        });
      }
    );
  }

  /* ---------- Acciones globales ---------- */

  const actions = {
    go: t => {
      closeSheet();
      go(t.dataset.tab);
    },
    close: closeSheet,
    ajustes,
    copia: exportar,
    'nuevo-producto': () => formProducto(),
    'editar-producto': t => {
      const p = S.producto(t.dataset.id);
      if (p) formProducto(p);
    },
    'agregar-stock': t => {
      const p = S.producto(t.dataset.id);
      if (p) formProducto(p, {}, true);
    },
    'borrar-producto': t => {
      const p = S.producto(t.dataset.id);
      if (!p) return;
      if (S.stats(p).vendido > 0) {
        toast('Tiene ventas registradas: no se puede borrar');
        return;
      }
      if (!confirm(`¿Eliminar "${p.nombre}"?`)) return;
      S.borrarProducto(p.id);
      closeSheet();
      render();
      toast('Producto eliminado');
    },
    'guardar-visita': guardarVisita,
    'ver-moneda': t => {
      ui.mon = t.dataset.m;
      ui.mesSel = null;
      render();
    },
    'compartir-recibo': t => compartirRecibo(t.dataset.id),
    'borrar-visita': t => {
      if (!confirm('¿Borrar esta visita? Las unidades vuelven a contar como pendientes.')) return;
      S.borrarVisita(t.dataset.id);
      render();
      toast('Visita borrada');
    },
    'calc-crear': () => {
      if (ui.calc.res) formProducto(null, ui.calc.res);
    },
    reiniciar: () => {
      if (!confirm('¿Borrar TODOS los productos y visitas? No se puede deshacer.')) return;
      if (!confirm('¿Seguro? Te recomiendo hacer antes una copia de seguridad.')) return;
      S.reiniciar();
      closeSheet();
      go('resumen');
      toast('Datos borrados');
    }
  };

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const fn = actions[t.dataset.action];
    if (fn) {
      e.preventDefault();
      fn(t, e);
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeSheet();
  });

  /* ---------- Arranque ---------- */

  render();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(error => {
      console.error('No se pudo registrar el service worker', error);
    });
  }
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
})();

# Plan para terminar Cuadre

**Fecha:** 17 de diciembre de 2026
**App publicada:** <https://vicent-cao02.github.io/Cuadre/>
**Repositorio público:** <https://github.com/vicent-cao02/Cuadre>
**Código:** HTML, CSS y JavaScript sin dependencias; datos en el propio teléfono.

Cuadre ya sirve para el trabajo de todos los días: añadir un producto, registrar una visita y ver cuánto
te deben y cuánto ganas, en USD y CUP por separado, también sin conexión. Este plan dice **qué está
hecho, qué falta, en qué orden hacerlo y cómo saber que ya quedó terminada**.

---

## 0. Resumen para decidir rápido

- **Ya publicado:** la app está en GitHub Pages, con repositorio público y despliegue automático desde `main`.
- **Lo que ya funciona:** productos (con costo promedio y entradas de stock), visitas, historial, calculadora
  de precios, resumen, dos monedas sin convertir, copia/restauración en JSON, PWA instalable y uso sin conexión.
- **Decisión acordada para dos teléfonos:** tú usarás el modo dueño para administrar todos los puntos. Ella
  tendrá la misma app con las funciones operativas completas, pero limitada a su punto y sin compras ni
  administración de otros puntos. Ambos sincronizarán cambios por internet y conservarán una copia JSON
  manual como respaldo. Las entregas pueden registrarse desde cualquiera de los dos teléfonos y se verifican
  al cuadrar.
- **Lo más urgente** antes de dármela por terminada:
  1. que un fallo al guardar nunca sea silencioso y que restaurar una copia valide y proteja los datos;
  2. arreglar la lectura de importes como `1,500` (hoy se interpreta como 1.5);
  3. decidir si hay deudas, varios puntos de venta o comisión del punto (cambian el corazón de la app);
  4. añadir pruebas que cubran esos casos y que impidan publicar si fallan.
- **Estimación orientativa:** 2–3 semanas de trabajo de desarrollo repartidas en fases, más 2–4 semanas de
  uso real en paralelo antes de la versión 1.0. No incluye cambios de alcance que decidas tras las preguntas
  de la sección 2.
- **Siguiente paso:** respóndeme las decisiones D1–D6. La Fase 1 se puede empezar sin esperar esas respuestas.

---

## 0.1 Modelo acordado de dueño y punto

La aplicación tendrá una sola experiencia clara, no dos aplicaciones ni procesos paralelos.

| Concepto | Dueño | Operadora del punto |
|---|---|---|
| Visión | Todos los puntos y el inventario global | Solo su punto |
| Productos | Crear, editar y administrar precios | Ver y utilizar los productos asignados |
| Compras | Sí | No |
| Entregas | Entregar mercancía | Confirmar mercancía recibida o registrar una entrega |
| Ventas y cobros | Registrar y consultar | Registrar y consultar su punto |
| Devoluciones y pérdidas | Sí | Sí, dentro de su punto |
| Conteo físico | Sí | Sí, dentro de su punto |
| Otros puntos | Sí | No |

### Cómo funcionará una visita real

1. Ella abre el mismo tipo de pantalla que tú usas para registrar la visita.
2. Cuenta las ventas por producto, registra cobros y deja las diferencias visibles.
3. La información se sincroniza con tu teléfono al recuperar internet.
4. Tú puedes abrir ese punto y revisar las ventas, el efectivo cobrado, las unidades restantes y lo pendiente.
5. Al entregarte el dinero se registra el cobro o el cierre del cuadrado.
6. Si ella registró una entrega o tú hiciste una entrega, ambas quedan como movimientos con fecha y quedan
   pendientes de verificación hasta que se cuadre físicamente.

### Flujo de datos

- Cada punto tendrá su propio inventario disponible y su propio resumen por moneda.
- Las ventas se descuentan del inventario del punto que las realizó.
- Los cobros no mezclan USD con CUP.
- Las operaciones tendrán un identificador y una fecha de cambio para sincronizar sin duplicados.
- Dos dispositivos podrán trabajar sin conexión y enviar sus movimientos al recuperar internet.
- Si ambos modifican el mismo registro, la app mostrará el conflicto y conservará ambos estados hasta que
  el dueño lo resuelva.
- La copia JSON manual seguirá disponible como respaldo, migración y recuperación ante una falla.

### Primer alcance de sincronización

La primera implementación no incluirá cuentas, permisos comerciales complejos ni facturación. El objetivo
mínimo será:

1. Vincular dos teléfonos a una misma colección de puntos.
2. Limitar el teléfono de ella a un único punto.
3. Sincronizar productos, entregas, ventas, cobros, devoluciones y conteos.
4. Permitir usar ambas copias sin conexión.
5. Evitar que una venta se duplique o que el inventario del punto quede negativo.
6. Mostrar en el teléfono del dueño qué movimientos hizo ella y cuándo se sincronizaron.

## 1. Estado actual

### 1.1 Lo que ya hace

| Pantalla | Hoy | Valoración |
|---|---|---|
| **Resumen** | Cobrado, inversión recuperada, ganancia, unidades, ganancia pendiente, gráfica de 6 meses, productos lentos, precios bajo costo, ranking y última visita. | Funciona. El «cobrado» da por hecho que te pagan al momento de la visita (ver A1). |
| **Productos** | Crear/editar producto, compra por unidad o por lote, margen ⇄ precio, stock por entradas con costo promedio, nota, búsqueda, eliminar si no tiene ventas. | Funciona. Al editar «Unidades» no queda rastro del cambio; la búsqueda no ignora acentos. |
| **Registrar (Visita)** | Fecha, cantidades por producto, «los vendió todos», nota, barra de cobro por moneda, borrador persistente, recibo y compartir por WhatsApp. | Funciona. Una visita guardada no se puede editar: solo borrar y volver a empezar. |
| **Historial** | Visitas agrupadas por mes, totales por moneda, detalle, compartir y borrar. | Funciona. No hay filtros, búsqueda ni edición. |
| **Precios** | Calculadora compra → % → venta (y al revés), totales del lote, comparación con el precio de mercado. | Funciona. Su estado se pierde al recargar. |
| **Ajustes** | Copia JSON (compartir o descargar), restaurar, borrar todo. | La restauración no valida ni muestra vista previa. |
| **PWA** | Manifiesto, iconos, service worker con caché, instalación, uso sin conexión. | Sin conexión verificado. La versión de la caché se cambia a mano. |
| **Publicación** | GitHub Actions → GitHub Pages, URL pública, HTTPS. | Activa y verificada. |

### 1.2 Lo que se comprobó en esta revisión

- `node --test`: **6 de 6 pruebas pasan** (cálculos y almacén).
- Chrome (390 × 844): crear un producto en USD y otro en CUP, registrar una visita con los dos, guardar y
  recargar; los datos persisten y los totales por moneda son correctos.
- **Sin conexión:** tras la primera visita, la app vuelve a abrir con el service worker y los datos cargados.
- **Accesibilidad (axe, WCAG 2 A/AA):** 2 problemas serios en Resumen, 1 en Productos y 1 en Precios:
  contraste insuficiente en botones de moneda inactivos y en la insignia de moneda, y controles interactivos
  anidados en la gráfica. No es una auditoría completa.
- **Importes:** escribir `1,500` como precio de compra se interpreta como `1.5` (20 % → precio $1.80 en
  lugar de $1,800). Hay que arreglarlo.
- **Límites reconocidos:** los datos viven solo en el navegador del teléfono; no hay sincronización, ni
  usuarios, ni copia automática fuera del teléfono. La app es pública, pero **tus datos no se suben a
  GitHub**: cada dispositivo guarda los suyos.

### 1.3 Los huecos más importantes

1. La app equipara **vendido** con **cobrado**. Si el punto de venta te paga después, o paga una parte,
   la app no lo puede representar.
2. La **restauración** reemplaza todo sin validar el archivo, sin vista previa y sin copia de seguridad previa.
3. Varias operaciones de guardado **no avisan** si localStorage falla (cuota llena, modo privado, etc.).
4. No se puede **editar una visita** ni registrar **devoluciones/pérdidas**; el inventario solo se corrige
   editando unidades, sin rastro.
5. Todo asume **un único punto de venta** y que el **precio de venta es 100 % tuyo** (no hay comisión).
6. La **calidad** se apoya en 6 pruebas unitarias: no hay pruebas de interfaz, de copia/restauración ni de
   publicación, y el despliegue no ejecuta pruebas.

---

## 2. Decisiones que necesito de ti

Responde con la letra y la opción. Si no dices nada, trabajo con la propuesta por defecto, que es cómo
funciona hoy.

| # | Pregunta | Por qué importa | Propuesta por defecto |
|---|---|---|---|
| **D1** | ¿La mercancía va a **un solo punto de venta** o a varios (varias personas, tiendas, locales)? | Si son varios, cada producto/visita necesita su punto y los saldos se llevan por punto. Cambia el modelo de datos. | Un solo punto de venta. |
| **D2** | ¿Siempre te pagan **todo al momento de la visita**, o a veces te deben (total o parte)? | Hoy guardar una visita significa «ya me pagó todo». Las deudas necesitan cobros parciales (A1). | Sí, te pagan al momento. |
| **D3** | ¿El punto de venta se queda una **comisión** o porcentaje, o el precio de venta es todo tuyo? | Hoy la ganancia se calcula sobre el 100 % del precio. Si hay comisión hay que restarla. | El precio de venta es todo tuyo. |
| **D4** | ¿Hay **devoluciones, mercancía dañada o perdida** que registrar? | Hace falta un movimiento que baje el stock sin contar como venta (A3). | No hay devoluciones ni pérdidas. |
| **D5** | ¿Usas **un solo teléfono** o necesitas los datos en varios dispositivos a la vez? | Varios dispositivos ＝ sincronización en la nube: login, servidor, costos y política de privacidad. Hoy es solo local y se mueve con copia/restauración. | Un solo teléfono; copias manuales para cambiar de dispositivo. |
| **D6** | ¿Seguimos con la URL de GitHub Pages o quieres **dominio propio**? | Cambiar de dominio cambia el almacenamiento del navegador: hay que exportar y restaurar. Además, ver E2. | Seguir con `vicent-cao02.github.io/Cuadre/` por ahora. |

> Las decisiones no bloquean la publicación: la app ya está en línea. Cambian el orden y el alcance de la Fase 2.

---

## 3. Cómo leer la lista de trabajo

- **Prioridad:** `P0` bloquea la versión 1.0 o puede costar dinero/datos · `P1` necesaria para un uso diario
  confiable y cómodo · `P2` mejora que se puede posponer.
- **Esfuerzo:** `S` menos de 1 día · `M` 1–2 días · `L` 3–5 días. Es orientativo.
- **«Listo cuando»** es el criterio de aceptación que hay que poder demostrar, no una idea vaga.

---

## 4. Lista de trabajo

### Bloque A · El negocio cuadrado

**A1 · Cuentas claras de lo que te deben** — `P0 si D2 = sí · M`
Hoy al guardar una visita se da por cobrado todo. Si aplica D2: añadir «¿cuánto te pagó?» (por defecto, el
total, para que el caso normal siga siendo un toque), saldo pendiente por punto y moneda, acción
«Registrar cobro» con fecha y nota, y tarjeta «Por cobrar» en Resumen.
**Listo cuando:** una venta de $100 con pago de $60 deja $40 pendientes; al registrar $40 queda en 0; los
saldos se suman por moneda y nunca se mezclan USD con CUP.

**A2 · Editar una visita guardada** — `P1 · M`
Hoy solo se puede borrar y volver a escribir. Debe abrirse la misma hoja con las cantidades ya puestas,
recalcular inventario y totales, no permitir vender más de lo que queda y dejar constancia de que la
visita fue editada (fecha de edición).
**Listo cuando:** cambiar 1 → 2 unidades actualiza stock, totales, gráfica y listos; se conserva el historial
de la edición; si algo falla no se guarda a medias.

**A3 · Devoluciones, pérdidas y ajustes de inventario** — `P1 si D4 = sí · M`
Hoy lo único que baja el stock sin venta es editar «Unidades», sin rastro. Añadir movimientos con tipo y
nota: devolución, dañado/perdido, conteo físico. Definir el efecto en costo y en ganancia (una pérdida no es
una venta; una devolución devuelve unidades al stock).
**Listo cuando:** se cumple siempre `entregadas = vendidas + quedan + devueltas + perdidas`, y cada
movimiento aparece con fecha en la ficha del producto.

**A4 · Varios puntos de venta** — `P1 si D1 = varios · L`
Hoy hay un único punto implícito. Si aplica: colección de puntos (nombre, contacto), punto en producto,
visita y cobro, selector de punto activo, filtros por punto y resumen/deuda por punto. Los datos actuales
pasan a «Punto principal».
**Listo cuando:** un mismo producto puede repartirse entre puntos; el stock y las ventas de cada punto no se
mezclan; los totales generales son la suma correcta.

**A5 · Comisión del punto de venta** — `P1 si D3 = sí · M`
Hoy el precio de venta es todo tuyo. Si aplica: distinguir precio al público, comisión del punto y tu parte
(por producto o por visita), y calcular tu ganancia sobre lo que realmente te queda.
**Listo cuando:** con precio $100 y comisión 20 % tu ingreso son $80 y el resumen lo refleja.

**A6 · Historial completo de movimientos de inventario** — `P1 · S/M`
Hoy solo se guardan las entradas de «Agregar stock» (`p.entradas`); crear, editar y las ventas no dejan un
registro único. Un libro de movimientos (fecha, tipo, unidades, costo, precio, nota) que cuadre con el stock
y el costo promedio actuales.
**Listo cuando:** después de crear, agregar stock, vender, devolver y editar, la suma de movimientos da el
stock actual y el costo promedio es reproducible.

**A7 · Leer bien los importes que escribes** — `P0 · S`
Bug comprobado: `1,500` se lee como `1.5`. Unificar en una sola función `parseMoney` con casos de prueba
para `1500`, `1,500`, `1.500`, `1.500,50`, `12,5`, etc., en USD y CUP, y una pista visible del formato.
**Listo cuando:** los casos anteriores dan el resultado esperado y no se puede guardar un importe `NaN`.

**A8 · Redondeo y aritmética del dinero** — `P1 · S`
Hoy se usan números flotantes y se redondea al mostrar. Pasar a una representación segura (céntimos
enteros o redondeo explícito por operación) para que la suma de las partes sea exactamente el total.
**Listo cuando:** batería de casos con decimales (precios, lotes, promedios, dos monedas) sin diferencias de
un céntimo.

**A9 · Validar en la capa de datos, no solo en la pantalla** — `P1 · S`
La interfaz limita las cantidades de la visita, pero `Store.guardarVisita` no valida: un borrador viejo, un
cambio de stock o una importación pueden dejar vender más de lo que hay. Validar también al guardar.
**Listo cuando:** ninguna visita puede dejar stock negativo, venga de donde venga.

**A10 · Fechas coherentes** — `P1 · S`
Hoy se acepta cualquier fecha. Impedir fechas futuras, avisar si una venta es anterior a la entrega del
producto y usar la fecha de creación para desempatar el cálculo de «visitas sin venta».
**Listo cuando:** fechas imposibles se rechazan con un mensaje claro y los cálculos de productos lentos no se
ven afectados por visitas del mismo día.

### Bloque B · Que no se pierdan los datos

**B1 · Nunca fallar en silencio al guardar** — `P0 · M`
`Store.save()` ya devuelve `false` cuando localStorage falla, pero varios sitios lo ignoran (borrador,
guardar visita, borrar). Mostrar un aviso persistente («No se pudo guardar en este teléfono»), reintentar,
no dar la operación por buena y ofrecer descargar lo que haya en memoria. Si al cargar hay JSON corrupto,
no sobrescribirlo: pantalla de recuperación con opción de descargar los datos crudos.
**Listo cuando:** simulando cuota llena/localStorage bloqueado se ve el aviso, no se pierde lo anterior y la
app no sigue como si hubiera guardado.

**B2 · Restaurar copias con red de seguridad** — `P0 · M`
`Store.importar` solo comprueba que existan dos listas. Antes de reemplazar: validar campos, tipos, fechas,
referencias e importes; mostrar vista previa (nº de productos y visitas, totales por moneda, rango de fechas);
confirmar; guardar automáticamente una copia previa de lo actual; rechazar archivos de una versión futura.
**Listo cuando:** un archivo inválido da un error claro y no toca nada; una copia válida se puede deshacer.

**B3 · Versión de datos y migraciones** — `P0 · S`
El estado ya tiene `version: 1`, pero no se usa. Añadir una cadena de migraciones y pruebas con un archivo
v1 real para que actualizar la app nunca rompa datos antiguos (incluido el nombre heredado `dayibazar`).
**Listo cuando:** las pruebas cargan datos v1, los migran y los datos siguen siendo los mismos.

**B4 · Copia de seguridad verificable** — `P1 · S`
La copia ya se puede compartir/descargar y hay recordatorio a los 14 días. Añadir un resumen legible y una
comprobación («esta copia tiene 25 productos y 8 visitas; totales $… y … CUP») y una prueba de restaurar
de verdad. Alternativa recomendada: recordar la copia al abrir la app y no solo en Resumen.
**Listo cuando:** exportar → borrar todo → restaurar deja exactamente los mismos totales por moneda.

**B5 · Deshacer** — `P1 · S`
Después de borrar una visita, un producto o reiniciar los datos, ofrecer «Deshacer» durante unos segundos
(instantánea previa). Hoy borrar una visita es definitivo.
**Listo cuando:** se puede recuperar una visita o un producto borrados sin usar la copia manual.

**B6 · Exportar a Excel (CSV)** — `P2 · S`
Exportar productos, visitas y totales a CSV para hojas de cálculo o para el contador.
**Listo cuando:** los CSV abren bien en Excel/Google Sheets con acentos y separador correcto.

**B7 · Controlar el espacio de almacenamiento** — `P1 · S`
Ya se pide `navigator.storage.persist()`. Mostrar cuánto ocupa la app, avisar antes de llenarse y recordar que
borrar los datos del navegador también borra los de Cuadre.
**Listo cuando:** Ajustes muestra uso y última copia; el aviso de llenado aparece de forma comprobable.

### Bloque C · Uso diario en el móvil

**C1 · Hojas y diálogos accesibles** — `P1 · S`
Las hojas modales no atrapan el foco, no lo devuelven al cerrar y el título no está asociado al diálogo.
Añadir `aria-labelledby`, foco inicial, atrapar Tab, cerrar con Escape y devolver el foco al botón que abrió.
**Listo cuando:** se puede usar todo el formulario solo con teclado y un lector de pantalla anuncia el diálogo.

**C2 · Contraste suficiente (WCAG AA)** — `P1 · S`
Corregir los fallos que detectó axe: botones de moneda inactivos (`button[data-m="CUP"]`) e insignia de
moneda. Revisar el contraste de todos los estados con el validador.
**Listo cuando:** axe no marca problemas serious/critical en ninguna pantalla, en claro y en oscuro.

**C3 · Gráfica accesible y con pérdidas** — `P1 · S`
Tiene `role="img"` envolviendo botones (interactivos anidados; axe lo marca) y los meses con ganancia
negativa se dibujan con altura cero. Cambiar a un grupo con etiquetas descriptivas y representar las
pérdidas; incluir un resumen en texto.
**Listo cuando:** se navega con teclado, el lector describe cada mes y un mes negativo se ve claramente.

**C4 · Buscador útil** — `P1 · S`
Hoy solo aparece con más de 4 productos y no ignora acentos: buscar `jabon` no encuentra «Jabón». Mostrarlo
siempre que haya productos, normalizar tildes/mayúsculas, permitir filtrar por moneda o agotados y limpiar.
**Listo cuando:** `jabon` encuentra «Jabón»; el filtro y el estado vacío funcionan con teclado.

**C5 · Lenguaje y plurales** — `P2 · S`
«1 vendidos», «1 uds», «1 visitas». Unificar plurales y revisar textos para que no haya restos de nombres
internos (`precioTia`).
**Listo cuando:** todas las cantidades usan singular/plural correcto.

**C6 · Errores dentro del formulario** — `P1 · S`
Los errores se muestran en un toast que desaparece y los diálogos usan `confirm()`. Poner el mensaje junto
al campo, marcarlo con `aria-invalid` y llevar el foco al primer error; guardar los `confirm()` solo para
acciones destructivas.
**Listo cuando:** un formulario inválido explica qué falta, lo anuncia y no se pierde lo escrito.

**C7 · Primer uso y ayuda** — `P2 · S`
Una bienvenida de 2–3 pasos que explique qué es un producto, una visita y la diferencia entre inversión y
ganancia; ayuda accesible desde Ajustes; opción (nunca obligatoria) de cargar un ejemplo.
**Listo cuando:** alguien que abre la app por primera vez entiende qué hacer sin acompañamiento.

**C8 · Cerrar sin perder lo escrito** — `P1 · S`
Tocar fuera de la hoja cierra el formulario de producto y se pierde lo escrito. Pedir confirmación si hay
cambios y conservar el borrador de la visita (que ya existe).
**Listo cuando:** cerrar por accidente no hace perder datos.

**C9 · Pantallas pequeñas, texto grande y horizontal** — `P1 · S`
Probar 320 px de ancho, zoom al 200 %, modo horizontal y las safe areas de iPhone; asegurar objetivos
táctiles de 44 px y que la barra de cobro no tape contenido.
**Listo cuando:** las cinco pantallas usan sin cortarse a 320 px y con texto al 200 %.

**C10 · Modo oscuro elegible** — `P2 · S`
El CSS ya tiene variables para oscuro y sigue al sistema. Añadir en Ajustes: sistema / claro / oscuro,
recordado en el dispositivo.
**Listo cuando:** la elección se mantiene al recargar y no rompe el contraste.

**C11 · Visita más rápida con muchos productos** — `P2 · M`
Con 30 productos la lista de la visita se hace larga. Añadir búsqueda, separar por moneda y recordar el
último filtro.
**Listo cuando:** encontrar y marcar un producto de una lista de 50 lleva menos de 10 segundos.

### Bloque D · PWA, publicación y mantenimiento

**D1 · Actualización automática y aviso de nueva versión** — `P1 · M`
Hoy `VERSION` se cambia a mano en `sw.js`; si se olvida, el móvil sigue con la versión vieja (la caché
sirve primero). Automatizar la versión con el build/hash y mostrar «Hay una versión nueva — Recargar»
cuando el service worker la detecte.
**Listo cuando:** publicar un cambio ofrece la actualización en la siguiente apertura y no deja archivos
viejos mezclados.

**D2 · Instalación y manifiesto a prueba de móviles** — `P1 · S`
Añadir `id` al manifiesto, quitar el bloqueo `orientation: portrait`, usar iconos *maskable* con zona segura,
capturas, atajos y un icono apple de 180 px; probar la instalación en Android Chrome y en iPhone Safari.
**Listo cuando:** la app se instala con nombre, icono y splash correctos en ambos.

**D3 · CI que impida publicar roto** — `P0 · S`
El flujo actual publica en cada push sin ejecutar pruebas. Añadir un trabajo de pruebas (`node --test`, y más
adelante las E2E) del que dependa el despliegue; reunir la configuración en un `package.json` con
`npm test`.
**Listo cuando:** un commit con una prueba roja no llega a publicarse.

**D4 · Guía de release y vuelta atrás** — `P1 · S`
Documentar en el README cómo publicar (subir versión, probar, push, esperar Actions, verificar la URL) y
cómo revertir; etiquetar `v1.0.0`; archivo `CHANGELOG.md` con cambios que entiende el usuario.
**Listo cuando:** otra persona puede publicar siguiendo los pasos sin preguntar.

**D5 · Vigilancia mínima** — `P2 · S`
Comprobar que la URL responde (monitor gratuito de disponibilidad), enlace «Reportar un problema» en Ajustes
y, si quieres, informe de errores (Sentry gratuito). Sin analítica de terceros por defecto.
**Listo cuando:** un caído o un error llega a tu conocimiento sin tener que abrir la app.

**D6 · Dominio propio** — `P2 · M`
Comprar `…` y apuntar GitHub Pages a él. **Aviso:** al cambiar de dominio cambia el origen y el navegador
no encontrará los datos antiguos; hay que exportar antes y restaurar después. Ver también E2.
**Listo cuando:** dominio con HTTPS y la app funciona igual.

**D7 · Repositorio ordenado** — `P2 · S`
Hoy no hay licencia. Decidir si se publica con una licencia abierta o «todos los derechos reservados»;
añadir temas al repositorio, plantilla de incidencia y nota de autoría.
**Listo cuando:** el repositorio dice claramente quién puede usar el código y cómo reportar problemas.

### Bloque E · Privacidad y confianza

**E1 · Página «Privacidad» dentro de Ajustes** — `P1 · S`
Explicar: los datos se guardan solo en este dispositivo, no hay servidor ni cuentas, no hay cookies ni
analítica, las copias son archivos que controlas tú. Aclarar que GitHub Pages (el hosting) puede registrar
la visita como cualquier web, según la política de GitHub. Enlazarla también desde el README.
**Listo cuando:** se puede leer desde la app y desde la web pública.

**E2 · Aislar el origen de los datos** — `P1 · S`
**Importante:** el `localStorage` se comparte entre todo lo que se publique en `vicent-cao02.github.io`
(es el mismo origen, no solo la misma carpeta). Cualquier otra página tuya en ese dominio podría leer los
datos de Cuadre. Opciones: usar un dominio propio solo para Cuadre (D6) o publicar otras cosas en otra
cuenta/organización; como mínimo, no alojar código de terceros en ese origen. Documentarlo en el README.
**Listo cuando:** está escrito y decidido.

**E3 · Aviso legal y contacto** — `P2 · S`
Titular, correo de contacto y fecha de la última actualización de la información legal.
**Listo cuando:** la página pública identifica al responsable y un canal de contacto.

**E4 · «Pública» no significa «tus datos son públicos»** — `P1 · S`
Añadir a la bienvenida y a la página de privacidad: el enlace es público pero cada teléfono tiene sus
propios datos; compartir el enlace no comparte tus cuentas. Ofrecer «instalar en este teléfono».
**Listo cuando:** está explicado dentro de la app, no solo en el README.

### Bloque F · Pruebas y calidad

**F1 · Pruebas unitarias de los puntos débiles** — `P0 · S/M`
Ampliar las 6 pruebas actuales: costo promedio con varias entradas, venta a precio congelado, devolución
de unidades al borrar, stock negativo bloqueado, `parseMoney`, redondeo, migración v1 → v2, validación de
importar, fallo de `localStorage`, fechas y visitas sin venta.
**Listo cuando:** cada bug corregido tiene su prueba que fallaba antes.

**F2 · Pruebas de interfaz (E2E)** — `P1 · M`
Con Playwright (sin costo): crear producto en USD y CUP, añadir stock, registrar visita mixta, ver
totales, editar visita, exportar y restaurar, borrar y deshacer, recarga sin conexión, actualización del
service worker.
**Listo cuando:** el flujo principal completo se prueba en CI en cada push.

**F3 · CI unificada** — `P0 · S` (incluida en D3)
**F4 · Lista de comprobación manual en teléfonos reales** — `P1 · S`
Android Chrome, iPhone Safari, instalación, sin conexión, compartir por WhatsApp, descarga/importación de
archivo, girar la pantalla, texto grande.
**Listo cuando:** una pasada documentada antes de la 1.0, con fecha y dispositivo.

**F5 · Objetivos de calidad** — `P1 · S`
Lighthouse móvil: PWA instalable, accesibilidad ≥ 95, sin errores de consola; axe sin violaciones
serious/critical en las cinco pantallas; tamaño inicial razonable.
**Listo cuando:** se mide antes de cada versión y queda anotado.

**F6 · Invariantes de datos** — `P1 · S`
Pruebas con datos generados: `entregadas = vendidas + quedan (+ devueltas + perdidas)`, totales por moneda
= suma de sus visitas, ninguna cantidad negativa, ningún importe `NaN`.
**Listo cuando:** las invariantes se comprueban en cada prueba/E2E.

---

## 5. Orden de trabajo

| Fase | Qué se hace | Duración orientativa | Se puede pasar a la siguiente cuando… |
|---|---|---|---|
| **Fase 0 · Publicar** ✅ | Repositorio público, Pages, HTTPS, plan, README, primera publicación verificada. | Hecho | La URL pública carga y el flujo principal funciona. |
| **Fase 1 · Base segura** | B1, B2, B3, B7, A7, A8, A9, A10, C1, C2, C3, F1, D3 | 3–5 días | Los datos no se pierden en silencio, las copias se validan y el CI frena un fallo. |
| **Fase 2 · Cuadre real** | A1–A6 según D1–D4; C6, C8; F6 | 4–8 días | Los números de la app coinciden con el negocio real: deudas, devoluciones, comisiones o varios puntos, según aplique. |
| **Fase 3 · Sincronización simple** | Vincular dos teléfonos, separar el alcance por punto, sincronizar movimientos, resolver conflictos básicos y conservar copias manuales. | 5–8 días | Tú y ella pueden operar sin conexión y ver los mismos movimientos al sincronizar. |
| **Fase 4 · Pulido y confianza** | C4, C5, C7, C9, C10, D1, D2, D4, D5, E1–E4, F2, F4, F5 | 3–5 días | Se instala, se actualiza y se usa cómodamente en teléfonos reales; privacidad y accesibilidad resueltas. |
| **Fase 5 · Uso real y 1.0** | Usarla a diario en paralelo (con copias), corregir lo que salga, cerrar el checklist, etiquetar `v1.0.0`. | 2–4 semanas | Pasa el checklist de la sección 6 y tú das el visto bueno. |

**Empiezo por la Fase 1**, que no depende de tus respuestas. Si D1/D2/D3/D4 son «sí», la Fase 2 se hace
antes y con más peso; si no, se acorta.

---

## 6. Criterio de «terminada» (v1.0)

- [ ] Todos los puntos `P0` cerrados; los `P2` que no se hagan, anotados como «no ahora».
- [ ] `node --test` y las pruebas E2E en verde; CI ejecuta las pruebas antes de publicar.
- [ ] Exportar copia → borrar todo → restaurar → totales idénticos por moneda. Probado y documentado.
- [ ] Ningún camino puede perder datos en silencio; los fallos de guardado se ven.
- [ ] Los números cuadran en un caso real con las dos monedas: vendido, cobrado, pendiente, inversión y ganancia.
- [ ] Se puede editar una visita y registrar una devolución (si aplica) sin descuadrar el inventario.
- [ ] Funciona sin conexión tras la primera visita; la actualización llega sin pisar datos.
- [ ] Instalada y probada en Android y en iPhone; icono, nombre y pantalla de inicio correctos.
- [ ] axe sin problemas serious/critical; contraste y foco de diálogos corregidos.
- [ ] Página de privacidad dentro de la app; aviso de que los datos son locales; E2 decidido.
- [ ] README actualizado (URL, publicación, release), `CHANGELOG.md`, etiqueta `v1.0.0`.
- [ ] Dos a cuatro semanas de uso real sin pérdida de datos ni descuadres y tu visto bueno.

---

## 7. Riesgos a vigilar

- **Los datos viven solo en el teléfono.** Borrar los datos del navegador, cambiar de teléfono o de dominio
  los borra. La copia JSON es la red de seguridad; hay que verificar que se puede restaurar.
- **Safari puede borrar el almacenamiento** de webs no instaladas si pasan días sin usarlas. Instalar en la
  pantalla de inicio (ya hay manifest) y hacer copias con frecuencia.
- **Origen compartido** (E2): todo lo que publiques en `vicent-cao02.github.io` comparte `localStorage`.
- **Caché antigua:** si se olvida subir `VERSION`, el móvil sigue mostrando la versión anterior (D1).
- **GitHub Pages es hosting estático gratuito** y suficiente para esta app; no hay servidor, ni copia en la
  nube, ni forma de recuperar datos de un teléfono perdido salvo su copia JSON.
- **Alcance:** añadir nube, usuarios o pagos es otro proyecto (D5). Mantenerlo fuera de la 1.0 ayuda a
  terminar antes.

---

## 8. Qué está hecho ya de la publicación

- Repositorio **público**: <https://github.com/vicent-cao02/Cuadre> (rama `main`).
- **GitHub Pages** habilitado con origen «GitHub Actions»: <https://vicent-cao02.github.io/Cuadre/>.
- Flujo `.github/workflows/pages.yml`: cada push a `main` sube el contenido y despliega; también se puede
  lanzar a mano desde la pestaña Actions.
- La app usa rutas relativas, así que funciona igual en `/Cuadre/` que en un dominio raíz.
- `README.md` actualizado con la URL, cómo instalarla y cómo publicar cambios.
- La URL es pública; los datos de cada teléfono no salen de ese teléfono.

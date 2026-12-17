# Cuadre — Tu reventa, en claro

**App pública:** <https://vicent-cao02.github.io/Cuadre/> · **Repositorio:** <https://github.com/vicent-cao02/Cuadre>

El plan para terminarla está en [PLAN.md](PLAN.md).

App para el móvil que lleva el control de la reventa en consignación: qué productos entregas, qué se vende en cada visita, cuánto te deben y qué parte es inversión y qué parte es ganancia. **Tu reventa, en claro.** Funciona sin conexión, guarda los datos en el propio teléfono y trabaja con **dos monedas sin convertir**: cada producto va en dólares (USD) o en pesos (CUP), según cómo lo compraste, y se cobra en esa misma moneda. Las cuentas de cada moneda se llevan por separado.

## Pantallas

| Pestaña | Para qué sirve |
|---|---|
| **Resumen** | Total cobrado (inversión recuperada + ganancia), lo que queda en el punto de venta, ganancia por llegar, gráfica de ganancia por mes, productos que más te dejan y avisos de productos lentos. |
| **Productos** | Inventario por producto: precio de compra → tu % de ganancia → precio de venta (se calculan solos en ambos sentidos). Compra por unidad o del lote entero. Agrega stock al producto existente; si repites nombre y moneda al crearlo, puedes sumarlo en vez de duplicarlo. El costo se promedia ponderando lo que queda y la nueva entrada; se conserva el último costo y el historial de entradas. |
| **Visita** (botón central) | Marcas cuántas unidades se vendieron de cada producto y ves cuánto te deben, separado en inversión y ganancia. Puedes compartir el resumen por WhatsApp. |
| **Historial** | Visitas agrupadas por mes, con totales. |
| **Precios** | Calculadora: compra + % (10, 15, 20, 25, 30, 40) = precio de venta, o al revés. Totales del lote. Opcional: comprobar con el precio del mercado si queda margen para el punto de venta. |

## Publicación e instalación

La app está publicada en **<https://vicent-cao02.github.io/Cuadre/>** (repositorio público: <https://github.com/vicent-cao02/Cuadre>).

El flujo `.github/workflows/pages.yml` publica en GitHub Pages cada push a `main` (también se puede lanzar a mano desde **Actions → Deploy to GitHub Pages**). La fuente de Pages está configurada como **GitHub Actions**.

Para instalarla en el teléfono, abre la dirección en:

- **Android (Chrome):** menú ⋮ → **Instalar aplicación** o **Añadir a pantalla de inicio**.
- **iPhone (Safari):** **Compartir → Añadir a pantalla de inicio**.

La app usa rutas relativas para funcionar igual en un dominio raíz que en una URL de proyecto (`usuario.github.io/repositorio/`). El manifiesto y el service worker permiten instalarla y usarla sin conexión después de la primera visita. Los datos se guardan localmente en cada teléfono; instalarla en otro dispositivo no transfiere los datos. La URL es pública; los datos de cada teléfono no se suben a GitHub.

**Publicar cambios:** pasa `node --test`, sube `VERSION` en `sw.js` para que los móviles descarten la caché vieja y haz push a `main`. Espera a que el flujo **Deploy to GitHub Pages** termine en la pestaña **Actions** y comprueba la URL. El plan completo está en [PLAN.md](PLAN.md).

Para probarla en el ordenador: `python3 -m http.server 8000` dentro de la carpeta y abre http://localhost:8000.

## Copias de seguridad

Los datos viven solo en ese móvil. En **Ajustes → Hacer copia** se genera un archivo `.json` que puedes mandarte por WhatsApp o Telegram. Con **Restaurar** lo recuperas en otro teléfono. La app te avisa si llevas más de 14 días sin hacer una copia.

También puedes exportar productos, visitas, ventas, pagos y gastos a CSV desde Ajustes. Las operaciones que cambien datos críticos usan deshacer inmediato y rechazan fechas futuras. Para separar el modo propietario del modo punto de venta, abre `?punto=<id>` en una copia de la app de ese punto.

## Estructura

```
index.html            estructura y barra de pestañas
css/styles.css        estilos (modo claro y oscuro)
js/store.js           persistencia, normalización y consultas de datos
js/calculations.js    cálculos puros del dominio, independientes de la interfaz y el almacenamiento
js/app.js             pantallas e interacción
sw.js                 caché para funcionar sin conexión (sube VERSION al publicar cambios)
manifest.webmanifest  datos para instalarla como app
tests/                pruebas de cálculos monetarios y compatibilidad de datos
PLAN.md               qué falta para terminar la app, prioridades y criterios de aceptación
```

Ejecuta las pruebas con `node --test`.

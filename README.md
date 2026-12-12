# Cuadre — Tu reventa, en claro

App para el móvil que lleva el control de la reventa en consignación: qué productos entregas, qué se vende en cada visita, cuánto te deben y qué parte es inversión y qué parte es ganancia. **Tu reventa, en claro.** Funciona sin conexión, guarda los datos en el propio teléfono y trabaja con **dos monedas sin convertir**: cada producto va en dólares (USD) o en pesos (CUP), según cómo lo compraste, y se cobra en esa misma moneda. Las cuentas de cada moneda se llevan por separado.

## Pantallas

| Pestaña | Para qué sirve |
|---|---|
| **Resumen** | Total cobrado (inversión recuperada + ganancia), lo que queda en el punto de venta, ganancia por llegar, gráfica de ganancia por mes, productos que más te dejan y avisos de productos lentos. |
| **Productos** | Inventario por producto: precio de compra → tu % de ganancia → precio de venta (se calculan solos en ambos sentidos). Compra por unidad o del lote entero. Agrega stock al producto existente; si repites nombre y moneda al crearlo, puedes sumarlo en vez de duplicarlo. El costo se promedia ponderando lo que queda y la nueva entrada; se conserva el último costo y el historial de entradas. |
| **Visita** (botón central) | Marcas cuántas unidades se vendieron de cada producto y ves cuánto te deben, separado en inversión y ganancia. Puedes compartir el resumen por WhatsApp. |
| **Historial** | Visitas agrupadas por mes, con totales. |
| **Precios** | Calculadora: compra + % (10, 15, 20, 25, 30, 40) = precio de venta, o al revés. Totales del lote. Opcional: comprobar con el precio del mercado si queda margen para el punto de venta. |

## Publicar en GitHub Pages e instalar

El proyecto incluye un flujo de GitHub Actions en `.github/workflows/pages.yml`. Al subir los cambios a `main` o `master`, publica la app en GitHub Pages. Para activarlo:

1. Crea un repositorio en GitHub y sube esta carpeta a la rama `main` o `master`.
2. En **Settings → Pages**, elige **GitHub Actions** como fuente de publicación.
3. Espera a que termine el flujo **Deploy to GitHub Pages** en la pestaña **Actions**. La dirección aparecerá en **Settings → Pages**.
4. Abre esa dirección en el teléfono. En Android, usa Chrome → menú ⋮ → **Instalar aplicación** o **Añadir a pantalla de inicio**. En iPhone, abre el enlace en Safari → **Compartir → Añadir a pantalla de inicio**.

La app usa rutas relativas para funcionar tanto en un dominio raíz como en una URL de proyecto (`usuario.github.io/repositorio/`). El manifiesto y el service worker permiten instalarla y usarla sin conexión después de la primera visita. Los datos se guardan localmente en cada teléfono; instalarla en otro dispositivo no transfiere los datos.

Para probarla en el ordenador: `python3 -m http.server 8000` dentro de la carpeta y abre http://localhost:8000.

## Copias de seguridad

Los datos viven solo en ese móvil. En **Ajustes → Hacer copia** se genera un archivo `.json` que puedes mandarte por WhatsApp o Telegram. Con **Restaurar** lo recuperas en otro teléfono. La app te avisa si llevas más de 14 días sin hacer una copia.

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
```

Ejecuta las pruebas con `node --test`.

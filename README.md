# Frontend

La interfaz actual es una SPA de Vue 3 y Vite. El punto de entrada es
`index.html`, que carga `src/main.js`; el router muestra las vistas descritas
abajo. Los HTML y scripts de `src/components/**/*.html` y `JS/` son la
implementación heredada y no forman parte de las rutas SPA activas.

## Estructura

| Ruta | Archivo | Responsabilidad |
| --- | --- | --- |
| `/` | `src/views/HomeView.vue` | Resumen meteorológico reciente. |
| `/mapa` | `src/views/MapView.vue` | Mapa OpenStreetMap, estaciones de Chetumal y capas meteorológicas con escala ajustable. |
| `/estaciones` | `src/views/StationsView.vue` | Inventario con búsqueda y filtro por ciudad. |
| `/resultados` | `src/views/ResultsView.vue` | Consulta, filtrado, orden y exportación de lecturas. |
| `/graficas` | `src/views/ChartsView.vue` | Series meteorológicas con Chart.js. |
| `/admin/monitoreo` | `src/views/AdminMonitorView.vue` | Estado y salud de las estaciones. |
| `/admin/alertas` | `src/views/AdminAlertsView.vue` | Umbrales, notificaciones y alertas. |
| `/configuracion` | `src/views/SettingsView.vue` | Unidades, solicitud de rol y cambio de contraseña. |

### Módulos compartidos

- `src/services/api.js`: URL base, peticiones HTTP, errores y normalización de
  lecturas. Los datos crudos de temperatura, viento, lluvia y presión se
  convierten de °F, mph, pulgadas e inHg a °C, m/s, mm y hPa.
- `src/services/auth.js`: estado de sesión y operaciones de autenticación.
  Cuando el token no incluye un nombre de rol válido o indica `SinRol`, la
  interfaz usa su identificador: 1 administrador, 2 registrado y 3 investigador.
  Esto solo determina la presentación; el backend debe resolver y autorizar
  los roles por separado.
- `src/services/units.js` y `src/services/preferences.js`: conversiones y
  preferencias locales o del perfil.
- `src/services/monitoring.js`: sondeo de estaciones, umbrales y alertas.
- `src/utils/externalScript.js`: carga compartida de bibliotecas externas.
- `src/router/index.js`: rutas, títulos y restricciones de navegación en la
  interfaz. La API sigue siendo responsable de autorizar cada operación.
- `src/components/layout/`: navegación, estado de conexión y diálogo de acceso.
- `src/assets/CSS/site.css`: estilos y tokens visuales globales.

Los componentes HTML en `src/components/` y los scripts `JS/app.js`,
`JS/graficas.js` y `JS/map.js` pertenecen a la interfaz anterior. Se conservan
por compatibilidad con páginas estáticas antiguas; para cambios en la
aplicación activa, editar las vistas Vue correspondientes.

## Estado controlable y entradas externas

Los comentarios en el código identifican las variables que se actualizan desde
formularios, selectores, botones, configuración o almacenamiento local.
Principales controles de la SPA:

| Vista o módulo | Estado que puede cambiar el usuario |
| --- | --- |
| `AuthDialog.vue` | Correo, nombre de usuario, nombre, apellidos y contraseña. |
| `StationsView.vue` | Búsqueda y ciudad seleccionada. |
| `ResultsView.vue` | Fechas, estación, orden, columnas visibles, unidades y modo de presentación. |
| `ChartsView.vue` | Fechas, métrica, estación, tipo de gráfica, unidades y color de cada serie. |
| `MapView.vue` | Capa meteorológica y rango de colores de temperatura o viento. |
| `SettingsView.vue` | Unidades, notificaciones, rol solicitado, motivo y contraseñas. |
| `AdminMonitorView.vue` | Filtro de estado. |
| `AdminAlertsView.vue` | Filtro de alertas y umbrales de aviso/críticos. |
| Servicios de autenticación, preferencias y monitoreo | Valores de `localStorage`, que el propietario del navegador puede modificar. |
| `JS/app.js` y `JS/graficas.js` | Filtros, fechas, páginas y opciones de visualización de la UI heredada. |

El estado reactivo de Vue sirve para actualizar la interfaz; no es una frontera
de seguridad. Las validaciones en formularios mejoran la experiencia, pero los
valores de controles, `localStorage`, configuración global y respuestas HTTP se
deben considerar manipulables. No guardar secretos en variables `VITE_*` ni
en el bundle del navegador. La API debe validar entradas y permisos de forma
independiente.

## Desarrollo

Desde este directorio:

```bash
npm install
npm run dev
npm run build
node --test tests/*.test.js
```

Durante el desarrollo, las peticiones `/api` se reenvían a
`http://127.0.0.1:8000` por defecto. Si la API escucha en otra dirección,
defínela en `.env.local` con `VITE_API_PROXY_TARGET`; el navegador seguirá
usando la ruta relativa `/api`.

Las bibliotecas de mapas y gráficas se cargan desde CDN; el navegador necesita
acceso a esos servicios para mostrarlas.

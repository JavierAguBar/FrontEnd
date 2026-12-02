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
| `ChartsView.vue` | Fechas, métrica, estación, tipo de gráfica, unidades, color y visibilidad de cada serie. |
| `MapView.vue` | Capa meteorológica, representación de dirección, intervalo horario y rango de colores de temperatura o viento. |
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

La interfaz muestra estados de servicio y mensajes de error generales, sin
detalles internos de rutas o almacenamiento. Los mensajes de validación
reconocidos se conservan; otros detalles no se muestran. Las direcciones de
las peticiones siguen siendo visibles en el navegador: ocultarlas en la página
no sustituye la autorización ni las medidas de seguridad de la API.

En Gráficas, el cuadro de color de cada estación abre su selector de color y
el nombre muestra u oculta la serie. Ambas opciones se conservan al cambiar
el tipo de gráfica, la unidad, la métrica o los datos durante la visita.
El resumen utiliza los mismos puntos promediados por estación e intervalo que
la gráfica: promedio, mínimo y máximo de esos puntos, incluidas las estaciones
ocultas. No son necesariamente los extremos de las lecturas originales. Las
fechas y estación se aplican al pulsar «Consultar».
Al pasar el cursor sobre un punto o una barra, se muestran los datos de ese
elemento, no los de todas las estaciones en el mismo intervalo.

En Resultados, los encabezados con flechas permiten ordenar las mediciones
también mediante teclado: Enter o Espacio alterna entre orden descendente,
ascendente y el orden original por fecha.
En «Datos a mostrar» se pueden añadir mediciones interiores, ráfagas,
precipitaciones, presión y la fecha de la última lluvia. Las columnas
adicionales se incluyen en la tabla, la vista agrupada y el CSV; las unidades
de lluvia y presión también se pueden cambiar en el panel. Las filas agrupadas
presentan promedios numéricos y no resumen la fecha de la última lluvia.

En Resultados y Gráficas, los usuarios con sesión pueden consultar rangos de
fechas sin un máximo impuesto por la interfaz. Para más de 31 días se solicita
confirmación, pues la descarga y el procesamiento pueden tardar y consumir
mucha memoria. Sin sesión se mantienen los límites existentes: hasta 31 días
por consulta en Resultados y los últimos 7 días en Gráficas. La API puede
aplicar sus propios límites y controles de acceso.

El panel del mapa organiza sus controles en secciones desplegables: pulsa
cada título para abrirlo o cerrarlo sin cambiar los valores seleccionados.
La línea de tiempo divide las últimas 24 horas anteriores a la actualización
en 24 intervalos consecutivos de una hora, mostrados en la zona horaria del
navegador. En el punto medio de cada intervalo, la temperatura se calcula
linealmente entre las lecturas anterior y posterior de cada estación, siempre
que estén separadas como máximo por una hora; se acepta una lectura exacta
y no se extrapola en el tiempo. Solo se utilizan estaciones de Chetumal. La
superficie de temperatura se estima mediante ponderación por distancia inversa
con al menos tres estaciones y una malla de 300 × 300. La escala automática
utiliza las temperaturas interpoladas de todo el periodo.
El botón «Actualizar lecturas» consulta una nueva ventana de 24 horas. La línea
de tiempo puede reproducirse automáticamente, avanzando un intervalo cada
dos segundos hasta llegar al último; al iniciar desde el último, comienza en
el primero. La selección manual, la actualización, el cambio de capa o
dejar la página en segundo plano detienen la reproducción.
El mapa abre con la capa de viento y flechas animadas por defecto; la animación
respeta la preferencia de movimiento reducido del dispositivo.
La capa de viento utiliza los mismos intervalos: el color representa el promedio de
velocidad por estación y las flechas la dirección media vectorial hacia donde
sopla. La dirección medida indica de dónde procede el viento; si falta, la
velocidad cuenta para el promedio, pero no se infiere dirección. Los colores
de temperatura y viento abarcan un rectángulo aproximado construido a partir
de todas las estaciones de Chetumal, con un margen de 1 km por lado. No es un
límite oficial ni garantiza cubrir toda la ciudad. Las zonas fuera de la
envolvente convexa de las estaciones con datos para esa variable e intervalo
son extrapolaciones de menor confiabilidad, identificadas al pulsar el mapa.
En viento, flechas, barbas, líneas y partículas se dibujan en rojo fuera de la
envolvente de las estaciones con dirección disponible. La zona de dirección
interpolada puede ser menor que la de velocidad interpolada. En «Solo colores»
no se usa el rojo como advertencia: se puede consultar el punto con un clic.
Si no existen tres ubicaciones distintas y no alineadas, no se dibuja la
superficie o representación correspondiente y se muestra un aviso.
El mapa base y los marcadores no se recortan. Las superficies son
estimaciones, no mediciones en cada punto ni pronósticos; estar dentro de la
envolvente evita extrapolar fuera de las estaciones, pero no garantiza la
precisión, especialmente si están muy separadas. Fuera de la envolvente la
estimación es una extrapolación y no se conoce su error.
La temperatura se representa con 17 bandas de color y un suavizado visual al
ampliar la imagen; la escala muestra las mismas bandas. Los valores consultados mantienen su precisión
numérica y no se redondean a los límites de las bandas.
Al hacer clic en el mapa se consulta la interpolación de la capa activa en ese
punto: temperatura en el instante seleccionado o velocidad media del viento
en el intervalo. El resultado identifica las extrapolaciones; fuera del área
aproximada o sin datos disponibles se muestra un aviso. Al cambiar
de capa, intervalo o actualizar lecturas se cierra el
resultado para evitar mostrar valores desactualizados. Los marcadores de las
estaciones conservan su información propia.
La dirección puede mostrarse con flechas, barbas, líneas de flujo o partículas,
o bien ocultarse para dejar solo los colores. Las barbas apuntan hacia la
procedencia y usan nudos: media pluma 5, pluma 10, banderín 50; se redondean
a los 5 nudos más cercanos. Las flechas, líneas y partículas apuntan hacia
donde sopla el viento; flechas, barbas y líneas se dibujan en una capa nítida
sobre el mapa y las líneas siguen el campo interpolado. Se pueden animar estas
representaciones; las barbas conservan su orientación de procedencia mientras
se desplazan hacia donde sopla el viento. La velocidad visual es ilustrativa.
Las animaciones respetan la preferencia de movimiento reducido: las partículas
quedan estáticas y los demás símbolos no se animan.

## Registro e inicio de sesión

El registro solicita nombre, apellidos, nombre de usuario, correo electrónico
y contraseña. El usuario y el correo se envían como campos separados; el
usuario no puede contener espacios ni `@`. El correo se envía en minúsculas.
La API rechaza nombres de usuario o correos ya registrados y la interfaz
presenta el mensaje recibido. Después del registro se inicia sesión con el
nombre de usuario.

Para entrar, el formulario acepta un usuario o un correo: los valores que
contienen `@` se envían como `correo` y los demás como `username`. La API de
prueba en el puerto 8001 admite ambos campos; la versión de producción en el
puerto 8010 actualmente solo admite `username`.

La unicidad de cuentas se garantiza en MongoDB mediante índices creados por
la API, no mediante la validación del navegador. Consulte [README_Api.md](../Api/README_Api.md)
para los requisitos de instalación y la resolución de duplicados existentes.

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

## Seguridad

- Los tokens de acceso y renovación se guardan en `localStorage`
  (`src/services/auth.js`). Esto facilita la sesión, pero el almacenamiento
  puede ser leído por JavaScript de la página; una vulnerabilidad XSS podría
  exponer los tokens. No guardes secretos ni credenciales sensibles allí.
- Las restricciones de navegación de `src/router/index.js` solo controlan qué
  vistas muestra la interfaz. No autorizan operaciones: cada endpoint de la
  API debe comprobar el token y los permisos.
- Los datos de formularios, `localStorage` y las respuestas de la API deben
  considerarse manipulables. La validación y autorización definitivas deben
  realizarse en el backend.
- La URL de la API configurada para producción está en `.env.production`.
  Las variables `VITE_*` se incorporan al bundle y no deben contener secretos.

Para las medidas y recomendaciones del backend, consulta
[README_Api.md](../Api/README_Api.md).

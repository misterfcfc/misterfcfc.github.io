# Míster FC · Mundo 2026/27

**▶ Jugar: https://misterfcfc.github.io/** (gratis, en el navegador del móvil o del ordenador; la partida se guarda en tu dispositivo)

Juego de gestión futbolística en español con 193 ligas de 86 países, todos con al menos dos divisiones (hasta la 7.ª
categoría inglesa, la 5.ª española, la 4.ª alemana, francesa, italiana y brasileña…), competiciones continentales y plantillas reales (noviembre de 2026).
Todo el código y el diseño visual son originales.

## Cómo jugar sin instalar nada

Abre **`index.html`** (en la carpeta raíz, junto a `mister-fc/`) con doble clic en Chrome, Edge, Firefox o Safari.
Es un único archivo que lleva dentro todo el juego (código, estilos, fuentes, escudos, banderas y la base de datos
mundial). Funciona sin servidor y sin conexión a internet. La partida se guarda automáticamente en el navegador.

Para regenerarlo después de cambiar el código:

```bash
npm run assets            # solo si cambian escudos de LaLiga, banderas o fuentes
npm run build:standalone  # escribe ../index.html (~24 MB)
```

`build:standalone` compila el código en un único HTML (`vite.standalone.config.js`, con `vite-plugin-singlefile`) y después
`scripts/inject_data.mjs` inserta la base de datos mundial (`world.json`, con los jugadores por columnas y comprimida con
gzip + base64: 17 MB → 4,2 MB) y los escudos (`crests.json`, WebP de 96 px) como bloques `<script>`, que el juego lee al
arrancar (la base de datos se descomprime con `fflate` en unos milisegundos). Así Vite no tiene que procesar 40 MB de
JSON y la compilación tarda unos 5 segundos.

Para que el visor de archivos y el móvil lo abran sin problemas: los escudos van recomprimidos
(`scripts/compact_crests.py`: WebP al 75 % con la transparencia también comprimida; a 2× no se distingue del original y
ocupan un tercio menos, 26 → 16,6 MB), el script del juego va al final del HTML para que se pinte enseguida una
**pantalla de carga** (con aviso si tarda y botón de recargar si algo falla) y el guardado no se queda esperando si el
navegador bloquea IndexedDB (a los 3 s sigue sin guardado). El `index.html` pasó de 35 MB a 24 MB: con 16 Mbit/s la
pantalla de carga sale en medio segundo y el juego está listo en unos 14 s.

## Jugar online y publicar actualizaciones (GitHub Pages)

El juego se publica como una web estática en **GitHub Pages**, en **https://misterfcfc.github.io/**, una dirección
que no cambia nunca. El repositorio tiene dos ramas:

- **`main`**: el código fuente. Los datos intermedios de los scripts de extracción (`scripts/*.json`, unos 35 MB) no se
  suben; el resultado ya está en `src/data`.
- **`gh-pages`**: la web compilada. La sube `npm run deploy` (`scripts/deploy_pages.mjs`): compila `build/web` con
  `scripts/build_web.mjs` y la publica como un único commit que sustituye al anterior, así el repositorio no crece con
  cada versión.
  - `build/web` lleva:
    - un `index.html` de unos 4 MB, sin los datos dentro;
    - `data/world.bin` (los jugadores, en gzip) y `data/crests.json` (los escudos), que el juego descarga al arrancar,
      con 4 reintentos y un aviso con «Recargar» si no hay conexión. Su dirección lleva la huella del contenido
      (`data/world.bin?v=<huella>`, la pone `scripts/inject_data.mjs`): solo se vuelven a descargar cuando cambian, no
      con cada versión del juego;
    - `data/logos.json` (2 MB): los logos de las competiciones (`src/data/world/comp_logos.json`), igual que los datos;
    - `version.json`;
    - `sw.js` (copiado de `web/sw.js`): el service worker para jugar sin conexión (ver «Jugar sin conexión»);
    - el manifiesto con los iconos (se puede añadir a la pantalla de inicio del móvil como una app);
    - la imagen que sale al compartir el enlace.

    Los datos van fuera del HTML porque, con todo dentro (24 MB), Safari guarda el texto de la página en memoria toda la
    partida: unos 85 MB más en iPhone. El `index.html` autocontenido de la carpeta raíz sigue llevándolo todo dentro
    para jugar sin conexión.

```bash
git push origin main                                          # el código
GH_REPO=misterfcfc/misterfcfc.github.io GH_TOKEN=github_pat_… npm run deploy  # la web (DRY=1 para probar sin subir)
```

El token es de tipo *fine-grained* y da acceso solo a este repositorio con estos permisos:

- **Contents**: Read and write.
- **Pages** y **Administration**: Read and write. Solo hacen falta para activar Pages la primera vez; también se puede
  activar a mano en Settings → Pages → «Deploy from a branch» → `gh-pages` / `(root)`.

**iPhone y memoria.** Safari cierra la página (y la vuelve a abrir) cuando gasta demasiada memoria; con 100.000
jugadores el juego va justo. Medido con WebKit, el motor de Safari, el pico al empezar una partida y guardarla bajó de
1.042 MB a unos 830 MB:

- **Datos fuera del HTML**, en la versión web.
- **Guardado por columnas** (formato v2 en `src/lib/save.js`):
  - cada dato de los jugadores va en una lista de números (`Int8Array`, `Int16Array`, `Float64Array`…) o en un
    diccionario de textos, en lugar de 100.000 filas;
  - guardar crea mucha menos basura y ocupa menos (los jugadores pasan de 21 MB a 13 MB);
  - las partidas del formato anterior se siguen cargando y al guardarse pasan solas al nuevo;
  - la copia de seguridad escribe esas listas como listas normales.
- **Base liberada:** al empezar o cargar una partida se sueltan las filas base de los jugadores
  (`releaseBasePlayers`); para volver a «Nueva partida» se recarga la página.
- **Primer guardado retrasado:** el de una partida nueva espera 2,5 s, para que no coincida con la creación del mundo.

Probado: los escudos en archivos sueltos (`MFC_CRESTS=files`) gastan MÁS memoria en Safari (~950 MB frente a ~715 MB en
reposo), así que van en `crests.json`.

Además, para iPhone:

- `viewport-fit=cover` con márgenes para la muesca y la barra de inicio.
- Barra de estado opaca en la app instalada.
- Campos de texto a 16 px en iOS, para que Safari no amplíe la página al escribir.
- `touch-action: manipulation`, para que no haga zoom al tocar dos veces un botón.
- Ventanas con alto en `dvh`.

**Móviles: ventanas, botón «atrás» y fluidez** (1 dic 2026):

- **Selector de grupo atascado (corregido).** En «Nueva partida», el selector de grupo estaba dentro de una etiqueta
  `<label>` y la ventana se dibujaba dentro de ella. Cada toque en la ventana (una opción, la ✕, el fondo) «pulsaba»
  también la etiqueta, que volvía a abrir el selector. Parecía colgado y no se podía salir, en cualquier liga con más
  de 2 grupos. No era un bucle de carga. Ahora la etiqueta es un `<div>`, y todas las ventanas (`Modal`, y con él los
  selectores) se dibujan en una capa aparte, `#mfc-layer`, dentro de `#root` y al lado de la página (`createPortal`). Así
  ningún elemento de la página recibe sus toques. Regla: nunca meter un `Picker` ni una ventana dentro de una `<label>`.
- **Botón «atrás» del móvil** (`src/lib/backstack.js`):
  - Cada ventana o selector abierto añade una entrada al historial, y «atrás» cierra la de arriba en vez de salir de la
    pantalla. Lo usan `Modal` y el menú «Más».
  - Si se cierra con la ✕, el fondo o una opción, se quita su entrada, y el siguiente «atrás» vuelve a la pantalla
    anterior a la primera.
  - Una ventana que sustituye a otra (club → palmarés) reutiliza la entrada.
  - Cambiar de pantalla desde una ventana sustituye su entrada (`navigate` usa `replaceState`).
- **Nueva partida:**
  - Al tocar una liga, la página baja a «Elige tu club».
  - Se ve un grupo cada vez; ya no está «Todos los grupos», que en Tercera Federación eran 324 clubes en una página.
  - En el móvil, una barra fija abajo muestra el club elegido, con «Ver ficha» e «Iniciar».
- **Selectores largos por partes.** Al abrir solo se dibujan las primeras 60 opciones (y hasta la elegida), y el resto al
  bajar por la lista. El buscador busca en todas. El de competición tiene 340 opciones con 400 escudos: tardaba 1,85 s
  en abrir en un móvil lento (CPU ×6) y ahora 0,42 s.
- **Ligas de muchos grupos:**
  - «Jornadas» muestra un grupo cada vez, empezando por el del usuario: 1,66 s → 0,31 s a CPU ×6.
  - «Todos los grupos» (18 tablas) se dibuja de 2 en 2, una parte por fotograma (`src/lib/gradual.js`). La pantalla
    sigue respondiendo mientras tanto: antes era un bloque de 3,1 s y ahora el más largo dura 0,39 s.
- **Sin desenfoque (en ningún dispositivo desde el 1 dic, ver abajo).** La cabecera, la barra inferior y el fondo de
  las ventanas usan el mismo color, opaco. El desenfoque se recalcula en cada fotograma al desplazarse y en los móviles
  modestos va a tirones.
- **Guardado sin pillar un toque.** Empaquetar el mundo para guardar para la pantalla un momento (unos 0,5 s aquí y más en
  un móvil modesto). Por eso el guardado espera, además, a que el jugador lleve 1,5 s sin tocar ni desplazarse (como
  mucho 20 s). No se trocea porque la partida modifica los jugadores en el sitio.
- **Pruebas (Chromium y WebKit):**
  - t60: selector de grupo (elegir, ✕, fondo).
  - t61: «atrás» en 10 casos.
  - t66: la página no salta al abrir y cerrar ventanas; selector por partes; buscador.
  - t58 y t63: tiempos a CPU ×6.

**Todas las pantallas, sin cortes ni zonas borrosas** (1 dic 2026). Revisado en 280, 320, 360, 375, 390, 412 y 430 px
de ancho y en tableta (columna de 440 px), con Chromium y WebKit (prueba t74: 32 pantallas por tamaño, entre ellas la
portada, la nueva partida, las ventanas y el partido en directo):

- **Arriba borroso en iPhone (iOS 26).** Safari (y la app añadida a la pantalla de inicio) pone un desenfoque bajo la
  hora y la batería que baja unos 40 puntos más si arriba del todo no hay una barra fija, opaca y de lado a lado; en el
  partido en directo emborronaba el marcador. `index.html` lleva `#mfc-edge`, fuera de `#root`: una franja fija de
  `max(11px, env(safe-area-inset-top))` con el color del fondo recortado al texto (que no tiene), así que no se ve ni
  recibe toques, pero WebKit toma ese color para esa zona y no desenfoca. Sigue el tema claro/oscuro. La prueba t74
  simula la búsqueda de WebKit (arriba en el centro, 4 px) en cada pantalla.
- **iPhone con el juego en la pantalla de inicio (1 dic, noche).** Con la etiqueta
  `apple-mobile-web-app-status-bar-style` en `black-translucent` (hasta el 30 nov, 22:52) o en `black`, la página va por
  debajo de la hora y iOS 26 desenfoca siempre unos 105 pt desde arriba: el marcador del partido y la competición se
  veían borrosos (captura del 1 dic). Ninguna página puede quitar ese desenfoque, y iOS guarda la etiqueta al añadir el
  icono. Por eso:
  - `scripts/build_web.mjs` ya **no pone la etiqueta** (lo que pide Apple desde iOS 26): en un icono nuevo la página
    empieza bajo la hora, que toma el color de `#mfc-edge`, sin desenfoque;
  - en los **iconos antiguos** (iOS, pantalla de inicio y `env(safe-area-inset-top)` mayor que 0), `--top-inset`
    (`src/index.css`) baja la cabecera, el marcador del partido, el aviso de actualización y las ventanas hasta
    `max(hora + 46 px, 108 px)`, por debajo de la franja desenfocada, que solo tiene el fondo liso. En Safari, Android y
    los iconos nuevos `--top-inset` es `env(safe-area-inset-top)`, como antes. La prueba t77 fuerza 108 px y comprueba
    que nada empieza más arriba (Chromium y WebKit).
  - Quitar el icono y volver a añadirlo también lo arregla del todo, pero puede borrar la partida de ese icono: antes,
    «Más → Copia de seguridad». No hace falta.
- **Nada difuminado en el fondo:** el partido ya no tiene la foto de estadio desenfocada ni el resplandor verde de arriba
  a la derecha (ahora es el color liso de los menús), los menús tampoco tienen ese resplandor, los paneles del partido
  son opacos (la línea de tiempo no se transparenta bajo el resultado final) y la competición del marcador es más clara
  (11 px, `text-secondary`).
- **Final del partido:** sin la barra de controles (quedaba vacía), la línea de tiempo llega hasta abajo, sin la franja
  oscura que la cortaba; el panel del resultado queda por encima de la zona del gesto de inicio.
- **Sin `backdrop-filter` en ningún dispositivo** (antes solo en `pointer: coarse`: algunos móviles y tabletas con
  lápiz o ratón no lo cumplen y veían borroso lo que pasaba bajo la cabecera, la barra o las ventanas).
- **Otras causas de borrosidad:** el cronómetro del partido se centra con flex (no con `translate(-50%)`, que lo dejaba
  en medio píxel); las entradas animadas del partido usan `animation-fill-mode: backwards`, así que al terminar dejan de
  aplicarse y no se quedan en una capa aparte; la columna de 440 px empieza en un píxel entero y su `transform` es 2D.
- **Nombres completos, sin «…»:** `.truncate` ya no corta: el texto baja de línea (`overflow-wrap: break-word`).
- **Pestañas y botones que pasan a la línea siguiente** en vez de esconderse por la derecha (`Tabs`, `Segmented`,
  pestañas de «Datos del partido»).
- **Pantallas estrechas (menos de 360 px):** los controles del partido son más pequeños y caben todos («Saltar» queda en
  icono por debajo de 340 px; en el descanso, «Táctica» está en «Cambios»); el mercado pone la edad bajo el nombre, el
  precio encima de «Fichar» y la media bajo la posición; la plantilla quita la bandera (y el dorsal en Planificación y
  Estadísticas) y estrecha las celdas (`.tbl-tight`); el calendario ya no tiene la columna «J1» (lo dice la segunda
  línea) y el resultado va en una pastilla de color.
- **Portada:** las cifras (ligas, clubes, jugadores) ensanchaban la columna y el texto se cortaba por la derecha en
  cualquier móvil; ahora la columna no pasa del ancho de la tarjeta y las cifras bajan de línea.
- Alturas en `dvh` (con `vh` para navegadores antiguos, dentro de `@supports`, porque el minificador quita las
  declaraciones repetidas) y `overflow: clip` en el partido y en la columna, para que tocar un botón medio tapado no
  los desplace de lado.

**Informe de errores.** `src/lib/diag.js` guarda los últimos errores y los cierres de golpe:

- **Cierres de golpe:** se detectan con una marca en `sessionStorage` que solo se quita al cerrar, recargar o pasar a
  segundo plano. Tras un cierre, el juego avisa: «El juego se cerró de golpe… Sigues desde el último guardado».
- **Pantallas que fallan** muestran un aviso con «Volver al inicio», en lugar de quedarse en blanco (`ErrorBoundary`).
- **Copiar el informe:** «Más → Copia de seguridad y ayuda → Copiar informe» copia el aparato, el navegador y los últimos
  errores, para mandárselo al creador.

**Las partidas de cada jugador.** Cada partida se guarda en el navegador de quien juega (IndexedDB: base de datos
`misterfc`, clave `misterfc:career:v3`); en GitHub no se guarda ninguna. Las actualizaciones no las borran por tres
motivos:

1. La dirección no cambia (el navegador asocia los datos a `https://misterfcfc.github.io`).
2. Al cargar una partida, `prepareSave` (`src/store.jsx`) la pone al día con la versión nueva.
   **Regla:** cualquier cambio en el formato de la partida necesita su migración ahí, y `SAVE_KEY` no se cambia nunca.
3. La primera vez que guarda, el juego pide al navegador almacenamiento persistente (`navigator.storage.persist()`).

**Aviso de versión nueva.** El juego compara su versión con `version.json` al abrirse, al volver a la pestaña y cada 10
minutos.

- Si hay una más nueva, avisa con «Hay una versión nueva del juego · Actualizar».
- Al pulsar «Actualizar», guarda la partida y recarga con `?v=…`, para saltarse la caché de 10 minutos de GitHub Pages.
- No avisa durante un partido en directo ni mientras se simulan días.

**Jugar sin conexión.** Con el juego abierto una vez con internet, se puede jugar sin wifi ni datos: desde el icono de la
pantalla de inicio, un acceso directo o la propia web. Lo hace `web/sw.js` (service worker, solo en la versión web):

- `index.html`: primero la red, para que lleguen las versiones nuevas. Si no hay conexión, o el servidor no contesta
  en 4 s, abre la copia guardada. Al pulsar «Actualizar» (`?v=<otra versión>`) espera a la red hasta 15 s.
- `data/…?v=<huella>`: una dirección siempre tiene el mismo contenido. Si ya está guardada, se usa sin descargar nada,
  también al actualizar si los datos no han cambiado.
- La copia de `index.html` solo se cambia cuando la versión nueva ha **arrancado bien**:
  - unos 3 s después de arrancar, `src/lib/offline.js` manda `mfc-ready` al service worker con la versión y los
    datos que ha cargado;
  - el service worker guarda la página (comprueba que su `<meta name="mfc-build">` es esa versión) y borra los datos
    de versiones anteriores;
  - así nunca queda guardada una versión sin sus datos. Si una pestaña antigua avisa tarde, la página se pide al
    servidor y no coincide, así que la copia nunca vuelve a una versión anterior.
- La primera vez, el script de la cabecera (`scripts/build_web.mjs`) registra el service worker y el juego espera
  hasta 2,5 s a que tome el control antes de descargar los datos, para no bajarlos dos veces.
- No toca `version.json` ni ninguna otra dirección. En particular, Inazuma Draft (`/Inazuma-Draft-/`, mismo origen)
  va siempre directo a la red.
- Cachés: `mfc-shell-v1`, `mfc-next-v1`, `mfc-data-v1` y `mfc-static-v1`, unos 25 MB. La partida sigue en IndexedDB
  y no depende de ellas.
- «Copia de seguridad y ayuda» muestra «Jugar sin internet: Listo» cuando esta versión ya está guardada.
- Con el icono en la pantalla de inicio se vuelve a pedir almacenamiento persistente (salvo en Firefox, que lo
  pregunta con una ventana).
- Prueba `t85` (Chromium y WebKit), con un servidor propio que se apaga o se queda colgado:
  - primera visita: datos descargados una sola vez;
  - sin internet: arranque en unos 3 s, partida, alineación y partido en directo;
  - conexión colgada: unos 7 s;
  - Inazuma Draft sin tocar;
  - «Actualizar» sin volver a bajar los datos, y la versión nueva guardada.

**Copia de seguridad.** «Más → Copia de seguridad de la partida» descarga la partida en un archivo `.mfc`, comprimido
con gzip (unos 6 MB al empezar). Ese archivo se puede cargar en cualquier navegador o dispositivo, desde la misma ventana o
desde la portada («¿Tienes una copia de tu partida? Cárgala aquí»). Sirve para cambiar de móvil o para no perder la partida
al borrar los datos del navegador.

A tener en cuenta:

- El repositorio se llama `misterfcfc.github.io` para que la web quede en la raíz de la cuenta (`https://misterfcfc.github.io/`).
- Todas las webs de GitHub Pages de un mismo usuario comparten origen; aquí también Inazuma Draft
  (`https://misterfcfc.github.io/Inazuma-Draft-/`). No chocan porque todo lo del juego va con el prefijo `misterfc`
  (base de datos `misterfc` y claves `misterfc:…`). Una copia de pruebas en
  `misterfcfc.github.io/otra/` usaría las mismas partidas: para probar, usar otra cuenta o cambiar el nombre de la base de
  datos en `src/lib/save.js`.
- En iPhone y iPad, Safari borra los datos de las webs que no se abren en 7 días, salvo que se hayan añadido a la
  pantalla de inicio. La ventana de copia de seguridad lo explica.
- GitHub Pages tiene un límite orientativo de 100 GB de tráfico al mes. La primera visita descarga unos 24 MB (unas
  4.000 visitas nuevas al mes). Después, cada versión nueva solo baja el `index.html` (unos 4 MB), salvo que cambien
  los datos.

## Cómo ejecutarlo en modo desarrollo

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # versión de producción en dist/
```

Para que la vista previa cargue rápido (también en el móvil), el servidor de desarrollo comprime todas las respuestas
(gzip/brotli) y no envía `crests.json` entero: cada escudo se sirve aparte en `/__crest/<id>.webp` y el navegador solo
pide los que aparecen en pantalla (ver `vite.config.js`). En total se descargan unos 6 MB en lugar de ~50 MB.
La vista previa no usa recarga en caliente (`server.hmr` y `server.ws` desactivados): si el proxy cortaba el websocket,
el cliente de Vite recargaba la página y la partida volvía a empezar, y además la vista previa del usuario se recargaba
sola cada vez que se editaba un archivo. Para ver cambios, recarga la página. Las visitas, errores y peticiones lentas
quedan en `/tmp/mfc-preview.log` para diagnosticar si la vista previa no carga.

La partida se guarda en IndexedDB (clave `misterfc:career:v3`). Si el navegador no permite guardar
(por ejemplo, en una vista previa aislada), el juego funciona igual, pero el progreso se pierde al cerrar.

## Cómo se empieza

La partida empieza siempre el 20 de julio de 2026 (el lunes siguiente a la final del Mundial), en pretemporada y con el
mercado de verano abierto: casi cuatro semanas para fichar y tres amistosos antes de que arranquen las ligas el 15 de
agosto (el modo «Temporada en curso», que aplicaba los resultados reales de LaLiga hasta el 18 de noviembre, se ha
quitado). Las temporadas siguientes empiezan el 1 de julio.

Puedes dirigir cualquier club de cualquiera de las 193 ligas (4.182 clubes y 101.840 jugadores). En las ligas por grupos se elige
también el grupo.

## Qué incluye

- **Segunda división en todos los países**: los 49 países que solo tenían una liga (Marruecos, Serbia, Croacia, Ucrania,
  Ecuador, Paraguay, Perú, Egipto, Argelia, Túnez, Sudáfrica, Irlanda, Islandia…) tienen ya su segunda, con los clubes de
  2026/27 (o de 2026 en las ligas de año natural) y su formato real simplificado: ascensos directos, play-offs contra el
  equipo de la superior, grupos regionales (Argelia, Túnez, Ghana, Nigeria, Bosnia, Indonesia, Centroamérica) y fases
  finales. La primera de cada país tiene ahora sus descensos. Los filiales no suben a la categoría de su primer equipo;
  en Australia y Canadá, cuyas primeras son ligas cerradas, la segunda no da ascenso. Datos de FotMob, 365scores,
  Flashscore y Wikipedia (Canadá, Honduras, Irak, Malasia, Nueva Zelanda y Tanzania); plantillas de la fuente o de
  Wikipedia y escudos reales.
- **La siguiente categoría de las cinco grandes ligas**, con su formato de la temporada 2026/27:
  - **Tercera Federación** (España 5.ª): 18 grupos de 18. El campeón de cada grupo asciende; del 2.º al 5.º juegan un play-off
    de tres eliminatorias a doble partido (en las dos primeras, prórroga y, si persiste el empate, pasa el mejor clasificado;
    la tercera se decide por penaltis). En total suben 27. Segunda Federación baja 5 por grupo y los cuatro peores 13.º juegan
    el **torneo por la permanencia** (los dos perdedores descienden).
  - **Step 3** (Inglaterra 7.ª): Northern Premier, Southern Central, Southern South e Isthmian (22 clubes cada una). Sube el
    campeón y el ganador del play-off del 2.º al 7.º. La National League North/South baja 4 por grupo.
  - **Regionalliga** (Alemania 4.ª): West, Nord, Nordost, Südwest y Bayern. Ascienden tres campeones directos y los otros dos
    juegan un play-off, según la rotación oficial. La 3. Liga baja 4.
  - **National 1** (Francia 4.ª): 3 grupos de 16-17; suben los campeones y la Ligue 3 baja 3.
  - **Serie D** (Italia 4.ª): 9 gironi de 18; suben los campeones. La Serie C baja al último de cada grupo y juega play-out
    (16.º contra 19.º y 17.º contra 18.º).
  - Los clubes que suben y bajan se reparten entre los grupos por geografía (coordenadas de GeoNames).
- **Categorías inferiores**: National League North/South (Inglaterra 6.ª), Primera y Segunda Federación (España 3.ª y 4.ª),
  Ligue 3, 3. Liga, Serie C, Liga Portugal 2 y Liga 3, Série C y D, Primera B Metro/Federal A y las segundas divisiones de
  Bélgica, Turquía, Austria, Suiza, Dinamarca, Grecia, Suecia, Noruega, Rumanía, Polonia, Chequia, Hungría, Bulgaria, Israel,
  Japón, Corea, China, Arabia Saudí, Irán, Chile, Colombia y Uruguay.
- **Ligas con su formato real**: liga regular, fases por grupos o zonas, segundas fases por el título y la
  permanencia (Escocia, Bélgica, Dinamarca, Grecia, Gales…), Apertura y Clausura con liguillas y finales
  (México, Argentina, Colombia, Centroamérica…), ascensos, descensos y play-offs de ascenso y de permanencia.
  Ligas por grupos con ascensos, descensos y play-offs por grupo. Los filiales no pueden ascender a la categoría de su primer
  equipo ni por encima (en Alemania e Italia, nunca por encima de la 3.ª).
- **Competiciones continentales** a las que se accede por la clasificación: Champions League, Europa League y
  Conference League con fase liga de 36 equipos y rondas previas, Libertadores, Sudamericana, Copa de Campeones de
  la CONCACAF, Liga de Campeones de la AFC y de la CAF.
- **Coeficientes UEFA por país** (sistema de 5 temporadas). Cada resultado europeo suma puntos y la clasificación
  decide cuántas plazas tiene cada país la temporada siguiente. La pantalla del ranking muestra
  puesto, país y **total**, y al lado los **puestos que ha subido o bajado** desde que empezó la temporada
  (+1, +2… en verde; -1, -2… en rojo; nada si sigue igual). El ranking del primer día de cada temporada se guarda
  (`st.coefStart`, con los 6 puntos de bonificación por jugar la fase liga de la Champions ya incluidos); en las
  partidas de antes se compara con el de las cuatro temporadas cerradas.
- **Pretemporada** (`buildPreseason` en `src/game/world/season.js`): **todos los clubes del mundo juegan tres
  amistosos** antes de que empiece la liga, contra rivales **totalmente al azar** (de cualquier país y categoría, o del
  suyo: cualquiera), tres sábados a tres, dos y una semana del arranque de las ligas (25 de julio, 1 y 8 de agosto en
  2026/27; 31 de julio, 7 y 14 de agosto en 2027/28). Si un club tiene un partido oficial pegado a ese día (previas
  continentales, copa…), su amistoso se mueve uno o dos días. Un mensaje te dice tus tres rivales; tus amistosos se
  juegan como cualquier partido (en directo o simulados), y los demás se simulan con el marcador y los goleadores. No
  son una competición: no cuentan para estadísticas, tarjetas, sanciones, moral, récord del míster ni coeficientes, y
  no dan premios ni títulos (sí cansan y alguien se puede lesionar). En «Resultados» salen como «Amistosos de
  pretemporada»: con «Tus competiciones», el tuyo y los de los equipos de tu liga (o de tu grupo); con «Tu país», los
  de los clubes de tu país; con «Todo el mundo» (o filtrando por confederación o país), todos, primero los de los
  clubes más fuertes, de 30 en 30 con «Ver más amistosos». Las partidas guardadas en julio, antes de la pretemporada,
  reciben sus amistosos al cargarlas.
- **Mercado mundial, fichajes al precio de mercado**: cualquier jugador se puede fichar (no hay etiquetas de
  «transferible») y el precio es su **valor de mercado**: «Fichar por X» y es tuyo (el jugador siempre firma; no hay
  salarios, cláusulas ni contratos a la vista). Muy de vez en cuando (1 de cada 10, `EXTRA_ASK_CHANCE`) el club sube el
  precio unos millones —proporcional al jugador y **nunca más de 10 M€**— y decides si lo pagas o lo dejas; esa subida
  se decide una vez por jugador (45 días), así que volver a abrir la ficha no la cambia. Ojeo de jugadores.
- **Valor de mercado (5 dic)** (`src/game/value.js`, `marketValue`): lo que cuesta cada jugador depende de su media,
  su edad, su potencial (solo hasta los 23 años) y su puesto (los porteros, un 40 % menos). Hasta 80 de media sube como
  antes (×1,27 por punto: 70 → 1,8 M, 75 → 5,7 M, 80 → 18,5 M con 25-27 años); por encima, cada punto vale cada vez
  menos (85 → 50 M, 88 → 76 M, 90 → 92 M, 95 → 123 M) y hay un techo (nadie llega a 200 M; en la práctica, los mejores
  del mundo cuestan de 100 a 130 M y los grandes los pueden pagar). Los jóvenes valen un 10 % más que uno de 25-27 años
  de su media, y algo más si tienen mucho potencial (como mucho un 56 % más); antes valían el doble y, con la subida de
  media de cada verano, en la segunda temporada había chavales de 1.255 M y 186 jugadores de más de 100 M (ahora 40,
  ninguno de más de 130 M). De los 28 años en adelante valen cada vez menos. Al empezar se quedan los valores reales,
  salvo los que pasan de lo que les corresponde (Lamine Yamal 220 M → 105 M, Haaland 220 M → 100 M, Olise 180 M → 68 M,
  Cubarsí 100 M → 63 M); las partidas de antes se corrigen al cargarlas (`capValues` en `prepareSave`: solo baja
  precios, nunca los sube). Cuando un joven mejora durante la temporada su valor sube un 6 % por punto, sin pasar de lo
  que le corresponde. Entre clubes de la CPU se paga como mucho 1,6 veces el valor (antes 2,4: salían jugadores de 50 M
  vendidos por 120 M); en un verano simulado hay unos 16 traspasos de más de 50 M y el más caro ronda los 85 M.
- **Ventas directas**: en la ficha de tus jugadores sale **«Vender · X»** y se vende en el acto (no
  hay «poner a la venta» ni esperar ofertas, y tampoco «dejar libre»). Lo compra un club que pueda pagarlo y al que le
  encaje por nivel (más o menos la mitad de las veces de tu país, un tercio de tu confederación y el resto de más lejos)
  y paga su **valor de mercado**; con el mismo sistema que cuando fichas, 1 de cada 10 veces pone algo más (3, 5, 8
  millones… en proporción al jugador, **nunca más de 10 M€**). La oferta se decide una vez (45 días). Con el mercado
  cerrado la venta queda cerrada, el dinero entra ya y el jugador se marcha el día que abre la ventana (también si la
  temporada nueva empieza el 1 de julio); en la plantilla sale «Vendido». Hace falta un mínimo de 16 jugadores y dos
  porteros. Siguen llegando de vez en cuando ofertas de otros clubes (nunca más de 10 M por encima de su valor).
- **Agentes libres**: los jugadores sin club aparecen como un equipo más, **«Agentes
  libres»** (con su escudo, en el mercado, el buscador por club y las fichas), y **no salen gratis**: su precio es su
  valor de mercado, que es la prima de fichaje, el sueldo y las comisiones todo junto, sin negociar ni pagar más. Al
  empezar están los **agentes libres reales** de 2026/27 (`scripts/fetch_free_agents.py`: 72 jugadores que FotMob da
  sin club, como Jadon Sancho, Mauro Icardi, Paul Pogba, Wilfried Zaha, Zinchenko o Sterling; también se añaden a las
  partidas empezadas en la primera temporada). Después la bolsa se llena sola con los que acaban contrato y no renuevan
  y con los descartes de los clubes; la IA solo ficha agentes libres cuando le faltan jugadores.
- **Últimos traspasos** (Fichajes → Últimos traspasos): todos los fichajes del mundo, los tuyos y los de la IA, con
  fecha, posición, edad y media del jugador, club de origen y de destino (escudo y liga) y precio. Filtros: tu liga,
  tu país o todo el mundo (por confederación, país y liga), esta ventana, la temporada o toda la partida, búsqueda y
  orden por fecha o precio. Resumen de operaciones, dinero movido, fichaje más caro y agentes libres, y balance por
  club (altas, bajas, gasto, ingresos); al pulsar un club se ven todas sus altas y bajas. La ficha de cada club
  muestra también sus altas y bajas de la temporada. Durante las ventanas el mercado de la IA tiene un volumen
  parecido al real: unos 110 intentos al día en verano y 45 en invierno (más en los últimos días), miles de operaciones
  por ventana. Además de los que dan el salto a un club mayor, los grandes venden a los que les sobran a clubes más
  modestos y los agentes libres encuentran equipo; cuanto más caro, más difícil que se cierre (una docena de traspasos
  de más de 60 M por verano). La partida guarda las últimas 25.000 operaciones.
- **Fichajes de la IA según el club y la categoría** (4 dic; `src/game/policy.js`):
  - **Athletic Club** (y su filial): **solo ficha jugadores españoles** (también agentes libres; en la vida real, de
    Euskadi y Navarra). Sus canteranos son siempre españoles. Ficha poco: como mucho 2 jugadores en verano y 1 en
    invierno, y se le elige comprador la mitad de veces que a otro club con su dinero. Ningún club de fuera lo compra
    cuando vendes (ni ofertas por extranjeros de tu plantilla).
  - El Athletic **gasta sobre todo en cantera y entrenamiento** (`focusInvest` en `facilities.js`):
    - antes de fichar mejora sus instalaciones siempre que le llega el dinero (con un 20 % de margen);
    - en las inversiones de la IA no le frena tener la plantilla corta, y hace hasta tres mejoras de golpe;
    - empieza con Lezama al máximo: Cantera 10★ y Entrenamiento 9★ (10★ antes de acabar el primer verano).
  - **Categorías modestas** (de la tercera para abajo):
    - **fichan más**: unos 3 fichajes por club en verano y 1 en invierno. Son los clubes que no son filiales, en un
      reparto aparte (`lowBuyers`), que antes casi no fichaban;
    - **la mayoría son del país de su liga**: el 85 % de las veces buscan solo jugadores de su nacionalidad en todo el
      mundo (`playersOfFlag`, índice por nacionalidad que se rehace una vez al mes);
    - en el resto de casos (agentes libres, éxodo tras un descenso, ventas tuyas, plantillas cortas al empezar la
      temporada) un extranjero cuenta mucho menos.
  - Medido en la simulación (primer verano, Málaga): en 3.ª o inferior, 528 fichajes con un 7 % del país antes, y unos
    3.000 con un 80 % ahora (España 85 %, Inglaterra 79 %, Italia 78 %). En una temporada entera, 3.600 fichajes con un
    78 % del país. Primera y segunda no cambian (mercado internacional). El día de mercado tarda lo mismo que antes.
- **Logos reales de todas las competiciones** (4 dic; `scripts/fetch_comp_logos.py`):
  - 306 de las 345: las 193 ligas de cada categoría, copas, supercopas, competiciones continentales, mundiales de clubes
    y de selecciones;
  - fuentes:
    - FotMob (192 px, con versión para fondo oscuro) cuando se conoce su id;
    - si no, 365scores (lista de competiciones de cada país o su buscador);
    - si no, la imagen del artículo de Wikipedia (Tercera Federación, Serie D, segundas de Europa del Este…);
  - las coincidencias erróneas se corrigen a mano tras revisar las hojas de contacto (`S365_FIX`, `WIKI_SKIP`);
  - las 39 sin logo real son copas y supercopas muy pequeñas (o que no existen en la realidad); llevan la bandera de
    su país.
  - Se ven en el título de cada competición, en el selector, en el próximo partido y en las crónicas, en el calendario
    y en los resultados, en el marcador del partido en directo y en la cabecera (sobre el escudo de tu club).
  - `CompLogo` (`src/components/CompLogo.jsx`):
    - en modo oscuro usa la versión para fondo oscuro;
    - un logo con partes negras sin esa versión va sobre una ficha blanca, y uno casi blanco sobre una ficha oscura;
    - va en su propio archivo de datos (`data/logos.json`, 2 MB, también para jugar sin conexión).
- **La interfaz con los colores de cada competición** (4 dic; `src/lib/compTheme.js`):
  - colores sacados de cada logo (`src/data/world/comp_themes.json`): LaLiga EA Sports roja y blanca, Hypermotion
    turquesa, Premier morada, Champions azul marino, Europa League naranja…;
  - logos en blanco y negro (Champions League): el color oficial de la competición en FotMob;
  - competiciones sin logo: los colores de la primera división de su país.
  - Qué colores lleva el juego en cada momento (`ThemeController`):
    1. en el partido en directo, los de su competición;
    2. mirando otra competición (Ligas → otra liga, copa, Champions…), los de esa; al salir vuelven los tuyos;
    3. si tu próximo partido es de otra competición (Champions, Europa League, copa…), los de esa hasta que lo juegas;
    4. si no, los de tu liga.
  - Se cambian las variables de color de `index.css`, así que vale para todo (menús, tablas, ventanas y el partido):
    - **modo oscuro** (4 dic, 2.ª versión, a petición: «el fondo que se vea de color … no muy negro como antes»): el
      **fondo de toda la pantalla es del color del logo** en un tono profundo (OKLCH L 0,33, croma 0,07–0,15):
      LaLiga `#6b0004` roja, Hypermotion `#003e3e` turquesa, Premier `#4f204d` morada, Champions `#203559` azul
      marino, Serie A `#003763` azul, Europa League naranja, Conference verde; tarjetas algo más claras;
      - textos en blanco teñido y **botones y resaltados blancos con el texto del color del fondo** («roja y blanca»);
      - amarillos → dorado (L 0,44; con texto blanco un amarillo oscuro sale verde oliva), naranjas algo más claros
        (oscurecidos parecen marrones), verde lima → verde;
      - logos en blanco y negro sin color oficial: gris marengo y blanco;
      - contrastes comprobados en los 612 temas (`/tmp/sim/check_themes.mjs`): texto principal ≥ 5, cuerpo ≥ 4,5;
      - los colores fijos (zonas de la clasificación, victorias/derrotas, lesiones) se aclaran lo justo sobre un fondo
        del mismo tono (contraste ≥ 3,2 con las tarjetas);
      - un logo del mismo color que el fondo (el rojo de LaLiga sobre su rojo) va sobre una ficha blanca (regla CSS
        `#mfc-logo-clash`, por `data-logo`). Las fichas usan la imagen al 78 % (no `padding` en %, que se mide con el
        ancho del contenedor y dejaba el logo grande vacío);
    - modo claro: fondo pastel del color, tarjetas blancas y el color del logo (oscurecido lo justo) en botones;
    - la barra del sistema (`theme-color`) y la franja de arriba de iPhone toman el color del fondo;
    - **al abrir el juego** sale ya con los colores de la última vez: se guardan en `localStorage`
      (`misterfc:themevars`, con el modo) y un script en la cabecera de `index.html` los pone antes de pintar nada
      (también la pantalla de carga).
  - Pruebas: `t86` (pantallas con varias competiciones, ida y vuelta, modo claro), `t86b`/`t86c` (partido en directo
    de liga y de Champions) y `t87` (galería de clasificaciones con 20 competiciones y arranque con los colores
    guardados).
- **Athletic Club**: las reglas (solo españoles, cantera española, más gasto en instalaciones) son solo para el
  Athletic de la IA. Si lo coges tú, es un club como los demás: fichas a quien quieras y tu cantera es como la de
  cualquiera.
- **Resultados después de cada partido**: el informe del partido se abre en la pestaña «Jornada», con todos los
  resultados de esa jornada de tu competición (también los de otros días), los goleadores, la clasificación con los
  puestos que sube o baja cada equipo y el resto de grupos si los hay; **debajo, el resto de categorías de tu país**
  (su jornada de esos días, con todos los grupos y los play-offs cuando se juegan). Pulsando un partido se abre su
  informe y «Volver» te deja **en el mismo punto de la lista** donde estabas.
- **Eliminatorias a ida y vuelta** (5 dic; `src/modals/TieModal.jsx`): al tocar un cruce de ida y vuelta en el cuadro
  (Champions, Europa League, Conference, copas, play-offs de ascenso, Liga MX…) se abre la **eliminatoria entera**: el
  global, quién pasa (y si fue en la prórroga, en los penaltis o por ser el mejor clasificado) y **los dos partidos, cada
  uno con su fecha, su estadio, su marcador y sus goleadores** (con todos los goles de cada jugador juntos: «61' (p),
  84'»); «Ver el partido» abre el informe de cada uno y «Volver» deja otra vez en la eliminatoria. Los cruces a partido
  único siguen abriendo su informe. En el **informe de un partido de ida o de vuelta** (desde el calendario, los
  resultados o tu último partido) aparece debajo la eliminatoria: el otro partido con sus goleadores, el global y el
  botón «Ver la eliminatoria». Los **goles de la prórroga** salen con su minuto (105', no 90+15'): los resultados
  nuevos los marcan (`g[5] = 2`) y en las partidas de antes se deducen al cargar del marcador a los 90'
  (`markExtraTimeGoals`).
- **Resultados** (en «Más»): todos los partidos de un día en todas las competiciones del mundo,
  las tuyas primero y justo debajo **todas las demás categorías de tu país**; luego las continentales y el resto del
  mundo. Navegación por días y filtros (tus competiciones, tu país, confederación, país). Desde cada competición se va a
  su clasificación o a sus «Jornadas». Al cerrar el informe de un partido la lista se queda donde estaba.
- **Selectores propios del juego** (`Picker` en `src/components/ui.jsx`): ningún desplegable usa el `<select>` del
  navegador (en el móvil abría la ventana del sistema, la de Android/Google). Se abre una hoja del juego con buscador en
  las listas largas, grupos con su bandera (el de competiciones: tus competiciones, tu país, continentales y país por
  país) y el elegido ya a la vista.
- **Máximos goleadores y asistentes** (top 10) de cada liga y competición.
- Simulación minuto a minuto de tus partidos y de tu liga, con partido en directo y centro táctico (5 cambios en
  3 ventanas); el resto del mundo se resuelve con un modelo rápido.
- **Partido en directo al estilo OSM (Match Experience)**, sin campo, sin jugadores dibujados y sin personaje:
  - Con los **mismos colores que el menú** (verde pizarra y lima; también en modo claro): fondo de estadio desenfocado,
    **marcador** arriba (escudos, nombres, tu nombre de mánager, competición y
    resultado) con el **cronómetro** colgando debajo (minuto, DESC, FIN).
  - **Línea de tiempo vertical** en el centro: cada evento es una píldora con la camiseta y el dorsal del jugador, a la
    izquierda los del local y a la derecha los del visitante, la más reciente arriba. Goles («¡GOL!», asistente y
    resultado), ocasiones falladas con ✖ (de color lima las tuyas, roja las del rival), tarjetas, cambios (entra/sale),
    lesiones, penaltis y VAR.
  - **Ocasiones claras** (unas 9 por partido; solo una de cada tres acaba en gol, las demás son paradas, palos o fuera): el balón vuela con su estela hacia una portería en 3D; según el desenlace
    la red se abomba (¡GOL!) o sale una ✖ grande con ¡PARADA!, ¡AL PALO!, ¡FUERA!, ¡POR ENCIMA! o PENALTI FALLADO. El
    marcador no cambia hasta que el balón entra. «Saltar jugada» (o Esc / espacio, o tocar la pantalla) la termina.
  - Lluvia de «¡GOL!» cuando marcas, de «¡NOOO!» cuando marca el rival o el VAR te anula un gol, y de «¡SÍÍÍ!» cuando se
    lo anula al rival.
  - **VAR**: revisa uno de cada cinco goles (anula alrededor del 5 %: fuera de juego, mano o falta previa) y uno de cada
    cuatro penaltis (retira alrededor del 30 % de los revisados): «Revisando…» y decisión «GOL VÁLIDO», «GOL ANULADO»,
    «PENALTI» o «NO HAY PENALTI».
  - **Nombres completos** de los jugadores en todas las píldoras, jugadas, VAR, comentarios y listas del directo, como en
    los menús (los muy largos pasan a dos líneas o más en vez de cortarse).
  - **Comentarios** en un bocadillo de texto abajo (efecto de máquina de escribir), sin voz.
  - **Sonido de la afición** (Web Audio API, sin conexión: los MP3 van dentro del juego; `src/components/crowd.js`).
    Las reacciones suenan **en el mismo instante del resultado del tiro**: cada grabación se reproduce desde el punto en
    que ya está a -8 dB de su máximo (`START`; antes el gol llegaba a sonar fuerte 0,6–0,8 s tarde y el «uyyy» hasta
    1,9 s), con una entrada de 40 ms y el audio en modo de baja latencia (`latencyHint: 'interactive'`).
    ambiente de estadio en bucle (murmullo en el descanso) y reacciones de la grada del equipo de **casa**: celebra los
    goles del local, «¡uyyy!» cuando el local falla una ocasión clara, **silbidos** cuando la ocasión es del visitante,
    silencio cuando marca el visitante; pitada si el VAR le anula un gol al local; al final, aplauso si gana el local y
    pitada si pierde. Se para con la pausa y se silencia con el botón del altavoz (o en los datos del partido).
    Los navegadores no dejan sonar nada hasta que se toca la pantalla: el toque en «Jugar en directo» (o cualquier toque
    durante el partido) desbloquea el audio, y si aun así está bloqueado aparece abajo el aviso **«Toca para activar el
    sonido»**. Los MP3 se decodifican desde el propio HTML (sin `fetch`, así funciona sin red o con CSP estricta); en
    iPhone/iPad la página pasa a reproducir multimedia (`navigator.audioSession = 'playback'` y un `<audio>` silencioso),
    para que el interruptor de silencio no calle el partido; sin Web Audio se usan elementos `<audio>`.
    Grabaciones reales CC0 de freesound.org (estadio Millerntor del FC St. Pauli, de Philipp Feit, y la grada de la
    GSC 2024, de Shane Vincent), cortadas y comprimidas con `scripts/build_sounds.py` (8 sonidos, 664 KB).
  - Controles abajo: «Saltar» (al descanso o al final), pausa, velocidad 1x/2x/4x, sonido, táctica (cambios y centro
    táctico) y datos (estadísticas, alineaciones/notas, todos los comentarios y otros partidos). En los datos se pueden
    quitar las ocasiones claras con el balón.
- **Palmarés de cada club** (`src/components/Palmares.jsx`): vitrina con los trofeos
  dibujados y el número de títulos (×36…), la última temporada ganada y, al tocar un trofeo, todas las temporadas.
  Separado en internacionales, nacionales y regionales; el total arriba. Se abre tocando cualquier equipo en las tablas
  (ficha del club → **«Ver palmarés»**, con sus trofeos principales en miniatura) y desde tu **Plantilla**. Es el
  palmarés oficial real (FotMob; la Copa Intertoto 1995–2008, de Wikipedia), sin amistosos ni torneos de pretemporada
  (Gamper, Audi Cup, Emirates Cup…), y los títulos que se ganan en la partida (ligas, cada torneo corto donde cuentan
  por separado, campeones de grupo y continentales) se suman al momento y salen en verde. Ilustraciones dibujadas a
  partir de fotos del trofeo real (forma, asas, base y colores) para LaLiga, LaLiga Hypermotion (el mismo trofeo en
  oro), Copa del Rey, Supercopa de España, Champions, Europa League, Conference, Supercopa de Europa, Mundial de Clubes
  (diseño 2005–2024), Copa Intercontinental (2024), Libertadores, Premier League, Meisterschale, Recopa e Intertoto
  (`src/assets/trophies`); el resto son dibujos SVG del mismo estilo: copa de liga con la cinta de los colores del país,
  plata para las segundas y bronce más abajo, copas con corona, supercopas con estrella, Community Shield y
  continentales con su color.
- **Temporadas infinitas**: al acabar cada temporada se empieza la siguiente sin límite de años (ascensos y descensos,
  sorteos continentales por coeficiente, mercados de fichajes de cualquier año, desarrollo, retiradas y nuevos talentos
  inventados cada verano). Probado sin interfaz con 10 temporadas seguidas (2026/27 → 2035/36): todas las
  competiciones terminan, los grandes siguen arriba (el Real Madrid pasa de 86,8 a 91,8 de media; Barça y Atlético,
  igual) y los canteranos generados llegan al top 100 mundial; la memoria no crece de una temporada a otra.
- **Copas y competiciones mundiales de clubes** (`src/game/world/cups.js`): la **copa de cada país** (86: Copa del Rey,
  FA Cup, DFB-Pokal, Coppa Italia, Coupe de France…, con su nombre real) con su **formato real 2026/27**: los de menos
  categoría empiezan y los grandes entran después. Copa del Rey: 116 clubes, los 112 que no juegan la Supercopa en la
  primera ronda (28 oct) y los cuatro de la Supercopa en dieciseisavos; sorteo por categorías (los de Primera contra los
  más modestos), en casa el de menos categoría, semifinales a ida y vuelta y final en La Cartuja (24 abr). FA Cup: League
  One y League Two con 32 de la previa en la primera ronda, Premier y Championship en la tercera, sorteo puro y
  semifinales y final en Wembley. DFB-Pokal: 64 desde la primera ronda (profesionales contra modestos, en casa del
  modesto). Coppa Italia: 44 en un cuadro fijo por ranking, los ocho primeros de la última Serie A en octavos, en casa el
  mejor clasificado. Coupe de France (la Ligue 2 en la séptima ronda, la Ligue 1 después de la octava), Taça de Portugal
  y KNVB Beker (los que juegan en Europa entran una ronda más tarde), Copa de Escocia, Copa do Brasil (126 clubes, nueve
  fases) y Copa Argentina (64, sedes neutrales). El resto de países: la segunda división y las inferiores juegan las
  primeras rondas y la primera entra cuando quedan 32 (o 16) equipos. Las fechas son las reales siempre que se puede:
  se planifican al crear la temporada y cada ronda se fija al sortearla con los equipos que la juegan (sin chocar con sus
  ligas, las competiciones continentales, las supercopas ni las ventanas FIFA). Las partidas guardadas rehacen las
  copas que aún no han empezado; la **supercopa** de cada país
  (campeón de liga contra campeón de copa; España e Italia, a cuatro en enero y diciembre); la **Supercopa de Europa**
  (agosto), la **Recopa Sudamericana** (febrero, ida y vuelta), la **Copa Intercontinental de la FIFA** (diciembre:
  Derbi de las Américas, Copa África-Asia-Pacífico, Copa Challenger y final contra el campeón de Europa) y el **Mundial
  de Clubes** de 32 equipos cada cuatro años (junio de 2029, 2033…: campeones continentales de las cuatro últimas
  temporadas y los mejores del ranking). En la primera temporada, los campeones que se enfrentan salen del palmarés real
  (PSG–Aston Villa en la Supercopa de Europa; Flamengo, Toluca, Mamelodi Sundowns y Al Ahli en la Intercontinental…). Los
  títulos de copa, supercopa y mundiales se suman al palmarés de cada club.
- **Carabao Cup (EFL Cup, la copa de la liga inglesa)** (4 dic; `LEAGUE_CUP` y `buildLeagueCup` en
  `src/game/world/cups.js`, id `LCUP-ENG`): segunda copa de Inglaterra con su **formato real 2026/27**:
  - los 92 clubes de la Premier y la EFL: la EFL (Championship, League One y League Two) entra en la primera ronda, los
    de la Premier que no juegan en Europa en la segunda y los que juegan en Europa en la tercera;
  - todo cuadra para que la tercera ronda tenga 32: con 8 clubes ingleses en Europa, solo; con 7, dos de la Championship
    pasan directamente a la segunda ronda (con 6, cuatro…); con 9, como en 2026/27, **ronda preliminar** entre cuatro
    de la League Two (la real: Tranmere-Rochdale y York-Crawley; después, los cuatro más flojos), con 10, ocho…
    (`2·pases − preliminar = 256 − 4·Europa − 4·Premier − 2·EFL`);
  - en la tercera ronda los de la Champions y la Europa League no se cruzan entre ellos (`sep` en la ronda);
  - partido único con **penaltis sin prórroga** en las cinco primeras rondas (nueva regla `ko: 'pk'`, en `extraTime`),
    **semifinales a ida y vuelta** (prórroga y penaltis en la vuelta) y **final en Wembley** (campo neutral);
  - fechas: preliminar 1 ago, primera ronda 7-9 ago, segunda 25-27 ago, tercera 8-17 sep, cuarta 27-28 oct, cuartos
    15-16 dic, semifinales 12-13 ene y 2-3 feb, final el 21 mar (se mueve lo justo si choca con la liga o Europa);
  - 93 partidos por temporada, sin choques de fechas (probado: `/tmp/sim/probe_efl*.mjs`);
  - logo real (FotMob 133) y colores verdes de su logo; reparte el 40 % de lo que da la FA Cup; el título se suma a la
    «Copa de la Liga (EFL Cup)» del palmarés real; **no** cuenta para la Community Shield (la juega el de la FA Cup);
  - partidas empezadas antes: se añade a la temporada en curso si cabe (hasta mediados de enero; las rondas que ya han
    pasado se juegan en las siguientes fechas libres); si no, desde la temporada siguiente.
- **Selecciones nacionales** (`src/game/world/nations.js`, `scripts/build_nations.py`): 146 selecciones (las
  nacionalidades con al menos 16 jugadores en el mundo del juego; Rusia no, por estar suspendida), cada una con su
  convocatoria de los 26 mejores (3 porteros) que se renueva en cada ventana. Calendario FIFA real (septiembre-octubre,
  noviembre, marzo y junio, sin liga esos sábados) y las competiciones de selecciones con su formato: **Liga de
  Naciones** (años pares; 2026/27 con los grupos reales de las ligas A–D, cuartos en marzo y final a cuatro en junio;
  ascensos y descensos para la siguiente), **Eurocopa** (2028 y cada cuatro años: clasificación de marzo a noviembre
  del año siguiente con grupos de cinco y de cuatro —los de los cuartos de la Liga de Naciones—, repesca en marzo y
  fase final de 24), **Mundial** (2030 con España, Portugal y Marruecos de sede y Argentina, Uruguay y Paraguay por el
  centenario; 2034 en Arabia Saudí: clasificación de la UEFA, la CONMEBOL —liguilla en dos temporadas—, la CAF, la AFC
  —tercera y cuarta ronda—, la CONCACAF y la OFC, repesca intercontinental y fase final de 48 con dieciseisavos),
  **Copa América** (2028…), **Copa Africana** (años impares, con su clasificación), **Copa Asiática** (enero de 2027 en
  Arabia Saudí, 2031…) y **Copa Oro** (años impares). Las fases que duran dos temporadas siguen con la clasificación
  acumulada. Las fases finales se juegan en junio (todas terminan antes del 1 de julio). Los partidos se simulan como los
  de la IA; los goles cuentan para los goleadores de cada torneo, no para las estadísticas del club. Cada selección
  tiene su ficha (convocatoria, últimos partidos) y su palmarés (Mundial, Eurocopa, Copa América, Copa Africana,
  Asiática, Copa Oro y Liga de Naciones reales, hasta el Mundial 2026 de España, más los de la partida).
- **Partidas guardadas de antes**: al cargarlas se añaden las selecciones, las instalaciones y la cantera, y las
  competiciones de la temporada en curso que aún no han empezado (las copas con las rondas que quedan, la Copa
  Asiática, la clasificación para la Eurocopa, la Copa Africana, la Copa Oro…). El resto llega con la temporada
  siguiente.
- **Instalaciones** («Más» → Instalaciones; `src/game/facilities.js`): **Entrenamiento** y **Cantera**, de 1 a 10
  estrellas cada una, que se mejoran por separado pagando del presupuesto de fichajes. **Precio** (5 dic): **el mismo
  para todos los clubes**, el tuyo y los de la IA, de cualquier categoría (`FAC_COST`), y se ve en columna en la
  pantalla («Precio de cada estrella»): 2.ª estrella 15 K, 3.ª 30 K, 4.ª 60 K, 5.ª 125 K, 6.ª 250 K, 7.ª 500 K, **8.ª 2 M,
  9.ª 4 M y 10.ª 7 M** (de 1 a 7 estrellas, 980 K; 13,98 M en total por instalación). Las primeras son baratas para que
  un club modesto pueda ir subiendo; las tres últimas son para los grandes. (El 4 dic por la tarde el usuario pagaba
  según su categoría —en LaLiga, 4 M la 10.ª— y era demasiado fácil; esa noche, con una tabla igual para todos de 27 M
  en total, demasiado caro.) Como referencia, en Hypermotion el 6.º cobra 1,8 M de premio y la directiva da cada verano
  unos 2 M. La IA paga lo mismo, pero decide si invierte con la misma prudencia que antes (`AI_COMFORT`: quiere tener el
  triple de los precios de antes): así el mundo evoluciona igual (en tres temporadas simuladas, 137 instalaciones de 10
  estrellas; con los precios baratos y sin esa prudencia, 185 y muchos más clubes modestos con 7 u 8). Cada club empieza con las que le tocan por su categoría y su nivel (las grandes canteras, alguna
  más); los rivales invierten cuando les sobra dinero y no necesitan fichar; al **descender, cada instalación pierde 3
  estrellas**. El entrenamiento acelera la progresión de los jugadores (del 76 % al 130 %) y frena a los veteranos con
  8 estrellas o más; la cantera da más canteranos cada temporada (de 4 a 8) y con más calidad y potencial. En la ficha
  de cada club se ven sus estrellas.
- **Cantera** (`ensureAcademy`, `academyFee` y `promoteProspect` en
  `src/game/career.js`): cada temporada llega una **hornada nueva** de canteranos de 15 a 17 años (de 4 a 8 según las
  estrellas) y **los que no subiste se marchan**: la cantera se renueva entera al empezar cada temporada (el mensaje
  de la cantera dice quién se va y quién llega; con la temporada terminada, «Instalaciones» avisa de que los que no
  subas se irán). **Subir a uno cuesta dinero**, del presupuesto de fichajes, y **más cuanto mejor es**: el precio
  sale de su media y, sobre todo, de su potencial (de 1.000 € un chaval del montón a varios millones una joya de un
  grande; en los clubes modestos nunca pasa de la mitad de su presupuesto habitual, para que una joya siempre se pueda
  pagar). Cada canterano muestra su precio; «Subir» pide confirmación y se desactiva si no llega el dinero. **La
  mayoría son del país del club, pero no todos**: alguno viene de fuera (de las nacionalidades que más abundan en su
  liga), más en las ligas con muchos extranjeros (hasta el 30 % en la Premier o la Serie A) y muy pocos en las
  categorías modestas (5 %); lo mismo para los nuevos talentos de los clubes de la CPU. Si te quedas con menos de 16
  jugadores al empezar la temporada, suben solos y gratis los mejores. **Muy de vez en cuando llega una joya** (un
  wonderkid de 15 o 16 años con potencial de 85 a 93), también a la cantera de un equipo flojo: un 5,5 % de las
  temporadas con 1 estrella y un 10 % con 10 (en las grandes canteras ya llegan chavales de ese nivel); el mensaje de la
  cantera avisa («¡hay una joya!»).
- **Calidad de la cantera (5 dic)** (`src/game/academy.js`, `rollAcademy`): mandan las **estrellas**, que valen lo
  mismo en cualquier club, y un poco el nivel del club (los grandes atraen a los mejores chavales). El potencial medio
  de una hornada es 52 + 3 por estrella + 0,3 por cada punto de media del club por encima de 62 (o menos por debajo);
  cada chaval sale entre 9 por debajo y 9 por encima (más alguna joya) y llega con una media de 22-26 puntos menos que
  su potencial (más lejos cuanto más joven). Con 8 estrellas, en un club de Tercera Federación (media 52) llegan con
  media 41-54 y potencial 68-79 (antes 35-37 y 50-63, aunque tuviera 8 estrellas: dependía casi solo del nivel del
  club); con 10, media 47-61 y potencial 75-85. En un grande (media 84) queda como antes (8★: potencial 78-88). En
  Instalaciones, la tarjeta de la cantera dice lo que suele llegar a tu club con tus estrellas y con la siguiente
  (`cantera-previsto`). Las hornadas hechas con la fórmula de antes se mejoran al cargar la partida (`upgradeAcademy`
  en `prepareSave`: cada canterano se queda con lo mejor de las dos fórmulas; el nombre, la edad y la demarcación no
  cambian; una sola vez, `academy.q`). Los nuevos talentos de los clubes de la CPU no cambian.
- **Premios de fin de temporada** (`src/game/prizes.js`): al acabar la temporada **todos los clubes** cobran premios
  que van **directos al presupuesto de fichajes** (el tuyo, en ese momento; los de la CPU, al empezar la siguiente):
  - **Liga**: según el **puesto final** (en las categorías por grupos, dentro del grupo) y el **nivel de la
    categoría** (la mediana del presupuesto de sus clubes; una categoría inferior nunca paga más del 70 % de la de
    arriba): el campeón cobra 1,5 veces ese nivel y el último, una quinta parte. Por ejemplo, en LaLiga 15 M€ el
    campeón, 5,75 M€ el 10.º y 2 M€ el 20.º; en Segunda 3,1 M€ el campeón; en la Premier 93 M€ el campeón.
  - **Copa del país** según la ronda a la que llegas (campeón 30 % del nivel de la primera categoría, finalista 18 %,
    semifinales 10 %, cuartos 5,5 %, octavos 3 %, dieciseisavos 1,6 % y cada ronda anterior la mitad: la Copa del
    Rey da 3 M€ al campeón y 160.000 € por llegar a dieciseisavos) y **supercopa** (por jugarla, por la final y por
    ganarla).
  - **Competiciones continentales y mundiales** (Champions, Europa League, Conference, Libertadores, Sudamericana,
    Champions de Asia, de África, Concachampions, Supercopa de Europa, Recopa, Intercontinental y Mundial de Clubes):
    la mitad de los premios reales: por las rondas previas, por la fase de grupos o liga y cada victoria o empate en
    ella, por cada ronda de eliminatoria a la que llegas y por el título (ganar la Champions, unos 45–50 M€).
  - El resumen de la temporada muestra «Dinero por premios» línea a línea y el total, y llega un mensaje de
    «Finanzas» con el detalle. Durante la temporada, «Temporada» dice cuánto cobrarías si la liga acabara hoy.
  - Lo que **no gastas se queda** en tu presupuesto para la temporada siguiente (antes se perdía el 60 %), y cada
    verano la directiva aporta dinero nuevo (según el nivel del club, sus ingresos de televisión y si cumpliste el
    objetivo). Si cambias de club, el nuevo empieza con su presupuesto normal más los premios que ganó él. Los clubes
    de la CPU empiezan cada verano con lo que les da su directiva (algo menos que antes) más sus premios.
  - Partidas guardadas con la temporada ya terminada: los premios se cobran al cargarlas.
- **Nuevos talentos** (jugadores inventados; `makeYouth` en `src/game/career.js`): cada
  verano salen unos 4.000 jugadores nuevos de 16 a 19 años en las canteras de todo el mundo, distintos en cada partida
  (nombre y apellido al azar con nombres reales de su nacionalidad, sin repetir nombre completo; casi siempre del país
  del club y alguno de las nacionalidades que más abundan en su liga). Primero el relevo de cada retirado (misma
  demarcación), luego los clubes con menos de 22 jugadores (si hay un agente libre de su nivel, ficha antes a ese) y,
  por último, las promesas del año, hasta mantener estable la población mundial (unos 102.000 jugadores). La calidad
  depende del nivel del club y de las estrellas de su cantera; de vez en cuando sale una joya, también en un club
  modesto (más en los países con más talento), y muy de vez en cuando una figura generacional. **Wonderkids en equipos
  malos** (muy pocas veces): además, en los clubes flojos (media del club por debajo de 62)
  sale de vez en cuando un chaval de 16 o 17 años con media de unos 50 y potencial de figura (85-93): unos 5 o 6 cada
  verano en todo el mundo, entre casi 3.000 clubes modestos, y cuestan como cualquier chaval de su media (unos
  100.000 €). Se encuentran en el mercado con «Hasta 17 años» y «Media: 50 a 59» o «40 a 49», viendo debajo del
  nombre que juegan en un equipo modesto, y ojeándolos para ver su potencial. Una noticia presenta a las promesas más
  destacadas, y nombra aparte las joyas de los equipos modestos. La ficha de los nuevos talentos lleva la etiqueta
  «Nuevo talento» esa temporada (el potencial, como siempre, solo tras ojearlos). **Potenciales dinámicos**: al crear la partida, el techo de los jóvenes reales (hasta 23 años)
  varía un poco, así que cada mundo tiene sus joyas ocultas y sus decepciones (las grandes promesas ya conocidas
  apenas cambian). **Retiradas** por edad desde los 33 (6 %, 15 %, 28 %, 45 %, 60 %, 75 % y a los 39 todos; las figuras
  aguantan algo más); los que llevan tiempo sin equipo dejan el fútbol antes y la bolsa de agentes libres no pasa de 2.000.
- **Rotación de la CPU** (`src/game/rotation.js`): los rivales no repiten siempre el mismo once. Descansan los
  cansados y, con el calendario apretado (dos partidos en tres días) o con un partido más importante a la vista, algunos
  titulares; de vez en cuando entra un suplente de nivel parecido. **En la copa, los grandes sacan a los suplentes**:
  en las primeras rondas, un equipo de Primera contra uno de menos categoría deja en el banquillo a 5-8 titulares
  (muchas veces también al portero, el «portero de copa») y da minutos a los sub-21; entre equipos de Primera rota 2-4;
  en cuartos, menos; semifinales y final, con todo. En agosto se rota menos (la plantilla está fresca) y los modestos
  sacan lo mejor contra los grandes. Funciona igual en el motor completo (tu liga) y en el simulador del resto del
  mundo, y la previa del partido enseña el once que va a salir y quién descansa («Rotaciones: descansan…»).
- **Lesiones con parte médico**: en todas partes sale qué tiene cada lesionado y cuánto le queda («Rotura fibrilar ·
  vuelve en 2 semanas»): tarjeta «Enfermería y bajas» en Inicio (con el alta prevista y los sancionados), sección
  «Enfermería» y línea bajo el nombre en la plantilla, parte médico en la ficha (lesión, tiempo de baja, alta prevista y
  barra de recuperación), alineación, ficha de cualquier club, previa del partido (también las bajas del rival y por
  qué), aviso del centro táctico en el directo y crónica. Ahora también se lesionan los jugadores de los partidos
  simulados del resto del mundo y los que juegan con su selección (te avisan si es uno tuyo).
- **Éxodo tras el descenso**: las figuras de un equipo que baja (sus seis mejores, si están claramente por encima del
  nivel de la nueva categoría) tienen muchas papeletas para irse ese verano a un club de más categoría y de su nivel
  (del 80 % el mejor al 30 % el sexto; menos los veteranos), casi siempre en las primeras semanas del mercado y algo
  más baratos que su valor; salen en «Últimos traspasos» y en las noticias. Si el que baja es tu equipo, tus mejores
  jugadores reciben muchas más ofertas de clubes de más categoría (aceptarlas o no sigue siendo cosa tuya).
- **Ofertas de trabajo** al acabar la temporada: unas cinco ofertas de clubes de un nivel
  parecido al tuyo (mejores si cumples el objetivo, asciendes o ganas títulos; peores si desciendes), de tu país, de tu
  continente y de más lejos. En la pantalla de la temporada eliges quedarte o fichar por otro club; al empezar la
  siguiente temporada entrenas al nuevo (con su cantera, sus cuentas y su once) y el antiguo pasa a la IA.
- **Premios individuales** (`src/game/awards.js`): **Balón de Oro** (los mejores
  de los mejores equipos y ligas: media, goles y asistencias según el nivel de la liga, nota y títulos —Champions,
  liga, copa, Mundial, Eurocopa…— con algo de azar; podio de tres), **Bota de Oro** (goles de liga por el factor de la
  liga: ×2 en las cinco mejores por coeficiente, ×1,5 de la 6.ª a la 22.ª) y **Guante de Oro** (el mejor portero por
  media, con algo de azar; la liga no influye). Se ven en la pantalla de la temporada y en la ficha de cada jugador,
  con sus premios reales (Balón de Oro, Bota de Oro europea y Trofeo Yashin: Kane, Ballon d'Or y Bota de Oro 2026;
  Unai Simón, mejor portero 2026; Cristiano, Modrić, Rodri, Dembélé, Haaland, Mbappé, Courtois, Donnarumma…).
- **Cambios automáticos** en el directo (Táctica → Sustituciones, o en los datos del partido): el ayudante cambia a
  los cansados y lesionados y, si vas perdiendo, mete más ataque; la táctica sigue siendo tuya. Se recuerda.
- **Clasificaciones**: # · Equipo · PJ · Pts · G · E · P · (GF · GC en pantallas anchas) · DG · (Forma). Los puntos van
  justo después de los partidos jugados, en la tabla completa, en las de grupos y en la tabla pequeña de Inicio, del
  resumen de temporada y de los resultados de la jornada. La columna del equipo se queda con el sitio que sobra y los
  nombres largos se acortan con «…», así que ninguna columna se sale de la pantalla (antes, en las tablas de grupos del
  móvil la última columna quedaba cortada).
- **Forma física en la alineación** (2 dic): debajo del nombre de cada titular, en el campo, una barra con su forma
  física (verde: fresco · amarillo · naranja · rojo: agotado; `Pitch` con `showFitness`), y en la lista de suplentes la
  barra con el número (antes estaba con `sm:flex`, que nunca se aplica, y no se veía en ningún móvil). El portero lleva
  el nombre y la barra debajo, como los demás: el campo tiene ahora las proporciones de uno de verdad (68 × 105), el
  portero sube solo lo justo si no le caben hasta el borde (`--room`, con `min()` en CSS) y el tamaño de las camisetas
  se ajusta al ancho del campo (`size="auto"`, `autoDot`: 46 px desde unos 385 px de pantalla, 39 en 360, 28 en 320) para
  que el nombre y la barra de los centrales no toquen al portero. En el Galaxy Fold cerrado (campo de menos de 292 px)
  nombres, barras y etiquetas son más pequeños (`.is-tight`). Prueba t84: las 10 formaciones en 11 anchos, de 280 a
  430 px, sin cortes ni solapes con el portero. Las camisetas del
  campo ya no pasan por encima de la cabecera al hacer scroll (`isolation: isolate`). Prueba t81.
- **Jugadas del partido más fluidas** (2 dic): el balón, su estela y el fundido se mueven con `transform`/`opacity` en
  cada fotograma fuera de React (antes la jugada entera se redibujaba en cada fotograma, con una estela en SVG con
  desenfoque y una sombra con `filter`, que en el móvil se recalculaban en cada fotograma). React solo cambia en 3
  momentos (impacto y rótulos). Además: filas de la línea de tiempo memorizadas, `contain: strict` en la jugada, la
  línea de tiempo y los «¡GOL!» flotantes (18 en vez de 24), el halo del cronómetro anima `opacity` (antes
  `box-shadow`, que obligaba a repintar sin parar), la jugada entra en la línea de tiempo al acabar, la frase del
  comentarista sale entera mientras vuela el balón y las letras en cursiva se cargan al empezar el partido (si no, en
  el primer gol). Medido con la CPU 4 veces más lenta (prueba t82): de 45 a 57 fotogramas por segundo y de un 23 % a un
  3 % de fotogramas lentos.
- **Filiales nunca en la categoría de su primer equipo** (1 dic, noche; `resolveReserves` en `world/season.js`). Antes
  solo se impedía que un filial subiera a la categoría de su primer equipo, pero si el primer equipo bajaba a la del
  filial coincidían (el Girona bajó a Primera Federación, donde estaba el Girona B, y los dos siguieron ahí). Ahora,
  con la categoría que tendrá cada club la temporada siguiente:
  - si el primer equipo baja a la categoría de su filial, el filial baja a la de abajo aunque haya quedado arriba, y se
    salva el mejor de los que bajaban de esa categoría (el Girona B baja a Segunda Federación);
  - si el filial iba a subir a la categoría de su primer equipo, o a la que baja el primer equipo ese año, no sube y
    sube el siguiente de la tabla;
  - lo mismo entre un filial y su propio filial (Sevilla Atlético y Sevilla C);
  - en la última categoría del juego no hay dónde bajarlo: si tiene grupos (Tercera Federación, Regionalliga, Serie
    D…), cada uno juega en un grupo distinto (`separateReserves`); si es de un solo grupo (segundas de países pequeños),
    el filial se queda sin liga (`dormant`, como si bajara a una regional), la liga juega con uno menos y el filial
    vuelve cuando su primer equipo sube. El club del usuario nunca se queda sin liga;
  - al acabar la temporada sale una noticia con los filiales de tu país que bajan por su primer equipo (y un mensaje si
    es el tuyo). Las partidas en las que ya coincidían se arreglan solas al acabar la temporada en curso.
- **Cambiar a cualquier club al acabar la temporada** (1 dic, noche): además de las ofertas, «Elegir otro club» abre
  una lista con todos los clubes del juego (buscador en todo el mundo, país y categoría de la temporada siguiente) y
  puedes ir al que quieras, también a un filial (`canCoach`, `chooseNextClub`). Prueba t80.
- **Mercado con «Ver jugadores»**: los filtros se preparan y la lista se actualiza al pulsar el botón (o Intro en el
  buscador).
  - Al pulsarlo, los filtros se recogen en una barra con lo elegido («DC», «Hasta 21 años», «Precio ≤ €1M»…) y la
    pantalla baja a los resultados, que quedan justo debajo de la cabecera, con el número de jugadores encontrados.
  - «Cambiar filtros» los vuelve a abrir; «Limpiar» los quita todos.
  - El precio máximo se aplica a todos los jugadores (antes solo miraba los 4.000 mejores y con precios bajos salía
    casi vacío).
  - **Media por tramos** (1 dic, noche): «Cualquier media», «menos de 40», «40 a 49», «50 a 59», «60 a 69», «70 a 79»
    y «80 o más». Antes era una media mínima («Media ≥ 50»): como la lista va de mayor a menor media, se veía igual que
    sin filtro y parecía que no hacía nada. Se puede ordenar también por «Media (más baja)», para ver primero los de 50.
  - **El botón dice cuántos jugadores saldrán** («Ver 31.303 jugadores») y cambia en cuanto se elige un filtro
    (`countPlayers`, el mismo filtro que la lista: `marketFilter` en `career.js`). En los móviles más estrechos
    «Limpiar» pasa debajo del botón.
  - Precio máximo desde 50.000 € (50K, 100K, 250K y 500K, para los equipos de categorías bajas) y edad hasta
    «Hasta 17 años», para buscar chavales en equipos modestos.
  - **Sin edades imposibles:** 88 jugadores de los datos tenían fechas de nacimiento rotas (1876, 0000-00-00, 1901…) o
    eran veteranos retirados hace décadas, y salían con 46 a 152 años. `sanePlayerBirth` les pone una edad creíble
    (21 a 32 años, la misma en cada partida; 16 al de 13) y `fixPlayerBirths` corrige las partidas guardadas al abrirlas.
  - Prueba t79: cada filtro y varias combinaciones, comprobando cada fila de la lista y el número del botón.
  - En el móvil, debajo del nombre de cada jugador se ve su club con el escudo (la columna «Club» solo cabe en
    pantallas anchas).
- **Nombres completos** en todos los resultados (goleadores de cada partido, crónicas, notas, alineaciones).
- **Sin confianza de la directiva ni destituciones**: nadie te echa (las partidas guardadas en las que te habían
  destituido siguen adelante); el objetivo de la temporada queda como referencia.
- Sin apartado de club ni contratos: no hay pantallas de finanzas, estadio ni masa salarial, ni salarios, cláusulas o
  contratos en las fichas, la plantilla, el mercado o la negociación (los de tus jugadores se renuevan solos); el
  dinero disponible es el presupuesto de fichajes.
- Diseño propio «Pizarra»: superficies verde pizarra con acento lima, tipografías Space Grotesk y Manrope (Barlow
  Condensed en el partido en directo). Modo claro y modo oscuro.
- **Todo en vertical**: el juego usa siempre el diseño del móvil, con la barra flotante abajo. En pantallas anchas
  (ordenador, tableta o móvil girado) se ve en una columna centrada de 440 px con su propio scroll: las ventanas, el
  menú y el partido en directo quedan dentro de la columna. Nunca se muestra en horizontal.
- **La temporada siempre avanza, sin fin** (4 dic; `src/game/issues.js`, `rescueSeason`, `unstickUserFixture`,
  `repairSeasonEnd`, `SafeBoundary`). Algunas personas no podían pasar a la temporada siguiente. Ahora ningún fallo
  puede dejar a nadie atascado:
  - **Cada paso va por separado** (`safeStep`): en el cierre de la temporada (palmarés, premios, ascensos y descensos,
    resumen, ofertas, noticias), en el paso a la siguiente (ascensos, cambio de club, edades y retiradas, juveniles,
    presupuestos, cantera, mensajes), al montar cada competición (`buildSafe` en `buildSeason`: si una no se puede
    montar se quita entera con sus partidos y la temporada sigue con las demás), en cada partido de un día y en cada
    tarea diaria (forma, mercado, ojeadores…). Si un paso falla, se salta, se sigue con los demás y el fallo queda
    apuntado en el informe de errores («Más → Copia de seguridad → Copiar informe»).
  - **Partidos con la fecha ya pasada**: una ronda que se sorteaba más tarde de lo previsto podía quedar con partidos en
    una fecha que ya había pasado. No se jugaban nunca, la competición no terminaba y la temporada tampoco; si era tu
    partido, «Continuar» no hacía nada. Ahora `addFixture` nunca crea un partido en una fecha pasada (si se sortea
    mientras se juega el día, va al día siguiente; la vuelta, al menos tres días después de la ida), y los que ya
    estaban así en una partida guardada se juegan hoy (el tuyo, el primer día libre).
  - **Temporada que no termina** (`rescueSeason`): si ya no queda ningún partido en el calendario y alguna competición
    sigue abierta, primero se juegan los partidos atrasados; después se sueltan las fases que esperan a algo que no va
    a llegar; y lo que aun así no pueda acabar se da por terminado tal cual. Una competición que da error al avanzar
    se cierra (`progressComps`), y un partido con un club que ya no existe se da por ganado al otro (3-0).
  - **Botón de «Comenzar temporada» siempre visible**: también si la liga no tiene campeón a la vista, y si el resumen
    no se puede dibujar sale una pantalla de reserva con el botón (`PageFallback`). Cada pantalla tiene su propia red
    (`SafeBoundary`): si una falla, la barra de arriba y el menú siguen funcionando.
  - **Al pulsar «Comenzar temporada»** se guarda antes la partida; si algo fallara, se vuelve a esa partida guardada y
    se intenta otra vez, y la capa de espera siempre se quita (antes, un fallo la dejaba puesta para siempre). Un doble
    toque no se salta una temporada.
  - **Partidos**: si el motor del partido falla, se simula de forma sencilla y la partida sigue; si la pantalla del
    partido en directo falla, el partido se termina simulado.
  - **Partidas que se quedaron a medias** al cerrar la temporada con versiones anteriores (terminada pero sin resumen):
    el cierre se completa al cargarlas (sin volver a cobrar los premios).
  - **La temporada nueva se guarda en el acto** al terminar el cambio («Guardando la nueva temporada…»). Antes se
    guardaba unos segundos después y, si se cerraba la app justo entonces, al volver se estaba otra vez en el resumen
    de la temporada anterior.
  - **Si el aparato no deja guardar** (le falta espacio, el navegador no lo permite…), se avisa con un mensaje y queda
    en el informe de errores. Antes fallaba en silencio y al volver a abrir el juego se había perdido lo jugado.
  - **Menos memoria en el cambio de temporada**: la temporada que acaba (partidos, competiciones y estadísticas) se
    suelta antes de montar la nueva, para que en los móviles con poca memoria no se cierre la página a mitad del cambio.
  - **«Simular hasta el final»** (y «Continuar» sin partidos tuyos a la vista) sigue hasta que acaba la temporada
    (antes, como mucho 150 días por pulsación).
  - Coeficientes rotos en una partida: se rehacen antes de calcular los clasificados para Europa
    (`repairCoefficients`).
  - Pruebas: 15 clubes de todo el mundo × 2 temporadas, 10 temporadas seguidas cambiando de club, filiales, ligas por
    grupos, partidas guardadas con 9 versiones anteriores (al final, a mitad y en la segunda temporada) y una prueba de
    fallos provocados (tu partido con la fecha pasada, una copa entera atrasada, un play-off bloqueado, una competición
    que da error, una ronda sorteada con fecha pasada, un club que no existe y jugadores con datos rotos): en todos los
    casos la temporada termina y la siguiente empieza. En el navegador (prueba t89): fin de temporada normal, resumen
    que falla al dibujarse (pantalla de reserva con el botón), tu partido con la fecha pasada y un aparato que no deja
    guardar.

## Datos

| Fuente | Uso |
| --- | --- |
| fmag.tr | Plantillas y valores de las 8 grandes ligas europeas (`scripts/scrape_players.py`, `scripts/fetch_fmag_leagues.py`) |
| es.wikipedia.org | Calendario de LaLiga, resultados reales, goleadores y asistentes (`scripts/parse_wiki.py`) |
| API pública de ESPN | Clubes, plantillas, estadios, clasificaciones y participantes continentales (`scripts/fetch_world.py`, `scripts/fetch_venues.py`, `scripts/fetch_guests.py`) |
| API pública de FotMob | Ligas inferiores y países sin datos de ESPN: tablas, formato (zonas de ascenso/descenso), plantillas con fecha de nacimiento y valor, y alineaciones de los últimos partidos (`scripts/fetch_fotmob.py`) |
| es/en.wikipedia + Wikidata | Plantillas de los clubes que FotMob no cubre (`scripts/fetch_wiki_squads.py`) |
| futbolme.com | Tercera Federación: grupos, clasificaciones, plantillas, estadios y escudos (`scripts/fetch_futbolme.py`) |
| Flashscore / Soccerway | Serie D y National 1: grupos, clasificaciones y escudos (`scripts/fetch_flashscore.py`) |
| foot-national.com | Plantillas (parciales) de National 1 (`scripts/fetch_flashscore.py`) |
| 365scores, thefishy.co.uk, TheSportsDB | Liga FUTVE 2 (tablas, plantillas, escudos) y clasificaciones de la Cymru North y la Cymru South; escudos y estadios que faltan (`scripts/fetch_lower.py`) |
| GeoNames (CC BY 4.0) | Coordenadas de las ciudades para repartir los grupos, también Gales y Venezuela (`scripts/build_gazetteer.py`) |
| Wikipedia (coeficiente UEFA) | Coeficientes de país de las últimas temporadas (`scripts/uefa_assoc_rows.json`) |
| Transfermarkt / ESPN / FotMob (imágenes) | Escudos (`public/crests`, `src/data/world/crests.json`) |
| TheSportsDB / Wikipedia (imágenes) | Escudos que no están en ESPN ni en FotMob (`scripts/fetch_crest_fix.py`) |
| 365scores, Sofascore (CDN de imágenes), ysscores, ligikuu.co.tz, PSL, Flashscore (imágenes) | Escudos de las segundas nuevas que ninguna otra fuente tenía (Honduras, Nueva Zelanda, Irak, Tanzania, Sudáfrica), en `scripts/crest_fix.json` y `CREST_OVERRIDE` |
| flag-icons / flagcdn | Banderas (`public/flags`) |
| API pública de FotMob (`/api/data/teams`) | Palmarés real de 2.930 clubes (1.604 con títulos) (`scripts/fetch_honours.py` → `honours_raw.json`) |
| en.wikipedia.org | Ganadores de la Copa Intertoto 1995–2008 (`scripts/build_honours.py`) |
| Varias (Wikipedia, UEFA, prensa) | Palmarés de las selecciones (`scripts/build_nations.py`), premios reales de los jugadores (`scripts/build_awards.py`), grupos reales de la Liga de Naciones 2026/27 y sedes de los próximos torneos (`src/game/world/nations.js`) |

- `scripts/fetch_honours.py` enlaza cada club con su ficha de FotMob (id directo, URL del escudo, tablas de liga y
  buscador) y descarga su palmarés; `scripts/build_honours.py` quita amistosos, filiales, femenino y repescas, clasifica
  las 626 competiciones (internacional/nacional/regional, categoría, nombre en español, dibujo) y añade la Intertoto →
  `src/data/world/honours.json` (160 KB, fuera de la partida guardada: también lo ven las partidas antiguas).
  `scripts/build_trophies.py` recorta las ilustraciones de `scripts/trophy_src` (fondo blanco → transparente, 240 px;
  también los huecos cerrados por el contorno, como el interior de las asas, sin tocar los brillos del metal). Para
  añadir un trofeo: ilustración en `scripts/trophy_src/<arte>.webp`, `python3 scripts/build_trophies.py`, la clave en
  `IMG` de `Palmares.jsx` y el arte en `classify()` de `build_honours.py` (por id de FotMob) → `python3 scripts/build_honours.py`.
- `scripts/build_data.py` genera los datos de LaLiga (`src/data/clubs.json`, `src/data/fixtures.json`).
- `scripts/world_meta.py` define las 193 ligas y su formato (las segundas nuevas, con `sec()`; sus datos los descarga
  `scripts/fetch_second.py` → `second_raw.json`, y `--wiki` completa plantillas con Wikipedia). `scripts/build_world.py` genera `src/data/world/world.json`.
- `scripts/fetch_world_assets.py` descarga y comprime los escudos del resto del mundo (96 px, WebP). Guarda de qué URL
  salió cada uno (`scripts/crest_srcs.json`) y lo rehace si la URL cambia. Quita el fondo blanco u opaco de los
  escudos que lo traen (relleno desde el borde de los píxeles casi blancos, solo si al menos dos esquinas o el 30 % del
  borde lo son, y un anillo de 2 px de blanco a transparente; `KEEP_BG` para los escudos cuyo recuadro blanco es parte
  del diseño, `HULL_BG` para los que tienen el interior abierto —solo se quita el blanco de fuera de su envolvente— y
  `PLATE_BG` para los logotipos ya transparentes con letras negras, a los que se les pone una placa blanca con su forma).
  También quita el **fondo semitransparente** (`strip_faint`, 6 dic): un cuadrado blanco, gris o con trama casi
  invisible que traían algunos (Espartano FC de Sofascore, Chabab Khénifra de 365scores, Carrarese o Al Riyadh de ESPN)
  y que en el tema oscuro se veía como un recuadro más claro. Si casi todo el borde del recuadro del contenido es
  visible pero tenue (alfa típico ≤ 120; el contorno de un escudo normal es opaco o solo lo toca en unos puntos), se
  borra la zona tenue unida al borde y el alfa del resto se reescala sobre ese nivel. Y `FLAT_BG` para los que vienen
  sobre un rectángulo opaco de otro color (AC Saluzzo, sobre negro).
  `REDO_IDS=id,id|@lista.json` rehace solo esos clubes (no usar `FORCE=1`, que lo aplicaría sin revisar a todos).
- **Escudos anticuados (6 dic)**: los logos de ESPN no se actualizan (Hull City seguía sin el «HULL CITY» de 2019, el
  Sporting CP con el de 2001, el Atalanta, el Peterborough o el Fiorentina con los de antes, el Tottenham con letras).
  Se comparó cada escudo de ESPN con el de FotMob del mismo equipo (emparejados por nombre en su liga, en las dos
  direcciones) y se revisaron a ojo los que cambian: 488 pasan al de FotMob (`scripts/crest_update.json`, que
  `build_world.py` aplica después de `CREST_OVERRIDE`). Se quedan con el de ESPN los que FotMob tiene mal: Goiás (su
  escudo minimalista solo va en equipaciones especiales), Durban City (FotMob le pone el del Maritzburg United) y
  Ciudad de Bolívar. `scripts/update_crests.py` rehace solo esos escudos (y los de fondo semitransparente) con el
  mismo proceso y la compresión de `compact_crests.py`, sin regenerar los 4.000. Club NXT lleva el escudo del Club
  Brugge (`CREST_ALIAS`; el de FotMob era su logotipo en un recuadro blanco).
- **Escudos que no se ven bien sobre el fondo del tema** (6 dic): en el oscuro, los de contorno oscuro o de un color
  apagado (Liverpool, Barcelona, Atlético, Manchester City…: el fondo es del color de la competición en un tono
  profundo, y un escudo rojo sobre el fondo rojo de LaLiga o el morado de la Premier casi desaparece); en el claro, los
  casi blancos (FC Lahti…). `fetch_world_assets.py` (`crest_tones()`) mira la franja exterior de cada escudo (y la de
  sus huecos, 2 px a 96 px): si menos de la mitad llega a un contraste WCAG de 3 frente al fondo oscuro, va a la lista
  `"d"` de `src/data/world/crest_tone.json` (unos 2.300); la `"l"` es la de antes (contraste de todo el escudo con el
  fondo claro). Incluye los escudos propios de LaLiga (`assets.js`). `Crest()` les pone un **trazo muy fino** del color
  contrario alrededor (clases `crest-dk`/`crest-lt` de `index.css`: cuatro sombras sin difuminar de medio píxel, que
  juntas dibujan el contorno), solo en ese tema. Antes era un halo difuminado y solo en 24 escudos casi negros. Muchos
  logos de FotMob ya traen su propio borde blanco (Juventus, Tottenham, Nottingham Forest): esos no lo necesitan.
- **Filiales**: usan el mismo escudo que su primer equipo (en `crest_urls.json` y `crests.json` aparecen como
  `"=<id del primer equipo>"` y se resuelven al pintar, así que también sirve para partidas guardadas) y los colores de
  su equipación. Excepciones con escudo propio real (`RESERVE_OWN_CREST` en `build_world.py`): Sevilla Atlético,
  CD Ilicitano (Elche), Atlético Onubense, Cádiz CF Mirandilla y Juventus Next Gen. `CREST_OVERRIDE` fija el escudo de
  los clubes cuya fuente lo trae roto o equivocado (Hartlepool, Maysan, el logotipo genérico «365» de Mbeya Kwanza) o
  solo a 50 px (15 clubes de Tanzania, Honduras, Albania, Croacia, Serbia, Sudáfrica e Irak). `CLUB_RENAME` aplica los
  cambios de nombre reales que la fuente aún no tiene (B19 → Kigamboni United; «NWU Makifeng» → NWU Mafikeng).
- `scripts/fetch_crest_fix.py` busca los escudos que la fuente no trae (ESPN no tiene logo de muchos clubes: casi todos los
  rumanos, galeses, chipriotas, indios, recién ascendidos e invitados africanos): primero en la tabla de FotMob de su liga
  (`ESPN_FOTMOB` en `world_meta.py`) o en las competiciones continentales, después en TheSportsDB, y los casos raros a mano
  (`CREST_MANUAL`). Escribe `scripts/crest_fix.json` (135 entradas `{id: {name, src, url}}`, 44 de ellas buscadas a mano
  en 365scores, Sofascore, ysscores, ligikuu.co.tz, Wikipedia y la PSL), que `build_world.py` aplica solo a los clubes sin
  URL de escudo. Orden: `build_world.py` → `fetch_crest_fix.py` → `build_world.py` → `fetch_world_assets.py` →
  `build_world.py`. Resultado: 0 clubes sin escudo real (4.182 clubes; los genéricos de las fuentes —el «365» de 365scores,
  el «default» de ESPN— se descartan).
- Ligas de ESPN con la lista de equipos desfasada (`SYNC_LEAGUES`: Rumanía, Suiza, Chipre, 2.ª–4.ª de Escocia, Gales y
  Venezuela): su composición 2026/27 sale de la tabla de FotMob (`fetch_fotmob.py leagues|teams|pack-add ROU1,…`; si FotMob
  da varias tablas —Apertura, Clausura, cuadrangulares— se usa la más grande sin repetir equipos). Los equipos de ESPN que
  siguen conservan id y plantilla, también los invitados del mismo país que juegan la liga (UCV en Venezuela); los
  ascendidos que faltaban se construyen con FotMob. Así no hay clubes repetidos en dos categorías (Metaloglobus y Unirea
  Slobozia estaban en la Superliga y en la Liga 2).
- En las ligas de `SYNC_FRESH` (Gales: ESPN solo tiene las plantillas de 2024) los clubes que siguen conservan su id
  (escudo, partidas guardadas), pero la plantilla se rehace como la de los recién ascendidos. FotMob no publica plantillas
  ni alineaciones galesas, así que salen de en.wikipedia (`fetch_wiki_squads.py WAL1`). Los estadios y las ciudades que
  FotMob no trae están en `SYNC_VENUE_FIX` (`world_meta.py`).
- **Cymru Premier 2026/27** (formato de la FAW): 16 clubes a ida y vuelta (30 jornadas) y después tres grupos a una vuelta
  que arrastran los puntos: 1.º–6.º por el título (jornada 35), 7.º–10.º grupo europeo (jornada 33) y 11.º–16.º por la
  permanencia. **Play-off de la Conference League** (`euroPlayoff`, competición `EPO-WAL1`): del 2.º al 7.º a partido único
  en casa del mejor clasificado; su ganador ocupa la plaza siguiente a la del campeón y la de la copa (que no se juega)
  pasa al mejor clasificado que quede, como hace la UEFA. Bajan el 15.º y el 16.º; el 14.º juega el **play-off de la Cymru
  Premier** contra el ganador de la semifinal entre los subcampeones de la North y la South.
- **Cymru North y Cymru South** (`WAL2`, 2 × 16, ida y vuelta): sube el campeón de cada una. FotMob no las cubre:
  `fetch_lower.py` toma la composición 2026/27 (FAW, contrastada con Transfermarkt), la clasificación de thefishy.co.uk,
  estadio, escudo y plantilla de en.wikipedia (si faltan, TheSportsDB o 365scores). Los grupos se rehacen por geografía con
  tamaños fijos (`fixedGroups`): los clubes del centro de Gales pasan de una a otra cuando hace falta.
- **Liga FUTVE**: en 2026/27, el formato de 2026 — Apertura y Clausura a una vuelta (14 clubes, 13 fechas), dos
  **cuadrangulares** de ida y vuelta entre los 8 primeros (`draw_split`: 1.º y 2.º, cabezas; el resto, sorteado por parejas
  de puestos) y final del torneo a partido único en casa del mejor de la fase regular (`homeBy: "regular"`); Final Absoluta
  a partido único en casa del mejor de la tabla acumulada (si un club gana los dos torneos, no se juega). Desde 2027/28, el
  formato aprobado el 17-11-2026 (`formats`): cuartos, semifinales y final a ida y vuelta y Final Absoluta a ida y vuelta.
  Libertadores: campeón, subcampeón y la acumulada; Sudamericana: finalistas derrotados de cada torneo
  (`sudRunnersUp`) y la acumulada. Baja el último de la acumulada.
- **Liga FUTVE 2** (`VEN2`, 2026): grupo Centro Occidental (9) y Centro Oriental (8) a cuatro vueltas; repechaje (5.º
  occidental-4.º oriental), cuartos y semifinales a ida y vuelta y final a partido único. Sube el campeón (`up.byKO`; los
  filiales no pueden). Tabla, plantillas, colores y escudos de 365scores, estadios de es.wikipedia.
- En todas las fases finales de liga (Liga MX, Colombia, Centroamérica, Argentina, MLS…), el mejor clasificado juega la
  vuelta (o el partido único) en casa en todas las rondas: por la tabla, o por puesto de grupo y puntos por partido en los
  cruces entre grupos; con la regla «seed», pasa si hay empate global.
- `scripts/es_names.py` convierte los nombres de registro de futbolme («Daniel Pedrosa Loureiro») en nombre + primer
  apellido («Daniel Pedrosa»), como en el resto de ligas; en el campo y en la alineación sale el primer apellido («Pedrosa»).
  Para saber dónde acaba el nombre y empieza el primer apellido («Guillermo Andreu Cubells»: Andreu es apellido; «Luis Miguel
  Pérez»: Luis Miguel es el nombre) usa las frecuencias de apellidos y nombres del INE (`scripts/ine_names.json`, generado
  por `scripts/ine_names.py`); los apellidos compuestos se conservan («Gómez del Campo») y el apodo no cambia el resultado
  en los españoles. Las partidas guardadas se ponen al día al cargarlas (`NAMES_V` en `career.js`).

## Limitaciones conocidas

- Venezuela: la temporada 2026/27 usa los clubes y el formato de 2026 (con Anzoátegui, que ya ha descendido en la realidad;
  su sustituto saldrá de la final de la Liga FUTVE 2, todavía por jugar). La Copa de Gales no se juega: su plaza europea va
  al mejor clasificado sin plaza. Las segundas divisiones de Gales y Venezuela no tienen descensos (las ligas regionales no
  están en el juego) y 10 clubes galeses y parte de los venezolanos completan su plantilla con jugadores generados.
- Todas las ligas comparten el calendario agosto-mayo: los play-offs galeses se juegan a finales de mayo (en la realidad,
  entre abril y mayo).
- Ligas sin datos públicos fiables: San Marino, Fiyi, Tahití, Angola y RD Congo. Los clubes de países sin liga
  siguen apareciendo como invitados en las competiciones continentales.
- Unos 150 clubes modestos (sobre todo Federal A, Ghana, Tanzania, Grecia 2.ª, Nueva Zelanda) no tienen plantilla publicada
  en ninguna fuente: sus jugadores se generan con nombres de su país. Lo mismo pasa con toda la **Serie D**, con parte de la
  **National 1** (foot-national solo publica plantillas parciales) y con 32 clubes de **Step 3**.
- En **Tercera Federación**, futbolme publica nombres y goles, pero no posiciones ni edades: la posición se estima por
  estadísticas y la edad es aleatoria. Las medias de las ligas nuevas son estimadas.
- Segundas divisiones nuevas: muchos clubes pequeños no tienen plantilla publicada (se generan con nombres de su país) y
  34 clubes muy modestos (2.ª de Honduras, Tanzania, Irak, Sudáfrica y Nueva Zelanda) no tienen escudo en ninguna fuente:
  llevan uno con sus iniciales y sus colores. En Tanzania la lista de Wikipedia es la de 2025/26 (sin los que ya han
  subido). Para jugar con las nuevas segundas hace falta empezar una partida nueva.
- No hay Poule Scudetto de Serie D ni descensos desde las categorías más bajas a las ligas regionales.
- Las ligas sin división inferior en el juego no tienen descensos.
- Parte de los jugadores no tienen fecha de nacimiento pública; se les asigna una edad estimada.
- Las selecciones no se pueden entrenar (solo clubes); sus partidos se simulan como los de la IA. Las sedes de los
  torneos aún sin decidir (Copa América 2028, Mundial de Clubes 2029…) quedan sin sede. La clasificación de la Copa
  Asiática 2027 ya estaba jugada: van las 24 mejores selecciones asiáticas del juego.
- Palmarés: unos 1.250 clubes modestos (sobre todo 5.ª española, Serie D, National 1 y segundas pequeñas) no tienen
  ficha en FotMob y solo muestran los títulos de la partida. La Copa de Ferias no cuenta (la UEFA no la reconoce).

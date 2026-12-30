# LoL recorder

[English](README.md) | [Português (Brasil)](README.pt-BR.md) | Español

Graba todas las partidas de League of Legends en esta PC y marca tus peleas en el video. Sin Overwolf, sin anuncios. Nada sale de la PC, a menos que agregues una clave de la API de Riot para ver el daño en las peleas.

La aplicación está en inglés, por eso los nombres de los botones aparecen aquí en inglés. Los textos del juego, como los nombres de objetos y runas, vienen en el idioma de tu cliente.

- Inicia OBS cuando se abre el cliente de League, graba cada partida de principio a fin y cierra OBS después de que se cierra el cliente.
- Marca tus asesinatos, muertes y asistencias, y los monstruos épicos, torretas e inhibidores que destruiste o ayudaste a destruir. Una opción muestra todos los objetivos, con los demás marcados como "not assisted" (sin participación).
- Muestra el daño detrás de cada asesinato, muerte y asistencia: quién hirió al jugador que murió, con qué habilidad, y cuánto daño devolvió ese jugador. Cada pelea de la lista empieza con el daño que hiciste y recibiste en ella. La lista también dice qué peleas fueron uno contra uno. Esto necesita una [clave de la API de Riot](#daño-en-las-peleas).
- Reproduce el evento en el que haces clic, desde 15 segundos antes hasta 8 segundos después. Cuando otros eventos vienen enseguida, reproduce hasta el último. La hora junto a un grupo reproduce el grupo entero.
- Sigue el video: el evento que se reproduce queda resaltado en la lista y en la línea de tiempo, y una tarjeta muestra su daño y tus hechizos. Entre dos eventos, la tarjeta muestra el siguiente. Haz clic en ella para reproducir ese evento.
- Mueve el video 5 segundos con las flechas izquierda y derecha, y un cuadro con `Ctrl` y una flecha.
- Muestra qué hechizos de invocador y definitivas usaste en cada pelea, y reproduce el momento de uso cuando haces clic. Mira [Hechizos en las peleas](#hechizos-en-las-peleas).
- Se abre en tu perfil: rango, nivel y maestría del cliente de League y, de tus partidas guardadas, tus últimos 20 juegos y los campeones que más juegas. Los números del cliente se quedan cuando este se cierra, con la hora en que se leyeron.
- Muestra el historial de partidas y cada partida en una pestaña, en la barra de título de la ventana. Las mismas pestañas siguen abiertas después de reiniciar. Una partida conserva el jugador que elegiste y la posición de su video.
- Guarda tu historial de partidas: campeón, resultado, KDA, CS, duración y oro total. Abre una partida para ver tus números, objetos, oro y CS en cada minuto, y tus runas con lo que hizo cada una. Los diez jugadores están abajo, también con sus runas. Deja el mouse sobre un objeto, un hechizo de invocador o una runa para leer qué hace, como en el juego. Los textos son los de la versión actual, y un `?` ocupa el lugar de un número que solo conoce el juego en ejecución. Haz clic en un jugador para ponerlo en la tarjeta principal. "Show details" (mostrar detalles) le da a la tarjeta gráficos grandes con su escala y el texto de cada runa. "Switch to video" (cambiar al video) pone el video en el lugar de los números, con su línea de tiempo debajo, y "Switch to overview" (cambiar al resumen) trae los números de vuelta. El cliente de League ofrece solo las 20 partidas más recientes, así que las anteriores no están disponibles, pero todas las partidas desde el primer uso se conservan. Los números y gráficos necesitan el cliente abierto unos dos minutos después de una partida. Si lo cierras antes, la lista dice "No gold data" (sin datos de oro) hasta que el cliente se abra de nuevo.
- Lista las partidas del período que elijas, agrupadas por día, semana o mes, con las victorias y derrotas de cada grupo.
- Muestra partidas, videos y marcas en <http://127.0.0.1:4747>.
- Guarda la partida entera o, si lo eliges en la configuración, solo sus eventos en un video corto. Ese video ocupa cerca de un tercio del espacio.
- Borra los videos más antiguos por encima de un máximo que tú eliges, 300 GB al principio. Las partidas que guardas con el botón "Keep" nunca se borran.

El grabador lee las dos API locales que ofrece Riot, la API del juego en vivo y la API del cliente de League, y, con una clave, también la API web de Riot. Nunca toca la memoria del juego y no muestra nada dentro del juego.

## Instalación

Necesita Windows, Node 24 o más nuevo y una tarjeta gráfica NVIDIA.

1. Descarga `OBS-Studio-33.0.3-Windows-x64.zip` de la [página de versiones de OBS](https://github.com/obsproject/obs-studio/releases/tag/33.0.3) y extráelo en `vendor/obs`, de modo que exista `vendor/obs/bin/64bit/obs64.exe`. Este OBS es independiente de cualquier otro OBS en la PC. El grabador escribe su configuración antes de cada inicio.
2. Pon League en modo sin bordes o en ventana. La pantalla completa exclusiva da una imagen negra.
3. Ejecuta `npm install` en esta carpeta. Esto descarga Electron, el programa que muestra la ventana, unos 370 MB en el disco.
4. Agrega la aplicación al menú Inicio:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\install-app.ps1
   ```

5. Si Windows pregunta si OBS puede aceptar conexiones de redes, recházalo. OBS abre su puerto de control en todas las direcciones de red y no tiene una opción para eso. El grabador llega a ese puerto desde esta PC sin ningún permiso.

## Uso

Abre "LoL recorder" desde el menú Inicio. Esto inicia el grabador y abre su ventana. Puedes cerrar la ventana: el grabador sigue funcionando sin ella, y abrir la aplicación otra vez trae la ventana de vuelta. "Stop recorder" (detener el grabador) en la ventana cierra el grabador y su OBS.

La ventana está hecha con Electron. Muestra la página del grabador y nada más. Si Electron no está instalado o no puede iniciar, Microsoft Edge muestra la página en una ventana sin pestañas ni barra de direcciones, y el registro dice por qué. Edge conserva sus propias pestañas abiertas y sus propios filtros.

Haz clic en una partida para abrirla en una pestaña. El botón central del mouse, o `Ctrl` y un clic, la abre sin salir de la lista. El botón central también cierra una pestaña.

`npm start` ejecuta el grabador en una terminal, y `Ctrl+C` lo detiene.

Para iniciar el grabador cada vez que inicias sesión, sin ventana:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\autostart.ps1
```

Los dos scripts deshacen lo que hicieron con `-Remove`.

## Configuración

"Settings" (configuración) en la ventana cambia la carpeta de las grabaciones, el almacenamiento máximo, qué guardar de cada partida y qué objetivos se muestran. Todo se aplica al instante, sin reiniciar:

- Las partidas nuevas van a la carpeta nueva. Los videos anteriores se quedan donde están, siguen en la lista y cuentan para el máximo. Para llevarlos también, detén el grabador y mueve sus carpetas a la nueva.
- Los videos más antiguos se borran después de una partida, nunca en el momento en que guardas los cambios. Si un máximo menor cuesta videos, la ventana dice cuántos antes de guardar.
- "Only events" (solo los eventos) igual graba la partida entera, porque un fragmento empieza antes de su evento. Después de la partida copia los momentos marcados en un solo video, sin pérdida de calidad, y borra el video entero. Un fragmento puede empezar hasta un segundo antes. El video entero se queda cuando la partida no tiene eventos, cuando la guardas antes de que termine o cuando falla el corte. Un cambio posterior de `fight` no puede recuperar lo que se cortó.
- "Objectives" (objetivos) muestra solo los que destruiste o ayudaste a destruir, como los cuenta League, o todos los de ambos equipos. Cambia solo lo que muestra la página, también en partidas anteriores. "Only events" siempre conserva todos los objetivos en el video, así que puedes mostrarlos más tarde.

Todo lo demás está en `config.json`, que se crea en el primer inicio. Agrega solo lo que quieras cambiar y luego inicia el grabador de nuevo. Todas las opciones y sus valores predeterminados están en [src/data/defaults.ts](src/data/defaults.ts). Ejemplo:

```json
{
  "obsPassword": "conserva el valor generado",
  "dataDir": "F:\\lol-recorder",
  "fight": { "beforeMs": 20000 }
}
```

Las marcas se calculan cada vez a partir de los eventos guardados, así que cambiar `fight` también cambia las partidas antiguas.

### Daño en las peleas

Las API locales no dicen quién hizo qué daño. La API web de Riot sí, pero solo con una clave tuya:

1. Inicia sesión en <https://developer.riotgames.com>. La clave de esa página deja de funcionar después de 24 horas. Registra el producto ahí para obtener una clave personal.
2. Agrégala a `config.json` como `"riotApiKey": "RGAPI-..."`. Una clave nueva vale desde la próxima partida, sin reiniciar.

Después de cada partida, el grabador le pide a Riot los datos de esa partida y los de las anteriores que todavía faltan. Envía solo la clave y el ID de la partida. Cuando la clave deja de funcionar, la ventana avisa.

- Riot cuenta solo la pelea que llevó a una muerte. El daño entre dos jugadores que sobrevivieron no está incluido, y una pelea sin muertes no tiene daño.
- Cuando tú y un oponente mueren, las dos muertes tienen el daño entre ustedes. El total de la pelea lo cuenta una vez, con el mayor de los dos números.
- "Other" (otros) es el daño que Riot envía sin el nombre de una habilidad, por ejemplo de objetos.
- Riot no comparte todos los modos. ARAM: Caos es rechazado.
- Funciona para cuentas en servidores de América.

### Hechizos en las peleas

Ni League ni Riot dicen cuándo se usó una habilidad o un hechizo, así que hay dos fuentes:

- **Los tuyos** vienen del video. La página mira tus íconos de R, D y F una vez por segundo en cada pelea y encuentra el momento en que empieza un enfriamiento. La primera vez que abres una partida, esto tarda unos 40 segundos. Cada pelea se guarda en el navegador en cuanto se lee, así que no se lee de nuevo cuando llegan más datos de la partida o cuando cambias una opción.
- **Los de otros jugadores** vienen del daño. R, Ignición y Castigo aparecen junto a un campeón cuando hicieron daño en esa pelea. No se puede saber de Destello, Curación, Extenuación ni de una definitiva sin daño, así que la falta de una imagen no significa que no se usaron.

Una definitiva tuya con un enfriamiento menor a unos 25 segundos no aparece, porque campeones como Taliyah tienen bloqueos cortos que se ven igual. Las posiciones de los íconos son las de una imagen de 1920x1080 con el tamaño actual de la interfaz. Después de cambiar el tamaño de la interfaz en League, mide `strip` e `icons` en `web/casts.js` de nuevo.

### Grabación sin OBS (en prueba)

`"recorder": "own"` en `config.json` graba con el programa de `src/capture` en lugar de OBS. Es código fuente en C# que Windows PowerShell compila en memoria en cada inicio, así que no hay nada que instalar y Smart App Control no lo bloquea. Graba el interior de la ventana del juego con el cursor del mouse y el sonido del juego, en HEVC con calidad constante. `video.quality` (1 a 100) define la calidad, y el tamaño depende de la imagen: 50, el valor predeterminado, necesitó 1,6 GB para 30 minutos en una partida real, el 59% de lo que necesitó OBS. En ese caso, OBS no hace falta.

## Archivos

`dataDir` es `E:\lol-recorder` por defecto. Las grabaciones están en su carpeta `games` hasta que elijas otra en la configuración.

| Ruta | Contenido |
|---|---|
| `games/<hora de inicio>/video-1.mp4` | La grabación. Hay más partes si OBS se detuvo durante el juego o si te reconectaste. |
| `games/<hora de inicio>/game.json` | Eventos, puntajes y la relación entre el tiempo del juego y el del video |
| `matches/<ID de la partida>.json` | Resultado completo de cada partida con los diez jugadores, como lo envió el cliente de League |
| `timelines/<ID de la partida>.json` | Oro, CS y más de cada jugador en cada minuto, como lo envió el cliente de League |
| `damage/<ID de la partida>.json` | El daño detrás de cada asesinato, como lo envió la API web de Riot, unos 0,9 MB por partida |
| `profile.json` | Tu cuenta, rango, maestría y aspecto elegido, como los envió el cliente de League |
| `assets/` | Nombres e imágenes de campeones, objetos, hechizos y runas, nombres de las colas y las imágenes de tu perfil, del cliente de League |
| `app-window/` | Tamaño, posición, pestañas abiertas y caché de la ventana de la aplicación |
| `window/` | Lo mismo para la ventana de Edge |
| `log.txt` | Lo que hizo el grabador, y todos los problemas |

## Desarrollo

`npm test` ejecuta las pruebas y `npm run check` revisa los tipos. No hay paso de compilación. Electron es el único paquete que se usa en ejecución. Su versión está fija, porque Smart App Control evalúa de nuevo cada versión nueva. Ejecuta `src/window/main.ts`, y el grabador en sí sigue siendo un programa de Node. La lógica está en `src/calc` como funciones puras, y todo lo que toca el exterior está en `src/io`.

El README en inglés es la referencia. Un cambio en él también debe ir a `README.pt-BR.md` y `README.es.md`.

## Licencia

[MIT](LICENSE)

LoL recorder isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

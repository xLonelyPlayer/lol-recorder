# LoL recorder

<details>
<summary>Português (Brasil)</summary>

Grava todas as partidas de League of Legends neste PC e marca as suas lutas no vídeo. Sem Overwolf, sem anúncios. Nada sai do PC, a não ser que você adicione uma chave da API da Riot para ver o dano nas lutas.

O aplicativo está em inglês, por isso os nomes dos botões aparecem aqui em inglês. Os textos do jogo, como nomes de itens e runas, vêm no idioma do seu cliente.

- Inicia o OBS quando o cliente do League abre, grava cada partida do início ao fim e fecha o OBS depois que o cliente fecha.
- Marca seus abates, mortes e assistências, e os monstros épicos, torres e inibidores que você destruiu ou ajudou a destruir. Uma configuração mostra todos os objetivos, com os outros marcados como "not assisted" (sem participação).
- Mostra o dano por trás de cada abate, morte e assistência: quem feriu o jogador que morreu, com qual habilidade, e quanto dano esse jogador devolveu. Cada luta da lista começa com o dano que você causou e recebeu nela. A lista também diz quais lutas foram um contra um. Isso precisa de uma [chave da API da Riot](#dano-nas-lutas).
- Reproduz o evento em que você clica, de 15 segundos antes até 8 segundos depois. Quando outros eventos vêm logo em seguida, reproduz até o último. O horário ao lado de um grupo reproduz o grupo inteiro.
- Acompanha o vídeo: o evento em reprodução fica destacado na lista e na linha do tempo, e um cartão mostra o dano dele e os seus feitiços. Entre dois eventos, o cartão mostra o próximo. Clique nele para reproduzir esse evento.
- Move o vídeo 5 segundos com as setas para a esquerda e para a direita, e um quadro com `Ctrl` e uma seta.
- Mostra quais feitiços de invocador e ultimates você usou em cada luta, e reproduz o momento do uso quando você clica. Veja [Feitiços nas lutas](#feitiços-nas-lutas).
- Abre no seu perfil: elo, nível e maestria do cliente do League e, das suas partidas guardadas, os seus últimos 20 jogos e os campeões que você mais joga. Os números do cliente continuam ali quando ele fecha, com o horário em que foram lidos.
- Mostra a partida em andamento na aba "Live" (ao vivo): o relógio do jogo, o seu ouro e, para os dez jogadores, nível, KDA, CS, pontuação de sentinelas, feitiços de invocador e itens, com os abates, torres e monstros épicos de cada time. É o que o placar do jogo mostra, lido uma vez por segundo. A aba abre quando uma partida começa e fecha quando ela termina. O jogo conta o CS de 10 em 10 aqui. O ouro dos outros jogadores não é informado, então a página mostra o preço dos itens deles.
- Mostra o histórico de partidas e cada partida em uma aba, na barra de título da janela. As mesmas abas voltam abertas depois de reiniciar. Uma partida guarda o jogador que você escolheu e a posição do vídeo.
- Guarda o seu histórico de partidas: campeão, resultado, KDA, CS, duração e ouro total. Abra uma partida para ver os seus números, itens, ouro e CS a cada minuto, e as suas runas com o que cada uma fez. Os dez jogadores ficam abaixo, também com as runas deles, e a seleção de campeões com os banimentos e a ordem das escolhas. A ordem só existe se o gravador estava aberto durante a seleção. Deixe o mouse sobre um item, um feitiço de invocador ou uma runa para ler o que faz, como no jogo. Os textos são os da atualização atual, e um `?` fica no lugar de um número que só o jogo em execução conhece. Clique em um jogador para colocá-lo no cartão principal. "Show details" (mostrar detalhes) dá ao cartão gráficos grandes com escala e o texto de cada runa. "Switch to video" (mudar para o vídeo) coloca o vídeo no lugar dos números, com a linha do tempo abaixo dele, e "Switch to overview" (mudar para a visão geral) traz os números de volta. O cliente do League oferece só as 20 partidas mais recentes, então as mais antigas não estão disponíveis, mas todas as partidas desde o primeiro uso ficam guardadas. Os números e gráficos precisam do cliente aberto por cerca de dois minutos depois da partida. Se você o fechar antes, a lista diz "No gold data" (sem dados de ouro) até o cliente abrir de novo.
- Lista as partidas do período que você escolher, agrupadas por dia, semana ou mês, com as vitórias e derrotas de cada grupo.
- Mostra partidas, vídeos e marcas em <http://127.0.0.1:4747>.
- Guarda a partida inteira ou, se você escolher isso nas configurações, só os eventos em um vídeo curto. Ele ocupa cerca de um terço do espaço.
- Apaga os vídeos mais antigos acima de um máximo que você escolhe, 300 GB no início. As partidas que você guarda com o botão "Keep" nunca são apagadas.

O gravador lê as duas APIs locais que a Riot oferece, a API do jogo ao vivo e a API do cliente do League, e, com uma chave, também a API web da Riot. Ele nunca toca na memória do jogo e não mostra nada dentro do jogo.

## Instalação

Precisa de Windows e uma placa de vídeo NVIDIA.

### Versão pronta

Baixe o zip na [página de versões](https://github.com/xLonelyPlayer/lol-recorder/releases), extraia e inicie `LoL recorder.exe`. Node e OBS não são necessários, porque essa versão [grava sem o OBS](#gravação-sem-o-obs-em-teste). Coloque o League no modo sem bordas ou em janela, porque a tela cheia exclusiva resulta em uma imagem preta.

- O programa não é assinado, então o Windows pode avisar no primeiro início. "Mais informações" e depois "Executar assim mesmo" o inicia. O Smart App Control pode bloqueá-lo, e o Windows não permite liberar um único programa.
- As configurações e o histórico de partidas ficam em `%LOCALAPPDATA%\LoL recorder`, e as gravações novas vão para `LoL recorder` na sua pasta Vídeos.
- Para atualizar, clique em "Stop recorder" (parar o gravador), feche a janela, apague a pasta antiga do programa e extraia a nova.

### A partir do código

Precisa também de Node 24 ou mais novo.

1. Baixe `OBS-Studio-33.0.3-Windows-x64.zip` na [página de versões do OBS](https://github.com/obsproject/obs-studio/releases/tag/33.0.3) e extraia em `vendor/obs`, de modo que `vendor/obs/bin/64bit/obs64.exe` exista. Esse OBS é separado de qualquer outro OBS no PC. O gravador escreve as configurações dele antes de cada início.
2. Coloque o League no modo sem bordas ou em janela. A tela cheia exclusiva resulta em uma imagem preta.
3. Execute `npm install` nesta pasta. Isso baixa o Electron, o programa que mostra a janela, cerca de 370 MB no disco.
4. Adicione o aplicativo ao menu Iniciar:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\install-app.ps1
   ```

5. Se o Windows perguntar se o OBS pode aceitar conexões de redes, recuse. O OBS abre a porta de controle em todos os endereços de rede e não tem uma configuração para isso. O gravador acessa essa porta a partir deste PC sem nenhuma permissão.

## Uso

Abra "LoL recorder" no menu Iniciar ou, com a versão pronta, `LoL recorder.exe`. Isso inicia o gravador e abre a janela dele. Você pode fechar a janela: o gravador continua funcionando sem ela, e abrir o aplicativo de novo traz a janela de volta. "Stop recorder" (parar o gravador) na janela encerra o gravador e o OBS dele.

A janela é feita com o Electron. Ela mostra a página do gravador e nada mais. Se o Electron não estiver instalado ou não puder iniciar, o Microsoft Edge mostra a página em uma janela sem abas nem barra de endereço, e o log diz o motivo. O Edge guarda as próprias abas abertas e os próprios filtros.

Clique em uma partida para abri-la em uma aba. O botão do meio do mouse, ou `Ctrl` e um clique, abre a partida sem sair da lista. O botão do meio também fecha uma aba.

Com o código, `npm start` executa o gravador em um terminal, e `Ctrl+C` o encerra.

Para iniciar o gravador a cada entrada no Windows, sem janela:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\autostart.ps1
```

Os dois scripts desfazem o que fizeram com `-Remove`.

## Configurações

"Settings" (configurações) na janela muda a pasta das gravações, o armazenamento máximo, o que guardar de cada partida e quais objetivos aparecem. Tudo vale na hora, sem reiniciar:

- As partidas novas vão para a pasta nova. Os vídeos anteriores ficam onde estão, continuam na lista e contam para o máximo. Para levá-los junto, pare o gravador e mova as pastas deles para a nova.
- Os vídeos mais antigos são apagados depois de uma partida, nunca no momento em que você salva. Se um máximo menor custar vídeos, a janela diz quantos antes de salvar.
- "Only events" (só os eventos) ainda grava a partida inteira, porque um trecho começa antes do evento. Depois da partida, ele copia os momentos marcados para um só vídeo, sem perda de qualidade, e apaga o vídeo inteiro. Um trecho pode começar até um segundo antes. O vídeo inteiro fica quando a partida não tem eventos, quando você a guarda antes do fim ou quando o corte falha. Uma mudança posterior em `fight` não traz de volta o que foi cortado.
- "Objectives" (objetivos) mostra só os que você destruiu ou ajudou a destruir, como o League conta, ou todos os dos dois times. Isso muda só o que a página mostra, também nas partidas anteriores. "Only events" sempre guarda todos os objetivos no vídeo, então você ainda pode mostrá-los depois.

Todo o resto fica em `config.json`, que o primeiro início cria ao lado do código ou, com a versão pronta, em `%LOCALAPPDATA%\LoL recorder`. Adicione só o que você quer mudar e inicie o gravador de novo. Todas as configurações e os valores padrão estão em [src/data/defaults.ts](src/data/defaults.ts). Exemplo:

```json
{
  "obsPassword": "mantenha o valor gerado",
  "dataDir": "F:\\lol-recorder",
  "fight": { "beforeMs": 20000 }
}
```

As marcas são calculadas a partir dos eventos guardados a cada vez, então mudar `fight` também muda as partidas antigas.

### Dano nas lutas

As APIs locais não dizem quem causou qual dano. A API web da Riot diz, mas só com uma chave sua:

1. Entre em <https://developer.riotgames.com>. A chave dessa página para de funcionar depois de 24 horas. Registre o produto ali para obter uma chave pessoal.
2. Adicione a chave ao `config.json` como `"riotApiKey": "RGAPI-..."`. Uma chave nova vale a partir da próxima partida, sem reiniciar.

Depois de cada partida, o gravador pede à Riot os dados dela e os das anteriores que ainda faltam. Ele envia só a chave e o ID da partida. Quando a chave para de funcionar, a janela avisa.

- A Riot conta só a luta que levou a uma morte. O dano entre dois jogadores que sobreviveram não entra, e uma luta sem morte não tem dano.
- Quando você e um oponente morrem, as duas mortes têm o dano entre vocês. O total da luta conta esse dano uma vez, com o maior dos dois números.
- "Other" (outros) é o dano que a Riot envia sem o nome de uma habilidade, por exemplo de itens.
- A Riot não compartilha todos os modos. ARAM: Desordem é recusado.
- Funciona para contas em servidores das Américas.

### Feitiços nas lutas

Nem o League nem a Riot dizem quando uma habilidade ou um feitiço foi usado, então há duas fontes:

- **Os seus** vêm do vídeo. A página olha os ícones de R, D e F uma vez por segundo em cada luta e encontra o momento em que um tempo de recarga começa. Na primeira vez que você abre uma partida, isso leva cerca de 40 segundos. Cada luta fica guardada no navegador assim que é lida, então ela não é lida de novo quando chegam mais dados da partida ou quando você muda uma configuração.
- **Os dos outros jogadores** vêm do dano. R, Incendiar e Golpear ficam ao lado de um campeão quando causaram dano naquela luta. Não dá para saber de Flash, Curar, Exaustão e de uma ultimate sem dano, então a falta de uma imagem não significa que não foram usados.

Uma ultimate sua com tempo de recarga abaixo de cerca de 25 segundos não aparece, porque campeões como Taliyah têm bloqueios curtos com a mesma aparência. As posições dos ícones são as de uma imagem de 1920x1080 com o tamanho atual da interface. Depois de mudar o tamanho da interface no League, meça `strip` e `icons` em `web/casts.js` de novo.

### Gravação sem o OBS (em teste)

`"recorder": "own"` em `config.json` grava com o programa em `src/capture` em vez do OBS. É código-fonte em C# que o Windows PowerShell compila na memória a cada início, então não há nada para instalar e o Smart App Control não o bloqueia. Ele grava o interior da janela do jogo com o cursor do mouse e o som do jogo, em HEVC com qualidade constante. `video.quality` (1 a 100) define a qualidade, e o tamanho depende da imagem: 50, o padrão, precisou de 1,6 GB para 30 minutos em uma partida real, 59% do que o OBS precisou. Nesse caso, o OBS não é necessário. A versão pronta grava sempre assim, a não ser que `config.json` diga `"recorder": "obs"`.

## Arquivos

`dataDir` é `E:\lol-recorder` por padrão. As gravações ficam na pasta `games` dele até você escolher outra nas configurações. Com a versão pronta, `dataDir` é `%LOCALAPPDATA%\LoL recorder`, e as gravações ficam em `LoL recorder` na sua pasta Vídeos.

| Caminho | Conteúdo |
|---|---|
| `games/<horário de início>/video-1.mp4` | A gravação. Há mais partes se o OBS parou durante o jogo ou se você reconectou. |
| `games/<horário de início>/game.json` | Eventos, placares e a ligação entre o tempo do jogo e o do vídeo |
| `matches/<ID da partida>.json` | Resultado completo de cada partida com os dez jogadores, como o cliente do League enviou |
| `timelines/<ID da partida>.json` | Ouro, CS e mais de cada jogador a cada minuto, como o cliente do League enviou |
| `drafts/<ID da partida>.json` | Banimentos e escolhas da seleção de campeões, na ordem |
| `damage/<ID da partida>.json` | O dano por trás de cada abate, como a API web da Riot enviou, cerca de 0,9 MB por partida |
| `profile.json` | A sua conta, elo, maestria e skin escolhida, como o cliente do League enviou |
| `assets/` | Nomes e imagens de campeões, itens, feitiços e runas, nomes das filas e as imagens do seu perfil, do cliente do League |
| `app-window/` | Tamanho, posição, abas abertas e cache da janela do aplicativo |
| `window/` | O mesmo para a janela do Edge |
| `log.txt` | O que o gravador fez, e todos os problemas |
| `output.txt` | Só na versão pronta: por que o gravador não iniciou ou parou |

## Desenvolvimento

`npm test` executa os testes, e `npm run check` verifica os tipos. Não há etapa de build: `scripts\build-release.ps1` coloca o código ao lado de um Electron sem alterações e faz o zip da versão pronta. Uma tag como `v0.1.0`, igual à versão em `package.json`, faz o mesmo no GitHub e cria um rascunho da versão. O Electron é o único pacote usado em execução. A versão dele é fixa, porque o Smart App Control avalia cada versão nova outra vez. Ele executa `src/window/main.ts`, e o gravador em si continua sendo um programa Node. A lógica fica em `src/calc` como funções puras, e tudo o que toca o mundo externo fica em `src/io`.

O texto em inglês deste README é a referência. Uma mudança nele também precisa ir para os textos em português e em espanhol.

## Licença

[MIT](LICENSE)

LoL recorder isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

</details>

<details>
<summary>Español</summary>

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
- Muestra la partida en curso en la pestaña "Live" (en vivo): el reloj del juego, tu oro y, para los diez jugadores, nivel, KDA, CS, puntuación de centinelas, hechizos de invocador y objetos, con los asesinatos, torretas y monstruos épicos de cada equipo. Es lo que muestra el marcador del juego, leído una vez por segundo. La pestaña se abre cuando empieza una partida y se cierra cuando termina. El juego cuenta el CS de 10 en 10 aquí. El oro de los otros jugadores no se informa, así que la página muestra el precio de sus objetos.
- Muestra el historial de partidas y cada partida en una pestaña, en la barra de título de la ventana. Las mismas pestañas siguen abiertas después de reiniciar. Una partida conserva el jugador que elegiste y la posición de su video.
- Guarda tu historial de partidas: campeón, resultado, KDA, CS, duración y oro total. Abre una partida para ver tus números, objetos, oro y CS en cada minuto, y tus runas con lo que hizo cada una. Los diez jugadores están abajo, también con sus runas, y la selección de campeones con los bloqueos y el orden de las elecciones. El orden solo existe si el grabador estaba abierto durante la selección. Deja el mouse sobre un objeto, un hechizo de invocador o una runa para leer qué hace, como en el juego. Los textos son los de la versión actual, y un `?` ocupa el lugar de un número que solo conoce el juego en ejecución. Haz clic en un jugador para ponerlo en la tarjeta principal. "Show details" (mostrar detalles) le da a la tarjeta gráficos grandes con su escala y el texto de cada runa. "Switch to video" (cambiar al video) pone el video en el lugar de los números, con su línea de tiempo debajo, y "Switch to overview" (cambiar al resumen) trae los números de vuelta. El cliente de League ofrece solo las 20 partidas más recientes, así que las anteriores no están disponibles, pero todas las partidas desde el primer uso se conservan. Los números y gráficos necesitan el cliente abierto unos dos minutos después de una partida. Si lo cierras antes, la lista dice "No gold data" (sin datos de oro) hasta que el cliente se abra de nuevo.
- Lista las partidas del período que elijas, agrupadas por día, semana o mes, con las victorias y derrotas de cada grupo.
- Muestra partidas, videos y marcas en <http://127.0.0.1:4747>.
- Guarda la partida entera o, si lo eliges en la configuración, solo sus eventos en un video corto. Ese video ocupa cerca de un tercio del espacio.
- Borra los videos más antiguos por encima de un máximo que tú eliges, 300 GB al principio. Las partidas que guardas con el botón "Keep" nunca se borran.

El grabador lee las dos API locales que ofrece Riot, la API del juego en vivo y la API del cliente de League, y, con una clave, también la API web de Riot. Nunca toca la memoria del juego y no muestra nada dentro del juego.

## Instalación

Necesita Windows y una tarjeta gráfica NVIDIA.

### Versión lista

Descarga el zip de la [página de versiones](https://github.com/xLonelyPlayer/lol-recorder/releases), extráelo e inicia `LoL recorder.exe`. No hacen falta Node ni OBS, porque esta versión [graba sin OBS](#grabación-sin-obs-en-prueba). Pon League en modo sin bordes o en ventana, porque la pantalla completa exclusiva da una imagen negra.

- El programa no está firmado, así que Windows puede avisar en el primer inicio. "Más información" y luego "Ejecutar de todas formas" lo inicia. Smart App Control puede bloquearlo, y Windows no permite autorizar un solo programa.
- La configuración y el historial de partidas están en `%LOCALAPPDATA%\LoL recorder`, y las grabaciones nuevas van a `LoL recorder` en tu carpeta Videos.
- Para actualizar, haz clic en "Stop recorder" (detener el grabador), cierra la ventana, borra la carpeta anterior del programa y extrae la nueva.

### Desde el código

Necesita también Node 24 o más nuevo.

1. Descarga `OBS-Studio-33.0.3-Windows-x64.zip` de la [página de versiones de OBS](https://github.com/obsproject/obs-studio/releases/tag/33.0.3) y extráelo en `vendor/obs`, de modo que exista `vendor/obs/bin/64bit/obs64.exe`. Este OBS es independiente de cualquier otro OBS en la PC. El grabador escribe su configuración antes de cada inicio.
2. Pon League en modo sin bordes o en ventana. La pantalla completa exclusiva da una imagen negra.
3. Ejecuta `npm install` en esta carpeta. Esto descarga Electron, el programa que muestra la ventana, unos 370 MB en el disco.
4. Agrega la aplicación al menú Inicio:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\install-app.ps1
   ```

5. Si Windows pregunta si OBS puede aceptar conexiones de redes, recházalo. OBS abre su puerto de control en todas las direcciones de red y no tiene una opción para eso. El grabador llega a ese puerto desde esta PC sin ningún permiso.

## Uso

Abre "LoL recorder" desde el menú Inicio o, con la versión lista, `LoL recorder.exe`. Esto inicia el grabador y abre su ventana. Puedes cerrar la ventana: el grabador sigue funcionando sin ella, y abrir la aplicación otra vez trae la ventana de vuelta. "Stop recorder" (detener el grabador) en la ventana cierra el grabador y su OBS.

La ventana está hecha con Electron. Muestra la página del grabador y nada más. Si Electron no está instalado o no puede iniciar, Microsoft Edge muestra la página en una ventana sin pestañas ni barra de direcciones, y el registro dice por qué. Edge conserva sus propias pestañas abiertas y sus propios filtros.

Haz clic en una partida para abrirla en una pestaña. El botón central del mouse, o `Ctrl` y un clic, la abre sin salir de la lista. El botón central también cierra una pestaña.

Con el código, `npm start` ejecuta el grabador en una terminal, y `Ctrl+C` lo detiene.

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

Todo lo demás está en `config.json`, que se crea en el primer inicio junto al código o, con la versión lista, en `%LOCALAPPDATA%\LoL recorder`. Agrega solo lo que quieras cambiar y luego inicia el grabador de nuevo. Todas las opciones y sus valores predeterminados están en [src/data/defaults.ts](src/data/defaults.ts). Ejemplo:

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

`"recorder": "own"` en `config.json` graba con el programa de `src/capture` en lugar de OBS. Es código fuente en C# que Windows PowerShell compila en memoria en cada inicio, así que no hay nada que instalar y Smart App Control no lo bloquea. Graba el interior de la ventana del juego con el cursor del mouse y el sonido del juego, en HEVC con calidad constante. `video.quality` (1 a 100) define la calidad, y el tamaño depende de la imagen: 50, el valor predeterminado, necesitó 1,6 GB para 30 minutos en una partida real, el 59% de lo que necesitó OBS. En ese caso, OBS no hace falta. La versión lista siempre graba así, a menos que `config.json` diga `"recorder": "obs"`.

## Archivos

`dataDir` es `E:\lol-recorder` por defecto. Las grabaciones están en su carpeta `games` hasta que elijas otra en la configuración. Con la versión lista, `dataDir` es `%LOCALAPPDATA%\LoL recorder`, y las grabaciones están en `LoL recorder` en tu carpeta Videos.

| Ruta | Contenido |
|---|---|
| `games/<hora de inicio>/video-1.mp4` | La grabación. Hay más partes si OBS se detuvo durante el juego o si te reconectaste. |
| `games/<hora de inicio>/game.json` | Eventos, puntajes y la relación entre el tiempo del juego y el del video |
| `matches/<ID de la partida>.json` | Resultado completo de cada partida con los diez jugadores, como lo envió el cliente de League |
| `timelines/<ID de la partida>.json` | Oro, CS y más de cada jugador en cada minuto, como lo envió el cliente de League |
| `drafts/<ID de la partida>.json` | Bloqueos y elecciones de la selección de campeones, en orden |
| `damage/<ID de la partida>.json` | El daño detrás de cada asesinato, como lo envió la API web de Riot, unos 0,9 MB por partida |
| `profile.json` | Tu cuenta, rango, maestría y aspecto elegido, como los envió el cliente de League |
| `assets/` | Nombres e imágenes de campeones, objetos, hechizos y runas, nombres de las colas y las imágenes de tu perfil, del cliente de League |
| `app-window/` | Tamaño, posición, pestañas abiertas y caché de la ventana de la aplicación |
| `window/` | Lo mismo para la ventana de Edge |
| `log.txt` | Lo que hizo el grabador, y todos los problemas |
| `output.txt` | Solo en la versión lista: por qué el grabador no inició o se detuvo |

## Desarrollo

`npm test` ejecuta las pruebas y `npm run check` revisa los tipos. No hay paso de compilación: `scripts\build-release.ps1` pone el código junto a un Electron sin cambios y crea el zip de la versión lista. Una etiqueta como `v0.1.0`, igual a la versión en `package.json`, hace lo mismo en GitHub y crea un borrador de la versión. Electron es el único paquete que se usa en ejecución. Su versión está fija, porque Smart App Control evalúa de nuevo cada versión nueva. Ejecuta `src/window/main.ts`, y el grabador en sí sigue siendo un programa de Node. La lógica está en `src/calc` como funciones puras, y todo lo que toca el exterior está en `src/io`.

El texto en inglés de este README es la referencia. Un cambio en él también debe ir a los textos en portugués y en español.

## Licencia

[MIT](LICENSE)

LoL recorder isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

</details>

Records every League of Legends game on this PC and marks your fights in the video. No Overwolf, no ads. Nothing leaves the PC, unless you add a Riot API key to see the damage in fights.

- Starts OBS when the League client opens, records each game from start to end, and closes OBS after the client closes.
- Marks your kills, deaths and assists, and the epic monsters, turrets and inhibitors that you destroyed or assisted on. A setting shows all objectives, with the others marked as not assisted.
- Shows the damage behind each kill, death and assist: who hurt the player that died, with which spell, and what that player dealt back. Each fight in the list starts with the damage you dealt and took in it. It says which fights were one against one. This needs a [Riot API key](#damage-in-fights).
- Plays the event that you click, from 15 seconds before it to 8 seconds after it. When other events follow closely, it plays until the last one. The time beside a group plays the whole group.
- Follows the video: the event that plays is highlighted in the list and on the timeline, and a card shows its damage and your spells. Between two events the card shows the next one. Click it to play that event.
- Moves the video 5 seconds with the left and right arrow keys, and one frame with `Ctrl` and an arrow key.
- Shows which summoner spells and ultimates you used in each fight, and plays the cast when you click it. See [Spells in fights](#spells-in-fights).
- Opens on your profile: rank, level and mastery from the League client, and from your stored matches your last 20 games and the champions that you play most. The numbers from the client stay when it closes, with the time they are from.
- Shows the running game in a "Live" tab: the game clock, your gold, and for all ten players level, KDA, CS, ward score, summoner spells and items, with the kills, turrets and epic monsters of each team. It is what the scoreboard of the game shows, read once a second. The tab opens when a game starts and closes when it ends. The game counts CS in steps of 10 here. It does not tell the gold of other players, so the page shows the price of their items.
- Shows the match history and each match in a tab, in the title bar of the window. The same tabs are open after a restart. A match keeps the player that you chose and the position of its video.
- Keeps your match history: champion, result, KDA, CS, duration and total gold. Open a game to see your numbers, items, and gold and CS at each minute, and your runes with what each one did. All ten players are below, also with their runes, and champion select with its bans and the order of the picks. The order is there only if the recorder was open during champion select. Rest the mouse on an item, a summoner spell or a rune to read what it does, as in the game. The texts are those of the current patch, and a `?` stands for a number that only the running game knows. Click a player to put that player in the main card. "Show details" gives the card large graphs with their scale, and the text of each rune. "Switch to video" puts the video in the place of the numbers, with its timeline below it, and "Switch to overview" brings the numbers back. The League client offers only the 20 newest matches, so older ones are not available, but every match since the first start stays. Numbers and graphs need the open client for about two minutes after a game. If you close it sooner, the list says "No gold data" until the client opens again.
- Lists the games of a period that you choose, grouped by day, week or month, each with its wins and losses.
- Shows matches, videos and marks at <http://127.0.0.1:4747>.
- Keeps the whole match or, if you choose so in the settings, only its events in one short video. That needs about a third of the space.
- Deletes the oldest videos above a maximum that you choose, 300 GB at first. Games that you keep with the button are never deleted.

It reads the two local APIs that Riot provides, the live game API and the League client API, and with a key also Riot's web API. It never touches the game's memory and shows nothing in the game.

## Setup

Needs Windows and an NVIDIA graphics card.

### Release

Download the zip from the [releases](https://github.com/xLonelyPlayer/lol-recorder/releases), extract it and start `LoL recorder.exe`. Node and OBS are not needed, because a release [records without OBS](#recording-without-obs-being-tested). Set League to borderless or windowed mode, because exclusive fullscreen gives a black picture.

- The program is not signed, so Windows may warn at the first start. "More info" and then "Run anyway" starts it. Smart App Control may block it, and Windows has no way to allow a single program.
- Settings and match history are in `%LOCALAPPDATA%\LoL recorder`, and new recordings go to `LoL recorder` in your Videos folder.
- To update, click "Stop recorder", close the window, delete the old program folder and extract the new one.

### From the source

Also needs Node 24 or newer.

1. Download `OBS-Studio-33.0.3-Windows-x64.zip` from the [OBS releases](https://github.com/obsproject/obs-studio/releases/tag/33.0.3) and extract it to `vendor/obs`, so that `vendor/obs/bin/64bit/obs64.exe` exists. This OBS is separate from any other OBS on the PC. The recorder writes its settings before each start.
2. Set League to borderless or windowed mode. Exclusive fullscreen gives a black picture.
3. Run `npm install` in this folder. It downloads Electron, the program that shows the window, about 370 MB on the disk.
4. Add the app to the Start menu:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\install-app.ps1
   ```

5. If Windows asks whether OBS may accept connections from networks, refuse. OBS opens its control port on every network address and has no setting for that. The recorder reaches it from this PC without any permission.

## Use

Open "LoL recorder" from the Start menu or, with a release, `LoL recorder.exe`. It starts the recorder and opens its window. You can close the window: the recorder keeps running without one, and opening the app again brings the window back. "Stop recorder" in the window ends the recorder and its OBS.

The window is Electron. It shows the page of the recorder and nothing else. If it is not installed or cannot start, Microsoft Edge shows the page in a window without tabs and address bar, and the log says why. Edge keeps its own open tabs and filters.

Click a game to open it in a tab. The middle mouse button, or `Ctrl` and a click, opens it without leaving the list. The middle mouse button also closes a tab.

With the source, `npm start` runs the recorder in a terminal instead, and `Ctrl+C` stops it.

To start the recorder at each sign-in, without a window:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\autostart.ps1
```

Both scripts undo their work with `-Remove`.

## Settings

"Settings" in the window changes the folder for recordings, the maximum storage, what to keep from each match and which objectives show. All count at once, without a restart:

- New games go to the new folder. Earlier videos stay where they are, still show in the list, and count towards the maximum. To bring them along, stop the recorder and move their folders into the new one.
- The oldest videos are deleted after a game, never at the moment you save. If a lower maximum costs videos, the window says how many before it saves.
- "Only events" still records the whole match, because a clip starts before its event. After the match it copies the marked moments into one video, without a loss of quality, and deletes the whole one. A clip can start up to a second early. The whole video stays when the match has no events, when you keep it before it ends, or when cutting fails. A later change of `fight` cannot bring back what was cut away.
- "Objectives" shows only those that you destroyed or assisted on, as League counts it, or all of both teams. It changes only what the page shows, also for earlier games. "Only events" always keeps all objectives in the video, so you can still show them later.

Everything else is in `config.json`, which the first start creates beside the code or, with a release, in `%LOCALAPPDATA%\LoL recorder`. Add only what you want to change, then start the recorder again. All settings and their defaults are in [src/data/defaults.ts](src/data/defaults.ts). Example:

```json
{
  "obsPassword": "keep the generated value",
  "dataDir": "F:\\lol-recorder",
  "fight": { "beforeMs": 20000 }
}
```

Marks are calculated from the stored events each time, so changing `fight` also changes old games.

### Damage in fights

The local APIs do not say who did which damage. Riot's web API does, but only with a key of your own:

1. Sign in at <https://developer.riotgames.com>. The key on that page stops after 24 hours. Register the product there for a personal key.
2. Add it to `config.json` as `"riotApiKey": "RGAPI-..."`. A new key counts from the next match on, without a restart.

After each match the recorder asks Riot for that match, and for earlier ones that are still missing. It sends only the key and the match ID. When the key stops working, the window says so.

- Riot counts only the fight that led to a death. Damage between two players who lived is not in it, and a fight without a death has none.
- When you and an opponent both die, both deaths have the damage between you. The total of a fight counts it once, with the larger of the two numbers.
- "Other" is damage that Riot sends without the name of a spell, for example from items.
- Riot does not share every mode. ARAM: Mayhem is refused.
- Works for accounts on servers in the Americas.

### Spells in fights

Neither League nor Riot says when a spell was cast, so there are two sources:

- **Your own spells** come from the video. The page looks at your R, D and F icons once per second in each fight and finds the moment a cooldown starts. The first time you open a game this takes about 40 seconds. Each fight is kept in the browser as soon as it is read, so it is not read again when more data about the game arrives or when you change a setting.
- **Spells of other players** come from the damage. R, Ignite and Smite stand beside a champion when they did damage in that fight. Flash, Heal, Exhaust and an ultimate without damage cannot be known, so a missing picture does not mean that the spell was not used.

An own ultimate with a cooldown below about 25 seconds is missing, because champions such as Taliyah have short lockouts that look the same. The places of the icons are those of a picture of 1920x1080 with the current HUD size. After a change of the HUD size in League, measure `strip` and `icons` in `web/casts.js` again.

### Recording without OBS (being tested)

`"recorder": "own"` in `config.json` records with the program in `src/capture` instead of OBS. It is C# source that Windows PowerShell compiles in memory at each start, so there is nothing to install and Smart App Control does not block it. It records the inside of the game window with the mouse cursor and the sound of the game, as HEVC with constant quality. `video.quality` (1 to 100) sets the quality, and the size follows from the picture: 50, the default, needed 1.6 GB for 30 minutes in a real match, 59% of what OBS needed. OBS is not needed then. A release always records this way, unless `config.json` says `"recorder": "obs"`.

## Files

`dataDir` is `E:\lol-recorder` by default. Recordings are in its folder `games` until you choose another one in the settings. With a release, `dataDir` is `%LOCALAPPDATA%\LoL recorder`, and recordings are in `LoL recorder` in your Videos folder.

| Path | Content |
|---|---|
| `games/<start time>/video-1.mp4` | The recording. More parts exist if OBS stopped during the game or you reconnected. |
| `games/<start time>/game.json` | Events, scores and the link between game time and video time |
| `matches/<game ID>.json` | Full result of each match with all ten players, as the League client sent it |
| `timelines/<game ID>.json` | Gold, CS and more of each player at every minute, as the League client sent it |
| `drafts/<game ID>.json` | Bans and picks of champion select, in their order |
| `damage/<game ID>.json` | The damage behind each kill, as Riot's web API sent it, about 0.9 MB for each match |
| `profile.json` | Your account, rank, mastery and chosen skin, as the League client sent them |
| `assets/` | Names and pictures of champions, items, spells and runes, queue names, and the pictures of your profile, from the League client |
| `app-window/` | Size, position, open tabs and cache of the app window |
| `window/` | The same for the window of Edge |
| `log.txt` | What the recorder did, and every problem |
| `output.txt` | Release only: why the recorder did not start or stopped |

## Development

`npm test` runs the tests, `npm run check` checks the types. There is no build step: `scripts\build-release.ps1` puts the code beside an unchanged Electron and makes the zip of a release. A tag such as `v0.1.0`, equal to the version in `package.json`, does the same on GitHub and creates a draft of the release. Electron is the only runtime package. Its version is fixed, because Smart App Control judges each new version again. It runs `src/window/main.ts`, and the recorder itself stays a Node program. Logic is in `src/calc` as pure functions, everything that touches the outside is in `src/io`.

The English text of this README is the reference. A change in it also has to go into the Portuguese and the Spanish text above it.

## License

[MIT](LICENSE)

LoL recorder isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

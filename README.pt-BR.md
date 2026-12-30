# LoL recorder

[English](README.md) | Português (Brasil) | [Español](README.es.md)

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
- Mostra o histórico de partidas e cada partida em uma aba, na barra de título da janela. As mesmas abas voltam abertas depois de reiniciar. Uma partida guarda o jogador que você escolheu e a posição do vídeo.
- Guarda o seu histórico de partidas: campeão, resultado, KDA, CS, duração e ouro total. Abra uma partida para ver os seus números, itens, ouro e CS a cada minuto, e as suas runas com o que cada uma fez. Os dez jogadores ficam abaixo, também com as runas deles. Deixe o mouse sobre um item, um feitiço de invocador ou uma runa para ler o que faz, como no jogo. Os textos são os da atualização atual, e um `?` fica no lugar de um número que só o jogo em execução conhece. Clique em um jogador para colocá-lo no cartão principal. "Show details" (mostrar detalhes) dá ao cartão gráficos grandes com escala e o texto de cada runa. "Switch to video" (mudar para o vídeo) coloca o vídeo no lugar dos números, com a linha do tempo abaixo dele, e "Switch to overview" (mudar para a visão geral) traz os números de volta. O cliente do League oferece só as 20 partidas mais recentes, então as mais antigas não estão disponíveis, mas todas as partidas desde o primeiro uso ficam guardadas. Os números e gráficos precisam do cliente aberto por cerca de dois minutos depois da partida. Se você o fechar antes, a lista diz "No gold data" (sem dados de ouro) até o cliente abrir de novo.
- Lista as partidas do período que você escolher, agrupadas por dia, semana ou mês, com as vitórias e derrotas de cada grupo.
- Mostra partidas, vídeos e marcas em <http://127.0.0.1:4747>.
- Guarda a partida inteira ou, se você escolher isso nas configurações, só os eventos em um vídeo curto. Ele ocupa cerca de um terço do espaço.
- Apaga os vídeos mais antigos acima de um máximo que você escolhe, 300 GB no início. As partidas que você guarda com o botão "Keep" nunca são apagadas.

O gravador lê as duas APIs locais que a Riot oferece, a API do jogo ao vivo e a API do cliente do League, e, com uma chave, também a API web da Riot. Ele nunca toca na memória do jogo e não mostra nada dentro do jogo.

## Instalação

Precisa de Windows, Node 24 ou mais novo e uma placa de vídeo NVIDIA.

1. Baixe `OBS-Studio-33.0.3-Windows-x64.zip` na [página de versões do OBS](https://github.com/obsproject/obs-studio/releases/tag/33.0.3) e extraia em `vendor/obs`, de modo que `vendor/obs/bin/64bit/obs64.exe` exista. Esse OBS é separado de qualquer outro OBS no PC. O gravador escreve as configurações dele antes de cada início.
2. Coloque o League no modo sem bordas ou em janela. A tela cheia exclusiva resulta em uma imagem preta.
3. Execute `npm install` nesta pasta. Isso baixa o Electron, o programa que mostra a janela, cerca de 370 MB no disco.
4. Adicione o aplicativo ao menu Iniciar:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\install-app.ps1
   ```

5. Se o Windows perguntar se o OBS pode aceitar conexões de redes, recuse. O OBS abre a porta de controle em todos os endereços de rede e não tem uma configuração para isso. O gravador acessa essa porta a partir deste PC sem nenhuma permissão.

## Uso

Abra "LoL recorder" no menu Iniciar. Isso inicia o gravador e abre a janela dele. Você pode fechar a janela: o gravador continua funcionando sem ela, e abrir o aplicativo de novo traz a janela de volta. "Stop recorder" (parar o gravador) na janela encerra o gravador e o OBS dele.

A janela é feita com o Electron. Ela mostra a página do gravador e nada mais. Se o Electron não estiver instalado ou não puder iniciar, o Microsoft Edge mostra a página em uma janela sem abas nem barra de endereço, e o log diz o motivo. O Edge guarda as próprias abas abertas e os próprios filtros.

Clique em uma partida para abri-la em uma aba. O botão do meio do mouse, ou `Ctrl` e um clique, abre a partida sem sair da lista. O botão do meio também fecha uma aba.

`npm start` executa o gravador em um terminal, e `Ctrl+C` o encerra.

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

Todo o resto fica em `config.json`, que o primeiro início cria. Adicione só o que você quer mudar e inicie o gravador de novo. Todas as configurações e os valores padrão estão em [src/data/defaults.ts](src/data/defaults.ts). Exemplo:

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

`"recorder": "own"` em `config.json` grava com o programa em `src/capture` em vez do OBS. É código-fonte em C# que o Windows PowerShell compila na memória a cada início, então não há nada para instalar e o Smart App Control não o bloqueia. Ele grava o interior da janela do jogo com o cursor do mouse e o som do jogo, em HEVC com qualidade constante. `video.quality` (1 a 100) define a qualidade, e o tamanho depende da imagem: 50, o padrão, precisou de 1,6 GB para 30 minutos em uma partida real, 59% do que o OBS precisou. Nesse caso, o OBS não é necessário.

## Arquivos

`dataDir` é `E:\lol-recorder` por padrão. As gravações ficam na pasta `games` dele até você escolher outra nas configurações.

| Caminho | Conteúdo |
|---|---|
| `games/<horário de início>/video-1.mp4` | A gravação. Há mais partes se o OBS parou durante o jogo ou se você reconectou. |
| `games/<horário de início>/game.json` | Eventos, placares e a ligação entre o tempo do jogo e o do vídeo |
| `matches/<ID da partida>.json` | Resultado completo de cada partida com os dez jogadores, como o cliente do League enviou |
| `timelines/<ID da partida>.json` | Ouro, CS e mais de cada jogador a cada minuto, como o cliente do League enviou |
| `damage/<ID da partida>.json` | O dano por trás de cada abate, como a API web da Riot enviou, cerca de 0,9 MB por partida |
| `profile.json` | A sua conta, elo, maestria e skin escolhida, como o cliente do League enviou |
| `assets/` | Nomes e imagens de campeões, itens, feitiços e runas, nomes das filas e as imagens do seu perfil, do cliente do League |
| `app-window/` | Tamanho, posição, abas abertas e cache da janela do aplicativo |
| `window/` | O mesmo para a janela do Edge |
| `log.txt` | O que o gravador fez, e todos os problemas |

## Desenvolvimento

`npm test` executa os testes, e `npm run check` verifica os tipos. Não há etapa de build. O Electron é o único pacote usado em execução. A versão dele é fixa, porque o Smart App Control avalia cada versão nova outra vez. Ele executa `src/window/main.ts`, e o gravador em si continua sendo um programa Node. A lógica fica em `src/calc` como funções puras, e tudo o que toca o mundo externo fica em `src/io`.

O README em inglês é a referência. Uma mudança nele também precisa ir para `README.pt-BR.md` e `README.es.md`.

## Licença

[MIT](LICENSE)

LoL recorder isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

# Divina Comédia
### O nome que voltou

![Peregrino diante da cidade de Dite](assets/capa.webp)

Você acorda perdido numa selva. Na margem do Aqueronte, o barqueiro escuta duas pessoas responderem pelo seu nome. A outra voz vem aprendendo a lutar como você.

Jogo curto de fantasia em primeira pessoa para teclado e mouse. A travessia condensa o poema de Dante Alighieri em oito capítulos. O [estudo literário e roteiro](docs/campanha.md) indica os cantos que inspiraram cada região e as liberdades da adaptação.

## A campanha na versão 1.19

Escolha um único dom ao iniciar uma campanha. Brasa ataca de longe, Geada congela o grupo e Laço traz um inimigo para o alcance da espada. Os dois outros chegam no Aqueronte e no Vendaval, na ordem Brasa, Geada e Laço, pulando a sua escolha. Cócito concede Alento, as Sete Marcas concedem Raio, o Éden concede Véu, as Esferas concedem Vendaval e o Empíreo concede Eclipse.

Cada primeira prova de capítulo e estrela resgatada rende uma memória. Abra o **Livro dos dons** com **U** para consultar a prática e os três níveis de cada dom. A evolução acontece automaticamente após usos com efeito confirmado (limiares provisórios por nível: 8 e 24); tentativas vazias e alvos múltiplos não aceleram artificialmente o progresso. As memórias antigas continuam no perfil, sem compra obrigatória. Use Geada seguida de Brasa para provocar uma ruptura ou ataque com a espada nos dois segundos após o Laço. No modo livre você começa com todos os dons e dezesseis memórias preservadas. Campanhas antigas mantêm o progresso, recebem Brasa como origem e recuperam as memórias dos marcos já atingidos.

Os oito mapas seguem o mesmo contrato de missão em [missao.js](src/missao.js). Cada marco, decisão ou chefe obrigatório vale uma etapa. O indicador mostra o objetivo atual e a próxima onda. Conclua as etapas para liberar a saída. Na campanha original, todas as sete passagens entre regiões abrem portões físicos após as missões: atravesse o arco a pé, vença as duas sombras de cada ponte e chegue à região seguinte sem trocar de protagonista ou câmera. Na despedida de Virgílio, assista à cena antes de atravessar. No Aqueronte, desembarque antes de seguir. O modo livre e o atlas continuam disponíveis. O desfecho do Empíreo permanece a cena original. Cada mapa termina com um chefe. Os inimigos comuns continuam opcionais.

Os reforços só aparecem durante o jogo ativo, com a primeira onda prevista para três segundos após a abertura. Conforme as etapas avançam, o intervalo cai de 12 para 4 segundos e as ondas crescem de um para até três inimigos. Avançar antecipa a próxima onda. O limite simultâneo cresce de dois até o máximo de sete. Os inimigos comuns voltam mesmo se você limpar a área.

Em Cócito, quebre três correntes e derrote o Carcereiro. Nas Esferas, sintonize quatro esferas e derrote o Eco. Os reforços continuam nas três fases de cada combate. Quando a missão termina, as sombras restantes e seus ataques desaparecem. Retomar o capítulo preserva as etapas completas. O modo livre mantém os encontros fixos e o atlas desbloqueado.

## Duelos

O modo livre permite treinar os encontros pelo atlas (**M**). Na campanha, complete os objetivos e as conversas para chamar o guardião. O jogo salva a vitória ao fim do duelo. Se cair antes disso, o combate recomeça na primeira fase.

| Capítulo | Guardião | Estratégia |
| --- | --- | --- |
| Selva Escura | Fome da Loba | Saia da trilha quando a fera se abaixar. Um bote perdido abre a guarda. Qualquer dom inicial funciona. |
| Aqueronte | Remo de Caronte | Erga a espada contra a corrente. Um aparo perfeito devolve a salva à barca. |
| Vendaval | Minos | As voltas da cauda marcam sentenças sucessivas. Use Laço e acerte a espada em até dois segundos. |
| Sete marcas | Peso da Soberba | Salte quando a laje cair ou interrompa os impactos com Laço e Raio. |
| Éden | Dragão do Lete | Saia do rastro. Use Alento durante a inspiração para anular o dreno, mesmo com vida cheia. |
| Empíreo | Véu do Indizível | Durante a preparação, mantenha Z e a mira no centro da rosa por 0,74 s para desfazer a salva. |

### Carcereiro e Eco

A barra tem três segmentos. A cada virada, o chefe cancela os ataques anteriores e muda de estratégia. O dano excedente de um golpe não atravessa a divisão. A barra dourada marca uma abertura de 45% de dano extra. Em Cócito e nas Esferas, os objetos de ouro aparecem na segunda e na terceira fase, com um uso por objeto em cada fase. Aproxime-se e pressione **E**.

| Fase | Carcereiro do gelo · Cócito | Eco · Esferas |
| --- | --- | --- |
| I | Saia das fissuras azuis antes que o gelo quebre. Use Geada (3) perto dele e acerte Brasa (2) antes do degelo. | O Eco resiste à sua preferência entre espada e magia e aprende com seus golpes. Alterne os ataques. O nome do dom copiado aparece na preparação. |
| II | A couraça absorve 52% do dano. Feche um grilhão para dissipar as ondas e congelar o chefe por 3,5 s. Aproveite para acertar Brasa. | Inverta um espelho para cancelar a cópia e ferir o Eco. Nas próximas salvas ele dispara contra o chefe se houver linha de visão. |
| III | Duas ondas partem do mesmo ponto. Pule com Espaço e esquive com C. O grilhão ou a ruptura também interrompem as ondas. | Saia da marca violeta, evite o leque e use Laço (4) seguido de Raio (7) para romper a defesa. Outra opção é devolver o projétil com um aparo perfeito de espada ou Véu carregado. |

O Eco guarda o último dom lançado com sucesso quando começa a preparar o ataque. Trocar de slot durante a preparação não altera essa salva. Brasa abre um leque, Geada desacelera, Laço atrai, Vendaval empurra, Raio drena energia e Alento cura o Eco dentro da fase atual. As cópias de Véu ou Eclipse consomem mana. No modo livre, escolha Cócito ou Esferas no atlas para treinar sem cumprir as etapas da campanha.

## Jogar no Windows

1. Abra a [lista de builds](https://github.com/pytsx/divina-comedia/actions/workflows/jogo.yml) e escolha uma execução verde da branch main. Baixe o artefato **Divina-Comedia** com uma conta do GitHub.
2. Extraia o ZIP e abra **index.html** no Chrome ou Edge com WebGL 2 e aceleração gráfica ativos. Tudo roda localmente a partir desse arquivo. O computador pode ficar sem internet.
3. Escolha **Campanha** para seguir a narrativa ou **Modo livre** para escolher qualquer região. Informe um nome e uma das três dificuldades.

Mova o mouse para olhar em todas as direções, sem pressionar botões. Se o navegador não capturar o cursor, use as setas para continuar girando ao chegar à borda da janela. Parar o cursor interrompe o giro. No menu de opções, o perfil Leve reduz a resolução interna, Equilibrado é o padrão e Alto habilita sombras dinâmicas. Há opções de sensibilidade, campo de visão, movimento da câmera, som e dicas.

O pós-processamento HDR fica ligado por padrão na Divina Comédia em dispositivos compatíveis. Use **B** durante a partida ou a opção **Pós-processamento HDR** para desligar ou religar. A escolha fica salva entre sessões. Configurações antigas não guardavam esta escolha, por isso herdam o novo padrão; preferências explícitas não são sobrescritas. Se o dispositivo não oferecer o recurso WebGL necessário, o motor usa a apresentação direta automaticamente, sem alterar sua preferência.

## Câmera e horizonte

Use **V** durante a partida para alternar entre primeira e terceira pessoa. A preferência fica salva nas opções. A câmera externa acompanha o ombro direito, se aproxima ao encontrar obstáculos e pode voltar temporariamente à visão do jogador em espaços apertados. As cenas da campanha continuam com câmera dirigida.

O peregrino usa a mesma base humana, gravidade, colisões, animações e ajuste dos pés ao relevo dos NPCs. Em primeira pessoa, a câmera exibe os braços e o equipamento empunhado com os mesmos movimentos da terceira pessoa.

As ilustrações panorâmicas ficam no atlas. No mundo, uma atmosfera procedural cobre todas as direções e também aparece nos reflexos do rio. A seed define a distribuição das nuvens e o relevo de duas cadeias de montanhas distantes, fora da área jogável.

## Terrenos e rios

Cada uma das oito regiões tem **112 × 112 metros** de espaço explorável. Há 86 metros em linha reta entre a entrada e a passagem. A primeira visita sorteia uma seed por região e a salva no perfil. Ao retornar, a paisagem e a distribuição dos objetos são as mesmas. Perfis antigos recebem as seeds à medida que visitam as regiões.

- Pressione **Tab** para consultar sua posição, a altitude, as curvas de nível, os aliados e a ponte. A carta mostra o objetivo da campanha e deixa as estrelas escondidas para você descobrir.
- Use a ponte para manter a velocidade ou atravesse o rio raso a pé. Em Cócito a água está congelada. No Purgatório, o caminho sobe até a passagem.
- No **modo livre**, abra a carta e selecione **Gerar outro terreno**. Deixe em branco para sortear ou digite um inteiro entre 0 e 4294967295 para reproduzir a paisagem da mesma região nesta versão. Você volta à entrada e conserva itens, vitórias e estrelas. Para restaurar os confrontos, use **Repovoar** no atlas.

A geração combina ruído em várias escalas, cristas, encostas, margens e perfis por capítulo. A malha, as colisões verticais, o apoio dos pés e a carta usam a mesma grade de elevação. A água da Travessia combina reflexos de objetos e céu, profundidade, ondas e espuma. A corrente desloca quem atravessa o rio. A intensidade varia com a imersão. Passos e saltos deixam ondulações, a barca do Aqueronte acompanha as ondas e o gelo de Cócito fica imóvel. O jogo reserva espaço para a ponte, a trilha principal e os pontos da história.

## Vegetação e desempenho

A Selva Escura e o Éden usam árvores com tronco e galhos em 3D e grupos de folhas texturizados. Capim e arbustos também aparecem no Purgatório. As rochas e os seixos acompanham as encostas e margens. Os [modelos da Poly Haven](docs/licencas/PolyHaven.txt) foram adaptados para o jogo e ficam no arquivo offline.

A câmera seleciona três níveis de detalhe das árvores e arbustos e dois para rochas. O desenho em instâncias agrupa cópias do mesmo modelo. As rajadas percorrem a vegetação em ondas calculadas na GPU, com movimento reduzido junto à raiz. O perfil Alto amplia a distância da grama e das malhas detalhadas.

## Controles

| Tecla | Ação |
| --- | --- |
| W A S D · mouse ou setas | Andar e olhar |
| Shift · Espaço | Correr e pular |
| Roda ou 1–9 | Equipar um item. A roda pula os bloqueados |
| Clique esquerdo | Usar o item equipado. Com a espada, segure para encadear cortes |
| Botão direito | Com a espada, bloqueie e congele. Com magia, carregue por 0,85 s até disparar |
| U | Consultar o progresso natural dos dons |
| Z | Mirar e contemplar os círculos |
| T | Andar devagar para conduzir a lembrança |
| W,W · A,A · S,S · D,D | Esquivar na direção do duplo toque (solte entre as pressões, até 250 ms) |
| E | Falar, recolher objetos, usar fontes e atravessar passagens |
| V | Alternar primeira e terceira pessoa |
| Tab | Abrir a carta da região e consultar a seed |
| M | Consultar o atlas e as pistas. No modo livre, viajar ou repovoar a região |
| Esc ou P | Pausar |
| Espaço ou Enter durante a cena | Pular a cena |

## Arsenal

A carga exige 60% a mais de mana (arredondada para cima) e tempo de recarga. Soltar cedo ou trocar de slot cancela sem custo. A mira continua livre durante a carga. No controle, use o direcional horizontal, RT e LB.

| Slot | Esquerdo | Direito |
| --- | --- | --- |
| 1 · Espada | Corte | Guarda glacial frontal. Aparar no instante do golpe também devolve projéteis |
| 2 · Brasa | Disparo | Meteoro com explosão no alvo |
| 3 · Geada | Nova de gelo | Nevasca com mais 4 m de raio |
| 4 · Laço | Puxar alvo | Vórtice em grupo |
| 5 · Alento | Cura | Cura ampliada com dano ao redor |
| 6 · Véu | Barreira | Espelho que repele e devolve disparos |
| 7 · Raio | Descarga | Tempestade encadeada |
| 8 · Vendaval | Empurrão frontal | Tufão radial |
| 9 · Eclipse | Drenar vida | Colheita em grupo |

Experimente Laço e Raio para conduzir a descarga, Geada e Vendaval para estilhaçar ou guarda glacial e Brasa para contra-atacar. Guardas do Purgatório usam uma barreira que cede à espada ou ao Laço. No Éden, interrompa as sombras antes que curem outras criaturas.

## O que permanece na jornada

- A campanha tem cenas em tempo real, conversas, aliados que lutam e curam, vento, gelo, a subida com as sete marcas, o Carcereiro e o Eco. O Eco aprende sua preferência entre lâmina e magia. Alterne as duas para superar a resistência.
- Há uma estrela escondida em cada região. Cada uma acrescenta quatro pontos à vida máxima. Pergunte aos guias onde procurá-las.
- O modo livre abre o atlas inteiro. A viagem entre regiões é feita pelo atlas ou pela passagem no fim da área. É possível renovar os confrontos sem perder estrelas.
- O nome separa os perfis no armazenamento local do navegador. Campanha e modo livre têm históricos independentes. O jogo salva capítulos, decisões, estrelas, objetos, chefes vencidos e estatísticas. Ao voltar, você reaparece na entrada da região. A posição exata e a vida de um inimigo ferido não são salvas.
- Para preservar o histórico, use o mesmo perfil do navegador e mantenha o HTML no mesmo caminho. Limpar os dados locais, trocar de navegador, mover o arquivo ou usar navegação privada pode tornar o progresso indisponível.

## Voz, arte e execução

Virgílio e Beatriz têm falas pré-gravadas em português brasileiro. Nos diálogos personalizados, regras locais selecionam as frases a partir do nome, vitórias individuais e dos guias, mortes, estilo de combate, estrelas e decisões. Um Web Worker sintetiza as falas com Piper Faber em português brasileiro, ONNX Runtime e WebAssembly. Os personagens compartilham um modelo com variações de velocidade e altura. A primeira fala pode demorar alguns segundos. O timbre sintético difere da dublagem. As conversas têm opções escritas. Não há chat aberto, reconhecimento de voz nem envio do nome para serviços externos.

O jogo usa Three.js e WebGL 2. A simulação dá passos fixos de 1/60 s, com gravidade, inércia, colisões por volumes circulares, deslizamento e projéteis. Os personagens humanos usam dois corpos da coleção Universal Base Characters e dez animações da Universal Animation Library, de Quaternius (CC0). O sistema combina as poses por estado, ajusta o ritmo dos passos à distância e aplica cinemática inversa nas pernas em terreno inclinado. Capas, vestes, armas e acessórios são adaptações do jogo. As feras mantêm animações procedurais. Veja [fontes e conversão](../../engine/licenses/Quaternius.txt). Os modelos são estilizados. Os cinco rostos usam malhas anatômicas com 468 vértices, pálpebras móveis e mandíbula animada pela intensidade da voz. Geometrias repetidas são desenhadas em instâncias. As três trilhas instrumentais variam conforme a região e o combate. Os efeitos, a dublagem, os retratos, parte dos materiais e os panoramas foram produzidos para este projeto com ferramentas de IA. O solo e as rochas usam também [texturas CC0 da Poly Haven](docs/licencas/PolyHaven.txt). Não há serviços remotos em tempo de jogo.

## Compilar e testar

Use Node.js 24 e npm na raiz do repositório. A instalação inicial de dependências e o primeiro build requerem rede. O build usa curl para obter o modelo Faber, valida seu SHA-256 e reutiliza .cache/faber.onnx. A distribuição guarda pesos em blocos de 8 bits, expandidos para float32 no worker.

```sh
npm ci
npm test
npm run build -- divina-comedia
```

O build cria **dist/index.html**, com JavaScript, CSS, áudios, imagens, fontes e sintetizador integrados. Não é necessário um servidor. A rotina de teste do navegador usa uma variante instrumentada separada em **dist/test.html**. Para executá-la em PowerShell com Chrome instalado no caminho padrão, use

```powershell
$env:CHROME_BIN = Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe'
npm run e2e -- divina-comedia
```

A suíte de lógica percorre os oito capítulos a pé, simula combates, testa os dois modos e verifica a persistência das decisões. O teste Playwright abre o HTML por arquivo local, desliga a rede do navegador, confere a dublagem, a síntese, o diálogo, a retomada e a viagem livre. A [automação no Windows](.github/workflows/jogo.yml) publica o HTML de produção depois da validação.

| Módulo | Responsabilidade |
| --- | --- |
| src/mundo.js · src/memoria.js | Cenários, escolhas, perfis e falas variáveis |
| src/jogo.js | Simulação, combate, navegação e objetivos |
| src/corpo.js · ../../engine/tools/atores.mjs | Esqueletos, figurinos, animações, ajuste dos pés e conversão das malhas |
| src/arte.js · src/cenarios.js · src/personagens.js · src/render.js | Modelos, materiais, instâncias, animações e câmera |
| src/magia.js · src/luminares.js · src/ourivesaria.js | Feitiços e impactos, braseiros e cidadela, espada e braçadeiras |
| src/audio.js · src/falas.js · src/voz.worker.js | Trilha, efeitos, falas e síntese offline |
| src/main.js · src/index.html · src/game.css | Interface, entradas e cenas |
| build.mjs · ../../tools/build.mjs | Empacotamento do HTML autônomo |

Os avisos de terceiros estão em [docs/licencas](docs/licencas), nas [licenças do motor](../../engine/licenses) e no menu Créditos. Three.js é distribuído sob MIT. As fontes Cinzel e Inter usam a SIL Open Font License. A malha base do MediaPipe usa Apache 2.0. O worker integra Piper WASM, eSpeak NG (GPL v3 ou posterior) e ONNX Runtime. Veja as [fontes e atribuições](docs/licencas/Componentes.txt). A licença do meSpeak se aplica à versão 1.0.


## Medir o custo da simulação

Para estressar a renderização do combate, execute `npm run stress:magia` na raiz do repositório. Use `CHROME_BIN` para selecionar o Chrome quando necessário. O teste abre uma campanha offline em 1280 × 720, fixa a semente 234890 e a escala de renderização, e desenha 0, 12, 48, 128, 512 e novamente 0 projéteis. A cada etapa descarta 30 quadros de aquecimento e mede 90 intervalos. As trajetórias são sintéticas, sem o custo de IA e colisões. Nas rajadas mais densas, o jogo reduz o brilho e omite as espirais secundárias.

As capturas e o relatório ficam em `output/magia/`. O relatório mostra FPS, intervalos de quadro, quadros acima de 50 ms, tempo de CPU de desenho, chamadas, triângulos, heap JS, programas e uso do lote. O teste falha se houver erros de página ou WebGL, transformações inválidas no jogador, descarte por falta de capacidade ou crescimento na contagem final de geometrias.

Execute `node tools/desempenho.mjs . 2` e repita substituindo o ponto pelo caminho de uma cópia da versão anterior. O segundo argumento seleciona o mapa de 0 a 7. O teste usa o modo livre para comparar os mesmos encontros, semente 234890 e sete medições após aquecimento. Mostra a mediana do tempo de CPU por operação em microssegundos. O reinício usa o mapa já carregado. As medições excluem renderização, áudio e interface e não representam o FPS do jogo.

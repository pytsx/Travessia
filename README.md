# Travessia

Motor 3D para navegador e três aplicações independentes. O motor fornece corpos, rostos, movimentos, céu, cascos e água. Cada HTML incorpora a base que utiliza e os recursos próprios do jogo. Depois do build, abra o arquivo no Chrome ou Edge com WebGL 2, inclusive offline.

| Jogo | Proposta | Arquivo |
| --- | --- | --- |
| [Divina Comédia](games/divina-comedia/) | Oito capítulos de fantasia, exploração, combate e vozes locais | `dist/index.html` |
| [Titanic](games/titanic/) | Navegação e resgate em primeira ou terceira pessoa | `dist/titanic.html` |
| [Aurora](games/aurora/) | Cidade de 1 km², entregas, perseguições, resgates e teste de carga | `dist/aurora.html` |

Em **Aurora**, entre no carro laranja com **E** e siga o ponto amarelo. **1, 2 e 3** alternam entre 20, 100 e 500 pedestres. Consulte os [controles e o ensaio de desempenho](games/aurora/README.md). O [piloto Recast/Detour](engine/NAVIGATION.md) orienta até seis pedestres centrais sem substituir suas colisões Rapier.

Em **Divina Comédia**, escolha um dom para começar. Use **U** para conferir as habilidades disponíveis e gastar memórias. O [roteiro](games/divina-comedia/docs/campanha.md) descreve as oito provas.

## Controle do jogador

Use o mouse ou as setas para olhar. **V** troca a perspectiva e conserva o rumo. A borda da janela não comanda o giro. Na Divina Comédia, **W** segue a direção horizontal do jogador. No Titanic, **A** e **D** controlam o leme enquanto o mouse olha ao redor. **C** volta a olhar para a proa.

O [mapa de jogabilidade](engine/controle-do-jogador.md) detalha o contrato do motor, os testes de giros, colisões e retomada e as próximas prioridades.

### Travessia Studio

O build completo inclui o [Travessia Studio](studio/README.md) em `dist/studio.html`. O laboratório 3D começa em um plano vazio. Use o mod menu para inserir e transformar assets, testar colisões e projéteis ou gerar terreno por semente. Use **Jogar no mundo** para controlar o jogador no laboratório. Em **Cenas dos jogos**, abra o jogo ao lado do inspetor, edite qualquer capítulo da Divina Comédia e exporte a campanha completa. O editor também abre e exporta cenas do Titanic e de Aurora.

### Novos comandos da Travessia 1.7

Na Divina Comédia, segure **L** para olhar ao redor sem mudar o rumo. Solte para voltar. Segure **T** para andar devagar ou **Shift** para correr. **Z** aproxima a mira e reduz a velocidade para deslocamentos laterais. **X** troca o ombro na terceira pessoa. A barca de Caronte fica no segundo mapa, a oeste da ponte. Use **E** ao lado do casco, **W/S** para seguir o trecho do rio e **E** para descer na água ao lado da barca.

**F2** abre os ajustes do controle na Divina Comédia e no Titanic. Pressione um botão para o navegador reconhecer um controle com mapeamento padrão. A vibração depende do dispositivo e do navegador. No menu, use o direcional vertical e A para escolher botões. Os campos de texto e ajustes usam teclado ou mouse.

| Controle padrão | Divina Comédia | Titanic |
| --- | --- | --- |
| Analógicos esquerdo e direito | Mover e olhar | Pilotar e olhar |
| A / B | Pular ou pular cena / esquivar | Confirmar menu / frear |
| X / Y | Interagir / lançar fogo | Segurar para resgatar / mudar alvo |
| LT / RT | Mirar / atacar | — |
| LB / RB | Defender / trocar ombro | — |
| L3 / R3 | Segurar para correr / olhar livre | R3 centraliza a vista |
| Direcional vertical | Curar / gelo | — |
| View / Menu | Trocar câmera / pausar | Trocar câmera / pausar |

## Imagem durante a partida

Divina Comédia e Titanic iniciam com renderização direta. Pressione **B** para ativar o pós-processamento durante a partida. Pressione **B** novamente para voltar ao modo direto e liberar os buffers extras. Recarregar a página restaura o padrão.

O tratamento opcional requer WebGL 2 e `EXT_color_buffer_float`. Quando ativado, processa luz em HDR, aplica antialiasing temporal e ajusta a exposição. A interface e as legendas ficam fora do tratamento.

## Clima durante a partida

O céu muda aos poucos. A chuva precede a tempestade e a neblina dá lugar ao tempo aberto. As rajadas inclinam a chuva, agitam a vegetação e ampliam as ondas. Os clarões respeitam a preferência do sistema por movimento reduzido. O áudio de chuva e trovões é gerado localmente.

- **G** alterna entre chuva, tempestade, neblina, céu limpo e o retorno ao modo automático.
- **H** avança o céu em seis horas ao longo de três segundos. O cronômetro da missão segue no ritmo normal.
- **P** pausa a simulação e o clima.

Na Divina Comédia, cada entrada em uma região começa no horário definido para a cena. Um dia dura seis minutos de jogo. No Titanic, o resgate começa à 1h e amanhece por volta de 100 segundos de simulação. O ciclo de oito minutos pode ser acompanhado por inteiro no treino. Os ajustes manuais valem para a região ou viagem atual.

## Como funciona

A [API do motor](engine/README.md) define o ciclo de vida, a física e a apresentação. Cada jogo depende de `@travessia/engine` por meio de npm workspaces. O motor desconhece os jogos. [As regras de importação](tools/boundaries.mjs) impedem que o código empacotado leia arquivos de outra aplicação ou importe internals do motor por caminho relativo.

| Responsabilidade | Motor | Aplicação |
| --- | --- | --- |
| Tempo e entrada | Passo fixo, limite de tempo acumulado, captura do mouse | Comandos, menus, pausa e objetivos |
| Mundo | Grade de colisões, movimento, gravidade e ruído | Formas, limites, inércia, velocidade e consequências de um impacto |
| Água | Ondas, flutuação, arrasto da corrente, reflexos, esteira, espuma e gelo | Geometria do leito, profundidade, paleta, corrente e luzes |
| Clima | Relógio solar, frentes, chuva, vento, neblina, clarões e trovões | Horário de entrada, duração do ciclo, paleta e controles |
| Imagem | Renderizador, câmeras de projeção, céu, sombras dinâmicas, luz volumétrica, instâncias e setores | Direção de arte, modelos, posicionamento da câmera e interface |
| Pessoas | Corpos e animações de Quaternius, esqueletos, cinco rostos e expressão facial | Nomes, figurinos, comportamento, equipamentos, missões e falas |
| Embarcações | Geometria de casco, contato com corpos e resposta às ondas | Navios, carga, resgates e pilotagem |
| Conteúdo | [Biblioteca comum](engine/assets/) e [licenças](engine/licenses/) | História, áudio, salvamento e condições de vitória |

Divina Comédia, Titanic e Aurora usam o [contrato de jogo v1](engine/README.md#contrato-de-jogo). O pacote [humans](engine/src/humans.js) fornece o mesmo esqueleto para um peregrino armado e uma pessoa nadando de colete. Os jogos continuam independentes.

Uma mudança no shader de [água](engine/src/water.js) chega aos dois jogos ao recompilá-los. O rio recebe uma malha curva com profundidade variável. O oceano recebe uma malha plana e quatro componentes de onda. As águas congeladas mantêm a superfície imóvel. Os HTMLs distribuídos anteriormente permanecem independentes e precisam ser substituídos para receber atualizações.

## Compilar e testar

Na raiz do repositório, use Node.js 24 e npm. O primeiro build da Divina Comédia baixa e valida o modelo de voz. O Titanic pode ser compilado sozinho sem esse modelo.

```sh
npm ci
npm test
npm run build
npm run e2e
```

Para rodar o teste offline local, defina `CHROME_BIN` com o caminho de um executável do Chrome ou Chromium. Para selecionar um único jogo, use `npm run build -- titanic` ou `npm run e2e -- divina-comedia`. Os testes de navegador usam arquivos próprios com instrumentação em `dist/test-*.html`.

### CI diário com foco na Divina Comédia

Push em `main` e pull requests executam os testes compartilhados do motor
(incluindo contratos do Studio), os testes específicos da Divina Comédia,
o build offline do jogo e os testes Chrome da Divina e das provas comuns
(post, iluminação, GI e acústica). O artefato `Divina-Comedia` continua
sendo publicado quando tudo passar. O nome histórico do check foi preservado.

No computador, os mesmos comandos focados são:

```powershell
npm ci
npm run test:divina
npm run build:divina
$env:CHROME_BIN = Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe'
npm run e2e:divina
```

Aurora, Titanic e Studio **continuam no repositório, sem mudança de código**.
Para validar tudo no GitHub, abra **Actions → Travessia → Run workflow**
e marque `full_suite`. Essa opção executa os mesmos `npm test`,
`npm run build` e `npm run e2e` anteriores, incluindo os testes de navegador
dos três jogos e Studio, e mantém os artefatos Divina-Comedia e Titanic.
Sem a opção, o disparo manual usa a suíte focada. Os comandos completos
acima continuam disponíveis localmente. Nenhuma asserção foi relaxada.

## Adicionar uma aplicação

1. Crie `games/<id>/package.json` com nome único, módulos ES e dependência de `@travessia/engine` compatível com a versão pública. Atualize o lockfile com npm.
2. Exporte `gameSpec` de `games/<id>/game.js` com `defineGame` e consuma o contrato no runtime. Mantenha os recursos exclusivos em sua pasta e importe os recursos compartilhados pelos pontos públicos da API. Implemente `src/main.js`, `src/game.css` e `src/index.html` seguindo os marcadores do [HTML do Titanic](games/titanic/src/index.html).
3. Exporte `output` com um nome de HTML exclusivo e `configure({root,bundle})` em `build.mjs`. O retorno aceita `head`, `notes` e opções do esbuild. Dependências de empacotamento específicas ficam nesse módulo.
4. Adicione testes de simulação em `tests/*.test.mjs` e a verificação offline em `tests/browser.mjs`. Os comandos gerais descobrem as aplicações por pasta. Cadastre o artefato de distribuição no fluxo do GitHub.
5. Ao precisar de uma capacidade nova, isole os parâmetros que variam entre jogos, escreva um teste do contrato e verifique a compatibilidade das aplicações existentes.

## Cena comum de referência

Com `CHROME_BIN` configurado, use `npm run reference` para executar a cena em cada contrato de jogo, ou `npm run reference -- --strict` para falhar quando o orçamento for excedido. O relatório local fica em `dist/reference.json`. A cena usa um terreno com seed fixa, dois humanos, uma esfera dinâmica, postes instanciados, uma cápsula Rapier e as duas perspectivas. O teste usa as dimensões da cápsula e a resposta de câmera de cada contrato, com o mesmo figurino e a mesma iluminação para comparar os resultados.

A amostra tem 90 intervalos de animação em 640 × 360 depois de oito quadros de aquecimento. Os limites iniciais são 30 FPS, p95 de 33,53 ms (inclui 0,2 ms de tolerância), heap JavaScript de 192 MiB e 8 s até o primeiro desenho. O tempo inclui a injeção do pacote no Chromium. O heap não mede a memória da GPU. Esses limites se aplicam à cena comum. Use os ensaios de cada jogo para avaliar o custo das campanhas, das ondas e da população completa.

O teste compara as médias RGB de 32 × 18 blocos por câmera com `tests/reference-images.json`. Erro médio acima de 3 por canal falha mesmo fora do modo estrito. Após revisar uma mudança visual intencional, `npm run reference -- --update` grava uma nova referência a partir do primeiro contrato em ordem alfabética e exige compatibilidade dos demais.

## Verificar o piso de 30 FPS

Abra o jogo com `?fps=1` e entre na partida. O painel usa o relógio de animação do navegador e conta cada intervalo acima de 1000/30 ms, sem limitar picos ao passo de física. A média e o pior intervalo incluem a partida inteira desde a última vez que você apertou F8. Menus, pausas e abas ocultas interrompem a série. A resolução indicada é a interna atual. O painel roda localmente, sem consultas à GPU. A cadência do navegador não mede a latência física da tela.

Para uma comparação reproduzível no Windows, use o PowerShell com o Chrome instalado. O teste abre uma janela de 1920 × 1080 e informa a GPU e a resolução interna efetiva do perfil médio. A leitura síncrona de um pixel por quadro inclui a conclusão do trabalho gráfico e adiciona custo. Use também o painel na partida para avaliar combate, resgates e streaming.

```powershell
npm ci
node tools/build.mjs --test
$env:CHROME_BIN = Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe'
$env:HARDWARE = '1'
$env:WEATHER = 'storm'
$env:REACTIVE = '1'
$env:REQUIRE_30 = '1'
node tools/benchmark-world.mjs ../tempestade
```

Com `REQUIRE_30=1`, qualquer estouro no candidato retorna código de saída 1 após medir os dois jogos. Com `HARDWARE=1`, o teste recusa renderização por software conhecida e GPU sem identificação. Sem essas opções, o teste continua disponível em SwiftShader para comparar revisões.

## Medir o custo de renderização

Para comparar o padrão anterior com o modo direto, gere os HTMLs de teste do commit `77c74cd` em `../base57` e os atuais em `dist`. Use `WEATHER=storm CHECK_POST=1 PAIR=../base57 node tools/benchmark-world.mjs ../comparacao` com `CHROME_BIN` definido. A verificação exige pós ativo na referência, modo direto na versão atual e 480 × 270 em ambos. O FPS de renderização equivale ao total de quadros dividido pela soma dos tempos de desenho em segundos, incluindo a leitura sincronizada de um pixel.

Compile a revisão de referência e a atual com `node tools/build.mjs --test`, em cópias separadas do projeto. Com `CHROME_BIN` definido, execute `node tools/benchmark-water.mjs ../referencia/dist dist` na revisão atual. Para medir só um jogo, acrescente `eden` ou `titanic`. A comparação da água refletiva usa como referência o commit `40a7622`. Para medir a nova iluminação use `8d7b0aa`, com os reflexos já otimizados.

A medição abre os dois HTMLs no mesmo Chromium offline com SwiftShader, em 720 × 405 e qualidade média. O Éden usa a seed 234890 e câmera em terceira pessoa dentro do rio. O Titanic usa a lancha em primeira pessoa. Após quatro quadros de aquecimento em cada arquivo, o teste alterna a ordem das versões em pares e mede 24 quadros por versão e jogo. A leitura de um pixel força a conclusão do desenho e faz parte do tempo. Os resultados em milissegundos não representam o FPS de uma placa de vídeo dedicada.

`medianMs` e `meanMs` resumem todos os quadros. `mirrorMs` é a mediana dos quadros completos com captura, incluindo a imagem principal. `mirrors` conta capturas, `triangles` mede a mediana de triângulos enviados e `change` indica a variação percentual da mediana de tempo. Um valor negativo indica economia. Ao final, o teste muda o ângulo da câmera e compara três pares de imagens sem compressão com perdas. `different` conta pixels diferentes e `mae` é a diferença absoluta média por canal RGB na escala de 0 a 255.

Acrescente `--move` depois de `both`, `eden` ou `titanic` para repetir a medição em movimento. O ensaio desloca o peregrino ao longo do rio ou avança a lancha no mar, girando a câmera nas duas versões pelo mesmo trajeto. É uma medição de desenho com poses controladas. A simulação de uma missão completa é exercitada separadamente nos testes de navegador.

### Diagnóstico por partida

Nos três jogos, pressione F9 durante a partida ou use **Exportar diagnóstico** na pausa ou na tela de resultado. O JSON é gerado localmente. Uma partida nova inicia uma coleta independente. Com `?fps=1`, F8 zera a coleta e o painel exibe a maior parcela medida no pior intervalo. Exporte antes de reiniciar ou fechar a aba.

- `totalsMs` acumula os tempos por sistema durante o jogo ativo. `stalls` contém os últimos 8.192 intervalos acima de 1000/30 ms, em ordem cronológica. `dropped` conta registros substituídos. O pior intervalo permanece em `worst`.
- `systemsMs` distribui o tempo do callback entre as etapas instrumentadas. Os passos de simulação repetidos no mesmo quadro são somados. `events` registra contexto como chuva, população, reflexo, sombras, carga de desenho e mudança de escala. `unfinished` indica um callback sem intervalo seguinte na hora da exportação.
- `gpuMs` usa o temporizador assíncrono WebGL com `?fps=1` ou `?profile=1`, quando suportado. Mede o conjunto de passes gráficos e pode ser nulo. Não some CPU e GPU. A maior parcela é uma pista. `unattributedMs` é o saldo do intervalo entre animações após descontar o callback. O navegador não revela a causa exata de toda espera.
- Para comparar a compactação extra das plantas na câmera do reflexo, use `?fps=1&mirrorCull=1` no Éden. A opção experimental ficou desligada por padrão após aumento do tempo de quadro no teste por software.

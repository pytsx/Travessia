# Construir e publicar uma campanha curta no Studio

Abra **História** ou pressione **G** para seguir os acontecimentos no mapa. **Painéis** mostra a hierarquia e o inspetor usados nos roteiros abaixo. Consulte também [Direção no mundo](DIRECAO.md).

**O caminho de volta** usa um projeto comum do Studio, oito cenas editáveis e sete passagens. A primeira cena parte do plano vazio. As demais usam ambientes que viram objetos, elementos de arquitetura e perfis de clima no mesmo histórico. Os nomes de lugares e personagens pertencem ao roteiro de demonstração. Os motores e os jogos existentes permanecem independentes.

## Duas margens em um vale

Em **Entre duas margens**, duas cenas ocupam o mesmo terreno. É possível refazer o percurso com um projeto vazio.

1. Clique em **Criar terreno**, **Rio e ponte**, escolha o raio e a quantidade de plantas e clique em **Distribuir**. A ponte acompanha o leito gerado. Para mudar as margens da missão depois de ligá-las, use **Campanha → Ponte** e marque os pontos no mapa.
2. No catálogo, insira o **Guia** perto da entrada, dê um nome e uma fala e aplique. Posicione o inimigo na cabeceira, defina vida e ataque e escolha **Patrulhar e perseguir**. Ajuste os pontos pelo atalho **Patrulha**. Sem objeto selecionado, use **Feitiço** para configurar dano, mana, recarga e alcance. Os documentos de gesto e efeito continuam disponíveis na árvore.
3. Inicie uma **Campanha** com a cena atual. Em **Missão**, selecione **Aceitar um diálogo**, o guia e **Vencer** com o nome do adversário. O encontro começa com o aceite. Defina uma recompensa e aplique. Os botões numerados do inspetor levam ao controle que edita cada etapa.
4. Em **Conexão**, dê nome ao destino e escolha **Outra margem · ponte contínua**. Escolha o sentido e use os dois botões **Marcar** sobre o mapa. A partida e a chegada devem ficar em margens opostas, além dos 8 m de cada metade do tabuleiro. A chegada também define a saída da primeira missão. Escolha o alcance de preparação, retenção e a decoração compartilhada. Clique em **Ligar pela ponte**. Defina o objetivo e a recompensa da segunda margem. No exemplo, Caronte aguarda o jogador junto à chegada. Selecione o segundo capítulo, insira outro guia e ligue a conversa pela missão desse capítulo.
5. Em **Publicação**, aplique o menu e verifique a campanha. Na árvore, selecione o primeiro capítulo e use **Jogar**. A tecla **1** aceita o pedido, **2** adia. Para mirar sem prender o cursor, arraste com o botão esquerdo enquanto segura **Shift**. O clique simples continua a capturar o mouse. Mire na sentinela, segure **Q**, solte e repita após a recarga. Acompanhe a mana. Cruze a ponte com **W** e retorne com **S**. Aceite o pedido de Caronte com **1** e siga até a clareira. Se voltar pela ponte antes de concluir a missão, a margem física muda sem repetir o prêmio. **Esc** volta à seleção do Studio.
6. Salve e reabra o projeto pelo menu **Projeto**. **Exportar** baixa o HTML. Abra o arquivo em uma janela normal. **Salvar partida** ou **Ctrl+S** grava o estado no armazenamento local daquele navegador. Volte pelo mesmo arquivo e clique em **Jogar**. Mover ou renomear o HTML, mudar de navegador ou bloquear o armazenamento local pode impedir a retomada. O editor não lê nem grava essa partida.

### O que permanece na partida

O envelope da engine usa a identidade do projeto, a revisão canônica da coleção e os modelos vinculados. Ele valida identificadores, guarda a versão do formato, recusa sobrescrita concorrente e mantém separados os documentos autorais. Uma versão antiga com progresso por capítulo ainda pode servir de ponto de entrada.

A gravação reúne o objetivo atual, inventário, margem, passagem pelo tabuleiro, tempo, posição e orientação do jogador, atributos e efeitos, recargas, memória, poses de patrulha, operações, interruptores e estados dos corpos móveis. O jogo aguarda apoio no solo e o término de ações em trânsito para a gravação automática na outra margem. Se for uma gravação manual, a mensagem avisa quando tentar novamente. A conclusão libera a vaga para outra partida.

## Percurso de autoria

1. Em **Projeto**, escolha **Novo mundo**. Sem objeto selecionado, o inspetor oferece a paisagem. Defina bioma e relevo, crie o terreno e use **Rio e ponte** para criar o vale e o tabuleiro. A entrada padrão fica no acesso à ponte. **Entrada** e **Jogador** abrem os controles do protagonista. O item Jogador do catálogo reposiciona o protagonista único.
2. Use **Trilha livre** com dois pontos antes de distribuir a vegetação. Escolha espécie, raio e quantidade. **Pincel local** usa um clique no terreno e **Distribuir** usa a região central. A quantidade é um limite. Margens, trilhas, entrada e espaçamento reduzem as posições disponíveis. Clique numa árvore para mudar espécie e raio de colisão do tronco. Zero deixa o tronco sem colisão.
3. Solte **Guia**, **Aliado** ou **Inimigo** no terreno ou clique no catálogo e depois no mapa. Para repetir a Selva, use Virgílio em X 2 m e Z 5 m, com fala, reação Falar e visão de 10 m. Aplique o comportamento. O botão Patrulha abre os pontos e a velocidade nas cenas compatíveis. Para editar uma receita própria, abra o documento do comportamento.
4. Limpe a seleção e abra **Feitiço**. Confira custo, dano, alcance e recarga. A criação usa o compositor de ações, mãos e VFX. Em **Animação**, selecione o tipo da faixa e edite início, duração e intensidade. Clique na faixa para alterar ou excluir. Faixas de receita requerem um vínculo compatível. Para música ou voz, selecione um arquivo local autorizado.
5. Abra **Campanha**, nomeie o projeto e o primeiro capítulo e use **Iniciar com esta cena**. Escolha uma condição, marque a saída, configure raio e recompensa e aplique a missão. Para diálogo, selecione um ator com fala. Para vitória, use um inimigo com colisão e crie um feitiço. Para interações, configure primeiro os objetivos das operações.
6. No último capítulo, escolha o ambiente e **Criar e ligar ao final**. O mapa mostra os pontos de entrada e saída enquanto a campanha está aberta. A hierarquia procura nomes, objetivos, personagens e recompensas. A busca de propriedades leva ao controle original. Use **Voltar à cena** para editar objetos.
7. Em **Arte da campanha**, aplique acabamentos aos espaços sem material e acrescente luzes nas saídas, se desejar. As luzes são criadas na posição atual da missão e ficam editáveis em Mundo. Configure texto do menu, HUD e redução de movimento. **Verificar publicação** testa documentos, referências, requisitos de missão e apoio das entradas e saídas. Esse ensaio local não prova que todo trajeto é navegável.
8. **Jogar** testa o capítulo aberto. **Esc** volta à edição. Desfaça ou refaça, salve o JSON e reabra em **Projeto**. **Exportar** prepara a campanha a partir do primeiro capítulo. O HTML tem seu próprio runtime, controle de partida e menu. O perfil de publicação limpo preserva os indicadores do jogo.

## Jogar a demonstração

Abra o HTML em um navegador com WebGL 2. Clique em **Jogar**, use **1** para aceitar a conversa ou **2** para adiar. Segure **Q** para lançar Brasa na Selva. Atravesse a ponte com **W**, use **Shift** para correr e siga o indicador até a saída. **V** muda a câmera. As recompensas entram no inventário ao completar cada missão. Após passar pelo Aqueronte, recarregar o HTML e iniciar a partida deve levar a O vendaval com dois objetos.

A partida guarda a sequência de capítulos concluídos localmente por projeto e revisão. A disponibilidade do armazenamento de um arquivo local depende do navegador. Concluir a campanha limpa o checkpoint. O documento autoral não recebe dano, gastos ou progresso. O histórico de edição fica na sessão de autoria. O JSON guarda a revisão corrente, inclusive o capítulo aberto.

## Reproduzir

Use Node 24, o Chromium do lock do Playwright e o build de produção. O roteiro usa entradas de navegador, seleção de arquivo e downloads. A instrumentação lê elementos visíveis, indicadores nativos e quadros do compositor. O jogo exportado recebe apenas dados do projeto e o runtime de distribuição.

```sh
npm ci
npm run build
export CHROME_BIN="$(node -p "require('playwright-core').chromium.executablePath()")"
node --import ./tools/test-physics.mjs --test tests/studio*.test.mjs studio/workspace/model.test.mjs
node studio/workspace/return-browser.mjs
node studio/workspace/encounter-browser.mjs
BRIDGE_RECORD=1 node studio/workspace/crossing-browser.mjs
node studio/workspace/campaign-video.mjs dist/Margens.mp4 dist/bridge-proof
BRIDGE_EXTEND=1 BRIDGE_DOCUMENT=dist/bridge-proof/Margens.json BRIDGE_DIR=dist/eight-margens node studio/workspace/crossing-browser.mjs
CAMPAIGN_RECORD=1 node studio/workspace/campaign-browser.mjs
node studio/workspace/campaign-video.mjs dist/autoria.mp4 dist/campaign-proof
node studio/workspace/usability-browser.mjs /caminho/para/build-anterior.html
```

O teste de retorno confere seleção, bytes, referências e desfazer/refazer depois de mudar de mundo e sair. O teste da ponte usa somente controles visíveis para editar e jogar. Ele consulta a telemetria de posição e os registros da partida para conferir as ações. A pasta de evidência recebe JSON, HTML, imagens, etapas, entradas, validações, amostras físicas e as duas gravações. O modo BRIDGE_EXTEND continua a autoria no arquivo aberto, acrescenta seis ambientes e testa o percurso maior. O roteiro original de oito cenas com cortes continua independente. A jornada de travessia no CI também reabre o projeto de duas cenas e joga a extensão. Em **As esferas**, o vigia está três metros à frente e abaixo do jogador. Use **Shift + arraste** para baixar a mira até o tronco antes de lançar. A pasta `dist/eight-margens` registra a mira antes e depois do gesto.

O vídeo requer FFmpeg com libass e libx264. Os intervalos são comprimidos e as indicações de clique e teclas vêm do registro de entradas. O FPS do MP4 não mede desempenho do jogo. Para repetir só a parte offline, defina `CAMPAIGN_PLAY` com o HTML já baixado e use uma pasta `CAMPAIGN_DIR` diferente. Para continuar a autoria pelo seletor de arquivos, use `CAMPAIGN_RESUME` com o checkpoint `oito.json` anterior aos acabamentos e ao menu.

A comparação usa 1366 × 768, geometria padrão e um cenário por versão. Conta cliques para chegar aos controles, mudanças entre Inspetor e Mundo e grupos abertos manualmente. O acesso ao ator inclui catálogo, escolha e colocação. Reposicionamentos para iniciar cada tarefa, rolagem e digitação ficam fora da conta. A medição de quadro coleta 25 intervalos de animação na cena simples, com o mesmo erro de posição provocado em ambos os lados. É um roteiro automatizado. A homologação com criadores iniciantes e GPU física continua pendente.

## Limites do piloto

- A coleção aceita uma sequência ou um grafo narrativo explícito de até oito cenas, 32 ligações e 2 MiB serializados, com até 120 entidades por cena e orçamento próprio de colisores. GLB avulso e volume voxel continuam nos fluxos individuais. A coleção recusa referências incompatíveis. A versão 1 preserva os mundos antigos e permite iniciar uma campanha com eles, sem conversão automática entre formatos arbitrários.
- Uma ponte conecta um par de margens do vale nativo. O tabuleiro acompanha a geometria do gerador, com orientação longitudinal. O terreno, as colisões e os atores ficam residentes. A decoração pode entrar e sair por região. As ligações discretas usam preparação e corte, com um novo mundo físico e recursos do capítulo de destino. Em uma rota de campanha ramificada, é possível atravessar uma ponte física contínua, desde que seja a única ligação de saída da cena e as margens sejam compatíveis e disjuntas; escolhas entre dois destinos continuam discretas. A gravação de objetos móveis em setores com suspensão permanece indisponível.
- Uma missão por capítulo pode combinar conversa, vitória, saída e recompensa. As operações também podem representar uma sequência de objetivos. O inventário guarda recompensas. A ramificação explícita permite escolhas, recompensas por percurso e finais distintos; ciclos e revisitas narrativas não estão disponíveis. Economia e equipamentos permanecem pendentes.
- Até quatro patrulhas em um plano residente de 64 m ou vale com ponte compatível. Para cenas com edifícios e partições adicionais, use reações estacionárias. A criação de anatomia, criaturas, recuperação corporal e materiais continua parcial.
- As sequências têm até 48 faixas e 120 segundos, com zoom, luz, legenda, janelas de receitas e arquivos locais de áudio de até 1 MB por clipe. Ainda faltam trajetórias completas de câmera e montagem detalhada de diálogo. Menu, HUD e opções usam as capacidades dos perfis atuais. Alguns componentes avançados conservam grupos recolhíveis.
- Os oito trechos são uma demonstração funcional curta. Arte final, duração, variedade de encontros e paridade de produção com A Divina Comédia permanecem em aberto.

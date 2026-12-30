# Construir e publicar uma campanha curta no Studio

**O caminho de volta** usa um projeto comum do Studio, oito cenas editáveis e sete passagens. A primeira cena parte do plano vazio. As demais usam ambientes que viram objetos, elementos de arquitetura e perfis de clima no mesmo histórico. Os nomes de lugares e personagens pertencem ao roteiro de demonstração. Os motores e os jogos existentes permanecem independentes.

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
node studio/workspace/encounter-browser.mjs
CAMPAIGN_RECORD=1 node studio/workspace/campaign-browser.mjs
node studio/workspace/campaign-video.mjs dist/autoria.mp4 dist/campaign-proof
node studio/workspace/usability-browser.mjs /caminho/para/build-anterior.html
```

O vídeo requer FFmpeg com libass e libx264. Os intervalos são comprimidos e as indicações de clique e teclas vêm do registro de entradas. O FPS do MP4 não mede desempenho do jogo. Para repetir só a parte offline, defina `CAMPAIGN_PLAY` com o HTML já baixado e use uma pasta `CAMPAIGN_DIR` diferente. Para continuar a autoria pelo seletor de arquivos, use `CAMPAIGN_RESUME` com o checkpoint `oito.json` anterior aos acabamentos e ao menu.

A comparação usa 1366 × 768, geometria padrão e um cenário por versão. Conta cliques para chegar aos controles, mudanças entre Inspetor e Mundo e grupos abertos manualmente. O acesso ao ator inclui catálogo, escolha e colocação. Reposicionamentos para iniciar cada tarefa, rolagem e digitação ficam fora da conta. A medição de quadro coleta 25 intervalos de animação na cena simples, com o mesmo erro de posição provocado em ambos os lados. É um roteiro automatizado. A homologação com criadores iniciantes e GPU física continua pendente.

## Limites do piloto

- A coleção aceita uma sequência de até oito cenas e 2 MiB serializados, com até 120 entidades por cena e orçamento próprio de colisores. GLB avulso e volume voxel continuam nos fluxos individuais. A coleção recusa referências incompatíveis. A versão 1 preserva os mundos antigos e permite iniciar uma campanha com eles, sem conversão automática entre formatos arbitrários.
- A ligação prepara os pacotes do próximo ambiente, faz um corte e reconstrói o mundo físico. O streaming de segmentos é interno à cena. A cápsula, os recursos de combate e as posições físicas não atravessam a troca. A partida retoma pelo início de um capítulo.
- Há uma missão principal por capítulo, objetivos de operações, encontro, conversa de aceitação ou adiamento e inventário de recompensas. A sequência não oferece ramificações narrativas arbitrárias, inventário equipável ou uma economia. O demonstrador exercita diálogo, feitiço e deslocamento. A arena separada verifica impacto contra um inimigo.
- A perseguição usa o controlador de patrulha para até quatro atores sólidos em cenas secas residentes de 64 m, sem edifícios, rio ou segmentos. Em outros ambientes, a reação permanece estacionária. O inspetor não cobre toda a anatomia, criaturas, morte e recuperação ou todos os feitiços e materiais da campanha de referência.
- As sequências têm até 48 faixas e 120 segundos, com zoom, luz, legenda, janelas de receitas e arquivos locais de áudio de até 1 MB por clipe. Ainda faltam trajetórias completas de câmera e montagem detalhada de diálogo. Menu, HUD e opções usam as capacidades dos perfis atuais. Alguns componentes avançados conservam grupos recolhíveis.
- Os oito trechos são uma demonstração funcional curta. Arte final, duração, variedade de encontros e paridade de produção com A Divina Comédia permanecem em aberto.

# Dirigir pelo mundo

Comece com o botão direito no chão. **Adicionar aqui** fixa a posição escolhida enquanto você procura no catálogo, gira a prévia ou muda o tamanho. **Confirmar** insere a peça e **Esc** descarta a prévia. No catálogo aberto por **A**, a prévia acompanha o mouse. Soltar uma peça sobre o terreno confirma a posição. Segure **Shift** ao soltar para ajustar antes de confirmar.

## Trabalhar no espaço

- Clique para selecionar. Arraste o corpo de uma peça para movê-la sobre o solo. Arraste o fundo para orbitar. O arraste do botão direito desloca a câmera. A partir de cinco pixels de movimento ele deixa de ser um clique de menu.
- **Shift + clique** inclui ou retira peças. A última selecionada vira o pivô. Use **W**, **E** ou **R** para mover, girar ou escalar pelo gizmo. O encaixe usa o deslocamento do pivô. O conjunto passa pela validação e pelo histórico em uma única edição. Plataformas conservam o alinhamento.
- **F** enquadra. **Shift + F10** abre ações da seleção. Setas, **Home**, **End** e **Esc** navegam e fecham o menu. **Ctrl + F** abre a busca da hierarquia. **Painéis** recupera a bancada completa. **Tudo** sai do recorte de uma tarefa. A disposição escolhida fica no navegador.
- No terreno, use **Modelar paisagem**, a vegetação ou o começo de uma trilha em um terreno compatível. Na árvore, abra a espécie ou distribua vizinhas. Para uma peça, escolha o material e aplique a receita. Os canais aceitos dependem do tipo e da superfície. A pintura local arbitrária e a troca de material de cada folha continuam fora do contrato.
- No personagem, use **Diálogo e reação**, **Traçar patrulha** ou **Editar comportamento**. **Criar gesto** abre o editor de mãos. Salve o gesto no projeto e use **Vincular gesto** para escolher seu alvo. A linha do tempo continua acessível por **Animação** e pelo menu de ações.

## Da fala à consequência

1. Insira um Guia, escreva uma fala e aplique. Use **Ligar fala à história**. Dê nome à campanha, ao capítulo e ao objetivo.
2. Em **Oferecer dois caminhos**, defina as duas respostas. A primeira mantém o encontro opcional e o prêmio principal. A segunda evita o encontro e pode entregar outro item. Aplique a missão. Projetos antigos continuam com aceitar e adiar.
3. Abra **História** ou pressione **G**. A fala localiza e enquadra o personagem. As respostas e recompensas levam aos controles correspondentes. O último nó permite preparar a passagem. A missão usa a saída espacial e o contrato de transição do projeto.
4. Acrescente outra cena e um segundo guia. Em **Se já recebeu**, escolha um prêmio anterior e escreva a fala alternativa. O mapa mostra uma ligação tracejada entre cada recompensa anterior e a fala condicionada. Renomear a única origem atualiza suas referências na mesma edição; remover a origem ou reunir recompensas ambiguamente exige corrigir a condição antes. A chave continua sendo o nome do item; projetos antigos abrem e salvam intactos, mas condição sem origem precisa ser corrigida antes de jogar/publicar.
5. Selecione o objetivo inicial e use **Jogar daqui**. Escolha **1** ou **2** e caminhe até a saída. **Esc** retorna ao estado autoral. Para testar condições de inventário, comece no capítulo que concede o item. Começar no destino não inventa um inventário anterior.
6. **Salvar** grava o projeto. Reabra pelo menu **Projeto**. **Exportar** gera o HTML independente com o mesmo projeto. Para a rota contínua com rio e ponte, consulte [Campanha](CAMPANHA.md).

O mapa mostra as possibilidades da visita atual. Há até oito capítulos em ordem, uma missão por capítulo, duas respostas por conversa, convergência na saída e condições de inventário sobre falas. Os nós são derivados. Não há ligação livre entre capítulos arbitrários. O tempo da coreografia é o da sequência autoral.

## Integração revisada

Base da implementação em `main` na revisão `2d9920fe10c377196853499b48a7d27145303925`. A revisão incluiu o workspace da #242, o histórico de autoria da #424 e a integração de ativos, conversa, fluxo, herança, streaming e retomada das #441, #443, #444, #449, #450 e #458. A #424 foi fechada sem merge direto. A verificação considerou o código efetivamente presente na base, inclusive o catálogo da #472.

| Área | O que é reaproveitado |
| --- | --- |
| shell, layout, context, panels, editor-tabs e content | Barras, abas, filtros, comandos e campos existentes. A ação local apenas revela o controle original. |
| viewport, lab e lab-editor-ports | Raycast, captura de ponteiro, gizmo, câmera e histórico. As miniaturas usam o renderizador da cena. A prévia não entra na simulação. |
| world, authoring, landscape-panel, encounter e encounter-panel | Regras de admissão, tipos, papéis, terreno, patrulha, encontros e vínculos. |
| chapter-panel, campaign, run-save, session-checkpoint e asset-admission | A coleção ordenada é a origem do mapa. O progresso de respostas fica na partida. A visita usa createObjectiveRun e o inventário passa pela validação de retomada. |
| sequence e sequence-panel | Os marcos visíveis no mapa abrem a sequência real. |

## Reprodução

Use Node 24, `npm ci`, `npm run build` e Chromium 141.0.7390.37 com `CHROME_BIN` apontando para o executável. A gravação requer o FFmpeg do Playwright. A versão anterior para o comparativo é o dist/studio.html gerado em uma cópia separada da base.

```sh
node --import ./tools/test-physics.mjs --test tests/studio-*.test.mjs studio/workspace/model.test.mjs
node studio/workspace/pointer-browser.mjs
node studio/workspace/return-browser.mjs
node studio/workspace/browser.mjs
node studio/workspace/usability-browser.mjs ../original.html
DIRECTION_VIDEO=1 node studio/workspace/direction-browser.mjs
```

A comparação usa uma janela de 1366 × 768 e tarefas roteirizadas. Um controle conta quando está inteiro na janela e seu centro recebe o clique. A área é o retângulo do canvas, incluindo ferramentas sobrepostas. O tempo é o do navegador até alcançar o campo, com espera de renderização e rolagem. Cliques de preparação entre tarefas ficam fora das somas. O erro de posição é provocado nos dois lados. A medição não estima o tempo que uma pessoa leva para descobrir o caminho.

O ensaio gravado dirige a versão de produção com mouse e teclado pelo Playwright. Consulta a interseção do terreno para localizar um pixel. O círculo do cursor é só uma indicação visual durante a gravação. Um segundo navegador offline confere o HTML do jogo, o JSON incorporado e a outra escolha. O ensaio interrompe a execução se a comparação do projeto falhar.

## Caminhos narrativos reais (DAG)
No mesmo mapa de acontecimentos, aplique um diálogo com duas respostas.
Em Passagem, **Criar e ligar os caminhos** cria dois destinos (ou preserva a
passagem existente como resposta 1 e cria a resposta 2), em um único passo
de histórico. Clique em cada destino para editar o mundo e sua missão.
Cenas finais podem continuar por uma nova cena ou ligar a uma existente;
o editor rejeita ciclos. Cada resposta mantém sua recompensa, combate
opcional e saída física; só a saída aceita autoriza a passagem indicada.
Uma referência de inventário existe apenas se a recompensa puder chegar
pela rota que a concede; após convergência, a fala pode variar por percurso.

O projeto linear anterior não é convertido ao abrir/salvar. A ramificação
é uma escolha explícita: as duas respostas podem levar a destinos por
passagens discretas, e uma rota já escolhida pode incluir uma ponte
física contínua entre margens compatíveis. Uma saída contínua deve ser
a única ligação de saída da cena e usar limites/margens disjuntos; não
se converte automaticamente em corte nem admite duas pontes concorrentes.
Mantemos o limite de oito cenas, 32 ligações e 2 MiB de documentos. O
grafo rejeita ciclos; revisitas narrativas/recompensas repetidas e migração
automática de pontes não são simuladas, e GLB/voxel mantêm as restrições
já documentadas. O jogo publicado começa na entrada e
salva a rota efetivamente percorrida, não uma ordem de apresentação;
o preview do Studio começa na cena escolhida sem inventar recompensas.

# Travessia Studio • proposta para revisão de Henrique

**Recorte de 27/12/2026** · main `5b7058d5f484d89a1508293395d59bf355764d83` (#209). Este inventário é específico dessa revisão. O quadro histórico em [PARITY](../PARITY.md) e [CAPABILITY-MATRIX](../CAPABILITY-MATRIX.md) tem células anteriores à integração de áudio, objetivos, navegação, perfil de jogador e setores. A referência aqui é o caminho executável.

## Onde começa a edição

- [entry](../entry.js) distingue publicação, corpo e editor. [main](../main.js) alterna Lab, Gestos e Cenas dos jogos. O último edita outro schema via mapa e prévia incorporada. Templates de capítulos e execução da campanha não equivalem ao documento neutro.
- [Lab](../lab.js) mantém seleção única por id, mapa de modelos, comandos e sessão. [history](../history.js) clona, aplica e só empilha após validar, com 64 revisões. [world](../world.js) valida v1, prepara campo e simulação. [viewport](../viewport.js) detém o canvas, câmera, seleção por raio, indicador de seleção e eixos. [player](../player.js) controla entrada e ciclo de Play. O retorno nativo pausa a simulação. Reiniciar restaura a pose de autoria.
- Abrir um mundo passa pelos mesmos validadores e decodifica modelos. O Lab remapeia chaves de GLB ao importar e inclui apenas modelos usados ao salvar. Comparar bytes pelo vínculo da entidade e preservar os ids de entidade. Trocar repetidamente de arquivo na mesma aba pode atingir o orçamento de modelos retidos pelo histórico.
- [Build](../../tools/build-studio.mjs) inclui créditos, jogos compactados e um runtime. A exportação usa o molde capturado antes da edição, estilos do head e o script original. A prova deve manter estilos e script adicionais fora dessas fontes.

## Casos reais e decisões

| Tarefa | Atrito no ponto de partida | Decisão e critério |
| --- | --- | --- |
| P0 · localizar e ajustar um objeto | Seletor plano com dezenas de “Modelo GLB”, foco por duplo clique pouco visível. Inspetor mistura edição com execução. | Busca por tipo ou #id, grupos visuais, seleção em ambas as direções, botão de foco e transformação imediatamente visível. Operação rejeitada conserva a revisão e o redo. |
| P0 · avaliar o mapa | Duas colunas flutuam sobre os cantos da imagem. O console ocupa a base mesmo sem comandos. A tela cheia perde controles. | Reservar área efetiva ao canvas, retrair lados e gaveta, manter ferramentas de câmera e retorno. Medir pixels utilizáveis sem descontar duas vezes as interseções. |
| P0 · testar e voltar | Executar física, prévia de pose e Jogar estão dispersos. O tempo simulado pode deixar os eixos indisponíveis. | Separar Play de simulação, oferecer pausa e saída com reset, restaurar foco e comparar JSON antes/depois. |
| P1 · preparar terreno e entrada | Dados legados e rascunho do perfil convivem. Ponto inicial está longe do terreno. | Agrupar no Mundo. Separar mudanças imediatas de Aplicar perfil e Aplicar ponto inicial. Exibir restrições de vale, domínio e bacia. |
| P1 · encontrar conteúdo | Importação, lista de espécies e botões misturam origem e instância. | Catálogo derivado dos controles, filtro, favoritos e licença conhecida. Inserção no solo usa o raio do host. Identificar importado sem presumir licença. |
| P1 · salvar, reabrir e publicar | Os dois editores oferecem arquivos diferentes. Controles ficam no final da coluna. | Abrir, salvar JSON e exportar HTML do mundo no topo. Cenas dos jogos continuam com exportador próprio. |
| P2 · revisar comportamento | Muitas seções longas, mensagens fora do contexto, pouca orientação de teclado. | Grupos por tarefa, mensagens próximas da edição e acesso à trace real. Navegação para editores existentes. |

**Vigília Sinal 07 Flora** tem 64 m, 93 entidades, 34 plantas/rochas e 7 GLBs. O bloco dinâmico #1 permite verificar interação. **Selva Escura Terreno v1** tem 112 m jogáveis, 144 m físicos, resolução 192 e entrada em (0, 43). Há 15 GLBs e 120 entidades. O limite de entidades já foi atingido. Nunca remover decoração para forçar a prova de inserção. O leito sustenta a física. O perfil matemático do vale ainda não entrega ponte e água do rio nesse host. O arquivo de teste de perfil no repositório não inclui a decoração do projeto. Os JSONs de trabalho ficam fora do Git.

## Matriz do Lab neutro

| Domínio | Caminho presente na base | Limite e próximo contrato |
| --- | --- | --- |
| Terreno e ponto inicial | [Perfil](../terrain-profile-panel.js), camadas, caminhos declarados, vale, diagnóstico, semente, margem, resolução e [spawn](../player-spawn-panel.js) com orientação. Legado plano/colinas 64 ou setores 256. | Perfil residente até 112 m jogáveis. Resolução e margem não habilitam setores. Caminho não esculpe pista. Falta contrato de pincel e transação por traço. |
| Ambiente, luz, HDR | [Ambiente](../environment.js) exterior, céu, hora, clima, neblina por preset, solo liso/floresta/rocha, cor, escala, micro-relevo. | Luz arbitrária, densidade livre de névoa e grafo de material não são componentes. |
| Água e flora | Bacia rasa delimitada, corrente, reflexo, ondulação e travessia. Catálogo compartilhado de quatro espécies, vento e LOD. | Sem natação ou flutuação geral. Bacia incompatível com vale. Vegetação decorativa sem colisor. Sem pintura de bioma. |
| Objetos e física | Bloco opcionalmente dinâmico, esfera, alvo, plataforma com fundação, humano, glTF/GLB embutido, vento com pesos. Rapier e impulso/projétil. | 12 MiB por modelo, 36 MiB na sessão. Sem editor de juntas, massa ou colisores livres. Giro vertical, escala uniforme, plataforma alinhada. |
| Personagens, câmera, entrada | Modelo, vestimenta, ação, jogador ação/exploração, [perfil](../play-profile.js) de câmera 1P/3P, sensibilidade, resposta, efeitos e toque duplo. | Ação do manequim não dá IA. Sem roteador universal de entrada. Quadrúpedes e IK são outra frente. |
| Navegação | [Sonda](../navigation-panel-ui.js) Recast/Detour, rota, visibilidade de sólidos, observação e memória. Setores têm topologia conectada. | Sem autoria geral de patrulha ou visão completa por relevo. Usar o overlay existente. |
| Interações, objetivos e áudio | [Operações](../operations-panel.js) para empurrar, ativar checkpoint e alcançar marcador em sequência. Trace do host. [Emissores e prévia](../audio-panel-ui.js) com ativação explícita, vínculos, mute e diagnóstico. | Sem inventário, grafo geral de missão ou editor universal de mixagem. Evento recusado requer motivo do resolvedor, nunca inferir pela animação. |
| Gestos, rosto, corpo, VFX | [Gestos](../hands.js), [expressões](../facial.js), [corpo](../body.js), [VFX](../vfx/panel.js) e prévia de pose no ator. Receitas e relógios separados. | Abrir os editores atuais. Scrub de receita não comanda gameplay. Sem sequenciador universal anexado ao mundo. |
| PBR e arquitetura | [Superfícies](../../engine/src/pbr-surfaces.js) e [arquitetura](../../engine/src/architecture.js) têm APIs e laboratórios próprios. | Precisam de referência versionada, resolução e liberação pelo host, orçamento, serialização e teste offline antes de Instanciar. |
| Ações, atributos e efeitos | #207 integrado como contrato. #208 estava aberto na consulta inicial. | Faltam portas no Studio para registro de capacidades, prévia sem autoridade e trace de execução. Atributos em desenvolvimento não são campos deste documento. |
| Sessão e publicação | Save do mundo, importação, HTML local. Prévia opcional de segmentos e checkpoint específico. | Checkpoint de prévia não é save de campanha. Setores, perfil e segmentos não são intercambiáveis. |

## Composição proposta

Barra superior para arquivo, histórico e transporte. Hierarquia à esquerda, perspectiva central, propriedades e Mundo à direita. A gaveta inferior alterna conteúdo, animação e console. Três dimensões ajustáveis e favoritos ficam em preferências locais. Ctrl/Cmd+Z e Shift+Z com modificador agem no documento fora de campos. W/E/R, F, M e Esc respeitam o contexto de entrada. Não capturar Ctrl+W. Controles HTML, foco visível, nomes acessíveis e diálogo modal nativo. Escolha de DOM, CSS, SVG e esbuild já disponível. Nenhuma dependência adicional, fonte remota ou runtime de componentes. A manutenção fica concentrada no adaptador e no teste contra o HTML real.

Referências de interação consultadas em 27/12/2026

- [Unreal • Level Editor](https://dev.epicgames.com/documentation/unreal-engine/level-editor-in-unreal-engine) e [controles da viewport](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-editor-interface-and-navigation) para separar ferramentas contextuais, navegação e conteúdo.
- [Godot • First look](https://docs.godotengine.org/en/stable/getting_started/introduction/first_look_at_the_editor.html) para painéis recolhíveis, foco e espaço inferior compartilhado.
- [Unity • Editor windows](https://docs.unity.com/en-us/engine/6000.3/manual/unity-editor/editor-windows-views-reference) para distinguir cena, projeto, inspeção e jogo.

## Fronteira de integração

Na prova, os controles do host são a porta de comandos. A lista de opções não oferece todos os metadados de instância. Não derivar posições de pixels nem reconstruir documentos a partir de labels. O Laboratório não publica comando atômico de duplicação, renomeação de entidade, visibilidade, bloqueio, seleção múltipla ou ordenação. Para a migração, pedir ao integrador uma projeção somente leitura por id, sinal de revisão/seleção, direitos de edição e comandos validados sobre o mesmo histórico. Para duplicar, uma transação deve alocar id pelo host e compartilhar o asset sem copiar referências de objetivos. Organização visual não implica parentesco. Para drag-and-drop, pedir hit test e confirmação pelo host. Ortográfica, troca de espaço local e camadas independentes dependem de portas de viewport.

A proposta visual deve ser avaliada por Henrique. Após liberação explícita do integrador e reconferência da main, migrar em PRs pequenas na ordem layout e hierarquia, inspetor e histórico, conteúdo e mundo, Play e diagnóstico, adaptadores de catálogo. A remoção legada depende de equivalência demonstrada. O workflow padrão verifica engine e Divina. Studio e Titanic exigem prova separada ou despacho completo.

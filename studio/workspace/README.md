# Travessia Studio · revisão do espaço de edição

Workspace padrão aprovado, integrado pela porta nativa do Lab. A [auditoria #221](https://github.com/pytsx/Travessia/pull/221) descreve a base histórica 5b7058d. O build padrão de produção abre diretamente este editor; o menu antigo não é uma rota ou opção de edição. Os editores especializados continuam acessíveis pelo workspace. As provas instrumentadas exercitam o mesmo Studio; não há outra interface de edição.

## Executar na raiz

```sh
npm ci
npm run build
node --import ./tools/test-physics.mjs --test tests/studio-workspace-port.test.mjs studio/workspace/model.test.mjs tests/studio-authoring.test.mjs
CHROME_BIN=/caminho/do/chromium node studio/workspace/authoring-browser.mjs
CHROME_BIN=/caminho/do/chromium node studio/workspace/browser.mjs
```

Abra `dist/studio.html` no Chrome com WebGL 2. A primeira preparação do Studio exige o modelo de voz validado da Divina. A execução do HTML pronto é local. O build de teste gera apenas `dist/test-workspace.html`, o mesmo Studio com diagnósticos de teste. A prova automatizada usa `dist/studio.html` sem exemplos por padrão; a suíte completa testa também o shell instrumentado.

Opcionalmente, execute `node studio/workspace/build.mjs caminho.json` para gerar `dist/workspace.html` com exemplos privados. O empacotador usa o mesmo shell do build padrão. O primeiro abre automaticamente pelo importador original e os outros ficam em **Projeto**. O arquivo gerado contém esses mundos e seus modelos. Mantenha a cópia privada. O comando sem argumentos inicia vazio. Não embuta saves, campanhas ou dados privados no Git.

## Roteiro de revisão

1. **Projeto → Abrir mundo** lê o JSON do Lab. **Novo mundo** passa o documento vazio do host pelo mesmo importador. **Cenas dos jogos** abre o editor próprio de campanha e Titanic. A aba Laboratório 3D retorna à proposta.
2. Em **Mundo** configure relevo, ponto inicial e ambiente. O perfil avançado tem rascunho e botão Aplicar. O seletor legado fica oculto quando o perfil está ativo. O perfil de rio pode ativar ponte física e visual e água nativa; sem receita, continua leito somente. Para bacia rasa use Exterior sem vale. Nos controles imediatos, concluir o campo pode regenerar terreno e simulação.
3. Abra **Conteúdo** ou **+**, escolha o tipo e clique no solo. O encaixe de posicionamento no solo pertence ao host. Os símbolos distinguem tipos, sem miniaturas renderizadas. Os favoritos são locais. O importador aceita modelos incorporados. O importador ainda não fornece uma lista para reinstanciar os GLBs em memória.
4. Clique no objeto ou busque por nome, grupo ou #id. Use setas, Enter, duplo clique ou **F**. Os grupos organizam a leitura. Não implicam parentesco. No inspetor ajuste X, altura, Z, rotação em Y e escala uniforme. **W/E/R** trocam os eixos. O ímã controla os passos originais no espaço global. Desmarcar limpa a seleção. **Delete** pede confirmação. O host rejeita remoções referenciadas. **Ctrl+Z** e **Ctrl+Shift+Z** navegam no histórico fora de campos.
5. **Jogar** entra no mundo. Pause ou continue no topo. **Parar** ou **Esc** sai e reinicia a simulação para recuperar autoria. Na simulação de física sem jogador, use **Parar** para voltar ao instante zero. A prévia do ator é cancelável e separada. **Animação** abre os editores atuais. Em Gestos, Corpo inteiro ou Efeitos, use **Salvar no projeto** e volte à cena. Em **Inspetor → Receitas do projeto**, escolha a receita, configure o alvo e clique em **Vincular ao alvo**.
6. **Console** mostra comandos, métricas e informação de setores do host. A taxa é a estimativa suavizada do Lab, que limita o delta, inadequada para benchmark de GPU. Durante Play os diagnósticos são os do jogador e do objetivo. Não há relatório universal de recusas.
7. **Salvar** grava JSON reeditável. **Exportar** gera o HTML jogável original. Compare entidades por id e bytes de modelo pela referência após importação, pois o host renumera as chaves de GLB. No projeto Selva com 120 itens, não há espaço para inserir sem uma remoção explícita. O inspetor instancia um conjunto em uma revisão, dentro do mesmo limite.

## Compor uma cena

1. Crie um humano, um bloco e uma esfera com colisão perto do ponto inicial. Ajuste a distância da esfera para menos de 2,5 m do jogador e deixe-a apoiada. Em **Mundo**, escolha um relevo, **Exterior natural** e **Tempestade**. Abra **Nuvens e luz da tempestade** para ajustar os quatro perfis. **Restaurar céu** retira apenas as opções atmosféricas novas.
2. Em **Animação → Efeitos**, escolha Brasa, fixe A e edite B. Ajuste a emissão, o gradiente ou uma curva por idade. Salve, selecione o humano e vincule o efeito entre as mãos. Salve também Poeira como segunda receita. O nome identifica a receita. Salvar com o mesmo nome atualiza todas as referências. Para criar uma variante, duplique antes de editar.
3. Salve um gesto e uma postura corporal. Vincule ambos ao humano. Em **Comportamento contextual**, escolha as respostas em repouso e alerta. Vincule o perfil ao ator. Em jogo, observe a decisão no painel e afaste-se até a pista expirar.
4. Em **Material procedural**, edite e salve um acabamento. Vincule ao bloco e depois use a mesma receita na construção. Em **Construção paramétrica**, crie uma parede e aplique o material ao acabamento correspondente. **Seleção e conjuntos** permite selecionar vários objetos, mover e copiar com ajuste de grade. A cópia mantém referências às receitas e aos modelos, com transformações próprias.
5. Em **Ação e atributos**, associe o gesto, Brasa e a esfera. Aplique a ação. Configure a descarga ambiental com aviso de Poeira e impacto de Brasa. Para aplicar um custo ao jogador exposto, informe um consumo positivo. Os efeitos da descarga precisam ser independentes de ossos.
6. Salve, reabra e jogue. **V** muda a perspectiva. Segure **Q** até a saída para lançar ou solte antes para cancelar. Depois da recarga, **F** solicita o impulso físico no alvo escolhido. Observe saldo, velocidade, decisão do ator e descartes do pool. **Esc** devolve a cena à edição. Exporte o HTML e repita sem rede.

A [matriz de contratos e limites](AUTORIA.md) separa as áreas cobertas das próximas integrações. A suíte de autoria salva capturas em `dist/authoring-*.png`. As capturas servem para revisão visual. O teste confere separadamente o documento e os resultados do runtime.

## Organização e design

| Módulo | Responsabilidade |
| --- | --- |
| bundle.mjs / build.mjs | O build normal inclui o shell separado no fim do body, fora do runtime e head publicados. O empacotador opcional só anexa exemplos privados, nunca monta outro editor. |
| adapter.js e model.js | Consumo da porta nativa imutável do Lab e preferências locais. A escolha do objeto e todas as mudanças passam pelo Lab. |
| panels.js, content.js e icons.js | Controles nativos realocados uma vez após inicialização. Componentes de painel, botões, lista agrupada, buscas, gaveta, ícones desenhados para a ferramenta. |
| shell.js e layout.js | Integração, foco, diálogos, atalhos, aviso de erro, layout e armazenamento. A chave travessia.workspace.ui.v1 contém só dimensões, recolhimento e favoritos. |

A paleta de shell.css usa fundo #16181c, painéis #1c1f24, texto #e3e6eb, secundário #a6aeba e acento #f6bc77. Tipografia local, corpo 12–13 px, abas de 35–36 px e linhas de 28 px. O estado selecionado combina cor, marcador e aria-current. Os divisores aceitam arraste ou setas. **M** maximiza, o botão de restauração repõe dimensões e o de teclado mostra ajuda. Abaixo de 990 px os painéis laterais se alternam sobre o mapa.

A proposta não agenda frames. A lista reage às transações da seleção e mantém seus nós quando só muda o item atual. A leitura periódica usa a métrica textual já produzida pelo host. Sem novo renderer, simulação, editor de receitas, dependência, fonte remota ou CDN. A ponte DOM depende dos ids, labels e mensagens desta revisão. Substituí-la por sinais tipados de seleção, disponibilidade, identidade de assets e transporte quando a integração for liberada. Não expor ações, atributos, PBR ou arquitetura como componentes até existirem portas de persistência e execução.

O workflow completo executa a prova do workspace real e mantém as provas nativas detalhadas do host. O workflow padrão de Divina não executa a suíte Studio completa; a validação do HTML real continua obrigatória antes da integração.

### Fase C — porta nativa
A proposta agora recebe `lab-panel.workspacePort` v1 após `workspace-ready`
do Lab. `snapshot()` devolve valores clonados e congelados, inclusive seleção,
identidade de entidades e assets, revisão, catálogo, transportes, limites,
transformação e métricas. `subscribe()` entrega transações coalescidas, sem
observar atributos, opções, labels ou texto da interface. `command()` despacha
somente comandos explícitos do host. Seleção, inserção, foco, eixos, histórico,
importação e transporte usam as mesmas rotas nativas; os formulários existentes
continuam sendo os controles reais do Lab (não cópias). A porta não serializa
assets ou cria outro documento, histórico ou renderizador. Não existe no
runtime publicado. O painel nativo de rio e ponte fica no grupo Mundo e seu
diagnóstico no Console.

### Fase D — editor padrão
O HTML de produção monta exatamente este layout após a captura do template publicado. O caminho publicado entra exclusivamente pelo Lab, sem shell ou porta de workspace. Os controles especializados conservam seus nós e listeners; as rotas de cenas, mãos e rosto são chamadas pela API nativa do host. A prova real usa controles visíveis para edição, histórico, rio, 64/256, transporte e VFX/rosto/mãos/corpo/cenas; verifica o documento antes e depois e reabre o HTML exportado offline. O menu antigo permanece somente na fixture nativa e no template de execução publicado, não como alternativa do editor padrão.


### Fase E — documentos no mesmo Studio
A cena nativa permanece a aba fixa. A árvore Projeto expõe as receitas salvas e os documentos reais da Divina e Titanic; abrir um item monta o editor nos slots comuns de catálogo, viewport, inspetor, transporte e timeline, preservando os divisores e estilo. Gestos usa os mesmos controles, sampler e timeline já aprovados; Corpo e Expressões usam o mesmo componente de timeline e PresentationDirector com os respectivos contratos nativos. O histórico de rascunho por aba dura a sessão; salve a receita no projeto para levar ao JSON e à publicação offline. Abas com alterações não salvas exigem confirmação de descarte. A receita facial `version:1,cues` agenda `facialRecipe` no relógio do host, valida até oito camadas simultâneas e vincula ao humano; o corpo, mãos e rosto são amostrados no mesmo relógio da cena, embora ainda não exista uma timeline mista de todos os tipos num único documento. Efeitos usam o próprio viewport Lab e a fábrica VFX existente, não outra engine. Os documentos dos capítulos mantêm os esquemas e históricos existentes, com visualização 2D editável e o jogo original jogável no viewport; ainda não é autoria geométrica arbitrária do mapa de campanha. As rotas antigas de produção `?view=...` abrem a aba correspondente; as fixtures de testes isoladas permanecem para cobertura técnica.

A prova `node studio/workspace/editor-tabs-browser.mjs` verifica dois rascunhos independentes, histórico e seleção da cena, a receita facial realmente consumida pelo player, o VFX com partículas, documentos de capítulos independentes e o capítulo jogável no viewport. O mesmo arquivo salva capturas reais em `dist/editor-tabs-*.png`.


### Campanhas ramificadas e pontes contínuas
No mapa de acontecimentos, a escolha de dois destinos usa passagens discretas. Um caminho já escolhido pode continuar em uma cena final com rio e ligar a outra margem por uma ponte contínua, sem novo carregamento nem duplicação do mundo. Cada margem pertence a um único par físico; uma mesma saída de ponte não permite dois destinos concorrentes. O Studio mostra esse limite, preserva os modos das ligações existentes e recusa combinações incompatíveis. O jogo exportado conserva o caminho, o inventário e a posição da partida em solo firme.

### Autoria de comportamento contextual
Em **Projeto → + Comportamento**, ou **Receitas do projeto → Editar** de um perfil existente, abra o documento no mesmo workspace. O editor permite criar/remover estados, renomear IDs preservando suas referências, escolher estado inicial, percepção e memória, comandos estacionários e posturas, ligar transições com prioridade, permanência, atraso, recarga e condições tipadas. O compilador nativo `compileBehavior` valida cada edição, inclusive estados inalcançáveis, referências, ciclos e tipos; o histórico não registra operações recusadas. O preset anterior de repouso/alerta permanece válido. Salve no projeto, vincule a um ou mais humanos pelo inspetor e jogue: o HUD mostra decisão, modo, postura e última transição com o tick real. O mesmo documento é reaberto e exportado offline sem estado dinâmico no JSON.

O host atual suporta percepção visual do jogador, memória da pista e posturas estacionárias `rest`, `wait`, `observe`, `alert`, `abandon`. Não oferece eventos externos de som/dano, conclusão de ação, locomoção ou a autoridade de `request`; entradas, fatos/valores e comandos que dependam dessas portas são recusados explicitamente. `pickup` e `push` são poses visuais nesta camada, não ações físicas aceitas. A integração livre de ações/atributos e navegação continua uma etapa separada. A prova `node studio/workspace/behavior-browser.mjs` cria um terceiro estado pela UI, modifica transições, recusa uma referência inválida, salva/reabre, observa dois agentes independentes e a expiração da memória após deslocamento real do jogador; repete no HTML publicado.

# Autoria no workspace · inventário de entrada

Base auditada em 27/12/2026, main 7e1ab509688a2281cfd2463d7497fc8737dffe38.
Complementa [a matriz histórica](../CAPABILITY-MATRIX.md). A coluna "hoje" é a linha de base **antes** das alterações desta série.
As duas últimas colunas são testes de aceite propostos, não declarações de aprovação.
Um editor especializado só completa a integração quando o documento viaja até o jogo e a mudança é observável no consumidor.
Todos os módulos abaixo usam o prefixo público `@travessia/engine`. O índice autoritativo é [package.json](../../engine/package.json).

| Capacidade | Contrato público | Hoje no Studio | Lacuna / responsável técnico | Autoria a verificar | Consumidor offline a verificar |
|---|---|---|---|---|---|
| Projeto | world v1 do host, scene, workspacePort v1 | workspace, JSON, desfazer, HTML | Studio precisa relacionar documentos especializados | alterar uma receita, desfazer, refazer, reabrir | mesma revisão, seed e referências, zero tráfego |
| Cena, seleção e física | three, rigid-bodies, character-controller, projectiles | hierarquia, gizmo, snap, colisores, disparos, Rapier | Studio precisa de edição coletiva e instâncias | mover grupo, cancelar, duplicar | apoio e colisão no novo local sem mutar documento |
| Terreno | generateWorld, terrain-textures, river-crossing, ribbon-surface | perfil, relevo, caminho, vale, ponte e bacia | Mundo precisa expor mais combinações e limites de bioma | editar seed, amplitude, travessia | comparar alturas, passagem e água |
| Construção | architecture | plataforma e fundação | Arquitetura precisa publicar catálogo com parâmetros, encaixes e cascos associados | configurar parede, piso, teto, rampa e escada | conferir suporte físico em cada união |
| Vegetação, importação | assets, vegetation-catalogue, vegetation-pack | GLB/glTF autocontido, Meshopt, plantas e vento | Assets precisa de metadados uniformes de rig, proveniência, orçamento e revisão | rejeitar dependência externa e preservar cena | verificar bytes usados, escala, colisores e LOD |
| PBR | pbr-surfaces, surfaceRecipe v1, surfacePool | materiais de terreno | Studio precisa de receita vinculável e liberação do pool por objeto | mudar cor, normal e detalhe numa instância | conferir material, custo e isolamento |
| VFX | vfx, compileVfx v1/v2, vfxCatalog, vfxOperators, vfxProperties, createVfx | inspector v1, JSON avulso, prévia encerrada no Play | Studio precisa de grafo v2, curva, alvos, relógio e referências persistentes | criar camadas, comparar e buscar instante por seed | observar lotes reais, sockets, impacto e descarte |
| Mãos | hand-poses, hand-stage, presentation-controls, spell-hands | composição, poses, dedos, máscaras, A/B, catálogo e JSON avulso | Studio precisa associar ao rig da cena | salvar sequência, trocar alvo e reabrir | observar sampler sobre pose real, 1P/3P e liberação |
| Corpo, rosto, ferramentas | humans, garments, facial, body-catalog, body-actions, tool-actions, tool-sweep | preview de corpo, roupa, rosto, ação do ator | Animação precisa expor montagem de arma, ocupação e contato em conjunto | selecionar golpe, trocar postura e apoio | cruzar marcador e varredura em degraus e encosta |
| Ações | actions, actionRegistry, compileAction, actionRuntime, nativeActions | operações de mundo têm outro escopo | Studio precisa declarar fases e portas permitidas | ajustar carga, marcos e interrupção | conferir pedido único por borda, cancelamento sem gasto |
| Atributos | attributes, compileAttributes, attributeSession, attributePort | sem autor genérico | Studio precisa de definições e autorização por alvo | variar custo, condição, modificador e duração | verificar saldo via inspect, sem escrita de HP pelo editor |
| Agentes | agent-brain via raiz, navigation, world-interaction | prova de rota Recast, operações e interações | Comportamento em #244–246, #248–250, sem export behavior nesta base | editar prioridade, memória e percepção | repetir decisão e trajetória em duas anatomias |
| Câmera | graphics, camera-effects, createCameraImpact | perfil de jogo e câmera livre independente | Câmera precisa unificar reação ao suporte e intenções ópticas | mudar FOV, perspectiva e conforto | confrontar corrida, inclinação, impacto e retorno |
| Clima e luz | worldClimate, graphics, environmental-hazards | hora, chuva, tempestade, névoa, HDR | Clima #251 em revisão, composição #116 experimental, evento físico requer consulta de cobertura | configurar região, aviso, intervalo e efeito | validar cobertura, contato e pulso único por tick |
| Áudio | acoustics, operações de mundo | painel e sinais de contato | Áudio precisa de referência de clipe autorizado na timeline | variar posição, evento e perfil | conferir emissão única e atenuação |
| Narrativa | scene-transition, world-interaction, authored-operations e checkpoint-storage via raiz | segmentos, operações, checkpoint, campanhas dos jogos em editor próprio | Narrativa precisa de documento neutro de diálogo, objetivos e câmeras | conectar dois capítulos e reabrir | atravessar, restaurar e verificar efeitos sem repetição |

## Fronteiras de integração

- A shell não importa a engine. O host controla a cena, publica snapshots e valida comandos. O histórico guarda somente dados. A execução recompila pelos contratos públicos. Manter as dependências de build restritas.
- Comportamento deve disponibilizar uma entrada estável de catálogo, validador, leitura das decisões e ciclo de vida por visita. Usar as portas de navegação e ação da série. Não portar uma cópia da série para o Studio.
- Óptica e clima devem anunciar parâmetros e modos efetivamente disponíveis com limites e degradação. Não transformar um shader experimental em opção padrão.
- Para arquitetura, montagem e campanha, solicitar ao módulo responsável um descritor de autor, validador e consumidor por versão. Identificar dependências por ID estável. Nunca aceitar JS em um projeto.
- Rodar os testes do workspace em HTML de produção e as verificações da Divina separadamente. Uma captura de tela, um teste de compilação ou um arquivo serializado não substituem execução.

## Atualização após a auditoria

A #250 entrou na main em a49f463. Agora existem `behavior` e `behavior/navigation`. O Studio deve consumir
`behaviorSchema`, `compileBehavior`, `createBehavior` e `behaviorBatch`. O estado de cada visita pertence ao runtime.
A #253 altera o acompanhamento da câmera e os mesmos arquivos de host. Validar as duas ordens de integração.

## Resultado desta fatia de autoria

Integração cumulativa sobre `59afdc6`, incluindo o suporte físico da câmera (#253) e os perfis de céu (#251).
As linhas acima registram a auditoria de entrada. O [roteiro de uso](README.md) reproduz a cena pelo editor.
Os testes de [contrato](../../tests/studio-authoring.test.mjs) e [navegador](authoring-browser.mjs) verificam comportamentos distintos.

| Área | Documento e consumidor entregues | Prova implementada | Limite atual e próximo contrato |
|---|---|---|---|
| Receitas | `studioRecipes` é um índice opcional do projeto v1. O Studio guarda entradas, vínculos e chaves. Cada motor compila seus próprios dados ao carregar. | Histórico, duplicação, bloqueio de referência ausente e comparação integral do JSON reaberto e exportado. | Máximo de 48 entradas e 48 vínculos. Os rascunhos ficam locais até salvar. Para descoberta automática de novos tipos, os módulos precisam publicar descritores de entradas, versão e encaixe no host. |
| VFX | `compileVfx` v1/v2, paleta pública, camadas, parâmetros, emissividade, curvas por entrada, gradiente, timeline, A/B, seek a partir da semente. `createVfx` e `vfxHands` no player. | Brasa e Poeira, operadores v2, primeira amostra de curva editada na UI, continuidade da instância até o contato, suspensão, repetição e descarte. | O seek recompõe o efeito para a pose atual. Uma receita pode usar vários sockets de um rig, e vincular-se a vários objetos. Falta um contrato de resolução simultânea entre rigs distintos e texturas externas. |
| Mãos e corpo | Sampler no jogador e em atores. Corpo inteiro dentro do workspace para sequências sem adereços. | Editar, salvar e reabrir o gesto. Salvar postura e vincular ao mesmo humano. | Ações com assento, objeto ou deslocamento exigem portas de ocupação e apoio. Faltam timeline comum com áudio e arma, editor de rig e IK de criaturas. |
| Ações e atributos | `compileAction` gera preparação, saída e marcador. A sessão de atributos autoriza gasto e modificador. A ferramenta chama o impulso físico e áudio de empurrão aceito. | Soltar antes do marco não custa. Verificar lançamento único, saldo, recarga e expiração. No jogo, Q gasta sete unidades e F modifica a velocidade para 24 m/s. | Dois modelos, um recurso, uma força e um modificador. Não há editor livre de subações, estados e combate com espada. |
| Comportamento | `behaviorBatch` resolve repouso e alerta de atores estacionários por visão, visibilidade, memória e prioridade. | Dois atores com a mesma receita e decisões independentes. O HUD do jogo exibe estado, modo e capacidade. | A próxima etapa requer ligação entre navegação, locomoção física e ações de criaturas. Patrulha, perseguição e múltiplas anatomias continuam abertas. |
| Mundo e PBR | Conjuntos de entidades, grade, cópias, encaixes, materiais compartilhados do pool, construção via `planArchitecture` e `buildArchitecture`. | Copiar e desfazer, conferir casco e encaixe, vincular pedra à parede e ao bloco. | Instâncias mantêm transformações próprias. O host usa disco e faixa de altura para a consulta de projéteis contra caixas. Falta edição coletiva pelo gizmo e propagação estrutural de prefabs. |
| Câmera e ambiente | Câmera jogável da main. Perfis opcionais de nuvem, luz, névoa e descarga física com raios de cobertura, aviso, VFX e consumo autorizado. | Relevo, FOV, tempestade e escala das nuvens na UI. Cobertura e consumo em teste de sessão. [Prova de encosta](../../tools/studio-camera-slope-browser.mjs) separada. | Sem controle experimental de foco, abertura ou motion blur. O evento atinge o recurso do jogador. Múltiplos alvos, áudio dedicado e dano de combate continuam abertos. |
| Assets e narrativa | Permanecem os importadores, áudio espacial, operações, regiões e checkpoints nativos. | A regressão do workspace testa recusa de ativo ausente e retorno dos editores. | Ainda faltam proveniência comum para IA e importados, versões de assets, catálogo autorizado de clipes, diálogos e campanha genérica entre capítulos. |

O cenário de navegador começa com três entidades de referência em um documento v1. Todas as alterações de receitas, clima, construção, terreno, custo e câmera passam pela interface. A prova abre o HTML publicado em outro contexto offline. Verifica fatos do player, ausência de rede, erros de página e integridade do documento. A equivalência de resultados físicos não garante igualdade de pixels ou contagens transitórias de partículas em instantes diferentes.

### Revisão que continua necessária

- Avaliar visualmente as capturas do jogador, o contraste, foco por teclado, rótulos e redução de movimento nas telas especializadas.
- Medir tempo de quadro e memória em GPU real com diversos atores e chuva. O contador de descartes expõe saturação do pool. O teste de software local não estabelece orçamento de GPU.
- Executar o build completo e a regressão da Divina. A prova local do Studio usa a entrada real com modelos e física, sem embutir campanhas e falas. A execução automática de produção deve usar o empacotador normal.

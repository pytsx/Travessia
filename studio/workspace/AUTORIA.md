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

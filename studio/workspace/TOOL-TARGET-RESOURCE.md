# Recurso autorizado de um objeto dinâmico (P2 / #140)

O Studio já compõe Q (carregar/lançar) e F (ferramenta física) pelo `actionRegistry`, `compileAction` e `actionRuntime`; o host usa `attributeSession` e `attributePort` para custo e modificador do jogador. Não existem HP, sistema de dano ou progressão de criaturas neste host. A extensão é somente um recurso independente de **um alvo dinâmico** (por exemplo, bateria de um objeto carregado ou carga de manutenção de uma máquina).

## Autoria e execução

Em Ação e atributos, selecione o gesto, efeito e corpo dinâmico sólido. Marque **Consumir recurso do objeto ao aceitar ferramenta**, informe saldo inicial e consumo por contato. A receita passa a ser v2 com `toolCharge:{initial,cost}`; a v1 continua com as mesmas chaves, versão, comportamento e editor pré-existente ao desmarcar. A dimensão/unidade é a do recurso já definido, mas o saldo pertence a outra entidade (`entity-<id estável>`) na **mesma** sessão de atributos, sem compartilhamento com o jogador. O alvo e saldo inicial/custo são validados; um alvo ausente, decorativo, não dinâmico, saldo/custo inválido ou chave extra são rejeitados antes do histórico. Não é um formulário arbitrário de efeitos.

No marcador F:
- Reconfirma identidade e residência do alvo e saldo disponível; há capacidade no ledger para reserva, liquidação/liberação e modificador legado.
- Reserva durante a chamada síncrona pela porta de atributos, com token derivado do marcador e autorização exata de entidade, recurso e quantia. Não há reserva antes do marcador, nem operações de outra origem sobre o saldo do objeto.
- Executa o mesmo `canPush`, alcance, LOS e `contextualPush` do host original (extração literal `commitPerformanceToolPush`), preservando áudio legado.
- Se o host recusa ou falha antes do aceite físico, libera a reserva e não ativa a recarga/modificador. Se aceita, liquida a reserva e mantém o modificador/cooldown original. Nenhum novo impulso ou gasto quando saldo insuficiente, durante ação ativa, por repetição do marcador, alvo indisponível ou cancelamento prévio.
- O efeito físico e a liquidação pertencem à mesma chamada síncrona; não há transação reversível entre motores. A reserva e o orçamento garantem a liquidação no contrato normal de atributos. O port físico deve retornar verdade somente após aceite e não lançar depois de um efeito aceito. Se uma liquidação inesperadamente falhar após efeito físico, o host tenta liberar a reserva, registra **falha de liquidação após impulso aceito** e desabilita nova ação na visita; não alega que o impulso foi revertido. Uma falha ao liberar reserva também fecha a capacidade. Não existe retry de impulso.
- O diagnóstico de performance existente mostra o saldo real do alvo disponível; alvo ausente/não residente mostra indisponível em vez de saldo obsoleto. O saldo pertence à visita de Play e volta ao inicial na próxima visita; o documento autorado mantém somente configuração. Não se promete transferência do saldo entre cenas, nem checkpoint persistente de recurso em jogo. Publicação limpa que oculta diagnósticos continuará ocultando este diagnóstico; um widget de HUD autorado para a entidade é uma extensão separada.

## Evidência e limites

Base `182620d`; apenas código local privado. 24/24 testes focados CPU com Rapier/engine reais: esfera id7 e bloco dinâmico id28, cada uma com dois impulsos aceitos (deslocamento físico real, recurso do alvo 20→10→0, reservas zeradas, recurso jogador permanece 100; lançamento normal separado gasta 10). Mesmo primeiro impulso e modificador em A/B v1/v2, posição nativa exatamente idêntica. Cancelamento antes do marcador, parede real, alcance perdido após início, falha de port antes do commit, indisponibilidade tardia, limite ledger, repetição/borda simultânea e reset sem resíduo. Reabrir/undo/redo JSON e rejeições atômicas. A sessão real do Studio não tem uma operação suportada de remoção arbitrária em Play; remoção da entidade referenciada é invalidada antes da autoria. A perda de disponibilidade durante o marcador é testada pelo port que lê o colisor real.

```sh
node --import ./tools/test-physics.mjs --test --test-concurrency=1 tests/studio-tool-target-resource.test.mjs tests/studio-authoring.test.mjs tests/attributes-runtime.test.mjs
```

A prova nativa pelo Studio comum do checkpoint de código `cb890f0` terminou com exit 0, SHA256 HTML Studio `6fbc1127a0fd9ea53a4b97e22465aed8a0fe351f34df9fda6a6f6e1ec714270f`. Usou payloads locais anteriores de Divina/Titanic (não exercitados), sem hooks de simulação. Importou bloco dinâmico ID7, editou formulário v2 saldo20/custo10, rejeitou custo0, undo/redo/reabriu JSON exatamente. F+Tab confiáveis antes do marcador cancelaram sem impulso aceito, mantendo saldo20 do objeto, saldo100 do jogador, velocidade18 e nenhuma emissão. Dois F reais com repetição held e recarga original debitaram 20→10→0, velocidade24 e exatamente duas emissões pelo **cue local não musical de push já existente**, disparado somente após aceite físico; a terceira solicitação, após expiração verdadeira do modificador, negada com saldo0, jogador100, 18m/s, recarga0 e cue permanecendo2. Screenshot antes/depois mostra o bloco afastar-se no mesmo ponto do jogador (X0/Z7); a evidência métrica de posição e ausência de novo impulso está nos testes CPU, não em estimativa de distância pelo print.

Uma visita v1 do mesmo bloco comprovou F real/24m/s e nenhum saldo de alvo no diagnóstico, com JSON v1 exato. Um documento **distinto** com esfera real ID7 foi importado e salvo na interface; o HTML exportado offline repetiu 20→10→0, F duas vezes, segundo com aproximação W confiável e posição resolvida, dois cues físicos e terceira recusa sem renovar boost. A esfera pode continuar rolando após impulso anterior: não se alega imobilidade quando o terceiro pedido foi negado. JSON autorado não foi alterado durante as visitas. Zero erros GL/JS e zero requisições HTTP. Receipts e PNGs em `dist/tool-target-resource-proof`. O Chrome usou o sink WebAudio nativo silencioso existente para a contagem de emissões, sem alegar saída física de alto-falante.

```sh
node tools/build-studio.mjs
CHROME_BIN=/path/to/chromium node studio/workspace/tool-target-resource-browser.mjs
```

Sem modificação de Divina, HP/dano, física, motor de ações, operações, VFX/eventos de apresentação, saves reais, streaming ou runtime novo. Não publicado ou integrado; sem CI geral.

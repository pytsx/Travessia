# Proficiência permanente por derrotas

O modo normal usa a proficiência por derrotas, sem parâmetro de URL. Saves normais mantêm as mesmas chaves e migram o perfil em memória ao carregar. A URL antiga `?mastery=defeats` continua isolada exclusivamente para reabrir os dados do protótipo, sem misturar perfis. O motor aceita por configuração `mastery.stepsPerRank`, `mastery.thresholds` e `mastery.window`. O conteúdo da Divina escolhe as quantidades, não o motor.

| Estágio | Derrotas válidas para atingir a partir do anterior | Acumuladas desde I.1 | Coreografia |
|---|---:|---:|---|
| I.1 | desbloqueio | 0 | I |
| I.2 | 8 | 8 | I |
| I.3 | 8 | 16 | I |
| II.1 | 8 | 24 | II (vinheta) |
| II.2 | 24 | 48 | II |
| II.3 | 24 | 72 | II |
| III.1 | 24 | 96 | III (vinheta) |
| III.2 | 24 | 120 | III |
| III.3 | 24 | 144 | III |

Os 8/24 eram os intervalos de prática válida entre ranks; agora são cada intervalo de subnível. Os dois intervalos finais de 24 são provisórios explícitos. A janela de atribuição de 12 s também é configurável. Um inimigo realmente derrotado pelo jogador concede um crédito ao último dom útil e pago no combate (inclusive cura/proteção real próximos a um inimigo, seguida de finalização pela espada). Miss/cooldown, ritual, espera, aliados, veneno recebido e poder gratuito da vinheta não conferem proficiência. Em área, cada inimigo distinto morto vale um ponto; não cada hit. O evento de derrota decorre da transição autoritativa HP>0→HP=0 e usa identidade de ator; alvos fixos/checkpoints têm chave durável. Estado transitório de atribuição não sobrevive reload/troca de visita. Isso é idempotência do runtime, não um sistema antitrapaça/servidor.

Saves existentes: rank principal preservado em subnível 1; legado de prática parcial armazenado como `legacyCredit`, diferente de `defeats`, e usado somente até o próximo patamar; pontos, recompensas, ranks, desbloqueios e custo anteriores mantidos. Não calcula mortes retroativas. A migração usa os dados originais do jogador e grava no próximo checkpoint normal, sem rebaixar ranks nem alterar outros perfis. O teste browser abre um save legado conhecido pela UI e confirma reload. Conjuração captura rank/sublevel aceitos, mesmo se outro efeito no mesmo tick promove o dom. Cada subnível notifica um toast e brilho pequeno (sem movimento se desabilitado) com cue original; só os ranks II/III acionam a vinheta existente. No Brasa os nove tamanhos visuais provisórios usam escala monotônica 1/1.15/1.30/1.40/1.50/1.60/1.70/1.80/1.90, inclusive na transição de coreografia, sem alterar dano, custo, recarga ou colisão. Nenhum modo novo de conjuração foi criado.

## Reproduzir

- `node --import ./tools/test-physics.mjs --test tests/defeat-mastery.test.mjs games/divina-comedia/tests/defeat-mastery.test.mjs`
- `node --import ./tools/test-physics.mjs --test games/divina-comedia/tests/travessia.test.mjs` executa os três percursos autênticos de oito regiões; a comparação diagnóstica legada (somente teste) usa `LEGACY_PRACTICE=1`.
- `node tools/build.mjs --test divina-comedia` seguido de `CHROME_BIN=<Chrome> node games/divina-comedia/tests/defeat-mastery-browser.mjs` prova uma derrota real no limite de subnível (toast sem pausa) e outra no limite major (vinheta real). Fixtures posicionam NPCs/residente e estado imediatamente anterior ao patamar, sem injetar a concessão. A progressão completa de nove patamares é provada nos testes determinísticos.

O teste E2E oficial também comprova os dois impulsos e release real da vinheta em duas câmeras; a derrota que concede o rank é de um residente distinto dos dois sobreviventes usados para provar as repulsões. Nenhum dano adicional por subnível ou progressão de tutorial alterado.

# Atributos por entidade · v1

Opt-in por `@travessia/engine/attributes`. Base auditada em 27/12/2026, main
`0b30592428aba7425503ca48a9717fe863bd484d`. Revisões lidas, sem modificações,
#207 `95731e8e` e #208 `a2351efe`. A porta pública observada no compositor é
`host.request({token,port,version,marker,inputs,...}) === true`. O token leva sessão,
ator, borda e marcador. O host verifica o pedido e vincula IDs estáveis por visita.
Uma referência viva de ator, um ID numérico de createWorld ou um evento de VFX
jamais autoriza uma operação. O módulo funciona sem essas PRs.

| Decisão | Fronteira auditada | Uso |
| --- | --- | --- |
| Reusar | core.js · createWorld, fixedStep | Um passo por tick, pausa do mundo, descarte por visita. |
| Reusar | physics.js · clamp, checkpoint-storage.js · checkpointStorage e checkpointJSON | Limites e codec em namespace próprio, sem tocar no legado. |
| Reusar | combat-effects.js · combatEffects, changeHealth | Dano, cura, janelas, tags, combos, impulso e deduplicação por alvo da ação permanecem ali. |
| Adaptar | contacts.js · castDisc, projectile-runtime.js · projectileRuntime, envelopes de contato | Depois da resolução física e da decisão do host, mapear intenção em operação estável. Nenhuma segunda varredura. |
| Adaptar | character-controller.js · characterWorld.step | O consumidor combina a velocidade efetiva com a intenção e envia o deslocamento desejado à cápsula. |
| Extrair | Estado temporário além dos setters de status e recurso de combatEffects | Composição, resistência fracionária, reservas, identidade persistível e expiração em ticks. Sem dependência de objeto vivo. |
| Manter no host | periodic-effects.js · periodicEffects e Divina/creatures.js | Veneno só após acceptedDamage, tempo em segundos, uma instância renovável por objeto. A recuperação neutra usa múltiplos inteiros do intervalo na duração do modificador. Não simular dano aceito para iniciar uma recuperação. |
| Manter no host | abilities.js · AbilityBook.castTracked, mastery.js, items.js, Loadout | Custo, cooldown, proficiência, prática, inventário, recompensa e crédito. |
| Manter no host | Divina/jogo.js, dons.js, combat.js, memoria.js | HP do jogador/NPC, mana, IA, regras de dano, alcance, LOS, reação, controles, morte e bytes de save. |

## Receita

`compileAttributes({version:1,attributes:[...],effects:[...]})` copia, valida e congela
recursivamente. Serializar apenas `plan.recipe`. O plano contém índices de leitura.
JSON plano em memória, sem extensões, acessores, avaliação ou resolução de caminhos.
IDs ASCII com letra inicial e até 48 caracteres, incluindo dígitos, hífen e sublinhado.
Máximo de 32 atributos, 64 efeitos, 4096 nós e profundidade 8.

- Todo atributo tem id, type e base. number e resource exigem min, max, unit,
  round (none, nearest, ceil ou floor). Valores finitos de módulo até um milhão.
  Com arredondamento, limites e valores armazenados são inteiros. resource exige
  current e regulation (manual ou periodic, que também aceita recuperação explícita).
  A reserva reduz o disponível. O débito efetivo ocorre na confirmação.
- flag tem base booleana e state admite uma lista values de 1 a 16 IDs.
  Todo tipo exceto resource declara override booleano. Uma substituição exige
  esta capacidade e autorização do host.
- Cada efeito define id, category, delay, duration, intensity em (0,1], stack e
  um modifier com attribute e op. delay 0–36000, duration 1–36000 ticks.
  unique recusa repetição, renew conserva a instância e reinicia a fase, replace
  troca a instância, stack exige cap de 2 a 8. Escopo por alvo e ID de efeito.
- add e multiply usam value. Intensidade efetiva = intensidade × (1 − resistência).
  A multiplicação interpola a partir de 1. clamp usa min/max e override usa value.
  Estes dois são binários. Ordem fixa por fase (adição, multiplicação, clamp,
  substituição), ID do efeito e ID da operação, comparação ordinal. A última
  substituição vence. Arredondamento e limites absolutos fecham o cálculo.
- recover aceita value positivo e interval inteiro, até 64 pulsos, primeiro em
  início + intervalo, último no máximo no fim. Exclusivo de recurso periodic.
  Atributos comuns têm modificadores em [início, fim). Origem e alvo pertencem
  ao pedido da sessão. resistance referencia number em [0,1], immunity referencia
  flag e when tem attribute, op (eq/ne ou lt/gte numéricos) e value tipado.
  O compilador rejeita referências ausentes e ciclos, incluindo dependências indiretas.

Revisar em ordem contrato → runtime e portas → pilotos e laboratório → adoção.
Prova desta etapa com `node --test tests/attributes-contract.test.mjs`.

## Execução e autoridade

O host cria `attributeSession(recipe,{session,authorize,checkpoint?})`, chama
`register(id, valoresIniciais?)` e instala o serviço em `createWorld([service,...])`.
O tick de simulação segue exclusivamente o passo fixo do mundo, sem acumular
tempo real. Não vincular dois mundos à mesma sessão. Um callback duplicado do
mesmo tick é ignorado. Capture o estado depois de avançar o mundo ou entre passos.

Cada `service.request` recebe exatamente session, operation (token ASCII de até
192 caracteres), origin (canal), source e target (entidades registradas), kind e
os campos da linha correspondente. O host gera um token por borda/contato, preserva
esse ID em callbacks repetidos e só entrega a porta vinculada ao consumidor.
Não gerar um ID por frame de tecla pressionada.

| kind | Mais campos | Semântica |
| --- | --- | --- |
| reserve | attribute, amount, duration | Reserva até o tick atual + duração. A operação identifica a reserva. |
| settle / release | reservation | Confirma uma vez ou devolve disponibilidade. Exige o mesmo source e target. |
| consume / recover | attribute, amount | Valor positivo. Falta de saldo disponível rejeita o débito inteiro. Recuperação satura no teto. |
| set | attribute, value | Altera current de atributo com override explícito, respeitando o tipo. |
| apply | effect | Aceita uma definição da receita, devolve instance, início e fim. |
| cancel | instance | Remove imediatamente o modificador ou pulsos futuros. |

`attributePort(service, resolve)` expõe apenas request → booleano. resolve é do
host e deve autenticar a entrada, conferir vínculo, versão e marcador, mapear
a operação e recusar origens não reconhecidas. `authorize(request,{tick,phase})`
é obrigatório, puro, síncrono e deve devolver exatamente true. Verificar no host
o emissor, o alvo, alcance, LOS, custo e permissões por efeito. Exceção, promessa
ou reentrada falham fechadas. As fases são request, start (início adiado) e pulse.
Resistência fracionária é amostrada na admissão. Imunidade, resistência total,
condição e autorização são revistas no início adiado e em cada pulso. Recusa
nessas fases cancela o restante. Para retirada imediata o host usa cancel ou discard.
O serviço não autentica pacotes de rede nem decide regras de combate.

O resultado imutável inclui tick, origem, atributos, status e motivo. Uma negação
é devolvida sem escrita, inclusive no histórico. O host encerra bordas negadas.
O histórico de 128 commits é somente informativo. A identidade dos commits fica
retida até fechar a sessão, inclusive após expiração e descarte. Quotas fechadas
de 4096 operações, 4096 identidades de entidade por visita, 50 entidades simultâneas,
16 efeitos e 8 reservas por alvo. Ao atingir a quota de operações, encerrar a visita
ou restaurar o estado durável em nova sessão com novo ID e invalidar portas antigas.
Reservas e efeitos continuam sujeitos aos prazos. Para saldos exatos use unidades
inteiras. Valores sem arredondamento usam o Number do host.

- Pausar mundo e serviço impede avanço e commits. Retomar ambos não compensa
  tempo de parede. Em morte/remoção chamar discard(id), que elimina também
  pendências originadas nessa entidade e impede reuso do ID. Para reset ou troca
  de cena, world.dispose() libera a sessão. Criar outra com ID inédito.
- `previewAttributes(recipe,{entities:[{id,values?}],requests,ticks})` usa um
  mundo temporário sem acesso ao host. As solicitações iniciais recebem o escopo
  preview. Não há ponte de eventos para o jogo nem exportação de checkpoint.
- `attributeCheckpoint(recipe,{app,revision,session,storage})` usa checkpointStorage
  com schema attributes e versão 1. Gravar service.checkpoint() com expectedSerial
  e reabrir a última revisão validada em sessão nova do mesmo ID, depois de fechar
  a anterior. Reassociar os IDs aos atores legítimos no host. O codec verifica
  cotas, identidades, fundos, tipos, validade temporal e definição. Não reproduz
  operações anteriores nem grava ao ler. O checksum detecta corrupção acidental.
  Rejeitar rollback externo é responsabilidade do host. Sem gravação por padrão.
- Para nova revisão de conteúdo, migrateAttributeCheckpoint(antiga,nova,session,payload)
  admite apenas adições, valida antes e depois em memória e conserva o tick e o
  histórico de IDs. Gravar em outra revisão só após validar. Versões desconhecidas,
  alterações de regra e remoções exigem uma migração explícita futura.

Provas com `node --test tests/attributes-*.test.mjs`.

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

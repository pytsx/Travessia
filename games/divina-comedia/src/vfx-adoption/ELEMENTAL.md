# Geada, Raio e Véu — adoção da fábrica v2

Os três arquivos JSON são a exportação literal da paleta C de
`experiments/vfx/palette.js`: nenhum shader, batch ou algoritmo de partículas
do jogo. O adaptador compila uma vez. A onda usa o raio recebido do evento
real (7/8/9 m ou 11/12/13 m pesado), e a proteção segue o prazo autorizado
(3/4/5 s ou +2 s pesado). Repouso usa somente os núcleos discretos da mesma
paleta; carga e soltura leem o relógio da pose/cast existente; não há nova
animação, custo, dano, colisão, efeito de atributo ou relógio de gameplay.

## Contrato do integrador

- Reutilizar uma fábrica mundial compartilhada com `height(x,z)` nativo e
  uma de overlay. O adaptador **não** cria ou atualiza a fábrica.
- `begin(g.time)`, `sampleHands(actor,{state,sockets,first,kind,level,heavy})`
  após pose nativa e `vfxHands.update(state)`; respeitar o `rankReleaseActor`
  e relógio de apresentação da vinheta. Retorno true substitui por completo
  o ramo antigo deste poder, inclusive repouso; não desenhar outro glow.
  O host mantém a luz dedicada existente, sem instanciar luz adicional.
- `nova(payload)` recebe a onda de Geada real, antes do antigo drawNova.
  Retorna false para Vendaval/outras ondas. Quando o host fornece o metadado aceito `.presentation={kind,rank,sublevel,heavy,source}`, o adaptador exige correspondência de família e usa rank/sublevel/heavy como canais visuais; um metadado inválido não recorre à classificação por cor. `release(rawSparks,player)`
  e `contact(rawSparks,player,time)` recebem a referência original antes
  de eventual remapeamento de `contact.target`. True substitui o pulso e
  partículas legados desse evento. Outros tipos permanecem com seus donos.
- Para cada link real, `sampleLink(link,projectedPalm,time)`. O primeiro
  feixe parte da palma projetada; as continuações preservam `link.origin`
  e `targetId` da cadeia real. Não procurar alvo ou aplicar dano visual.
  `sampleWard(player,eye,time)` segue o corpo e o prazo real. Não desenhar
  anéis antigos no caso adotado. `end()` encerra links removidos/expirados.
- `contact` cobre absorção do Véu e reflexão retornada (incluindo fim do
  mesmo projétil). Parry de espada, ruptura Brasa+Geada, inimigos, riscos de
  cenário e seu voo têm donos distintos; classificação sem inferir só pela cor.
- Chamar `rebaseZ(offset)` para os vínculos próprios e `fx.rebase` uma
  vez por fábrica pelo integrador. `reset/dispose` libera apenas os handles
  próprios; não resetar outros poderes que compartilham a fábrica.
- Atualizar cada factory uma vez no final do quadro, com o relógio visual
  existente. O modo congelado/cancelado deve seguir o host. Não criar efeitos
  de gameplay no preview/scrub. Negação de orçamento não cai no renderer antigo.

## Prova focada
6 testes Node com Game real: 18 pares A/B (3 famílias × 3 ranks × tap/hold
com entrada nativa 95 ticks), mana vazia, recarga, sem alvo, cadeia4 com IDs
reais, onda por raio, ausência de âncoras perdidas, intercepto e retorno
nativo, liberação ganha pelo marcador uma vez, sem custo, rebase e expiração,
isolamento do reset em fábrica compartilhada. As autoridades A/B coincidem.
Ainda é candidato isolado até integração no renderer e prova real Chromium.

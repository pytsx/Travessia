# VFX de operação aceita — contrato puro de biblioteca

Complementa a cue sonora de operação do Studio. Um objeto de checkpoint
ou outro alvo autorado já possui identidade estável e autoridade. O
efeito não cria o estado, não autoriza a ação e não muda o objetivo.

## Dados e orçamento

O catálogo existente de receitas VFX e o registro `studioRecipes.links`
ganham uma variante opcional de alvo:

```json
{"key":"confirmar","target":"operation:target-1","anchor":"root","loop":false}
```

- O sufixo corresponde ao ID do alvo na autoria de operações validada,
  não ao ID de entidade ou asset, nem ao nome do efeito. Remover ou renomear
  um alvo/receita ainda referenciado falha na validação/histórico.
- Somente uma receita VFX compilada pela biblioteca real. Ponto de mundo
  `root`, sem repetição ou sockets externos. O factory continua validando
  os operadores, textura indisponível, limites e orçamento existentes.
  Nenhuma ampliação de shader, pools ou runtime.
- O mesmo teto de oito vínculos VFX por cena inclui vínculos normais,
  impacto e a nova variante. Duplicata de chave/alvo continua recusada.
  Mais de uma receita explicitamente ligada ao mesmo alvo é possível,
  respeitando o orçamento; cada vínculo emite uma vez. Outros tipos de
  receita não podem ser ligados a esse target.
- A biblioteca retorna `operationBindings` somente se presente; os
  vínculos de evento ficam **fora dos slots normais de autoplay**.
  As definições antigas de receita e a forma do documento v1 permanecem.
- `operationVfxTargets` é a projeção de escolhas legitimamente autoradas;
  futura UI deve usar a mesma projeção, nunca aceitar texto de script
  ou sintetizar uma lista de eventos.

## Roteamento e autoridade

A mesma instância de `operationPresentation` da cue sonora ({#323})
projeta os eventos comprometidos do `authoredOperations`, uma vez por
visita, com ID do alvo, token/tick e posição realmente resolvida. Não há
leitura de HUD, teclado, animação ou estado de apresentação. Ausência de
receipt, started/cancelled/ended, LOS negada, host recusado, input repetido
ou preview isolado não produzem cue.

`operationVfxRouter` é uma pequena guarda de entrega por visita: recebe
a projeção já autorizada, resolve as chaves existentes ligadas àquele
alvo, retorna ponto real e identidade bounded do evento. Uma referência
retida ao receipt não pode ser reenviada depois que o efeito termina.
A factory já deduplica por ID enquanto o efeito está vivo; o router não
aloca geometria nem calcula física. Sem outro relógio ou pool.

Montagem coordenada no host existente: `studioInteractions.collect` já recebe o
fato aceito; a integração estende sua entrega com o mesmo receipt quando houver
vínculo VFX. `studioPlayer` encaminha ao host existente, que já tem
`view.signal(key,position)` usado pelo evento ambiental. A única
instância de `createVfx` em `authoring/playback.js` inclui
`operationBindings` no seu critério de alocação somente durante
Play e aceita identidade de evento ao sinalizar. Esses links não
entram no loop normal de slots. `viewport.beginPlayer/endPlayer` já reiniciam o playback e
seus recursos; router por visita usa esse mesmo ciclo de vida.
O editor expõe os alvos de operação no seletor VFX e persiste
o vínculo no histórico existente, sem painel paralelo.

## Prova CPU

29/29 focados passaram, incluindo biblioteca/autoria legadas, catálogo
de efeitos, runtime de factory e apresentação de operações. A prova
usa o resolver real `authoredOperations` e a factory real `createVfx`
sobre uma Scene Three.js: nenhuma alocação por autoplay, LOS negada,
cancelamento e recusa de host não geram cue; commit real no marker
gera uma vez no ponto da entidade, produz draw call; identidade
deduplica enquanto viva, o router impede replay depois da expiração;
recursos retirados ao dispose. Histórico e orçamento compartilhado
recusam alterações inválidas antes de admissão.

Prova equivalente no host existente com KCC/Rapier, world e playback
reais: cue sonora e VFX compartilham receipt, sem autoplay, parede
e cancelamento não emitem, um efeito ativo, expiração e sem replay,
nova visita independente; documento intacto.

**Prova Chrome de produção/export offline aprovada.** UI excluiu
receita de socket externo para operação; vínculo root one-shot
autorado, save/reopen exato e remoção de alvo vinculado recusada.
Parede committed0/VFX0; claim cancelado cancelled1/committed0/VFX0.
Editor committed1/VFX1 no tick83 e export committed1/VFX1 no tick99,
mesmo alvo x0/z5,4, mesma geometria procedural visível antes/depois;
E repetido/retido e E após expiração não repetem o efeito.
0 GL/JS/HTTP. Teste oficial passa a integrar o workflow existente
de autoria sem remover gates. A cena é uma prova de capacidade, não
uma alegação de acabamento de jogo. Nenhuma alteração da Divina,
Vigília, motor VFX ou regra de combate.

# Autoria declarativa de interações e objetivos (primeira fatia #140)

A receita JSON v1 é apenas configuração: ID estável, alvos referenciando entidades existentes e IDs de ações autorizados pelo host, marcadores X/Z e uma lista de objetivos com sucessor único. Identidades, labels, limites, capacidades, referências inexistentes, ciclos e objetivos desconectados são rejeitados. O host fornece catálogo validado de ações, entidades e limites de mundo. O autor não define código, tempo de física, efeito, dano, recompensa, flags ou autoridade. A v1 admite um alvo por entidade e uma sequência acíclica; composição mais ampla depende de necessidade real. A validação produz cópia congelada, exportável como JSON.

Exemplo:
```json
{"version":1,"id":"observational-visit","initial":"activate","targets":[{"id":"checkpoint","entityId":2,"actionId":"checkpoint-switch","label":"Ativar checkpoint"}],"markers":[{"id":"arrival","x":2.4,"z":9,"radius":0.5,"label":"Chegar ao marco"}],"objectives":[{"id":"activate","kind":"interaction","targetId":"checkpoint","next":"arrive"},{"id":"arrive","kind":"reach","markerId":"arrival","next":null}]}
```

`authoredOperations(recipe,{actions,entities,bounds,visit,sourceId,host})` usa **o mesmo** `worldInteractions` e `createObjectiveRun`; não duplica relógio, input, navegação, física, renderizador ou progresso. O host fornece `actor/position/authorize/visible/commit/canReach`. A posição vem do corpo/objeto real, a exclusividade e o instante de commit continuam no resolver; o host autoriza e executa uma única ação. Só o resultado `true` do handler registra o fato de objetivo. Eventos de apresentação, foco, animação, pedido tentado e rejeição não fazem progresso. Uma conclusão consome um fato; fatos antecipados são limitados pela quantidade de objetivos relacionados. O marcador de objetivo atual é informação imutável para a camada visual; distância no plano e autorização de alcance real são necessárias (o host decide apoio, condição e/ou desnível). Nenhum progresso reavalia a história de jogo.

`status`, estado de switch, poses, fatos aceitos e sessão de objetivos são runtime descartável, nunca integram a receita autorada. Novo preview cria nova visita. A v1 não restaura estado dinâmico do editor nem inventa um formato de save; a integração poderá usar o checkpoint neutro existente em uma etapa separada, só para o que o host realmente persiste.

Provas focadas: o teste usa o Studio existente via makeWorld/simulate/characterController, Rapier real, caminhada nativa por KCC, caixa física por contextualPush e checkpoint switch legítimo de estado do host; LOS de uma parede física, cancelamento, autoridade recusada e commit rejeitado nunca progridem. Atingir o marco só conclui quando o host aceita o contato/apoio; nenhum objeto autorado muda. Limitar a fila visual a um evento não perde objetivo. Não é prova de UI/autoria publicada.

## Integração do Studio (64 m residente)
1. Campo opcional `operations` no documento Studio, validar contra entidades e catálogo de ações do host; documento antigo sem a chave usa exatamente o comportamento atual. Seleção no editor de entidade + ação e labels, marcadores numericamente configuráveis/posicionáveis, objetivo de interação/alcance, encadeamento sem código; mínimo editor sem duplicar viewport.
2. No modo Play, sessão sobre as mesmas portas do player/simulação: push existente e novo checkpoint switch somente em alvo compatível (entidade válida, pose real, ação aceita e estado de sessão uma vez). A autoridade do switch reside no host do Studio, não em evento visual. Reutilizar E e prompt do resolver existente; sem integração de receita mantém push legado.
3. HUD de objetivo atual/progresso e marcador reutilizável da engine (arte simples, sem autoridade). Na saída, descartar runtime, restaurar estado visual, não alterar doc/undo/objetos.
4. Fluxo reutiliza a serialização/validação do editor e HTML offline existente. Teste real autorar/preview, negar atrás de parede, ativar, completar alcance, sair, salvar/reabrir, publicar e jogar offline com o mesmo documento; prova de regressão do push e editor original. Campo 256 m permanece estático: operações são recusadas com mensagem, sem apagar receita. Documento antigo sem operações mantém push original. A prova Chromium usa controles reais sem hooks de teste; aceita estado do host, não evento isolado.

## V2 opt-in: permanência contínua em uma zona

Uma etapa `hold` acrescenta uma condição temporal ao mesmo percurso
de objetivos; não constitui nova ação ou sistema de efeitos:

```json
{"version":2,"id":"extract","initial":"hold-zone","targets":[],"markers":[{"id":"zone","x":0,"z":7,"radius":1,"label":"Manter posição"}],"objectives":[{"id":"hold-zone","kind":"hold","markerId":"zone","durationTicks":120,"next":null}]}
```

A versão 2 contém pelo menos uma etapa dessa família. Receitas v1
continuam com o mesmo schema, resolução e serialização. A autoria mantém
os IDs existentes, promove para v2 ao adicionar a primeira permanência
e volta a v1 ao remover a última. A duração é um inteiro 1–36.000 ticks
(de 1/60 s a 10 min na frequência fixa do Studio). Não é tempo de
relógio de parede. O runtime reutiliza o **Channel** já empregado em
`games/divina-comedia/src/provas.js` nas provas de defesa, mira e
concentração contínua, em unidades inteiras para a fronteira exata do
tick. Essas provas da Divina preservam regras próprias, efeitos,
durações e saves; não são migradas neste recorte.

O jogador precisa estar dentro do raio e passar no **mesmo**
`host.canReach` do objetivo de alcance em todos os ticks consecutivos.
Perda de alcance, ator ausente, perda de apoio/autoridade negada faz o
Channel voltar a zero. Um intervalo sem ticks não acumula progresso; o
Studio já interrompe passos do jogador enquanto o setor físico não está
residente. O host não deve emitir ticks elegíveis sem apoio/residência.
Apenas a etapa ativa conta; outra etapa, nova visita ou sessão começa
de zero. A conclusão de uma etapa não inventa uma ação aceita, não
concede recompensa e não muda o documento ou a autoridade física.

`status().hold` está presente somente na etapa ativa desse tipo:
`{elapsedTicks,durationTicks,fraction}`, congelado e somente leitura.
O marcador mantém o mesmo contrato anterior. O compositor/HUD pode
usar `fraction * 100` como valor percentual declarativo, sem efetuar
transições. A sessão ainda é volátil; save/reopen da autoria não é save
do progresso da partida.

Aplicação real possível no documento neutro ESTAÇÃO 07: após confirmar o
retransmissor (switch aceito), exigir que o jogador permaneça 2 s na área
de extração antes de terminar, em vez de concluir só ao entrar. A nova
etapa pode ser adicionada sem escrever código de jogo. A fixture nativa
do teste `studio-objective-progression.test.mjs` demonstra exatamente
essa sequência por commit do switch no host existente, KCC e Rapier
reais, salto e saída/reentrada físicos, rejeição explícita do host,
119/120 ticks sem conclusão e 120/120 com conclusão. A fixture não
altera o projeto ESTAÇÃO 07 existente. A prova de UI/export permanece
uma etapa posterior; este recorte valida contrato, codec e runtime.

O painel de Interações e objetivos reutiliza a mesma edição de etapas
para `Permanecer na área`: duração indicada em segundos (2 s por
padrão), convertida ao tick mais próximo e validada antes do histórico.
A duração aceita é apresentada novamente em segundos ao selecionar ou
reabrir o documento. A HUD de runtime utiliza um progresso nativo
acessível e a projeção `status().hold`; nem o formulário nem a HUD
contam tempo. O roteiro `studio/workspace/objective-progression-browser.mjs`
exercita essa UI, rejeição de duração zero, save/reopen, switch aceito,
saída e salto, conclusão e visita repetida no HTML exportado offline.

Prova real local: Chromium 141, build de produção e export de 6.934.940
bytes executado offline. A edição do checkpoint e da duração de 4 s
(240 ticks), recusa de duração zero e reabertura JSON ocorreram pelos
controles públicos. Em ambas as partidas, o switch foi aceito uma única
vez, sair da área por D e retornar por A zerou/reiniciou o progresso, e
o salto real por Espaço também zerou. A permanência contínua concluiu as
duas etapas, sem novos commits. Esc retornou à edição, o mesmo documento
foi salvo novamente e o HTML publicado repetiu a jornada completa.
Zero erros JS/WebGL, zero solicitações HTTP. A prova CPU também verifica 119/120 ticks sem conclusão prematura;
para 2 s o 120º tick conclui, sem contagem por tempo de parede.

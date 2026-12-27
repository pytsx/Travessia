# Continuidade física após a #261

A base desta série é 3b91cd9, com #258, mais a árvore completa da [#261](https://github.com/pytsx/Travessia/pull/261). Os quatro commits originais são ancestrais do merge. As imagens e os números do [piloto](../README.md) permanecem disponíveis. A série incorpora a #263 e o Studio por documentos da #264 (f35e57c). A ativação continua opt-in.

## Autoridade e ordem

1. O relógio, o KCC e o compositor existente escolhem a intenção. A apresentação 1P, a mira, as janelas de ferramenta, conjuração, guarda, dano e voo continuam protegidas. A Divina usa `?articulated=1` apenas no build de teste. A receita do Studio passa pelo mesmo validador da engine.
2. O apoio usa a geometria real do Rapier e uma âncora local por colisor. A posição do vértice mais baixo da pele é recalculada com os pesos nativos. A amostra no ponto projetado captura mudanças de triângulo. Uma segunda chamada ao mesmo IK corrige o erro de deformação dentro do alcance.
3. O intervalo comum de alcance inclui o tronco e todas as cadeias carregadas. Se faltar espaço vertical, a busca horizontal é limitada a 4 anéis de 16 pontos e à base de suporte. Em três ou mais apoios, o modo de prévia do #258 pode comparar até 16 candidatos de pelve quando sobra contato profundo. Só a solução final altera o histórico. A busca usa as mesmas rotações de entrada e os mesmos alvos.
4. O #258 permanece o único resolvedor de autocolisão do rig. Limita a mudança por amostra, preserva os extremos carregados e permite aos extremos explicitamente livres girar até 0,32 rad em torno da vertical. Ele também opera nos quadros de transição sem carga. Os resultados de autocolisão são distâncias entre aproximações calibradas, com limiar de detecção de 0,01 mm em escala unitária. A verificação de vértices é independente.
5. Durante o impacto, um único `rigidWorld` do host avança as juntas. A solução dinâmica atualiza a raiz, as rotações e os sockets. A interface de consulta do KCC não avança esse mundo. A simulação de campanha mantém a autoridade de dano, hitbox, custo, recarga e trajetória.

## Receita e retomada

O contrato v1 aceita `joint.swing` opcional no referencial X local da junta. Os dois pares adicionais declaram limites Y e Z em radianos. Joelhos e cotovelos de suporte continuam uniaxiais. A adaptação usa `JointData.spherical` e a API de eixos do conjunto WASM publicado com o JS 0.19.3, exige a versão exata e relê cada limite. Os eixos 3, 4 e 5 são os índices angulares do binding. A intenção vem das rotações relativas do clipe. A soma do esforço PD solicitado é limitada pelo orçamento da junta. O binding não garante um teto rígido sobre o torque efetivo do solver.

```js
recipe.recovery = { strength: 1, seconds: 8, slope: 0.8 }
segment.joint.swing = [[-0.45, 0.45], [-0.4, 0.4]]
```

`recover(true)` só inicia após repouso, com solo válido, espaço para a subida do tronco e volumes da postura alvo livres. O apoio usa a normal mínima vertical de `slope`. Com contato, o controlador aplica assistência limitada à raiz e interpola os objetivos dos motores a partir das articulações medidas no repouso. O Rapier resolve movimento, gravidade, contatos e limites. O assistente é uma força externa de controle. Não há integração própria de corpos. A perda de contato, a recusa posterior, um bloqueio ou o prazo esgotado devolvem a pose à queda. Há 12 ticks estáveis antes da retomada. Para deslocamento extenso, `handoff(adopt)` exige confirmação síncrona do host e preserva a pose mundial ao mudar a origem. O Studio usa uma proposta no KCC. A campanha não aceita automaticamente essa mudança de autoridade.

## Residência

- Um host admite até 120 segmentos. A receita permite até 24. O ID inteiro positivo é exclusivo enquanto a simulação estiver ativa. Um ator que só recebe intenção não reserva corpos. O host pode deixar atores fora do setor sem rig residente.
- `sectors({extent,size})` devolve a união das chaves da cobertura de um passo usando `rigidSupportFootprint` e `terrainFootprintKeys`. O host deve reservar a cobertura antes de avançar o setor. `rebase(delta)` na barreira de origem acompanha a mudança de terreno e do pai visual, preservando handles, velocidades, sono, contatos e juntas. O host continua responsável por deslocar terreno e KCC.
- A distância reduz o detalhamento de diagnóstico em equilíbrio. Impacto, desequilíbrio, queda e retomada preservam a resolução. Corpos em repouso e sono do Rapier deixam de executar leitura e controle. Os vetores temporários são reutilizados e a hierarquia visual é atualizada em lote. A representação distante ainda mantém as juntas de uma simulação dinâmica ativa. Evicção de quedas para armazenamento persistente e conexão automática ao carregador de setores da campanha continuam pendentes.

## Provas no host Windows

### A — Apoios e pele

Na Divina, seed 234896, mesma câmera e KCC, o controle reproduziu a prova da #261. Sola direita +22,62 → +1,57 mm, esquerda −141,23 → +3,98 mm. Desvio máximo do plano de flexão 61,5° → 12,6°. A pelve desceu 78,88 mm. A matriz da câmera e os estados estão em [receipts.json](receipts.json).

O ensaio de 48 poses da besta passa de 136,80 mm na intenção a 58,7 mm com o piloto e a zero detectável após a correção. A verificação independente dos vértices de mão e antebraço contra volumes das pernas passou de 98,09 mm a zero. A altura da pele no apoio ficou entre 0,999 e 1,001 mm. Esses valores cobrem as amostras do ensaio, sem garantia sobre toda a superfície da malha. O teste isolado de marcha da #258 sem a integração de apoios ainda apresenta 59,35 mm.

No navegador, a Divina usa a onça real com o mesmo ator em três pontos. Cada sequência exercita quatro estados de 30 quadros com rotação. A [série temporal](creature.json) guarda a medição antes da autocolisão, a residual, o par, a correção de pelve, a base e os apoios. As capturas de [cócoras](native-seated.jpg) e [perseguição](native-chase.jpg) são da clareira.

| Local | Pico antes do #258 na pose de trabalho | Pico residual | Quatro apoios em cócoras e patrulha |
| --- | ---: | ---: | ---: |
| Encosta | 183,51 mm | 13,34 mm | 60/60 |
| Margem | 164,12 mm | 0,15 mm | 60/60 |
| Clareira | 159,68 mm | 0,092 mm | 60/60 |

A encosta revelou contato entre canela esquerda e tronco quando a pelve já satisfazia o alcance das quatro extremidades. Escolher a posição também pela profundidade residual reduziu o pico da versão intermediária de 44,74 para 13,34 mm. No intervalo completo, a pele dos extremos em carga variou de −0,215 a +1,005 mm. A descarga e a reaquisição abruptas no alerta ainda podem variar a correção vertical em até 114,65 mm entre amostras. É uma limitação de continuidade do piloto. Não há ajuste do KCC para escondê-la.

### B — Dinâmica

O quadrúpede tem pico de 21,95 mm no ensaio de passo contra 29,10 mm no piloto. O impacto menor recupera sem passo. O forte chega ao repouso. Na matriz de levantar, os oito ensaios recuperam em duas orientações, incluindo massas 0,8× e 1,25×, inclinação de 0,055 e degrau de 65 mm. Entre a autorização e a retomada, o pior pico de penetração foi 32,40 mm e a maior velocidade angular foi 25,29 rad/s, em ensaios distintos. Teto, parede, recusa e revogação do controle são casos separados. Consulte [testes físicos](physics.txt).

No Studio, a [queda](rise-4.jpg) chega a [repouso](rise-5.jpg) aos 2,6 s. A [subida](standing.jpg) começa aos 3 s. O controle retorna aos 4,4 s e a postura [apoiada](rise-8.jpg) aos 4,5 s. A interface reutiliza Corpo, alterna entre animação e composição física e valida a receita antes de trocar a prévia. O inspector permite escolher segmento, editar massa, limites e controle. O JSON contém os demais campos do schema. A [aba Corpo inteiro](document.jpg) da #264 usa o mesmo inspetor e a mesma prévia da prova. O teste [registrado](document.txt) muda a massa de 5 para 6 kg, desfaz, refaz, rejeita um limite incorreto, exporta e reimporta a [receita](document.json) com igualdade do documento exportado. O ensaio é salvo em JSON. Salvar no projeto permanece desativado para impulsos porque a cena publicada só aceita o contrato de postura. A primeira pessoa da prévia usa a máscara nativa e as mãos podem sair do enquadramento durante a subida.

### C — Combate

- A rota de locomoção teve 90/90 amostras com KCC em solo e distância assinada máxima absoluta de 0,923 mm nos apoios. A primeira pessoa, guarda, ataque e fase aérea suspenderam a correção. O pouso reativou o apoio.
- Em duas solicitações de dano, o callback de dano aceito gerou um impulso. A perda foi de 3 HP, como no controle. O corpo voltou ao controle após o desequilíbrio. A prova física usa o adaptador do ensaio. A campanha não entrega ao ragdoll o comando sobre ataques.
- As 12 comparações da lâmina cobrem 1P e 3P, dois golpes e três fases. O maior desvio de base ou ponta foi inferior a 4 × 10⁻¹⁵ m. [Contatos da espada](combat.txt) verificam o dano e a rejeição na parede.
- Brasa preservou os 70 quadros de gameplay, o save e os dois disparos. Dano normal 36 e carregado 59,4. Troca de câmera durante a carga, erro máximo de palma projetada de 1,58 × 10⁻¹⁵ e zero segmentos descartados. Não se habilita controle experimental em janelas de combate ou voo.

### D — Custo e escala

Tempo do passo físico por lote em Node. 40 passos de aquecimento, 180 medidos e mais 60 separados para amostragem de alocações com o inspector do V8. A memória é a variação do processo ao longo do ensaio e sofre efeito do coletor. Veja as medições de 1, 4 e 8 atores em [receipts.json](receipts.json).

| Oito atores com 112 corpos e 104 juntas | p50 | p95 | Bytes amostrados por passo |
| --- | ---: | ---: | ---: |
| Piloto #261 | 2,61 ms | 3,65 ms | 863.220 |
| Próximo | 1,79 ms | 3,44 ms | 809.886 |
| Distante | 1,49 ms | 3,59 ms | 742.149 |

Todos os oito terminaram controlados. O p95 distante foi maior que o próximo. Não se mediu FPS nem custo da renderização neste ensaio. O custo da busca de pelve do rig em movimento também fica fora desse perfil de dinâmica. A chamada de apresentação completa do herói nos 90 quadros do navegador concorrente teve p50 de 2,80 ms e p95 de 79,40 ms. A medição inclui animação, IK, rig e instrumentação e não isola a física.

### Studio no Chrome para Windows

A [falha oficial da #261](https://github.com/pytsx/Travessia/actions/runs/52161318502/job/161294677449) reportou `GL_INVALID_OPERATION: glBlitFramebuffer: Blit feedback loop` no teste de autoria. O log original acumulava o erro até a asserção final. Não identifica a chamada causadora. A [imagem publicada do runner](https://github.com/actions/runner-images/blob/win25-vs2026/20261213.340/images/windows/Windows2025-VS2026-Readme.md) lista 159.0.8154.59. A versão efetivamente carregada naquela execução não foi impressa.

No Windows local, [base f35e57c sem piloto](baseline.txt) e [candidata](candidate.txt) concluíram a autoria com o mesmo Chrome 159.0.8154.113 e SwiftShader. A falha não se reproduziu. O observador no teste registra contexto, canvas, evento e bindings de leitura e desenho em Corpo, publicação, prévia e exportação offline. Também captura pilha e argumentos do primeiro blit de cada contexto ou de qualquer blit com os mesmos bindings. Não consome `getError`. Os checkpoints mostram o framebuffer padrão em ambos os bindings e nenhuma chamada JS de blit observada. Isso não prova um loop nem identifica operações internas do navegador. A causa permanece em aberto e a asserção continua estrita. Uma tentativa com a suíte em três processos simultâneos foi interrompida com fechamento do Chrome durante o comando de desfazer. O navegador não registrou erro de GL nessa tentativa. O teste completo foi repetido sem alterar as asserções.

### Reprodução

Em um checkout com os workspaces instalados e `CHROME_BIN` indicando o executável do Chrome, usar os comandos abaixo. No sandbox local a resolução de workspaces foi feita por um adaptador que aponta para os mesmos exports da engine no checkout. O build de produção usou a voz real em cache. O build de prova da Divina usou a fixture de voz.

```sh
npm ci
node --import ./tools/test-physics.mjs --test --test-concurrency=2 tests/*.test.mjs games/*/tests/*.test.mjs studio/workspace/model.test.mjs
npm run build
node studio/workspace/authoring-browser.mjs
node tools/build.mjs --test --trials --voice-fixture divina-comedia
node tools/build.mjs --test titanic
node tools/build-studio.mjs --test
node tools/articulated-browser.mjs
node tools/articulated-browser.mjs --live
node tools/articulated-studio-browser.mjs
node tools/articulated-document-browser.mjs
node studio/workspace/editor-tabs-browser.mjs
node tools/combat-contact-browser.mjs --divina-only --articulated
node tools/brasa-continuity-browser.mjs --articulated --no-capture
node tools/articulated-scale.mjs
node tools/articulated-scale.mjs --far
```

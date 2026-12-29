# Apoios, alcance e limites do piloto

**Revisão experimental.** Base inicial `77144ce5dd7d3d15293385649e699d5dccd8921f`, reaplicada sobre a main `a31ad87d005603946eec88e631eb1fbb9e179ab2` após #354 e #355. O controle é o fluxo aprovado da [#341](https://github.com/pytsx/Travessia/pull/341). [#347](https://github.com/pytsx/Travessia/pull/347) permanece histórica. [#352](https://github.com/pytsx/Travessia/pull/352) é o controle negativo. A [bancada da #353](https://github.com/pytsx/Travessia/blob/a53d758e66ed68eb380eb134dd22640ce41d4370/docs/articulated/handoff/ATUACAO.md) motivou a comparação de atraso e recrutamento. Nenhuma dependência nova.

[Reproduzir no checkout](../../../tools/actuation/README.md) · [Medidas compactas](APOIOS.json)

## Experimentar

Abra o projeto do Studio, selecione **NPC físico**, escolha **Controle livre** e marque **Proteção lateral adaptativa · piloto**. Grave uma tentativa, salve e reabra, ou exporte pelo próprio inspector. O exemplo lateral contém um impacto de 48 N·s a +45° na pelve no tick 40. A e B diferem exclusivamente pelo booleano opcional `npc.adaptiveReach`. Sem a chave o formato antigo permanece intacto. Os dois players são locais, aceitam controle livre e não precisam de hospedagem.

O caminho é `compileNpc → driveNpc → createIntentBody → createArticulatedBody → attachBody`. A opção só atua em uma posse com `contactTransfer`. KCC e IK mantêm a locomoção. No passo de Rapier, a resposta lê o estado anterior e a nova intenção do ombro entra antes do único comando por eixo. O mesmo mundo integra o corpo. A troca de autoridade, os máximos de esforço, os limites, a postura, o relógio de recuperação e o teste de espaço continuam os da base. O catálogo de gestos não mudou. Sem opção no host da Divina. A prova do jogo instrumenta a admissão em uma compilação de teste.

## A · Onde a carga realmente chega

Em `engine/src/articulation/support-sensor.js`, a opção de diagnóstico `auditSupport` na aquisição expõe `frame.supportAudit`. A malha é a maior skin visível associada ao esqueleto. A sonda percorre os triângulos desenhados da região cujos três vértices têm pelo menos 60% de influência do grupo. Descendentes entram nas pontas, a mão é excluída do antebraço. Isso cobre a superfície segmentada e pode deixar de fora costuras e acessórios. A sonda não escreve na pose nem participa dos ganhos. Não a ative para todos os atores.

- Para cada par externo, os dois pontos locais, distância e impulso normal usam o mesmo índice geométrico de Rapier. O normal aponta para o membro. Detectado é um par geométrico. Carregado exige impulso positivo com separação de até 2 mm. A parcela vertical bruta é `Jn × ny / dt`, em N. Os pontos do solver têm outra ordem.
- A sonda testa a projeção no colisor específico por raio curto ao longo da normal, coincidência do plano em 0,1 mm e orientação. O peso candidato exige ainda `ny ≥ 0,55`. Uma aresta pode ficar inconclusiva. Uma face vizinha mais baixa não valida uma ponta suspensa. O rótulo calcanhar/ponta segue o sinal de Z no referencial da caixa.
- A distância local usa o ponto mais próximo do triângulo deformado até o ponto físico da superfície. O movimento acompanha as mesmas coordenadas baricêntricas contra o movimento do colisor no apoio dominante. A velocidade relativa no contato vem dos dois corpos. Deslocamento tangencial estimado acima de 2 mm por tick é sinal de escorregamento. O menor coeficiente de atrito do manifold descreve o material. O JS não dá a tração efetiva.
- Em cada face coplanar, a resultante normal é a média dos pontos ponderada por Jn. A sonda testa se ela pode ser sustentada por material da pele a menos de 4 mm da mesma face. Mede o resíduo no fecho convexo local e o erro correspondente de impulso angular. `verified` exige resíduo abaixo de 4 mm e projeção finita do centro. `supporting` na resultante exige também carga em ticks consecutivos no membro e colisor. O histórico acompanha o contato dominante, sem garantir imobilidade nem provar aderência. Não se combinam os planos das duas solas em um plano horizontal.

**Achado.** Em 25 trajetórias de 1.000 ticks, ligar a sonda preservou as amostras de estado, centro de massa, velocidade, posse e pose monitoradas. No plano com 18 N·s, 681 pontos receberam carga, 18 não se confirmaram na face e nenhum dos 663 restantes coincidiu localmente com a pele a 4 mm. Nenhuma das 158 resultantes foi certificada. O erro de altura no plano infinito sozinho escondia o deslocamento lateral dos cantos da caixa. Esse diagnóstico não corrige o formato da sola. A ablação que estreita a caixa apenas em X/Z conforme a faixa inferior da malha passou em 20/21 e perdeu a recuperação de costas em degraus. Foi excluída. Permanecem a forma, a massa e a inércia da referência.

Em `edge-65`, 51 ticks têm reações simultâneas em solas com desnível superior a 8 cm, a partir de t736. Não houve retorno. Também não houve em `edge-40`. Os controles `edge-80` e `edge-101` voltaram em t481 e t534. São sondas extras, fora das oito escadas de regressão. Esses casos continuam abertos.

## B · Articulação isolada e ombro

Dois corpos dinâmicos coincidem no pivô, com inércia conhecida e sem arrasto ou gravidade. A mudança de momento angular da base livre por dt mede torque líquido transmitido. Sob batente ou contato não identifica separadamente o motor. No corpo completo, `request`, K, D, ativação e orçamento são comandos. Não são o torque nativo de cada junta. O motor ForceBased usa Rapier 0.19.3. O limite de demanda do PD não prova saturação mecânica no solver.

Na liberação, K e D nulos anularam a velocidade relativa inicial de 5 rad/s. A resistência mínima `I × 2⁻²³ / dt` acompanhou a junta livre na tolerância de 0,0001 rad/s. Foram 96 ensaios de sinal, inércia, dissipação, limites, liberação e contato. A frenagem curta começa apenas quando o tempo estimado é menor ou igual a `dt + I |ω| / (2 τ)`, usando o orçamento para estimar a distância de parada.

| Inércia nominal | PD anterior | Freio antecipado | Freio por parada |
|---|---:|---:|---:|
| Dobradiça, contato e penetração máxima | t4 · 35,21 mm | t16 · 1,38 mm | t5 · 11,34 mm |
| Esférica, contato e penetração máxima | t3 · 18,73 mm | t16 · 1,38 mm | t5 · 12,36 mm |

O freio curto piorou a dobradiça a 0,5× e a esférica a 2× contra o PD. Nos ombros, a ativação por inércia refletida perdeu `back`, tanto isolada quanto com o alcance. A estimativa local de inércia usa os eixos principais e o braço até o pivô dos dois segmentos. Não equivale à matriz do esqueleto inteiro. Esses atuadores ficam na pesquisa. O piloto mantém os motores originais com peso de intenção gradual.

## C · Como o braço escolhe

`arm-reach.js` intervém só durante proteção. Lê a reação vertical publicada, não a proximidade gráfica. O momento angular centroidal soma rotação por inércias principais e transporte orbital relativo ao centro de massa. A velocidade projetada é `v + (H × cima)/(m h)`, com h estimado pela altura do centro sobre o pé mais baixo. A extrapolação usa `√(h/g)`. Trata-se de uma aproximação do risco lateral. Não resolve o cone de atrito nem garante viabilidade em múltiplas superfícies.

1. Com ambas as solas carregadas e a projeção fora do intervalo lateral entre centros, ainda dentro da largura de apoio, o braço pode antecipar a proteção. Fora da largura, a captura tardia só toma o lugar da proteção existente se a componente lateral superar a longitudinal. A comparação usa o movimento do corpo em seu referencial anatômico. O código não lê nome de ensaio, azimute do golpe nem personagem.
2. O plano tardio exige a carga nos dois ticks iniciais. Um único contato em t134 seguido de descarga em t135 havia disparado uma ação tardia em t163 e perdido `ledge-88-90-100`. Com confirmação, voltou em t754. Essa confirmação não garante persistência até a aterrissagem.
3. A estimativa balística da cabeça usa normal e gravidade. A superfície na posição prevista é amostrada novamente. O alvo de cada braço segue a direção a partir de seu ombro, com amplitude limitada por eixo. A participação cresce ou decai com a latência definida na anatomia. A palma ou o antebraço já sob carga vetam o alcance livre desse lado. A correção não escreve ossos, não cria junta, não empurra a raiz nem inventa apoio.
4. A decisão de estratégia é feita no início da proteção. A direção e o tempo restante são atualizados. A fase de levantar segue o controle anterior. O piloto ainda não planeja um novo passo preventivo pela dinâmica nem substitui a assistência de postura.

O primeiro seletor com confirmação aumentou o impulso normal da cabeça em `curve` de 2,36 para 16,46 N·s nos cinco ticks iniciais. A projeção tinha componente lateral de 0,515 m/s contra 1,309 m/s longitudinal. O mesmo predomínio longitudinal ocorreu nas rampas de 2° e 3°. Entregar a proteção tardia ao mecanismo original nesses estados preserva a resposta anterior. A oblíqua de 95 N·s fica perto da fronteira entre estratégias, com 0,993 e 0,987 m/s. Testar perturbações próximas é prioridade.

## D · O que foi observado

Amostra fixa a 60 Hz. Mesmo `actor()` masculino, mesh nativa, perfil ajustado, comandos, terreno e câmera em cada par. Matrizes sintéticas sem sorteio. Ao longo de 1.000 ticks na matriz de 21 e nas 12 extras, a força entra em t40, ou em t97 após caminhada nos degraus. As tomadas históricas preservam os próprios relógios. Os testes com rampa não substituem as sementes do jogo.

| Matriz | Retornos A → B | Sem queda A → B | Σ normas auxiliares A → B, N·m·s |
|---|---:|---:|---:|
| 46 antigas, 31 físicas | 31 → 31 | 0 → 0 nas 31 | 20.736,29 → 20.736,29 |
| 21 da #353 | 21 → 21 | 2 → 2 | 10.946,95 → 10.879,26 |
| 12 adicionais | 10 → 12 | 0 → 0 | 7.706,81 → 7.731,19 |
| 64 execuções físicas | 62 → 64 | 2 → 2 | 39.390,04 → 39.346,74 |

A soma conta cada execução, inclusive entradas semelhantes entre matrizes. É uma redução descritiva de 0,11% com duas recuperações adicionais, insuficiente para reivindicar menor dependência de auxílio. Não se reduziu um ganho manualmente. A cobertura física da matriz não inclui os 15 casos de KCC. A auditoria das 46 gerou o mesmo SHA-256 antes, depois com o padrão e depois com a opção ligada, `6294656363fd08a9b58ce29897272b524cd5c434a0f11fed110aa6b5d03d33dd`. Igualdade do relatório se refere às variáveis registradas. Nenhuma das 31 precisou de correção lateral no final.

O recibo soma vetores e normas por origem e registra posição de aplicação, J linear, L em torno do CM e L direto. As origens são `stance-root`, `stance-partner`, `rise-trunk`, `rise-root` e `impact`. `legacy-turn` e `legacy-lift` identificam o caminho legado quando usado. Um impacto em ponto entra como externo, com momento calculado pelo braço de alavanca. Não se soma uma força em N a um impulso em N·s. O total da tabela usa os módulos dos impulsos angulares auxiliares diretos por corpo, sem cancelar pares opostos. Os comandos dos motores não entram nessa soma. Houve 517.880 comandos de eixo observados no piloto, com unicidade por motor e passo.

| 48 N·s a −45° | Controle | Piloto |
|---|---:|---:|
| Primeiro contato carregado da mão | t98 | t98 |
| Primeiro contato carregado da cabeça | t110 | t111 |
| Impulso normal na cabeça em 5 ticks | 31,31 N·s | 24,57 N·s |
| Ticks com carga na cabeça | 95 | 139 |
| Erro máximo de âncora | 1,765 mm | 0,438 mm |
| Deslizamento p99 da testemunha histórica | 6,19 mm | 2,62 mm |
| Penetração máxima do solver | 6,65 mm | 5,19 mm |
| Energia cinética máxima | 245,67 J | 236,43 J |
| Assistência angular direta | 537,11 N·m·s | 471,19 N·m·s |
| Retorno | t365 | t410 |

O deslizamento histórico segue um vértice próximo ao plano sob carga. É mantido para comparabilidade com #353. A distância local e a resultante certificada da sonda A são critérios distintos. A primeira carga na mão não ficou mais precoce neste ensaio. O vídeo mostra a diferença na abertura dos braços antes do toque e no apoio de antebraço. Na oblíqua B, 153/153 resultantes de antebraço foram compatíveis com a pele e 152 tinham carga sustentada. Nos pés, 0/630 foram verificadas. Não inferir aderência a partir do p99 histórico.

**Transferência observada.** Em B a sola direita ficou sem reação vertical de t243 a t300. O centro do segmento no Rapier se deslocou 553 mm de t242 a t301. A média nos três ticks anteriores à descarga foi 15,7 N, e nos três primeiros depois da volta foi 171,4 N. É uma recolocação durante a recuperação. Não conta como passo preventivo. Em `riser`, as mãos em t192 receberam 65 e 148 N verticais, ambas compatíveis com a pele. Em t400 ainda havia 45 N na mão esquerda. Em t465 as solas recebiam 286 e 357 N, sem confirmação da pele. A retomada foi em t514. São amostras instantâneas, a transferência oscila.

**Limites.** Na oblíqua de 95 N·s o impulso inicial na cabeça subiu de 30,86 para 34,59 N·s e o retorno atrasou 20 ticks. Nas 21 houve 1.993 → 2.056 ticks de carga na cabeça. Nas 12 adicionais recuperaram +45°/48 N·s em t435 e −118°/79 N·s em t707, ambas antes sem retorno até t999. O pico de sobreposição das pernas subiu de 2,86 para 4,20 mm e a penetração máxima de contato caiu de 17,58 para 8,81 mm. Em degraus a −65°/54 N·s o retorno mudou de t509 para t474 e a penetração de 6,83 para 7,31 mm. Não há ganho universal nem autorização para ativação geral.

### Studio, HTML e Divina

A primeira compilação verificada incluiu WASD, surpresa, desfazer, salvamento, reabertura, sete comandos em degraus e comparação em oito ticks do player. A versão final foi reconstruída da main atualizada e repetiu o par lateral em seis ticks (80, 130, 300, 460, 555, 950). Em t950 o controle estava em repouso sob Rapier, com a retomada bloqueada. O piloto estava com dois apoios no KCC e margem de 50 mm. Os HTMLs vêm do Blob do editor, sem código importado do proprietário.

| Prova no jogo | Posse física em ticks | Retorno | Primeira marcha observada após retorno |
|---|---:|---:|---:|
| drySame · 234891 | 345 | 357 | 406 |
| drySeed · 234898 | 452 | 461 | 510 |
| lateDrySame · 234891 | 433 | 445 | 494 |
| published · travessia da ponte | 429 | 444 | 493 |

Resultados iguais nos dois lados. Cada teste observou uma adoção, um impacto, HP final 54, profundidade zero e zero ticks com KCC durante a posse do Rapier. A e B usaram o mesmo observador na compilação de teste com o host atual. A comparação adicional sem observador na base inicial produziu as mesmas amostras monitoradas. Nenhum dos quatro acionou o alcance lateral. A execução confirma compatibilidade e ainda não demonstra benefício do piloto no jogo. Água continua sem aprovação.

O A/B renderizado no Studio usa `bindProfile` com a biblioteca do bundle. No caso de degraus a −65°/54 N·s, o último tick de posse foi 514 → 471 (KCC em 515 → 472). No controle de CPU com `fitNpcProfile`, a troca ocorreu em 509 → 474. A entrada é a mesma. Não foi isolada a origem dessa diferença entre execuções. O caso a −45°/48 N·s bateu exatamente em ambos. Compare sempre dentro do mesmo ambiente.

### Orçamento de quadro

Chrome 159.0.8154.113 com SwiftShader. Tempos de CPU por lote em ms no formato p95 / p99. Três passagens de 240 ticks por célula depois de 24 de aquecimento. Cada ator usa seu rig e 15 corpos com 14 juntas no mesmo mundo. O teste verifica teto, liberação e perda de contexto. Não há sonda de pele nem observador de eixos no custo. Simulação inclui atualização de matrizes e esqueletos. Submissão inclui a simulação e a chamada ao renderizador. Não inclui espera pela apresentação da GPU nem todo o jogo.

| Atores | Sem desenho A → B | Com submissão A → B | Repetição com submissão A → B |
|---|---|---|---|
| 1 | 0,9 / 1,4 → 1,0 / 1,2 | 6,3 / 8,4 → 6,0 / 7,3 | 1,6 / 2,5 → 1,4 / 2,4 |
| 4 | 3,5 / 4,0 → 3,6 / 4,0 | 39,1 / 45,9 → 27,4 / 47,4 | 5,0 / 7,5 → 6,4 / 8,6 |
| 8 | 7,2 / 7,9 → 6,9 / 7,7 | 117,3 / 148,8 → 10,3 / 18,3 | 9,9 / 33,0 → 9,3 / 33,9 |

Na repetição com oito, a parcela de simulação no mesmo laço atingiu 8,5 / 12,5 → 8,3 / 11,8 ms. A cauda com submissão foi instável, inclusive p99 de 265,9 ms em uma passagem do piloto. O orçamento gráfico não passou. Os arquivos de tempos individuais e a decomposição por ator permitem auditar a dispersão. Não usar a série mais favorável para estimar FPS.

## Recomendação

Manter optativo. A prova de pressão e a bancada podem ser avaliadas isoladamente. Não promover uma nova forma de sola nem trocar o atuador atual. Para a próxima revisão, medir no mesmo pacote de malha do Studio o erro da resultante em relação à faixa inferior da sola por orientação do pé. Separar rotação do calcanhar, altura da ponta e borda antes de editar o contato. Depois repetir o caso de 95 N·s dos dois lados da fronteira de captura, com controle de carga da cabeça até o repouso. Incluir uma aquisição realmente lateral em combate e medir novamente no navegador com GPU. Exigir estabilidade do p99, os 46 relatórios sem diferença, a mesma autoridade por passo e avaliação visual do proprietário.

## Artefatos da revisão

- `Travessia-Protecao.mp4` apresenta o controle à esquerda, o piloto à direita, trechos em 1× e ⅓× e a referência histórica da #353 identificada no quarto trecho.
- `Travessia-Apoios.mp4` indica contato, pele e resultante em quatro trajetórias. `Travessia-Juntas.mp4` mostra os pares sob amortecimento e colisão.
- `Travessia-Lateral-Controle.html` e `Travessia-Lateral-Piloto.html` são players autônomos exportados pelo Studio.
- `Travessia-Apoio-Provas.zip` contém resultados, amostras por tick, custos completos, capturas da Divina e manifesto. Os vídeos, HTMLs e traços brutos são distribuídos fora do Git.

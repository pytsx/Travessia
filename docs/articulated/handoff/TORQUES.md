# Equilíbrio por torques • parecer experimental

**Reprovado para integração.** O corpo deu um passo articulado. O piloto evitou menos quedas, falhou ao levantar, ficou instável em impactos oblíquos e ultrapassou o orçamento de quadro. Toda a instrumentação fica em [tools/torque-lab](../../../tools/torque-lab). Sem plugin no produto, sem novos pacotes npm, sem mudança de câmera, mapa ou host. O executável de ensaio é descartável.

## Versões e comparação

- Studio, [#347 em fe140a2](https://github.com/pytsx/Travessia/commit/fe140a2c7ae7e77e0e782d2fde95e2fb2f99dccf), ainda separada da main no ensaio. A [#341](https://github.com/pytsx/Travessia/pull/341) é referência anterior.
- Divina, [main 77144ce](https://github.com/pytsx/Travessia/commit/77144ce5dd7d3d15293385649e699d5dccd8921f), incluindo o piloto da [#350](https://github.com/pytsx/Travessia/pull/350). O jogo utiliza a entrada nativa via host. Não passa pelo passo preventivo da #347. Não houve merge das duas árvores. A comparação é pareada dentro de cada ambiente.
- [Resultados por tomada](TORQUES.json) de 170 execuções do Studio, 16 ablações de proteção, 10 combates, calibração e custo. O teste de retorno original continuou acusando as falhas de retomada.
- No vídeo privado Travessia-Torques-AB.mp4, 00:00 e 00:06 mostram o recuo com a tarefa da sola, 00:10 compara o avanço sem essa tarefa, 00:16 repete com a tarefa, 00:19 mostra o desnível e 00:28 o combate. Marcas aproximadas. Velocidade 1× e ⅓×, captura do runtime em passo fixo. Não se infere FPS a partir da reprodução.

## O que controla o corpo

Na #347, [intent.absorb](../../../engine/src/articulation/intent.js) pode consumir uma perturbação no KCC. O [planejador](../../../engine/src/articulation/capture.js) usa velocidade, impulso e viabilidade geométrica. A locomoção e o IK conservam o apoio calculado. Nesse intervalo faltam corpos e impulsos de contato para medir carga. É o motivo técnico do passo cinemático. Impedir apenas essa captura isola o custo de entregar o impacto ao corpo completo.

Após aquisição há 15 corpos, 14 juntas, 20 eixos atuados e uma base livre. Uma integração do Rapier por passo. O [controle de postura](../../../engine/src/articulation/dynamics.js) pode aplicar impulso angular direto à raiz. Na [subida](../../../engine/src/articulation/response.js), a assistência é dividida entre pelve (55%) e tronco (45%). O ensaio intercepta os sete locais de aplicação, soma os módulos efetivamente enviados, conserva a soma vetorial separada e registra o pedido mesmo se bloqueado. Unidade N·m·s. Somar módulos não mede trabalho, nem variação líquida do momento. A gravidade, o impacto e as reações de contato continuam presentes.

| Variante no Studio | Caminho | Sem cair em 16 | Retorno após cair | Impulso auxiliar somado em 16 |
|---|---|---:|---:|---:|
| current | #347 com prevenção | 12 | 4/4 | 2.212,18 |
| native | Rapier desde o evento, assistência original | 6 | 10/10 | 6.061,96 |
| off | Mesmo caminho, corte direto integral | 1 | 0/15 | 0 |
| qp | Dinâmica inversa antes da queda, sem auxílio direto | 5 | 0/11 | 0 |
| lift | qp com controle adicional da sola | 4 | 0/12 | 0 |
| defer | qp cede aos motores antigos se o quadro anterior já indica proteção | 4 | 0/12 | 0 |

O total auxiliar inclui a recuperação e depende da duração de posse. Em current, sete passos registram saída e volta do pé no IK. O critério físico independente exige três ticks consecutivos de impulso normal vertical nulo no pé móvel com mais de 100 N no outro, deslocamento no plano horizontal de pelo menos 6 cm, três ticks posteriores de aceitação acima de 100 N, ausência de queda e devolução ao KCC. Régua deste relatório, sem influência no controle. Em qp e lift houve 12 tentativas de passo por variante e **um mesmo sucesso**, 37 N·s para trás. Os totais por matriz consideram os ensaios, sem somar variantes como sucessos independentes.

- No recuo, lift descarregou a esquerda de t43 a t55, avançou 27,50 cm na direção de recuo, voltou a carregar em t56 e devolveu em t88. Em qp foram 14 ticks e 28,27 cm. Em native houve queda em t194 e retorno em t593. A sola visível de lift em t56 fica a 23,78 mm do piso apesar da carga. Sem amostras de pele dentro da janela de 4 mm nesse trecho, o p99 é nulo no JSON para a fase física dessa tomada. Não equivale a deslizamento zero.
- Para frente a 37 N·s, qp devolveu em t96 com só um tick de descarga completa e p99 de pele de 8,29 mm por tick. Em lift houve queda em t79. A carga migra, mas o tornozelo fica alto e há arrasto. A filmagem mostra a diferença.
- No desnível de 37 N·s, current preservou o KCC. Native, off, qp e lift caíram sem devolver. Na rampa com atrito declarado 0,95 e 48 N·s, qp continuou sob Rapier até o fim, mesmo sem cair. Lift devolveu em t110. Em marcha interrompida, os dois candidatos não concluíram a recuperação.
- **Bloqueador numérico.** A −45° e 48 N·s, qp atingiu 42.406,49 J cinéticos, 713,02 mm de erro entre âncoras e 101,97 mm de penetração máxima. O pico entre pernas medido pela autocolisão foi 59,33 mm. O marcador de proteção já existia em t42 enquanto o estado externo ainda aceitava equilíbrio. Defer reduziu de 26 para 1 o número de decisões QP nessa tomada e os picos para 278,41 J, 0,41 mm e 7,84 mm. Também perdeu o recuo bem-sucedido. Lift ainda teve instabilidade no oblíquo de 95 N·s. Isto demonstra sensibilidade à autoridade e ao instante da troca. A contribuição de cada eixo, do contato e da discretização ainda exige ablação.

## Divina jogável

[Teste de Brasa original](https://github.com/pytsx/Travessia/blob/77144ce5dd7d3d15293385649e699d5dccd8921f/games/divina-comedia/tests/dizimo-brasa-browser.mjs) em Chromium com SwiftShader, build TEST real, Aqueronte, guarda id 0 no spawn. Posição relativa do observador (+3,5, −4) e (+3,5, +4), respectivamente. Quatro ticks de preparação após o aquecimento do teste. Cada ensaio registrou um projétil, custo 12, HP 90 → 54, um impacto aceito de 110,56 N·s, água zero, 14 juntas, zero KCC durante Rapier, sem erro de página ou requisição externa. O ensaio posiciona o observador e isola a vítima. Não é uma campanha completa nem valida todos os NPCs. O teste de gravação reproduziu os mesmos estados físicos em todos os ticks de posse do controle e de qp na primeira seed.

| Política | 234891 • queda / subida / retorno | 234898 • queda / subida / retorno | Auxiliar por seed em N·m·s |
|---|---|---|---|
| main | 29 / 171 / 357 | 26 / 169 / 461 | 564,87 / 865,32 |
| riseOff, corte só ao levantar | 29 / 171 / — | 26 / 169 / — | 14,37 / 15,26 |
| off | 26 / 165 / — | 19 / 212 / — | 0 / 0 |
| qp | 24 / 186 / — | 23 / 140 / — | 0 / 0 |
| lift | 24 / 178 / — | 25 / 140 / — | 0 / 0 |

Traço de CM idêntico nos 159 e 160 primeiros ticks de posse entre main e riseOff. A assistência de recuperação pode ser isolada da prevenção. A política existente precisa dela nessas duas execuções. A experiência não demonstra impossibilidade física geral. A dinâmica inversa age na prevenção. Após cair, a referência de levantamento continua a da engine, com o auxílio direto bloqueado. Nenhum substituto completo para a subida foi demonstrado. A autoridade e o timeout nativos permanecem intactos.

## Medidas, pedidos e limites

1. **Carga.** [loadedPatch](../../../engine/src/articulation/centroidal.js) lê ponto, distância e impulso do mesmo índice geométrico. O instrumento exclui sensores e demais corpos articulados. Descarta impulsos não positivos, separação acima de 2 mm e manifolds sem coeficiente de solver. Guarda ponto e normal mundiais, altura e ID por contato. Para cada membro, somar Jn/Δt dá a intensidade normal bruta média do passo e somar Jn·ny/Δt dá a componente vertical assinada dessa reação. O braço de momento é tridimensional. Não existe medida de cisalhamento confiável aqui. Não somar forças solicitadas às medidas.
2. **Calibração.** Uma caixa livre de 69,1 kg sobre piso plano foi confrontada com m·(Δvy/Δt+g). No primeiro impacto em t3 os quocientes ficaram a menos de 10⁻⁶ da unidade. Em repouso, a média de 240 ticks foi 762,60 / 726,29 / 699,05 N para 8 iterações mais 0 / 6 / 24, contra 677,87 N. O desvio observado segue 1/N nessa condição. A [ponte JS 0.19.3](https://github.com/dimforge/rapier.js/blob/0fd32c1cbbc7018af36f09b190c16ce72fbb9301/src/geometry/narrow_phase.rs) lê o impulso acumulado. Na [implementação Rust compatível](https://github.com/dimforge/rapier/blob/36f91a6a07de2565137e32be30951d03aba03b94/src/dynamics/solver/contact_constraint/contact_with_coulomb_friction.rs), o impulso anterior inicializa o contato e entra no acumulador. O padrão é compatível com esse reaproveitamento. Não extrapolar um divisor fixo para impactos ou ilhas multicontato.
3. **Exemplos.** Em steps-grip-0.95/current t473, sola esquerda a 196,5 mm e direita a 98,9 mm, 639,4 e 137,8 N verticais brutos. Na Divina 234891 t171 da main, mãos E/D 21,2 e 20,0 N aproximadamente, pés E/D 24 e 109 N. Há outros contatos simultâneos. Cotovelos, joelhos e tronco têm IDs próprios. Em KCC a leitura é indisponível.
4. **Pinocchio 4.0.0.** Cada segmento medido é uma base livre centrada na sua massa, com orientação, velocidades e inércias principais lidas do Rapier. Projetamos CRBA e termos não lineares no espaço tangente das juntas reais com os termos convectivos. Essa aproximação instantânea preserva a deriva observada. Não é uma URDF rígida reencaixada. Conferência com as somas do runtime nas consultas dos cinco caminhos principais e dez combates, erros máximos de CM 3,67×10⁻¹⁵ m, velocidade 1,19×10⁻¹⁵ m/s, momento angular 1,68×10⁻⁶ kg·m²/s e energia cinética 0,00020 J. Validam a contabilidade, sem certificar a redução dinâmica.
5. **TSID.** [solver.py](../../../tools/torque-lab/solver.py) formula as tarefas. [hq.cpp](../../../tools/torque-lab/hq.cpp) chama SolverHQuadProgFast e eiquadprog originais. Base livre com seis equações, reações unilaterais em pontos reais, pirâmide inscrita no cone de atrito, limites de torque por eixo. Contato sem escorregamento, momento, CM, postura e frenagem perto dos limites são objetivos ponderados. O Rapier preserva batentes e contatos. Não se utilizou RobotWrapper ou a formulação pronta de robô. Houve 3.541 soluções e 66 consultas sem suporte utilizável. As últimas conservam o motor existente.
6. **Atuação.** Um pé elegível é escolhido por apoio oposto, alcance, projeção de captura e piso. Há uma tentativa por aquisição, no plano permitido pela dobradiça. O horizonte curto de descida usa altura e gravidade normal. Lift inclui a aceleração do canto inferior e mantém a descida iniciada até o contato. A meta de velocidade do motor ForceBased é velocidade relativa mais τ/d. A referência PD é sobrescrita antes do único passo. Não são aplicadas forças QP diretamente nos pés. O limite de pedido observado foi 190 N·m. O impulso efetivo do motor não está disponível na interface. A proteção e a atuação QP ainda podem divergir na mesma fase, como mostra a ablação.
7. **Pele e custo.** Vértices indexados com peso ≥0,6 em pé ou ponta. Mesma amostra em passos consecutivos, mesmo dono, distância até 4 mm do plano em ambos. Reportar n e p99 em mm por tick. A velocidade de deslizamento de um ponto rígido é outra grandeza.

## Custo e decisão

Um mundo, 24 ticks de aquecimento e 240 medidos. Corpos já adquiridos, sem devolver ao KCC, sem impulso no mundo medido. Mesmo rig em faixas separadas. Node 24.16.0, Windows, Core Ultra 9 285H. Milissegundos por passo do mundo, p50 / p95 / p99. Incluem observação, solver, serialização e comunicação local serial com Python. Sem desenho nem inferência de FPS.

| Corpos ativos | Native | QP |
|---:|---|---|
| 1 | 0,63 / 1,25 / 1,98 | 6,47 / 8,07 / 8,43 |
| 4 | 2,12 / 4,44 / 4,99 | 25,49 / 29,71 / 30,36 |
| 8 | 4,95 / 8,61 / 9,42 | 40,02 / 56,85 / 59,67 |

Sem auxílio e sem QP ocorreu queda em t76 nas três escalas. Com QP o repouso em pé durou os 264 ticks, com auxílio direto zero. Isso não prova duração indefinida. O p95 da chamada C++ isolada foi 0,46 ms com um ator. A mediana do preparo do modelo foi 3,39 ms. As oito leases ocuparam 120 corpos e 112 juntas. A nona foi recusada por capacidade e a contagem final foi zero. Repetir no hardware alvo.

**Próxima decisão.** Priorizar a arbitragem entre proteção e equilíbrio, medir potência e velocidade por eixo e invalidar a hipótese de apoio quando o vértice da sola divergir do colisor. Repetir os oblíquos com limites físicos derivados da anatomia antes de considerar ativação. Para a subida, medir se a reação nas mãos é sustentável sob atrito e se a base admite a transferência do CM. Se perder viabilidade, aliviar o membro, procurar outra superfície alcançável e recalcular a distribuição. Sem apoio, aceitar nova queda ou repouso. Não forçar handoff. Sem prova em água, outras anatomias ou produção.

## Reprodução

Ver [instruções do ensaio](../../../tools/torque-lab/README.md). O controle anterior foi conferido separadamente em 7 testes de equilíbrio e nas 46 tomadas com o mesmo digest da #347. Os candidatos não são certificados nessas 46.

Referências consultadas incluem [Pinocchio](https://github.com/stack-of-tasks/pinocchio), [TSID](https://github.com/stack-of-tasks/tsid), [PHC](https://arxiv.org/abs/2305.06456) e seu [repositório](https://github.com/ZhengyiLuo/PHC). PHC foi referência para testar recuperação sem estabilização externa. Sem treinamento ou reutilização de código, pesos ou dados de PHC. Licenças de raiz BSD-2-Clause em Pinocchio e TSID. Existem cabeçalhos legados LGPL no TSID, a rever antes de qualquer redistribuição. PHC indica BSD-3-Clause-Clear para o código. A autorização dos checkpoints não foi estabelecida. [SMPL](https://smpl.is.tue.mpg.de/modellicense.html) e [AMASS](https://amass.is.tue.mpg.de/license.html) têm termos próprios. Nenhum binário de terceiro acompanha o ensaio.

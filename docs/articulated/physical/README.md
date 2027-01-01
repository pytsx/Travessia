# Controle físico experimental · FI e CO

Base `aba8d4f686f8d4f777b3e4132822d116eb6e7685`. A [#452](https://github.com/pytsx/Travessia/pull/452) preserva a pesquisa de transferência. A [#488](https://github.com/pytsx/Travessia/pull/488) e a [#505](https://github.com/pytsx/Travessia/pull/505) mantêm o laboratório R4–R6 em um backend independente. Ele não participa desta candidata. Nenhum arquivo de treino, pesos ou perfil de projeto foi substituído.

## Autoridade na base

| Fase | Quem decide e quem aplica |
| --- | --- |
| Marcha | O host fornece intenção. O KCC varre o deslocamento. O compositor e o IK do suporte resolvem a planta e o esqueleto. |
| Impacto | O piloto consome um empurrão autorizado uma vez. A recusa devolve o empurrão ao host. A aquisição usa a postura carregada e a velocidade anterior. |
| Posse dinâmica | O pool de corpos cria uma única cadeia Rapier. O sampler de referência mantém o relógio e cede a pose ao corpo físico. O mundo avança uma vez por passo de 1/60 s. |
| Queda e subida | A resposta escolhe os alvos dos motores. A base também aplica momentos externos à raiz e ao tronco. O orçamento de PD mede esforço pedido, não o torque exato do solver. |
| Adoção | Depois de estabilizar, uma consulta sem movimento testa o KCC. Só a confirmação preserva a pose em coordenadas mundiais e libera a cadeia. A marcha comum pode então prosseguir. |

## Diagnóstico da base

Os seis casos de marcha com 110,56 N·s retomaram no passo 539, 449 e 406 em piso plano e 571, 542 e 434 em rampa de 19,615°, respectivamente a 180°, 150° e −150°. No painel de nove visitas do jogo, o piloto físico retornou em seis. Só o duplo lateral ficou abaixo de 4 mm no episódio inteiro. O pior par foi coxa direita e mão direita na borda, 57,156 mm. A revisão não parte de 0/6.

Na base, a margem de equilíbrio pode usar proximidade sem reação. Além disso, os índices geométricos e os pontos do solver não têm correspondência garantida. Para a candidata, cada manifold fixo exige impulso vertical positivo e ponto do solver no próprio manifold a até 2 mm. A leitura agrega pontos por membro, sem transformar sondagens no ar, paredes ou outro ator em apoio. A posição é o centro dos pontos próximos ponderado pela carga por manifold, não um centro de pressão exato.

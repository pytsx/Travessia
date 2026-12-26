# Evolução natural dos dons — piloto

A progressão não exige gastar memórias. O Livro dos dons (U) consulta a prática, o nível atual e o próximo benefício. Os desbloqueios por capítulo e pela origem continuam iguais. O perfil antigo mantém ranks, pontos/memórias e chaves de recompensas; não se converte o contador global de feitiços em experiência de um dom específico.

O piloto declara **8 efeitos úteis** para I→II e **mais 24** para II→III. É uma hipótese de calibração, não um número irreversível. O motor valida os limiares e recebe o token de uma ação paga com sucesso. O jogo confirma:

- Brasa: contato com alvo vivo que sofreu dano ou ruptura; disparos errados não contam.
- Geada/Laço/Raio/Vendaval/Eclipse: efeito real sobre alvo elegível (dano, estado ou impulso); um único avanço por conjuração, mesmo para vários alvos.
- Alento: restauração efetiva, dano de Renascença ou a intervenção ritual válida.
- Véu: interceptação, atenuação efetiva de dano de área ou empurrão da versão carregada.
- Ritual concluído: uma ação útil, sem contar repetidamente preparar um mesmo obstáculo.

Uma tentativa recusada, sem mana, em recarga ou sem efeito não pontua. O token é transitório e só vale no livro que o criou. O contador é persistido por dom; as memórias permanecem intocadas. Uma promoção não altera o rank/custo de um projétil ou ação previamente aceita. A apresentação recebe o rank e a variante do cast e um evento `abilityRankChanged` depois da resolução/persistência.

## Evidência do ritmo

Replay canônico determinístico de oito regiões (seeds 234890–234897, passos 60 Hz, entradas normais, três origens) comparado com o histórico de baseline sem progressão natural. A versão com evolução utiliza guarda/salto legítimos na última fase do Carcereiro até observar a segunda onda física; mantém todas as assinaturas dos oito guardiões e a conclusão integral.

| Origem | Frames baseline | Frames após | Selva | Brasa III (capítulo/tempo sim.) | Geada III |
|---|---:|---:|---|---|---|
| Brasa | 26940 | 24584 | II (31,6s) | 2 / 92,1s | 4 / 274,8s |
| Geada | 27378 | 24453 | I, 7/8 | 3 / 132,8s | 4 / 239,7s |
| Laço | 27772 | 24928 | I, 2/8 | 2 / 120,6s | 6 / 333,7s |

Ao final, Brasa/Geada chegaram a III nas três jornadas. Laço terminou I com 4/8, 4/8 e 6/8, Alento I com 2/8, 3/8 e 2/8, Véu I com 1/8 em cada. Raio/Vendaval/Eclipse permaneceram I, 0/8: a estratégia do replay favorece ataques de espada, Brasa e Geada. Isso é especialização por prática, não falta de execução dos outros dons; os testes específicos exercitam todos os oito. Nenhuma origem começou com XP inventado e nenhuma chegou a III na Selva.

Os tempos simulados são de um executor automatizado, não medidas de jogadores humanos. O replay não demonstra a duração da vinheta cinematográfica, que usa relógio próprio. Para reproduzir os registros por capítulo e promoção:

```sh
node --import ./tools/test-physics.mjs --test games/divina-comedia/tests/travessia.test.mjs
```

Os limiares devem ser revistos com uso real, especialmente para habilidades de defesa e suporte que são usadas menos do que ataques ofensivos. Não alteramos valores de dano, recarga, custo, efeitos ou dificuldade dos ranks existentes para compensar a progressão.

## Apresentação da evolução

A transição de rank entra numa fila curta após a ação que a conquistou. O motor fornece a sequência genérica independente; o jogo declara a coreografia, a câmera e a luz. A apresentação de 2,45 s congela o passo de simulação, não avança IA, projéteis ou recarga; nenhum efeito de combate é aplicado enquanto o mundo está congelado. A elevação de 0,62 m pertence à cópia visual do ator, não ao seu corpo físico. A câmera temporária é sempre ocular (primeira pessoa), mesmo quando o jogo estava em terceira pessoa. Uma transição curta escurece a troca, o viewmodel mostra apenas braços/mãos nativos e a pose de release usa taxa 0,65. A câmera e o modo do jogo não são alterados; após pousar, ambos retomam de onde estavam. O domínio oferece o gesto carregado quando possui uma variante forte; caso contrário, utiliza a normal. A apresentação forma o poder e o emite visualmente numa camada camera-local isolada: Brasa tem uma trajetória, Geada e Vendaval uma área de expansão, e os dons de ligação/proteção/recuperação têm representações próprias. Ao concluir (inclusive ao pular), a evolução consome uma única autorização transitória e libera no mundo o dom adquirido com as mesmas regras de um cast carregado (normal se não houver variante), sem custo, recarga, XP ou contagem de cast adicionais. Brasa lança um único projétil físico com colisão e explosão originais; Geada usa sua área e linha de visão reais; dons de suporte preservam seus efeitos, sem dano artificial. O bônus não resolve automaticamente os rituais da campanha. Interromper por perda de foco ou abandonar o capítulo descarta as autorizações pendentes sem reverter o rank durável; não há recuperação do bônus no save. Entradas sustentadas precisam ser liberadas antes de rearmar.

A primeira fatia de novos gestos inclui **Brasa II e III** e **Geada II**. A Geada mantém a forma II no rank III enquanto não existir uma terceira forma autoral; os demais dons ainda usam seu gesto base. O rank I aprovado não foi substituído. Os perfis de níveis mais altos alteram a posição/orientação das palmas e a mistura por dedo entre repouso e a curva nativa capturada, sem criar outro rig, alongar ossos ou modificar a lógica dos golpes. A mesma seleção por rank/variante do cast aceito serve ao corpo, à primeira pessoa, ao efeito de mãos e à vinheta. A promoção não muda o gesto do cast ainda em curso: a prévia mostra o gesto adquirido e o próximo cast normal o utiliza. A demonstração visual deve ser julgada pelos quadros reais do navegador, não por estas descrições.

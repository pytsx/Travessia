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

A transição de rank entra numa fila curta após a ação que a conquistou. O motor fornece a sequência genérica independente; o jogo declara o tempo de apresentação e a câmera. A proposta usa 4,05 s e carga real de 0,85 s a 25% de velocidade (3,40 s de apresentação). A subida e a descida se sobrepõem à carga e à neblina temporária da cena: Perfil óptico compartilhado da engine (3,5 m a 1,5% de transmissão), FogExp2 nativo e cor coerente no céu/horizonte, água e efeitos atmosféricos próprios; tudo alterado exclusivamente durante o draw e restaurado, sem tela preta. Um perfil menos extremo para pontes (12 m a 8%) está declarado para uso futuro e ainda não substitui o fluxo das pontes. A densidade diminui quando o anel nativo de Vendaval, em cor de neblina, se expande na aterrissagem (representação visual da dispersão, não simulação física de fluido). Os dois momentos consomem tokens de impulso independentes; a ação declarativa sem dano desloca somente sombras elegíveis, visíveis, vivas, de raio 3 m via KCC, com falloff suave, até 0,65 m na subida e 0,45 m na aterrissagem. Chefes, protegidos, aliados e atores ocupados não são deslocados. Um recuo corporal usa o clipe nativo de hit exclusivamente na pose visual dos alvos realmente deslocados, não toca em timers, HP, ataque ou IA. O resto da simulação continua congelado. A câmera temporária é sempre ocular e enquadra punhos reais; o renderer usa exatamente a rotina normal de formação do dom. Não há projétil ou área de prévia enquanto congelado. Na volta, uma autorização transitória é consumida, o renderer apresenta imediatamente a emissão real do dom no mesmo frame antes do próximo tick. A recuperação visual usa o rank adquirido sem alterar a seleção do jogador. Sem custo, recarga, prática ou contador de cast adicionais. Pular libera uma vez no retorno; interrupção por foco ou saída descarta o bônus efêmero sem perder o rank durável.

A primeira fatia de novos gestos inclui **Brasa II e III** e **Geada II**. A Geada mantém a forma II no rank III enquanto não existir uma terceira forma autoral; os demais dons ainda usam seu gesto base. O rank I aprovado não foi substituído. Os perfis de níveis mais altos alteram a posição/orientação das palmas e a mistura por dedo entre repouso e a curva nativa capturada, sem criar outro rig, alongar ossos ou modificar a lógica dos golpes. A mesma seleção por rank/variante do cast aceito serve ao corpo, à primeira pessoa, ao efeito de mãos e à vinheta. A promoção não muda o gesto do cast ainda em curso: a prévia mostra o gesto adquirido e o próximo cast normal o utiliza. A demonstração visual deve ser julgada pelos quadros reais do navegador, não por estas descrições.

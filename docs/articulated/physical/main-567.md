# Controle experimental após sincronizar com f2ddfea3

O controle permanece experimental. Na campanha de desenvolvimento 234903, os dois passaram, com 531 ticks de marcha no padrão e 617 na candidata. Nas nove visitas originais o padrão obteve 1/9 aprovações estritas e a candidata 0/9. Nas quatro seeds independentes ambos obtiveram 0/4. A candidata perdeu os 554 ticks de marcha da referência em 632149. A menor penetração em alguns casos não compensa a perda de recuperação.

A tabela reproduz os campos strict, walking, last e mm do piloto. As duas execuções usam a mesma versão integrada, com ACTIVE=0 (A) e ACTIVE=1 (B). Nenhum treino ou alteração de limites.

| Visita | Seed | A estrito | A marcha | A fase | A mm | B estrito | B marcha | B fase | B mm |
|---|---:|---|---:|---|---:|---|---:|---|---:|
| campaign | 234903 | sim | 531 | settle-up | 3.65 | sim | 617 | settle-up | 2.46 |
| diagonal | 234891 | não | 0 | gather | 3.57 | não | 0 | blocked | 2.98 |
| margem | 237802 | não | 206 | settle-up | 3.27 | não | 0 | press | 4.34 |
| outra-rota | 234898 | não | 373 | transfer | 21.00 | não | 0 | transfer | 12.40 |
| frente | 234891 | não | 532 | settle-up | 5.76 | não | 559 | settle-up | 1.67 |
| lateral | 234891 | não | 511 | settle-up | 4.88 | não | 0 | blocked | 3.55 |
| degrau | 237802 | não | 0 | — | — | não | 0 | — | — |
| segundo | 234891 | não | 584 | settle-up | 5.68 | não | 0 | gather | 14.25 |
| duplo-lateral | 234891 | sim | 486 | settle-up | 3.55 | não | 0 | gather | 5.92 |
| borda | 237802 | não | 0 | transfer | 57.16 | não | 0 | press | 7.98 |
| field-410267 | 410267 | não | 0 | settle-up | 5.52 | não | 0 | transfer | 2.99 |
| field-518843 | 518843 | não | 0 | gather | 2.55 | não | 0 | transfer | 7.97 |
| field-632149 | 632149 | não | 554 | settle-up | 4.14 | não | 0 | blocked | 4.04 |
| field-785071 | 785071 | não | 0 | settle-up | 3.85 | não | 0 | press | 10.17 |

Repetir para cada valor de ACTIVE com diretórios OUT separados, executando os comandos abaixo.

    node tools/physical/game.mjs
    node tools/physical/game.mjs campaign
    node tools/physical/game.mjs field-410267 field-518843 field-632149 field-785071

As suítes focais de locomoção, dinâmica, contato e água passaram em duas execuções de 26 e 77 testes com sobreposição. O cenário de caixa agora cobre explicitamente a primeira fileira bloqueada e a rejeição de uma alternativa molhada. O CI original não registrou a seed da caixa, portanto o teste determinístico demonstra esse modo de falha sem identificar com certeza a disposição daquele mapa.

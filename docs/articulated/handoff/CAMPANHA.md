# Apoio e proteção no controlador compartilhado

Base de comparação `cf1ae0fea8acf4290f3ecd857299d26d40f09e90`. As PRs continuam independentes. O ensaio usa o mesmo passo de 1/60 s. A e B preservam o mesmo rig, a mesma aquisição, o terreno e o disparo pago.

| Estudo | Manter | Limite observado |
|---|---|---|
| #347 fe140a2 | captura, ensaio de perturbações e orçamento | 6 → 12/16 sem queda continha passos KCC. Não contar como passada por torque |
| #352 043729c | momento centroidal, separação entre impulso e demanda | 0/2 recuperações na campanha sem assistência. Descartada a substituição por dinâmica inversa |
| #353 a53d758 | prever chegada do braço e respeitar o tempo disponível | 21/21 retornos não compensam mais assistência e penetração na campanha. Excluir o atuador experimental |
| #358 248e5cd | reação normal por contato, ponta/calcanhar, teste da face finita e alcance do lado livre | 12/12 adicionais, mas nenhuma ativação lateral em quatro disparos. Não substituir pelo casco convexo nem assumir que todo tiro vem de lado |

## Autoridade e contraprova

O compositor e o IK alimentam a pose de entrada em `studio/body-npc.js` e `games/divina-comedia/src/dizimo-pilot.js`. O host autoriza o evento de combate. `intent.js` consome uma borda por serial. `controller.js` entrega ao corpo dinâmico. `dynamics.js` mantém autocolisão, restrições, pares adjacentes filtrados e um passo compartilhado. `response.js` arbitra os alvos antes de `driveAxis`. O KCC só readquire após o teste de adoção. O teste da ponte lê o recibo em after(), após a publicação de todos os atores.

A observação opcional em `tools/body-campaign/observer.mjs` acusa dupla escrita no mesmo motor. Registra separadamente o golpe, os impulsos angulares de postura e de subida e as vias legadas. A soma de módulos de impulso angular direto (N·m·s) não cancela pares opostos. A energia cinética usa a inércia principal e a orientação de cada corpo. Os ganhos e a demanda do motor não medem torque entregue. O impulso normal do Rapier é medido. O atrito do solver é um coeficiente, a velocidade tangencial é cinemática.

```sh
node tools/body-load-audit.mjs dist/before --support > dist/before.json
node tools/body-campaign/body.mjs
```

A primeira série é o contrato de 46 tomadas, 31 com retorno. Na segunda use EXTRA=1 para os 12 adicionais, REFERENCE=1 para reexecutar as 31 físicas, OUT para separar destinos. Guarde o JSON original em UTF-8. O erro de âncora é o afastamento dos pivôs da junta, distinto da profundidade nativa e da distância pele–apoio.

# Consolidação da #452

A arquitetura e os resultados originais estão preservados em 83239b5. Na primeira revisão, a decisão é a da #420. Em transferência sentada, com ambas as solas carregadas, recolhimento esgotado, captura atrasada e contato dominante entre os pés, abrir o joelho do pé com menor reação. Manter a escolha até reiniciar. A seleção F e o passo alternativo são exclusivos de pesquisa.

## Reserva prospectiva

Antes de alterar o predicado, fica fixada uma aquisição nova. Partir do checkpoint de Selva 234890, atravessar para Aqueronte 234891 com o elenco intacto e aguardar 11 atualizações adicionais após a primeira oportunidade de tiro, mantendo a mira por entrada normal. Uma Brasa no guarda 100 e recuo entre 36 e 179. Registrar o primeiro resultado mesmo sem impacto ou retorno. Não ajustar a partir dele. A pose, o relógio e as reações devem vir da partida, sem recortar a aquisição bilateral. Réplica 26/27 e reserva 22 são controles exploratórios já conhecidos.

## Paridade na sincronização com 5e3fa94

Os 35 campos de cada uma das 104 linhas B foram reproduzidos exatamente, inclusive as janelas de assistência, cargas, profundidades e falhas. Foram 18/24, 12/32 e 6/48. A perturbação de 15° da calibração continua sendo um fracasso de B. Para repetir na raiz com Node 24, executar em PowerShell.

```powershell
foreach ($split in 'reference','validation','replication') { node tools/body-campaign/matrix.mjs B $split dist/parity }
node tools/body-campaign/parity.mjs
```

## Onde o movimento parava

Cada atualização em transferência registra, antes da atuação, o par dominante, profundidade, reações normais em N, distâncias das solas em m, apoio fixo, margem de captura, atraso longitudinal, alcance e vetos de extensão. A análise usa a primeira condição falsa por atualização e, por tomada, a condição mais avançada atingida. O número de quadros bloqueados em cada teste de extensão não é aditivo. A ausência de decisão não implica que a única saída seria soltar um pé. Nove das 59 falhas sem decisão chegaram à estabilização.

| Último requisito que faltou a B | Reserva | Réplica |
|---|---:|---:|
| Recolhimento completo | 2 | 5 |
| Dois pés em contato com reação | 8 | 21 |
| Atraso longitudinal acima do alcance | 0 | 2 |
| Autocontato dominante | 4 | 4 |
| Par bota–bota, embora houvesse bota–canela | 4 | 9 |

Na réplica 26 a bota direita estava presa com 154 N contra 98 N na esquerda. A direita continuou mais carregada nas 99 oportunidades. A política mantém o bloqueio. Na 27 a esquerda passou de 237 N no quadro 460 para 181 N no 465, contra 190 N na direita. Só então o motor pôde abrir o joelho esquerdo. A estabilidade chegou em 692. O movimento preserva a duração, os limites e a assistência angular existentes.

No novo caso bota–canela, a bota presa precisa ser a mais leve, tocar o piso sem folga positiva e ter reação num apoio fixo. Ambas as solas precisam estar na faixa de 2 mm do contato, agora limitada também do lado da penetração para admitir esta manobra. O caso 22 da reserva tinha o outro pé 2,9 mm dentro do piso no primeiro bloqueio e a bota presa ainda 0,81 mm acima. A nova manobra ficou vetada durante toda a tomada. O pico de 7,700 mm foi preservado. O controle exploratório G anterior tinha alcançado 8,188 mm. Não se altera o pareamento de colisão do Rapier.

Dos 80 casos conhecidos fora da calibração, P passou de 18 para 20 estáveis com ganhos nas réplicas 24 e 27 e nenhuma perda. Houve sete liberações novas. A reserva 18/19 e as réplicas 28/29/42 chegaram à estabilização sem completar os requisitos. Nas outras 97 das 104 tomadas, toda a série de assistência e os demais resultados físicos exportados foram iguais. Nenhum aumento individual de penetração máxima, penetração na subida, autocontato dominante, erro de âncora, pico de impulso na cabeça ou demanda máxima. Estes são casos reabertos, não uma estimativa de generalização. Máximos de 23,17 e 26,02 mm continuam sendo defeitos conhecidos do conjunto reservado.

Também foram descartadas as tentativas locais de abrir o joelho oposto à bota presa e de antecipar a rolagem do tornozelo. A primeira não estabilizou nenhum dos 13 casos. A segunda aumentou em 0,805 mm a penetração na subida da réplica 27.

[Comparação individual, inclusive falhas](transferencia.csv) · [Condições decisivas e contagens](bloqueios.json). A coluna B é o controle histórico. P usa o código de produção sem injeção. Para reproduzir com as leituras completas por quadro, use um terminal sem filtros de casos.

```powershell
$env:TRANSFER_TRACE='1'
foreach ($split in 'reference','validation','replication') {
  node tools/body-campaign/matrix.mjs B $split dist/baseline
  node tools/body-campaign/matrix.mjs P $split dist/current
}
node tools/body-campaign/parity.mjs dist/baseline
node tools/body-campaign/transfer-report.mjs
```

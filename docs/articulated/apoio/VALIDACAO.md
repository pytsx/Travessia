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

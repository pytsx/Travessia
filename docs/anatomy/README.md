# Calibração regional da fábrica de corpos

Auditoria feita sobre a main em `0f2ff608`. O piloto é uma opção explícita da receita v1
(`referenceProfile: "shoulder-v1"`). A ausência da chave preserva a composição procedural atual.
O arquivo [de contrato](../../tools/anatomy/profile.schema.json) fixa ordem, dimensões, eixos e unidades.
Uma mudança semântica exige outro identificador para permitir reabrir personagens salvos.

| Caminho em engine/src | Responsabilidade e fronteira |
| --- | --- |
| body-recipe.js, body-editor.js | Validar JSON, semente, edição e reabertura. Guardar apenas o identificador com os parâmetros autorais. |
| procedural-human.js | Topologia e pose em T comuns. X positivo à esquerda do personagem, Y para cima e Z anterior. A clavícula é pai do braço. A escápula não tem junta independente. |
| body-factory.js, body-composer.js | Uma composição por receita sobre a referência em resolução integral, com cache, correção e rejeição de corpos inválidos. |
| body-proportions.js | Projetar largura, comprimentos, razão dos segmentos e envergadura nos intervalos da engine antes de ajustar rig e superfície. |
| body-layers.js, body-muscles.js | Relevo compartilhado entre pele e roupa, depois corretivos com alavancas medidas no rig ajustado. Evitar custo científico no laço de animação. |
| humans.js | humanCharacter, humanRig e ajuste do vestuário por fitPoint. Preservar índices, pivôs e vínculos. |
| body-physics.js, articulation/recipe.js | Integrar volume e centro sobre triângulos orientados, medir segmentos com pesos da pele e derivar os descritores usados pela articulação. Manter os limites e o controlador. |

## Contrato de evidência

O JSON do jogo contém somente comprimentos em metros, correlações de Pearson sem dimensão e contagens.
As estatísticas ANSUR II mantêm os dois grupos militares separados. Um ponto de superfície de Ruescas
não determina a junta interna. Cada lado permanece no referencial publicado até o cálculo de diferenças locais.
Comprimentos ótimos das fibras de Seth parametrizam o relevo e não medem a superfície do deltoide.
A calibração artística combina relações adimensionais. Não constitui a reconstrução de um indivíduo.

O relatório fora do jogo deve distinguir observações, estatísticas, modelos e derivações, listar os
identificadores de origem, as licenças, as alterações e os hashes. O inventário de 206 ossos é nominal.
Não há suporte para completar contornos, centros articulares internos, rosto ou cavidade oral por interpolação.
Limites OpenSim descrevem o modelo. O caso cadavérico de 104 anos fica excluído da calibração.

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

Veja as [provas e a comparação visual](provas.md).

## Ativar e reproduzir

No Divina, abra **Editar corpo → Receita → Ombros e braços**. O botão alterna
entre Padrão e Perfil v1 e preserva os controles atuais. Gerar uma semente com
o perfil ligado usa os controles correlacionados. Restaurar base retira a escolha.
O editor pré-jogo e a pausa usam o mesmo componente. Exemplo de entrada na engine

```js
const character = compileHumanBody(null, {
  version: 1, model: 'woman', seed: 817, referenceProfile: 'shoulder-v1',
  body: { height: 1.65, shoulderSpan: 0.15, muscle: 0.45 }
})
```

O build comum usa o [perfil versionado](../../engine/src/shoulder-v1.json).
Para conferir a distribuição sem os originais, execute `npm run anatomy:verify`.
O verificador Node lê o contrato, confere hashes do manifesto e dos produtos,
proveniência das fibras e marcos, dimensões, lateralidade, simetria e fatoração das matrizes.
Não precisa de Python, rede ou pacote adicional.

Para recompilar, use Python 3.10+ no PATH como `python`, apenas biblioteca padrão.
Guarde os originais fora do checkout. No PowerShell, aponte as variáveis para o ZIP
e para a pasta que contém diretamente o manifesto, respectivamente.

```powershell
npm run anatomy:compile -- --dataset "$env:ANATOMY_DATASET"
npm run anatomy:compile -- --dataset "$env:ANATOMY_DIRECTORY" --check
npm run anatomy:verify
node --test tests/anatomy-compiler.test.mjs
```

Sem `--check`, o compilador regrava os três JSON rastreados. Com essa opção
ele exige igualdade byte a byte sem gravar. A prova opcional de reexecução
usa ANATOMY_DATASET e, se definida, ANATOMY_DIRECTORY. Os testes negativos
também alteram licença, frame, ID, unidade e versão em memória após a verificação
dos checksums. O ZIP é lido sem extração. Uma pasta com conteúdo extra ou
faltante é rejeitada. O hash do manifesto de entrada é fixo inclusive para
quem não tem o ZIP. Um novo lançamento exige revisão da seleção, das licenças,
do contrato e do hash do manifesto de saída fixado no verificador.

| Produto | Escopo |
| --- | --- |
| [Manifesto, créditos e licenças](manifest.json) | 25 chaves, 23 URLs, 22.671 observações, cobertura por frente e hashes. Só fontes com `selected` fornecem valores. |
| [Evidência de controle](evidence.json) | Recorte de estatísticas e parâmetros em unidades nativas, com IDs, localizadores e frames. Fora do jogo. |
| [Perfil v1](../../engine/src/shoulder-v1.json) | Comprimentos em metros arredondados a nove casas, amostras e submatrizes de correlação compartilhados. |

## O que cada fonte governa

| Estrutura | Uso e evidência | Limite |
| --- | --- | --- |
| Envergadura, proporção dos membros e largura | ANSUR II, matriz absoluta de seis dimensões por grupo. Condiciona a geometria em T e as posições de ombro, cotovelo e punho. | 4.082 homens e 1.986 mulheres militares. Os dois modelos da engine selecionam o grupo correspondente. Sem inferência clínica ou população universal. |
| Clavícula, acrômio e axila | Ruescas 2025, oito médias externas em XYZ, separadas por lado. Diferenças locais guiam inclinação, profundidade, dobra anterior e posterior e a raiz da clavícula. | X positivo à direita na captura. Y superior e Z anterior. A postura capturada difere da pose em T. Não transplantar coordenadas globais. |
| Deltoide e peitoral | Seth et al. 2019, tabela 1. Comprimentos ótimos de três feixes e do peitoral clavicular orientam a extensão dos campos de relevo. | Modelo. Amplitudes em mm e transição pele/músculo continuam escolhas artísticas. |
| Escápula e glenoumeral | Relevo posterior dependente da forma e do afastamento do braço. O pivô usa a variação da largura escapular sob os limites atuais. | Parcial. Sem ossos escapulares articulados adicionais, centro interno medido ou ritmo escapuloumeral validado. |
| Malha, roupa e rig | Mesma projeção para vértices, pontos do vestuário e suportes. Pesos do ombro reagem a largura e espessura. | Cobertura por amostragem e por imagem. Não garante ausência de toda interseção de tecido em movimento. |
| Massa, centro, volumes e apoios | Integração da pele e segmentos do rig ajustado. Kudzia et al. 2022, método proposto, fornece referências separadas de massa, centro longitudinal, comprimento e inércia nos eixos locais. | Estatísticas de estimativas de scans do lado direito, 10 homens e 11 mulheres. Não sobrescrevem a física. |
| Comprimentos e seção de úmero e ulna | Bertsatos 2025, médias, desvios amostrais e correlações entre distância máxima e área a 50%, por lado. Controle offline. | Coleções europeias. Contagem de ossos. Distância máxima do osso difere da distância entre pivôs. |
| Ombro e cotovelo direitos, bíceps e tríceps longos | OpenSim Arm26, crédito Reinbolt, Seth, Habib, Hamner, adaptação de Holzbaur. Frames, offsets, eixos, mapeamentos, coordenadas, limites e trajetos ordenados em frames locais. | Modelo CC BY 3.0. Sem acoplamento novo, pegada anatômica ou limite clínico inferido. Eixos constantes nulos mantêm a precisão original. |
| Cervical e membro inferior | Palmieri 2023, rotação cervical agregada. Charles 2019, volume e comprimento do reto femoral direito em dez adultos. Controle offline. | Medidas em graus e unidades originais. Não projetadas sobre o braço. |
| Contornos, centros internos, boca e rosto | Sem alteração nesta versão. | Cobertura incompleta. Nenhuma malha ou dado individual importado. |

O recorte científico usa a licença declarada em cada entrada da versão autenticada.
Atribuições, links dos termos e transformações acompanham os derivados. Fontes sem
versão CC BY identificada, inclusive o piloto Song, ficaram fora dos coeficientes.
Nenhum valor do caso cadavérico de 104 anos é usado. As chaves de fontes e
estruturas representam catálogos de estudos, sem equivalência automática entre eles.

## Ajuste e limites

A regressão linear usa média, desvio amostral e correlação com a estatura.
Fora de P01–P99 mantém a última proporção estimada e aplica escala da engine.
Para gerar a largura e os comprimentos, a fatoração de Cholesky da correlação
residual após condicionar na altura acopla três sorteios determinísticos.
Os sorteios são limitados e arredondados. Não se pressupõe normalidade conjunta.
Um controle fornecido pelo autor prevalece sobre o sorteio.

Em repouso a diferença para a envergadura alvo é distribuída entre cintura
escapular e membros. A covariância residual com a envergadura divide o ganho
entre os segmentos. Metade da diferença para a razão externa acrômio–radial
e radial–estiloide é transferida entre eles, conservando a soma. O peso de
50% é uma decisão de projeto pela diferença entre marcos palpáveis e pivôs.
As projeções de proporção e as correções da fábrica continuam soberanas.
O custo extra ocorre na composição, na edição e na inspeção das camadas.

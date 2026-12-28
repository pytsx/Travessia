# Devolutiva ao responsável pelos ensaios

Esta observação usa a referência da main em `286d8a7`. O [vídeo do percurso](jornada.mp4) foi gravado no Studio. A [comparação](comparacao.mp4) mantém a mesma câmera, o catálogo e os comandos nas duas metades.

| Janela | O que revisar | Fronteira |
| --- | --- | --- |
| 0,55–2,55 s | A transferência de carga melhorou no plano. Na escada o pé ainda troca de nível depressa ao sair de um apoio. No próximo passe, verificar a antecipação do joelho e a saída da ponta do pé com a câmera baixa. | O modelo trata o apoio na geometria real. Para o catálogo interessa uma curva de contato e balanço contínua no ciclo de marcha. |
| 2,55–4,20 s | O aceno pode usar mais antecipação dos olhos e da escápula, contra-rotação do tronco e relaxamento na volta. Comparar a leitura sem legenda e em vista lateral. | Catálogo de gestos. A camada de apoio deve preservar a intenção sem transformar o aceno em outra ação. |
| Após 4,85 s | No impulso frontal, mãos e antebraços chegam tarde. O braço fica próximo do eixo do tronco enquanto a face se aproxima do chão. | O catálogo pode fornecer intenção protetora. Seleção por tempo de contato, saturação, colisões e desistência são responsabilidades do modelo. |
| Cerca de 9–11 s | A subida ainda se parece com assistência pela pelve. Verificar a distribuição de carga em mão, joelho, ponta do pé e calcanhar antes de estender o quadril. | O modelo precisa condicionar cada fase aos contatos realmente disponíveis. A referência deve sugerir a estratégia e a silhueta, sem mover a raiz. |

## Coordenação com a #274

A #274 estava aberta em `15e1a96` durante a verificação. Uma cópia temporária combinou os arquivos de código e testes, sem publicar mudanças na outra branch. Quatro dos seis arquivos comuns combinaram automaticamente. Para os dois conflitos foram preservados os seguintes comportamentos.

- Em `engine/src/articulation/recipe.js`, validar também a resposta protetora declarada em `j.response`. Somente a prova de ancestralidade por ossos requer o rig carregado.
- Em `studio/animation-editor.js`, manter o seletor de estilo e o ensaio de esporte junto de **NPC físico**. Limpar campos opcionais antigos ao substituir o documento. Desabilitar o seletor de estilo no documento NPC da primeira versão, cujo contrato rejeita campos extras.

Na cópia combinada passaram os 28 testes de corpo, expressividade e Studio selecionados. A matriz de 14 execuções do resolvedor produziu JSON idêntico à branch deste piloto. Esta verificação não aprova visualmente a combinação nem adota uma PR em andamento. A autoria do catálogo e das referências continua com o responsável pelos ensaios.

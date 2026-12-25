# Travessia Studio

## Contrato e orçamento definidos sobre 7bc8279

O Studio é um editor separado. Somente o jogo define o catálogo de entidades, os limites e o significado dos parâmetros de terreno e missão. Um documento v1 contém game, title, terrain, mission e entities com ids locais. O runtime importa apenas o leitor de documentos e seu próprio esquema. A edição opera sobre cópias, com desfazer e refazer limitados a 64 revisões. A exportação inclui um JSON reeditável e um HTML autônomo, sem servidor.

Orçamento para os jogos sem cena externa em relação à main 7bc8279, antes da implementação

- Até 16 KiB adicionais por HTML de produção, sem biblioteca de edição, Rapier ou passes experimentais no pacote normal.
- Zero chamadas gráficas e triângulos adicionais em uma rota de tempestade idêntica. Comparar seis quadros em RGB e registrar p95, máximo e perdas do prazo de 33,33 ms. Investigar variações de p95 acima de 10% repetindo o teste.
- Uma única validação na abertura, sem desserialização no loop. Até 16 ms de mediana para validar e serializar 100 entidades no Node local.

## Como usar

Execute `npm ci` e `npm run build` na raiz com Node 24. A preparação inicial do modelo de voz precisa de rede. Abra `dist/studio.html` em Chrome ou Edge atual. A partir daí, tudo roda localmente. Não há serviço, conta ou upload. O build de um único jogo continua independente.

1. Escolha o jogo, edite o título, a seed e o clima. Arraste um objeto ou use a lista e os campos X/Z quando houver sobreposição.
2. Selecione o objetivo inicial. No modo sequencial os demais faróis seguem a ordem do documento. No livre prevalece a proximidade. No mar, altere o tempo em segundos e as posições de resgate.
3. **Testar** abre o jogo incorporado em um iframe. Fechar libera a URL temporária. **Exportar jogo** gera um HTML autônomo. **Salvar JSON** gera o projeto que o editor reabre. Cada jogo mantém seu histórico durante a sessão. Abrir um arquivo substitui a sessão daquele jogo. O progresso da campanha personalizada não sobrescreve o perfil.
4. Para voltar ao jogo normal, abra o HTML original. Sem o elemento travessia-scene o runtime executa a rota padrão.

A visualização superior é um mapa de posições. Use o teste 3D para inspecionar relevo e rotas. O catálogo se limita à Selva Escura e ao Atlântico. A floresta usa a seed no relevo, reposiciona objetivos na margem se necessário e preserva as outras sete regiões. No oceano, a seed altera as frentes meteorológicas. Os nove personagens têm IDs estáveis. O editor não prova a navegabilidade de todas as combinações possíveis.

## API e responsabilidades

```js
import {scene} from '@travessia/engine/scene'
import {schema} from './games/titanic/schema.js'
const codec=scene(schema)
const doc=codec.load(schema.initial())
doc.mission.duration=300
codec.validate(doc)
const json=codec.export(doc)
```

A engine valida formato e IDs, posições finitas, limites, referências e catálogo. O jogo publica schema.js com assets, configuração de missão, limites, nomes, marcadores e regras adicionais. Cada entidade tem id, kind, x, z e size em unidades do mundo. O documento v0 tinha seed na raiz. load migra para terrain.seed e weather automático sem alterar o original. Versões futuras, campos extras e referências inválidas são rejeitados antes de substituir a cena.

O Studio mantém o documento em memória, aplica cada comando a uma cópia e só registra a edição após validar. Ao exportar, insere JSON escapado no HTML do jogo já compilado. O navegador usa DecompressionStream para abrir os modelos gzip embutidos. Não há dependência de edição nos jogos. O build verifica a lista de imports do editor e o plugin de fronteiras rejeita dependências inversas. `npm test`, `npm run e2e` e `node tools/benchmark-scenes.mjs` cobrem contratos, execução offline e custo de serialização.

## Resultado

Em relação a 7bc8279 os HTMLs cresceram 4.220 e 3.817 bytes. Mediana de 0,47 ms para validar e serializar 100 entidades. O editor separado ocupa 46,49 MiB com ambas as aplicações. Na rota do benchmark da engine, os seis pares de capturas foram idênticos e as médias de chamadas e triângulos foram preservadas (238 e 388.481 no Éden, 236,56 e 163.896 no Titanic).

Primeira rodada compartilhando CPU com outros testes, p95 / máximo em ms antes e depois. Éden 1067,9 / 1206,6 → 827,7 / 1035,9. Titanic 560 / 713,6 → 575,8 / 1064,2. Todos os 48 quadros de cada execução excederam 33,33 ms em SwiftShader. O pico do Titanic e a variação no Éden exigem repetição isolada. A discussão do PR registra essa verificação.

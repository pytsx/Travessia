# Travessia Studio

## Laboratório 3D

Abra `dist/studio.html` depois de `npm run build`. O Studio inicia com um plano de 64 × 64 m e o mod menu aberto.

- Escolha um asset e clique no terreno. Clique em um objeto para selecionar. O inspetor ajusta posição, altura em relação ao solo, rotação, escala e colisão. A plataforma é alinhada à grade e usa a fundação da Travessia para cortar e sustentar o terreno.
- Use os eixos oficiais do Three para mover (W), girar no eixo vertical (E) e escalar uniformemente (R). Os incrementos de 0,25 m, 5° e 0,1 são opcionais. A prévia não grava o mundo; soltar registra uma única revisão e Esc cancela. Reinicie a simulação para editar pelos eixos.
- Arraste para orbitar, use o botão direito para deslocar a câmera e a roda para aproximar. **F** foca o objeto, **M** alterna os painéis e **Esc** cancela um posicionamento.
- Rode, pause ou avance a física em passos fixos de 1/60 s. A simulação dos corpos do Laboratório usa Rapier: esferas físicas, terreno, fundações, paredes de contenção e colisores simples de objetos. O bloco continua fixo por padrão; marque **Corpo dinâmico** para o piloto de empilhamento. Use **Disparar na mira** com trajetória reta ou balística; a consulta contínua de projéteis mantém a aproximação analítica e transmite o impulso ao corpo Rapier, sem outra integração de corpos. **Impulso +X** exige contato de apoio; reiniciar restaura as posições editadas.
- Gere colinas a partir de semente e amplitude. Salve o mundo em JSON e reabra para repetir o ensaio. O arquivo guarda a cena, o modelo do jogador, os modelos e ações dos NPCs e os arquivos usados. Selecione um humano no inspetor para escolher a ação que será reproduzida ao executar a simulação. Importe GLB ou glTF com malha e texturas embutidas, inclusive Meshopt comprimido, até 12 MiB por modelo. Veja os [limites e testes do importador](GLB.md).
- Digite `help` na barra de comandos. Por exemplo, `add ball 3 0`, `hills 173` e `impulse 6 0`. Os comandos operam o laboratório e chamam as rotinas da Travessia sem avaliar JavaScript digitado.

**Exportar HTML jogável** gera um arquivo local que inicia em modo de jogo, com a configuração atual e os modelos usados. A simulação começa na posição salva dos objetos. **Esc** permite inspecionar e editar o mundo no próprio arquivo.

**Jogar no mundo** coloca o jogador no laboratório. Escolha o perfil **Ação** (padrão) ou **Exploração** no menu Simulação. Use **WASD** para andar, **Shift** para correr, **Espaço** para pular, **V** para trocar de câmera e **Esc** para pausar e editar de novo. No perfil Ação, toque duas vezes na mesma direção WASD em até 250 ms para esquivar com a cápsula física real; há recuperação de 0,5 s após o deslocamento de 0,2 s. Exploração mantém a corrida, mas desativa esquiva. O perfil faz parte do JSON/HTML do próprio mundo, e projetos antigos sem perfil usam Ação. A indicação de velocidade mostra o deslocamento real do jogador; nenhum teste muda a posição autorada dos NPCs. Clique para capturar o mouse. Os cliques seguintes disparam o projétil configurado.

Em **Cenas dos jogos**, selecione o capítulo da Divina Comédia. Edite o catálogo da cena pelo mapa ou pelo inspetor. **Abrir jogo 3D** abre o jogo embutido e **Jogar capítulo** inicia o capítulo selecionado para teste. Depois de editar, **Aplicar alterações** recarrega a prévia na nova revisão. Use **Salvar projeto** para guardar as alterações dos oito capítulos e **Exportar jogo** para gerar o HTML offline com o menu de campanha, os confrontos e a progressão. O painel também abre e exporta cenas do Titanic. A URL `studio.html?view=scenes` abre essa aba diretamente.

## Gestos

Em **Gestos** ou `studio.html?view=hands`, selecione o corpo, o gesto e
um próximo gesto com a mesma máscara. Os sufixos E e D identificam os
lados. Duração e transição usam segundos antes do fator de velocidade.
A camada opcional tem prioridade superior à base, início fracionário
e máscara integral ou restrita a uma junta. Para estudar uma composição,
experimente **Entrelaçar dedos** com **Elevar indicadores entrelaçados**
como camada a partir de 0,5. Revise o contato sempre que mudar uma camada.

**Guardar como A** fixa a configuração atual. Faça alterações em B e
alterne entre elas no mesmo instante normalizado. Arraste a linha do tempo
ou clique em um marcador. As duas câmeras usam o mesmo tempo e a pose
de repouso nativa. A inclinação opcional de 1P enquadra os dedos mantendo
o FOV nativo e só existe na prévia. O ângulo e o detalhe mudam apenas 3P.
Gestos de dedos recebem apoio de punho explícito para ficarem visíveis.
**Cancelar** devolve a pose ao mixer. Sair da aba libera os recursos WebGL.

**Salvar JSON** grava a versão do catálogo, a edição e a configuração
`performance` para `createHandPerformance`. **Abrir JSON** revalida o
campo `editor` e recompõe a configuração localmente. A referência A, a
câmera e a fase não fazem parte do arquivo. A aba não edita os mundos, os
jogos ou seus saves. Veja os exemplos e limites em
[HAND-POSES.md](../engine/HAND-POSES.md).

Após os builds de teste dos jogos e do Studio, rode
`node tools/studio-hands-browser.mjs` com `CHROME_BIN` configurado.

## Piloto de corpos dinâmicos (limites e autoridade)

- O documento v1 continua compatível: bloco sem `dynamic` é fixo; `dynamic: true` habilita um corpo de translação livre, mas com rotação bloqueada no yaw editado. Não é um piloto de tombamento, malhas convexas arbitrárias, juntas, veículos nem uma migração da física dos jogos. Esfera dinâmica continua sendo definida pelo tipo `ball`.
- Rapier é a única autoridade de pose, velocidade e contatos dos corpos dinâmicos. O terreno segue a mesma diagonal de `terrainGrid`, a fundação tem colisor contínuo sob a plataforma, objetos sem colisão mantêm gravidade/terreno mas não interagem com outros corpos, jogador ou projéteis. Os atores usam colisores simples. Os modelos usam a caixa ou o cilindro declarado no asset, com um cilindro padrão quando não há metadados. O controlador do jogador lê uma cópia de consulta dos colisores correntes (não integra corpos dinâmicos); o resolvedor especializado de contato dos jogos não muda.
- O avanço é fixo, 60 Hz; após atraso maior que oito passos a simulação descarta o excesso, evitando o ciclo de recuperação infinito. Os impulsos pedem velocidade horizontal total de no máximo 140 m/s; CCD e contato Rapier governam a posição. Contatos na métrica são inícios de contato (incluindo terreno e limite), não o contador anterior de eventos iterativos de discos. O suporte usa a normal orientada, não contato com teto. A física de ponto flutuante admite tolerância pequena de contato (teste de repouso: até 1,5 cm); nenhuma força artificial corrige posições.
- Editar, desfazer, refazer ou reiniciar recria o mundo a partir das coordenadas autorais e libera o mundo/eventos Rapier anteriores. Nenhuma execução altera o JSON, inclusive após impulso. Sair do modo jogador preserva a simulação da edição atual; o usuário pode pausar/reiniciar. Os mundos dos jogos continuam independentes.
- Dependência já presente: `@dimforge/rapier3d-compat` **0.19.3**, licença Apache-2.0; [LICENSE do release v0.19.3](https://github.com/dimforge/rapier.js/blob/v0.19.3/LICENSE), cópia exata em `engine/licenses/Rapier.txt`. Nenhuma nova engine ou dependência de física é introduzida.

### Evidência e custo do piloto

`npm test` inclui regressões de projétil/impulso, chão, teto, pilha de dois blocos e esfera, fundação, objeto sem colisão, limite, reset e replay por passo fixo. `node tools/studio-rigid-bodies-browser.mjs` (após o build `--test` do Studio) verifica o HTML offline pelo importador, controles reais, métrica de contatos, campo dinâmico, desfazer, exportar e repetição do reset; o teste não lê um modelo privado de simulação no navegador. A prova numérica das posições é dos testes de engine, distinta da prova de interface.

`node tools/benchmark-studio-rigid-bodies.mjs /caminho/checkout-5602d47` compara o código real anterior com o novo, três mundos descartáveis por solver, 1.080 passos observados por caso, após aquecimento, incluindo projeções de poses e colisores. Em uma execução Node 24 no laboratório: p95 de 20 esferas foi 0,075 → 0,359 ms e de 100 esferas 0,269 → 1,428 ms; zero passos acima de 16,67 ms em cada caso. Rapier tem custo maior que discos 2D; o ganho é funcional, não de FPS. Os tempos são locais, dependem do hardware/carga e não medem renderização nem os jogos.

## Editor de cenas dos jogos

O Studio é um editor separado. Somente o jogo define o catálogo de entidades, os limites e o significado dos parâmetros de terreno e missão. Um documento v1 contém game, title, terrain, mission e entities com ids locais. O runtime importa apenas o leitor de documentos e seu próprio esquema. A edição opera sobre cópias, com desfazer e refazer limitados a 64 revisões. A exportação inclui um JSON reeditável e um HTML autônomo, sem servidor.

Orçamento para os jogos sem cena externa em relação à main 7bc8279, antes da implementação

- Até 16 KiB adicionais por HTML de produção, sem biblioteca de edição, Rapier ou passes experimentais no pacote normal.
- Zero chamadas gráficas e triângulos adicionais em uma rota de tempestade idêntica. Comparar seis quadros em RGB e registrar p95, máximo e perdas do prazo de 33,33 ms. Investigar variações de p95 acima de 10% repetindo o teste.
- Uma única validação na abertura, sem desserialização no loop. Até 16 ms de mediana para validar e serializar 100 entidades no Node local.

## Documentos de cena individuais

Execute `npm ci` e `npm run build` na raiz com Node 24. A preparação inicial do modelo de voz precisa de rede. Abra `dist/studio.html` em Chrome ou Edge atual. A partir daí, tudo roda localmente. Não há serviço, conta ou upload. O build de um único jogo continua independente.

1. Escolha o jogo, edite o título, a seed e o clima. Arraste um objeto ou use a lista e os campos X/Z quando houver sobreposição.
2. Selecione o objetivo inicial. No modo sequencial os demais faróis seguem a ordem do documento. No livre prevalece a proximidade. No mar, altere o tempo em segundos e as posições de resgate.
3. **Abrir jogo 3D** carrega o jogo no painel central. **Mapa** volta para a edição. **Exportar jogo** gera um HTML autônomo. **Salvar JSON** gera o projeto que o editor reabre. Cada jogo mantém seu histórico durante a sessão. Abrir um arquivo substitui a sessão daquele jogo. O progresso da campanha personalizada não sobrescreve o perfil.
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

### Prova de movimento do laboratório

`node --import ./tools/test-physics.mjs --test tests/studio-movement.test.mjs` mede a corrida e a esquiva nativas, limites e contato com NPC sólido. Compile os jogos de teste e o Studio com `node tools/build.mjs --test` e `node tools/build-studio.mjs --test`; `node tools/studio-movement-browser.mjs` (CHROME_BIN se necessário) usa o menu real, teclas Chrome confiáveis, Shift, quatro esquivas, desfoque e retorno à edição, verificando que o documento autorado permanece idêntico. Os NPCs atuais do laboratório são manequins com poses/ações selecionáveis: este perfil não declara IA, feitiços ou vinhetas específicas de um jogo.

- No Play do laboratório, **E** executa a interação contextual apresentada (empurrar bloco/esfera dinâmica sólida apoiada). A engine verifica alvo, alcance, cone, linha de visão e confirmação única no tick; o impulso usa o Rapier existente. No editor, E continua a girar o gizmo. Nenhuma transformação simulada é gravada no documento. Esta entrega não inclui agarrar objetos nem portas articuladas.

### Ambiente externo (piloto #140)

Abra **Ambiente e iluminação** no Laboratório. O perfil **Exterior natural** substitui a grade pela superfície com material iluminado, céu nativo, luz solar e atmosfera da engine. Configure clima, hora inicial, cor do solo e HDR opcional. O relógio climático avança apenas com a simulação; edição/reinício recuperam a configuração inicial. O material do solo usa a mesma geometria autorada/colisão; o perfil Liso é sem textura. Não adiciona chuva física, áudio climático ou água. Documentos v1 antigos sem ambiente continuam com grade. Autoria, histórico, JSON, reabertura e HTML local usam o mesmo perfil. Consulte [matriz de paridade](PARITY.md).

O recorte de superfícies acrescenta material de terreno florestal/rochoso, escala de repetição e micro-relevo. A Divina usa o mesmo gerador incremental de geometria e material, mantendo suas máscaras, texturas e paleta originais. A coleção opcional de três texturas CC0 da Poly Haven é compartilhada pela engine, carregada sob demanda no Lab, e incluída no HTML offline. O terreno físico continua sendo o campo autorado. A opção Lisa preserva a configuração antiga; documentos v1 anteriores sem seleção de material usam Lisa.

### Bacia de água rasa (recorte #140)
No modo **Exterior natural**, abra Ambiente e iluminação e marque Bacia de água rasa. O autor define centro, lado (4–16 m, alinhado ao grid), profundidade (0,10–0,50 m) e corrente máxima de 1 m/s. A engine escava o campo de alturas autoritativo preservando uma borda fechada; rejeita uma margem rompida, terreno já fundo ou orçamento de onda incompatível. O mesmo campo é usado pela cápsula Rapier, malha de terreno e superfície de água nativa com reflexão, ondulação, neblina e círculos de contato. Relógio único do host em 60 Hz; pausa/congelamento e reset não avançam a água pelo tempo de render. A corrente e a redução de passo usam as rotinas existentes no solver, sem fluxo em ar ou apoio elevado. Não é piloto de natação, gelo ou corpos flutuantes. Salvar/reabrir/exportar guarda só a bacia autorada; documento antigo permanece seco.

### Expressões

Abra **Expressões** na barra do Studio. Escolha um dos dois manequins e um perfil de cabeça. A prévia usa um retrato isolado, com a malha Quaternius e a API de [expressão da engine](../engine/FACIAL.md). O ângulo move a câmera de inspeção. O alvo em metros atua somente sobre os olhos. **Adicionar** combina até oito camadas. Edite a expressão, duração total, entrada, saída, intensidade, mistura, prioridade e máscara de cada camada. **Pré-visualizar** reinicia a composição. **Neutralizar** cancela a fala e libera a pose.

**Ouvir com pose** usa o mixer da engine e duas gravações já contidas no jogo offline. O build indexa os bytes existentes. Os marcadores temporais manuais em `preview-speech.mjs` são aproximações. O medidor mostra a abertura da mandíbula e o rótulo indica o visema solicitado. A cabeça inteira não articula a mandíbula. Os dois modelos não articulam os lábios. A legenda continua disponível, o áudio só começa por solicitação e o painel respeita movimento reduzido do sistema. Fechar a janela interrompe a reprodução.

**Salvar JSON** e **Abrir JSON** trabalham apenas com a receita v1, sem áudio, estado de jogo ou metadados da cena. Para validar offline depois do build de teste do Studio, execute `node tools/studio-facial-browser.mjs` com `CHROME_BIN` definido.

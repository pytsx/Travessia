# Veredas — contato com a madeira visível

## Contrato

A seleção de árvore é uma seleção de entidade (ID persistente), não de um ponto ou de uma célula. O alvo nominal guia a pose: a consequência depende do primeiro contato físico da lâmina na superfície de tronco realmente renderizada, do mesmo ID e dentro da faixa horizontal de trabalho existente (0,28–0,62 m). O testemunho real é reconsultado no mesmo tick e a posição deve coincidir em 1 mm; o alvo nominal continua congelado para a animação. O voxel conserva sua admissão de célula/ponto específica e sua tolerância de 45 mm. O resultado não autoriza um galho, outra árvore, obstáculo ou golpe sem superfície, e não altera as receitas de recursos, a matéria ou a persistência.

O catálogo procedural usa o mesmo modelo bruto imutável no LOD próximo e na consulta de superfície; pose, matriz, vento e relógio são compartilhados. O cilindro existente permanece um aproximador do controlador de movimento, não a autoridade do corte no jogo normal. O Rapier continua sendo o detector nativo; a opção de refinar o testemunho transiente de uma ferramenta usa consultas nativas limitadas de contato, preservando a classificação da superfície. Os antigos callers de projéteis não habilitam essa opção. O indicador de interface tem cache somente visual (6 ticks ou deslocamento de 0,10 m, invalidado pela revisão do mundo), nunca usado para autorizar um efeito. Durante o golpe, o alvo visual usa o alvo congelado. Os três modelos de superfície são preparados no carregamento para evitar o custo inicial de hover.

Não muda a textura, forma, escala, crescimento, IDs e LODs visuais atuais do Veredas. A adoção das opções orgânicas da #425 é uma etapa visual independente e exige novamente prova da mesma autoridade nativa.

## Evidência e limites

- 16/16 golpes pagos em dois carvalhos e oito aproximações KCC por árvore; só um caso requereu deslocamento lateral. Cancelamento, obstáculo, contato falso, pagamento único, save/reopen e matéria inalterada passaram. O teste de 72 segmentos do cilindro encontrou 61 que não intersectavam a superfície visível naquele ensaio.
- Em pose estacionária, duas posições de margem passaram em 60/60 amostras temporais cada, em ticks naturais 906–1260 da seed 4172; quatro posições passaram em 16/16 golpes após esperas distintas. Não representa todas as posições nem garante acerto impossível.
- A versão padrão (sem query) passou em navegador real offline, com controles nativos: espera de estabilidade, cancelamento sem recurso, golpe pago +4 madeira, contato após 70 ticks, persistência e mesma matéria. Teste de malha LOD1 renderizada mediu resíduo abaixo de 0,00004 mm na amostra; não confundir precisão numérica de um ensaio com precisão garantida universalmente.
- Bateria local: 1730/1730 testes, quatro builds e duas jornadas completas no Veredas (casa de 16 peças, edição/restauração de solo, cultivo, transição e reabertura). As medições são CPU/Chrome software, não FPS da GPU física.
- Em consulta CPU de três indicadores (480 ticks, ambiente de desenvolvimento), cache reduziu 1440 consultas novas a 240 (83,3%); não é um benchmark de FPS nem comparação GPU.
- O check do Veredas preserva todos os comandos e assertivas; o limite global aumenta de 30 para 40 minutos, após execuções anteriores cancelarem perto da parte final da jornada, mesmo com testes/build passando. Não altera o limite das assertivas individuais.

Reprodução: `npm run test:veredas`, `npm test`, `node tools/build.mjs --test veredas`, `CHROME_BIN=<navegador> node games/veredas/tests/axe-tool-browser.mjs`, `npm run e2e:veredas`. O teste navegador não inventa entrada: usa teclado/mouse, registra observação de malha e transações e verifica o resultado real. A posição legítima de trabalho é confirmada por amostras de leitura; não há repetição de clique irrevogável.

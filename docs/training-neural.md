# Travessia Studio — treinamento neural R4 e qualificação humana

## Resultado e limites

O Studio principal oferece um ambiente de treinamento de redes neurais, aberto por clique direito em personagem → **Treinamento neural · motor** (ou recurso homônimo em Painéis). O primeiro domínio implementado é motor corporal. Outros domínios podem declarar os mesmos contratos de política, observação/ação, sessão, histórico e supervisão sem inventar modelos adicionais.

A política R4 v8 vem como candidata B; A é a física de pesquisa sem rede, não o controlador de produção. R1–R3 continuam comparáveis e exportáveis; a reprodução histórica em JS fica explicitamente separada do treino R4. A queda da #284 (cerca de 2,6 s) é referência estética aprovada, não baseline físico nem motivo para relaxar os critérios. R4 não foi homologado: os ensaios reservados originais do Max tiveram 14/48 contra 17/48 na subida cega, 1/44 contra 2/44 no critério integral cego.

### Fluxo de supervisão

- Receba sugestões de episódios segundo os comportamentos menos qualificados ou configure impacto, terreno, marcha, massa, atrito, escala e obstáculos. Compare A/B em 3D, quadro a quadro, com contatos e métricas físicas.
- Marque o trecho e registre reforço, desestímulo, preferência A/B ou avaliação inconclusiva, com motivo e autorização. Apenas avaliações autorizadas da partição de treino entram na otimização. O voto não muda pesos imediatamente e não libera política.
- Execute/retome rodadas, compare as alternativas (inclusive as não escolhidas), valide na partição reservada e reverta B à versão parental. O servidor guarda recibos; o navegador guarda o estudo automaticamente quando permite. JSON de estudo preserva histórico e qualificação, JSON de política preserva pesos/inferência.
- **Testar B no NPC** usa o documento físico de pesquisa. **Testar B na Divina** abre uma sessão transitória e descartável, com Aqueronte inteira ou os encontros secos reais. Esc libera o mouse e o Studio volta ao mesmo estudo, restaurando capítulo/jogo/seleção sem salvar progresso. **Baixar teste da Divina** exporta HTML independente com política embutida, inferência JS e nenhum treinador necessário no jogo.

### Treinador Python real

R4 reutiliza o servidor e o algoritmo do Max #452 R4 (`tools/motor/trainer.py`, `learning.py`), sem segunda implementação de treino R4. O Python padrão aplica retropropagação/minibatches, modelo de preferência e perturbações; PyTorch continua opção de evolução, não dependência atual. O Studio executa os episódios no MESMO JS/Rapier do jogo/engine em passos de 1/60 s, envia observações físicas amostradas, referência CMU exata e avaliações autorizadas e testa as alternativas devolvidas. A engine verifica a inferência exportada contra as sondas Python, incluindo os limites no tempo e o alvo final. A seleção preserva tiers de impactos, êxitos integrais/na retomada e apoio; pode manter a versão anterior.

O treino R4 exige abrir o Studio pelo servidor local. No Windows, execute `Treinar.cmd` de um pacote completo; no repositório ou outro sistema use `python3 -B tools/motor/trainer.py --port 8765`. O servidor escuta apenas 127.0.0.1, valida Host, origem, credencial aleatória de sessão, JSON e limite de dados. Não permite navegação por diretório, CORS de terceiros nem uso de tickets já consumidos. A porta estável conserva o armazenamento local entre sessões; se usar outra porta, importe o estudo JSON. Sem o treinador, o HTML abre normalmente, compara, qualifica, salva e testa políticas, mas não treina R4. R1–R3 podem reproduzir seu treino legado local; o port de lote JSON legado nunca é apresentado como conexão R4.

## Arquitetura

- `engine/src/training-domain.js`: registro de domínios, contrato de política, identidade reprodutível e envelope de sessão experimental versionada.
- `engine/src/motor-policy-format.js`: parser e inferência portátil R1–R4; R4 fixa 58×8×1 resposta e 5×4×1 cadência, 510 parâmetros.
- `engine/src/articulation/research-v1/`: controle corporal de pesquisa do Max R4. Reutiliza o host Rapier em `rigidWorld` mediante provider explícito; módulos físicos padrão intactos. A cadência só modifica o período quando o controlador R4 declara o valor limitado; o caminho padrão não define esse valor.
- `studio/body-npc-document.js`: validação portátil separada da física experimental; nenhum carregamento da pesquisa no jogo publicado.
- `studio/motor/`: episódios, replay, worker, qualificação e UI; `trainer-client.js` usa o serviço loopback real. `studio/training/storage.js` salva checkpoints locais por domínio. `studio/training/domains.js` registra o domínio.
- `tools/motor/trainer.py`, `learning.py`, `rollouts.mjs`: servidor e treinador R4 do Max, e executor headless que usa os mesmos episódios JS/Rapier. O adaptador legado `trainer_exchange.py` preserva o fluxo anterior e não treina R4.
- `games/divina-comedia/src/motor-training-runtime.js`: entrada do teste descartável, sem ativação padrão. `dizimo-pilot.js` seleciona provider somente com sessão validada. O jogador normal/exportado do Studio não contém módulos de pesquisa, com cercas de build.
- O HTML dedicado da Divina é compilado da mesma aplicação; o Studio o reconstrói por delta sobre o payload normal, conferindo SHA-256 e evitando duplicar os assets grandes.

## Proveniência

Origem anterior (R1–R3): PR #452 head `82908df73c03c905543e74c3288b429a591ec2d2`. Origem R4: PR #452 head `90831eee2219fa1a434053cca1e79ffe92bf9f6c`. A documentação e dados originais do Max em `docs/articulated/neural/` não são resultados da presente composição. `R4.md` inclui a decisão de manter referência. A extração partiu da main #484 `9b028f56184921b41fc0da8944f73829cce82b1f`, tree `8475e5675d7dd22854a968508e50908b89c4ae85`, e foi composta com a main #485 `0145e32a0ca8f096f707962b3331dc0d3794d6a2`, tree `b118186471085ae31b8295400e101412ac64f22b`. A #452 inteira não foi integrada.

## Provas focadas desta extração

- Provas do Max R4, contratos históricos e cercas de produção passaram. O replay R1–R3 real anterior reproduziu evidência A/B exata entre versões no mesmo executor Node (876640ff/d96ee576, mesmas poses e métricas); não se promete identidade de bits entre navegadores e Node. JavaScript e Python verificam shape, ação bruta, alvo limitado e identidade do modelo.
- Aqueronte CPU, dois Dízimos reais, R4 v8 fingerprint 6c174ee6: 994 observações articulares ativas, 299 de cadência, modulação máxima 3,23%, zero fallback, sem emissão de save. R1 v8 fingerprint 46561c61 permaneceu com 528 ativações em 1.800 observações, zero fallback.
- Prova HTTP real, caso seed 142000: 399 passos articulares, 254 de cadência, 160 amostras. Voto fixture B→A e remoção da avaliação mudaram 458/510 pesos da primeira proposta em ambos contrafactuais; 24 comandos supervisionados. Seletor manteve a versão anterior (0 pesos escolhidos) por métricas físicas, não por ausência de influência humana. Validação independente após desligamento do servidor: A/B 1/4 subida e 0/4 integral. O serviço recusou Host estrangeiro, origem null, token errado, conteúdo não JSON e reaplicação do ticket.
- Build Divina normal e Studio R4 passaram. O jogador publicado tem zero módulos de autoria/pesquisa; o Studio inclui o worker, referências CMU e payload descartável.

Os testes de interface são fixtures automatizadas, não aprovação do proprietário. A versão experimental não substitui o controlador normal.

Comandos:
```sh
python3 -B tools/motor/test_trainer.py
python3 -B tools/motor/prove-r4-integration.py --output dist/r4-integration
node --import ./tools/test-physics.mjs --test tests/motor-trainer.test.mjs tests/motor-trainer-exchange.test.mjs tests/articulated-neural.test.mjs tests/training-domain.test.mjs tests/studio-body-npc.test.mjs games/divina-comedia/tests/dizimo-shared-host.test.mjs games/divina-comedia/tests/motor-training-session.test.mjs games/divina-comedia/tests/research-runtime-fence.test.mjs
node tools/build.mjs divina-comedia
node tools/build-studio.mjs
CHROME_BIN=/caminho/chromium FILM=1 node tools/motor/studio-r4-integrated.mjs
node tools/motor/stage-package.mjs dist/Travessia-Studio-R4
```

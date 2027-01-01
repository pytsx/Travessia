# FI e CO na Divina Comédia

Base de comparação `202a8bdc0c1858e6c729041ad55a6c3771e5ba0d`. A frente continua o diagnóstico da [#567](https://github.com/pytsx/Travessia/pull/567) sem alterar sua branch. A [matriz](https://docs.google.com/spreadsheets/d/1PVmf_XCV0IfhYPKIVe18U_9oQfwX0mLrun5NGRD8-2E/edit) permanece sob homologação do coordenador. As propostas abaixo se referem ao recorte observado.

## Limite de entrega

O controlador continua com os mesmos motores e critérios do padrão no jogo. A assistência angular histórica continua presente no padrão. Nenhum resultado assistido é apresentado como prova de recuperação livre. O estudo seco foi rejeitado para integração e está separado do código desta branch. Nenhuma política neural participa dos ensaios.

| Relação | Anterior | Proposta local | Evidência e limite |
| --- | --- | --- | --- |
| ART × RIG | 75% | 78% | Transformação mundial da pelve preservada nos oito retornos. Ainda faltam outras proporções. |
| ART × ANIM | Revisar | 70% | Primeira amostra após adoção sem salto da pelve nem passo duplicado. Falta medir todas as extremidades. |
| CORE × ART | 55% | 60% | Cadências virtuais de 30, 60 e 144 Hz sem alteração de pose em 234903. Falta GPU real. |
| KCC × ART | 50% | 50% | Adoção sem assistência insuficiente fora das duas demonstrações. |
| HOST × ART | 55% | 60% | Dois residentes, descarte e nova aquisição da mesma identidade de elenco. Conexão contínua pendente. |
| SAVE × ART | Revisar | 0% no piloto | O modo corporal bloqueia gravação. O recarregamento não restaura o estado físico. |
| WATERFX × ART | 0% | 55% no piloto | Um emissor por contato parcial em um jogo real com perfil fornecido no teste. Falta adoção de produção e saída da água. |
| ANIM × FACE | Revisar | 65% | Ação social com sorriso e gesto isolados. Falta NPC da campanha no ciclo completo. |

### Continuidade na troca de dono

Um ancestral externo ao buffer de pose deixa de aplicar a reação de dano durante a primeira amostra do host. A pose gravada no espaço local era reaplicada sob outra transformação. O controlador captura o osso raiz aceito no espaço mundial e, se o ancestral mudou, recompõe a pose local uma vez. A limpeza acompanha reset e mudança de origem. Não escreve a posição do corpo Rapier, não muda a permissão de adoção e não executa IK adicional.

Em 14 visitas com 1.020 ticks, antes e depois houve oito retornos. Fase, posição do ator, atuação, reação, penetração e relógio de pose coincidiram em cada tick. O salto caiu de 26,227–88,190 mm para menos de 0,001 mm. As 46 tomadas do painel padrão ficaram iguais, com 31 retornos entre as 31 dinâmicas. Mediu-se a pelve na fronteira de adoção, sem certificar o restante do corpo.

### Água

O host recebe, opcionalmente, `profileFor({source,rig,recipe})` com a calibração dos segmentos. A função deve devolver os volumes e os coeficientes válidos para aquele corpo. A calibração por malha roda no ensaio. Sem perfil o comportamento anterior é preservado. No modo calibrado o passo compartilhado usa o campo e o instante da região. Um segmento parcialmente imerso com arrasto dissipativo informa a posição do pulso. O instante e a fila continuam sendo os da superfície. A fonte normal do KCC é suprimida enquanto o corpo dinâmico possui o contato, inclusive se não houver pulso.

Na visita livre controlada 234891 a imersão parcial apareceu em t262. As duas superfícies receberam a mesma trajetória e produziram 62 pulsos cada uma, com 62 registros distintos entre as fontes. Não há soma de fontes. No controle seco, os 1.000 passos mantiveram movimento e zero pulsos. A prova lê uniformes reais do material. Falta medir a imagem final, saída da água, entrada e saída de outros agentes e custo em hardware de referência.

## Reprodução

Use a versão de Node e as dependências do projeto. Os comandos partem da raiz. Para observar a referência em um checkout limpo, copie apenas `tools/fi-co/game.mjs` e o teste de continuidade para a base. O teste vermelho na base é esperado.

```sh
node --import ./tools/test-physics.mjs --test tests/body-host-continuity.test.mjs tests/fi-co-evidence.test.mjs tests/fi-co-water-contact.test.mjs tests/action-pilots.test.mjs games/divina-comedia/tests/dizimo-shared-host.test.mjs
OUT=dist/fi-co/padrao node tools/fi-co/game.mjs
NO_ASSIST=1 OUT=dist/fi-co/sem-assistencia node tools/fi-co/game.mjs
node tools/fi-co/water.mjs
node tools/body-load-audit.mjs dist/fi-co/tomadas.json --support
node tools/build.mjs --test divina-comedia
BUILD=dist/test-index.html CASE=campaign PAIR=S PRESENT=60 EVERY=60 FILM=0 OUT=dist/fi-co/hz-60 node tools/fi-co/browser.mjs
```

Repita o último comando com 30 e 144. `CHROME_BIN` seleciona o binário se necessário. O parâmetro PRESENT exercita a apresentação do Cast, sem medir a taxa de renderização da GPU. Sem PRESENT, o navegador desenha o quadro e captura o canvas. O filme só recebe a reação de outro registro depois de conferir todos os passos dos dois ensaios.

`verify.mjs` recebe um ou mais arquivos de visitas compactados. Retorna código 1 quando algum registro não comprova a sequência completa. A referência assistida deve ser recusada. O verificador é específico às visitas com um único disparo e solas humanas sem alteração de escala, com raio de 55 mm. Ele exige os apoios medidos do estudo seco, recalcula geometricamente o centro e a captura e exige 12 passos estáveis antes da única adoção e 120 passos consecutivos de marcha real. Visitas com disparo duplo continuam sendo regressões e não entram como êxitos desse contrato. O máximo de 4 mm cobre toda a fase articulada, inclusive a queda.

## Resultado da investigação seca

| Seed | Mãos apoiadas | Duas solas sem carga nas mãos e margens válidas | Janela estável | Adoção | Maior série de marcha | Pico integral |
| --- | --- | --- | --- | --- | --- | --- |
| 234903 | 163 | 279 | 369–380 | 381 | 233 | 3,313 mm |
| 234891 | 172 | 296 | 372–383 | 384 | 231 | 2,418 mm |

Na 234903, suprimir só a realimentação de tornozelo deixou a margem em −29,97 mm no tick 380. Com ela, o pior valor dos 12 passos foi +0,071 mm. O resultado é sensível. Retirar só a redistribuição dos eixos do ombro também impediu o retorno nessa visita. O padrão com as duas vias de torque externo removidas não retomou em nenhuma das 14 visitas. O estudo seco devolveu duas e falhou nas quatro novas seeds e nas 31 tomadas dinâmicas do painel. Não incorporar o estudo. O próximo teste prioritário é a passagem de recolhimento para joelhos, separando o pico da queda do pico de apoio e repetindo as contraprovas em todas as visitas.

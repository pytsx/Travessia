# Colonização ambiental na Selva (campanha normal)

A distribuição de musgo continua sendo a camada de habitat PBR existente,
determinada por exposição solar, abrigo de copa, umidade habitual e relevo da
madeira. A evolução acrescenta memória lenta do clima *observado* e da umidade
física do solo; não cria material, passe, inventário de água ou regra de colisão.

Na Selva normal, a visita do jogo registra somente células de 10 m com árvores
autoradas. A identidade é o índice canônico regional de uma grade 16×16; o
centro da célula não depende da ordem das árvores. A boca da ponte pode remover
residentes: os IDs coincidentes preservam seus ganhos, novos entram neutros e
os já ausentes não executam callbacks. O agendador existente visita no máximo
10 células a cada segundo de simulação (60 ticks), em ciclos determinísticos
sem reposição. O ganho tem alvo limitado [0,65;1,35], com composição de umidade
atmosférica (55%), precipitação (20%) e umidade física do solo (25%), comparada à
oportunidade habitual local. Meia-vida de 120 segundos ao crescer e 240 ao
regredir (tempo de simulação); alteração publicada limitada a 0,025 por visita.
O estado inicial 1 conserva a apresentação aprovada.

A visita é dona da simulação, não o renderer. Há um checkpoint opcional
versionado de até 256 células, com relógio, ganho analítico, ganho publicado e
ordem pendente. Saves antigos começam neutros. Reabertura preserva ciclo e estado,
inclusive após adaptação da boca. A travessia ativa suspende esta evolução
lenta e marca o relógio da pausa sem visitar células, inclusive se retornar
à mesma visita; a saída guarda o estado antes de aposentar a visita. Se a
amostra real de clima/solo estiver ausente, aquele lote consome o intervalo
sem ganho nem publicação retroativa. Fora da região,
o ganho é preservado, sem processamento do mundo descarregado. O relógio salta
o intervalo não observado apenas no próximo lote; a evolução retoma com as
condições atuais. **Não** reconstruímos clima histórico: a fachada atual
expõe a amostra do campo vivo e checkpoint do relógio/modo, não o histórico
regional de tempestades e intervenções. Isso exige um contrato próprio
futuramente. Não extrapolar a Selva para todos os biomas, água, erosão ou
crescimento de árvores.

A apresentação recebe 256 fatores em um uniform vertex empacotado de 64 vec4
(1 KiB), indexado pela posição XZ da raiz da instância que permanece fixa sob
deformação. O valor existente que habilita a colonização passa de 1 a um ganho
positivo; não-instanciados continuam desligados (0); coordenada fora da grade
continua neutra (1). Os bytes do atlas/ultra, textura compartilhada, samplers,
atributos, malha e passe são preservados. Não há upload de atlas/mipmap por lote;
o renderer pode atualizar o pequeno uniform durante a apresentação. A
versão estática do material permanece sem esse uniform para outros hosts.
O caminho estrutural de matéria 2 preserva sua leitura real de cavidades AO/ORM;
o ganho é aplicado à mesma máscara de colonização depois dessa escolha.

Provas:
- `npm test` (testes determinísticos, incluindo roster, ausência, replay, PBR).
- `node --import ./tools/test-physics.mjs games/divina-comedia/tests/campaign-moss-history.mjs`
  registra quatro históricos reais de 360 segundos, usando a boca da ponte
  normal, o relógio real Game.tick, clima e umidade físicos; verifica a
  alternativa ingênua com todos os residentes, além de replay de agenda.
- `node tools/build.mjs --test divina-comedia` e
  `node games/divina-comedia/tests/campaign-moss-evolution-browser.mjs`
  com Chromium headless e os checkpoints da prova anterior. A comparação
  controlada utiliza a mesma cena/tempo/câmera, substituindo exclusivamente o
  registro de colonização adquirido por um histórico real de clima, não
  inventando valores nem confundindo diferença de iluminação com musgo.
  `?mossEvolution=0` existe apenas no build de testes para a referência antiga. `MOSS_MATTER=2` permite repetir
com a configuração estrutural sem alterar sua chave de autoria.

O orçamento de tempo do agendador compara **a nova evolução** em lotes com
avaliar todas as células a cada tick ambiental. O musgo na versão anterior
era estático; portanto não se promete economia sobre o produto anterior.
A projeção de solo molhado existente já acompanha a revisão física a cada
15 ticks, sendo intencionalmente preservada. Medições de SwiftShader não
substituem FPS/timer físico da máquina do jogador.

## Evidências da homologação sobre matéria 2

Seed 1295, boca real da Selva, 98 células, quatro períodos de 360 s (21.600
ticks por trecho), todos com personagem vivo e 100 HP. Ganhos médios publicados
(seca, chuva, chuva→seca, chuva mantida): 0,816; 1,101; 0,835; 1,046.
A cada segundo ambiental, o lote processou no máximo dez células; cada trecho
fez 3.528 avanços, sem falhas. Maior variação publicada por visita 0,025.

Medição CPU compartilhada, 360 amostras da chuva, em ms:

| caminho | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| lote real ≤10 | 0,0207 | 0,0573 | 0,0976 |
| todas as 98 células, mesmas consultas/modelo | 0,1089 | 0,2150 | 0,5275 |

O quadro de comparação nativa normal (mesma cena/câmera, dia claro) preservou
56 chamadas, 124.852 triângulos, 64 texturas. O programa ativo utilizou 12/16
atributos, o ambiente expôs 4096 vetores vertex, e houve seis uploads do
uniform de 1 KiB em um quadro, nenhum novo sampler/texture. O timer de GPU
**SwiftShader** retornou p50/p95 496,9/648,0 ms (referência, n=20) e
487,5/565,4 ms (candidato, n=23); não é medição de placa gráfica física.
CPU submit p50/p95/p99 de 45 quadros: 2,0/4,2/5,0 vs 2,1/6,7/85 ms. A cauda
isolada de CPU exige verificação no hardware de destino; não é promessa de
FPS nem evidência de ganho sobre o musgo anteriormente estático.

Na comparação visual de uma árvore com linha de visão nativa livre, célula
67, controle de clima comum claro: ganho 0,822 (seca) vs 1,125 (chuva);
depois de outros 360 s de histórico, 0,835 (secagem) vs 1,126 (chuva
mantida). O padrão de pequenas colônias retraiu/expandiu sem mudar a
geometria/textura. O teste de armazenamento do jogo escreveu o save real
no navegador e reabriu com o mesmo ganho 1,211841106 e 98 residentes.
A prova de fotos tem estados transitórios de preparação de cena distintos;
não é a amostra A/B de desempenho acima.

# Estação neutra de atributos

A partir da raiz do repositório, com Node 24 e npm ci, execute

```sh
node --import ./tools/test-physics.mjs --test tests/attributes-*.test.mjs
node tools/attributes/build.mjs
CHROME_BIN=/caminho/do/chrome node tools/attributes/browser.mjs
node --expose-gc tools/attributes/benchmark.mjs
```

Abra dist/attributes.html diretamente, sem servidor. A estação é um consumidor
de engine/examples/attributes/station.json. A UI da demonstração exige os IDs
de energia, velocidade, imunidade, resistência e os três efeitos do exemplo.
A engine aceita outras receitas. Editar JSON e aplicar reinicia a sessão.
Salvar exporta somente a receita validada. Abrir recusa versões desconhecidas.
O controle de prévia simula um efeito isolado começando no tick zero.

1. Reserve 20 dos 70 disponíveis. Consumir a reserva deixa 50. Liberar desfaz
   a reserva sem débito. Uma nova reserva expira em 300 ticks. Recuperar satura em 100.
2. Reduzir aplica o multiplicador 0,5 com resistência inicial de 25%. A velocidade
   efetiva passa de 6 para 3,75 m/s. Aplique também carga para obter 3,125 m/s.
   A resistência é amostrada na aplicação ou renovação. A carga dura 120 ticks e
   aceita duas camadas. A redução dura 180 ticks, renováveis.
3. Inicie a recuperação periódica de 5 unidades a cada 30 ticks até 240.
   Imunidade bloqueia o início ou cancela no próximo pulso. Em pausa a sessão
   recusa operações até retomar. O avanço unitário executa um passo e volta à pausa.

O deslocamento exibido vem de locomotion e characterWorld.step em campo plano
finito de 256 m. O laboratório não cria um renderizador nem altera o Studio.
Ao chegar à borda, a cápsula para. Reiniciar cria uma nova estação sem pedidos
externos. Nenhuma chave de save dos jogos é acessada.

## Evidência local · 27/12/2026

13 testes de contrato, runtime e pilotos passaram. Traços idênticos a 10, 30,
60 e 120 Hz, inclusive posições, pulsos e checkpoint. A barreira sólida interrompeu
a cápsula, com Z entre −1,6 e −1,4 m. Chromium 141, file local, contexto offline,
sem pedidos HTTP ou erros da página. Reserva, consumo, deslocamento, pausa, passo,
scrub, edição, download, reabertura com 42 unidades e rejeição sem mutação.
Verificação de largura em 390 px. O script grava uma captura local em dist.

Benchmark Linux AMD EPYC 9V74, Node 24.24.0 em ambiente compartilhado, GC exposto.
300 ticks de aquecimento e 3000 de amostra, três efeitos de 3600 ticks por entidade,
pulsos simultâneos a cada 60 ticks. Uma inspeção completa por entidade e tick.
CPU do processo (user + system) inclui leitura dos medidores. Tempos em µs,
heapUsed do processo em bytes após GC. Colunas de pulso isolam as 50 amostras
com recuperação, que representam menos de 5% da série.

| Entidades | Efeitos | CPU p50 / p95 | CPU pulso p50 / p95 | Parede p50 / p95 | Heap antes / fim / descarte |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 3 | 12 / 39 | 35 / 65 | 10,87 / 35,25 | 10445504 / 10528864 / 10517048 |
| 10 | 30 | 80 / 345 | 169 / 1229 | 78,48 / 334,53 | 10459912 / 10652008 / 10554864 |
| 50 | 150 | 423 / 2546 | 705 / 5124 | 423,51 / 8740,86 | 10537144 / 10731024 / 10630656 |

O benchmark também imprime RSS e limites. Após discard e dispose, contadores de
entidades, pendências, operações e histórico zerados em todas as escalas.
A memória total inclui V8, módulos e buffers de amostragem. Não há garantia de
retorno imediato do RSS. O ensaio exclui física, desenho e gameplay e não mede FPS.

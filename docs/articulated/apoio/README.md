# Apoio e retomada de marcha na Travessia

**Atualização da #452.** Consulte a [validação de produção](VALIDACAO.md) e a [prova no jogo](JOGO.md). O motor move o pé menos carregado. Na bateria reaberta, recuperou 12 de 32 casos da reserva e 8 de 48 da réplica. O piloto permanece opcional. Os resultados A e F abaixo são históricos e continuam disponíveis para comparação.

## Como jogar

Gere a versão de produção com `npm run build:divina` e abra `dist/index.html`. Em **Opções**, marque **Corpo físico dos Dízimos** antes de entrar na **Campanha**. A preferência vale para a próxima partida. A travessia parte da Selva e admite os guardas comuns no trecho seco do Aqueronte. Chefes, outros capítulos e a aquisição em água acima de 8 cm permanecem fora do piloto. O formato dos saves continua o mesmo.

## Evidência histórica na campanha

| Gravação | O que observar |
|---|---|
| [Patrulha com os dois aliados](Travessia-Patrulha.mp4) | O jogador recua. O guia também acerta o guarda. O controle A fica em transferência. F se levanta e volta à patrulha. |
| [Duelo isolado](Travessia-Retomada.mp4) | O recorte ampliado mostra o apoio dos pés. O cenário mantém só o guarda selecionado após a travessia para isolar a resposta à Brasa. |

A trajetória começa num checkpoint após o chefe da Selva. A prova percorre a saída, o combate da ponte e a entrada no Aqueronte nas sementes 234890 e 234891. O jogo, a câmera e o jogador mantêm a identidade. O teste usa o relógio fixo de 60 Hz. Os vídeos amostram a cada quatro atualizações. Nos dois lados da patrulha, as 213 amostras de câmera coincidem. A ampliação usa os mesmos quadros. Na luta isolada a reação do jogador ao ataque altera a câmera a partir da atualização 768.

A Brasa consumiu 12 de mana, gerou um projétil, causou 36 de dano e aplicou um impulso de 110,56 N·s. O guarda passou de 90 para 54 de vida. Com os aliados, um segundo ataque deixou 40. A comparação verifica que cada atualização sob Rapier tem zero movimentos concorrentes do KCC. A autorização de retorno é única.

| Execução | Estabilidade | Adoção pelo KCC | Primeira marcha | Distância acumulada |
|---|---:|---:|---:|---:|
| A · transferência da #396 | — | — | — | 0 m |
| B · menor carga da #420, sem filmagem | 670 | 671 | 691 | 7,36 m |
| F · campanha sem observador de carga | 670 | 671 | 691 | 7,36 m |
| F · campanha filmada com aliados | 670 | 671 | 672 | 7,78 m |
| F · duelo isolado | 670 | 671 | 720 | 6,09 m |
| F · interrupção por morte na atualização 648 | — | — | — | 0 m |

Os números de atualização são relativos à tomada. O índice 671 corresponde a cerca de 11,18 s. Em F, o retorno do corpo ao KCC permaneceu igual com e sem filmagem na campanha. A diferença máxima de origem até esse instante foi inferior a 10⁻¹² m. A retomada posterior teve 329 e 348 atualizações em patrulha com deslocamento, respectivamente sem e com filmagem. A origem da diferença pós-adoção ainda requer diagnóstico. As distâncias são somas de deslocamentos horizontais, com o guarda em marcha. Não há prova de independência total da apresentação após o retorno.

Em A, a projeção longitudinal ficou fora do limite em todas as 407 atualizações de transferência. F escolheu o pé direito na 412 e entrou em extensão na 592, com as duas solas sob carga. A pior penetração durante a subida caiu de 7,41 para 3,82 mm. Até a atualização 670, a assistência angular acumulada passou de 1.308,40 para 1.191,34 N·m·s. Há assistência de rotação explícita. Não foi aplicado impulso linear auxiliar. O observador mede a solicitação dos motores e as reações do Rapier.

As cinco visitas adicionais começaram diretamente no capítulo, com o jogador posicionado para cada disparo. Em todas, A e F voltaram à marcha com trajetórias físicas iguais. Houve contato positivo com obstáculo em apenas uma visita. A prova de morte encerrou o corpo, liberou todas as juntas e impediu adoção. Mais detalhes em [campanha.json](campanha.json).

## Como reproduzir o estudo anterior em 83239b5

Use Node 24.16, Chrome, FFmpeg com libass e o repositório completo. A compilação de produção requer o modelo de voz do projeto. A comparação de custo lê três arquivos do commit da #396. Em um clone raso, obtenha a referência antes de medir. No PowerShell, a partir da raiz, execute os comandos abaixo.

```powershell
npm ci
$env:CHROME_BIN = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
git fetch origin refs/pull/396/head
git cat-file -e '4fdf92b11d61567e7ad503de7a47d60dc832884c^{commit}'
node --import ./tools/test-physics.mjs --test --test-concurrency=6 tests/*.test.mjs games/*/tests/*.test.mjs
node tools/build.mjs
node tools/build.mjs --test
node tools/body-campaign/release.mjs
node tools/body-npc-browser.mjs --live --reach
node tools/body-campaign/reproduce.mjs all
```

Também é possível executar os estágios `native`, `browser`, `films` e `cost` individualmente. `films` usa os quadros de `browser`. O comando completo gera os dados em `dist/verified`, as amostras brutas sob `dist` e as duas gravações MP4. Os pacotes de comparação usam a voz de teste. O teste do menu abre o HTML final sem a API de diagnóstico. A verificação de marcha identifica o estado de patrulha que o comportamento do jogo já calculou.

## Escopo da revisão

O histórico parte da auditoria de `52eb0da` e incorpora a base da #444 para envio. O controlador, a leitura de carga e os motores ficam na engine. O Studio e a Divina fornecem as intenções. A seleção do Dízimo, o pagamento e a transição de setor pertencem à campanha. A ampliação de uma cena para 32 residentes só ocorre no teste de capacidade.

- [Protocolo e origem das seis pesquisas](PROTOCOLO.md)
- [Anatomia, limites e responsabilidade pela simulação](CONTRATO.md)
- [Resultados, falhas, opções excluídas e orçamento](RESULTADOS.md)
- [Matriz de ensaios](ensaios.csv) e [resumos pareados](resumo.json)
- [Telemetria de movimento](movimento.json), [contato exploratório](contato-exploratorio.json) e [custo](custo.json)

# Game Design — documento curto

*Nome provisório: "Vilarejo". Documento vivo: no máximo 2 páginas.*

## Fantasia e pilares

Você observa e conduz uma sociedade que **se conta sozinha**, num mundo grande onde vilarejos nascem, crescem e um dia viram cidades. As histórias não são roteirizadas: nascem de pessoas imperfeitas tentando sobreviver e prosperar.

1. **Pessoas, não números.** Todo número da economia é a soma de decisões individuais.
2. **Tudo é feito por alguém.** Cada pão, machado, sabão ou óculos foi produzido por um NPC, a partir de insumos produzidos por outros NPCs. As cadeias de produção se cruzam, e os subprodutos de uma alimentam outra (a cinza da lareira vira vidro e sabão).
3. **A geografia move a economia.** Os recursos estão em lugares concretos do mapa. Distância custa trabalho; mais adiante, regiões diferentes dão comércio, especialização e cidades.
4. **Defeitos têm dentes, e traços criam demanda.** O míope precisa de óculos, o maníaco por limpeza de sabão, o alcoólatra de cerveja. Uma sociedade funcional é uma conquista, não o padrão.
5. **Causa legível.** O jogador sempre consegue descobrir *por que* algo aconteceu ("os míopes estão sem óculos porque o único vidreiro é maníaco por limpeza e não sai de casa sem sabão").
6. **Influência indireta.** O jogador mexe nas condições (quem faz o quê; mais tarde, regras e políticas) e as pessoas reagem cada uma do seu jeito. Uma ordem ruim pode ser recusada.

**Filtro de conteúdo:** um item só entra no jogo se alguém precisa dele **e** se a falta dele gera uma história visível.

## Loop central

**Observar → Antecipar → Intervir → A sociedade reage → Ler a história → repetir.**

A tensão básica é **escassez sazonal × cadeias frágeis × pessoas imperfeitas**. O inverno cria a crise, as cadeias decidem o que falta e os defeitos decidem como a sociedade reage. A população nunca basta para todas as profissões, e escolher onde especializar é a decisão central.

## Os primeiros 5 minutos (experiência-alvo da Fatia 1)

| Tempo | O que acontece |
|---|---|
| 0:00 | Jogo **pausado**. Um mundo gerado por seed (rios, florestas, colinas) e um vilarejo de ~100 pessoas num vale. Barra do topo: data, estação, comida, combustível. |
| 0:30 | O jogador clica em pessoas: *"Bento, ferreiro (paixão: carpintaria). Trabalhador, honesto. **Alcoólatra**. Míope, sem óculos."* |
| 1:00 | Despausa em 2x. Lenhadores vão à floresta, mineradores às colinas, o padeiro busca farinha no armazém. |
| 2:30 | No painel de economia: *"Óculos: falta vidro. O vidreiro está em casa, sem sabão."* O jogador segue a cadeia até a causa. |
| 4:00 | Outono: a meta de comida para o inverno não vai ser atingida. Mover gente para o campo tira gente do carvão, e sem carvão não há ferro nem ferramentas. **Primeira decisão de verdade.** |
| 5:00 | O inverno começa. As consequências virão sozinhas. |

## Roteiro de fatias

- [x] **1. Mundo e primeiro vilarejo.** Mundo procedural (512×512), vilarejo de ~100 civis, ~20 profissões, ~28 itens, ~22 traços em JSON, economia de receitas com armazém e metas, estações, fome, frio, roubo e morte, tempo real, painéis, simulação headless.
- [x] **2. Ver a vila de perto.** Mapa local do vilarejo (gerado a partir do mundo), casas com paredes, portas e móveis, árvores cortadas que rebrotam, pessoas andando com desvio de obstáculos, pixel art própria, alertas, log agrupado. O mapa do mundo continua para as fases seguintes.
- [x] **3a. Humor e crises.** Humor somando necessidades, lembranças, traços e saúde; **crises conforme o defeito** (greve, isolamento, bebedeira, briga, furto, comilança, ir embora); inspiração; forasteiros chegam quando a vila vai bem; sede e poços; doenças (gripe, disenteria, ferimento) com contágio em casa; erveiro e curandeiro.
- [x] **3b. Convívio e fé.** Taverna (lazer), conversas que viram amizades e rivalidades (base da Fatia 6), conforto (móveis do carpinteiro), capela e sacerdote (missa com velas, fé, traços devoto/cético/sociável/solitário).
- [ ] **4. Dinheiro, salários e guarda.** Carteiras, oficinas com dono que paga salário, mercado com preços pela falta, dinheiro conservado (nunca surge do nada), troca de emprego por salário conforme a personalidade. Impostos pagam a **guarda** (armas do ferreiro), que pega ladrões; guarda corrupto ou covarde.
- [ ] **5. Vários vilarejos.** 4 a 6 vilarejos, carroceiros, comércio com dinheiro, migração, rotas. **Bandidos** surgem de expulsos e famintos; milícia de civis, feridos.
- [ ] **6. Laços e famílias.** Opinião e memória, amizade, rivalidade, traição em cascata, casamentos, nascimentos, envelhecimento. Replay exportável.
- [ ] **7. Construção e crescimento.** NPCs constroem; aldeia → vila → cidade por limites em dados: **cidades emergem**.
- [ ] **8. Autoridade e leis.** Líderes, legitimidade, políticas (imposto, racionamento, punição), reação conforme a personalidade. Save/load.
- [ ] **9. Reinos, diplomacia e guerra.** Culturas, reinos, diplomacia; exércitos tirados da economia (soldado não planta), abastecimento, guerra como consequência.
- [ ] **10. Invenção e eras.** Inventores destravam receitas; a indústria chega e, com ela, o plástico.
- [ ] **11. Jogar como alguém.** De plebeu a governante. **Futuro:** novas espécies e civilizações.

## Decisões tomadas na Fatia 1

- **Tempo:** 1 dia = 12 s em 1x, estação = 10 dias (2 min), ano = 8 min. Em 10 minutos o jogador vê um ano inteiro.
- **Bico:** quem fica sem trabalho no próprio ofício só ajuda em coleta (campo, floresta, mina) ou no ofício da paixão. Assim comida e lenha se ajustam sozinhas no inverno, mas as cadeias especializadas (vidro, óculos, ferro) dependem do jogador.
- **Mão de obra disputada:** a produção por pessoa foi calibrada para que ~100 pessoas mal deem conta; tirar um grupo de ofício derruba cadeias inteiras (sem lenhador não há pão).
- **Comida de emergência:** em desespero, come-se grão e caça crus (rendem pouco). Evita o absurdo de morrer de fome com o celeiro cheio quando faltam moleiros.
- **Crises só quando são reais:** "passando fome", "trancado em casa" e "sem cerveja" só aparecem no log quando não há o recurso no vilarejo.
- **Abstração aceita:** a cinza das lareiras volta ao armazém quando alguém leva lenha para casa.

## Decisões tomadas na Fatia 2

- **Tempo:** 1 dia = 1 minuto em 1x (600 ticks); velocidades 1x/3x/6x. Estação = 10 dias, ano = 40 min em 1x (≈ 7 min em 6x). O jogo começa ao amanhecer. A duração das receitas está em horas de jogo (`horas`), não em ticks.
- **Mapa local como miniatura do mundo:** 128×128 tiles (~2 m cada), gerado a partir dos biomas ao redor do ponto do vilarejo (0,6 tile do mundo por tile local, com distorção para bordas naturais). O mapa local é derivado de (seed, dados) e não vai no estado; só as árvores cortadas (`state.felled`) vão.
- **Plantas fixas:** casas, oficinas e armazém ficam em plantas estáticas (`local.plans`); cada construção no estado guarda só o índice da planta. A geometria passa para o estado quando houver construção (Fatia 7).
- **Caminhos no estado:** o A* (custos inteiros, sem cortar quina, desempate fixo) roda quando a pessoa começa a andar e o caminho fica guardado no passo da tarefa. Rua é mais rápida que mato.
- **Comer de dia sem voltar para casa:** quem carrega comida come onde está; à noite come em casa. Sem isso, a caminhada no mapa grande matava de fome.
- **Árvores:** o lenhador derruba a árvore no último lote da viagem; ela rebrota em 20 dias.
- **Arte própria, no código:** pixel art procedural (tiles de 16 px, pessoas 16×18 com aparência tirada do id). Sem arquivos de imagem por enquanto.
- **Escala do mundo:** a área do vilarejo cobre ~77 tiles do mapa do mundo. Fica assim até a Fatia 5 (vários vilarejos), quando a escala do mundo será revista.

## Decisões tomadas na Fatia 3a

- **Humor = base + partes com rótulo.** Cada parte (necessidade baixa, lembrança, traço, dor, doença) tem um texto, que aparece na ficha e explica a crise no log ("entrou em greve (foi roubado)"). O humor anda aos poucos até o alvo (40 pontos/dia), para não pular.
- **Lembranças em dados** (`lembrancas.json`): valor, duração e quantas vezes se somam. O código só diz *quando* cada uma acontece; a lista das que ele usa é validada ao carregar.
- **Crises em dados** (`crises.json`): peso base, duração e tipo de comportamento (vocabulário do código). Os defeitos multiplicam os pesos (`pesoCrise`) e mexem no limiar (`limiarCrise`). Depois da crise vem o desabafo (+20 por 3 dias), o que evita crises em sequência.
- **Ir embora tem contrapeso:** forasteiros chegam (no máximo um por dia) quando o humor médio e a comida estão bons e há casa com vaga; vêm para o ofício mais em falta.
- **Status ficou para a Fatia 4** (precisa de dinheiro) e **segurança virou lembrança** ("foi roubado", "ladrão em casa"); a guarda vem com os impostos.
- **Sede sem item:** bebe-se de graça nos poços. A sede custa só tempo de caminhada, e por isso a posição dos poços importa.
- **Uma doença por vez**, com duração sorteada. O remédio para o dano e encurta o que falta. Quem está de cama espera o curandeiro; sem curandeiro, vai buscar remédio sozinho.
- **Estoque inicial maior:** o começo da primavera já era apertado. Com as necessidades novas tomando tempo, o aperto virava uma espiral (fome → humor → greve → mais fome).

## Decisões tomadas na Fatia 3b

- **Três necessidades novas, sem item:** lazer (cai trabalhando, sobe à toa e muito na taverna), companhia (sobe perto de gente acordada) e fé (sobe na missa ou rezando). Elas custam tempo, não estoque, menos a caneca da taverna e as velas da missa.
- **Lugares de todos:** taverna e capela são plantas fixas do mapa, como o armazém. O sacerdote trabalha na capela (faz velas lá); não tem oficina.
- **Missa em hora marcada** (manhã e noitinha, em dados). O sacerdote larga o que faz quando dá a hora; os fiéis com fé baixa vão um pouco antes. Sem sacerdote, só se reza sozinho (rende pouco).
- **Cerveja da taverna só quando sobra:** se a cerveja está em falta no armazém, a noite na taverna fica sem caneca, para não tirar a cerveja dos viciados.
- **Laços simples por enquanto:** um número por par (+1 por boa conversa, −1,5 por discussão), no máximo 10 por pessoa. Amizade e rivalidade são limiares. Opinião, memória de quem fez o quê e traição ficam para a Fatia 6. O briguento procura o rival quando perde a cabeça.
- **Conforto = móveis da casa** (0 a 3), feitos pelo carpinteiro com tábuas e levados pelos moradores. Quebram com o tempo (em média 40 dias cada).
- **Economia com folga:** as necessidades novas tiram ~7% do tempo de trabalho, e isso bastou para matar de fome quase todas as seeds, porque a produção estava calibrada para "mal dar conta". Agora a fome cai 0,85 por dia (era 1), o moinho mói bem mais rápido (3 moleiros bastam) e o forno rende 10 pães por fornada. A margem também servirá para guardas e soldados (Fatias 4 e 9), que não produzem.
- **Fim da espiral do grão cru:** sem pão, todos comiam trigo cru até ficarem satisfeitos, e o grão cru rende 6× menos que o pão feito com ele: o celeiro sumia em dias. Agora só se come cru com a fome apertando (abaixo de 25%) e só o bastante para aguentar (até 30%).
- **Bico no preparo de comida:** além de coleta, quem está sem trabalho pode ajudar no moinho, na padaria e no açougue (tag `alimento`). Isso dá elasticidade à cadeia da comida quando faltam moleiros ou padeiros. As cadeias especializadas (vidro, ferro, óculos) continuam dependendo do jogador.
- **Velas rendem bem** (1 gordura → 6 velas), para a capela não tirar a gordura do sabão.
- **Resultado em 12 seeds (um ano, sem tocar em nada):** 11 saudáveis (0 a 8 mortes ou partidas, forasteiros chegando, 3 a 35 crises). A seed 10, que antes da fatia morria inteira por falta de sabão e doença, agora mantém 75 de 100.

## Decisões adiadas de propósito

- **Dinheiro e mercado:** a Fatia 1 usa um armazém comunitário com metas calculadas pelas necessidades (Fatia 4).
- **Nível de detalhe na simulação** (detalhar só onde o jogador olha): adiado até medirmos lentidão real.
- **Construção:** as casas e oficinas iniciais já existem; tudo que é consumido ou se desgasta é produzido.
- **Framework de UI, ECS:** só quando uma fatia provar a necessidade.

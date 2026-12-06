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
- [x] **4a. Famílias, dinheiro e feira.** Cada família tem casa, bolso e despensa; o senhor da vila mora no solar e é dono do armazém. Feira diária com lotes por dono e preço pela falta; artesãos por conta própria (pagam o uso da oficina) ou empregados (salário por lote); serviços pagos (curandeiro, missa, taverna); casas compradas ou alugadas, despejo; talha e esmola do senhor; pobreza e prosperidade no humor.
- [x] **4b. Impostos, guarda e prisão.** Impostos como política (taxa da feira, talha, dízimo) escolhidos pela personalidade do senhor e pelo cofre, e que o jogador pode fixar; a **guarda** paga pelo senhor (lança do ferreiro) faz a ronda, pega ladrões e leva à cadeia; guarda covarde finge que não viu, ganancioso aceita suborno; expulsão na terceira vez. Troca de ofício pelo ganho. Fundação em terra que dê comida e lenha empilhada para o inverno.
- [x] **4c. Construção.** Lotes vazios reservados no mapa; quando forasteiros procuram casa e não há casa vazia, o senhor ou uma família rica encomenda uma casa para vender ou alugar, ou o forasteiro com posses se hospeda na taverna e encomenda a sua. O dono compra pedra (novo ofício: pedreiro) e tábuas na feira e paga por hora a quem trabalha; a casa pronta entra no mapa. Feira grande periódica com mercadores de fora fica para a Fatia 5.
- [x] **M. Jogar no celular.** Mesma página serve celular e computador: em pé é o principal (deitado usa o mesmo layout, mais baixo). Arrastar com um dedo, pinça para zoom, toque numa pessoa ou lugar; painéis viram gavetas de baixo com uma barra de abas fixa; alertas compactos; horário curto.
- [ ] **5. Mundo vivo de povos e reinos.** Sem número fixo de vilarejos: eles nascem e morrem conforme espaço, sociedade, cultura, necessidade, língua e afinidade entre povos. Cada vilarejo tem seu senhor, e o senhor responde a um reino.
  - [x] **5a. Povos e reinos.** Três povos fictícios com língua, aparência e cultura próprias (os valenses mantêm os nomes portugueses); cada povo funda a capital no melhor lugar livre e, se a terra der, mais um vilarejo perto (3 a 6 vilarejos, conforme o terreno). Um reino por capital: o senhor da capital é o rei; leis do reino (tributo, teto dos impostos, justiça) valem em todos os seus vilarejos e mudam na hora se o vilarejo passa a outro reino; tributo a cada estação. Mapa do mundo com território dos reinos; tocar num vilarejo entra nele; aba Reino.
  - [x] **5b. Vilarejos nascem e morrem.** Vilarejo cheio, sem casa para quem chega, funda uma aldeia por perto na primavera, com famílias sem casa própria e forasteiros do mesmo povo ou de língua parecida; a aldeia entra num reino afim ou funda um reino novo. Aldeia pequena só tem os ofícios do essencial e o senhor compra fora o resto. Quem sai (despejo, crise, fome) muda para um vilarejo afim com casa vazia; vilarejo que se esvazia vira ruína (a coroa passa adiante, ou o reino acaba). O território cresce com a gente e engole vilarejos pequenos cercados por um vizinho muito maior.
  - [x] **5c. Estradas e carroceiros.** Comércio entre vilarejos com dinheiro (a aldeia compra do vizinho o que não produz); o tributo e as mercadorias viajam de carroça; feira grande com mercadores de fora.
  - [ ] **5d. Bandidos e milícia.** Bandidos surgem de expulsos e famintos e atacam estradas e aldeias; milícia de civis, feridos.
- [ ] **6. Laços e famílias.** Opinião e memória, amizade, rivalidade, traição em cascata, casamentos, nascimentos, envelhecimento. Replay exportável.
- [ ] **7. Crescimento.** Aldeia → vila → cidade por limites em dados (usa a construção da 4c e a fundação da 5b): **cidades emergem**. Fica menor: vilarejos novos já nascem na 5b.
- [ ] **8. Autoridade e leis.** Legitimidade, sucessão do senhor e do rei, mais leis (racionamento, punição), reação conforme a personalidade. Save/load. Fica menor: leis do reino e impostos já existem (4b, 5a).
- [ ] **9. Diplomacia e guerra.** Diplomacia entre reinos, vassalagem negociada, conquista; exércitos tirados da economia (soldado não planta), abastecimento, guerra como consequência. O mecanismo de um vilarejo mudar de reino já existe (5a).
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
- **Escala do mundo:** a área do vilarejo cobre ~77 tiles do mapa do mundo. Na 5a ficou assim: vilarejos a pelo menos 90 tiles uns dos outros, sem sobrepor as áreas.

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

## Decisões tomadas na Fatia 4a

- **Nada é de graça, tudo tem dono.** O armazém comunitário acabou: cada família tem casa, bolso e despensa, e o que produz vai à feira em lotes com o nome dela. Quem compra paga ao dono; o lote do produtor sai antes do lote do senhor (o produtor vende primeiro).
- **Preço base = horas de trabalho.** O preço base de cada item sai das receitas (horas × salário-hora + insumos), sem tabela de preços à mão. O preço da feira vai de 0,5× (sobrando) a 2× (faltando tudo) o preço base, e anda aos poucos. Exemplos: pão ~8, machado ~200, roupa ~180.
- **Artesão por conta própria primeiro.** A primeira versão dava ao dono da oficina toda a produção (os outros eram empregados): o dono da padaria virou dono de todo o pão e de metade do dinheiro em 30 dias. Agora quem pode pagar os insumos trabalha por conta e paga ao dono **15% do valor das horas** pelo uso da oficina; quem não pode trabalha por **salário por lote** (80% do valor das horas) para o mestre; por último, para o senhor.
- **O senhor faz o dinheiro circular** (puxado da 4b, porque sem isso o dinheiro empoçava): fica com 5% de cada venda e cobra a **talha** (2% ao dia do dinheiro acima de 200 por pessoa); compra o encalhe da feira com desconto; e o que passa da reserva dele (4000) vira **esmola** às famílias mais pobres. Quem está sem dinheiro e passando necessidade ganha do senhor comida, lenha, remédio e a ferramenta de trabalho (ele compra dos produtores para dar). Sem a esmola de lenha, as famílias de lavradores, sem trabalho no inverno, morriam de frio em casa às dezenas.
- **Taverna sem falir ninguém.** A primeira versão cobrava entrada + cerveja de todo mundo, todo dia: o dono da taverna ficou com quase todo o dinheiro. Agora só paga quem tem folga além de 3 dias de comida; quem está apertado senta e conversa de graça. A cerveja ficou mais barata (8 canecas por lote).
- **Casas:** cada família começa dona da sua casa; as casas vazias são do senhor. Forasteiro só vem se houver casa vazia: com dinheiro, compra; senão, aluga do dono. Inquilino que junta dinheiro compra a casa. Sem pagar por 6 dias, a família é despejada e vai embora. Sem casa vazia, aparece "forasteiros queriam morar aqui, mas não há casa".
- **Herança:** família que acaba (todos morreram) deixa casa, oficina, dinheiro e despensa para o senhor. Quem vai embora leva a sua parte do dinheiro.
- **Despensa com freio:** cada família quer 3 dias de comida em casa; com a feira quase sem comida, só o do dia, para sobrar para os outros.
- **Humor pelo dinheiro:** família com menos de 70% do dinheiro da família do meio pesa no humor (até −9); com mais de 150%, alegra (até +6).
- **Resultado em 12 seeds (um ano, sem tocar em nada):** 10 saudáveis (de 1 a 10 mortes ou partidas, 6 a 50 crises, dinheiro circulando: família do meio com 110 a 390 moedas, nenhuma moeda criada ou perdida). A seed 12 perde 17 de 102. **A seed 10 piorou:** na 3b mantinha 75 de 100; agora a cadeia do pão não dá conta no inverno, a feira fica sem comida e a vila morre de fome e frio (nem a esmola resolve sem comida à venda). É o ponto fraco a atacar no começo da 4b (provavelmente padeiros demais presos em crises e despensas segurando comida).
- **Ficou de fora:** feira grande com mercadores de fora (Fatia 5), construção (4c), impostos como política e guarda (4b), troca de emprego pelo salário, empréstimos e dívidas.

## Decisões tomadas na Fatia 4b

- **Primeiro, salvar a seed 10.** O diagnóstico mostrou que não era falta de padeiro: a vila tinha nascido num lugar onde só cabiam 2 dos 16 canteiros de lavoura (mata e água em volta). **Fundação:** dos 8 melhores lugares do mapa do mundo, fica o primeiro cujo mapa de perto comporta 75% das lavouras e um pasto mínimo. As outras seeds não mudaram de lugar.
- **Lenha para o inverno.** A meta de lenha era de 4 dias: no verão ninguém queria lenha, os lenhadores ficavam parados (e, com a troca de ofício, iam embora do ofício) e o inverno matava de frio. Agora a meta tem uma pilha de inverno (8 dias de lenha por casa, com o mesmo fator de estação da comida).
- **Troca de ofício pelo ganho, com três tentativas.** (1) Só pelo preço: todos corriam para roupa e cerveja (caras), inclusive lenhadores antes do inverno. (2) Pela ocupação ("quem está trabalhando"): confundia gente dormindo ou rezando com gente sem trabalho. (3) **Final:** sai quem está **parado no ofício** (quando vai decidir, não há trabalho do seu ofício em mais de 70% das vezes); vai para ofício **com trabalho para todos e produto faltando**; e escolhe pelo **ganho por dia**: o tamanho da falta em moedas (saídas menos insumos, ao preço do dia), **dividido entre quem já está lá e limitado pelo insumo à venda** (sem pano, alfaiate novo não ganha nada). Até 2 trocas por dia, uma por estação por pessoa; ninguém larga o ofício que ama; o último de um ofício fica; preguiçoso exige 60% a mais, curioso 30% a menos.
- **Impostos como política, com três níveis** (baixo, normal, alto) em `data/politicas.json`: taxa da feira 2/5/10%, talha 1/2/4% ao dia sobre o dinheiro parado, dízimo 0/3/6% de cada venda. O senhor parte do normal e muda pela **personalidade** (efeito novo `senhor`: ganancioso +1 nível e 40% da esmola; generoso −1 nível e 180% da esmola; devoto quer dízimo alto; cético, baixo) e pelo **cofre** (abaixo de metade da reserva sobe, acima de 3× baixa), um passo a cada 5 dias. O jogador pode fixar qualquer imposto no painel **Senhor**.
- **Dízimo vai para a família do sacerdote**, que dá esmola com o que passa de 300 moedas. Assim o sacerdote vive do dízimo (além das ofertas) e a igreja vira uma segunda rede de amparo.
- **Guarda é um cargo, não um ofício:** não é sorteado no nascimento, não faz bico, não troca de ofício. O senhor quer 1 guarda para cada 40 moradores e só contrata se tiver o salário (55/dia) de todos por 15 dias; só dispensa se cair abaixo de 5 dias (sem isso, contratava e dispensava o mesmo guarda dia sim, dia não). Contrata quem ganha menos que o salário, sem ficha suja e que não ame o próprio ofício. Sem salário por 3 dias, o guarda larga o posto.
- **Pegar o ladrão:** quando alguém rouba uma casa ou furta a feira, o guarda de serviço mais perto (até 14 tiles) tem 60% de chance, menos com a distância e metade sem lança. O defeito pesa (efeito novo `guarda`): o covarde finge que não viu (50%), o ganancioso aceita suborno (70%) se o ladrão tiver moedas. Pego, o ladrão devolve o que levou, fica 3 dias na **cadeia** (o carcereiro dá comida do senhor, água e cobertor) e ganha a lembrança ruim; na **terceira vez é expulso** do vilarejo (semente dos bandidos da Fatia 5).
- **Resultado em 12 seeds (um ano, sem tocar em nada):** todas sobrevivem, de 85 a 104 vivos (a seed 10 foi de 2 para 85 vivos; a seed 6, que caiu para 20 na primeira versão da troca de ofício, ficou com 102). De 26 a 41 trocas de ofício por ano, de 13 a 48 roubos, de 0 a 9 presos, alguns subornos e expulsões raras. A seed 10, no lugar novo, é um mundo duro (cerveja e doença): 116 crises.
- **Ficou de fora:** julgamento e leis (Fatia 8); a guarda não faz ronda à noite; o senhor não morre nem tem herdeiro; os impostos não mudam o humor de quem paga (só o bolso).

## Decisões tomadas na Fatia 4c

- **Lotes fixos, não construção livre.** O mapa de perto reserva 16 lotes de casa (frente para a rua, terreno limpo, caminho aberto) depois das lavouras, que ficam intactas. A casa nova ocupa um lote inteiro. Construir em qualquer lugar foi descartado: exigiria refazer ruas e caminhos durante o jogo e é fácil de quebrar o determinismo.
- **O mapa muda, o estado continua a verdade.** A casa pronta é uma construção comum com `lot`; ao carregar um estado, o motor refaz as paredes dos lotes construídos na mesma ordem (o índice da planta bate, e um teste confere que o estado recarregado segue igual). Quem estava em cima da parede vai para dentro, e caminhos guardados que atravessam a parede são refeitos.
- **Quem encomenda:** só quando há procura de verdade (um forasteiro quis vir e não achou casa nos últimos 10 dias) e nenhuma casa vazia ou obra para vender a caminho. Primeiro o senhor, se o cofre tiver a reserva mais 1.500 moedas e o custo; senão, a família mais rica que tenha 1,6× o custo. Até 2 obras ao mesmo tempo. O forasteiro com posses (35% dos que chegam sem casa vazia, 2.200 a 4.000 moedas) se hospeda na taverna (8 moedas ao dia ao dono da taverna) e encomenda a própria casa; quando fica pronta, a família se muda.
- **Material e trabalho:** uma casa leva 16 pedras, 18 tábuas e 72 horas de trabalho (custa em torno de 900 a 1.100 moedas, abaixo do preço de venda de 1.500). O dono compra o material na feira todo dia (as famílias guardam o dinheiro de alguns dias de comida); o material que falta vira procura na feira, e daí demanda derivada por tora. A obra só avança até onde o material entregue deixa. O **pedreiro** (ofício novo, corta pedra em rochas) vai à obra antes de cortar pedra; quem está sem serviço no ofício pode ajudar como servente (rende 60%, ganha 60%). Até 4 pessoas por obra; o dono paga as horas a cada hora feita.
- **Venda e aluguel** usam as regras que já existiam: a casa vazia do senhor ou da família rica é comprada ou alugada pelo próximo forasteiro, e o inquilino pode comprá-la depois.
- **Dois defeitos antigos corrigidos no caminho:** o fiel que decidia ir à missa já começada esperava a duração inteira depois de chegar e rezava depois do fim (ninguém contava como presente); agora espera até a hora marcada. E a missa vai pelo menos até a hora marcada, mesmo se o sacerdote começa cedo. Com isso a fé é atendida de verdade, e as crises caíram em todas as seeds.
- **Resultado em 12 seeds (um ano):** de 96 a 108 vivos (na 4b: de 85 a 104), de 5 a 37 crises (a seed 10 foi de 116 para 31), de 2 a 5 casas novas por mundo, de 0 a 2 forasteiros hospedados que construíram a própria casa. Uma casa leva de 4 a 8 dias quando há material.
- **Ficou de fora:** oficinas, reformas e casas maiores; o senhor não constrói por prestígio; ninguém desiste de uma obra parada (o dono continua dono); quem já mora no vilarejo não constrói para sair de uma casa cheia.

## Decisões tomadas na Fatia M (celular)

- **Uma página só, sem app.** O jogo continua no navegador; o layout de celular é uma classe `mobile` no `body`, ligada por uma media query (largura até 820 px, ou tela de toque baixa, como um celular deitado). Tablet em pé usa o layout de celular; tablet deitado e computador, o de sempre. Um app instalável (PWA) ficou para depois: não muda o jogo e traz cache de versões para administrar.
- **Em pé primeiro.** O mapa ocupa a tela inteira; o diário e as fichas (Pessoa, Economia, Senhor, Gente) abrem como **gavetas** de baixo, 58% da altura, pela barra de abas fixa no rodapé. Selecionar alguém com a gaveta aberta centraliza a pessoa na parte do mapa que sobra acima dela.
- **Toque com Pointer Events** (mouse e dedo pelo mesmo código): arrastar move, pinça dá zoom (em degraus na vila, para o pixel art não borrar; contínuo no mundo), toque escolhe a pessoa mais perto num raio maior que o do mouse; tocar num lugar mostra o nome por 3 segundos (no computador continua o nome ao passar o mouse). O seed e "Novo mundo" ficam no menu ☰; o botão ◎ centraliza na feira (a tecla C não existe no celular).
- **Desempenho:** o canvas usa no máximo 2× a densidade de pixels da tela (celulares de 3× gastariam mais que o dobro sem diferença visível no pixel art).
- **Ficou de fora:** gestos de arrastar a gaveta (por enquanto é tocar na aba ou em "fechar"), modo tela cheia, app instalável e funcionar sem internet.

## Decisões tomadas na Fatia 5a (povos e reinos)

- **Motor por vilarejo.** Tudo que era "o vilarejo" (mapa de perto, árvores derrubadas, senhor, lotes, feira, impostos) passou a ser de cada vilarejo; famílias e pessoas sabem de onde são. Com um vilarejo só, o resumo da simulação saiu idêntico ao de antes (a mudança não mexeu no jogo).
- **Povos.** Três povos em `data/povos.json`: valenses (nomes portugueses, das listas), sarenos (língua da mesma família, entendem os valenses em parte) e brumanos (língua estrangeira). As línguas (`nomes.json`) dão nomes por listas ou por sílabas. Cada povo tem cor de pele e cabelo e uma **cultura** que só pode pesar traços de personalidade, nunca defeitos (o carregador recusa), para nenhum povo ser "pior" por natureza.
- **Língua e desconfiança.** Conversa entre línguas diferentes engata menos (entendimento 1 / 0,6 / 0,25); o defeito novo **desconfiado** perde humor com estrangeiros no vilarejo e discute mais com eles. Forasteiros de outros povos chegam às vezes (15%).
- **Mundo planejado pelo terreno.** Cada povo funda a capital no melhor lugar ainda livre, longe dos outros povos (170 tiles), e um vilarejo extra perto dela se a terra der (60 a 80 moradores, a pelo menos 90 tiles de outro vilarejo). Resultado: 3 a 6 vilarejos por mundo. O número fixo é só do começo; a 5b faz nascer e morrer.
- **Reino.** Todo vilarejo tem um senhor, e o senhor responde a um reino; o rei é o senhor da capital. Leis do reino, cada uma em 3 níveis, escolhidas pela personalidade do rei (o jogador pode fixar): **tributo** (10/20/35% dos impostos recolhidos na estação vão ao rei), **teto dos impostos** (baixo/normal/livre: livre por padrão, porque os senhores são autônomos; só o rei generoso põe teto) e **justiça** (expulso na 4ª/3ª/2ª vez). Dentro das leis, cada senhor decide seus impostos sozinho. Um vilarejo que passa a outro reino (`moveToRealm`) segue as leis do reino novo na hora (o teto derruba até imposto fixado pelo jogador). O tributo é pago em moedas, do cofre do senhor ao do rei, e por enquanto chega na hora; na 5c ele viaja de carroça.
- **Território.** Cada tile até 48 tiles de um vilarejo é do reino do vilarejo mais perto; o resto é terra de ninguém (onde a 5b vai fundar). Na 5b virou território por influência, que cresce com a gente.
- **Tela.** O worker manda à interface só o vilarejo visto (pessoas, famílias, casas) e os resumos de todos; o diário mostra o que acontece no vilarejo visto e, no reino, leis e tributo. Mapa do mundo com as cores dos reinos, ♛ na capital, nome e moradores; tocar num vilarejo entra nele. Aba **Reino**: rei, leis (com seletor), vilarejos do reino e outros reinos.
- **Testes rápidos.** Os testes de mecânica rodam com um vilarejo só (`oneVillage`); determinismo, JSON, salvar/carregar e reinos usam o mundo inteiro.
- **Balanceamento (seeds 1 a 4, um ano, mundo inteiro):** todos os vilarejos sobrevivem; morrem ou vão embora 5,7% das pessoas (com um vilarejo só eram 4,4%), quase tudo frio no fim do ano em famílias sem lenha, concentrado em poucos vilarejos por seed (caótico). Vilarejo de 50 pessoas não se sustentava (23 ofícios para pouca gente): o piso subiu para 60, e padre e curandeiro passaram a ser garantidos em todo vilarejo. **A acompanhar:** aldeias pequenas precisam de economia reduzida e comércio (5b/5c).
- **Ficou de fora:** vilarejos nascendo e morrendo (5b), comércio e carroças (5c), bandidos (5d), sucessão do rei, guerra e diplomacia (9).

## Decisões tomadas na Fatia 5b (vilarejos nascem e morrem)

- **Aldeia com economia reduzida.** Cada ofício tem `populacaoMinima` (`profissoes.json`): sacerdote 15, cervejeiro/pedreiro/curandeiro 20, serrador/carpinteiro 25, carvoeiro/tecelão/alfaiate 30, minerador/fundidor/ferreiro 40, areeiro/vidreiro 50, oculista 55. Ofício fechado não recebe ninguém (fundação, forasteiro, troca de ofício). Todos os limites ficam abaixo de 60, então os vilarejos da 5a não mudam.
- **Compra fora** (`trade.ts`). Uma vez por dia, o senhor compra na vila mais perto que tem sobra (acima da meta dela) o que falta e ninguém faz no vilarejo (e comida, se o vilarejo está quase sem comida). Paga os donos de lá, como qualquer comprador (as moedas mudam de vilarejo, não somem), e põe à venda na sua feira. Usa até 15% do cofre acima de meia reserva por dia. Por enquanto a mercadoria chega na hora; na 5c viaja de carroça.
- **Migração por afinidade** (`settle.ts`). Quem sai do vilarejo vai para o vilarejo vivo com casa vazia, até 260 tiles, com mais entendimento de língua (mínimo 0,6) e, no empate, o mais perto: família despejada, quem vai embora em crise (sozinho, levando a sua parte do dinheiro) e famílias sem comida em casa com a feira vazia (até 2 por dia por vilarejo). Sem destino, vai embora do mundo como antes. Quem muda chega pela entrada do mapa; o que era seu no vilarejo antigo (casa, oficina) fica com o senhor de lá; se o ofício não existe no vilarejo novo, troca pelo que faz falta.
- **Abandono e ruína.** Com menos de 8 moradores (sem contar o senhor), quem resta muda (ou vai embora), o senhor manda o cofre ao rei e parte, e o vilarejo vira **ruína** (fica no mapa, cinza). Se era a capital, a coroa passa ao vilarejo mais populoso do reino; sem nenhum, o reino acaba. O último vilarejo do mundo não é abandonado.
- **Fundação.** Cada forasteiro mandado embora por falta de casa soma 1 de **pressão**. Na **primavera**, um vilarejo com pressão 6 ou mais, 50 moradores ou mais e sem fundação nos últimos 20 dias funda uma aldeia de 24 a 36 moradores. Primeiro testamos sem restrição de estação: aldeia fundada no outono gastava o estoque e morria de fome no inverno, sem ter plantado. Vão juntas até 6 famílias sem nada de seu (hospedadas, de aluguel ou pobres), e o resto são forasteiros com o seu dinheiro: as moedas novas contam como entrada (`moneyIn`). Lugar: até 220 tiles da origem, a 80 ou mais de qualquer vilarejo vivo, fora do território de povo estranho, o de melhor nota cujo mapa de perto comporta a lavoura. A aldeia começa com estoque e cofre do senhor proporcionais ao tamanho.
- **Reino da aldeia.** Dentro do território de um reino afim, entra nele. Fora de todos, fica no reino de origem se a capital ou o vilarejo de origem estão a até 150 tiles; mais longe, **nasce um reino novo** e o senhor da aldeia é o rei.
- **Território por influência.** O raio de cada vilarejo é 16 + 0,8 por morador (até 140); cada tile é do vilarejo com mais sobra de raio ali. O mapa do mundo se atualiza quando o território muda.
- **Domínio.** No começo de cada estação, um vilarejo dentro do raio de um vilarejo de outro reino com o dobro de gente passa a esse reino e segue as leis dele. A capital de um reino com vassalos só cai na guerra (Fatia 9); um reino de um vilarejo só é absorvido inteiro e acaba.
- **Inverno do agricultor.** Quem está parado só porque o ofício não rende na estação (lavoura no inverno) não troca de ofício. Antes, no inverno a maioria dos agricultores virava açougueiro ou caçador, a primavera começava sem gente na lavoura e vilarejos pequenos morriam de fome antes da colheita.
- **Balanceamento (seeds 1 a 4, dois anos, mundo inteiro):** nascem 1 a 4 aldeias por mundo (todas vivas no fim), de 1 a 2 reinos novos e 0 ou 1 ruína; 18 a 92 mudanças entre vilarejos. Morrem 26 a 65 pessoas por mundo em dois anos (5 a 11% de quem viveu); sem a 5b, no mesmo período, eram 85 a 110 (17 a 21%), com um vilarejo pequeno morto de fome em cada seed. Com um vilarejo só, o resultado ficou igual ao de antes. **A acompanhar:** os vilarejos extras do começo (60 a 80 moradores) ainda podem desabar no segundo ano (seed 2), por colheita fraca; a 5a só tinha sido medida por um ano e não viu isso.
- **Testes** (`settle.test.ts`): ofício por população, migração de família e de pessoa sozinha (moedas conservadas), saída sem destino, abandono com cofre ao rei, passagem da coroa e fim do reino, fundação (lugar, reino, moedas, determinismo e salvar/carregar com o mapa da aldeia), pressão na primavera, domínio e compra fora.
- **Ficou de fora:** a mercadoria e o tributo viajam de carroça (5c); aldeias crescerem até vila e cidade (7); fundar perto de uma ruína reaproveitando as casas; bandidos de expulsos e famintos (5d).

## Decisões tomadas na Fatia 5c (estradas e carroceiros)

- **Caminhos** (`road.ts`). O caminho entre dois vilarejos é um A* no mapa do mundo com custo por bioma (planície e campo 2, areia 3, floresta 4, colina 5; rio, lago e montanha não se atravessam). Ele é derivado do terreno e fica guardado no contexto, não no estado. O estado só guarda quantas viagens cada caminho já teve. Sem caminho por terra (ilha), vai de barco em linha reta, mais caro. Um dia de viagem vale 200 de custo. Depois de **6 viagens** a trilha vira **estrada**, e a viagem por ela leva 60% do tempo.
- **Carroceiro.** A carroça leva um morador parado: o que ganha menos no ofício e não é guarda, nem o senhor, nem quem tem ofício fixo, nem quem está preso, doente ou em crise. O senhor paga 40 moedas por dia de ida e volta, na partida (conta "fretes"). Na estrada, o carroceiro fica fora do vilarejo: não come, não age e não aparece no mapa de perto. Também não conta para conversas, guarda, troca de ofício, brigas nem curas. Se o vilarejo dele virar ruína enquanto viaja, ele muda (ou vai embora) ao voltar.
- **Compra de carroça** (substitui a compra na hora da 5b). Uma carroça de compra por vilarejo, de cada vez. O senhor separa 30% do cofre acima de meia reserva, e a carroça leva esse dinheiro. A lista de compras é feita assim:
  - com a comida acabando (menos de 5 dias na feira), comida antes de tudo;
  - depois, até 6 itens que faltam e ninguém faz no vilarejo, desde que sirvam para alguém de lá (matéria-prima e insumo só se algum ofício do vilarejo usa).

  A carroça vai à vila mais perto que tem sobra do primeiro da lista. Lá compra dos donos, como qualquer comprador, até 80 unidades, e volta. A carga vai à feira em nome do senhor, e o troco volta ao cofre. **Corrigido no caminho:** a "comida de emergência" da 5b nunca funcionava, porque a falta de comida é medida por categoria e não por item. A aldeia com fome mandava a carroça buscar areia e minério para ofícios que ela nem tem.
- **Tributo de carroça.** A cada estação, o tributo vai ao rei numa carroça e só entra no cofre do rei quando chega. Sem carroceiro livre, ou com a capital em ruína, vai na hora, por um mensageiro.
- **Feira grande** (`fair.ts`). No 5º dia de cada estação, mercadores de fora passam pelos vilarejos com 40 moradores ou mais:
  - **compram** o que passa de 1,5 vez a meta da feira, o mais valioso primeiro, até 600 moedas, com 20% de desconto. Não compram matéria-prima, comida, lenha nem remédio. Pagam cada dono, com a taxa da feira e o dízimo.
  - **vendem ao senhor**, ao preço do dia, ferramentas, roupas, óculos e móveis com falta de 50% ou mais: até 4 de cada, com 15% do cofre dele acima de meia reserva.

  As moedas entram (`moneyIn`) e saem (`moneyOut`) pela fronteira, como com os forasteiros.
- **Fuga da fome.** Só muda de vilarejo, por fome, a família que não acha comida na feira ou não pode pagar, como dizia a regra da 5b. Antes, bastava a falta de comida passar de 60%, e a aldeia que esperava a carroça se esvaziava.
- **Guarda.** O senhor não contrata como guarda o último de um ofício, a mesma regra da troca de ofício: a cadeia de produção não se perde.
- **Tela.** No mapa do mundo, as trilhas aparecem tracejadas, as estradas largas e claras, e as rotas de barco pontilhadas. As carroças andam pelo caminho: marrom a de compra, dourada a de tributo. Na aba **Senhor** ficam as carroças na estrada, os caminhos (trilha ou estrada, quantas viagens) e as contas de fretes e mercadores. A ficha da pessoa diz "Na estrada" e quando ela volta.
- **Balanceamento (seeds 1 a 4, dois anos, mundo inteiro):**
  - de 16 a 31 viagens de compra e de 2 a 23 tributos de carroça por mundo, e de 0 a 3 estradas;
  - nascem 3 aldeias por mundo, e 2 das 12 viram ruína;
  - morrem de 37 a 75 pessoas por mundo; na 5b eram de 26 a 65, o que está dentro da variação entre execuções, porque o mundo é caótico;
  - com um vilarejo só, o resultado ficou igual ao de antes.

  **A acompanhar:**
  - um vilarejo original pequeno (seed 4, Moinhos Velhos, cerca de 77 moradores) passa o ano com um moleiro só: o trigo sobra, a farinha falta e ele morre de fome no inverno. Isso já acontecia na 5b; é uma questão de troca de ofício, não da carroça;
  - comida de fora quase nunca há, porque os vilarejos só vendem a comida que passa da própria meta.
- **Testes:**
  - `trade.test.ts`: o caminho segue o terreno e é determinístico; a viagem de compra completa, com as moedas conservadas; a comida vem antes de tudo, e areia sem vidreiro não se compra; o carroceiro fica parado na estrada; a estrada encurta a viagem;
  - `realm.test.ts`: o tributo vai de carroça;
  - `fair.test.ts`: o dia da feira grande; a compra e a venda com as moedas conservadas; a feira não vem a vilarejo pequeno.
- **Ficou de fora:**
  - bandidos nas estradas (5d);
  - vender o excedente a outro vilarejo por iniciativa de quem produz: hoje só o comprador viaja;
  - várias carroças por vilarejo;
  - mercadores que viajam de verdade pelo mapa.

## Decisões adiadas de propósito

- **Nível de detalhe na simulação** (detalhar só onde o jogador olha): adiado até medirmos lentidão real.
- **Construção:** as casas e oficinas iniciais já existem; tudo que é consumido ou se desgasta é produzido.
- **Framework de UI, ECS:** só quando uma fatia provar a necessidade.

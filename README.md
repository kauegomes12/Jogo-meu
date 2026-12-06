# Vilarejo

Jogo de estratégia e simulação no navegador: um mundo de povos e reinos que nascem e morrem, com aldeias de 25 e vilarejos de mais de 100 pessoas, cada uma com ofício, paixão, personalidade e um defeito pesado. Tudo é produzido por alguém, em cadeias que se cruzam (trigo → farinha → pão; areia + cinza + carvão → vidro → óculos). Cada vilarejo tem seu senhor, e cada senhor responde a um rei.

## Como jogar

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
git clone https://github.com/kauegomes12/Jogo-meu.git
cd Jogo-meu
npm install
npm run dev
```

Abra no navegador o endereço que aparecer (normalmente http://localhost:5173).

### Controles

| Ação | Como |
|---|---|
| Pausar / continuar | Espaço ou ⏸ |
| Velocidade 1x / 3x / 6x | Teclas 1, 2, 3 |
| Mover o mapa | Arrastar |
| Zoom | Roda do mouse |
| Ver uma pessoa | Clicar nela no mapa, no nome no log ou na aba **Gente** |
| Mudar o ofício de alguém | Painel da pessoa → seletor **Ofício** (ela pode recusar) |
| Fixar um imposto | Aba **Senhor** → seletor ao lado do imposto |
| Fixar uma lei do reino | Aba **Reino** → seletor ao lado da lei |
| Ir a outro vilarejo | Mapa do mundo (M) → clicar no vilarejo, ou aba **Reino** → nome do vilarejo |
| Centralizar na feira | C |
| Mapa do mundo / voltar à vila | M ou botão no canto do mapa |
| Ir até quem está com problema | Clicar num alerta (canto do mapa) |
| Mundo novo | Campo **seed** + **Novo mundo** (mesma seed = mesmo mundo) |

### No celular

O jogo funciona no navegador do celular (melhor em pé). Rode `npm run dev -- --host` e abra no celular o endereço de rede que aparecer (o celular precisa estar na mesma rede Wi-Fi), ou use a versão publicada.

| Ação | Como |
|---|---|
| Mover o mapa | Arrastar com um dedo |
| Zoom | Pinça com dois dedos |
| Ver uma pessoa | Tocar nela (abre a ficha embaixo) |
| Saber o que é um lugar | Tocar nele |
| Diário, Pessoa, Economia, Senhor, Reino, Gente | Barra de abas no rodapé (tocar de novo fecha) |
| Ir a outro vilarejo | Botão **Mundo** → tocar no vilarejo (o nome do vilarejo atual fica embaixo dos botões) |
| Centralizar na feira | Botão ◎ |
| Mapa do mundo / voltar à vila | Botão **Mundo** / **Vila** |
| Mundo novo | Menu ☰ → seed + **Novo mundo** |

### O que observar

- **Povos e reinos:** o mundo começa com três povos (valenses, sarenos e brumanos), cada um com língua, aparência e jeito próprios. Cada povo funda a sua capital e, se a terra der, mais um vilarejo perto. No **mapa do mundo**, as cores mostram o território de cada reino e a ♛ marca a capital; clique num vilarejo para entrar nele. Gente de língua diferente conversa com mais dificuldade, e o **desconfiado** não gosta de estrangeiros no vilarejo.
- **Vilarejos nascem e morrem:** quando um vilarejo enche e os forasteiros não acham casa, na primavera gente sem casa própria sai para fundar uma **aldeia** por perto. A aldeia entra num reino do mesmo povo ou, longe de todos, vira um **reino novo**. Aldeia pequena não tem ferreiro nem vidreiro: o senhor manda a carroça comprar na vila vizinha. Quem é despejado, vai embora em crise ou passa fome muda para um vilarejo onde se fala uma língua parecida, se houver casa vazia. Vilarejo que se esvazia vira **ruína**. O território de cada reino cresce com a gente, e um vilarejo pequeno cercado por um vizinho muito maior passa ao reino dele. O diário de qualquer vilarejo dá essas notícias do mundo.
- **Carroças e estradas:** quando falta algo que ninguém faz no vilarejo (ou a comida está acabando), o senhor paga um morador parado para ir de **carroça** comprar na vila mais perto que tem sobra; o tributo também vai ao rei de carroça. No mapa do mundo, as carroças andam pelos caminhos (o carroceiro some do vilarejo enquanto viaja). Cada caminho segue o terreno (rio e montanha não se atravessam); depois de várias viagens a **trilha vira estrada** e a viagem fica mais rápida. A aba **Senhor** lista as carroças na estrada e os caminhos.
- **Feira grande:** uma vez por estação, mercadores de fora passam pelos vilarejos com 40 moradores ou mais: compram o que encalha (pagam cada dono) e vendem ao senhor ferramentas, roupas e móveis que faltam.
- **Aba Reino:** o rei (o senhor da capital) e as leis que valem em todos os vilarejos do reino: o **tributo** (parte dos impostos que cada senhor manda ao rei a cada estação), o **teto dos impostos** que os senhores podem cobrar e a **justiça** (em que vez o ladrão é expulso). O rei escolhe pela personalidade; você pode fixar qualquer lei.

- **Dinheiro e feira:** cada família tem uma casa, um bolso e a despensa de casa. O que se produz vai à **feira**, em nome de quem produziu; quem compra paga ao dono. Artesão com dinheiro trabalha por conta própria e paga o uso da oficina ao dono; sem dinheiro, trabalha por salário para o mestre (ou para o senhor). O curandeiro cobra a visita, o sacerdote vive das ofertas da missa, a taverna cobra a entrada.
- **O senhor da vila** mora no solar, é dono do armazém e fica com uma taxa de cada venda e a **talha** sobre o dinheiro parado. Ele compra o que encalha na feira e, com o cofre cheio, dá esmola aos mais pobres (comida, lenha, remédio, a ferramenta de trabalho). Forasteiros só vêm se houver casa vazia: compram ou alugam; quem não paga o aluguel é despejado.
- **Aba Senhor:** quem governa e como (o ganancioso cobra mais e dá pouca esmola; o generoso, o contrário), os três impostos (taxa da feira, talha, dízimo) com o nível de cada um, as contas desde a fundação, a guarda e a cadeia. **Você pode fixar qualquer imposto** no seletor; "O senhor decide" devolve a escolha a ele.
- **Obras:** quando forasteiros procuram casa e não há nenhuma vazia, o senhor ou uma família rica encomenda uma casa num lote vazio (estacas no mapa), para vender ou alugar. O forasteiro com posses se hospeda na taverna e manda construir a sua. O dono compra pedra (do pedreiro) e tábuas na feira e paga as horas de quem trabalha; no mapa, as paredes de pedra sobem com o andaime, e a casa pronta entra no vilarejo. A lista de obras está na aba **Senhor**.
- **Guarda e cadeia:** o senhor contrata guardas (pagos com os impostos, armados com a lança do ferreiro) que fazem a ronda. Quem é pego roubando devolve o que levou e passa 3 dias na cadeia; na 2ª, 3ª ou 4ª vez (conforme a justiça do reino), é expulso. Guarda covarde finge que não viu; guarda ganancioso aceita suborno.
- **Troca de ofício:** quem fica parado no ofício (sem procura, fora de estação) muda para um ofício onde falta gente e se ganha mais. O log conta quanto rendia e quanto pode render.
- **Aba Economia:** dinheiro do vilarejo, preço de cada item na feira, quanto disso é do senhor, e a situação de cada cadeia. "Falta X", "faltam padeiros" ou "ninguém é oculista" mostram onde uma cadeia travou.
- **Log de acontecimentos:** roubos, flagrantes, bebedeiras, gente trancada em casa sem sabão, faltas na feira, esmolas, despejos, casas compradas.
- **Alertas** no canto do mapa: fome, frio, gente trancada, doentes sem remédio, gente infeliz ou em crise, comida acabando, cadeias travadas. Clique para ir até as pessoas.
- **Humor:** na ficha da pessoa, a barra de humor e cada motivo (+ e −). Abaixo da linha vermelha ela pode entrar em crise, e o tipo depende do defeito: o preguiçoso faz greve, o briguento parte para a briga, o covarde pode ir embora. A aba **Gente** lista os mais infelizes primeiro.
- **Doenças:** gripe no inverno, disenteria com sujeira (sem sabão). O erveiro colhe ervas, o curandeiro faz remédio e visita quem está de cama.
- **Convívio:** à noitinha o povo vai à **taverna** (lazer e uma caneca, se a cerveja não estiver em falta). Quem fica perto de gente conversa: boas conversas viram **amizades**, discussões viram **rivalidades** (o briguento discute três vezes mais). A ficha mostra amigos e rivais; a morte de um amigo pesa no humor.
- **Fé:** o sacerdote celebra missa na **capela** de manhã e à noitinha (com velas, feitas de gordura, a missa é mais bonita). Devotos precisam mais dela; céticos, nada.
- **Conforto:** o carpinteiro faz **móveis**; cada casa quer 3. Casa vazia tira humor, casa mobiliada dá. Os móveis quebram com o tempo.
- **O tempo:** 1 dia = 1 minuto em 1x. O inverno chega no 30º dia (≈ 5 min em 6x): sem lenha e sem comida estocada, as pessoas sofrem.

## Para desenvolvedores

Veja `CLAUDE.md` (arquitetura e regras) e `GAME_DESIGN.md` (design e roteiro).

```bash
npm test                                   # testes
npm run sim -- --seed 42 --minutos 10      # simulação sem interface, imprime o log
```

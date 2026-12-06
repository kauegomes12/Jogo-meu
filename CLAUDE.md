# CLAUDE.md

Este arquivo é lido no início de toda sessão. Ele define **o que** estamos construindo, **como** o código é organizado e **como** trabalhamos. O design de jogo detalhado está em `GAME_DESIGN.md`.

Idioma: converse e documente em **português (pt-BR)**. Identificadores de código em inglês; IDs nos JSON em português ASCII `snake_case` (ex.: `preguicoso`); textos exibidos ao jogador em pt-BR.

## Papéis

- **Diretor do jogo (usuário):** decide.
- **Claude (engenheiro-chefe e game designer):** propõe, critica e executa. Se o diretor pedir algo ruim para o jogo, diga isso com argumentos antes de executar.

## Visão (alvo de longo prazo, não escopo imediato)

Jogo de estratégia/simulação em tempo real, com pausa e controle de velocidade, num mundo vivo:

- Cada civil tem profissão, paixão, personalidade e **defeitos pesados** que afetam a sociedade.
- Relações entre pessoas; traições geram eventos em cascata.
- Gestão de recursos, economia, milhares de combinações de políticas.
- Culturas e geopolítica realistas; diplomacia no nível de Crusader Kings / Diplomacy. Guerra existe, mas não é o foco.
- Futuro: surgimento de novas espécies e civilizações; jogar como qualquer pessoa, de plebeu de vilarejo a imperador.

## Stack (inegociável, salvo se for provado que algo é melhor)

- TypeScript (strict) + Vite, roda no navegador. Testes com Vitest.
- Simulação em Web Worker; interface em HTML/CSS (painéis) + Canvas 2D (mapa). Legível antes de bonita.
- Sem framework de UI e sem engine de jogo até que uma fatia prove a necessidade.

## Princípios de arquitetura

1. **Motor puro, separado da interface.**
   - `src/engine/` não conhece DOM, Worker, relógio nem rede. Recebe estado + comandos, devolve estado + eventos. Testável sozinho no Node.
   - `src/worker/` é o adaptador: roda o laço de tempo, recebe comandos da UI e envia snapshots.
   - `src/ui/` só desenha e envia comandos. Nunca altera o estado da simulação diretamente.
   - O isolamento é garantido por máquina: o `tsconfig` do motor não inclui a lib `DOM`, e um teste de arquitetura falha se o motor usar APIs proibidas.

2. **Determinismo.** Mesma seed + mesmos comandos ⇒ mesmo mundo, bit a bit.
   - Toda aleatoriedade vem do RNG com seed guardado no estado. Proibido no motor: `Math.random`, `Date`, `performance`, timers, I/O.
   - Evite funções transcendentais (`Math.sin`, `Math.exp`, `Math.pow`, `Math.log`...) no motor: seus resultados podem variar entre navegadores. `+ - * /`, `Math.sqrt`, `floor`, `min`, `max`, `abs` são seguros.
   - Itere coleções em ordem determinística (arrays por id, ou `Map`/`Set`, que preservam ordem de inserção). Não use objetos como dicionário com ordem relevante.
   - Comandos do jogador entram numa fila e são aplicados no início de um tick numerado. Seed + lista de comandos = replay.
   - Existe sempre um teste que roda a mesma seed duas vezes e compara o hash do estado.

3. **Ticks fixos.** A simulação avança em ticks de duração fixa, independente da taxa de quadros. Velocidade (1x/2x/5x) muda quantos ticks rodam por segundo real, nunca o tamanho do tick. A UI pode interpolar entre snapshots só para suavizar o desenho.

4. **Estado é dado puro.** O estado do mundo é serializável (sem classes com comportamento, sem closures). Isso dá snapshot para a UI, hash para testes e, no futuro, save/load. Sistemas são funções aplicadas em ordem fixa a cada tick.

5. **Economia genérica de receitas, com dono e dinheiro.** Todo bem é produzido por um NPC a partir de uma receita (`data/receitas.json`): entradas → saídas, numa profissão, num local do terreno ou numa oficina. O carregador recusa itens que ninguém produz.
   - **Tudo tem dono.** Cada família tem um bolso (moedas inteiras) e a despensa da casa. O que se produz é vendido na **feira** em lotes com dono; quem compra paga ao dono. O armazém é do senhor da vila.
   - **Moedas são conservadas:** só mudam de bolso (`transfer`, `buy`). Só entram com forasteiros (`moneyIn`) e só saem com quem vai embora (`moneyOut`); um teste confere isso.
   - **Preço pela falta:** as metas de estoque da feira vêm das necessidades das pessoas; o déficit de um produto vira demanda pelos seus insumos (demanda derivada). O preço vai do mínimo (sobrando) ao máximo (faltando), sobre um preço base calculado das horas de trabalho das receitas.

6. **Data-driven.** Traços, defeitos, profissões, recursos, políticas, culturas e balanceamento ficam em `data/*.json`.
   - O **código define o vocabulário** (tipos de efeito, ações possíveis); os **dados fazem as combinações**. Um defeito novo que usa efeitos existentes é só uma entrada de JSON. Um tipo de efeito novo é código uma vez, reutilizável por qualquer traço depois.
   - Todo JSON é validado ao carregar (schema + referências cruzadas, ex.: profissão citada por um traço existe), com erro claro. Um teste carrega todos os dados.

7. **Histórias legíveis.** O motor emite eventos estruturados (tick, tipo, atores, causa). Sempre que um civil faz algo notável, o evento registra o porquê. O texto é montado na UI a partir de modelos, não no motor.

8. **O mais simples possível que escale.** Nada de abstração "para o futuro" que a fatia atual não usa. Sem ECS, sem plugin system, sem camada genérica até que a fatia atual precise. Quando uma decisão for adiada de propósito, registre-a em `GAME_DESIGN.md`.

## Comandos

```
npm install                                   # dependências
npm run dev                                   # jogo no navegador (Vite)
npm test                                      # todos os testes (inclui determinismo, arquitetura e balanceamento)
npm run typecheck                             # TS do projeto + TS do motor sem DOM
npm run sim -- --seed 42 --minutos 10         # simulação headless com log (--nivel 1..3); 1 minuto = 1 dia
npm run sim -- --seeds 1-10 --minutos 40 --resumo   # resumo de várias seeds, um ano (balanceamento)
npm run sim -- --seeds 1-10 --minutos 40 --resumo --uma-vila   # só a capital do 1º povo (mais rápido)
npm run build                                 # build de produção
```

## Estrutura de pastas

```
data/          JSON do jogo: mundo (terreno e plano dos reinos), config (balanceamento), itens,
               profissões, receitas, necessidades, traços, lembranças, crises, doenças,
               nomes (línguas), povos (aparência e cultura), textos (modelos do log),
               políticas (impostos, leis do reino e seus níveis)
src/engine/    motor puro: rng, noise, world (terreno do mundo), site (local do vilarejo),
               init (plano do mundo e fundação de cada vilarejo), names (línguas e nomes),
               realm (reinos, leis, tributo, território),
               local (mapa de perto: chão, construções, móveis), path (A*),
               sim (tick), needs, mood (humor, lembranças, crises), health (doenças),
               population (forasteiros), social (conversas, laços), community (taverna, capela, móveis),
               family (famílias, aluguel, despejo, talha, esmola), market (feira, preços, compra e venda),
               career (troca de ofício pelo ganho), policy (senhor, impostos, dízimo),
               trade (carroças: compra na vila vizinha e tributo ao rei), road (caminhos no mundo, trilha que vira estrada),
               fair (feira grande com mercadores de fora), settle (migração, abandono e ruína, fundação de aldeias),
               law (guarda, cadeia, expulsão), build (lotes e obras de casas), ai (utilidade), exec (tarefas), economy (metas e receitas),
               data/ (schemas)
src/text/      formatação de textos do log (pura; usada pela UI e pelas ferramentas)
src/worker/    laço de tempo + mensagens UI <-> motor (manda à UI só o vilarejo visto)
src/ui/        DOM + Canvas: village (vista de perto), map (mundo e territórios), viewed (vilarejo visto),
               art (pixel art procedural),
               panels (fichas), screen (celular x computador), main (alertas, log, entrada, toque)
tools/         simulação headless (`npm run sim`)
```

Testes ficam ao lado do código (`*.test.ts`).

## Como trabalhamos

1. **Plano antes de trabalho grande.** Mostre o plano passo a passo com sua crítica: riscos, alternativas descartadas e por quê. **Espere a aprovação do diretor.**
2. **Autocrítica.** Critique suas próprias escolhas até chegar na melhor opção.
3. **Fatias verticais.** Cada fatia termina jogável, testada e com commit no git. Commits pequenos dentro da fatia são bem-vindos.
4. **Fechamento de fatia**, em poucas linhas: o que funciona, como testar, o que ficou de fora e qual a próxima fatia recomendada. Atualize o roteiro em `GAME_DESIGN.md`.

## Regras práticas

- `npm test` precisa passar antes de qualquer commit.
- Balanceamento se verifica com a simulação headless (várias seeds), não só olhando o navegador.
- Mudou uma regra de arquitetura ou de trabalho? Atualize este arquivo no mesmo commit.

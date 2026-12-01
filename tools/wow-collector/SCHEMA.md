# Catálogo multiclasse — SCHEMA (v2)

Gerado por `scripts/collector/build_multiclass.py`. Substitui (quando o frontend migrar) o
`src/data/items.ts` (só Rogue, 398 itens). O frontend já migrou e removeu esse arquivo; o coletor guarda um snapshot em `scripts/collector/data/legacy_rogue_items.ts` (gerado por `python3 build.py data/legacy_rogue_items.ts`) para reaproveitar as fontes curadas.

## Arquivos

```
src/data/items/index.json      manifesto (pequeno; importar estático)
src/data/items/<slot>.json     Array<Item> de um slot normalizado (carregar sob demanda)
src/data/class-specs.json      classes, specs, pesos (EP), caps, armadura/armas por classe
```

O catálogo completo tem ~9,2 MB (≈0,95 KB/item, ~9,6 mil itens; ~0,9 MB gzip), então ele é **dividido por slot**
(o maior arquivo, chest/feet/hands, tem ~0,85 MB). **Não** importe todos estaticamente no bundle inicial.
Carregar só o que a tela precisa, por exemplo com Vite:

```ts
import index from '#/data/items/index.json'
const loaders = import.meta.glob<{ default: Item[] }>('#/data/items/*.json')
// index.files[slot] = '<slot>.json'
const items = (await loaders[`/src/data/items/${index.files[slot]}`]()).default
```

Cada JSON vira um chunk separado. Não fazer `import` estático de todos os slots, senão o bundle
fica com tudo.

### index.json

| campo | tipo | descrição |
|---|---|---|
| `schemaVersion` | `2` | |
| `fetchedAt` | string | data da coleta (tooltips Wowhead Forever) |
| `count` | number | total de itens |
| `files` | `Record<Slot, string>` | nome do arquivo de cada slot. Slots sem item não aparecem |
| `counts` / `bytes` | `Record<Slot, number>` | itens e bytes por arquivo |
| `slotOrder` | `Slot[]` | ordem sugerida de exibição |
| `equipSlotsBySlot` | `Record<Slot, PaperdollSlot[]>` | onde cada slot pode ser equipado (ver abaixo) |
| `refs` | `Record<string, string>` | URL padrão de cada `source.ref`. A fonte só traz `refUrl` quando ele é diferente do padrão |
| `wowheadItemUrl` | string | `https://www.wowhead.com/forever/item={id}` |
| `bisPages` | `Record<string, string>` | URL do guia de cada entrada de `bis[]`, chave `"{guide}:{class}:{spec}"` (guide = `wfbis` wowforeverbislist.com pre-raid, `wowgg` wow.gg Forever guides) |

## Convenção de campos ausentes

Os JSON são compactados: **um campo ausente significa `null`, lista vazia, objeto vazio ou
`false`**. Só `id, name, quality, reqLevel, slot, stats, sources, confidence, unique` estão
sempre presentes. Ao migrar o tipo `Item`, use `?:` / `?? null` / `?? []`.

## Item

| campo | tipo | descrição |
|---|---|---|
| `id` | number | id do item (Wowhead/jogo). Id > 200000 = item novo do Forever |
| `name` | string | |
| `quality` | 1..5 | 1 comum (branco), 2 incomum (verde), 3 raro, 4 épico, 5 lendário. Itens cinza (0) ficam de fora |
| `icon` | string? | nome do ícone (`https://wow.zamimg.com/images/wow/icons/medium/<icon>.jpg`) |
| `ilvl` | number? | item level do Forever |
| `reqLevel` | number | **nível mínimo para usar**: `max(equipar, conseguir)` (ver `levelInfo`) |
| `levelInfo` | objeto | como o `reqLevel` foi resolvido (abaixo) |
| `slot` | Slot | slot normalizado (abaixo) |
| `twoHanded` | true? | arma de duas mãos (ocupa MH e bloqueia OH) |
| `subclass` | string? | texto do subtipo no tooltip ("Leather", "Dagger", "Libram"...) |
| `armorType` | `cloth`/`leather`/`mail`/`plate`? | só em peças de armadura. Capas (back) não têm `armorType`: todo mundo usa |
| `weaponType` | WeaponType? | armas, escudo (`shield`), varinha (`wand`), arremesso (`thrown`) |
| `relicType` | `libram`/`idol`/`totem`? | só quando `slot = relic` |
| `classes` | ClassId[]? | restrição de classe do tooltip ("Classes: Priest"), como sets de tier. Vazio = sem restrição |
| `usableBy` | ClassId[] | classes que conseguem equipar: proficiência de armadura/arma (data/class-specs.json) ∩ `classes`. **Não considera nível**: plate (Warrior/Paladin) e mail (Hunter/Shaman) só a partir do 40 (`class.armor.upgradeAt`), polearm no 20. Isso fica com o frontend |
| `armor` | number? | armadura base |
| `stats` | `Record<StatKey, number>` | stats pontuáveis (abaixo). Pode ser `{}` |
| `dmgMin`, `dmgMax`, `speed`, `dps` | number? | armas |
| `dmgBonus` | `{min,max,school}`? | dano elemental extra da arma ("+ 5 - 10 Fire Damage") |
| `effects` | string[]? | linhas Equip/Use/Chance on hit que **não** viraram stat (procs, bônus condicionais como "+45 AP against Humanoids", bônus de zona "This effect is tripled in...", que também conta o valor base em stats) |
| `setBonuses` | string[]? | "(2) Set : +8 All Resistances." |
| `itemSet`, `setName`, `setItems` | number?, string?, number[]? | id do set, nome e ids das peças |
| `randomEnchant` | true? | item com "<Random enchantment>" (sufixo "of the Monkey"...). `stats` traz só o fixo |
| `randomSuffixes` | `{suffix, chance, statsText}[]`? | sufixos possíveis e chance (%), vindos do GearQuest. `statsText` é texto como "+(1 - 2) Agility , +(1 - 2) Stamina" |
| `droppedBy`, `dropChance` | string?, number? | do tooltip Wowhead (boss/mob principal e % de drop) |
| `bind` | `BoP`/`BoE`/`BoU`/`Quest`? | |
| `unique` | boolean | Unique ou Unique-Equipped |
| `reqRep` | `{faction, standing}`? | reputação exigida para usar |
| `reqSkill` | `{skill, value}`? | profissão exigida para usar (ex.: Engineering 200) |
| `sources` | Source[] | como conseguir (abaixo). Pelo menos 1 (pode ser `unknown`) |
| `guides` | string[]? | refs de onde a informação veio (`gearquest`, `wfbis`, `timesaver`...) |
| `bis` | `{class, spec, rank, guide}[]`? | aparece numa lista BiS dessa spec. `guide` = `wfbis` (wowforeverbislist.com pre-raid) ou `wowgg` (wow.gg); `rank` = `bis` (escolha principal) ou `alt` (alternativa). URL: `index.bisPages["{guide}:{class}:{spec}"]` |
| `gqClasses` | ClassId[]? | classes em que o GearQuest Forever lista o item (sinal de relevância, não regra) |
| `foreverNew` | true? | id > 200000 (item criado no Forever) |
| `wowheadSummary` | string? | resumo da busca Wowhead ("It is a quest reward."), usado para validar a fonte |
| `confidence` | `high`/`medium`/`low` | a melhor confiança entre as fontes |
| `notes` | string[]? | avisos para mostrar (nível estimado, facção estimada, raid indisponível...) |
| `wowhead` | string | URL do item no Wowhead Forever |

Campos herdados do `items.ts` antigo e mantidos com o mesmo significado: `id, name, quality, icon,
ilvl, reqLevel, subclass, armor, stats, dmgMin, dmgMax, speed, dps, effects, setBonuses, droppedBy,
dropChance, bind, unique, sources, guides, wowheadSummary, confidence, notes, wowhead`. O `slot`
**mudou de domínio** (agora tem `two-hand`, `shield`, `held`, `wand`, `thrown`, `relic`, e `ranged`
ficou só para bow/gun/crossbow).

### Slot (normalizado)

| slot | o que é | equipSlots |
|---|---|---|
| `head` `neck` `shoulder` `back` `chest` `wrist` `hands` `waist` `legs` `feet` | | o próprio |
| `finger` | anel | `finger1`, `finger2` |
| `trinket` | | `trinket1`, `trinket2` |
| `one-hand` | arma 1H (MH ou OH) | `mainHand`, `offHand` |
| `main-hand` | só MH | `mainHand` |
| `off-hand` | arma só OH | `offHand` |
| `two-hand` | arma 2H (staff, polearm, 2H sword/axe/mace) | `mainHand` (+ bloqueia OH) |
| `shield` | escudo | `offHand` |
| `held` | "Held In Off-hand" (orbe, tomo de caster) | `offHand` |
| `ranged` | bow / gun / crossbow | `ranged` |
| `wand` | varinha | `ranged` |
| `thrown` | arma de arremesso | `ranged` |
| `relic` | libram / idol / totem (`relicType`) | `ranged` |

Regra de quem usa o slot ranged: Warrior/Hunter/Rogue usam `ranged`+`thrown`, Priest/Mage/Warlock
usam `wand`, Paladin/Druid/Shaman usam `relic` do tipo deles (já embutido em `usableBy`).

### WeaponType

`dagger, fist, axe1h, axe2h, mace1h, mace2h, sword1h, sword2h, polearm, staff, spear, bow, gun,
crossbow, thrown, wand, shield, misc` (misc = ferramentas/sem subtipo; qualquer classe usa).
Varas de pesca, modelos "Monster - …" e itens de teste ficam fora do catálogo.
Para casar com `class-specs.json` (`weapons`), use `1h-axe`=`axe1h`, `2h-mace`=`mace2h`,
`1h-sword`=`sword1h` etc. (`build_multiclass.WEAPON_KEY`).

### StatKey

As chaves seguem `class-specs.json → statKeys`, com os mesmos nomes dos pesos.

| chave | unidade | origem no tooltip |
|---|---|---|
| `agi` `str` `sta` `int` `spi` | pontos | +N Agility... (pode ser negativo) |
| `armor` | pontos | armadura base + armadura bônus ("+50 Armor") |
| `hit` | % | "chance to hit by N%". **Unificado** no Forever: hit de magia ("with spells") vira `hit`. Se o item tem os dois, vale o maior, nunca a soma |
| `crit` | % | idem, unificado |
| `haste` | % | velocidade de ataque/haste |
| `exppct` | % | "Reduces chance to be Dodged or Parried by N%" / expertise % |
| `expertise` | pontos | só se algum item trouxer expertise em pontos (raro) |
| `ap` | pontos | "+N Attack Power" (inclui "doubled against X": conta o base) |
| `rap` | pontos | "+N ranged Attack Power" |
| `feralAp` | pontos | "+N Attack Power in Cat, Bear... forms only" |
| `arpen` | pontos | "Your attacks ignore N of your opponent's armor" |
| `weaponDamage` | pontos | "+N Weapon Damage" |
| `spellPower` | pontos | bônus de **dano** de magia (todas as escolas). "damage and healing done by magical spells by up to N" vira `spellPower N` + `healing N`. "healing by up to N and damage by up to M" vira `healing N` + `spellPower M` |
| `healing` | pontos | bônus **total** de cura. Healers pesam `healing` e casters pesam `spellPower`. Nenhuma spec pesa os dois, então não há dupla contagem |
| `spFire` `spFrost` `spShadow` `spArcane` `spNature` `spHoly` | pontos | dano só de uma escola (soma com `spellPower` para aquela escola) |
| `mp5` / `hp5` | por 5s | mana / vida por 5s |
| `spellPen` | pontos | "Your spells pierce N" / "Decreases the magical resistances..." |
| `defense` | pontos | "Increased Defense +N" |
| `dodge` `parry` `block` | % | |
| `blockValue` | pontos | "+N Block Value", valor de bloqueio do escudo |
| `resFire` `resFrost` `resShadow` `resArcane` `resNature` | pontos | resistências (não há peso nas specs) |
| `stealth` | níveis | furtividade efetiva (Rogue) |
| `skill_dagger` `skill_sword` `skill_sword2h` `skill_mace` `skill_mace2h` `skill_axe` `skill_axe2h` `skill_fist` `skill_polearm` `skill_staff` `skill_ranged` `skill_feral` | pontos | "Increased Daggers +N". `class-specs` tem um peso genérico `skill`: aplicar quando o skill do item é o da arma usada |

O DPS da arma não está em `stats`. Use `dps` com os pesos `mhDps`, `ohDps` e `rangedDps` de acordo
com o slot em que a arma vai. Bônus condicionais (contra raça, só numa zona) e procs ficam em
`effects`, sem valor.

### levelInfo

`reqLevel = max(equip, obtain)`.

| campo | descrição |
|---|---|
| `equip` | nível para equipar |
| `equipVia` | `a` = "Requires Level" oficial do tooltip Forever. `a2` = oficial de outra peça do mesmo set. `a3` = RequiredLevel do GearQuest (DB do jogo; bateu com o oficial em 96.5% dos itens que têm os dois). `d` = estimativa clamp(ilvl−5, 1, 60) |
| `official` | o "Requires Level" do tooltip, quando existe |
| `obtain` | nível para conseguir o item (opcional) |
| `obtainVia` | `b:<quest ...>` = nível da quest (busca Wowhead `Level: N`) − 5, porque a quest pode ser feita uns 5 níveis abaixo. `c:<zona>` = nível mínimo da dungeon/BG/raid |
| `obtainRef` | fonte do número de `obtain` |

Quando `equipVia ≠ a`, ou quando `obtain > equip`, o item também traz uma nota explicando a conta.

### Source

| campo | tipo | descrição |
|---|---|---|
| `type` | `quest`, `dungeon`, `drop`, `world-drop`, `vendor`, `craft`, `reputation`, `pvp`, `raid`, `unknown` | `drop` = mob/rare no mundo. `dungeon` e `raid` = boss/trash de instância. `world-drop` = drop aleatório de faixa de nível. **`world-drop` é tipo novo** |
| `detail` | string? | quest, boss/NPC, vendedor ou profissão |
| `zone` | string? | zona ou instância |
| `faction` | `Alliance`/`Horde`? | ausente = as duas facções ou desconhecida |
| `ref` | string | de onde veio: `gearquest`, `wfbis`, `tooltip`, `search`, `discover` ou os guias rogue antigos (`timesaver`, `wowgg`, `mythicsim`, `wowtbc`) |
| `refUrl` | string? | só quando difere de `index.refs[ref]`. Em `wfbis` é a página da spec |
| `confidence` | `high`/`medium`/`low` | `high` quando 2+ refs concordam ou quando o Wowhead confirma (boss em `droppedBy` ou tipo no resumo da busca). `medium` = uma ref. `low` = sem confirmação |
| `alsoRefs` | string[]? | outras refs que trouxeram a mesma fonte |
| `howTo` | string? | instrução em texto do GearQuest ("Reward from the quest 'X'. Starts with Y in Z. Objective: ...") |
| `questLevel` | number? | nível da quest (busca Wowhead) |
| `repReq` | string? | reputação exigida para comprar (GearQuest) |

A facção é resolvida por fonte, e a primeira estratégia que acerta vale (`out/faction_report_multiclass.json`):
1. Facção do guia ou do catálogo rogue antigo.
2. `gq`: recompensa exclusiva de quest no GearQuest (`Data.QuestFaction`).
3. `a`: `side` da quest na busca Wowhead (1 = A, 2 = H, 3 = as duas).
4. `c`: zona exclusiva de uma facção. Nesse caso o item ganha uma nota.
5. `d`: override manual em `overrides.py`.

Uma fonte com quests dos dois lados vira uma fonte por facção.

## Exemplo

```json
{"id":11193,"name":"Blazewind Breastplate","quality":2,"icon":"inv_chest_leather_02","ilvl":57,
 "reqLevel":40,"levelInfo":{"equip":40,"equipVia":"a3"},"slot":"chest","subclass":"Leather",
 "armorType":"leather","usableBy":["warrior","paladin","hunter","rogue","shaman","druid"],
 "armor":148,"stats":{"agi":23,"armor":148,"sta":5,"str":3},"bind":"BoP","unique":false,
 "sources":[{"type":"quest","detail":"Tremors of the Earth","zone":"Badlands","faction":"Alliance",
   "ref":"timesaver","confidence":"high","alsoRefs":["gearquest"],"howTo":"Reward from the quest ..."},
  {"type":"quest","detail":"Broken Alliances","zone":"Badlands","faction":"Horde","ref":"timesaver","confidence":"high"}],
 "guides":["gearquest","timesaver"],"gqClasses":["druid","hunter","rogue","shaman"],"confidence":"high",
 "notes":["Nível mínimo 40 = equipar: 40 via GearQuest (DB do jogo) ..."],
 "wowhead":"https://www.wowhead.com/forever/item=11193"}
```

## Regenerar

```bash
cd scripts/collector
# 1x por versão do addon / dos guias (entrada: addon descompactado)
python3 gq_extract.py <pasta com GearQuestForever*/>
python3 guides_extract.py                 # data/wfbis_html/*.html -> data/guides_wfbis.json
                                          # data/wowgg_html/*.html -> data/guides_wowgg.json
# coleta (rede, retomável, ~1.5 s/req por host; horas na primeira vez, minutos depois)
python3 fetch_all.py                      # progresso em out/fetch_progress.json
# opcional: build gera out/unsourced_names.json; rodar fetch_all.py de novo busca esses nomes
# (descobre quest/NPC/vendor) e o próximo build aproveita
# build + validação (offline, segundos)
python3 build_multiclass.py               # -> src/data/items/*.json
python3 validate.py                       # relatório + checagem de coerência (exit 1 se erro)
```

`build_multiclass.py` funciona com o cache parcial: os itens sem tooltip no cache ficam de fora.

## Itens Unconfirmed (Wowhead Forever)

`src/components/wow-rogue-bis/data/unconfirmed.json` — ids do catálogo que o Wowhead Forever marca como
*Unconfirmed in Forever* (`envChange.status == "unconfirmed"`): existem nos dados, mas não foram confirmados no
jogo (podem não estar disponíveis ou ter atributos diferentes). Fora da lista = confirmado ou não coberto.

```json
{ "source": "...", "collectedAt": "2026-12-01", "note": "...", "ids": [202256, 205218, ...] }
```

- Entrada: `data/wowhead_unconfirmed.json` (crawl via navegador das listviews `/forever/items/armor|weapons/*`).
- `python3 build_unconfirmed.py` — offline e determinístico: interseção com `data/items/*.json`, ids ordenados.
  Rodar de novo após `build_multiclass.py` ou um novo crawl. Não altera `data/items/*.json`.
- Front: `isUnconfirmed(id)` em `data/catalog.ts` (selo "Não confirmado" + filtro `hideUnconfirmed`).

## Onde pegar detalhado (`data/where/`, schema v1)

Gerado por `build_where.py` a partir do **QuestieDB, flavor Forever** (github.com/Questie/QuestieDB,
GPL-3.0) + nomes de zona do **Questie** (github.com/Questie/Questie, `Localization/lookups/lookupZones.lua`,
GPL-3.0). Só **fatos** são extraídos (ids, nomes, níveis, coordenadas, relações); nenhum código Lua é copiado
nem executado (`questie_lua.py` lê o subconjunto de tabelas/constantes). Commit e data das duas fontes ficam em
`where/index.json → source`. Tabela curada de instâncias: `data/instances.json` (alas + ordem dos bosses).
O catálogo `data/items/*.json` é só lido. Nenhum request ao Wowhead.

Camadas do QuestieDB aplicadas (ordem Static documentada em `docs/forever.md` do QuestieDB):
raw `data/Forever/*DB.lua` → `corrections/Forever/legacy/classic*Fixes.lua` → `generated/foreverBase*.lua`
(delta-base: entidades novas do Forever, inclusive itens id > 200000) → `traces/forever*Traces.lua` (+
`foreverQuestRelationTraces.lua`) → `forever*Fixes.lua`. Correções Dynamic/de facção (`LoadDynamic`,
`LoadFactionFixes`) dependem do personagem e **não** são aplicadas.

### Arquivos

```
where/index.json      versões das fontes, templates de URL, files/counts por slot, totals, zones (AreaID -> nome)
where/<slot>.json     { "<itemId>": Where }  mesmo nome do items/<slot>.json (carregar lazy junto)
where/quests.json     { "<questId>": Quest }       ~0.8 MB (~155 KB gzip)
where/npcs.json       { npcs: {id: Npc}, objects: {id: Obj}, items: {id: {name}} }  ~0.43 MB (~100 KB gzip)
where/instances.json  { "<key>": Instance }         ~13 KB
```

Total ~1.8 MB (~360 KB gzip). Slot files 0.5–54 KB. `quests.json`/`npcs.json` são compartilhados: carregar
sob demanda quando o painel "Onde pegar" abrir (`import.meta.glob`, como em `items/`). Cadeias guardam só ids.
Mesma convenção de campo ausente: ausente = null / lista vazia / false. Item sem entrada no `<slot>.json` =
o Questie não tem relação para ele (usar só `item.sources` do catálogo).

### Where (por item)

| campo | tipo | descrição |
|---|---|---|
| `quests` | number[] | quests que dão o item (ids em quests.json). Pode trazer as versões Alliance e Horde |
| `questsVia` | `"name"`? | o Questie não liga item→quest; ligado pelo **nome** da quest do catálogo (`source.detail`) |
| `drops` | `{npc, chance?, chanceSource?}[]` | NPCs que dropam (até 8, prioridade: `droppedBy` do catálogo, bosses curados, rank, chance). `chanceSource` = `wowhead` (dropChance do tooltip, só p/ o `droppedBy`) ou `questie` (tabela de drop do QuestieDB) |
| `dropsVia` | `"name"`? | ligado pelo nome do boss/NPC do catálogo (`source.detail`) |
| `dropCount`, `dropZones` | number?, `{zone, npcs}[]`? | drop largo (> 8 NPCs): total e até 6 zonas com mais NPCs |
| `objects`, `objectCount` | number[]?, number? | objetos/baús que contêm o item (ids em npcs.json → objects) |
| `vendors`, `vendorCount` | number[]?, number? | vendedores (até 8, com coordenada primeiro). `vendorsVia: "name"` quando ligado pelo nome |
| `containers` | number[]? | itens que contêm este (bolsas/caixas; nome em npcs.json → items) |
| `recipe` | `{item, quests?, drops?, vendors?, objects?, ...}`? | só p/ fonte `craft`: o item de receita ("Pattern: X", "Plans: X"...) e de onde ele vem (mesmos campos de Where) |
| `usedIn` | number[]? | quests cujo objetivo de item pede **este** item (`questKeys.objectives`, grupo de itens, com as correções Forever). Ex.: Shadowcraft Cap → "Saving the Best for Last" (upgrade Set 1 → Set 2). Ids em quests.json (quest completa, com `chain`). Item sem outra relação no Questie pode ter entrada só com `usedIn`. Não aparece dentro de `recipe` |

Sem preço de vendedor: o QuestieDB não tem preço (custo em reputação continua em `source.repReq` do catálogo).

### Quest

| campo | tipo | descrição |
|---|---|---|
| `name` | string | |
| `level`, `minLevel`, `maxLevel` | number? | nível da quest, nível mínimo para pegar, máximo (raro) |
| `faction` | `Alliance`/`Horde`? | de `requiredRaces`; ausente = as duas |
| `races`, `classes` | string[]? | restrição de raça (quando não é a facção inteira) / classe (`warrior`...`druid`, ids do catálogo) |
| `zone` / `category` | number? / string? | AreaID da quest (nome em index.zones) ou categoria (`Warrior`, `Epic`, `Leatherworking`...) |
| `start` | `{npcs?, objects?, items?}` | quem dá a quest (NPC, objeto ou item que inicia) |
| `end` | `{npcs?, objects?}` | onde entrega |
| `objectives` | string? | texto do objetivo (inglês) |
| `pre` | number[]? | pré-requisito: **qualquer um** destes concluído (`preQuestSingle`) |
| `preAll` | number[]? | pré-requisito: **todos** concluídos (`preQuestGroup`). Um prereq de `preAll` também é satisfeito por uma quest do `exclusive` dele, exceto os ids em `preAllStrict` |
| `exclusive` | number[]? | quests mutuamente exclusivas (fazer uma bloqueia a outra) |
| `next`, `breadcrumbFor` | number? | próxima da cadeia / quest para a qual esta é só "breadcrumb" (opcional) |
| `chain` | number[]? | **passo a passo**: todas as quests a fazer antes, em ordem válida (pós-ordem topológica de `pre`+`preAll`; em `pre` escolhe a alternativa da facção da quest, ou Alliance se neutra). Só nas quests ligadas a itens |
| `chainHorde` | number[]? | só quando a quest é neutra e o caminho Horde difere de `chain` |
| `repeatable`, `skill`, `rep`, `sourceItem` | | repetível; `{id, value}` profissão; `{factionId, value}` reputação mínima; item entregue ao aceitar |
| `foreverNew` | true? | quest que não existe no DB Era (veio do delta-base/traces do Forever) |
| `rewardItems` | number[]? | só nas quests de algum `usedIn`: itens que a quest dá. 1) `itemKeys.questRewards` do QuestieDB (relação item→quest, direta); 2) se vazio, recompensa direta de uma quest **irmã** (mesmo nome e mesmos itens de objetivo; as cópias Forever 84xxx/97xxx das quests Classic); 3) se vazio, itens do catálogo com fonte `quest` cujo `detail` = nome da quest, facção compatível e classe compatível (classes da quest ou, se ausentes, `classes`/`gqClasses` dos itens do objetivo). Ids no catálogo ou em npcs.json → items |
| `rewardVia` | `"sibling"`/`"name"`? | ausente = direto do QuestieDB; `sibling` = passo 2; `name` = passo 3 (pelo nome, confiança menor) |
| `stub` | true? | quest só referenciada (alternativa/exclusiva/next): tem só nome, nível, facção, zona |

Link: `index.urls.quest` = `https://www.wowhead.com/forever/quest={id}` (idem npc/object/item).

### Npc / Object

`{name, sub?, lvl?: number | [min,max], rank?: elite|rareelite|boss|rare, react?: "A"|"H"|"AH", zone?, pts?: [x,y][], inst?, wing?, order?, bossRole?: rare|summon, vendor?}`.
`react` = amigável para a facção (ausente = hostil). `pts` = até 3 coordenadas representativas (0–100, mapa
da `zone`; amostra espalhada dos spawns). NPC dentro de instância não tem `pts` (o Questie guarda -1,-1): use
`inst` → `instances[inst].entrances`. `wing` = índice em `instances[inst].wings`, `order` = posição na ordem
de kill da ala (1-based). Objects: `{name, zone?, pts?, inst?}`.

### Instance

`{name, type: dungeon|raid, size?, areaId, zone (zona da entrada), entrances: {zone,x,y}[], minLevel?,
minLevelSource?, mobLevels?: [min,max], wings?: Wing[], rare?: number[], ordered?, dropNpcs?, foreverNew?}`

- `entrances` vêm do `support/Forever/Zones/dungeons.lua` do QuestieDB (Stratholme: [portão principal, entrada de
  serviço]; Blackrock: [Searing Gorge, Burning Steppes]). `minLevel` = `levels.INSTANCE_MIN_LEVEL` (fontes Forever).
  `mobLevels` = níveis dos NPCs hostis lá dentro (QuestieDB; percentil 5%..máx).
- `Wing = {name|null, entrances?, orderNote?, bosses: (npcId | {npc:null,name})[], rare?, summon?}`. `bosses`
  em ordem de kill (curadoria `data/instances.json`). Alas: Scarlet Monastery, Maraudon, Blackrock Spire
  (LBRS/UBRS), Dire Maul (East/West/North, com entrada por ala), Stratholme (Live/Undead), Naxxramas.
- Instâncias novas do Forever (`foreverNew`): sem ordem conhecida (`ordered: false`); `dropNpcs` = NPCs (boss
  ou trash) que dropam itens do catálogo lá dentro.

### Regenerar / validar

```bash
cd tools/wow-collector
python3 build_where.py --fetch       # 1x (rede): clone raso + sparse de QuestieDB e Questie em out/cache
python3 -I build_where.py            # offline, determinístico (~15 s) -> data/where/*.json + out/where_report.json
python3 -I validate_where.py         # ids resolvidos, cadeias sem ciclo/ordem válida, coords, cobertura (exit 1 se erro)
```

`out/where_report.json` traz divergências catálogo × Questie (nome de quest/boss), bosses curados não achados
e estatísticas das camadas. Ao atualizar o QuestieDB (`rm -rf out/cache/questiedb` + `--fetch`), rodar build e validação.

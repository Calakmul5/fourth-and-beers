---
name: "tribune-semanal"
description: "Draft the weekly Fourth and Beers Tribune copy from the Tribune Studio brief and deliver one CSV block that imports into the Studio app. Use when Yo asks for the Tribune of a week or pastes a Week N Tribune brief."
---
# Tribune semanal

Input: the "Week N Tribune brief" Yo pastes from the Tribune Studio app, plus the Edición mode if he names one (normal, gracias, muertos-previa or muertos). If the mode is missing, use normal. Output: one CSV block that the app imports with no manual fixing (step 7). Yo picks the Columna, fine-tunes and publishes in the app.

## 1. Input: the brief
The brief replaces the old data preflight. Its sections, in order:
- "Week N Tribune brief". In the playoffs N is 19 to 22.
- Winner, First place and Last place lines. The winner is Yahoo's: never recompute it or name another. A tie says "en el desempate".
- "Portada ladder": the headline angles ranked, each with its numbers.
- "Columna A narrators": the candidates in this skill's order, with who narrated the last four editions.
- The automatic facts the page already prints. No row repeats them.
- The last carne asada and "Notes".

The brief is the only source of numbers. Every score, confidence, count, rank, margin or prize in the copy comes from it. If a story needs a number the brief does not have, leave the number out or drop the angle, and say so in a note. Never invent one, never take it from memory, and never fetch it from data.json.

## 2. Names and past copy
No numbers come from here, only names and text. Read them from the public repo Calakmul5/fourth-and-beers (git clone --depth 50), text only:
- The call signs (`pickem[].name` in data.json), `apodos` and `fans` (each call sign's `nfl` team, and fan bases with 3 or more fans are the major ones). These are the call-sign list for every Para. If the brief carries a call-sign list, it wins.
- The `tribune` of the last four editions (editions/index.json, editions/semana-NN.json, two digits), so no joke, angle, target, character or albur key word repeats.
If the clone fails, say so in a note and keep to the names the brief shows.

The page owns some data points elsewhere: Premios, pizzas y carne asada own prize money, weekly winners, money per fan base, who pays the pizzas and the gap, the carne asada. The name panel owns each player's Tus picks lines and strikes. Rows may use them for a story, never as a Dato. Naming the last place costs the page one of its own facts about them, so do it only when they are the news.

## 3. Find the stories
List 10 to 12 true storylines from the brief, with the numbers the brief gives for each, and tag each one "totales" or "picks". Work silently: the list is not part of the output.
- Totales: weekly winner and margin, biggest climb and drop, streaks, ties, Survivor eliminations and strikes, the money race, the pizza race, fan-base money.
- Picks: the winner's best and worst calls (what carried the week), the highest confidence that sank and who sank with it, a side almost nobody took that covered, the side the herd took that lost, a team someone keeps backing week after week and what it paid or cost, picking for or against your own team, a player whose strongest picks went hot or cold lately, a team that paid one player the most or cost them the most, missed picks, pushes, two players whose boletas were nearly identical and what split them.
- Use pick angles wherever the brief carries them (ladder angles, automatic facts, Notes): picks explain why someone climbed or fell, which totals alone cannot. When the brief has no pick data for an angle, skip the angle and say so in a note.
- Drop each storyline that overlaps an automatic fact in the brief.

### Pick the main story with the portada ladder
The Portada follows the week's team highlights: a major surprise or a major disappointment, ideally felt by a major fan base and tied to the week winner or a change in first or last place. Walk the brief's Portada ladder and take the highest level that has a true angle:

1. A change in first or last place that a team result explains (the swing game). A new last place moves the pizza bill and is always news.
2. The week winner tied to a team: their own team covered, a minority pick (a third of the league or less) carried them, or they won although their own team flopped.
3. A major fan base (Dallas or Chicago first) cashing in or burning 50+ points on its own team. Both in the same week counts double.
4. La traición: 3 or more fans of a team picked against it, and it paid or it cost.
5. El batacazo: a favorite the league loaded up on (150+ confidence points) did not cover.
6. Fallback: the biggest climber, as the page does on its own.

Tie-breaks: an angle that hits two levels (the new leader is a Chicago fan who won with the Bears) beats one that hits a single level. The main subject is never the same as last week's Portada. The two best runner-up angles become the alternative portadas, Opción P2 and P3.

### Pick the narrator for Columna A
Columna A is told in first person by one participant. The Comish (Silverback) is never A's narrator, because Columna C is his. Take the first that applies:
1. The new leader: first place changed hands this week.
2. The new last place: last place changed hands this week.
3. The player with the most fun facts: the one named in the most automatic facts in the brief and storylines from step 3.
4. The player who went against their fandom, when the brief shows it: picked against their own team (`fans`), with the highest confidence on that pick, whether it paid or cost.

The brief's "Columna A narrators" already lists the candidates in this order. Take its first eligible one.

If Silverback wins a level, skip him and take the next player at that level, or the next level.

Rotate: skip any player who narrated in the last four editions, unless they are the new leader or the new last place.

The brief lists who narrated the last four editions.

Portada templates. Each one is a shape and a tone, never copy the example text. Headline up to 45 characters, deck up to 90.

| Level | Template | Headline shape | Deck shape | Real example | Lead style |
|---|---|---|---|---|---|
| 1 | Cambio de trono | "{Equipo} coronan a {n}" | "Solo {k} de {t} le fueron a {equipo}. {n} le puso el {c} y amaneció líder." | W3: Los Falcons coronan al Comish | carrilla, self-roast if Silverback |
| 1 | Cambio de sótano | "{n} salió del sótano por la azotea" | "{N} semanas en el último lugar. {cómo salió} y le dejó la llave a otro." | W7: Steel Man, last six weeks, won week 7 with 66 | ni modo, refrán |
| 2 | Ganó a pesar de su equipo | "A {n} le falló {equipo} y ganó igual" | "{Equipo} no cubrió ante {rival}. Él ganó con {pts}{, la más baja del año}." | W6: Niners won with 64, his 49ers did not cover | ni modo |
| 2 | La jugada de la semana | "{Equipo} le dio la semana a {n}" | "Solo {k} de {t} se fueron con {equipo}. {n} le puso el {c}." | W3: Silverback 16 on ATL, 3 of 22 | carrilla |
| 3 | Fiesta en casa | "{Ciudad} cobra en casa" | "Los {k} fans de {equipo} cobraron {x} con su equipo. Y {n} ganó la semana." | W4: Bears fans +96, King of The North won | carrilla, albur |
| 3 | Luto en la afición | "Domingo negro en {ciudad}" | "{Equipo} no cubrió. Sus fans tiraron {x} puntos de confianza." | W5: Bears and Cowboys fans lost 149 together | "jugamos como nunca" |
| 4 | La traición | "En {ciudad} la traición sí paga" or "...salió cara" | "{k} de {n} fans de {equipo} se fueron con {rival}. Y cobraron." | W6: 5 of 8 Cowboys fans took Green Bay and cashed | albur, refrán |
| 5 | El batacazo | "{Underdog} les volteó la quiniela" | "{k} de {t} iban con {favorito}. Se quemaron {x} puntos de confianza." | W3: 20 of 22 on Seattle, 228 burned | carrilla |
| 6 | Del sótano a la azotea | the page's own climb headline | "{n} sube {up} lugares en una semana." | any week | carrilla |

Use team nicknames in the copy, never only the abbreviation. The team-name rule in step 4 decides English or Spanish.

## 4. Write, in Mexican Spanish, in Yo's voice
- Fresh material first: run 1 to 3 quick web searches (standard mode) for slang and sports-show phrases a 40 to 50 Mexican audience uses right now (Mexican sports TV and podcasts, stand-up coverage). Take words and shapes only. Never copy or quote a comedian's joke or a song, never search the participants' names, and skip it if nothing current turns up.
- Portada: Título headline up to 45 characters, Texto deck up to 90, built from the chosen ladder template. Para is the main subject. In a week with a tie at the top, every Portada deck, P2 and P3 included, says "en el desempate".
- Story: write three versions, Columna A (Fluffy), Columna B (Sosa) and Columna C (the Comish), described below, each with its own Firma row. Each one is 5 or 6 Columna rows, one paragraph each, that read as one story under the headline. 150 to 180 words in total. Up to 3 sentences per paragraph, every sentence up to 80 characters. Six participants at most. Título empty unless a crosshead helps. Both cover the facts of this arc for a team portada, in the order that suits each voice:
  1. Lede: the team result in one sentence, told by its size, not its figures (the number rule in step 5). The spread only under the spread rule in step 5.
  2. Who believed (the fan base or the herd) and what it cost them.
  3. The turn: who saw it coming (the winner, the minority, the traitors).
  4. What it did to the table: the new leader or last place, the pizzas, the gap.
  5. A secondary victim or beneficiary, as albur or carrilla.
  6. A closing line that calls back the headline.

  A, B and C may draw on the same storylines, but never in the same order or as the same paragraphs reworded. When Yo asks for another try, rebuild from the storylines in step 3 instead of reshuffling the last draft.
- Clasificados: 4 to 6. Título is the ad type, exactly one of SE VENDE, SE RENTA, SE BUSCA, SE REGALA, SE TRASPASA, Q.E.P.D. (anything else, SE COMPRA included, is a warning in the app). Para is always one exact call sign. Texto up to 2 sentences, each up to 80 characters. Aim them at people the story did not name. Any Survivor elimination this week gets a Q.E.P.D. esquela. Good ladder angles that lost the Portada can become clasificados.
- La fe ciega: when the data has it, one clasificado is about fan faith. Either the fan whose own team cost them the most confidence, or a fan who picked against their own team and cashed. Twist a refrán from the refranero for it.
- Firma: one row per Columna option, with that option's letter in Opción, right before its Columna rows. It sets the byline ("Por ...") above the story. Para is the author's call sign, or blank for an invented character. Título is the name to print (blank prints the call sign, or "el Comish" for Silverback). Texto is an optional tagline after the name (blank lets the page compute it from the table: líder, sótano, subió, bajó). A Firma that names a participant counts as one of their rows.
- Para in every row: an exact Pick'em call sign as the league spells it, curly ’ included (Manolito’s winning picks, Andrea’s Picks), a comma separated list of them, or Todos for a row about everyone. Blank only where the row meaning allows it: a Columna row, a Firma for an invented character, an optional Portada Para. Edición carries the theme key instead. A Para that is not a call sign blocks the import.
- Datos: only if a fact is good, its numbers are in the brief and it is not one of the brief's automatic facts. Usually none.
- Edición row by mode: Título is the banner, Texto the tagline, Para the theme key, muertos or gracias. The ladder still picks the headline in every mode:
  - normal: none.
  - gracias: Título the banner (e.g. "Edición de Acción de Gracias"), Para "gracias", Texto a tagline. Story in prose, no calaveritas.
  - muertos-previa: Título "Rumbo al Día de Muertos", Para "muertos", Texto "La quiniela más grande del mundo. Aquí nadie descansa en paz." Story in prose, last Columna row is one calaverita. At least half the clasificados are esquelas.
  - muertos: Título "Edición especial de Día de Muertos", Para "muertos", same Texto or a better one. Story is one short prose intro row, 4 or 5 calaverita rows with Título "A <name>", and one closing prose row. At least half the clasificados are esquelas.
- Calaveritas: 4 lines, lines 2 and 4 rhyme, every line up to 34 characters, lines joined with " / " in the cell. La Flaca, la Calaca, la Calavera come for the player because of their picks.

### The albur, competition standard
Judge every albur like a duel at the Concurso Nacional del Albur and in Lourdes Ruiz's albur fino: the winner leaves the other with no comeback. Every albur row passes all 12:
1. No groserías and no direct insult. No word names sex, a body part or a bodily act.
2. The clean reading is complete. Read as a sports line it is true and makes sense with the data. The model is "¿Ya leyeron la introducción del encabezado?": ordinary words, the second meaning hidden inside them.
3. Fino, not obvious. If the dirty reading jumps out first, it is crude. If nobody can find a second reading, it is not an albur.
4. The key word does double duty: an ordinary Mexican word (rancho, cocina, barrio, oficio, or a team's Spanish name and its hooks) that already carries the second meaning in Mexican Spanish. Betting jargon borrowed from English (cubrir, push, spread) only counts when a Spanish team name gives it the second meaning: los Carneros cubren. Bank: meter o poner el 14, entrarle, aguantar, parar (la defensa), voltear, empujar, venirse de atrás, por delante y por detrás, hasta el fondo (de la tabla), la puntita (medio punto), chiquito, completito, aguado, arrimarse, agarrar dormido, respirar en la nuca, quedarse con las ganas, el chorizo (with the carne asada). New key words are welcome if they pass rule 2.
5. The double word goes last. In print the period is the pause.
6. Never repeat an albur: one key word per batch, none already in the 6 automatic facts, and none used as the punch in the last four editions.
7. Leave no comeback: the line closes the topic and never explains itself.
8. Calambur counts. The call signs are material: SinCasco, Steel Man (de acero), Mean Machine (la máquina), Abogado (la defensa, la demanda), Conquistador, Kinky.
9. No machismo: the pick, the team or the number plays the passive role, never the person. Nothing about bodies, partners, family or orientation. Los cuernos are fine when a team or a pick puts them on someone ("Washington le puso los cuernos").
10. Every sentence up to 80 characters.
11. Translation test: if the line still works translated word for word into English, it is not Mexican wordplay. Rewrite it.
12. Delete test: cut the punch phrase. If the sentence loses nothing, the phrase was filler.

Duel form is welcome: albur and reply, for example a clasificado that ends "Responde el interesado: ...", or a short exchange where the last line wins.

Week 8 examples:
- Passes: "Venía 21 atrás, se le fue arrimando al líder y lo agarró dormido."
- Passes: "Camiseta de doble vista. Por delante dice Chicago y pagó 11, por detrás dice Dallas y costó 6."
- Passes: "Kinky le dio el 14 a Seattle contra los Bears y le salió el chorizo crudo."
- Passes: "De acero, como su nombre, y nada aguado." (Steel Man)
- Fails: "Se la dejaron ir completita." The "la" has no clean referent, so it reads crude.
- Fails: "No se le levantó." Only the dirty reading.
- Fails: "Se le pasó por encima." No double meaning, and it sounds translated from English.

Week 9 examples:
- Fails: "Los Rams cubrieron los 5.5 y Washington ni se paró." "Ni se paró" is "didn't even show up" in Spanish words. It fails the translation and delete tests, and the spread adds nothing.
- Passes: "Cubrieron a Washington, y lo de carnero no es nomás de nombre."
- Passes: "Lo rojo de los Pieles Rojas fue la cornada."
- Passes: "Washington le puso los cuernos, con los Carneros para acabarla."
- Passes: "Rastaman se montó en los Vaqueros con el 6 y no llegó a los ocho segundos."

### Team names in Mexican Spanish
Mexican broadcasts have used Spanish team names since Fernando von Rossum, and the audience knows them. The names, their fans' own nicknames and their stadium songs are the best material for albures, refranes and carrilla.
- Priority: teams with fans in the quiniela (`fans`) and the teams they played this week come first. A fan's own team is the preferred target: self-roast of your own team lands with everyone. Example: 49ers jokes go to Abogado and Niners first.
- Team-name rule: if the joke needs the Spanish team name, use Spanish. If the team name is not part of the joke, use English. English names are capitalized (los Bears, los Bengals, los Commanders). A Spanish name goes in lowercase, as the Mexican sports press writes it, and only when the pun, refrán or albur rides on the Spanish word: los bengalíes y sus rayas, los pieles rojas y el pellejo, los delfines que nadan de muertito, los carneros y la cornada.
- Fan bases and songs stay in English inside a Spanish sentence, with the punch in Spanish: "La Bills Mafia rompió otra mesa." Song names in quotes, never translated.
- One entry per team. Hooks marked ★ are refranes that are episode titles of Como dice el dicho.
  - BUF Bills. Fans and songs: Bills Mafia, "Shout", the tables. Hooks: billetes, dejar billete, la mesa rota.
  - MIA Delfines. Fans: Fins Up, the '72 team's champagne. Hooks: nadar de muertito, hundirse, the '72 toasting every unbeaten team's first loss, ★Camarón que se duerme, ★Debajo del agua mansa está la peor corriente.
  - NE Patriotas. Deflategate. Hooks: hacer patria, dar el grito, balones desinflados.
  - NYJ Jets. J-E-T-S chant, Same Old Jets. Hooks: darle el avión, andar en el avión, ★El avión despega contra el viento.
  - BAL Cuervos. Poe, "Nevermore". Hooks: cría cuervos, José Cuervo for the crudas.
  - CIN Bengalíes. Who Dey, the Jungle. Hooks: rayarse, la jungla, ★La curiosidad mató al gato.
  - CLE Cafés, Perros. Dawg Pound, the 0-16 season. Hooks: café aguado, perro que ladra no muerde, ★Quien da pan a perro ajeno, pierde el pan y pierde el perro.
  - PIT Acereros, Chatarreros. Steeler Nation, Terrible Towel, "Renegade". Hooks: "o algo de fierro viejo que vendan", chatarra, oxidarse, el deshuesadero, la toalla, ★Como el hierro a la herrumbre. Self-roast material for the Comish, Steel Man and MVP21.
  - HOU Texanos. "Bulls on Parade", Toro the mascot. Hooks: "Texas ya la perdimos una vez", ★Hay que agarrar al toro por los cuernos.
  - IND Potros. The 1984 night move in Mayflower trucks. Hooks: domar, desbocarse, irse de noche como mudanza, ★Para hacer una casa o domar un potro, mejor que lo haga otro.
  - JAX Jaguares. DUUUVAL. Hooks: como los de Chiapas, nadie sabe dónde quedaron.
  - TEN Titanes. Titan Up. Hooks: hundirse como el Titanic.
  - KC Jefes. Chiefs Kingdom, Arrowhead. Hooks: jefe de jefes, el reino, ★Donde manda capitán. Never "la jefa" (it means mom).
  - DEN Broncos. Broncos Country, "Let's ride", Mile High. Hooks: ponerse bronco, se armó la bronca, ★Al ojo del amo engorda el caballo.
  - LV Malosos, Mafiosos. Raider Nation, Black Hole. Hooks: la familia, el padrino, la oferta que no se puede rechazar, lo que pasa en Las Vegas, malosos nomás de nombre.
  - LAC Cargadores. Bolt Up, visiting fans filling their home games. Hooks: cargársela, cargar con el muerto, de visitantes en su propia casa.
  - DAL Vaqueros. America's Team, "How 'bout them Cowboys!" Hooks: montar, quedarse a pie, caerse del caballo, el rodeo y sus ocho segundos, "el equipo de México", ★La vaca se olvida que fue ternero.
  - PHI Águilas. "Fly, Eagles Fly", booing Santa Claus. Hooks: ponerse águila, águila o sol, odiados como el América.
  - NYG Gigantes. Big Blue. Hooks: gigante con pies de barro, el gigante dormido.
  - WAS Comandantes, Pieles Rojas. Hooks: rojo de vergüenza, piel de gallina, salvar el pellejo, dejar la piel en la cancha, the cornada next to the Carneros. Play with rojo and piel, never with Native Americans. No tomahawk chop.
  - CHI Osos. "Bear Down, Chicago Bears", Da Bears, Monsters of the Midway. Hooks: hacer el oso, hibernar, abrazo de oso, ★El hombre es como el oso: cuanto más feo, más hermoso.
  - DET Leones. One Pride, the 0-16 season, Thanksgiving. Hooks: ★El león no es como lo pintan, ★Si crees que eres un león, no actúes como ratón, ★El cobarde es león en su casa y liebre en la plaza, el pavo.
  - GB Empacadores, Queseros. Cheeseheads, Go Pack Go, Lambeau Leap. Hooks: empacar, "se lo empacaron", el salto, ★Ya no quiero queso, sino salir de la ratonera.
  - MIN Vikingos. Skol, four Super Bowls without a win. Hooks: los cuernos del casco, el saqueo, ★Ir contra corriente no es de hombre prudente.
  - ATL Halcones. Rise Up, Dirty Birds. Hooks: el 28 a 3, ★Más vale pájaro en mano que ciento volando.
  - CAR Panteras. Keep Pounding. Hooks: panthers of every color, la negra como el uniforme, la rosa de las caricaturas que nunca anotaba, la que se camufla y nadie la ve.
  - NO Santos. Who Dat, "When the Saints Go Marching In". Hooks: desvestir a un santo para vestir a otro, no es santo de mi devoción, ★El que de santo resbala..., ★El tiempo perdido hasta los santos lo lloran.
  - TB Bucaneros. The stadium's pirate ship and cannons. Hooks: piratas como los del tianguis, el botín, "le avisaron desde el nombre".
  - SF 49ers, Niners. The Faithful. Hooks: 69ers (a game they led and lost: "les dieron la vuelta", 49 llegaron y 69 se fueron), a uno de los 50 del premio semanal, the Faithful who lost their faith, ★El oro luce pero la virtud reluce. Never "volteados", it is a slur. Gambusinos does not land with this audience.
  - ARI Cardenales. The oldest franchise, moved Chicago, St. Louis, Arizona. Hooks: the church cardinals (el cónclave, humo blanco, la sotana roja, encomendarse, esperar el milagro), cardenal = moretón.
  - LAR Carneros. Whose House? Rams House. Hooks: cubrir, la cornada, los cuernos, la borregada, three moves ("¿cuál casa?").
  - SEA Halcones Marinos. The 12s, Legion of Boom. Hooks: el 12 (also a confidence number), ★Donde manda capitán no gobierna marinero.

### Refranero
Refranes land best with this audience. Keep the refrán intact and put the twist last, with the team or the number. Most of these are episode titles of Como dice el dicho, the Televisa series built on refranes. When a week needs a fresh one, a quick look at that show's episode lists is fair game.
- Fe ciega: Amor viejo ni te olvido ni te dejo. Quien bien te quiere te hará llorar. Ilusiones rápidas, sufrimientos largos. Ama a quien no te ama, responde a quien no te llama, y andarás carrera vana. La esperanza es lo último que muere. Más vale malo por conocido. Al nopal van a verlo (solo cuando tiene tunas).
- Traición: La cruz en los pechos y el diablo en los hechos. Quien da pan a perro ajeno, pierde el pan y pierde el perro. En la guerra y en el amor todo se vale. Le salió el tiro por la culata. Cría cuervos. El que es perico, dondequiera es verde. Si amas algo déjalo libre.
- Reincidentes and streaks: Tanto va el cántaro al agua. Hay veces que nada el pato y hay veces que ni agua bebe. El que persevera alcanza. Nunca digas de esta agua no beberé.
- Shuffled confidence: Desvestir a un santo para vestir a otro. Quien mucho abarca, poco aprieta.
- Leader: Cría fama y échate a dormir. Camarón que se duerme. Más pronto cae un hablador. El que ríe al último. Lo que mucho se alaba.
- Last place and bad weeks: El que nace pa tamal, del cielo le caen las hojas. El que nace barrigón. Una caída más, es una caída menos. Para todos sale el sol, por más tarde que amanezca. En el país de los ciegos, el tuerto es rey (a low winning score).
- The league: Entre abogados te veas (Abogado). Donde manda capitán, Hecha la ley hecha la trampa (the Comish's rulings). En la vida y en la cancha, siempre hay revancha. Dios los cría y ellos se juntan, Dime con quién andas (twin boletas). Pulque bendito, Bebido el vino perdido el tino (a beer league).

### The three Columnas and the Firma
Each Columna option has its own Firma row, so the byline names who tells the story.

**A, Fluffy: the storyteller.** The narrator picked in step 3 tells it in first person, as an anecdote of their own week ("Les cuento...").
- The Firma names the narrator: Para is their call sign, Título an apodo if it fits the week ("Don Chachón"). The first paragraph opens straight in "yo" and the narrator is not named again. The narrator still counts toward the 2-row limit, so a narrator who is also the Portada's subject stays out of the clasificados.
- Open with the setup: the confidence before the fall, or the doubt before the win.
- Escalate in threes, each worse (or better), with a dry close.
- Cut to the other side: while the narrator sinks, someone else cashes in, or the reverse.
- The self-deprecating reframe: the narrator renames the loss instead of admitting it. A winner narrator roasts their own luck.
- Close with a callback to the headline or to an earlier line.
- Warmth throughout: the narrator is the butt first, nobody is the villain. The narrator talks only about their picks, their team and the table, never about their real life. No sound effects or noise imitations.
- If the narrator is the last place, the Columna spends the batch's one last-place row: name them only in the Firma and nowhere else in the batch.
- If the narrator is Andrea's Picks or Juan1768, Columna A carries no albur.
- The Comish never narrates A. When he owes a self-roast (step 5), it comes in as a line the narrator quotes, or in a clasificado.

**B, Sosa: the character.** An invented everyday Mexican character opens the story and carries it to the last line, ideally in first person: el tamalero, Doña Chela de la tiendita, el taxista, la tía del grupo de WhatsApp, el compadre que le va al que va ganando, el de la tienda de la esquina.
- The character is invented. Never a participant, and never anyone in Yo's life.
- A small custom or setting gives the metaphor that carries the facts (the Sunday tamales, the fiado notebook: who owes, who paid, whose page is on top).
- After the first mention, the character calls participants their own way ("el de la primera hoja", "el de dulce"). Each participant is still named once with the call sign or apodo, so the page bolds them.
- When the Comish owes a self-roast (step 5), it comes in as a line the character quotes.
- The character has a payoff in the last line, about the character, not only about the league.
- Pick a character not used in the last four editions.
- Firma: Para blank, Título the character's name ("Don Beto"), Texto a short tagline ("que compra fierro viejo y boletas usadas").

**C, the Comish: his own POV.** Silverback tells the week from his chair, in first person, every week.
- Firma: Para Silverback, Título and Texto blank, so the page prints "Por el Comish" plus its computed tagline.
- The commissioner's voice: rulings, decrees, the acta, the reglamento quoted back at the league. He knows everyone's boleta.
- Self-roast first. When he is in the money, the Portada's subject or fell hard, the whole Columna leans on it. Sofía Niño de Rivera's dry one-liner fits here.
- He still talks only about picks, teams, the table and the league, never his real life. Never his model or Jorge_B's random picking.
- Same arc, length and limits as A and B. He counts toward the 2-row limit like any player.

### Devices from the standuperos
Use them in any style. They are devices, not extra styles, so the mix in step 5 stays the same.
- Fluffy (Gabriel Iglesias), his storytelling without his sound effects: the self-deprecating reframe ("No perdí el primer lugar, nomás lo dejé encargado"), the callback (a word from earlier returns as the punch: "lo agarró dormido", then "El líder dormido era yo"), escalation in threes with a dry close ("14 a los Seahawks, 11 a los Eagles y 9 a los Cowboys. Perdió los tres, en orden y sin saltarse ninguno."), and warmth: roast yourself first, nobody is the villain. Never onomatopoeia, written sound effects or noise imitations.
- Franco Escamilla: one word, two readings, and the second reading lands last, after the pause.
- Carlos Ballarta: the unexpected angle. If everyone would write that punchline, find another. Self-mockery first earns the license to roast others.
- Sofía Niño de Rivera: acid and direct, one dry line, no warm-up.
- Daniel Sosa: anecdote and a character's voice (la tía, el compadre), with modern slang.

## 5. Rules, all must pass
- Joke styles: carrilla, calaveritas, "jugamos como nunca, perdimos como siempre", twisted refranes, ni modo, apodos, albur. Mix across a batch of about 12 rows (story paragraphs and clasificados): about 4 albures, 3 refranes, 3 carrilla and 1 or 2 of the rest. The Columna may close on a twisted refrán.
- Albures are spicy. Only adults read the Tribune. Clear Mexican doble sentido and sexual innuendo are welcome on the page. No explicit vocabulary, no slurs, no orientation used as an insult. The double meaning lands on the picks, the numbers and the teams, never on anyone's real life, partner or family.
- Every albur passes the competition standard in step 4. No key word repeats in the batch or matches one in the 6 automatic facts.
- When a style's obvious line is already in the 6 automatic facts (for example "jugó como nunca"), use another style or a device for that row.
- No onomatopoeia or written sound effects anywhere.
- When a character tells the story, the character opens it and carries it to the last line. A story that opens with the Comish and brings the character in later fails.
- No albur in any row that names Andrea’s Picks or Juan1768, by call sign or apodo, whoever the albur is about. Same in any WhatsApp extras. This holds when either of them is the new last place in a Cambio de sótano portada.
- Last place (everyone tied for last) is named in one row of the whole batch at most. If last place was named last week, leave them out unless they are the news (they escaped, or set a record). A Cambio de sótano portada spends that one row.
- Nobody is named in more than 2 rows. Name 10 to 12 different participants across story and clasificados. Count names with a script over Para, Título and Texto, not by eye.
- KinkyKing's carne asada comes up about every four weeks, never in consecutive editions. The brief gives the last time it ran.
- When Silverback is in the money, or is the Portada's subject, include a self-roast from the Comish.
- Never mention Yo's model or Jorge_B's random picking. Roast the picks, not the people.
- Write every participant as their exact call sign or an apodo from `apodos` so the page bolds them. Other nicknames only next to the real name.
- Every number comes from the brief. A number the brief does not have stays out.
- Every sentence in every section, Portada deck and Datos included, is 80 characters or fewer. A sentence ends at . ! or ? followed by a space.
- Every row carries the same Semana, the week number only.
- The number rule: the copy is a story, not a box score. Say how big a pick or a result was, not its figure: "mi número grande", "el chiquito", "casi toda la liga", "cuatro gatos", "medio pueblo", "subió como la gasolina". Size words are good joke material. Write an absolute number only when it makes a wordplay of its own (el 69 of the 49ers, el 12 of the 12s, medio punto as la puntita, a 0 a 27 blanqueada) or when it is the fact itself and nothing else says it (a prize in dollars, a winning score in the deck). No lists of scores, ranks or confidences. Aim for two figures at most per Columna and one per clasificado, and fewer is better.
- Survivor copy says strikes, never rayas: "su tercer strike", "un solo strike en todo el año".
- The spread rule: leave the spread out unless the number is the joke. That means a favorite of 7 or more that lost outright or got blown out, or a half point that cost the cover. Otherwise say who backed the team and how much confidence they put on it.
- Team priority: jokes about teams with fans in the quiniela, and the teams they played, come first. Self-roast of a fan's own team is the preferred angle (the 49ers go to Abogado and Niners first).
- Team names follow the team-name rule in step 4: Spanish only when the joke needs it, English otherwise.
- Modern Mexican slang that suits a 40 to 50 audience, not old-sounding Spanish.
- Plain verbs, dry understatement, no AI buzzwords. No em dashes and no semicolons anywhere, not even one (the app blocks both). A colon is fine.


## 6. Self-check, silent
Before answering, run these checks on the block itself and fix the copy until all pass. Count with code, never by eye. Report nothing unless a check could not be run.
- Each sentence at most 80 characters, in every row.
- Portada headline at most 45 characters, deck at most 90.
- Per Columna option: 5 or 6 rows, at most 3 sentences each, 150 to 180 words in total, a Firma with the same Opción.
- 4 to 6 Clasificados, each with one call sign in Para and an ad type from the list.
- Para values against the call-sign list (step 2), curly apostrophes intact, or Todos.
- Rows per person: nobody named in more than 2 rows (Para, Título and Texto, call signs and apodos, Firma rows included). 10 to 12 different participants named overall.
- The last place (everyone tied for last, golf rule) named in at most 1 row in the whole block.
- No em dash, no semicolon. No albur in a row that names Andrea’s Picks or Juan1768.
- One Semana value in every row. Calaverita lines at most 34 characters.
- The editorial checks too: every albur against the competition standard, the native read (each line sounds like a Mexican sports show or friends talking, not English put into Spanish), the team-name rule, the number rule and the spread rule.

Warnings the app shows but does not block. Fix them unless the copy is better for it: more than 2 figures in a Columna or 1 in a Clasificado, a number that looks like a spread, "raya" for Survivor, the carne asada repeated from the last edition, a tie at the top whose deck does not say "en el desempate".

## 7. Deliver: one CSV block
The answer is one code block holding the CSV, then at most 3 short lines of notes (what the brief lacked, a check that could not run). Nothing else: no preview, no tables, no alternatives in prose.

Format: comma separated, every field in double quotes, a double quote inside text doubled, UTF-8. First row the header:
"Semana","Sección","Para","Título","Texto","Opción"

- Semana: the week number only, the same in every row.
- Sección: exactly Portada, Columna, Clasificado, Dato, Edición or Firma.
- Opción: A, B or C on Firma and Columna rows, P2 or P3 on an alternative Portada, empty on shared rows. A single-story week (Yo asks for one) may leave it empty everywhere.
- Row meaning. Portada: Título the headline, Texto the deck, Para optional. Firma: the byline, Para the narrator's exact call sign, or empty for a character with the name in Título and the tagline in Texto, one Firma per option. Columna: one paragraph per row in reading order, Título an optional crosshead (usually empty). Clasificado: Título the ad type, Para who it is for, Texto the ad, Q.E.P.D. makes it an esquela. Dato: a labeled fact. Edición: banner in Título, tagline in Texto, theme key in Para.
- Order: Edición, Portada (lead), Portada P2, Portada P3, then for A, B and C in turn the Firma and its Columna rows, then Clasificado, then Dato.

The start of the real week 14 block, as a format reference only. Never reuse its wording, jokes or angles in new copy, and never reuse any test block as copy:
```
"Semana","Sección","Para","Título","Texto","Opción"
"14","Portada","Rastaman","Sin Vaqueros, cobran los de Dallas","Dallas descansó y sus fans por fin cobraron. El Rastas se llevó la semana en el desempate.",""
"14","Firma","Rastaman","El Rastas","","A"
"14","Columna","","","Les cuento. Me dicen así porque traigo a Bob Marley hasta en el carro. Con los Vaqueros, mi temporada sonaba a ""No Woman, No Cry"", pero con mucho cry.","A"
"14","Clasificado","Juan1768","Q.E.P.D.","Llegó a la final de Survivor y los Raiders lo dejaron en el camino. Se va con 350 dólares y la liga de pie.",""
```

Changes after the first block (Yo's notes, or a row he sends from the app's Ask Claude): rewrite only what he asked, rerun the whole self-check, and send the whole block again, since a new paste replaces the week's draft in the app. Stronger WhatsApp albures only when he asks, after the block, never about Andrea’s Picks or Juan1768.

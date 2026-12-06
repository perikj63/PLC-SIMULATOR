// Exempelprogram i Structured Text. Från enkelt till svårare.
(function (root) {
  'use strict';

  const EXAMPLES = [
    {
      title: '1. Starta och stoppa bandet',
      code: `// Exempel 1: Starta och stoppa bandet (självhållning).
//
// Manöverpanelen som i cellen:
//   START CYKEL    blinkar när linan är redo. Tryck så startar bandet.
//   STOPP CYKEL    maskinen gör färdigt den pågående cykeln och stannar.
//                  Lampan blinkar under tiden och lyser fast när linan står.
//                  Här finns ingen cykel, så den stannar direkt. Se exempel 2-4.
//   HÅLL CYKEL     alla rörelser stannar direkt och knappen lyser. START
//                  CYKEL blinkar, och linan fortsätter där den var.
// Nödstoppet är brytande (NC): det ger 1 i vila och 0 när det trycks in,
// eller om en kabel går av. Därför står det NOT. Efter ett nödstopp måste
// nödstoppet dras ut och ÅTERSTÄLLNING SÄKERHET tryckas. Cykeln går bara
// när DRIFTMODE står i AUTO.
//
// Banan är ackumulerande: bandet går under paletterna även när de står
// still mot ett stopp. Stoppen står uppe när ventilen inte får luft, så
// paletterna rör sig bara fram till närmaste stopp. Hur man sänker ett
// stopp visar exempel 2.

VAR
    kor : BOOL;   // bandet ska gå
    stoppa : BOOL;        // STOPP CYKEL är tryckt: gör färdigt och stanna
    stoppad : BOOL;       // stoppad med STOPP CYKEL
    hallen : BOOL;        // stoppad med HÅLL CYKEL
    redo : BOOL;          // linan är redo att startas
    starta : BOOL;        // nya cykler får börja
    blink : BOOL;
    tBlink : TON;
END_VAR

// Manöverpanelen. Redo att starta: nödstoppet utdraget, säkerheten
// återställd och DRIFTMODE i AUTO.
redo := "+UC101-SG8200" AND NOT "+UC1-QA6250 Återkoppling" AND "MP_DriftmodeAuto";
IF "MP_HallCykel" OR NOT redo THEN
    kor := FALSE;            // HÅLL CYKEL: alla rörelser stannar direkt
    stoppa := FALSE;
    IF "MP_HallCykel" THEN
        hallen := TRUE;
    END_IF;
ELSIF "MP_StoppCykel" AND kor THEN
    stoppa := TRUE;          // STOPP CYKEL: gör färdigt cykeln, sedan stopp
ELSIF "MP_StartCykel" THEN
    kor := TRUE;             // start, eller återstart efter HÅLL CYKEL
    stoppa := FALSE;
    stoppad := FALSE;
    hallen := FALSE;
END_IF;
IF stoppa THEN
    kor := FALSE;            // cykeln är färdig
    stoppa := FALSE;
    stoppad := TRUE;
END_IF;
starta := kor AND NOT stoppa;   // nya cykler får börja

// Blinkande signal, 1 Hz
tBlink(IN := NOT tBlink.Q, PT := T#500ms);
IF tBlink.Q THEN
    blink := NOT blink;
END_IF;

"+TRP1-TA21000 Fram" := kor;
"Ljuspelare_Gron" := kor OR (redo AND blink);
"MP_StartCykel_Lampa" := kor OR (redo AND blink);          // blinkar = redo, fast = cykeln går
"MP_StoppCykel_Lampa" := (stoppa AND blink) OR stoppad;    // blinkar = cykeln avslutas
"MP_HallCykel_Lampa" := hallen;
// ÅTERSTÄLLNING LARM och röd ljuspelare: blinkar = okvitterat larm på HMI:n,
// fast = kvitterat larm som finns kvar. Tryck knappen för att kvittera.
"MP_AterstallLarm_Lampa" := ("HMI_LarmOkvitterat" AND blink) OR ("HMI_LarmFinns" AND NOT "HMI_LarmOkvitterat");
"Ljuspelare_Rod" := "MP_AterstallLarm_Lampa";
`,
    },
    {
      title: '2. Släpp en palett i taget',
      code: `// Exempel 2: Släpp en palett i taget från bufferten.
//
// Två paletter väntar i bufferten mot Inmatning 1 stopp 1.
// Givare 1 (BG10321) sitter före stoppet: paletten är framme.
// Givare 2 (BG10331) sitter efter stoppet: paletten har passerat.
// Ventilen MB10200 ger luft och sänker stoppet. Utan luft trycker
// fjädern upp det igen.
//
// Alla andra stopp hålls nere, så att paletterna går hela vägen till
// utmatningen. Se hur de släpps en och en med 2 s mellanrum.

VAR
    kor : BOOL;
    stoppa : BOOL;        // STOPP CYKEL är tryckt: gör färdigt och stanna
    stoppad : BOOL;       // stoppad med STOPP CYKEL
    hallen : BOOL;        // stoppad med HÅLL CYKEL
    redo : BOOL;          // linan är redo att startas
    starta : BOOL;        // nya cykler får börja
    blink : BOOL;
    tBlink : TON;
    steg : INT := 0;
    tVanta : TON;         // paletten väntar vid stoppet
END_VAR

// Manöverpanelen. Redo att starta: nödstoppet utdraget, säkerheten
// återställd och DRIFTMODE i AUTO.
redo := "+UC101-SG8200" AND NOT "+UC1-QA6250 Återkoppling" AND "MP_DriftmodeAuto";
IF "MP_HallCykel" OR NOT redo THEN
    kor := FALSE;            // HÅLL CYKEL: alla rörelser stannar direkt
    stoppa := FALSE;
    IF "MP_HallCykel" THEN
        hallen := TRUE;
    END_IF;
ELSIF "MP_StoppCykel" AND kor THEN
    stoppa := TRUE;          // STOPP CYKEL: gör färdigt cykeln, sedan stopp
ELSIF "MP_StartCykel" THEN
    kor := TRUE;             // start, eller återstart efter HÅLL CYKEL
    stoppa := FALSE;
    stoppad := FALSE;
    hallen := FALSE;
END_IF;
IF stoppa AND steg = 0 THEN
    kor := FALSE;            // cykeln är färdig
    stoppa := FALSE;
    stoppad := TRUE;
END_IF;
starta := kor AND NOT stoppa;   // nya cykler får börja

// Blinkande signal, 1 Hz
tBlink(IN := NOT tBlink.Q, PT := T#500ms);
IF tBlink.Q THEN
    blink := NOT blink;
END_IF;

CASE steg OF
    0:  // Stoppet uppe. Vänta på en palett.
        "+TRP1-MB10200" := FALSE;
        IF "+TRP1-BG10321" AND starta THEN
            steg := 10;
        END_IF;

    10: // Paletten står vid stoppet i 2 s.
        "+TRP1-MB10200" := FALSE;
        IF tVanta.Q AND kor THEN
            steg := 20;
        END_IF;

    20: // Sänk stoppet tills paletten har passerat.
        "+TRP1-MB10200" := kor;
        IF "+TRP1-BG10331" AND kor THEN
            steg := 0;
        END_IF;
END_CASE;

tVanta(IN := steg = 10 AND kor, PT := T#2s);

// Övriga stopp nere när bandet går.
"+TRP1-MB10201" := kor;   // Inmatning 1 stopp 2
"+TRP1-MB10205" := kor;   // Simulering 2 limning
"+TRP1-MB10206" := kor;   // Montering 1 stopp 1
"+TRP1-MB10207" := kor;   // Montering 1 stopp 2
"+TRP1-MB10214" := kor;   // Montering 2 stopp 1
"+TRP1-MB10215" := kor;   // Montering 2 stopp 2
"+TRP1-MB10221" := kor;   // Simulering 3 kontroll

"+TRP1-TA21000 Fram" := kor;
"Ljuspelare_Gron" := kor OR (redo AND blink);
"MP_StartCykel_Lampa" := kor OR (redo AND blink);          // blinkar = redo, fast = cykeln går
"MP_StoppCykel_Lampa" := (stoppa AND blink) OR stoppad;    // blinkar = cykeln avslutas
"MP_HallCykel_Lampa" := hallen;
// ÅTERSTÄLLNING LARM och röd ljuspelare: blinkar = okvitterat larm på HMI:n,
// fast = kvitterat larm som finns kvar. Tryck knappen för att kvittera.
"MP_AterstallLarm_Lampa" := ("HMI_LarmOkvitterat" AND blink) OR ("HMI_LarmFinns" AND NOT "HMI_LarmOkvitterat");
"Ljuspelare_Rod" := "MP_AterstallLarm_Lampa";
`,
    },
    {
      title: '3. Inmatning 1: Robot 1 lägger på modullådan',
      code: `// Exempel 3: Inmatning 1 med indexering.
//
// Robot 1 lägger en modullåda på paletten, men bara när paletten är
// indexerad (lyft från bandet). En stegsekvens, som i GRAPH i TIA Portal:
// varje steg gör något och väntar på en givare som bekräftar.
//
//   0  Vänta på en palett vid stopp 2         BG10322 framme, BG10332 fri
//   10 Indexering upp (TILL)                   MB10203, vänta på BG10333 uppe
//   20 Robot 1 arbetar i 3 s
//   30 Indexering ner (FRÅN)                   MB10202, vänta på BG10323 nere
//   40 Sänk stopp 2 tills paletten passerat    MB10201, vänta på BG10332
//
// Stopp 1 hålls nere: banan är ackumulerande, så nästa palett köar bakom
// paletten vid stationen. Stegnumret syns i bevakningstabellen.
// Prova: sätt tiden i steg 20 till T#1s. Vad händer med modullådan?

VAR
    kor : BOOL;
    stoppa : BOOL;        // STOPP CYKEL är tryckt: gör färdigt och stanna
    stoppad : BOOL;       // stoppad med STOPP CYKEL
    hallen : BOOL;        // stoppad med HÅLL CYKEL
    redo : BOOL;          // linan är redo att startas
    starta : BOOL;        // nya cykler får börja
    blink : BOOL;
    tBlink : TON;
    steg : INT := 0;
    tRobot : TON;
END_VAR

// Manöverpanelen. Redo att starta: nödstoppet utdraget, säkerheten
// återställd och DRIFTMODE i AUTO.
redo := "+UC101-SG8200" AND NOT "+UC1-QA6250 Återkoppling" AND "MP_DriftmodeAuto";
IF "MP_HallCykel" OR NOT redo THEN
    kor := FALSE;            // HÅLL CYKEL: alla rörelser stannar direkt
    stoppa := FALSE;
    IF "MP_HallCykel" THEN
        hallen := TRUE;
    END_IF;
ELSIF "MP_StoppCykel" AND kor THEN
    stoppa := TRUE;          // STOPP CYKEL: gör färdigt cykeln, sedan stopp
ELSIF "MP_StartCykel" THEN
    kor := TRUE;             // start, eller återstart efter HÅLL CYKEL
    stoppa := FALSE;
    stoppad := FALSE;
    hallen := FALSE;
END_IF;
IF stoppa AND steg = 0 THEN
    kor := FALSE;            // cykeln är färdig
    stoppa := FALSE;
    stoppad := TRUE;
END_IF;
starta := kor AND NOT stoppa;   // nya cykler får börja

// Blinkande signal, 1 Hz
tBlink(IN := NOT tBlink.Q, PT := T#500ms);
IF tBlink.Q THEN
    blink := NOT blink;
END_IF;

CASE steg OF
    0:  IF "+TRP1-BG10322" AND NOT "+TRP1-BG10332" AND starta THEN
            steg := 10;
        END_IF;

    10: IF "+TRP1-BG10333" AND kor THEN
            steg := 20;
        END_IF;

    20: IF tRobot.Q AND kor THEN
            steg := 30;
        END_IF;

    30: IF "+TRP1-BG10323" AND kor THEN
            steg := 40;
        END_IF;

    40: IF "+TRP1-BG10332" AND kor THEN
            steg := 0;
        END_IF;
END_CASE;

tRobot(IN := steg = 20 AND kor, PT := T#3s);

"+TRP1-MB10203" := steg = 10;   // indexering upp
"+TRP1-MB10202" := steg = 30;   // indexering ner
"+TRP1-MB10201" := steg = 40;   // stopp 2 ner

// Övriga stopp nere när bandet går.
"+TRP1-MB10200" := kor;
"+TRP1-MB10205" := kor;
"+TRP1-MB10206" := kor;
"+TRP1-MB10207" := kor;
"+TRP1-MB10214" := kor;
"+TRP1-MB10215" := kor;
"+TRP1-MB10221" := kor;

"+TRP1-TA21000 Fram" := kor;
"+ROB1 Kör" := kor;              // roboten får arbeta, HÅLL CYKEL stoppar den
"Ljuspelare_Gron" := kor OR (redo AND blink);
"MP_StartCykel_Lampa" := kor OR (redo AND blink);          // blinkar = redo, fast = cykeln går
"MP_StoppCykel_Lampa" := (stoppa AND blink) OR stoppad;    // blinkar = cykeln avslutas
"MP_HallCykel_Lampa" := hallen;
// ÅTERSTÄLLNING LARM och röd ljuspelare: blinkar = okvitterat larm på HMI:n,
// fast = kvitterat larm som finns kvar. Tryck knappen för att kvittera.
"MP_AterstallLarm_Lampa" := ("HMI_LarmOkvitterat" AND blink) OR ("HMI_LarmFinns" AND NOT "HMI_LarmOkvitterat");
"Ljuspelare_Rod" := "MP_AterstallLarm_Lampa";
`,
    },
    {
      title: '4. Hela flödet: bygg tre moduler, och backa tillbaka',
      code: `// Exempel 4: Hela flödet, framåt och bakåt, som i cellen.
//
// Riktningen väljs med Val av flöde på HMI:n (Översikt cell eller
// Givarlayout Transportör 1):
//   0. Tryck TILL UTGÅNGSLÄGE. Indexeringarna går ner och robotarna går
//      till hemposition. Lampan blinkar vitt medan de rör sig och lyser
//      fast när allt står i utgångsläge. Då blinkar START CYKEL.
//   1. Tryck START CYKEL. Den vita lampan slocknar och högra pilen blir blå.
//   2. Tryck på den blå högra pilen: framåt. Tre batterimoduler byggs och
//      parkeras vid Utmatning 1.
//   3. När alla tre står vid utmatningen blir vänstra pilen blå. Tryck på
//      den: bakåt. Modulerna plockas isär och paletterna går tillbaka.
//
// Framåt har varje station en stegsekvens med samma mönster:
//   vänta på palett vid stoppet -> (indexering upp) -> arbete ->
//   (indexering ner) -> sänk stoppet tills paletten passerat
//
//   Inmatning 1    Robot 1 lägger på modullådan      tills "+ROB1 Klar"
//   Sim 2 limning  Robot 1 limmar (bara stopp)       2 s
//   Montering 1    Robot 2 sätter i 8 celler         tills bågens 8 givare ser en cell var,
//                  eller "+ROB2 Klar" (utan modullåda finns inget att göra)
//   Montering 2    Robot 3 lägger på busbars         tills roboten svarar "+ROB3 Klar"
//                  Transportör 3 matar fram nästa rad busbars när kameran inte ser några
//   Sim 3 kontroll vision kontrollerar modulen       1,5 s
//
// Står en palett redan vid stopp 2 när cykeln startar, till exempel efter
// ett stopp mitt i produktionen, tas den först, och roboten gör klart.
//
// Vid stationerna med indexering väntar nästa palett vid stopp 1 tills
// paletten före har kommit fram till nästa stopp: limningen, Montering 2
// respektive kontrollen. Då står bara en palett i taget i stationen.
// Paletterna får en grön bock om modulen är komplett och ett rött kryss om
// något saknas. När alla tre står vid utmatningen stannar bandet.
//
// Bakåt (demontering) går bandet med "+TRP1-TA21000 Back". Stoppen i
// framriktning fjädrar undan, och stoppen i bakriktning (på andra sidan
// banan) håller paletterna med bakkanten. Givare 1 ser att paletten är
// framme, givare 2 att den har passerat. Ingen vision, limning eller laser.
//
//   Montering 2    Robot 3 tar bort busbarsen         tills "+ROB3 Klar"
//                  och lägger dem på Transportör 3. När raden under kameran
//                  är full backar bandet en radlängd, så att nästa rad får plats
//   Montering 1    Robot 2 lägger tillbaka cellerna   tills "+ROB2 Klar"
//   Inmatning 1    Robot 1 lägger tillbaka lådan      tills "+ROB1 Klar"
//
// Utmatning 1 släpper en palett i taget, när paletten före har kommit fram
// till Montering 1 stopp 1 bak. Två paletter går till bufferten och den
// tredje blir kvar vid Inmatning 1, som när cellen startar.

VAR
    kor : BOOL;
    stoppa : BOOL;        // STOPP CYKEL är tryckt: gör färdigt och stanna
    stoppad : BOOL;       // stoppad med STOPP CYKEL
    hallen : BOOL;        // stoppad med HÅLL CYKEL
    redo : BOOL;          // linan är redo att startas
    hemkor : BOOL;        // TILL UTGÅNGSLÄGE: körning till utgångsläge pågår
    utg : BOOL;           // allt står i utgångsläge, cykeln kan startas
    iHem : BOOL;          // indexeringarna nere, bandet stilla och robotarna hemma
    blink : BOOL;
    tBlink : TON;
    flode : INT := 0;     // 0 = inget valt, 1 = framåt, 2 = bakåt
    framMojlig, bakMojlig : BOOL;   // pilarna på HMI:n är blå
    framKlart, bakKlart : BOOL;
    startaFram, startaBak : BOOL;   // nya cykler får börja i den riktningen
    utFull : BOOL;        // alla tre platser vid utmatningen är belagda
    buffertFull : BOOL;   // båda platserna i bufferten är belagda
    // Framåt
    sInm, sLim, sMon1, sMon2, sKtrl : INT := 0;
    tLim, tKtrl : TON;
    rVision : R_TRIG;     // en palett kommer fram till kontrollstoppet
    rLim : R_TRIG;        // en palett kommer fram till limningsstoppet
    rMon2 : R_TRIG;       // en palett kommer fram till Montering 2 stopp 1
    mataTrp3 : BOOL;      // Transportör 3 matar fram nästa rad busbars
    trp3Tom : BOOL;       // kameran har inte sett någon busbar på 3 s: sluta mata
    tTrp3 : TON;
    allaCeller : BOOL;    // bågen vid Montering 1 ser celler på alla 8 platser
    tBand : TOF;          // bandet går 2 s till
    tLaser : TOF;         // laserlampan lyser medan modulen passerar
    // Bakåt
    sUtB, sMon2B, sMon1B, sInmB : INT := 0;
    rMon1B : R_TRIG;      // en palett kommer fram till Montering 1 stopp 1 bak
    rInmB : R_TRIG;       // en palett kommer fram till Inmatning 1 stopp 1 bak
    tTrp3Bak : TP;        // Transportör 3 backar en radlängd (1,2 s)
END_VAR

// Manöverpanelen. Redo att starta: nödstoppet utdraget, säkerheten
// återställd, DRIFTMODE i AUTO och inga larm. Larmen hanteras av HMI:n
// (ProDiag i cellen) och kvitteras med ÅTERSTÄLLNING LARM. Efter ett
// nödstopp: dra ut nödstoppet, ÅTERSTÄLLNING SÄKERHET, ÅTERSTÄLLNING LARM
// TILL UTGÅNGSLÄGE och sedan START CYKEL. Ett larm stoppar cykeln direkt,
// som nödstoppet.
redo := "+UC101-SG8200" AND NOT "+UC1-QA6250 Återkoppling" AND "MP_DriftmodeAuto"
    AND NOT "HMI_LarmFinns";

// Utgångsläge. Används alltid vid uppstart, och efter STOPP CYKEL, larm
// och nödstopp. Bara efter HÅLL CYKEL kan cykeln fortsätta direkt.
iHem := "+TRP1-BG10323" AND "+TRP1-BG10423" AND "+TRP1-BG11122"
    AND "+ROB1 Hemma" AND "+ROB2 Hemma" AND "+ROB3 Hemma" AND NOT "+TRP1-TA21000 Igång";
IF "MP_TillUtgangslage" AND redo AND NOT kor THEN
    hemkor := TRUE;
    utg := FALSE;
    hallen := FALSE;
END_IF;
IF hemkor AND iHem THEN
    hemkor := FALSE;
    utg := TRUE;             // allt i utgångsläge: START CYKEL blinkar
END_IF;
IF NOT redo THEN
    hemkor := FALSE;         // nödstopp, larm eller MAN: kör till utgångsläge igen
    utg := FALSE;
    hallen := FALSE;
END_IF;

IF "MP_HallCykel" OR NOT redo THEN
    kor := FALSE;            // HÅLL CYKEL: alla rörelser stannar direkt
    stoppa := FALSE;
    IF "MP_HallCykel" AND redo THEN
        hallen := TRUE;
    END_IF;
ELSIF "MP_StoppCykel" AND kor THEN
    stoppa := TRUE;          // STOPP CYKEL: gör färdigt cykeln, sedan stopp
ELSIF "MP_StartCykel" AND (utg OR hallen) THEN
    kor := TRUE;             // start från utgångsläge, eller återstart efter HÅLL CYKEL
    utg := FALSE;            // den vita lampan slocknar
    stoppa := FALSE;
    stoppad := FALSE;
    hallen := FALSE;
END_IF;
IF stoppa AND sInm = 0 AND sLim = 0 AND sMon1 = 0 AND sMon2 = 0 AND sKtrl = 0
        AND sUtB = 0 AND sMon2B = 0 AND sMon1B = 0 AND sInmB = 0 THEN
    kor := FALSE;            // cykeln är färdig
    stoppa := FALSE;
    stoppad := TRUE;         // riktningen ligger kvar tills flödet är klart
END_IF;

// Blinkande signal, 1 Hz
tBlink(IN := NOT tBlink.Q, PT := T#500ms);
IF tBlink.Q THEN
    blink := NOT blink;
END_IF;

// Körning till utgångsläge börjar om alla sekvenser. Riktningen ligger
// kvar: den tappas aldrig vid fel, bara när flödet är klart.
IF hemkor THEN
    sInm := 0; sLim := 0; sMon1 := 0; sMon2 := 0; sKtrl := 0;
    sUtB := 0; sMon2B := 0; sMon1B := 0; sInmB := 0;
END_IF;

// ---- Val av flöde (HMI) ----
// Framåt är klart när alla tre står vid utmatningen och bandet har stannat.
// Bakåt är klart när bufferten är full och den tredje paletten står vid
// Inmatning 1. Då väljs riktningen igen.
utFull := "+TRP1-BG11222" AND "+TRP1-BG11232" AND "+TRP1-BG11223";
buffertFull := "+TRP1-BG10320" AND "+TRP1-BG10330";
framKlart := utFull AND NOT tBand.Q AND sInm = 0 AND sLim = 0 AND sMon1 = 0 AND sMon2 = 0 AND sKtrl = 0;
bakKlart := buffertFull AND "+TRP1-BG10324" AND NOT "+TRP1-BG10334"
    AND sUtB = 0 AND sMon2B = 0 AND sMon1B = 0 AND sInmB = 0;
IF (flode = 1 AND framKlart) OR (flode = 2 AND bakKlart) THEN
    flode := 0;
END_IF;
framMojlig := kor AND NOT stoppa AND flode = 0 AND NOT utFull;
bakMojlig := kor AND NOT stoppa AND flode = 0 AND utFull;
IF framMojlig AND "HMI_FlodeFram" THEN
    flode := 1;
ELSIF bakMojlig AND "HMI_FlodeBak" THEN
    flode := 2;
END_IF;
startaFram := kor AND NOT stoppa AND flode = 1;
startaBak := kor AND NOT stoppa AND flode = 2;
"HMI_FlodeFram_Mojlig" := framMojlig;
"HMI_FlodeBak_Mojlig" := bakMojlig;
"HMI_FlodeFram_Aktiv" := flode = 1;
"HMI_FlodeBak_Aktiv" := flode = 2;

// =========================== FRAMÅT ===========================

// ---- Inmatning 1 (Robot 1: modullåda) ----
// Nästa palett väntar vid stopp 1 och släpps fram först när paletten före
// har kommit fram till limningsstoppet. Står en palett redan vid stopp 2
// (som när cellen startar) tas den först.
rLim(CLK := "+TRP1-BG10420");
CASE sInm OF
    0:  IF "+TRP1-BG10322" AND NOT "+TRP1-BG10332" AND startaFram THEN
            sInm := 10;                                                    // palett redan vid stopp 2
        ELSIF "+TRP1-BG10321" AND startaFram THEN
            sInm := 5;                                                     // palett vid stopp 1
        END_IF;
    5:  IF "+TRP1-BG10331" AND kor THEN sInm := 8; END_IF;                // har passerat stopp 1
    8:  IF "+TRP1-BG10322" AND NOT "+TRP1-BG10332" AND kor THEN sInm := 10; END_IF;   // framme vid stopp 2
    10: IF "+TRP1-BG10333" AND kor THEN sInm := 20; END_IF;               // indexeringen uppe
    20: IF "+ROB1 Klar" AND kor THEN sInm := 30; END_IF;              // lådan ligger på (tomt Magasin 1: väntar)
    30: IF "+TRP1-BG10323" AND kor THEN sInm := 40; END_IF;               // indexeringen nere
    40: IF "+TRP1-BG10332" AND kor THEN sInm := 50; END_IF;               // har passerat stopp 2
    50: IF rLim.Q AND kor THEN sInm := 0; END_IF;                         // framme vid limningen
END_CASE;
"+TRP1-MB10200" := sInm = 5;
"+TRP1-MB10201" := sInm = 40;

// ---- Simulering 2 limning (bara stopp) ----
CASE sLim OF
    0:  IF "+TRP1-BG10420" AND NOT "+TRP1-BG10430" AND startaFram THEN sLim := 10; END_IF;
    10: IF tLim.Q AND kor THEN sLim := 20; END_IF;
    20: IF "+TRP1-BG10430" AND kor THEN sLim := 0; END_IF;
END_CASE;
tLim(IN := sLim = 10 AND kor, PT := T#2s);
"+TRP1-MB10205" := sLim = 20;

// ---- Montering 1 (Robot 2: celler) ----
// Nästa palett väntar vid stopp 1 och släpps fram först när paletten före
// har kommit fram till Montering 2 stopp 1.
// Ingen fast tid: bågen med 8 lasergivare ser var cellerna står.
// Paletten släpps när alla 8 platser har en cell. Saknar paletten
// modullåda har Robot 2 inget att göra och svarar Klar direkt; då släpps
// paletten ändå och får rött kryss vid kontrollen i stället för att linan står.
allaCeller := "+MNT1-BG12100" AND "+MNT1-BG12200" AND "+MNT1-BG12300" AND "+MNT1-BG12400"
    AND "+MNT1-BG12500" AND "+MNT1-BG12600" AND "+MNT1-BG12700" AND "+MNT1-BG12800";
rMon2(CLK := "+TRP1-BG11120");
CASE sMon1 OF
    0:  IF "+TRP1-BG10422" AND NOT "+TRP1-BG10432" AND startaFram THEN
            sMon1 := 10;                                                   // palett redan vid stopp 2 (efter stopp mitt i produktionen)
        ELSIF "+TRP1-BG10421" AND startaFram THEN
            sMon1 := 5;                                                    // palett vid stopp 1
        END_IF;
    5:  IF "+TRP1-BG10431" AND kor THEN sMon1 := 8; END_IF;                // har passerat stopp 1
    8:  IF "+TRP1-BG10422" AND NOT "+TRP1-BG10432" AND kor THEN sMon1 := 10; END_IF;   // framme vid stopp 2
    10: IF "+TRP1-BG10433" AND kor THEN sMon1 := 20; END_IF;               // indexeringen uppe
    20: IF (allaCeller OR "+ROB2 Klar") AND kor THEN sMon1 := 30; END_IF;
    30: IF "+TRP1-BG10423" AND kor THEN sMon1 := 40; END_IF;               // indexeringen nere
    40: IF "+TRP1-BG10432" AND kor THEN sMon1 := 50; END_IF;               // har passerat stopp 2
    50: IF rMon2.Q AND kor THEN sMon1 := 0; END_IF;                         // framme vid Montering 2
END_CASE;
"+TRP1-MB10206" := sMon1 = 5;
"+TRP1-MB10207" := sMon1 = 40;

// ---- Montering 2 (Robot 3: busbars) ----
// Nästa palett väntar vid stopp 1 och släpps fram först när stationen är
// tom, det vill säga när paletten före har kommit fram till kontrollen.
// Robot 3 svarar "+ROB3 Klar" när alla busbars ligger på plats, 7 eller 14
// beroende på kopplingen. Då behövs ingen timer som räcker för det längsta fallet.
rVision(CLK := "+TRP1-BG11220");
CASE sMon2 OF
    0:  IF "+TRP1-BG11121" AND NOT "+TRP1-BG11131" AND startaFram THEN
            sMon2 := 10;                                                   // palett redan vid stopp 2 (efter stopp mitt i produktionen)
        ELSIF "+TRP1-BG11120" AND startaFram THEN
            sMon2 := 5;                                                    // palett vid stopp 1
        END_IF;
    5:  IF "+TRP1-BG11130" AND kor THEN sMon2 := 8; END_IF;                // har passerat stopp 1
    8:  IF "+TRP1-BG11121" AND NOT "+TRP1-BG11131" AND kor THEN sMon2 := 10; END_IF;   // framme vid stopp 2
    10: IF "+TRP1-BG11132" AND kor THEN sMon2 := 20; END_IF;               // indexeringen uppe
    20: IF "+ROB3 Klar" AND kor THEN sMon2 := 30; END_IF;
    30: IF "+TRP1-BG11122" AND kor THEN sMon2 := 40; END_IF;               // indexeringen nere
    40: IF "+TRP1-BG11131" AND kor THEN sMon2 := 50; END_IF;               // har passerat stopp 2
    50: IF rVision.Q AND kor THEN sMon2 := 0; END_IF;                       // framme vid kontrollen
END_CASE;
"+TRP1-MB10214" := sMon2 = 5;
"+TRP1-MB10215" := sMon2 = 40;

// ---- Simulering 3 kontroll (vision, bara stopp) ----
CASE sKtrl OF
    0:  IF "+TRP1-BG11220" AND NOT "+TRP1-BG11230" AND startaFram THEN sKtrl := 10; END_IF;
    10: IF tKtrl.Q AND kor THEN sKtrl := 20; END_IF;
    20: IF "+TRP1-BG11230" AND kor THEN sKtrl := 0; END_IF;
END_CASE;
tKtrl(IN := sKtrl = 10 AND kor, PT := T#1500ms);
"+TRP1-MB10221" := sKtrl = 20;

// ---- Transportör 3 (busbars till Robot 3) ----
// Cognex-kameran i taket ser om det ligger busbars under den. När raden
// under kameran är tom matar bandet fram tills nästa rad är under kameran.
// Ser kameran inget efter 3 s är bandet tomt, och det slutar mata. Det
// händer bara när alla 42 busbars har gått åt (tre parallellkopplade
// moduler). Busbarsen fylls aldrig på, de läggs tillbaka i bakåtflödet.
mataTrp3 := kor AND flode = 1 AND NOT "+TRP3 Cognex Busbar" AND NOT trp3Tom;
tTrp3(IN := mataTrp3, PT := T#3s);
IF tTrp3.Q THEN
    trp3Tom := TRUE;
END_IF;
IF "+TRP3 Cognex Busbar" OR "MP_AterstallLarm" THEN
    trp3Tom := FALSE;
END_IF;
"+TRP3-TA23000 Fram" := mataTrp3 AND NOT hallen AND redo;

// ---- Simulering 1 laser (bara framåt) ----
// Startgivaren sitter där paletten åker in i laserstationen. Lampan tänds
// direkt och lyser 1,6 s till (TOF), medan modulen passerar stationen.
tLaser(IN := "+TRP1-BG10600" AND flode = 1, PT := T#1600ms);
"+UC1-KF10" := tLaser.Q;

// =========================== BAKÅT ===========================

// ---- Utmatning 1: släpp en palett i taget ----
rMon1B(CLK := "+TRP1-BG10425");
CASE sUtB OF
    0:  IF "+TRP1-BG11221" AND startaBak THEN sUtB := 10; END_IF;        // palett vid stoppet
    10: IF "+TRP1-BG11231" AND kor THEN sUtB := 20; END_IF;              // har passerat
    20: IF rMon1B.Q AND kor THEN sUtB := 0; END_IF;                      // framme vid Montering 1
END_CASE;
"+TRP1-MB10222" := sUtB = 10;

// ---- Montering 2 bakåt (Robot 3 tar bort busbarsen) ----
CASE sMon2B OF
    0:  IF "+TRP1-BG11123" AND NOT "+TRP1-BG11133" AND startaBak THEN sMon2B := 10; END_IF;   // framme
    10: IF "+TRP1-BG11132" AND kor THEN sMon2B := 20; END_IF;            // indexeringen uppe
    20: IF "+ROB3 Klar" AND kor THEN sMon2B := 30; END_IF;
    30: IF "+TRP1-BG11122" AND kor THEN sMon2B := 40; END_IF;            // indexeringen nere
    40: IF "+TRP1-BG11133" AND kor THEN sMon2B := 0; END_IF;             // har passerat
END_CASE;
"+TRP1-MB10220" := sMon2B = 40;

// Transportör 3 bakåt: Robot 3 lägger busbarsen i raden under kameran. När
// kameran ser en full rad och Robot 3 fortfarande arbetar backar bandet en
// radlängd (pulsen TP startar på den stigande flanken).
tTrp3Bak(IN := sMon2B = 20 AND "+TRP3 Cognex Rad full", PT := T#1200ms);
"+TRP3-TA23000 Back" := tTrp3Bak.Q AND NOT hallen AND redo;

// ---- Montering 1 bakåt (Robot 2 lägger tillbaka cellerna) ----
rInmB(CLK := "+TRP1-BG10325");
CASE sMon1B OF
    0:  IF "+TRP1-BG10425" AND startaBak THEN sMon1B := 5; END_IF;        // palett vid stopp 1 bak
    5:  IF "+TRP1-BG10435" AND kor THEN sMon1B := 8; END_IF;              // har passerat stopp 1
    8:  IF "+TRP1-BG10424" AND NOT "+TRP1-BG10434" AND kor THEN sMon1B := 10; END_IF;   // framme vid stopp 2
    10: IF "+TRP1-BG10433" AND kor THEN sMon1B := 20; END_IF;             // indexeringen uppe
    20: IF "+ROB2 Klar" AND kor THEN sMon1B := 30; END_IF;
    30: IF "+TRP1-BG10423" AND kor THEN sMon1B := 40; END_IF;             // indexeringen nere
    40: IF "+TRP1-BG10434" AND kor THEN sMon1B := 50; END_IF;             // har passerat stopp 2
    50: IF rInmB.Q AND kor THEN sMon1B := 0; END_IF;                       // framme vid Inmatning 1
END_CASE;
"+TRP1-MB10213" := sMon1B = 5;
"+TRP1-MB10212" := sMon1B = 40;

// ---- Inmatning 1 bakåt (Robot 1 lägger tillbaka modullådan) ----
// Är bufferten full blir paletten kvar vid Inmatning 1.
CASE sInmB OF
    0:  IF "+TRP1-BG10325" AND startaBak THEN sInmB := 5; END_IF;         // palett vid stopp 1 bak
    5:  IF "+TRP1-BG10335" AND kor THEN sInmB := 8; END_IF;               // har passerat stopp 1
    8:  IF "+TRP1-BG10324" AND NOT "+TRP1-BG10334" AND kor THEN sInmB := 10; END_IF;   // framme vid stopp 2
    10: IF "+TRP1-BG10333" AND kor THEN sInmB := 20; END_IF;              // indexeringen uppe
    20: IF "+ROB1 Klar" AND kor THEN sInmB := 30; END_IF;
    30: IF "+TRP1-BG10323" AND kor THEN sInmB := 40; END_IF;              // indexeringen nere
    40: IF buffertFull THEN
            sInmB := 0;                                                    // blir kvar här
        ELSIF kor THEN
            sInmB := 45;
        END_IF;
    45: IF "+TRP1-BG10334" AND kor THEN sInmB := 50; END_IF;              // har passerat stopp 2
    50: IF NOT "+TRP1-BG10334" THEN sInmB := 0; END_IF;                    // på väg in i bufferten
END_CASE;
"+TRP1-MB10204" := sInmB = 5;
"+TRP1-MB10223" := sInmB = 45;

// ---- Indexeringarna används i båda riktningarna ----
"+TRP1-MB10203" := sInm = 10 OR sInmB = 10;     // Inmatning 1 upp
"+TRP1-MB10202" := sInm = 30 OR sInmB = 30 OR hemkor;     // Inmatning 1 ner
"+TRP1-MB10211" := sMon1 = 10 OR sMon1B = 10;   // Montering 1 upp
"+TRP1-MB10210" := sMon1 = 30 OR sMon1B = 30 OR hemkor;   // Montering 1 ner
"+TRP1-MB10217" := sMon2 = 10 OR sMon2B = 10;   // Montering 2 upp
"+TRP1-MB10216" := sMon2 = 30 OR sMon2B = 30 OR hemkor;   // Montering 2 ner

// ---- Bandet ----
// Framåt som FB82 Utstyrning nätverk 1 i cellen: bandet går bara om det
// finns plats i slutet, och när villkoren försvinner går motorn 2 s till
// (TOF), så att en palett på väg hinner fram. Bakåt går bandet tills
// flödet är klart. HÅLL CYKEL och nödstopp stoppar motorn direkt.
tBand(IN := kor AND flode = 1 AND NOT utFull, PT := T#2s);
"+TRP1-TA21000 Fram" := tBand.Q AND NOT hallen AND redo;
"+TRP1-TA21000 Back" := kor AND flode = 2 AND NOT hallen AND redo;

// Robotarna får arbeta när cykeln går. HÅLL CYKEL stoppar dem direkt.
"+ROB1 Kör" := kor;
"+ROB2 Kör" := kor;
"+ROB3 Kör" := kor;
// Vid larm får Robot 1 gå tillbaka till hempositionen, borta från
// Transportör 1, innan den stannar. Vid HÅLL CYKEL och nödstopp stannar
// den direkt där den är.
"+ROB1 Hem" := hemkor OR ("HMI_LarmFinns" AND NOT "+ROB1 Hemma");   // TILL UTGÅNGSLÄGE: robotarna till hemposition
"+ROB2 Hem" := hemkor;
"+ROB3 Hem" := hemkor;

// Lampor och ljuspelare, som i handhavandet. ÅTERSTÄLLNING LARM och röd
// ljuspelare: blinkar = okvitterat larm, fast = kvitterat larm som finns
// kvar (orsaken är inte åtgärdad). Inga andra lampor i ljuspelaren lyser
// samtidigt som röd. Grön: blinkar = klar för autostart eller DRIFTMODE MAN,
// fast = cykeln går.
"MP_AterstallLarm_Lampa" := ("HMI_LarmOkvitterat" AND blink) OR ("HMI_LarmFinns" AND NOT "HMI_LarmOkvitterat");
"Ljuspelare_Rod" := "MP_AterstallLarm_Lampa";
"Ljuspelare_Gron" := NOT "HMI_LarmFinns" AND (kor OR (((utg OR hallen) AND redo OR NOT "MP_DriftmodeAuto") AND blink));
"MP_StartCykel_Lampa" := kor OR ((utg OR hallen) AND redo AND blink);   // blinkar = start möjlig, fast = cykeln går
"MP_TillUtgangslage_Lampa" := (hemkor AND blink) OR utg;   // blinkar = robotarna rör sig, fast = i utgångsläge
"MP_StoppCykel_Lampa" := (stoppa AND blink) OR stoppad;    // blinkar = cykeln avslutas
"MP_HallCykel_Lampa" := hallen;
`,
    },
    {
      title: '5. Larm, ljuspelare och manöverpanel',
      code: `// Exempel 5: Larm, ljuspelare och lampor i manöverpanelen, som i
// cellens handhavande.
//
//   Ljuspelare      blinkar (1 Hz)              fast
//   Röd             okvitterat larm             kvitterat larm (orsaken kvar)
//   Gul             -                           varning
//   Grön            klar för start eller MAN    cykeln pågår
//   Röd lyser ensam: inga andra lampor lyser samtidigt som röd.
//
//   START CYKEL           blinkar = start möjlig, fast = cykeln pågår
//   STOPP CYKEL           lyser efter att den tryckts, tills cykeln startas
//   ÅTERSTÄLLNING LARM    blinkar = okvitterat larm, fast = kvitterat larm kvar
//
// Larm: nödstopp, säkerhetskretsen inte återställd eller fel i omriktaren.
// Varning: alla tre platser vid utmatningen är belagda (kör bakåt).
// Prova: tryck nödstopp, dra ut det, ÅTERSTÄLLNING SÄKERHET och sedan
// ÅTERSTÄLLNING LARM. Prova också felet "TA21000 fel" under anläggningen.

VAR
    kor : BOOL;           // cykeln pågår
    larm : BOOL;          // larm finns, kvitterat eller inte
    okvitterat : BOOL;    // larmet är inte kvitterat
    orsak : BOOL;         // orsaken till larmet finns kvar
    varning : BOOL;
    klar : BOOL;          // klar för start
    stoppad : BOOL;       // stoppad med STOPP CYKEL
    blink : BOOL;         // växlar var 0,5 s, alltså 1 Hz
    tBlink : TON;
    nyttLarm : R_TRIG;
END_VAR

// Blinkande signal: timern startar om sig själv var 0,5 s.
tBlink(IN := NOT tBlink.Q, PT := T#500ms);
IF tBlink.Q THEN
    blink := NOT blink;
END_IF;

// Larm. Återkopplingen från kontaktorerna är 1 när strömmen är bruten.
orsak := NOT "+UC101-SG8200" OR "+UC1-QA6250 Återkoppling" OR "+TRP1-TA21000 Fel";
nyttLarm(CLK := orsak);
IF nyttLarm.Q THEN
    larm := TRUE;
    okvitterat := TRUE;
END_IF;
IF "MP_AterstallLarm" THEN
    okvitterat := FALSE;
    IF NOT orsak THEN
        larm := FALSE;
    END_IF;
END_IF;

varning := "+TRP1-BG11222" AND "+TRP1-BG11232" AND "+TRP1-BG11223";

// Cykeln: bara i AUTO och utan larm.
IF larm OR "MP_StoppCykel" OR "MP_HallCykel" OR NOT "MP_DriftmodeAuto" THEN
    kor := FALSE;            // här finns ingen cykel att göra färdig
    IF "MP_StoppCykel" THEN
        stoppad := TRUE;
    END_IF;
ELSIF "MP_StartCykel" THEN
    kor := TRUE;
    stoppad := FALSE;
END_IF;
klar := NOT larm AND NOT kor AND "MP_DriftmodeAuto";

"+TRP1-TA21000 Fram" := kor;

// Ljuspelaren
"Ljuspelare_Rod" := larm AND (blink OR NOT okvitterat);
"Ljuspelare_Gul" := varning AND NOT larm;
"Ljuspelare_Gron" := NOT larm AND (kor OR (blink AND (klar OR NOT "MP_DriftmodeAuto")));

// Lamporna i manöverpanelen
"MP_StartCykel_Lampa" := kor OR (klar AND blink);
"MP_StoppCykel_Lampa" := stoppad;
"MP_AterstallLarm_Lampa" := larm AND (blink OR NOT okvitterat);
`,
    },
    {
      title: '6. Transportör 2: celler från Robot 4 och 5 till Robot 2',
      code: `// Exempel 6: Transportör 2 (+TRP2) för sig, som en egen station.
// Robot 4 och 5 lägger varannan cell på Inmatning 2. Bandet går hela tiden
// och cellerna köar mot stoppen (ackumulerande bana).
//
//   Simulering 4   OCV Measurement (cellens tomgångsspänning mäts): stopp,
//                  fixera cellen, piggar ner, grön lampa i ljustornet,
//                  piggar upp, släpp cellen
//   Simulering 5   Plasma Cleaning: plasmalampan lyser medan cellen
//                  påverkar givaren
//   Utmatning 2    cellen längst fram indexeras och Robot 2 plockar den.
//                  När den är tagen släpps nästa fram, och så vidare.
//
// Cylindrarna är dubbelverkande: FRÅN-ventilen öppnar, TILL-ventilen
// stänger, och givarna FRÅN och TILL visar ändlägena. Utan signal står
// cylindern kvar där den är.
//
// Separeringen håller nästa cell medan cellen framför arbetas med:
//   cell 1 vid stoppet/indexeringen, cell 2 bakom, separeringen håller den.
// Se Givarlayout Transportör 2 på HMI:n.
//
// Starta: TILL UTGÅNGSLÄGE (fixeringarna och piggarna FRÅN, robotarna
// hem), och när den vita lampan lyser fast: START CYKEL.

VAR
    kor : BOOL;
    stoppa : BOOL;        // STOPP CYKEL är tryckt: gör färdigt och stanna
    stoppad : BOOL;
    hallen : BOOL;        // stoppad med HÅLL CYKEL
    redo : BOOL;
    starta : BOOL;
    hemkor : BOOL;        // TILL UTGÅNGSLÄGE: körning till utgångsläge pågår
    utg : BOOL;           // allt står i utgångsläge, cykeln kan startas
    iHem : BOOL;
    blink : BOOL;
    tBlink : TON;
    sS4, sUt : INT := 0;
    tTest : TON;          // spänningskontrollen: piggarna nere så här länge
END_VAR

// Manöverpanelen, som i exempel 4.
redo := "+UC101-SG8200" AND NOT "+UC1-QA6250 Återkoppling" AND "MP_DriftmodeAuto"
    AND NOT "HMI_LarmFinns";
// Utgångsläge, som i exempel 4: fixeringarna och piggarna FRÅN, bandet
// stilla och Robot 2, 4 och 5 i hemposition.
iHem := "+TRP2-BG15123" AND "+TRP2-BG15124" AND "+TRP2-BG15126" AND "+TRP2-BG16121" AND "+TRP2-BG16122"
    AND "+ROB2 Hemma" AND "+ROB4 Hemma" AND "+ROB5 Hemma" AND NOT "+TRP2-TA22000 Igång";
IF "MP_TillUtgangslage" AND redo AND NOT kor THEN
    hemkor := TRUE;
    utg := FALSE;
    hallen := FALSE;
END_IF;
IF hemkor AND iHem THEN
    hemkor := FALSE;
    utg := TRUE;
END_IF;
IF NOT redo THEN
    hemkor := FALSE;
    utg := FALSE;
    hallen := FALSE;
END_IF;

IF "MP_HallCykel" OR NOT redo THEN
    kor := FALSE;
    stoppa := FALSE;
    IF "MP_HallCykel" AND redo THEN
        hallen := TRUE;
    END_IF;
ELSIF "MP_StoppCykel" AND kor THEN
    stoppa := TRUE;
ELSIF "MP_StartCykel" AND (utg OR hallen) THEN
    kor := TRUE;
    utg := FALSE;
    stoppa := FALSE;
    stoppad := FALSE;
    hallen := FALSE;
END_IF;
IF stoppa AND sS4 = 0 AND sUt = 0 THEN
    kor := FALSE;
    stoppa := FALSE;
    stoppad := TRUE;
END_IF;
starta := kor AND NOT stoppa;

tBlink(IN := NOT tBlink.Q, PT := T#500ms);
IF tBlink.Q THEN
    blink := NOT blink;
END_IF;
IF hemkor THEN
    sS4 := 0;
    sUt := 0;
END_IF;

// ---- Simulering 4 spänningskontroll ----
// Stoppet står TILL och väntar på nästa cell.
CASE sS4 OF
    0:  IF "+TRP2-BG15200" AND "+TRP2-BG15131" AND starta THEN sS4 := 10; END_IF;   // cell vid stoppet
    10: IF "+TRP2-BG15133" AND "+TRP2-BG15134" AND kor THEN sS4 := 20; END_IF;     // fixerad
    20: IF "+TRP2-BG15136" AND kor THEN sS4 := 30; END_IF;                         // piggarna nere
    30: IF tTest.Q AND kor THEN sS4 := 40; END_IF;                                 // test klart
    40: IF "+TRP2-BG15126" AND kor THEN sS4 := 50; END_IF;                         // piggarna uppe
    50: IF "+TRP2-BG15123" AND "+TRP2-BG15124" AND kor THEN sS4 := 60; END_IF;     // fixeringen släppt
    60: IF NOT "+TRP2-BG15200" AND kor THEN sS4 := 70; END_IF;                     // cellen har lämnat
    70: IF "+TRP2-BG15131" AND kor THEN sS4 := 80; END_IF;                         // stoppet TILL igen
    80: IF "+TRP2-BG15321" AND "+TRP2-BG15322" AND kor THEN sS4 := 0; END_IF;     // separeringen öppen
END_CASE;
tTest(IN := sS4 = 30 AND kor, PT := T#1s);
"+TRP2-MB15130" := kor AND (sS4 = 0 OR sS4 = 70);      // stopp TILL
"+TRP2-MB15120" := sS4 = 60;                           // stopp FRÅN: släpp cellen
"+TRP2-MB15330" := sS4 = 10;                           // separering TILL: håll nästa cell
"+TRP2-MB15320" := sS4 = 80;                           // separering FRÅN: släpp fram nästa
"+TRP2-MB15132" := sS4 = 10;                           // fixera cellen
"+TRP2-MB15122" := sS4 = 50 OR hemkor;
"+TRP2-MB15135" := sS4 = 20;                           // piggarna ner
"+TRP2-MB15125" := sS4 = 40 OR hemkor;                 // piggarna upp
"+TRP2-PF15500 Grön" := sS4 = 30;                      // testet visas med lampan

// ---- Simulering 5 plasma ----
"+UC1-KF12" := "+TRP2-BG15600";

// ---- Utmatning 2: cellen längst fram till Robot 2 ----
CASE sUt OF
    0:  IF "+TRP2-BG16200" AND starta THEN sUt := 10; END_IF;                       // cell framme vid änden
    10: IF "+TRP2-BG16131" AND "+TRP2-BG16132" AND "+TRP2-BG16134" AND kor THEN sUt := 20; END_IF;   // fixerad, stoppet TILL
    20: IF NOT "+TRP2-BG16300" AND kor THEN sUt := 30; END_IF;                      // Robot 2 har tagit den
    30: IF "+TRP2-BG16121" AND "+TRP2-BG16122" AND kor THEN sUt := 40; END_IF;     // indexeringen FRÅN
    40: IF "+TRP2-BG16124" AND "+TRP2-BG16126" AND "+TRP2-BG16127" AND kor THEN sUt := 0; END_IF;   // stopp och separering öppna
END_CASE;
"+TRP2-MB16130" := sUt = 10;                           // indexering TILL: fixera cellen
"+TRP2-MB16133" := sUt = 10;                           // stopp TILL: håll cell 2
"+TRP2-MB16135" := sUt = 10;                           // separering TILL: håll cell 3
"+TRP2-MB16120" := sUt = 30 OR hemkor;
"+TRP2-MB16123" := sUt = 40;                           // släpp fram nästa cell
"+TRP2-MB16125" := sUt = 40;
"+ROB2 Kör" := sUt = 20 AND kor;                       // Robot 2 får plocka cellen

// ---- Bandet och robotarna ----
"+TRP2-TA22000 Fram" := kor AND NOT hallen AND redo;
"+ROB4 Kör" := kor;
"+ROB5 Kör" := kor;
"+ROB2 Hem" := hemkor;
"+ROB4 Hem" := hemkor;
"+ROB5 Hem" := hemkor;

"MP_AterstallLarm_Lampa" := ("HMI_LarmOkvitterat" AND blink) OR ("HMI_LarmFinns" AND NOT "HMI_LarmOkvitterat");
"Ljuspelare_Rod" := "MP_AterstallLarm_Lampa";
"Ljuspelare_Gron" := NOT "HMI_LarmFinns" AND (kor OR (((utg OR hallen) AND redo OR NOT "MP_DriftmodeAuto") AND blink));
"MP_StartCykel_Lampa" := kor OR ((utg OR hallen) AND redo AND blink);
"MP_TillUtgangslage_Lampa" := (hemkor AND blink) OR utg;
"MP_StoppCykel_Lampa" := (stoppa AND blink) OR stoppad;
"MP_HallCykel_Lampa" := hallen;
`,
    },
    {
      // Finns i PLC:n när simulatorn startar, som i cellen där det alltid
      // finns ett program. Då går det att logga in och sätta MASKIN TILL.
      title: 'Grundprogram (inladdat när simulatorn startar)',
      base: true,
      code: `// Grundprogram. Det här programmet finns i PLC:n när simulatorn startar,
// så att det går att logga in och sätta MASKIN TILL, som i cellen där
// det alltid finns ett program. Det styr inga rörelser, bara lamporna.
// Välj sedan ett exempel (till exempel 4) och tryck Ladda ner till PLC.
//
//   ÅTERSTÄLLNING LARM och röd ljuspelare: blinkar = okvitterat larm,
//                                          fast = kvitterat larm kvar
//   Grön ljuspelare: blinkar i DRIFTMODE MAN (handkörning). Grundprogrammet
//                    har ingen automatikcykel, så maskinen är aldrig
//                    klar för autostart och grönt blinkar inte i AUTO.

VAR
    blink : BOOL;
    tBlink : TON;
END_VAR

tBlink(IN := NOT tBlink.Q, PT := T#500ms);
IF tBlink.Q THEN
    blink := NOT blink;
END_IF;

"MP_AterstallLarm_Lampa" := ("HMI_LarmOkvitterat" AND blink) OR ("HMI_LarmFinns" AND NOT "HMI_LarmOkvitterat");
"Ljuspelare_Rod" := "MP_AterstallLarm_Lampa";
"Ljuspelare_Gron" := NOT "HMI_LarmFinns" AND NOT "MP_DriftmodeAuto" AND blink;
`,
    },
    {
      title: 'Tomt program',
      code: `// Skriv ditt eget program här.
// Taggarna (namn och adress) finns i bevakningstabellen och på ritningen.
// EPLAN-namn skrivs inom citattecken, till exempel:
//   "+TRP1-TA21000 Fram" := "MP_StartCykel";

VAR
    // kor : BOOL;
END_VAR

`,
    },
  ];

  root.EXAMPLES = EXAMPLES;
  if (typeof module !== 'undefined') module.exports = EXAMPLES;
})(typeof window !== 'undefined' ? window : globalThis);

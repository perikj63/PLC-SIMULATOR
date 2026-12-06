// ST-grunder, LAD-grunder och IL-grunder: samma styrlogik visad på flera språk
// bredvid varandra. Eleven trycker på knapparna och ser alla bilderna lysa samtidigt.
// Varje exempel är en lista med nätverk som körs uppifrån och ned i varje
// PLC-cykel, precis som ST-raderna.
// Vilken sida det är står i <body data-sida="st|lad|il">. Exemplen är desamma,
// men texterna och vilka språk som visas skiljer sig (se SIDOR och RUTOR nedanför).
(function () {
  'use strict';
  const { el, st } = window.LAR;
  const SIDA = document.body.dataset.sida || 'st';

  // Uttryck: V = variabel, N = NOT variabel, A = AND, O = OR, C = jämför tal.
  const V = (n) => ({ t: 'v', n });
  const N = (n) => ({ t: 'n', n });
  const A = (...k) => ({ t: 'and', k });
  const O = (...k) => ({ t: 'or', k });
  const C = (n, val) => ({ t: 'c', n, val });

  // Tagglistan: adresserna som namnen har i PLC:n. Visas med knappen Visa adresser.
  const ADR = {
    Knapp: '%I0.0', KnappA: '%I0.1', KnappB: '%I0.2', Start: '%I0.3', Stopp: '%I0.4',
    Skydd: '%I0.5', TryckOK: '%I0.6', Givare: '%I0.7',
    PalIn: '%I1.0', PalUt: '%I1.1', Nollst: '%I1.2',
    Lampa: '%Q0.0', Motor: '%Q0.1', Varning: '%Q0.2', Klar: '%Q0.3', Full: '%Q0.4', Tom: '%Q0.5',
    steg: '%MW10',
  };
  let visaAdr = false;

  function truth(e, env) {
    if (e.t === 'v') return !!env[e.n];
    if (e.t === 'n') return !env[e.n];
    if (e.t === 'c') return env[e.n] === e.val;
    if (e.t === 'and') return e.k.every((k) => truth(k, env));
    return e.k.some((k) => truth(k, env));
  }

  const EXEMPEL = [
    {
      titel: '1. En rad: det här styr det där',
      text: 'Den enklaste ST-raden. Till vänster om <code>:=</code> står det som styrs. Till höger står villkoret.',
      say: 'Läs så här: <b>Lampa blir samma som Knapp.</b>',
      inputs: [{ n: 'Knapp' }], outputs: ['Lampa'],
      nets: [{ cond: V('Knapp'), out: 'Lampa' }],
      st: ['Lampa := Knapp;'],
      lad: 'En kontakt och en spole. Kontakten är villkoret, spolen är det som styrs.',
      fbd: 'Signalen går rakt in i en tilldelning (=).',
      stn: 'Till vänster: spolen. Till höger: kontakten. Semikolon avslutar raden.',
    },
    {
      titel: '2. AND: båda måste vara 1',
      text: 'Motorn får bara gå när någon trycker Start <b>och</b> skyddet är stängt.',
      say: 'Läs så här: <b>Motor blir 1 när Start OCH Skydd är 1.</b>',
      inputs: [{ n: 'Start' }, { n: 'Skydd' }], outputs: ['Motor'],
      nets: [{ cond: A(V('Start'), V('Skydd')), out: 'Motor' }],
      st: ['Motor := Start AND Skydd;'],
      lad: 'Kontakterna sitter efter varandra, i serie. Båda måste leda.',
      fbd: 'Ett &-block. Utgången blir 1 först när alla ingångar är 1.',
      stn: 'Ordet AND mellan de två signalerna.',
    },
    {
      titel: '3. OR: det räcker med en',
      text: 'Lampan ska gå att tända från två olika knappar.',
      say: 'Läs så här: <b>Lampa blir 1 när KnappA ELLER KnappB är 1.</b>',
      inputs: [{ n: 'KnappA' }, { n: 'KnappB' }], outputs: ['Lampa'],
      nets: [{ cond: O(V('KnappA'), V('KnappB')), out: 'Lampa' }],
      st: ['Lampa := KnappA OR KnappB;'],
      lad: 'Kontakterna sitter bredvid varandra, parallellt. Strömmen kan gå två vägar.',
      fbd: 'Ett ≥1-block. Det räcker att minst en ingång är 1.',
      stn: 'Ordet OR mellan de två signalerna.',
    },
    {
      titel: '4. NOT: tvärtom',
      text: 'Varningslampan ska lysa när trycket <b>inte</b> är OK.',
      say: 'Läs så här: <b>Varning blir 1 när TryckOK INTE är 1.</b>',
      inputs: [{ n: 'TryckOK' }], outputs: ['Varning'],
      nets: [{ cond: N('TryckOK'), out: 'Varning' }],
      st: ['Varning := NOT TryckOK;'],
      lad: 'En brytande kontakt, den med snedstreck. Den leder när signalen är 0.',
      fbd: 'En liten ring på ingången vänder på signalen.',
      stn: 'Ordet NOT framför signalen.',
    },
    {
      titel: '5. Parenteser och självhållning',
      text: 'Start och Stopp är knappar som fjädrar tillbaka. Motorn ska fortsätta gå när du släpper Start. Därför står Motor också till höger: det är värdet från förra varvet i PLC:n.',
      say: 'Läs så här: <b>Motor blir 1 när (Start ELLER Motor redan går) OCH INTE Stopp.</b> Parentesen räknas först, som i matten.',
      inputs: [{ n: 'Start', mom: true }, { n: 'Stopp', mom: true }], outputs: ['Motor'],
      nets: [{ cond: A(O(V('Start'), V('Motor')), N('Stopp')), out: 'Motor' }],
      st: ['Motor := (Start OR Motor)', '         AND NOT Stopp;'],
      lad: 'Motorns egen kontakt sitter parallellt med Start och håller kvar strömmen.',
      fbd: 'Utgången Motor går tillbaka in i ≥1-blocket.',
      stn: 'Utan parentesen räknas AND före OR, och då fungerar inte Stopp.',
    },
    {
      titel: '6. IF: gör något bara när villkoret är 1',
      text: 'Samma motor, skriven med IF. När villkoret är 0 händer ingenting, och Motor behåller sitt värde. Det är så programmet minns.',
      say: 'Läs så här: <b>OM Start, sätt Motor till 1. OM Stopp, sätt Motor till 0.</b> Håller du in båda vinner den sista raden.',
      inputs: [{ n: 'Start', mom: true }, { n: 'Stopp', mom: true }], outputs: ['Motor'],
      nets: [{ cond: V('Start'), out: 'Motor', kind: 'S' }, { cond: V('Stopp'), out: 'Motor', kind: 'R' }],
      st: ['IF Start THEN', '    Motor := TRUE;', 'END_IF;', 'IF Stopp THEN', '    Motor := FALSE;', 'END_IF;'],
      lad: 'S-spolen sätter Motor till 1, R-spolen återställer den till 0.',
      fbd: 'Samma sak med S och R i stället för =.',
      stn: 'Varje IF avslutas med END_IF. TRUE är 1 och FALSE är 0.',
    },
    {
      titel: '7. Timer: vänta en stund',
      text: 'Lampan ska tändas först när givaren har varit påverkad i två sekunder. Släpper givaren innan dess börjar tiden om.',
      say: 'Läs så här: <b>Timern tVanta räknar medan Givare är 1. Lampa blir 1 när tiden har gått ut.</b>',
      inputs: [{ n: 'Givare' }], outputs: ['Lampa'],
      nets: [{ cond: V('Givare'), ton: { n: 'tVanta', pt: 2 }, out: 'Lampa' }],
      st: ['tVanta(IN := Givare, PT := T#2s);', 'Lampa := tVanta.Q;'],
      lad: 'TON-blocket sitter i nätverket. Q blir 1 när tiden PT har gått.',
      fbd: 'Samma block. IN startar tiden, ET visar hur långt den har kommit.',
      stn: 'Första raden kör timern. tVanta.Q är timerns utgång. T#2s betyder 2 sekunder.',
    },
    {
      titel: 'TOF: fortsätt en stund efteråt',
      text: 'Bandet ska gå medan givaren känner paletten, och tre sekunder till efter att paletten har passerat, så att den hinner fram. Det kallas frånslagsfördröjning.',
      say: 'Läs så här: <b>tEfter.Q blir 1 direkt när Givare blir 1. När Givare blir 0 börjar tiden, och Q blir 0 först efter 3 sekunder.</b>',
      inputs: [{ n: 'Givare' }], outputs: ['Motor'],
      nets: [{ cond: V('Givare'), ton: { n: 'tEfter', pt: 3, typ: 'TOF' }, out: 'Motor' }],
      st: ['tEfter(IN := Givare, PT := T#3s);', 'Motor := tEfter.Q;'],
      lad: 'TOF släpper igenom strömmen direkt och håller kvar den i tiden PT efter att IN har blivit 0.',
      fbd: 'Samma block. ET börjar räkna när IN går från 1 till 0.',
      stn: 'Skrivs precis som TON, men med en TOF. Blir Givare 1 igen innan tiden har gått börjar den om.',
    },
    {
      titel: 'Räknare CTUD: räkna upp och ner',
      text: 'Paletter kör in på en buffertbana. Givaren vid inloppet räknar upp och givaren vid utloppet räknar ner. Banan är full vid 5 paletter och tom vid 0. Nollst sätter räknaren till 0.',
      say: 'Läs så här: <b>varje gång PalIn går från 0 till 1 ökar CV med 1. Varje gång PalUt går från 0 till 1 minskar CV med 1.</b> Full blir 1 när CV är minst PV, och Tom när CV är 0.',
      inputs: [{ n: 'PalIn', mom: true }, { n: 'PalUt', mom: true }, { n: 'Nollst', mom: true }], outputs: ['Full', 'Tom'],
      tal: ['cPal.CV'],
      nets: [{ ctud: { n: 'cPal', pv: 5, cu: 'PalIn', cd: 'PalUt', r: 'Nollst', qu: 'Full', qd: 'Tom' } }],
      st: ['cPal(CU := PalIn, CD := PalUt,', '     R := Nollst, PV := 5);', 'Full := cPal.QU;', 'Tom  := cPal.QD;'],
      lad: 'Räknaren ökar bara när CU går från 0 till 1, inte hela tiden knappen hålls in. Det kallas positiv flank.',
      fbd: 'QU blir 1 när CV ≥ PV. QD blir 1 när CV ≤ 0. R nollställer CV.',
      stn: 'cPal.CV är räknarens värde, ett heltal (INT). Räkna ner under 0 och se vad som händer.',
    },
    {
      titel: '8. Jämföra tal: = är inte :=',
      text: 'Variabeln <code>steg</code> är ett tal som säger var i en sekvens maskinen är. Motorn ska gå i steg 10 och lampan lysa i steg 20.',
      say: 'Läs så här: <b>Motor blir 1 när steg är lika med 10.</b> Ett ensamt <code>=</code> jämför. <code>:=</code> tilldelar.',
      inputs: [{ n: 'steg', num: [0, 10, 20] }], outputs: ['Motor', 'Klar'],
      nets: [{ cond: C('steg', 10), out: 'Motor' }, { cond: C('steg', 20), out: 'Klar' }],
      st: ['Motor := steg = 10;', 'Klar  := steg = 20;'],
      lad: 'En jämförelse fungerar som en kontakt: den leder när talen är lika.',
      fbd: 'Ett ==-block jämför de två talen.',
      stn: 'Så styrs utgångarna i program 4. Se sidan Sekvens.',
    },
  ];

  // Bara på IL-sidan: där behövs parentes, eftersom IL räknar raderna i tur och ordning.
  const PARENTES = {
    bara: 'il',
    inputs: [{ n: 'Start' }, { n: 'Skydd' }, { n: 'KnappA' }, { n: 'KnappB' }], outputs: ['Motor'],
    nets: [{ cond: O(A(V('Start'), V('Skydd')), A(V('KnappA'), V('KnappB'))), out: 'Motor' }],
    st: ['Motor := (Start AND Skydd)', '      OR (KnappA AND KnappB);'],
    lad: 'Två grenar parallellt, med två kontakter i serie på varje gren.',
    fbd: 'Två &-block som går in i ett ≥1-block.',
    stn: 'I ST skriver du parenteserna som i matten.',
  };

  // Texterna på LAD- och IL-sidan, i samma ordning som EXEMPEL. Det som står här
  // ersätter texten från ST-sidan. il är programmet i Instruction List:
  // instruktion, operand och en kommentar inom (* *).
  const SIDOR = {
    lad: [
      {
        titel: '1. En kontakt och en spole',
        text: 'Den enklaste stegen. Strömmen kommer från den vänstra skenan, går genom kontakten och fram till spolen.',
        say: 'Följ strömmen: <b>när Knapp är 1 sluter kontakten, och spolen Lampa får ström.</b>',
        lad: 'Den slutande kontakten –| |– leder när signalen är 1. Spolen –( )– blir 1 när strömmen kommer fram.',
        stn: 'Samma rad i ST. Spolen står till vänster och kontakten till höger.',
      },
      {
        titel: '2. Seriekoppling: båda måste leda',
        text: 'Motorn får bara gå när någon trycker Start <b>och</b> skyddet är stängt. Kontakterna sitter efter varandra på samma ledning.',
        say: 'Följ strömmen: <b>den kommer bara fram om både Start och Skydd leder.</b>',
        lad: 'Två kontakter i serie. Strömmen stannar vid den första kontakten som är öppen.',
        stn: 'En seriekoppling skrivs AND i ST.',
      },
      {
        titel: '3. Parallellkoppling: det räcker med en',
        text: 'Lampan ska gå att tända från två knappar. Kontakterna sitter på varsin gren.',
        say: 'Följ strömmen: <b>det räcker att en av grenarna leder.</b>',
        lad: 'Grenarna delar sig efter skenan och går ihop igen före spolen.',
        stn: 'En parallellkoppling skrivs OR i ST.',
      },
      {
        titel: '4. Brytande kontakt',
        text: 'Varningslampan ska lysa när trycket <b>inte</b> är OK. En brytande kontakt leder när signalen är 0.',
        say: 'Läs så här: <b>kontakten med snedstreck leder när TryckOK är 0.</b> Tänk på snedstrecket som ”inte”.',
        lad: 'Den brytande kontakten –|/|– har ett snedstreck. Den släpper igenom strömmen när signalen är 0.',
        stn: 'En brytande kontakt skrivs NOT i ST.',
      },
      {
        titel: '5. Självhållning',
        text: 'Start och Stopp är knappar som fjädrar tillbaka. Motorn ska fortsätta gå när du släpper Start. Därför sitter en kontakt från Motor parallellt med Start: den håller kvar strömmen.',
        say: 'Prova: <b>tryck Start, så blir Motor 1 och håller sig själv. Tryck Stopp, så bryts strömmen.</b>',
        lad: 'Kontakten Motor läser spolens värde från förra varvet i PLC:n. Det kallas självhållning.',
        stn: 'I ST behövs parentesen. Annars räknas AND före OR, och då fungerar inte Stopp.',
      },
      {
        titel: '6. S och R: sätt och återställ',
        text: 'En S-spole sätter Motor till 1, och Motor stannar på 1 även när Start släpps. En R-spole återställer Motor till 0.',
        say: 'Läs så här: <b>Start sätter Motor. Stopp återställer Motor.</b> Håller du in båda vinner nätverket längst ned.',
        lad: 'S och R behöver ingen självhållning. De minns värdet själva.',
        stn: 'I ST blir S och R två IF-satser.',
      },
      {
        titel: '7. Timer: vänta en stund',
        text: 'Lampan ska tändas först när givaren har varit påverkad i två sekunder. Släpper givaren innan dess börjar tiden om.',
        say: 'Läs så här: <b>timern tVanta räknar medan strömmen kommer fram. Efter 2 sekunder går strömmen vidare till Lampa.</b>',
        lad: 'TON-blocket sitter mitt i stegen. IN startar tiden, Q blir 1 när tiden PT har gått.',
        stn: 'I ST anropas timern på en egen rad. tVanta.Q är timerns utgång.',
      },
      {
        titel: 'TOF: fortsätt en stund efteråt',
        say: 'Följ strömmen: <b>den går fram till Motor direkt när Givare sluter. När Givare öppnar håller TOF kvar strömmen i 3 sekunder.</b>',
        lad: 'TOF sitter i stegen precis som TON. Skillnaden är när tiden räknas: efter att IN har blivit 0.',
        stn: 'I ST skrivs TOF precis som TON.',
      },
      {
        titel: 'Räknare CTUD: räkna upp och ner',
        say: 'Prova: <b>tryck PalIn fem gånger, så blir Full 1. Tryck PalUt, så räknar den ner.</b> Att hålla in knappen räknar bara en gång.',
        lad: 'Räknarblocket har tre ingångar med var sin kontakt: CU räknar upp, CD räknar ner och R nollställer. QU och QD styr var sin spole.',
        stn: 'I ST anropas räknaren på en egen rad, och QU och QD läses som vanliga signaler.',
      },
      {
        titel: '8. Jämföra tal',
        text: 'Variabeln <code>steg</code> är ett tal som säger var i en sekvens maskinen är. Motorn ska gå i steg 10 och lampan lysa i steg 20.',
        say: 'Läs så här: <b>rutan steg = 10 leder när steg är lika med 10.</b>',
        lad: 'En jämförelse fungerar som en kontakt: den leder när talen är lika.',
        stn: 'Så styrs utgångarna i program 4. Se sidan Sekvens.',
      },
    ],
    il: [
      {
        titel: '1. LD och ST: hämta och lämna',
        text: 'IL är en lista med instruktioner, en per rad. PLC:n har ett minne som heter <b>ackumulatorn</b>. <code>LD</code> hämtar ett värde till ackumulatorn och <code>ST</code> lämnar värdet i en variabel.',
        say: 'Läs så här: <b>hämta Knapp, lämna värdet i Lampa.</b> Kolumnen Ackumulator visar vad ackumulatorn innehåller efter varje rad.',
        il: ['LD   Knapp   (* hämta Knapp *)', 'ST   Lampa   (* lämna i Lampa *)'],
        iln: 'LD kommer från engelskans load och ST från store.',
      },
      {
        titel: '2. AND: båda måste vara 1',
        text: 'Motorn får bara gå när någon trycker Start <b>och</b> skyddet är stängt. <code>AND</code> räknar ihop ackumulatorn med en ny signal.',
        say: 'Läs så här: <b>hämta Start, OCH med Skydd, lämna i Motor.</b>',
        il: ['LD   Start   (* hämta Start *)', 'AND  Skydd   (* och Skydd *)', 'ST   Motor   (* lämna i Motor *)'],
        iln: 'Ackumulatorn blir 1 efter AND bara om både ackumulatorn och Skydd var 1.',
      },
      {
        titel: '3. OR: det räcker med en',
        text: 'Lampan ska gå att tända från två olika knappar.',
        say: 'Läs så här: <b>hämta KnappA, ELLER med KnappB, lämna i Lampa.</b>',
        il: ['LD   KnappA  (* hämta KnappA *)', 'OR   KnappB  (* eller KnappB *)', 'ST   Lampa   (* lämna i Lampa *)'],
        iln: 'Ackumulatorn blir 1 efter OR om ackumulatorn eller KnappB var 1.',
      },
      {
        titel: '4. N: tvärtom',
        text: 'Varningslampan ska lysa när trycket <b>inte</b> är OK. Ett N i slutet av instruktionen vänder på signalen.',
        say: 'Läs så här: <b>hämta INTE TryckOK, lämna i Varning.</b>',
        il: ['LDN  TryckOK (* hämta tvärtom *)', 'ST   Varning (* lämna i Varning *)'],
        iln: 'Samma N finns på fler instruktioner: LDN, ANDN och ORN.',
      },
      {
        titel: '5. Självhållning: en rad i taget',
        text: 'Start och Stopp är knappar som fjädrar tillbaka. Motorn ska fortsätta gå när du släpper Start. IL räknar raderna i den ordning de står, uppifrån och ned.',
        say: 'Läs så här: <b>hämta Start, ELLER Motor, OCH INTE Stopp, lämna i Motor.</b>',
        il: ['LD   Start   (* hämta Start *)', 'OR   Motor   (* eller Motor *)', 'ANDN Stopp   (* och inte Stopp *)', 'ST   Motor   (* lämna i Motor *)'],
        iln: 'OR räknas före ANDN eftersom den raden står först. I ST behövs en parentes för samma sak.',
      },
      {
        titel: '6. S och R: sätt och återställ',
        text: '<code>S</code> sätter variabeln till 1 och <code>R</code> återställer den till 0, men bara när ackumulatorn är 1. När ackumulatorn är 0 händer ingenting.',
        say: 'Läs så här: <b>hämta Start, sätt Motor. Hämta Stopp, återställ Motor.</b> Håller du in båda vinner raden längst ned.',
        il: ['LD   Start   (* hämta Start *)', 'S    Motor   (* sätt Motor *)', 'LD   Stopp   (* hämta Stopp *)', 'R    Motor   (* återställ Motor *)'],
        iln: 'Ett nytt LD börjar en ny räkning. Det gamla värdet i ackumulatorn försvinner.',
      },
      {
        titel: '7. CAL: anropa en timer',
        text: 'Lampan ska tändas först när givaren har varit påverkad i två sekunder. Ett funktionsblock, som timern TON, anropas med <code>CAL</code>.',
        say: 'Läs så här: <b>kör timern med Givare som IN. Hämta timerns utgång Q, lämna i Lampa.</b>',
        il: ['CAL  tVanta(IN := Givare, PT := T#2s)', 'LD   tVanta.Q (* hämta timerns utgång *)', 'ST   Lampa    (* lämna i Lampa *)'],
        iln: 'CAL ändrar inte ackumulatorn, därför är rutan tom på den raden.',
      },
      {
        titel: 'CAL: TOF, fortsätt en stund efteråt',
        say: 'Läs så här: <b>kör timern TOF med Givare som IN. Hämta Q, lämna i Motor.</b> Q är 1 medan Givare är 1 och 3 sekunder efteråt.',
        il: ['CAL  tEfter(IN := Givare, PT := T#3s)', 'LD   tEfter.Q (* hämta timerns utgång *)', 'ST   Motor    (* lämna i Motor *)'],
        iln: 'Samma rader som för TON. Bara blocktypen skiljer.',
      },
      {
        titel: 'CAL: räknare CTUD',
        say: 'Läs så här: <b>kör räknaren. Hämta QU, lämna i Full. Hämta QD, lämna i Tom.</b> Tryck PalIn och PalUt och se CV ändras.',
        il: ['CAL  cPal(', '       CU := PalIn,', '       CD := PalUt,', '       R  := Nollst,', '       PV := 5)', 'LD   cPal.QU  (* full? *)', 'ST   Full', 'LD   cPal.QD  (* tom? *)', 'ST   Tom'],
        iln: 'Ett långt anrop får delas på flera rader. CAL ändrar inte ackumulatorn.',
      },
      {
        titel: '8. EQ: jämföra tal',
        text: 'Variabeln <code>steg</code> är ett tal som säger var i en sekvens maskinen är. Motorn ska gå i steg 10 och lampan lysa i steg 20. Ackumulatorn kan också innehålla ett tal.',
        say: 'Läs så här: <b>hämta steg, är det lika med 10? Lämna svaret i Motor.</b>',
        il: ['LD   steg    (* hämta talet *)', 'EQ   10      (* lika med 10? *)', 'ST   Motor   (* lämna svaret *)', 'LD   steg', 'EQ   20', 'ST   Klar'],
        iln: 'Efter LD steg innehåller ackumulatorn talet. EQ gör om det till 1 eller 0.',
      },
      {
        titel: '9. Parentes: OR( … )',
        text: 'Motorn kan startas på två sätt: med Start när skyddet är stängt, eller med tvåhandsstart, KnappA och KnappB samtidigt. Här behövs en parentes. Utan den skulle AND KnappB räknas på allt som står ovanför.',
        say: 'Läs så här: <b>OR( sparar ackumulatorn och börjar räkna en ny del. ) räknar ihop delarna med OR.</b>',
        il: ['LD   Start   (* hämta Start *)', 'AND  Skydd   (* och Skydd *)', 'OR(  KnappA  (* spara, börja ny del *)', 'AND  KnappB  (* och KnappB *)', ')            (* räkna ihop med OR *)', 'ST   Motor   (* lämna i Motor *)'],
        iln: 'Inne i parentesen har ackumulatorn sitt eget värde. Det sparade värdet visas inte.',
      },
    ],
  };

  // Vilka språk varje sida visar, i ordning från vänster.
  const RUTOR = { st: ['lad', 'fbd', 'st'], lad: ['lad', 'st'], il: ['il', 'lad', 'st'] }[SIDA] || ['lad', 'fbd', 'st'];
  const LISTA = [...EXEMPEL, PARENTES]
    .filter((ex) => !ex.bara || ex.bara === SIDA)
    .map((ex, i) => {
      const m = Object.assign({}, ex, (SIDOR[SIDA] || [])[i] || {});
      m.titel = `${i + 1}. ${m.titel.replace(/^\d+\.\s*/, '')}`;    // numreras i den ordning de visas
      return m;
    });

  // ---- IL ----
  // Delar en IL-rad i instruktion, operand och kommentar.
  function ilDela(rad) {
    // En rad som börjar med mellanslag fortsätter anropet på raden ovanför.
    if (/^\s/.test(rad)) return { op: '', arg: rad.trim(), cm: '' };
    const k = rad.indexOf('(*');
    const kod = (k >= 0 ? rad.slice(0, k) : rad).trim();
    const cm = k >= 0 ? rad.slice(k).trim() : '';
    const m = /^(\S+)\s*(.*)$/.exec(kod) || ['', '', ''];
    return { op: m[1], arg: m[2].trim(), cm };
  }
  // Räknar ut ackumulatorn efter varje rad, med variablernas värden just nu.
  // null betyder att raden inte ändrar ackumulatorn och att rutan ska vara tom.
  function ilKör(rader, env) {
    let cr = false;
    const stack = [], res = [];
    const val = (a) => (/^-?\d+$/.test(a) ? Number(a) : a === 'TRUE' ? true : a === 'FALSE' ? false : env[a]);
    const ihop = (op, a, b) => (op === 'AND' ? !!a && !!b : op === 'ANDN' ? !!a && !b : op === 'OR' ? !!a || !!b : !!a || !b);
    for (const rad of rader) {
      const { op, arg } = ilDela(rad);
      let visa = true;
      if (op === 'LD') cr = val(arg);
      else if (op === 'LDN') cr = !val(arg);
      else if (['AND', 'ANDN', 'OR', 'ORN'].includes(op)) cr = ihop(op, cr, val(arg));
      else if (/^(AND|ANDN|OR|ORN)\($/.test(op)) { stack.push({ op: op.slice(0, -1), cr }); cr = val(arg); }
      else if (op === ')') { const s = stack.pop(); if (s) cr = ihop(s.op, s.cr, cr); }
      else if (op === 'EQ') cr = cr === val(arg);
      else if (op === 'CAL' || op === '') visa = false;
      res.push(visa ? cr : null);                        // ST, S och R lämnar ackumulatorn som den är
    }
    return res;
  }
  const escH = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function ilHtml(rader, env) {
    const akku = ilKör(rader, env);
    const rows = rader.map((rad, i) => {
      const { op, arg, cm } = ilDela(rad), a = akku[i];
      const txt = a === null ? '' : typeof a === 'number' ? String(a) : a ? '1' : '0';
      const cls = a === true ? ' on' : a === null ? ' tom' : '';
      return `<tr><td class="op">${escH(op)}</td><td class="arg">${st(arg, env)}</td><td><span class="akku${cls}">${txt}</span></td><td class="cm">${escH(cm)}</td></tr>`;
    });
    return '<tr><th>Instruktion</th><th>Operand</th><th>Ackumulator</th><th></th></tr>' + rows.join('');
  }

  // ---- Ritning ----
  const tw = (s) => String(s).length * 7.9;
  const SKALA = 1.2;                   // ritningarna förstoras, så att de syns på projektor
  // Ledningens höjd inom ett LAD-element. Med adresser behövs en textrad till.
  const ry = () => (visaAdr ? 46 : 32);
  // Namnet ovanför en kontakt eller spole, med adressen på raden över när den visas.
  function namn(g, x, y, n) {
    const a = visaAdr && ADR[n];
    if (a) el('text', { x, y, class: 'sm', 'text-anchor': 'middle' }, g, a);
    el('text', { x, y: a || visaAdr ? y + 14 : y, class: 'nm', 'text-anchor': 'middle' }, g, n);
  }
  const label = (e) => (e.t === 'c' ? `${e.n} = ${e.val}` : e.n);

  function wire(g, x1, y1, x2, y2, on, cls) {
    return el('line', { x1, y1, x2, y2, class: 'w' + (on ? ' on' : '') + (cls ? ' ' + cls : '') }, g);
  }

  // Timerblocket (TON eller TOF), samma i LAD och FBD. r är höjden där IN och Q sitter.
  const TON_W = 116;
  function drawTon(g, x, r, pin, ts) {
    const q = !!ts.q;
    el('text', { x: x + TON_W / 2, y: r - 34, class: 'nm', 'text-anchor': 'middle' }, g, ts.n);
    el('rect', { x, y: r - 28, width: TON_W, height: 80, rx: 3, class: 'fbox' + (q ? ' on' : '') }, g);
    el('text', { x: x + TON_W / 2, y: r - 12, class: 'gate', 'text-anchor': 'middle' }, g, ts.typ);
    el('text', { x: x + 6, y: r + 4, class: 'sm' }, g, 'IN');
    el('text', { x: x + TON_W - 6, y: r + 4, class: 'sm', 'text-anchor': 'end' }, g, 'Q');
    el('text', { x: x + 6, y: r + 23, class: 'sm' }, g, 'PT T#' + ts.pt + 's');
    el('rect', { x: x + 6, y: r + 32, width: 60, height: 9, rx: 2, class: 'barbg' }, g);
    el('rect', { x: x + 6, y: r + 32, width: 60 * Math.min(1, ts.et / ts.pt), height: 9, rx: 2, class: 'bar' }, g);
    el('text', { x: x + TON_W - 6, y: r + 41, class: 'sm', 'text-anchor': 'end' }, g, ts.et.toFixed(1).replace('.', ',') + ' s');
    return q;
  }

  // Räknarblocket CTUD. Ingångarna CU, CD och R sitter på raderna rows[0..2].
  // Returnerar var blocket slutar till höger och hur långt ned det går.
  const CT_W = 124;
  function drawCtud(g, bx, rows, c, s) {
    const top = rows[0] - 36, bot = rows[2] + 34;
    el('text', { x: bx + CT_W / 2, y: top - 6, class: 'nm', 'text-anchor': 'middle' }, g, c.n);
    el('rect', { x: bx, y: top, width: CT_W, height: bot - top, rx: 3, class: 'fbox' + (s.cv >= c.pv ? ' on' : '') }, g);
    el('text', { x: bx + CT_W / 2, y: top + 18, class: 'gate', 'text-anchor': 'middle' }, g, 'CTUD');
    ['CU', 'CD', 'R'].forEach((p, i) => el('text', { x: bx + 6, y: rows[i] + 4, class: 'sm' }, g, p));
    ['QU', 'QD'].forEach((p, i) => el('text', { x: bx + CT_W - 6, y: rows[i] + 4, class: 'sm', 'text-anchor': 'end' }, g, p));
    el('text', { x: bx + CT_W - 6, y: rows[2] + 4, class: 'sm', 'text-anchor': 'end' }, g, 'CV');
    el('text', { x: bx + 6, y: rows[2] + 24, class: 'sm' }, g, 'PV ' + c.pv);
    el('text', { x: bx + CT_W - 6, y: rows[2] + 24, class: 'nm', 'text-anchor': 'end' }, g, String(s.cv));
    return { right: bx + CT_W, bot };
  }

  // ---- LAD ----
  function ladSize(e) {
    if (e.t === 'and') { const k = e.k.map(ladSize); return { w: k.reduce((s, a) => s + a.w, 0), h: Math.max(...k.map((a) => a.h)) }; }
    if (e.t === 'or') { const k = e.k.map(ladSize); return { w: Math.max(...k.map((a) => a.w)) + 28, h: k.reduce((s, a) => s + a.h, 0) }; }
    return { w: Math.max(66, tw(label(e)) + 22), h: ry() + 20 };
  }
  // Ritar uttrycket och returnerar om strömmen kommer fram till höger.
  function ladDraw(g, e, x, y, pin, env) {
    const s = ladSize(e), r = y + ry();
    if (e.t === 'and') {
      let p = pin, xx = x;
      for (const k of e.k) { p = ladDraw(g, k, xx, y, p, env); xx += ladSize(k).w; }
      return p;
    }
    if (e.t === 'or') {
      let yy = y; const rows = [], outs = [];
      for (const k of e.k) {
        const ks = ladSize(k), rr = yy + ry();
        wire(g, x, rr, x + 14, rr, pin);
        const o = ladDraw(g, k, x + 14, yy, pin, env);
        wire(g, x + 14 + ks.w, rr, x + s.w, rr, o);
        rows.push(rr); outs.push(o); yy += ks.h;
      }
      for (let i = 1; i < rows.length; i++) {
        wire(g, x, rows[i - 1], x, rows[i], pin);
        wire(g, x + s.w, rows[i - 1], x + s.w, rows[i], outs.slice(i).some(Boolean));
      }
      return outs.some(Boolean);
    }
    const val = truth(e, env), c = x + s.w / 2;
    if (e.t === 'c') {                                   // jämförelse: en ruta i stället för en kontakt
      const bw = tw(label(e)) + 12;
      wire(g, x, r, c - bw / 2, r, pin);
      if (visaAdr && ADR[e.n]) el('text', { x: c, y: r - 19, class: 'sm', 'text-anchor': 'middle' }, g, ADR[e.n]);
      el('rect', { x: c - bw / 2, y: r - 13, width: bw, height: 26, rx: 3, class: 'fbox' + (val ? ' on' : '') }, g);
      el('text', { x: c, y: r + 5, class: 'nm', 'text-anchor': 'middle' }, g, label(e));
      wire(g, c + bw / 2, r, x + s.w, r, pin && val);
      return pin && val;
    }
    namn(g, c, y + 13, e.n);
    wire(g, x, r, c - 8, r, pin);
    el('rect', { x: c - 8, y: r - 12, width: 16, height: 24, class: 'cbg' + (val ? ' on' : '') }, g);
    const cls = 'ct' + (val ? ' on' : '');
    el('line', { x1: c - 8, y1: r - 13, x2: c - 8, y2: r + 13, class: cls }, g);
    el('line', { x1: c + 8, y1: r - 13, x2: c + 8, y2: r + 13, class: cls }, g);
    if (e.t === 'n') el('line', { x1: c - 12, y1: r + 11, x2: c + 12, y2: r - 11, class: cls }, g);
    wire(g, c + 8, r, x + s.w, r, pin && val);
    return pin && val;
  }

  function drawLad(svg, ex, env, timers) {
    svg.textContent = '';
    let y = 4, W = 0;
    const rows = [];
    for (const net of ex.nets) {
      if (net.ctud) {
        // En kontakt till varje ingång på räknaren, och en spole på QU och QD.
        const c = net.ctud, namnIn = [c.cu, c.cd, c.r], steg = ry() + 22, top = y + 34;
        const kw = Math.max(...namnIn.map((n) => ladSize(V(n)).w)), bx = 30 + kw + 16;
        const rr = namnIn.map((n, i) => {
          const yy = top + i * steg, r = yy + ry();
          wire(svg, 10, r, 30, r, true);
          const o = ladDraw(svg, V(n), 30, yy, true, env);
          wire(svg, 30 + ladSize(V(n)).w, r, bx, r, o);
          return r;
        });
        const b = drawCtud(svg, bx, rr, c, timers[c.n]);
        const cx = b.right + 46;
        [[c.qu, rr[0]], [c.qd, rr[1]]].forEach(([n, r]) => {
          const p = env[n] === true;
          wire(svg, b.right, r, cx - 10, r, p);
          namn(svg, cx, r - ry() + 13, n);
          el('path', { d: `M ${cx - 5} ${r - 13} Q ${cx - 16} ${r} ${cx - 5} ${r + 13}`, class: 'ct' + (p ? ' on' : '') }, svg);
          el('path', { d: `M ${cx + 5} ${r - 13} Q ${cx + 16} ${r} ${cx + 5} ${r + 13}`, class: 'ct' + (p ? ' on' : '') }, svg);
          rows.push({ r, p, cx });
        });
        W = Math.max(W, cx + 40);
        y = b.bot + 8;
        continue;
      }
      const s = ladSize(net.cond), top = net.ton ? y + 14 : y, r = top + ry();
      let x = 30;
      wire(svg, 10, r, x, r, true);
      let p = ladDraw(svg, net.cond, x, top, true, env);
      x += s.w;
      if (net.ton) { wire(svg, x, r, x + 18, r, p); x += 18; p = drawTon(svg, x, r, p, timers[net.ton.n]); x += TON_W; }
      const cx = x + 46;                                  // spolen
      wire(svg, x, r, cx - 10, r, p);
      namn(svg, cx, top + 13, net.out);
      el('path', { d: `M ${cx - 5} ${r - 13} Q ${cx - 16} ${r} ${cx - 5} ${r + 13}`, class: 'ct' + (p ? ' on' : '') }, svg);
      el('path', { d: `M ${cx + 5} ${r - 13} Q ${cx + 16} ${r} ${cx + 5} ${r + 13}`, class: 'ct' + (p ? ' on' : '') }, svg);
      if (net.kind) el('text', { x: cx, y: r + 5, class: 'nm', 'text-anchor': 'middle' }, svg, net.kind);
      rows.push({ r, p, cx });
      W = Math.max(W, cx + Math.max(40, tw(net.out) / 2 + 18));
      y = top + Math.max(s.h, net.ton ? ry() + 58 : 0) + 4;
    }
    for (const row of rows) wire(svg, row.cx + 10, row.r, W - 10, row.r, row.p);
    el('line', { x1: 10, y1: 6, x2: 10, y2: y - 4, class: 'rail' }, svg);
    el('line', { x1: W - 10, y1: 6, x2: W - 10, y2: y - 4, class: 'rail' }, svg);
    svg.setAttribute('width', W * SKALA); svg.setAttribute('height', y * SKALA);
    svg.setAttribute('viewBox', `0 0 ${W} ${y}`);
  }

  // ---- FBD ----
  const isLeaf = (e) => e.t === 'v' || e.t === 'n';
  const kids = (e) => (e.t === 'c' ? [{ t: 'txt', n: e.n }, { t: 'txt', n: String(e.val) }] : e.k);
  function fbdSize(e) {
    if (isLeaf(e) || e.t === 'txt') {
      const a = visaAdr && ADR[e.n];
      return { w: Math.max(tw(e.n), a ? tw(a) : 0) + 6, h: a ? 42 : 28, oy: a ? 28 : 14 };
    }
    const k = kids(e).map(fbdSize);
    const h = k.reduce((s, a) => s + a.h, 0);
    return { w: Math.max(...k.map((a) => a.w)) + 26 + 46, h, oy: h / 2, cw: Math.max(...k.map((a) => a.w)) };
  }
  // Ritar ett barn och ledningen fram till blocket vid bx. Returnerar signalen in i blocket.
  function fbdFeed(g, e, x, y, bx, env) {
    const s = fbdSize(e), py = y + s.oy;
    if ((isLeaf(e) || e.t === 'txt') && visaAdr && ADR[e.n]) el('text', { x: x + s.w - 3, y: py - 11, class: 'sm', 'text-anchor': 'end' }, g, ADR[e.n]);
    if (e.t === 'txt') {
      el('text', { x: x + s.w - 3, y: py + 4, class: 'nm', 'text-anchor': 'end' }, g, e.n);
      wire(g, x + s.w, py, bx, py, false, 'dim');
      return false;
    }
    if (isLeaf(e)) {
      const raw = !!env[e.n];
      el('text', { x: x + s.w - 3, y: py + 4, class: 'nm', 'text-anchor': 'end' }, g, e.n);
      if (e.t === 'n') {
        wire(g, x + s.w, py, bx - 10, py, raw);
        el('circle', { cx: bx - 5, cy: py, r: 5, class: 'neg' + (!raw ? ' on' : '') }, g);
        return !raw;
      }
      wire(g, x + s.w, py, bx, py, raw);
      return raw;
    }
    const v = fbdDraw(g, e, x, y, env);
    wire(g, x + s.w, py, bx, py, v);
    return v;
  }
  function fbdDraw(g, e, x, y, env) {
    const s = fbdSize(e), bx = x + s.cw + 26;
    let yy = y;
    for (const k of kids(e)) { const ks = fbdSize(k); fbdFeed(g, k, x + s.cw - ks.w, yy, bx, env); yy += ks.h; }
    const val = truth(e, env);
    el('rect', { x: bx, y: y + 3, width: 46, height: s.h - 6, rx: 3, class: 'fbox' + (val ? ' on' : '') }, g);
    el('text', { x: bx + 23, y: y + s.h / 2 + 5, class: 'gate', 'text-anchor': 'middle' }, g, { and: '&', or: '≥1', c: '==' }[e.t]);
    return val;
  }

  function drawFbd(svg, ex, env, timers) {
    svg.textContent = '';
    let y = 4, W = 0;
    for (const net of ex.nets) {
      if (net.ctud) {
        // Signalerna går rakt in i räknarens ingångar. QU och QD går till var sin tilldelning.
        const c = net.ctud, namnIn = [c.cu, c.cd, c.r], steg = visaAdr ? 70 : 58, top = y + 58 + (visaAdr ? 14 : 0);
        const lw = Math.max(...namnIn.map((n) => fbdSize(V(n)).w)), bx = 8 + lw + 26;
        const rr = namnIn.map((n, i) => {
          const r = top + i * steg, s = fbdSize(V(n));
          fbdFeed(svg, V(n), 8 + lw - s.w, r - s.oy, bx, env);
          return r;
        });
        const b = drawCtud(svg, bx, rr, c, timers[c.n]);
        const x = b.right + 24;
        let ow = 0;
        [[c.qu, rr[0]], [c.qd, rr[1]]].forEach(([n, r]) => {
          const p = env[n] === true, w = Math.max(50, tw(n) + 14);
          ow = Math.max(ow, w);
          wire(svg, b.right, r, x, r, p);
          if (visaAdr && ADR[n]) el('text', { x: x + w / 2, y: r - 36, class: 'sm', 'text-anchor': 'middle' }, svg, ADR[n]);
          el('text', { x: x + w / 2, y: r - 22, class: 'nm', 'text-anchor': 'middle' }, svg, n);
          el('rect', { x, y: r - 16, width: w, height: 32, rx: 3, class: 'fbox' + (p ? ' on' : '') }, svg);
          el('text', { x: x + w / 2, y: r + 5, class: 'gate', 'text-anchor': 'middle' }, svg, '=');
        });
        W = Math.max(W, x + ow + 10);
        y = b.bot + 8;
        continue;
      }
      const s = fbdSize(net.cond), top = y + (net.ton ? 30 : 18) + (visaAdr ? 14 : 0), r = top + s.oy;
      let x = 8 + s.w + 26, p;
      const ow = Math.max(50, tw(net.out) + 14);
      if (net.ton) {
        p = fbdFeed(svg, net.cond, 8, top, x, env);
        p = drawTon(svg, x, r, p, timers[net.ton.n]);
        x += TON_W; wire(svg, x, r, x + 24, r, p); x += 24;
      } else {
        p = fbdFeed(svg, net.cond, 8, top, x, env);
      }
      if (visaAdr && ADR[net.out]) el('text', { x: x + ow / 2, y: r - 36, class: 'sm', 'text-anchor': 'middle' }, svg, ADR[net.out]);
      el('text', { x: x + ow / 2, y: r - 22, class: 'nm', 'text-anchor': 'middle' }, svg, net.out);
      el('rect', { x, y: r - 16, width: ow, height: 32, rx: 3, class: 'fbox' + (p ? ' on' : '') }, svg);
      el('text', { x: x + ow / 2, y: r + 5, class: 'gate', 'text-anchor': 'middle' }, svg, net.kind || '=');
      W = Math.max(W, x + ow + 10);
      y = top + Math.max(s.h, net.ton ? s.oy + 56 : 0, s.oy + 20) + 6;
    }
    svg.setAttribute('width', W * SKALA); svg.setAttribute('height', y * SKALA);
    svg.setAttribute('viewBox', `0 0 ${W} ${y}`);
  }

  // ---- Sidan ----
  const root = document.getElementById('exempel');
  const all = [];

  const tagglista = (ex) => `<table class="ord adrtab"><tr><th>Namn</th><th>Adress</th><th>Typ</th></tr>${[...ex.inputs.map((i) => i.n), ...ex.outputs].map((n) => `<tr><td>${n}</td><td>${ADR[n]}</td><td>${n === 'steg' ? 'INT' : 'BOOL'}</td></tr>`).join('')}</table>`;
  const RUTA = {
    lad: (ex) => `<div class="pane"><h4>LAD · ladder</h4><div class="draw"><svg class="lad"></svg></div><p class="pnote">${ex.lad}</p></div>`,
    fbd: (ex) => `<div class="pane"><h4>FBD · funktionsblock</h4><div class="draw"><svg class="fbd"></svg></div><p class="pnote">${ex.fbd}</p></div>`,
    st: (ex) => `<div class="pane"><h4>ST · Structured Text</h4><div class="draw"><pre class="st"></pre></div><p class="pnote">${ex.stn}</p>
          ${tagglista(ex)}
          <p class="pnote adrtab">I ST skriver du namnet. Adressen står i tagglistan.</p></div>`,
    il: (ex) => `<div class="pane"><h4>IL · Instruction List</h4><div class="draw"><table class="il"></table></div><p class="pnote">${ex.iln || ''}</p></div>`,
  };

  for (const ex of LISTA) {
    const env = {}, timers = {};
    for (const i of ex.inputs) env[i.n] = i.num ? i.num[0] : false;
    for (const o of ex.outputs) env[o] = false;
    for (const net of ex.nets) {
      if (net.ton) {
        const typ = net.ton.typ || 'TON';
        // En TOF som aldrig har fått IN = 1 har redan räknat klart: Q är 0.
        timers[net.ton.n] = { n: net.ton.n, pt: net.ton.pt, typ, et: typ === 'TOF' ? net.ton.pt : 0, q: false };
        env[net.ton.n + '.Q'] = false;
      }
      if (net.ctud) {
        const c = net.ctud;
        timers[c.n] = { cv: 0, et: 0, cu: false, cd: false };   // cu och cd: ingångarna förra varvet, för flanken
        env[c.n + '.CV'] = 0; env[c.n + '.QU'] = false; env[c.n + '.QD'] = true;
      }
    }

    const card = document.createElement('section');
    card.className = 'card ex';
    card.innerHTML = `
      <div>
        <h2>${ex.titel}</h2>
        <p>${ex.text}</p>
        <div class="io"><span class="cap">Ingångar: ${ex.inputs.some((i) => i.mom) ? 'håll in knappen' : 'klicka för att slå till och från'}</span></div>
        <div class="io"><span class="cap">Utgångar</span></div>
        <p class="say">${ex.say}</p>
      </div>
      <div class="panes rutor${RUTOR.length}">
        ${RUTOR.map((r) => RUTA[r](ex)).join('')}
      </div>`;
    root.appendChild(card);
    const [inBox, outBox] = card.querySelectorAll('.io');
    const ladSvg = card.querySelector('svg.lad'), fbdSvg = card.querySelector('svg.fbd');
    const pre = card.querySelector('pre.st'), ilTab = card.querySelector('table.il');
    const item = { ex, card, env, timers, ladSvg, fbdSvg, pre, ilTab, key: '', btns: [], outs: [], tal: [] };

    for (const i of ex.inputs) {
      if (i.num) {
        for (const v of i.num) {
          const b = document.createElement('button');
          b.className = 'inbtn'; b.type = 'button'; b.textContent = `${i.n} = ${v}`;
          b.addEventListener('click', () => { env[i.n] = v; scan(item, 0); });
          inBox.appendChild(b);
          item.btns.push({ b, on: () => env[i.n] === v });
        }
        continue;
      }
      const b = document.createElement('button');
      b.className = 'inbtn'; b.type = 'button'; b.innerHTML = `${i.n}<small class="adrtxt">${ADR[i.n]}</small>`;
      const set = (v) => { env[i.n] = v; scan(item, 0); };
      if (i.mom) {
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.focus(); set(true); });
        for (const ev of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) b.addEventListener(ev, () => { if (env[i.n]) set(false); });
        b.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); set(true); } });
        b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') set(false); });
      } else {
        b.addEventListener('click', () => set(!env[i.n]));
      }
      inBox.appendChild(b);
      item.btns.push({ b, on: () => env[i.n] === true });
    }
    for (const o of ex.outputs) {
      const s = document.createElement('span');
      s.className = 'out'; s.innerHTML = `<i></i>${o}<small class="adrtxt">${ADR[o]}</small>`;
      outBox.appendChild(s);
      item.outs.push({ s, n: o });
    }
    // Tal som eleven ska se, till exempel räknarens värde CV.
    for (const n of ex.tal || []) {
      const s = document.createElement('span');
      s.className = 'out tal'; s.innerHTML = `${n} = <b></b>`;
      outBox.appendChild(s);
      item.tal.push({ s: s.querySelector('b'), n });
    }
    all.push(item);
    scan(item, 0);
  }

  // En PLC-cykel för ett exempel: nätverken uppifrån och ned, sedan ritas bilderna om.
  function scan(item, dt) {
    const { ex, env, timers } = item;
    for (const net of ex.nets) {
      if (net.ctud) {
        // CTUD räknar på positiv flank: bara varvet då ingången går från 0 till 1.
        const c = net.ctud, s = timers[c.n], cu = env[c.cu] === true, cd = env[c.cd] === true;
        if (env[c.r]) s.cv = 0;
        else {
          if (cu && !s.cu) s.cv++;
          if (cd && !s.cd) s.cv--;
        }
        s.cu = cu; s.cd = cd;
        env[c.n + '.CV'] = s.cv;
        env[c.n + '.QU'] = env[c.qu] = s.cv >= c.pv;
        env[c.n + '.QD'] = env[c.qd] = s.cv <= 0;
        continue;
      }
      let v = truth(net.cond, env);
      if (net.ton) {
        const t = timers[net.ton.n];
        if (t.typ === 'TOF') {
          // Frånslagsfördröjning: Q följer IN upp direkt, och går ner när IN har varit 0 i tiden PT.
          t.et = v ? 0 : Math.min(t.pt, t.et + dt);
          v = v || t.et < t.pt;
        } else {
          t.et = v ? Math.min(t.pt, t.et + dt) : 0;
          v = t.et >= t.pt;
        }
        t.q = v;
        env[net.ton.n + '.Q'] = v;
      }
      if (net.kind === 'S') { if (v) env[net.out] = true; }
      else if (net.kind === 'R') { if (v) env[net.out] = false; }
      else env[net.out] = v;
    }
    const key = JSON.stringify(env) + Object.values(timers).map((t) => (t.et || 0).toFixed(1)).join();
    if (key === item.key) return;
    item.key = key;
    if (item.ladSvg) drawLad(item.ladSvg, ex, env, timers);
    if (item.fbdSvg) drawFbd(item.fbdSvg, ex, env, timers);
    if (item.pre) item.pre.innerHTML = ex.st.map((l) => st(l, env)).join('\n');
    if (item.ilTab) item.ilTab.innerHTML = ilHtml(ex.il || [], env);
    for (const { b, on } of item.btns) b.classList.toggle('on', on());
    for (const { s, n } of item.outs) s.classList.toggle('on', env[n] === true);
    for (const { s, n } of item.tal) s.textContent = env[n];
  }

  // Knappen Visa adresser: adresserna ritas i LAD och FBD, på knapparna och i en tagglista vid ST.
  const btnAdr = document.getElementById('btnAdr');
  function sättAdr(v) {
    visaAdr = v;
    document.body.classList.toggle('visa-adr', v);
    btnAdr.setAttribute('aria-pressed', String(v));
    btnAdr.textContent = v ? 'Dölj adresser' : 'Visa adresser';
    try { localStorage.setItem('stgrunder.adr', v ? '1' : '0'); } catch (e) { /* utan lagring fungerar sidan ändå */ }
    for (const item of all) { item.key = ''; scan(item, 0); }
  }
  btnAdr.addEventListener('click', () => sättAdr(!visaAdr));
  let sparat = false;
  try { sparat = localStorage.getItem('stgrunder.adr') === '1'; } catch (e) { /* se ovan */ }
  if (sparat) sättAdr(true);

  // ---- Ett exempel i taget ----
  // Raden ovanför exemplen: Förra, en numrerad knapp per exempel och Nästa.
  // Vilket exempel som visas står i adressen (#ex3) och sparas i webbläsaren.
  const nav = document.createElement('nav');
  nav.className = 'exnav';
  nav.setAttribute('aria-label', 'Välj exempel');
  nav.innerHTML = '<button class="btn" type="button" id="exForra">← Förra</button>' +
    '<div class="exlista" role="tablist"></div>' +
    '<span class="exnr" id="exNr"></span>' +
    '<button class="btn" type="button" id="exNasta">Nästa →</button>';
  root.before(nav);
  const förra = nav.querySelector('#exForra'), nästaKnapp = nav.querySelector('#exNasta');
  const flikar = all.map((item, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'exflik'; b.textContent = String(i + 1);
    b.title = item.ex.titel; b.setAttribute('role', 'tab');
    b.addEventListener('click', () => visaEx(i));
    nav.querySelector('.exlista').appendChild(b);
    return b;
  });
  // Avsnitt med data-flik, till exempel ordlistan på LAD-sidan, får en egen knapp
  // efter exemplen. Väljs knappen visas avsnittet i stället för exemplen.
  const extra = [...document.querySelectorAll('section[data-flik]')];
  for (const s of extra) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'exflik ord'; b.textContent = s.dataset.flik;
    b.setAttribute('role', 'tab');
    b.addEventListener('click', () => visaEx(all.length + extra.indexOf(s)));
    nav.querySelector('.exlista').appendChild(b);
    flikar.push(b);
  }
  const antal = all.length + extra.length;
  const NYCKEL = 'larsida.' + SIDA + '.ex';
  let aktiv = 0;
  function visaEx(i, rulla = true) {
    aktiv = Math.max(0, Math.min(antal - 1, i));
    all.forEach((item, j) => { item.card.hidden = j !== aktiv; });
    extra.forEach((s, j) => { s.hidden = all.length + j !== aktiv; });
    flikar.forEach((b, j) => { b.classList.toggle('vald', j === aktiv); b.setAttribute('aria-selected', String(j === aktiv)); });
    förra.disabled = aktiv === 0;
    nästaKnapp.disabled = aktiv === antal - 1;
    const ex = aktiv < all.length;
    nav.querySelector('#exNr').textContent = ex ? `Exempel ${aktiv + 1} av ${all.length}` : extra[aktiv - all.length].dataset.flik;
    history.replaceState(null, '', '#' + (ex ? 'ex' + (aktiv + 1) : extra[aktiv - all.length].id));
    try { localStorage.setItem(NYCKEL, String(aktiv)); } catch (e) { /* utan lagring fungerar sidan ändå */ }
    if (rulla && nav.getBoundingClientRect().top < 0) nav.scrollIntoView({ block: 'start' });
  }
  förra.addEventListener('click', () => visaEx(aktiv - 1));
  nästaKnapp.addEventListener('click', () => visaEx(aktiv + 1));
  document.addEventListener('keydown', (e) => {
    const t = e.target.tagName;
    if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA' || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); visaEx(aktiv + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); visaEx(aktiv - 1); }
  });
  const frånAdress = /^#ex(\d+)$/.exec(location.hash);
  const avsnittIAdress = extra.findIndex((s) => '#' + s.id === location.hash);
  let start = frånAdress ? +frånAdress[1] - 1 : all.length + avsnittIAdress;
  if (!frånAdress && avsnittIAdress < 0) { try { start = +(localStorage.getItem(NYCKEL) || 0); } catch (e) { /* se ovan */ } }
  visaEx(start, false);

  let last = performance.now();
  setInterval(() => {
    const now = performance.now(), dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    for (const item of all) scan(item, dt);
  }, 50);
})();

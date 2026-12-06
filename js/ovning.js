// Felsökningsövningar (uppgift 4 i övningshäftet). Läraren lägger in ett fel
// i hemlighet, och eleverna letar efter det i program 4 "Hela flödet".
//
// Två sorters fel:
//   program:   en ändring i programmet, till exempel fel adress eller fel
//              kontakt (slutande i stället för brytande) i LAD.
//   hardvara:  ett fel i anläggningen, till exempel en trasig givare. Det
//              syns inte i Inställningar → Felsimulering. Eleverna lagar det
//              med en felanmälan (knappen Felanmälan i sidhuvudet).
//
// Beskrivningen av varje fel, och hur man hittar det, står i facit
// (larare/facit.html). Här står bara det som simulatorn behöver.
(function (root) {
  'use strict';

  const FEL = [
    { kod: 'F1', niva: '-', typ: 'inget', titel: 'Inget fel (program 4 som det ska vara)' },

    // ---- Lätta ----
    { kod: 'F2', niva: 'Lätt', typ: 'hardvara', titel: 'Fel i frekvensomriktaren +TRP1-TA21000',
      plant: { drive: true } },
    { kod: 'F3', niva: 'Lätt', typ: 'hardvara', titel: 'Trasig givare +TRP1-BG10322 (Inmatning 1 stopp 2, palett framme)',
      plant: { deadSensor: 'I1032.2' } },
    { kod: 'F4', niva: 'Lätt', typ: 'program', titel: 'Nödstoppet som brytande kontakt i LAD (NOT tillagt)',
      fran: 'redo := "+UC101-SG8200" AND NOT',
      till: 'redo := NOT "+UC101-SG8200" AND NOT' },

    // ---- Medel ----
    { kod: 'F5', niva: 'Medel', typ: 'program', titel: '"+TRP1-TA21000 Igång" som slutande kontakt i utgångsläget (NOT borttaget)',
      fran: 'AND "+ROB3 Hemma" AND NOT "+TRP1-TA21000 Igång";',
      till: 'AND "+ROB3 Hemma" AND "+TRP1-TA21000 Igång";' },
    { kod: 'F6', niva: 'Medel', typ: 'program', titel: 'Montering 1 indexering: ventilerna upp och ner har bytt adress',
      fran: '"+TRP1-MB10211" := sMon1 = 10 OR sMon1B = 10;   // Montering 1 upp\n"+TRP1-MB10210" := sMon1 = 30 OR sMon1B = 30 OR hemkor;   // Montering 1 ner',
      till: '"+TRP1-MB10210" := sMon1 = 10 OR sMon1B = 10;   // Montering 1 upp\n"+TRP1-MB10211" := sMon1 = 30 OR sMon1B = 30 OR hemkor;   // Montering 1 ner' },
    { kod: 'F7', niva: 'Medel', typ: 'program', titel: 'Robot 2 får aldrig lov: "+ROB3 Kör" i stället för "+ROB2 Kör"',
      fran: '"+ROB2 Kör" := kor;\n"+ROB3 Kör" := kor;',
      till: '"+ROB3 Kör" := kor;\n"+ROB3 Kör" := kor;' },
    { kod: 'F8', niva: 'Medel', typ: 'program', titel: 'Limningen väntar på fel givare: BG10421 i stället för BG10420',
      fran: '0:  IF "+TRP1-BG10420" AND NOT "+TRP1-BG10430" AND startaFram THEN sLim := 10; END_IF;',
      till: '0:  IF "+TRP1-BG10421" AND NOT "+TRP1-BG10430" AND startaFram THEN sLim := 10; END_IF;' },
    { kod: 'F9', niva: 'Medel', typ: 'hardvara', titel: 'Föremål framför givare +TRP1-BG10430 (Simulering 2 limning, palett passerat)',
      plant: { stuckSensor: 'I1043.0' } },

    // ---- Svåra ----
    { kod: 'F10', niva: 'Svår', typ: 'program', titel: 'Laserlampan har fel adress: "+UC1-KF12" i stället för "+UC1-KF10"',
      fran: '"+UC1-KF10" := tLaser.Q;',
      till: '"+UC1-KF12" := tLaser.Q;' },
    { kod: 'F11', niva: 'Svår', typ: 'program', titel: 'Cellbågen: BG12700 två gånger, BG12800 saknas',
      fran: 'AND "+MNT1-BG12500" AND "+MNT1-BG12600" AND "+MNT1-BG12700" AND "+MNT1-BG12800";',
      till: 'AND "+MNT1-BG12500" AND "+MNT1-BG12600" AND "+MNT1-BG12700" AND "+MNT1-BG12700";' },
    { kod: 'F12', niva: 'Svår', typ: 'program', titel: 'Kontrollen släpper paletten för tidigt: T#150ms i stället för T#1500ms',
      fran: 'tKtrl(IN := sKtrl = 10 AND kor, PT := T#1500ms);',
      till: 'tKtrl(IN := sKtrl = 10 AND kor, PT := T#150ms);' },
  ];

  // Program 4 med felet inlagt. Grundkoden är program 4 som det ska vara.
  function program(fel, grund) {
    if (!fel || !fel.fran) return grund;
    if (!grund.includes(fel.fran)) throw new Error(`Felet ${fel.kod} passar inte program 4: texten finns inte`);
    return grund.replace(fel.fran, fel.till);
  }

  // Är programfelet rättat i koden? Felet räknas som rättat när den felaktiga
  // raden är borta. Eleven kan ha rättat på ett annat sätt än facit.
  function rattat(fel, kod) {
    if (!fel || !fel.till) return null;
    return !kod.includes(fel.till);
  }

  // Elevernas felanmälan av ett fel i maskinen. Stämmer både komponenten och
  // vad som är fel, lagas felet, som när underhåll byter en givare.
  //   komponent: givarens adress, till exempel 'I1032.2', eller 'TA21000'
  //   sort:      'ser-inget' (trasig givare), 'ser-nagot' (föremål framför
  //              givaren) eller 'omriktare' (fel i frekvensomriktaren)
  function felanmalan(fel, komponent, sort) {
    const p = fel && fel.plant;
    if (!p || !komponent) return false;
    if (sort === 'ser-inget') return p.deadSensor === komponent;
    if (sort === 'ser-nagot') return p.stuckSensor === komponent;
    if (sort === 'omriktare') return !!p.drive && komponent === 'TA21000';
    return false;
  }

  const OVNING = { FEL, program, rattat, felanmalan };
  root.OVNING = OVNING;
  if (typeof module !== 'undefined') module.exports = OVNING;
})(typeof window !== 'undefined' ? window : globalThis);

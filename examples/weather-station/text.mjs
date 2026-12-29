export const LEGEND = [
  { id: "mast", no: "1", name: "Alumínium árboc és háromlábú állvány", text: "Csavarozott talp és három állítható láb tartja; a karok bilincsekkel kapcsolódnak hozzá." },
  { id: "anemo", no: "2", name: "Csészés anemométer", text: "Szélsebesség-mérő. A szél a három félgömb homorú oldalát erősebben tolja, ezért forog; 1 fordulat/s itt 1 m/s." },
  { id: "vane", no: "3", name: "Szélkakas", text: "Szélirány-mérő. A farokfelület miatt az orra mindig arra mutat, ahonnan a szél fúj." },
  { id: "shield", no: "4", name: "Sugárzásvédő árnyékoló", text: "A Stevenson-ernyő elvén működik: a lamellák kizárják a napfényt és az esőt, a levegő átjár köztük. Az eleje kimetszve.", sub: [
    { id: "temp", no: "4a", name: "Hőmérséklet.", text: "Fém szondacső, árnyékban mér." },
    { id: "rh", no: "4b", name: "Páratartalom.", text: "Rácsos szűrősapka védi az érzékelőt." },
    { id: "baro", no: "4c", name: "Légnyomás.", text: "Kis csonkon át érzékeli a külső nyomást." } ] },
  { id: "rain", no: "5", name: "Billenőkanalas csapadékmérő", text: "Minden billenés 0,2 mm eső. Az elülső köpeny kimetszve.", sub: [
    { id: "funnel", no: "5a", name: "Tölcsér.", text: "200 cm²-ről gyűjti össze a vizet." },
    { id: "bucket", no: "5b", name: "Billenőkanál.", text: "4 ml víztől átbillen, és impulzust ad." } ] },
  { id: "pyra", no: "6", name: "Piranométer", text: "Napsugárzás-mérő. Üvegbura alatt fekete érzékelő, csavarokkal és libellával vízszintezett karon." },
  { id: "solar", no: "7", name: "Napelem", text: "20 W-os panel délre néz, 50°-ban megdöntve, hogy télen is jól termeljen." },
  { id: "box", no: "8", name: "Időjárásálló adatgyűjtő doboz", text: "Előlap és jobb oldal kimetszve; a kábelek tömített átvezetőkön lépnek be.", sub: [
    { id: "mcu", no: "8a", name: "Mikrokontroller.", text: "Beolvassa, tárolja és elküldi az adatokat." },
    { id: "batt", no: "8b", name: "Akkumulátor.", text: "12 V, 7 Ah: 0,6 W fogyasztással kb. 5,8 napig elég." },
    { id: "charge", no: "8c", name: "Töltésvezérlő.", text: "A napelemből tölti és védi az akkumulátort." },
    { id: "wires", no: "8d", name: "Vezetékek és sorkapocs.", text: "Ide futnak be a szenzorok jelei." },
    { id: "antenna", no: "8e", name: "Külső antenna.", text: "Rádión továbbítja a méréseket." } ] },
];

export const LABELS = [
  { id: "anemo", no: "2", side: "L", y: 96, name: ["Csészés", "anemométer"], at: [-55, 3.4, 326] },
  { id: "shield", no: "4", side: "L", y: 226, name: ["Sugárzásvédő", "árnyékoló"], at: [-90, 10, 250] },
  { id: "temp", no: "4a", side: "L", y: 278, name: ["Hőmérséklet"], at: [-82, 6, 222] },
  { id: "rh", no: "4b", side: "L", y: 318, name: ["Páratartalom"], at: [-75, 4, 214] },
  { id: "baro", no: "4c", side: "L", y: 358, name: ["Légnyomás"], at: [-67, -1, 210] },
  { id: "antenna", no: "8e", side: "L", y: 412, name: ["Külső antenna"], at: [-29, 17, 172] },
  { id: "mcu", no: "8a", side: "L", y: 464, name: ["Mikrokontroller"], at: [-24, 20, 130] },
  { id: "box", no: "8", side: "L", y: 520, name: ["Adatgyűjtő doboz"], at: [-39, 38, 112] },
  { id: "batt", no: "8b", side: "L", y: 572, name: ["Akkumulátor"], at: [-34.5, 34.4, 92] },
  { id: "mast", no: "1", side: "L", y: 660, name: ["Alumínium árboc,", "háromlábú állvány"], at: [-40, 0, 32] },
  { id: "vane", no: "3", side: "R", y: 120, name: ["Szélkakas"], at: [55, 3.4, 326] },
  { id: "pyra", no: "6", side: "R", y: 236, name: ["Piranométer"], at: [84, 7, 272.5] },
  { id: "solar", no: "7", side: "R", y: 372, name: ["Napelem"], at: [106, 12, 188] },
  { id: "charge", no: "8c", side: "R", y: 505, name: ["Töltésvezérlő"], at: [35.4, 23, 121.4] },
  { id: "wires", no: "8d", side: "R", y: 552, name: ["Vezetékek,", "sorkapocs"], at: [36, 24, 109] },
  { id: "rain", no: "5", side: "R", y: 606, name: ["Billenőkanalas", "csapadékmérő"], at: [95, 22, 66] },
  { id: "funnel", no: "5a", side: "R", y: 654, name: ["Tölcsér"], at: [86, 38, 68] },
  { id: "bucket", no: "5b", side: "R", y: 700, name: ["Billenőkanál"], at: [88, 33, 50] },
];

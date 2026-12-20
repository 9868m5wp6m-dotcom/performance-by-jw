/**
 * Katalog der Substanzen (Etappe 1). Reine Daten, keine Logik.
 *
 * Regeln, die `tests/supplements.test.mjs` prüft:
 * – Jede Zahl in `pk` und jeder `dosing`-Text nennt mit `src` eine Quelle aus `sources.js`.
 *   Wo nichts gemessen wurde, steht `null` – die Oberfläche zeigt dann „nicht untersucht“.
 * – Verbotene Substanzen (`doping.status` 'verboten' oder 'im-wettkampf-verboten') haben
 *   `pk: null` und `dosing: null`: keine Dosierungen, keine Halbwertszeiten, keine
 *   Nachweisfristen. Sie erklären nur, was die Substanz ist, wie sie wirkt, welche Risiken
 *   sie hat und warum sie verboten ist. Eintragen lassen sie sich nicht.
 * – `evidence`: A = mehrere gute Studien oder Übersichtsarbeiten, B = einige Studien mit
 *   uneinheitlichem Ergebnis, C = wenige oder kleine Studien, D = keine Humanstudien.
 */

const h = (value, opt = {}) => ({ value, unit: 'h', ...opt });
const min = (value, opt = {}) => ({ value, unit: 'min', ...opt });
const d = (value, opt = {}) => ({ value, unit: 'Tage', ...opt });

export const CATEGORIES = {
  performance: 'Leistung',
  recovery: 'Erholung & Schlaf',
  micronutrient: 'Vitamine & Mineralstoffe',
  macronutrient: 'Eiweiß & Energie',
  herbal: 'Pflanzlich',
  banned: 'Verbotene Substanzen'
};

export const SUBSTANCE_DATA = [
  {
    id: 'caffeine',
    name: 'Koffein',
    aliases: ['Coffein', 'Caffeine', 'Guarana', 'Mate', 'Kaffee', 'Espresso', 'Energy Drink', 'Koffeintabletten', 'Trimethylxanthin', '1,3,7-Trimethylxanthin'],
    category: 'performance',
    unit: 'mg',
    mechanism: 'Blockiert Adenosin-Rezeptoren im Gehirn. Müdigkeitssignale kommen schlechter an, die Belastung fühlt sich leichter an.',
    effects: [
      { text: 'Verbessert Sprint, Sprung, Kraft und Ausdauer in vielen, aber nicht allen Studien.', evidence: 'A' },
      { text: 'Verbessert Aufmerksamkeit und Wachheit.', evidence: 'A' },
      { text: 'Wirkt auch bei Schlafmangel, ersetzt aber keinen Schlaf.', evidence: 'B' }
    ],
    pk: {
      halfLife: h(5, { range: [2.5, 10], note: 'Sehr unterschiedlich von Mensch zu Mensch, genetisch und durch Rauchen oder Pille beeinflusst.', src: 'pkCaffeine' }),
      tmax: min(60, { note: 'Übliche Einnahme 60 Minuten vor der Belastung, weil der Blutspiegel dann am höchsten ist.', src: 'issnCaffeine' }),
      duration: null
    },
    dosing: { text: '3–6 mg je kg Körpergewicht, etwa 60 Minuten vorher. Wirksam ab etwa 2 mg/kg. Sehr hohe Dosen (9 mg/kg) bringen nichts mehr, machen aber mehr Nebenwirkungen.', src: 'issnCaffeine' },
    sideEffects: 'Unruhe, Herzklopfen, Magendruck, schlechter Schlaf. Am Abend eingenommen verkürzt es den Schlaf deutlich.',
    interactions: 'Verstärkt die Wirkung anderer Stimulanzien. Kann den Schlaf nach Abendwettkämpfen stören.',
    doping: { status: 'erlaubt', note: 'Nicht verboten, steht aber im WADA-Beobachtungsprogramm.' },
    contamination: 'gering',
    explain: 'Koffein ist das am besten untersuchte Mittel im Sport. Es wirkt vor allem im Kopf: Adenosin macht im Laufe des Tages müde, Koffein setzt sich auf dieselben Andockstellen und blockiert dieses Signal. Dadurch fühlt sich dieselbe Belastung leichter an.\n\nWichtig für Abendwettkämpfe: Koffein bleibt lange im Körper. Bei einer Halbwertszeit von 5 Stunden ist nach 5 Stunden noch die Hälfte da, nach 10 Stunden ein Viertel. Wer um 18 Uhr 200 mg nimmt, hat um Mitternacht noch spürbar Koffein im Blut.\n\nDie Wirkung ist individuell sehr verschieden. Manche Menschen bauen Koffein viermal langsamer ab als andere.',
    sources: ['issnCaffeine', 'pkCaffeine', 'ioc']
  },
  {
    id: 'creatine',
    name: 'Kreatin',
    aliases: ['Creatin', 'Creatine', 'Kreatinmonohydrat', 'Creatine Monohydrate', 'Monohydrat', 'Kre-Alkalyn', 'Creapure'],
    category: 'performance',
    unit: 'g',
    mechanism: 'Füllt den Phosphokreatin-Speicher im Muskel. Dieser liefert die Energie für die ersten Sekunden einer maximalen Belastung und wird zwischen Wiederholungen schneller wieder aufgefüllt.',
    effects: [
      { text: 'Verbessert Kraft, Maximalkraft und wiederholte kurze Sprints.', evidence: 'A' },
      { text: 'Unterstützt Trainingsanpassungen und Erholung bei harten Trainingsphasen.', evidence: 'A' },
      { text: 'Bis 30 g pro Tag über 5 Jahre in Studien sicher und gut verträglich.', evidence: 'A' }
    ],
    pk: {
      halfLife: null,
      tmax: null,
      duration: d(28, { note: 'Nicht die Einnahme wirkt, sondern der gefüllte Speicher: mit 3 g täglich etwa 4 Wochen, mit 20 g täglich 5–7 Tage bis zur Sättigung.', src: 'issnCreatine' })
    },
    dosing: { text: 'Dauerhaft 3–5 g pro Tag, Zeitpunkt egal. Schnelle Aufladung: 20 g pro Tag auf 4 Portionen verteilt über 5–7 Tage.', src: 'issnCreatine' },
    sideEffects: 'In den ersten Tagen 1–2 kg mehr Gewicht durch Wasser im Muskel. Bei hohen Einzeldosen Magen-Darm-Beschwerden.',
    interactions: 'Koffein und Kohlenhydrate beeinflussen die Aufnahme über den Kreatin-Transporter.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Kreatin ist nach Koffein das am besten belegte Mittel. Es wirkt nicht wie eine Tablette, die man kurz vor dem Wettkampf nimmt: Der Effekt entsteht dadurch, dass die Muskeln über Wochen mehr Kreatin speichern. Deshalb hat Kreatin auch keine sinnvolle Wirkspiegel-Kurve über den Tag.\n\nFür Sprintschwimmen ist das interessant, weil die ersten 10 bis 15 Sekunden eines 50-m-Rennens fast ausschließlich aus diesem Speicher bezahlt werden.\n\nZur Pharmakokinetik selbst gibt es nur wenige Daten. Die Übersichtsarbeit von Persky weist ausdrücklich darauf hin, dass Aufnahme und Abbau noch nicht vollständig verstanden sind.',
    sources: ['issnCreatine', 'pkCreatine', 'ioc']
  },
  {
    id: 'betaAlanine',
    name: 'Beta-Alanin',
    aliases: ['Beta Alanine', 'ß-Alanin', 'Carnosyn', 'Carnosin-Vorstufe'],
    category: 'performance',
    unit: 'g',
    mechanism: 'Baustein für Carnosin im Muskel. Carnosin puffert die Übersäuerung bei harten Belastungen von etwa 1 bis 4 Minuten ab.',
    effects: [
      { text: '4 Wochen mit 4–6 g täglich erhöhen das Carnosin im Muskel deutlich.', evidence: 'A' },
      { text: 'Verbessert Belastungen von 1 bis 4 Minuten Dauer.', evidence: 'A' },
      { text: 'Wirkung bei reiner Maximalkraft und sehr langer Ausdauer unklar.', evidence: 'C' }
    ],
    pk: {
      halfLife: null,
      tmax: null,
      duration: h(2, { note: 'Der Blutspiegel ist nach 2 Stunden wieder auf dem Ausgangswert. Der Nutzen entsteht erst über Wochen durch mehr Carnosin im Muskel (+42 bis +66 % nach 4 Wochen).', src: 'pkBetaAlanine' })
    },
    dosing: { text: '4–6 g pro Tag über mindestens 4 Wochen, in Einzelportionen von 1,6 g, um das Kribbeln zu vermeiden.', src: 'issnBetaAlanine' },
    sideEffects: 'Kribbeln auf der Haut (Parästhesie), harmlos. Tritt bei kleineren Einzeldosen kaum auf.',
    interactions: 'Zusammen mit Natriumbikarbonat möglicherweise additiv.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Beta-Alanin ist für 100-m- und 200-m-Strecken interessanter als für 50 m, weil es die Übersäuerung abpuffert. Das Kribbeln nach der Einnahme ist kein Zeichen von Wirkung, sondern nur eine Reizung der Hautnerven.\n\nWie bei Kreatin gilt: Entscheidend ist der Speicher im Muskel, nicht der Blutspiegel am Wettkampftag. Beta-Alanin am Tag des Rennens bringt nichts.',
    sources: ['issnBetaAlanine', 'pkBetaAlanine', 'ioc']
  },
  {
    id: 'sodiumBicarbonate',
    name: 'Natriumbikarbonat',
    aliases: ['Natron', 'Backpulver', 'Baking Soda', 'Bikarbonat', 'NaHCO3', 'Speisesoda', 'Natriumhydrogencarbonat'],
    category: 'performance',
    unit: 'g',
    mechanism: 'Erhöht die Pufferkapazität im Blut. Säure kann schneller aus dem Muskel abtransportiert werden.',
    effects: [
      { text: 'Verbessert hochintensive Belastungen von etwa 30 Sekunden bis 12 Minuten, auch im Schwimmen.', evidence: 'A' },
      { text: 'Wirkt bei Männern und Frauen, auch bei mehreren Starts hintereinander.', evidence: 'A' },
      { text: 'Ein Teil der Wirkung ist Placebo-Effekt.', evidence: 'B' }
    ],
    pk: {
      halfLife: null,
      tmax: min(120, { range: [30, 180], note: 'Der höchste Bikarbonat-Spiegel wird je nach Person und Dosis nach 30 bis 180 Minuten erreicht – individuell sehr verschieden, deshalb vorher ausprobieren.', src: 'pkBicarb' }),
      duration: null
    },
    dosing: { text: '0,2–0,5 g je kg Körpergewicht, 60–180 Minuten vorher. Bestwert 0,3 g/kg; mehr bringt nicht mehr, aber mehr Magenprobleme.', src: 'issnBicarb' },
    sideEffects: 'Völlegefühl, Übelkeit, Erbrechen, Bauchschmerzen. Kann die Leistung dadurch auch verschlechtern. Besser zu einer kohlenhydratreichen Mahlzeit oder in magensaftresistenten Kapseln.',
    interactions: 'Mit Kreatin oder Beta-Alanin möglicherweise additiv.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Natron ist das klassische Puffer-Mittel für 100 m und 200 m. Der Haken sind die Magenprobleme: Die Streuung zwischen Personen ist groß, sowohl beim Zeitpunkt des höchsten Spiegels (30 bis 180 Minuten) als auch bei der Verträglichkeit.\n\nDeshalb gilt die Regel: niemals zum ersten Mal am Wettkampftag. Erst im Training ausprobieren, in welcher Dosis und wie lange vorher es für dich passt.',
    sources: ['issnBicarb', 'pkBicarb', 'ioc']
  },
  {
    id: 'nitrate',
    name: 'Nitrat (Rote Bete)',
    aliases: ['Rote Bete', 'Rote Beete', 'Beetroot', 'Beetroot Juice', 'Rote-Bete-Saft', 'Nitrat', 'NO3', 'Beet It', 'Randen'],
    category: 'performance',
    unit: 'mmol',
    mechanism: 'Nitrat wird über Nitrit zu Stickstoffmonoxid. Das verbessert die Durchblutung und senkt den Sauerstoffbedarf der Muskelarbeit.',
    effects: [
      { text: 'Verbessert in etwa einem Drittel der Studien Spitzenleistung und Ermüdungswiderstand bei wiederholten Sprints (Verbesserungen um 1,2 bis 5,4 %).', evidence: 'B' },
      { text: 'Bei gut trainierten Sportlern schwächer wirksam als bei Freizeitsportlern.', evidence: 'B' }
    ],
    pk: {
      halfLife: null,
      tmax: min(150, { range: [120, 180], note: 'Einnahme üblicherweise 2,5 bis 3 Stunden vor der Belastung, weil der Nitrit-Spiegel im Blut dann am höchsten ist.', src: 'srNitrate' }),
      duration: null
    },
    dosing: { text: 'Akut 2,5–3 Stunden vorher (250–500 ml Saft). Über mehrere Tage: etwa 5–6 mmol Nitrat in 70 ml Saft, zweimal täglich, mindestens 3–6 Tage.', src: 'srNitrate' },
    sideEffects: 'Roter Urin und roter Stuhl (harmlos), Magen-Darm-Beschwerden.',
    interactions: 'Antibakterielles Mundwasser hebt die Wirkung auf, weil Bakterien im Mund Nitrat zu Nitrit umwandeln.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Rote-Bete-Saft gehört zu den vier Mitteln, die das IOC-Konsenspapier als „gut belegt“ einstuft. Für reine Sprintstrecken ist die Datenlage aber schwächer als für Ausdauer.\n\nEin oft übersehener Punkt: Die Umwandlung von Nitrat zu Nitrit passiert durch Bakterien im Mund. Wer antibakterielles Mundwasser benutzt, macht die Wirkung zunichte.',
    sources: ['srNitrate', 'ioc']
  },
  {
    id: 'wheyProtein',
    name: 'Whey-Protein',
    aliases: ['Whey', 'Molkenprotein', 'Molke', 'Eiweißpulver', 'Proteinpulver', 'Whey Isolat', 'Whey Konzentrat', 'WPI', 'WPC'],
    category: 'macronutrient',
    unit: 'g',
    mechanism: 'Liefert schnell verfügbare Aminosäuren, besonders Leucin, und regt damit den Muskelaufbau nach dem Training an.',
    effects: [
      { text: 'Deckt den erhöhten Eiweißbedarf bequem; der Nutzen kommt vom Eiweiß insgesamt, nicht vom Pulver an sich.', evidence: 'A' },
      { text: 'Unterstützt Muskelaufbau zusammen mit Krafttraining.', evidence: 'A' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Als Ergänzung zur normalen Ernährung, um auf den Tagesbedarf zu kommen. Das IOC-Papier betont: zuerst die Ernährung prüfen, dann ergänzen.', src: 'ioc' },
    sideEffects: 'Bei Laktoseunverträglichkeit Blähungen (Isolat enthält weniger Laktose).',
    interactions: 'Keine bekannt.',
    doping: { status: 'erlaubt', note: 'Nicht verboten, aber Proteinpulver gehören zu den am häufigsten verunreinigten Produkten. Nur getestete Produkte verwenden.' },
    contamination: 'mittel',
    explain: 'Eiweißpulver ist Nahrungsmittel, kein Wirkstoff. Es ist praktisch, wenn man sonst nicht genug Eiweiß zusammenbekommt, mehr aber nicht.\n\nWichtig für dich als Wettkampfschwimmer: Gerade bei Proteinpulvern und Pre-Workout-Produkten sind Verunreinigungen mit verbotenen Substanzen dokumentiert. Produkte von der Kölner Liste sind auf solche Stoffe getestet.\n\nKalorien und Makros einer Portion kannst du beim Eintragen mit erfassen, dann zählen sie in der Ernährung mit.',
    sources: ['ioc', 'koelnerListe']
  },
  {
    id: 'casein',
    name: 'Casein',
    aliases: ['Kasein', 'Micellar Casein', 'Mizellares Casein', 'Nachtprotein'],
    category: 'macronutrient',
    unit: 'g',
    mechanism: 'Gerinnt im Magen und gibt Aminosäuren über Stunden ab, anders als das schnelle Whey.',
    effects: [{ text: 'Deckt den Eiweißbedarf; langsamere Aufnahme als Whey.', evidence: 'B' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Als Ergänzung zur normalen Ernährung; Vorteile gegenüber anderem Eiweiß sind klein.', src: 'ioc' },
    sideEffects: 'Bei empfindlichem Magen Völlegefühl.',
    interactions: 'Keine bekannt.',
    doping: { status: 'erlaubt', note: 'Nicht verboten; dieselbe Verunreinigungsfrage wie bei anderen Proteinpulvern.' },
    contamination: 'mittel',
    explain: 'Casein wird oft als „Nachtprotein“ verkauft. Der Unterschied zu anderem Eiweiß liegt in der Geschwindigkeit der Aufnahme, nicht in einem eigenen Wirkmechanismus. Für die Gesamtbilanz zählt vor allem, wie viel Eiweiß über den Tag zusammenkommt.',
    sources: ['ioc']
  },
  {
    id: 'carbohydrate',
    name: 'Kohlenhydrate (Gel, Maltodextrin)',
    aliases: ['Maltodextrin', 'Kohlenhydratpulver', 'Energiegel', 'Gel', 'Sportgetränk', 'Isotonisch', 'Dextrose', 'Traubenzucker', 'Vitargo'],
    category: 'macronutrient',
    unit: 'g',
    mechanism: 'Füllt die Kohlenhydratspeicher und hält den Blutzucker bei langen Belastungen stabil.',
    effects: [
      { text: 'Verbessert Leistung bei Belastungen über etwa 60 bis 90 Minuten.', evidence: 'A' },
      { text: 'Bei kurzen Sprintstrecken kein Leistungseffekt, aber nützlich zwischen mehreren Starts an einem Wettkampftag.', evidence: 'B' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Nach Belastungsdauer; gehört zur Ernährungsplanung, nicht zu den Leistungsmitteln im engeren Sinn.', src: 'ioc' },
    sideEffects: 'Magen-Darm-Beschwerden bei zu hoher Konzentration.',
    interactions: 'Keine bekannt.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Kohlenhydrate sind kein Supplement im eigentlichen Sinn, sondern Energie in bequemer Form. Für dich als Sprinter ist das vor allem an langen Wettkampftagen mit mehreren Starts und Vorläufen wichtig, weniger für das einzelne Rennen.',
    sources: ['ioc']
  },
  {
    id: 'vitaminD',
    name: 'Vitamin D3',
    aliases: ['Cholecalciferol', 'Vitamin D', 'D3', 'Colecalciferol', 'Sonnenvitamin'],
    category: 'micronutrient',
    unit: 'I.E.',
    mechanism: 'Hormonähnlicher Stoff, der im Körper aus Sonnenlicht gebildet wird. Wirkt auf Knochen, Muskel und Immunsystem.',
    effects: [
      { text: 'Behebt einen Mangel. Ein Mangel ist bei Hallensportlern im Winter häufig.', evidence: 'A' },
      { text: 'Ohne Mangel kaum Leistungseffekt.', evidence: 'B' }
    ],
    pk: {
      halfLife: d(82, { range: [33, 111], note: 'Halbwertszeit des Speicherwerts 25-OH-Vitamin-D im Blut, nicht des Vitamins selbst. Deshalb wirkt eine Änderung erst über Monate.', src: 'pkVitD' }),
      tmax: null,
      duration: null
    },
    dosing: { text: 'Nach Blutwert. EFSA-Obergrenze für Erwachsene: 100 µg = 4000 I.E. pro Tag. 1 µg entspricht 40 I.E.', src: 'efsa' },
    sideEffects: 'Erst bei dauerhaft sehr hohen Dosen: zu viel Kalzium im Blut, Nierensteine.',
    interactions: 'Wird oft mit Vitamin K2 kombiniert.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Vitamin D ist der Fall, in dem eine Blutuntersuchung mehr wert ist als jede Empfehlung. Nur sie zeigt, ob du überhaupt zu wenig hast.\n\nDie lange Halbwertszeit des Speicherwerts (rund 80 Tage) erklärt, warum sich nach einer Änderung der Dosis erst nach Monaten ein neuer Gleichgewichtswert einstellt – und warum ein einzelner vergessener Tag keine Rolle spielt.',
    sources: ['pkVitD', 'efsa', 'ioc']
  },
  {
    id: 'vitaminK2',
    name: 'Vitamin K2',
    aliases: ['Menachinon', 'MK-7', 'MK7', 'Menaquinone', 'K2'],
    category: 'micronutrient',
    unit: 'µg',
    mechanism: 'Aktiviert Eiweiße, die Kalzium in den Knochen einbauen.',
    effects: [{ text: 'Rolle im Knochenstoffwechsel belegt; eigener Leistungseffekt im Sport nicht gezeigt.', evidence: 'C' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Üblich 50–200 µg täglich, meist zusammen mit Vitamin D3. Keine EFSA-Obergrenze festgelegt.', src: 'efsa' },
    sideEffects: 'Kaum bekannt.',
    interactions: 'Wichtig: Kann die Wirkung von Gerinnungshemmern (Marcumar, Warfarin) abschwächen.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Vitamin K2 wird fast immer zusammen mit Vitamin D verkauft. Die Begründung ist, dass D die Kalziumaufnahme erhöht und K2 das Kalzium in den Knochen lenkt. Für die Knochengesundheit ist das plausibel, für die Schwimmleistung gibt es keine Daten.',
    sources: ['efsa']
  },
  {
    id: 'magnesium',
    name: 'Magnesium',
    aliases: ['Magnesiumbisglycinat', 'Bisglycinat', 'Magnesiumcitrat', 'Citrat', 'Magnesiumoxid', 'Magnesiummalat', 'Mg', 'Magnesium Glycinat'],
    category: 'micronutrient',
    unit: 'mg',
    mechanism: 'Beteiligt an über 300 Enzymreaktionen, darunter Energiebereitstellung und Muskelentspannung.',
    effects: [
      { text: 'Behebt einen Mangel.', evidence: 'A' },
      { text: 'Besserer Schlaf und weniger Krämpfe vor allem bei Mangel; ohne Mangel dünne Datenlage.', evidence: 'C' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Es zählt der reine Magnesiumanteil („davon Magnesium“). EFSA-Obergrenze aus Nahrungsergänzung: 250 mg pro Tag zusätzlich.', src: 'efsa' },
    sideEffects: 'Durchfall, vor allem bei Oxid und Citrat in höherer Dosis. Bisglycinat ist besser verträglich.',
    interactions: 'Kann die Aufnahme von Antibiotika und Eisen verringern, deshalb zeitlich versetzt einnehmen.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Bei Magnesium kommt es auf zwei Dinge an: die Form und den reinen Anteil. Auf der Packung steht oft die Menge der Verbindung, nicht die Menge Magnesium darin. Bisglycinat ist gut verträglich, Oxid wird schlecht aufgenommen und wirkt eher abführend.\n\nDie Belege für besseren Schlaf oder weniger Krämpfe sind schwach, solange kein Mangel vorliegt.',
    sources: ['efsa', 'ioc']
  },
  {
    id: 'zinc',
    name: 'Zink',
    aliases: ['Zn', 'Zinkgluconat', 'Zinkpicolinat', 'Zinkbisglycinat'],
    category: 'micronutrient',
    unit: 'mg',
    mechanism: 'Spurenelement für Immunsystem, Wundheilung und Hormonstoffwechsel.',
    effects: [
      { text: 'Behebt einen Mangel.', evidence: 'A' },
      { text: 'Kann die Dauer einer Erkältung etwas verkürzen; Studien uneinheitlich.', evidence: 'B' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'EFSA-Obergrenze für Erwachsene: 25 mg pro Tag aus allen Quellen.', src: 'efsa' },
    sideEffects: 'Übelkeit auf nüchternen Magen. Dauerhaft hohe Dosen stören den Kupferhaushalt.',
    interactions: 'Hemmt die Aufnahme von Kupfer und Eisen.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Zink ist eines der Mittel, bei denen „mehr“ schnell schadet. Dauerhaft hohe Zinkgaben verdrängen Kupfer. Als Dauerlösung ohne nachgewiesenen Mangel ist Zink nicht sinnvoll.',
    sources: ['efsa', 'ioc']
  },
  {
    id: 'iron',
    name: 'Eisen',
    aliases: ['Fe', 'Eisenbisglycinat', 'Eisensulfat', 'Ferro', 'Ferritin'],
    category: 'micronutrient',
    unit: 'mg',
    mechanism: 'Baustein des roten Blutfarbstoffs, der Sauerstoff transportiert.',
    effects: [
      { text: 'Behebt einen Eisenmangel und verbessert dann die Ausdauerleistung deutlich.', evidence: 'A' },
      { text: 'Ohne Mangel kein Leistungsvorteil, aber Risiko durch Überladung.', evidence: 'A' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Nur nach Blutwert (Ferritin) und möglichst ärztlich begleitet. Das IOC-Papier nennt Eisenmangel als einen der wenigen klaren Gründe für eine Ergänzung.', src: 'ioc' },
    sideEffects: 'Verstopfung, dunkler Stuhl, Magenschmerzen.',
    interactions: 'Kaffee, Tee, Kalzium und Zink hemmen die Aufnahme; Vitamin C verbessert sie.',
    doping: { status: 'erlaubt', note: 'Nicht verboten. Eiseninfusionen ohne medizinischen Grund fallen jedoch unter die Infusionsregel der WADA.' },
    contamination: 'gering',
    explain: 'Eisen ist kein Mittel zum Ausprobieren. Zu wenig Eisen kostet deutlich Leistung, zu viel schadet der Leber. Deshalb gilt: messen, dann entscheiden.\n\nAchtung bei der Infusionsregel: Mehr als 100 ml Infusion innerhalb von 12 Stunden ohne medizinischen Grund ist bei der WADA verboten, auch wenn der Stoff selbst erlaubt ist.',
    sources: ['ioc', 'wada']
  },
  {
    id: 'calcium',
    name: 'Kalzium',
    aliases: ['Calcium', 'Ca', 'Calciumcarbonat', 'Kalziumcitrat'],
    category: 'micronutrient',
    unit: 'mg',
    mechanism: 'Baustein der Knochen und nötig für die Muskelkontraktion.',
    effects: [{ text: 'Wichtig für die Knochengesundheit, besonders bei niedriger Energiezufuhr.', evidence: 'A' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Vorrangig über die Ernährung. Ergänzung vor allem bei zu geringer Zufuhr oder Knochenproblemen.', src: 'ioc' },
    sideEffects: 'Verstopfung, bei hohen Dosen Nierensteine.',
    interactions: 'Hemmt die Eisenaufnahme.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Für Schwimmer ist Kalzium interessanter als es klingt: Schwimmen belastet die Knochen weniger als Laufen oder Springen, weil das Wasser trägt. Eine gute Kalzium- und Vitamin-D-Versorgung und Krafttraining an Land sind daher wichtig für die Knochendichte.',
    sources: ['ioc']
  },
  {
    id: 'omega3',
    name: 'Omega-3 (EPA/DHA)',
    aliases: ['Fischöl', 'Fish Oil', 'EPA', 'DHA', 'Algenöl', 'Omega 3', 'Lachsöl', 'Krillöl'],
    category: 'micronutrient',
    unit: 'mg',
    mechanism: 'Fettsäuren, die in Zellmembranen eingebaut werden und entzündungsdämpfend wirken.',
    effects: [
      { text: 'Gesundheitliche Effekte auf Herz und Kreislauf belegt.', evidence: 'A' },
      { text: 'Weniger Muskelkater und bessere Erholung: Studien uneinheitlich.', evidence: 'B' },
      { text: 'Direkter Leistungseffekt im Sport nicht belegt.', evidence: 'C' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Übliche Studiendosen liegen bei 1–3 g EPA+DHA pro Tag; Wirkung baut sich über Wochen auf.', src: 'ioc' },
    sideEffects: 'Fischiges Aufstoßen, bei hohen Dosen längere Blutungszeit.',
    interactions: 'Vorsicht mit Gerinnungshemmern.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Omega-3 ist vor allem ein Gesundheitsthema, kein Leistungsthema. Die Vorstellung, damit Muskelkater wegzubekommen, ist verlockend, die Studien dazu widersprechen sich aber. Ein Punkt wird oft vergessen: Entzündung nach dem Training ist Teil der Anpassung. Sie dauerhaft zu dämpfen, kann den Trainingseffekt auch abschwächen.',
    sources: ['ioc']
  },
  {
    id: 'vitaminC',
    name: 'Vitamin C',
    aliases: ['Ascorbinsäure', 'Ascorbat', 'Ascorbic Acid'],
    category: 'micronutrient',
    unit: 'mg',
    mechanism: 'Antioxidans und nötig für die Kollagenbildung.',
    effects: [
      { text: 'Verkürzt bei Erkältungen die Dauer geringfügig; verhindert sie nicht.', evidence: 'B' },
      { text: 'Hohe Dosen rund ums Training können die Trainingsanpassung abschwächen.', evidence: 'B' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Über die Ernährung gut zu decken. Das IOC-Papier rät von hohen Antioxidantien-Dosen rund ums Training ab.', src: 'ioc' },
    sideEffects: 'Durchfall ab etwa 1 g, bei Veranlagung Nierensteine.',
    interactions: 'Verbessert die Eisenaufnahme.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Vitamin C ist das Beispiel dafür, dass mehr nicht besser ist. Hoch dosierte Antioxidantien fangen genau die Sauerstoffradikale ab, die als Signal für die Anpassung an das Training dienen. Rund um harte Trainingsphasen ist Zurückhaltung sinnvoll. Für die Kollagenbildung in Sehnen wird Vitamin C dagegen zusammen mit Gelatine eingesetzt.',
    sources: ['ioc']
  },
  {
    id: 'vitaminE',
    name: 'Vitamin E',
    aliases: ['Tocopherol', 'Alpha-Tocopherol'],
    category: 'micronutrient',
    unit: 'mg',
    mechanism: 'Fettlösliches Antioxidans in Zellmembranen.',
    effects: [{ text: 'Kein belegter Leistungsnutzen; hohe Dosen können der Anpassung schaden.', evidence: 'B' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'EFSA-Obergrenze: 300 mg Alpha-Tocopherol-Äquivalente pro Tag.', src: 'efsa' },
    sideEffects: 'Bei hohen Dosen erhöhte Blutungsneigung.',
    interactions: 'Vorsicht mit Gerinnungshemmern.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Vitamin E gehört zu den Mitteln, die lange als „gut gegen Zellschäden“ galten. Im Sport hat sich daraus kein Nutzen ergeben, eher das Gegenteil, wenn man hoch dosiert.',
    sources: ['efsa', 'ioc']
  },
  {
    id: 'multivitamin',
    name: 'Multivitaminpräparat',
    aliases: ['Multivitamin', 'Multi', 'A-Z Tabletten', 'Vitaminkomplex'],
    category: 'micronutrient',
    unit: 'Stück',
    mechanism: 'Mischung vieler Vitamine und Mineralstoffe, meist um die empfohlene Tagesmenge herum.',
    effects: [{ text: 'Kann Versorgungslücken schließen, ersetzt aber keine Ernährungsumstellung und bringt ohne Mangel keinen Leistungsvorteil.', evidence: 'B' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Das IOC-Papier empfiehlt, zuerst die Ernährung zu prüfen und gezielt zu ergänzen statt pauschal.', src: 'ioc' },
    sideEffects: 'Bei Kombination mit Einzelpräparaten Gefahr der Überdosierung.',
    interactions: 'Siehe die Einzelstoffe.',
    doping: { status: 'erlaubt', note: 'Nicht verboten, aber bei Mischpräparaten ist die Verunreinigungsgefahr höher.' },
    contamination: 'mittel',
    explain: 'Ein Multivitaminpräparat ist eine Versicherung mit unklarem Nutzen. Der Haken: Wenn du zusätzlich Einzelpräparate nimmst, addieren sich die Mengen und du kannst unbemerkt über die Obergrenzen kommen. Deshalb lohnt es sich, im Tagebuch wirklich alles einzutragen.',
    sources: ['ioc']
  },
  {
    id: 'electrolytes',
    name: 'Elektrolyte (Natrium)',
    aliases: ['Salztabletten', 'Elektrolyt', 'Natrium', 'Salz', 'Rehydratation', 'ORS', 'Sodium'],
    category: 'macronutrient',
    unit: 'mg',
    mechanism: 'Ersetzt mit dem Schweiß verlorene Mineralstoffe und hilft, Flüssigkeit im Körper zu halten.',
    effects: [
      { text: 'Verbessert das Wiederauffüllen des Flüssigkeitshaushalts nach starkem Schwitzen.', evidence: 'A' },
      { text: 'Bei kurzen Belastungen im Wasser kaum relevant.', evidence: 'B' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Richtet sich nach Schweißverlust und Dauer der Belastung.', src: 'ioc' },
    sideEffects: 'Übelkeit, Durst, bei Nierenerkrankungen problematisch.',
    interactions: 'Keine bekannt.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Beim Schwimmen merkt man das Schwitzen kaum, weil es das Wasser abwäscht. Verloren geht die Flüssigkeit trotzdem, besonders in warmen Hallen und bei langen Wettkampftagen.',
    sources: ['ioc']
  },
  {
    id: 'hmb',
    name: 'HMB',
    aliases: ['Beta-Hydroxy-Beta-Methylbutyrat', 'Hydroxymethylbutyrat', 'HMB-FA'],
    category: 'performance',
    unit: 'g',
    mechanism: 'Abbauprodukt der Aminosäure Leucin; soll den Muskelabbau bremsen.',
    effects: [{ text: 'Ergebnisse widersprüchlich; deutliche Effekte vor allem in Studien mit methodischen Schwächen.', evidence: 'C' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'In Studien meist 3 g pro Tag; das IOC-Papier zählt HMB nicht zu den gut belegten Mitteln.', src: 'ioc' },
    sideEffects: 'Kaum berichtet.',
    interactions: 'Keine bekannt.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'mittel',
    explain: 'HMB wird seit Jahren als Mittel gegen Muskelabbau beworben. Die auffällig großen Effekte stammen fast alle aus wenigen Arbeitsgruppen; unabhängige Studien finden deutlich weniger. Ein gutes Beispiel dafür, warum die Zahl der Studien allein nichts sagt.',
    sources: ['ioc']
  },
  {
    id: 'glutamine',
    name: 'Glutamin',
    aliases: ['L-Glutamin', 'Glutamine'],
    category: 'performance',
    unit: 'g',
    mechanism: 'Aminosäure, die Immunzellen und Darmzellen als Brennstoff nutzen.',
    effects: [{ text: 'Kein belegter Nutzen für Leistung oder Infektabwehr bei gesunden Sportlern.', evidence: 'C' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Keine belegte wirksame Dosis im Sport.', src: 'ioc' },
    sideEffects: 'Kaum berichtet.',
    interactions: 'Keine bekannt.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Glutamin war in den 1990er-Jahren groß im Gespräch, weil der Blutspiegel nach harter Belastung sinkt. Die Schlussfolgerung, dass eine Ergänzung dann vor Infekten schützt, hat sich in Studien nicht bestätigt.',
    sources: ['ioc']
  },
  {
    id: 'carnitine',
    name: 'L-Carnitin',
    aliases: ['Carnitin', 'Acetyl-L-Carnitin', 'ALCAR', 'L-Carnitin-L-Tartrat', 'Levocarnitin'],
    category: 'performance',
    unit: 'g',
    mechanism: 'Schleust Fettsäuren in die Mitochondrien, wo sie verbrannt werden.',
    effects: [
      { text: 'Kein belegter Effekt auf Fettverbrennung oder Gewichtsabnahme in üblicher Dosierung.', evidence: 'C' },
      { text: 'Hinweise auf etwas bessere Erholung; Datenlage dünn.', evidence: 'C' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Keine belegte wirksame Dosis für Leistung; das IOC-Papier führt Carnitin nicht als belegt.', src: 'ioc' },
    sideEffects: 'Fischiger Körpergeruch, Magen-Darm-Beschwerden.',
    interactions: 'Keine bekannt.',
    doping: { status: 'erlaubt', note: 'Als Nahrungsergänzung nicht verboten. Carnitin-Infusionen über 100 ml in 12 Stunden fallen unter die Infusionsregel.' },
    contamination: 'gering',
    explain: 'L-Carnitin ist der Klassiker unter den „Fettverbrennern“. Der Gedanke klingt logisch, der Engpass beim Fettstoffwechsel liegt aber nicht beim Carnitin, sondern anderswo. Deshalb ändert mehr Carnitin im Blut praktisch nichts.',
    sources: ['ioc', 'wada']
  },
  {
    id: 'collagen',
    name: 'Kollagen / Gelatine',
    aliases: ['Collagen', 'Kollagenpeptide', 'Gelatine', 'Gelatin', 'Collagen Peptides', 'Kollagenhydrolysat'],
    category: 'performance',
    unit: 'g',
    mechanism: 'Liefert Bausteine für Sehnen und Bänder. Wird zusammen mit Vitamin C und einem Reiz auf die Sehne eingesetzt.',
    effects: [{ text: 'Hinweise auf bessere Sehnen- und Bandgesundheit; Studien klein, Ergebnisse uneinheitlich.', evidence: 'C' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'In Studien meist 15 g Gelatine mit Vitamin C, etwa eine Stunde vor einer gezielten Belastung der Sehne.', src: 'ioc' },
    sideEffects: 'Kaum berichtet.',
    interactions: 'Keine bekannt.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Kollagen ist eines der wenigen Mittel, bei denen es weniger um Leistung als um Verletzungsvorbeugung geht, zum Beispiel für die Schulter. Die Idee: Bausteine bereitstellen, kurz bevor man die Sehne belastet. Die Studien dazu sind klein und noch nicht eindeutig.',
    sources: ['ioc']
  },
  {
    id: 'probiotics',
    name: 'Probiotika',
    aliases: ['Probiotikum', 'Lactobacillus', 'Bifidobacterium', 'Darmbakterien', 'Milchsäurebakterien'],
    category: 'recovery',
    unit: 'Stück',
    mechanism: 'Lebende Bakterien, die die Darmflora beeinflussen.',
    effects: [
      { text: 'Können Atemwegsinfekte und Magen-Darm-Beschwerden bei Sportlern etwas verringern; Wirkung hängt stark vom Bakterienstamm ab.', evidence: 'B' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Stammabhängig; Ergebnisse eines Produkts lassen sich nicht auf andere übertragen.', src: 'ioc' },
    sideEffects: 'Blähungen in den ersten Tagen. Vorsicht bei stark geschwächtem Immunsystem.',
    interactions: 'Antibiotika zeitversetzt einnehmen.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Bei Probiotika gilt stärker als überall sonst: Der Stamm entscheidet. „Probiotikum“ ist kein Wirkstoff, sondern eine Produktkategorie. Eine Studie zu einem bestimmten Stamm sagt nichts über ein anderes Produkt im Regal.',
    sources: ['ioc']
  },
  {
    id: 'tartCherry',
    name: 'Sauerkirsche / Polyphenole',
    aliases: ['Montmorency', 'Tart Cherry', 'Sauerkirschsaft', 'Kirschsaft', 'Polyphenole', 'Anthocyane'],
    category: 'recovery',
    unit: 'ml',
    mechanism: 'Pflanzenstoffe mit entzündungsdämpfender Wirkung.',
    effects: [{ text: 'Hinweise auf weniger Muskelkater und bessere Erholung nach harten Einheiten; Studien klein.', evidence: 'C' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'In Studien meist Saft oder Konzentrat über mehrere Tage rund um die Belastung.', src: 'ioc' },
    sideEffects: 'Zuckergehalt des Safts, Magen-Darm-Beschwerden.',
    interactions: 'Wie bei anderen Antioxidantien: Dauergebrauch kann die Anpassung dämpfen.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Sauerkirschsaft wird für Wettkampfphasen mit mehreren Starts kurz hintereinander untersucht, in denen Erholung wichtiger ist als Anpassung. Genau dort könnte ein entzündungsdämpfendes Mittel passen – während es im Aufbautraining eher stört.',
    sources: ['ioc']
  },
  {
    id: 'citrulline',
    name: 'Citrullin',
    aliases: ['L-Citrullin', 'Citrullin-Malat', 'Citrulline Malate', 'Citrullinmalat', 'Wassermelone'],
    category: 'performance',
    unit: 'g',
    mechanism: 'Vorstufe von Arginin und damit von Stickstoffmonoxid; soll die Durchblutung verbessern.',
    effects: [{ text: 'Hinweise auf mehr Wiederholungen im Krafttraining und weniger Muskelkater; Studien klein und uneinheitlich.', evidence: 'C' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'In Studien meist 6–8 g Citrullin-Malat etwa eine Stunde vorher; keine belegte optimale Dosis.', src: 'ioc' },
    sideEffects: 'Magen-Darm-Beschwerden bei höheren Dosen.',
    interactions: 'Keine bekannt.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'mittel',
    explain: 'Citrullin ist der Hauptbestandteil vieler „Pump“-Produkte. Es erhöht den Argininspiegel im Blut zuverlässiger als Arginin selbst. Ob daraus auch bessere Leistung wird, ist offen.\n\nVorsicht bei Pre-Workout-Mischungen: Dort sind Verunreinigungen mit verbotenen Stimulanzien dokumentiert.',
    sources: ['ioc', 'koelnerListe']
  },
  {
    id: 'arginine',
    name: 'Arginin',
    aliases: ['L-Arginin', 'Arginine', 'AAKG', 'Arginin-Alpha-Ketoglutarat'],
    category: 'performance',
    unit: 'g',
    mechanism: 'Aminosäure und Vorstufe von Stickstoffmonoxid.',
    effects: [{ text: 'Kein belegter Leistungseffekt; wird im Darm und in der Leber weitgehend abgebaut, bevor es wirken kann.', evidence: 'C' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Keine belegte wirksame Dosis.', src: 'ioc' },
    sideEffects: 'Durchfall bei höheren Dosen.',
    interactions: 'Keine bekannt.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Arginin ist das ältere Geschwister von Citrullin. Der Haken: Ein großer Teil wird schon im Darm abgebaut, der Blutspiegel steigt kaum. Deshalb ist man in der Forschung auf Citrullin umgestiegen.',
    sources: ['ioc']
  },
  {
    id: 'tyrosine',
    name: 'Tyrosin',
    aliases: ['L-Tyrosin', 'Tyrosine', 'NALT', 'N-Acetyl-L-Tyrosin'],
    category: 'performance',
    unit: 'g',
    mechanism: 'Baustein für Dopamin und Noradrenalin; soll bei Belastung durch Hitze oder Stress helfen.',
    effects: [{ text: 'Hinweise auf bessere geistige Leistung unter Stress oder Hitze; kein klarer Effekt auf die körperliche Leistung.', evidence: 'C' }],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'In Studien meist um 150 mg je kg Körpergewicht; keine etablierte Sportdosis.', src: 'ioc' },
    sideEffects: 'Übelkeit, Kopfschmerzen bei hohen Dosen.',
    interactions: 'Vorsicht bei Schilddrüsenerkrankungen und MAO-Hemmern.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Tyrosin wird vor allem für Situationen untersucht, in denen der Kopf müde wird: Hitze, Schlafmangel, lange Wettkampftage. Für die reine Sprintleistung gibt es keine Belege.',
    sources: ['ioc']
  },
  {
    id: 'taurine',
    name: 'Taurin',
    aliases: ['Taurine', 'Tauric Acid', '2-Aminoethansulfonsäure'],
    category: 'performance',
    unit: 'g',
    mechanism: 'Aminosäureähnlicher Stoff, der in Muskel und Nervensystem viele Aufgaben hat, darunter den Kalziumhaushalt der Muskelzelle.',
    effects: [
      { text: 'Verbessert die Ausdauerleistung leicht (mittlere Effektstärke 0,40 in der Meta-Analyse).', evidence: 'B' },
      { text: 'Die Dosis zwischen 1 und 6 g machte in den Studien keinen Unterschied.', evidence: 'B' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'Einzelgaben von 1–6 g wirkten in der Meta-Analyse gleich gut; auch eine einmalige Gabe genügte.', src: 'maTaurine' },
    sideEffects: 'Kaum berichtet.',
    interactions: 'Oft mit Koffein kombiniert (Energy Drinks); die Einzelwirkungen sind dann nicht zu trennen.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Taurin kennen die meisten aus Energy Drinks. In der Meta-Analyse von Waldron verbesserte eine Einzelgabe die Ausdauerleistung messbar, allerdings mit nur zehn eingeschlossenen Studien und ohne erkennbare Dosisabhängigkeit. Das ist ein Hinweis, keine gesicherte Wirkung.',
    sources: ['maTaurine']
  },
  {
    id: 'theanine',
    name: 'L-Theanin',
    aliases: ['Theanin', 'Theanine', 'Suntheanine', 'Grüntee-Aminosäure'],
    category: 'recovery',
    unit: 'mg',
    mechanism: 'Aminosäure aus grünem Tee; dämpft die unruhige Seite der Koffeinwirkung.',
    effects: [
      { text: 'Zusammen mit Koffein bessere Aufmerksamkeit und weniger Ablenkbarkeit als Koffein allein.', evidence: 'C' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'In der Studie 100 mg Theanin zusammen mit 50 mg Koffein; Wirkung nach 60 bis 90 Minuten messbar.', src: 'rctTheanine' },
    sideEffects: 'Kaum berichtet.',
    interactions: 'Wird gezielt mit Koffein kombiniert.',
    doping: { status: 'erlaubt', note: 'Nicht verboten.' },
    contamination: 'gering',
    explain: 'Theanin ist der Grund, warum grüner Tee ruhiger wach macht als Kaffee. Die Kombination mit Koffein ist in kleinen Studien untersucht und schnitt bei Aufmerksamkeitsaufgaben besser ab als Koffein allein. Eine große Studienlage gibt es nicht.',
    sources: ['rctTheanine']
  },
  {
    id: 'ashwagandha',
    name: 'Ashwagandha',
    aliases: ['Withania somnifera', 'Withania', 'Schlafbeere', 'Winterkirsche', 'KSM-66', 'Sensoril'],
    category: 'herbal',
    unit: 'mg',
    mechanism: 'Pflanzenextrakt, der auf die Stressachse (Cortisol) wirken soll.',
    effects: [
      { text: 'Verringert Angstwerte und verbessert Einschlafzeit, Schlafdauer und Schlafqualität in einer Meta-Analyse aus 5 Studien (254 Personen).', evidence: 'C' },
      { text: 'Die Ergebnisse schwanken stark zwischen den Studien; größere Untersuchungen fehlen.', evidence: 'C' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: { text: 'In Studien meist 300–600 mg Extrakt pro Tag.', src: 'maAshwagandha' },
    sideEffects: 'Magen-Darm-Beschwerden, Müdigkeit. Selten sind Leberschäden beschrieben. Nicht in der Schwangerschaft.',
    interactions: 'Kann beruhigende Mittel und Schilddrüsenhormone beeinflussen.',
    doping: { status: 'erlaubt', note: 'Nicht verboten; pflanzliche Extrakte sind aber häufiger verunreinigt.' },
    contamination: 'mittel',
    explain: 'Ashwagandha ist derzeit sehr beliebt. Die Meta-Analyse fand einen deutlichen Effekt auf Angst und Schlaf, warnt aber selbst: nur fünf Studien, 254 Personen, und die Streuung zwischen den Studien war extrem hoch (I² = 98 %). Das heißt, die Studien widersprechen sich stark.\n\nDie Autoren fordern ausdrücklich größere Untersuchungen, bevor man von gesicherter Wirkung sprechen kann. Zu beachten sind außerdem die wenigen beschriebenen Leberprobleme.',
    sources: ['maAshwagandha']
  },
  {
    id: 'melatonin',
    name: 'Melatonin',
    aliases: ['Schlafhormon', 'Melatonine', 'N-Acetyl-5-methoxytryptamin'],
    category: 'recovery',
    unit: 'mg',
    mechanism: 'Hormon, das dem Körper „Nacht“ signalisiert und die innere Uhr verschiebt.',
    effects: [
      { text: 'Verkürzt die Einschlafzeit etwas.', evidence: 'A' },
      { text: 'Hilft vor allem bei verschobenem Rhythmus, etwa nach Reisen oder spätem Training.', evidence: 'A' }
    ],
    pk: {
      halfLife: min(45, { range: [28, 126], note: 'Sehr kurz. Deshalb wirkt eine normale Tablette nur beim Einschlafen, nicht beim Durchschlafen.', src: 'pkMelatonin' }),
      tmax: min(50, { note: 'Höchster Blutspiegel etwa 50 Minuten nach einer normalen Tablette.', src: 'pkMelatonin' }),
      duration: null
    },
    dosing: { text: 'In Studien 0,3 bis 100 mg; schon 0,5–1 mg wirken, höhere Dosen bringen meist nichts mehr. Nur etwa 15 % des Geschluckten kommen im Blut an.', src: 'pkMelatonin' },
    sideEffects: 'Morgendliche Müdigkeit, lebhafte Träume, Kopfschmerzen.',
    interactions: 'Koffein, Rauchen, Pille und Fluvoxamin verändern den Abbau deutlich.',
    doping: { status: 'erlaubt', note: 'Nicht verboten. In Deutschland je nach Dosis als Nahrungsergänzung oder Arzneimittel geführt.' },
    contamination: 'gering',
    explain: 'Melatonin ist kein Schlafmittel im klassischen Sinn, sondern ein Zeitgeber. Entscheidend ist der Zeitpunkt, nicht die Menge.\n\nDie Zahlen aus der systematischen Übersicht erklären vieles: höchster Spiegel nach etwa 50 Minuten, Halbwertszeit etwa 45 Minuten. Nach drei Stunden ist fast nichts mehr da. Wer um 3 Uhr nachts aufwacht, dem hilft die Tablette von 22 Uhr nicht mehr. Außerdem kommen nur rund 15 % der Tablette überhaupt im Blut an, und das schwankt zwischen Personen stark.',
    sources: ['pkMelatonin']
  },
  {
    id: 'pseudoephedrine',
    name: 'Pseudoephedrin',
    aliases: ['Pseudoephedrine', 'Sudafed', 'Rhinopront', 'Aspirin Complex', 'Schnupfenmittel'],
    category: 'performance',
    unit: 'mg',
    mechanism: 'Abschwellendes Mittel bei Erkältung; wirkt in höherer Dosis anregend auf Kreislauf und Nervensystem.',
    effects: [
      { text: 'Hinweise auf Leistungsverbesserung erst in hoher Dosis, deutlich über der Erkältungsdosis.', evidence: 'C' }
    ],
    pk: { halfLife: null, tmax: null, duration: null },
    dosing: null,
    sideEffects: 'Herzrasen, Blutdruckanstieg, Unruhe, Schlafstörungen.',
    doping: { status: 'grenzwert', wadaClass: 'S6 (Stimulanzien), im Wettkampf', note: 'Im Wettkampf ab einem Grenzwert von 150 Mikrogramm je Milliliter Urin verboten. Die normale Erkältungsdosis liegt meist darunter, hohe oder späte Einnahme kann den Wert aber überschreiten.' },
    contamination: 'gering',
    explain: 'Das ist der häufigste unbeabsichtigte Dopingfall überhaupt: ein Schnupfenmittel aus der Apotheke. Pseudoephedrin ist nicht grundsätzlich verboten, aber im Wettkampf gilt ein Grenzwert im Urin.\n\nDeshalb absichtlich keine Dosierungsangabe in dieser App. Wenn du eine Erkältung hast und vor einem Wettkampf stehst, ist das eine Frage für die NADA-Datenbank oder einen Sportarzt, nicht für eine Trainings-App.\n\nSicherer Weg: Erkältungsmittel vor dem Kauf in der NADA-Medikamentendatenbank prüfen.',
    sources: ['wada', 'nada']
  },
  {
    id: 'anabolicSteroids',
    name: 'Anabole Steroide (z. B. Testosteron)',
    aliases: ['Testosteron', 'Anabolika', 'Steroide', 'Nandrolon', 'Stanozolol', 'Trenbolon', 'Boldenon', 'Metandienon', 'AAS', 'Anabolic Steroids', 'Kur'],
    category: 'banned',
    unit: null,
    mechanism: 'Künstliche Abkömmlinge des männlichen Geschlechtshormons. Sie binden an den Androgenrezeptor und steigern den Aufbau von Muskeleiweiß deutlich.',
    effects: [
      { text: 'Steigern Muskelmasse und Kraft stark, auch ohne Training messbar.', evidence: 'A' },
      { text: 'Verkürzen die Erholung und erlauben härteres Training.', evidence: 'A' }
    ],
    pk: null,
    dosing: null,
    sideEffects: 'Herzmuskelverdickung und erhöhtes Herzinfarktrisiko, Leberschäden, Bluthochdruck, Zusammenbruch der eigenen Hormonproduktion, Hodenschrumpfung, Unfruchtbarkeit, Brustbildung beim Mann, Akne, Haarausfall, Aggressivität und Depression. Bei Jugendlichen zusätzlich vorzeitiger Schluss der Wachstumsfugen, also bleibend geringere Körpergröße.',
    interactions: 'Verstärken Gerinnungshemmer und Blutzuckermedikamente.',
    doping: { status: 'verboten', wadaClass: 'S1 (Anabole Wirkstoffe), jederzeit verboten', note: 'Jederzeit verboten, im und außerhalb des Wettkampfs. Besitz und Weitergabe sind in Deutschland zusätzlich nach dem Anti-Doping-Gesetz strafbar.' },
    contamination: 'hoch',
    explain: 'Anabole Steroide sind die klassische Dopinggruppe. Sie wirken wirklich, und zwar stark – das ist der Grund, warum sie verboten sind.\n\nDiese App zeigt dazu bewusst keine Dosierungen, keine Halbwertszeiten und keine Nachweisfristen. Solche Angaben dienen in der Praxis vor allem dazu, Einnahmen um Kontrollen herum zu planen.\n\nWas du wissen solltest: Die Nebenwirkungen sind keine Randerscheinung. Die Verdickung des Herzmuskels bildet sich oft auch nach dem Absetzen nicht vollständig zurück. Bei Jugendlichen können die Wachstumsfugen vorzeitig schließen.\n\nAußerdem relevant für dich, ohne dass du etwas davon nimmst: Verunreinigte Nahrungsergänzungsmittel sind eine dokumentierte Quelle positiver Tests. Deshalb der Hinweis zu getesteten Produkten bei Proteinpulvern und Pre-Workout-Mischungen.',
    sources: ['wada', 'nada', 'koelnerListe']
  },
  {
    id: 'epo',
    name: 'EPO und Blutdoping',
    aliases: ['Erythropoetin', 'Erythropoietin', 'Epoetin', 'Blutdoping', 'Eigenblut', 'CERA', 'Darbepoetin'],
    category: 'banned',
    unit: null,
    mechanism: 'Regt die Bildung roter Blutkörperchen an. Mehr rote Blutkörperchen transportieren mehr Sauerstoff zur Muskulatur.',
    effects: [{ text: 'Verbessert die Ausdauerleistung deutlich.', evidence: 'A' }],
    pk: null,
    dosing: null,
    sideEffects: 'Das Blut wird dickflüssiger. Daraus folgen Thrombosen, Lungenembolien, Schlaganfälle und Herzinfarkte, auch bei jungen gesunden Menschen. In den 1980er- und 1990er-Jahren starben mehrere Radsportler vermutlich daran.',
    interactions: 'Besonders gefährlich bei Flüssigkeitsmangel, etwa im Wettkampf.',
    doping: { status: 'verboten', wadaClass: 'S2 (Peptidhormone, Wachstumsfaktoren) und M1 (Manipulation von Blut), jederzeit verboten', note: 'Jederzeit verboten. Auch Bluttransfusionen und jede Manipulation des Blutes fallen darunter.' },
    contamination: 'gering',
    explain: 'EPO ist das bekannteste Ausdauerdoping. Für Sprintschwimmen wäre der Nutzen ohnehin gering, weil 50 m fast ohne Sauerstoff geschwommen werden.\n\nDer Grund, warum es hier steht, ist die Gefahr: EPO verdickt das Blut. Wer dazu noch dehydriert ist, riskiert einen Gefäßverschluss. Es gibt dokumentierte Todesfälle bei jungen Leistungssportlern.\n\nAuch hier bewusst keine Dosierung und keine Angaben zur Nachweisbarkeit.',
    sources: ['wada']
  },
  {
    id: 'sarms',
    name: 'SARMs (z. B. Ostarin)',
    aliases: ['SARM', 'Ostarin', 'Ostarine', 'Enobosarm', 'MK-2866', 'LGD-4033', 'Ligandrol', 'RAD-140', 'Testolone', 'Andarine', 'S-4'],
    category: 'banned',
    unit: null,
    mechanism: 'Wirken wie Steroide am Androgenrezeptor, aber gezielter am Muskel. Deshalb als „nebenwirkungsärmere Alternative“ beworben.',
    effects: [{ text: 'Steigern Muskelmasse in Studien; keine ist zugelassen, Langzeitdaten fehlen.', evidence: 'B' }],
    pk: null,
    dosing: null,
    sideEffects: 'Unterdrückung der eigenen Hormonproduktion, Leberschäden bis zum Leberversagen, ungünstige Blutfettwerte. Da keine Zulassung existiert, sind Langzeitrisiken unbekannt. Produkte vom Schwarzmarkt enthalten häufig andere oder zusätzliche Stoffe als angegeben.',
    interactions: 'Unklar, da keine Zulassungsstudien vorliegen.',
    doping: { status: 'verboten', wadaClass: 'S1.2 (Andere anabole Wirkstoffe), jederzeit verboten', note: 'Jederzeit verboten. SARMs sind weltweit in keinem Land als Medikament zugelassen.' },
    contamination: 'hoch',
    explain: 'SARMs werden im Internet als „sicheres Anabolikum“ verkauft. Das ist aus zwei Gründen falsch.\n\nErstens: Es gibt keine Zulassung und keine Langzeitstudien. Mehrere Entwicklungsprogramme wurden gestoppt. Fälle von Leberversagen bei jungen Männern sind beschrieben.\n\nZweitens: Untersuchungen von SARM-Produkten zeigten regelmäßig, dass der Inhalt nicht dem Etikett entspricht – andere Mengen, andere Wirkstoffe, teils klassische Steroide.\n\nFür dich praktisch wichtig: Ostarin taucht auch als Verunreinigung in Nahrungsergänzungsmitteln auf und hat schon zu Sperren geführt, ohne dass die Sportler es bewusst genommen hatten.',
    sources: ['wada', 'koelnerListe']
  },
  {
    id: 'growthHormone',
    name: 'Wachstumshormon (hGH)',
    aliases: ['HGH', 'GH', 'Somatropin', 'Growth Hormone', 'Wachstumshormon', 'IGF-1'],
    category: 'banned',
    unit: null,
    mechanism: 'Hormon aus der Hirnanhangdrüse, das Wachstum und Stoffwechsel steuert.',
    effects: [
      { text: 'Baut Körperfett ab und erhöht die fettfreie Masse, zum Teil durch Wassereinlagerung.', evidence: 'B' },
      { text: 'Ein Vorteil für die sportliche Leistung ist weniger klar belegt, als die Werbung verspricht.', evidence: 'C' }
    ],
    pk: null,
    dosing: null,
    sideEffects: 'Wasseransammlungen, Gelenk- und Muskelschmerzen, Karpaltunnelsyndrom, Insulinresistenz bis Diabetes. Bei Dauergebrauch Vergrößerung von Händen, Füßen und Gesichtsknochen (Akromegalie) sowie Vergrößerung des Herzens.',
    interactions: 'Beeinflusst den Blutzucker und damit Diabetesmedikamente.',
    doping: { status: 'verboten', wadaClass: 'S2 (Peptidhormone, Wachstumsfaktoren), jederzeit verboten', note: 'Jederzeit verboten.' },
    contamination: 'gering',
    explain: 'Wachstumshormon hat einen Ruf, der durch die Studienlage nicht gedeckt ist: Es verändert die Körperzusammensetzung, aber ein klarer Leistungsgewinn im Sport ist kaum belegt. Ein Teil der „Masse“ ist eingelagertes Wasser.\n\nDie Nebenwirkungen sind dafür gut dokumentiert, bis hin zu bleibenden Knochenveränderungen im Gesicht und an den Händen.',
    sources: ['wada']
  },
  {
    id: 'clenbuterol',
    name: 'Clenbuterol',
    aliases: ['Clen', 'Spiropent', 'Beta-2-Agonist'],
    category: 'banned',
    unit: null,
    mechanism: 'Eigentlich ein Asthmamittel. Erweitert die Bronchien und wirkt in höherer Dosis aufbauend auf Muskulatur und fettabbauend.',
    effects: [{ text: 'Fettabbau und Muskelerhalt in Tierversuchen deutlich; beim Menschen weniger gut untersucht.', evidence: 'C' }],
    pk: null,
    dosing: null,
    sideEffects: 'Zittern, Herzrasen, Herzrhythmusstörungen, Schlaflosigkeit, Muskelkrämpfe durch Kaliumverlust. Überdosierungen führten zu Krankenhauseinweisungen.',
    interactions: 'Verstärkt andere Stimulanzien, gefährlich für das Herz.',
    doping: { status: 'verboten', wadaClass: 'S1.2 (Andere anabole Wirkstoffe), jederzeit verboten', note: 'Jederzeit verboten. Kann in einzelnen Ländern über belastetes Fleisch in den Körper gelangen – ein bekanntes Problem bei Reisen nach China und Mexiko.' },
    contamination: 'mittel',
    explain: 'Clenbuterol ist in der Fitnessszene als Fettverbrenner bekannt. Die Effekte beim Menschen sind viel schwächer als bei den Mastkälbern, an denen man sie zuerst beobachtet hat, die Herznebenwirkungen dagegen real.\n\nEin Punkt, der Sportler bei Auslandsreisen betrifft: In manchen Ländern wird Clenbuterol illegal in der Tiermast eingesetzt. Positive Tests durch belastetes Fleisch sind dokumentiert. Wer in solche Länder reist, sollte sich bei seinem Verband über die aktuellen Empfehlungen informieren.',
    sources: ['wada', 'nada']
  },
  {
    id: 'meldonium',
    name: 'Meldonium',
    aliases: ['Mildronat', 'Mildronate', 'Meldonium'],
    category: 'banned',
    unit: null,
    mechanism: 'Greift in den Fettstoffwechsel der Zelle ein und soll die Sauerstoffausnutzung verbessern.',
    effects: [{ text: 'Belege für eine Leistungssteigerung sind dünn; als Herzmedikament in einigen Ländern zugelassen.', evidence: 'C' }],
    pk: null,
    dosing: null,
    sideEffects: 'Unruhe, Blutdruckschwankungen, Magen-Darm-Beschwerden. Als Medikament nur in wenigen Ländern geprüft und zugelassen.',
    interactions: 'Mit Blutdruckmitteln.',
    doping: { status: 'verboten', wadaClass: 'S4 (Hormon- und Stoffwechselmodulatoren), jederzeit verboten', note: 'Seit 2016 jederzeit verboten.' },
    contamination: 'gering',
    explain: 'Meldonium wurde 2016 bekannt, als zahlreiche osteuropäische Sportler positiv getestet wurden, darunter prominente Fälle. Es steht hier als Beispiel dafür, dass die Verbotsliste sich ändert: Bis Ende 2015 war das Mittel erlaubt.\n\nDaraus folgt eine praktische Regel: Die Verbotsliste gilt immer in ihrer aktuellen Fassung und wird jedes Jahr neu veröffentlicht.',
    sources: ['wada']
  },
  {
    id: 'diuretics',
    name: 'Diuretika (Entwässerungsmittel)',
    aliases: ['Diuretikum', 'Furosemid', 'Lasix', 'Hydrochlorothiazid', 'HCT', 'Entwässerungstabletten', 'Wassertabletten', 'Spironolacton'],
    category: 'banned',
    unit: null,
    mechanism: 'Treiben Wasser über die Nieren aus dem Körper.',
    effects: [{ text: 'Senken kurzfristig das Körpergewicht; keine Leistungssteigerung, eher das Gegenteil.', evidence: 'A' }],
    pk: null,
    dosing: null,
    sideEffects: 'Flüssigkeits- und Mineralstoffmangel, Kreislaufzusammenbruch, Herzrhythmusstörungen durch Kaliumverlust, Nierenschäden, Muskelkrämpfe.',
    interactions: 'Gefährlich mit allem, was den Mineralstoffhaushalt beeinflusst.',
    doping: { status: 'verboten', wadaClass: 'S5 (Diuretika und Maskierungsmittel), jederzeit verboten', note: 'Jederzeit verboten, auch weil sie andere Substanzen im Urin verdünnen und damit verschleiern können.' },
    contamination: 'gering',
    explain: 'Diuretika stehen auf der Liste nicht, weil sie leistungssteigernd wirken, sondern weil sie als Maskierungsmittel dienen und in Gewichtsklassensportarten zum Abnehmen missbraucht werden.\n\nFür Schwimmen gibt es keinen denkbaren Nutzen, dafür ein hohes Risiko: Wer entwässert ins Wasser geht, riskiert Kreislaufprobleme und Krämpfe.\n\nWichtig: Auch harmlos wirkende „Wassertabletten“ und manche Blutdruckmittel enthalten Diuretika. Bei verschriebenen Medikamenten ist eine Medizinische Ausnahmegenehmigung der richtige Weg.',
    sources: ['wada', 'nada']
  },
  {
    id: 'ephedrine',
    name: 'Ephedrin',
    aliases: ['Ephedra', 'Ma Huang', 'Ephedrine', 'Methylephedrin'],
    category: 'banned',
    unit: null,
    mechanism: 'Stimulans, das Herzfrequenz und Blutdruck erhöht und den Stoffwechsel anregt.',
    effects: [{ text: 'Hinweise auf Leistungs- und Wachheitssteigerung, besonders zusammen mit Koffein.', evidence: 'B' }],
    pk: null,
    dosing: null,
    sideEffects: 'Herzrasen, Bluthochdruck, Herzrhythmusstörungen, Schlaganfall. In den USA wurden Ephedra-Produkte nach Todesfällen vom Markt genommen.',
    interactions: 'Mit Koffein stark verstärkt, dadurch besonders riskant fürs Herz.',
    doping: { status: 'im-wettkampf-verboten', wadaClass: 'S6 (Stimulanzien), im Wettkampf verboten', note: 'Im Wettkampf ab einem Grenzwert im Urin verboten. Kommt in Erkältungsmitteln und in Abnehmprodukten vor.' },
    contamination: 'mittel',
    explain: 'Ephedrin ist ein Beispiel dafür, wie ein pflanzlicher Stoff („Ma Huang“) gefährlich sein kann. Die Kombination mit Koffein war in Abnehmprodukten verbreitet und führte zu Todesfällen durch Herzstillstand.\n\nAuch hier bewusst keine Dosierungsangabe. Erkältungsmittel vor dem Wettkampf gehören in die NADA-Datenbank, nicht in eine Trainings-App.',
    sources: ['wada', 'nada']
  },
  {
    id: 'higenamine',
    name: 'Higenamin',
    aliases: ['Higenamine', 'Norcoclaurin', 'Nandina', 'Aconitum', 'Tinospora'],
    category: 'banned',
    unit: null,
    mechanism: 'Pflanzenstoff, der wie ein Beta-2-Agonist wirkt, also ähnlich wie Asthmamittel.',
    effects: [{ text: 'Kein belegter Leistungsnutzen beim Menschen.', evidence: 'D' }],
    pk: null,
    dosing: null,
    sideEffects: 'Herzrasen, Blutdruckanstieg, Unruhe.',
    interactions: 'Verstärkt andere Stimulanzien.',
    doping: { status: 'verboten', wadaClass: 'S3 (Beta-2-Agonisten), jederzeit verboten', note: 'Jederzeit verboten. Steckt in Pre-Workout- und Fatburner-Produkten, oft nur als Pflanzenname auf der Zutatenliste.' },
    contamination: 'hoch',
    explain: 'Higenamin ist der wichtigste Eintrag in dieser Liste für jemanden, der nie dopen will. Es ist verboten, es wirkt kaum, und es steckt trotzdem in frei verkäuflichen Pre-Workout-Produkten – manchmal nur versteckt als Pflanzenname wie „Nandina domestica“ oder „Tinospora cordifolia“.\n\nEs hat bereits zu Sperren geführt, bei Sportlern, die lediglich ein Trainingsbooster-Pulver gekauft hatten.\n\nPraktische Regel: Pre-Workout-Mischungen mit langen Pflanzenlisten sind für dich das größte unbeabsichtigte Dopingrisiko. Produkte der Kölner Liste sind geprüft.',
    sources: ['wada', 'koelnerListe']
  }
];

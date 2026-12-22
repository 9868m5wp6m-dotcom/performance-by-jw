// Quellen für den Supplemente-Katalog. Jede Zahl im Katalog (Halbwertszeit, Wirkungsgipfel,
// Dosis) verweist über `src` auf einen Schlüssel aus dieser Liste. Fachartikel sind über
// PubMed recherchiert und mit DOI verlinkt; Listen von Behörden/Verbänden mit ihrer Adresse.
export const SOURCES = {
  ioc: { label: 'IOC-Konsenspapier: Nahrungsergänzung und Leistungssport (Maughan et al., Br J Sports Med 2018)', pmid: '29540367', doi: '10.1136/bjsports-2018-099027' },
  issnCaffeine: { label: 'ISSN-Positionspapier Koffein (Guest et al., J Int Soc Sports Nutr 2021)', pmid: '33388079', doi: '10.1186/s12970-020-00383-4' },
  pkCaffeine: { label: 'Koffein im Sport, Pharmakokinetik und Wirkmechanismen (Magkos & Kavouras, Crit Rev Food Sci Nutr 2005)', pmid: '16371327', doi: '10.1080/1040-830491379245' },
  issnCreatine: { label: 'ISSN-Positionspapier Kreatin (Kreider et al., J Int Soc Sports Nutr 2017)', pmid: '28615996', doi: '10.1186/s12970-017-0173-z' },
  pkCreatine: { label: 'Pharmakokinetik von Kreatin (Persky et al., Clin Pharmacokinet 2003)', pmid: '12793840', doi: '10.2165/00003088-200342060-00005' },
  issnBetaAlanine: { label: 'ISSN-Positionspapier Beta-Alanin (Trexler et al., J Int Soc Sports Nutr 2015)', pmid: '26175657', doi: '10.1186/s12970-015-0090-y' },
  pkBetaAlanine: { label: 'Aufnahme von Beta-Alanin und Carnosin im Muskel (Harris et al., Amino Acids 2006)', pmid: '16554972', doi: '10.1007/s00726-006-0299-9' },
  issnBicarb: { label: 'ISSN-Positionspapier Natriumbikarbonat (Grgic et al., J Int Soc Sports Nutr 2021)', pmid: '34503527', doi: '10.1186/s12970-021-00458-w' },
  pkBicarb: { label: 'Dosis-Wirkung und Zeitverlauf von Natriumbikarbonat (Jones et al., Int J Sport Nutr Exerc Metab 2016)', pmid: '27098290', doi: '10.1123/ijsnem.2015-0286' },
  srNitrate: { label: 'Rote-Bete-Saft und Ermüdungswiderstand bei wiederholten Sprints, systematische Übersicht (Rojas-Valverde et al., Crit Rev Food Sci Nutr 2021)', pmid: '32715742', doi: '10.1080/10408398.2020.1798351' },
  pkMelatonin: { label: 'Klinische Pharmakokinetik von Melatonin, systematische Übersicht (Harpsøe et al., Eur J Clin Pharmacol 2015)', pmid: '26008214', doi: '10.1007/s00228-015-1873-4' },
  pkVitD: { label: 'Vitamin D3 gegenüber D2 und Halbwertszeit von 25-OH-Vitamin D (Oliveri et al., Eur J Clin Nutr 2015)', pmid: '25782422', doi: '10.1038/ejcn.2015.16' },
  maAshwagandha: { label: 'Withania somnifera bei Angst und Schlafstörungen, Meta-Analyse (Fatima et al., Hum Psychopharmacol 2024)', pmid: '39083548', doi: '10.1002/hup.2911' },
  maTaurine: { label: 'Taurin und Ausdauerleistung, Meta-Analyse (Waldron et al., Sports Med 2018)', pmid: '29546641', doi: '10.1007/s40279-018-0896-2' },
  rctTheanine: { label: 'L-Theanin und Koffein, Aufmerksamkeit und Stimmung (Owen et al., Nutr Neurosci 2008)', pmid: '18681988', doi: '10.1179/147683008X301513' },
  srBcaa: { label: 'BCAA und Erholung nach Belastung, Übersicht systematischer Übersichtsarbeiten (Salem et al., J Am Nutr Assoc 2024)', pmid: '38241335', doi: '10.1080/27697061.2023.2297899' },
  srCitrulline: { label: 'Citrullin und Leistung, Übersichtsarbeit (Gonzalez & Trexler, J Strength Cond Res 2020)', pmid: '31977835', doi: '10.1519/JSC.0000000000003426' },
  maBetaine: { label: 'Betain und Leistung, Meta-Analyse (Zawieja et al., J Sports Sci 2024)', pmid: '39514262', doi: '10.1080/02640414.2024.2423578' },
  maHyperhydration: { label: 'Überwässerung vor Belastung (Glycerin, Natrium), Meta-Analyse (McCubbin & Irwin, Appl Physiol Nutr Metab 2024)', pmid: '38198662', doi: '10.1139/apnm-2023-0384' },
  pkCurcumin: { label: 'Piperin und die Aufnahme von Curcumin beim Menschen (Shoba et al., Planta Med 1998)', pmid: '9619120', doi: '10.1055/s-2006-957450' },
  rctRhodiola: { label: 'Rosenwurz bei stressbedingter Erschöpfung, randomisierte Studie (Olsson et al., Planta Med 2009)', pmid: '19016404', doi: '10.1055/s-0028-1088346' },
  revGlycine: { label: 'Glycin und Schlafqualität, Übersicht der eigenen Studien (Bannai & Kawai, J Pharmacol Sci 2012)', pmid: '22293292', doi: '10.1254/jphs.11r04fm' },
  maValerian: { label: 'Baldrian und Schlaf, systematische Übersicht und Meta-Analyse (Bent et al., Am J Med 2006)', pmid: '17145239', doi: '10.1016/j.amjmed.2006.02.026' },
  nmaHerbs: { label: 'Pflanzliche Mittel bei Angst, Netzwerk-Meta-Analyse (Zhang et al., Pharmacol Res 2022)', pmid: '35378276', doi: '10.1016/j.phrs.2022.106204' },
  ctEcdysterone: { label: 'Ecdysteron und Krafttraining, kontrollierte Studie mit Dopinganalytik (Isenmann et al., Arch Toxicol 2019)', pmid: '31123801', doi: '10.1007/s00204-019-02490-x' },
  maBacopa: { label: 'Bacopa monnieri und kognitive Leistung, Meta-Analyse (Kongkeaw et al., J Ethnopharmacol 2014)', pmid: '24252493', doi: '10.1016/j.jep.2013.11.008' },
  srLionsMane: { label: 'Hericium erinaceus als Nahrungsergänzung, systematische Übersicht (Menon et al., Front Nutr 2025)', pmid: '40959699', doi: '10.3389/fnut.2025.1641246' },
  maCoq10: { label: 'Coenzym Q10, Muskelschäden und Leistung, Dosis-Wirkungs-Meta-Analyse (Talebi et al., Clin Nutr ESPEN 2024)', pmid: '38479900', doi: '10.1016/j.clnesp.2024.01.015' },
  rctMsm: { label: 'MSM und Erholungsmarker nach Krafttraining, Pilotstudie (Kalman et al., J Int Soc Sports Nutr 2012)', pmid: '23013531', doi: '10.1186/1550-2783-9-46' },
  maGlucosamine: { label: 'Glucosamin und Chondroitin bei Arthrose, Meta-Analyse (Zhu et al., J Orthop Surg Res 2018)', pmid: '29980200', doi: '10.1186/s13018-018-0871-5' },
  maKetones: { label: 'Ketone und Leistung, Meta-Analyse randomisierter Studien (Valenzuela et al., Int J Sports Physiol Perform 2020)', pmid: '32045881', doi: '10.1123/ijspp.2019-0918' },
  animalAlphaGpc: { label: 'Alpha-GPC, Acetylcholin und Gedächtnis im Tierversuch (Lopez et al., Pharmacol Biochem Behav 1991)', pmid: '1662399', doi: '10.1016/0091-3057(91)90040-9' },
  wada: { label: 'WADA-Verbotsliste (World Anti-Doping Agency, Fassung 2026)', url: 'https://www.wada-ama.org/en/prohibited-list' },
  nada: { label: 'NADA Deutschland – Medikamente und Nahrungsergänzungsmittel', url: 'https://www.nada.de' },
  koelnerListe: { label: 'Kölner Liste – auf Dopingsubstanzen getestete Nahrungsergänzungsmittel', url: 'https://www.koelnerliste.com' },
  efsa: { label: 'EFSA – tolerierbare Gesamtzufuhrmengen für Vitamine und Mineralstoffe', url: 'https://www.efsa.europa.eu/en/topics/topic/dietary-reference-values' }
};

/** Quellen eines Eintrags als Liste mit Link (DOI bevorzugt, sonst Adresse). */
export function sourceList(keys = []) {
  return keys.filter((k) => SOURCES[k]).map((k) => {
    const s = SOURCES[k];
    return { key: k, label: s.label, url: s.doi ? `https://doi.org/${s.doi}` : s.url || null, pmid: s.pmid || null };
  });
}

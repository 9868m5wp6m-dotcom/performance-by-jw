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

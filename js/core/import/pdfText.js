// Text aus einem PDF holen – ohne fremde Bibliothek, mit Bordmitteln des Browsers.
//
// Warum das überhaupt geht: Ein PDF besteht aus nummerierten Objekten. Der sichtbare Text steht in
// „Streams“, meist mit Deflate gepackt – und Deflate kann jeder Browser von Haus aus auspacken
// (`DecompressionStream`). Im ausgepackten Stream stehen Textbefehle: `(Hallo) Tj` schreibt „Hallo“,
// `[(Hal) -20 (lo)] TJ` schreibt dasselbe mit Abständen dazwischen.
//
// Was das hier NICHT kann, und das ist Absicht:
//   • Gescannte PDFs (Bild statt Text) – da ist schlicht kein Text drin.
//   • Verschlüsselte PDFs und seltene Packverfahren (LZW, JBIG2, CCITT).
//   • Spalten und Tabellen exakt in der richtigen Reihenfolge – die Leserichtung wird aus den
//     Zeilenumbrüchen des PDFs geschätzt, nicht aus den Koordinaten berechnet.
// In all diesen Fällen kommt eine klare Meldung statt eines halben Ergebnisses: Lieber sagen
// „bitte den Text einfügen“ als eine Einheit aus Bruchstücken bauen.

const DEC = new TextDecoder('latin1');

/** Die Oktal- und Sonderzeichen aus einem PDF-String auflösen: "\( \) \\ \n \250". */
function unescapePdfString(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c !== '\\') { out += c; continue; }
    const n = raw[++i];
    if (n === undefined) break;
    if (n === 'n') out += '\n';
    else if (n === 'r') out += '\n';
    else if (n === 't') out += '\t';
    else if (n === 'b' || n === 'f') out += ' ';
    else if (n >= '0' && n <= '7') {
      let oct = n;
      while (oct.length < 3 && raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else out += n; // \( \) \\ und alles andere wörtlich
  }
  return out;
}

/** Ein mit Deflate gepackter Stream → Text. Null, wenn er sich nicht auspacken lässt. */
async function inflate(bytes) {
  // Vor „endstream" steht fast immer noch ein Zeilenumbruch. Der gehört nicht zu den gepackten
  // Daten und lässt das Auspacken mit „Trailing junk" scheitern – also abschneiden.
  let end = bytes.length;
  while (end > 0 && (bytes[end - 1] === 10 || bytes[end - 1] === 13 || bytes[end - 1] === 32)) end--;
  const trimmed = bytes.subarray(0, end);
  for (const data of [trimmed, bytes]) {
    for (const format of ['deflate', 'deflate-raw']) {
      try {
        const ds = new DecompressionStream(format);
        const buf = await new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer();
        return new Uint8Array(buf);
      } catch { /* nächste Kombination probieren */ }
    }
  }
  return null;
}

/**
 * Die Textbefehle eines ausgepackten Streams in lesbaren Text übersetzen.
 * `Tj`/`'`/`"` schreiben einen String, `TJ` ein Feld aus Strings und Abständen, `Td`/`TD`/`T*`/`ET`
 * beginnen eine neue Zeile.
 */
export function textFromContentStream(content) {
  let out = '';
  // Strings in Klammern, Felder in eckigen Klammern, und die Operatoren dazwischen.
  // Achtung: `T*` darf keine abschließende Wortgrenze bekommen – hinter einem Sternchen gibt es
  // keine, der Befehl würde sonst nie erkannt und der ganze Text landete in einer Zeile.
  const re = /\((?:\\.|[^\\()])*\)|\[(?:\\.|[^\\\]])*\]|T\*|\b(?:Tj|TJ|Td|TD|ET|Tm|Tf)\b/gs;
  let m;
  let pending = '';
  while ((m = re.exec(content)) !== null) {
    const tok = m[0];
    if (tok.startsWith('(')) { pending = unescapePdfString(tok.slice(1, -1)); continue; }
    if (tok.startsWith('[')) {
      // [(Hal) -20 (lo)] – negative Zahlen unter -100 sind in der Praxis ein Leerzeichen.
      let s = '';
      const inner = /\((?:\\.|[^\\()])*\)|-?\d+(?:\.\d+)?/gs;
      let p;
      while ((p = inner.exec(tok)) !== null) {
        if (p[0].startsWith('(')) s += unescapePdfString(p[0].slice(1, -1));
        else if (Number(p[0]) < -100) s += ' ';
      }
      pending = s;
      continue;
    }
    if (tok === 'Tj' || tok === 'TJ') { out += pending; pending = ''; continue; }
    if (tok === 'Td' || tok === 'TD' || tok === 'T*' || tok === 'ET' || tok === 'Tm') {
      if (pending) { out += pending; pending = ''; }
      if (!out.endsWith('\n')) out += '\n';
    }
  }
  if (pending) out += pending;
  return out;
}

/**
 * Text aus einem PDF (ArrayBuffer oder Uint8Array).
 * Wirft einen Fehler mit verständlichem Text, wenn es nicht geht.
 */
export async function pdfToText(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const head = DEC.decode(bytes.slice(0, 1024));
  if (!head.startsWith('%PDF-')) throw new Error('Das sieht nicht nach einer PDF-Datei aus.');

  const whole = DEC.decode(bytes);
  if (/\/Encrypt\b/.test(whole)) throw new Error('Dieses PDF ist verschlüsselt – daraus kann ich keinen Text lesen. Bitte den Text aus dem PDF kopieren und hier einfügen.');

  // Alle Streams durchgehen. Die Grenzen werden im Rohtext gesucht, die Bytes selbst aber aus dem
  // Original genommen – gepackte Daten sind kein Text und dürfen nicht umkodiert werden.
  const parts = [];
  // `\b` verhindert, dass „endstream" selbst als Streamanfang gilt.
  const re = /\bstream\r?\n?/g;
  let m;
  let unreadable = 0;
  while ((m = re.exec(whole)) !== null) {
    const start = m.index + m[0].length;
    const end = whole.indexOf('endstream', start);
    if (end < 0) break;
    re.lastIndex = end + 'endstream'.length;
    const header = whole.slice(Math.max(0, m.index - 400), m.index);
    if (/\/Image\b|\/DCTDecode\b|\/JPXDecode\b|\/CCITTFaxDecode\b|\/JBIG2Decode\b/.test(header)) continue; // Bilder
    const raw = bytes.slice(start, end);
    let content;
    if (/\/FlateDecode\b/.test(header)) {
      const inf = await inflate(raw);
      if (!inf) { unreadable++; continue; }
      content = DEC.decode(inf);
    } else if (/\/LZWDecode\b|\/RunLengthDecode\b|\/ASCII85Decode\b/.test(header)) {
      unreadable++; continue;
    } else {
      content = DEC.decode(raw); // ungepackt
    }
    if (/\bTj\b|\bTJ\b/.test(content)) parts.push(textFromContentStream(content));
  }

  const text = parts.join('\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
  if (!text) {
    throw new Error(unreadable
      ? 'Aus diesem PDF konnte ich keinen Text lesen (es nutzt ein Packverfahren, das ich nicht kenne). Bitte den Text aus dem PDF kopieren und hier einfügen.'
      : 'In diesem PDF steckt kein Text, nur Bilder (z. B. ein Scan oder ein Foto). Bitte den Text abtippen oder kopieren.');
  }
  return text;
}

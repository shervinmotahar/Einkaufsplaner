// Einkaufsplaner (Handy) – Rechenkern: Übertragung von Daten.cs (Einheiten, Zutatenzeilen lesen, Abteilung raten,
// Stammformen, Einkaufsliste rechnen/gruppieren/als Text) und der Beispielgerichte aus Programm.cs.
// Läuft auf der Seite (window.Kern) und in Node (test-kern.js vergleicht mit der Windows-Version).
// Datenformat = Einkaufsplaner.json der Windows-App (gleiche Feldnamen), damit beide Dateien austauschbar sind.
(function (global) {
  'use strict';

  // ---------------- Formatierung ----------------

  const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const WOCHENTAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

  // Wie .NET „0.##“: auf 15 Stellen genau, dann kaufmännisch (weg von null) runden, deutsches Komma
  function zahl(v, stellen) {
    if (stellen === undefined) stellen = 2;
    if (!isFinite(v)) return String(v);
    const neg = v < 0;
    let s = Math.abs(v).toPrecision(15);
    if (s.indexOf('e') >= 0) s = Math.abs(v).toFixed(20);
    let [ganz, frac = ''] = s.split('.');
    frac = frac.padEnd(stellen + 1, '0');
    let ziffern = (ganz + frac.slice(0, stellen)).split('').map(Number);
    if (Number(frac[stellen]) >= 5) {
      let i = ziffern.length - 1;
      while (i >= 0) { if (ziffern[i] === 9) { ziffern[i] = 0; i--; } else { ziffern[i]++; break; } }
      if (i < 0) ziffern.unshift(1);
    }
    let g = ziffern.slice(0, ziffern.length - stellen).join('').replace(/^0+(?=\d)/, '');
    let f = ziffern.slice(ziffern.length - stellen).join('').replace(/0+$/, '');
    if (g === '') g = '0';
    const t = g + (f ? ',' + f : '');
    return (neg && t !== '0' ? '−' : '') + t;
  }

  function bruch(c) {
    return { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 }[c];
  }

  // „1,5“, „1.5“, „1/2“, „1 1/2“, „½“, „1½“, „1.000“ → Zahl oder null
  function lesen(s) {
    if (s == null) return null;
    s = String(s).trim().replace(/−/g, '-');
    if (s === '') return null;
    let extra = 0;
    const last = s[s.length - 1];
    if (bruch(last) !== undefined) {
      extra = bruch(last);
      s = s.slice(0, -1).trim();
      if (s === '') return extra;
    }
    let m = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s);
    if (m) { const n = +m[3]; if (n === 0) return null; return +m[1] + +m[2] / n + extra; }
    m = /^(\d+)\s*\/\s*(\d+)$/.exec(s);
    if (m) { const n = +m[2]; if (n === 0) return null; return +m[1] / n + extra; }
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(/,/g, '.');
    if (!/^-?\d*\.?\d+$/.test(s)) return null;
    const v = parseFloat(s);
    return isNaN(v) ? null : v + extra;
  }

  function tag(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function plus(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return x; }
  function zwei(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + zwei(d.getMonth() + 1) + '-' + zwei(d.getDate()); }
  function ausIso(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function tageZwischen(a, b) { return Math.round((tag(b) - tag(a)) / 86400000); }
  function kurz(d) { return WT[d.getDay()] + ' ' + zwei(d.getDate()) + '.' + zwei(d.getMonth() + 1) + '.'; }
  function lang(d) { return zwei(d.getDate()) + '.' + zwei(d.getMonth() + 1) + '.' + d.getFullYear(); }
  function zeitraum(von, bis) {
    if (+von === +bis) return kurz(von) + von.getFullYear();
    return kurz(von) + (von.getFullYear() !== bis.getFullYear() ? von.getFullYear() : '') + ' – ' + kurz(bis) + bis.getFullYear();
  }
  function wochentagNr(d) { return (d.getDay() + 6) % 7; }
  function wocheVon(d, beginn) { return plus(tag(d), -((wochentagNr(d) - (beginn || 0) + 7) % 7)); }

  // ---------------- Einheiten ----------------

  const EINHEITEN = [];
  const NACH_NAME = {};
  function neu(name, mehrzahl, familie, faktor, zaehlbar, ...namen) {
    const e = { name, mehrzahl, familie, faktor, zaehlbar, namen };
    EINHEITEN.push(e);
    NACH_NAME[name.toLowerCase()] = e;
    NACH_NAME[mehrzahl.toLowerCase()] = e;
    for (const n of namen) NACH_NAME[n.toLowerCase()] = e;
  }
  neu('g', 'g', 'Gewicht', 1, false, 'gr', 'gramm');
  neu('kg', 'kg', 'Gewicht', 1000, false, 'kilo', 'kilogramm');
  neu('ml', 'ml', 'Volumen', 1, false, 'milliliter');
  neu('cl', 'cl', 'Volumen', 10, false, 'zentiliter');
  neu('l', 'l', 'Volumen', 1000, false, 'liter', 'ltr', 'lt');
  neu('Stück', 'Stück', null, 1, true, 'stk', 'st', 'stck', 'stücke');
  neu('EL', 'EL', null, 1, false, 'essl', 'esslöffel', 'eßlöffel');
  neu('TL', 'TL', null, 1, false, 'teel', 'teelöffel');
  neu('Prise', 'Prisen', null, 1, false);
  neu('Msp.', 'Msp.', null, 1, false, 'msp', 'messerspitze', 'messerspitzen');
  neu('Dose', 'Dosen', null, 1, true, 'ds');
  neu('Packung', 'Packungen', null, 1, true, 'pck', 'pkg', 'pack', 'päckchen', 'pkt', 'packg');
  neu('Becher', 'Becher', null, 1, true, 'bch');
  neu('Glas', 'Gläser', null, 1, true);
  neu('Bund', 'Bund', null, 1, true, 'bd', 'bunde');
  neu('Zehe', 'Zehen', null, 1, true);
  neu('Scheibe', 'Scheiben', null, 1, true);
  neu('Tasse', 'Tassen', null, 1, false);
  neu('Flasche', 'Flaschen', null, 1, true, 'fl');
  neu('Kopf', 'Köpfe', null, 1, true);
  neu('Stange', 'Stangen', null, 1, true);
  neu('Zweig', 'Zweige', null, 1, true);
  neu('Blatt', 'Blätter', null, 1, true);
  neu('Handvoll', 'Handvoll', null, 1, false, 'hand voll');
  neu('Würfel', 'Würfel', null, 1, true);
  neu('Beutel', 'Beutel', null, 1, true, 'btl');
  neu('Tüte', 'Tüten', null, 1, true);
  neu('Netz', 'Netze', null, 1, true);
  neu('Schale', 'Schalen', null, 1, true);
  neu('Knolle', 'Knollen', null, 1, true);

  function einheit(s) {
    if (s == null || String(s).trim() === '') return null;
    s = String(s).trim().replace(/\((n|en|s|e|er)\)$/, '');
    let e = NACH_NAME[s.toLowerCase()];
    if (e) return e;
    if (s.endsWith('.')) { e = NACH_NAME[s.replace(/\.+$/, '').toLowerCase()]; if (e) return e; }
    return null;
  }
  function einheitNormal(s) { const e = einheit(s); return e ? e.name : String(s || '').trim(); }

  // ---------------- Katalog ----------------

  const ABTEILUNGEN = ['Obst & Gemüse', 'Brot & Backwaren', 'Kühlregal', 'Fleisch & Fisch', 'Nudeln, Reis & Trockenes',
    'Konserven & Soßen', 'Gewürze & Öl', 'Tiefkühl', 'Getränke', 'Haushalt & Drogerie', 'Sonstiges'];
  const VORRAT_GRUPPE = 'Vorrat prüfen';

  const STICHWOERTER = [
    ['Obst & Gemüse', 'tomate', 'cherrytomate', 'gurke', 'paprika', 'zwiebel', 'schalotte', 'knoblauch', 'kartoffel', 'möhre', 'karotte',
      'salat', 'zucchini', 'aubergine', 'brokkoli', 'blumenkohl', 'spinat', 'lauch', 'porree', 'sellerie', 'pilz', 'champignon',
      'apfel', 'äpfel', 'banane', 'zitrone', 'limette', 'orange', 'beere', 'petersilie', 'schnittlauch', 'basilikum', 'dill',
      'koriander', 'ingwer', 'avocado', 'kohl', 'rucola', 'radieschen', 'kürbis', 'birne', 'traube', 'mango', 'chili', 'fenchel',
      'spargel', 'rote bete', 'süßkartoffel', 'kiwi', 'ananas', 'melone', 'pfirsich', 'kräuter', 'minze', 'rosmarin', 'salbei',
      'frühlingszwiebel', 'lauchzwiebel', 'pastinake', 'rettich', 'mangold', 'obst', 'gemüse', 'erdbeere', 'kirsche', 'pflaume'],
    ['Brot & Backwaren', 'brot', 'brötchen', 'toast', 'baguette', 'wrap', 'tortilla', 'fladenbrot', 'croissant', 'laugen', 'ciabatta',
      'knäckebrot', 'pita', 'burger-bun', 'burgerbrötchen'],
    ['Kühlregal', 'milch', 'sahne', 'butter', 'käse', 'joghurt', 'jogurt', 'quark', 'schmand', 'crème', 'creme fraiche', 'mozzarella',
      'parmesan', 'feta', '=ei', '=eier', 'eigelb', 'eiweiß', 'tofu', 'frischkäse', 'mascarpone', 'ricotta', 'margarine',
      'hefe', 'frische hefe', 'saure sahne', 'sauerrahm', 'buttermilch', 'gouda', 'emmentaler', 'halloumi', 'skyr', 'kefir',
      'blätterteig', 'pizzateig', 'gnocchi', 'tortellini', 'hummus'],
    ['Fleisch & Fisch', 'hack', 'fleisch', 'rind', 'schwein', 'hähnchen', 'hühnchen', 'huhn', 'pute', 'wurst', 'schinken', 'speck',
      'lachs', 'fisch', 'garnele', 'steak', 'schnitzel', 'filet', 'salami', 'chorizo', 'gulasch', 'lamm', 'kassler',
      'bacon', 'geschnetzeltes', 'frikadelle', 'würstchen', 'kabeljau', 'forelle', 'shrimps', 'pancetta'],
    ['Nudeln, Reis & Trockenes', 'nudel', 'spaghetti', 'penne', 'pasta', 'fusilli', 'tagliatelle', 'lasagne', 'reis', 'linse', 'mehl',
      'zucker', 'haferflocken', 'couscous', 'bulgur', 'quinoa', 'müsli', 'backpulver', 'trockenhefe', 'kakaopulver', 'stärke', 'paniermehl', 'semmelbrösel',
      'nuss', 'nüsse', 'mandel', 'rosine', 'schokolade', 'kakao', 'polenta', 'grieß', 'natron', 'vanillezucker', 'puderzucker',
      'cornflakes', 'kaffee', '=tee', 'zwieback', 'kekse', 'chips', 'sesam', 'leinsamen', 'chiasamen', 'kerne'],
    ['Konserven & Soßen', 'dose', 'passiert', 'passata', 'gehackte tomate', 'stückige tomate', 'tomatenmark', 'kokosmilch',
      'bohne', 'kidneybohne', 'kichererbse', '=mais', 'olive', 'senf', 'ketchup', 'mayonnaise', 'mayo', 'pesto', 'honig',
      'marmelade', 'konfitüre', 'thunfisch', 'erdnussbutter', 'sauce', 'soße', 'apfelmus', 'essiggurke', 'gewürzgurke',
      'kapern', 'brühe', 'fond', 'sojasoße', 'sojasauce', 'currypaste', 'sambal', 'ajvar', 'nutella', 'sirup'],
    ['Gewürze & Öl', 'salz', 'pfeffer', 'öl', 'essig', 'balsamico', 'olivenöl', 'pulver', 'paprikapulver', 'curry', 'zimt', 'oregano', 'thymian', 'gewürz',
      'muskat', 'kreuzkümmel', 'kümmel', 'chiliflocken', 'lorbeer', 'vanille', 'kurkuma', 'cayenne', 'majoran', 'garam masala',
      'rosenpaprika', 'nelke', 'piment', 'kardamom', 'getrocknet', 'italienische kräuter', 'kräuter der provence'],
    ['Tiefkühl', 'tiefkühl', 'gefroren', 'erbse', 'rahmspinat', 'fischstäbchen', 'pommes', 'eis', 'pizza'],
    ['Getränke', 'wasser', 'saft', '=wein', 'rotwein', 'weißwein', 'bier', 'cola', 'limonade', 'sprudel', 'schorle', 'sekt'],
    ['Haushalt & Drogerie', 'spülmittel', 'toilettenpapier', 'klopapier', 'küchenrolle', 'waschmittel', 'zahnpasta', 'shampoo',
      'müllbeutel', 'alufolie', 'backpapier', 'frischhaltefolie', 'schwamm', 'seife', 'duschgel', 'taschentücher', 'spültabs',
      'deo', 'batterie', 'gefrierbeutel', 'servietten', 'weichspüler', 'reiniger']
  ];

  const VORRAT = ['salz', 'pfeffer', 'öl', 'essig', 'balsamico', 'zucker', 'mehl', 'backpulver', 'natron', 'stärke', 'brühe', 'paprikapulver',
    'curry', 'zimt', 'oregano', 'muskat', 'kreuzkümmel', 'kümmel', 'chiliflocken', 'lorbeer', 'kurkuma', 'cayenne', 'majoran',
    'gewürz', 'vanillezucker', 'senf', 'sojasoße', 'sojasauce', 'thymian', 'getrocknet', 'rosenpaprika', 'garam masala', 'piment',
    'nelke', 'kardamom', 'italienische kräuter', 'kräuter der provence', 'puderzucker', 'tomatenmark', 'honig'];

  // Vergleichsform: Kleinbuchstaben, einfache Mehrzahl entfernt („Zwiebeln“ = „Zwiebel“, „Eier“ = „Ei“)
  function stamm(name) {
    let s = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    s = s.replace(/\((n|en|s|e|er)\)$/, '');
    if (/(^|[\s\-])eier$/.test(s)) return s.slice(0, -2);
    if (s.length > 4 && s[s.length - 1] === 's' && s[s.length - 2] !== 's') s = s.slice(0, -1);
    if (s.length > 4 && s[s.length - 1] === 'n' && 'elr'.indexOf(s[s.length - 2]) >= 0) s = s.slice(0, -1);
    if (s.length > 3 && s[s.length - 1] === 'e') s = s.slice(0, -1);
    return s;
  }

  // { wort, stamm, abteilung }, längste zuerst (stabil sortiert wie OrderByDescending)
  const LISTE = [];
  for (const z of STICHWOERTER) for (let i = 1; i < z.length; i++) LISTE.push({ w: z[i], s: stamm(z[i].replace(/^=+/, '')), a: z[0] });
  LISTE.sort((x, y) => y.w.replace(/^=+/, '').length - x.w.replace(/^=+/, '').length);

  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function wort(name, w) { return new RegExp('(^|[\\s\\-])' + escRe(w) + '($|[\\s\\-])').test(name); }

  // Abteilung raten; Ergebnis { abteilung, vorrat }
  function raten(name, einh) {
    const n = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const ns = stamm(n);
    let treffer = null, vorrat = false;
    for (const p of LISTE) {
      const ganz = p.w.startsWith('=');
      if (ns.endsWith(p.s) && (!ganz || ns === p.s || ns.endsWith(' ' + p.s) || ns.endsWith('-' + p.s))) { treffer = p.a; break; }
    }
    if (treffer === null)
      for (const p of LISTE)
        if (p.w.startsWith('=') ? wort(n, p.w.slice(1)) : n.indexOf(p.w) >= 0) { treffer = p.a; break; }
    const e = einheit(einh);
    if (e && (e.name === 'Dose' || e.name === 'Glas') && (treffer === null || treffer === 'Obst & Gemüse' || treffer === 'Fleisch & Fisch'))
      treffer = 'Konserven & Soßen';
    if (n.startsWith('tk-') || n.startsWith('tk ')) treffer = 'Tiefkühl';
    if (treffer === 'Gewürze & Öl') vorrat = true;
    else for (const v of VORRAT) if (n.indexOf(v) >= 0) { vorrat = true; break; }
    if (vorrat && treffer === 'Obst & Gemüse') vorrat = false;
    return { abteilung: treffer || 'Sonstiges', vorrat };
  }

  const ADJEKTIVE = ['kleine', 'kleiner', 'kleines', 'klein', 'große', 'großer', 'großes', 'groß', 'mittelgroße', 'mittelgroßer', 'mittelgroß',
    'mittlere', 'mittlerer', 'mittel', 'gehäufte', 'gehäufter', 'gehäuft', 'gestrichene', 'gestrichener', 'gestrichen',
    'frische', 'frischer', 'frisches', 'frisch', 'ca.', 'ca', 'etwa', 'evtl.', 'reichlich', 'knapp'];

  function ohneAdjektive(s) {
    let weiter = true;
    while (weiter) {
      weiter = false;
      for (const a of ADJEKTIVE)
        if (s.toLowerCase().startsWith(a + ' ')) { s = s.slice(a.length + 1).replace(/^\s+/, ''); weiter = true; break; }
    }
    return s;
  }

  function istKlein(c) { return c !== c.toUpperCase() && c === c.toLowerCase(); }
  function istGross(c) { return c !== c.toLowerCase() && c === c.toUpperCase(); }
  function trimZeichen(s, z) {
    let a = 0, b = s.length;
    while (a < b && z.indexOf(s[a]) >= 0) a++;
    while (b > a && z.indexOf(s[b - 1]) >= 0) b--;
    return s.slice(a, b);
  }

  const ZAHL = '\\d+\\s+\\d+\\s*\\/\\s*\\d+|\\d+\\s*\\/\\s*\\d+|\\d*\\s*[½¼¾⅓⅔⅛]|\\d+(?:[.,]\\d+)?';
  const ZEILE_RE = new RegExp('^(?<m>' + ZAHL + ')(?:\\s*(?:-|–|bis)\\s*(?<m2>' + ZAHL + '))?\\s*(?<rest>.*)$');

  // „500 g Hackfleisch“ → [{ Name, Menge, Einheit }] (auch mehrere bei „Salz und Pfeffer“)
  function zeileLesen(zeile) {
    const erg = [];
    let s = String(zeile || '').trim();
    s = s.replace(/^[\-–•*·▪◦✓☐□]+\s*/, '');
    s = s.replace(/\s+/g, ' ').trim();
    if (s === '' || s.endsWith(':')) return erg;
    const z = { Name: '', Menge: 0, Einheit: '' };
    const m = ZEILE_RE.exec(s);
    let rest = s;
    if (m && m.groups.m.trim() !== '') {
      const a = lesen(m.groups.m);
      if (a !== null) {
        z.Menge = a;
        if (m.groups.m2 !== undefined) { const b = lesen(m.groups.m2); if (b !== null && b > a) z.Menge = b; }
        rest = m.groups.rest.trim();
      }
    }
    rest = ohneAdjektive(rest);
    if (z.Menge > 0) {
      const w = /^(\S+)\s*([\s\S]*)$/.exec(rest);
      if (w) {
        let e = einheit(w[1]);
        if (e === null && w[1].indexOf('.') >= 0) {
          const p = w[1].indexOf('.');
          e = einheit(w[1].slice(0, p + 1));
          if (e !== null) rest = w[1].slice(p + 1) + ' ' + w[2];
        } else if (e !== null) rest = w[2];
        if (e !== null && rest.trim() !== '') z.Einheit = e.name;
        else if (e !== null) rest = w[1];
      }
      if (z.Einheit === '' && rest.toLowerCase().startsWith('hand voll ')) { z.Einheit = 'Handvoll'; rest = rest.slice(10); }
    }
    rest = ohneAdjektive(rest.trim());
    rest = rest.replace(/\s*\([^)]*\)/g, '').trim();
    const komma = rest.indexOf(',');
    if (komma > 0) {
      const danach = rest.slice(komma + 1).trim();
      if (danach === '' || istKlein(danach[0]) || (z.Menge > 0 && !istGross(danach[0]))) rest = rest.slice(0, komma).trim();
    }
    if (z.Menge > 0 && komma > 0 && rest.indexOf(',') >= 0) rest = rest.slice(0, rest.indexOf(',')).trim();
    rest = rest.replace(/\s+(nach Geschmack|nach Belieben|zum Bestreuen|zum Braten|zum Anbraten|optional)$/i, '').trim();
    rest = trimZeichen(rest, ' ,;.');
    if (rest === '') return erg;
    if (z.Menge <= 0) {
      const teile = rest.split(/\s*,\s*|\s+und\s+|\s*&\s*/);
      if (teile.length > 1 && teile.every(t => t !== '' && t.indexOf(' ') < 0)) {
        for (const t of teile) erg.push({ Name: t, Menge: 0, Einheit: '' });
        return erg;
      }
    }
    z.Name = rest.length > 0 ? rest[0].toUpperCase() + rest.slice(1) : rest;
    erg.push(z);
    return erg;
  }

  // Mehrere Zeilen; erkennt „für 4 Portionen“ → { zutaten, portionen }
  function textLesen(text) {
    let portionen = 0;
    const zutaten = [];
    for (const roh of String(text || '').replace(/\r/g, '').split('\n')) {
      const m = /(?:für|ergibt)\s+(\d+)\s+(Portion|Person|Stück)/i.exec(roh);
      if (m) { portionen = +m[1]; continue; }
      if (/^(Zutaten|Zubereitung)(?![\wäöüÄÖÜß])/i.test(roh.trim())) continue;
      zutaten.push(...zeileLesen(roh));
    }
    return { zutaten, portionen };
  }

  function zutatText(z) {
    if (!(z.Menge > 0)) return z.Name;
    return zahl(z.Menge) + (z.Einheit ? ' ' + z.Einheit : '') + ' ' + z.Name;
  }

  // ---------------- Daten ----------------

  function neueId() {
    let s = '';
    for (let i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }

  function leer() {
    return {
      Version: 1, Haushalt: 2, Wochenbeginn: 0, Mahlzeiten: ['Mittagessen', 'Abendessen'], Abteilungen: ABTEILUNGEN.slice(),
      Gerichte: [], Plan: [], Artikel: [], Extras: [], Haken: {}, Stand: '', Uebernommen: []
    };
  }

  function rest(d) {
    if (d.Abteilungen.indexOf('Sonstiges') >= 0) return 'Sonstiges';
    if (d.Abteilungen.length === 0) d.Abteilungen.push('Sonstiges');
    return d.Abteilungen[d.Abteilungen.length - 1];
  }

  // Fehlende Teile ergänzen (wie Daten.Pruefen)
  function pruefen(d) {
    if (!d || typeof d !== 'object') d = leer();
    if (!Array.isArray(d.Mahlzeiten) || d.Mahlzeiten.length === 0) d.Mahlzeiten = ['Mittagessen', 'Abendessen'];
    if (!Array.isArray(d.Abteilungen) || d.Abteilungen.length === 0) d.Abteilungen = ABTEILUNGEN.slice();
    for (const k of ['Gerichte', 'Plan', 'Artikel', 'Extras']) if (!Array.isArray(d[k])) d[k] = [];
    if (!Array.isArray(d.Uebernommen)) d.Uebernommen = [];   // nur Handy: Listen vom PC (QR-Code)
    if (!d.Haken || typeof d.Haken !== 'object' || Array.isArray(d.Haken)) d.Haken = {};
    if (!(d.Haushalt > 0)) d.Haushalt = 2;
    if (!(d.Wochenbeginn >= 0 && d.Wochenbeginn <= 6)) d.Wochenbeginn = 0;
    if (typeof d.Stand !== 'string') d.Stand = '';
    if (!d.Version) d.Version = 1;
    for (const g of d.Gerichte) {
      if (!Array.isArray(g.Zutaten)) g.Zutaten = [];
      if (!g.Id) g.Id = neueId();
      for (const k of ['Name', 'Kategorie', 'Zubereitung']) if (typeof g[k] !== 'string') g[k] = '';
      if (!(g.Portionen > 0)) g.Portionen = 4;
      for (const z of g.Zutaten) { if (typeof z.Name !== 'string') z.Name = ''; if (typeof z.Einheit !== 'string') z.Einheit = ''; if (typeof z.Menge !== 'number') z.Menge = 0; }
    }
    for (const p of d.Plan) { if (typeof p.Notiz !== 'string') p.Notiz = ''; if (!(p.Portionen > 0)) p.Portionen = d.Haushalt; if (p.GerichtId === undefined) p.GerichtId = null; }
    for (const a of d.Artikel) if (d.Abteilungen.indexOf(a.Abteilung) < 0) a.Abteilung = rest(d);
    for (const x of d.Extras) { if (typeof x.Menge !== 'string') x.Menge = ''; if (typeof x.Zeitraum !== 'string') x.Zeitraum = ''; x.Immer = !!x.Immer; }
    return d;
  }

  function gerichtZu(d, id) { return id == null ? null : d.Gerichte.find(g => g.Id === id) || null; }

  function artikelSuchen(d, name) {
    const k = stamm(name);
    return d.Artikel.find(a => stamm(a.Name) === k) || null;
  }

  function artikelZu(d, name, einh) {
    name = String(name || '').trim();
    let a = artikelSuchen(d, name);
    if (a) { if (d.Abteilungen.indexOf(a.Abteilung) < 0) a.Abteilung = rest(d); return a; }
    const r = raten(name, einh || '');
    let ab = r.abteilung;
    if (d.Abteilungen.indexOf(ab) < 0) ab = rest(d);
    a = { Name: name, Abteilung: ab, Vorrat: r.vorrat };
    d.Artikel.push(a);
    return a;
  }

  function eintraege(d, von, bis) {
    const a = iso(von), b = iso(bis);
    return d.Plan.filter(p => p.Datum >= a && p.Datum <= b);
  }

  function schluessel(von, bis) { return iso(von) + '_' + iso(bis); }

  function hakenZu(d, von, bis, anlegen) {
    const k = schluessel(von, bis);
    let l = d.Haken[k];
    if (!l && anlegen) {
      l = [];
      d.Haken[k] = l;
      const keys = Object.keys(d.Haken).sort();
      if (keys.length > 30) for (const alt of keys.slice(0, keys.length - 30)) delete d.Haken[alt];
    }
    return l || null;
  }

  function extrasZu(d, von, bis) {
    const k = schluessel(von, bis);
    return d.Extras.filter(x => x.Immer || x.Zeitraum === k);
  }

  function zutatennamen(d) {
    const m = new Map();
    for (const a of d.Artikel) if (a.Name) m.set(a.Name.toLowerCase(), a.Name);
    for (const g of d.Gerichte) for (const z of g.Zutaten) if (z.Name && !m.has(z.Name.toLowerCase())) m.set(z.Name.toLowerCase(), z.Name);
    return [...m.values()].sort((a, b) => a.localeCompare(b, 'de', { sensitivity: 'base' }));
  }

  function verwendungen(d, name) {
    const k = stamm(name);
    return d.Gerichte.filter(g => g.Zutaten.some(z => stamm(z.Name) === k)).map(g => g.Name);
  }

  function umbenennen(d, alt, neuName) {
    neuName = neuName.trim();
    const k = stamm(alt);
    let n = 0;
    for (const g of d.Gerichte) for (const z of g.Zutaten) if (stamm(z.Name) === k) { z.Name = neuName; n++; }
    for (const x of d.Extras) if (stamm(x.Name) === k) x.Name = neuName;
    const altA = artikelSuchen(d, alt);
    const ziel = d.Artikel.find(a => a !== altA && stamm(a.Name) === stamm(neuName));
    if (altA) { if (ziel) d.Artikel.splice(d.Artikel.indexOf(altA), 1); else altA.Name = neuName; }
    return n;
  }

  // ---------------- Einkaufsliste ----------------

  // .NET CurrentCulture-Vergleich (de) nachbilden: erst ohne Groß/Klein, Umlaute wie Grundbuchstaben
  function vergleich(a, b) { return a.localeCompare(b, 'de', { sensitivity: 'accent' }); }

  function quellenText(q) {
    const reihe = [], anzahl = {};
    for (const x of q) { if (!(x in anzahl)) { anzahl[x] = 0; reihe.push(x); } anzahl[x]++; }
    return reihe.map(x => anzahl[x] > 1 ? x + ' (' + anzahl[x] + '×)' : x).join(', ');
  }

  function mengeText(po) {
    const teile = [];
    const reihe = po.reihenfolge.map((f, i) => ({ f, i, r: f === 'Gewicht' ? 0 : f === 'Volumen' ? 1 : 2 }))
      .sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.f);
    for (const fam of reihe) {
      let v = po.mengen[fam];
      if (fam === 'Gewicht') { v = Math.ceil(v - 1e-6); teile.push(v >= 1000 ? zahl(v / 1000) + ' kg' : zahl(v, 0) + ' g'); }
      else if (fam === 'Volumen') { v = Math.ceil(v - 1e-6); teile.push(v >= 1000 ? zahl(v / 1000) + ' l' : zahl(v, 0) + ' ml'); }
      else if (fam === 'Stück') { v = Math.ceil(v - 1e-6); teile.push(zahl(v, 0) + (po.stueckWort ? ' Stück' : '')); }
      else if (fam.startsWith('?')) teile.push(zahl(v) + ' ' + fam.slice(1));
      else {
        const e = einheit(fam);
        if (e && e.zaehlbar) v = Math.ceil(v - 1e-6);
        else v = Math.max(0.1, Math.round(v * 10) / 10);
        teile.push(zahl(v, e && e.zaehlbar ? 0 : 1) + ' ' + (e ? (v > 1 ? e.mehrzahl : e.name) : fam));
      }
    }
    return teile.join(' + ');
  }

  // → { posten: [...], gerichte: Anzahl }
  function rechnen(d, von, bis) {
    const nachKey = {}, liste = [];
    let gerichte = 0;
    const eintr = eintraege(d, von, bis).map((p, i) => ({ p, i })).sort((a, b) => (a.p.Datum < b.p.Datum ? -1 : a.p.Datum > b.p.Datum ? 1 : a.i - b.i)).map(x => x.p);
    for (const p of eintr) {
      const g = gerichtZu(d, p.GerichtId);
      if (!g) continue;
      gerichte++;
      const f = p.Portionen / (g.Portionen > 0 ? g.Portionen : 1);
      for (const z of g.Zutaten) {
        if (!z.Name || z.Name.trim() === '') continue;
        const k = stamm(z.Name);
        let po = nachKey[k];
        if (!po) {
          const a = artikelZu(d, z.Name, z.Einheit);
          po = { Schluessel: k, Name: z.Name.trim(), Abteilung: a.Abteilung, Vorrat: a.Vorrat, Extra: false, OhneMenge: false, MengeText: '',
                 Quellen: [], mengen: {}, reihenfolge: [], stueckWort: false, namen: {} };
          nachKey[k] = po;
          liste.push(po);
        }
        const nm = z.Name.trim();
        po.namen[nm] = (po.namen[nm] || 0) + 1;
        po.Quellen.push(g.Name);
        if (!(z.Menge > 0)) { po.OhneMenge = true; continue; }
        const e = einheit(z.Einheit);
        let fam, faktor = 1;
        if (!e && (z.Einheit || '').trim() === '') fam = 'Stück';
        else if (!e) fam = '?' + z.Einheit.trim();
        else if (e.familie) { fam = e.familie; faktor = e.faktor; }
        else fam = e.name;
        if (e && e.name === 'Stück') po.stueckWort = true;
        if (!(fam in po.mengen)) { po.reihenfolge.push(fam); po.mengen[fam] = 0; }
        po.mengen[fam] += z.Menge * f * faktor;
      }
    }
    for (const po of liste) {
      po.Name = Object.keys(po.namen).sort((a, b) => b.length - a.length || vergleich(a, b) || (a < b ? -1 : a > b ? 1 : 0))[0];
      po.MengeText = mengeText(po);
      if (po.OhneMenge && po.MengeText !== '') po.MengeText += ' + etwas';
      po.QuellenText = quellenText(po.Quellen);
    }
    for (const x of extrasZu(d, von, bis)) {
      if (!x.Name || x.Name.trim() === '') continue;
      const a = artikelZu(d, x.Name);
      liste.push({ Schluessel: 'x:' + stamm(x.Name), Name: x.Name.trim(), Abteilung: a.Abteilung, Vorrat: false, Extra: true, OhneMenge: false,
                   MengeText: (x.Menge || '').trim(), Quellen: [], QuellenText: '', extra: x });
    }
    return { posten: liste, gerichte };
  }

  function gruppieren(d, posten, mitVorrat) {
    const erg = [];
    for (const ab of d.Abteilungen) {
      const p = posten.filter(x => !x.Vorrat && x.Abteilung === ab)
        .map((x, i) => ({ x, i })).sort((a, b) => (a.x.Extra - b.x.Extra) || vergleich(a.x.Name, b.x.Name) || a.i - b.i).map(o => o.x);
      if (p.length) erg.push({ Name: ab, Vorrat: false, Posten: p });
    }
    const ohne = posten.filter(x => !x.Vorrat && d.Abteilungen.indexOf(x.Abteilung) < 0);
    if (ohne.length) {
      let r = erg.find(g => g.Name === rest(d));
      if (!r) { r = { Name: rest(d), Vorrat: false, Posten: [] }; erg.push(r); }
      r.Posten.push(...ohne);
    }
    if (mitVorrat) {
      const v = posten.filter(x => x.Vorrat).map((x, i) => ({ x, i })).sort((a, b) => vergleich(a.x.Name, b.x.Name) || a.i - b.i).map(o => o.x);
      if (v.length) erg.push({ Name: VORRAT_GRUPPE, Vorrat: true, Posten: v });
    }
    return erg;
  }

  function postenText(p) { return (p.MengeText !== '' ? p.MengeText + ' ' : '') + p.Name; }

  function alsText(von, bis, gruppen, haken) {
    let s = 'Einkaufsliste ' + zeitraum(von, bis) + '\n';
    for (const g of gruppen) {
      const offen = g.Posten.filter(p => !haken || !haken.has(p.Schluessel));
      if (!offen.length) continue;
      s += '\n' + g.Name + '\n';
      for (const p of offen) s += '☐ ' + postenText(p) + '\n';
    }
    return s;
  }

  // ---------------- Liste vom PC (QR-Code) ----------------

  // Textform aus HandyLink.Text (Windows): „EP1⇥von⇥bis“, „#Abteilung“ bzw. „#!Vorrat“, „[+]Menge⇥Name“
  function linkLesen(text) {
    const z = String(text || '').replace(/\r/g, '').split('\n');
    const kopf = z[0].split('\t');
    if (kopf[0] !== 'EP1') return null;
    const von = ausIso(kopf[1]), bis = ausIso(kopf[2]);
    if (!von || !bis || bis < von) return null;
    let ab = '', vorrat = false;
    const posten = [];
    for (const l of z.slice(1)) {
      if (!l) continue;
      if (l[0] === '#') { vorrat = l[1] === '!'; ab = l.slice(vorrat ? 2 : 1); continue; }
      let x = false, s = l;
      if (s[0] === '+') { x = true; s = s.slice(1); }
      const t = s.indexOf('\t');
      const menge = t >= 0 ? s.slice(0, t).trim() : '', name = (t >= 0 ? s.slice(t + 1) : s).trim();
      if (!name) continue;
      posten.push({ S: (x ? 'x:' : '') + stamm(name), N: name, M: menge, A: vorrat ? '' : ab, V: vorrat, X: x });
    }
    return { von, bis, posten };
  }

  // Liste des Zeitraums: übernommene Liste vom PC + was das Handy selbst rechnet (Plan, eigene Artikel), ohne Doppelte
  function listeRechnen(d, von, bis) {
    const r = rechnen(d, von, bis);
    const u = (d.Uebernommen || []).find(x => x.Zeitraum === schluessel(von, bis));
    if (!u) return r;
    const da = new Set(u.Posten.map(p => p.S));
    const pc = u.Posten.map(p => {
      let ab = p.A;
      if (!ab || d.Abteilungen.indexOf(ab) < 0) ab = artikelZu(d, p.N).Abteilung;
      return { Schluessel: p.S, Name: p.N, Abteilung: ab, Vorrat: !!p.V, Extra: !!p.X, OhneMenge: false, MengeText: p.M || '',
               Quellen: [], QuellenText: 'vom PC', vomPc: true };
    });
    return { posten: pc.concat(r.posten.filter(p => !da.has(p.Schluessel))), gerichte: r.gerichte, uebernommen: u };
  }

  // ---------------- Beispielgerichte (wie Programm.cs) ----------------

  const BEISPIEL = [
    ['Spaghetti Bolognese', 4, 'Nudeln', '500 g Spaghetti\n400 g Rinderhackfleisch\n1 Zwiebel\n2 Zehen Knoblauch\n1 Möhre\n1 Dose gehackte Tomaten\n2 EL Tomatenmark\n2 EL Olivenöl\nSalz und Pfeffer\n50 g Parmesan',
      'Zwiebel, Knoblauch und Möhre fein würfeln und in Öl anbraten. Hackfleisch dazugeben und krümelig braten. Tomatenmark kurz mitrösten, Tomaten dazu, 30 Minuten köcheln lassen. Mit den Nudeln und Parmesan servieren.'],
    ['Chili con Carne', 4, 'Eintopf', '500 g Rinderhackfleisch\n2 Zwiebeln\n2 Zehen Knoblauch\n1 Paprika\n1 Dose Kidneybohnen\n1 Dose Mais\n1 Dose gehackte Tomaten\n1 TL Kreuzkümmel\n1 TL Paprikapulver\nChiliflocken\n2 EL Olivenöl\nSalz',
      'Hackfleisch mit Zwiebeln und Knoblauch anbraten, Gewürze dazu. Paprika, Tomaten, Bohnen und Mais zugeben und 30 Minuten schmoren.'],
    ['Gemüsecurry mit Reis', 4, 'Vegetarisch', '250 g Basmatireis\n1 Dose Kokosmilch\n2 EL Currypaste\n1 Zucchini\n1 Paprika\n1 Dose Kichererbsen\n1 Zwiebel\n1 Stück Ingwer\n1 Bund Koriander\n1 EL Öl',
      'Zwiebel und Ingwer anschwitzen, Currypaste kurz mitrösten. Gemüse und Kokosmilch dazu, 15 Minuten köcheln. Mit Reis und Koriander servieren.'],
    ['Ofengemüse mit Feta', 2, 'Vegetarisch', '600 g Kartoffeln\n2 Paprika\n1 Zucchini\n1 Zwiebel\n200 g Feta\n3 EL Olivenöl\n1 TL Kräuter der Provence\nSalz, Pfeffer',
      'Gemüse in Stücke schneiden, mit Öl und Kräutern mischen und bei 200 °C etwa 35 Minuten backen. Feta zerbröseln und die letzten 10 Minuten mitbacken.'],
    ['Pfannkuchen mit Apfelmus', 4, 'Süßes', '250 g Mehl\n500 ml Milch\n3 Eier\n1 Prise Salz\n2 EL Zucker\nButter zum Braten\n1 Glas Apfelmus',
      'Mehl, Milch, Eier, Salz und Zucker glatt rühren, 10 Minuten quellen lassen und in Butter dünne Pfannkuchen backen.'],
    ['Hähnchen-Gemüse-Pfanne', 4, 'Fleisch', '500 g Hähnchenbrustfilet\n250 g Reis\n1 Brokkoli\n2 Möhren\n1 Paprika\n3 EL Sojasoße\n1 EL Honig\n2 EL Öl',
      'Reis kochen. Hähnchen in Streifen scharf anbraten, Gemüse dazu und bissfest garen. Mit Sojasoße und Honig abschmecken.'],
    ['Lachs mit Kartoffeln und Spinat', 2, 'Fisch', '2 Lachsfilets\n500 g Kartoffeln\n300 g Blattspinat\n1 Zitrone\n1 Zehe Knoblauch\n100 ml Sahne\nSalz, Pfeffer',
      'Kartoffeln kochen. Lachs von beiden Seiten braten, mit Zitrone beträufeln. Spinat mit Knoblauch zusammenfallen lassen, Sahne dazu.'],
    ['Linsensuppe mit Würstchen', 4, 'Eintopf', '250 g Linsen\n1 Zwiebel\n2 Möhren\n2 Kartoffeln\n1 l Gemüsebrühe\n4 Wiener Würstchen\n1 EL Essig\nSalz, Pfeffer',
      'Zwiebel, Möhren und Kartoffeln würfeln und andünsten. Linsen und Brühe dazu, 30 Minuten kochen. Würstchen in Scheiben darin erwärmen, mit Essig abschmecken.'],
    ['Müsli mit Obst', 2, 'Frühstück', '100 g Haferflocken\n300 g Joghurt\n1 Apfel\n1 Banane\n2 EL Honig\n30 g Nüsse', ''],
    ['Abendbrot', 2, 'Kalt', '1 Vollkornbrot\n150 g Käse\n100 g Schinken\n1 Gurke\n4 Tomaten\nButter', '']
  ];

  function beispielAnlegen(d) {
    for (const b of BEISPIEL) {
      const g = { Id: neueId(), Name: b[0], Portionen: b[1], Kategorie: b[2], Zubereitung: b[4], Zutaten: textLesen(b[3]).zutaten };
      for (const z of g.Zutaten) artikelZu(d, z.Name, z.Einheit);
      d.Gerichte.push(g);
    }
  }

  // Feste Farbe je Kategorie (wie PlanRaster.Farbe in der Windows-App)
  const REIHE = ['#338CED', '#E76624', '#00A888', '#D28E05', '#E24D8B', '#0AAC23', '#9887EF', '#EB6263'];
  function farbe(kategorie) {
    if (!kategorie) return '#8A8A8A';
    let h = 0;
    for (const c of kategorie.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) & 0x7FFFFFFF;
    return REIHE[h % REIHE.length];
  }

  const Kern = {
    zahl, lesen, tag, plus, iso, ausIso, tageZwischen, kurz, lang, zeitraum, wochentagNr, wocheVon, WOCHENTAGE,
    EINHEITEN, einheit, einheitNormal, ABTEILUNGEN, VORRAT_GRUPPE, stamm, raten, zeileLesen, textLesen, zutatText,
    neueId, leer, pruefen, rest, gerichtZu, artikelSuchen, artikelZu, eintraege, schluessel, hakenZu, extrasZu,
    zutatennamen, verwendungen, umbenennen, rechnen, listeRechnen, linkLesen, gruppieren, postenText, alsText, beispielAnlegen, farbe
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Kern;
  else global.Kern = Kern;
})(typeof self !== 'undefined' ? self : this);

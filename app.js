// Einkaufsplaner (Handy) – Oberfläche: Einkaufsliste zum Abhaken, Wochenplan, Gerichte, Einstellungen und
// Datenaustausch mit der Windows-App (gleiche JSON-Datei). Rechnen übernimmt kern.js (= Daten.cs).
'use strict';
const K = window.Kern;
const SPEICHER = 'einkaufsplaner.daten', ANSICHT = 'einkaufsplaner.ansicht';

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HAKEN_SVG = '<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="#161616" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// ---------------- Daten und Ansicht ----------------

let d = laden();
let ansicht = Object.assign({ seite: 'liste', von: '', bis: '', erledigteAus: false, vorrat: true, suche: '' },
  (() => { try { return JSON.parse(localStorage.getItem(ANSICHT)) || {}; } catch (e) { return {}; } })());
let von = K.ausIso(ansicht.von), bis = K.ausIso(ansicht.bis);
if (!von || !bis || bis < von || K.tageZwischen(von, bis) > 62) { von = K.wocheVon(new Date(), d.Wochenbeginn); bis = K.plus(von, 6); }

function laden() {
  try {
    const t = localStorage.getItem(SPEICHER);
    if (t) return K.pruefen(JSON.parse(t));
  } catch (e) { console.error(e); }
  return K.leer();
}

function jetztText() {
  const n = new Date(), z = x => (x < 10 ? '0' : '') + x;
  return n.getFullYear() + '-' + z(n.getMonth() + 1) + '-' + z(n.getDate()) + 'T' + z(n.getHours()) + ':' + z(n.getMinutes()) + ':' + z(n.getSeconds());
}

function speichern(standSetzen = true) {
  if (standSetzen) d.Stand = jetztText();
  try { localStorage.setItem(SPEICHER, JSON.stringify(d)); }
  catch (e) { meldung('Speichern fehlgeschlagen: ' + e.message); }
}

function ansichtMerken() {
  ansicht.von = K.iso(von); ansicht.bis = K.iso(bis);
  try { localStorage.setItem(ANSICHT, JSON.stringify(ansicht)); } catch (e) { }
}

function standText(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || '');
  return m ? m[3] + '.' + m[2] + '.' + m[1] + ', ' + m[4] + ':' + m[5] + ' Uhr' : 'unbekannt';
}

let meldUhr = null;
function meldung(t) {
  const m = $('#meldung');
  m.textContent = t;
  m.hidden = false;
  clearTimeout(meldUhr);
  meldUhr = setTimeout(() => { m.hidden = true; }, 2800);
}

// ---------------- Rahmen ----------------

function zeichnen() {
  ansichtMerken();
  $('#zeitraum').textContent = K.zeitraum(von, bis);
  const n = K.tageZwischen(von, bis) + 1;
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('an', b.dataset.seite === ansicht.seite);
  const r = K.listeRechnen(d, von, bis);
  const h = new Set(K.hakenZu(d, von, bis, false) || []);
  const offen = r.posten.filter(p => !p.Vorrat && !h.has(p.Schluessel)).length;
  const z = $('#offenZahl');
  z.hidden = offen === 0;
  z.textContent = offen;
  $('#untertitel').textContent = (n === 1 ? '1 Tag' : n + ' Tage') + ' · ' + r.gerichte + (r.gerichte === 1 ? ' Gericht' : ' Gerichte') + ' · ' + offen + ' Artikel offen';
  const s = { liste: seiteListe, plan: seitePlan, gerichte: seiteGerichte, mehr: seiteMehr }[ansicht.seite] || seiteListe;
  $('#inhalt').innerHTML = s(r, h);
}

function seiteWechseln(s) {
  ansicht.seite = s;
  zeichnen();
  window.scrollTo(0, 0);
  if (s === 'plan') heuteZeigen();
}

document.querySelector('nav').addEventListener('click', e => {
  const b = e.target.closest('button[data-seite]');
  if (b) seiteWechseln(b.dataset.seite);
});
$('#zurueck').addEventListener('click', () => { const n = K.tageZwischen(von, bis) + 1; von = K.plus(von, -n); bis = K.plus(bis, -n); zeichnen(); });
$('#vor').addEventListener('click', () => { const n = K.tageZwischen(von, bis) + 1; von = K.plus(von, n); bis = K.plus(bis, n); zeichnen(); });
$('#zeitraum').addEventListener('click', zeitraumBlatt);

// ---------------- Seite „Liste“ ----------------

function seiteListe(r, h) {
  const gruppen = K.gruppieren(d, r.posten, ansicht.vorrat);
  const alle = gruppen.reduce((n, g) => n + g.Posten.length, 0);
  const erledigt = gruppen.reduce((n, g) => n + g.Posten.filter(p => h.has(p.Schluessel)).length, 0);
  let html = '<div class="leiste"><h2>Einkaufsliste</h2><span class="info">' + alle + ' Artikel' + (erledigt ? ', ' + erledigt + ' erledigt' : '') + '</span>' +
    '<button class="knopf" data-aktion="teilen">Teilen</button></div>' +
    '<div class="neu-artikel"><input class="feld" id="exName" placeholder="Artikel hinzufügen, z. B. 2 l Milch" list="namenListe" autocomplete="off" enterkeyhint="done">' +
    '<button class="knopf haupt" data-aktion="extra" aria-label="Hinzufügen">+</button></div>' +
    '<datalist id="namenListe">' + vorschlagNamen(200).map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>';
  if (r.uebernommen)
    html += '<div class="pc-hinweis">Enthält die Liste vom PC (übernommen ' + esc(standText(r.uebernommen.Stand)) + ')' +
      ' · <button data-aktion="pcWeg">entfernen</button></div>';
  if (!alle) {
    if (!d.Gerichte.length) return html + leerAnfang();
    return html + '<div class="leer karte">Für ' + esc(K.zeitraum(von, bis)) + ' ist noch nichts geplant.<br>Trage im Plan Gerichte ein, scanne den QR-Code ' +
      'am PC (Einkaufsliste → „QR fürs Handy“) oder füge oben eigene Artikel hinzu.' +
      '<div class="knoepfe"><button class="knopf haupt" data-aktion="zumPlan">Zum Plan</button></div></div>';
  }
  for (const g of gruppen) {
    const zeigen = g.Posten.filter(p => !(ansicht.erledigteAus && h.has(p.Schluessel)));
    if (!zeigen.length) continue;
    const offen = g.Posten.filter(p => !h.has(p.Schluessel)).length;
    html += '<div class="gruppe karte' + (g.Vorrat ? ' vorrat' : '') + '"><h3>' + esc(g.Name) + '<span>' +
      (g.Vorrat ? 'nur kaufen, was fehlt · ' : '') + (offen === g.Posten.length ? offen : offen + ' von ' + g.Posten.length + ' offen') + '</span></h3>';
    for (const p of zeigen) {
      const ab = h.has(p.Schluessel);
      const q = p.vomPc ? (p.Extra ? 'weiterer Artikel · vom PC' : 'vom PC') : p.Extra ? (p.extra && p.extra.Immer ? 'jedes Mal' : 'selbst hinzugefügt') : p.QuellenText;
      html += '<div class="posten' + (ab ? ' ab' : '') + '" data-k="' + esc(p.Schluessel) + '"><span class="kasten">' + HAKEN_SVG + '</span>' +
        '<div class="txt"><div class="z1">' + (p.MengeText ? '<span class="menge">' + esc(p.MengeText) + '</span>' : '') +
        '<span class="name">' + esc(p.Name) + '</span></div><div class="quelle">' + esc(q) + '</div></div>' +
        (p.Extra && !p.vomPc ? '<button class="mehr" data-extra="' + d.Extras.indexOf(p.extra) + '" aria-label="Artikel bearbeiten">⋯</button>' : '') + '</div>';
    }
    html += '</div>';
  }
  html += '<div class="ausgeblendet">' + (ansicht.erledigteAus && erledigt ? erledigt + ' erledigte ausgeblendet · ' : '') +
    '<button data-aktion="erledigte">' + (ansicht.erledigteAus ? 'Erledigte zeigen' : 'Erledigte ausblenden') + '</button>' +
    (erledigt ? ' · <button data-aktion="hakenWeg">Alle Haken entfernen</button>' : '') + '</div>';
  html += '<button class="fab" data-aktion="artikelBlatt" aria-label="Artikel hinzufügen"><svg viewBox="0 0 20 20"><path d="M10 3v14M3 10h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>';
  return html;
}

function leerAnfang() {
  return '<div class="leer karte">Noch keine Gerichte auf diesem Handy.<br><br>Scanne am PC den QR-Code der Einkaufsliste („QR fürs Handy“), ' +
    'hol dir alle Gerichte und den Plan als Datei vom PC oder fang hier an – mit eigenen Gerichten oder zehn Beispielen.' +
    '<div class="knoepfe"><button class="knopf haupt" data-aktion="import">Datei vom PC laden</button>' +
    '<button class="knopf" data-aktion="beispiele">Beispielgerichte</button><button class="knopf" data-aktion="neuesGericht">Gericht anlegen</button></div></div>';
}

// Namen für Vorschläge: früher selbst hinzugefügte Artikel (häufigste zuerst), dann Zutaten, dann Grundbedarf
const GRUNDBEDARF = ['Milch', 'Brot', 'Eier', 'Butter', 'Käse', 'Joghurt', 'Bananen', 'Äpfel', 'Tomaten', 'Gurke', 'Kaffee', 'Mineralwasser',
  'Toilettenpapier', 'Küchenrolle', 'Spülmittel', 'Müllbeutel'];
function vorschlagNamen(max, ohne) {
  const zahl = new Map();
  for (const x of d.Extras) { const k = K.stamm(x.Name); const e = zahl.get(k) || { n: x.Name, z: 0 }; e.z++; zahl.set(k, e); }
  const liste = [...zahl.values()].sort((a, b) => b.z - a.z || a.n.localeCompare(b.n, 'de')).map(e => e.n);
  const alle = liste.concat(GRUNDBEDARF, K.zutatennamen(d));
  const gesehen = new Set(), erg = [];
  for (const n of alle) {
    const k = K.stamm(n);
    if (gesehen.has(k) || (ohne && ohne.has(k))) continue;
    gesehen.add(k);
    erg.push(n);
    if (erg.length >= max) break;
  }
  return erg;
}

// „2 l Milch“, „3 Äpfel“, „Salz und Pfeffer“ → weitere Artikel für diesen Zeitraum (gleicher Name: Menge aktualisieren)
function artikelEintragen(text, immer) {
  const teile = K.zeileLesen(text);
  if (!teile.length) return [];
  const namen = [];
  for (const z of teile) {
    const name = z.Name[0].toUpperCase() + z.Name.slice(1);
    const menge = z.Menge > 0 ? K.zahl(z.Menge) + (z.Einheit ? ' ' + z.Einheit : '') : '';
    const k = K.stamm(name);
    let x = K.extrasZu(d, von, bis).find(e => K.stamm(e.Name) === k);
    // Steht er schon auf der Liste (aus dem Plan oder vom PC) und keine eigene Menge: nur wieder offen machen
    const vorhanden = !x && !menge && K.listeRechnen(d, von, bis).posten.find(p => !p.Extra && K.stamm(p.Name) === k);
    if (vorhanden) {
      const h = K.hakenZu(d, von, bis, false);
      if (h) { const i = h.indexOf(vorhanden.Schluessel); if (i >= 0) h.splice(i, 1); }
      namen.push(vorhanden.Name + ' (stand schon auf der Liste)');
      continue;
    }
    if (x) { if (menge) x.Menge = menge; if (immer) x.Immer = true; }
    else {
      x = { Name: name, Menge: menge, Immer: !!immer, Zeitraum: K.schluessel(von, bis) };
      d.Extras.push(x);
    }
    K.artikelZu(d, x.Name);
    // war er schon abgehakt, wieder offen machen
    const h = K.hakenZu(d, von, bis, false);
    if (h) { const i = h.indexOf('x:' + k); if (i >= 0) h.splice(i, 1); }
    namen.push((menge ? menge + ' ' : '') + name);
  }
  speichern();
  return namen;
}

function extraHinzufuegen() {
  const f = $('#exName');
  const t = (f.value || '').trim();
  if (!t) { f.focus(); return; }
  const n = artikelEintragen(t, false);
  zeichnen();
  meldung(n.length ? n.join(', ') + ' hinzugefügt' : 'Nichts erkannt');
  const g = $('#exName');
  if (g) g.focus();
}

// Blatt zum schnellen Hinzufügen: Eingabe mit Mengen, Vorschläge zum Antippen, bleibt für weitere Artikel offen
function artikelBlatt() {
  let neu = [];
  const chips = () => {
    const r = K.listeRechnen(d, von, bis);
    const da = new Set(r.posten.filter(p => !(K.hakenZu(d, von, bis, false) || []).includes(p.Schluessel)).map(p => K.stamm(p.Name)));
    return vorschlagNamen(18, da).map(n => '<button class="vchip" data-n="' + esc(n) + '">' + esc(n) + '</button>').join('');
  };
  blatt('Artikel hinzufügen',
    '<div class="reihe"><input class="feld" id="an" placeholder="z. B. 2 l Milch, 500 g Hack, Brot" autocomplete="off" enterkeyhint="send">' +
    '<button class="knopf haupt" data-b="add" style="flex:none">Hinzufügen</button></div>' +
    '<div class="reihe" style="margin-top:12px"><button class="schalter" id="ai"></button><span>Jedes Mal (Grundbedarf)</span></div>' +
    '<label class="beschr">Vorschläge – antippen zum Hinzufügen</label><div class="vchips" id="ac">' + chips() + '</div>' +
    '<div class="hinweis" id="aneu" style="margin-top:10px"></div>',
    '<button class="knopf haupt" data-b="fertig">Fertig</button>',
    b => {
      const feld = b.querySelector('#an'), schalter = b.querySelector('#ai');
      const aktualisieren = n => {
        if (!n.length) { meldung('Nichts erkannt'); return; }
        neu = neu.concat(n);
        b.querySelector('#aneu').textContent = 'Hinzugefügt: ' + neu.join(', ');
        b.querySelector('#ac').innerHTML = chips();
        zeichnen();
      };
      const add = () => {
        const t = feld.value.trim();
        if (!t) { feld.focus(); return; }
        aktualisieren(artikelEintragen(t, schalter.classList.contains('an')));
        feld.value = '';
        feld.focus();
      };
      schalter.onclick = () => schalter.classList.toggle('an');
      b.querySelector('[data-b=add]').onclick = add;
      feld.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
      b.querySelector('#ac').onclick = e => {
        const c = e.target.closest('[data-n]');
        if (c) aktualisieren(artikelEintragen(c.dataset.n, schalter.classList.contains('an')));
      };
      b.querySelector('[data-b=fertig]').onclick = schliessen;
      feld.focus();
      setTimeout(() => feld.focus(), 50);
    });
}

function extraBlatt(i) {
  const x = d.Extras[i];
  if (!x) return;
  blatt(x.Name,
    '<label class="beschr">Name</label><input class="feld" id="xn" value="' + esc(x.Name) + '">' +
    '<label class="beschr">Menge</label><input class="feld" id="xm" value="' + esc(x.Menge) + '" placeholder="optional">' +
    '<div class="reihe" style="margin-top:14px"><button class="schalter' + (x.Immer ? ' an' : '') + '" id="xi"></button>' +
    '<span>Jedes Mal (Grundbedarf, z. B. Milch, Brot)</span></div>',
    '<button class="knopf gefahr" data-b="weg">Entfernen</button><button class="knopf haupt" data-b="ok">Übernehmen</button>',
    b => {
      b.querySelector('#xi').onclick = e => e.currentTarget.classList.toggle('an');
      b.querySelector('[data-b=weg]').onclick = () => { d.Extras.splice(i, 1); speichern(); schliessen(); zeichnen(); };
      b.querySelector('[data-b=ok]').onclick = () => {
        const n = b.querySelector('#xn').value.trim();
        if (n) x.Name = n;
        x.Menge = b.querySelector('#xm').value.trim();
        x.Immer = b.querySelector('#xi').classList.contains('an');
        if (!x.Immer) x.Zeitraum = K.schluessel(von, bis);
        K.artikelZu(d, x.Name);
        speichern(); schliessen(); zeichnen();
      };
    });
}

async function listeTeilen() {
  const r = K.listeRechnen(d, von, bis);
  const text = K.alsText(von, bis, K.gruppieren(d, r.posten, ansicht.vorrat), new Set(K.hakenZu(d, von, bis, false) || []));
  try {
    if (navigator.share) { await navigator.share({ title: 'Einkaufsliste', text }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); meldung('Liste in die Zwischenablage kopiert'); }
  catch (e) { meldung('Teilen ist hier nicht möglich'); }
}

// ---------------- Liste vom PC (QR-Code / Link #l=…) ----------------

async function linkEntpacken(b64) {
  const s = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const strom = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return await new Response(strom).text();
}

async function linkPruefen() {
  const m = /^#l=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);   // beim Neuladen nicht noch einmal fragen
  let liste = null;
  try { liste = K.linkLesen(await linkEntpacken(m[1])); } catch (e) { console.error(e); }
  if (!liste) { meldung('Der Link enthält keine lesbare Einkaufsliste'); return; }
  const key = K.schluessel(liste.von, liste.bis);
  const alt = (d.Uebernommen || []).find(x => x.Zeitraum === key);
  const text = liste.posten.length + ' Artikel für ' + K.zeitraum(liste.von, liste.bis) + '.' +
    (alt ? ' Die früher übernommene Liste für diesen Zeitraum wird ersetzt; Haken bleiben erhalten.' : '') +
    ' Deine eigenen Gerichte und Artikel auf dem Handy bleiben unverändert.';
  if (!await frage('Einkaufsliste vom PC', text, 'Übernehmen')) return;
  d.Uebernommen = (d.Uebernommen || []).filter(x => x.Zeitraum !== key);
  d.Uebernommen.push({ Zeitraum: key, Stand: jetztText(), Posten: liste.posten });
  if (d.Uebernommen.length > 10) d.Uebernommen.splice(0, d.Uebernommen.length - 10);
  speichern();
  von = liste.von; bis = liste.bis;
  ansicht.seite = 'liste';
  zeichnen();
  window.scrollTo(0, 0);
  meldung('Liste übernommen – ' + liste.posten.length + ' Artikel');
}

// ---------------- Seite „Plan“ ----------------

function seitePlan() {
  if (!d.Gerichte.length) return leerAnfang();
  const n = K.tageZwischen(von, bis) + 1;
  const heute = K.iso(new Date());
  let belegt = 0;
  let html = '';
  for (let t = 0; t < n; t++) {
    const tag = K.plus(von, t), iso = K.iso(tag);
    html += '<div class="tag karte' + (iso === heute ? ' heute' : '') + '" data-iso="' + iso + '"><div class="tk"><b>' + K.WOCHENTAGE[K.wochentagNr(tag)] + '</b><span>' +
      K.kurz(tag).slice(3) + '</span>' + (iso === heute ? '<span class="heute">heute</span>' : '') + '</div>';
    d.Mahlzeiten.forEach((m, mi) => {
      const eintr = d.Plan.filter(p => p.Datum === iso && p.Mahlzeit === m);
      if (eintr.length) belegt++;
      html += '<div class="mahl"><span class="ml">' + esc(m) + '</span><div class="chips">';
      for (const p of eintr) {
        const g = K.gerichtZu(d, p.GerichtId), i = d.Plan.indexOf(p);
        if (g) html += '<button class="chip" data-e="' + i + '"><i style="background:' + K.farbe(g.Kategorie) + '"></i><span class="cn">' + esc(g.Name) +
          (p.Notiz ? ' – ' + esc(p.Notiz) : '') + '</span><span class="cp' + (p.Portionen !== d.Haushalt ? ' anders' : '') + '">' + K.zahl(p.Portionen) + ' P.</span></button>';
        else html += '<button class="chip notiz" data-e="' + i + '"><span class="cn">' + esc(p.Notiz) + '</span></button>';
      }
      html += eintr.length ? '' : '<button class="plus breit" data-t="' + t + '" data-m="' + mi + '">+ Gericht eintragen</button>';
      html += '</div>' + (eintr.length ? '<button class="plus" data-t="' + t + '" data-m="' + mi + '" aria-label="Weiteres Gericht">+</button>' : '') + '</div>';
    });
    html += '</div>';
  }
  const felder = n * d.Mahlzeiten.length;
  return '<div class="leiste"><h2>Plan</h2><span class="info">' + belegt + ' von ' + felder + ' Mahlzeiten geplant</span>' +
    '<button class="knopf" data-aktion="zurListe">Zur Liste</button></div>' + html;
}

function heuteZeigen() {
  const el = document.querySelector('.tag.heute');
  if (el) el.scrollIntoView({ block: 'start' });
  window.scrollBy(0, -130);
}

function gerichtWaehlen(t, mi) {
  const tag = K.plus(von, t);
  const zuletzt = {};
  for (const p of d.Plan) if (p.GerichtId && p.Datum < K.iso(von) && (!zuletzt[p.GerichtId] || p.Datum > zuletzt[p.GerichtId])) zuletzt[p.GerichtId] = p.Datum;
  const liste = q => d.Gerichte.slice().sort((a, b) => a.Name.localeCompare(b.Name, 'de'))
    .filter(g => !q || (g.Name + ' ' + g.Kategorie + ' ' + g.Zutaten.map(z => z.Name).join(' ')).toLowerCase().indexOf(q) >= 0)
    .map(g => '<div class="gericht" data-g="' + esc(g.Id) + '"><i style="background:' + K.farbe(g.Kategorie) + '"></i><div class="gt"><div class="gn">' + esc(g.Name) +
      '</div><div class="gu">' + esc((g.Kategorie ? g.Kategorie + ' · ' : '') + g.Zutaten.length + ' Zutaten') + '</div></div><span class="gz">' +
      (zuletzt[g.Id] ? 'zuletzt ' + K.kurz(K.ausIso(zuletzt[g.Id])).slice(3) : '') + '</span></div>').join('') ||
      '<div class="leer">Kein Gericht gefunden.</div>';
  blatt(K.kurz(tag) + ' · ' + d.Mahlzeiten[mi],
    '<input class="feld suche" id="gs" placeholder="Gericht suchen …" autocomplete="off">' +
    '<div class="reihe" style="margin-bottom:8px"><span class="beschr" style="margin:0">Portionen</span>' + stepper('gp', d.Haushalt) + '</div>' +
    '<div class="auswahl" id="gl">' + liste('') + '</div>' +
    '<label class="beschr">Oder eine Notiz statt Gericht</label><div class="reihe"><input class="feld" id="gnz" placeholder="z. B. Reste, Essen gehen">' +
    '<button class="knopf" data-b="notiz">Eintragen</button></div>',
    '',
    b => {
      stepperVerbinden(b, 'gp');
      b.querySelector('#gs').oninput = e => { b.querySelector('#gl').innerHTML = liste(e.target.value.trim().toLowerCase()); };
      b.querySelector('#gl').onclick = e => {
        const el = e.target.closest('[data-g]');
        if (!el) return;
        const g = K.gerichtZu(d, el.dataset.g);
        d.Plan.push({ Datum: K.iso(tag), Mahlzeit: d.Mahlzeiten[mi], GerichtId: g.Id, Notiz: '', Portionen: stepperWert(b, 'gp') });
        speichern(); schliessen(); zeichnen();
        meldung(g.Name + ' eingetragen');
      };
      b.querySelector('[data-b=notiz]').onclick = () => {
        const t2 = b.querySelector('#gnz').value.trim();
        if (!t2) { b.querySelector('#gnz').focus(); return; }
        d.Plan.push({ Datum: K.iso(tag), Mahlzeit: d.Mahlzeiten[mi], GerichtId: null, Notiz: t2, Portionen: d.Haushalt });
        speichern(); schliessen(); zeichnen();
      };
    });
}

function eintragBlatt(i) {
  const p = d.Plan[i];
  if (!p) return;
  const g = K.gerichtZu(d, p.GerichtId);
  const n = K.tageZwischen(von, bis) + 1;
  let tage = '';
  for (let t = 0; t < n; t++) { const iso = K.iso(K.plus(von, t)); tage += '<option value="' + iso + '"' + (iso === p.Datum ? ' selected' : '') + '>' + K.kurz(K.plus(von, t)) + '</option>'; }
  if (p.Datum < K.iso(von) || p.Datum > K.iso(bis)) tage = '<option value="' + p.Datum + '" selected>' + K.kurz(K.ausIso(p.Datum)) + '</option>' + tage;
  const mahl = d.Mahlzeiten.map(m => '<option' + (m === p.Mahlzeit ? ' selected' : '') + '>' + esc(m) + '</option>').join('');
  blatt(g ? g.Name : 'Notiz',
    (g ? '<div class="reihe"><span class="beschr" style="margin:0;flex:1">Portionen <span class="hinweis">(Rezept für ' + K.zahl(g.Portionen) + ')</span></span>' + stepper('ep', p.Portionen) + '</div>' : '') +
    '<label class="beschr">Notiz</label><input class="feld" id="en" value="' + esc(p.Notiz) + '" placeholder="' + (g ? 'optional, z. B. mit Salat' : 'z. B. Reste') + '">' +
    '<label class="beschr">Verschieben</label><div class="reihe"><select class="feld" id="et">' + tage + '</select><select class="feld" id="em">' + mahl + '</select></div>',
    '<button class="knopf gefahr" data-b="weg">Entfernen</button>' + (g ? '<button class="knopf" data-b="ger">Gericht</button>' : '') + '<button class="knopf haupt" data-b="ok">Fertig</button>',
    b => {
      if (g) stepperVerbinden(b, 'ep');
      b.querySelector('[data-b=weg]').onclick = () => { d.Plan.splice(i, 1); speichern(); schliessen(); zeichnen(); };
      if (g) b.querySelector('[data-b=ger]').onclick = () => { schliessen(); ansicht.seite = 'gerichte'; zeichnen(); gerichtBlatt(g); };
      b.querySelector('[data-b=ok]').onclick = () => {
        const notiz = b.querySelector('#en').value.trim();
        if (!g && !notiz) { b.querySelector('#en').focus(); return; }
        if (g) p.Portionen = stepperWert(b, 'ep');
        p.Notiz = notiz;
        p.Datum = b.querySelector('#et').value;
        p.Mahlzeit = b.querySelector('#em').value;
        speichern(); schliessen(); zeichnen();
      };
    });
}

function stepper(id, wert) {
  return '<div class="stepper"><button data-s="-">−</button><input id="' + id + '" value="' + K.zahl(wert) + '" inputmode="decimal"><button data-s="+">+</button></div>';
}
function stepperVerbinden(b, id) {
  const f = b.querySelector('#' + id);
  f.parentNode.onclick = e => {
    const s = e.target.dataset.s;
    if (!s) return;
    let v = K.lesen(f.value) || 0;
    v = s === '+' ? Math.floor(v) + 1 : Math.max(1, Math.ceil(v) - 1);
    f.value = K.zahl(v);
  };
}
function stepperWert(b, id) {
  const v = K.lesen(b.querySelector('#' + id).value);
  return v > 0 && v <= 100 ? v : d.Haushalt;
}

// ---------------- Seite „Gerichte“ ----------------

function seiteGerichte() {
  if (!d.Gerichte.length) return leerAnfang();
  const q = (ansicht.suche || '').toLowerCase();
  const geplant = {};
  for (const p of d.Plan) if (p.GerichtId) geplant[p.GerichtId] = (geplant[p.GerichtId] || 0) + 1;
  const liste = d.Gerichte.slice().sort((a, b) => a.Name.localeCompare(b.Name, 'de'))
    .filter(g => !q || (g.Name + ' ' + g.Kategorie + ' ' + g.Zutaten.map(z => z.Name).join(' ')).toLowerCase().indexOf(q) >= 0);
  return '<div class="leiste"><h2>Gerichte</h2><span class="info">' + d.Gerichte.length + '</span>' +
    '<button class="knopf haupt" data-aktion="neuesGericht">+ Neu</button></div>' +
    '<input class="feld suche" id="gsuche" placeholder="Suchen nach Name, Kategorie oder Zutat …" value="' + esc(ansicht.suche) + '" autocomplete="off">' +
    '<div class="karte" id="gliste">' + (liste.map(g => '<div class="gericht" data-g="' + esc(g.Id) + '"><i style="background:' + K.farbe(g.Kategorie) + '"></i><div class="gt"><div class="gn">' +
      esc(g.Name) + '</div><div class="gu">' + esc((g.Kategorie ? g.Kategorie + ' · ' : '') + g.Zutaten.length + ' Zutaten · für ' + K.zahl(g.Portionen) + ' P.') +
      '</div></div><span class="gz">' + (geplant[g.Id] ? geplant[g.Id] + '× geplant' : '') + '</span></div>').join('') || '<div class="leer">Nichts gefunden.</div>') + '</div>';
}

function gerichtBlatt(g) {
  const neu = !g;
  const kats = [...new Set(d.Gerichte.map(x => x.Kategorie).filter(Boolean))];
  const text = g ? g.Zutaten.map(K.zutatText).join('\n') : '';
  blatt(neu ? 'Neues Gericht' : g.Name,
    '<label class="beschr">Name</label><input class="feld" id="gn" value="' + esc(g ? g.Name : '') + '" placeholder="z. B. Gemüselasagne">' +
    '<div class="reihe"><div style="flex:none"><label class="beschr">Portionen</label>' + stepper('gpo', g ? g.Portionen : d.Haushalt) + '</div>' +
    '<div style="flex:1;min-width:0"><label class="beschr">Kategorie</label><input class="feld" id="gk" list="katListe" value="' + esc(g ? g.Kategorie : '') + '" placeholder="optional"></div></div>' +
    '<datalist id="katListe">' + kats.map(k => '<option value="' + esc(k) + '">').join('') + '</datalist>' +
    '<label class="beschr">Zutaten – eine pro Zeile, z. B. „500 g Hackfleisch“ (Rezepttext einfach einfügen)</label>' +
    '<textarea class="feld" id="gz" rows="8" placeholder="500 g Spaghetti&#10;1 Dose gehackte Tomaten&#10;2 Zehen Knoblauch&#10;Salz und Pfeffer">' + esc(text) + '</textarea>' +
    '<div class="erkannt" id="ger"></div>' +
    '<label class="beschr">Zubereitung (optional)</label><textarea class="feld" id="gzb" rows="4">' + esc(g ? g.Zubereitung : '') + '</textarea>',
    (neu ? '' : '<button class="knopf gefahr" data-b="weg">Löschen</button>') + '<button class="knopf" data-b="ab">Abbrechen</button><button class="knopf haupt" data-b="ok">Speichern</button>',
    b => {
      stepperVerbinden(b, 'gpo');
      const vorschau = () => {
        const r = K.textLesen(b.querySelector('#gz').value);
        b.querySelector('#ger').innerHTML = r.zutaten.length ? '<p class="hinweis" style="margin:0 0 2px">Erkannt' + (r.portionen ? ' (Rezept für ' + r.portionen + ' Portionen)' : '') + ':</p>' +
          r.zutaten.map(z => '<div><b>' + esc(z.Menge > 0 ? K.zahl(z.Menge) + (z.Einheit ? ' ' + z.Einheit : '') : '–') + '</b>' + esc(z.Name) +
            '<span>' + esc(abteilungVon(z)) + '</span></div>').join('') : '';
      };
      b.querySelector('#gz').oninput = vorschau;
      vorschau();
      if (!neu) b.querySelector('[data-b=weg]').onclick = async () => {
        const n = d.Plan.filter(p => p.GerichtId === g.Id).length;
        if (!await frage('Gericht löschen', '„' + g.Name + '“ löschen?' + (n ? ' Es ist ' + n + '× im Plan eingetragen; diese Einträge werden mit entfernt.' : ''), 'Löschen')) return;
        d.Plan = d.Plan.filter(p => p.GerichtId !== g.Id);
        d.Gerichte.splice(d.Gerichte.indexOf(g), 1);
        speichern(); schliessen(); zeichnen();
      };
      b.querySelector('[data-b=ab]').onclick = schliessen;
      b.querySelector('[data-b=ok]').onclick = () => {
        const name = b.querySelector('#gn').value.trim();
        if (!name) { b.querySelector('#gn').focus(); meldung('Bitte einen Namen eingeben'); return; }
        const r = K.textLesen(b.querySelector('#gz').value);
        const x = g || { Id: K.neueId(), Name: '', Portionen: d.Haushalt, Kategorie: '', Zubereitung: '', Zutaten: [] };
        const warLeer = x.Zutaten.length === 0;
        x.Name = name;
        x.Portionen = stepperWert(b, 'gpo');
        if (r.portionen && warLeer) x.Portionen = r.portionen;
        x.Kategorie = b.querySelector('#gk').value.trim();
        x.Zubereitung = b.querySelector('#gzb').value;
        x.Zutaten = r.zutaten;
        for (const z of x.Zutaten) K.artikelZu(d, z.Name, z.Einheit);
        if (neu) d.Gerichte.push(x);
        speichern(); schliessen(); zeichnen();
        meldung(neu ? name + ' angelegt' : 'Gespeichert');
      };
    });
}

function abteilungVon(z) {
  const a = K.artikelSuchen(d, z.Name);
  return a ? a.Abteilung : K.raten(z.Name, z.Einheit).abteilung;
}

// ---------------- Seite „Mehr“ ----------------

function seiteMehr() {
  const tage = K.WOCHENTAGE.map((t, i) => '<option value="' + i + '"' + (i === d.Wochenbeginn ? ' selected' : '') + '>' + t + '</option>').join('');
  const opt = a => d.Abteilungen.map(x => '<option' + (x === a ? ' selected' : '') + '>' + esc(x) + '</option>').join('');
  for (const g of d.Gerichte) for (const z of g.Zutaten) if (z.Name) K.artikelZu(d, z.Name, z.Einheit);
  const artikel = d.Artikel.slice().sort((a, b) => (d.Abteilungen.indexOf(a.Abteilung) - d.Abteilungen.indexOf(b.Abteilung)) || a.Name.localeCompare(b.Name, 'de'));
  return '<details class="karte" open><summary>Daten mit dem PC austauschen</summary><div class="inhalt">' +
    '<p class="hinweis" style="margin-top:0">Handy und Windows-App benutzen dieselbe Datei. Am PC: Einkaufsplaner → Einstellungen → „Daten exportieren…“; ' +
    'die Datei z. B. per Mail, Messenger oder Cloud aufs Handy schicken und hier laden. In die andere Richtung genauso: hier teilen, am PC „Daten importieren…“.</p>' +
    '<p class="hinweis">Stand auf diesem Handy: ' + esc(standText(d.Stand)) + ' · ' + d.Gerichte.length + ' Gerichte, ' + d.Plan.length + ' Plan-Einträge</p>' +
    '<div class="knoepfe"><button class="knopf haupt" data-aktion="import">Datei laden</button><button class="knopf" data-aktion="export">Teilen / sichern</button></div></div></details>' +

    '<details class="karte"><summary>Einstellungen</summary><div class="inhalt">' +
    '<div class="reihe"><span style="flex:1">Personen im Haushalt</span>' + stepper('eh', d.Haushalt) + '</div>' +
    '<div class="reihe" style="margin-top:10px"><span style="flex:1">Woche beginnt am</span><select class="feld" id="ew" style="width:150px;flex:none">' + tage + '</select></div>' +
    '<div class="reihe" style="margin-top:10px"><span style="flex:1">Vorrat in der Liste zeigen<br><span class="hinweis">Salz, Öl, Gewürze … unter „Vorrat prüfen“</span></span>' +
    '<button class="schalter' + (ansicht.vorrat ? ' an' : '') + '" data-aktion="vorrat"></button></div>' +
    '<label class="beschr">Mahlzeiten (eine pro Zeile)</label><textarea class="feld" id="em" rows="3">' + esc(d.Mahlzeiten.join('\n')) + '</textarea>' +
    '<label class="beschr">Abteilungen (eine pro Zeile, Reihenfolge wie im Laden)</label><textarea class="feld" id="ea" rows="8">' + esc(d.Abteilungen.join('\n')) + '</textarea>' +
    '<div class="knoepfe" style="margin-top:10px"><button class="knopf haupt" data-aktion="einstellungen">Übernehmen</button></div></div></details>' +

    '<details class="karte"><summary>Zutaten<span class="zusatz">' + d.Artikel.length + ' · Abteilung und Vorrat</span></summary><div class="inhalt" id="artikel">' +
    (artikel.map((a, i) => '<div class="zeile2" data-a="' + d.Artikel.indexOf(a) + '"><span class="zn">' + esc(a.Name) + '</span><select class="feld">' + opt(a.Abteilung) +
      '</select><label><input type="checkbox"' + (a.Vorrat ? ' checked' : '') + '>Vorrat</label></div>').join('') || '<p class="hinweis">Noch keine Zutaten.</p>') +
    '</div></details>' +

    '<details class="karte"><summary>Sonstiges</summary><div class="inhalt"><div class="knoepfe">' +
    '<button class="knopf" data-aktion="beispiele">Beispielgerichte hinzufügen</button><button class="knopf gefahr" data-aktion="allesWeg">Alle Daten löschen</button></div>' +
    '<p class="hinweis">Die Daten liegen nur auf diesem Handy (im Speicher der App) – nichts wird ins Internet übertragen. ' +
    'Zum Sichern „Teilen / sichern“ benutzen.</p></div></details>';
}

function einstellungenUebernehmen() {
  const b = $('#inhalt');
  const zeilen = id => b.querySelector(id).value.replace(/\r/g, '').split('\n').map(s => s.trim()).filter(Boolean);
  const m = zeilen('#em'), a = zeilen('#ea');
  if (!m.length || m.length > 6) return meldung('1 bis 6 Mahlzeiten angeben');
  if (new Set(m.map(x => x.toLowerCase())).size !== m.length) return meldung('Jede Mahlzeit nur einmal');
  if (!a.length || new Set(a.map(x => x.toLowerCase())).size !== a.length) return meldung('Abteilungen: mindestens eine, jede nur einmal');
  if (a.indexOf(K.VORRAT_GRUPPE) >= 0) return meldung('„' + K.VORRAT_GRUPPE + '“ ist für den Vorrat reserviert');
  // gleiche Anzahl: als Umbenennung behandeln (wie in der Windows-App)
  if (m.length === d.Mahlzeiten.length) for (const p of d.Plan) { const i = d.Mahlzeiten.indexOf(p.Mahlzeit); if (i >= 0) p.Mahlzeit = m[i]; }
  const weg = d.Plan.filter(p => m.indexOf(p.Mahlzeit) < 0);
  const fertig = () => {
    d.Plan = d.Plan.filter(p => m.indexOf(p.Mahlzeit) >= 0);
    if (a.length === d.Abteilungen.length) for (const x of d.Artikel) { const i = d.Abteilungen.indexOf(x.Abteilung); if (i >= 0) x.Abteilung = a[i]; }
    d.Haushalt = K.lesen(b.querySelector('#eh').value) > 0 ? K.lesen(b.querySelector('#eh').value) : d.Haushalt;
    d.Wochenbeginn = +b.querySelector('#ew').value;
    d.Mahlzeiten = m; d.Abteilungen = a;
    K.pruefen(d);
    speichern(); zeichnen(); meldung('Einstellungen übernommen');
  };
  if (weg.length) frage('Mahlzeiten', weg.length + ' Plan-Einträge gehören zu Mahlzeiten, die es nicht mehr gibt. Diese Einträge entfernen?', 'Entfernen').then(ok => { if (ok) fertig(); });
  else fertig();
}

// ---------------- Datenaustausch ----------------

function exportieren() {
  const json = JSON.stringify(d);
  const name = 'Einkaufsplaner.json';
  const datei = new File([json], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [datei] })) {
    navigator.share({ files: [datei], title: 'Einkaufsplaner-Daten' }).catch(e => { if (e.name !== 'AbortError') herunterladen(json, name); });
  } else herunterladen(json, name);
}

function herunterladen(text, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  meldung('Datei gespeichert (Downloads)');
}

$('#datei').addEventListener('change', e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const r = new FileReader();
  r.onload = async () => {
    let neu;
    try {
      neu = JSON.parse(String(r.result).replace(/^﻿/, ''));
      if (!neu || !Array.isArray(neu.Gerichte)) throw new Error('keine Einkaufsplaner-Datei');
    } catch (err) { meldung('Die Datei ist keine Einkaufsplaner-Datei'); return; }
    neu = K.pruefen(neu);
    let text = 'Datei: ' + neu.Gerichte.length + ' Gerichte, ' + neu.Plan.length + ' Plan-Einträge, Stand ' + standText(neu.Stand) + '.';
    if (d.Gerichte.length || d.Plan.length) {
      text += ' Die Daten auf diesem Handy (Stand ' + standText(d.Stand) + ') werden dadurch ersetzt.';
      if (d.Stand && neu.Stand && neu.Stand < d.Stand) text += ' Achtung: Die Datei ist älter als die Daten hier.';
    }
    if (!await frage('Daten laden', text, 'Laden')) return;
    d = neu;
    speichern(false);
    von = K.wocheVon(new Date(), d.Wochenbeginn); bis = K.plus(von, 6);
    ansicht.seite = 'liste';
    zeichnen();
    meldung('Daten geladen');
  };
  r.readAsText(f, 'utf-8');
});

// ---------------- Zeitraum ----------------

function zeitraumBlatt() {
  blatt('Zeitraum',
    '<div class="knoepfe"><button class="knopf" data-z="diese">Diese Woche</button><button class="knopf" data-z="naechste">Nächste Woche</button>' +
    '<button class="knopf" data-z="sieben">7 Tage ab heute</button></div>' +
    '<label class="beschr">Von</label><input class="feld" type="date" id="zv" value="' + K.iso(von) + '">' +
    '<label class="beschr">Bis</label><input class="feld" type="date" id="zb" value="' + K.iso(bis) + '">' +
    '<p class="hinweis">Beliebig von 1 Tag bis 9 Wochen. Die Einkaufsliste gilt für den ganzen Zeitraum.</p>',
    '<button class="knopf" data-b="ab">Abbrechen</button><button class="knopf haupt" data-b="ok">Übernehmen</button>',
    b => {
      const setzen = (a, e) => { von = a; bis = e; schliessen(); zeichnen(); };
      b.querySelector('.knoepfe').onclick = e => {
        const z = e.target.dataset.z, w = K.wocheVon(new Date(), d.Wochenbeginn);
        if (z === 'diese') setzen(w, K.plus(w, 6));
        if (z === 'naechste') setzen(K.plus(w, 7), K.plus(w, 13));
        if (z === 'sieben') setzen(K.tag(new Date()), K.plus(K.tag(new Date()), 6));
      };
      b.querySelector('[data-b=ab]').onclick = schliessen;
      b.querySelector('[data-b=ok]').onclick = () => {
        const a = K.ausIso(b.querySelector('#zv').value), e = K.ausIso(b.querySelector('#zb').value);
        if (!a || !e) return meldung('Bitte zwei Tage wählen');
        let x = a, y = e;
        if (y < x) [x, y] = [y, x];
        if (K.tageZwischen(x, y) > 62) y = K.plus(x, 62);
        setzen(x, y);
      };
    });
}

// ---------------- Blatt und Rückfrage ----------------

let blattOffen = false;
function blatt(titel, inhalt, fuss, init) {
  const s = $('#schleier');
  s.innerHTML = '<div class="blatt" role="dialog" aria-label="' + esc(titel) + '"><div class="bk"><h2>' + esc(titel) + '</h2><button class="zu" aria-label="Schließen">×</button></div>' +
    '<div class="bi">' + inhalt + '</div>' + (fuss ? '<div class="bf">' + fuss + '</div>' : '') + '</div>';
  s.hidden = false;
  const b = s.firstChild;
  b.querySelector('.zu').onclick = schliessen;
  if (!blattOffen) { history.pushState({ blatt: true }, ''); blattOffen = true; }
  if (init) init(b);
  return b;
}

function schliessen() {
  if (!blattOffen) return;
  blattOffen = false;
  $('#schleier').hidden = true;
  $('#schleier').innerHTML = '';
  if (history.state && history.state.blatt) history.back();
}

// Zurück-Taste (Android) schließt das Blatt statt die App
window.addEventListener('popstate', () => {
  if (blattOffen) { blattOffen = false; $('#schleier').hidden = true; $('#schleier').innerHTML = ''; }
});
$('#schleier').addEventListener('click', e => { if (e.target.id === 'schleier') schliessen(); });

function frage(titel, text, ja) {
  return new Promise(fertig => {
    let antwort = false;
    blatt(titel, '<p style="margin:0;line-height:1.5">' + esc(text) + '</p>',
      '<button class="knopf" data-b="nein">Abbrechen</button><button class="knopf haupt" data-b="ja">' + esc(ja) + '</button>',
      b => {
        b.querySelector('[data-b=nein]').onclick = () => schliessen();
        b.querySelector('[data-b=ja]').onclick = () => { antwort = true; schliessen(); };
      });
    const warte = setInterval(() => { if (!blattOffen) { clearInterval(warte); fertig(antwort); } }, 60);
  });
}

// ---------------- Ereignisse im Inhalt ----------------

$('#inhalt').addEventListener('click', async e => {
  const el = e.target;
  const extra = el.closest('[data-extra]');
  if (extra) { extraBlatt(+extra.dataset.extra); return; }
  const posten = el.closest('.posten');
  if (posten) {
    const h = K.hakenZu(d, von, bis, true), k = posten.dataset.k, i = h.indexOf(k);
    if (i >= 0) h.splice(i, 1); else h.push(k);
    speichern();
    zeichnen();
    return;
  }
  const chip = el.closest('[data-e]');
  if (chip) { eintragBlatt(+chip.dataset.e); return; }
  const plus = el.closest('[data-t]');
  if (plus) { gerichtWaehlen(+plus.dataset.t, +plus.dataset.m); return; }
  const ger = el.closest('#gliste [data-g]');
  if (ger) { gerichtBlatt(K.gerichtZu(d, ger.dataset.g)); return; }
  const a = el.closest('[data-aktion]');
  if (!a) return;
  switch (a.dataset.aktion) {
    case 'teilen': listeTeilen(); break;
    case 'extra': extraHinzufuegen(); break;
    case 'artikelBlatt': artikelBlatt(); break;
    case 'pcWeg':
      if (await frage('Liste vom PC entfernen', 'Die vom PC übernommene Liste für diesen Zeitraum entfernen? Eigene Artikel bleiben.', 'Entfernen')) {
        d.Uebernommen = (d.Uebernommen || []).filter(x => x.Zeitraum !== K.schluessel(von, bis)); speichern(); zeichnen();
      }
      break;
    case 'erledigte': ansicht.erledigteAus = !ansicht.erledigteAus; zeichnen(); break;
    case 'hakenWeg':
      if (await frage('Haken entfernen', 'Alle Haken dieser Einkaufsliste entfernen?', 'Entfernen')) { delete d.Haken[K.schluessel(von, bis)]; speichern(); zeichnen(); }
      break;
    case 'zumPlan': seiteWechseln('plan'); break;
    case 'zurListe': seiteWechseln('liste'); break;
    case 'neuesGericht': if (ansicht.seite !== 'gerichte') { ansicht.seite = 'gerichte'; zeichnen(); } gerichtBlatt(null); break;
    case 'beispiele': {
      const vorher = d.Gerichte.length;
      const namen = new Set(d.Gerichte.map(g => g.Name));
      const tmp = K.leer(); tmp.Abteilungen = d.Abteilungen; tmp.Artikel = d.Artikel;
      K.beispielAnlegen(tmp);
      for (const g of tmp.Gerichte) if (!namen.has(g.Name)) d.Gerichte.push(g);
      speichern(); zeichnen();
      meldung((d.Gerichte.length - vorher) + ' Beispielgerichte hinzugefügt');
      break;
    }
    case 'import': $('#datei').click(); break;
    case 'export': exportieren(); break;
    case 'vorrat': ansicht.vorrat = !ansicht.vorrat; zeichnen(); break;
    case 'einstellungen': einstellungenUebernehmen(); break;
    case 'allesWeg':
      if (await frage('Alle Daten löschen', 'Alle Gerichte, den Plan und die Listen auf diesem Handy löschen? Das lässt sich nicht rückgängig machen.', 'Löschen')) {
        d = K.leer(); speichern(); zeichnen(); meldung('Alle Daten gelöscht');
      }
      break;
  }
});

$('#inhalt').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'exName') { e.preventDefault(); extraHinzufuegen(); }
});

$('#inhalt').addEventListener('input', e => {
  if (e.target.id === 'gsuche') {
    ansicht.suche = e.target.value;
    const pos = e.target.selectionStart;
    zeichnen();
    const f = $('#gsuche');
    f.focus(); f.setSelectionRange(pos, pos);
  }
});

$('#inhalt').addEventListener('change', e => {
  const z = e.target.closest('#artikel .zeile2');
  if (!z) return;
  const a = d.Artikel[+z.dataset.a];
  if (!a) return;
  if (e.target.tagName === 'SELECT') a.Abteilung = e.target.value;
  else a.Vorrat = e.target.checked;
  speichern();
});

// Daten aus einem anderen Tab übernehmen
window.addEventListener('storage', e => { if (e.key === SPEICHER) { d = laden(); zeichnen(); } });

zeichnen();
if (ansicht.seite === 'plan') heuteZeigen();
linkPruefen();
window.addEventListener('hashchange', linkPruefen);

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });

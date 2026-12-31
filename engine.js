/* Moteur de jeu Ruthless : aucune interface ici, seulement les règles.
   Une partie = réglages + joueurs + liste de fléchettes. Tout le reste est recalculé
   en rejouant la liste, ce qui rend l'annulation toujours exacte. */
(function (root) {
  "use strict";
  const SEUIL_FINISH = 41;
  const CIBLES = ["20", "19", "18", "17", "16", "15", "B"];
  const VAL = { 20: 20, 19: 19, 18: 18, 17: 17, 16: 16, 15: 15, B: 25 };

  /* codes : S20 D20 T20, PB (petit bull), GB (gros bull), OUT (hors cible), R (raté) */
  function lire(code) {
    if (code === "OUT") return { ring: "OUT", pts: 0, num: 0, hits: 0, label: "OUT" };
    if (code === "R") return { ring: "R", pts: 0, num: 0, hits: 0, label: "raté" };
    if (code === "PB") return { ring: "PB", pts: 25, num: 25, hits: 1, label: "25" };
    if (code === "GB") return { ring: "GB", pts: 50, num: 25, hits: 2, label: "BULL" };
    const ring = code[0], num = +code.slice(1), hits = { S: 1, D: 2, T: 3 }[ring];
    return { ring, num, hits, pts: num * hits, label: (ring === "S" ? "" : ring) + num };
  }
  const codeValide = c => typeof c === "string" &&
    (/^(OUT|R|PB|GB|W[0-7])$/.test(c) || /^[SDT]([1-9]|1[0-9]|20)$/.test(c));

  /* ---------- gorgées ---------- */
  function coutOut(darts, finish) {
    const n = darts.filter(d => d.ring === "OUT").length;
    if (!n) return { n, bues: 0, cag: 0, notes: [] };
    if (finish) return { n, bues: 1, cag: n, notes: [`${n} OUT en finish : bois 1, ${n} en cagnotte`] };
    const v = { 1: 2, 2: 5, 3: 10 }[n];
    return { n, bues: v, cag: 0, notes: [`${n} OUT : bois ${v}`] };
  }

  function cout01(darts, marque, bust, prec, finish) {
    const o = coutOut(darts, finish);
    let { bues, cag } = o, dist = 0;
    const notes = o.notes;
    if (bust) {
      if (finish) { cag += 1; notes.push("bust en finish : 1 en cagnotte"); }
      else { bues += 1; notes.push("bust : bois 1"); }
    }
    if (!bust && prec !== null && marque === prec) { dist += 5; notes.push("même score que le précédent : distribue 5"); }
    if (!bust && !o.n && !finish) {
      if (marque < 20) { bues += 2; notes.push("moins de 20 points : bois 2"); }
      else if (marque < 40) { bues += 1; notes.push("moins de 40 points : bois 1"); }
    }
    const vals = darts.filter(d => d.ring !== "OUT").map(d => d.pts);
    const pareilles = vals.length === 3 && new Set(vals).size === 1;
    const groupes = {};
    darts.forEach(d => { if (d.ring === "D" || d.ring === "T") (groupes[d.num] = groupes[d.num] || []).push(d.hits); });
    Object.entries(groupes).forEach(([num, f]) => {
      const p = f.reduce((a, b) => a * b, 1);
      dist += p;
      notes.push(f.length > 1 ? `combo sur le ${num} (${f.join(" × ")}) : distribue ${p}`
        : `${f[0] === 3 ? "triple" : "double"} ${num} : distribue ${p}`);
    });
    if (pareilles && !Object.keys(groupes).length) { dist += 3; notes.push("3 fléchettes pareilles : distribue 3"); }
    darts.forEach(d => {
      if (d.ring === "PB") { dist += 2; notes.push("petit bull : distribue 2"); }
      if (d.ring === "GB") { dist += 5; notes.push("gros bull : distribue 5"); }
    });
    if (!bust && !finish && marque > 40) { dist += 1; notes.push("41 points ou plus : distribue 1"); }
    return { bues, dist, cag, notes };
  }

  /* Règles douces (parties créées avec cfg.doux) : dès qu'il reste 41 ou moins, même en pleine
     volée, plus rien à boire. Une volée ratée met 1 en cagnotte, quel que soit le nombre d'OUT. */
  function cout01Doux(darts, marque, bust, prec, finish, resteFin, horsZone) {
    const zone = resteFin <= SEUIL_FINISH;
    if (!zone) return cout01(darts, marque, bust, prec, false);
    const c = cout01(darts, marque, false, bust ? null : prec, true);
    if (darts.some(d => d.ring === "OUT")) c.notes.shift(); /* remplace le barème OUT */
    c.cag = 0;
    const o = coutOut(darts.slice(0, horsZone), false);
    c.bues = o.bues; c.notes = o.notes.concat(c.notes);
    if (bust || darts.slice(horsZone).some(d => d.ring === "OUT")) { c.cag = 1; c.notes.push("raté en finish : rien à boire, 1 en cagnotte"); }
    if (!finish && !bust && marque > 40) { c.dist += 1; c.notes.push("41 points ou plus : distribue 1"); }
    return c;
  }

  function coutTouches(touches, outs, finish) {
    if (outs) return { bues: 0, cag: 0, notes: [] };
    if (touches === 0) return finish ? { bues: 0, cag: 1, notes: ["volée à blanc en finish : 1 en cagnotte"] }
      : { bues: 2, cag: 0, notes: ["volée à blanc : bois 2"] };
    if (touches === 1 && !finish) return { bues: 1, cag: 0, notes: ["une seule touche : bois 1"] };
    return { bues: 0, cag: 0, notes: [] };
  }

  function coutCricket(darts, ev, finish) {
    const o = coutOut(darts, finish), touches = ev.filter(e => e.cible).length;
    const t = coutTouches(touches, o.n, finish);
    let dist = 0;
    const notes = o.notes.concat(t.notes);
    const donne = (n, txt) => { dist += n; notes.push(`${txt} : distribue ${n}`); };
    ev.forEach(e => {
      if (!e.cible) return;
      if (e.d.ring === "D") donne(2, "double " + e.d.num);
      if (e.d.ring === "T") donne(3, "triple " + e.d.num);
      if (e.d.ring === "PB") donne(2, "petit bull");
      if (e.d.ring === "GB") donne(5, "gros bull");
      if (e.ferme) donne(1, (e.cible === "B" ? "bull" : e.cible) + " fermé");
      if (e.score) donne(1, e.score + " points marqués");
    });
    if (touches === 3) donne(1, "3 touches sur 3");
    return { bues: o.bues + t.bues, dist, cag: o.cag + t.cag, notes };
  }

  function coutShanghai(darts, shanghai) {
    const o = coutOut(darts, false), touches = darts.filter(d => d.hits).length;
    const t = coutTouches(touches, o.n, false);
    let dist = 0;
    const notes = o.notes.concat(t.notes);
    darts.forEach(d => {
      if (d.hits === 2) { dist += 2; notes.push("double : distribue 2"); }
      if (d.hits === 3) { dist += 3; notes.push("triple : distribue 3"); }
    });
    if (touches === 3) { dist += 2; notes.push("3 touches sur 3 : distribue 2"); }
    if (shanghai) { dist += 5; notes.push("Shanghai : distribue 5, les autres boivent 3"); }
    return { bues: o.bues + t.bues, dist, cag: 0, notes };
  }

  /* ---------- volées ---------- */
  const restantes = j => CIBLES.filter(c => j.marks[c] < 3).length;

  function volee01(j, darts, cfg) {
    const ferme = d => cfg.sortie !== "double" || d.ring === "D" || d.ring === "GB";
    const ouvre = d => cfg.entree !== "double" || d.ring === "D" || d.ring === "GB";
    let r = j.reste, ouvert = j.ouvert, bust = false, gagne = false;
    for (const d of darts) {
      if (!ouvert) { if (!ouvre(d)) continue; ouvert = true; }
      const nr = r - d.pts;
      if (nr < 0 || (nr === 1 && cfg.sortie === "double") || (nr === 0 && !ferme(d))) { bust = true; break; }
      r = nr;
      if (r === 0) { gagne = true; break; }
    }
    return { reste: r, bust, gagne, ouvert };
  }

  function voleeCricket(s, idx, darts) {
    const j = s.joueurs[idx], marks = { ...j.marks }, ev = [];
    let pts = j.pts, gagne = false, marques = 0;
    const maxAutres = Math.max(0, ...s.joueurs.filter((x, i) => i !== idx).map(x => x.pts));
    for (const d of darts) {
      const cible = d.num === 25 ? "B" : d.num >= 15 ? String(d.num) : null;
      const e = { d, cible, ferme: false, score: 0 };
      if (cible) {
        const m0 = marks[cible], pris = Math.min(d.hits, 3 - m0), trop = d.hits - pris;
        marks[cible] = m0 + pris;
        marques += pris;
        e.ferme = m0 < 3 && marks[cible] === 3;
        const mort = s.joueurs.every((x, i) => i === idx || x.marks[cible] >= 3);
        if (trop && !mort) { e.score = trop * VAL[cible]; pts += e.score; marques += trop; }
      }
      ev.push(e);
      if (CIBLES.every(c => marks[c] >= 3) && pts >= maxAutres) { gagne = true; break; }
    }
    return { marks, pts, gagne, ev, marques };
  }

  function voleeShanghai(n, darts) {
    const bons = darts.filter(d => d.num === n && d.hits);
    return {
      pts: bons.reduce((a, d) => a + d.pts, 0), marques: bons.reduce((a, d) => a + d.hits, 0),
      gagne: new Set(bons.map(d => d.hits)).size === 3
    };
  }

  /* ---------- rejouer une partie ---------- */
  function rejouer(g) {
    const cfg = g.cfg, n = g.players.length;
    const s = {
      joueurs: g.players.map(p => ({
        id: p.id, nom: p.nom, reste: cfg.depart, ouvert: cfg.entree !== "double", legs: 0,
        marks: Object.fromEntries(CIBLES.map(c => [c, 0])), pts: 0, total: 0, tourMarks: 0,
        bues: 0, dist: 0, cumulBues: 0, cumulDist: 0
      })),
      tour: 0, premier: 0, joues: 0, manche: 1, leg: 1, prec: null, cagnotte: 0,
      raz: false, fini: false, gagnant: null, egalite: null, volees: [], enCours: [], vue: null, bilan: null
    };
    const boit = (j, k) => { j.bues += k; j.cumulBues += k; };
    const donne = (j, k) => { j.dist += k; j.cumulDist += k; };

    function apercu(darts) {
      if (g.mode === "x01") return volee01(s.joueurs[s.tour], darts, cfg);
      if (g.mode === "cricket") return voleeCricket(s, s.tour, darts);
      return voleeShanghai(s.manche, darts);
    }

    function valider(darts, e) {
      const j = s.joueurs[s.tour], v = { p: s.tour, leg: s.leg, tour: s.manche, darts, bust: false, score: 0 };
      let c, fin = "", total5 = 0;
      if (g.mode === "x01") {
        const avant = j.reste;
        const finish = cfg.finish !== false && avant <= SEUIL_FINISH;
        v.bust = e.bust;
        v.score = e.bust ? 0 : avant - e.reste;
        if (cfg.doux && cfg.finish !== false) {
          /* nombre de fléchettes lancées avant d'entrer dans la zone de finish */
          let hors = 0;
          while (hors < darts.length && volee01(j, darts.slice(0, hors), cfg).reste > SEUIL_FINISH) hors++;
          c = cout01Doux(darts, v.score, e.bust, s.prec, finish, e.reste, hors);
        } else c = cout01(darts, v.score, e.bust, s.prec, finish);
        if (!e.bust) { j.reste = e.reste; j.ouvert = e.ouvert; }
        v.reste = j.reste;
        if (e.gagne) v.sortie = avant;
        s.prec = e.bust ? null : v.score;
      } else if (g.mode === "cricket") {
        const finish = cfg.cibles > 0 && restantes(j) <= cfg.cibles;
        c = coutCricket(darts, e.ev, finish);
        v.score = e.pts - j.pts;
        v.marques = e.marques;
        j.marks = e.marks; j.pts = e.pts;
      } else {
        c = coutShanghai(darts, e.gagne);
        v.score = e.pts; v.marques = e.marques;
        j.total += e.pts; j.tourMarks = e.marques;
      }
      if (g.players[s.tour].pen && (v.bust || darts.some(d => !d.pts))) { c.bues += 1; c.notes.push("pénalité : bois 1"); }
      boit(j, c.bues); donne(j, c.dist);
      s.cagnotte += c.cag;
      v.bues = c.bues; v.dist = c.dist; v.cag = c.cag; v.notes = c.notes;
      s.volees.push(v);
      s.joues++;

      if (e.gagne) {
        if (g.mode === "shanghai") {
          s.joueurs.forEach(x => { if (x !== j) boit(x, 3); });
          fin = `Shanghai de ${j.nom} sur le ${s.manche} !`;
          s.fini = true; s.gagnant = s.tour;
        } else {
          total5 = 5 + s.cagnotte;
          donne(j, total5);
          j.legs++;
          s.fini = g.mode === "cricket" || j.legs >= cfg.legs;
          if (s.fini) s.gagnant = s.tour;
          fin = s.fini ? `${j.nom} gagne la partie !` : `${j.nom} gagne la manche ${s.leg}.`;
          s.bonus = total5;
        }
      }
      s.bilan = { v, joueur: j.nom, fin, total5, tourFini: false, perdants: null };
      if (s.fini) return;
      if (e.gagne) {
        /* manche suivante : tout repart, le joueur suivant commence */
        s.leg++; s.cagnotte = 0; s.prec = null; s.joues = 0; s.manche = 1; s.raz = true;
        s.joueurs.forEach(x => { x.reste = cfg.depart; x.ouvert = cfg.entree !== "double"; });
        s.premier = (s.premier + 1) % n; s.tour = s.premier;
        return;
      }
      s.tour = (s.tour + 1) % n;
      if (s.joues % n) return;
      s.raz = true; s.bilan.tourFini = true;
      if (g.mode === "shanghai") {
        const m = s.joueurs.map(x => x.tourMarks), haut = Math.max(...m), bas = Math.min(...m);
        if (haut > bas) {
          const k = Math.min(3, haut - bas), p = s.joueurs.filter(x => x.tourMarks === bas);
          p.forEach(x => boit(x, k));
          s.bilan.perdants = { noms: p.map(x => x.nom), k };
        }
        s.joueurs.forEach(x => { x.tourMarks = 0; });
        if (s.manche >= cfg.tours) {
          const max = Math.max(...s.joueurs.map(x => x.total));
          const t = s.joueurs.map((x, i) => i).filter(i => s.joueurs[i].total === max);
          if (t.length === 1) conclure(t[0]); else s.egalite = t;
          return;
        }
      }
      s.manche++;
    }
    function conclure(i) {
      s.fini = true; s.gagnant = i; s.egalite = null; s.bonus = 5;
      donne(s.joueurs[i], 5);
      s.bilan.fin = `${s.joueurs[i].nom} gagne la partie !`; s.bilan.total5 = 5;
    }

    for (const code of g.darts) {
      if (s.fini) break;
      if (code[0] === "W") { if (s.egalite && s.egalite.includes(+code[1])) conclure(+code[1]); continue; }
      if (s.egalite) continue;
      if (s.raz && !s.enCours.length) { s.joueurs.forEach(x => { x.bues = 0; x.dist = 0; }); s.raz = false; }
      s.enCours.push(lire(code));
      const e = apercu(s.enCours);
      if (e.bust || e.gagne || s.enCours.length === 3) { const d = s.enCours; s.enCours = []; valider(d, e); }
    }
    s.vue = s.enCours.length && !s.fini ? apercu(s.enCours) : null;
    return s;
  }

  /* ---------- proposition de sortie ---------- */
  const TIRS = [];
  for (let i = 20; i; i--) TIRS.push("T" + i);
  TIRS.push("GB");
  for (let i = 20; i; i--) TIRS.push("S" + i);
  TIRS.push("PB");
  const FINS = [20, 16, 18, 12, 10, 8, 19, 17, 15, 14, 13, 11, 9, 7, 6, 5, 4, 3, 2, 1].map(i => "D" + i).concat("GB");
  function sortie(reste, darts, mode) {
    if (reste > 180 || reste < 1) return null;
    const fins = mode === "double" ? FINS : TIRS.filter(c => c[0] === "S" || c === "PB").concat(FINS, TIRS);
    const finir = r => fins.find(c => lire(c).pts === r);
    const chercher = (r, k) => {
      if (k === 1) { const f = finir(r); return f ? [f] : null; }
      if (k === 2 && r <= 60) {
        /* petits restes : un simple facile puis un double confortable */
        for (const f of fins) {
          const s = r - lire(f).pts;
          if (s >= 1 && s <= 20) return ["S" + s, f];
        }
      }
      for (const c of TIRS) {
        const suite = r - lire(c).pts > 0 && chercher(r - lire(c).pts, k - 1);
        if (suite) return [c, ...suite];
      }
      return null;
    };
    for (let k = 1; k <= darts; k++) { const x = chercher(reste, k); if (x) return x.map(c => lire(c).label); }
    return null;
  }

  /* ---------- statistiques ---------- */
  function stats(games, id, mode) {
    const r = {
      parties: 0, victoires: 0, volees01: 0, darts01: 0, pts01: 0, best: 0, busts: 0, sortie: 0,
      darts: 0, outs: 0, doubles: 0, triples: 0, bulls: 0, bues: 0, dist: 0, avecGorgees: 0,
      marques: 0, voleesCricket: 0, bestShanghai: 0, courbe: [], duels: {}
    };
    games.forEach(g => {
      if (mode && g.mode !== mode) return;
      const i = g.players.findIndex(p => p.id === id);
      if (i < 0) return;
      const s = rejouer(g);
      if (!s.fini) return;
      r.parties++;
      if (s.gagnant === i) r.victoires++;
      if (g.cfg.gorgees) { r.avecGorgees++; r.bues += s.joueurs[i].cumulBues; r.dist += s.joueurs[i].cumulDist; }
      g.players.forEach((p, k) => {
        if (k === i || !p.id) return;
        const d = r.duels[p.id] = r.duels[p.id] || { parties: 0, gagnes: 0, perdus: 0 };
        d.parties++;
        if (s.gagnant === i) d.gagnes++;
        if (s.gagnant === k) d.perdus++;
      });
      let pts = 0, nb = 0;
      s.volees.filter(v => v.p === i).forEach(v => {
        v.darts.forEach(d => {
          r.darts++;
          if (d.ring === "OUT") r.outs++;
          if (d.ring === "D") r.doubles++;
          if (d.ring === "T") r.triples++;
          if (d.ring === "PB" || d.ring === "GB") r.bulls++;
        });
        if (g.mode === "x01") {
          r.volees01++; nb += v.darts.length; pts += v.score;
          r.best = Math.max(r.best, v.score);
          if (v.bust) r.busts++;
          if (v.sortie) r.sortie = Math.max(r.sortie, v.sortie);
        }
        if (g.mode === "cricket") { r.voleesCricket++; r.marques += v.marques; }
      });
      if (g.mode === "x01" && nb) { r.darts01 += nb; r.pts01 += pts; r.courbe.push({ t: g.date, v: pts / nb * 3 }); }
      if (g.mode === "shanghai") r.bestShanghai = Math.max(r.bestShanghai, s.joueurs[i].total);
    });
    r.moyenne = r.darts01 ? r.pts01 / r.darts01 * 3 : null;
    return r;
  }

  const api = { rejouer, lire, codeValide, sortie, stats, restantes, CIBLES, SEUIL_FINISH };
  if (typeof module !== "undefined") module.exports = api; else root.Ruthless = api;
})(typeof window !== "undefined" ? window : globalThis);

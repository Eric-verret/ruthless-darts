/* Interface. Les données vivent dans localStorage et ne quittent jamais l'appareil. */
{
  "use strict";
  const R = window.Ruthless, CLE = "ruthless-app-v1";
  const $ = id => document.getElementById(id);
  const esc = t => String(t).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, "0")).join("");
  const nb = (x, d = 1) => x.toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: d });
  const pc = (a, b) => b ? Math.round(a / b * 100) + " %" : "0 %";
  const CFG = { mode: "x01", depart: 501, entree: "simple", sortie: "double", legs: 1, cibles: 2, tours: 7, gorgees: true, alea: false };
  const vierge = () => ({ v: 1, joueurs: [], sel: [], parties: [], jeu: null, cfg: { ...CFG } });

  /* ---------- stockage ---------- */
  let stockageOk = true;
  /* vérifie tout ce qui vient d'un fichier ou du stockage avant de s'en servir */
  function nettoyer(b) {
    const o = vierge();
    if (!b || typeof b !== "object") throw new Error("format");
    const id = x => typeof x === "string" && /^[0-9a-f]{16}$/.test(x);
    const nom = x => String(x).trim().slice(0, 20) || "Joueur";
    const choix = (x, l, d) => l.includes(x) ? x : d;
    const cfg = c => {
      c = c || {};
      return {
        mode: choix(c.mode, ["x01", "cricket", "shanghai"], "x01"), depart: choix(c.depart, [301, 501, 701], 501),
        entree: choix(c.entree, ["simple", "double"], "simple"), sortie: choix(c.sortie, ["simple", "double"], "double"),
        legs: choix(c.legs, [1, 2, 3, 5], 1), cibles: choix(c.cibles, [0, 1, 2, 3], 2), tours: choix(c.tours, [7, 10, 15, 20], 7),
        gorgees: c.gorgees !== false, alea: c.alea === true, doux: c.doux === true
      };
    };
    const partie = g => {
      if (!g || !id(g.id) || !Array.isArray(g.players) || !g.players.length || g.players.length > 8 || !Array.isArray(g.darts)) return null;
      if (!["x01", "cricket", "shanghai"].includes(g.mode) || g.darts.length > 5000 || !g.darts.every(R.codeValide)) return null;
      return { id: g.id, date: +g.date || 0, mode: g.mode, cfg: cfg(g.cfg), players: g.players.map(p => ({ id: p && id(p.id) ? p.id : null, nom: nom(p && p.nom), pen: !!p && p.pen === true })), darts: g.darts.slice() };
    };
    const vus = new Set();
    (Array.isArray(b.joueurs) ? b.joueurs : []).forEach(j => { if (j && id(j.id) && !vus.has(j.id)) { vus.add(j.id); o.joueurs.push({ id: j.id, nom: nom(j.nom), pen: j.pen === true }); } });
    o.sel = (Array.isArray(b.sel) ? b.sel : []).filter((x, i, a) => vus.has(x) && a.indexOf(x) === i).slice(0, 8);
    o.parties = (Array.isArray(b.parties) ? b.parties : []).map(partie).filter(Boolean);
    o.jeu = b.jeu ? partie(b.jeu) : null;
    o.cfg = cfg(b.cfg);
    return o;
  }
  let D = vierge();
  try { const b = localStorage.getItem(CLE); if (b) D = nettoyer(JSON.parse(b)); } catch (e) { stockageOk = false; }
  function sauver() {
    try { localStorage.setItem(CLE, JSON.stringify(D)); stockageOk = true; }
    catch (e) { if (stockageOk) toast("Impossible d'enregistrer sur cet appareil."); stockageOk = false; }
  }

  /* ---------- petits outils d'interface ---------- */
  let minuteur;
  function toast(t) { const e = $("toast"); e.textContent = t; e.hidden = false; clearTimeout(minuteur); minuteur = setTimeout(() => { e.hidden = true; }, 3200); }
  const dlg = $("dlg");
  function ouvrir(titre, html) { $("dlg-t").textContent = titre; $("dlg-c").innerHTML = html; if (!dlg.open) dlg.showModal(); return $("dlg-c"); }
  dlg.addEventListener("click", e => { if (e.target === dlg || e.target.closest("[data-ferme]")) dlg.close(); });
  function confirmer(titre, texte, bouton, action) {
    const c = ouvrir(titre, `<p style="margin:0">${esc(texte)}</p><div class="ligne"><button class="btn" data-ferme>Garder</button><button class="btn r" id="d-oui">${esc(bouton)}</button></div>`);
    c.querySelector("#d-oui").onclick = () => { dlg.close(); action(); };
  }
  const joueur = id => D.joueurs.find(j => j.id === id);
  const nomPris = (n, sauf) => D.joueurs.some(j => j.id !== sauf && j.nom.toLowerCase() === n.toLowerCase());
  const titreJeu = g => g.mode === "x01" ? String(g.cfg.depart) : g.mode === "cricket" ? "Cricket" : "Shanghai";
  const jour = t => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

  let onglet = "accueil";
  function aller(t) {
    onglet = t;
    ["accueil", "jeu", "joueurs", "stats", "histo", "plus"].forEach(v => { $("v-" + v).hidden = v !== t; });
    $("nav").hidden = t === "jeu";
    document.querySelectorAll("#nav button").forEach(b => b.dataset.t === t ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
    ({ accueil: rAccueil, jeu: rJeu, joueurs: rJoueurs, stats: rStats, histo: rHisto, plus: rRegles })[t]();
    scrollTo(0, 0);
    veille(t === "jeu");
  }
  $("nav").addEventListener("click", e => { const b = e.target.closest("[data-t]"); if (b) { ficheId = null; aller(b.dataset.t); } });
  let verrou = null;
  async function veille(on) {
    try { if (on && !verrou && navigator.wakeLock) verrou = await navigator.wakeLock.request("screen"); else if (!on && verrou) { await verrou.release(); verrou = null; } } catch (e) { verrou = null; }
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && onglet === "jeu") { verrou = null; veille(true); } });

  function seg(el, val) { el.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === String(val)))); }

  /* ---------- accueil ---------- */
  const POUBELLE = '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  const POIGNEE = '<svg viewBox="0 0 24 24"><path d="M5 9h14M5 15h14"/></svg>';
  const CRAYON = '<svg viewBox="0 0 24 24"><path d="M4 20l1-5L16 4l4 4L9 19z"/></svg>';
  const REGLAGES = {
    x01: [["Points", "depart", [[301, 301], [501, 501], [701, 701]], 1], ["Entrée", "entree", [["simple", "Simple"], ["double", "Double"]]], ["Sortie", "sortie", [["simple", "Simple"], ["double", "Double"]]], ["Manches à gagner", "legs", [[1, 1], [2, 2], [3, 3], [5, 5]], 1]],
    cricket: [["Zone de finish : cibles restantes", "cibles", [[1, 1], [2, 2], [3, 3], [0, "Sans"]], 1]],
    shanghai: [["Nombre de tours", "tours", [[7, 7], [10, 10], [15, 15], [20, 20]], 1]]
  };
  function rAccueil() {
    $("reprendre").hidden = !D.jeu;
    seg($("s-mode"), D.cfg.mode);
    $("selection").innerHTML = D.sel.map(id => { const j = joueur(id); return `<li data-id="${id}"><b>${esc(j.nom)}</b><button class="ic" data-ote="${id}" aria-label="Retirer ${esc(j.nom)} de la partie">${POUBELLE}</button><button class="ic poignee" aria-label="Déplacer ${esc(j.nom)}, flèches haut et bas">${POIGNEE}</button></li>`; }).join("");
    $("vide").hidden = D.sel.length > 0;
    $("lancer").disabled = !D.sel.length;
    $("alea").checked = D.cfg.alea;
    $("reglages").innerHTML = REGLAGES[D.cfg.mode].concat([["Gorgées", "gorgees", [[true, "Avec"], [false, "Sans"]], 1]]).map(([l, k, o, large]) =>
      `<div class="${large ? "l" : ""}"><span>${l}</span><div class="seg" data-k="${k}" role="group" aria-label="${l}">${o.map(([v, t]) => `<button data-v="${v}" aria-pressed="${D.cfg[k] === v}">${t}</button>`).join("")}</div></div>`).join("");
  }
  $("s-mode").onclick = e => { const b = e.target.closest("[data-v]"); if (b) { D.cfg.mode = b.dataset.v; sauver(); rAccueil(); } };
  $("reglages").onclick = e => {
    const b = e.target.closest("[data-v]"); if (!b) return;
    const k = b.closest("[data-k]").dataset.k, v = b.dataset.v;
    D.cfg[k] = k === "gorgees" ? v === "true" : /^\d+$/.test(v) ? +v : v;
    sauver(); rAccueil();
  };
  $("alea").onchange = e => { D.cfg.alea = e.target.checked; sauver(); };
  $("reprendre").onclick = () => aller("jeu");

  const sel = $("selection");
  sel.addEventListener("click", e => { const b = e.target.closest("[data-ote]"); if (b) { D.sel = D.sel.filter(x => x !== b.dataset.ote); sauver(); rAccueil(); } });
  const lireOrdre = () => { D.sel = [...sel.children].map(l => l.dataset.id); sauver(); };
  sel.addEventListener("pointerdown", e => {
    const p = e.target.closest(".poignee"); if (!p) return;
    e.preventDefault();
    const li = p.closest("li"); li.classList.add("tire");
    const bouge = ev => {
      const autre = [...sel.children].find(l => { const r = l.getBoundingClientRect(); return l !== li && ev.clientY > r.top && ev.clientY < r.bottom; });
      if (!autre) return;
      const l = [...sel.children];
      sel.insertBefore(li, l.indexOf(autre) > l.indexOf(li) ? autre.nextSibling : autre);
    };
    const stop = () => { removeEventListener("pointermove", bouge); removeEventListener("pointerup", stop); removeEventListener("pointercancel", stop); li.classList.remove("tire"); lireOrdre(); };
    addEventListener("pointermove", bouge); addEventListener("pointerup", stop); addEventListener("pointercancel", stop);
  });
  sel.addEventListener("keydown", e => {
    const p = e.target.closest(".poignee"); if (!p || !/Arrow(Up|Down)/.test(e.key)) return;
    e.preventDefault();
    const li = p.closest("li"), v = e.key === "ArrowUp" ? li.previousElementSibling : li.nextElementSibling;
    if (v) { sel.insertBefore(li, e.key === "ArrowUp" ? v : v.nextSibling); lireOrdre(); p.focus(); }
  });

  function dlgAjouter() {
    const libres = D.joueurs.filter(j => !D.sel.includes(j.id));
    const c = ouvrir("Ajouter un joueur", `<form id="f-aj"><input type="text" id="aj-nom" maxlength="20" placeholder="Nouveau pseudo" aria-label="Nouveau pseudo" autocomplete="off"><button class="btn v">Ajouter</button></form>
      ${libres.length ? `<p class="note">Déjà enregistrés :</p><div class="ligne">${libres.map(j => `<button class="btn" data-id="${j.id}">${esc(j.nom)}</button>`).join("")}</div>` : ""}<button class="btn" data-ferme>Terminé</button>`);
    const plein = () => { if (D.sel.length < 8) return false; toast("8 joueurs au maximum."); return true; };
    c.querySelector("#f-aj").onsubmit = e => {
      e.preventDefault();
      const n = $("aj-nom").value.trim();
      if (!n || plein()) return;
      const deja = D.joueurs.find(j => j.nom.toLowerCase() === n.toLowerCase());
      if (deja && D.sel.includes(deja.id)) return toast("Ce joueur est déjà dans la partie.");
      const j = deja || { id: uid(), nom: n };
      if (!deja) D.joueurs.push(j);
      D.sel.push(j.id); sauver(); rAccueil(); dlgAjouter(); $("aj-nom").focus();
    };
    c.querySelectorAll("[data-id]").forEach(b => { b.onclick = () => { if (plein()) return; D.sel.push(b.dataset.id); sauver(); rAccueil(); dlgAjouter(); }; });
  }
  $("ajouter").onclick = dlgAjouter;

  function demarrer(ids) {
    ids = ids.slice();
    if (D.cfg.alea) for (let i = ids.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [ids[i], ids[k]] = [ids[k], ids[i]]; }
    D.jeu = { id: uid(), date: Date.now(), mode: D.cfg.mode, cfg: { ...D.cfg, doux: true }, players: ids.map(id => ({ id, nom: joueur(id).nom, pen: !!joueur(id).pen })), darts: [] };
    sauver(); aller("jeu");
  }
  $("lancer").onclick = () => {
    if (!D.sel.length) return;
    if (D.jeu) confirmer("Une partie est en cours", "Lancer une nouvelle partie efface celle qui n'est pas terminée.", "Nouvelle partie", () => demarrer(D.sel));
    else demarrer(D.sel);
  };

  /* ---------- partie ---------- */
  let mult = "S";
  function jouer(code) {
    const g = D.jeu; if (!g) return;
    g.darts.push(code); mult = "S";
    sauver(); rJeu();
  }
  function rJeu() {
    const g = D.jeu; if (!g) return aller("accueil");
    const s = R.rejouer(g), go = g.cfg.gorgees, x = g.mode === "x01", cr = g.mode === "cricket";
    $("j-titre").textContent = titreJeu(g) + (x && g.cfg.legs > 1 ? ", manche " + s.leg : "") + ", tour " + s.manche + (g.mode === "shanghai" ? " / " + g.cfg.tours : "");
    $("annuler").disabled = !g.darts.length;
    const cl = go ? "" : " sans";
    $("scores").innerHTML = `<div class="rg h${cl}"><span>Joueur</span><span>${x ? "Reste" : "Points"}</span>${go ? "<span>À boire</span><span>À donner</span>" : ""}</div>` + s.joueurs.map((j, i) => {
      const on = i === s.tour && !s.fini && !s.egalite, v = on && s.vue;
      const val = x ? (v && !v.bust ? v.reste : j.reste) : cr ? (v ? v.pts : j.pts) : j.total + (v ? v.pts : 0);
      const finish = go && !s.fini && (x ? j.reste <= R.SEUIL_FINISH : cr && g.cfg.cibles && R.restantes(j) <= g.cfg.cibles);
      const m = [x && g.cfg.legs > 1 ? j.legs + (j.legs > 1 ? " manches" : " manche") : "", x && !j.ouvert ? "à ouvrir" : "", finish ? "finish" : "", go && g.players[i].pen ? "pénalité" : ""].filter(Boolean).join(", ");
      return `<div class="rg${on ? " on" : ""}${cl}"${on ? ' aria-current="true"' : ""}><span class="n">${esc(j.nom)} <small>${m}</small></span><span class="bebas">${val}</span>${go ? `<span class="bebas bu">${j.bues}</span><span class="bebas di">${j.dist}</span>` : ""}</div>`;
    }).join("");
    $("grille").innerHTML = cr ? `<table class="gr"><tr><th></th>${R.CIBLES.map(c => `<th>${c === "B" ? "Bull" : c}</th>`).join("")}</tr>${s.joueurs.map((j, i) => {
      const mk = i === s.tour && s.vue ? s.vue.marks : j.marks;
      return `<tr><td>${esc(j.nom)}</td>${R.CIBLES.map(c => `<td class="${mk[c] >= 3 ? "c3" : ""}${s.joueurs.every(q => q.marks[c] >= 3) ? " mort" : ""}">${["·", "/", "X", "Ⓧ"][mk[c]]}</td>`).join("")}</tr>`;
    }).join("")}</table>` : "";
    $("pot").hidden = !go || g.mode === "shanghai" || (cr && !g.cfg.cibles);
    $("pot").innerHTML = `<span>Cagnotte (finish à ${x ? R.SEUIL_FINISH + " ou moins" : g.cfg.cibles + " cible" + (g.cfg.cibles > 1 ? "s" : "")})</span><b>${s.cagnotte}</b>`;

    $("fl").hidden = $("msg").hidden = s.fini;
    $("fl").innerHTML = [0, 1, 2].map(i => s.enCours[i] ? `<div>${s.enCours[i].label}</div>` : `<div class="z">${i + 1}</div>`).join("");
    message(g, s, go, x);
    rPad(g, s);
    $("fin").hidden = !s.fini;
    if (s.fini) {
      const w = s.joueurs[s.gagnant];
      const sh = g.mode === "shanghai" && s.bilan.fin.startsWith("Shanghai");
      $("fin").innerHTML = `<h2>${esc(s.bilan.fin)}</h2>${go ? `<p>${esc(w.nom)} distribue ${sh ? "5 gorgées, les autres en boivent 3" : s.bonus + " gorgées" + (s.bonus > 5 ? ` (5 + ${s.bonus - 5} de cagnotte)` : "") + ", le dernier finit son verre"}.</p>` : ""}
        <div class="ligne"><button class="btn" data-f="part">Partager</button><button class="btn" data-f="rev">Revanche</button><button class="btn" data-f="ok">Terminer</button></div>`;
    }
  }
  function message(g, s, go, x) {
    const m = [];
    if (s.egalite) {
      $("msg").innerHTML = `Égalité entre ${s.egalite.map(i => `<b>${esc(s.joueurs[i].nom)}</b>`).join(" et ")}. Une fléchette chacun sur le 20 : qui gagne ?`;
      return;
    }
    const j = s.joueurs[s.tour];
    if (s.enCours.length || !s.bilan) m.push(`À <b>${esc(j.nom)}</b> de tirer${g.mode === "shanghai" ? ", tout le monde vise le " + s.manche : ""}.`);
    else {
      const b = s.bilan, v = b.v;
      const res = x ? (v.bust ? "bust" : v.score + " points") : v.marques + (v.marques > 1 ? " marques" : " marque");
      m.push(`<b>${esc(b.joueur)}</b> : ${res}${go ? `, <b class="r">${v.bues}</b> à boire, <b class="v">${v.dist}</b> à donner${v.cag ? `, ${v.cag} en cagnotte` : ""}` : ""}.`);
      if (go && v.notes.length) m.push(`<span style="color:var(--ink2)">${esc(v.notes.join(" · "))}</span>`);
      if (b.fin) m.push(`<b class="v">${esc(b.fin)}</b>${go ? ` Distribue ${b.total5}.` : ""}`);
      if (go && b.perdants) m.push(`Plus bas du tour : ${esc(b.perdants.noms.join(", "))}, bois ${b.perdants.k}.`);
      if (go && b.tourFini) m.push("<b>Tour terminé, on boit.</b>");
      m.push(`À <b>${esc(j.nom)}</b>.`);
    }
    if (x && j.ouvert) {
      const reste = s.vue ? s.vue.reste : j.reste, f = R.sortie(reste, 3 - s.enCours.length, g.cfg.sortie);
      if (f) m.push(`<b class="v">Sortie : ${f.join(", ")}</b>`);
    }
    $("msg").innerHTML = m.join(" ");
  }
  let padCle = "";
  function rPad(g, s) {
    const cle = s.fini ? "fini" : s.egalite ? "eg" + s.egalite : g.mode + (g.mode === "shanghai" ? s.manche : "");
    if (cle !== padCle || !$("pad").children.length) {
      padCle = cle;
      const b = (c, t) => `<button data-c="${c}">${t}</button>`;
      const mu = `<div class="c3x" id="mult"><button data-m="S">Simple</button><button data-m="D">Double</button><button data-m="T">Triple</button></div>`;
      const nums = (a, z, k) => `<div class="${k}">${Array.from({ length: z - a + 1 }, (_, i) => `<button data-n="${a + i}">${a + i}</button>`).join("")}</div>`;
      $("pad").innerHTML = s.fini ? "" : s.egalite ? `<div class="gros">${s.egalite.map(i => b("W" + i, esc(s.joueurs[i].nom))).join("")}</div>`
        : g.mode === "x01" ? mu + nums(1, 20, "c5x") + `<div class="c3x">${b("PB", "Petit bull 25")}${b("GB", "Gros bull 50")}${b("OUT", "OUT")}</div>`
        : g.mode === "cricket" ? mu + nums(15, 20, "c3x") + `<div class="c4x">${b("PB", "Petit bull")}${b("GB", "Gros bull")}${b("R", "Raté")}${b("OUT", "OUT")}</div>`
        : `<div class="vis">Cible : le ${s.manche}</div><div class="c3x gros">${b("S" + s.manche, "Simple")}${b("D" + s.manche, "Double")}${b("T" + s.manche, "Triple")}</div><div style="grid-template-columns:1fr 1fr">${b("R", "Raté")}${b("OUT", "OUT")}</div>`;
    }
    document.querySelectorAll("#mult button").forEach(q => q.setAttribute("aria-pressed", String(q.dataset.m === mult)));
  }
  $("pad").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.m) { mult = b.dataset.m; document.querySelectorAll("#mult button").forEach(q => q.setAttribute("aria-pressed", String(q === b))); }
    else jouer(b.dataset.c || mult + b.dataset.n);
  });
  $("annuler").onclick = () => { if (D.jeu && D.jeu.darts.length) { D.jeu.darts.pop(); mult = "S"; sauver(); rJeu(); } };
  function archiver() { const g = D.jeu; D.jeu = null; if (g && R.rejouer(g).fini) D.parties.push(g); sauver(); return g; }
  $("quitter").onclick = () => {
    if (D.jeu && R.rejouer(D.jeu).fini) { archiver(); return aller("accueil"); }
    const c = ouvrir("Quitter la partie", `<p style="margin:0">Tu peux la reprendre plus tard. Une partie abandonnée ne compte pas dans les stats.</p><button class="btn v" id="q-pause">Mettre en pause</button><button class="btn r" id="q-stop">Abandonner la partie</button><button class="btn" data-ferme>Continuer à jouer</button>`);
    c.querySelector("#q-pause").onclick = () => { dlg.close(); aller("accueil"); };
    c.querySelector("#q-stop").onclick = () => { dlg.close(); D.jeu = null; sauver(); aller("accueil"); };
  };
  $("fin").addEventListener("click", e => {
    const f = e.target.closest("[data-f]"); if (!f) return;
    if (f.dataset.f === "part") return partager("Résultat de la partie", a => resumePartie(D.jeu, a), D.jeu.cfg.gorgees);
    const g = archiver();
    if (f.dataset.f === "ok") return aller("accueil");
    /* revanche : mêmes réglages, le 2e joueur commence */
    const p = g.players.filter(q => joueur(q.id));
    if (!p.length) return aller("accueil");
    D.jeu = { id: uid(), date: Date.now(), mode: g.mode, cfg: { ...g.cfg, doux: true }, players: p.slice(1).concat(p[0]).map(q => ({ id: q.id, nom: joueur(q.id).nom, pen: !!joueur(q.id).pen })), darts: [] };
    sauver(); aller("jeu");
  });

  /* ---------- partage ---------- */
  function resumePartie(g, avec) {
    const s = R.rejouer(g);
    const l = s.joueurs.map((j, i) => {
      const v = s.volees.filter(q => q.p === i), d = v.reduce((a, q) => a + q.darts.length, 0), p = v.reduce((a, q) => a + q.score, 0);
      const r = g.mode === "x01" ? `moyenne ${d ? nb(p / d * 3) : 0}, meilleure volée ${Math.max(0, ...v.map(q => q.score))}` + (g.cfg.legs > 1 ? `, ${j.legs} manche${j.legs > 1 ? "s" : ""}` : "") : (g.mode === "cricket" ? j.pts : j.total) + " points";
      return `${i === s.gagnant ? "Vainqueur, " : ""}${j.nom} : ${r}${avec && g.cfg.gorgees ? `, ${j.cumulBues} gorgées bues, ${j.cumulDist} données` : ""}`;
    });
    return `Ruthless Darts, ${titreJeu(g)}, ${jour(g.date)}\n\n${l.join("\n")}`;
  }
  function resumeJoueur(id, avec) {
    const r = R.stats(D.parties, id, filtre);
    return `Ruthless Darts, stats de ${joueur(id).nom}\n\n` + lignesStats(r, avec).map(([a, b]) => `${a} : ${b}`).join("\n");
  }
  function partager(titre, faire, gorgees) {
    const c = ouvrir(titre, `${gorgees ? '<label class="coche"><input type="checkbox" id="p-g">Inclure les gorgées</label>' : ""}<pre id="p-t"></pre><p class="note">Le message part de ta propre application. Ruthless n'enregistre aucune adresse.</p>
      <div class="ligne"><button class="btn v" id="p-s" hidden>Partager</button><button class="btn" id="p-c">Copier</button></div>
      <div class="ligne"><a class="btn" id="p-m">E-mail</a><a class="btn" id="p-w" target="_blank" rel="noopener noreferrer">WhatsApp</a></div><button class="btn" data-ferme>Fermer</button>`);
    const t = () => faire(!!($("p-g") && $("p-g").checked));
    const maj = () => { const x = t(); $("p-t").textContent = x; $("p-m").href = `mailto:?subject=${encodeURIComponent("Ruthless Darts")}&body=${encodeURIComponent(x)}`; $("p-w").href = "https://wa.me/?text=" + encodeURIComponent(x); };
    maj();
    if ($("p-g")) $("p-g").onchange = maj;
    $("p-s").hidden = !navigator.share || !!window.claude;
    $("p-s").onclick = async () => { try { await navigator.share({ title: "Ruthless Darts", text: t() }); } catch (e) { if (e.name !== "AbortError") toast("Partage indisponible ici, utilise Copier."); } };
    c.querySelector("#p-c").onclick = async () => { try { await navigator.clipboard.writeText(t()); toast("Copié."); } catch (e) { getSelection().selectAllChildren($("p-t")); toast("Texte sélectionné, copie-le à la main."); } };
  }

  /* ---------- joueurs ---------- */
  function rJoueurs() {
    $("tous").innerHTML = D.joueurs.map(j => `<li><b>${esc(j.nom)}</b><button class="btn pen" data-pen="${j.id}" aria-pressed="${!!j.pen}" aria-label="Pénalité pour ${esc(j.nom)}">Pénalité</button><button class="ic" data-ren="${j.id}" aria-label="Renommer ${esc(j.nom)}">${CRAYON}</button><button class="ic" data-sup="${j.id}" aria-label="Supprimer ${esc(j.nom)}">${POUBELLE}</button></li>`).join("") || '<li class="note">Aucun joueur enregistré.</li>';
  }
  function dlgNom(titre, val, action) {
    const c = ouvrir(titre, `<form id="f-nom"><input type="text" id="nom-v" maxlength="20" aria-label="Pseudo" placeholder="Pseudo" autocomplete="off"><div class="ligne"><button type="button" class="btn" data-ferme>Annuler</button><button class="btn v">Enregistrer</button></div></form>`);
    $("nom-v").value = val; $("nom-v").focus();
    c.querySelector("#f-nom").onsubmit = e => { e.preventDefault(); const n = $("nom-v").value.trim(); if (n && action(n) !== false) { dlg.close(); sauver(); rJoueurs(); } };
  }
  $("nouveau").onclick = () => dlgNom("Nouveau joueur", "", n => { if (nomPris(n)) { toast("Ce pseudo existe déjà."); return false; } D.joueurs.push({ id: uid(), nom: n }); });
  $("tous").onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    const id = b.dataset.pen || b.dataset.ren || b.dataset.sup, j = joueur(id);
    if (b.dataset.pen) { j.pen = !j.pen; sauver(); return rJoueurs(); }
    if (b.dataset.ren) return dlgNom("Renommer", j.nom, n => {
      if (nomPris(n, id)) { toast("Ce pseudo existe déjà."); return false; }
      j.nom = n; D.parties.concat(D.jeu || []).forEach(g => g.players.forEach(p => { if (p.id === id) p.nom = n; }));
    });
    if (D.jeu && D.jeu.players.some(p => p.id === id)) return toast("Termine ou abandonne d'abord la partie en cours.");
    confirmer("Supprimer " + j.nom, "Son pseudo et ses stats sont effacés définitivement. Il devient « Joueur supprimé » dans l'historique des autres.", "Supprimer", () => {
      D.joueurs = D.joueurs.filter(q => q.id !== id); D.sel = D.sel.filter(q => q !== id);
      D.parties.forEach(g => g.players.forEach(p => { if (p.id === id) { p.id = null; p.nom = "Joueur supprimé"; } }));
      D.parties = D.parties.filter(g => g.players.some(p => p.id));
      sauver(); rJoueurs();
    });
  };

  /* ---------- stats ---------- */
  let filtre = "", ficheId = null;
  $("s-filtre").onclick = e => { const b = e.target.closest("[data-v]"); if (b) { filtre = b.dataset.v; rStats(); } };
  function lignesStats(r, avec) {
    const l = [["Parties", r.parties], ["Victoires", r.victoires], ["Taux de victoire", pc(r.victoires, r.parties)]];
    if (r.volees01) l.push(["Moyenne par volée (501)", nb(r.moyenne)], ["Meilleure volée", r.best], ["Plus haute sortie", r.sortie || "aucune"], ["Volées bust", pc(r.busts, r.volees01)]);
    if (r.voleesCricket) l.push(["Marques par volée (Cricket)", nb(r.marques / r.voleesCricket, 2)]);
    if (r.bestShanghai) l.push(["Meilleur total Shanghai", r.bestShanghai]);
    l.push(["Doubles", r.doubles], ["Triples", r.triples], ["Bulls", r.bulls], ["Fléchettes OUT", pc(r.outs, r.darts)]);
    if (avec && r.avecGorgees) l.push(["Gorgées bues", r.bues], ["Gorgées données", r.dist]);
    return l;
  }
  function rStats() {
    seg($("s-filtre"), filtre);
    const z = $("stats");
    if (ficheId && !joueur(ficheId)) ficheId = null;
    if (!ficheId) {
      const l = D.joueurs.map(j => ({ j, r: R.stats(D.parties, j.id, filtre) })).filter(x => x.r.parties).sort((a, b) => b.r.victoires / b.r.parties - a.r.victoires / a.r.parties || b.r.parties - a.r.parties);
      z.innerHTML = l.length ? `<div><p class="note">Classement au taux de victoire. Touche un joueur pour sa fiche.</p>${l.map(({ j, r }) => `<button class="cl" data-id="${j.id}"><span><b>${esc(j.nom)}</b><span>${r.victoires} sur ${r.parties}${r.moyenne !== null ? ", moyenne " + nb(r.moyenne) : ""}</span></span><i><i style="width:${r.victoires / r.parties * 100}%"></i></i></button>`).join("")}</div>` : '<p class="note">Aucune partie terminée pour ce filtre. Les stats apparaissent dès la fin de la première.</p>';
      return;
    }
    const j = joueur(ficheId), r = R.stats(D.parties, ficheId, filtre);
    const du = Object.entries(r.duels).filter(([id]) => joueur(id));
    z.innerHTML = `<div class="barre"><h3 style="font-size:2rem">${esc(j.nom)}</h3><button class="btn" id="st-r">Classement</button></div>
      <div class="st">${lignesStats(r, true).map(([a, b]) => `<div><b>${b}</b><span>${a}</span></div>`).join("")}</div>
      ${r.courbe.length > 1 ? `<div><h3>Moyenne par volée, ${Math.min(20, r.courbe.length)} dernières parties</h3><svg id="courbe" role="img" aria-label="Évolution de la moyenne par volée"></svg></div>` : ""}
      ${du.length ? `<div><h3>Face à face</h3>${du.map(([id, d]) => `<div class="pa"><b>${esc(joueur(id).nom)}</b><span>Gagnées ${d.gagnes}, perdues ${d.perdus}, jouées ${d.parties}</span></div>`).join("")}</div>` : ""}
      <button class="btn v" id="st-p">Partager ces stats</button>`;
    $("st-r").onclick = () => { ficheId = null; rStats(); };
    $("st-p").onclick = () => partager("Stats de " + j.nom, a => resumeJoueur(j.id, a), r.avecGorgees > 0);
    if ($("courbe")) {
      const p = r.courbe.slice(-20).map(q => q.v), s = $("courbe"), W = s.clientWidth || 320, H = 150;
      const min = Math.min(...p), max = Math.max(...p), e = max - min || 1;
      const X = i => 8 + i * (W - 60) / (p.length - 1), Y = v => 20 + (1 - (v - min) / e) * (H - 40);
      s.setAttribute("viewBox", `0 0 ${W} ${H}`);
      s.innerHTML = `<path d="M8 ${H - 12}H${W - 52}" stroke="var(--trait)"/><polyline fill="none" stroke="var(--vert)" stroke-width="3" stroke-linejoin="round" points="${p.map((v, i) => X(i) + "," + Y(v)).join(" ")}"/>${p.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="4" fill="var(--vert)"><title>${nb(v)}</title></circle>`).join("")}<text x="${X(p.length - 1) + 9}" y="${Y(p[p.length - 1]) + 5}" fill="var(--ink)" font-weight="700" font-size="16">${nb(p[p.length - 1])}</text>`;
    }
  }
  $("stats").addEventListener("click", e => { const b = e.target.closest(".cl"); if (b) { ficheId = b.dataset.id; rStats(); scrollTo(0, 0); } });

  /* ---------- historique ---------- */
  function rHisto() {
    const l = D.parties.slice().sort((a, b) => b.date - a.date).slice(0, 100);
    $("histo").innerHTML = l.map(g => { const s = R.rejouer(g); return `<div class="pa"><div><b>${titreJeu(g)}, ${esc(s.joueurs[s.gagnant].nom)} gagne</b><br><span class="note">${jour(g.date)}, ${g.players.map(p => esc(p.nom)).join(", ")}</span></div><div class="ligne" style="flex:none"><button class="btn" data-voir="${g.id}">Voir</button><button class="ic" data-sup="${g.id}" aria-label="Supprimer cette partie">${POUBELLE}</button></div></div>`; }).join("") || '<p class="note">Aucune partie terminée.</p>';
  }
  $("histo").onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    const id = b.dataset.voir || b.dataset.sup, g = D.parties.find(q => q.id === id);
    if (b.dataset.voir) partager("Partie du " + jour(g.date), a => resumePartie(g, a), g.cfg.gorgees);
    else confirmer("Supprimer la partie", "Elle disparaît aussi des statistiques.", "Supprimer", () => { D.parties = D.parties.filter(q => q.id !== id); sauver(); rHisto(); });
  };

  /* ---------- règles et données ---------- */
  function rRegles() {
    const bloc = (t, l, o) => `<details${o ? " open" : ""} style="border-bottom:1px solid var(--trait)"><summary class="bebas" style="font-size:1.4rem;padding:12px 0;cursor:pointer">${t}</summary><ul style="margin:0 0 14px;padding-left:20px">${l.map(x => `<li>${x}</li>`).join("")}</ul></details>`;
    $("regles").innerHTML = bloc("501", [
      "3 fléchettes par volée, on descend à 0 pile. En sortie double, il faut finir sur un double ou le gros bull.",
      "<b>Bois</b> : bust 1. OUT 2, 5 ou 10 pour 1, 2 ou 3 fléchettes. Volée sous 20 points 2, de 20 à 39 points 1 (pas de cumul avec les OUT).",
      "<b>Distribue</b> : double 2, triple 3, petit bull 2, gros bull 5, 3 fléchettes pareilles 3, même score que le précédent 5, volée à 41 ou plus 1.",
      "<b>Combos</b> : doubles et triples dans le même numéro se multiplient (2 doubles 4, 2 triples 9, 3 triples 27).",
      "<b>Finish à 41 ou moins</b> : plus rien à boire, dès que tu passes à 41, même en pleine volée. Une volée avec un OUT ou un bust met 1 en cagnotte, jamais plus.",
      "Celui qui ferme distribue 5 plus la cagnotte, le dernier finit son verre."], 1)
      + bloc("Cricket", ["15 à 20 et le bull, 3 marques pour fermer. Les marques en trop rapportent des points tant qu'un autre n'a pas fermé. Gagne celui qui a tout fermé avec au moins autant de points que les autres.",
        "<b>Bois</b> : aucune touche 2, une seule touche 1, OUT 2, 5 ou 10.",
        "<b>Distribue</b> : double 2, triple 3, petit bull 2, gros bull 5, cible fermée 1, fléchette qui marque 1, 3 touches sur 3 1.",
        "<b>Finish</b> : une volée à blanc met 1 en cagnotte, les OUT coûtent 1 gorgée. Le gagnant distribue 5 plus la cagnotte, le dernier finit son verre."])
      + bloc("Shanghai", ["Au tour 1 on vise le 1, au tour 2 le 2, etc. Le meilleur total gagne. Simple, double et triple dans la même volée : victoire immédiate.",
        "<b>Bois</b> : aucune touche 2, une seule touche 1, OUT 2, 5 ou 10. Le plus bas du tour boit l'écart avec le meilleur, 3 au maximum.",
        "<b>Distribue</b> : double 2, triple 3, 3 touches sur 3 2. Sur un Shanghai, distribue 5 et les autres boivent 3.",
        "À la fin, le gagnant distribue 5, le dernier finit son verre."])
      + bloc("Pénalité", ["Dans l'onglet Joueurs, le bouton « Pénalité » ajoute 1 gorgée à boire à chaque volée de ce joueur qui contient un OUT, un raté ou un bust, même en zone de finish. Il prend effet à la partie suivante."])
      + '<p class="note" style="margin-top:12px">Une gorgée peut être de l\'eau ou un soft. Chacun peut s\'arrêter quand il veut, et le mode « Sans gorgées » garde tous les scores.</p>';
  }
  $("exporter").onclick = async () => {
    const nom = "ruthless-sauvegarde.json", txt = JSON.stringify(D);
    if (window.claude) {
      try { const d = await window.claude.use("downloads"); if (!d) throw 0; await d.save({ filename: nom, data: txt }); }
      catch (e) { toast("Sauvegarde non enregistrée."); }
      return;
    }
    const a = document.createElement("a"), u = URL.createObjectURL(new Blob([txt], { type: "application/json" }));
    a.href = u; a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  };
  $("importer").onclick = () => $("fichier").click();
  $("fichier").onchange = async e => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    try {
      if (f.size > 2e7) throw 0;
      const n = nettoyer(JSON.parse(await f.text()));
      if (!n.joueurs.length && !n.parties.length) throw 0;
      const jo = n.joueurs.filter(j => !joueur(j.id)), pa = n.parties.filter(g => R.rejouer(g).fini && !D.parties.some(q => q.id === g.id));
      D.joueurs.push(...jo); D.parties.push(...pa);
      sauver(); toast(`${jo.length} joueur(s) et ${pa.length} partie(s) ajoutés.`);
    } catch (x) { toast("Ce fichier n'est pas une sauvegarde Ruthless."); }
  };
  $("effacer").onclick = () => confirmer("Tout effacer", "Joueurs, parties et statistiques seront supprimés de cet appareil, sans retour possible.", "Tout effacer", () => { D = vierge(); try { localStorage.removeItem(CLE); } catch (e) { /* rien à effacer */ } toast("Tout est effacé."); aller("accueil"); });

  /* ---------- cible dessinée ---------- */
  {
    let h = "";
    const pt = (r, a) => `${50 + r * Math.cos(a)} ${50 + r * Math.sin(a)}`;
    const arc = (a, b, r0, r1, c) => { h += `<path fill="${c}" d="M${pt(r0, a)}A${r0} ${r0} 0 0 1 ${pt(r0, b)}L${pt(r1, b)}A${r1} ${r1} 0 0 0 ${pt(r1, a)}Z"/>`; };
    for (let i = 0; i < 20; i++) {
      const a = (i * 18 - 99) * Math.PI / 180, b = a + Math.PI / 10, c = i % 2 ? "#146149" : "#b8352c";
      arc(a, b, 8, 49, i % 2 ? "#efe6d0" : "#1a1815"); arc(a, b, 45, 49, c); arc(a, b, 27, 31, c);
    }
    $("board").innerHTML = h + '<circle cx="50" cy="50" r="49" fill="none" stroke="#1a1815" stroke-width="2"/><circle cx="50" cy="50" r="8" fill="#146149"/><circle cx="50" cy="50" r="3.6" fill="#b8352c"/>';
  }
  if (window.claude) $("lienconf").parentElement.hidden = true;
  aller(D.jeu ? "jeu" : "accueil");
  if (!stockageOk) toast("L'enregistrement est bloqué dans ce navigateur.");
  if ("serviceWorker" in navigator && !window.claude && document.querySelector('link[rel="manifest"]')) navigator.serviceWorker.register("sw.js").catch(() => {});
}

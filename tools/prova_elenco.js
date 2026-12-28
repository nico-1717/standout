/* node tools/prova_elenco.js — le liste incollate in «Nuovo progetto» diventano le parti giuste */
var E = require('../public/projects/elenco.js'), male = 0, OGGI = '2026-12-28';
function prova(nome, testo, atteso) {
    var r = E.leggi(testo, OGGI).map(function (x) { return x.liv + ' ' + x.nome + (x.data ? ' @' + x.data : '') + (x.giorno ? ' ' + x.giorno + 'g' : '') + (x.tutto ? ' ' + x.tutto + 't' : ''); });
    var ok = r.join('|') === atteso.join('|'); if (!ok) { male++; console.log('NO ' + nome + '\n   esce:   ' + r.join(' | ') + '\n   voluto: ' + atteso.join(' | ')); } else console.log('ok ' + nome);
}
prova('numeri, rientri e trattini', '1. Cinematica\n   1.1 Moto rettilineo\n   1.2 Moto circolare\n2. Dinamica   10/01\n   - Leggi di Newton\n   - Attrito\n3. Lavoro ed energia', ['1 Cinematica', '2 Moto rettilineo', '2 Moto circolare', '1 Dinamica @2027-01-10', '2 Leggi di Newton', '2 Attrito', '1 Lavoro ed energia']);
prova('numeri senza rientro', '1. Cinematica\n1.1 Moto\n1.1.1 Velocita\n1.2 Circolare\n2) Dinamica (10 ore)', ['1 Cinematica', '2 Moto', '3 Velocita', '2 Circolare', '1 Dinamica 600t']);
prova('solo righe', 'dispensa 40m a day\nesercizi 25 min al giorno\ntemi d\'esame', ['1 dispensa 40g', '1 esercizi 25g', "1 temi d'esame"]);
prova('titoli e trattini', 'Analisi\n- limiti\n- derivate\nFisica\n- moto', ['1 Analisi', '2 limiti', '2 derivate', '1 Fisica', '2 moto']);
prova('testo sotto i numeri', '1. Cinematica (6 ore)\nmoto rettilineo\nmoto circolare\n2. Dinamica\nattrito', ['1 Cinematica 360t', '2 moto rettilineo', '2 moto circolare', '1 Dinamica', '2 attrito']);
prova('titolo e numeri', 'Parte A\n1. uno\n2. due\nParte B\n1. tre', ['1 Parte A', '2 uno', '2 due', '1 Parte B', '2 tre']);
prova('markdown', '# Corso\n## Uno\n- a\n- b\n## Due', ['1 Corso', '2 Uno', '3 a', '3 b', '2 Due']);
prova('3 anno non e\' un numero di elenco', '3 anno\n  Comunicazioni\n    dispensa\n  Reti\nCapitoli 1/2\nCapitolo 7', ['1 3 anno', '2 Comunicazioni', '3 dispensa', '2 Reti', '1 Capitoli 1/2', '1 Capitolo 7']);
prova('date scritte', 'Consegna 15 gennaio\nEsame (28 Jan 2027)\nOrale by 3 February 2h\nVecchio 10/12/2026\nJune 5', ['1 Consegna @2027-01-15', '1 Esame @2027-01-28', '1 Orale @2027-02-03 120t', '1 Vecchio @2026-12-10', '1 June 5']);
prova('tab e spunte', '- [ ] uno\n\t- [x] due\n- [ ] tre', ['1 uno', '2 due', '1 tre']);
prova('decimali e anni', '2.5 ore di ripasso\n2026 bilancio\nCap. 3 - 1,5h', ['1 2.5 ore di ripasso', '1 2026 bilancio', '1 Cap. 3 90t']);
prova('vuoto', '\n  \n', []);
process.exit(male ? 1 : 0);

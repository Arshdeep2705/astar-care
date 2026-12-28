/* ================= worker home ================= */
function myShifts(w){
  return state.data.shifts.filter(function(s){ return s.worker_id === w.id; });
}
function missingNoteShifts(w){
  var t = todayYmd();
  return myShifts(w).filter(function(s){
    return s.date >= addDays(t, -14) && shiftEnded(s) && !s.note_waived && shiftNotesForShift(s.id).length === 0;
  }).sort(function(a,b){ return a.date < b.date ? 1 : -1; });
}
/* the shift the worker is on right now, else the next one */
/* Clocked in but not out yet. The worker finishes when they finish (owner 2026-09-27):
   the shift stays 'on shift now' with its Clock out button past the rostered end,
   up to 12 h after it (older forgotten clock-outs are fixed by the office). */
function stillClockedIn(s){
  var clocks = clocksForShift(s.id);
  if (!clocks.some(function(x){ return x.kind === 'in'; }) || clocks.some(function(x){ return x.kind === 'out'; })) return false;
  return Date.now() - shiftEndDate(s).getTime() < 12 * 3600000;
}
function currentOrNextShift(w){
  var now = new Date();
  var mine = myShifts(w);
  var open = mine.filter(stillClockedIn).sort(function(a, b){ return shiftStartDate(a) - shiftStartDate(b); })[0];
  if (open) return { s: open, kind: 'now' };
  var cur = mine.filter(function(s){ return shiftStartDate(s) <= now && shiftEndDate(s) >= now; })
    .sort(function(a, b){ return shiftStartDate(a) - shiftStartDate(b); })[0];
  if (cur) return { s: cur, kind: 'now' };
  var next = mine.filter(function(s){ return shiftStartDate(s) > now; })
    .sort(function(a, b){ return shiftStartDate(a) - shiftStartDate(b); })[0];
  return next ? { s: next, kind: 'next' } : null;
}
function shiftSpanLabel(s){
  var cross = tMin(s.end_t) <= tMin(s.start_t);
  return fmtDate(s.date) + ' ' + fmtTime(s.start_t) + ' – ' + (cross ? fmtDate(addDays(s.date, 1)) + ' ' : '') + fmtTime(s.end_t);
}
function statusChip(label, state){ /* state: done | missing | na | pending */
  var cls = state === 'done' ? 'done' : (state === 'missing' ? 'missing' : 'na');
  var mark = state === 'done' ? '✓ ' : (state === 'missing' ? '! ' : '');
  return el('span', { 'class': 'status ' + cls }, mark + label);
}
function recordStatusRow(s){
  var ended = shiftEnded(s);
  var note = shiftNotesForShift(s.id).length > 0;
  var care = !!careLogForShift(s.id);
  var on = s.type === 'sleepover' ? !!overnightLogForShift(s.id) : null;
  var inc = incidentsForShift(s.id).length;
  var nm = nearMissesForShift(s.id).length;
  var row = el('div', { 'class': 'nc-status' }, [
    statusChip(note ? 'Shift note saved' : (ended ? 'Shift note missing' : 'Shift note not yet due'), note ? 'done' : (ended ? 'missing' : 'na')),
    statusChip(care ? 'Care log saved' : (ended ? 'Care log missing' : 'Care log'), care ? 'done' : (ended ? 'missing' : 'na')),
    on === null ? null : statusChip(on ? 'Overnight summary saved' : (ended ? 'Overnight summary missing' : 'Overnight summary'), on ? 'done' : (ended ? 'missing' : 'na')),
    inc ? statusChip(inc + ' incident report' + (inc === 1 ? '' : 's'), 'done') : null,
    nm ? statusChip(nm + ' near miss' + (nm === 1 ? '' : 'es'), 'done') : null
  ]);
  return row;
}
function nowCard(s, w, kind){
  var c = clientById(s.client_id);
  var clocks = clocksForShift(s.id);
  var cin = clocks.filter(function(x){ return x.kind === 'in'; }).slice(-1)[0];
  var cout = clocks.filter(function(x){ return x.kind === 'out'; }).slice(-1)[0];
  var card = el('section', { 'class': 'nowcard', style: '--c:' + (c ? c.colour : 'var(--acc)'), 'aria-label': kind === 'now' ? 'Current shift' : 'Next shift' });
  card.appendChild(el('div', { 'class': 'nc-k' }, kind === 'now' ? (shiftEnded(s) ? 'Still on shift · clock out when you finish' : 'On shift now') : 'Your next shift'));
  card.appendChild(el('div', { 'class': 'nc-t' }, shiftSpanLabel(s)));
  card.appendChild(el('div', { 'class': 'nc-who' }, (c ? c.name : 'Participant not set') + ' · ' + (s.type === 'sleepover' ? 'Sleepover' : 'Day shift')));
  if (c && c.address) card.appendChild(el('div', { 'class': 'nc-meta' }, [ svgIcon(IC.pin), c.address ]));
  if (shiftIsToday(s) || kind === 'now' || stillClockedIn(s)) {
    var clockRow = el('div', { 'class': 'nc-meta', style: 'margin-top:8px' });
    if (cin) clockRow.appendChild(el('span', { 'class': 'status done' }, 'Clocked in ' + fmtTime(pad2(new Date(cin.at).getHours()) + ':' + pad2(new Date(cin.at).getMinutes()))));
    if (cout) clockRow.appendChild(el('span', { 'class': 'status na' }, 'Clocked out ' + fmtTime(pad2(new Date(cout.at).getHours()) + ':' + pad2(new Date(cout.at).getMinutes()))));
    if (!cin) clockRow.appendChild(clockBtn(s, w, 'in'));
    else if (!cout) clockRow.appendChild(clockBtn(s, w, 'out'));
    card.appendChild(clockRow);
  }
  card.appendChild(recordStatusRow(s));
  var careLog = careLogForShift(s.id), onLog = overnightLogForShift(s.id);
  card.appendChild(el('div', { 'class': 'nc-actions' }, [
    el('button', { 'class': 'btn btn-sm btn-pri', onclick: function(){ openNoteModal({ shift: s, worker: w }); } }, [svgIcon(IC.plus), shiftNotesForShift(s.id).length ? 'Add another note' : 'Write the shift note']),
    el('button', { 'class': 'btn btn-sm btn-sec', onclick: function(){ openCareLogModal({ shift: s, worker: w }); } }, careLog ? 'Edit care log' : 'Care log'),
    s.type === 'sleepover' ? el('button', { 'class': 'btn btn-sm btn-sec', onclick: function(){ openOvernightModal({ shift: s, worker: w }); } }, onLog ? 'Edit overnight summary' : 'Overnight summary') : null,
    el('button', { 'class': 'btn btn-sm btn-sec', onclick: function(){ openIncidentModal({ shift: s, worker: w }); } }, 'Incident report'),
    el('button', { 'class': 'btn btn-sm btn-sec', onclick: function(){ openNearMissModal({ shift: s, worker: w }); } }, 'Near miss')
  ]));
  return card;
}

function viewWorkerHome(main, w){
  var t = todayYmd();
  main.appendChild(el('div', { style: 'margin:6px 0 16px' }, [
    el('h1', { 'class': 't-display' }, "G'day, " + firstName(w.name)),
    el('div', { 'class': 't-mut', style: 'margin-top:4px;font-size:15px' }, fmtDateFull(t))
  ]));

  /* what matters first: the shift you are on, or the next one */
  var focus = currentOrNextShift(w);
  if (focus) main.appendChild(nowCard(focus.s, w, focus.kind));
  else main.appendChild(el('div', { 'class': 'card empty' }, [ el('b', null, 'No upcoming shifts yet'), 'When you’re rostered on, your next shift appears here.' ]));

  /* quick actions for a different shift */
  main.appendChild(el('div', { 'class': 't-label', style: 'margin:18px 0 8px' }, 'For another shift'));
  main.appendChild(el('div', { 'class': 'quickgrid' }, [
    el('button', { 'class': 'quickbtn', onclick: function(){ pickShiftThen(w, 'note'); } }, [
      el('span', { 'class': 'qb-ic', style: 'background:var(--acc-soft);color:var(--acc)' }, svgIcon(IC.note)),
      el('b', null, 'Add a shift note'),
      el('span', { 'class': 't-cap' }, 'Write up a shift')
    ]),
    el('button', { 'class': 'quickbtn', onclick: function(){ pickShiftThen(w, 'incident'); } }, [
      el('span', { 'class': 'qb-ic', style: 'background:var(--warn-soft);color:var(--warnc)' }, svgIcon(IC.alert)),
      el('b', null, 'Report an incident'),
      el('span', { 'class': 't-cap' }, 'File an incident report')
    ])
  ]));

  /* enable-notifications nudge (once per device) */
  if (!state.preview && pushSupported() && !pushEnabled() && !localStorage.getItem('ac_push_dismiss')) {
    main.appendChild(el('div', { 'class': 'section' }, el('div', { 'class': 'banner acc' }, [
      el('div', { style: 'color:var(--acc);flex:none;margin-top:2px' }, svgIcon(IC.bell)),
      el('div', { style: 'flex:1;min-width:0' }, [
        el('b', { style: 'font-size:14px' }, 'Get notified on this phone'),
        el('div', { 'class': 't-cap', style: 'margin-top:2px' }, 'Reminders and messages pop up like normal app notifications.'),
        el('div', { style: 'display:flex;gap:8px;margin-top:10px' }, [
          el('button', { 'class': 'btn btn-sm btn-pri', onclick: enablePush }, 'Turn on'),
          el('button', { 'class': 'btn btn-sm btn-ghost', onclick: function(){ localStorage.setItem('ac_push_dismiss', '1'); render(); } }, 'Not now')
        ])
      ])
    ])));
  }

  /* reminders */
  var rems = state.data.reminders.filter(function(r){ return r.worker_id === w.id && !r.acknowledged_at; });
  if (rems.length) {
    var sec = el('div', { 'class': 'section' });
    sec.appendChild(el('div', { 'class': 't-label', style: 'margin-bottom:10px' }, 'From the office'));
    rems.forEach(function(r){
      var shift = r.shift_id ? shiftById(r.shift_id) : null;
      sec.appendChild(el('div', { 'class': 'banner acc', style: 'margin-bottom:10px' }, [
        el('div', { style: 'color:var(--acc);flex:none;margin-top:2px' }, svgIcon(IC.bell)),
        el('div', { style: 'flex:1;min-width:0' }, [
          el('div', { style: 'font-size:14px;white-space:pre-wrap' }, r.message),
          el('div', { 'class': 't-cap', style: 'margin-top:2px' }, fmtDT(r.created_at)),
          el('div', { style: 'display:flex;gap:8px;margin-top:10px;flex-wrap:wrap' }, [
            shift ? el('button', { 'class': 'btn btn-sm btn-pri', onclick: function(){ openNoteModal({ shift: shift, worker: w }); } }, 'Add the note') : null,
            el('button', { 'class': 'btn btn-sm btn-sec', onclick: function(){
              sbUpd('ac_reminders', 'id=eq.' + r.id, { acknowledged_at: new Date().toISOString() }).then(function(){ toast('Marked as read'); refresh(); })["catch"](function(e){ toast(e.message, true); });
            } }, 'Got it')
          ])
        ])
      ]));
    });
    main.appendChild(sec);
  }

  /* missing notes banner */
  var missing = missingNoteShifts(w);
  if (missing.length) {
    var mb = el('div', { 'class': 'section' });
    mb.appendChild(el('div', { 'class': 'banner warn' }, [
      el('div', { style: 'color:var(--warnc);flex:none;margin-top:2px' }, svgIcon(IC.note)),
      el('div', { style: 'flex:1;min-width:0' }, [
        el('b', { style: 'font-size:14px' }, missing.length === 1 ? '1 shift is still missing its note' : missing.length + ' shifts are still missing notes'),
        el('div', { style: 'display:flex;flex-direction:column;gap:6px;margin-top:10px' }, missing.slice(0, 5).map(function(s){
          var c = clientById(s.client_id);
          return el('button', { 'class': 'btn btn-sm btn-sec', style: 'justify-content:flex-start', onclick: function(){ openNoteModal({ shift: s, worker: w }); } }, [
            el('span', { 'class': 'dot', style: 'background:' + (c ? c.colour : '#999') }),
            (c ? c.name : '?') + ' — ' + fmtDate(s.date) + ', ' + fmtRange(s.start_t, s.end_t)
          ]);
        })),
        missing.length > 5 ? el('div', { 'class': 't-cap', style: 'margin-top:6px' }, '…and ' + (missing.length - 5) + ' more under My notes') : null
      ])
    ]));
    main.appendChild(mb);
  }

  /* other shifts today (the focus shift is already shown above) */
  var todays = myShifts(w).filter(function(s){ return shiftIsToday(s) && !(focus && focus.s.id === s.id); }).sort(function(a,b){ return tMin(a.start_t) - tMin(b.start_t); });
  if (todays.length) {
    var secT = el('div', { 'class': 'section' });
    secT.appendChild(el('div', { 'class': 'section-head' }, el('h2', { 'class': 't-title' }, 'Also today')));
    todays.forEach(function(s){ secT.appendChild(shiftCard(s, w, { clock: true })); });
    main.appendChild(secT);
  }

  /* coming up */
  var upcoming = myShifts(w).filter(function(s){ return s.date > t && !(focus && focus.s.id === s.id); }).sort(function(a,b){
    return a.date === b.date ? tMin(a.start_t) - tMin(b.start_t) : (a.date < b.date ? -1 : 1);
  }).slice(0, 5);
  var secU = el('div', { 'class': 'section' });
  secU.appendChild(el('div', { 'class': 'section-head' }, el('h2', { 'class': 't-title' }, 'Coming up')));
  if (!upcoming.length) {
    secU.appendChild(el('div', { 'class': 'card empty' }, [
      el('div', { 'class': 'e-art' }, '—'),
      el('b', null, 'No upcoming shifts yet'),
      'When you’re rostered on, shifts appear here.'
    ]));
  } else {
    var list = el('div', { 'class': 'card', style: 'padding:4px 16px' });
    upcoming.forEach(function(s){
      var c = clientById(s.client_id);
      list.appendChild(el('div', { 'class': 'rowline', style: 'cursor:pointer', onclick: function(){ openShiftSheet(s, w); } }, [
        el('span', { 'class': 'dot', style: 'background:' + (c ? c.colour : '#999') }),
        el('div', { style: 'flex:1;min-width:0' }, [
          el('b', { style: 'font-size:14px' }, c ? c.name : '?'),
          el('div', { 'class': 't-cap t-num' }, fmtDate(s.date) + ' · ' + fmtRange(s.start_t, s.end_t))
        ]),
        el('span', { 'class': 'tag ' + (s.type === 'sleepover' ? 'tag-sleep' : 'tag-day') }, s.type === 'sleepover' ? 'Sleepover' : 'Day')
      ]));
    });
    secU.appendChild(list);
  }
  main.appendChild(secU);
}

/* pick a shift then open note/incident */
function pickShiftThen(w, what){
  var t = todayYmd();
  var mine = myShifts(w).filter(function(s){ return s.date >= addDays(t, -30) && s.date <= addDays(t, 7); })
    .sort(function(a,b){
      // today first, then most recent past, then future
      var at = a.date === t ? 0 : (a.date < t ? 1 : 2);
      var bt = b.date === t ? 0 : (b.date < t ? 1 : 2);
      if (at !== bt) return at - bt;
      if (at === 1) return a.date < b.date ? 1 : -1;
      return a.date < b.date ? -1 : 1;
    });
  if (!mine.length) { toast('No recent or upcoming shifts to pick from.', true); return; }
  var m = el('div', { 'class': 'modal', style: 'max-width:440px' }, [
    el('div', { 'class': 'sheet-grab' }),
    el('div', { 'class': 'modal-head' }, [
      el('div', { 'class': 't-title' }, what === 'note' ? 'Which shift is the note for?' : 'Which shift was the incident on?'),
      el('button', { 'class': 'iconbtn', 'aria-label': 'Close', onclick: closeModal }, svgIcon(IC.x))
    ]),
    el('div', { 'class': 'modal-body' }, mine.slice(0, 21).map(function(s){
      var c = clientById(s.client_id);
      var has = shiftNotesForShift(s.id).length;
      return el('button', { 'class': 'listnote', style: 'display:flex;align-items:center;gap:10px;width:100%;margin-bottom:8px;text-align:left', onclick: function(){
        closeModal();
        if (what === 'note') openNoteModal({ shift: s, worker: w });
        else openIncidentModal({ shift: s, worker: w });
      } }, [
        el('span', { 'class': 'dot', style: 'background:' + (c ? c.colour : '#999') }),
        el('div', { style: 'flex:1;min-width:0' }, [
          el('b', { style: 'font-size:14px' }, (c ? c.name : '?') + (s.date === t ? ' · today' : '')),
          el('div', { 'class': 't-cap t-num' }, fmtDate(s.date) + ' · ' + fmtRange(s.start_t, s.end_t))
        ]),
        (what === 'note' && has) ? el('span', { 'class': 'tag tag-ok' }, 'Noted') : null
      ]);
    }))
  ]);
  openModal(m);
}

/* ================= shift card ================= */
function shiftCard(s, w, opts){
  opts = opts || {};
  var c = clientById(s.client_id);
  var notes = notesForShift(s.id);
  var incidents = incidentsForShift(s.id);
  var clocks = clocksForShift(s.id);
  var cin = clocks.filter(function(x){ return x.kind === 'in'; }).slice(-1)[0];
  var cout = clocks.filter(function(x){ return x.kind === 'out'; }).slice(-1)[0];

  var card = el('div', { 'class': 'shiftcard', style: '--c:' + (c ? c.colour : 'var(--acc)') + ';margin-bottom:12px' });
  card.appendChild(el('div', { 'class': 'sc-top' }, [
    el('div', null, [
      el('div', { 'class': 'sc-time' }, fmtRange(s.start_t, s.end_t)),
      el('div', { style: 'font-weight:700;font-size:15px;color:' + (c ? c.colour : 'var(--ink)') }, c ? c.name : '?'),
      el('div', { 'class': 't-cap', style: 'display:flex;align-items:center;gap:4px;margin-top:2px' }, [
        svgIcon(IC.pin), c ? c.address : ''
      ])
    ]),
    el('div', { style: 'display:flex;flex-direction:column;align-items:flex-end;gap:6px' }, [
      el('span', { 'class': 'tag ' + (s.type === 'sleepover' ? 'tag-sleep' : 'tag-day') }, s.type === 'sleepover' ? 'Sleepover' : 'Day'),
      opts.showDate ? el('span', { 'class': 't-cap t-num' }, fmtDate(s.date)) : null
    ])
  ]));

  /* clock area — only for today's shifts */
  if (opts.clock && (shiftIsToday(s) || stillClockedIn(s))) {
    var clockRow = el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' });
    if (cin) clockRow.appendChild(el('span', { 'class': 'tag tag-ok' }, ['In ', fmtTime(pad2(new Date(cin.at).getHours()) + ':' + pad2(new Date(cin.at).getMinutes()))]));
    if (cout) clockRow.appendChild(el('span', { 'class': 'tag tag-mut' }, ['Out ', fmtTime(pad2(new Date(cout.at).getHours()) + ':' + pad2(new Date(cout.at).getMinutes()))]));
    if (!cin) clockRow.appendChild(clockBtn(s, w, 'in'));
    else if (!cout) clockRow.appendChild(clockBtn(s, w, 'out'));
    card.appendChild(clockRow);
  }

  card.appendChild(recordStatusRow(s));
  /* actions */
  var nearMisses = nearMissesForShift(s.id);
  var careLog = careLogForShift(s.id);
  var onLog = overnightLogForShift(s.id);
  card.appendChild(el('div', { 'class': 'sc-actions', style: 'flex-wrap:wrap' }, [
    el('button', { 'class': 'btn btn-sm btn-pri', onclick: function(){ openNoteModal({ shift: s, worker: w }); } }, [svgIcon(IC.plus), 'Add note']),
    el('button', { 'class': 'btn btn-sm btn-sec', onclick: function(){ openIncidentModal({ shift: s, worker: w }); } }, 'Incident report'),
    el('button', { 'class': 'btn btn-sm btn-sec', onclick: function(){ openNearMissModal({ shift: s, worker: w }); } }, 'Near miss'),
    el('button', { 'class': 'btn btn-sm ' + (careLog ? 'btn-ghost' : 'btn-sec'), onclick: function(){ openCareLogModal({ shift: s, worker: w }); } }, careLog ? 'Care log ✓' : 'Care log'),
    s.type === 'sleepover' ? el('button', { 'class': 'btn btn-sm ' + (onLog ? 'btn-ghost' : 'btn-sec'), onclick: function(){ openOvernightModal({ shift: s, worker: w }); } }, onLog ? 'Overnight ✓' : 'Overnight summary') : null
  ]));

  /* attached notes, incident reports & near misses */
  if (notes.length || incidents.length || nearMisses.length) {
    var att = el('div', { style: 'display:flex;flex-direction:column;gap:6px' });
    nearMisses.forEach(function(nm){
      att.appendChild(el('button', { 'class': 'listnote', style: 'display:flex;align-items:center;gap:8px;width:100%;text-align:left', onclick: function(){ openNearMissModal({ nearMiss: nm, shift: s, worker: w }); } }, [
        el('span', { style: 'color:var(--warnc);flex:none;display:flex' }, svgIcon(IC.alert)),
        el('div', { style: 'flex:1;min-width:0' }, [
          el('b', { style: 'font-size:13.5px' }, 'Near miss' + (nm.nm_time ? ' · ' + fmtTime(nm.nm_time) : '')),
          el('div', { 'class': 't-cap', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, (nm.location ? nm.location + ' · ' : '') + (nm.description || ''))
        ]),
        el('span', { 'class': 't-cap', style: 'flex:none' }, 'Open')
      ]));
    });
    notes.forEach(function(n){
      att.appendChild(el('button', { 'class': 'listnote', style: 'display:flex;align-items:center;gap:8px;width:100%;text-align:left', onclick: function(){ openNoteModal({ note: n, shift: s, worker: w }); } }, [
        el('span', { style: 'color:var(--acc);flex:none;display:flex' }, svgIcon(IC.note)),
        el('div', { style: 'flex:1;min-width:0' }, [
          el('b', { style: 'font-size:13.5px' }, n.note_type),
          el('div', { 'class': 't-cap', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, notePreview(n.body))
        ]),
        el('span', { 'class': 't-cap', style: 'flex:none' }, 'Open')
      ]));
    });
    incidents.forEach(function(ir){
      att.appendChild(el('button', { 'class': 'listnote', style: 'display:flex;align-items:center;gap:8px;width:100%;text-align:left', onclick: function(){ openIncidentModal({ incident: ir, shift: s, worker: w }); } }, [
        el('span', { style: 'color:var(--warnc);flex:none;display:flex' }, svgIcon(IC.alert)),
        el('div', { style: 'flex:1;min-width:0' }, [
          el('b', { style: 'font-size:13.5px' }, 'Incident report'),
          el('div', { 'class': 't-cap', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, ir.ticket_desc || '(no description)')
        ]),
        el('span', { 'class': 't-cap', style: 'flex:none' }, 'Open')
      ]));
    });
    card.appendChild(att);
  }
  return card;
}

function notePreview(body){
  // first non-heading, non-empty line
  var lines = (body || '').split('\n');
  for (var i = 0; i < lines.length; i++) {
    var L = lines[i].trim();
    if (L && !isNoteHeading(L)) return L.replace(/\*\*/g, '');
  }
  return 'Open to read';
}

function distFmt(m){ return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km'; }
function mapsUrl(lat, lng){ return 'https://www.google.com/maps?q=' + lat + ',' + lng; }

/* Clock in (owner 2026-12-28): ONLY at the client's address, inside the geofence (200 m). No
   off-site option and no reason box — the 16 Nov "clock in from anywhere" rule was withdrawn
   because it was being used to clock in late from elsewhere.
   Clock out (owner 2026-09-27): only once the shift note is saved, and allowed from
   anywhere — outside the geofence the worker types where they are / why, and the pin,
   distance and reason are recorded for the office (pattern from the King Kitchen app). */
function clockBtn(s, w, kind){
  var c = clientById(s.client_id);
  var label = kind === 'in' ? 'Clock in' : 'Clock out';
  var btn = el('button', { 'class': 'btn btn-sm ' + (kind === 'in' ? 'btn-dark' : 'btn-sec'), onclick: doClock }, [ svgIcon(IC.clock), label ]);
  function reset(){ btn.disabled = false; btn.innerHTML = ''; appendKids(btn, [svgIcon(IC.clock), label]); }
  function save(pos, d, reason){
    var rec = { shift_id: s.id, worker_id: w.id, kind: kind, at: new Date().toISOString(),
      lat: pos.coords.latitude, lng: pos.coords.longitude, distance_m: d == null ? null : Math.round(d) };
    if (reason) { rec.offsite = true; rec.offsite_reason = reason; }
    return sbIns('ac_clock', [rec]).then(function(){
      var nw = new Date();
      notifyAdmins(w.name + ' clocked ' + kind + (reason ? ' OFF-SITE' : '') + ' — ' + (c ? c.name : ''),
        fmtTime(pad2(nw.getHours()) + ':' + pad2(nw.getMinutes())) + (d == null ? '' : ' · ' + distFmt(d) + ' from ' + (reason ? 'the address' : 'site')) + (reason ? ' · "' + reason + '"' : ''));
      closeModal(); refresh();
      toast('Clocked ' + kind + (reason ? ' · your location was recorded for the office' : (d == null ? '' : ' · ' + Math.round(d) + ' m from site')));
    });
  }
  function doClock(){
    if (!c) { toast('This shift has no client attached — ask the office to fix it.', true); return; }
    if (kind === 'out' && shiftNotesForShift(s.id).length === 0) {
      toast('Write your shift note first — then you can clock out.');
      openNoteModal({ shift: s, worker: w });
      return;
    }
    if (!navigator.geolocation) { toast('Location is not available on this device.', true); return; }
    btn.disabled = true; btn.textContent = 'Locating…';
    navigator.geolocation.getCurrentPosition(function(pos){
      var noSite = (c.lat == null || c.lng == null);
      var d = noSite ? null : haversine(pos.coords.latitude, pos.coords.longitude, c.lat, c.lng);
      var radius = c.radius_m || 200;
      if (d != null && d > radius) {
        reset();
        if (kind === 'in') {
          toast("You're " + distFmt(d) + " from " + c.name + "'s address. You can only clock in within " + radius + " m of it.", true);
          return;
        }
        openOffsiteReason(c, d, function(reason, done){ save(pos, d, reason)["catch"](function(e){ done(); toast(e.message, true); }); });
        return;
      }
      save(pos, d, null)["catch"](function(e){ reset(); toast(e.message, true); });
    }, function(err){
      reset();
      toast(err.code === 1 ? 'Location permission was denied — allow it in your browser to clock ' + kind + '.' : 'Could not get your location. Try again.', true);
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  }
  return btn;
}

/* "Where are you / why?" — required before an off-site clock-out */
function openOffsiteReason(c, d, onConfirm){
  var inp = el('input', { 'class': 'inp', type: 'text', maxlength: '200', placeholder: 'e.g. Finished at the shops, client going home by taxi', autocomplete: 'off' });
  var ok = el('button', { 'class': 'btn btn-pri btn-block', onclick: go }, 'Confirm clock out');
  inp.addEventListener('keydown', function(e){ if (e.key === 'Enter') go(); });
  function go(){
    var r = inp.value.trim();
    if (!r) { toast('Type where you are or why you are clocking out from here.', true); inp.focus(); return; }
    busyBtn(ok, true);
    onConfirm(r, function(){ busyBtn(ok, false); });
  }
  var m = el('div', { 'class': 'modal', style: 'max-width:420px' }, [
    el('div', { 'class': 'sheet-grab' }),
    el('div', { 'class': 'modal-head' }, [
      el('div', { 'class': 't-title' }, 'Clocking out away from ' + c.name + '’s address'),
      el('button', { 'class': 'iconbtn', 'aria-label': 'Close', onclick: closeModal }, svgIcon(IC.x))
    ]),
    el('div', { 'class': 'modal-body' }, [
      el('div', { 'class': 'banner warn', style: 'margin-bottom:14px' }, [
        el('div', { style: 'color:var(--warnc);display:flex' }, svgIcon(IC.pin)),
        el('div', { style: 'flex:1' }, ['You are ', el('b', null, distFmt(d)), ' from ' + c.name + '’s address. Your exact location will be recorded and shown to the office.'])
      ]),
      el('div', { 'class': 'field' }, [ el('label', null, 'Where are you / why? (required)'), inp ]),
      ok,
      el('button', { 'class': 'btn btn-ghost btn-block', style: 'margin-top:8px', onclick: closeModal }, 'Cancel')
    ])
  ]);
  openModal(m);
  setTimeout(function(){ try { inp.focus(); } catch (e) {} }, 50);
}

/* shift sheet from calendar tap */
function openShiftSheet(s, w){
  var m = el('div', { 'class': 'modal', style: 'max-width:480px' }, [
    el('div', { 'class': 'sheet-grab' }),
    el('div', { 'class': 'modal-head' }, [
      el('div', { 'class': 't-title' }, fmtDate(s.date)),
      el('button', { 'class': 'iconbtn', 'aria-label': 'Close', onclick: closeModal }, svgIcon(IC.x))
    ]),
    el('div', { 'class': 'modal-body' }, shiftCard(s, w, { clock: true, showDate: false }))
  ]);
  openModal(m);
}

/* ================= my notes ================= */
function viewMyNotes(main, w){
  main.appendChild(el('div', { 'class': 'section-head', style: 'margin:6px 0 16px' }, [
    el('h1', { 'class': 't-display' }, 'My notes')
  ]));
  var mine = state.data.notes.filter(function(n){ return n.worker_id === w.id; });
  var myIncidents = state.data.incidents.filter(function(n){ return n.worker_id === w.id; });
  if (!mine.length && !myIncidents.length) {
    main.appendChild(el('div', { 'class': 'card empty' }, [
      el('div', { 'class': 'e-art' }, '✎'),
      el('b', null, 'Nothing written yet'),
      'Notes and incident reports you write will appear here.'
    ]));
    return;
  }
  var all = mine.map(function(n){ return { kind: 'note', at: n.created_at, rec: n }; })
    .concat(myIncidents.map(function(n){ return { kind: 'ir', at: n.created_at, rec: n }; }))
    .sort(function(a,b){ return a.at < b.at ? 1 : -1; });
  var list = el('div', { style: 'display:flex;flex-direction:column;gap:10px' });
  all.forEach(function(item){
    var rec = item.rec;
    var c = clientById(rec.participant_id);
    var shift = rec.shift_id ? shiftById(rec.shift_id) : null;
    list.appendChild(el('button', { 'class': 'listnote', style: 'display:flex;gap:12px;align-items:flex-start;width:100%;text-align:left', onclick: function(){
      if (item.kind === 'note') openNoteModal({ note: rec, shift: shift, worker: w });
      else openIncidentModal({ incident: rec, shift: shift, worker: w });
    } }, [
      el('span', { style: 'flex:none;display:flex;margin-top:2px;color:' + (item.kind === 'note' ? 'var(--acc)' : 'var(--warnc)') }, svgIcon(item.kind === 'note' ? IC.note : IC.alert)),
      el('div', { style: 'flex:1;min-width:0' }, [
        el('div', { style: 'display:flex;gap:8px;align-items:baseline;flex-wrap:wrap' }, [
          el('b', { style: 'font-size:14px' }, item.kind === 'note' ? rec.note_type : 'Incident report'),
          c ? el('span', { style: 'font-size:13px;font-weight:700;color:' + c.colour }, c.name) : null,
          el('span', { 'class': 't-cap t-num' }, shift ? fmtDate(shift.date) : fmtDT(rec.created_at))
        ]),
        el('div', { 'class': 't-cap', style: 'margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' },
          item.kind === 'note' ? notePreview(rec.body) : (rec.ticket_desc || ''))
      ]),
      el('span', { 'class': 't-cap', style: 'flex:none;margin-top:3px' }, 'Open')
    ]));
  });
  main.appendChild(list);
}

/* ================= availability ================= */
function viewAvailability(main, w){
  var nextMon = addDays(mondayOf(todayYmd()), 7);
  main.appendChild(el('div', { style: 'margin:6px 0 4px' }, el('div', { 'class': 't-display' }, 'Availability')));
  main.appendChild(el('p', { 'class': 't-mut', style: 'margin-bottom:20px' },
    'For the week of ' + fmtDate(nextMon) + ' – ' + fmtDate(addDays(nextMon, 6)) + '. Submitted once, on Saturdays.'));

  var existing = state.data.avail.find(function(a){ return a.worker_id === w.id && a.week_start === nextMon; });
  var isSat = new Date().getDay() === 6;
  var canSubmit = isSat && !existing;

  var card = el('div', { 'class': 'card card-pad' });
  if (canSubmit) {
    // draft lives in ui so a live background refresh can't wipe ticked days
    if (!ui.avail || ui.avail.week !== nextMon) {
      ui.avail = { week: nextMon, days: {} };
      for (var i = 0; i < 7; i++) ui.avail.days[String(dow(addDays(nextMon, i)))] = false;
    }
    var days = ui.avail.days;
    var grid = el('div', { style: 'display:flex;flex-direction:column;gap:4px' });
    for (i = 0; i < 7; i++) (function(i){
      var d = addDays(nextMon, i);
      var dnum = String(dow(d));
      grid.appendChild(el('label', { 'class': 'checkrow', style: 'padding:11px 8px;border-radius:10px' }, [
        el('input', { type: 'checkbox', checked: days[dnum], onchange: function(e){ days[dnum] = e.target.checked; } }),
        el('div', { style: 'flex:1' }, [
          el('b', { style: 'font-size:14.5px' }, DOW[pd(d).getDay()]),
          el('span', { 'class': 't-cap t-num', style: 'margin-left:8px' }, fmtDM(d))
        ])
      ]));
    })(i);
    card.appendChild(grid);
    var saveBtn = el('button', { 'class': 'btn btn-pri btn-big btn-block', style: 'margin-top:16px', onclick: function(){
      busyBtn(saveBtn, true);
      sbUpsert('ac_availability', [{ worker_id: w.id, week_start: nextMon, days: days, updated_at: new Date().toISOString() }], 'worker_id,week_start')
        .then(function(){
          notifyAdmins(firstName(w.name) + ' submitted availability', 'Week of ' + fmtDate(nextMon) + ' — open the Availability tab to see it.');
          ui.avail = null; toast('Availability submitted — thanks!'); refresh();
        })
        ["catch"](function(e){ busyBtn(saveBtn, false); toast(e.message, true); });
    } }, 'Submit availability');
    card.appendChild(el('p', { 'class': 't-cap', style: 'margin-top:12px' }, 'You can submit once — after that, any change goes to the office as a message below.'));
    card.appendChild(saveBtn);
  } else if (existing) {
    card.appendChild(el('div', { style: 'display:flex;align-items:center;gap:8px;margin-bottom:10px' }, [
      el('span', { style: 'color:var(--ok);display:flex' }, svgIcon(IC.check)),
      el('b', { style: 'font-size:14.5px' }, 'Submitted for next week')
    ]));
    card.appendChild(el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, Array.apply(null, Array(7)).map(function(_, i){
      var d = addDays(nextMon, i);
      var v = existing.days ? existing.days[String(dow(d))] : false;
      return el('span', { 'class': 'tag ' + (v ? 'tag-ok' : 'tag-mut') }, DOW3[dow(d)]);
    })));
    card.appendChild(el('p', { 'class': 't-cap', style: 'margin-top:12px' },
      'Availability is submitted once, each Saturday. Something changed? Send a message below — it goes straight to the office.'));
  } else {
    card.appendChild(el('div', { 'class': 'empty', style: 'padding:24px 12px' }, [
      el('div', { 'class': 'e-art' }, '🗓'),
      el('b', null, 'Opens on Saturday'),
      'Availability for next week is submitted each Saturday. Anything urgent in the meantime — send a message below.'
    ]));
  }
  main.appendChild(card);

  /* urgent change */
  var sec = el('div', { 'class': 'section' });
  sec.appendChild(el('div', { 'class': 't-label', style: 'margin-bottom:10px' }, 'Something changed?'));
  var uc = el('div', { 'class': 'card card-pad' });
  uc.appendChild(el('p', { 'class': 't-mut', style: 'font-size:14px;margin-bottom:12px' },
    "If your availability has changed at short notice, send an urgent message — it goes straight to the office."));
  var ta = el('textarea', { 'class': 'ta', rows: '3', placeholder: "e.g. I can't do Thursday any more — sorry!",
    value: ui.urgentMsg || '', oninput: function(e){ ui.urgentMsg = e.target.value; } });
  uc.appendChild(ta);
  var flagBtn = el('button', { 'class': 'btn btn-dark', style: 'margin-top:12px', onclick: function(){
    var msg = ta.value.trim();
    if (!msg) { toast('Write a quick message first.', true); return; }
    busyBtn(flagBtn, true);
    sbIns('ac_flags', [{ kind: 'availability', worker_id: w.id, urgent: true, msg: msg }])
      .then(function(){
        // 'admins' resolves server-side — workers can't see admin ids under RLS
        sendPush('admins', 'Urgent from ' + firstName(w.name), msg);
        ui.urgentMsg = ''; ta.value = ''; busyBtn(flagBtn, false); toast('Sent as urgent'); refresh();
      })
      ["catch"](function(e){ busyBtn(flagBtn, false); toast(e.message, true); });
  } }, [svgIcon(IC.send), 'Send urgent change']);
  uc.appendChild(flagBtn);
  sec.appendChild(uc);
  main.appendChild(sec);
}

/* ================= admin: roster ================= */
function rosterDays(){
  var r = state.roster;
  var n = r.range === 'week' ? 7 : (r.range === 'fortnight' ? 14 : 28);
  var days = [];
  for (var i = 0; i < n; i++) days.push(addDays(r.anchor, i));
  return days;
}
function reqRows(){
  var rows = [];
  state.data.reqs.forEach(function(rq){
    var c = clientById(rq.client_id);
    if (!c) return;
    if (state.roster.client !== 'all' && c.id !== state.roster.client) return;
    rows.push({ req: rq, client: c });
  });
  rows.sort(function(a,b){
    if (a.client.name !== b.client.name) return a.client.name < b.client.name ? -1 : 1;
    return tMin(a.req.start_t) - tMin(b.req.start_t);
  });
  return rows;
}
function shiftFor(reqId, date){
  return state.data.shifts.find(function(s){ return s.req_id === reqId && s.date === date; });
}
/* a slot can be split between two workers (e.g. 9–1 and 1–6) — every part, earliest first */
function shiftsFor(reqId, date){
  return state.data.shifts.filter(function(s){ return s.req_id === reqId && s.date === date; })
    .sort(function(a, b){ return tMin(a.start_t) - tMin(b.start_t); });
}
/* one-off shifts the shift-type slots don't cover (a day outside the type's days, or no type) —
   e.g. an extra Sunday for a Mon–Sat client. Shown as their own chips so nothing is hidden. */
function extraShiftsFor(clientId, date){
  return state.data.shifts.filter(function(s){
    if (s.client_id !== clientId || s.date !== date) return false;
    var rq = s.req_id ? state.data.reqs.find(function(r){ return r.id === s.req_id; }) : null;
    return !rq || rq.days.indexOf(dow(date)) < 0;
  }).sort(function(a, b){ return tMin(a.start_t) - tMin(b.start_t); });
}
/* one roster row per client — a client with several requirements (e.g. Tim's
   day shift + sleepover) gets its chips stacked in the same cell */
function clientRowGroups(){
  var groups = [];
  reqRows().forEach(function(row){
    var g = groups.find(function(x){ return x.client.id === row.client.id; });
    if (!g) { g = { client: row.client, reqs: [] }; groups.push(g); }
    g.reqs.push(row.req);
  });
  return groups;
}

function viewRoster(main){
  var days = rosterDays();
  var rows = reqRows();
  var t = todayYmd();

  /* make sure the admin actually turns notifications on — the bell alone is easy to miss */
  if (pushSupported() && !pushEnabled() && !localStorage.getItem('ac_push_dismiss_admin')) {
    main.appendChild(el('div', { 'class': 'banner acc', style: 'margin:6px 0 18px' }, [
      el('div', { style: 'color:var(--acc);flex:none;margin-top:2px' }, svgIcon(IC.bell)),
      el('div', { style: 'flex:1;min-width:0' }, [
        el('b', { style: 'font-size:14px' }, 'Get notified when workers message you'),
        el('div', { 'class': 't-cap', style: 'margin-top:2px' }, 'Urgent messages and availability changes pop up on this device like normal app notifications. You get a test notification straight away.'),
        el('div', { style: 'display:flex;gap:8px;margin-top:10px' }, [
          el('button', { 'class': 'btn btn-sm btn-pri', onclick: enablePush }, 'Turn on'),
          el('button', { 'class': 'btn btn-sm btn-ghost', onclick: function(){ localStorage.setItem('ac_push_dismiss_admin', '1'); render(); } }, 'Not now')
        ])
      ])
    ]));
  }

  /* stats across visible range */
  var total = 0, covered = 0, hoursReq = 0, hoursFill = 0;
  rows.forEach(function(row){
    days.forEach(function(d){
      if (row.req.days.indexOf(dow(d)) < 0) return;
      var parts = shiftsFor(row.req.id, d);
      total++;
      if (!parts.length) { hoursReq += shiftHours(row.req); return; }
      var allCovered = true;
      parts.forEach(function(p){
        hoursReq += shiftHours(p);
        if (p.worker_id) hoursFill += shiftHours(p); else allCovered = false;
      });
      if (allCovered) covered++;
    });
  });
  var urgents = state.data.flags.filter(function(f){ return f.urgent && !f.resolved; }).length;

  main.appendChild(el('div', { 'class': 'section-head', style: 'margin:6px 0 16px;flex-wrap:wrap' }, [
    el('div', { 'class': 't-display' }, 'Roster'),
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, [
      state.roster.range === 'week' ? el('button', { 'class': 'btn btn-sec btn-sm', onclick: copyLastWeek }, [svgIcon(IC.grid), 'Copy last week']) : null,
      el('button', { 'class': 'btn btn-sec btn-sm', onclick: function(){ openAddShift(); } }, [svgIcon(IC.plus), 'Add shift']),
      el('button', { 'class': 'btn btn-sec btn-sm', onclick: openSendRoster }, [svgIcon(IC.send), 'Send roster'])
    ])
  ]));

  main.appendChild(el('div', { 'class': 'statgrid' }, [
    el('div', { 'class': 'stat' }, [
      el('div', { 'class': 'st-v', style: total && covered === total ? 'color:var(--ok)' : '' }, total ? Math.round(covered / total * 100) + '%' : '—'),
      el('div', { 'class': 'st-l' }, 'coverage')
    ]),
    el('div', { 'class': 'stat' }, [
      el('div', { 'class': 'st-v' }, [hrsFmt(hoursFill), el('span', { style: 'font-size:16px;color:var(--dim)' }, ' / ' + hrsFmt(hoursReq) + ' h')]),
      el('div', { 'class': 'st-l' }, 'hours filled')
    ]),
    el('div', { 'class': 'stat' }, [
      el('div', { 'class': 'st-v', style: (total - covered) ? 'color:var(--bad)' : '' }, String(total - covered)),
      el('div', { 'class': 'st-l' }, 'need cover')
    ]),
    el('div', { 'class': 'stat', style: 'cursor:pointer', onclick: function(){ state.adminTab = 'inbox'; render(); } }, [
      el('div', { 'class': 'st-v', style: urgents ? 'color:var(--warnc)' : '' }, String(urgents)),
      el('div', { 'class': 'st-l' }, 'urgent flags')
    ])
  ]));

  /* controls */
  var isCurrent = state.roster.anchor === mondayOf(t);
  main.appendChild(el('div', { 'class': 'cal-head', style: 'margin-top:20px' }, [
    el('div', { 'class': 'seg' }, [['week','Week'],['fortnight','Fortnight'],['month','Month']].map(function(p){
      return el('button', { 'class': state.roster.range === p[0] ? 'on' : '', onclick: function(){ state.roster.range = p[0]; render(); } }, p[1]);
    })),
    el('div', { style: 'display:flex;align-items:center;gap:2px' }, [
      el('button', { 'class': 'iconbtn', 'aria-label': 'Previous period', onclick: function(){ state.roster.anchor = addDays(state.roster.anchor, state.roster.range === 'week' ? -7 : (state.roster.range === 'fortnight' ? -14 : -28)); render(); ensureWindow(state.roster.anchor); } }, svgIcon(IC.left)),
      el('button', { 'class': 'iconbtn', 'aria-label': 'Next period', onclick: function(){ state.roster.anchor = addDays(state.roster.anchor, state.roster.range === 'week' ? 7 : (state.roster.range === 'fortnight' ? 14 : 28)); render(); ensureWindow(addDays(state.roster.anchor, 27)); } }, svgIcon(IC.right))
    ]),
    el('div', { 'class': 't-sub', style: 'flex:1;min-width:120px' }, fmtDate(days[0]) + ' – ' + fmtDate(days[days.length - 1])),
    !isCurrent ? el('button', { 'class': 'btn btn-sm btn-sec', onclick: function(){ state.roster.anchor = mondayOf(t); render(); } }, 'Today') : null,
    el('div', { 'class': 'seg' }, [el('button', { 'class': state.roster.client === 'all' ? 'on' : '', onclick: function(){ state.roster.client = 'all'; render(); } }, 'All')].concat(
      state.data.clients.map(function(c){
        return el('button', { 'class': state.roster.client === c.id ? 'on' : '', style: state.roster.client === c.id ? 'color:' + c.colour : '', onclick: function(){ state.roster.client = c.id; render(); } }, c.name);
      })))
  ]));

  /* grids: one 7-day grid per week, one row per client */
  var groups = clientRowGroups();
  var mobile = window.innerWidth < 860;
  for (var wk = 0; wk < days.length / 7; wk++) {
    var wkDays = days.slice(wk * 7, wk * 7 + 7);
    var pb = publishBar(wkDays[0]);
    if (pb) main.appendChild(pb);
    if (mobile) main.appendChild(rosterMobileWeek(wkDays, rows, t));
    else main.appendChild(rosterWeekGrid(wkDays, groups, t));
  }
  main.appendChild(rosterLegend());
}

/* PUBLISH (owner, 23 Oct 2026): workers see the current week and earlier automatically; any
   later week stays hidden from them (database rule) until it is published here. */
function weekPublished(mon){ return state.data.publish.some(function(p){ return p.week_start === mon; }); }
function publishBar(mon){
  if (mon <= mondayOf(todayYmd())) return null;
  var range = fmtDate(mon) + ' – ' + fmtDate(addDays(mon, 6));
  if (weekPublished(mon)) {
    return el('div', { 'class': 'banner', style: 'margin:14px 0 0;background:var(--ok-soft, #e6f4ea);align-items:center' }, [
      el('div', { style: 'flex:1;min-width:0' }, [ el('b', { style: 'font-size:14px' }, 'Published'), el('div', { 'class': 't-cap' }, range + ' · workers can see this week.') ]),
      el('button', { 'class': 'btn btn-sm btn-ghost', onclick: function(){ unpublishWeek(mon); } }, 'Unpublish')
    ]);
  }
  return el('div', { 'class': 'banner warn', style: 'margin:14px 0 0;align-items:center' }, [
    el('div', { style: 'flex:1;min-width:0' }, [ el('b', { style: 'font-size:14px' }, 'Draft · not published'), el('div', { 'class': 't-cap' }, range + ' · workers can’t see this week until you publish it.') ]),
    el('button', { 'class': 'btn btn-sm btn-pri', onclick: function(e){ publishWeek(mon, e.currentTarget); } }, 'Publish')
  ]);
}
function publishWeek(mon, btn){
  var end = addDays(mon, 6);
  var ids = [];
  state.data.shifts.forEach(function(s){ if (s.worker_id && s.date >= mon && s.date <= end && ids.indexOf(s.worker_id) < 0) ids.push(s.worker_id); });
  confirmDlg('Publish ' + fmtDate(mon) + ' – ' + fmtDate(end) + '?',
    'Workers will see their shifts for this week straight away' + (ids.length ? ', and ' + ids.length + (ids.length === 1 ? ' worker gets' : ' workers get') + ' a notification that their roster is out.' : '.') + ' Changes you make after publishing show up for them as usual.',
    'Publish', function(){
      if (btn) btn.disabled = true;
      sbIns('ac_roster_publish', [{ week_start: mon }])
        .then(function(){
          if (ids.length) sendPush(ids, 'Your roster is out', 'Roster for ' + fmtDate(mon) + ' – ' + fmtDate(end) + ' is ready. Open Astar Care to see your shifts.');
          toast('Published ' + fmtDate(mon) + ' – ' + fmtDate(end)); refresh();
        })
        ["catch"](function(err){ if (btn) btn.disabled = false; toast(err.message, true); refresh(); });
    });
}
function unpublishWeek(mon){
  confirmDlg('Unpublish this week?', 'Workers will stop seeing their shifts for ' + fmtDate(mon) + ' – ' + fmtDate(addDays(mon, 6)) + ' until you publish it again. Nobody is notified.', 'Unpublish', function(){
    sbDel('ac_roster_publish', 'week_start=eq.' + mon)
      .then(function(){ toast('Unpublished'); refresh(); })
      ["catch"](function(err){ toast(err.message, true); });
  }, true);
}

/* ROSTER CHANGE NOTICES (owner, 28 Dec 2026): whenever a worker's upcoming shifts change (a
   shift added, removed, given to someone else or re-timed) that worker gets one notification.
   Every roster action ends in refresh(), which hands the shifts as they were before the reload
   to rosterChangeSeen(). The notice goes out a few seconds after the last change and is built
   from the NET difference, so several edits make one notification and an Undo makes none.
   Skipped: shifts in a future week that is not published yet (Publish tells those workers)
   and shifts that have already finished. */
var rosterNotice = { base: null, timer: null };
function rosterSnap(){
  var map = {};
  state.data.shifts.forEach(function(s){ map[s.id] = { worker_id: s.worker_id, client_id: s.client_id, date: s.date, start_t: s.start_t, end_t: s.end_t }; });
  return { from: state.win ? state.win.from : '', to: state.win ? state.win.to : '', n: state.data.shifts.length, map: map };
}
function rosterDiff(base, cur){
  var per = {}, n = 0, now = Date.now(), thisWeek = mondayOf(todayYmd());
  function tell(wid, line){ (per[wid] = per[wid] || []).push(line); n++; }
  function live(s){   /* a shift its worker can see and that has not finished */
    if (!s || !s.worker_id) return false;
    if (s.date < base.from || s.date > base.to) return false;        // outside what was loaded before
    var m = mondayOf(s.date);
    if (m > thisWeek && !weekPublished(m)) return false;
    return shiftEndDate(s).getTime() > now;
  }
  function lbl(s){ var c = clientById(s.client_id); return (c ? c.name : 'Shift') + ' · ' + fmtDate(s.date) + ' · ' + fmtRange(s.start_t, s.end_t); }
  var ids = {};
  Object.keys(base.map).forEach(function(id){ ids[id] = 1; });
  Object.keys(cur.map).forEach(function(id){ ids[id] = 1; });
  Object.keys(ids).forEach(function(id){
    var a = base.map[id], b = cur.map[id], la = live(a), lb = live(b);
    if (la && lb && a.worker_id === b.worker_id) {
      if (a.date !== b.date || a.start_t !== b.start_t || a.end_t !== b.end_t)
        tell(b.worker_id, 'Changed: ' + lbl(b) + ' (was ' + (a.date !== b.date ? fmtDate(a.date) + ' · ' : '') + fmtRange(a.start_t, a.end_t) + ')');
      return;
    }
    if (la) tell(a.worker_id, 'Removed: ' + lbl(a));
    if (lb) tell(b.worker_id, 'New shift: ' + lbl(b));
  });
  return { per: per, n: n };
}
function rosterChangeSeen(before){
  if (!isAdmin()) { rosterNotice.base = null; return; }
  if (!rosterNotice.base) {
    if (!rosterDiff(before, rosterSnap()).n) return;     // nothing a worker would notice
    rosterNotice.base = before;
  }
  clearTimeout(rosterNotice.timer);
  rosterNotice.timer = setTimeout(rosterNoticeSend, 9000);   // just past the 7 s Undo
}
function rosterNoticeSend(){
  var base = rosterNotice.base;
  rosterNotice.base = null; clearTimeout(rosterNotice.timer);
  if (!base || !isAdmin()) return;
  var cur = rosterSnap();
  if (base.n >= 1000 || cur.n >= 1000) return;             // the list may have been cut short by the server: never guess
  var d = rosterDiff(base, cur), ids = Object.keys(d.per);
  if (!ids.length) return;
  if (d.n > 60) { toast('A lot of shifts changed at once, so workers were not notified. Use Send roster.', true); return; }
  var names = [];
  ids.forEach(function(wid){
    var lines = d.per[wid], w = workerById(wid);
    if (!w) return;
    names.push(firstName(w.name));
    sendPush([wid], 'Your roster has changed', lines.slice(0, 3).join('\n') + (lines.length > 3 ? '\n+' + (lines.length - 3) + ' more. Open Astar Care to see your shifts.' : ''));
  });
  if (names.length) toast('Roster change sent to ' + names.join(', '));
}
/* leaving the app straight after an edit still sends the notice */
document.addEventListener('visibilitychange', function(){ if (document.hidden && rosterNotice.base) rosterNoticeSend(); });

/* one tap fills the visible week with last week's shifts (same workers),
   skipping any slot that already has a shift */
function copyLastWeek(){
  var anchor = state.roster.anchor;
  var rows = [];
  for (var i = 0; i < 7; i++) {
    (function(i){
      var d = addDays(anchor, i), prev = addDays(d, -7);
      state.data.shifts.forEach(function(s){
        if (s.date !== prev) return;
        if (s.req_id && shiftFor(s.req_id, d)) return;
        if (!s.req_id && state.data.shifts.some(function(o){ return o.date === d && o.client_id === s.client_id && o.start_t === s.start_t; })) return;
        rows.push({ client_id: s.client_id, req_id: s.req_id, worker_id: s.worker_id,
          date: d, start_t: s.start_t, end_t: s.end_t, type: s.type });
      });
    })(i);
  }
  if (!rows.length) { toast('Nothing to copy — this week already has last week’s shifts.'); return; }
  confirmDlg('Copy last week?',
    'Copies ' + rows.length + ' shift' + (rows.length === 1 ? '' : 's') + ' (same workers) from ' +
    fmtDate(addDays(anchor, -7)) + ' – ' + fmtDate(addDays(anchor, -1)) + ' into this week. Slots already filled are left alone.' +
    (anchor > mondayOf(todayYmd()) && !weekPublished(anchor) ? ' Workers won’t see this week until you press Publish.' : ''),
    'Copy ' + rows.length + ' shifts',
    function(){
      sbIns('ac_shifts', rows)
        .then(function(){ toast('Copied ' + rows.length + ' shifts from last week'); refresh(); })
        ["catch"](function(e){ toast(e.message, true); refresh(); });
    });
}

function gapCreateShift(row, d, btn){
  if (btn) btn.disabled = true;   // guard against a double-tap creating two shifts
  var dup = shiftFor(row.req.id, d);
  if (dup) { openAssign(dup); return; }
  sbIns('ac_shifts', [{ client_id: row.client.id, req_id: row.req.id, date: d,
    start_t: row.req.start_t, end_t: row.req.end_t, type: row.req.type }])
    .then(function(rows){ state.data.shifts.push(rows[0]); openAssign(rows[0]); })
    ["catch"](function(e){ if (btn) btn.disabled = false; toast(e.message, true); });
}
/* add a one-off shift at any time (owner, 28 Dec 2026) — e.g. a second visit to the same client
   later the same day. It is linked to the client's shift type of the same kind, so flat-pay
   clients still pay correctly, and it shows as its own chip in that day's cell. */
function openAddShift(){
  var days = rosterDays(), t = todayYmd();
  var clients = state.data.clients.filter(function(c){ return c.active !== false; });
  if (!clients.length) { toast('Add a client in Team first.', true); return; }
  var defClient = state.roster.client !== 'all' ? state.roster.client : clients[0].id;
  var defDate = (t >= days[0] && t <= days[days.length - 1]) ? t : days[0];
  var clientSel = el('select', { 'class': 'sel' }, clients.map(function(c){
    return el('option', { value: c.id, selected: c.id === defClient }, c.name);
  }));
  var typeSel = el('select', { 'class': 'sel' }, [['day','Day shift'],['sleepover','Sleepover']].map(function(p){
    return el('option', { value: p[0] }, p[1]);
  }));
  var workerSel = el('select', { 'class': 'sel' }, [el('option', { value: '' }, 'Needs cover (assign later)')].concat(
    state.data.workers.filter(function(w){ return w.active && !w.is_admin; })
      .sort(function(a, b){ return a.name < b.name ? -1 : 1; })
      .map(function(w){ return el('option', { value: w.id }, w.name); })));
  var hoursLbl = el('p', { 'class': 'hint t-num', style: 'margin:-8px 0 14px' });
  function updHours(){
    var s = document.getElementById('as-start'), e = document.getElementById('as-end');
    hoursLbl.textContent = (s && e && s.value && e.value) ? hrsFmt(shiftHours({ start_t: s.value, end_t: e.value })) + ' hours' : '';
  }
  var m = el('div', { 'class': 'modal', style: 'max-width:420px' }, [
    el('div', { 'class': 'sheet-grab' }),
    el('div', { 'class': 'modal-head' }, [
      el('div', null, [
        el('div', { 'class': 't-title' }, 'Add shift'),
        el('div', { 'class': 't-cap' }, 'An extra shift at any time, on top of the usual ones')
      ]),
      el('button', { 'class': 'iconbtn', 'aria-label': 'Close', onclick: closeModal }, svgIcon(IC.x))
    ]),
    el('div', { 'class': 'modal-body' }, [
      el('div', { 'class': 'field' }, [ el('label', null, 'Client'), clientSel ]),
      el('div', { 'class': 'field' }, [ el('label', null, 'Date'), el('input', { 'class': 'inp', type: 'date', id: 'as-date', value: defDate }) ]),
      el('div', { 'class': 'grid2' }, [
        el('div', { 'class': 'field' }, [ el('label', null, 'Start'), el('input', { 'class': 'inp', type: 'time', id: 'as-start', value: '09:00', oninput: updHours }) ]),
        el('div', { 'class': 'field' }, [ el('label', null, 'End'), el('input', { 'class': 'inp', type: 'time', id: 'as-end', value: '10:00', oninput: updHours }) ])
      ]),
      hoursLbl,
      el('div', { 'class': 'field' }, [ el('label', null, 'Type'), typeSel ]),
      el('div', { 'class': 'field' }, [ el('label', null, 'Worker'), workerSel ]),
      el('button', { 'class': 'btn btn-pri btn-block', onclick: function(e){
        var nd = document.getElementById('as-date').value, ns = document.getElementById('as-start').value, ne = document.getElementById('as-end').value;
        if (!nd || !ns || !ne) { toast('Fill in the date and both times.', true); return; }
        if (ns === ne) { toast('Start and end can’t be the same time.', true); return; }
        var cid = clientSel.value, wid = workerSel.value || null, type = typeSel.value, btn = e.currentTarget;
        if (state.data.shifts.some(function(o){ return o.client_id === cid && o.date === nd && o.start_t === ns && o.end_t === ne; })) {
          toast('That shift is already on the roster.', true); return;
        }
        var rqs = state.data.reqs.filter(function(r){ return r.client_id === cid && r.active !== false; });
        var rq = rqs.find(function(r){ return r.type === type; }) || rqs[0] || null;
        var rec = { client_id: cid, req_id: rq ? rq.id : null, date: nd, start_t: ns, end_t: ne, type: type, worker_id: wid };
        var c = clientById(cid), w = wid ? workerById(wid) : null;
        var hidden = mondayOf(nd) > mondayOf(todayYmd()) && !weekPublished(mondayOf(nd));
        function doAdd(){
          busyBtn(btn, true);
          sbIns('ac_shifts', [rec])
            .then(function(){
              closeModal();
              toast('Shift added · ' + (c ? c.name : '') + ' · ' + fmtDate(nd) + ' · ' + fmtRange(ns, ne) + ' · ' + (w ? w.name : 'needs cover') +
                (hidden ? '. Workers won’t see it until you publish that week.' : ''));
              refresh();
            })
            ["catch"](function(err){ busyBtn(btn, false); toast(err.message, true); });
        }
        if (w && doubleBooked(w, { id: null, date: nd, start_t: ns, end_t: ne }))
          confirmDlg('Double booking', w.name + ' already has an overlapping shift then. Add anyway?', 'Add anyway', doAdd, true);
        else doAdd();
      } }, 'Add shift')
    ])
  ]);
  openModal(m);
  updHours();
}
/* handover (end == start) and the parts of a split slot are normal; a worker overlapping their
   own other shift is a clash. Overlapping chips on one participant are simply shown side by side;
   the app makes no judgement about staffing. */
function shiftOverlapKind(s){
  if (!s || !s.worker_id) return null;
  var clash = state.data.shifts.some(function(o){
    return o.id !== s.id && o.worker_id === s.worker_id && Math.abs(pd(o.date) - pd(s.date)) <= 86400000 * 1.5 && overlaps(o, s);
  });
  return clash ? 'clash' : null;
}
function rosterLegend(){
  return el('div', { 'class': 'legend', 'aria-label': 'Roster key' }, [
    el('span', null, [ el('i', { style: 'background:var(--acc-soft);border:1px solid #BBD9DB' }), 'Covered' ]),
    el('span', null, [ el('i', { style: 'background:var(--bad-soft);border:1px dashed #E3B1AB' }), 'Needs cover' ]),
    el('span', null, [ el('i', { style: 'background:var(--warn-soft);border:1px solid #E7D6AE' }), 'Clash — this worker is double-booked' ]),
    el('span', null, '☾ sleepover · "part" = a split slot')
  ]);
}
/* ROSTER SHORTCUTS (owner, 23 Oct 2026): drag a worker's shift onto another shift to swap
   the workers, or onto a "Needs cover" slot to move the worker there (the old slot becomes
   Needs cover). Point at (or tab to) a shift and press Delete/Backspace to take the worker off
   it (Needs cover). Every shortcut has Undo in the toast instead of a confirmation. */
var rosterKeys = { dragId: null, target: null };
function chipShortcuts(btn, s, row, d){
  if (s && s.worker_id && window.matchMedia && window.matchMedia('(hover: hover)').matches) {
    btn.setAttribute('draggable', 'true');
    btn.title = (btn.title ? btn.title + ' · ' : '') + 'Drag onto another shift to swap or move the worker · Delete key = Needs cover';
    btn.addEventListener('dragstart', function(e){
      rosterKeys.dragId = s.id; btn.classList.add('dragging');
      try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id); } catch (x) {}
    });
    btn.addEventListener('dragend', function(){ rosterKeys.dragId = null; btn.classList.remove('dragging'); });
  }
  function aim(){ rosterKeys.target = { s: s, row: row, d: d }; }
  function unaim(){ if (rosterKeys.target && rosterKeys.target.s === s && rosterKeys.target.d === d) rosterKeys.target = null; }
  btn.addEventListener('mouseenter', aim); btn.addEventListener('focus', aim);
  btn.addEventListener('mouseleave', unaim); btn.addEventListener('blur', unaim);
  btn.addEventListener('dragover', function(e){
    if (!rosterKeys.dragId || (s && s.id === rosterKeys.dragId)) return;
    e.preventDefault(); btn.classList.add('drop');
  });
  btn.addEventListener('dragleave', function(){ btn.classList.remove('drop'); });
  btn.addEventListener('drop', function(e){
    e.preventDefault(); btn.classList.remove('drop');
    var src = rosterKeys.dragId ? shiftById(rosterKeys.dragId) : null;
    rosterKeys.dragId = null;
    if (src && src !== s) rosterDropOn(src, s, row, d);
  });
  return btn;
}
function unassignShift(s){
  var prev = s.worker_id, w = workerById(prev), c = clientById(s.client_id);
  if (!prev) return;
  sbUpd('ac_shifts', 'id=eq.' + s.id, { worker_id: null })
    .then(function(){
      refresh();
      toastUndo((w ? w.name : 'Worker') + ' taken off ' + (c ? c.name : '') + ' ' + fmtDate(s.date) + ' — now Needs cover', function(){
        sbUpd('ac_shifts', 'id=eq.' + s.id, { worker_id: prev }).then(function(){ toast('Undone'); refresh(); })["catch"](function(err){ toast(err.message, true); });
      });
    })["catch"](function(err){ toast(err.message, true); });
}
function rosterDropOn(src, dst, row, d){
  var wa = src.worker_id, A = workerById(wa);
  if (!wa) return;
  var undoSteps = [], p;
  if (!dst) {
    /* empty slot: create the shift there for this worker, free the old one */
    p = sbIns('ac_shifts', [{ client_id: row.client.id, req_id: row.req.id, date: d, start_t: row.req.start_t, end_t: row.req.end_t, type: row.req.type, worker_id: wa }])
      .then(function(rows){
        undoSteps.push(function(){ return sbDel('ac_shifts', 'id=eq.' + rows[0].id); });
        return sbUpd('ac_shifts', 'id=eq.' + src.id, { worker_id: null });
      }).then(function(){ undoSteps.push(function(){ return sbUpd('ac_shifts', 'id=eq.' + src.id, { worker_id: wa }); }); return (A ? A.name : 'Worker') + ' moved to ' + fmtDate(d); });
  } else if (!dst.worker_id) {
    p = sbUpd('ac_shifts', 'id=eq.' + dst.id, { worker_id: wa })
      .then(function(){ undoSteps.push(function(){ return sbUpd('ac_shifts', 'id=eq.' + dst.id, { worker_id: null }); }); return sbUpd('ac_shifts', 'id=eq.' + src.id, { worker_id: null }); })
      .then(function(){ undoSteps.push(function(){ return sbUpd('ac_shifts', 'id=eq.' + src.id, { worker_id: wa }); }); return (A ? A.name : 'Worker') + ' moved to ' + fmtDate(dst.date); });
  } else {
    var wb = dst.worker_id, B = workerById(wb);
    p = sbUpd('ac_shifts', 'id=eq.' + dst.id, { worker_id: wa })
      .then(function(){ undoSteps.push(function(){ return sbUpd('ac_shifts', 'id=eq.' + dst.id, { worker_id: wb }); }); return sbUpd('ac_shifts', 'id=eq.' + src.id, { worker_id: wb }); })
      .then(function(){ undoSteps.push(function(){ return sbUpd('ac_shifts', 'id=eq.' + src.id, { worker_id: wa }); }); return 'Swapped ' + (A ? A.name : '?') + ' and ' + (B ? B.name : '?'); });
  }
  p.then(function(msg){
    refresh();
    toastUndo(msg, function(){
      var chain = Promise.resolve();
      undoSteps.slice().reverse().forEach(function(f){ chain = chain.then(f); });
      chain.then(function(){ toast('Undone'); refresh(); })["catch"](function(err){ toast(err.message, true); refresh(); });
    });
  })["catch"](function(err){
    /* roll back whatever part already saved */
    var chain = Promise.resolve();
    undoSteps.slice().reverse().forEach(function(f){ chain = chain.then(f); });
    chain.then(refresh, refresh);
    toast('Could not move the shift: ' + err.message, true);
  });
}
document.addEventListener('keydown', function(e){
  if (e.key !== 'Delete' && e.key !== 'Backspace') return;
  if (!isAdmin() || state.preview) return;
  var ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable)) return;
  if (document.getElementById('ac-confirm')) return;
  var modal = document.getElementById('ac-modal');
  if (modal) {
    var sid = modal.querySelector('[data-shift-id]');
    var sm = sid ? shiftById(sid.getAttribute('data-shift-id')) : null;
    if (sm && sm.worker_id) { e.preventDefault(); closeModal(); unassignShift(sm); }
    return;
  }
  if (state.adminTab !== 'roster' || !rosterKeys.target || !rosterKeys.target.s || !rosterKeys.target.s.worker_id) return;
  e.preventDefault();
  unassignShift(rosterKeys.target.s);
  rosterKeys.target = null;
});

function rosterChip(s, row, d){
  return chipShortcuts(rosterChipEl(s, row, d), s, row, d);
}
function rosterChipEl(s, row, d){
  var pre = (s ? s.type : row.req.type) === 'sleepover' ? '☾ ' : '';
  if (!s) {
    return el('button', { 'class': 'rw-chip gap', onclick: function(e){ gapCreateShift(row, d, e.currentTarget); } }, [
      'Needs cover', el('span', { 'class': 'rc-t' }, pre + fmtTime(row.req.start_t) + '–' + fmtTime(row.req.end_t))
    ]);
  }
  var w = s.worker_id ? workerById(s.worker_id) : null;
  if (w) {
    var kind = shiftOverlapKind(s);
    var parts = s.req_id ? shiftsFor(s.req_id, s.date) : [];
    var partLbl = parts.length > 1 ? ' · part ' + (parts.indexOf(s) + 1) + ' of ' + parts.length : '';
    var title = kind === 'clash' ? 'Clash — ' + w.name + ' has another shift overlapping this time' : '';
    return el('button', { 'class': 'rw-chip ' + (kind === 'clash' ? 'clash' : 'cov'), title: title, 'aria-label': w.name + ' ' + fmtRange(s.start_t, s.end_t) + (title ? '. ' + title : ''), onclick: function(){ openAdminShift(s); } }, [
      w.name + (kind === 'clash' ? ' · clash' : ''), el('span', { 'class': 'rc-t' }, pre + fmtTime(s.start_t) + '–' + fmtTime(s.end_t) + partLbl)
    ]);
  }
  return el('button', { 'class': 'rw-chip gap', onclick: function(){ openAssign(s); } }, [
    'Needs cover', el('span', { 'class': 'rc-t' }, pre + fmtTime(s.start_t) + '–' + fmtTime(s.end_t))
  ]);
}

function rosterWeekGrid(wkDays, groups, t){
  var grid = el('div', { 'class': 'rw-grid', style: 'margin-top:14px' });
  var head = el('div', { 'class': 'rw-row rw-hidehead' });
  head.appendChild(el('div', { 'class': 'rw-rowhead' }, el('span', { 'class': 't-label' }, fmtDM(wkDays[0]) + ' – ' + fmtDM(wkDays[6]))));
  wkDays.forEach(function(d){
    head.appendChild(el('div', { 'class': 'rw-dayhead' + (d === t ? ' today' : '') }, DOW3[dow(d)] + ' ' + pd(d).getDate()));
  });
  grid.appendChild(head);
  groups.forEach(function(g){
    var tr = el('div', { 'class': 'rw-row' });
    tr.appendChild(el('div', { 'class': 'rw-rowhead' }, [
      el('div', { style: 'display:flex;align-items:center;gap:6px' }, [
        el('span', { 'class': 'dot', style: 'background:' + g.client.colour }),
        el('b', { style: 'font-size:13.5px' }, g.client.name)
      ]),
      el('span', { 'class': 't-cap' }, g.reqs.map(function(r){ return r.label; }).join(' · '))
    ]));
    wkDays.forEach(function(d){
      var cell = el('div', { 'class': 'rw-cellwrap' });
      var any = false;
      g.reqs.forEach(function(rq){
        if (rq.days.indexOf(dow(d)) < 0) return;
        any = true;
        var parts = shiftsFor(rq.id, d);
        if (!parts.length) cell.appendChild(rosterChip(null, { client: g.client, req: rq }, d));
        else parts.forEach(function(p){ cell.appendChild(rosterChip(p, { client: g.client, req: rq }, d)); });
      });
      extraShiftsFor(g.client.id, d).forEach(function(p){ any = true; cell.appendChild(rosterChip(p, { client: g.client, req: { type: p.type, start_t: p.start_t, end_t: p.end_t } }, d)); });
      if (!any) cell.appendChild(el('div', { 'class': 'rw-chip off' }, ''));
      tr.appendChild(cell);
    });
    grid.appendChild(tr);
  });
  return grid;
}

function rosterMobileWeek(wkDays, rows, t){
  var box = el('div', { style: 'margin-top:14px;display:flex;flex-direction:column;gap:10px' });
  wkDays.forEach(function(d){
    var items = [];
    rows.forEach(function(row){
      if (row.req.days.indexOf(dow(d)) < 0) return;
      var parts = shiftsFor(row.req.id, d);
      if (!parts.length) items.push({ s: null, row: row });
      else parts.forEach(function(p){ items.push({ s: p, row: row }); });
    });
    var seenClient = {};
    rows.forEach(function(row){
      if (seenClient[row.client.id]) return; seenClient[row.client.id] = true;
      extraShiftsFor(row.client.id, d).forEach(function(p){ items.push({ s: p, row: { client: row.client, req: { type: p.type, start_t: p.start_t, end_t: p.end_t } } }); });
    });
    if (!items.length) return;
    var day = el('div', { 'class': 'agenda-day' + (d === t ? ' today' : '') }, [
      el('div', { 'class': 'agenda-date' }, [
        el('div', { 'class': 'dnm' }, DOW3[dow(d)]),
        el('div', { 'class': 'dno' }, String(pd(d).getDate()))
      ]),
      el('div', { style: 'flex:1;min-width:0;display:flex;flex-direction:column;gap:6px' }, items.map(function(it){
        var w = it.s && it.s.worker_id ? workerById(it.s.worker_id) : null;
        var st = it.s || it.row.req;
        var kind = w ? shiftOverlapKind(it.s) : null;
        return el('button', { 'class': 'rw-chip ' + (w ? (kind === 'clash' ? 'clash' : 'cov') : 'gap'), style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 12px',
          onclick: function(){
            if (w) openAdminShift(it.s);
            else if (it.s) openAssign(it.s);
            else gapCreateShift(it.row, d);
          } }, [
          el('span', null, [
            el('b', { style: 'color:' + it.row.client.colour }, it.row.client.name),
            ' · ' + (w ? w.name + (kind === 'clash' ? ' · clash' : '') : 'Needs cover')
          ]),
          el('span', { 'class': 'rc-t', style: 'display:inline' }, (st.type === 'sleepover' ? '☾ ' : '') + fmtTime(st.start_t) + '–' + fmtTime(st.end_t))
        ]);
      }))
    ]);
    box.appendChild(day);
  });
  return box;
}

/* ---------- assign a worker ---------- */
function workerAvailFor(w, date){
  var wk = mondayOf(date);
  var a = state.data.avail.find(function(x){ return x.worker_id === w.id && x.week_start === wk; });
  if (!a || !a.days) return null;                 // not submitted
  return !!a.days[String(dow(date))];
}
function overlaps(s1, s2){
  var a1 = shiftStartDate(s1).getTime(), b1 = shiftEndDate(s1).getTime();
  var a2 = shiftStartDate(s2).getTime(), b2 = shiftEndDate(s2).getTime();
  return a1 < b2 && a2 < b1;
}
function doubleBooked(w, s){
  return state.data.shifts.some(function(o){
    return o.id !== s.id && o.worker_id === w.id && Math.abs(pd(o.date) - pd(s.date)) <= 86400000 * 1.5 && overlaps(o, s);
  });
}

/* delete a shift in one go (owner, 28 Dec 2026). An empty one (no worker, nothing recorded) goes
   straight away with Undo in the toast; anything else asks first, because the worker's notes and
   clock times hang off it. */
function deleteShift(s){
  var c = clientById(s.client_id), w = s.worker_id ? workerById(s.worker_id) : null;
  var label = (c ? c.name : 'Shift') + ' · ' + fmtDate(s.date) + ' · ' + fmtRange(s.start_t, s.end_t);
  function go(undoable){
    sbDel('ac_shifts', 'id=eq.' + s.id).then(function(){
      closeModal(); refresh();
      if (!undoable) { toast('Shift deleted · ' + label); return; }
      toastUndo('Shift deleted · ' + label, function(){
        sbIns('ac_shifts', [{ id: s.id, client_id: s.client_id, req_id: s.req_id, worker_id: null, date: s.date, start_t: s.start_t, end_t: s.end_t, type: s.type, note_waived: !!s.note_waived }])
          .then(function(){ toast('Undone'); refresh(); })["catch"](function(err){ toast(err.message, true); });
      });
    })["catch"](function(err){ toast(err.message, true); });
  }
  var empty = !s.worker_id && !clocksForShift(s.id).length && !notesForShift(s.id).length && !incidentsForShift(s.id).length;
  if (empty) go(true);
  else confirmDlg('Delete this shift?', label + (w ? ' · ' + w.name : '') + '. It disappears from the roster and calendars.', 'Delete shift', function(){ go(false); }, true);
}

function openAssign(s){
  var c = clientById(s.client_id);
  var cands = state.data.workers.filter(function(w){ return !w.is_admin && w.active; }).map(function(w){
    var avail = workerAvailFor(w, s.date);
    var busy = doubleBooked(w, s);
    return { w: w, avail: avail, busy: busy, rank: busy ? 2 : (avail === true ? 0 : (avail === null ? 1 : 3)) };
  }).sort(function(a,b){ return a.rank - b.rank || (a.w.name < b.w.name ? -1 : 1); });

  var m = el('div', { 'class': 'modal', style: 'max-width:460px' }, [
    el('div', { 'class': 'sheet-grab' }),
    el('div', { 'class': 'modal-head' }, [
      el('div', null, [
        el('div', { 'class': 't-title' }, 'Who covers ' + (c ? c.name : '?') + '?'),
        el('div', { 'class': 't-cap t-num' }, fmtDateFull(s.date) + ' · ' + fmtRange(s.start_t, s.end_t))
      ]),
      el('button', { 'class': 'iconbtn', 'aria-label': 'Close', onclick: closeModal }, svgIcon(IC.x))
    ]),
    el('div', { 'class': 'modal-body' }, [
      /* everything for this shift in one place: no need to assign a worker first just to change or delete it */
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px' }, [
        el('button', { 'class': 'btn btn-sm btn-sec', onclick: function(){ openEditRoster(s); } }, 'Change date or times'),
        el('button', { 'class': 'btn btn-sm btn-ghost', style: 'color:var(--bad)', onclick: function(){ deleteShift(s); } }, 'Delete shift')
      ]),
      el('div', { 'class': 't-cap', style: 'margin-bottom:10px' }, 'Ranked by submitted availability for that day.'),
      el('div', { style: 'display:flex;flex-direction:column;gap:8px' }, cands.map(function(cd){
        return el('button', { 'class': 'listnote', style: 'display:flex;align-items:center;gap:10px;width:100%;text-align:left', onclick: function(){
          function doAssign(){
            sbUpd('ac_shifts', 'id=eq.' + s.id, { worker_id: cd.w.id }).then(function(){
              closeModal(); toast(cd.w.name + ' assigned to ' + (c ? c.name : '')); refresh();
            })["catch"](function(e){ toast(e.message, true); });
          }
          if (cd.busy) confirmDlg('Double booking', cd.w.name + ' already has an overlapping shift that day. Assign anyway?', 'Assign anyway', doAssign, true);
          else doAssign();
        } }, [
          el('span', { 'class': 'avatar', style: 'background:' + cd.w.colour }, initials(cd.w.name)),
          el('div', { style: 'flex:1' }, [
            el('b', { style: 'font-size:14px' }, cd.w.name),
            el('div', { 'class': 't-cap' }, cd.busy ? 'Already rostered then' : (cd.avail === true ? 'Available' : (cd.avail === false ? 'Marked unavailable' : 'No availability submitted')))
          ]),
          cd.busy ? el('span', { 'class': 'tag tag-bad' }, 'Clash')
            : (cd.avail === true ? el('span', { 'class': 'tag tag-ok' }, 'Free')
            : (cd.avail === false ? el('span', { 'class': 'tag tag-warn' }, 'Unavail') : el('span', { 'class': 'tag tag-mut' }, '?')))
        ]);
      }))
    ])
  ]);
  openModal(m);
}

/* ---------- admin shift detail ---------- */
/* small 'map' link to the exact pin a clock was recorded at (📍 off-site ones are highlighted) */
function clockPinLink(rec){
  if (!rec || rec.lat == null || rec.lng == null) return null;
  return el('a', { 'class': 'tag ' + (rec.offsite ? 'tag-warn' : 'tag-mut'), href: mapsUrl(rec.lat, rec.lng), target: '_blank', rel: 'noopener', title: 'Open the exact location on Google Maps', style: 'text-decoration:none' }, rec.offsite ? '📍 off-site' : 'map');
}
function openAdminShift(s){
  var c = clientById(s.client_id);
  var w = s.worker_id ? workerById(s.worker_id) : null;
  var clocks = clocksForShift(s.id);
  var cin = clocks.filter(function(x){ return x.kind === 'in'; }).slice(-1)[0];
  var cout = clocks.filter(function(x){ return x.kind === 'out'; }).slice(-1)[0];
  var notes = notesForShift(s.id);
  var incidents = incidentsForShift(s.id);
  var rems = remindersForShift(s.id);
  var rostered = shiftHours(s);
  var actual = (cin && cout) ? (new Date(cout.at) - new Date(cin.at)) / 3600000 : null;

  var body = el('div', { 'class': 'modal-body' });
  /* facts */
  body.appendChild(el('div', { 'class': 'card', style: 'padding:6px 16px;margin-bottom:14px;box-shadow:none;background:var(--paper);border:0' }, [
    el('div', { 'class': 'kv' }, [ el('span', { 'class': 'k' }, 'Client'), el('span', { 'class': 'v', style: 'color:' + (c ? c.colour : '') }, c ? c.name : '—') ]),
    el('div', { 'class': 'kv' }, [ el('span', { 'class': 'k' }, 'When'),
      el('span', { 'class': 'v', style: 'display:flex;align-items:center;gap:6px;justify-content:flex-end' }, [
        fmtDate(s.date) + ' · ' + fmtRange(s.start_t, s.end_t),
        el('button', { 'class': 'btn btn-sm btn-ghost', style: 'min-height:28px;padding:2px 8px;font-size:12px', onclick: function(){ openEditRoster(s); } }, 'Change')
      ]) ]),
    el('div', { 'class': 'kv' }, [ el('span', { 'class': 'k' }, 'Duration'), el('span', { 'class': 'v' }, hrsFmt(rostered) + ' h' + (s.type === 'sleepover' ? ' · sleepover' : '')) ]),
    el('div', { 'class': 'kv' }, [ el('span', { 'class': 'k' }, 'Address'), el('span', { 'class': 'v', style: 'font-weight:400;max-width:60%;text-align:right' }, c ? c.address : '—') ])
  ]));
  /* worker */
  if (w) {
    body.appendChild(el('div', { style: 'display:flex;align-items:center;gap:12px;margin-bottom:14px' }, [
      el('span', { 'class': 'avatar', style: 'background:' + w.colour }, initials(w.name)),
      el('div', { style: 'flex:1;min-width:0' }, [ el('b', null, w.name), el('div', { 'class': 't-cap' }, w.email) ]),
      el('button', { 'class': 'btn btn-sm btn-ghost', style: 'min-height:28px;padding:2px 8px;font-size:12px', onclick: function(){ openAssign(s); } }, 'Change worker')
    ]));
  } else {
    body.appendChild(el('div', { 'class': 'banner warn', style: 'margin-bottom:14px' }, [
      el('div', { style: 'color:var(--warnc);display:flex' }, svgIcon(IC.alert)),
      el('div', { style: 'flex:1' }, [ el('b', { style: 'font-size:14px' }, 'No worker assigned'),
        el('div', null, el('button', { 'class': 'btn btn-sm btn-dark', style: 'margin-top:8px', onclick: function(){ closeModal(); openAssign(s); } }, 'Assign someone')) ])
    ]));
  }
  /* clock */
  body.appendChild(el('div', { 'class': 't-label', style: 'margin:16px 0 8px' }, 'Clock in & out'));
  function clockEditBtn(rec, kind){
    return el('button', { 'class': 'btn btn-sm btn-ghost', style: 'min-height:28px;padding:2px 8px;font-size:12px', onclick: function(){
      openClockEdit(s, rec, kind);
    } }, rec ? 'Fix time' : '+ Add');
  }
  {
    var kv = el('div', { 'class': 'card', style: 'padding:6px 16px;box-shadow:none;background:var(--paper);border:0' });
    kv.appendChild(el('div', { 'class': 'kv' }, [ el('span', { 'class': 'k' }, 'Clock in'),
      el('span', { 'class': 'v', style: 'display:flex;align-items:center;gap:6px;justify-content:flex-end' }, [
        cin ? fmtDT(cin.at) + (cin.distance_m != null ? ' · ' + distFmt(cin.distance_m) : '') : '—', clockPinLink(cin), clockEditBtn(cin, 'in') ]) ]));
    kv.appendChild(el('div', { 'class': 'kv' }, [ el('span', { 'class': 'k' }, 'Clock out'),
      el('span', { 'class': 'v', style: 'display:flex;align-items:center;gap:6px;justify-content:flex-end' }, [
        cout ? fmtDT(cout.at) + (cout.distance_m != null ? ' · ' + distFmt(cout.distance_m) : '') : '—', clockPinLink(cout), clockEditBtn(cout, 'out') ]) ]));
    [[cin, 'Off-site clock-in'], [cout, 'Off-site clock-out']].forEach(function(p){
      var rec = p[0];
      if (!rec || !rec.offsite) return;
      kv.appendChild(el('div', { 'class': 'banner warn', style: 'margin:6px 0 8px;font-size:13.5px' }, [
        el('div', { style: 'color:var(--warnc);display:flex' }, svgIcon(IC.pin)),
        el('div', { style: 'flex:1' }, [ el('b', null, p[1]), ' · ' + (rec.distance_m != null ? distFmt(rec.distance_m) + ' from the address' : 'distance unknown'),
          rec.offsite_reason ? el('div', { style: 'margin-top:2px' }, '“' + rec.offsite_reason + '”') : null ])
      ]));
    });
    if (actual != null) {
      var varc = actual - rostered;
      kv.appendChild(el('div', { 'class': 'kv' }, [ el('span', { 'class': 'k' }, 'Worked'), el('span', { 'class': 'v' }, hrsFmt(actual) + ' h') ]));
      kv.appendChild(el('div', { 'class': 'kv' }, [ el('span', { 'class': 'k' }, 'Variance'),
        el('span', { 'class': 'v', style: Math.abs(varc) > 0.25 ? 'color:var(--warnc)' : 'color:var(--ok)' }, (varc >= 0 ? '+' : '') + hrsFmt(varc) + ' h') ]));
    }
    body.appendChild(kv);
  }
  /* evidence logs */
  {
    var nms = nearMissesForShift(s.id), cl = careLogForShift(s.id), ol = overnightLogForShift(s.id);
    body.appendChild(el('div', { 'class': 't-label', style: 'margin:16px 0 8px' }, 'Evidence logs'));
    body.appendChild(el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, [
      el('button', { 'class': 'btn btn-sm btn-sec', onclick: function(){ openNearMissModal({ shift: s, worker: w || me() }); } }, 'Near miss' + (nms.length ? ' (' + nms.length + ')' : '')),
      el('button', { 'class': 'btn btn-sm ' + (cl ? 'btn-ghost' : 'btn-sec'), onclick: function(){ openCareLogModal({ shift: s, worker: w || me() }); } }, cl ? 'Care log ✓' : 'Care log'),
      s.type === 'sleepover' ? el('button', { 'class': 'btn btn-sm ' + (ol ? 'btn-ghost' : 'btn-sec'), onclick: function(){ openOvernightModal({ shift: s, worker: w || me() }); } }, ol ? 'Overnight ✓' : 'Overnight summary') : null
    ]));
    nms.forEach(function(nm){
      body.appendChild(el('button', { 'class': 'listnote', style: 'display:flex;gap:10px;width:100%;text-align:left;margin-top:6px', onclick: function(){ openNearMissModal({ nearMiss: nm, shift: s, worker: w }); } }, [
        el('span', { style: 'color:var(--warnc);display:flex;margin-top:2px' }, svgIcon(IC.alert)),
        el('div', { style: 'flex:1;min-width:0' }, [
          el('b', { style: 'font-size:13.5px' }, 'Near miss' + (nm.nm_time ? ' · ' + fmtTime(nm.nm_time) : '') + (nm.location ? ' · ' + nm.location : '')),
          el('div', { 'class': 't-cap', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, nm.description)
        ]),
        el('span', { 'class': 't-cap', style: 'flex:none' }, 'Read / edit')
      ]));
    });
  }
  /* notes */
  body.appendChild(el('div', { 'class': 't-label', style: 'margin:16px 0 8px' }, 'Shift notes'));
  if (!notes.length) body.appendChild(el('div', { 'class': 'notice' }, 'No note written for this shift yet.'));
  notes.forEach(function(n){
    var nw = workerById(n.worker_id);
    body.appendChild(el('button', { 'class': 'listnote', style: 'display:flex;gap:10px;width:100%;text-align:left;margin-bottom:6px', onclick: function(){ openNoteModal({ note: n, shift: s, worker: nw }); } }, [
      el('span', { style: 'color:var(--acc);display:flex;margin-top:2px' }, svgIcon(IC.note)),
      el('div', { style: 'flex:1;min-width:0' }, [
        el('b', { style: 'font-size:13.5px' }, n.note_type + (nw ? ' · ' + nw.name : '')),
        el('div', { 'class': 't-cap', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, notePreview(n.body))
      ]),
      el('span', { 'class': 't-cap', style: 'flex:none' }, 'Read / edit')
    ]));
  });
  /* incidents */
  if (incidents.length) {
    body.appendChild(el('div', { 'class': 't-label', style: 'margin:16px 0 8px' }, 'Incident reports'));
    incidents.forEach(function(ir){
      body.appendChild(el('button', { 'class': 'listnote', style: 'display:flex;gap:10px;width:100%;text-align:left;margin-bottom:6px', onclick: function(){ openIncidentModal({ incident: ir, shift: s }); } }, [
        el('span', { style: 'color:var(--warnc);display:flex;margin-top:2px' }, svgIcon(IC.alert)),
        el('div', { style: 'flex:1;min-width:0' }, [
          el('b', { style: 'font-size:13.5px' }, (ir.incident_types || []).join(', ') || 'Incident'),
          el('div', { 'class': 't-cap', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, ir.ticket_desc)
        ]),
        el('span', { 'class': 't-cap', style: 'flex:none' }, 'Read / edit')
      ]));
    });
  }
  /* reminders sent */
  if (rems.length) {
    body.appendChild(el('div', { 'class': 't-label', style: 'margin:16px 0 8px' }, 'Reminders sent'));
    rems.forEach(function(r){
      body.appendChild(el('div', { 'class': 'notice', style: 'margin-bottom:6px' }, [
        el('div', { style: 'white-space:pre-wrap' }, r.message),
        el('div', { 'class': 't-cap', style: 'margin-top:4px' }, fmtDT(r.created_at) + (r.acknowledged_at ? ' · seen' : ' · unread') + (r.emailed ? ' · emailed' : ''))
      ]));
    });
  }

  var needsReminder = w && shiftEnded(s) && !notes.length;
  var m = el('div', { 'class': 'modal modal-wide' }, [
    el('div', { 'class': 'sheet-grab' }),
    el('div', { 'class': 'modal-head' }, [
      el('div', { 'class': 't-title' }, (c ? c.name : 'Shift') + ' — ' + fmtDate(s.date)),
      el('button', { 'class': 'iconbtn', 'aria-label': 'Close', onclick: closeModal }, svgIcon(IC.x))
    ]),
    body,
    el('div', { 'class': 'modal-foot', style: 'flex-wrap:wrap', 'data-shift-id': s.id }, [
      el('button', { 'class': 'btn btn-ghost', onclick: closeModal }, 'Close'),
      el('div', { 'class': 'spacer' }),
      el('button', { 'class': 'btn btn-sm btn-ghost', style: 'color:var(--bad)', onclick: function(){ deleteShift(s); } }, 'Delete shift'),
      w ? el('button', { 'class': 'btn btn-sm btn-ghost', style: 'color:var(--bad)', title: 'Shortcut: Delete key', onclick: function(){ closeModal(); unassignShift(s); } }, 'Make Needs cover') : null,
      el('button', { 'class': 'btn btn-sec btn-sm', onclick: function(){ openNoteModal({ shift: s, worker: w || me() }); } }, 'Add note'),
      needsReminder ? el('button', { 'class': 'btn btn-sec btn-sm', onclick: function(){ openReminder(s, w); } }, [svgIcon(IC.bell), 'Send reminder']) : null,
      el('button', { 'class': 'btn btn-dark btn-sm', onclick: function(){ openEditRoster(s); } }, 'Edit shift')
    ])
  ]);
  openModal(m);
}

/* the shifts that hand over to / from this one on the same client: prev ends exactly when
   this starts, next starts exactly when this ends (works across midnight via shift dates) */
function rosterNeighbours(s){
  var st = shiftStartDate(s).getTime(), en = shiftEndDate(s).getTime();
  var prev = null, next = null;
  state.data.shifts.forEach(function(o){
    if (o.id === s.id || o.client_id !== s.client_id) return;
    if (shiftEndDate(o).getTime() === st) prev = o;
    if (shiftStartDate(o).getTime() === en) next = o;
  });
  return { prev: prev, next: next };
}
function openEditRoster(s){
  var c = clientById(s.client_id);
  var splitSel = el('select', { 'class': 'sel' }, [el('option', { value: '' }, 'Needs cover (assign later)')].concat(
    state.data.workers.filter(function(w){ return w.active && !w.is_admin && w.id !== s.worker_id; }).map(function(w){
      var busyThatDay = state.data.shifts.some(function(o){ return o.worker_id === w.id && o.date === s.date; });
      return el('option', { value: w.id }, w.name + (busyThatDay ? ' · already rostered that day' : ''));
    })));
  var m = el('div', { 'class': 'modal', style: 'max-width:420px' }, [
    el('div', { 'class': 'sheet-grab' }),
    el('div', { 'class': 'modal-head' }, [
      el('div', { 'class': 't-title' }, 'Edit shift'),
      el('button', { 'class': 'iconbtn', 'aria-label': 'Close', onclick: closeModal }, svgIcon(IC.x))
    ]),
    el('div', { 'class': 'modal-body' }, [
      el('p', { 'class': 't-mut', style: 'font-size:14px;margin-bottom:14px' }, (c ? c.name : '') + ' · ' + fmtDate(s.date) + ' · ' + fmtRange(s.start_t, s.end_t)),
      el('div', { 'class': 't-label', style: 'margin-bottom:8px' }, 'Date & times'),
      el('div', { 'class': 'field' }, [
        el('label', null, 'Date'),
        el('input', { 'class': 'inp', type: 'date', id: 'es-date', value: s.date })
      ]),
      el('div', { 'class': 'grid2' }, [
        el('div', { 'class': 'field' }, [ el('label', null, 'Start'), el('input', { 'class': 'inp', type: 'time', id: 'es-start', value: s.start_t }) ]),
        el('div', { 'class': 'field' }, [ el('label', null, 'End'), el('input', { 'class': 'inp', type: 'time', id: 'es-end', value: s.end_t }) ])
      ]),
      el('p', { 'class': 'hint', style: 'margin:-8px 0 12px' }, 'Handover rule: the shift before this one finishes when this one starts, and the shift after starts when this one finishes. Changing a time moves the neighbouring shift on this participant to match.'),
      el('button', { 'class': 'btn btn-pri btn-block', style: 'margin-bottom:16px', onclick: function(e){
        var nd = document.getElementById('es-date').value;
        var ns = document.getElementById('es-start').value;
        var ne = document.getElementById('es-end').value;
        if (!nd || !ns || !ne) { toast('Fill in the date and both times.', true); return; }
        busyBtn(e.currentTarget, true);
        var nb = nd === s.date ? rosterNeighbours(s) : { prev: null, next: null };
        var linked = [];
        if (nb.prev && ns !== s.start_t) linked.push({ sh: nb.prev, patch: { end_t: ns }, msg: (workerById(nb.prev.worker_id) || { name: 'the previous shift' }).name + ' now finishes ' + fmtTime(ns) });
        if (nb.next && ne !== s.end_t) linked.push({ sh: nb.next, patch: { start_t: ne }, msg: (workerById(nb.next.worker_id) || { name: 'the next shift' }).name + ' now starts ' + fmtTime(ne) });
        function done(){ closeModal(); toast('Shift updated to ' + fmtDate(nd) + ' · ' + fmtRange(ns, ne) + (linked.length ? ' · ' + linked.map(function(l){ return l.msg; }).join(', ') : '')); refresh(); }
        /* one transaction in the database when the RPC exists; otherwise step by step, reporting exactly what saved */
        sbRpc('ac_set_shift_times', { p_shift: s.id, p_date: nd, p_start: ns, p_end: ne })
          .then(done)
          ["catch"](function(err){
            if (!/PGRST202|Could not find the function|404/.test(err.message || '')) { busyBtn(e.target, false); toast(err.message, true); return; }
            var saved = [];
            sbUpd('ac_shifts', 'id=eq.' + s.id, { date: nd, start_t: ns, end_t: ne })
              .then(function(){ saved.push('this shift'); var chain = Promise.resolve();
                linked.forEach(function(l){ chain = chain.then(function(){ return sbUpd('ac_shifts', 'id=eq.' + l.sh.id, l.patch).then(function(){ saved.push(l.msg); }); }); });
                return chain; })
              .then(done)
              ["catch"](function(err2){
                busyBtn(e.target, false);
                var missing = linked.filter(function(l){ return saved.indexOf(l.msg) < 0; }).map(function(l){ return fmtDate(l.sh.date) + ' ' + fmtRange(l.sh.start_t, l.sh.end_t); });
                toast('PARTLY saved: ' + (saved.length ? saved.join(', ') : 'nothing') + '. NOT saved: ' + (saved.indexOf('this shift') < 0 ? 'this shift' : missing.join(', ')) + '. Fix the remaining shift by hand. (' + err2.message + ')', true);
                refresh();
              });
          });
      } }, 'Save date & times'),
      /* (the former 2:1 marker was retired on 2026-09-09; the column stays for historical rows) */
      el('div', { 'class': 'hint', style: 'margin:-10px 0 16px' }, 'Handover rule: changing the start or end also moves the shift before or after it on this client, so the two always meet at the same time.'),
      el('div', { 'class': 't-label', style: 'margin-bottom:8px' }, 'Hand part of this shift to another worker'),
      el('p', { 'class': 't-mut', style: 'font-size:13px;margin-bottom:10px' }, 'Splits this shift in two. The current worker keeps the first part and the other worker takes over from the time you pick. Each part gets its own clock in/out and note.'),
      el('div', { 'class': 'grid2' }, [
        el('div', { 'class': 'field' }, [ el('label', null, 'Handover time'), el('input', { 'class': 'inp', type: 'time', id: 'es-split' }) ]),
        el('div', { 'class': 'field' }, [ el('label', null, 'Other worker'), splitSel ])
      ]),
      el('button', { 'class': 'btn btn-sec btn-block', style: 'margin-bottom:16px', onclick: function(e){
        var split = document.getElementById('es-split').value;
        if (!split) { toast('Pick the handover time.', true); return; }
        var segDate = evSplitSegmentDate(s.date, s.start_t, s.end_t, split);   // next day when the split is after midnight
        if (!segDate) { toast('That time is not inside this shift (' + fmtRange(s.start_t, s.end_t) + ').', true); return; }
        var origEnd = s.end_t, wid = splitSel.value || null, btn = e.currentTarget;
        function doSplit(){
          busyBtn(btn, true);
          function ok(){ closeModal(); toast('Shift split at ' + fmtTime(split) + (wid ? '' : ' — second part needs cover')); refresh(); }
          sbRpc('ac_split_shift', { p_shift: s.id, p_split: split, p_worker: wid })
            .then(ok)
            ["catch"](function(err){
              if (!/PGRST202|Could not find the function|404/.test(err.message || '')) { busyBtn(btn, false); toast(err.message, true); return; }
              var firstDone = false;
              sbUpd('ac_shifts', 'id=eq.' + s.id, { end_t: split })
                .then(function(){ firstDone = true; return sbIns('ac_shifts', [{ client_id: s.client_id, req_id: s.req_id, date: segDate, start_t: split, end_t: origEnd, type: s.type, worker_id: wid }]); })
                .then(ok)
                ["catch"](function(err2){
                  busyBtn(btn, false);
                  toast(firstDone ? 'PARTLY saved: the first part now ends ' + fmtTime(split) + ' but the second part (' + fmtTime(split) + '–' + fmtTime(origEnd) + ') was NOT created — add it from the roster or set the end time back. (' + err2.message + ')' : 'Nothing was changed: ' + err2.message, true);
                  refresh();
                });
            });
        }
        var w2 = wid ? workerById(wid) : null;
        if (w2 && doubleBooked(w2, { id: null, date: segDate, start_t: split, end_t: origEnd }))
          confirmDlg('Double booking', w2.name + ' already has an overlapping shift then. Split anyway?', 'Split anyway', doSplit, true);
        else doSplit();
      } }, 'Split shift'),
      el('div', { 'class': 't-label', style: 'margin-bottom:8px' }, 'Worker'),
      el('div', { style: 'display:flex;flex-direction:column;gap:8px' }, [
        el('button', { 'class': 'btn btn-sec btn-block', onclick: function(){ closeModal(); openAssign(s); } }, 'Reassign to someone else'),
        s.worker_id ? el('button', { 'class': 'btn btn-sec btn-block', onclick: function(){
          sbUpd('ac_shifts', 'id=eq.' + s.id, { worker_id: null }).then(function(){ closeModal(); toast('Worker removed — the slot now needs cover'); refresh(); })["catch"](function(e){ toast(e.message, true); });
        } }, 'Remove the worker (needs cover)') : null,
        el('button', { 'class': 'btn btn-danger btn-block', onclick: function(){ deleteShift(s); } }, 'Delete this shift')
      ])
    ])
  ]);
  openModal(m);
}

/* ---------- fix / add clock records ---------- */
function openClockEdit(s, rec, kind){
  function dtLocalVal(d){ return d.getFullYear() + '-' + pad2(d.getMonth()+1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  var def = rec ? dtLocalVal(new Date(rec.at)) : dtLocalVal(kind === 'in' ? shiftStartDate(s) : shiftEndDate(s));
  var inp = el('input', { 'class': 'inp', type: 'datetime-local', value: def });
  function done(msg){
    closeModal(); toast(msg);
    refresh().then(function(){ var ns = shiftById(s.id); if (ns) openAdminShift(ns); });
  }
  var m = el('div', { 'class': 'modal', style: 'max-width:400px' }, [
    el('div', { 'class': 'sheet-grab' }),
    el('div', { 'class': 'modal-head' }, [
      el('div', { 'class': 't-title' }, (rec ? 'Fix clock ' : 'Add clock ') + kind),
      el('button', { 'class': 'iconbtn', 'aria-label': 'Close', onclick: closeModal }, svgIcon(IC.x))
    ]),
    el('div', { 'class': 'modal-body' }, [
      el('div', { 'class': 'field' }, [
        el('label', null, 'Actual time'),
        inp,
        el('div', { 'class': 'hint' }, 'Recorded times drive worked hours and the variance against the roster.')
      ])
    ]),
    el('div', { 'class': 'modal-foot' }, [
      rec ? el('button', { 'class': 'btn btn-danger', onclick: function(){
        confirmDlg('Remove this clock record?', 'The recorded ' + kind + ' time is deleted.', 'Remove', function(){
          sbDel('ac_clock', 'id=eq.' + rec.id).then(function(){ done('Clock ' + kind + ' removed'); })["catch"](function(e){ toast(e.message, true); });
        }, true);
      } }, 'Remove') : null,
      el('div', { 'class': 'spacer' }),
      el('button', { 'class': 'btn btn-ghost', onclick: closeModal }, 'Cancel'),
      el('button', { 'class': 'btn btn-pri', onclick: function(e){
        if (!inp.value) { toast('Pick a time first.', true); return; }
        var iso = new Date(inp.value).toISOString();
        busyBtn(e.currentTarget, true);
        (rec ? sbUpd('ac_clock', 'id=eq.' + rec.id, { at: iso })
             : sbIns('ac_clock', [{ shift_id: s.id, worker_id: s.worker_id, kind: kind, at: iso, distance_m: null }]))
          .then(function(){ done('Clock ' + kind + ' ' + (rec ? 'updated' : 'added')); })
          ["catch"](function(err){ busyBtn(e.target, false); toast(err.message, true); });
      } }, 'Save')
    ])
  ]);
  openModal(m);
}

/* ---------- reminders ---------- */
function openReminder(s, w){
  var c = clientById(s.client_id);
  var def = firstName(w.name) + ', could you add your shift note for ' + (c ? c.name : '') + ' on ' + DOW[dow(s.date)] + ' ' + fmtDM(s.date) + ' (' + fmtTime(s.start_t) + '–' + fmtTime(s.end_t) + ')? Thanks.';
  var ta = el('textarea', { 'class': 'ta', rows: '4' }, def);
  var emailChk = el('input', { type: 'checkbox' });
  var sendBtn = el('button', { 'class': 'btn btn-pri', onclick: function(){
    var msg = ta.value.trim();
    if (!msg) { toast('The message is empty.', true); return; }
    busyBtn(sendBtn, true);
    var wantEmail = emailChk.checked;
    sbIns('ac_reminders', [{ shift_id: s.id, worker_id: w.id, sent_by: 'Office', message: msg, emailed: wantEmail }]).then(function(){
      sendPush([w.id], 'Astar Care reminder', msg);
      if (wantEmail) {
        window.open('mailto:' + encodeURIComponent(w.email) + '?subject=' + encodeURIComponent('Shift note reminder — ' + (c ? c.name : '') + ' ' + fmtDM(s.date)) + '&body=' + encodeURIComponent(msg), '_blank');
      }
      closeModal(); toast('Reminder sent to ' + w.name); refresh();
    })["catch"](function(e){ busyBtn(sendBtn, false); toast(e.message, true); });
  } }, [svgIcon(IC.send), 'Send']);
  var m = el('div', { 'class': 'modal', style: 'max-width:480px' }, [
    el('div', { 'class': 'sheet-grab' }),
    el('div', { 'class': 'modal-head' }, [
      el('div', { 'class': 't-title' }, 'Remind ' + w.name),
      el('button', { 'class': 'iconbtn', 'aria-label': 'Close', onclick: closeModal }, svgIcon(IC.x))
    ]),
    el('div', { 'class': 'modal-body' }, [
      el('div', { 'class': 'field' }, [ el('label', null, 'Message'), ta,
        el('div', { 'class': 'hint' }, 'They see it as a banner on their Home tab in the app, with “Add the note” and “Got it”.') ]),
      el('label', { 'class': 'checkrow' }, [ emailChk, el('span', { style: 'font-size:14px' }, 'Also open an email to ' + w.email) ])
    ]),
    el('div', { 'class': 'modal-foot' }, [ el('div', { 'class': 'spacer' }),
      el('button', { 'class': 'btn btn-ghost', onclick: closeModal }, 'Cancel'), sendBtn ])
  ]);
  openModal(m);
}

/* ---------- send roster ---------- */
/* the client-side message: every shift for the client in the range, grouped by
   day, worker first names only. Copy for WhatsApp, or open WhatsApp / email. */
function clientRosterMsg(c, from, to){
  var days = rosterDays();
  var out = [];
  days.forEach(function(d){
    var todays = state.data.shifts.filter(function(s){ return s.client_id === c.id && s.date === d; })
      .sort(function(a, b){ return tMin(a.start_t) - tMin(b.start_t); });
    if (!todays.length) { out.push(fmtDate(d) + ': no shift'); return; }
    todays.forEach(function(s){
      var w = s.worker_id ? workerById(s.worker_id) : null;
      out.push(fmtDate(d) + ': ' + fmtRange(s.start_t, s.end_t) + (s.type === 'sleepover' ? ' (sleepover)' : '') + ' \u2013 ' + (w ? firstName(w.name) : 'worker to be confirmed'));
    });
  });
  var who = c.contact_name ? firstName(c.contact_name) : firstName(c.name);
  return 'Hi ' + who + ', here is ' + firstName(c.name) + '\u2019s support roster for ' + fmtDate(from) + ' \u2013 ' + fmtDate(to) + ':\n\n' + out.join('\n') + '\n\nIf anything needs to change, please let the office know.\n\nAstar Health Service';
}
function copyText(txt, btn){
  function done(){ if (btn) { btn.textContent = 'Copied \u2713'; setTimeout(function(){ btn.textContent = 'Copy'; }, 1800); } toast('Copied \u2014 paste it into WhatsApp or a message'); }
  function fallback(){
    var ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('Could not copy \u2014 long-press the text to select it', true); }
    document.body.removeChild(ta);
  }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done)["catch"](fallback);
  else fallback();
}
function waHref(phone, msg){
  var digits = (phone || '').replace(/\D/g, '');
  if (digits.length === 10 && digits.charAt(0) === '0') digits = '61' + digits.slice(1); // 04xx xxx xxx -> 614xx
  return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(msg);
}
function sendRosterClients(body, from, to){
  var clients = state.data.clients.filter(function(c){
    return c.active !== false && state.data.shifts.some(function(s){ return s.client_id === c.id && s.date >= from && s.date <= to; });
  });
  body.appendChild(el('p', { 'class': 't-mut', style: 'font-size:14px;margin-bottom:14px' },
    'Each client (or their family / coordinator) gets who is coming and when for ' + fmtDate(from) + ' \u2013 ' + fmtDate(to) + '. Copy it into WhatsApp or any message, or open WhatsApp / email straight from here.'));
  if (!clients.length) body.appendChild(el('div', { 'class': 'notice' }, 'No shifts in this range yet.'));
  clients.forEach(function(c){
    var msg = clientRosterMsg(c, from, to);
    var n = state.data.shifts.filter(function(s){ return s.client_id === c.id && s.date >= from && s.date <= to; }).length;
    var contact = (c.contact_name || c.contact_phone || c.contact_email)
      ? [c.contact_name, c.contact_phone, c.contact_email].filter(Boolean).join(' \u00b7 ')
      : 'No contact saved \u2014 Team \u2192 Edit client to add one (WhatsApp still opens so you can pick the person)';
    body.appendChild(el('div', { 'class': 'card card-pad', style: 'margin-bottom:10px;padding:14px 16px;border-left:4px solid ' + c.colour }, [
      el('div', { style: 'display:flex;align-items:center;gap:10px;margin-bottom:8px' }, [
        el('span', { 'class': 'avatar', style: 'background:' + c.colour }, initials(c.name)),
        el('div', { style: 'flex:1;min-width:0' }, [ el('b', null, c.name), el('div', { 'class': 't-cap' }, n + ' shift' + (n === 1 ? '' : 's') + ' \u00b7 ' + contact) ])
      ]),
      el('div', { 'class': 'notice', style: 'white-space:pre-wrap;font-size:12.5px;max-height:140px;overflow:auto;overscroll-behavior:contain' }, msg),
      el('div', { style: 'display:flex;gap:8px;margin-top:10px;flex-wrap:wrap' }, [
        el('button', { 'class': 'btn btn-sm btn-pri', onclick: function(e){ copyText(msg, e.currentTarget); } }, 'Copy'),
        el('a', { 'class': 'btn btn-sm btn-sec', href: waHref(c.contact_phone, msg), target: '_blank', rel: 'noopener', style: 'text-decoration:none' }, 'WhatsApp'),
        el('a', { 'class': 'btn btn-sm btn-sec', href: 'mailto:' + encodeURIComponent(c.contact_email || '') + '?subject=' + encodeURIComponent(firstName(c.name) + '\u2019s roster ' + fmtDM(from) + ' \u2013 ' + fmtDM(to)) + '&body=' + encodeURIComponent(msg), target: '_blank', style: 'text-decoration:none' }, 'Email')
      ])
    ]));
  });
}
function openSendRoster(mode){
  mode = mode || 'workers';
  var days = rosterDays();
  var from = days[0], to = days[days.length - 1];
  var perWorker = {};
  state.data.shifts.forEach(function(s){
    if (s.date < from || s.date > to || !s.worker_id) return;
    (perWorker[s.worker_id] = perWorker[s.worker_id] || []).push(s);
  });
  var body = el('div', { 'class': 'modal-body' });
  body.appendChild(el('div', { 'class': 'seg', style: 'margin-bottom:14px' }, [
    el('button', { 'class': mode === 'workers' ? 'on' : '', onclick: function(){ closeModal(); openSendRoster('workers'); } }, 'Workers'),
    el('button', { 'class': mode === 'clients' ? 'on' : '', onclick: function(){ closeModal(); openSendRoster('clients'); } }, 'Clients & families')
  ]));
  if (mode === 'clients') { sendRosterClients(body, from, to); }
  else {
  body.appendChild(el('p', { 'class': 't-mut', style: 'font-size:14px;margin-bottom:14px' },
    'Each worker gets their own shifts for ' + fmtDate(from) + ' – ' + fmtDate(to) + ' as an in-app message, an email, or both.'));
  var workers = state.data.workers.filter(function(w){ return !w.is_admin && w.active && perWorker[w.id]; });
  if (!workers.length) body.appendChild(el('div', { 'class': 'notice' }, 'No assigned shifts in this range yet.'));
  workers.forEach(function(w){
    var lines = perWorker[w.id].sort(function(a,b){ return a.date === b.date ? tMin(a.start_t) - tMin(b.start_t) : (a.date < b.date ? -1 : 1); })
      .map(function(s){ var c = clientById(s.client_id); return fmtDate(s.date) + ': ' + (c ? c.name : '') + ' ' + fmtRange(s.start_t, s.end_t) + (s.type === 'sleepover' ? ' (sleepover)' : ''); });
    var msg = '\uD83D\uDEA8 Hi ' + firstName(w.name) + ', here is your roster for ' + fmtDate(from) + ' – ' + fmtDate(to) + ':\n\n' + lines.join('\n') + '\n\nPls confirm';
    body.appendChild(el('div', { 'class': 'card card-pad', style: 'margin-bottom:10px;padding:14px 16px' }, [
      el('div', { style: 'display:flex;align-items:center;gap:10px;margin-bottom:8px' }, [
        el('span', { 'class': 'avatar', style: 'background:' + w.colour }, initials(w.name)),
        el('div', { style: 'flex:1' }, [ el('b', null, w.name), el('div', { 'class': 't-cap' }, perWorker[w.id].length + ' shift' + (perWorker[w.id].length === 1 ? '' : 's')) ])
      ]),
      el('div', { 'class': 'notice', style: 'white-space:pre-wrap;font-size:12.5px;max-height:120px;overflow:auto;overscroll-behavior:contain' }, msg),
      el('div', { style: 'display:flex;gap:8px;margin-top:10px' }, [
        el('button', { 'class': 'btn btn-sm btn-pri', onclick: function(e){
          var b = e.currentTarget;
          sbIns('ac_reminders', [{ shift_id: null, worker_id: w.id, sent_by: 'Office', message: msg, emailed: false }])
            .then(function(){
              sendPush([w.id], 'Your roster is ready', 'Roster for ' + fmtDate(from) + ' – ' + fmtDate(to) + ' — open Astar Care to see your shifts.');
              b.textContent = 'Sent ✓'; b.disabled = true; toast('Roster sent to ' + w.name); refresh();
            })
            ["catch"](function(err){ toast(err.message, true); });
        } }, 'Send in-app'),
        el('button', { 'class': 'btn btn-sm btn-sec', onclick: function(e){ copyText(msg, e.currentTarget); } }, 'Copy'),
        el('a', { 'class': 'btn btn-sm btn-sec', href: 'mailto:' + encodeURIComponent(w.email) + '?subject=' + encodeURIComponent('Your roster ' + fmtDM(from) + ' – ' + fmtDM(to)) + '&body=' + encodeURIComponent(msg), target: '_blank', style: 'text-decoration:none' }, 'Email')
      ])
    ]));
  });
  }
  var m = el('div', { 'class': 'modal', style: 'max-width:520px' }, [
    el('div', { 'class': 'sheet-grab' }),
    el('div', { 'class': 'modal-head' }, [
      el('div', { 'class': 't-title' }, 'Send roster'),
      el('button', { 'class': 'iconbtn', 'aria-label': 'Close', onclick: closeModal }, svgIcon(IC.x))
    ]),
    body
  ]);
  openModal(m);
}

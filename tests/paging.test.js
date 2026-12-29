/* The paged loader (sbSelAll) runs during the app's very first data load, which starts at boot
   BEFORE the later parts of the page have run. It must therefore work with nothing but sbSel
   available. On 28 Dec 2026 it read its page size from a variable assigned later in the file,
   so the first load asked the server for "limit=undefined" and came back empty: workers opened
   the app and saw no shifts. Run: node tests/paging.test.js */
var fs = require('fs'), path = require('path'), vm = require('vm');
var parts = path.join(__dirname, '..', 'parts');
var src = fs.readdirSync(parts).filter(function(f){ return /\.js$/.test(f); })
  .map(function(f){ return fs.readFileSync(path.join(parts, f), 'utf8'); }).join('\n');
var m = src.match(/function sbSelAll\(table, query\)\{[\s\S]*?\n\}/);
var fails = 0;
function check(name, ok){ console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; }
check('sbSelAll is defined once', !!m && src.split('function sbSelAll(').length === 2);

function run(total){
  var rows = []; for (var i = 0; i < total; i++) rows.push({ id: i });
  var urls = [];
  var ctx = { sbSel: function(table, q){
    urls.push(q);
    var lim = Number((q.match(/limit=([^&]*)/) || [])[1]), off = Number((q.match(/offset=([^&]*)/) || [])[1]);
    // the server answers an unreadable limit with no rows, and never returns more than 1,000
    return Promise.resolve(isNaN(lim) ? [] : rows.slice(off, off + Math.min(lim, 1000)));
  } };
  // only sbSel exists: this is the state of the page when the first load starts
  vm.runInNewContext(m[0] + '\nthis.out = sbSelAll("ac_shifts", "select=*");', ctx);
  return ctx.out.then(function(all){ return { all: all, urls: urls }; });
}
var cases = [0, 140, 1000, 2350];
cases.reduce(function(p, n){
  return p.then(function(){ return run(n); }).then(function(r){
    check(n + ' rows: all loaded', r.all.length === n);
    check(n + ' rows: every request asks for limit=1000', r.urls.every(function(u){ return /[?&]limit=1000(&|$)/.test(u); }));
    check(n + ' rows: ' + (Math.floor(n / 1000) + 1) + ' request(s)', r.urls.length === Math.floor(n / 1000) + 1);
  }, function(e){ check(n + ' rows: runs with only sbSel available (' + e.message + ')', false); });
}, Promise.resolve()).then(function(){
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
});

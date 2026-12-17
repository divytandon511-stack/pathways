const SITE = 'https://pathways-career-studio.onrender.com/';
const TO = 'divytandon511@gmail.com';

function install() {
  const old = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'checkPathways');
  ScriptApp.newTrigger('checkPathways').timeBased().everyMinutes(30).create();
  old.forEach(t => ScriptApp.deleteTrigger(t));
  console.log('Scheduled every 30 minutes');
  checkPathways();
  if (!old.length) testAlerts();
}

function probe_() {
  try {
    const r = UrlFetchApp.fetch(SITE + '?availability=' + Date.now(), {muteHttpExceptions:true, followRedirects:false});
    if (r.getResponseCode() !== 200) return 'HTTP ' + r.getResponseCode();
    const html = r.getContentText();
    return html.includes('<title>Pathways') && html.includes('id="root"') ? '' : 'Unexpected page';
  } catch (e) { return 'Connection failed'; }
}

function checkPathways() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const store = PropertiesService.getScriptProperties();
    const start = Date.now();
    let problem = probe_();
    if (problem) {
      Utilities.sleep(Math.max(5000, 65000 - (Date.now() - start)));
      problem = probe_();
    }
    const prior = Number(store.getProperty('incident') || 0);
    const next = update_(prior, problem, start, false);
    store.setProperties({incident:String(next), lastCheck:new Date().toISOString()});
    console.log(problem || 'Pathways homepage OK');
    if (!problem) checkService_(store, start);
  } finally { lock.releaseLock(); }
}

function update_(prior, problem, start, test) {
  if (Boolean(prior) === Boolean(problem)) return prior;
  const id = prior || start;
  const state = problem ? 'DOWN' : 'BACK ONLINE';
  const message = problem ? 'Homepage failed both checks. Last result: ' + problem : 'Homepage responded normally again. Time since first failed check: ' + Math.round((Date.now()-id)/60000) + ' minutes.';
  MailApp.sendEmail(TO, (test ? '[TEST] ' : '') + 'Pathways ' + state + ' #' + id,
    (test ? 'Simulation only. No live outage.\n' : '') + message + '\n' + SITE + '\n' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd MMM yyyy HH:mm') + ' IST');
  return problem ? id : 0;
}

function testAlerts() {
  let state = 0;
  const start = Date.now() - 1800000;
  for (const result of ['Simulated HTTP 503','Simulated HTTP 503','','']) {
    state = update_(state, result, start, true);
  }
  console.log('Test incident ' + start);
}

function checkService_(store, start, simulation) {
  const prior = Number(store.getProperty('serviceIncident') || 0);
  if (!prior && start - Number(store.getProperty('serviceAt') || 0) < 3300000) return;
  function healthy() {
    try {
      const r = simulation ? simulation() : UrlFetchApp.fetch(SITE + 'service-check', {muteHttpExceptions:true, followRedirects:false});
      return r.getResponseCode() === 200 && r.getContentText().trim() === 'OK';
    } catch (e) { return false; }
  }
  let ok = healthy();
  if (!ok) { if (!simulation) Utilities.sleep(15000); ok = healthy(); }
  if (ok === Boolean(prior)) {
    MailApp.sendEmail(TO, (simulation ? '[TEST] ' : '') + 'Pathways service ' + (ok ? 'recovered' : 'needs attention') + ' #' + (prior || start),
      simulation ? (ok ? 'Simulation only. Backend and database checks recovered.' : 'Simulation only. Two backend checks returned HTTP 503 for a simulated database failure. The live site and school records were untouched.') :
      ok ? 'The service check is healthy again.' : 'The homepage loaded but two service checks failed. Check database availability, recent server errors, slow requests and unconfirmed mail in Render logs.');
  }
  store.setProperties({serviceAt:String(start), serviceIncident:String(ok ? 0 : prior || start)});
  console.log(ok ? 'Service check OK' : 'Service check failed');
}

function verifyMonitor() {
  const last = Date.parse(PropertiesService.getScriptProperties().getProperty('lastCheck'));
  if (!last || Date.now() - last > 5400000) MailApp.sendEmail(TO, 'Pathways monitoring gap', 'No completed homepage check in the last 90 minutes. Check Apps Script executions and quotas.');
  else console.log('Monitor heartbeat OK');
}

function enableWatchdog() {
  const old = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'verifyMonitor');
  if (!old.length) ScriptApp.newTrigger('verifyMonitor').timeBased().everyHours(6).create();
  verifyMonitor();
}

function testServiceAlerts() {
  const data = {};
  const store = {getProperty:k=>data[k], setProperties:p=>Object.assign(data,p)};
  const start = Date.now();
  for (const status of [503,503,200,200]) {
    checkService_(store, start, () => ({getResponseCode:()=>status, getContentText:()=>'OK'}));
  }
  console.log('Simulated service incident ' + start);
}

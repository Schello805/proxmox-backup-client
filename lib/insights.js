'use strict';

function checkLine(check, line) {
  if (/Duplicate (directory|object) found in destination - ignoring\s*$/i.test(line))
    check.duplicates = (check.duplicates || 0) + 1;
  const match = line.trim().match(/: (\d+) (files missing|matching files|differences found|errors while checking)$/);
  if (match) check[{'files missing':'missing','matching files':'matching','differences found':'differences','errors while checking':'errors'}[match[2]]] = Number(match[1]);
}

function sample(previous, reading) {
  const day = reading.checkedAt.slice(0,10);
  const points = previous?.total === reading.total && Array.isArray(previous.samples) ? previous.samples : [];
  return [...points.filter(point => point.day < day), {day, used:reading.used}].slice(-90);
}

function forecast(reading, limit) {
  const points = reading.samples || [];
  if (reading.error || reading.stale || points.length < 7 || reading.usedPercent >= limit) return null;
  const days = (Date.parse(points.at(-1).day)-Date.parse(points[0].day))/86400000;
  const growth = (reading.used-points[0].used)/days;
  if (!(days >= 6 && growth > 0)) return null;
  return Math.ceil((reading.total*limit/100-reading.used)/growth);
}

function statistics(entries) {
  const runs = entries.filter(row => !row.verificationOnly && ['success','failed','interrupted'].includes(row.status));
  const ok = runs.filter(row => row.status==='success');
  const times = ok.map(row=>row.durationSeconds ?? (Date.parse(row.endedAt)-Date.parse(row.startedAt))/1000).filter(n=>Number.isFinite(n)&&n>0);
  return {runs:runs.length, successes:ok.length, average:times.length ? Math.round(times.reduce((a,b)=>a+b,0)/times.length) : null};
}
module.exports={checkLine,sample,forecast,statistics};

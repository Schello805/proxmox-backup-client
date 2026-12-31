const number = value => value.toLocaleString('de-DE');
const status = {running:'Läuft',queued:'Wartet',failed:'Fehlgeschlagen',interrupted:'Unterbrochen',cancelled:'Abgebrochen',cancelling:'Abbruch läuft',skipped:'Übersprungen',success:'Übertragen',idle:'Noch kein Lauf'};
const failed = job => ['failed','interrupted'].includes(job.status) || job.verification==='failed';

export function driveDetails(job) {
  if (!job.verification) return '';
  return (job.results||[]).map(result=>{
    const v=result.verification;
    if(!v)return '';
    const parts=[result.name];
    if(result.status==='success') parts.push(result.bytes!=null ? number(Math.round(result.bytes/1073741824*100)/100)+' GiB übertragen':'Übertragung abgeschlossen');
    if(v.matching!=null)parts.push(number(v.matching)+' Dateien bestätigt');
    if(v.missing)parts.push(number(v.missing)+' Dateien nicht gefunden');
    else if(v.differences)parts.push(number(v.differences)+' Abweichungen');
    if(v.duplicates)parts.push(number(v.duplicates)+' Dubletten gemeldet. Gleichnamige Ordner in Drive prüfen und den Zielvergleich wiederholen.');
    return parts.join(' · ');
  }).filter(Boolean).join(' | ');
}

export function renderInsights({view,document:doc},snapshot,n,date,scheduleText){
  const root=document.querySelector('#reportBody'), attention=document.querySelector('#attention');
  const {jobs,external,analysis}=view;
  const {sources,locations,datasets}=doc.data;
  const link=(text,href)=>{const a=n('a',text);a.href=href;return a;};
  const confirmedJob=j=>j.configured&&j.lastSuccess&&j.status==='success'&&j.verification==='success';
  const problems=jobs.filter(failed);
  const overdue=snapshot.folders.filter(f=>f.health?.message&&!problems.some(j=>j.sourceId===f.id));
  const critical=view.catalogTargets.filter(t=>snapshot.capacities?.[t.appTargetId]?.warning);
  const issues=[...jobs.filter(j=>j.restoreTest?.ok===false).map(j=>j.name+' · Wiederherstellungstest fehlgeschlagen'),...problems.map(j=>j.name+' → '+j.target+' · '+(j.verification==='failed'?'Zielprüfung fehlgeschlagen':status[j.status])),
    ...overdue.map(f=>f.name+' · '+f.health.message),...critical.map(t=>t.name+' · Speichergrenze erreicht')];
  attention.hidden=!issues.length;
  attention.replaceChildren();
  if(issues.length){
    attention.append(n('strong',issues[0]),link(issues.length>1?'Alle Hinweise ('+issues.length+')':'Details ansehen','#insights'));
    if(problems.some(j=>j.engine==='gdrive'))attention.append(n('small',driveDetails(snapshot.drive)));
  }
  if(root.contains(document.activeElement)&&document.activeElement.matches('select,input'))return;
  const body=document.createDocumentFragment();
  function section(title,hint){
    const box=n('section',undefined,'panel report-panel');
    box.append(n('h2',title),n('p',hint,'hint'));body.append(box);return box;
  }
  function row(box,title,description,...actions){
    const line=n('div',undefined,'report-row'),info=n('div');
    info.append(n('strong',title),n('small',description));line.append(info,...actions);box.append(line);
  }
  const metrics=n('div',undefined,'report-metrics');
  for(const [count,label] of [[jobs.filter(confirmedJob).length,'Letzte Prüfung erfolgreich'],[issues.length,'Handlungsbedarf'],[external.filter(p=>p.implementation==='external').length,'Extern · ungeprüft'],[external.filter(p=>p.implementation==='planned').length,'Nur geplant']]){
    const card=n('div');card.append(n('strong',String(count)),n('small',label));metrics.append(card);
  }
  body.append(metrics);
  if(issues.length){
    const box=section('Handlungsbedarf','Zielprüfung und Wiederherstellung sind getrennte Nachweise.');
    for(const text of issues)row(box,text,'',link('Aufträge','#jobs'));
    if(problems.some(j=>j.engine==='gdrive')){
      const verify=n('button','Drive erneut prüfen','secondary');
      const original=document.querySelector('#overviewDriveVerify');
      verify.disabled=original.disabled;verify.onclick=()=>{location.hash='jobs';original.click();};
      row(box,'Google Drive',driveDetails(snapshot.drive)||snapshot.drive.message,verify,link('Protokoll','#logs'));
    }
  }
  const paths=section('Daten nach Gerät','Teile einer Aufteilung bilden gemeinsam einen Sicherungsweg. Mehrere Ziele auf demselben Gerät teilen das Ausfallrisiko. Prüfungen betreffen den jeweils konfigurierten Umfang. Medienvielfalt und räumliche Trennung separat prüfen.');
  const device=id=>sources.find(d=>d.id===id);
  const location=id=>locations.find(l=>l.id===id)?.name;
  const sourcesList=view.catalogSources.filter(s=>!snapshot.config.sources.some(c=>c.id===s.appSourceId&&c.parentId));
  for(const s of sourcesList){
    const ids=s.datasetIds||[s.datasetId];
    const records=datasets.filter(d=>ids.includes(d.id));
    const origin=device(s.deviceId)||device(records[0]?.source_id);
    const actual=jobs.filter(j=>s.appSourceId&&(j.rootId===s.appSourceId||j.sourceIds?.includes(s.appSourceId)));
    const plans=external.filter(p=>s.plans.includes(p.planId));
    const routes=actual.map(j=>{
      const dest=view.catalogTargets.find(t=>t.appTargetId===j.targetId);
      const targetDevice=device(dest?.deviceId);
      const risk=targetDevice && origin && (targetDevice.id===origin.id?'gleiches Gerät':origin.location_id&&origin.location_id===targetDevice.location_id?'gleicher Standort':'');
      return [j.rootId&&j.rootId!==j.sourceId?'Teil auf '+j.target:j.target,targetDevice?.name,location(targetDevice?.location_id),risk, j.engine==='gdrive'&&snapshot.drive.verificationOnly?'Nur Zielvergleich':status[j.status],confirmedJob(j)?'Prüfung erfolgreich':j.verification==='failed'?'Prüfung fehlgeschlagen':'Prüfung offen'].filter(Boolean).join(' · ');
    });
    for(const p of plans.filter(p=>p.implementation!=='app'||!p.executionReady))routes.push(p.target+' · '+(p.implementation==='external'?'extern · ungeprüft':p.implementation==='app'?'Zuordnung offen':'geplant'));
    const confirmed=actual.filter(confirmedJob);
    const complete=confirmed.filter(j=>!j.rootId||j.rootId===j.sourceId);
    const parts=actual.filter(j=>j.rootId&&j.rootId!==j.sourceId);
    const partition=parts.length>0&&parts.every(j=>confirmed.includes(j));
    const pathsCount=complete.length+Number(partition);
    const machines=new Set(confirmed.map(j=>view.catalogTargets.find(t=>t.appTargetId===j.targetId)?.deviceId).filter(Boolean));
    const fullDevices=complete.map(j=>view.catalogTargets.find(t=>t.appTargetId===j.targetId)?.deviceId).filter(Boolean);
    const sites=new Set([origin?.location_id,...fullDevices.map(id=>device(id)?.location_id)].filter(Boolean));
    const assessment=[pathsCount+' zuletzt bestätigte Sicherungswege',parts.length?(partition?'Aufteilung vollständig bestätigt':'Aufteilung unbestätigt'):'',machines.size>0&&machines.size<confirmed.length?'Unabhängigkeit der Ziele prüfen':'',pathsCount<2?'Weitere vollständige Kopie prüfen':'',sites.size<2?'Getrennter Standort nicht belegt':'Standorte auf gemeinsame Risiken prüfen'];
    if(routes.length)routes.push(assessment.filter(Boolean).join(' · '));
    const title=[origin?.name||'Gerät offen',records.map(d=>d.name).join(', ')||s.name].join(' → ');
    row(paths,title,[s.path,...routes].filter(Boolean).join('\n')+(routes.length?'':'\nKein Sicherungsweg'),...plans.map(p=>link(p.name,p.edit)),...(!plans.length&&records.length?[link('Plan anlegen','#strategy/new/'+records[0].id)]:[]));
  }
  const windows=section('Netzwerk & Termine',date(view.days[0].start)+' bis '+date(view.days.at(-1).end)+' · Schätzung aus bekannten Laufzeiten und eingetragenen Raten.');
  windows.append(link('Zeitplan öffnen','#schedule'));
  for(const w of analysis.warnings.slice(0,12))row(windows,(w.jobs||[]).join(' + '),[w.start&&date(w.start),w.message].filter(Boolean).join(' · '));
  if(!analysis.warnings.length)windows.append(n('p','Keine Überschneidung in den ausgewerteten Zeitfenstern.'));
  windows.append(n('small',analysis.unknownDuration.length+' Laufzeiten offen · '+analysis.unassignedNetworks+' ohne Netzwerkzuordnung'));
  for(const net of analysis.networks)row(windows,net.name,net.peakMiB+' MiB/s Spitze · '+(net.capacityMiB||'–')+' MiB/s Kapazität'+(net.incomplete?' · Schätzung unvollständig':''));
  const storage=section('Speicherentwicklung','Lineare Schätzung bis zur PBS-Warngrenze aus mindestens sieben Messtagen. Änderungen der Gesamtkapazität starten eine neue Messreihe.');
  for(const t of view.catalogTargets){
    const r=snapshot.capacities?.[t.appTargetId];if(!r?.total){row(storage,t.name,'Keine Speicherwerte verfügbar',link('Ziele','#targets'));continue;}
    row(storage,t.name,number(r.usedPercent??100*r.used/r.total)+' % belegt · '+(r.error|| (r.stale?'Messung veraltet':r.warning?'Warngrenze erreicht':r.forecastDays?'Warngrenze in ca. '+r.forecastDays+' Tagen':t.appTargetId==='gdrive'?'Kontoweite Quote':'Noch kein belastbarer Wachstumstrend')),link('Ziele','#targets'));
  }
  const history=section('Läufe & Wiederherstellung','Bis zu zehn gespeicherte Läufe je Auftrag. Reine Prüfungen zählen nicht zur Laufzeit. Vor dem Überschreiben von Originalen zuerst in einen separaten Ordner wiederherstellen und Dateien öffnen.');
  for(const j of jobs){
    const stats=j.stats;
    const source=snapshot.config.sources.find(s=>s.id===j.sourceId);
    const details=[j.restoreTest?'Manueller Test '+date(j.restoreTest.at)+' · '+(j.restoreTest.ok?'erfolgreich':'fehlgeschlagen')+' · '+j.restoreTest.snapshot:source?'Kein Wiederherstellungstest dokumentiert':'',scheduleText(j.schedule),j.nextAt&&'Nächster Start '+date(j.nextAt),j.lastSuccess?'Letzter Erfolg '+date(j.lastSuccess):'Kein Erfolg dokumentiert',stats?.runs&&stats.successes+'/'+stats.runs+' erfolgreich',stats?.average&&'Ø '+Math.ceil(stats.average/60)+' min',source?'PBS · host/'+source.id+' · qnap-'+source.id+'.pxar.didx':snapshot.drive.settings.remote+':'+snapshot.drive.settings.folder].filter(Boolean);
    row(history,j.name+' → '+j.target,details.join(' · '),...(source?[link('Verlauf','#jobs/'+source.id+'/history'),link('Wiederherstellung','#jobs/'+source.id+'/restore')]:[link('Protokoll','#logs')]));
  }
  for(const p of external.filter(p=>p.implementation==='external')){
    const group=doc.data.plans.find(item=>item.id===p.planId)?.pbs_group;
    const cache=p.evidence;
    const evidence=group && (group+' · '+(!cache?'PBS-Ziel zuordnen':cache.error||!cache.checkedAt?'PBS-Bestand aktualisieren':(cache.time?'Snapshot '+date(cache.time):'Kein Snapshot im abgerufenen Bestand')+' · Stand '+date(cache.checkedAt)));
    row(history,p.name+' · externer Lauf ungeprüft',[p.executor,p.source+' → '+p.target,scheduleText(p.schedule),evidence].filter(Boolean).join(' · '),link('Plan',p.edit));
  }
  history.append(n('small','Stand '+date(view.now)+' · '+view.timezone+' · Zugangsdaten separat aufbewahren.'));
  root.replaceChildren(body);
  document.querySelector('#printRecovery').onclick=()=>window.print();
}

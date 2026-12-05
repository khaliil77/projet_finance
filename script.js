let compte = null; // {txc, txd, base, jb, ops:[{dop,dv,amount,label}]}
const $=id=>document.getElementById(id);
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('.tabs button').forEach(x=>x.classList.remove('on'));
  document.querySelectorAll('.panel').forEach(x=>x.classList.remove('on'));
  b.classList.add('on'); $('p-'+b.dataset.p).classList.add('on');
});
function toDate(s){return new Date(s+'T00:00:00')}
function addDays(d,n){const r=new Date(d);r.setDate(r.getDate()+n);return r}
function fmtD(d){return d.toISOString().slice(0,10)}
function fmt(n){return (Math.round(n*1000)/1000).toFixed(3)}

/* ---------- Persistance (sans serveur), via le capability db de l'artefact ---------- */
let dbRef=null;
function serializeCompte(c){
  return {txc:c.txc,txd:c.txd,base:c.base,jb:c.jb,
    ops:c.ops.map(o=>({dop:fmtD(o.dop),dv:fmtD(o.dv),amount:o.amount,label:o.label}))};
}
function deserializeCompte(o){
  return {txc:o.txc,txd:o.txd,base:o.base,jb:o.jb,
    ops:o.ops.map(x=>({dop:toDate(x.dop),dv:toDate(x.dv),amount:x.amount,label:x.label}))};
}
function dbStatus(msg){ const e=$('dbStatus'); if(e) e.textContent=msg; }
async function initDb(){
  try{
    const user = await claude.use('user');
    if(!user){dbStatus('Sans compte Claude : rien n\u2019est sauvegardé, tout disparaît à la fermeture.');return}
    const uid = await user.id();
    const db = uid? await claude.use('db') : null;
    if(!uid||!db){dbStatus('Sauvegarde indisponible ici — les données restent seulement dans cette page.');return}
    dbRef = db.doc('data/users/'+uid+'/compte_courant');
    const snap = await Promise.race([dbRef.get(), new Promise((_,rej)=>setTimeout(()=>rej('timeout'),10000))]);
    if(snap && snap.exists){
      compte = deserializeCompte(snap.data());
      renderStatus(); renderTable();
      document.querySelector('[data-p="releve"]').click();
      dbStatus('Compte restauré automatiquement.');
    } else {
      dbStatus('Sauvegarde automatique activée — vos données reviendront à la prochaine visite.');
    }
  }catch(e){ dbStatus('Sauvegarde indisponible pour le moment.'); }
}
function saveState(){
  if(!compte||!dbRef) return;
  dbRef.set(serializeCompte(compte)).then(()=>dbStatus('Sauvegardé automatiquement.'))
    .catch(()=>dbStatus('Échec de la sauvegarde — vos données restent affichées ici.'));
}

function initCompte(){
  const dop=$('dop0').value, s0=parseFloat($('solde0').value||0);
  if(!dop){alert("Donnez une date d'ouverture.");return}
  compte={
    txc:parseFloat($('txc').value||0), txd:parseFloat($('txd').value||0),
    base:parseInt($('base').value), jb:parseInt($('jbanque').value||0),
    ops:[{dop:toDate(dop),dv:toDate(dop),amount:s0,label:'Solde initial'}]
  };
  renderStatus(); renderTable(); saveState();
  document.querySelector('[data-p="ops"]').click();
}
function ajouterOp(){
  if(!compte){alert("Initialisez d'abord le compte.");return}
  const dop=$('dopOp').value, m=parseFloat($('montantOp').value||0);
  if(!dop||!m){alert('Date et montant requis.');return}
  const sens=document.querySelector('input[name=sens]:checked').value;
  const signe=sens==='D'?1:-1;
  const dv=addDays(toDate(dop), signe*compte.jb);
  compte.ops.push({dop:toDate(dop),dv,amount:signe*Math.abs(m),label:sens==='D'?'Dépôt':'Retrait'});
  $('montantOp').value=''; renderTable(); renderStatus(); saveState();
}
function computeLadder(closingDate){
  const sorted=[...compte.ops].sort((a,b)=>a.dv-b.dv);
  let bal=0, rows=[], totIC=0, totID=0;
  sorted.forEach((o,i)=>{
    bal+=o.amount;
    const next = i+1<sorted.length? sorted[i+1].dv : closingDate;
    const nj = Math.round((next-o.dv)/86400000);
    const tx = bal>=0? compte.txc : compte.txd;
    const N = Math.abs(bal)*Math.max(nj,0);
    const I = N*tx/(compte.base*100);
    if(bal>=0) totIC+=I; else totID+=I;
    rows.push({...o,bal,nj:Math.max(nj,0),tx,N,I});
  });
  return {rows,bal,totIC,totID};
}
function renderTable(closedRow){
  const closing = $('dateCloture').value? toDate($('dateCloture').value) : (compte.ops.at(-1).dv);
  const {rows} = computeLadder(closing);
  const tb=document.querySelector('#tbl tbody'); tb.innerHTML='';
  rows.forEach(r=>{
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>${r.label}</td><td>${fmtD(r.dop)}</td><td>${fmtD(r.dv)}</td>
      <td class="D">${r.amount<0?fmt(-r.amount):''}</td><td class="C">${r.amount>0?fmt(r.amount):''}</td>
      <td class="${r.bal<0?'D':'C'}">${fmt(r.bal)} ${r.bal<0?'D':'C'}</td>
      <td>${r.nj}</td><td>${fmt(r.tx)}</td><td>${fmt(r.N)}</td><td>${fmt(r.I)}</td>`;
    tb.appendChild(tr);
  });
  if(closedRow) tb.appendChild(closedRow);
  updatePreview(rows,closedRow);
}
function updatePreview(rows,closedRow){
  let lines=['Source;Dop;Dv;Débit;Crédit;Solde;Nj;Tx%;N;I'];
  rows.forEach(r=>lines.push(`${r.label};${fmtD(r.dop)};${fmtD(r.dv)};${r.amount<0?fmt(-r.amount):''};${r.amount>0?fmt(r.amount):''};${fmt(r.bal)}${r.bal<0?'D':'C'};${r.nj};${fmt(r.tx)};${fmt(r.N)};${fmt(r.I)}`));
  if(closedRow) lines.push(closedRow.dataset.line);
  $('preview').textContent=lines.join('\n');
  window.__lastExport=lines.join('\n');
}
function cloturer(){
  if(!compte){alert("Initialisez d'abord le compte.");return}
  const dc=$('dateCloture').value;
  if(!dc){alert('Donnez une date de clôture.');return}
  const closing=toDate(dc);
  const {rows,bal,totIC,totID} = computeLadder(closing);
  const net = totIC-totID;
  compte.ops.push({dop:closing,dv:closing,amount:net,label:'Capitalisation des intérêts'});
  const tb=document.querySelector('#tbl tbody'); tb.innerHTML='';
  rows.forEach(r=>{
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>${r.label}</td><td>${fmtD(r.dop)}</td><td>${fmtD(r.dv)}</td>
      <td class="D">${r.amount<0?fmt(-r.amount):''}</td><td class="C">${r.amount>0?fmt(r.amount):''}</td>
      <td class="${r.bal<0?'D':'C'}">${fmt(r.bal)} ${r.bal<0?'D':'C'}</td>
      <td>${r.nj}</td><td>${fmt(r.tx)}</td><td>${fmt(r.N)}</td><td>${fmt(r.I)}</td>`;
    tb.appendChild(tr);
  });
  const trCap=document.createElement('tr'); trCap.className='cap';
  const finalBal=bal+net;
  trCap.innerHTML=`<td>Capitalisation (clôture)</td><td>${fmtD(closing)}</td><td>${fmtD(closing)}</td>
    <td class="D">${net<0?fmt(-net):''}</td><td class="C">${net>0?fmt(net):''}</td>
    <td class="${finalBal<0?'D':'C'}">${fmt(finalBal)} ${finalBal<0?'D':'C'}</td><td>—</td><td>—</td><td>—</td><td>IC=${fmt(totIC)} / ID=${fmt(totID)}</td>`;
  trCap.dataset.line=`Capitalisation;${fmtD(closing)};${fmtD(closing)};${net<0?fmt(-net):''};${net>0?fmt(net):''};${fmt(finalBal)}${finalBal<0?'D':'C'};;;;IC=${fmt(totIC)}/ID=${fmt(totID)}`;
  document.querySelector('#tbl tbody').appendChild(trCap);
  updatePreview(rows,trCap);
  renderStatus(finalBal); saveState();
  document.querySelector('[data-p="releve"]').click();
}
function renderStatus(overrideBal){
  if(!compte){return}
  const closing = $('dateCloture').value? toDate($('dateCloture').value) : compte.ops.at(-1).dv;
  const bal = overrideBal!==undefined? overrideBal : computeLadder(closing).bal;
  $('soldeAff').textContent=fmt(Math.abs(bal));
  const b=$('badgeType'); b.style.display='inline-block';
  b.textContent= bal<0? 'DÉBITEUR' : 'CRÉDITEUR';
  b.className='badge '+(bal<0?'deb':'cred');
  $('tauxAff').textContent= bal<0? `Taux appliqué : ${compte.txd}% (débiteur)` : `Taux appliqué : ${compte.txc}% (créditeur)`;
}
function exporter(){
  const txt=window.__lastExport||'';
  const blob=new Blob([txt],{type:'text/plain'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='releve_compte_courant.txt'; a.click();
}
function calcIsole(){
  const C=parseFloat($('cC').value||0), i=parseFloat($('cI').value||0), base=parseInt($('cBase').value);
  const d1=$('cD1').value, d2=$('cD2').value;
  if(!d1||!d2){$('resCalc').textContent='Donnez les deux dates.';return}
  const n=Math.round((toDate(d2)-toDate(d1))/86400000);
  const I=C*i*n/(base*100);
  $('resCalc').innerHTML=`n = <b>${n} j</b> &nbsp;|&nbsp; Intérêt I = <b>${fmt(I)}</b> &nbsp;|&nbsp; Capital final = <b>${fmt(C+I)}</b>`;
}
initDb();

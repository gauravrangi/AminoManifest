// Progressive enhancement. Directory links, sources and pricing stay available without JS.
(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const tools=byId('index-tools');
  if(!tools)return;
  const query=byId('index-search'),topic=byId('index-topic'),clear=byId('clear-index');
  const buttons=[...tools.querySelectorAll('[data-kind]')];
  const normalize=s=>s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g,'');
  const rows=[...document.querySelectorAll('.peptide-index li')].map(row=>{
    const {type,topics}=row.querySelector('.focus-summary').dataset;
    const ids=topics.split(' ');
    const labels=ids.map(id=>topic.options[Number(id)+1].textContent);
    const text=[row.querySelector('strong').textContent,row.querySelector('.focus-summary').textContent,
      ...labels,...Array.from(row.querySelectorAll('.index-sizes span'),b=>b.textContent)].map(normalize);
    return {row,type,ids,text};
  });
  let kind='all';
  function update(){
    const terms=query.value.trim().toLowerCase().replace(/(\d)\s+(mg|ml)\b/g,'$1$2').split(/\s+/).map(normalize).filter(Boolean);
    let count=0;
    for(const {row,type,ids,text} of rows){
      row.hidden=(kind!=='all' && kind!==type) || (!!topic.value && !ids.includes(topic.value)) ||
        !terms.every(t=>text.some(s=>/^\d+(mg|ml)$/.test(t)?s===t:s.includes(t)));
      if(!row.hidden)count++;
    }
    for(const b of buttons)b.setAttribute('aria-pressed',String(kind===b.dataset.kind));
    byId('no-compounds').hidden=count!==0;
    byId('index-count').textContent=count+' of '+rows.length;
    clear.hidden=kind==='all'&&!topic.value&&!query.value;
  }
  for(const b of buttons)b.onclick=()=>{kind=b.dataset.kind;update()};
  topic.onchange=query.oninput=update;
  clear.onclick=()=>{kind='all';topic.value=query.value='';update();query.focus()};
  query.addEventListener('keydown',e=>{
    if(e.key==='Escape' && query.value){e.preventDefault();query.value='';update()}
  });
  update();
  tools.hidden=false;
  window.addEventListener('pageshow',update);

})();

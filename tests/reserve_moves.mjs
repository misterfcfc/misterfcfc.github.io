import {computeMoves,applyMoves,canPromote} from '../src/game/world/season.js';
function setup(parentRank=0, filialRank=0){
 const st={clubs:{},comps:{},fixtures:[],seasonYear:2026,clubId:99999};
 for(let tier=1;tier<=4;tier++){
  let id=`ESP${tier}`, groups=tier>=3?2:1, gs=[];for(let gi=0;gi<groups;gi++) {let teams=[];for(let k=0;k<12;k++){let x=tier*1000+gi*100+k;teams.push(x);st.clubs[x]={id:x,name:`Club ${x}`,league:id,country:'ESP'}};let carry={};teams.forEach((x,i)=>carry[x]={pts:100-i,pj:38,gf:50,gc:20});gs.push({teams,carry})}
  st.comps[id]={id,kind:'league',done:true,teams:gs.flatMap(g=>g.teams),stages:[{type:'rr',groups:gs}],phases:[],h2h:false};
 }
 const rank=(tier,group,club,pos)=>{let g=st.comps['ESP'+tier].stages[0].groups[group];for(const id of g.teams)g.carry[id].pts=100-g.teams.indexOf(id);g.carry[club].pts=100-pos+0.5};
 const parent=2000,filial=3000;st.clubs[filial].reserve=parent;rank(2,0,parent,parentRank);rank(3,0,filial,filialRank);
 // Añadir ganadores de play-off para completar las plazas habituales
 for(let tier=2;tier<=3;tier++){let L='ESP'+tier;let teams=st.comps[L].teams;st.comps['PO-'+L]={done:true,winners:tier===2?[2005]:[3005,3105],stages:[{seeds:teams.slice(1,6),rounds:[]}]}}
 return {st,parent,filial}
}
function run(name,p,r){let {st,parent,filial}=setup(p,r);console.log(name,'eligible',canPromote(st,filial,2));let ms=computeMoves(st), P=ms.find(m=>m.club===parent),R=ms.find(m=>m.club===filial);console.log(name,P,R,'moves',ms.length);let before={};for(let c of Object.values(st.clubs))before[c.league]=(before[c.league]||0)+1;applyMoves(st,ms);let after={};for(let c of Object.values(st.clubs))if(c.league)after[c.league]=(after[c.league]||0)+1;console.log('counts',before,after);if(JSON.stringify(before)!==JSON.stringify(after))throw Error('counts');return {st,P,R,parent,filial,ms}}
let a=run('ambos ascienden',0,0);if(a.st.clubs[a.parent].league!=='ESP1'||a.st.clubs[a.filial].league!=='ESP2')throw Error('simultaneous');
let b=run('padre se queda',5,0);if(b.st.clubs[b.parent].league!=='ESP2'||b.st.clubs[b.filial].league!=='ESP3')throw Error('parent stays');
let c=run('padre desciende',20,5);if(c.st.clubs[c.parent].league!=='ESP3'||c.st.clubs[c.filial].league!=='ESP4')throw Error('forced drop');
let d=run('padre desciende filial asciende',20,0);if(d.st.clubs[d.parent].league!=='ESP3'||d.st.clubs[d.filial].league!=='ESP4')throw Error('forced drop from promotion');
{
 let {st,parent,filial}=setup(4,0); st.comps['PO-ESP2'].winners=[parent];if(!canPromote(st,filial,2))throw Error('parent playoff winner');let ms=computeMoves(st);if(ms.find(x=>x.club===parent)?.to!=='ESP1'||ms.find(x=>x.club===filial)?.to!=='ESP2')throw Error('playoff promotions');
 st.comps['PO-ESP2'].done=false;st.comps['PO-ESP2'].stages[0].seeds=[parent,2001,2002,2003];if(!canPromote(st,filial,2))throw Error('pending playoff');st.comps['PO-ESP2'].stages[0].seeds=[2001,2002,2003,2004];if(canPromote(st,filial,2))throw Error('outside playoff');
 st.clubs[filial].country='GER';if(canPromote(st,filial,2,true))throw Error('german tier limit');console.log('playoff and limits ok')
}

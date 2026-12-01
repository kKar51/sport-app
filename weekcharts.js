/* Progress charts v22 (variant «Неделя к неделе», 25.11.2026): SVG strings only, no DOM.
   Every chart in a sheet registers its points in `read`: app.js moves the readout line and the guide
   under the finger (scrub). On a card the chart is a picture: no readout, the whole card opens the sheet. */
(function(root){
  'use strict';
  var DAY=864e5,api={read:{}},uid=0;
  function ms(s){ return Date.parse(s+'T00:00:00Z'); }
  function addD(s,n){ return new Date(ms(s)+n*DAY).toISOString().slice(0,10); }
  function monOf(s){ var d=new Date(ms(s)).getUTCDay(); return addD(s,-((d+6)%7)); }
  function dm(s){ return s.slice(8)+'.'+s.slice(5,7); }
  function span(mon){ var e=addD(mon,6); return (mon.slice(5,7)===e.slice(5,7)?mon.slice(8):dm(mon))+'–'+dm(e); }
  var DOW=['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
  function dow(s){ return DOW[new Date(ms(s)).getUTCDay()]; }
  function f1(x){ return (Math.round(x*10)/10).toFixed(1).replace('.',',').replace('-','−'); }
  function sg(x){ var r=Math.round(x*10)/10; return (r>0?'+':'')+f1(r); }
  function lin(a,b,c,d){ return function(v){ return c+(v-a)/((b-a)||1)*(d-c); }; }
  function P(x,y){ return x.toFixed(1)+','+y.toFixed(1); }
  function n1(v){ return v.toFixed(1); }
  function esc(s){ return String(s).replace(/[&<>"']/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function minA(a){ return Math.min.apply(null,a); }
  function maxA(a){ return Math.max.apply(null,a); }
  function curve(p){
    if(p.length<3) return 'M'+p.map(function(q){ return P(q[0],q[1]); }).join('L');
    var d='M'+P(p[0][0],p[0][1]);
    for(var i=0;i<p.length-1;i++){
      var p0=p[i-1]||p[i],p1=p[i],p2=p[i+1],p3=p[i+2]||p2,t=1/6;
      d+='C'+P(p1[0]+(p2[0]-p0[0])*t,p1[1]+(p2[1]-p0[1])*t)+' '+P(p2[0]-(p3[0]-p1[0])*t,p2[1]-(p3[1]-p1[1])*t)+' '+P(p2[0],p2[1]);
    }
    return d;
  }
  function ticks(lo,hi,n){
    var steps=[0.5,1,2,5,10,20,50,100,1000,2000,5000,10000],step=10000;
    for(var i=0;i<steps.length;i++) if((hi-lo)/steps[i]<=n){ step=steps[i]; break; }
    var out=[]; for(var v=Math.ceil(lo/step)*step;v<=hi+1e-9;v+=step) out.push(Math.round(v*100)/100);
    return out;
  }
  function tick(v){ return String(v).replace('.',','); }
  function grid(lo,hi,n,pl,right,Y,fmt,dashed,avoid){
    var s=''; ticks(lo,hi,n).forEach(function(v){ var y=n1(Y(v)); if(avoid!=null&&Math.abs(Y(v)-avoid)<13) return; s+='<line class="gl'+(dashed&&v!==0?' dash':'')+'" x1="'+pl+'" x2="'+right+'" y1="'+y+'" y2="'+y+'"/><text class="ax end" x="'+(pl-6)+'" y="'+n1(Y(v)+4)+'">'+(fmt?fmt(v):tick(v))+'</text>'; });
    return s;
  }
  // Registers the points for the finger and returns the guide line (hidden until touched).
  function hits(id,xs,h,texts){
    api.read[id]={x:xs.map(function(x){ return Math.round(x*10)/10; }),t:texts};
    return '<line class="sel" x1="-9" x2="-9" y1="4" y2="'+(h-20)+'"/>';
  }
  // Card: a plain picture. Sheet: readout line (latest value by default) above a chart that follows the finger.
  function wrap(o,id,w,h,inner,texts,label){
    var def=o.def!=null&&texts[o.def]!=null?o.def:texts.length-1,defs='<defs><linearGradient id="ga-'+id+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".30"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>';
    var svg='<svg class="wc" viewBox="0 0 '+w+' '+h+'"'+(o.card?' aria-hidden="true"':' role="img" aria-label="'+esc(label)+'" data-scrub="'+id+'"')+'>'+defs+inner+'</svg>';
    if(o.card) return svg;
    return '<p class="wc-read" id="ro-'+id+'" aria-live="polite">'+(texts.length?texts[def]:'')+'</p>'+svg;
  }

  /* Weight: faint daily weigh-ins, bright line of weekly means, dashed thin running week, goal zone of this week. */
  function weightLine(o){
    var id='w'+(++uid),W=o.width,h=o.h||150,pl=34,pr=14,pt=16,pb=22,today=o.today,cur=monOf(today),min=o.min||4;
    if(!o.series.length) return '';
    var from=o.from&&o.from>o.series[0][0]?o.from:o.series[0][0],to=addD(cur,6);
    var pts=o.series.filter(function(p){ return p[0]>=from&&p[0]<=today; });
    var byW={}; o.weeks.forEach(function(w){ byW[w.from]=w; });
    var wk=o.weeks.filter(function(w){ return addD(w.from,6)>=from&&(w.n>=min||w.from===cur); }).map(function(w){
      var c=addD(w.from,3); if(c>today) c=today; if(c<from) c=from; return {d:c,v:w.avg,part:w.n<min,w:w}; });
    var vals=pts.map(function(p){ return p[1]; }).concat(wk.map(function(w){ return w.v; }));
    // Room under the zone for its label, so it never sits on the line or the dates.
    if(o.zone) vals.push(o.zone.lo-0.6,o.zone.hi);
    if(!vals.length) return '';
    var y0=minA(vals)-0.4,y1=maxA(vals)+0.4,X=lin(ms(from),ms(to),pl,W-pr),Y=lin(y0,y1,h-pb,pt),x=function(d){ return X(ms(d)); },s='';
    s+=grid(y0,y1,o.card?3:4,pl,W-pr+6,Y);
    (o.marks||[]).forEach(function(m){ if(m.date>from&&m.date<=today){ var mx=n1(x(m.date)); s+='<line class="mark" x1="'+mx+'" x2="'+mx+'" y1="'+pt+'" y2="'+(h-pb)+'"/><text class="mark-l" x="'+n1(x(m.date)+4)+'" y="'+(pt+2)+'">'+esc(m.label)+'</text>'; } });
    if(o.zone){
      var zx=x(cur),zw=x(addD(cur,6))-zx,zt=Y(o.zone.hi),zb=Y(o.zone.lo);
      // The label sits under the zone, or above it when the zone is low and the date labels are in the way.
      s+='<rect class="zone" rx="4" x="'+n1(zx)+'" y="'+n1(zt)+'" width="'+n1(zw)+'" height="'+n1(Math.max(zb-zt,2))+'"/><text class="zone-l" text-anchor="middle" x="'+n1(zx+zw/2)+'" y="'+n1(zb+14>h-pb-2?zt-6:zb+14)+'">цель</text>';
    }
    pts.forEach(function(p){ s+='<circle class="dot" cx="'+n1(x(p[0]))+'" cy="'+n1(Y(p[1]))+'" r="2.5"/>'; });
    var full=wk.filter(function(w){ return !w.part; }),part=wk.filter(function(w){ return w.part; })[0],line=full.map(function(w){ return [x(w.d),Y(w.v)]; });
    if(o.area&&line.length>1) s+='<path class="area" fill="url(#ga-'+id+')" d="'+curve(line)+'L'+P(line[line.length-1][0],h-pb)+'L'+P(line[0][0],h-pb)+'Z"/>';
    if(line.length) s+='<path class="ln" d="'+curve(line)+'"/>';
    if(part&&line.length) s+='<path class="ln part" d="M'+P(line[line.length-1][0],line[line.length-1][1])+'L'+P(x(part.d),Y(part.v))+'"/><circle class="open" cx="'+n1(x(part.d))+'" cy="'+n1(Y(part.v))+'" r="4.5"/>';
    var lf=full[full.length-1];
    if(lf) s+='<circle class="last" cx="'+n1(x(lf.d))+'" cy="'+n1(Y(lf.v))+'" r="6"/><text class="last-l" text-anchor="middle" x="'+n1(x(lf.d))+'" y="'+n1(Y(lf.v)-12)+'">'+f1(lf.v)+'</text>';
    var days=Math.round((ms(today)-ms(from))/DAY),labs=days>20?[from,addD(from,Math.round(days/2)),today]:[from,today];
    labs.forEach(function(d,i){ s+='<text class="ax'+(i===0?'':i===labs.length-1?' end':' mid')+'" x="'+n1(i===labs.length-1?W-pr:x(d))+'" y="'+(h-4)+'">'+(d===today?'сегодня':dm(d))+'</text>'; });
    if(o.card) return wrap(o,id,W,h,s,[],'');
    var wOf=function(d){ var w=byW[monOf(d)]; return w?' · неделя '+f1(w.avg)+(w.n<min?' ('+w.n+' из '+min+')':''):''; };
    var texts=pts.map(function(p){ return dow(p[0])+' '+dm(p[0])+' · <b>'+f1(p[1])+' кг</b>'+wOf(p[0]); });
    s+=hits(id,pts.map(function(p){ return x(p[0]); }),h,texts);
    return wrap(o,id,W,h,s,texts,'Вес по дням и среднее по неделям');
  }

  /* Weekly change of the mean weight: a bar down from zero, green band = goal pace of that week. */
  var WORD={inside:'в цели',slower:'медленнее цели',faster:'быстрее цели'};
  function weightChange(o){
    var id='c'+(++uid),W=o.width,h=o.h||150,pl=34,pr=8,pt=18,pb=22,it=o.items,n=it.length;
    if(!n) return '';
    var lows=it.map(function(c){ return Math.min(c.change,c.zone?c.zone[0]:c.change); }),highs=it.map(function(c){ return Math.max(c.change,0); });
    var y0=Math.min(minA(lows),0)-0.3,y1=Math.max(maxA(highs),0)+0.3,Y=lin(y0,y1,h-pb,pt),slot=(W-pl-pr)/n,bw=Math.min(28,slot*0.5),s='',xs=[];
    s+=grid(y0,y1,3,pl,W-pr,Y,function(v){ return v===0?'0':f1(v); },true);
    it.forEach(function(c,i){
      var cx=pl+slot*(i+0.5); xs.push(cx);
      if(c.zone) s+='<rect class="zone" rx="4" x="'+n1(cx-slot*0.42)+'" width="'+n1(slot*0.84)+'" y="'+n1(Y(c.zone[1]))+'" height="'+n1(Y(c.zone[0])-Y(c.zone[1]))+'"/>';
      var top=Y(Math.max(c.change,0)),bot=Y(Math.min(c.change,0)),cls=c.state==='inside'?'good':c.state?'warn':'mut';
      s+='<rect class="bar '+cls+(c.current?' soft':'')+'" rx="5" x="'+n1(cx-bw/2)+'" width="'+n1(bw)+'" y="'+n1(top)+'" height="'+n1(Math.max(bot-top,3))+'"/>';
      if(!o.card||n<=6) s+='<text class="ax mid v" x="'+n1(cx)+'" y="'+n1(c.change<0?bot+14:top-6)+'">'+f1(c.change)+'</text>';
      s+='<text class="ax mid" x="'+n1(cx)+'" y="'+(h-4)+'">'+(c.current?'эта':dm(c.from))+'</text>';
    });
    if(o.card) return wrap(o,id,W,h,s,[],'');
    var texts=it.map(function(c){ return span(c.from)+' · <b>'+f1(c.avg)+' кг</b> · '+sg(c.change)+(c.state?' · '+WORD[c.state]:''); });
    s+=hits(id,xs,h,texts);
    return wrap(o,id,W,h,s,texts,'Изменение среднего веса по неделям');
  }

  /* Weekly bars: averages (sleep, steps) or stacked counts (trainings + runs), optional goal line. */
  function weekBars(o){
    var id='k'+(++uid),W=o.width,h=o.h||130,pl=34,pr=8,pt=16,pb=22,it=o.items,n=it.length,mx=o.max,Y=lin(0,mx,h-pb,pt);
    if(!n) return '';
    var slot=(W-pl-pr)/n,bw=Math.min(26,slot*0.56),s='',xs=[];
    // The goal is labelled on the axis in green, so the label never sits on a bar; axis ticks next to it give way.
    s+=grid(0,mx,3,pl,W-pr,Y,o.tick,false,o.goal!=null?Y(o.goal):null);
    if(o.goal!=null){ var gy=n1(Y(o.goal)); s+='<line class="goal" x1="'+pl+'" x2="'+(W-pr)+'" y1="'+gy+'" y2="'+gy+'"/><text class="goal-l" text-anchor="end" x="'+(pl-6)+'" y="'+n1(Y(o.goal)+4)+'">'+esc((o.tick||String)(o.goal))+'</text>'; }
    it.forEach(function(b,i){
      var cx=pl+slot*(i+0.5),base=0; xs.push(cx);
      b.parts.forEach(function(p){
        if(!p.v) return;
        var y=Y(base+p.v),hh=Y(base)-y-(base?2:0);
        s+='<rect class="bar '+p.cls+'" rx="5" x="'+n1(cx-bw/2)+'" width="'+n1(bw)+'" y="'+n1(y)+'" height="'+n1(Math.max(hh,2))+'"/>';
        base+=p.v;
      });
      if(b.top&&(!o.card||slot>=24)) s+='<text class="ax mid v" x="'+n1(cx)+'" y="'+n1(Y(base)-6)+'">'+esc(b.top)+'</text>';
      if(i%(o.labelEvery||1)===(n-1)%(o.labelEvery||1)) s+='<text class="ax mid" x="'+n1(cx)+'" y="'+(h-4)+'">'+esc(b.lab)+'</text>';
    });
    if(o.card) return wrap(o,id,W,h,s,[],'');
    var texts=it.map(function(b){ return b.read; });
    s+=hits(id,xs,h,texts);
    return wrap(o,id,W,h,s,texts,o.label||'По неделям');
  }

  /* One exercise over sessions: every set a faint dot, the best set bright and connected; a ladder step is marked ↑. */
  function exLine(o){
    var id='e'+(++uid),W=o.width,h=o.h||120,pl=34,pr=36,pt=20,pb=22,hist=o.hist,today=o.today,kg=!!o.kg;
    if(!hist.length) return '';
    var val=function(r){ return kg?(r.w||0):r.r; },best=function(x){ var b=null; x.rows.forEach(function(r){ if(!b||val(r)>val(b)||(val(r)===val(b)&&(kg?r.r>b.r:(r.w||0)>(b.w||0)))) b=r; }); return b; };
    var from=addD(hist[0].d,-3),to=addD(today,1),all=[];
    hist.forEach(function(x){ x.rows.forEach(function(r){ all.push(val(r)); }); });
    if(o.goal) all.push(o.goal);
    var y0=kg?minA(all)*0.8:0,y1=maxA(all)*1.15||1,X=lin(ms(from),ms(to),pl,W-pr),Y=lin(y0,y1,h-pb,pt),s='',line=[];
    s+=grid(y0,y1,3,pl,W-pr+6,Y,function(v){ return String(Math.round(v)); });
    if(o.goal){ var gy=n1(Y(o.goal)); s+='<line class="goal" x1="'+pl+'" x2="'+(W-pr+6)+'" y1="'+gy+'" y2="'+gy+'"/><text class="goal-l" x="'+(W-pr+8)+'" y="'+n1(Y(o.goal)+4)+'">'+o.goal+'</text>'; }
    hist.forEach(function(x,i){
      var cx=X(ms(x.d));
      x.rows.forEach(function(r){ s+='<circle class="dot hi" cx="'+n1(cx)+'" cy="'+n1(Y(val(r)))+'" r="3"/>'; });
      line.push([cx,Y(val(best(x)))]);
      if(i&&x.step) s+='<text class="step" text-anchor="middle" x="'+n1(cx)+'" y="'+(pt-8)+'">'+esc(x.step)+'</text>';
    });
    if(line.length>1) s+='<path class="ln thin" d="M'+line.map(function(q){ return P(q[0],q[1]); }).join('L')+'"/>';
    var l=line[line.length-1],lb=best(hist[hist.length-1]);
    s+='<circle class="last" cx="'+n1(l[0])+'" cy="'+n1(l[1])+'" r="5"/><text class="last-l" x="'+n1(l[0]+9)+'" y="'+n1(l[1]+5)+'">'+(kg?tick(lb.w)+'×'+lb.r:lb.r)+'</text>';
    s+='<text class="ax" x="'+pl+'" y="'+(h-4)+'">'+dm(hist[0].d)+'</text><text class="ax end" x="'+(W-pr)+'" y="'+(h-4)+'">сегодня</text>';
    var texts=hist.map(function(x){ var bw=best(x).w; return dm(x.d)+' · <b>'+(kg?tick(bw||0)+' × '+best(x).r:(bw?'+'+tick(bw)+' кг × ':'')+x.rows.map(function(r){ return r.r; }).join(' · ')+' '+o.unit)+'</b>'+(x.name?' · '+esc(x.name):''); });
    s+=hits(id,line.map(function(q){ return q[0]; }),h,texts);
    return wrap(o,id,W,h,s,texts,o.label||'По тренировкам');
  }

  api.reset=function(){ api.read={}; uid=0; };
  api.weightLine=weightLine; api.weightChange=weightChange; api.weekBars=weekBars; api.exLine=exLine;
  api.span=span; api.dm=dm; api.f1=f1;
  if(typeof module!=='undefined'&&module.exports) module.exports=api; else root.SportCharts=api;
})(typeof window!=='undefined'?window:this);

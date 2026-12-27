(function () {
    "use strict";
    const FORECAST_KEY="meridianWeatherForecast", MAX_AGE=30*60*1000, LIMIT=1008, HOURS=48, HOUR=3600000;
    const $=id=>document.getElementById(id);
    if(!$('pressureHorizon'))return;
    const chart=$('pressureHorizonChart'), slider=$('pressureHorizonHour'), NS='http://www.w3.org/2000/svg';
    chart.setAttribute('viewBox','0 0 320 206');
    chart.setAttribute('aria-label','今後48時間の海面気圧と気温の予報');
    let points=[],selectorEpoch=null;
    const number=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
    const pressureValue=value=>{const n=number(value);return n!==null&&n>0?n:null;};
    const rainValue=value=>{const n=number(value);return n!==null&&n>=0&&n<=100?n:null;};
    const rounded=n=>Number(n.toFixed(1)).toString();
    const locationKey=loc=>loc&&Number.isFinite(number(loc.latitude))&&Number.isFinite(number(loc.longitude))?loc.latitude.toFixed(4)+','+loc.longitude.toFixed(4):null;
    function localFormatter(data){
        const zone=data.timezone||data.location?.timezone;
        if(zone&&zone!=='auto')try{
            const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
            return ms=>{const f=Object.fromEntries(fmt.formatToParts(ms).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));return f.year+'-'+f.month+'-'+f.day+'T'+f.hour+':'+f.minute;};
        }catch(_){}
        const offset=number(data.utc_offset_seconds);
        if(offset!==null)return ms=>new Date(ms+offset*1000).toISOString().slice(0,16);
        return null;
    }
    const label=stamp=>Number(stamp.slice(5,7))+'/'+Number(stamp.slice(8,10))+' '+stamp.slice(11,16);
    function readForecast(now){
        try{
            const data=JSON.parse(localStorage.getItem(FORECAST_KEY));
            const current=window.MeridianWeather?.getLocation?.()||JSON.parse(localStorage.getItem('meridianWeatherLocation'));
            const key=locationKey(current), age=now-number(data?.savedAt);
            if(!data||number(data.savedAt)===null||!key||locationKey(data.location)!==key||!Number.isFinite(age)||age<0||age>=MAX_AGE)return null;
            if(current?.timezone&&current.timezone!=='auto'&&data.location?.timezone&&current.timezone!==data.location.timezone)return null;
            if(!Array.isArray(data.hourly?.time))return null;
            return data;
        }catch(_){return null;}
    }
    function buildPoints(data,now,fmt){
        const currentStamp=fmt(now);
        const minute=Number(currentStamp.slice(14,16));
        if(!Number.isInteger(minute)||minute<0||minute>59)return [];
        const start=Math.floor(now/60000)*60000+(60-minute)*60000;
        const slots=Array.from({length:HOURS},(_,i)=>({epoch:start+i*HOUR,stamp:fmt(start+i*HOUR),pressure:null,temp:null,rain:null}));
        const index=new Map(),counts=new Map();
        data.hourly.time.forEach((raw,i)=>{if(typeof raw!=='string')return;const key=raw.slice(0,16);if(!index.has(key))index.set(key,[]);index.get(key).push(i);});
        slots.forEach(point=>counts.set(point.stamp,(counts.get(point.stamp)||0)+1));
        slots.forEach(point=>{
            const matches=index.get(point.stamp);if(!matches||matches.length!==counts.get(point.stamp))return;
            const i=matches.shift();counts.set(point.stamp,counts.get(point.stamp)-1);
            point.pressure=pressureValue(data.hourly.pressure_msl?.[i]);
            point.temp=number(data.hourly.temperature_2m?.[i]);
            point.rain=rainValue(data.hourly.precipitation_probability?.[i]);
        });
        return slots;
    }
    function svgNode(tag,attrs={},text){const el=document.createElementNS(NS,tag);Object.entries(attrs).forEach(([key,value])=>el.setAttribute(key,String(value)));if(text!==undefined)el.textContent=text;return el;}
    function draw(){
        const valid=points.map(p=>p.pressure).filter(v=>v!==null);
        let lo=Math.floor((Math.min(LIMIT,...valid)-1)/2)*2,hi=Math.ceil((Math.max(LIMIT,...valid)+1)/2)*2;
        if(hi-lo<4){lo-=1;hi+=1;}
        const x=i=>39+i*(268/(HOURS-1)), y=v=>10+(hi-v)*84/(hi-lo);
        chart.replaceChildren();
        chart.append(svgNode('rect',{x:39,y:y(LIMIT),width:268,height:94-y(LIMIT),class:'ph-low-region'}));
        [hi,lo].forEach(v=>{chart.append(svgNode('line',{x1:39,y1:y(v),x2:307,y2:y(v),class:'ph-grid'}));if(Math.abs(y(v)-y(LIMIT))>=10)chart.append(svgNode('text',{x:33,y:y(v)+3,'text-anchor':'end',class:'ph-axis'},rounded(v)));});
        chart.append(svgNode('line',{x1:39,y1:y(LIMIT),x2:307,y2:y(LIMIT),class:'ph-threshold'}),svgNode('text',{x:33,y:y(LIMIT)+3,'text-anchor':'end',class:'ph-threshold-label'},String(LIMIT)));
        let d='',pen=false;
        points.forEach((point,i)=>{if(point.pressure===null){pen=false;return;}d+=(pen?' L':' M')+x(i).toFixed(2)+' '+y(point.pressure).toFixed(2);pen=true;});
        if(d)chart.append(svgNode('path',{d,class:'ph-curve',fill:'none'}));
        points.forEach((point,i)=>{if(point.pressure===null)return;if(point.pressure<=LIMIT||(points[i-1]?.pressure==null&&points[i+1]?.pressure==null))chart.append(svgNode('circle',{cx:x(i),cy:y(point.pressure),r:point.pressure<=LIMIT?1.8:2,class:point.pressure<=LIMIT?'ph-low-point':'ph-point'}));});
        if(!valid.length)chart.append(svgNode('text',{x:173,y:51,'text-anchor':'middle',class:'ph-axis'},'気圧データなし'));

        // Aligned but separately scaled temperature chart, avoiding the misleading
        // visual comparison that can occur when unlike units share a y-axis.
        const temperatures=points.map(p=>p.temp).filter(v=>v!==null);
        const tempTop=113,tempBottom=174;
        let tempY=null;
        chart.append(svgNode('text',{x:33,y:106,'text-anchor':'end',class:'ph-temp-axis'},'°C'));
        if(temperatures.length){
            let tLo=Math.floor(Math.min(...temperatures)-1),tHi=Math.ceil(Math.max(...temperatures)+1);
            if(tHi-tLo<4){const center=(tHi+tLo)/2;tLo=Math.floor(center-2);tHi=Math.ceil(center+2);}
            tempY=value=>tempTop+(tHi-value)*(tempBottom-tempTop)/(tHi-tLo);
            const levels=[tHi,tLo];
            if(tLo<0&&tHi>0&&Math.min(tempY(0)-tempTop,tempBottom-tempY(0))>=11)levels.push(0);
            levels.forEach(v=>{chart.append(svgNode('line',{x1:39,y1:tempY(v),x2:307,y2:tempY(v),class:v===0?'ph-temp-zero':'ph-grid'}),svgNode('text',{x:33,y:tempY(v)+3,'text-anchor':'end',class:'ph-temp-axis'},rounded(v)));});
            let td='',tPen=false;
            points.forEach((point,i)=>{if(point.temp===null){tPen=false;return;}td+=(tPen?' L':' M')+x(i).toFixed(2)+' '+tempY(point.temp).toFixed(2);tPen=true;});
            if(td)chart.append(svgNode('path',{d:td,class:'ph-temp-curve',fill:'none'}));
            points.forEach((point,i)=>{if(point.temp!==null&&points[i-1]?.temp==null&&points[i+1]?.temp==null)chart.append(svgNode('circle',{cx:x(i),cy:tempY(point.temp),r:2,class:'ph-temp-point'}));});
        }else{
            chart.append(svgNode('line',{x1:39,y1:tempTop,x2:307,y2:tempTop,class:'ph-grid'}),svgNode('line',{x1:39,y1:tempBottom,x2:307,y2:tempBottom,class:'ph-grid'}),svgNode('text',{x:173,y:145,'text-anchor':'middle',class:'ph-axis'},'気温データなし'));
        }
        [0,12,24,36,47].forEach(i=>{
            const anchor=i===0?'start':i===47?'end':'middle',stamp=points[i].stamp;
            chart.append(svgNode('line',{x1:x(i),y1:175,x2:x(i),y2:178,class:'ph-grid'}),svgNode('text',{x:x(i),y:188,'text-anchor':anchor,class:'ph-axis'},Number(stamp.slice(5,7))+'/'+Number(stamp.slice(8,10))),svgNode('text',{x:x(i),y:200,'text-anchor':anchor,class:'ph-axis'},stamp.slice(11,16)));
        });
        const i=Number(slider.value),point=points[i];
        if(point){
            chart.append(svgNode('line',{x1:x(i),y1:10,x2:x(i),y2:174,class:'ph-marker'}));
            if(point.pressure!==null)chart.append(svgNode('circle',{cx:x(i),cy:y(point.pressure),r:3.5,class:'ph-marker-dot'}));
            if(point.temp!==null&&tempY)chart.append(svgNode('circle',{cx:x(i),cy:tempY(point.temp),r:3.5,class:'ph-temp-marker-dot'}));
        }
    }
    function summarize(){
        const pressures=points.filter(p=>p.pressure!==null),rains=points.filter(p=>p.rain!==null),temperatures=points.filter(p=>p.temp!==null),low=pressures.find(p=>p.pressure<=LIMIT);
        $('pressureHorizonLow').textContent=low?rounded(low.pressure)+' hPa':pressures.length===HOURS?'なし':pressures.length?'取得分なし':'--';
        $('pressureHorizonLowTime').textContent=low?'最初 '+label(low.stamp):pressures.length?'':'取得なし';
        let drop=null,comparisons=0;
        for(let i=3;i<points.length;i++){const before=points[i-3],after=points[i];if(before.pressure===null||after.pressure===null)continue;comparisons++;const delta=after.pressure-before.pressure;if(delta<0&&(!drop||delta<drop.delta))drop={before,after,delta};}
        $('pressureHorizonDrop').textContent=drop?rounded(drop.delta)+' hPa':comparisons?(comparisons===HOURS-3?'低下なし':'取得分なし'):'--';
        $('pressureHorizonDropTime').textContent=drop?label(drop.before.stamp)+'〜'+label(drop.after.stamp):comparisons?'':'取得なし';
        const wet=rains.reduce((best,point)=>!best||point.rain>best.rain?point:best,null);
        $('pressureHorizonRain').textContent=wet?rounded(wet.rain)+'%':'--';
        $('pressureHorizonRainTime').textContent=wet?label(wet.stamp):'取得なし';
        return pressures.length===HOURS&&rains.length===HOURS&&temperatures.length===HOURS;
    }
    function syncHour(){
        const point=points[Number(slider.value)];if(!point)return;
        selectorEpoch=point.epoch;
        $('pressureHorizonHourText').textContent=label(point.stamp);
        $('pressureHorizonValues').textContent=(point.pressure===null?'--':rounded(point.pressure))+' hPa · '+(point.temp===null?'--':rounded(point.temp))+'°C · 降水 '+(point.rain===null?'--':rounded(point.rain))+'%'+(point.pressure!==null&&point.pressure<=LIMIT?' · 低気圧域':'');
        slider.setAttribute('aria-valuetext',label(point.stamp)+' '+$('pressureHorizonValues').textContent);
        draw();
    }
    function unavailable(message){
        points=[];selectorEpoch=null;
        $('pressureHorizonStatus').textContent='STANDBY';$('pressureHorizonStatus').dataset.state='missing';
        $('pressureHorizonData').hidden=true;$('pressureHorizonUnavailable').hidden=false;$('pressureHorizonUnavailable').textContent=message;
        chart.replaceChildren();
    }
    function render(){
        const now=Date.now(),data=readForecast(now);
        if(!data)return unavailable('予報を未取得、または更新待ち。古い予報は表示しない。');
        const fmt=localFormatter(data);
        if(!fmt)return unavailable('観測地点の時刻を確認できない。再取得を待っている。');
        points=buildPoints(data,now,fmt);
        if(!points.some(p=>p.pressure!==null||p.temp!==null||p.rain!==null))return unavailable('時間別の気圧・気温・降水確率を取得できなかった。');
        const previous=points.findIndex(p=>p.epoch===selectorEpoch);slider.value=String(previous>=0?previous:0);
        const full=summarize();
        $('pressureHorizonStatus').textContent=full?'SYNCED':'PARTIAL';$('pressureHorizonStatus').dataset.state=full?'ready':'partial';
        $('pressureHorizonUnavailable').hidden=true;$('pressureHorizonData').hidden=false;
        $('pressureHorizonUpdated').textContent='取得 '+label(fmt(data.savedAt))+' · 時間別予報'+(full?'':' · 欠測は -- / 空白で表示');
        syncHour();
    }
    slider.addEventListener('input',syncHour);
    window.addEventListener('meridianWeatherUpdated',render);
    window.addEventListener('meridianWeatherLocationChanged',()=>{selectorEpoch=null;render();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)render();});
    window.setInterval(render,60000);
    render();
})();

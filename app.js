"use strict";

const $ = id => document.getElementById(id);
const C = {c: 299792458, h: 6.62607015e-34, k: 1.380649e-23, pc: 3.085677581491367e16, rsun: 6.957e8, jy: 1e-26};
const grid = Array.from({length: 1001}, (_, i) => 200 + i);
const state = {
  mode:"components", source:"blackbody", axisMode:"lambda", spectrum:null, spectra:[], activeSpectrum:-1,
  filters:[], activeFilter:-1, files:{}, realBand:null,
  params:{shape:"rect",center:550,width:100,peak:1,top:60,sigma:45},
  componentParams:{
    atmosphere:{shape:"atmospheric",center:700,width:600,top:400,peak:.88},
    instrument:{shape:"smooth",center:650,width:700,top:500,peak:.82},
    detector:{shape:"ccd",center:700,width:600,top:400,peak:.90}
  }
};
const stages = [
  ["Comece pelo essencial","Escolha uma fonte e altere as bordas do filtro. O que acontece com a magnitude?"],
  ["Coloque a atmosfera no caminho","Ative a atmosfera e procure no gráfico as bandas de absorção idealizadas."],
  ["Agora, a óptica","Compare a magnitude antes e depois das perdas nos espelhos e lentes."],
  ["Fótons viram elétrons","Ative a eficiência quântica e observe como ela muda a resposta total."],
  ["Encontre o mundo real","Use o espectro e as passbands Gaia. A curva Gaia já representa todo o sistema."]
];
const questions = [
  "Mantenha a largura do filtro e mova-o do azul para o vermelho. A magnitude sempre aumenta?",
  "Dois filtros com a mesma largura equivalente necessariamente produzem a mesma magnitude?",
  "Reduzir toda a transmissão pela metade altera a magnitude sintética? Por quê?",
  "Qual componente desloca mais o comprimento de onda efetivo do sistema?",
  "Uma estrela mais quente fica mais brilhante em todos os filtros na mesma proporção?"
];
const ABSORPTION_LINES = [
  {nm:393.4,strength:.85,label:"Ca K"},{nm:396.8,strength:.75,label:"Ca H"},
  {nm:434.0,strength:.55,label:"Hγ"},{nm:486.1,strength:.65,label:"Hβ"},
  {nm:517.0,strength:.45,label:"Mg"},{nm:589.3,strength:.50,label:"Na"},
  {nm:656.3,strength:1.00,label:"Hα"}
];

function clamp(v,a=0,b=1){return Math.max(a,Math.min(b,v))}
function interp(data,x){
  if(!data || x<data[0][0] || x>data[data.length-1][0]) return 0;
  let lo=0,hi=data.length-1;
  while(hi-lo>1){const m=(lo+hi)>>1;if(data[m][0]<=x)lo=m;else hi=m}
  const [x0,y0]=data[lo],[x1,y1]=data[hi],t=(x-x0)/(x1-x0||1);
  return y0+t*(y1-y0);
}
function trapz(y,x=grid){let s=0;for(let i=1;i<y.length;i++)s+=(y[i]+y[i-1])*(x[i]-x[i-1])/2;return s}
function blackbody(){
  const T=+$("temperature").value,R=+$("radius").value*C.rsun,d=+$("distance").value*C.pc;
  return grid.map(nm=>{const m=nm*1e-9;const Bl=2*C.h*C.c*C.c/Math.pow(m,5)/(Math.exp(C.h*C.c/(m*C.k*T))-1);return Math.PI*Bl*(R/d)**2*1e-9});
}
function flatFnu(){
  const fnu=3631*C.jy;
  return grid.map(nm=>fnu*C.c/Math.pow(nm*1e-9,2)*1e-9);
}
function absorptionBlackbody(){
  const continuum=blackbody(),depth=+$("lineDepth").value/100;
  const sigma=(+$("lineWidth").value)/2.35482;
  return continuum.map((value,i)=>{
    const wavelength=grid[i];
    const transmission=ABSORPTION_LINES.reduce((total,line)=>total*(1-depth*line.strength*Math.exp(-.5*Math.pow((wavelength-line.nm)/sigma,2))),1);
    return value*clamp(transmission);
  });
}
function sourceFlux(){
  if(state.source==="blackbody")return blackbody();
  if(state.source==="absorption")return absorptionBlackbody();
  if(state.source==="flatfnu")return flatFnu();
  return grid.map(x=>interp(state.spectrum,x));
}
function idealResponse(p){
  return grid.map(x=>{
    const d=Math.abs(x-p.center),w=p.width/2;
    if(p.shape==="rect")return d<w?p.peak:Math.abs(d-w)<1e-9?p.peak/2:0;
    if(p.shape==="triangle")return p.peak*clamp(1-d/w);
    if(p.shape==="gaussian")return p.peak*Math.exp(-.5*((x-p.center)/p.sigma)**2);
    const top=p.top/2;
    return d<=top?p.peak:d<=w?p.peak*(w-d)/(w-top):0;
  });
}
function filterResponse(){
  const p=state.params;
  if(p.shape==="file") return grid.map(x=>interp(state.filters[state.activeFilter]?.data,x));
  return idealResponse(p);
}
function atmoResponse(showConfigured=false){
  if(state.mode==="real")return grid.map(()=>1);
  if(!$("atmosphereEnabled").checked&&!showConfigured)return grid.map(()=>1);
  const p=state.componentParams.atmosphere;
  if(p.shape==="file")return grid.map(x=>interp(state.files.atmosphere,x));
  if(["rect","triangle","trapezoid"].includes(p.shape))return idealResponse(p);
  return grid.map(x=>clamp(p.peak*(1-.18*Math.exp(-.5*((x-690)/16)**2)-.42*Math.exp(-.5*((x-760)/10)**2)-.32*Math.exp(-.5*((x-940)/24)**2))*(1-.5*Math.exp(-(x-300)/35))));
}
function instResponse(showConfigured=false){
  if(state.mode==="real")return grid.map(()=>1);
  if(!$("instrumentEnabled").checked&&!showConfigured)return grid.map(()=>1);
  const p=state.componentParams.instrument;
  if(p.shape==="file")return grid.map(x=>interp(state.files.instrument,x));
  if(["rect","triangle","trapezoid"].includes(p.shape))return idealResponse(p);
  return grid.map(x=>clamp(p.peak*(1-.0000009*(x-p.center)**2)));
}
function detResponse(showConfigured=false){
  if(state.mode==="real")return grid.map(()=>1);
  if(!$("detectorEnabled").checked&&!showConfigured)return grid.map(()=>1);
  const p=state.componentParams.detector;
  if(p.shape==="file")return grid.map(x=>interp(state.files.detector,x));
  if(["rect","triangle","trapezoid"].includes(p.shape))return idealResponse(p);
  return grid.map(x=>p.peak*clamp((x-300)/220)*clamp((1100-x)/250));
}
function calculate(){
  const flux=sourceFlux(),parts=[filterResponse(),atmoResponse(),instResponse(),detResponse()];
  const response=grid.map((_,i)=>parts.reduce((v,a)=>v*a[i],1));
  const num=trapz(grid.map((l,i)=>flux[i]*response[i]*l*1e-9));
  const den=trapz(grid.map((l,i)=>response[i]/l));
  const fnu=num/(C.c*den),jy=fnu/C.jy,mag=-2.5*Math.log10(jy/3631);
  const rInt=trapz(response);
  const photonWeight=grid.map((l,i)=>flux[i]*response[i]*l);
  const photonInt=trapz(photonWeight);
  const lambdaEff=photonInt?trapz(grid.map((l,i)=>l*photonWeight[i]))/photonInt:NaN;
  const nuGrid=grid.map(l=>C.c*1e-3/l);
  const nuEff=photonInt?trapz(grid.map((_,i)=>nuGrid[i]*photonWeight[i]))/photonInt:NaN;
  const maxR=Math.max(...response),eqLambda=maxR?rInt/maxR:0,eqNu=maxR?Math.abs(trapz(response,nuGrid))/maxR:0;
  $("magnitude").textContent=Number.isFinite(mag)?(Math.abs(mag)<5e-4?0:mag).toFixed(3):"—";
  $("meanFnu").textContent=Number.isFinite(jy)?formatSci(jy):"—";
  $("effectiveWave").textContent=Number.isFinite(lambdaEff)?(state.axisMode==="lambda"?lambdaEff:nuEff).toFixed(1):"—";
  $("effectiveLabel").textContent=state.axisMode==="lambda"?"λ efetivo":"ν efetiva";
  $("effectiveUnit").textContent=state.axisMode==="lambda"?"nm":"THz";
  $("equivWidth").textContent=(state.axisMode==="lambda"?eqLambda:eqNu).toFixed(1);
  $("equivWidthUnit").textContent=state.axisMode==="lambda"?"nm":"THz";
  $("plotSubtitle").textContent=state.source==="blackbody"?`Corpo negro · ${(+$("temperature").value).toLocaleString("pt-BR")} K`:state.source==="absorption"?`Corpo negro com linhas idealizadas · ${(+$("temperature").value).toLocaleString("pt-BR")} K`:state.source==="flatfnu"?"Fν constante · 3631 Jy":(state.spectra[state.activeSpectrum]?.name||"Espectro real");
  const spectralVariable=state.axisMode==="lambda"?"λ":"ν";
  $("filterPlotLabel").textContent=state.realBand?`Gaia ${state.realBand} · resposta combinada`:shapeName(state.params.shape);
  $("atmospherePlotLabel").textContent=$("atmosphereEnabled").checked?`${componentShapeName(state.componentParams.atmosphere.shape)} · incluída em S(${spectralVariable})`:`Não incluída em S(${spectralVariable})`;
  $("instrumentPlotLabel").textContent=$("instrumentEnabled").checked?`${componentShapeName(state.componentParams.instrument.shape)} · incluído em S(${spectralVariable})`:`Não incluído em S(${spectralVariable})`;
  $("detectorPlotLabel").textContent=$("detectorEnabled").checked?`${componentShapeName(state.componentParams.detector.shape)} · incluída em S(${spectralVariable})`:`Não incluída em S(${spectralVariable})`;
  document.querySelectorAll(".axis-label").forEach(label=>label.textContent=state.axisMode==="lambda"?"Comprimento de onda (nm)":"Frequência (THz)");
  $("spectrumLegend").textContent=state.axisMode==="lambda"?"Fλ":"Fν";
  $("filterPanelTitle").innerHTML=`Filtro: T(${spectralVariable})`;
  $("instrumentPanelTitle").innerHTML=`Instrumento: T<sub>inst</sub>(${spectralVariable})`;
  $("atmospherePanelTitle").innerHTML=`Atmosfera: T<sub>atm</sub>(${spectralVariable})`;
  $("detectorPanelTitle").innerHTML=`Eficiência do detector: EQ(${spectralVariable})`;
  $("totalResponseTitle").innerHTML=`Transmissão total S(${spectralVariable}) = T(${spectralVariable}) × T<sub>inst</sub>(${spectralVariable}) × T<sub>atm</sub>(${spectralVariable}) × EQ(${spectralVariable})`;
  $("responseLegend").textContent=`S(${spectralVariable})`;
  const showComponents=state.mode==="components";
  $("filterPlotCard").hidden=!showComponents;
  $("instrumentPlotCard").hidden=!showComponents||!$("instrumentEnabled").checked;
  $("atmospherePlotCard").hidden=!showComponents||!$("atmosphereEnabled").checked;
  $("detectorPlotCard").hidden=!showComponents||!$("detectorEnabled").checked;
  drawCharts(flux,parts,response);
}
function formatSci(v){if(v===0)return"0";if(v>=.01&&v<1e5)return v.toFixed(3);return v.toExponential(2)}
function shapeName(s){return({rect:"filtro retangular",triangle:"filtro triangular",trapezoid:"filtro trapezoidal",gaussian:"filtro gaussiano",file:"curva carregada"})[s]}
function componentShapeName(s){return({atmospheric:"modelo atmosférico",smooth:"óptica suave",ccd:"CCD idealizado",rect:"retangular",triangle:"triangular",trapezoid:"trapezoidal",file:"curva carregada"})[s]}

function filterControls(){
  const p=state.params,s=p.shape;
  let html=`<label>Comprimento central <output>${p.center} nm</output><input data-p="center" type="range" min="300" max="1050" step="5" value="${p.center}"></label>`;
  if(s==="gaussian")html+=`<label>Desvio padrão <output>${p.sigma} nm</output><input data-p="sigma" type="range" min="5" max="200" step="5" value="${p.sigma}"></label>`;
  else html+=`<label>Largura total <output>${p.width} nm</output><input data-p="width" type="range" min="10" max="500" step="10" value="${p.width}"></label>`;
  if(s==="trapezoid")html+=`<label>Topo plano <output>${p.top} nm</output><input data-p="top" type="range" min="0" max="${p.width-10}" step="10" value="${Math.min(p.top,p.width-10)}"></label>`;
  html+=`<label>Transmissão máxima <output>${Math.round(p.peak*100)}%</output><input data-p="peak" type="range" min="5" max="100" step="5" value="${p.peak*100}"></label>`;
  $("filterParams").innerHTML=s==="file"?"":html;
  $("filterFileLabel").hidden=s!=="file";
  $("filterSelectLabel").hidden=s!=="file"||!state.filters.length;
  document.querySelectorAll("#filterParams input").forEach(el=>el.addEventListener("input",e=>{
    const key=e.target.dataset.p;
    state.params[key]=key==="peak"?+e.target.value/100:+e.target.value;
    const output=e.target.parentElement.querySelector("output");
    output.textContent=key==="peak"?`${Math.round(state.params[key]*100)}%`:`${state.params[key]} nm`;
    if(key==="width"&&state.params.shape==="trapezoid"){
      const topInput=document.querySelector('#filterParams input[data-p="top"]');
      topInput.max=Math.max(0,state.params.width-10);
      if(state.params.top>+topInput.max){
        state.params.top=+topInput.max;
        topInput.value=state.params.top;
        topInput.parentElement.querySelector("output").textContent=`${state.params.top} nm`;
      }
    }
    calculate();
  }));
}
function componentControls(kind){
  const p=state.componentParams[kind],container=$(`${kind}Params`);
  if(p.shape==="file"){container.innerHTML="";return}
  const isGeometric=["rect","triangle","trapezoid"].includes(p.shape);
  let html="";
  if(isGeometric){
    html+=`<label>Comprimento central <output>${p.center} nm</output><input data-p="center" type="range" min="300" max="1050" step="5" value="${p.center}"></label>`;
    html+=`<label>Largura total <output>${p.width} nm</output><input data-p="width" type="range" min="10" max="900" step="10" value="${p.width}"></label>`;
    if(p.shape==="trapezoid")html+=`<label>Topo plano <output>${p.top} nm</output><input data-p="top" type="range" min="0" max="${Math.max(0,p.width-10)}" step="10" value="${Math.min(p.top,p.width-10)}"></label>`;
  }else if(p.shape==="smooth"){
    html+=`<label>Centro de máxima eficiência <output>${p.center} nm</output><input data-p="center" type="range" min="350" max="1000" step="10" value="${p.center}"></label>`;
  }
  const peakLabel=kind==="atmosphere"?"Transmissão máxima":kind==="detector"?"Eficiência máxima":"Eficiência máxima";
  html+=`<label>${peakLabel} <output>${Math.round(p.peak*100)}%</output><input data-p="peak" type="range" min="5" max="100" step="1" value="${p.peak*100}"></label>`;
  container.innerHTML=html;
  container.querySelectorAll("input").forEach(el=>el.addEventListener("input",e=>{
    const key=e.target.dataset.p;
    p[key]=key==="peak"?+e.target.value/100:+e.target.value;
    e.target.parentElement.querySelector("output").textContent=key==="peak"?`${Math.round(p.peak*100)}%`:`${p[key]} nm`;
    if(key==="width"&&p.shape==="trapezoid"){
      const topInput=container.querySelector('[data-p="top"]');
      topInput.max=Math.max(0,p.width-10);
      if(p.top>+topInput.max){p.top=+topInput.max;topInput.value=p.top;topInput.parentElement.querySelector("output").textContent=`${p.top} nm`}
    }
    calculate();
  }));
}

async function loadText(url){const r=await fetch(url);if(!r.ok)throw Error(r.status);return r.text()}
function parseTwoColumns(text,waveFactor=1,transmission=false){
  const rows=[];
  text.replace(/^\uFEFF/,"").split(/\r?\n/).forEach(line=>{
    const vals=line.trim().split(/[\s,;]+/).map(Number);
    if(vals.length>=2&&Number.isFinite(vals[0])&&Number.isFinite(vals[1]))rows.push([vals[0]*waveFactor,transmission?(vals[1]>1?vals[1]/100:vals[1]):vals[1]]);
  });
  return rows.sort((a,b)=>a[0]-b[0]);
}
async function fileData(file,kind){
  const text=await file.text(),isTrans=kind!=="spectrum";
  let rows=parseTwoColumns(text,1,isTrans);
  if(!rows.length)throw Error("Nenhuma linha numérica com duas colunas.");
  if(kind==="filter"||kind==="atmosphere"||kind==="instrument"||kind==="detector"){
    const maxWave=rows[rows.length-1][0];
    if(maxWave>2000)rows=rows.map(([x,y])=>[x/10,y]);
  }
  return rows;
}
function updateCollectionUI(kind){
  const isSpectrum=kind==="spectrum",items=isSpectrum?state.spectra:state.filters;
  const select=$(isSpectrum?"spectrumSelect":"filterSelect");
  const label=$(isSpectrum?"spectrumSelectLabel":"filterSelectLabel");
  const active=isSpectrum?state.activeSpectrum:state.activeFilter;
  select.innerHTML=items.map((item,i)=>`<option value="${i}"${i===active?" selected":""}>${item.name}</option>`).join("");
  label.hidden=!items.length;
  if(isSpectrum)$("spectrumStatus").textContent=items.length?`${items.length} espectro(s) disponível(is). Selecione o ativo acima.`:"Duas colunas: comprimento de onda, fluxo.";
}
function activateCollection(kind,index){
  index=+index;
  if(kind==="spectrum"){
    state.activeSpectrum=index;
    state.spectrum=state.spectra[index]?.data||null;
  }else{
    state.activeFilter=index;
    state.realBand=state.filters[index]?.band||null;
    state.params.shape="file";
    $("filterShape").value="file";
    filterControls();
  }
  updateCollectionUI(kind);
  calculate();
}
function bindMultipleFiles(id,kind){
  $(id).addEventListener("change",async e=>{
    const loaded=[];
    for(const file of e.target.files){
      try{loaded.push({name:file.name,data:await fileData(file,kind),band:null})}
      catch(err){alert(`Não foi possível ler ${file.name}: ${err.message}`)}
    }
    if(!loaded.length)return;
    if(kind==="spectrum"){
      state.spectra.push(...loaded);
      activateCollection("spectrum",state.spectra.length-loaded.length);
    }else{
      state.filters.push(...loaded);
      activateCollection("filter",state.filters.length-loaded.length);
    }
    e.target.value="";
  });
}
function bindComponentFile(id,kind){
  $(id).addEventListener("change",async e=>{
    try{state.files[kind]=await fileData(e.target.files[0],kind);calculate()}
    catch(err){alert("Não foi possível ler o arquivo: "+err.message)}
  });
}

function setMode(mode){
  state.mode=mode;
  document.querySelectorAll("[data-mode]").forEach(button=>button.classList.toggle("active",button.dataset.mode===mode));
  const isReal=mode==="real";
  $("stageLabel").textContent=isReal?"MODO SISTEMA REAL":"MODO COMPONENTES";
  $("stageTitle").textContent=isReal?"Use uma passband calibrada":"Construa o caminho óptico";
  $("stagePrompt").textContent=isReal?"As curvas Gaia já combinam filtro, instrumento e detector.": "Ative atmosfera, instrumento e detector para compor a transmissão total.";
  ["filterControlsCard","atmosphereControlsCard","instrumentControlsCard","detectorControlsCard"].forEach(id=>$(id).hidden=isReal);
  $("realSystems").hidden=!isReal;
  $("componentPlotsScroller").hidden=isReal;
  if(!isReal&&state.realBand){
    state.realBand=null;state.params.shape="rect";$("filterShape").value="rect";filterControls();
    document.querySelectorAll("[data-gaia]").forEach(button=>button.classList.remove("active"));
  }
  calculate();
  if(isReal&&!state.realBand)document.querySelector('[data-gaia="G"]').click();
}
function reset(){
  state.mode="components";state.source="blackbody";state.axisMode="lambda";state.spectrum=null;state.spectra=[];state.activeSpectrum=-1;state.filters=[];state.activeFilter=-1;state.files={};state.realBand=null;state.params={shape:"rect",center:550,width:100,peak:1,top:60,sigma:45};
  state.componentParams={
    atmosphere:{shape:"atmospheric",center:700,width:600,top:400,peak:.88},
    instrument:{shape:"smooth",center:650,width:700,top:500,peak:.82},
    detector:{shape:"ccd",center:700,width:600,top:400,peak:.90}
  };
  $("temperature").value=5800;$("radius").value=1;$("distance").value=10;$("lineDepth").value=55;$("lineWidth").value=4;$("filterShape").value="rect";
  $("atmosphereShape").value="atmospheric";$("instrumentShape").value="smooth";$("detectorShape").value="ccd";
  ["atmosphereEnabled","instrumentEnabled","detectorEnabled"].forEach(id=>$(id).checked=false);
  document.querySelectorAll(".source-tab").forEach(b=>b.classList.toggle("active",b.dataset.source==="blackbody"));
  document.querySelectorAll("[data-axis]").forEach(b=>b.classList.toggle("active",b.dataset.axis==="lambda"));
  $("blackbodyControls").hidden=false;$("absorptionControls").hidden=true;$("fileControls").hidden=true;updateCollectionUI("spectrum");updateCollectionUI("filter");filterControls();
  ["atmosphere","instrument","detector"].forEach(componentControls);setMode("components");
}

function setupCanvas(id){
  const canvas=$(id),rect=canvas.getBoundingClientRect(),dpr=devicePixelRatio||1;
  canvas.width=rect.width*dpr;canvas.height=rect.height*dpr;
  const ctx=canvas.getContext("2d");ctx.scale(dpr,dpr);
  return {canvas,rect,ctx,W:rect.width,H:rect.height};
}
function axes(ctx,W,H,p,rightLabels=true){
  const pw=W-p.l-p.r,ph=H-p.t-p.b,nuMin=C.c*1e-3/1200,nuMax=C.c*1e-3/200;
  const x=l=>state.axisMode==="lambda"?p.l+(l-200)/1000*pw:p.l+(nuMax-(C.c*1e-3/l))/(nuMax-nuMin)*pw;
  ctx.font="10px system-ui";ctx.strokeStyle="#e6e9ed";ctx.fillStyle="#748093";ctx.lineWidth=1;
  for(let i=0;i<=4;i++){const y=p.t+i*ph/4;ctx.beginPath();ctx.moveTo(p.l,y);ctx.lineTo(W-p.r,y);ctx.stroke();if(rightLabels)ctx.fillText((1-i/4).toFixed(2),W-p.r+6,y+3)}
  const ticks=state.axisMode==="lambda"?[200,400,600,800,1000,1200].map(v=>({v,label:v,x:x(v)})):[1500,1250,1000,750,500,250].map(v=>({v,label:v,x:p.l+clamp((nuMax-v)/(nuMax-nuMin))*pw}));
  ticks.forEach(t=>{ctx.beginPath();ctx.moveTo(t.x,p.t);ctx.lineTo(t.x,H-p.b);ctx.stroke();ctx.fillText(t.label,t.x-11,H-9)});
  return {pw,ph,x,nuMin,nuMax};
}
function strokeCurve(ctx,values,x,y,color,width=2,alpha=1){
  ctx.save();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.globalAlpha=alpha;ctx.beginPath();
  values.forEach((v,i)=>i?ctx.lineTo(x(grid[i]),y(v)):ctx.moveTo(x(grid[i]),y(v)));ctx.stroke();ctx.restore();
}
function displayFlux(flux){
  if(state.axisMode==="lambda")return flux;
  return flux.map((value,i)=>value*1e9*Math.pow(grid[i]*1e-9,2)/C.c/C.jy);
}
function wavelengthRgb(nm){
  const gray=[.38,.38,.38];
  if(nm<340||nm>820)return gray;
  if(nm<380){
    const t=(nm-340)/40,violet=[.3,0,.3];
    return gray.map((value,i)=>value*(1-t)+violet[i]*t);
  }
  if(nm>780){
    const t=(nm-780)/40,red=[.3,0,0];
    return red.map((value,i)=>value*(1-t)+gray[i]*t);
  }
  let r=0,g=0,b=0;
  if(nm>=380&&nm<440){r=-(nm-440)/60;b=1}
  else if(nm<490&&nm>=440){g=(nm-440)/50;b=1}
  else if(nm<510&&nm>=490){g=1;b=-(nm-510)/20}
  else if(nm<580&&nm>=510){r=(nm-510)/70;g=1}
  else if(nm<645&&nm>=580){r=1;g=-(nm-645)/65}
  else if(nm<=780&&nm>=645){r=1}
  let edge=1;
  if(nm>=380&&nm<420)edge=.3+.7*(nm-380)/40;
  else if(nm>700&&nm<=780)edge=.3+.7*(780-nm)/80;
  return [r*edge,g*edge,b*edge];
}
function sampleRegular(values,nm){
  const position=clamp(nm-200,0,grid.length-1),i=Math.floor(position),t=position-i;
  return values[i]+((values[Math.min(i+1,values.length-1)]-values[i])*t);
}
function drawSpectralStrip(id,flux,response,transmitted=false){
  const {ctx,W,H}=setupCanvas(id),p={l:57,r:34},pw=W-p.l-p.r;
  const shownFlux=displayFlux(flux),maximum=Math.max(...shownFlux.filter(v=>Number.isFinite(v)&&v>0),1e-99);
  const nuMin=C.c*1e-3/1200,nuMax=C.c*1e-3/200;
  ctx.fillStyle="#fff";ctx.fillRect(0,0,W,H);
  for(let px=Math.floor(p.l);px<=Math.ceil(W-p.r);px++){
    const fraction=clamp((px-p.l)/pw);
    const nm=state.axisMode==="lambda"?200+1000*fraction:C.c*1e-3/(nuMax-(nuMax-nuMin)*fraction);
    const throughput=transmitted?sampleRegular(response,nm):1;
    const intensity=clamp(sampleRegular(shownFlux,nm)/maximum*throughput);
    const color=wavelengthRgb(nm);
    if(!color){ctx.fillStyle="#fff"}
    else{
      const [r,g,b]=color;
      ctx.fillStyle=`rgb(${Math.round(255*(1-intensity+r*intensity))},${Math.round(255*(1-intensity+g*intensity))},${Math.round(255*(1-intensity+b*intensity))})`;
    }
    ctx.fillRect(px,0,1,H);
  }
  ctx.strokeStyle="#d9dee5";ctx.strokeRect(p.l+.5,.5,pw-1,H-1);
}
function drawSpectrumChart(flux,response){
  const {canvas,rect,ctx,W,H}=setupCanvas("spectrumChart"),p={l:57,r:34,t:14,b:31};
  const rawCurves=state.source==="file"&&state.spectra.length?state.spectra.map(s=>grid.map(x=>interp(s.data,x))):[flux];
  const curves=rawCurves.map(displayFlux),activeFlux=displayFlux(flux);
  const fmax=Math.max(...curves.flat().filter(v=>Number.isFinite(v)&&v>0),1e-99),ymax=fmax*1.05;
  const {pw,ph,x,nuMin,nuMax}=axes(ctx,W,H,p,false);
  const y=f=>p.t+ph-clamp(f/ymax)*ph;
  const measuredFlux=activeFlux.map((value,i)=>value*response[i]);
  ctx.fillStyle="rgba(242,139,69,.42)";
  ctx.beginPath();ctx.moveTo(x(grid[0]),p.t+ph);
  measuredFlux.forEach((value,i)=>ctx.lineTo(x(grid[i]),y(value)));
  ctx.lineTo(x(grid.at(-1)),p.t+ph);ctx.closePath();ctx.fill();
  strokeCurve(ctx,measuredFlux,x,y,"#f28b45",1.2,.9);
  curves.forEach((curve,i)=>strokeCurve(ctx,curve,x,y,i===state.activeSpectrum||curves.length===1?"#2156d9":"#9cabc3",i===state.activeSpectrum||curves.length===1?2.2:1.2,i===state.activeSpectrum||curves.length===1?1:.6));
  if(state.source==="absorption"){
    ctx.save();ctx.font="9px system-ui";ctx.fillStyle="#7b8795";ctx.strokeStyle="#aeb7c3";ctx.setLineDash([2,3]);
    ABSORPTION_LINES.forEach(line=>{
      const xx=x(line.nm);ctx.beginPath();ctx.moveTo(xx,p.t);ctx.lineTo(xx,p.t+ph);ctx.stroke();
      ctx.save();ctx.translate(xx+3,p.t+12);ctx.rotate(-Math.PI/2);ctx.fillText(line.label,0,0);ctx.restore();
    });
    ctx.restore();
  }
  ctx.save();ctx.translate(13,H/2);ctx.rotate(-Math.PI/2);ctx.fillStyle="#748093";ctx.fillText(state.axisMode==="lambda"?"Fluxo Fλ (escala linear)":"Fluxo Fν (Jy, escala linear)",state.axisMode==="lambda"?-48:-58,0);ctx.restore();
  canvas.onmousemove=e=>{
    const r=canvas.getBoundingClientRect(),fraction=(e.clientX-r.left-p.l)/pw;
    if(fraction<0||fraction>1)return $("tooltip").hidden=true;
    const nu=nuMax-fraction*(nuMax-nuMin);
    const l=Math.round(state.axisMode==="lambda"?200+fraction*1000:C.c*1e-3/nu);
    if(l<200||l>1200)return $("tooltip").hidden=true;
    const i=l-200,t=$("tooltip"),coordinate=state.axisMode==="lambda"?`${l} nm`:`${(C.c*1e-3/l).toFixed(1)} THz`;
    t.hidden=false;t.style.left=`${e.clientX-r.left+12}px`;t.style.top=`${Math.max(5,e.clientY-r.top-30)}px`;
    t.innerHTML=`${coordinate}<br>${state.axisMode==="lambda"?"Fλ":"Fν"} ${formatSci(activeFlux[i])}${state.axisMode==="nu"?" Jy":""}<br>${state.axisMode==="lambda"?"S(λ)":"S(ν)"} ${response[i].toFixed(3)}`;
  };
  canvas.onmouseleave=()=>{$("tooltip").hidden=true};
}
function drawTransmissionChart(id,curves,color,active=0,fill=false){
  const {ctx,W,H}=setupCanvas(id),p={l:57,r:34,t:10,b:28};
  const {ph,x}=axes(ctx,W,H,p,true),max=Math.max(1,...curves.flat()),y=v=>p.t+ph-clamp(v/max)*ph;
  curves.forEach((curve,i)=>{
    if(fill&&i===active){ctx.save();ctx.globalAlpha=.13;ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x(200),y(0));curve.forEach((v,j)=>ctx.lineTo(x(grid[j]),y(v)));ctx.lineTo(x(1200),y(0));ctx.fill();ctx.restore()}
    strokeCurve(ctx,curve,x,y,i===active?color:"#aab3bf",i===active?2:1.2,i===active?1:.55);
  });
}
function drawCharts(flux,parts,response){
  drawSpectralStrip("sourceColorChart",flux,response,false);
  drawSpectrumChart(flux,response);
  drawSpectralStrip("transmittedColorChart",flux,response,true);
  drawTransmissionChart("totalChart",[response],"#f28b45",0,true);
  if(state.mode==="components"){
    const filterCurves=state.params.shape==="file"&&state.filters.length?state.filters.map(f=>grid.map(x=>interp(f.data,x))):[parts[0]];
    drawTransmissionChart("filterChart",filterCurves,"#e47b31",state.params.shape==="file"?state.activeFilter:0,true);
    if($("instrumentEnabled").checked)drawTransmissionChart("instrumentChart",[instResponse(true)],"#805ad5",0,true);
    if($("atmosphereEnabled").checked)drawTransmissionChart("atmosphereChart",[atmoResponse(true)],"#25a878",0,true);
    if($("detectorEnabled").checked)drawTransmissionChart("detectorChart",[detResponse(true)],"#d94778",0,true);
  }
}

document.querySelectorAll("[data-mode]").forEach(button=>button.onclick=()=>setMode(button.dataset.mode));
document.querySelectorAll(".source-tab").forEach(b=>b.onclick=()=>{
  state.source=b.dataset.source;document.querySelectorAll(".source-tab").forEach(x=>x.classList.toggle("active",x===b));
  $("blackbodyControls").hidden=!["blackbody","absorption"].includes(state.source);
  $("absorptionControls").hidden=state.source!=="absorption";
  $("fileControls").hidden=state.source!=="file";calculate();
});
document.querySelectorAll("[data-axis]").forEach(b=>b.onclick=()=>{
  state.axisMode=b.dataset.axis;
  document.querySelectorAll("[data-axis]").forEach(x=>x.classList.toggle("active",x===b));
  calculate();
});
["temperature","radius","distance","lineDepth","lineWidth"].forEach(id=>$(id).addEventListener("input",()=>{
  $("tempOut").textContent=(+$("temperature").value).toLocaleString("pt-BR")+" K";
  $("lineDepthOut").textContent=$("lineDepth").value+"%";$("lineWidthOut").textContent=$("lineWidth").value+" nm";calculate();
}));
["atmosphereEnabled","instrumentEnabled","detectorEnabled"].forEach(id=>$(id).onchange=calculate);
["atmosphereShape","instrumentShape","detectorShape"].forEach(id=>$(id).onchange=e=>{
  const kind=id.replace("Shape","");
  state.componentParams[kind].shape=e.target.value;
  $(kind==="atmosphere"?"atmoFileLabel":kind==="instrument"?"instFileLabel":"detFileLabel").hidden=e.target.value!=="file";
  componentControls(kind);calculate();
});
$("filterShape").onchange=e=>{state.realBand=null;state.params.shape=e.target.value;filterControls();calculate()};
bindMultipleFiles("spectrumFile","spectrum");bindMultipleFiles("filterFile","filter");
bindComponentFile("atmosphereFile","atmosphere");bindComponentFile("instrumentFile","instrument");bindComponentFile("detectorFile","detector");
$("spectrumSelect").onchange=e=>activateCollection("spectrum",e.target.value);
$("filterSelect").onchange=e=>activateCollection("filter",e.target.value);
$("loadGaiaSpectrum").onclick=async()=>{try{
  const name="Gaia 2341866690928009216";
  let index=state.spectra.findIndex(s=>s.name===name);
  if(index<0){const text=await loadText("Espectros/Gaia/gaia_spectra_2341866690928009216.csv");state.spectra.push({name,data:parseTwoColumns(text,1,false)});index=state.spectra.length-1}
  activateCollection("spectrum",index);
}catch{$("spectrumStatus").textContent="Abra via servidor local para usar o atalho; ou selecione o arquivo manualmente."}};
document.querySelectorAll("[data-gaia]").forEach(b=>b.onclick=async()=>{
  try{const band=b.dataset.gaia,name=`Gaia ${band}`;let index=state.filters.findIndex(f=>f.name===name);
    if(index<0){const text=await loadText(`Filtros/GAIA_GAIA3.${band}.dat`);state.filters.push({name,data:parseTwoColumns(text,.1,true),band});index=state.filters.length-1}
    document.querySelectorAll("[data-gaia]").forEach(x=>x.classList.toggle("active",x===b));activateCollection("filter",index);
  }catch{alert("Abra a atividade por um servidor local para usar os atalhos Gaia.")}
});
$("equationToggle").onclick=()=>{const body=$("equationBody"),hide=!body.hidden;body.hidden=hide;$("equationToggle").setAttribute("aria-expanded",!hide);$("equationToggle").lastElementChild.textContent=hide?"⌄":"⌃"};
$("newQuestion").onclick=()=>{let q;do{q=questions[Math.floor(Math.random()*questions.length)]}while(q===$("questionText").textContent);$("questionText").textContent=q};
$("resetBtn").onclick=reset;window.addEventListener("resize",calculate);
filterControls();["atmosphere","instrument","detector"].forEach(componentControls);setMode("components");

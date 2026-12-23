/* lbc-eventos-es.js — Nombres de eventos económicos EN→ES, compartidos por el Day Trading
   (calendario y noticias) y por los avisos del calendario macro (macro_alerts.js) en todas
   las secciones de miembros. Antes vivía dentro de daytrading_preview.html. */
/* ── Nombres de eventos económicos EN→ES (sitio español-first). Diccionario fijo
   (fiable, sin IA). Se usa para el calendario (nombre completo) y para los titulares
   del panel de noticias (reemplazo en el sitio, preservando cifras). Las frases más
   largas van primero para no dejar restos (p.ej. "ism manufacturing pmi" antes que
   "ism manufacturing"). Lo que no esté en el diccionario se deja igual (Regla #1). */
var LBC_EV_ES = {
  "adp non-farm employment change":"Cambio de empleo ADP","adp nonfarm employment change":"Cambio de empleo ADP","adp employment change":"Cambio de empleo ADP",
  "non-farm payrolls":"Nóminas no agrícolas","nonfarm payrolls":"Nóminas no agrícolas","nonfarm employment change":"Cambio de empleo no agrícola",
  "average hourly earnings":"Salario medio por hora","unemployment rate":"Tasa de desempleo","participation rate":"Tasa de participación",
  "continuing jobless claims":"Peticiones continuas de subsidio","continued jobless claims":"Peticiones continuas de subsidio","initial jobless claims":"Peticiones iniciales de subsidio","unemployment claims":"Peticiones de subsidio","jobless claims":"Peticiones de subsidio",
  "core cpi":"IPC subyacente","cpi":"IPC","core inflation rate":"Tasa de inflación subyacente","inflation rate":"Tasa de inflación",
  "core ppi":"IPP subyacente","ppi":"IPP","producer price index":"Índice de precios al productor",
  "core pce price index":"Índice de precios PCE subyacente","pce price index":"Índice de precios PCE","core pce":"PCE subyacente","pce":"PCE",
  "core retail sales":"Ventas minoristas subyacentes","retail sales":"Ventas minoristas",
  "core durable goods orders":"Pedidos de bienes duraderos subyacentes","durable goods orders":"Pedidos de bienes duraderos","core durable goods":"Bienes duraderos subyacentes","durable goods":"Bienes duraderos",
  "factory orders":"Pedidos de fábrica","construction spending":"Gasto en construcción",
  "ism manufacturing prices":"Precios de manufactura ISM","ism manufacturing pmi":"PMI manufacturero ISM","ism manufacturing":"Manufactura ISM",
  "ism services prices":"Precios de servicios ISM","ism non-manufacturing pmi":"PMI no manufacturero ISM","ism services pmi":"PMI de servicios ISM","ism services":"Servicios ISM",
  "s&p global manufacturing pmi":"PMI manufacturero S&P Global","final manufacturing pmi":"PMI manufacturero final","manufacturing pmi":"PMI manufacturero",
  "s&p global services pmi":"PMI de servicios S&P Global","final services pmi":"PMI de servicios final","services pmi":"PMI de servicios",
  "gdp growth rate":"Tasa de crecimiento del PIB","gdp price index":"Deflactor del PIB","gross domestic product":"Producto interior bruto","gdp":"PIB",
  "building permits":"Permisos de construcción","housing starts":"Inicios de vivienda","new home sales":"Ventas de vivienda nueva","existing home sales":"Ventas de vivienda usada","pending home sales":"Ventas pendientes de vivienda",
  "cb consumer confidence":"Confianza del consumidor (CB)","consumer confidence":"Confianza del consumidor","michigan consumer sentiment":"Confianza del consumidor (Michigan)","consumer sentiment":"Confianza del consumidor",
  "jolts job openings":"Ofertas de empleo (JOLTS)","job openings":"Ofertas de empleo","jolts":"JOLTS",
  "trade balance":"Balanza comercial","industrial production":"Producción industrial","capacity utilization":"Utilización de capacidad",
  "fed interest rate decision":"Decisión de tipos de la Fed","interest rate decision":"Decisión de tipos","federal funds rate":"Tipo de los fondos federales","fomc economic projections":"Proyecciones económicas del FOMC","fomc statement":"Comunicado del FOMC","fomc meeting minutes":"Actas de la reunión del FOMC","fomc":"FOMC",
  "fed chair powell speaks":"Comparece el presidente de la Fed, Powell","fed chair powell testifies":"Testimonio del presidente de la Fed, Powell","powell speaks":"Comparece Powell",
  "midterm elections":"Elecciones de medio término","nahb housing market index":"Índice del mercado de vivienda NAHB","chicago pmi":"PMI de Chicago","philadelphia fed manufacturing index":"Índice manufacturero de la Fed de Filadelfia","empire state manufacturing index":"Índice manufacturero Empire State",
  // 23-dic: nombres de ForexFactory que salían en inglés en el calendario
  "adp weekly employment change":"Cambio semanal de empleo ADP","richmond manufacturing index":"Índice manufacturero de la Fed de Richmond","philly fed manufacturing index":"Índice manufacturero de la Fed de Filadelfia",
  "final gdp price index":"Deflactor final del PIB","final gdp":"PIB final","prelim gdp":"PIB preliminar","advance gdp":"PIB de avance",
  "personal income":"Ingresos personales","personal spending":"Gasto personal","uom consumer sentiment":"Confianza del consumidor (Michigan)",
  "flash manufacturing pmi":"PMI manufacturero preliminar","flash services pmi":"PMI de servicios preliminar",
  "crude oil inventories":"Inventarios de crudo","natural gas storage":"Almacenamiento de gas natural","api weekly statistical bulletin":"Boletín semanal del API (crudo)","bank holiday":"Festivo bancario"
};
var LBC_EV_KEYS = Object.keys(LBC_EV_ES).sort(function(a,b){return b.length-a.length;});
function lbcEvNameEs(name){
  if(!name) return name;
  var s=String(name), low=s.toLowerCase();
  // sufijo de periodo → español
  var suf='', mm=low.match(/\b(m\/m|mom|y\/y|yoy|q\/q|qoq)\b/);
  if(mm) suf = /(y\/y|yoy)/.test(mm[1]) ? ' (interanual)' : /(q\/q|qoq)/.test(mm[1]) ? ' (trimestral)' : ' (mensual)';
  var base=low.replace(/\b(m\/m|mom|y\/y|yoy|q\/q|qoq)\b/g,'').replace(/\([^)]*\)/g,'').trim();
  for(var i=0;i<LBC_EV_KEYS.length;i++){ if(base.indexOf(LBC_EV_KEYS[i])>-1) return LBC_EV_ES[LBC_EV_KEYS[i]]+suf; }
  return s;
}
/* lbcHeadlineEs(titular, noticia): traduce EN SU SITIO los nombres de evento conservando las
   cifras ("55.5 vs 54.5 esp"), pero solo en (a) el puente del calendario ("CB Consumer
   Confidence: 89.1 (estimado…)", source 'Calendario macro') y (b) titulares ya traducidos
   (headline_en o lang 'es') a los que la IA dejó alguna sigla en inglés. Un titular en inglés
   SIN traducir se deja entero: mezclar idiomas ("Federal Reserve issues Comunicado del FOMC")
   es peor que el inglés (QA 23-dic). Sin 'noticia', solo se toca el formato del puente
   ("Nombre: cifra"). Siempre por palabra completa ("shipping" no es "ppi"). */
function lbcHeadlineEs(h, it){
  if(!h) return h;
  var out=String(h);
  var bridge = it ? it.source==='Calendario macro' : /^[^:]{2,90}:\s*[-+\u2212$€£]?\s*\d/.test(out);
  var translated = !!(it && (it.headline_en || it.lang==='es'));
  if(!bridge && !translated) return out;
  for(var i=0;i<LBC_EV_KEYS.length;i++){
    var k=LBC_EV_KEYS[i];
    var re=new RegExp('(^|[^a-z0-9])('+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')(?![a-z0-9])','i');
    if(re.test(out)) out=out.replace(re, function(_m, pre){ return pre + LBC_EV_ES[k]; });
  }
  return out;
}

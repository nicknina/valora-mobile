// Executar na raiz: node --test tests/regressao-local.cjs
// Exercita os serviços reais, com dependências externas simuladas.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root,p),'utf8');
const rows = [
  ['2026-08-31', 999, 'receita_bruta'],
  ['2026-09-01', 400, 'receita_bruta'], ['2026-09-30', 600, 'receita_bruta'],
  ['2026-09-15', 100, 'custo'], ['2026-10-01', 1200, 'receita_bruta'],
  ['2026-10-31', 200, 'custo'], ['2026-11-30', 1400, 'receita_bruta'],
  ['2026-11-30', 300, 'custo'], [null, 888, 'receita_bruta'],
].map(([data_lancamento,valor,classificacao_dre])=>({data_lancamento,valor,classificacao_dre,tipo:classificacao_dre==='custo'?'custo':'receita',categoria_nome:'Teste'}));
const fakeApi = {interceptors:{request:{use(){}}},get(){},post(){},put(){},delete(){},patch(){}};
const context = {axios:{create:()=>fakeApi},AsyncStorage:{},getLocalRows:async()=>rows,LOCAL_ONLY_MODE:true,process,URLSearchParams,console};
const apiSource=read('mobile/source/services/api.js').replace(/^import .*;\r?\n/gm,'').replace('export default api;','globalThis.result = api;');
vm.runInNewContext(apiSource,context);
const api=context.result;
const report = async (start,end)=> (await api.get(`/relatorios/dre?data_inicio=${start}&data_fim=${end}`)).data;
test('limites inclusivos, exclusão de outros meses e data ausente',async()=>{
 const v=await report('2026-09-01','2026-09-30');assert.equal(v.receita_bruta,1000);assert.equal(v.custos,100);assert.equal(v.periodo.data_fim,'2026-09-30');
});
test('meses distintos produzem agregações distintas',async()=>{assert.equal((await report('2026-10-01','2026-10-31')).receita_bruta,1200);assert.equal((await report('2026-11-01','2026-11-30')).receita_bruta,1400);});
test('mês sem lançamentos retorna zero',async()=>{assert.equal((await report('2026-12-01','2026-12-31')).receita_bruta,0);});
test('parâmetros na configuração da API são respeitados',async()=>{const r=await api.get('/relatorios/dre',{params:{data_inicio:'2026-09-01',data_fim:'2026-09-30'}});assert.equal(r.data.receita_bruta,1000);});
test('fluxo de caixa respeita o período',async()=>{const {data}=await api.get('/relatorios/fluxo-de-caixa?data_inicio=2026-09-01&data_fim=2026-09-30');assert.equal(data.totais.receita,1000);assert.equal(data.saldo,900);assert.equal(data.por_mes.length,1);});
test('consulta mensal real do serviço alimenta a regressão',async()=>{const c={};vm.runInNewContext(read('mobile/source/utils/projecao.js').replace(/export /g,'')+'\nglobalThis.fun={gerarPeriodos,montarProjecao};',c);const hoje=new Date(2026,11,2);const periodos=c.fun.gerarPeriodos(3,hoje);const dres=await Promise.all(periodos.map(p=>report(p.inicio,p.fim)));const r=c.fun.montarProjecao(periodos,dres,hoje);assert.equal(r.projetado.receita_bruta,1600);assert.equal(r.mesesUsados,3);assert.equal(r.alvoEhMesAtual,true);});
const authSource=read('backend/src/routes/auth.js');
function auth(mode){
 const logs=[],routes={};const user={id_usuario:1,nome:'Teste',email:'teste@example.invalid',senha_hash:'hash-ficticio',perfil:'mei'};
 const modules={express:{Router:()=>({post:(name,fn)=>{routes[name]=fn}})},bcryptjs:{compare:async()=>{if(mode==='error')throw new Error('senha-ficticia');return mode==='ok';}},jsonwebtoken:{sign:()=> 'token-ficticio'},'../config/supabase':{from:(table)=>({select:()=>({eq:()=>({single:async()=>({data:table==='mei'?{id_mei:2}:user,error:null})})})})}};
 vm.runInNewContext(authSource,{require:n=>modules[n],module:{exports:{}},process:{env:{JWT_SECRET:'test'}},console:Object.fromEntries(['log','error','warn','info','debug'].map(k=>[k,(...a)=>logs.push(a)]))});
 let status=200;let payload;const res={status(n){status=n;return this},json(v){payload=v;return this}};
 return routes['/login']({body:{email:user.email,senha:'senha-ficticia'}},res).then(()=>({logs,status,payload}));
}
for(const [mode,status] of [['ok',200],['wrong',401],['error',500]])test(`login ${mode}: status correto sem dados sensíveis nos logs`,async()=>{const r=await auth(mode);assert.equal(r.status,status);assert.doesNotMatch(JSON.stringify(r.logs),/senha-ficticia|hash-ficticio|teste@example|token-ficticio/);if(mode==='ok')assert.equal(r.payload.token,'token-ficticio');});

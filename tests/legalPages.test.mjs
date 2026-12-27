import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseApprovedLegalPages,assertLegalBuildConfiguration} from '../src/lib/parseApprovedLegalPages.ts';
const page={title:'Test',sections:[{heading:'Testabschnitt',body:'Nur Testdaten.'}]};
const fixture={version:'2026-11-25',privacy:page,terms:page,imprint:page};
test('legal pages require explicit activation and all three documents',()=>{
 assert.equal(parseApprovedLegalPages(JSON.stringify(fixture),'false'),null);
 assert.equal(parseApprovedLegalPages(JSON.stringify({...fixture,imprint:null}),'true'),null);
 assert.equal(parseApprovedLegalPages('broken','true'),null);
 assert.equal(parseApprovedLegalPages(JSON.stringify(fixture),'true').version,'2026-11-25');
});
test('unfilled fields and malformed sections cannot publish',()=>{
 for(const bad of [{...page,sections:[{heading:'Kontakt',body:'[OFFEN: Adresse]'}]},{...page,sections:[]},{...page,sections:[{heading:'Kontakt',body:'example.com'}]}]){
  assert.equal(parseApprovedLegalPages(JSON.stringify({...fixture,privacy:bad}),'true'),null);
 }
});
test('legal routes precede auth loading and use plain React text',()=>{
 const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
 const screen=readFileSync(new URL('../src/screens/LegalScreen.tsx',import.meta.url),'utf8');
 assert.ok(app.indexOf("location.pathname === '/privacy'")<app.indexOf('if (auth.loading) {'));
 assert.doesNotMatch(screen,/dangerouslySetInnerHTML/);
});

test('explicitly enabled invalid legal configuration blocks a build',()=>{
 for(const raw of [undefined,'','broken',JSON.stringify({...fixture,imprint:null}),JSON.stringify({...fixture,privacy:{...page,sections:[{heading:'Kontakt',body:'[OFFEN: Adresse]'}]}})]){
  assert.throws(()=>assertLegalBuildConfiguration(raw,'true'),/Enabled legal pages require valid approved/);
 }
 assert.doesNotThrow(()=>assertLegalBuildConfiguration(JSON.stringify(fixture),'true'));
});
test('disabled or unset legal pages do not block ordinary beta and native preview builds',()=>{
 for(const flag of ['false',undefined,''])assert.doesNotThrow(()=>assertLegalBuildConfiguration('broken',flag));
});
test('Vite validates effective build-mode configuration without logging legal payloads',()=>{
 const config=readFileSync(new URL('../vite.config.ts',import.meta.url),'utf8');
 assert.match(config,/command === 'build'/);
 assert.match(config,/loadEnv\(mode, process\.cwd\(\), 'VITE_'\)/);
 assert.match(config,/assertLegalBuildConfiguration\(env\.VITE_APPROVED_LEGAL_PAGES_JSON, env\.VITE_LEGAL_PAGES_ENABLED\)/);
 assert.doesNotMatch(config,/console\.log/);
});

test('the compiled client excludes disabled document text even with a populated build variable',async()=>{
 const {build}=await import('vite');
 const marker='PRIVATE_UNAPPROVED_SYNTHETIC_468';
 for(const flag of ['false',undefined,'true']){
  const result=await build({configFile:false,envFile:false,logLevel:'silent',define:{
   'import.meta.env.VITE_LEGAL_PAGES_ENABLED':JSON.stringify(flag)??'undefined',
   'import.meta.env.VITE_APPROVED_LEGAL_PAGES_JSON':JSON.stringify(JSON.stringify({...fixture,version:marker})),
  },build:{write:false,copyPublicDir:false,lib:{entry:'src/lib/legalPages.ts',formats:['es']}}});
  const js=[result].flat().flatMap(bundle=>bundle.output).filter(file=>file.type==='chunk').map(file=>file.code).join('\n');
  assert.ok(js.length>0);
  assert.equal(js.includes(marker),flag==='true','Document text in client when flag is '+String(flag));
 }
});

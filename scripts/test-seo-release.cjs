const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname,'..');
for (const ext of ['.ts','.tsx']) Module._extensions[ext] = (module,file) => module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,resolveJsonModule:true}}).outputText,file);
const load = (p) => require(path.join(root,p));
const {renderToStaticMarkup} = require('react-dom/server');
const catalog = load('app/lib/bridge-catalog.ts');
const originalData = load('app/learn/data.ts');
const sitemap = load('app/sitemap.ts').default();
const bridgePage = load('app/bridge/[pair]/page.tsx');
const bridgeIndex = load('app/bridge/page.tsx');
const manifest = load('scripts/seo-release-urls.json');

(async () => {
  const all = new Set(sitemap.map((entry) => entry.url));
  assert.equal(all.size,sitemap.length,'No duplicate sitemap URLs');
  const bridgeUrls = sitemap.filter((entry) => entry.url.includes('/bridge/'));
  assert.equal(bridgeUrls.length,catalog.INDEXABLE_BRIDGE_ROUTES.length);
  assert.equal(sitemap.length,200+originalData.PRESERVED_INDEXED_LEARN_PATHS.length+catalog.INDEXABLE_BRIDGE_ROUTES.length);
  for (const slug of originalData.PRIORITY_BRIDGE_SLUGS) assert(all.has(`https://dustsweepertool.com/bridge/${slug}`),'Preserve previous route '+slug);
  assert(manifest.urls.every((url) => all.has(url)),'Release submission contains only sitemap URLs');
  assert.equal(manifest.urls.length,catalog.INDEXABLE_BRIDGE_ROUTES.length+1+originalData.PRESERVED_INDEXED_LEARN_PATHS.length);
  for (const path of originalData.PRESERVED_INDEXED_LEARN_PATHS) {
    const [, ,chain,topic] = path.split('/');
    assert(originalData.isIndexableChainTopic(chain,topic));
    assert(all.has(`https://dustsweepertool.com${path}`));
  }
  const renderedIndex = renderToStaticMarkup(bridgeIndex.default());
  let rendered=0, noindex=0;
  for (const route of originalData.bridgePairs) {
    const metadata = await bridgePage.generateMetadata({params:Promise.resolve({pair:route.slug})});
    assert.equal(metadata.alternates.canonical,`https://dustsweepertool.com/bridge/${route.slug}`);
    if (catalog.isIndexableBridgeRoute(route.slug)) {
      assert.notEqual(metadata.robots?.index,false,'Indexable route blocked '+route.slug);
      assert(renderedIndex.includes(`/bridge/${route.slug}`),'Hub links to '+route.slug);
      const html = renderToStaticMarkup(await bridgePage.default({params:Promise.resolve({pair:route.slug})}));
      assert(html.includes('href="/?tool=bridge#tools"'),'Original bridge destination '+route.slug);
      assert(!/fromChain=|toChain=|fromToken=|toToken=/.test(html),'No widget prefill added');
      assert(html.includes(`Bridge ${route.fromName} to ${route.toName}`));
      const connection = catalog.getBridgeConnection(route.slug);
      if (!catalog.wasIndexableBridgeRoute(route.slug)) assert.equal(connection.status,'listed');
      if (connection?.status==='listed') {
        assert(html.includes('Source and destination networks'));
        assert(html.includes('Token connections to check') || connection.examples.length===0);
        assert(connection.fromChainId===catalog.BRIDGE_NETWORKS[route.from].chainId);
        assert(connection.toChainId===catalog.BRIDGE_NETWORKS[route.to].chainId);
        for (const example of connection.examples) {
          assert(html.includes(example.from.address));assert(html.includes(example.to.address));
        }
      }
      rendered++;
    } else {
      assert.equal(metadata.robots.index,false,'Unverified route must stay noindex');
      assert(!all.has(metadata.alternates.canonical));noindex++;
    }
  }
  // Exact text of the previously indexable titles/descriptions/canonicals stays the same.
  for (const route of originalData.bridgePairs.filter((r) => originalData.PRIORITY_BRIDGE_SLUGS.includes(r.slug))) {
    const metadata = await bridgePage.generateMetadata({params:Promise.resolve({pair:route.slug})});
    assert.equal(metadata.title,`Bridge ${route.fromName} to ${route.toName}: Fees, Risks & Checklist`);
    assert.equal(metadata.description,`Moving assets from ${route.fromName} to ${route.toName}? See the network differences, fee considerations and a safety checklist before you bridge.`);
  }
  const localPaths = new Set(sitemap.map((entry) => new URL(entry.url).pathname));
  for (const match of renderedIndex.matchAll(/href="(\/[^"?#]*)"/g)) assert(localPaths.has(match[1]),'Hub must link to sitemap routes '+match[1]);
  console.log(`PASS: ${sitemap.length} unique sitemap URLs; ${rendered} route pages rendered; ${noindex} unverified routes kept noindex; original 20 route metadata entries preserved; bridge links unchanged.`);
})().catch((error) => {console.error(error);process.exitCode=1;});

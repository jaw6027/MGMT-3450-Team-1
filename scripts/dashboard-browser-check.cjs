// Opt-in Chromium browser smoke test. Uses temporary demo data; never contacts a prospect.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {chromium} = require('playwright');

async function main() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'flightpath-browser-'));
  const root = path.join(__dirname, '..');
  const server = spawn(process.execPath, ['server.cjs'], {
    cwd: root, env: {...process.env, PORT: '0', CUSTOMER_DB_PATH: path.join(temp, 'crm.sqlite')},
    stdio: ['ignore', 'pipe', 'inherit']
  });
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Dashboard server did not start')), 10000);
      server.once('error', reject);
      server.once('exit', code => {clearTimeout(timer); reject(new Error('Server exited '+code));});
      let stdout = '';
      server.stdout.on('data', chunk => {
        stdout += chunk;
        const match = stdout.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) {clearTimeout(timer); resolve(match[0]);}
      });
    });
    browser = await chromium.launch({
      executablePath: process.env.FLIGHTPATH_CHROMIUM_PATH || undefined,
      args: process.env.FLIGHTPATH_CHROMIUM_PATH ? ['--disable-dev-shm-usage'] : []
    });
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const click = selector => page.locator(selector).click();
    const pick = (selector, value) => page.locator(selector).selectOption(value);
    const waitText = (selector, phrase) => page.locator(selector).filter({hasText: phrase}).waitFor({state:'visible'});
    const text = selector => page.locator(selector).innerText();
    const search = value => page.locator('#fp-search').fill(value);
    const status = () => page.locator('#prospect-outreach select[name=outreachStatus]');
    const outreach = key => click('[data-outreach-key="'+key+'"]');
    async function csv(selector) {
      const [file] = await Promise.all([page.waitForEvent('download'),click(selector)]);
      const content = await fs.readFile(await file.path(), 'utf8');
      await file.delete();
      return content;
    }
    await page.goto(url+'/sales.html#customers');
    await page.getByRole('link',{name:/Real prospect database/i}).first().click();
    await waitText('#prospect-connection', 'Outreach connected');
    assert.equal(await text('#fp-count'), '35');
    assert.match(await text('#fp-catalog-summary'), /50 real-company prospects · 35 in California · 20 California Non-military · 15 not yet rechecked/);
    await pick('#fp-market','Non-military');
    await pick('#fp-quality','Public contact listed');
    assert.equal(await text('#fp-count'), '20');
    await search('Carlsbad Strata');
    assert.match(await text('#fp-directory-count'), /^1 real-company/);
    assert.match(await text('#fp-companies'),/support@stratauav\.com/i);
    assert.match(await csv('#fp-export'),/strata-uav/);
    await search('no matching prospect qqq');
    assert.match(await text('#fp-companies'),/No prospects match/);
    assert.equal(await page.locator('#fp-export').isDisabled(),true);
    await search('Carlsbad Strata');
    await pick('#fp-outreach','Not contacted');
    await outreach('strata-uav');
    await status().selectOption('Researching');
    await page.locator('#prospect-outreach [name=owner]').fill('Browser test');
    await page.locator('#prospect-outreach [name=nextActionDate]').fill('2099-01-15');
    await page.locator('#prospect-outreach [name=notes]').fill('Fixture only: check maintenance workflow.');
    await click('#prospect-outreach [type=submit]');
    await waitText('#prospect-connection','no longer matches the current filters');
    await pick('#fp-outreach','Researching');
    await page.reload();
    await waitText('#prospect-connection','Outreach connected');
    assert.equal(await page.locator('#fp-search').inputValue(),'Carlsbad Strata');
    assert.match(await text('#fp-companies'), /Browser test.*2099-01-15/);
    await outreach('strata-uav');
    assert.equal(await status().inputValue(),'Researching');
    assert.match(await page.locator('#prospect-outreach [name=notes]').inputValue(),/Fixture only/);
    await click('#prospect-close');
    await click('#fp-reset-filters');
    assert.equal(await text('#fp-count'),'35');
    assert.equal(await page.locator('#fp-search').inputValue(),'');
    await click('[data-view=compare]');
    await waitText('#decision-connection','Workspace reviews connected');
    await pick('#fp-market','Non-military');
    await pick('#seg-group-by','market');
    await click('[data-seg-group="Non-military"]');
    assert.match(await text('#seg-selection'),/Selected group: Non-military/);
    await click('#seg-reset');
    async function review(company, rating, incompatible = false) {
      await click('[data-view=prospects]');
      await click('[data-review-key="catalog:'+company+'"]');
      const form = page.locator('#prospect-review-form');
      await form.locator('[name=compatibility]').selectOption(incompatible?'Incompatible':'Compatible');
      await form.locator('[name=compatibilityNote]').fill('Synthetic browser-test evidence; not a live customer assessment.');
      if (!incompatible) for (const [i,key] of ['fit','pain','access','pilot','commercial'].entries()) {
        await form.locator('[name='+key+'-rating]').selectOption(String(rating[i]));
        await form.locator('[name='+key+'-evidence]').fill('Test fixture, not a claim about this prospect.');
        await form.locator('[name='+key+'-kind]').selectOption('Public source');
        await form.locator('[name='+key+'-url]').fill('https://example.com/');
      }
      const [response] = await Promise.all([
        page.waitForResponse(r=>r.url().endsWith('/api/segment-reviews')&&r.request().method()==='PUT'),
        form.locator('[type=submit]').click()
      ]);
      assert.ok(response.ok(),await response.text());
      await page.waitForFunction(
        revision=>document.querySelector('#decision-connection').textContent.endsWith('revision '+revision+'.'),
        (await response.json()).revision
      );
    }
    await review('strata-uav',[5,5,4,4,4]);
    await review('pacific-ag-drones',[3,5,5,4,4]);
    const ranking = page.locator('#decision-ranking tbody tr');
    assert.match(await ranking.nth(0).innerText(),/Strata UAV.*4\.55/s);
    assert.match(await ranking.nth(1).innerText(),/Pacific Ag Drones.*4\.15/s);
    await click('[data-view=compare]');
    await page.getByText('Prospect scoring weights',{exact:true}).click();
    const fitWeight = page.getByRole('spinbutton',{name:'Technical fit weight'});
    await fitWeight.fill('0');
    await fitWeight.press('Tab');
    assert.match(await page.locator('#seg-results tbody tr').first().innerText(),/Pacific Ag Drones.*4\.64/s);
    await fitWeight.fill('30');
    await fitWeight.press('Tab');
    assert.match(await page.locator('#seg-results tbody tr').first().innerText(),/Strata UAV.*4\.55/s);
    await pick('#seg-minimum','4.5');
    assert.match(await text('#seg-summary'), /^1 unique matching prospect/);
    assert.match(await csv('#seg-export'), /"outreachStatus".*"outreachPaused"[\s\S]*"Strata UAV"/);
    await click('#seg-reset');
    await click('[data-view=directory]');
    await outreach('strata-uav');
    await status().selectOption('Do not contact');
    await click('#prospect-outreach [type=submit]');
    await waitText('#prospect-connection','Outreach saved for Strata UAV');
    await click('[data-view=prospects]');
    assert.match(await ranking.nth(0).innerText(),/Pacific Ag Drones/);
    assert.match(await ranking.last().innerText(),/Strata UAV.*Outreach paused/s);
    await pick('#decision-reviewer','Josh');
    await review('strata-uav',null,true);
    await pick('#decision-reviewer','Brandon');
    const blocked = ranking.filter({hasText:'Strata UAV'});
    assert.match(await blocked.innerText(),/Team technical blocker/);
    assert.equal(await blocked.locator('td').nth(1).innerText(),'—');
    await click('[data-view=compare]');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.locator('#seg-charts').isVisible(),true);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow<=1,'Mobile page should not scroll horizontally: '+overflow);
    await click('[data-view=directory]');
    assert.equal(await page.locator('#fp-companies').isVisible(),true);
    await page.getByRole('link',{name:/Customer dashboard/}).click();
    await page.waitForURL('**/sales.html#customers');
    assert.deepEqual(errors,[]);
    console.log('Chromium passed: navigation, combined filters, search/empty state/reset, CSV, weighted ranking, reviewer blocker, outreach persistence and mobile layout.');
  } finally {
    await browser?.close();
    if (server.exitCode===null && server.signalCode===null) {const exited=once(server,'exit');server.kill();await exited;}
    await fs.rm(temp,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});

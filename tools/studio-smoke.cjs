// Run against a local build with Playwright installed. No external AI calls.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

async function test() {
  const browser = await chromium.launch({executablePath: process.env.BROWSER_PATH});
  const page = await browser.newPage({viewport:{width:1280,height:800}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(4500);
  const button = name => page.getByRole('button', {name, exact: typeof name === 'string'});
  const click = name => button(name).first().click();
  const label = name => page.getByLabel(name, {exact:true});
  const shot = async name => {
    if (process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/'+name+'.png'});
  };
  const download = async name => {
    const [file] = await Promise.all([page.waitForEvent('download'), click(name)]);
    return fs.readFile(await file.path());
  };
  const number = async (name, val) => {
    const input = page.getByRole('spinbutton',{name:new RegExp(name)});
    await input.fill(String(val));
    await input.press('Enter');
  };
  const range = async name => {
    const input = label(name);
    const old = await input.inputValue();
    await input.press('ArrowRight');
    assert.notEqual(await input.inputValue(), old, name);
  };
  let online = false, fail = true, delay = false, wav, payload;
  await page.route('**/api/**', async route => {
    const req = route.request();
    if (req.url().endsWith('/health')) return route.fulfill({json:online ?
      {ok:true,engine:'stable-audio',model:'stable-audio-test',supportsAudioToAudio:true} : {ok:false}});
    payload = req.postDataJSON();
    if (req.url().endsWith('/analyze-image') && payload.templateGenre === '东方仙侠') {
      return route.fulfill({json:{analyzer:'local-heuristic',analysis:{
        title:'云海问剑录', genre:'东方仙侠', bpm:82, energy:52,
      }}});
    }
    if (req.url().endsWith('/analyze-image') && payload.templateGenre === '赛博科幻') {
      return route.fulfill({json:{analyzer:'Qwen/Qwen2.5-VL-3B-Instruct',analysis:{
        title:'黑曜王城挽歌', genre:'暗黑奇幻 RPG', bpm:120, energy:82,
      }}});
    }
    if (req.url().endsWith('/analyze-image')) return route.fulfill({json:{analysis:{title:'测试场景', bpm:88}}});
    if (delay) await new Promise(resolve => setTimeout(resolve,1200));
    if (fail) return route.fulfill({status:503,body:'Unavailable'});
    await route.fulfill({json:{audioDataUrl:'data:audio/wav;base64,'+wav.toString('base64'),mimeType:'audio/wav'}});
  });
  try {
    await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
    for (const name of [/黑曜石王城/, /浮空遗迹/, /篝火营地/, /云海仙阁/, /赛博雨夜/]) {
      await click(name);
      assert.equal(await button(name).first().getAttribute('aria-pressed'),'true');
    }
    for (const name of ['15s','30s','60s','90s','120s']) await click(name);
    await page.locator('#genre-select').selectOption('治愈独立');
    await page.locator('#mood-select').selectOption('静谧治愈');
    await page.locator('#key-select').selectOption('C Major');
    await page.locator('#scene-input').fill('海边');
    await label('选择完整曲目叙事结构').selectOption('open_world');
    await click('原声吉他');
    await click('主题曲人声');
    await click('移除概念图');
    await page.locator('aside input[accept^=image]').setInputFiles('src/assets/images/concept_cyber_rain_1796891403492.jpg');
    await page.locator('aside img').waitFor();
    await click('45s');
    await range('作曲速度');
    await range('能量与张力');
    await shot('offline');
    await click('A/B 对比台');
    await page.getByText(/至少需要/).waitFor();
    await click('作品库');
    await click('创作第一首配乐');
    await click('载入示例音轨');
    await click('播放');
    await page.waitForTimeout(500);
    await shot('studio');
    for (const name of ['低频','中频','高频','淡入','淡出','播放速度']) await range(name);
    for (const name of ['音乐厅','幽暗洞穴','哥特教堂']) await click(name);
    await range('混响量');
    await click('试听原声');
    const raw = await download('导出全曲 WAV');
    assert.equal(raw.readUInt32LE(40)/raw.readUInt32LE(28),12);
    await click('恢复混音');
    const processed = await download('导出全曲 WAV');
    assert(!processed.equals(raw));
    await click('重置混音');
    await click('暂停');
    await range('主输出音量');
    await click('静音');
    await click('取消静音');
    assert.equal(await label('主输出音量').inputValue(),'0.86');
    await click('开启循环裁切');
    const canvas = page.locator('canvas');
    await canvas.scrollIntoViewIfNeeded();
    await canvas.press('ArrowRight');
    assert(Number(await canvas.getAttribute('aria-valuenow'))>=1);
    await canvas.press('Space');
    await button('暂停').waitFor();
    await canvas.press('Space');
    await button('播放').waitFor();
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x+1,box.y+60);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width/4,box.y+60,{steps:5});
    await page.mouse.up();
    assert(Math.abs(Number(await page.getByRole('spinbutton').first().inputValue())-3)<0.05);
    await number('起点', 2);
    await number('终点', 8);
    await click('停止播放');
    const loop = await download('导出选区 WAV');
    assert.equal(loop.toString('ascii',0,4),'RIFF');
    assert.equal(loop.readUInt32LE(40)/loop.readUInt32LE(28),6);
    assert(loop.subarray(44).some(x=>x));
    wav = await download('下载原文件');
    assert.equal(wav.readUInt32LE(40)/wav.readUInt32LE(28),12);
    await click('收藏当前曲目');
    await page.locator('[aria-label=收藏当前曲目][aria-pressed=true]').waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    await page.getByText(/选区 6.00/).waitFor();
    console.log('PASS audio, mixer, seek, numeric trim, WAV and persistence');
    const upload = page.locator('aside input[accept="audio/*"]').first();
    await upload.setInputFiles({name:'broken.wav',mimeType:'audio/wav',buffer:Buffer.from('bad')});
    await page.getByRole('alert').waitFor();
    await upload.setInputFiles({name:'Second.wav',mimeType:'audio/wav',buffer:loop});
    await click('进入 A/B 对比');
    await click('开始同步对比');
    await page.keyboard.press('b');
    await page.locator('footer').getByText(/通道 B/).waitFor();
    const a = label('选择 A 对比通道曲目'), b = label('选择 B 对比通道曲目');
    await a.selectOption(await b.inputValue());
    assert.notEqual(await a.inputValue(),await b.inputValue());
    for (const width of [320,390,768,1280]) {
      await page.setViewportSize({width,height:800});
      await click(/作品库/);
      await shot('library'+width);
      for (const name of ['作品库','A/B 对比台','创作与精修']) {
        await click(new RegExp(name));
        const overflow = await page.locator('header, main, footer').evaluateAll(nodes =>
          nodes.map(n=>n.scrollWidth-n.clientWidth));
        assert(overflow.every(n=>n<=1),width+' '+name+' '+overflow);
        if(width===390) await shot(name.startsWith('A')?'ab':'mobile'+name);
      }
    }
    await click(/作品库/);
    await click('已收藏');
    assert.equal(await page.locator('tbody tr').count(),1);
    await label('搜索作品').fill('missing');
    await click('清除筛选');
    assert.equal(await page.locator('tbody tr').count(),2);
    page.once('dialog', d=>d.dismiss());
    await click('删除曲目');
    assert.equal(await page.locator('tbody tr').count(),2);
    page.once('dialog', d=>d.accept());
    await click('删除曲目');
    await page.locator('tbody tr').nth(1).waitFor({state:'detached'});
    console.log('PASS import, A/B, responsive navigation, library, cancel and delete');
    await click('新建配乐');
    online = true;
    await click(/本地模式/);
    await click(/云海仙阁/);
    await click('解析画面并更新作曲参数');
    await page.getByText(/仅更新速度和能量/).waitFor();
    assert.equal(await page.locator('#track-title-input').inputValue(),'青崖云海问剑行');
    assert.equal(await page.locator('#genre-select').inputValue(),'东方仙侠');
    assert.equal(await label('作曲速度').inputValue(),'82');
    await click(/赛博雨夜/);
    await click('解析画面并更新作曲参数');
    await page.getByText(/解析结果与场景模板不符/).waitFor();
    assert.equal(await page.locator('#genre-select').inputValue(),'赛博科幻');
    assert.equal(await label('作曲速度').inputValue(),'112');
    await page.locator('aside input[accept^=image]').setInputFiles('src/assets/images/concept_dark_citadel_1796891403227.jpg');
    await click('解析画面并更新作曲参数');
    await page.getByRole('heading',{name:'测试场景'}).waitFor();
    await click('15s');
    await page.locator('aside input[accept="audio/*"]').last().setInputFiles({name:'ref.wav',mimeType:'audio/wav',buffer:wav});
    await range('参考曲重编强度');
    await click(/基于参考音频生成/);
    await page.getByRole('alert').waitFor();
    assert(payload.referenceAudioBase64 && payload.durationSeconds===15 && payload.bpm===88);
    fail=false;
    delay=true;
    await click(/基于参考音频生成/);
    await click('停止等待');
    await page.getByText(/已停止等待/).waitFor();
    delay=false;
    await click(/基于参考音频生成/);
    await click('复用作曲参数');
    assert.equal(await page.locator('#track-title-input').inputValue(),'测试场景');
    await click(/转为安静探索版/);
    await page.getByPlaceholder(/可选：补充/).fill('soft strings');
    await click('开启循环裁切');
    await number('终点',9);
    await click(/派生「/);
    await page.getByText(/已自动预装/).waitFor();
    assert(payload.referenceAudioBase64 && payload.durationSeconds===9);
    assert(payload.variationDirection.includes('soft strings'));
    assert.equal(Buffer.from(payload.referenceAudioBase64,'base64').readUInt32LE(24),44100);
    await click('A/B 对比台');
    assert.notEqual(await a.inputValue(),await b.inputValue());
    console.log('PASS simulated AI, retry, remix, variation and auto comparison');
    assert.deepEqual(errors,[]);
  } catch (error) {
    await shot('failure');
    console.error(errors);
    throw error;
  } finally { await browser.close(); }
}
test().catch(error=>{ console.error(error); process.exitCode=1; });

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

async function atomicWrite(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, data);
    // Windows scanners can briefly hold either file. Keep the existing
    // file intact and retry the same rename, without re-downloading.
    for (let attempt=0;;attempt++) {
      try { await fs.rename(temporary,file); break; }
      catch (error) {
        if (attempt>=4 || !['EPERM','EBUSY','EACCES'].includes(error.code)) throw error;
        await new Promise(resolve=>setTimeout(resolve,50*2**attempt));
      }
    }
  }
  finally { await fs.rm(temporary, { force: true }).catch(() => {}); }
}
async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}
// DDS and SDY use WebP inside a URL ending in .jpg.
function validPicture(bytes) {
  if(!bytes||bytes.length<100)return false;
  return (bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217)||
    (bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'&&bytes.readUInt32LE(4)+8===bytes.length)||
    (bytes.toString('hex',0,8)==='89504e470d0a1a0a'&&bytes.toString('ascii',bytes.length-8,bytes.length-4)==='IEND');
}
const list = (value) => Array.isArray(value) ? value : value?.data || [];
const safeName = (value) => String(value).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 180);
class DataCache {
  constructor(root, seed, notify = () => {}) {
    this.root = root; this.seed = seed; this.notify = notify; this.running = null;
    this.status = { phase: 'ready', completed: 0, total: 0 };
    this.pendingImages = new Map();
  }
  emit(patch) { Object.assign(this.status, patch); this.notify(this.status); }
  async log(message) {
    await fs.mkdir(this.root, { recursive: true });
    await fs.appendFile(path.join(this.root, 'diagnostic.log'), `${new Date().toISOString()} ${message}\n`).catch(() => {});
  }
  async read(name) {
    return await readJson(path.join(this.root, name), null) || await readJson(path.join(this.seed, name), []);
  }
  async englishFace(source,background=false) {
    const name=path.basename(source);
    if(!/^\d+\.jpg$/.test(name)||path.dirname(source)!==path.join(this.root,'cards'))return source;
    const stat=await fs.stat(source);
    const target=path.join(this.root,'display-en-v2',name+'-'+stat.size+'-'+Math.floor(stat.mtimeMs)+'.jpg');
    if(this.pendingImages.has(target))return this.pendingImages.get(target);
    const task=fs.access(target).catch(async()=>{
      await atomicWrite(target,await displayCard(await fs.readFile(source)));
      if(background)await new Promise(resolve=>setTimeout(resolve,12));
    }).then(()=>target).finally(()=>this.pendingImages.delete(target));
    this.pendingImages.set(target,task);
    return task;
  }
  async ensureImage(type, filename) {
    if(this.lookup){
      const file=await this.lookup(type+'/'+filename).catch(()=>null);
      if(file)return file;
    }
    if (type !== 'cards' || !/^\d+\.jpg$/.test(filename)) return null;

    const key = type+'/'+filename;
    if (this.pendingImages.has(key)) return this.pendingImages.get(key);
    // Visible content gets its own single slot, alongside the sequential background queue.
    const previous = this.visibleRequest || Promise.resolve();
    const task = previous.catch(() => {}).then(async () => {
      const target = path.join(this.root, key);
      try { await fs.access(target); return target; } catch {}
      const bytes = await this.request(`https://images.ygoprodeck.com/images/cards/${filename}`, true);
      await atomicWrite(target, bytes);
      await new Promise(resolve => setTimeout(resolve, 200));
      return target;
    }).finally(() => this.pendingImages.delete(key));
    this.visibleRequest = task;
    this.pendingImages.set(key, task);
    return task;
  }
  async request(url, image = false) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !['db.ygoprodeck.com', 'images.ygoprodeck.com'].includes(parsed.hostname)) throw new Error('Download host not allowed');
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(30000), redirect: 'error' });
        if (!response.ok) {
          const error = new Error(`HTTP ${response.status}`);
          error.missing = image && [404,410].includes(response.status);
          throw error;
        }
        if (!image) return await response.json();
        const bytes = Buffer.from(await response.arrayBuffer());
        if (!validPicture(bytes)) throw new Error('Incomplete picture');
        return bytes;
      } catch (error) {
        if (error.missing || attempt === 2) throw error;
        await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
      }
    }
  }
  update(force = false,launch = false) {
    if (!this.running) this.running = this.performUpdate(force,launch).finally(() => { this.running = null; });
    return this.running;
  }
  async performUpdate(force,launch) {
    let manifest = await readJson(path.join(this.root, 'manifest.json'), { images: {} });
    const seedImages = await readJson(path.join(this.seed, 'image-manifest.json'), {});
    manifest.images ||= {};
    try {
      this.emit({ phase: 'checking',databaseChanged:false,failures:0,message:'',productAvailable:null });
      let cards = list(await this.read('cards.json'));
      let products = list(await this.read('products.json'));
      if(launch||force||!cards.length||Date.now()-(manifest.checkedAt||0)>86400000){
        const version = await this.request('https://db.ygoprodeck.com/api/v7/checkDBVer.php');
        const sets = await this.request('https://db.ygoprodeck.com/api/v7/cardsets.php');
        if(!Array.isArray(sets)||!sets.length)throw Error('Invalid product catalog');
        const setsHash=crypto.createHash('sha256').update(JSON.stringify(sets)).digest('hex');
        if (!cards.length || !products.length || manifest.schema!==3 || setsHash!==manifest.setsHash || JSON.stringify(version) !== JSON.stringify(manifest.version)) {
          const payload = await this.request('https://db.ygoprodeck.com/api/v7/cardinfo.php?misc=yes');
          manifest.setsHash=setsHash;
          if (!Array.isArray(payload.data) || !payload.data.length || !Array.isArray(sets) || !sets.length) throw new Error('Invalid remote database');
          cards = payload.data;
          const previous = new Map(products.map(p => [p.set_name, p]));
          products = sets.map(p => ({ ...previous.get(p.set_name), ...p, image: `/data/products/${safeName(p.set_code)}.jpg` }));
          await atomicWrite(path.join(this.root, 'cards.json'), JSON.stringify({ data: cards, updatedAt: new Date().toISOString() }));
          await atomicWrite(path.join(this.root, 'products.json'), JSON.stringify(products));
          manifest.version = version;
          manifest.schema = 3;
          await this.onCatalog?.(cards);
          this.emit({ databaseChanged: true });
        }
        manifest.checkedAt = Date.now();
        await atomicWrite(path.join(this.root, 'manifest.json'), JSON.stringify(manifest));
      }
      const jobs = new Map();
      for (const p of products) if (p.set_image && p.set_code) jobs.set(`products/${safeName(p.set_code)}.jpg`, p.set_image);
      for (const card of cards) for (const img of card.card_images || []) {
        if (Number.isSafeInteger(img.id)) jobs.set(`cards/${img.id}.jpg`, img.image_url);
      }

      this.emit({ phase: 'images', total: jobs.size, completed: 0, cardsCompleted:0, productsCompleted:0, cardsTotal:[...jobs.keys()].filter(k=>k.startsWith('cards/')).length, productsTotal:[...jobs.keys()].filter(k=>k.startsWith('products/')).length });
      let failures = 0, consecutive = 0, dirty = 0;
      const entries=[...jobs];let next=0;
      const worker=async()=>{
      while(next<entries.length){
        const [relative,url]=entries[next++];
        const target = path.join(this.root, relative);
        const seeded = path.join(this.seed, relative);
        const localStat=await fs.stat(target).catch(()=>null);const local=Boolean(localStat);const info=localStat||await fs.stat(seeded).catch(()=>null);const expected=manifest.images[relative]||(!local?seedImages[relative]:null);
        let valid=!force&&info?.size>100&&expected?.size===info.size&&(!local||expected.mtimeMs===info.mtimeMs);
        if(!valid){const existing=await fs.readFile(local?target:seeded).catch(()=>null);const digest=existing&&crypto.createHash('sha256').update(existing).digest('hex');valid=validPicture(existing)&&(!expected||expected.sha256===digest);if(valid&&local)manifest.images[relative]={sha256:digest,size:info.size,mtimeMs:info.mtimeMs};}
        let available = valid;
        if (!valid) {
          try {
            // Visible requests and background caching share a single write.
            let task=this.pendingImages.get(relative);
            if(!task){
              task=this.request(url,true).then(async bytes=>{
                await atomicWrite(target,bytes);return target;
              }).finally(()=>this.pendingImages.delete(relative));
              this.pendingImages.set(relative,task);
            }
            const bytes=await fs.readFile(await task);
            consecutive=0;dirty++;
            available = true;
            manifest.images[relative] = { sha256: crypto.createHash('sha256').update(bytes).digest('hex'), size: bytes.length,mtimeMs:(await fs.stat(target)).mtimeMs };
          } catch (error) { failures++; consecutive=error.missing?0:consecutive+1; await this.log(`${relative}: ${error.message}`); }
          if(dirty>=64){await atomicWrite(path.join(this.root,'manifest.json'),JSON.stringify(manifest));dirty=0;}
          await new Promise(resolve => setTimeout(resolve, 480));
          if (consecutive >= 3) throw new Error('Download paused: network unavailable. Resuming at next launch.');
        }
        if(available&&!valid&&relative.startsWith('cards/'))this.onImage?.(Number(path.basename(relative,'.jpg')));
        this.status.completed++;
        this.status[relative.startsWith('cards/') ? 'cardsCompleted' : 'productsCompleted']++;
        if(relative.startsWith('products/') && available && !valid) this.emit({ productAvailable:path.basename(relative,'.jpg') });
        if (this.status.completed % 100 === 0) this.emit({});
      }
      };
      const results=await Promise.allSettled([worker(),worker(),worker()]);
      const failed=results.find(r=>r.status==='rejected');
      if(failed)throw failed.reason;
      await atomicWrite(path.join(this.root,'manifest.json'),JSON.stringify(manifest));
      if (consecutive && failures===jobs.size) throw new Error('Network unavailable. Resuming at next launch.');
      this.emit({ phase: failures ? 'partial' : 'complete', failures });
    } catch (error) {
      await atomicWrite(path.join(this.root,'manifest.json'),JSON.stringify(manifest)).catch(()=>{});
      await this.log(error.message);
      this.emit({ phase: 'offline', message: error.message });
    }
    return this.status;
  }
}
module.exports = { DataCache, atomicWrite, readJson, validPicture };

async function displayCard(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  const sharp = require('sharp');
  const decoded = await sharp(bytes).toColourspace('srgb').raw()
    .toBuffer({resolveWithObject:true}).catch(() => null);
  if (!decoded) return bytes;
  const {data,info} = decoded;
  require('./print-band.cjs')(data,info);
  return sharp(data,{raw:info}).jpeg({quality:95}).toBuffer();
}

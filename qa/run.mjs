// 敬語なおしの検査。問題の作り方（3つの難しさ×種類×何千問）・正しい言い方が1つだけか・今日の5問と上級の組み方（3年分）・
// とことんの並び（何百回）・通しで遊ぶ・まちがい・ヒント・続きから・上級・練習・とことん・敬語帳・実績・カレンダー・あとから・古いタブ・
// 出典・スマホ幅・PWA・引き継ぎコード・見やすさを確かめる。
// 使い方: node qa/run.mjs   失敗があれば終了コード 1。結果は qa-report/report.md。
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { checkTransfer } from "./transfer-check.mjs";
import { checkSwStall } from "./sw-check.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) });
const firstClose = async (q) => { if (await q.locator("#howto[open]").count()) await q.click("#howto-ok"); if (await q.evaluate(() => !!(window.Core && Core.coach && Core.coach.active()))) { await q.evaluate(() => { Core.coach.leave(); scrollTo(0, 0); }); await q.waitForTimeout(100); } }; // はじめての練習の吹き出しをやめてホームへ（sync-template の migrateFirstQa が足した）
const req = createRequire(import.meta.url);
const G = req(path.join(root, "gen.js"));

// ---- 1. 問題の作り方（ブラウザを使わない）----
// 指針（第2章）の動詞の表：どの言い方がどの種類か。正しい言い方・まちがいの言い方を、この表で別に見直す
const SON = ["いらっしゃ", "おっしゃ", "なさ", "召し上が", "下さ", "御覧にな", "おいでにな", "お読みにな", "お使いにな", "お答えにな", "御利用にな", "お待ちにな", "お書きにな", "お選びにな", "お持ちにな", "お帰りにな", "御存じ", "御案内くださ"];
const K1 = ["伺", "申し上げ", "拝見", "頂", "お目に掛", "拝借", "差し上げ", "存じ上げ", "お届けし", "お知らせし", "お送りし", "お渡しし"];
const K2 = ["参り", "申し", "いたし", "おり"];
const typeOf = (t) => (K1.some((w) => t.startsWith(w)) ? "k1" : K2.some((w) => t.startsWith(w) && !t.startsWith("申し上げ")) ? "k2" : SON.some((w) => t.startsWith(w)) || /なさい|(られ|かれ|われ)(ま|て)/.test(t) ? "son" : "x");
{
  const bad = [], keys = [new Set(), new Set(), new Set()], N = 3000;
  for (const id of G.KIND_IDS) {
    const lv = G.K[id].lv;
    for (let s = 0; s < N; s++) {
      const tag = `${lv}:${id}|qa${s}`, P = G.make(tag), why = [];
      if (!P) { bad.push(tag + " 作れない"); continue; }
      const ts = P.choices.map((c) => c.t);
      if (P.choices.length < 3 || P.choices.length > 4) why.push(`選び肢が${P.choices.length}つ`);
      if (P.choices.filter((c) => c.ok).length !== 1 || !P.choices[P.ans] || !P.choices[P.ans].ok || P.choices[P.ans].t !== P.ok) why.push("正しいのが1つでない");
      if (new Set(ts).size !== ts.length) why.push("同じ言い方が2つ");
      if (P.choices.some((c) => !c.ok && (!c.why || /\{|undefined/.test(c.why)))) why.push("まちがいの理由が無い");
      if ([P.who, P.pre, P.word, P.post, P.rule, ...ts].some((x) => typeof x !== "string" || /undefined|NaN|null|\{|\}/.test(x))) why.push("文がおかしい");
      if (P.word === P.ok) why.push("元の言葉がそのまま正しい");
      if ([...(P.pre + P.word + P.post)].length > 40) why.push("文が40字より長い");
      if (JSON.stringify(G.make(tag)) !== JSON.stringify(P)) why.push("同じ種で同じ問題にならない");
      keys[lv].add(P.key);
      if (why.length && bad.length < 5) bad.push(tag + " " + why.join("・"));
    }
  }
  check(`問題：${G.KIND_IDS.length}種類×${3000}問で、正しい言い方がちょうど1つ・選び肢3〜4つ・まちがいに理由・文が40字以内`, bad.length === 0, bad.join(" / "));
  check("問題の組み合わせは難しさごとに300通りより多い（同じ問題ばかりにならない）", keys.every((k) => k.size > 300), keys.map((k) => k.size).join(","));
  // 正しい言い方の種類（尊敬語・謙譲語Ⅰ・謙譲語Ⅱ）を、指針の動詞の表から別に見て、問題の種類と合うか
  const mism = [];
  for (const id of G.KIND_IDS) for (let s = 0; s < 200; s++) { const P = G.make(`${G.K[id].lv}:${id}|ty${s}`), t = typeOf(P.ok); if (t !== P.type && mism.length < 6) mism.push(`${id}:${P.ok}=${t}`); }
  check("正しい言い方の種類（尊敬語・謙譲語Ⅰ・謙譲語Ⅱ）が、指針の動詞の表と合う", mism.length === 0, mism.join(","));
  // まちがいの言い方：相手の行為の問題に謙譲語、自分・身内の問題に尊敬語が入っていて、正しい言い方と同じ種類のものが無い
  const same = [];
  for (const id of G.KIND_IDS) for (let s = 0; s < 200; s++) {
    const P = G.make(`${G.K[id].lv}:${id}|ng${s}`);
    for (const c of P.choices) if (!c.ok) { const t = typeOf(c.t); if (t === P.type && !/^(gos|dek|osu|kur|sag|gor)$/.test(c.w) && same.length < 6) same.push(`${id}:${c.t}`); }
  }
  check("まちがいの言い方に、正しい言い方と同じ種類の敬語を入れない（まちがいの形として指針が示すものだけは別）", same.length === 0, same.join(","));
  const k2pl = G.KIND_IDS.filter((id) => G.K[id].type === "k2" && Array.from({ length: 200 }, (_, s) => G.make(`${G.K[id].lv}:${id}|p${s}`)).some((P) => P.choices.some((c) => !c.ok && c.w === "pl")));
  check("謙譲語Ⅱの問題に、丁寧語だけの言い方（これも正しい）をまちがいとして並べない", k2pl.length === 0, k2pl.join(","));
  const famBad = [];
  for (const id of ["famgo", "famto", "famson"]) for (let s = 0; s < 200; s++) { const P = G.make(`${G.K[id].lv}:${id}|f${s}`); if (P.choices.some((c) => !c.ok && typeOf(c.t) === "k2")) famBad.push(id); }
  check("身内の問題は、謙譲語Ⅱ（参る・申す）だけが正しい（指針 p.23）", famBad.length === 0, famBad.slice(0, 3).join(","));
  const longs = Object.entries(G.WHY).filter(([, w]) => [...w].length > 60);
  check("まちがいの理由は60字以内（やさしい日本語）・出典は文化庁のページ", longs.length === 0 && /^https:\/\/www\.bunka\.go\.jp\//.test(G.SRC.u) && /^https:\/\/www\.bunka\.go\.jp\//.test(G.SRC.top), longs.map((x) => x[0]).join(","));
  check("指針で不適切とされる形は、正しい言い方に出ない（お〜できる・ご〜される・お〜しますか・身内に尊敬語）", G.KIND_IDS.every((id) => { for (let s = 0; s < 100; s++) { const P = G.make(`${G.K[id].lv}:${id}|z${s}`); if (/でき|され|しますか$/.test(P.ok)) return false; } return true; }));
  check("人の名前は作り話だけ（実在の人をまねない）", !/[A-Za-z]{3,}/.test(G.UP.join("") + G.FAM.join("")));
}
{
  // 今日の5問・上級の組み方（3年分）
  const bad = [], cover = new Set();
  const d0 = Date.parse("2026-11-07");
  for (let i = 0; i < 365 * 3; i++) {
    const d = new Date(d0 + i * 864e5).toISOString().slice(0, 10), dl = G.dailyTags(d), hl = G.hardTags(d);
    const kinds = dl.map((t) => t.split(/[:|]/)[1]);
    if (dl.length !== 5 || dl.map((t) => t[0]).join() !== "0,0,1,1,2" || new Set(kinds).size !== 5 || dl.some((t) => !G.make(t))) bad.push(d + " 今日");
    if (G.K[kinds[0]].type !== "son" || G.K[kinds[1]].type !== "k1") bad.push(d + " やさしいの種類");
    if (hl.length !== 3 || hl.some((t) => t[0] !== "2" || !G.make(t)) || new Set(hl.map((t) => t.split(/[:|]/)[1])).size !== 3 || hl.some((t) => t.split(/[:|]/)[1] === kinds[4])) bad.push(d + " 上級");
    if (JSON.stringify(dl) !== JSON.stringify(G.dailyTags(d))) bad.push(d + " 同じにならない");
    if (i < 60) [...dl, ...hl].forEach((t) => cover.add(t.split(/[:|]/)[1]));
  }
  check("今日の5問（やさしい2＝尊敬語と謙譲語Ⅰ・ふつう2・むずかしい1、種類は重ねない）と上級（3問、今日のむずかしいと別）を3年分作れる", bad.length === 0, bad.slice(0, 5).join(","));
  // 上級が前の日と同じ種類になる偏り（2026-12-22 に 62%）：2026-12-24 から回して選ぶ。過去の日は変えない
{
  const kd = (d) => G.hardTags(d).map((t) => t.split(/[:|]/)[1]), day = (n) => new Date(Date.parse("2026-12-24") + n * 864e5).toISOString().slice(0, 10);
  let ov = 0, n = 0, same = true, dup = 0, tod = 0;
  const seen = new Set();
  for (let i = 1; i < 800; i++) {
    const a = kd(day(i - 1)), b = kd(day(i)); n += 3; ov += b.filter((x) => a.includes(x)).length;
    b.forEach((x) => seen.add(x)); if (new Set(b).size !== 3) dup++;
    if (b.includes(G.dailyTags(day(i))[4].split(/[:|]/)[1])) tod++;
    if (JSON.stringify(G.hardTags(day(i))) !== JSON.stringify(G.hardTags(day(i)))) same = false;
  }
  check("上級：2026-12-24 から、前の日の上級と同じ種類が出ない（800日）・同じ日は同じ・今日のむずかしいと別", ov === 0 && same && dup === 0 && tod === 0, `重なり${ov}/${n} 重複${dup} 今日と同じ${tod}`);
  check("上級に出る種類は6つ以上（1日3種類を重ならずに出すには6種類以上要る）・足した3種類が出る", G.kindsOn(2, "2026-12-24").length >= 6 && G.HARD_NEW.every((id) => seen.has(id) && G.K[id].lv === 2), [...seen].join(","));
  // 過去の日の問題を変えない：2026-11-07〜12-23 の今日の5問・上級の並びの印（足す前の gen.js で測った値）
  const old = []; for (let i = 0; i < 47; i++) { const d = new Date(Date.parse("2026-11-07") + i * 864e5).toISOString().slice(0, 10); old.push(d, ...G.dailyTags(d), ...G.hardTags(d)); }
  check("過去の日（2026-11-07〜12-23）の今日の5問・上級は、種類を足す前と同じ", G.seedOf(old.join(",")) === 3624712861 && old.every((t) => !/gozonji|zonji|renketsu/.test(t)), G.seedOf(old.join(",")));
  // 足した3種類の中身（指針 p.25・27・31〜32）：正しいのは1つ、不適切とされる形は正しい言い方に出ない、まちがいに理由
  const nb = [];
  for (const id of G.HARD_NEW) for (let s = 0; s < 400; s++) {
    const P = G.make(`2:${id}|nw${s}`);
    if (id === "gozonji" && P.ok !== "御存じですか") nb.push(id + P.ok);
    if (id === "zonji" && (P.ok !== "存じ上げております" || P.choices.some((c) => !c.ok && /存じ上げ|存じて|存じま/.test(c.t)))) nb.push(id + P.ok);
    if (id === "renketsu" && (!/^(御案内くださいました|いらっしゃいました)$/.test(P.ok) || !P.choices.some((c) => c.w === "ren" && /てくださ/.test(c.t)) || /して(くださ|いただ)|伺っ/.test(P.ok))) nb.push(id + P.ok);
  }
  check("足した3種類（御存じ・存じ上げる・敬語連結）：正しい言い方は指針のとおり1つだけ。「伺ってくださる」「御案内してくださる」は正しいに出ない", nb.length === 0, nb.slice(0, 4).join(","));
}
check("ふた月のうちに、ほとんどの種類が出る", cover.size >= G.KIND_IDS.length - 3, cover.size + "種類");
}

// ---- 2. ファイルの中身 ----
const html = readFileSync(path.join(root, "index.html"), "utf8"), gen = readFileSync(path.join(root, "gen.js"), "utf8");
// ひな形の写し（<!-- 名前:begin〜end -->）はゲームの言葉ではないので外し、Core.kofi・Core.KOFI は写す前の形にもどして見る（shared-workflows の sync-template が足した）
const gameOwn = (t) => t.replace(/<!-- ([a-z0-9-]+):begin[\s\S]*?<!-- \1:end -->/g, "").split("${Core.KOFI}").join("https://ko-fi.com/satouaaaaa").replace(/Core\.kofi\(("(?:[^"\\]|\\.)*"), ("(?:[^"\\]|\\.)*")\)/g, (m, a, b) => "`<p class=\"note kofi\">" + JSON.parse(a) + "、<a href=\"https://ko-fi.com/satouaaaaa\" target=\"_blank\" rel=\"noopener\">Ko-fi でコーヒー1杯の応援</a>をもらえると、" + JSON.parse(b) + "の励みになります（任意・遊ぶのはずっと無料）。</p>`");
const ext = [...html.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map((m) => m[1]).filter((u) => !/^https:\/\/fonts\.googleapis\.com(\/|$)|^https:\/\/ko-fi\.com\/satouaaaaa$/.test(u));
check("外から読むのは文字（Google Fonts）だけ。スクリプト・広告・解析を入れない（出典のリンクは押したときに開くだけ）", ext.length === 0 && ![...html.matchAll(/<script[^>]+src="([^"]+)"/g)].some((m) => /^(https?:)?\/\//.test(m[1])), ext.join(","));
check("CSP で通信先を自分だけにしている", (html.match(/connect-src([^;"]*)/) || [])[1]?.trim() === "'self'");
check("Math.random は練習・とことんの種だけ（今日の5問・上級は日付の乱数。gen.js には無い）", (html.match(/Math\.random/g) || []).length === 2 && !/Math\.random/.test(gen));
check("乱数は sort の比較の中で引かない（ブラウザで引く回数が変わる）", !/\.sort\(\s*\([^)]*\)\s*=>[^\n;]*\b(R|rng|rand|Math\.random)\s*\(/.test(html + gen));
check("一行の式の途中にコメント // を足さない（行の残りが消える。rosen-hitofude 2026-11-04）", !/;\s*\/\/[^\n]*;\s*\w/.test(gen.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n")));
check("画面にお笑いの言葉を入れない（本物っぽく）", !/お笑い|ギャグ|ツッコミ|なんでやねん|（うそ）/.test(html + gen));
check("チケット・回数制限・鍵で開くモードを入れない（好きなだけ遊べる）", !/🎫|チケット|すると開く|🔒/.test(gameOwn(html) + gen));
check("出典：敬語の指針へのリンクを、このゲームについてと敬語帳に出す", /SRC\.u/.test(html) && (html.match(/G\.SRC\.u/g) || []).length >= 2 && /敬語の指針/.test(G.SRC.t));
check("画面の HTML に ${ が出ない書き方（'…' の中に ${ を書かない）", !/'[^'\n]*\$\{[^'\n]*'/.test(html.split("<script>").pop()));
check("引き継ぎ：transfer.js をゲームの script より前に、このゲームの記録のキーだけで読む", /<script src="transfer\.js" data-game="keigo-naoshi" data-keys="keigo-v1"><\/script>\s*<\/head>/.test(html) && html.indexOf('src="transfer.js"') < html.indexOf('src="gen.js"') && /data-hk/.test(html) && existsSync(path.join(root, "transfer.js")));
{ const og = (k) => (html.match(new RegExp(`<meta (?:property|name)="${k}" content="([^"]+)"`)) || [])[1] || "";
  const png = readFileSync(path.join(root, "og.png"));
  check("SNS で貼ると絵と題が出る（OGP・1200×630・絶対URL）", og("og:title") && og("og:description") && og("og:image") === "https://satou-aaaaa.github.io/keigo-naoshi/og.png" && og("twitter:card") === "summary_large_image" && png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630); }
{ const fy = readFileSync(path.join(root, ".github/ISSUE_TEMPLATE/feedback.yml"), "utf8");
  check("感想フォームの name が3字以上（2字だとフォームが出ない。shared-workflows incidents/2026-11-05-feedback-form-not-shown.md）", [...((fy.match(/^name:\s*(.+)$/m) || [])[1] || "").trim()].length >= 3);
  check("感想フォームは名前・メールを聞かない", /id: fun/.test(fy) && !/id: (name|email|mail)/.test(fy) && /labels: \["感想"\]/.test(fy)); }
check("README の URL のすぐ後ろに全角の字を続けない（Link check が URL の一部と読む）", !/https?:\/\/[\x21-\x7e]*[^\x00-\x7f]/.test(readFileSync(path.join(root, "README.md"), "utf8").replace(/\]\(https?:\/\/[^)\s]+\)/g, "").replace(/<https?:\/\/[^>\s]+>/g, "")));
{ const sw = readFileSync(path.join(root, "sw.js"), "utf8"), mf = JSON.parse(readFileSync(path.join(root, "manifest.webmanifest"), "utf8"));
  const shell = JSON.parse(sw.match(/SHELL = (\[[^\]]+\])/)[1]);
  check("PWA：sw.js は画面のファイルを全部保存し（引き継ぎの transfer.js も）、取り直しで古い画面を入れず、外へ何も送らない", ["./index.html", "./gen.js", "./transfer.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"].every((f) => shell.includes(f)) && /cache: "reload"/.test(sw) && !/https?:\/\//.test(sw.replace(/^\/\/.*$/gm, "")));
  { const st = await checkSwStall(sw); check("PWA：sw.js は本文の途中で通信が止まっても4秒で保存した画面を返す（shared-workflows template/qa/sw-check.mjs）", st.ok, JSON.stringify(st)); }
  check("PWA：manifest にアイコン2つと名前がある", mf.name === "敬語なおし" && mf.icons.length >= 2 && mf.start_url === "./"); }

// ---- 3. ブラウザで遊ぶ ----
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = createServer((rq, res) => {
  const p = decodeURIComponent(new URL(rq.url, "http://x").pathname), f = path.join(root, p === "/" ? "index.html" : p);
  if ((f !== root && !f.startsWith(root + path.sep)) || !existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); res.end(readFileSync(f));
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
const TODAY = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
// 0時をまたぐ実行でも、検査の「今日」とページの「今日」がずれないよう、どの context も始めに決めた今日の昼で時計を止める（shared-workflows incidents/2026-12-01-qa-midnight-crossing.md）
const unpinnedBrowser = Object.create(browser);
{ const nc = browser.newContext.bind(browser); unpinnedBrowser.newContext = nc; browser.newContext = async (o) => { const c = await nc(o); await c.clock.setFixedTime(new Date(TODAY + "T03:00:00Z")); return c; }; }
const dayBefore = (n) => new Date(Date.parse(TODAY) - n * 864e5).toISOString().slice(0, 10);
async function newPage(w = 390, ctx) {
  const c = ctx || await browser.newContext({ viewport: { width: w, height: 800 } });
  await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED|net::/.test(m.text())) errors.push(m.text()); });
  await p.goto(url); await p.waitForTimeout(200);
  return p;
}
const closeHow = async (p) => { await firstClose(p); };
const ansOf = (p) => p.evaluate(() => __kn.cur().P.ans);
const wrongOf = (p) => p.evaluate(() => { const c = __kn.cur(), g = __kn.goneOf(); return c.P.choices.map((_, j) => j).filter((j) => j !== c.P.ans && !c.wrong.includes(j) && !g.includes(j)); });
const mem = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("keigo-v1") || "{}"));
async function solve(p, { wrong = 0 } = {}) {
  for (let i = 0; i < wrong; i++) { const w = (await wrongOf(p))[0]; if (w !== undefined) await p.click(`[data-j="${w}"]`); }
  await p.click(`[data-j="${await ansOf(p)}"]`);
  await p.waitForSelector(".verdict");
}

try {
  const p = await newPage();
  check("はじめて開くと遊び方が出る", await p.locator("#core-coach").waitFor({ timeout: 3000 }).then(() => true, () => false));
  await firstClose(p);
  check("「わかった」を押したその場で遊び方を見た記録が残る", (await mem(p)).tut === true);
  {
    // Esc を押した直後に読み直しても出ない（close の知らせは遅れて届くので cancel でも残す。10回）
    let ok = 0;
    for (let i = 0; i < 10; i++) {
      const q = await newPage();
      await q.keyboard.press("Escape");
      if ((await mem(q)).tut === true) ok++;
      await q.context().close();
    }
    check("遊び方を Esc で閉じた直後に記録が残る（10回）", ok === 10, ok + "/10");
  }
  {
    const e = await newPage();
    await e.keyboard.press("Escape"); await e.waitForTimeout(100);
    const shut = await e.locator("#howto[open]").count() === 0;
    await e.reload(); await e.waitForTimeout(200);
    check("遊び方を Esc で閉じたあと、開き直しても遊び方が出ない", shut && await e.locator("#howto[open]").count() === 0 && (await mem(e)).tut === true);
    await e.context().close();
  }
  check("ホームに今日の見るところ・上級・とことん・練習が最初から出る（鍵なし）", (await p.textContent("#tip")).includes("今日の見るところ") && await p.locator("#go-h:not([disabled])").count() === 1 && await p.locator("#go-e").count() === 1 && await p.locator("#go-p").count() === 1);

  // 今日の5問：1問目はまちがえてから、2問目はヒント2回、ほかはそのまま
  await p.click("#go-d");
  const tags = await p.evaluate(() => __kn.load().runs.d.list);
  check("今日の5問は日付から決まる（gen.js の dailyTags と同じ）", JSON.stringify(tags) === JSON.stringify(G.dailyTags(TODAY)));
  check("問題の画面：場面・線の言葉・選び肢（名前つきで高さ44px以上）", await p.locator(".who b").count() === 1 && await p.locator(".card .w").count() === 1 && await p.locator(".ch").count() >= 3 && (await p.$$eval(".ch", (b) => b.filter((x) => !x.getAttribute("aria-label") || Math.round(x.getBoundingClientRect().height) < 44).length)) === 0);
  const w0 = (await wrongOf(p))[0];
  await p.click(`[data-j="${w0}"]`);
  check("まちがえると「✕」の印・破線・取り消し線と、理由の知らせ（色だけで分けない）・role=status", await p.locator(".ch.bad").count() === 1 && (await p.textContent(".ch.bad .mk")) === "✕" && (await p.evaluate(() => getComputedStyle(document.querySelector(".ch.bad")).borderStyle)) === "dashed" && (await p.textContent("#msg")).startsWith("✕ ちがう：") && await p.getAttribute("#msg", "role") === "status");
  check("まちがえた言い方は押せなくなり、選び直せる", await p.locator(".ch.bad:disabled").count() === 1 && await p.locator(".ch:not(:disabled)").count() >= 2);
  await p.reload(); await p.waitForTimeout(150); await p.click("#go-d");
  check("途中で閉じても続きから（まちがえた印のまま）", await p.locator(".ch.bad").count() === 1 && await p.evaluate(() => __kn.cur().i) === 0);
  await solve(p);
  check("正しく直すと、文が直り「✓」・きまり・敬語の種類と指針のページ・★2（まちがい1回）", await p.locator(".card .w.fixed").count() === 1 && (await p.textContent(".ch.good .mk")) === "✓" && (await p.textContent(".verdict")).includes("きまり：") && /指針 p\.\d/.test(await p.textContent(".verdict")) && (await p.getAttribute(".verdict .stars", "aria-label")) === "星2つ");
  await p.click("#next");
  await p.click("#hint");
  const typeName = await p.evaluate(() => __kn.cur().P.typeName);
  check("ヒント1は「だれの行為か」と敬語の種類（答えの言い方は言わない）", (await p.textContent("#hintbox")).includes(typeName) && !(await p.textContent("#hintbox")).includes(await p.evaluate(() => __kn.cur().P.ok)) && await p.locator(".ch.gone").count() === 0);
  await p.click("#hint");
  check("ヒント2はまちがいを消して2つにしぼる・ヒントは2回まで", await p.locator(".ch:not(:disabled)").count() === 2 && await p.locator("#hint:disabled").count() === 1 && await p.locator(".ch.gone .mk").first().textContent() === "－");
  await solve(p);
  check("ヒント2回は★1（2回以上）", (await p.getAttribute(".verdict .stars", "aria-label")) === "星1つ");
  await p.click("#next");
  for (let i = 2; i < 5; i++) { await solve(p); await p.click("#next"); }
  await p.waitForTimeout(150);
  const s1 = await mem(p);
  check("5問で結果：今日の記録に問題ごとのまちがい（1・2・0・0・0）・直した問題 5", JSON.stringify(s1.days[TODAY]?.m) === "[1,2,0,0,0]" && s1.qs === 5);
  const share = await p.textContent(".share");
  const words = G.dailyTags(TODAY).flatMap((t) => { const P = G.make(t); return [P.ok, P.word]; });
  check("シェアの文に問題と答えを出さない（印だけ）", /第\d+回/.test(share) && /🟢/.test(share) && !words.some((n) => share.includes(n)), share);
  check("まちがいのある日は Ko-fi の一言を出さない", await p.locator(".kofi").count() === 0);
  check("結果に「あと少しの実績」と、続けて遊ぶ・上級のボタン・直した言葉の一覧", await p.locator("#achnext").count() === 1 && await p.locator("#go-e").count() === 1 && await p.locator("#go-h").count() === 1 && await p.locator(".rlist > div").count() === 5);
  check("敬語帳に直した種類が載る", Object.keys(s1.dex).length === 5);
  await p.click("#back");
  check("今日を終えたら、ホームは「今日の結果を見る」", (await p.textContent("#go-d")).includes("結果"));
  // 上級：ヒントなし・3問・むずかしい
  await p.click("#go-h");
  check("上級はヒントのボタンが無い・3問・むずかしい", await p.locator("#hint").count() === 0 && (await p.evaluate(() => __kn.load().runs.h.list.length)) === 3 && (await p.evaluate(() => __kn.cur().P.lv)) === 2);
  for (let i = 0; i < 3; i++) { await solve(p); await p.click("#next"); }
  await p.waitForTimeout(150);
  check("上級の記録は hdays に入る", (await mem(p)).hdays[TODAY]?.m.length === 3);
  // 練習：記録を増やさない
  await p.click("#back"); await p.click("#go-p"); await p.click('.lv button[data-t="1"]');
  const before = await mem(p);
  for (let i = 0; i < 5; i++) { await solve(p); await p.click("#next"); }
  await p.waitForTimeout(150);
  const after = await mem(p);
  check("練習は今日の記録を増やさない（敬語帳・直した問題はふえる）", JSON.stringify(after.days) === JSON.stringify(before.days) && after.qs === before.qs + 5 && after.recent.length === 5);
  // 敬語帳：集めたきまりは中身、まだのものは中身を出さない
  await p.click("#back"); await p.click("#go-dex");
  const nk = await p.locator(".bk[data-id]").count();
  check("敬語帳：集めたきまりは「→」の言い換え、まだのものは中身を出さない・敬語の種類の説明と出典", nk >= 5 && (await p.textContent(".bk[data-id] b")).includes("→") && await p.locator(".bk.no").count() === G.KIND_IDS.length - nk && await p.locator(".types li").count() === 4 && await p.locator(".src a").count() === 1);
  // とことん：まちがえても終わらない・ヒントも何度でも・ここで降りるで終わる
  await p.click("#back"); await p.click("#go-e");
  check("とことんは、鍵もライフも無く始まる", await p.evaluate(() => __kn.load().runs.e.list.length) >= 18 && !(await p.textContent("header")).match(/🌸|🎫|❤/));
  await solve(p); await p.click("#next");
  await solve(p, { wrong: 2 }); await p.click("#next");
  await p.click("#hint"); await p.click("#hint"); await solve(p); await p.click("#next");
  check("とことん：まちがい2回・ヒント2回でも終わらず続く", await p.locator(".card").count() === 1 && await p.evaluate(() => __kn.cur().i) === 3);
  await p.reload(); await p.waitForTimeout(150);
  check("とことんは開き直すと続きから", (await p.textContent("#go-e")).includes("続きから"));
  await p.click("#go-e"); await p.click("#quit"); await p.waitForTimeout(150);
  check("「ここで降りる」で終わり、まちがいなしの数が自己ベストに残る（1問）", (await mem(p)).ebest === 1 && (await p.textContent("#eres")).includes("3問") && !(await mem(p)).runs.e);
  await p.click("#back"); await p.click("#go-e"); await solve(p);
  check("とことん：直し終えた直後でも「ここで降りる」で終われる（数も今の問題まで）", (await p.textContent("#quit")).includes("1問") && (await p.click("#quit"), await p.waitForTimeout(150), (await p.textContent("#eres")).includes("1問")));
  {
    // とことんは使い切る前に、むずかしいを20問ずつ足して終わらない
    const r = await p.evaluate(() => { const s = __kn.load(); s.runs.e = { mode: "e", date: __kn.todayKey(), id: "t", list: __kn.endlessList([]), res: [], cur: null, clean: 0, t0: 1 }; s.runs.e.res = s.runs.e.list.slice(0, s.runs.e.list.length - 2).map(() => ({ m: 0 })); localStorage.setItem("keigo-v1", JSON.stringify(s)); __kn.play("e"); return __kn.load().runs.e.list.length; });
    check("とことんは終わらない（残りが少なくなったら20問足す）", r >= 40, r);
    await p.click("#quit"); await p.waitForTimeout(100);
  }
  {
    const bad = await p.evaluate((d) => { const k = "keigo-v1", o = JSON.parse(localStorage.getItem(k)); const keepS = localStorage.getItem(k);
      o.days[d] = { m: [] }; o.hdays[d] = { m: [0, 0] }; o.runs.x = { date: d, id: "z", list: [], res: [] }; o.runs.y = { mode: "d", date: d, id: "z", list: ["0:iku|a"], res: [{ m: 0 }, { m: 0 }] }; o.runs.z = { mode: "d", date: d, id: "z", list: ["0:constructor|a"], res: [] }; o.runs.w = { mode: "d", date: d, id: "z", list: ["1:iku|a"], res: [] };
      localStorage.setItem(k, JSON.stringify(o)); const s = __kn.load(); localStorage.setItem(k, keepS);
      return [!s.days[d] || s.days[d].m.length === 5, !s.hdays[d], !s.runs.x, !s.runs.y, !s.runs.z, !s.runs.w]; }, dayBefore(20));
    check("引き継ぎ：問題の数と合わない結果・mode の無い回・知らない種類・難しさのちがう回は読まない", bad.every(Boolean), JSON.stringify(bad));
  }
  {
    const q = await newPage(); await closeHow(q);
    await q.evaluate(() => { const s = JSON.parse(localStorage.getItem("keigo-v1")) || { v: 1 }; s.ebest = '<img id="xss" src=x>'; s.qs = '"><b id="xss2">'; s.dex = { iku: '"><i id="xss3">', "<x>": 3 }; s.recent = [{ a: 1 }]; s.runs = { e: { mode: "e", id: "x", date: "2026-11-07", list: ["0:iku|1"], res: [], life: 2, cur: { i: 0, tag: "0:iku|1", wrong: ['"><s id="xss5">'], hints: 0 } }, h: { list: "bad", res: [] }, p: { mode: "p", id: "y", date: "2026-11-07", list: ["9:iku|1"], res: [] }, d: { mode: "d", id: "z", date: "x", list: ["0:iku|1"], res: [] } }; s.days = { "2026-11-07": { m: "x" }, bad: { m: [0] }, "2026-02-30": { m: [0] } }; localStorage.setItem("keigo-v1", JSON.stringify(s)); });
    await q.reload(); await q.waitForTimeout(250);
    const st = await q.evaluate(() => __kn.load());
    check("記録の形を直す：数の所の文字は0に・知らない種類・形のちがう途中経過と日ごとの記録は捨てる・前の版のライフは読まない", st.ebest === 0 && st.qs === 0 && st.dex.iku === 0 && !("<x>" in st.dex) && st.recent.length === 0 && st.runs.e && st.runs.e.cur === null && !("life" in st.runs.e) && !("h" in st.runs) && !("p" in st.runs) && !("d" in st.runs) && Object.keys(st.days).length === 0);
    await q.click("#go-e").catch(() => {}); await q.waitForTimeout(150);
    check("記録の文字を HTML として出さない", await q.locator("#xss, #xss2, #xss3, #xss5").count() === 0);
    await q.context().close();
  }
  await p.click("#back"); await p.click("#go-ach");
  check("実績は13個で、腕前・集める・続けるの3つの組", await p.locator(".ach").count() === 13 && await p.locator(".agrp").count() === 3 && await p.locator(".ach.got").count() >= 2);
  check("達成した実績は ✓ の文字も付く（色だけで分けない）", (await p.textContent(".ach.got b")).startsWith("✓"));
  await p.click("#back"); await p.click("#f-about");
  check("このゲームについて：作り話であること・敬語の種類・出典のリンク", (await p.textContent("#about")).includes("作り話") && (await p.textContent("#about")).includes("謙譲語Ⅱ") && await p.locator("#about .src a").count() === 2);
  await p.context().close();

  // 全部まちがいなしの日は Ko-fi を1回だけ
  {
    const q = await newPage(); await closeHow(q); await q.click("#go-d");
    for (let i = 0; i < 5; i++) { await solve(q); await q.click("#next"); }
    await q.waitForTimeout(150);
    check("全部まちがいなしで初めて終えたときだけ Ko-fi の一言", await q.locator(".kofi").count() === 1 && (await q.textContent(".big")).includes("まちがいゼロ"));
    await q.click("#back"); await q.click("#go-d");
    check("結果をもう一度見ても Ko-fi は出さない", await q.locator(".kofi").count() === 0);
    await q.context().close();
  }

  // とことん・練習の並び：何百回作っても、1回の中で同じ問題が出ない・続けて同じ種類が出ない・最近の問題を避ける
  {
    const q = await newPage(); await closeHow(q);
    const r = await q.evaluate(() => { let dup = 0, sameK = 0, len = 1e9, hitRecent = 0; const recent = __kn.endlessList([]).slice(0, 20).map((t) => __kn.G.make(t).key);
      for (let n = 0; n < 300; n++) { const L = __kn.endlessList(recent), keys = L.map((t) => __kn.G.make(t).key); len = Math.min(len, L.length); if (new Set(keys).size !== keys.length) dup++; for (let i = 1; i < L.length; i++) if (L[i].split(/[:|]/)[1] === L[i - 1].split(/[:|]/)[1]) sameK++; hitRecent += keys.filter((k) => recent.includes(k)).length; }
      return { dup, sameK, len, hitRecent }; });
    check("とことんの並びを300回作って、1回の中で同じ問題なし・続けて同じ種類なし・最近の問題を出さない・20問", r.dup === 0 && r.sameK === 0 && r.hitRecent === 0 && r.len === 20, JSON.stringify(r));
    await q.context().close();
  }

  // カレンダー・あとから：過去の日の記録を置いて見る
  {
    const q = await newPage();
    await q.evaluate(([d2, d3]) => { localStorage.setItem("keigo-v1", JSON.stringify({ v: 1, tut: true, days: { [d2]: { m: [0, 0, 0, 0, 0] }, [d3]: { m: [1, 0, 0, 2, 0] } }, hdays: {}, adays: {}, dex: {}, runs: {}, kofi: {}, ach: {}, ebest: 0, qs: 0, recent: [] })); }, [dayBefore(2), dayBefore(3)]);
    await q.reload(); await q.waitForTimeout(150);
    check("ホームの「続けて」は、きのうを休んだら — （休んだ日を責めない）", (await q.textContent(".stats")).includes("—"));
    await q.click("#go-cal");
    const lateList = await q.evaluate(() => __kn.lateDays(__kn.load()));
    const exp = [1, 4, 5, 6, 7].map(dayBefore).filter((d) => d >= "2026-11-07");
    check("カレンダー：取りこぼした過去7日（第1回より後）を押せる", JSON.stringify(lateList) === JSON.stringify(exp), lateList.join(","));
    if (lateList.length) {
      const d = lateList[0];
      if (!(await q.locator(`.cal .miss[data-k="${d}"]`).count())) await q.click("#prev");
      await q.click(`.cal .miss[data-k="${d}"]`);
      check("あとから：その日の今日の5問と同じ問題", JSON.stringify(await q.evaluate((d) => __kn.load().runs["a:" + d].list, d)) === JSON.stringify(G.dailyTags(d)));
      for (let i = 0; i < 5; i++) { await solve(q); await q.click("#next"); }
      await q.waitForTimeout(150);
      const s = await mem(q);
      check("あとからは adays に入り、今日の記録・続けた日には数えない", s.adays[d] && !s.days[d] && (await q.locator(".share").count()) === 0 && (await q.locator(".kofi").count()) === 0);
    } else check("あとから：第1回の日（2026-11-07）より後に取りこぼした日が無いうちは、押せる日が出ない", (await q.locator(".cal .miss").count()) === 0);
    await q.context().close();
  }

  // 古いタブ：同じ問題を2つのタブで開き、片方で終えたら、もう片方は二重に入れない
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
    const a = await newPage(390, ctx); await closeHow(a); await a.click("#go-d");
    const b = await ctx.newPage(); b.on("pageerror", (e) => errors.push(e.message)); await b.goto(url); await b.waitForTimeout(150); await b.click("#go-d");
    const ans = await ansOf(b);
    await solve(a);
    await b.click(`[data-j="${ans}"]`);
    await b.waitForTimeout(200);
    const s = await mem(a);
    check("古いタブで同じ問題を押しても二重に数えない", s.runs.d.res.length === 1 && s.qs === 1);
    await a.click("#next"); await b.goto(url); await b.waitForTimeout(150); await b.click("#go-d");
    await a.click("#hint"); await a.click("#hint");
    await b.click("#hint");
    check("別のタブで使ったヒントの数を減らさない", (await mem(a)).runs.d.cur.hints === 2);
    await ctx.close();
  }

  // スマホ幅でもはみ出さない・押す所は44px以上
  {
    const bad = [], small = [];
    for (const w of [320, 390]) {
      const q = await newPage(w); await closeHow(q);
      for (const go of [null, "#go-d", "solve", "#go-cal", "#go-dex", "#go-ach", "#go-e", "#go-p"]) {
        if (go === "solve") { await solve(q); }
        else if (go) { await q.goto(url); await q.waitForTimeout(100); await q.click(go); }
        await q.waitForTimeout(100);
        const ov = await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (ov > 0) bad.push(`${w}px ${go || "ホーム"} ${ov}px`);
        small.push(...(await q.$$eval("button:not([disabled]), a[href]", (bs) => bs.filter((b) => b.checkVisibility() && !b.closest(".cal")).filter((b) => Math.round(b.getBoundingClientRect().height) < 44 || Math.round(b.getBoundingClientRect().width) < 44).map((b) => (b.id || b.className || b.textContent).slice(0, 20)))).map((x) => `${w}/${go}:${x}`));
      }
      await q.context().close();
    }
    check("幅320pxでも横にはみ出さない", bad.length === 0, bad.join(" / "));
    check("押せる所は高さ・幅44px以上", small.length === 0, [...new Set(small)].slice(0, 8).join(","));
  }
  {
    // 長い文の問題でも幅320pxで文と選び肢がはみ出さない（全部の種類）
    const q = await newPage(320); await closeHow(q);
    const over = [];
    for (const id of G.KIND_IDS) {
      const tag = `${G.K[id].lv}:${id}|wide`;
      await q.evaluate((t) => { const s = __kn.load(); s.runs.p = { mode: "p", date: __kn.todayKey(), id: "w", list: [t], res: [], cur: null, t0: 1 }; localStorage.setItem("keigo-v1", JSON.stringify(s)); __kn.play("p"); }, tag);
      const ov = await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (ov > 0) over.push(id);
    }
    check("全部の種類の問題が、幅320pxではみ出さない", over.length === 0, over.join(","));
    await q.context().close();
  }
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 700 } });
    await ctx.addInitScript(() => localStorage.setItem("a11y-v1", JSON.stringify({ read: true, cvd: true, calm: true, say: true, ruby: true })));
    const q = await newPage(390, ctx); await closeHow(q);
    const r = await q.evaluate(() => { window.scrollTo(0, 1e5); const f = document.querySelector("footer").getBoundingClientRect(); return [scrollY, Math.round(f.bottom), innerHeight, getComputedStyle(document.documentElement).position]; });
    check("見やすさの設定を全部入れても、いちばん下まで動ける（html が固定されない）", r[0] > 0 && r[1] <= r[2] && r[3] === "static", r.join(","));
    await ctx.close();
  }
  // キーボードだけで遊べる（Tab と Enter）
  {
    const q = await newPage(); await closeHow(q);
    await q.focus("#go-d"); await q.keyboard.press("Enter"); await q.waitForTimeout(100);
    await q.focus(`[data-j="${await ansOf(q)}"]`); await q.keyboard.press("Enter");
    await q.waitForTimeout(100);
    check("キーボードだけで言い方を選んで直せる", await q.locator(".verdict").count() === 1);
    await q.context().close();
  }
} catch (e) { check("ブラウザでの検査が最後まで動く", false, e.stack.split("\n").slice(0, 3).join(" ")); }

// 引き継ぎコード（shared-workflows template/qa/transfer-check.mjs）
try {
  const sample = { "keigo-v1": JSON.stringify({ v: 1, tut: true, days: { "2026-11-07": { m: [0, 1, 0, 0, 2] } }, hdays: {}, adays: {}, dex: { iku: 2, famgo: 1, dekiru: 1 }, runs: {}, kofi: {}, ach: {}, ebest: 7, qs: 12, recent: [], t: 1 }) };
  await checkTransfer({ browser: unpinnedBrowser, url, game: "keigo-naoshi", sample, check, open: async (pg) => { await firstClose(pg); } });
} catch (e) { check("引き継ぎの検査が最後まで動く", false, e.message.split("\n")[0]); }
  { const c = await browser.newContext(); const r = await c.newPage(); const big = []; // 題が h1{flex:1} で縦に伸び（伸びない形と比べて4pxより高ければ失敗）、iPad の縦で大きなすき間が出た（shared-workflows incidents/2026-11-07-title-stretched.md）
    for (const [w, h] of [[820, 1180], [390, 844], [1280, 800]]) { await r.setViewportSize({ width: w, height: h }); await r.goto(url); await r.waitForTimeout(200); await r.keyboard.press("Escape"); await r.waitForTimeout(100);
      const v = await r.evaluate(() => { const e = [...document.querySelectorAll(".title")].find((x) => x.offsetParent); if (!e) return null; const h = e.getBoundingClientRect().height; const f = e.style.flex; e.style.flex = "none"; const n = e.getBoundingClientRect().height; e.style.flex = f; return h - n; });
      if (v === null || v > 4) big.push(`${w}x${h}:${v === null ? "題なし" : "+" + Math.round(v) + "px"}`); }
    check("ホームの題は縦長の画面でも縦に伸びない（820×1180・390×844・1280×800）", big.length === 0, big.join(" ")); await c.close(); }
// 保存できないとき：帯 #savewarn でちょうど1つ知らせ、2秒たっても残り、保存できるようになったら消える（2026-11-17。黙って記録が消えないように）
{
  const cw = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await cw.addInitScript(() => { window.__origSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new Error("full"); }; });
  const pw = await cw.newPage(); await pw.goto(url); await pw.waitForTimeout(300);
  const nW = () => pw.evaluate(() => document.querySelectorAll("#savewarn").length);
  if (!(await pw.isVisible("#howto-ok"))) await firstClose(pw).then(() => pw.evaluate(() => openHow()));
  await firstClose(pw); await pw.waitForTimeout(100);
  const n1 = await nW(), txt = await pw.evaluate(() => (document.getElementById("savewarn") || {}).textContent || "");
  await pw.waitForTimeout(2000); const n2 = await nW();
  await pw.evaluate(() => { Storage.prototype.setItem = window.__origSetItem; });
  await firstClose(pw).then(() => pw.evaluate(() => openHow())); await firstClose(pw); await pw.waitForTimeout(100); const n3 = await nW();
  check("保存できないブラウザで遊ぶと、帯（#savewarn）でちょうど1つ知らせ、2秒たっても残る・保存できるようになったら消える", n1 === 1 && n2 === 1 && txt.includes("保存できませんでした") && n3 === 0, JSON.stringify([n1, n2, n3, txt]));
  await cw.close();
}
// 知らせ（.toast）が出ているあいだも、その下のボタンを押せる（2026-11-17。知らせがボタンをふさがないように）
{
  const ct = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const pt = await ct.newPage(); await pt.goto(url); await pt.waitForTimeout(300);
  const at = await pt.evaluate(() => { const d = document.getElementById("howto"); if (d && d.open && d.close) d.close(); toast("おしらせの検査"); const t = [...document.querySelectorAll(".toast")].pop(), r = t.getBoundingClientRect(), b = document.createElement("button"); b.id = "qa-under"; b.textContent = "下"; b.style.cssText = "position:fixed;left:0;bottom:0;width:100%;height:" + (innerHeight - r.top + 10) + "px;z-index:1"; b.onclick = () => { b.dataset.hit = "1"; }; document.body.appendChild(b); return { x: r.left + r.width / 2, y: r.top + r.height / 2, pe: getComputedStyle(t).pointerEvents }; });
  await pt.mouse.click(at.x, at.y); await pt.waitForTimeout(50);
  const hit = await pt.evaluate(() => { const b = document.getElementById("qa-under"), on = !!document.querySelector(".toast"), h = b.dataset.hit === "1"; b.remove(); return on && h; });
  check("知らせ（.toast）が出ているあいだも、その下のボタンを押せる（pointer-events:none）", at.pe === "none" && hit, JSON.stringify(at));
  await ct.close();
}
await browser.close();
server.close();
check("画面のエラーが無い", errors.length === 0, errors.slice(0, 3).join(" | "));

{ // 見やすさ・読みやすさ・偏り（shared-workflows template/qa/a11y.mjs の写し）
  const { spawnSync } = await import("node:child_process");
  const a = spawnSync(process.execPath, [path.join(root, "qa", "a11y.mjs")], { encoding: "utf8", env: process.env });
  check("見やすさ・読みやすさの検査（qa/a11y.mjs。中身は qa-report/a11y.md）", a.status === 0, (a.stdout.match(/^- ❌.*$/gm) || []).join(" / ") || (a.status ? a.stderr.slice(-300) : ""));
}

const ng = results.filter((r) => !r.ok);
const md = `# 敬語なおし QA\n\n${results.map((r) => `- ${r.ok ? "✅" : "❌"} ${r.name}${r.detail ? `（${r.detail}）` : ""}`).join("\n")}\n\n${ng.length ? `❌ ${ng.length}件` : `✅ ${results.length}項目すべて通過`}\n`;
mkdirSync(path.join(root, "qa-report"), { recursive: true });
writeFileSync(path.join(root, "qa-report/report.md"), md);
console.log(md);
process.exit(ng.length ? 1 : 0);

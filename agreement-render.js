// ============================================================
// 協議書 JPG 組版（瀏覽器 Canvas 版）
// 版面逐項比照伺服器版 render.py：A4 直式 1654x2339（200dpi 等效）、
// 標題、四條款全文、同意聲明、借用人資料、簽章欄（簽名＋公司大小章）、
// 歸還欄、公司資訊與頁尾。座標、字體級數、行高皆與 render.py 相同。
// ============================================================
(function () {
'use strict';

var W = 1654, H = 2339;
var MARGIN = 90;
var BLUE = '#1663c7', DARK = '#18202c', GRAY = '#60708c',
LIGHT_LINE = '#cdd6e2', YELLOW = '#ffc400';
var FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei","Heiti TC",sans-serif';

var CLAUSES = [
'第一條、借用人於借用代步車前，應提供實體駕照，供貳輪嶼股份有限公司（下稱本公司）核對。代步車車輛資訊如下：車牌號碼、廠牌／型號、顏色、里程數（詳如本協議書所載）。借用人須聽從本公司人員說明車輛各項功能狀況，並與現場人員確認車輛外觀、功能有無瑕疵。',
'第二條、借用期間為自通知交付日起兩日內，借用人應於期間屆滿前，準時將代步車歸還至原門市交付地點。若逾期未歸還，借用人應自第三日起，每逾一日支付本公司新臺幣 300 元作為使用補償，至實際返還為止。',
'第三條、借用人於使用期間應依通常使用方式使用代步車，並須遵守道路交通安全規則，並盡善良管理人之注意義務保管車輛，且不得將代步車轉介他人使用。借用人於使用期間所產生之一切停車費用（含路邊停車、停車場收費等），均應由借用人自行負擔，不得要求本公司代為繳納。借用人因故意或過失致車輛受損、滅失，或因違反道路交通安全規則而受有行政處分時，均應由借用人負擔一切賠償責任（包括但不限於車輛毀損之維修費用、車輛維修期間之實際營業損失、交通違規罰鍰、律師費用及訴訟費用等）。若因此涉及刑事案件，借用人應自行承擔刑事責任。',
'第四條、借用人若提供不實駕照資料，或使用期間因借用人故意或過失而發生事故，致借用人本人、本公司、本公司人員或其他第三人受有損害（包括但不限於生命、身體、精神、財產、工作等損失），借用人應負擔一切民、刑事責任並賠償一切損害（包括但不限於：所受損害、所失利益、律師費用及訴訟費用）。借用人同意本公司依個人資料保護法蒐集、處理及利用借用人之個人資料；其他未盡事宜，依相關法令及誠信原則處理。'
];
var AGREE_TEXT = '本人已詳細閱讀並同意〈貳輪嶼代步車出借協議書〉之所有內容，確認所填資料均屬實，並同意遵守與承擔相關責任。';

function rocDate(isoDate) {
if (!isoDate) return '中華民國 年 月 日';
var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(isoDate);
if (!m) return isoDate;
return '中華民國 ' + (+m[1] - 1911) + ' 年 ' + (+m[2]) + ' 月 ' + (+m[3]) + ' 日';
}

function setFont(ctx, size, bold) {
ctx.font = (bold? '700 ': '400 ') + size + 'px ' + FONT;
}

// 與 render.py 的 wrap() 相同：逐字量測寬度換行，\n 強制斷行。
function wrap(ctx, text, maxW) {
var lines = [], cur = '';
for (var i = 0; i < text.length; i++) {
var ch = text[i];
if (ch === '\n') { lines.push(cur); cur = ''; continue;}
if (ctx.measureText(cur + ch).width <= maxW) cur += ch;
else { lines.push(cur); cur = ch;}
}
if (cur) lines.push(cur);
return lines;
}

function loadImage(src) {
return new Promise(function (resolve, reject) {
var img = new Image();
img.onload = function () { resolve(img);};
img.onerror = reject;
img.src = src;
});
}

var sealsCanvasPromise = null;
// 大小章：比照 render.py 的 _paste_seals，白底轉透明
// （alpha = 255 - 三通道最小值），之後以 239x159 貼入。
function getSealsCanvas() {
if (!sealsCanvasPromise) {
sealsCanvasPromise = loadImage('assets/company-seals.png').then(function (img) {
var c = document.createElement('canvas');
c.width = img.naturalWidth; c.height = img.naturalHeight;
var x = c.getContext('2d');
x.drawImage(img, 0, 0);
var d = x.getImageData(0, 0, c.width, c.height), p = d.data;
for (var i = 0; i < p.length; i += 4) {
var darkest = Math.min(p[i], p[i + 1], p[i + 2]);
p[i + 3] = 255 - darkest;
}
x.putImageData(d, 0, 0);
return c;
}).catch(function () { return null;});
}
return sealsCanvasPromise;
}

// 等比例置中貼入簽名（同 render.py 的 _paste_signature）。
function pasteSignature(ctx, img, box) {
if (!img) return;
var bw = box[2] - box[0], bh = box[3] - box[1];
var scale = Math.min(bw / img.naturalWidth, bh / img.naturalHeight);
var nw = Math.max(1, Math.round(img.naturalWidth * scale));
var nh = Math.max(1, Math.round(img.naturalHeight * scale));
ctx.drawImage(img, box[0] + (bw - nw) / 2, box[1] + (bh - nh) / 2, nw, nh);
}

// 附件頁：證件影本（身分證/駕照正反面）組版，或從舊 JPG 擷取既有附件段。
// extras.photos：{ idFront, idBack, licFront, licBack } 照片 dataURL（可缺）
// extras.carryJpg：舊協議 JPG dataURL；無新照片時，把舊 JPG 第 1 頁以下
// （附件段）原樣接回新 JPG，歸還補簽重組時附件不遺失。
async function buildAttachment_(extras) {
extras = extras || {};
var photos = extras.photos || {};
var items = [
{ key: 'idFront', label: '身分證正面' },
{ key: 'idBack', label: '身分證反面' },
{ key: 'licFront', label: '駕照正面' },
{ key: 'licBack', label: '駕照反面' }
].filter(function (it) { return photos[it.key]; });
if (items.length) {
var cols = 2, gap = 20;
var cellW = Math.floor((W - MARGIN * 2 - gap) / cols);
var imgH = 460, labelH = 46, rowH = labelH + imgH + 22;
var rows = Math.ceil(items.length / cols);
var headH = 96;
var h = headH + rows * rowH + 30;
var c = document.createElement('canvas');
c.width = W; c.height = h;
var x = c.getContext('2d');
x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, h);
x.textBaseline = 'top';
x.fillStyle = BLUE;
x.fillRect(MARGIN, 18, W - MARGIN * 2, 52);
setFont(x, 30, true);
x.fillStyle = '#ffffff';
x.fillText('附件：證件影本', MARGIN + 18, 18 + 9);
x.fillStyle = DARK;
for (var i = 0; i < items.length; i++) {
var img = await loadImage(photos[items[i].key]).catch(function () { return null; });
var col = i % cols, row = Math.floor(i / cols);
var cx = MARGIN + col * (cellW + gap), cy = headH + row * rowH;
setFont(x, 27, true);
x.fillStyle = DARK;
x.fillText(items[i].label, cx, cy);
var by = cy + labelH;
x.strokeStyle = LIGHT_LINE; x.lineWidth = 2;
x.strokeRect(cx, by, cellW, imgH);
if (img) {
var sc = Math.min(cellW / img.naturalWidth, imgH / img.naturalHeight);
var nw = Math.max(1, Math.round(img.naturalWidth * sc));
var nh = Math.max(1, Math.round(img.naturalHeight * sc));
x.drawImage(img, cx + (cellW - nw) / 2, by + (imgH - nh) / 2, nw, nh);
}
}
return c;
}
if (extras.carryJpg) {
var old = await loadImage(extras.carryJpg).catch(function () { return null; });
if (old && old.naturalWidth === W && old.naturalHeight > H) {
var ah = old.naturalHeight - H;
var cc = document.createElement('canvas');
cc.width = W; cc.height = ah;
var cx2 = cc.getContext('2d');
cx2.fillStyle = '#ffffff'; cx2.fillRect(0, 0, W, ah);
cx2.drawImage(old, 0, H, W, ah, 0, 0, W, ah);
return cc;
}
}
return null;
}

// ag：協議欄位物件（欄位名同後台 agreements 分頁）
// sigs：{ borrower, returner, handler} 簽名 dataURL（可為 null）
// extras：{ photos, carryJpg }（可缺，見 buildAttachment_）
// 回傳 Promise<dataURL(jpeg)>
async function composeAgreementJPG(ag, sigs, extras) {
sigs = sigs || {};
var canvas = document.createElement('canvas');
canvas.width = W; canvas.height = H;
var ctx = canvas.getContext('2d');
ctx.fillStyle = '#ffffff';
ctx.fillRect(0, 0, W, H);
ctx.textBaseline = 'top';

var x0 = MARGIN, x1 = W - MARGIN;
var contentW = x1 - x0;
var col2 = x0 + Math.floor(contentW / 2);
var y = 64;

// 標題
setFont(ctx, 52, true);
ctx.fillStyle = BLUE;
var title = '貳輪嶼代步車出借協議書';
var tw = ctx.measureText(title).width;
ctx.fillText(title, (W - tw) / 2, y);
y += 84;
ctx.fillStyle = YELLOW;
ctx.fillRect(x0, y, contentW, 6);
y += 28;

// 條款全文
setFont(ctx, 27, false);
ctx.fillStyle = DARK;
CLAUSES.forEach(function (clause) {
wrap(ctx, clause, contentW).forEach(function (line) {
ctx.fillText(line, x0, y); y += 40;
});
y += 14;
});

// 同意聲明
y += 4;
setFont(ctx, 26, true);
wrap(ctx, '☑ ' + AGREE_TEXT, contentW).forEach(function (line) {
ctx.fillText(line, x0, y); y += 40;
});
y += 22;

// 借用人資料標題條
function headerBar(text) {
ctx.fillStyle = BLUE;
ctx.fillRect(x0, y, contentW, 52);
setFont(ctx, 30, true);
ctx.fillStyle = '#ffffff';
ctx.fillText(text, x0 + 18, y + 9);
ctx.fillStyle = DARK;
return y + 72;
}
y = headerBar('');

function field(label, value, lx, ly) {
setFont(ctx, 28, true);
ctx.fillStyle = DARK;
ctx.fillText(label, lx, ly);
var lw = ctx.measureText(label).width;
setFont(ctx, 28, false);
ctx.fillText(value || '', lx + lw + 8, ly);
}

field('借用人：', ag.borrower_name, x0, y);
field('身分證字號：', ag.id_number, col2, y);
y += 48;
field('聯絡電話：', ag.phone, x0, y);
field('車輛交付時間：', rocDate(ag.delivery_date), col2, y);
y += 48;
field('聯絡地址：', ag.address, x0, y);
y += 48;
var idc = ag.id_copy? '☑': '☐';
var lic = ag.license_copy? '☑': '☐';
field('借車憑證留存：', idc + ' 身分證正反面影本　' + lic + ' 駕照正反面影本', x0, y);
y += 48;
var veh = '車牌號碼：' + (ag.loaner_plate || '') + '　廠牌／型號：' + (ag.brand_model || '') +
'　顏色：' + (ag.color || '') + '　里程數：' + (ag.mileage || '') + ' 公里';
setFont(ctx, 28, false);
wrap(ctx, veh, contentW).forEach(function (line) {
ctx.fillText(line, x0, y); y += 42;
});
y += 18;
ctx.fillStyle = LIGHT_LINE;
ctx.fillRect(x0, y, contentW, 2);
ctx.fillStyle = DARK;
y += 24;

// 簽章欄
var sigBoxH = 170;
field('', '', x0, y);
field('', '', col2, y);
y += 44;
var borrowerImg = sigs.borrower? await loadImage(sigs.borrower).catch(function () { return null;}): null;
pasteSignature(ctx, borrowerImg, [x0 + 10, y, col2 - 30, y + sigBoxH]);
var seals = await getSealsCanvas();
if (seals) ctx.drawImage(seals, x1 - 245, y + 5, 239, 159);
setFont(ctx, 25, false);
var compLines = ['貳輪嶼股份有限公司', '統一編號：83560226',
'登記地址：台中市北屯區崇德路二段416號9樓之1', '聯絡電話：04-24228555'];
var cy = y + 6;
compLines.forEach(function (line) {
wrap(ctx, line, contentW / 2 - 20).forEach(function (wl) {
ctx.fillText(wl, col2, cy); cy += 36;
});
});
y += sigBoxH + 22;
ctx.fillStyle = LIGHT_LINE;
ctx.fillRect(x0, y, contentW, 2);
ctx.fillStyle = DARK;
y += 24;

// 歸還欄
y = headerBar('');
field('車輛歸還時間：', ag.return_date? rocDate(ag.return_date): '', x0, y);
var odTxt = (ag.overdue_days === null || ag.overdue_days === undefined || ag.overdue_days === '')
? '': ag.overdue_days + ' 天';
var oaTxt = (ag.overdue_amount === null || ag.overdue_amount === undefined || ag.overdue_amount === '')
? '': '新臺幣 ' + ag.overdue_amount + ' 元';
field('逾期天數：', odTxt, col2, y);
y += 48;
field('使用補償：', oaTxt, x0, y);
y += 56;
field('歸還人簽名：', ag.returner_name, x0, y);
field('經辦人簽名：', ag.handler_name, col2, y);
y += 44;
var returnerImg = sigs.returner? await loadImage(sigs.returner).catch(function () { return null;}): null;
var handlerImg = sigs.handler? await loadImage(sigs.handler).catch(function () { return null;}): null;
pasteSignature(ctx, returnerImg, [x0 + 10, y, col2 - 30, y + 130]);
pasteSignature(ctx, handlerImg, [col2 + 10, y, x1 - 10, y + 130]);
y += 130 + 26;

// 頁尾
ctx.fillStyle = LIGHT_LINE;
ctx.fillRect(x0, y, contentW, 2);
y += 18;
setFont(ctx, 24, false);
ctx.fillStyle = GRAY;
ctx.fillText('借用人簽署時間（台北）：' + (ag.signed_at || ''), x0, y);
y += 36;
ctx.fillText('本文件由南台中小幫手電子簽約系統產生，作為出借紀錄留底。', x0, y);

var attach = await buildAttachment_(extras);
if (!attach) return canvas.toDataURL('image/jpeg', 0.9);
var out = document.createElement('canvas');
out.width = W; out.height = H + attach.height;
var octx = out.getContext('2d');
octx.fillStyle = '#ffffff';
octx.fillRect(0, 0, out.width, out.height);
octx.drawImage(canvas, 0, 0);
octx.drawImage(attach, 0, H);
return out.toDataURL('image/jpeg', 0.88);
}

window.NTHRender = {
composeAgreementJPG: composeAgreementJPG,
CLAUSES: CLAUSES,
AGREE_TEXT: AGREE_TEXT,
rocDate: rocDate
};
})();

// ============================================================
// 南台中小幫手（GitHub 混合版）— 前端主程式
// 資料層：呼叫 Google Apps Script 後台（契約見 apps-script/Code.gs）。
// 所有請求一律帶 token；POST 用 Content-Type: text/plain 送 JSON 字串，
// 避開 Apps Script 的 CORS preflight；GET 用 query 參數。
// ============================================================
(function () {
  'use strict';

  var CFG = window.NTH_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- 通關碼 gate（展示級防護） ---------- */
  function gatePassed() {
    return sessionStorage.getItem('nth_gate_code') === CFG.ACCESS_TOKEN;
  }
  function accessToken() {
    return sessionStorage.getItem('nth_gate_code') || CFG.ACCESS_TOKEN || '';
  }
  function initGate() {
    if (gatePassed()) { $('gate').classList.add('hidden'); return true; }
    $('gate').classList.remove('hidden');
    var submit = function () {
      var code = $('gate_code').value.trim();
      if (!code) { showMsg($('gate_msg'), '請輸入通關碼。', false); return; }
      if (CFG.ACCESS_TOKEN && code !== CFG.ACCESS_TOKEN) {
        showMsg($('gate_msg'), '通關碼不正確，請再試一次。', false); return;
      }
      sessionStorage.setItem('nth_gate_code', code);
      $('gate').classList.add('hidden');
      boot();
    };
    $('gate_btn').addEventListener('click', submit);
    $('gate_code').addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    return false;
  }

  /* ---------- 條款 ---------- */
  var clauseHTML =
    window.NTHRender.CLAUSES.map(function (c) { return '<p style="margin:0 0 10px">' + c + '</p>'; }).join('');
  $('clauseBox').innerHTML = clauseHTML;
  /* 全螢幕放大閱讀：同一份條款內容，大字體方便客人滑動詳閱 */
  $('clauseModalBody').innerHTML = clauseHTML;
  $('clauseZoomBtn').addEventListener('click', function () {
    $('clauseModal').classList.remove('hidden');
    $('clauseModalBody').scrollTop = 0;
    document.body.style.overflow = 'hidden';
  });
  $('clauseModalClose').addEventListener('click', function () {
    $('clauseModal').classList.add('hidden');
    document.body.style.overflow = '';
  });

  /* ---------- 證件拍攝留底（併入協議書 JPG 附件頁） ---------- */
  var docPhotos = { idFront: null, idBack: null, licFront: null, licBack: null };
  var PHOTO_KEYS = ['idFront', 'idBack', 'licFront', 'licBack'];
  function downscalePhoto(file) {
    return new Promise(function (resolve, reject) {
      var rd = new FileReader();
      rd.onload = function () {
        var img = new Image();
        img.onload = function () {
          var MAX = 1280;
          var sc = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.naturalWidth * sc));
          c.height = Math.max(1, Math.round(img.naturalHeight * sc));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = reject;
        img.src = rd.result;
      };
      rd.onerror = reject;
      rd.readAsDataURL(file);
    });
  }
  function syncCopyChecks() {
    if (docPhotos.idFront && docPhotos.idBack) $('ln_idcopy').checked = true;
    if (docPhotos.licFront && docPhotos.licBack) $('ln_liccopy').checked = true;
  }
  function refreshSlot(key) {
    var slot = document.querySelector('.photo-slot[data-photo="' + key + '"]');
    if (!slot) return;
    var img = slot.querySelector('img');
    var del = slot.querySelector('.ph-del');
    if (docPhotos[key]) {
      img.src = docPhotos[key];
      slot.classList.add('has');
      del.classList.remove('hidden');
    } else {
      img.removeAttribute('src');
      slot.classList.remove('has');
      del.classList.add('hidden');
    }
  }
  PHOTO_KEYS.forEach(function (key) {
    var input = $('ph_' + key);
    var slot = document.querySelector('.photo-slot[data-photo="' + key + '"]');
    if (!input || !slot) return;
    slot.addEventListener('click', function (e) {
      if (e.target.classList.contains('ph-del')) return;
      input.click();
    });
    slot.querySelector('.ph-del').addEventListener('click', function (e) {
      e.stopPropagation();
      docPhotos[key] = null; input.value = '';
      refreshSlot(key);
    });
    input.addEventListener('change', async function () {
      var f = input.files && input.files[0];
      if (!f) return;
      try {
        docPhotos[key] = await downscalePhoto(f);
        refreshSlot(key); syncCopyChecks();
      } catch (err) { alert('照片讀取失敗，請再拍一次。'); }
    });
  });
  function clearDocPhotos() {
    PHOTO_KEYS.forEach(function (key) {
      docPhotos[key] = null;
      var input = $('ph_' + key);
      if (input) input.value = '';
      refreshSlot(key);
    });
  }

  var today = function () { return new Date().toISOString().slice(0, 10); };
  $('ln_delivery').value = today();

  /* ---------- 簽名板（同原版） ---------- */
  function SigPad(canvas) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.drawn = false; this.drawing = false;
    var self = this;
    this.resize();
    window.addEventListener('resize', function () { self.resize(true); });
    var pos = function (e) {
      var r = self.c.getBoundingClientRect();
      return { x: (e.clientX - r.left) * (self.c.width / r.width),
               y: (e.clientY - r.top) * (self.c.height / r.height) };
    };
    canvas.addEventListener('pointerdown', function (e) {
      self.drawing = true; self.drawn = true;
      var p = pos(e); self.ctx.beginPath(); self.ctx.moveTo(p.x, p.y);
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!self.drawing) return;
      var p = pos(e); self.ctx.lineTo(p.x, p.y); self.ctx.stroke();
    });
    canvas.addEventListener('pointerup', function () { self.drawing = false; });
  }
  SigPad.prototype.resize = function (keep) {
    var r = this.c.getBoundingClientRect();
    var data = null;
    if (keep && this.drawn) data = this.c.toDataURL();
    this.c.width = Math.max(300, r.width * 2); this.c.height = 360;
    this.ctx.lineWidth = 4; this.ctx.lineCap = 'round'; this.ctx.strokeStyle = '#14213a';
    this.ctx.fillStyle = '#fff'; this.ctx.fillRect(0, 0, this.c.width, this.c.height);
    if (data) {
      var img = new Image(), ctx = this.ctx, c = this.c;
      img.onload = function () { ctx.drawImage(img, 0, 0); };
      img.src = data;
    }
  };
  SigPad.prototype.clear = function () {
    this.drawn = false; this.ctx.fillStyle = '#fff';
    this.ctx.fillRect(0, 0, this.c.width, this.c.height);
  };
  SigPad.prototype.dataURL = function () {
    return this.drawn ? this.c.toDataURL('image/png') : null;
  };
  var pads = {};
  ['sigBorrower', 'sigReturner', 'sigHandler'].forEach(function (id) { pads[id] = new SigPad($(id)); });
  document.querySelectorAll('[data-clear]').forEach(function (b) {
    b.addEventListener('click', function () { pads[b.dataset.clear].clear(); });
  });

  // 簽名縮小後再存進後台（試算表單格有字數上限；寬 800 對協議組版已足夠）
  function shrinkSig(dataURL, maxW) {
    maxW = maxW || 800;
    if (!dataURL) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        if (img.naturalWidth <= maxW) { resolve(dataURL); return; }
        var c = document.createElement('canvas');
        var scale = maxW / img.naturalWidth;
        c.width = maxW; c.height = Math.round(img.naturalHeight * scale);
        var x = c.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        x.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = function () { resolve(dataURL); };
      img.src = dataURL;
    });
  }

  /* ---------- API ---------- */
  function friendlyErr(err) {
    if (err && err.message) {
      if (/Failed to fetch|NetworkError|Load failed/i.test(err.message))
        return '連不上後台，請檢查網路，或確認 Apps Script 網址（config.js）設定正確。';
      return err.message;
    }
    return '發生未知錯誤，請稍後再試。';
  }
  async function apiPost(action, payload) {
    var body = Object.assign({ token: accessToken(), action: action }, payload || {});
    var res;
    try {
      res = await fetch(CFG.APPS_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body)
      });
    } catch (e) { throw new Error(friendlyErr(e)); }
    var data = await res.json().catch(function () { return null; });
    if (!data) throw new Error('後台沒有回應，請稍後再試。');
    if (!data.ok) throw new Error(data.error || '後台處理失敗。');
    return data;
  }
  async function apiGet(action, params) {
    var q = new URLSearchParams(Object.assign({ token: accessToken(), action: action }, params || {}));
    var res;
    try { res = await fetch(CFG.APPS_SCRIPT_URL + '?' + q.toString()); }
    catch (e) { throw new Error(friendlyErr(e)); }
    var data = await res.json().catch(function () { return null; });
    if (!data) throw new Error('後台沒有回應，請稍後再試。');
    if (!data.ok) throw new Error(data.error || '後台處理失敗。');
    return data;
  }
  function showMsg(el, text, ok) { el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'err'); }
  function esc(s) {
    return (s === null || s === undefined ? '' : s).toString().replace(/[&<>"]/g,
      function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  /* ---------- 模式切換 ---------- */
  var mode = 'loaner';
  function setMode(m) {
    mode = m;
    $('tgLoaner').classList.toggle('on', m === 'loaner');
    $('tgNoLoaner').classList.toggle('on', m === 'noloaner');
    $('formLoaner').classList.toggle('hidden', m !== 'loaner');
    $('formNoLoaner').classList.toggle('hidden', m !== 'noloaner');
    if (m === 'loaner') pads.sigBorrower.resize(true);
  }
  $('tgLoaner').addEventListener('click', function () { setMode('loaner'); });
  $('tgNoLoaner').addEventListener('click', function () { setMode('noloaner'); });

  /* ---------- 沒有外借車 ---------- */
  $('formNoLoaner').addEventListener('submit', async function (e) {
    e.preventDefault();
    try {
      await apiPost('addJob', {
        customer_plate: $('nl_plate').value.trim(),
        customer_name: $('nl_name').value.trim(),
        item: $('nl_item').value.trim()
      });
      showMsg($('nl_msg'), '已登記維修紀錄。', true);
      e.target.reset(); loadState();
    } catch (err) { showMsg($('nl_msg'), friendlyErr(err), false); }
  });

  /* ---------- 有借代步車 ---------- */
  $('formLoaner').addEventListener('submit', async function (e) {
    e.preventDefault();
    var sigRaw = pads.sigBorrower.dataURL();
    if (!$('ln_agree').checked) { showMsg($('ln_msg'), '請借用人勾選同意條款。', false); return; }
    if (!sigRaw) { showMsg($('ln_msg'), '請借用人先在簽名板簽名。', false); return; }
    var btn = $('ln_submit');
    btn.disabled = true; showMsg($('ln_msg'), '正在產生協議 JPG 並送出…', true);
    try {
      var fields = {
        borrower_name: $('ln_name').value.trim(), id_number: $('ln_idnum').value.trim(),
        phone: $('ln_phone').value.trim(), address: $('ln_address').value.trim(),
        loaner_plate: $('ln_loaner_plate').value.trim(), brand_model: $('ln_brand').value.trim(),
        color: $('ln_color').value.trim(), mileage: $('ln_mileage').value.trim(),
        customer_plate: $('ln_customer_plate').value.trim(),
        repair_reason: $('ln_repair_reason').value.trim(),
        delivery_date: $('ln_delivery').value,
        id_copy: $('ln_idcopy').checked, license_copy: $('ln_liccopy').checked,
        agreed: true
      };
      if (docPhotos.idFront || docPhotos.idBack) fields.id_copy = true;
      if (docPhotos.licFront || docPhotos.licBack) fields.license_copy = true;
      var sig = await shrinkSig(sigRaw);
      var signedAt = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).replace(' ', ' ').slice(0, 19).replace(/-/g, '/');
      var jpg = await window.NTHRender.composeAgreementJPG(
        Object.assign({}, fields, { signed_at: signedAt }), { borrower: sig },
        { photos: docPhotos });
      var r = await apiPost('createAgreement',
        Object.assign({}, fields, { signature: sig, jpg: jpg }));
      showMsg($('ln_msg'), '協議已建立並留底（編號 ' + r.id + '），代步車借出已登記。' +
        (r.jpg_url ? ' JPG 已存入 Drive。' : ''), true);
      e.target.reset(); $('ln_delivery').value = today(); pads.sigBorrower.clear();
      clearDocPhotos();
      loadState();
    } catch (err) { showMsg($('ln_msg'), friendlyErr(err), false); }
    btn.disabled = false;
  });

  /* ---------- 歸還補簽 ---------- */
  var returnTarget = null;   // 後台回傳的完整協議（含借用人簽名 dataURL）
  async function openReturn(summary) {
    try {
      var d = await apiGet('agreement', { id: summary.id });
      returnTarget = d.agreement;
    } catch (err) { alert(friendlyErr(err)); return; }
    $('returnSection').classList.remove('hidden');
    $('returnMeta').textContent = '協議編號 ' + returnTarget.id + '｜代步車 ' + returnTarget.loaner_plate +
      '｜借用人 ' + returnTarget.borrower_name + '｜交付 ' + returnTarget.delivery_date;
    $('rt_date').value = today();
    $('rt_returner').value = returnTarget.borrower_name || '';
    calcOverdue(); pads.sigReturner.resize(true); pads.sigHandler.resize(true);
    $('returnSection').scrollIntoView({ behavior: 'smooth' });
  }
  function calcOverdue() {
    if (!returnTarget) return;
    var d0 = new Date(returnTarget.delivery_date), d1 = new Date($('rt_date').value);
    if (isNaN(d0) || isNaN(d1)) return;
    var due = new Date(d0); due.setDate(due.getDate() + 2);
    var days = Math.max(0, Math.round((d1 - due) / 86400000));
    $('rt_days').value = days; $('rt_amount').value = days * 300;
  }
  $('rt_date').addEventListener('change', calcOverdue);
  $('rt_cancel').addEventListener('click', function () {
    $('returnSection').classList.add('hidden'); returnTarget = null;
  });
  $('formReturn').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!returnTarget) return;
    var btn = $('rt_submit');
    btn.disabled = true; showMsg($('rt_msg'), '正在重新產生協議 JPG 並送出…', true);
    try {
      var retSig = await shrinkSig(pads.sigReturner.dataURL());
      var hanSig = await shrinkSig(pads.sigHandler.dataURL());
      var merged = Object.assign({}, returnTarget, {
        return_date: $('rt_date').value,
        returner_name: $('rt_returner').value.trim(),
        handler_name: $('rt_handler').value.trim(),
        overdue_days: $('rt_days').value === '' ? null : +$('rt_days').value,
        overdue_amount: $('rt_amount').value === '' ? null : +$('rt_amount').value
      });
      var carryJpg = null;
      try {
        var jd = await apiGet('agreementJpg', { id: returnTarget.id });
        if (jd && jd.jpg) carryJpg = jd.jpg;
      } catch (e) { /* 後台未更新或無 JPG 時照常補簽，只是附件不帶回 */ }
      var jpg = await window.NTHRender.composeAgreementJPG(merged, {
        borrower: returnTarget.borrower_sig || null, returner: retSig, handler: hanSig
      }, { carryJpg: carryJpg });
      var r = await apiPost('completeReturn', {
        agreement_id: returnTarget.id,
        return_date: $('rt_date').value,
        returner_name: merged.returner_name, handler_name: merged.handler_name,
        overdue_days: $('rt_days').value, overdue_amount: $('rt_amount').value,
        returner_signature: retSig, handler_signature: hanSig, jpg: jpg
      });
      showMsg($('rt_msg'), '歸還補簽完成。逾期 ' + r.overdue_days + ' 天，補償 NT$' + r.overdue_amount + '。', true);
      pads.sigReturner.clear(); pads.sigHandler.clear();
      setTimeout(function () { $('returnSection').classList.add('hidden'); returnTarget = null; }, 1200);
      loadState();
    } catch (err) { showMsg($('rt_msg'), friendlyErr(err), false); }
    btn.disabled = false;
  });

  /* ---------- 看板 ---------- */
  var STATUSES = ['待修', '維修中', '待料', '完成', '已交車'];
  async function setStatus(id, status) {
    try { await apiPost('setJobStatus', { job_id: id, status: status }); loadState(); }
    catch (e) { alert(friendlyErr(e)); }
  }
  async function quickReport(id) {
    var note = prompt('快速回報（會附加在維修事由後面）：');
    if (!note) return;
    try { await apiPost('quickReport', { job_id: id, note: note }); loadState(); }
    catch (e) { alert(friendlyErr(e)); }
  }

  async function loadState() {
    var s;
    try { s = await apiGet('board'); }
    catch (err) {
      $('jobList').innerHTML = '<div class="empty">看板載入失敗：' + esc(friendlyErr(err)) + '</div>';
      return;
    }
    window._agreements = s.agreements;
    $('jobList').innerHTML = s.jobs.length ? s.jobs.map(function (j) {
      return '<div class="card"><div class="t">' + esc(j.customer_plate) + ' ' + esc(j.customer_name) +
        ' <span class="badge b-status">' + esc(j.status) + '</span></div>' +
        '<div class="s">事由：' + (esc(j.item) || '—') + (j.loaner_plate ? '｜代步車：' + esc(j.loaner_plate) : '') +
        '｜建立：' + esc((j.created_at || '').replace('T', ' ').slice(0, 16)) + '</div>' +
        '<div class="ops">' + STATUSES.filter(function (x) { return x !== j.status; }).map(function (x) {
          return '<button class="mini" onclick="NTH.setStatus(' + j.id + ',\'' + x + '\')">' + x + '</button>';
        }).join('') +
        '<button class="mini" onclick="NTH.quickReport(' + j.id + ')">快速回報</button></div></div>';
    }).join('') : '<div class="empty">目前沒有維修紀錄。</div>';
    $('loanerList').innerHTML = s.loaners.length ? '<table><tr><th>代步車</th><th>客人車</th><th>借出</th><th>預計歸還</th><th>狀態</th></tr>' +
      s.loaners.map(function (l) {
        return '<tr><td>' + esc(l.loaner_plate) + '</td><td>' + esc(l.customer_plate) + '</td>' +
          '<td>' + esc(l.out_date) + '</td><td>' + esc(l.due_date) + '</td>' +
          '<td><span class="badge ' + (l.status === '借出中' ? 'b-out' : 'b-done') + '">' + esc(l.status) + '</span>' +
          (l.return_date ? '（' + esc(l.return_date) + ' 還）' : '') + '</td></tr>';
      }).join('') + '</table>'
      : '<div class="empty">目前沒有代步車借還紀錄。</div>';
    $('agreementList').innerHTML = s.agreements.length ? s.agreements.map(function (a) {
      return '<div class="card"><div class="t">#' + a.id + ' ' + esc(a.loaner_plate) + '｜' + esc(a.borrower_name) +
        ' <span class="badge ' + (a.status === '借出中' ? 'b-out' : 'b-done') + '">' + esc(a.status) + '</span></div>' +
        '<div class="s">' + esc(a.brand_model) + ' ' + esc(a.color) + '｜里程 ' + esc(a.mileage) + ' 公里｜交付 ' + esc(a.delivery_date) +
        '｜簽署 ' + esc(a.signed_at) + (a.status === '已歸還' ? '｜歸還 ' + esc(a.return_date) +
          '｜逾期 ' + a.overdue_days + ' 天／NT$' + a.overdue_amount : '') + '</div>' +
        '<div class="ops">' +
        (a.jpg_url ? '<a class="mini solid" href="' + esc(a.jpg_url) + '" target="_blank" rel="noopener">查看／下載 JPG</a>' : '') +
        (a.status === '借出中' ? '<button class="mini" onclick="NTH.openReturn(' + a.id + ')">辦理歸還補簽</button>' : '') +
        '</div></div>';
    }).join('') : '<div class="empty">目前沒有協議紀錄。</div>';
  }

  /* ---------- 門市損益（渲染邏輯同原版） ---------- */
  var plSnap = null, plTab = 'overview', plSalesSort = 'dateDesc', plInvSort = 'longest';
  var moneyFmt = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 });
  function money(v) {
    if (v === null || v === undefined) return '—';
    return (v < 0 ? '-$' : '$') + moneyFmt.format(Math.abs(v));
  }
  function pctFmt(v) { if (v === null || v === undefined) return '—'; return v.toFixed(1) + '%'; }
  function plTimeLabel(iso) {
    var d = new Date(iso); if (isNaN(d)) return iso || '';
    return d.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  }
  function parseDateKey(raw, ref) {
    if (!raw) return null;
    var s = String(raw).trim(), m, t, y;
    m = s.match(/(\d{4})\D(\d{1,2})\D(\d{1,2})/);
    if (m) { t = new Date(+m[1], +m[2] - 1, +m[3]).getTime(); return isNaN(t) ? null : t; }
    m = s.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/) || s.match(/(\d{1,2})[/-](\d{1,2})/);
    if (m) {
      y = ref.getFullYear();
      t = new Date(y, +m[1] - 1, +m[2]).getTime();
      if (t - ref.getTime() > 86400000) t = new Date(y - 1, +m[1] - 1, +m[2]).getTime();
      return isNaN(t) ? null : t;
    }
    return null;
  }
  function inStockDays(row, ref) {
    if (row.daysInStock !== null && row.daysInStock !== undefined)
      return Math.max(0, Math.round(row.daysInStock));
    var key = parseDateKey(row.inDate, ref);
    if (key === null) return null;
    var days = Math.round((ref.getTime() - key) / 86400000);
    return days >= 0 ? days : null;
  }
  function ageColor(days) { return days < 30 ? '#1663c7' : days < 60 ? '#d97706' : days < 90 ? '#ea580c' : '#d9482b'; }
  function plSortBar(options, value, fn) {
    return '<div class="pl-sort"><span>排序</span>' + options.map(function (o) {
      return '<button type="button" class="' + (value === o.id ? 'on' : '') + '" onclick="' + fn + '(\'' + o.id + '\')">' + o.label + '</button>';
    }).join('') + '</div>';
  }
  function setPlTab(t) { plTab = t; renderPl(); }
  function setPlSalesSort(v) { plSalesSort = v; renderPl(); }
  function setPlInvSort(v) { plInvSort = v; renderPl(); }

  async function loadPl() {
    try { var d = await apiGet('pl'); plSnap = d.snapshot || null; }
    catch (e) { plSnap = null; }
    renderPl();
  }

  /* 損益預設收合：點按鈕才展開並載入（Howard 2026-12-21 要求，避免客人簽約時露出） */
  var plLoaded = false;
  $('plToggle').addEventListener('click', function () {
    var open = $('plWrap').classList.toggle('hidden') === false;
    $('plToggle').textContent = open ? '收合門市損益 ▲' : '展開門市損益 ▼';
    if (open && !plLoaded) { plLoaded = true; loadPl(); }
  });

  function renderPl() {
    var box = $('plBody');
    if (!plSnap) {
      box.innerHTML = '<div class="empty" style="text-align:center;padding:26px 0">' +
        '<div style="font-weight:700;color:var(--ink);font-size:16px">門市損益尚未同步</div>' +
        '<div style="margin-top:6px">目前還沒有損益快照；資料匯入後會自動顯示在這裡。</div></div>';
      return;
    }
    var p = plSnap.payload || {};
    var storeName = plSnap.storeName || p.storeName || '';
    var periodLabel = plSnap.periodLabel || p.periodLabel || '';
    var h = '<div class="pl-head">' + esc(storeName) + (storeName && periodLabel ? ' · ' : '') +
      esc(periodLabel) + (plSnap.modeLabel ? ' · ' + esc(plSnap.modeLabel) : '') +
      '<br><span class="fetched">資料抓取於 ' + esc(plTimeLabel(plSnap.fetchedAt)) + '</span></div>';
    h += '<div class="pl-tabs">' +
      [['overview', '損益總覽'], ['sales', '銷售明細'], ['inventory', '門市庫存']].map(function (t) {
        return '<button type="button" class="' + (plTab === t[0] ? 'on' : '') + '" onclick="NTH.setPlTab(\'' + t[0] + '\')">' + t[1] + '</button>';
      }).join('') + '</div>';
    if (plTab === 'overview') h += plOverviewHtml(p);
    else if (plTab === 'sales') h += plSalesHtml(p);
    else h += plInventoryHtml(p);
    if (p.notes && p.notes.length)
      h += '<div style="margin-top:14px"><div style="font-size:13px;font-weight:700;color:var(--muted)">抓取備註</div>' +
        p.notes.map(function (n) { return '<div style="font-size:14px;line-height:1.7;margin-top:3px">' + esc(n) + '</div>'; }).join('') + '</div>';
    box.innerHTML = h;
  }

  function plOverviewHtml(p) {
    var rate = p.achievementRate;
    var gap = (p.grossProfit !== null && p.grossProfit !== undefined &&
               p.target !== null && p.target !== undefined) ? p.grossProfit - p.target : null;
    var ringPct = rate === null || rate === undefined ? 0 : Math.max(0, Math.min(100, rate));
    var C = 2 * Math.PI * 52, off = C * (1 - ringPct / 100);
    var h = '<div class="pl-hero"><div style="flex:1;min-width:180px">' +
      '<div class="lbl">門市毛利</div><div class="gp">' + money(p.grossProfit) + '</div>' +
      '<div class="lbl" style="margin-top:6px">目標 ' + money(p.target) + '</div>';
    if (gap !== null)
      h += '<div class="gap" style="color:' + (gap >= 0 ? 'var(--blue)' : '#d9482b') + '">' +
        (gap >= 0 ? '已超前 ' + money(gap) : '還差 ' + money(Math.abs(gap))) + '</div>';
    h += '</div><div class="pl-ring"><svg viewBox="0 0 120 120" width="112" height="112" style="transform:rotate(-90deg)">' +
      '<circle cx="60" cy="60" r="52" fill="none" stroke="#d3e0ee" stroke-width="10"/>' +
      '<circle cx="60" cy="60" r="52" fill="none" stroke="#1663c7" stroke-width="10" stroke-linecap="round" ' +
      'stroke-dasharray="' + C + '" stroke-dashoffset="' + off + '"/></svg>' +
      '<div class="c"><b>' + pctFmt(rate) + '</b><span>達成率</span></div></div></div>';
    var rankTxt = (p.rank !== null && p.rank !== undefined)
      ? '第 ' + p.rank + ' 名' + (p.rankTotal ? ' / ' + p.rankTotal + ' 間' : '') : '—';
    h += '<div class="pl-stats">' +
      '<div><div class="k">毛利率</div><div class="v">' + pctFmt(p.grossMarginRate) + '</div></div>' +
      '<div><div class="k">淨利</div><div class="v">' + money(p.netProfit) + '</div></div>' +
      '<div><div class="k">門市排名</div><div class="v">' + rankTxt + '</div></div></div>';
    h += '<div class="pl-cards">' +
      '<div class="pl-card"><div class="k">售車總額</div><div class="v">' + money(p.salesTotal) + '</div></div>' +
      '<div class="pl-card"><div class="k">庫存台數</div><div class="v">' +
        (p.inventoryTotalQty !== null && p.inventoryTotalQty !== undefined ? p.inventoryTotalQty + ' 台' : '—') +
      '</div></div></div>';
    h += plBlockHtml('收入', p.incomeTotal, p.incomeItems || [], '#1663c7', true);
    h += plBlockHtml('成本', p.costTotal, p.costItems || [], '#4a90c9', false);
    h += plBlockHtml('費用', p.expenseTotal, p.expenseItems || [], '#d99a35', false);
    return h;
  }

  function plBlockHtml(title, total, items, barColor, withSalesBtn) {
    var h = '<div class="pl-block" style="margin-top:16px"><div class="bh"><h3>' + title + '</h3>' +
      '<div style="display:flex;align-items:center;gap:8px">' +
      (withSalesBtn ? '<button type="button" class="mini" onclick="NTH.setPlTab(\'sales\')">看銷售明細</button>' : '') +
      '<span class="tot">' + money(total) + '</span></div></div>';
    if (!items.length) return h + '<div class="empty">本期無資料</div></div>';
    var maxAbs = items.reduce(function (m, it) { return Math.max(m, Math.abs(it.amount || 0)); }, 0);
    h += items.map(function (it) {
      var ratio = maxAbs > 0 ? Math.abs(it.amount || 0) / maxAbs : 0;
      return '<div class="pl-item"><div class="r"><span>' + esc(it.label) + '</span>' +
        '<span class="amt' + (it.amount < 0 ? ' neg' : '') + '">' + money(it.amount) + '</span></div>' +
        (it.note ? '<div class="note">' + esc(it.note) + '</div>' : '') +
        (ratio > 0 ? '<div class="pl-bar"><i style="width:' + Math.max(2, ratio * 100) +
          '%;background:' + barColor + '"></i></div>' : '') + '</div>';
    }).join('') + '</div>';
    return h;
  }

  var PL_SALES_SORTS = [
    { id: 'source', label: '預設順序' }, { id: 'dateDesc', label: '日期 新→舊' },
    { id: 'dateAsc', label: '日期 舊→新' }, { id: 'amountDesc', label: '金額 大→小' }];
  function sortPlSalesRows(rows, mode, ref) {
    if (mode === 'source') return rows;
    var keyed = rows.map(function (row, i) { return { row: row, i: i, key: parseDateKey(row.date, ref) }; });
    keyed.sort(function (a, b) {
      if (mode === 'amountDesc') {
        var d = Math.abs(b.row.amount || 0) - Math.abs(a.row.amount || 0);
        return d !== 0 ? d : a.i - b.i;
      }
      if (a.key === null && b.key === null) return a.i - b.i;
      if (a.key === null) return 1;
      if (b.key === null) return -1;
      var dd = mode === 'dateDesc' ? b.key - a.key : a.key - b.key;
      return dd !== 0 ? dd : a.i - b.i;
    });
    return keyed.map(function (x) { return x.row; });
  }

  function plSalesHtml(p) {
    var ref = new Date(plSnap.fetchedAt);
    var allRows = p.salesRows || [];
    // 收車不列入銷售明細（與原版一致）：kind=buy 直接濾掉，不計筆數與合計。
    var rows = allRows.filter(function (r) { return r.kind !== 'buy'; });
    var hasHiddenBuy = allRows.length !== rows.length;
    var sellRows = rows.filter(function (r) { return r.kind === 'sell'; });
    var otherRows = rows.filter(function (r) { return r.kind !== 'sell'; });
    var grouped = sellRows.length > 0;
    var sellTotal = sellRows.reduce(function (s, r) { return s + (r.amount || 0); }, 0);
    var rowsTotal = rows.reduce(function (s, r) { return s + (r.amount || 0); }, 0);
    var grandTotal = hasHiddenBuy ? (rows.length ? rowsTotal : null)
      : (p.salesTotal !== null && p.salesTotal !== undefined ? p.salesTotal
         : (rows.length ? rowsTotal : null));
    var h = '<div class="pl-block"><div class="bh"><h3>本月至今 · 共 ' + rows.length + ' 筆</h3>' +
      '<span class="tot">' + money(grandTotal) + '</span></div>';
    if (grouped)
      h += '<div class="pl-group"><div class="k">賣車 · ' + sellRows.length + ' 筆</div>' +
        '<div class="v">' + money(sellTotal) + '</div></div>';
    h += plSortBar(PL_SALES_SORTS, plSalesSort, 'NTH.setPlSalesSort');
    if (!grouped && rows.length)
      h += '<div class="empty">這次抓取的明細尚未標示交易類型，下次更新讀到後會自動歸入賣車顯示。</div>';
    h += '</div>';
    if (!rows.length) return h + '<div class="empty">本期尚無銷售明細</div>';
    var groups = grouped
      ? [{ title: '賣車', rows: sellRows }].concat(otherRows.length ? [{ title: '其他明細', rows: otherRows }] : [])
      : [{ title: '全部明細', rows: rows }];
    h += groups.filter(function (g) { return g.rows.length; }).map(function (g) {
      var total = g.rows.reduce(function (s, r) { return s + (r.amount || 0); }, 0);
      var sorted = sortPlSalesRows(g.rows, plSalesSort, ref);
      return '<div class="pl-block"><div class="bh"><h3>' + g.title +
        ' <span style="font-size:13px;color:var(--muted);font-weight:500">' + g.rows.length + ' 筆</span></h3>' +
        '<span class="tot">' + money(total) + '</span></div>' +
        sorted.map(function (r) {
          return '<div class="pl-item"><div class="r"><span>' + esc(r.label) +
            (r.date ? '<br><span style="font-size:12px;color:var(--muted)">' + esc(r.date) + '</span>' : '') +
            '</span><span class="amt' + (r.amount < 0 ? ' neg' : '') + '">' + money(r.amount) + '</span></div>' +
            (r.note ? '<div class="note">' + esc(r.note) + '</div>' : '') + '</div>';
        }).join('') + '</div>';
    }).join('');
    return h;
  }

  var PL_INV_SORTS = [
    { id: 'longest', label: '在庫最久' }, { id: 'newest', label: '在庫最新' },
    { id: 'costDesc', label: '成本 高→低' }, { id: 'source', label: '預設順序' }];
  function plInventoryHtml(p) {
    var ref = new Date(plSnap.fetchedAt);
    var rows = p.inventoryRows || [];
    var enriched = rows.map(function (row, i) {
      return { row: row, i: i, days: inStockDays(row, ref),
        cost: row.cost !== undefined ? row.cost : null,
        price: row.amount !== undefined ? row.amount : null };
    });
    var sorted = enriched.slice().sort(function (a, b) {
      if (plInvSort === 'source') return a.i - b.i;
      if (plInvSort === 'costDesc') {
        if (a.cost === null && b.cost === null) return a.i - b.i;
        if (a.cost === null) return 1;
        if (b.cost === null) return -1;
        var d = Math.abs(b.cost) - Math.abs(a.cost);
        return d !== 0 ? d : a.i - b.i;
      }
      if (a.days === null && b.days === null) return a.i - b.i;
      if (a.days === null) return 1;
      if (b.days === null) return -1;
      var dd = plInvSort === 'longest' ? b.days - a.days : a.days - b.days;
      return dd !== 0 ? dd : a.i - b.i;
    });
    var known = enriched.filter(function (e) { return e.days !== null; });
    var avgDays = known.length ? Math.round(known.reduce(function (s, e) { return s + e.days; }, 0) / known.length) : null;
    var stale = known.filter(function (e) { return e.days >= 60; }).length;
    var hasCost = enriched.some(function (e) { return e.cost !== null; });
    var totalCost = hasCost ? enriched.reduce(function (s, e) { return s + (e.cost || 0); }, 0) : null;
    var totalQty = (p.inventoryTotalQty !== null && p.inventoryTotalQty !== undefined)
      ? p.inventoryTotalQty : (rows.length ? rows.reduce(function (s, r) { return s + (r.qty || 0); }, 0) : null);
    var h = '<div class="pl-block"><div class="bh"><h3>目前庫存 · 共 ' + rows.length + ' 項</h3>' +
      (totalQty !== null ? '<span class="tot">' + totalQty + ' 台/件</span>' : '') + '</div>' +
      '<div class="pl-stats" style="border-top:0;margin-top:10px;padding-top:0">' +
      '<div><div class="k">庫存成本合計</div><div class="v">' + money(totalCost) + '</div></div>' +
      '<div><div class="k">平均在庫</div><div class="v">' + (avgDays !== null ? avgDays + ' 天' : '—') + '</div></div>' +
      '<div><div class="k">在庫 ≥60 天</div><div class="v"' +
        (stale > 0 ? ' style="color:#d9482b"' : '') + '>' +
        (known.length ? stale + ' 台' : '—') + '</div></div></div>' +
      plSortBar(PL_INV_SORTS, plInvSort, 'NTH.setPlInvSort');
    if (rows.length && !known.length)
      h += '<div class="empty">這次抓取的庫存尚未帶入庫日期，下次更新讀到後會顯示在庫天數並可依時間排序。</div>';
    if (rows.length && !hasCost)
      h += '<div class="empty">這次抓取尚未帶回購入成本欄位（目前顯示的是定價），下次更新讀到成本後會改列成本並計算合計。</div>';
    h += '</div>';
    if (!rows.length) return h + '<div class="empty">目前沒有庫存資料</div>';
    h += sorted.map(function (e) {
      var r = e.row;
      var right;
      if (e.cost !== null)
        right = '<div style="text-align:right"><div style="font-size:12px;color:var(--muted)">成本</div>' +
          '<div style="font-size:17px;font-weight:800">' + money(e.cost) + '</div>' +
          (e.price !== null ? '<div style="font-size:13px;color:var(--muted)">定價 ' + money(e.price) + '</div>' : '') + '</div>';
      else if (e.price !== null)
        right = '<div style="text-align:right"><div style="font-size:12px;color:var(--muted)">定價</div>' +
          '<div style="font-size:16px;font-weight:700">' + money(e.price) + '</div></div>';
      else right = '';
      return '<div class="pl-item"><div class="r"><span>' + esc(r.label) +
        (r.note ? '<br><span style="font-size:13px;color:var(--muted)">' + esc(r.note) + '</span>' : '') +
        '<br><span style="font-size:12px;color:var(--muted)">' +
        (r.inDate ? '入庫 ' + esc(r.inDate) : '') + '</span>' +
        (e.days !== null ? '<span class="pl-age" style="color:' + ageColor(e.days) +
          ';border-color:' + ageColor(e.days) + '">在庫 ' + e.days + ' 天</span>' : '') +
        '</span>' + right + '</div>' +
        (r.qty !== null && r.qty !== undefined
          ? '<div style="font-size:13px;color:var(--muted);text-align:right">' + r.qty + ' 台/件</div>' : '') +
        '</div>';
    }).join('');
    return h;
  }

  /* ---------- 啟動 ---------- */
  function boot() { loadState(); /* 損益改為展開時才載入（plToggle） */ }
  window.NTH = {
    setStatus: setStatus, quickReport: quickReport,
    openReturn: function (id) {
      var a = (window._agreements || []).filter(function (x) { return x.id === id; })[0];
      if (a) openReturn(a);
    },
    setPlTab: setPlTab, setPlSalesSort: setPlSalesSort, setPlInvSort: setPlInvSort,
    apiPost: apiPost, apiGet: apiGet, loadState: loadState, loadPl: loadPl,
    pads: pads
  };
  if (initGate()) boot();
})();

/* =====================================================================
   HALE ÇALIŞAN · PRİM MOTORU
   SAP satış export'u (ZSD11075) + ayarlar → mağaza bazında prim hakedişi.
   Tarayıcıda ve testte aynı kod çalışır (yan etkisiz, saf fonksiyon).
   ===================================================================== */
(function (kok) {
  const MAGAZA_SIRA = ['9451', '9452', '9453', '9454'];
  const trUp = s => String(s == null ? '' : s).toLocaleUpperCase('tr-TR');
  const anahtar = s => trUp(s).replace(/[^A-ZÇĞİÖŞÜ0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const yuvarla = n => Math.round((+n || 0) * 100) / 100;

  /* Varsayılan ayarlar (Kasım 2026 prim dosyasından) */
  const VARSAYILAN = {
    magazalar: {
      '9451': {ad: 'OPTIMALL', kademe: 'OPTIMALL', yonetici: 'HACER DEMİRCİ'},
      '9452': {ad: 'TALAS', kademe: 'TALAS_MONDI', yonetici: 'ÖZGÜL KARACA'},
      '9453': {ad: 'MONDİ', kademe: 'TALAS_MONDI', yonetici: 'ZELİHA GÜNEŞ'},
      '9454': {ad: 'KUMSMALL', kademe: '', yonetici: 'AHMET ERIŞIK', sabitYoneticiOran: 2}
    },
    // [alt sınır (hedefe oran, bu değeri aşınca), prim ‰]; son satırdan sonra her %15'te +1‰
    kademeler: {
      OPTIMALL: [[0.7, 3], [0.8, 5], [0.9, 7], [1.0, 9], [1.15, 10], [1.3, 11], [1.45, 12], [1.6, 13], [1.75, 14], [1.9, 15]],
      TALAS_MONDI: [[0.7, 4], [0.8, 6], [0.9, 8], [1.0, 10], [1.18, 11], [1.35, 12], [1.5, 13], [1.65, 14], [1.8, 15], [1.95, 16], [2.05, 17], [2.2, 18], [2.35, 19], [2.5, 20], [2.65, 21], [2.8, 22]]
    },
    devamAdim: 0.15,
    yoneticiKademe: [[1.0, 2], [1.15, 2.5], [1.3, 3]],   // mağaza hedefi aşılınca mağaza mobilya cirosunun ‰
    motivasyonOran: 2,          // kademe tutturamayan, mağaza hedefi tutarsa ‰
    ozelDanismanPay: 2 / 3,     // özel/dinamik primin satış danışmanı payı (kalan yöneticiye)
    haliOran: {'9451': 0, '9452': 0, '9453': 0, '9454': 0},        // ‰ (şu an uygulanmıyor)
    evTekstiliOran: {'9451': 0, '9452': 0, '9453': 0, '9454': 0},  // ‰
    haliGruplari: ['HALI MAMULLERI', 'HALI MAMULLERİ', 'HALI'],
    evGruplari: ['EV TEKSTILI', 'EV TEKSTİLİ'],
    // tip: kademe | sabit | yonetici | primsiz | eticaret ; magaza: prim (hedef) mağazası ; oran: sabit ‰
    kisiler: {}
  };

  function birlestir(genel, ay) {
    const A = JSON.parse(JSON.stringify(VARSAYILAN));
    [genel || {}, ay || {}].forEach(src => Object.keys(src).forEach(k => {
      if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && A[k] && typeof A[k] === 'object' && !Array.isArray(A[k])) {
        Object.keys(src[k]).forEach(kk => {
          if (src[k][kk] && typeof src[k][kk] === 'object' && !Array.isArray(src[k][kk]) && A[k][kk] && typeof A[k][kk] === 'object')
            A[k][kk] = Object.assign({}, A[k][kk], src[k][kk]);
          else A[k][kk] = src[k][kk];
        });
      } else A[k] = src[k];
    }));
    return A;
  }

  function kademeOran(tablo, oran, adim) {
    if (!tablo || !tablo.length) return 0;
    let o = 0;
    for (const [alt, p] of tablo) if (oran > alt + 1e-9) o = p;
    const [sonAlt, sonP] = tablo[tablo.length - 1];
    if (oran > sonAlt + 1e-9) o = sonP + Math.floor((oran - sonAlt - 1e-9) / adim);
    return o;
  }
  function yoneticiOran(tablo, oran) { let o = 0; for (const [alt, p] of tablo) if (oran > alt + 1e-9 || (alt === 1 && oran >= 1)) o = p; return o; }

  /* SAP satırlarını oku: başlık adlarıyla eşleşen nesneler dizisi beklenir */
  function satirlariAl(ham, ay) {
    const ad = (r, ...k) => { for (const x of k) if (r[x] !== undefined && r[x] !== null && r[x] !== '') return r[x]; return ''; };
    const out = [];
    for (const r of ham) {
      const magaza = String(ad(r, 'Mağaza Kodu', 'magaza')).trim();
      if (!magaza) continue;                         // SAP ara toplam satırları
      const yilAy = String(ad(r, 'Yıl-Ay', 'yilAy')).trim();
      const tarih = ad(r, 'Yaratma trh.', 'tarih');
      const t = tarih instanceof Date ? tarih.getFullYear() + '-' + String(tarih.getMonth() + 1).padStart(2, '0') : String(tarih).slice(0, 7);
      if (ay && (yilAy || t) && (yilAy || t) !== ay) continue;
      const tutar = Number(String(ad(r, 'Sipariş Tut.', 'tutar') || 0).toString().replace(',', '.')) || 0;
      out.push({magaza, belge: String(ad(r, 'Satış belgesi', 'belge')), tems: String(ad(r, 'Satış Tems. Tanım', 'tems')).trim(),
        teslimat: String(ad(r, 'Teslimat Metni', 'teslimat')).trim(), grup: String(ad(r, 'Mal grubu tanımı', 'grup')).trim(), tutar});
    }
    return out;
  }

  /* Ana hesap */
  function hesapla(satirlar, genelAyar, ayAyar) {
    const A = birlestir(genelAyar, ayAyar);
    const ay = ayAyar || {};
    const hedef = ay.hedefler || {};               // {'9451': {hedef, satisci}}
    const ozel = ay.ozel || [];                    // [{magaza, musteri, tarih, urun, tutar, oran(%), kisi, dahil}]
    const atamalar = ay.atamalar || {};            // {belge: kisiAnahtari | '' (primsiz)}
    const duzeltme = ay.duzeltme || {};            // {kisi: {oran, ekle, not}}
    const uyarilar = [];
    const K = {};                                  // anahtar → ayar
    Object.keys(A.kisiler || {}).forEach(k => K[anahtar(k)] = Object.assign({ad: k}, A.kisiler[k]));
    const kisi = k => K[anahtar(k)] || null;
    // Mağaza yöneticisi kişi ayarlarından gelir (tip: yonetici, magaza: kod)
    Object.keys(K).forEach(k => { if (K[k].tip === 'yonetici' && K[k].magaza && A.magazalar[K[k].magaza]) A.magazalar[K[k].magaza].yonetici = K[k].ad; });
    // Hedefi girilmiş mağazada sabit yönetici oranı yerine hedef kademesi geçerli olur
    Object.keys(A.magazalar).forEach(m => { const h = (ayAyar && ayAyar.hedefler || {})[m]; if (h && +h.hedef > 0 && A.magazalar[m].sabitHedefsiz !== false) delete A.magazalar[m].sabitYoneticiOran; });
    const hali = A.haliGruplari.map(anahtar);
    const ev = A.evGruplari.map(anahtar);
    const kategori = g => { const a = anahtar(g); return hali.indexOf(a) >= 0 ? 'hali' : ev.indexOf(a) >= 0 ? 'ev' : 'mobilya'; };

    // Ad listesi: Teslimat Metni'nde aranacak kişiler (danışmanlar)
    const adaylar = {};
    const adayEkle = (k, ad) => { const a = anahtar(ad); if (a.split(' ').length >= 2) adaylar[a] = k; };
    satirlar.forEach(s => { const ks = kisi(s.tems); if (!ks || ['kademe', 'sabit'].indexOf(ks.tip) >= 0) adayEkle(anahtar(s.tems), s.tems); });
    Object.keys(K).forEach(k => { if (['kademe', 'sabit'].indexOf(K[k].tip) >= 0){ adayEkle(k, K[k].ad); (K[k].takma || []).forEach(t => adayEkle(k, t)); } });
    const adBul = metin => {
      const m = ' ' + anahtar(metin) + ' ';
      let bul = null, uz = 0;
      Object.keys(adaylar).forEach(a => { if (m.indexOf(' ' + a + ' ') >= 0 && a.length > uz){ bul = adaylar[a]; uz = a.length; } });
      return bul;
    };
    const atanabilir = k => { const ks = kisi(k); return !ks || ['yonetici', 'primsiz', 'eticaret'].indexOf(ks.tip) >= 0; };

    // 1) Satır bazında sahip
    const devir = [];       // {belge, magaza, kimden, kime, tutar, kategori, neden}
    const acik = {};        // atanamamış teslimat metinleri: belge → {...}
    const toplam = {};      // magaza → kisi → {mobilya, hali, ev}
    const adlar = {};       // anahtar → görünen ad
    const belgeToplam = {};
    satirlar.forEach(s => {
      const kat = kategori(s.grup);
      let sahip = anahtar(s.tems); adlar[sahip] = adlar[sahip] || s.tems;
      const bk = s.magaza + '|' + s.belge;
      if (Object.prototype.hasOwnProperty.call(atamalar, s.belge)) {
        const hedefK = atamalar[s.belge] ? anahtar(atamalar[s.belge]) : '';
        if (hedefK && hedefK !== sahip) { devir.push({belge: s.belge, magaza: s.magaza, kimden: sahip, kime: hedefK, tutar: s.tutar, kategori: kat, neden: 'elle'}); adlar[hedefK] = adlar[hedefK] || atamalar[s.belge]; sahip = hedefK; }
      } else if (atanabilir(s.tems) && s.teslimat) {
        const h = adBul(s.teslimat);
        if (h && h !== sahip) { devir.push({belge: s.belge, magaza: s.magaza, kimden: sahip, kime: h, tutar: s.tutar, kategori: kat, neden: s.teslimat}); sahip = h; }
        else if (!h) {
          const b = acik[bk] = acik[bk] || {belge: s.belge, magaza: s.magaza, tems: s.tems, teslimat: s.teslimat, tutar: 0};
          b.tutar += s.tutar;
        }
      }
      belgeToplam[bk] = (belgeToplam[bk] || 0) + s.tutar;
      const m = toplam[s.magaza] = toplam[s.magaza] || {};
      const t = m[sahip] = m[sahip] || {mobilya: 0, hali: 0, ev: 0, devirGelen: 0, devirGiden: 0};
      t[kat] += s.tutar;
    });
    const bos = () => ({mobilya: 0, hali: 0, ev: 0, devirGelen: 0, devirGiden: 0});
    devir.forEach(d => { if (d.kategori !== 'mobilya') return; const m = toplam[d.magaza]; (m[d.kimden] = m[d.kimden] || bos()).devirGiden += d.tutar; (m[d.kime] = m[d.kime] || bos()).devirGelen += d.tutar; });

    // 2) Mağaza cirosu ve gerçekleşme
    const magazalar = MAGAZA_SIRA.filter(k => A.magazalar[k]);
    const M = {};
    magazalar.forEach(k => {
      const t = toplam[k] || {};
      const sum = kat => Object.keys(t).reduce((s, x) => s + t[x][kat], 0);
      const h = hedef[k] || {};
      const hd = +h.hedef || 0, sc = +h.satisci || 0;
      M[k] = {kod: k, ad: A.magazalar[k].ad, mobilya: sum('mobilya'), hali: sum('hali'), ev: sum('ev'), hedef: hd, satisci: sc,
        kisiBasi: hd && sc ? hd / sc : 0, gerceklesme: hd ? sum('mobilya') / hd : null};
    });

    // 3) Kişi tipleri ve oranları
    const tumKisiler = {};
    magazalar.forEach(m => Object.keys(toplam[m] || {}).forEach(k => tumKisiler[k] = 1));
    ozel.forEach(o => { if (o.kisi) tumKisiler[anahtar(o.kisi)] = 1; });
    magazalar.forEach(m => { if (A.magazalar[m].yonetici) tumKisiler[anahtar(A.magazalar[m].yonetici)] = 1; });
    const P = {};
    Object.keys(tumKisiler).forEach(k => {
      const ks = kisi(k) || kisi(adlar[k] || '');
      let mob = 0; const dag = {};
      magazalar.forEach(m => { const v = ((toplam[m] || {})[k] || {}).mobilya || 0; mob += v; if (v) dag[m] = v; });
      let tip = ks ? ks.tip : 'kademe', ev = ks && ks.magaza;
      if (!ev) { ev = Object.keys(dag).sort((a, b) => dag[b] - dag[a])[0] || magazalar.find(m => anahtar(A.magazalar[m].yonetici) === k) || '9451'; }
      if (!ks && mob) uyarilar.push({tur: 'ayar', kisi: k, mesaj: (adlar[k] || k) + ' için prim ayarı yok; ' + (A.magazalar[ev] || {}).ad + ' kademesiyle hesaplandı.'});
      const p = P[k] = {kisi: k, ad: (ks && ks.ad) || adlar[k] || k, tip, magaza: ev, toplamMobilya: mob, oran: 0, gerceklesme: null, motivasyon: false, ozelPay: 0, yoneticiPrim: 0, ozelYoneticiPay: 0, ekle: 0, not: ''};
      if (tip === 'sabit') p.oran = ks.oran != null && ks.oran !== '' ? +ks.oran : 9;
      else if (tip === 'kademe') {
        const mg = M[ev], tablo = A.kademeler[(A.magazalar[ev] || {}).kademe];
        if (mg && mg.kisiBasi && tablo) {
          p.gerceklesme = mob / mg.kisiBasi;
          p.oran = kademeOran(tablo, p.gerceklesme, A.devamAdim);
          if (!p.oran && mg.gerceklesme >= 1) { p.oran = A.motivasyonOran; p.motivasyon = true; }
        } else if (mob) uyarilar.push({tur: 'hedef', kisi: k, mesaj: (mg ? mg.ad : ev) + ' için hedef/satışçı sayısı girilmedi; ' + p.ad + ' kademesi hesaplanamadı.'});
      }
      const dz = duzeltme[k] || duzeltme[p.ad];
      if (dz) { if (dz.oran !== undefined && dz.oran !== null && dz.oran !== '') { p.oran = +dz.oran; p.elleOran = true; } if (dz.ekle) p.ekle = +dz.ekle; p.not = dz.not || ''; }
    });

    // 4) Özel / dinamik primler
    const ozelSonuc = ozel.map((o, i) => {
      const prim = o.dahil === false ? 0 : (+o.tutar || 0) * (+o.oran || 0) / 100;
      return Object.assign({}, o, {sira: i + 1, prim});
    });
    magazalar.forEach(m => {
      const liste = ozelSonuc.filter(o => o.magaza === m && o.prim);
      const top = liste.reduce((s, o) => s + o.prim, 0);
      liste.forEach(o => { const k = anahtar(o.kisi); if (P[k]) P[k].ozelPay += o.prim * A.ozelDanismanPay; });
      const y = anahtar(A.magazalar[m].yonetici || '');
      if (y && P[y]) P[y].ozelYoneticiPay += top * (1 - A.ozelDanismanPay);
      M[m].ozelToplam = top;
    });

    // 5) Yönetici primleri
    magazalar.forEach(m => {
      const y = anahtar(A.magazalar[m].yonetici || ''); if (!y || !P[y]) return;
      const mg = M[m];
      let oran = 0;
      if (A.magazalar[m].sabitYoneticiOran) oran = +A.magazalar[m].sabitYoneticiOran;
      else if (mg.hedef) oran = yoneticiOran(A.yoneticiKademe, mg.gerceklesme);
      mg.yoneticiOran = oran; mg.yonetici = y;
      P[y].yoneticiPrim += mg.mobilya * oran / 1000;
      P[y].yoneticiMagaza = m;
    });

    // 6) Mağaza tabloları
    const tablolar = magazalar.map(m => {
      const t = toplam[m] || {};
      const satir = (k, kat) => {
        const p = P[k], v = t[k] || {mobilya: 0, hali: 0, ev: 0, devirGelen: 0, devirGiden: 0};
        if (kat === 'mobilya') {
          const evMi = p.magaza === m;
          const prim = v.mobilya * p.oran / 1000 + (evMi ? p.ozelPay + p.ekle : 0);
          return {kisi: k, ad: p.ad, tip: p.tip, tutar: yuvarla(v.mobilya), devirGelen: yuvarla(v.devirGelen), devirGiden: yuvarla(v.devirGiden), oran: p.oran,
            satisPrim: yuvarla(v.mobilya * p.oran / 1000), ozelPay: evMi ? yuvarla(p.ozelPay) : 0, ekle: evMi ? p.ekle : 0, prim: yuvarla(prim),
            gerceklesme: p.gerceklesme, motivasyon: p.motivasyon, elleOran: !!p.elleOran, not: evMi ? p.not : ''};
        }
        const oran = (kat === 'hali' ? A.haliOran : A.evTekstiliOran)[m] || 0;
        return {kisi: k, ad: p.ad, tutar: yuvarla(v[kat]), oran, prim: yuvarla(v[kat] * oran / 1000)};
      };
      const sirala = (a, b) => a.ad.localeCompare(b.ad, 'tr');
      const mobilya = Object.keys(P).filter(k => ((t[k] || {}).mobilya || 0) !== 0 || (P[k].magaza === m && (P[k].ozelPay || P[k].ekle)) || (t[k] && (t[k].devirGelen || t[k].devirGiden)))
        .map(k => satir(k, 'mobilya')).sort(sirala);
      const yon = Object.keys(P).filter(k => P[k].yoneticiMagaza === m).map(k => ({kisi: k, ad: P[k].ad + ' (YÖNETİCİ)', oran: M[m].yoneticiOran, ciro: yuvarla(M[m].mobilya),
        yoneticiPrim: yuvarla(P[k].yoneticiPrim), ozelPay: yuvarla(P[k].ozelYoneticiPay), prim: yuvarla(P[k].yoneticiPrim + P[k].ozelYoneticiPay)}));
      const haliS = Object.keys(t).filter(k => t[k].hali).map(k => satir(k, 'hali')).sort(sirala);
      const evS = Object.keys(t).filter(k => t[k].ev).map(k => satir(k, 'ev')).sort(sirala);
      const primToplam = [...mobilya, ...yon, ...haliS, ...evS].reduce((s, r) => s + r.prim, 0);
      const ciro = M[m].mobilya + M[m].hali + M[m].ev;
      return Object.assign({}, M[m], {mobilya: yuvarla(M[m].mobilya), hali: yuvarla(M[m].hali), ev: yuvarla(M[m].ev), ciro: yuvarla(ciro),
        satirlar: mobilya, yonetici: yon, haliSatir: haliS, evSatir: evS, ozel: ozelSonuc.filter(o => o.magaza === m),
        primToplam: yuvarla(primToplam), rasyo: ciro ? primToplam / ciro : 0});
    });

    // 7) Kişi özeti (tüm mağazalar)
    const kisiOzet = Object.keys(P).map(k => {
      const p = P[k];
      const prim = tablolar.reduce((s, tb) => s + [...tb.satirlar, ...tb.yonetici, ...tb.haliSatir, ...tb.evSatir].filter(r => r.kisi === k).reduce((a, r) => a + r.prim, 0), 0);
      return {kisi: k, ad: p.ad, tip: p.tip, magaza: p.magaza, toplamMobilya: yuvarla(p.toplamMobilya), oran: p.oran, gerceklesme: p.gerceklesme, motivasyon: p.motivasyon, prim: yuvarla(prim)};
    }).filter(x => x.prim || x.toplamMobilya).sort((a, b) => b.prim - a.prim);

    const ciro = tablolar.reduce((s, t) => s + t.ciro, 0), primTop = tablolar.reduce((s, t) => s + t.primToplam, 0);
    Object.values(acik).forEach(a => uyarilar.push({tur: 'teslimat', belge: a.belge, mesaj: a.tems + ' · ' + a.belge + ' (' + yuvarla(a.tutar).toLocaleString('tr-TR') + ' TL): Teslimat Metni "' + a.teslimat + '" bir personele eşleşmedi.'}));
    return {
      tablolar, kisiOzet, devir: devir.map(d => Object.assign({}, d, {kimdenAd: adlar[d.kimden] || d.kimden, kimeAd: (P[d.kime] || {}).ad || adlar[d.kime] || d.kime, tutar: yuvarla(d.tutar)})),
      acik: Object.values(acik).map(a => Object.assign({}, a, {tutar: yuvarla(a.tutar)})),
      uyarilar, ciro: yuvarla(ciro), primToplam: yuvarla(primTop), rasyo: ciro ? primTop / ciro : 0,
      kisiSayisi: kisiOzet.filter(k => k.prim > 0).length, satirSayisi: satirlar.length,
      kisiler: Object.keys(adlar).map(k => ({kisi: k, ad: adlar[k]}))
    };
  }

  const motor = {VARSAYILAN, birlestir, kademeOran, satirlariAl, hesapla, anahtar, MAGAZA_SIRA};
  if (typeof module !== 'undefined' && module.exports) module.exports = motor;
  else kok.PrimMotor = motor;
})(typeof globalThis !== 'undefined' ? globalThis : this);

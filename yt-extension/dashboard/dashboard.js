const $ = (id) => document.getElementById(id);
let selectedId = null;
let jobs = [];

const send = async (tip, extra = {}) => {
  const cevap = await chrome.runtime.sendMessage({ tip, ...extra });
  if (!cevap?.ok) throw new Error(cevap?.hata || "İşlem başarısız");
  return cevap;
};
function toast(metin, hata = false) {
  const el = $("toast"); el.textContent = metin; el.hidden = false;
  el.style.borderColor = hata ? "var(--red)" : "var(--blue)";
  setTimeout(() => { el.hidden = true; }, 3500);
}
async function action(tip, extra = {}, mesaj = "Tamam") {
  try { const r = await send(tip, extra); toast(mesaj); await load(); return r; }
  catch (e) { toast(e.message, true); return null; }
}
function jobTitle(j) { return j.baslik || j.konu || j.secilen_konu?.baslik || "Yeni video"; }
function renderJobs() {
  $("jobs").replaceChildren(...jobs.map((j) => {
    const b = document.createElement("button"); b.className = "job" + (j.id === selectedId ? " active" : "");
    b.innerHTML = `<strong>${escapeHtml(jobTitle(j))}</strong><small>${escapeHtml(j.durum || "")}</small>`;
    b.onclick = () => { selectedId = j.id; render(); };
    return b;
  }));
}
function escapeHtml(s) { const d=document.createElement("div"); d.textContent=String(s??""); return d.innerHTML; }
function choice(label, detail, onclick, disabled = false) {
  const row=document.createElement("div"); row.className="choice";
  const text=document.createElement("div"); text.innerHTML=`<strong>${escapeHtml(label)}</strong><p>${escapeHtml(detail||"")}</p>`;
  const b=document.createElement("button"); b.textContent="Seç"; b.disabled=disabled; b.onclick=onclick;
  row.append(text,b); return row;
}
function renderActions(j) {
  const root=$("actions"); root.replaceChildren();
  if (j.durum === "ONAY_BEKLIYOR_KONU") {
    (j.konu_onerileri || []).forEach((x,i) => root.append(choice(x.baslik || x, x.aciklama || "", () => action("konuSec",{id:j.id,indeks:i},"Konu seçildi"))));
  } else if (j.durum === "ONAY_BEKLIYOR_BASLIK") {
    const note=document.createElement("p"); note.textContent="A/B/C için üç başlığı sırayla seçin.";
    const sec=[]; root.append(note);
    (j.baslik_onerileri || []).forEach((x,i) => root.append(choice(x.baslikDe || x.baslikEn || x.baslik || x, "", async () => {
      if (!sec.includes(i)) sec.push(i);
      if (sec.length === 3) await action("baslikSec",{id:j.id,indeksler:sec},"Başlık paketi seçildi");
      else toast(`${sec.length}/3 seçildi`);
    })));
  } else if (j.durum === "GEMINI_ONAY_BEKLIYOR") {
    root.append(choice("Kalite raporunu kabul et","Akış başlık adımına geçer.",()=>action("geminiOnayla",{id:j.id},"Kalite onaylandı")));
    root.append(choice("Senaryoyu düzelt","Kalite notuyla senaryo yeniden yazılır.",()=>action("geminiDuzelt",{id:j.id},"Düzeltme başlatıldı")));
  } else if (j.durum === "BLENDER_KURULUM") {
    const note=document.createElement("p");note.textContent="Blender ve MCP eklentisini aç. Üretim ajanı blender_sahneleri ile sahneleri hazırlayıp blender_kilitle ile prova ve onay işlemlerini yapmalı. Tam render başlamadı.";root.append(note);
  } else if (j.durum === "ONAY_BEKLIYOR_TARAMA") {
    root.append(choice("Videoyu kabul et","Tarama raporu incelendi.",()=>action("onayVer",{id:j.id},"Video kabul edildi")));
  }
}
function render() {
  renderJobs();
  const j=jobs.find(x=>x.id===selectedId) || jobs[0];
  if (!j) { $("empty").hidden=false; $("detail").hidden=true; return; }
  selectedId=j.id; $("empty").hidden=true; $("detail").hidden=false;
  $("state").textContent=j.durum || ""; $("title").textContent=jobTitle(j);
  $("error").hidden=!j.hata; $("error").textContent=j.hata || "";
  $("script").textContent=j.senaryo || ""; $("description").textContent=j.aciklama || "";
  $("scenePlan").textContent=JSON.stringify(j.kod_plan?.taslak || j.sahne_plani || j.sahnePlani || null,null,2);
  $("scan").textContent=JSON.stringify(j.video_tarama || j.tarama_raporu || null,null,2);
  const facts=[["Kanal",j.channelId],["Oluşturuldu",j.olusturuldu],["Ses",j.ses_url||j.yerel_ses_yolu],["Final video",j.final_video]];
  $("facts").innerHTML=facts.filter(x=>x[1]).map(x=>`<dt>${escapeHtml(x[0])}</dt><dd>${escapeHtml(x[1])}</dd>`).join("");
  renderActions(j);
}
async function load() {
  try {
    const veri=await chrome.storage.local.get(["jobs","jobs_bitmis","akis_logu"]);
    jobs=[...(veri.jobs || []), ...(veri.jobs_bitmis || [])].sort((a,b)=>String(b.olusturuldu||"").localeCompare(String(a.olusturuldu||"")));
    if (!selectedId && jobs.length) selectedId=jobs[0].id;
    render();
    $("logs").textContent=JSON.stringify(veri.akis_logu || [],null,2);
  } catch(e) { toast(e.message,true); }
}
$("newJob").onsubmit=async(e)=>{e.preventDefault();await action("konuEkle",{konu:$("topic").value.trim(),testModu:$("testMode").checked},"İş oluşturuldu");$("topic").value="";};
$("refresh").onclick=load;
$("health").onclick=()=>action("saglikKontrol",{},"Kurulum kontrolü tamamlandı");
$("pause").onclick=async()=>{await chrome.storage.local.set({duraklatildi:true});toast("Akış duraklatıldı");};
$("resume").onclick=()=>action("tik",{},"Akış devam ediyor");
$("retry").onclick=()=>selectedId&&action("yenidenDene",{id:selectedId},"Yeniden denenecek");
$("finish").onclick=()=>selectedId&&action("jobBitir",{id:selectedId},"İş bitirildi");
$("delete").onclick=()=>selectedId&&confirm("Bu iş silinsin mi?")&&action("jobIptal",{id:selectedId},"İş silindi");
chrome.storage.onChanged.addListener(()=>load());
load();

import { useState, useRef, useCallback, useEffect } from "react";
import universityLogo from "./assets/Universite-de-Carthage.gif";

// ─── CONFIG ────────────────────────────────────────────────────────────────
const UCAR_INSTITUTIONS = [
  "ENSTAB","IHEC Carthage","FSB","FSEGT","IPSI","ISG Tunis",
  "ISCAE","ENAU","ISD","FSHST","ISGT","ENSI","IPEIEM","FSHS",
  "FSS Bizerte","ESSECT","INSAT","ISP","ISAM","ISET Bizerte"
];

const FIELDS = [
  { key:"cin",            label:"N° CIN",              label_ar:"رقم بطاقة التعريف", icon:"🪪",  type:"text"   },
  { key:"prenom_fr",      label:"Prénom",               label_ar:"الاسم",             icon:"👤",  type:"text"   },
  { key:"nom_fr",         label:"Nom",                  label_ar:"اللقب",             icon:"👤",  type:"text"   },
  { key:"date_naissance", label:"Date de naissance",    label_ar:"تاريخ الميلاد",     icon:"📅",  type:"date"   },
  { key:"genre",          label:"Genre",                label_ar:"الجنس",             icon:"⚧",   type:"select", options:["Homme","Femme"] },
  { key:"etablissement",  label:"Établissement",        label_ar:"المؤسسة",           icon:"🏛",  type:"select", options: UCAR_INSTITUTIONS },
  { key:"departement",    label:"Département / Filière",label_ar:"التخصص",            icon:"📚",  type:"text"   },
  { key:"annee_bac",      label:"Année du Bac",         label_ar:"سنة الباكالوريا",   icon:"🗓",  type:"number" },
  { key:"moyenne_bac",    label:"Moyenne Bac (/20)",    label_ar:"المعدل",            icon:"🎓",  type:"number" },
  { key:"telephone",      label:"Téléphone",            label_ar:"الهاتف",            icon:"📞",  type:"tel"    },
  { key:"email",          label:"Email",                label_ar:"البريد الإلكتروني", icon:"✉️",  type:"email"  },
  { key:"recu_paiement",  label:"N° Reçu (Inscription.tn)", label_ar:"رقم الوصل",   icon:"🧾",  type:"text"   },
];

const SYSTEM_PROMPT = `Tu es un agent de numérisation pour l'Université de Carthage (UCAR). 
Analyse le document (CIN ou relevé de bac) et extrais les données en JSON strict, aucun texte autour.

Champs à extraire:
- cin (8 chiffres string)
- prenom_fr, nom_fr (français)
- prenom_ar, nom_ar (arabe, si présent)
- date_naissance (YYYY-MM-DD)
- moyenne_bac (float 0-20)
- annee_bac (integer)
- genre (Homme/Femme)

Pour chaque champ: {"value": ..., "confidence": 0-100}
Anomalies: bac>20, date future, CIN invalide.
Langue détectée: fr/ar/en.

JSON shape exacte:
{
  "fields": { "cin": {"value":"...","confidence":90}, ... },
  "anomalies": [],
  "language_detected": "fr"
}
Valeur inconnue => null et confidence 0.`;

async function callClaude({ systemPrompt, messages }) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 1000, system: systemPrompt, messages }),
  });
  const data = await res.json();
  const raw = data.content?.map(b => b.text || "").join("") || "";
  return JSON.parse(raw.replace(/```json|```/g, "").trim());
}

function buildFormFallbackResult(values) {
  const fields = {};
  FIELDS.forEach(({ key }) => {
    const value = values?.[key];
    fields[key] = {
      value: value != null && String(value).trim() !== "" ? String(value).trim() : null,
      confidence: value != null && String(value).trim() !== "" ? 100 : 0,
    };
  });
  return {
    fields,
    anomalies: [],
    language_detected: "fr",
  };
}

const DRAFT_KEY = "ucar_enrollment_draft_v1";
const UNIVERSITY_LOGO = universityLogo;

function validateFieldValue(key, rawValue) {
  const value = String(rawValue ?? "").trim();
  if (!value) return "";

  if (key === "cin" && !/^\d{8}$/.test(value)) return "Le CIN doit contenir 8 chiffres.";
  if (key === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "Email invalide.";
  if (key === "telephone" && !/^\d{8}$/.test(value)) return "Le téléphone doit contenir 8 chiffres.";
  if (key === "moyenne_bac") {
    const n = Number(value);
    if (Number.isNaN(n) || n < 0 || n > 20) return "La moyenne doit être entre 0 et 20.";
  }
  if (key === "annee_bac") {
    const n = Number(value);
    const currentYear = new Date().getFullYear() + 1;
    if (!Number.isInteger(n) || n < 1980 || n > currentYear) return "Année bac invalide.";
  }
  if (key === "date_naissance") {
    const d = new Date(value);
    const now = new Date();
    if (Number.isNaN(d.getTime()) || d > now) return "Date de naissance invalide.";
  }
  return "";
}

function validateForm(values) {
  return Object.keys(values || {}).reduce((acc, key) => {
    const err = validateFieldValue(key, values[key]);
    if (err) acc[key] = err;
    return acc;
  }, {});
}

// ─── HELPERS ───────────────────────────────────────────────────────────────
function confColor(s) {
  if (!s) return { bg: "#f1f5f9", txt: "#94a3b8", border: "#e2e8f0" };
  if (s >= 85) return { bg: "#f0fdf4", txt: "#16a34a", border: "#bbf7d0" };
  if (s >= 60) return { bg: "#fefce8", txt: "#ca8a04", border: "#fde68a" };
  return { bg: "#fff1f2", txt: "#e11d48", border: "#fecdd3" };
}

function ConfBadge({ score }) {
  const { bg, txt } = confColor(score);
  if (!score) return <span style={{ fontSize: 11, color: "#94a3b8" }}>—</span>;
  return (
    <span style={{ background: bg, color: txt, fontSize: 11, fontWeight: 700, borderRadius: 99, padding: "2px 8px" }}>
      {score}%
    </span>
  );
}

function StepDot({ n, current, done }) {
  const active = n === current;
  const bg = done ? "#10b981" : active ? "#1e40af" : "#e2e8f0";
  const tc = done || active ? "#fff" : "#94a3b8";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <div style={{ width: 32, height: 32, borderRadius: "50%", background: bg, color: tc, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 13, transition: "all .3s" }}>
        {done ? "✓" : n}
      </div>
    </div>
  );
}

// ─── MAIN ──────────────────────────────────────────────────────────────────
export default function UCARPortal() {
  const [mode, setMode]           = useState(null); // null | "new" | "returning"
  const [inputTab, setInputTab]   = useState("scan"); // scan | form
  const [step, setStep]           = useState(1); // 1=input 2=review 3=success
  const [filePreview, setFP]      = useState(null);
  const [fileBase64, setFB64]     = useState(null);
  const [fileType, setFT]         = useState(null);
  const [formData, setFormData]   = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [result, setResult]       = useState(null);
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [isMobile, setIsMobile]   = useState(() => window.innerWidth < 900);
  const [kpis, setKpis]           = useState({ total:0, capacity:50, scores:[], genders:{Homme:0,Femme:0} });
  const fileRef = useRef();
  const videoRef = useRef();
  const streamRef = useRef(null);

  const t = (fr) => fr;
  const dir = "ltr";

  useEffect(() => {
    const saved = localStorage.getItem(DRAFT_KEY);
    if (!saved) return;
    try {
      const draft = JSON.parse(saved);
      if (draft?.formData) setFormData(draft.formData);
      if (draft?.mode) setMode(draft.mode);
      if (draft?.inputTab) setInputTab(draft.inputTab);
      if (draft?.fieldErrors) setFieldErrors(draft.fieldErrors);
    } catch {
      localStorage.removeItem(DRAFT_KEY);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ formData, mode, inputTab, fieldErrors }));
  }, [formData, mode, inputTab, fieldErrors]);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 900);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const handleFile = useCallback(e => {
    const f = e.target.files[0];
    if (!f) return;
    setFT(f.type);
    const r = new FileReader();
    r.onload = ev => { setFB64(ev.target.result.split(",")[1]); setFP(ev.target.result); };
    r.readAsDataURL(f);
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setIsCameraOpen(false);
  }, []);

  const startCamera = useCallback(async () => {
    if (isCameraOpen || isStartingCamera) return;
    setError(null);
    setIsStartingCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setIsCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      });
    } catch {
      setError(t("Impossible d'ouvrir la caméra. Utilisez le bouton 'Choisir un fichier'.", "تعذر فتح الكاميرا. استعمل زر 'اختر ملفًا'."));
    } finally {
      setIsStartingCamera(false);
    }
  }, [isCameraOpen, isStartingCamera, t]);

  const capturePhoto = useCallback(() => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    setFT("image/jpeg");
    setFP(dataUrl);
    setFB64(dataUrl.split(",")[1]);
    stopCamera();
  }, [stopCamera]);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const onFieldChange = (key, value) => {
    setFormData(p => ({ ...p, [key]: value }));
    setFieldErrors(p => ({ ...p, [key]: validateFieldValue(key, value) }));
  };

  const extract = async () => {
    setLoading(true); setError(null); setResult(null);
    try {
      let messages;
      if (inputTab === "scan" && fileBase64) {
        const isImage = fileType?.startsWith("image");
        messages = [{ role:"user", content: isImage
          ? [{ type:"image", source:{ type:"base64", media_type: fileType, data: fileBase64 } }, { type:"text", text:"Extrais toutes les données de ce document." }]
          : [{ type:"text", text:"[PDF joint] Extrais les données d'inscription visibles." }]
        }];
      } else {
        const txt = Object.entries(formData).map(([k,v]) => `${k}: ${v}`).join(", ");
        if (!txt.trim()) { setError("Formulaire vide."); setLoading(false); return; }
        const formErrors = validateForm(formData);
        if (Object.keys(formErrors).length > 0) {
          setFieldErrors(formErrors);
          setError("Veuillez corriger les champs invalides.");
          setLoading(false);
          return;
        }
        messages = [{ role:"user", content: txt }];
      }
      const parsed = await callClaude({ systemPrompt: SYSTEM_PROMPT, messages });
      setResult(parsed);
      if (inputTab !== "form") {
        const auto = {};
        Object.entries(parsed.fields || {}).forEach(([k,v]) => { if (v?.value != null) auto[k] = String(v.value); });
        setFormData(fd => {
          const next = { ...fd, ...auto };
          setFieldErrors(validateForm(next));
          return next;
        });
      }
      setStep(2);
    } catch (err) {
      if (inputTab === "form") {
        const fallback = buildFormFallbackResult(formData);
        setResult(fallback);
        setStep(2);
        setError(null);
      } else {
        setError("Extraction échouée: " + err.message);
      }
    }
    setLoading(false);
  };

  const confirm = () => {
    const f = result?.fields || {};
    const score = parseFloat(f.moyenne_bac?.value) || 0;
    const genre = f.genre?.value || "Autre";
    setKpis(p => ({ total: p.total+1, capacity: p.capacity, scores:[...p.scores,score], genders:{...p.genders, [genre]:(p.genders[genre]||0)+1} }));
    setStep(3);
  };

  const reset = () => { stopCamera(); setStep(1); setResult(null); setFP(null); setFB64(null); setFormData({}); setFieldErrors({}); setError(null); localStorage.removeItem(DRAFT_KEY); };
  const fullReset = () => { reset(); setMode(null); };

  const avgBac = kpis.scores.length ? (kpis.scores.reduce((a,b)=>a+b,0)/kpis.scores.length).toFixed(2) : "—";
  const fillRate = Math.round((kpis.total/kpis.capacity)*100);
  const requiredKeys = ["cin", "prenom_fr", "nom_fr", "date_naissance", "etablissement", "annee_bac", "moyenne_bac", "telephone", "email"];
  const completedFields = requiredKeys.filter((key) => String(formData[key] || "").trim() !== "").length;
  const completionRate = Math.round((completedFields / requiredKeys.length) * 100);
  const studentStatus = step === 3
    ? t("Inscription confirmée", "تم تأكيد التسجيل")
    : completionRate >= 100
      ? t("Prêt pour validation", "جاهز للتأكيد")
      : t("Dossier en cours", "الملف قيد الإعداد");
  const studentPieces = [
    { id:"cin", label:t("Pièce d'identité scannée", "نسخة بطاقة التعريف"), done:Boolean(filePreview) },
    { id:"contact", label:t("Coordonnées complètes", "بيانات الاتصال كاملة"), done:Boolean(formData.telephone && formData.email) },
    { id:"bac", label:t("Informations du Bac", "معلومات الباكالوريا"), done:Boolean(formData.annee_bac && formData.moyenne_bac) },
  ];
  const completedPieces = studentPieces.filter((p) => p.done).length;

  // ── STYLES ──
  const C = {
    teal:"#0d9488", blue:"#1e3a8a", lightBlue:"#3b82f6",
    bg:"#f0f4f8", white:"#ffffff", border:"#e2e8f0",
    text:"#0f172a", muted:"#64748b",
  };

  const s = {
    root: { fontFamily:"'Georgia', serif", background: C.bg, minHeight:"100vh", color: C.text, dir },
    shell: { maxWidth:960, margin:"0 auto", padding:"0 16px 48px" },

    // header
    hero: { background:`linear-gradient(135deg, ${C.blue} 0%, #1e40af 50%, ${C.teal} 100%)`, padding:"28px 32px 20px", borderRadius:"0 0 24px 24px", marginBottom:24, position:"relative", overflow:"hidden" },
    heroPattern: { position:"absolute", inset:0, opacity:.07, backgroundImage:"repeating-linear-gradient(45deg,#fff 0,#fff 1px,transparent 0,transparent 50%)", backgroundSize:"20px 20px" },
    heroRow: { display:"flex", alignItems:"center", justifyContent:"space-between", position:"relative" },
    logoWrap: { display:"flex", alignItems:"center", gap:14 },
    logoCircle: { width:52,height:52,borderRadius:14,background:"rgba(255,255,255,.15)",backdropFilter:"blur(4px)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:26,border:"1.5px solid rgba(255,255,255,.25)" },
    heroTitle: { color:"#fff",fontWeight:700,fontSize:20,margin:0,letterSpacing:".02em" },
    heroSub: { color:"rgba(255,255,255,.7)",fontSize:12,margin:"3px 0 0" },
    langToggle: { display:"flex",gap:6 },
    langBtn: (active) => ({ padding:"5px 14px",borderRadius:20,border:"none",cursor:"pointer",fontSize:12,fontWeight:700,background:active?"rgba(255,255,255,.95)":"rgba(255,255,255,.15)",color:active?C.blue:"#fff",transition:"all .2s" }),

    // kpi strip
    kpiStrip: { display:"grid",gridTemplateColumns:isMobile ? "1fr" : "repeat(3,1fr)",gap:12,marginBottom:20 },
    kpiCard: (accent) => ({ background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:"14px 16px",borderLeft:`4px solid ${accent}` }),
    kpiNum: (accent) => ({ fontSize:28,fontWeight:800,color:accent,fontFamily:"'Georgia',serif",lineHeight:1 }),
    kpiLbl: { fontSize:11,color:C.muted,fontWeight:600,textTransform:"uppercase",letterSpacing:".06em",marginTop:4 },

    // mode selector
    modeGrid: { display:"grid",gridTemplateColumns:isMobile ? "1fr" : "1fr 1fr",gap:16,marginBottom:20 },
    modeCard: { background:C.white,border:`1.5px solid ${C.border}`,borderRadius:16,padding:"24px 20px",cursor:"pointer",textAlign:"center",transition:"all .2s" },

    // card
    card: { background:C.white,border:`1px solid ${C.border}`,borderRadius:14,padding:"20px 22px",marginBottom:16,boxShadow:"0 1px 4px rgba(0,0,0,.04)" },
    sectionLabel: { fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:".08em",marginBottom:12,display:"flex",alignItems:"center",gap:6 },

    // tabs
    tabRow: { display:"flex",gap:6,marginBottom:16,background:"#f1f5f9",borderRadius:10,padding:4 },
    tabBtn: (active) => ({ flex:1,padding:"9px 0",borderRadius:8,border:"none",cursor:"pointer",fontWeight:600,fontSize:13,background:active?"#fff":"transparent",color:active?C.blue:C.muted,boxShadow:active?"0 1px 3px rgba(0,0,0,.08)":"none",transition:"all .2s" }),

    // form
    fieldGrid: { display:"grid",gridTemplateColumns:isMobile ? "1fr" : "1fr 1fr",gap:"10px 16px" },
    fGroup: { display:"flex",flexDirection:"column",gap:4 },
    fLabel: { fontSize:12,fontWeight:600,color:C.muted,display:"flex",alignItems:"center",gap:5 },
    fInput: (conf) => {
      const cc = confColor(conf);
      return { width:"100%",padding:"9px 11px",borderRadius:8,border:`1.5px solid ${conf ? cc.border : C.border}`,fontSize:14,background:conf?cc.bg:"#fafafa",boxSizing:"border-box",outline:"none",color:C.text,transition:"border-color .2s" };
    },
    textarea: { width:"100%",padding:"11px 13px",borderRadius:8,border:`1.5px solid ${C.border}`,fontSize:14,resize:"vertical",minHeight:110,outline:"none",background:"#fafafa",boxSizing:"border-box",lineHeight:1.7 },

    // dropzone
    dropzone: { border:`2px dashed #93c5fd`,borderRadius:12,padding:"32px 20px",textAlign:"center",cursor:"pointer",background:"#eff6ff",transition:"background .2s" },

    // buttons
    btnPrimary: { padding:"11px 26px",borderRadius:9,border:"none",fontWeight:700,fontSize:14,cursor:"pointer",background:`linear-gradient(135deg,${C.blue},${C.lightBlue})`,color:"#fff",boxShadow:"0 2px 8px rgba(30,64,175,.25)",transition:"opacity .2s" },
    btnTeal: { padding:"11px 26px",borderRadius:9,border:"none",fontWeight:700,fontSize:14,cursor:"pointer",background:`linear-gradient(135deg,${C.teal},#059669)`,color:"#fff",boxShadow:"0 2px 8px rgba(13,148,136,.25)",transition:"opacity .2s" },
    btnGhost: { padding:"11px 22px",borderRadius:9,border:`1.5px solid ${C.border}`,fontWeight:600,fontSize:14,cursor:"pointer",background:"#fff",color:C.muted },

    // result row
    resultRow: (conf) => {
      const cc = confColor(conf);
      return { display:"flex",alignItems:"center",gap:10,padding:"10px 14px",borderRadius:9,border:`1.5px solid ${cc.border}`,background:cc.bg,marginBottom:8 };
    },
    anomalyBox: { background:"#fff7ed",border:"1.5px solid #fed7aa",borderRadius:10,padding:"12px 16px",marginBottom:12,display:"flex",gap:10,alignItems:"flex-start" },

    // stepper
    stepper: { display:"flex",alignItems:"center",justifyContent:"center",gap:0,marginBottom:22 },
    stepLine: (done) => ({ flex:1,height:3,background:done?"#10b981":"#e2e8f0",transition:"background .4s",maxWidth:80 }),
  };

  // ── STEP INDICATOR ──
  const Stepper = () => (
    <div style={s.stepper}>
      <StepDot n={1} current={step} done={step>1} />
      <div style={s.stepLine(step>1)} />
      <StepDot n={2} current={step} done={step>2} />
      <div style={s.stepLine(step>2)} />
      <StepDot n={3} current={step} done={false} />
    </div>
  );

  // ── SUCCESS ──
  if (step === 3) return (
    <div style={s.root}>
      <div style={s.shell}>
        <div style={s.hero}>
          <div style={s.heroPattern} />
          <div style={s.heroRow}>
            <div style={s.logoWrap}>
              <div style={s.logoCircle}>
                <img src={UNIVERSITY_LOGO} alt="Université de Carthage" style={{ width:"100%", height:"100%", objectFit:"contain" }} />
              </div>
              <div><p style={s.heroTitle}>UCAR · Inscription</p><p style={s.heroSub}>Université de Carthage</p></div>
            </div>
          </div>
        </div>
        <div style={{ ...s.card, textAlign:"center", padding:"48px 32px" }}>
          <div style={{ fontSize:64, marginBottom:12 }}>✅</div>
          <h2 style={{ color:"#065f46", fontSize:22, fontWeight:800, margin:"0 0 8px" }}>
            {t("Inscription enregistrée !", "تم تسجيل الطلب!")}
          </h2>
          <p style={{ color:C.muted, fontSize:14, margin:"0 0 24px" }}>
            {t("Votre dossier a été transmis. Un email de confirmation sera envoyé par l'UCAR.", "تم إرسال ملفك. ستتلقى بريداً إلكترونياً للتأكيد من جامعة قرطاج.")}
          </p>
          <div style={{ display:"flex", justifyContent:"center", gap:10 }}>
            <button style={s.btnPrimary} onClick={reset}>{t("Nouvel étudiant","طالب جديد")}</button>
            <button style={s.btnGhost} onClick={fullReset}>{t("Accueil","الرئيسية")}</button>
          </div>
        </div>
      </div>
    </div>
  );

  // ── HOME (mode selector) ──
  const HomeView = () => (
    <div>
      <p style={{ fontSize:15, color:C.muted, textAlign:"center", marginBottom:20 }}>
        {t("Sélectionnez votre profil pour commencer","اختر ملفك الشخصي للبدء")}
      </p>
      <div style={s.modeGrid}>
        {[
          { id:"new", emoji:"🎓", title:t("Nouveau Bachelier","خريج جديد"), sub:t("Première inscription à l'UCAR","التسجيل الأول في جامعة قرطاج") },
          { id:"returning", emoji:"📚", title:t("Ancien Étudiant","طالب سابق"), sub:t("Réinscription / Renouvellement","إعادة التسجيل") }
        ].map(m => (
          <div key={m.id} style={s.modeCard}
            onMouseEnter={e=>e.currentTarget.style.borderColor=C.teal}
            onMouseLeave={e=>e.currentTarget.style.borderColor=C.border}
            onClick={()=>setMode(m.id)}>
            <div style={{ fontSize:36, marginBottom:10 }}>{m.emoji}</div>
            <div style={{ fontWeight:700, fontSize:16, color:C.text, marginBottom:4 }}>{m.title}</div>
            <div style={{ fontSize:12, color:C.muted }}>{m.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );

  // ── INPUT VIEW ──
  const InputView = () => (
    <div>
      <div style={s.tabRow}>
        {[
          { id:"scan", icon:"📷", label:t("Scan CIN","مسح الهوية") },
          { id:"form", icon:"📋", label:t("Formulaire","استمارة") },
        ].map(tb => (
          <button key={tb.id} style={s.tabBtn(inputTab===tb.id)} onClick={()=>{ setInputTab(tb.id); setError(null); setResult(null); }}>
            {tb.icon} {tb.label}
          </button>
        ))}
      </div>

      {inputTab === "scan" && (
        <>
          <div style={s.dropzone} onClick={startCamera}>
            <div style={{ fontSize:32, marginBottom:8 }}>📷</div>
            <div style={{ fontWeight:700, color:"#1d4ed8", fontSize:14, marginBottom:4 }}>
              {t("Cliquez pour lancer la caméra du scanner","انقر لتشغيل كاميرا الماسح")}
            </div>
            <div style={{ fontSize:12, color:C.muted }}>{t("Capturez votre CIN ou relevé de Bac","التقط صورة لبطاقة التعريف أو كشف نقاط الباكالوريا")}</div>
            <div style={{ marginTop:8 }}>
              <button
                type="button"
                disabled={isStartingCamera}
                style={{ ...s.btnGhost, padding:"8px 14px", fontSize:12 }}
                onClick={(e)=>{ e.stopPropagation(); fileRef.current?.click(); }}
              >
                {t("Ou choisir un fichier","أو اختر ملفًا")}
              </button>
            </div>
            <input ref={fileRef} type="file" accept="image/*,.pdf" capture="environment" style={{ display:"none" }} onChange={handleFile} />
          </div>
          {isCameraOpen && (
            <div style={{ borderRadius:10, overflow:"hidden", border:`1.5px solid ${C.border}`, background:"#0f172a", marginTop:10 }}>
              <video ref={videoRef} autoPlay playsInline style={{ width:"100%", maxHeight:280, objectFit:"cover", display:"block" }} />
              <div style={{ display:"flex", gap:10, padding:10, justifyContent:"center", background:"#111827" }}>
                <button style={s.btnPrimary} onClick={capturePhoto}>{t("📸 Prendre la photo","📸 التقاط الصورة")}</button>
                <button style={s.btnGhost} onClick={stopCamera}>{t("Annuler","إلغاء")}</button>
              </div>
            </div>
          )}
          {filePreview && (
            <div style={{ borderRadius:10, overflow:"hidden", border:`1.5px solid ${C.border}`, maxHeight:180, display:"flex", alignItems:"center", justifyContent:"center", background:"#f8fafc", marginTop:10 }}>
              {fileType?.startsWith("image")
                ? <img src={filePreview} alt="preview" style={{ maxWidth:"100%", maxHeight:178 }} />
                : <div style={{ padding:16, fontSize:14, color:C.muted }}>📄 {t("PDF prêt pour extraction","PDF جاهز للاستخراج")}</div>
              }
            </div>
          )}
        </>
      )}

      {inputTab === "form" && (
        <div style={s.fieldGrid}>
          {FIELDS.map(f => (
            <div key={f.key} style={s.fGroup}>
              <label style={s.fLabel}>{f.icon} {f.label}</label>
              {f.type === "select"
                ? <select style={{ ...s.fInput(0), ...(fieldErrors[f.key] ? { border:"1.5px solid #ef4444", background:"#fff1f2" } : {}) }} value={formData[f.key]||""} onChange={e=>onFieldChange(f.key, e.target.value)}>
                    <option value="">{t("Sélectionner…","اختر…")}</option>
                    {f.options.map(o=><option key={o} value={o}>{o}</option>)}
                  </select>
                : <input style={{ ...s.fInput(0), ...(fieldErrors[f.key] ? { border:"1.5px solid #ef4444", background:"#fff1f2" } : {}) }} type={f.type} placeholder={f.label}
                    value={formData[f.key]||""} onChange={e=>onFieldChange(f.key, e.target.value)} />
              }
              {fieldErrors[f.key] && <span style={{ color:"#dc2626", fontSize:11 }}>{fieldErrors[f.key]}</span>}
            </div>
          ))}
        </div>
      )}

      <div style={{ display:"flex", gap:10, marginTop:16, flexWrap:"wrap" }}>
        <button style={s.btnPrimary} onClick={extract} disabled={loading}>
          {loading ? (t("⏳ Soumission…","⏳ جاري الإرسال…")) : t("✅ Soumettre","✅ إرسال")}
        </button>
        <button style={s.btnGhost} onClick={()=>{stopCamera();setFormData({});setFieldErrors({});setFP(null);setFB64(null);setError(null);}}>
          {t("Effacer","مسح")}
        </button>
      </div>
      {error && <div style={{ marginTop:10,color:"#b91c1c",fontSize:13,background:"#fee2e2",padding:"9px 13px",borderRadius:8 }}>⚠ {error}</div>}
    </div>
  );

  // ── REVIEW VIEW ──
  const ReviewView = () => (
    <div>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:14 }}>
        <div style={s.sectionLabel}>🤖 {t("Résultats de l'extraction IA","نتائج استخراج الذكاء الاصطناعي")}</div>
        {result?.language_detected && <span style={{ background:"#f1f5f9", color:C.muted, fontSize:11, fontWeight:700, borderRadius:99, padding:"3px 9px" }}>
          {result.language_detected?.toUpperCase()}
        </span>}
      </div>

      {result?.anomalies?.length > 0 && (
        <div style={s.anomalyBox}>
          <span style={{ fontSize:18 }}>⚠️</span>
          <div>
            <div style={{ fontSize:12,fontWeight:700,color:"#92400e",marginBottom:4 }}>{t("Anomalies détectées","شذوذات مكتشفة")}</div>
            {result.anomalies.map((a,i)=><div key={i} style={{ fontSize:13,color:"#78350f" }}>• {a}</div>)}
          </div>
        </div>
      )}

      <div style={{ display:"grid", gridTemplateColumns:isMobile ? "1fr" : "1fr 1fr", gap:"6px 10px", marginBottom:16 }}>
        {FIELDS.map(f => {
          const fd = result?.fields?.[f.key];
          const val = fd?.value;
          const conf = fd?.confidence ?? 0;
          const cc = confColor(conf);
          return (
            <div key={f.key} style={{ display:"flex",alignItems:"center",gap:8,padding:"9px 12px",borderRadius:9,border:`1.5px solid ${cc.border}`,background:cc.bg }}>
              <span style={{ fontSize:14 }}>{f.icon}</span>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:10,color:C.muted,fontWeight:600,textTransform:"uppercase" }}>{f.label}</div>
                <div style={{ fontSize:13,fontWeight:600,color:C.text,marginTop:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>
                  {val!=null ? String(val) : <span style={{ color:"#94a3b8",fontStyle:"italic",fontWeight:400 }}>{t("non trouvé","غير موجود")}</span>}
                </div>
              </div>
              <ConfBadge score={conf} />
            </div>
          );
        })}
      </div>

      {/* Editable overrides */}
      <div style={{ ...s.card, background:"#f8fafc", marginBottom:14 }}>
        <div style={{ ...s.sectionLabel, marginBottom:10 }}>✏️ {t("Corriger / Compléter","تصحيح / إكمال")}</div>
        <div style={s.fieldGrid}>
          {FIELDS.filter(f=>{ const conf=result?.fields?.[f.key]?.confidence||0; return conf<85; }).map(f=>(
            <div key={f.key} style={s.fGroup}>
              <label style={s.fLabel}>{f.icon} {f.label} <ConfBadge score={result?.fields?.[f.key]?.confidence||0} /></label>
              {f.type==="select"
                ? <select style={{ ...s.fInput(result?.fields?.[f.key]?.confidence), ...(fieldErrors[f.key] ? { border:"1.5px solid #ef4444", background:"#fff1f2" } : {}) }} value={formData[f.key]||""} onChange={e=>onFieldChange(f.key, e.target.value)}>
                    <option value="">{t("Sélectionner…","اختر…")}</option>
                    {f.options.map(o=><option key={o} value={o}>{o}</option>)}
                  </select>
                : <input style={{ ...s.fInput(result?.fields?.[f.key]?.confidence), ...(fieldErrors[f.key] ? { border:"1.5px solid #ef4444", background:"#fff1f2" } : {}) }} type={f.type}
                    value={formData[f.key]||""} onChange={e=>onFieldChange(f.key, e.target.value)} />
              }
              {fieldErrors[f.key] && <span style={{ color:"#dc2626", fontSize:11 }}>{fieldErrors[f.key]}</span>}
            </div>
          ))}
        </div>
      </div>

      <div style={{ fontSize:11,color:C.muted,display:"flex",gap:12,marginBottom:14,flexWrap:"wrap" }}>
        {[["green",t("≥85% Fiable","≥85% موثوق")],["amber",t("60-84% Vérifier","60-84% راجع")],["red",t("<60% Saisie manuelle","<60% إدخال يدوي")]].map(([c,l])=>{
          const cc = confColor(c==="green"?90:c==="amber"?70:40);
          return <span key={c} style={{ display:"flex",alignItems:"center",gap:4 }}><span style={{ background:cc.bg,color:cc.txt,borderRadius:99,padding:"1px 7px",fontSize:10,fontWeight:700 }}>{c==="green"?"≥85%":c==="amber"?"60-84%":"<60%"}</span>{l}</span>;
        })}
      </div>

      <div style={{ display:"flex", gap:10 }}>
        <button style={s.btnTeal} onClick={confirm}>✅ {t("Confirmer l'inscription","تأكيد التسجيل")}</button>
        <button style={s.btnGhost} onClick={()=>setStep(1)}>← {t("Retour","رجوع")}</button>
      </div>
    </div>
  );

  // ── SIDEBAR ÉTUDIANT ──
  const Sidebar = () => (
    <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
      <div style={s.card}>
        <div style={s.sectionLabel}>🎓 {t("Espace étudiant","مساحة الطالب")}</div>
        <div style={{ marginBottom:12, padding:"10px 12px", borderRadius:10, background:"#f8fafc", border:`1px solid ${C.border}` }}>
          <div style={{ fontSize:11, color:C.muted, marginBottom:2 }}>{t("Statut du dossier","حالة الملف")}</div>
          <div style={{ fontSize:14, fontWeight:700, color:C.blue }}>{studentStatus}</div>
        </div>

        <div style={{ marginBottom:12 }}>
          <div style={{ display:"flex",justifyContent:"space-between",fontSize:12,marginBottom:4 }}>
            <span style={{ color:C.muted }}>{t("Complétude du formulaire","اكتمال الاستمارة")}</span>
            <span style={{ fontWeight:700 }}>{completedFields}/{requiredKeys.length}</span>
          </div>
          <div style={{ height:7,background:"#f1f5f9",borderRadius:99 }}>
            <div style={{ width:`${completionRate}%`,height:"100%",background:"#1e3a8a",borderRadius:99,transition:"width .5s" }} />
          </div>
        </div>

        <div style={s.sectionLabel}>🧾 {t("Pièces du dossier","وثائق الملف")}</div>
        {studentPieces.map((piece) => (
          <div key={piece.id} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", fontSize:12, marginBottom:8 }}>
            <span style={{ color:C.muted }}>{piece.label}</span>
            <span style={{ fontWeight:700, color:piece.done ? "#16a34a" : "#b45309" }}>
              {piece.done ? t("OK","جاهز") : t("Manquant","ناقص")}
            </span>
          </div>
        ))}
      </div>

      <div style={{ ...s.card, background:"#f0f9ff" }}>
        <div style={s.sectionLabel}>🚀 {t("Actions rapides","إجراءات سريعة")}</div>
        <div style={{ display:"grid", gap:8 }}>
          <button style={{ ...s.btnGhost, width:"100%", textAlign:"left" }} onClick={() => setInputTab("scan")}>
            {t("Ouvrir le scanner","فتح الماسح")}
          </button>
          <button style={{ ...s.btnGhost, width:"100%", textAlign:"left" }} onClick={() => setInputTab("form")}>
            {t("Compléter le formulaire","إكمال الاستمارة")}
          </button>
          <button style={{ ...s.btnGhost, width:"100%", textAlign:"left" }} onClick={() => setStep(2)} disabled={!result && completedFields < 3}>
            {t("Aller à la vérification","الانتقال إلى المراجعة")}
          </button>
        </div>
        <div style={{ marginTop:10, fontSize:12, color:C.muted }}>
          {t("Pièces prêtes","الوثائق الجاهزة")}: <strong>{completedPieces}/3</strong>
        </div>
      </div>
    </div>
  );

  // ── LAYOUT ──
  return (
    <div style={s.root}>
      <div style={s.shell}>
        {/* HERO */}
        <div style={s.hero}>
          <div style={s.heroPattern} />
          <div style={s.heroRow}>
            <div style={s.logoWrap}>
              <div style={s.logoCircle}>
                <img src={UNIVERSITY_LOGO} alt="Université de Carthage" style={{ width:"100%", height:"100%", objectFit:"contain" }} />
              </div>
              <div>
                <p style={s.heroTitle}>UCAR · {t("Portail d'Inscription","بوابة التسجيل")}</p>
                <p style={s.heroSub}>{t("Université de Carthage — Hack4UCAR 2025","جامعة قرطاج — Hack4UCAR 2025")}</p>
              </div>
            </div>
            <div />
          </div>
        </div>

        {/* STUDENT STRIP */}
        <div style={s.kpiStrip}>
          {[
            { label:t("Statut dossier","حالة الملف"), val:studentStatus, color:"#1e3a8a" },
            { label:t("Formulaire","الاستمارة"), val:`${completionRate}%`, color:C.teal },
            { label:t("Pièces prêtes","وثائق جاهزة"), val:`${completedPieces}/3`, color:"#d97706" },
          ].map(k=>(
            <div key={k.label} style={s.kpiCard(k.color)}>
              <div style={{ ...s.kpiNum(k.color), fontSize:typeof k.val === "string" && k.val.length > 14 ? 18 : s.kpiNum(k.color).fontSize }}>{k.val}</div>
              <div style={s.kpiLbl}>{k.label}</div>
            </div>
          ))}
        </div>

        {/* MAIN GRID */}
        <div style={{ display:"grid", gridTemplateColumns:isMobile ? "1fr" : "1fr 280px", gap:20 }}>
          <div>
            {/* stepper */}
            {mode && <Stepper />}

            {/* content */}
            <div style={s.card}>
              {!mode && HomeView()}
              {mode && step === 1 && (
                <>
                  <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:16 }}>
                    <button style={{ ...s.btnGhost, padding:"6px 14px", fontSize:13 }} onClick={fullReset}>← {t("Retour","رجوع")}</button>
                    <span style={{ fontWeight:700, color:C.blue, fontSize:15 }}>
                      {mode==="new" ? t("🎓 Nouveau Bachelier","🎓 خريج جديد") : t("📚 Réinscription","📚 إعادة التسجيل")}
                    </span>
                  </div>
                  {InputView()}
                </>
              )}
              {mode && step === 2 && ReviewView()}
            </div>
          </div>
          {Sidebar()}
        </div>
      </div>
    </div>
  );
}
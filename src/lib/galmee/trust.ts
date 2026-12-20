/**
 * Galmee trust page: the questions owners ask about their data, answered in am/om/en.
 *
 * Rule: a sentence is shown only when the feature it describes has shipped in this app.
 * Each sentence names the feature it depends on; the app passes a claims checklist
 * (feature -> live + evidence) and anything not live is left out, never softened.
 * Copy this file unchanged into any Galmee app; the checklist lives in the app.
 */

export type TrustLang = "am" | "om" | "en";

export type TrustFeature =
  | "tenant_isolation"
  | "staff_logins"
  | "ledger_no_edit"
  | "ledger_no_delete"
  | "server_copy"
  | "sign_out_everywhere"
  | "offline_queue"
  | "nightly_backups"
  | "restore_drills"
  | "csv_export"
  | "deletion_on_request"
  | "message_caps"
  | "no_custody"
  | "disclosure"
  | "monday_numbers";

export const TRUST_FEATURES: readonly TrustFeature[] = [
  "tenant_isolation",
  "staff_logins",
  "ledger_no_edit",
  "ledger_no_delete",
  "server_copy",
  "sign_out_everywhere",
  "offline_queue",
  "nightly_backups",
  "restore_drills",
  "csv_export",
  "deletion_on_request",
  "message_caps",
  "no_custody",
  "disclosure",
  "monday_numbers",
];

/**
 * One row of an app's claims checklist: is the feature live here, and what proves it.
 * `text` replaces the kit's sentence for this feature when the app's words differ
 * (e.g. a school queues fee payments, not sales); give all three languages.
 */
export type TrustClaim = { live: boolean; evidence: string; text?: Record<TrustLang, string> };
export type TrustChecklist = Record<TrustFeature, TrustClaim>;

type Text = Record<TrustLang, string>;
type Sentence = { feature: TrustFeature; text: Text };
export type TrustSectionDef = { id: string; question: Text; sentences: readonly Sentence[] };

export const TRUST_SECTIONS: readonly TrustSectionDef[] = [
  {
    id: "owner",
    question: {
      en: "Whose data is it?",
      am: "መረጃው የማን ነው?",
      om: "Odeeffannoon kan eenyuu ti?",
    },
    sentences: [
      {
        feature: "tenant_isolation",
        text: {
          en: "Yours. Your book belongs to your business. Galmee never shows it to another business.",
          am: "የእርስዎ ነው። መዝገብዎ የንግድዎ ነው። ገልሜ ለሌላ ንግድ በፍጹም አያሳይም።",
          om: "Kan keessanii ti. Galmeen keessan kan daldala keessanii ti. Galmee daldala biraatti gonkumaa hin agarsiisu.",
        },
      },
    ],
  },
  {
    id: "who",
    question: { en: "Who can see it?", am: "ማን ማየት ይችላል?", om: "Eenyutu arguu danda'a?" },
    sentences: [
      {
        feature: "staff_logins",
        text: {
          en: "You, and the staff you invite. Each person has their own login, and you choose what each one may do.",
          am: "እርስዎ እና እርስዎ የጋበዟቸው ሠራተኞች። እያንዳንዱ ሰው የራሱ መግቢያ አለው፤ ማን ምን ማድረግ እንደሚችል እርስዎ ይወስናሉ።",
          om: "Isin, fi hojjettoota isin affeertan. Namni hundi seensa mataa isaa qaba; eenyu maal gochuu akka danda'u isintu murteessa.",
        },
      },
    ],
  },
  {
    id: "history",
    question: { en: "Can history be changed?", am: "ያለፈ መዝገብ ሊቀየር ይችላል?", om: "Seenaan jijjiiramuu danda'aa?" },
    sentences: [
      {
        feature: "ledger_no_edit",
        text: {
          en: "No. A saved sale or payment cannot be edited, not by staff and not by the owner. A mistake is fixed with a new entry that stays visible.",
          am: "አይቻልም። የተመዘገበ ሽያጭ ወይም ክፍያ በሠራተኛም በባለቤትም ሊስተካከል አይችልም። ስህተት የሚታረመው በሚታይ አዲስ መዝገብ ነው።",
          om: "Hin danda'amu. Gurgurtaan ykn kaffaltiin galmaa'e hojjetaanis abbaan qabeenyaas sirreessuu hin danda'u. Dogoggorri galmee haaraa mul'atuun sirreeffama.",
        },
      },
      {
        feature: "ledger_no_delete",
        text: {
          en: "Saved sales and payments cannot be deleted either.",
          am: "የተመዘገቡ ሽያጮችና ክፍያዎች ሊሰረዙም አይችሉም።",
          om: "Gurgurtaa fi kaffaltii galmaa'an haquunis hin danda'amu.",
        },
      },
    ],
  },
  {
    id: "phone",
    question: { en: "What if my phone is lost?", am: "ስልኬ ቢጠፋስ?", om: "Bilbilli koo yoo bade hoo?" },
    sentences: [
      {
        feature: "server_copy",
        text: {
          en: "Your records are kept on the server, not only on the phone. Sign in on another phone and they are there.",
          am: "መዝገቦችዎ በስልኩ ላይ ብቻ ሳይሆን በሰርቨሩ ላይ ይቀመጣሉ። በሌላ ስልክ ሲገቡ ያገኟቸዋል።",
          om: "Galmeen keessan bilbila qofa irratti osoo hin taane sarvarii irratti kuufama. Bilbila biraatiin yoo seentan ni argattu.",
        },
      },
      {
        feature: "sign_out_everywhere",
        text: {
          en: "From any other login you can sign the lost phone out at once.",
          am: "ከሌላ መግቢያ የጠፋውን ስልክ ወዲያውኑ ማስወጣት ይችላሉ።",
          om: "Seensa biraa irraa bilbila bade battalumatti baasuu dandeessu.",
        },
      },
    ],
  },
  {
    id: "offline",
    question: {
      en: "What if the power or network goes down?",
      am: "መብራት ወይም ኔትወርክ ቢጠፋስ?",
      om: "Ibsaan ykn neetworkiin yoo bade hoo?",
    },
    sentences: [
      {
        feature: "offline_queue",
        text: {
          en: "You keep selling. Sales are saved on the phone and sent when the network is back, each one only once.",
          am: "መሸጥዎን ይቀጥላሉ። ሽያጮች በስልኩ ላይ ተቀምጠው ኔትወርክ ሲመለስ ይላካሉ፤ እያንዳንዱ አንድ ጊዜ ብቻ።",
          om: "Gurgurtaa itti fuftu. Gurgurtaan bilbila irratti kuufamee yeroo neetworkiin deebi'u ergama; tokkoon tokkoon isaa al tokko qofa.",
        },
      },
    ],
  },
  {
    id: "backup",
    question: { en: "Is it backed up?", am: "ምትኬ አለው?", om: "Kuusaan dabalataa (backup) jiraa?" },
    sentences: [
      {
        feature: "nightly_backups",
        text: {
          en: "Every night, in two separate places.",
          am: "በየሌሊቱ፣ በሁለት የተለያዩ ቦታዎች።",
          om: "Halkan halkan, bakka adda addaa lama keessatti.",
        },
      },
      {
        feature: "restore_drills",
        text: {
          en: "Every month we practise bringing a copy back, so we know it works.",
          am: "እንደሚሠራ እንድናውቅ በየወሩ ቅጂውን የመመለስ ልምምድ እናደርጋለን።",
          om: "Akka hojjetu beekuuf ji'a ji'aan garagalcha deebisuu ni shaakalla.",
        },
      },
    ],
  },
  {
    id: "leave",
    question: { en: "Can I leave?", am: "መልቀቅ እችላለሁ?", om: "Dhiisuu nan danda'aa?" },
    sentences: [
      {
        feature: "csv_export",
        text: {
          en: "Yes, with your data. The owner can download the whole book as a file at any time.",
          am: "አዎ፣ ከመረጃዎ ጋር። ባለቤቱ ሙሉ መዝገቡን በማንኛውም ጊዜ እንደ ፋይል ማውረድ ይችላል።",
          om: "Eeyyee, odeeffannoo keessan wajjin. Abbaan qabeenyaa galmee guutuu yeroo barbaadetti akka faayilaatti buufachuu danda'a.",
        },
      },
      {
        feature: "deletion_on_request",
        text: {
          en: "If you ask, we delete your business and its records completely.",
          am: "ከጠየቁ ንግድዎንና መዝገቦቹን ሙሉ በሙሉ እንሰርዛለን።",
          om: "Yoo gaafattan, daldala keessanii fi galmee isaa guutumaan guutuutti ni haqna.",
        },
      },
    ],
  },
  {
    id: "never",
    question: { en: "What Galmee never does", am: "ገልሜ በፍጹም የማያደርገው", om: "Wanta Galmee gonkumaa hin goone" },
    sentences: [
      {
        feature: "tenant_isolation",
        text: {
          en: "Galmee never sells your data and never shows your figures to anyone outside your business.",
          am: "ገልሜ መረጃዎን በፍጹም አይሸጥም፤ አሃዞችዎንም ከንግድዎ ውጭ ላለ ማንም አያሳይም።",
          om: "Galmee odeeffannoo keessan gonkumaa hin gurguru; lakkoofsa keessanis nama daldala keessaniin alaa kamiifuu hin agarsiisu.",
        },
      },
      {
        feature: "no_custody",
        text: {
          en: "Galmee never holds your money. Payments go straight between you and your customer.",
          am: "ገልሜ ገንዘብዎን በፍጹም አይይዝም። ክፍያ በቀጥታ በእርስዎና በደንበኛዎ መካከል ይሄዳል።",
          om: "Galmee maallaqa keessan gonkumaa hin qabatu. Kaffaltiin kallattiin isinii fi maamila keessan gidduu deema.",
        },
      },
      {
        feature: "message_caps",
        text: {
          en: "Messages go out only within a daily limit for each business.",
          am: "መልእክቶች የሚላኩት ለእያንዳንዱ ንግድ በተወሰነ የዕለት ገደብ ውስጥ ብቻ ነው።",
          om: "Ergaaleen daldala tokkoof daangaa guyyaa keessatti qofa ergamu.",
        },
      },
    ],
  },
  {
    id: "report",
    question: { en: "Found a problem?", am: "ችግር አገኙ?", om: "Rakkoo argattanii?" },
    sentences: [
      {
        feature: "disclosure",
        text: {
          en: "Tell us at the address below. We answer within 72 hours, we fix it before we talk about it, and we thank the person who found it. No legal threats against honest reports.",
          am: "ከታች ባለው አድራሻ ይንገሩን። በ72 ሰዓት ውስጥ እንመልሳለን፣ ከመናገራችን በፊት እናስተካክላለን፣ ያገኘውንም ሰው እናመሰግናለን። በቅን ልቦና ሪፖርት ባደረገ ሰው ላይ የሕግ ዛቻ የለም።",
          om: "Teessoo armaan gadiitiin nutti himaa. Sa'aatii 72 keessatti deebii kennina, osoo hin dubbatin dura ni sirreessina, nama argates ni galateeffanna. Gabaasa amanamaa irratti doorsisni seeraa hin jiru.",
        },
      },
    ],
  },
  {
    id: "numbers",
    question: { en: "Is it working?", am: "እየሠራ ነው?", om: "Hojjechaa jiraa?" },
    sentences: [
      {
        feature: "monday_numbers",
        text: {
          en: "Every Monday we publish five numbers: uptime, message delivery, test streak, backup streak and the last restore drill.",
          am: "በየሰኞው አምስት ቁጥሮችን እናወጣለን፦ የሥራ ጊዜ፣ የመልእክት መድረስ፣ የሙከራ ተከታታይነት፣ የምትኬ ተከታታይነት እና የመጨረሻው የመመለስ ልምምድ።",
          om: "Wiixata hundaa lakkoofsota shan ni maxxansina: yeroo hojii, ga'iinsa ergaa, walitti fufiinsa qormaataa, walitti fufiinsa kuusaa fi shaakala deebisuu isa dhumaa.",
        },
      },
    ],
  },
];

export function trustLang(lang: string): TrustLang {
  return lang === "am" || lang === "om" ? lang : "en";
}

export type TrustSection = { id: string; question: string; answer: string[] };

/** The sections to show: only sentences whose feature is live; a section with nothing live is left out. */
export function trustSections(lang: string, checklist: TrustChecklist): TrustSection[] {
  const l = trustLang(lang);
  return TRUST_SECTIONS.flatMap((section) => {
    const answer = section.sentences.filter((s) => checklist[s.feature]?.live === true).map((s) => (checklist[s.feature]?.text ?? s.text)[l]);
    return answer.length ? [{ id: section.id, question: section.question[l], answer }] : [];
  });
}

/** Features some sentence depends on but which are not live yet: the page's honest "not yet" list for the dev log. */
export function pendingFeatures(checklist: TrustChecklist): TrustFeature[] {
  const used = new Set(TRUST_SECTIONS.flatMap((s) => s.sentences.map((x) => x.feature)));
  return TRUST_FEATURES.filter((f) => used.has(f) && checklist[f]?.live !== true);
}

/** Problems with a checklist: a live claim with no evidence named. */
export function checklistProblems(checklist: TrustChecklist): string[] {
  return TRUST_FEATURES.flatMap((f) => {
    const c = checklist[f];
    if (!c) return [`${f}: missing from the checklist`];
    if (c.live && !c.evidence.trim()) return [`${f}: live but no evidence`];
    return [];
  });
}

export const TRUST_STRINGS: Record<
  TrustLang,
  { title: string; intro: string; contact: string; contactBody: string; link: string }
> = {
  en: {
    title: "Your data and Galmee",
    intro: "Plain answers to the questions owners ask. We only write here what already works in this app.",
    contact: "Report a security problem",
    contactBody: "Email",
    link: "Your data and Galmee",
  },
  am: {
    title: "የእርስዎ መረጃ እና ገልሜ",
    intro: "ባለቤቶች ለሚጠይቋቸው ጥያቄዎች ግልጽ መልሶች። እዚህ የምንጽፈው በዚህ መተግበሪያ ውስጥ አሁን የሚሠራውን ብቻ ነው።",
    contact: "የደህንነት ችግር ሪፖርት ያድርጉ",
    contactBody: "ኢሜይል",
    link: "የእርስዎ መረጃ እና ገልሜ",
  },
  om: {
    title: "Odeeffannoo keessan fi Galmee",
    intro: "Gaaffilee abbootiin qabeenyaa gaafataniif deebii ifaa. As kan barreessinu wanta appii kana keessatti amma hojjetu qofa.",
    contact: "Rakkoo nageenyaa gabaasaa",
    contactBody: "Imeelii",
    link: "Odeeffannoo keessan fi Galmee",
  },
};

export type SecurityTxtInput = {
  contact: string;
  canonical: string;
  policy: string;
  now: Date;
  /** Days until Expires; RFC 9116 asks for less than a year. */
  validDays?: number;
};

/** RFC 9116 security.txt. Expires is always in the future because it is computed per request. */
export function securityTxt({ contact, canonical, policy, now, validDays = 180 }: SecurityTxtInput): string {
  const days = Math.min(Math.max(validDays, 1), 364);
  const expires = new Date(now.getTime() + days * 86_400_000);
  expires.setUTCHours(0, 0, 0, 0);
  const contactUri = contact.includes(":") ? contact : `mailto:${contact}`;
  return [
    `Contact: ${contactUri}`,
    `Expires: ${expires.toISOString().replace(".000Z", "Z")}`,
    `Preferred-Languages: en, am, om`,
    `Canonical: ${canonical}`,
    `Policy: ${policy}`,
    "",
  ].join("\n");
}

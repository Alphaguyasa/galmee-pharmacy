/**
 * The one-page pitch for each trade Galmee sells first, in Amharic and Afaan Oromo:
 * headline, the owner's problem, what the notebook cannot do, what Galmee does, price, the 10-minute offer.
 * One source for the printed A5 sheet (`pitch-sheet.tsx`) and, later, the landing pages.
 * The price comes from `pricing.ts`, never from the text, so paper and site always agree.
 */
import { normalizeReferralCode } from "./referral";
import { formatBirr, GALMEE_PRICES } from "./pricing";

export type PitchLang = "am" | "om";
export type PitchTrade = "wholesale" | "pharmacy" | "school" | "garage";
type PitchText = { headline: string; intro: string; groups: { title: string; items: string[] }[]; price: string; close: string };

export const PITCH_TRADES: readonly PitchTrade[] = ["wholesale", "pharmacy", "school", "garage"];

const PITCH: Record<PitchTrade, Record<PitchLang, PitchText>> = {
  "wholesale": {
    "am": {
      "headline": "ገልሜ ጅምላ — የዱቤ ደብተርዎ፣ በስልክዎ ላይ።",
      "intro": "ዛሬ ማን ስንት ብር ይበድርዎታል? ከመቼ ጀምሮ? መልሱ ደብተር ውስጥ ከሆነ፣ ገንዘብዎ አደጋ ላይ ነው።",
      "groups": [
        {
          "title": "ደብተር",
          "items": [
            "ባለቤቱ ብቻ ያነበዋል፤ ሲጠፋ ወይም ሲቃጠል ዱቤው አብሮ ይጠፋል።",
            "«ይህን አልበደርኩም» የሚለውን ክርክር አያሸንፍም።",
            "ማስታወሻ አይልክም፤ ደንበኛ በራሱ አይከፍልም።"
          ]
        },
        {
          "title": "ገልሜ",
          "items": [
            "ጠቅላላ ዱቤና የእያንዳንዱ ደንበኛ ሂሳብ — ከመቼ ጀምሮ እንደሆነ ጭምር — በሁለት ሰከንድ።",
            "ለእያንዳንዱ ሽያጭና ክፍያ የታተመ ደረሰኝ፤ ሙሉ መግለጫ በደንበኛው ፊት። ክርክር ያበቃል።",
            "መብራትና ኢንተርኔት ሲጠፋ መሸጥ አያቆምም።"
          ]
        }
      ],
      "price": "ዋጋ: በወር {price} ብር — ከአንድ የተረሳ ዱቤ በታች። ዓመት ሲከፍሉ 10 ወር ብቻ።",
      "close": "10 ደቂቃ ይስጡን — የዛሬውን ደብተርዎን በስልክዎ ላይ እናስቀምጠዋለን፤ የመጀመሪያው ደረሰኝ በስምዎ ታትሞ ይወጣል።"
    },
    "om": {
      "headline": "Galmee Jumlaa — galmeen idaa kee, bilbila kee irra.",
      "intro": "Har'a eenyutu qarshii hangam sitti liqeeffate? Yoom irraa eegalee? Deebiin galmee waraqaa keessa yoo ta'e, qarshiin kee balaa irra jira.",
      "groups": [
        {
          "title": "Galmeen waraqaa",
          "items": [
            "Abbaa qofatu dubbisa; yoo bade yookiin gubate, idaan waliin bada.",
            "Falmii «ani kana hin liqeeffanne» jedhu hin mo'atu.",
            "Yaadachiisa hin ergu; maamilli ofumaan hin kaffalu."
          ]
        },
        {
          "title": "Galmee",
          "items": [
            "Idaa waliigalaa fi herrega maamila tokkoo tokkoo — yoom irraa akka eegale dabalatee — sekondii lama keessatti.",
            "Gurgurtaa fi kaffaltii hundaaf nagahee maxxanfame; ibsa guutuu fuula maamilaa duratti. Falmiin ni dhumata.",
            "Ibsaa fi interneetiin yoo badan, gurgurtaan hin dhaabatu."
          ]
        }
      ],
      "price": "Gatii: ji'atti qarshii {price} — idaa dagatame tokko gadi. Waggaa yoo kaffaltan, ji'a 10 qofa.",
      "close": "Daqiiqaa 10 nuuf kennaa — galmee kee har'aa bilbila kee irra keenya; nagaheen jalqabaa maqaa keetiin maxxanfamee baha."
    }
  },
  "pharmacy": {
    "am": {
      "headline": "ገልሜ ፋርማሲ — የሚያልፍበት መድኃኒት ሳይታወቅ አይሙት።",
      "intro": "ፋርማሲ ሁለት ጊዜ ይከስራል: መደርደሪያ ላይ ጊዜው ያለፈበት መድኃኒት፣ እና ማታ ከሽያጭ ጋር የማይመሳሰል ገንዘብ።",
      "groups": [
        {
          "title": "ገልሜ",
          "items": [
            "የማብቂያ ሰሌዳ: እያንዳንዱ ባች በኢትዮጵያ ቀን፣ «ስንት ቀን ቀረው» ምልክት ጋር። ከ60 ቀን በፊት ያስጠነቅቃል — ይሸጡታል፣ ይቀይሩታል፣ አይከስሩም።",
            "የቀን ዝጊያ: ጥሬ ገንዘብ፣ ቴሌብር፣ ዱቤ — የተቆጠረው ከተመዘገበው ጋር። ጉድለት ወዲያው ይታያል።",
            "ፈጣን ሽያጭ በአንድ አውራ ጣት — ወረፋው አይቆምም፤ መብራት ሲጠፋም ይሰራል።",
            "ደረሰኝ በአማርኛ ታትሞ፤ የዱቤ ደብተርም አብሮ።"
          ]
        }
      ],
      "price": "ዋጋ: በወር {price} ብር — ጊዜው ካለፈበት አንድ ሳጥን አሞክሲሲሊን ያነሰ።",
      "close": "10 ደቂቃ ይስጡን — የዛሬውን ክምችትዎን እናስገባለን፤ የመጀመሪያው ደረሰኝ በፋርማሲዎ ስም ይታተማል።"
    },
    "om": {
      "headline": "Galmee Faarmaasii — qorichi yeroon isaa darbu utuu hin beekamin hin du'in.",
      "intro": "Faarmaasiin yeroo lama kasaara: qoricha yeroon itti darbe tarree irra jiruu fi qarshii galgalaa kan gurgurtaa wajjin wal hin simne.",
      "groups": [
        {
          "title": "Galmee",
          "items": [
            "Gabatee yeroo-dhumaa: baachiin hundi guyyaa Itoophiyaatiin, mallattoo «guyyaan hangam hafe» wajjin. Guyyaa 60 dura si akeekkachiisa — ni gurgurta, ni jijjiirta, hin kasaartu.",
            "Cufiinsa guyyaa: maallaqa harkaa, Telebirr, idaa — kan lakkaa'ame kan galmaa'e wajjin. Hir'inni battalumatti mul'ata.",
            "Gurgurtaa saffisaa quba tokkoon — hiriirri hin dhaabatu; ibsaan yoo bades ni hojjeta.",
            "Nagaheen afaan keetiin maxxanfama; galmeen idaas waliin jira."
          ]
        }
      ],
      "price": "Gatii: ji'atti qarshii {price} — saanduqa qorichaa tokko kan yeroon darbe gadi.",
      "close": "Daqiiqaa 10 nuuf kennaa — kuusaa kee har'aa ni galchina; nagaheen jalqabaa maqaa faarmaasii keetiin maxxanfama."
    }
  },
  "school": {
    "am": {
      "headline": "ገልሜ ትምህርት ቤት — «በዚህ ወር ያልከፈለ ማን ነው?» — በአንድ እይታ።",
      "intro": "የወር መጀመሪያ: መስኮቱ ሙሉ ወላጅ፣ ደብተሩ ሙሉ ያልተከፈለ ሂሳብ። ጸሐፊው ሳምንቱን በደረሰኝ መጻፍ ያሳልፋል፤ ዳይሬክተሩ ማን እንደቀረ በእርግጠኝነት አያውቅም።",
      "groups": [
        {
          "title": "ገልሜ",
          "items": [
            "ክፍያ በሰከንዶች: ክፍያ ተቀበሉ → ተከታታይ ቁጥር ያለው ደረሰኝ በአማርኛ ታትሞ ይወጣል።",
            "«ያልከፈለ ማን ነው» ሰሌዳ በክፍል — የዳይሬክተሩ የየቀኑ ጥያቄ፣ በሁለት ሰከንድ።",
            "የወር ክፍያ ማዘዣ ለ400 ተማሪ በአንድ ንክኪ፤ የኢትዮጵያ ወርና ተርም እንደ ትምህርት ቤቱ አቆጣጠር።",
            "ለወላጅ SMS: «ክፍያ ደርሷል» — ወረፋው ይቀንሳል፣ መተማመን ይጨምራል።"
          ]
        }
      ],
      "price": "ዋጋ: በወር {price} ብር (እስከ 300 ተማሪ) — ከአንድ የጠፋ ደረሰኝ ክርክር ያነሰ። ዓመት ሲከፍሉ 10 ወር።",
      "close": "10 ደቂቃ ይስጡን — አንድ ክፍል እናስገባለን፤ የመጀመሪያው ደረሰኝ በትምህርት ቤቱ ስም ታትሞ ይወጣል።"
    },
    "om": {
      "headline": "Galmee Mana Barumsaa — «Ji'a kana eenyutu hin kaffalle?» — ilaalcha tokkoon.",
      "intro": "Jalqaba ji'aa: foddaan maatiidhaan guutuu, galmeen herrega hin kaffalamneen guutuu. Barreessaan torban guutuu nagahee barreessa; daarektarri eenyutu akka hafe hin beeku.",
      "groups": [
        {
          "title": "Galmee",
          "items": [
            "Kaffaltii sekondii keessatti: kaffaltii fuudhi → nagaheen lakkoofsa walitti aanu qabu afaan keetiin maxxanfamee baha.",
            "Gabateen «eenyutu hin kaffalle» kutaa kutaadhaan — gaaffii guyyaa hundaa daarektaraa, sekondii lama keessatti.",
            "Ajaja kaffaltii ji'aa barattoota 400f tuqaa tokkoon; ji'a Itoophiyaa fi teermiin akka lakkoofsa mana barumsichaa.",
            "SMS maatiif: «kaffaltiin ga'eera» — hiriirri ni hir'ata, amantaan ni dabala."
          ]
        }
      ],
      "price": "Gatii: ji'atti qarshii {price} (hanga barattoota 300). Waggaa yoo kaffaltan, ji'a 10 qofa.",
      "close": "Daqiiqaa 10 nuuf kennaa — kutaa tokko ni galchina; nagaheen jalqabaa maqaa mana barumsichaatiin maxxanfamee baha."
    }
  },
  "garage": {
    "am": {
      "headline": "ገልሜ ጋራዥ — መኪናው ከመውጣቱ በፊት፣ ገንዘቡ ይግባ።",
      "intro": "የጋራዥ ደብተር: የግሪስ አሻራ ያለበት የሥራ መዝገብ፣ እና «የሚሰበሰብ» የሚባል ግን የማይሰበሰብ አምድ። መኪናው ይወጣል — ገንዘቡ ይቀራል።",
      "groups": [
        {
          "title": "ገልሜ",
          "items": [
            "ታርጋ ይጻፉ → የመኪናው ሙሉ ታሪክ። ተደጋጋሚ መኪና = ተደጋጋሚ ገቢ።",
            "የሥራ ካርድ: ዕቃና የሥራ ዋጋ እየተሠራ ሲሄድ ይመዘገባል — የተረሳ መስመር የለም።",
            "ያልተከፈለ ሰሌዳ: ማን፣ የትኛው ሥራ፣ ስንት፣ ከመቼ ጀምሮ።",
            "ኢንቮይስ ታትሞ ከቁልፉ ጋር ይሰጣል፤ ከመጠን በላይ መክፈል ሲስተሙ ራሱ ይከለክላል።"
          ]
        }
      ],
      "price": "ዋጋ: በወር {price} ብር — ከአንድ የተረሳ የዕቃ መስመር ያነሰ።",
      "close": "10 ደቂቃ ይስጡን — የዛሬዎቹን ክፍት ሥራዎች እናስገባለን፤ የመጀመሪያው ኢንቮይስ በጋራዥዎ ስም ይታተማል።"
    },
    "om": {
      "headline": "Galmee Gaaraajii — konkolaataan utuu hin ba'in, qarshiin haa galu.",
      "intro": "Galmeen gaaraajii: galmee hojii ashaaraa zayitaa qabuu fi tarree «kan sassaabamu» jedhamu garuu hin sassaabamne. Konkolaataan ni ba'a — qarshiin ni hafa.",
      "groups": [
        {
          "title": "Galmee",
          "items": [
            "Gabatee lakkoofsaa barreessi → seenaa konkolaatichaa guutuu. Konkolaataan deddeebi'u = galii deddeebi'u.",
            "Kaardii hojii: meeshaa fi gatiin hojii yeruma hojjetamu galmaa'a — sararri irraanfatame hin jiru.",
            "Gabatee hin kaffalamne: eenyu, hojii kam, hangam, yoom irraa.",
            "Invooyisiin maxxanfamee furtuu wajjin kennama; kaffaltii dachaa sirnichi ofumaan dhorka."
          ]
        }
      ],
      "price": "Gatii: ji'atti qarshii {price} — sarara meeshaa irraanfatame tokko gadi.",
      "close": "Daqiiqaa 10 nuuf kennaa — hojiiwwan banaa har'aa ni galchina; invooyisiin jalqabaa maqaa gaaraajii keetiin maxxanfama."
    }
  }
};

const CODE_LINE: Record<PitchLang, (code: string) => string> = {
  am: (c) => `በኮድ ${c} ሲመዘገቡ የመጀመሪያው ወር ነፃ ነው።`,
  om: (c) => `Koodii ${c} fayyadamuun yoo galmooftan, ji'i jalqabaa bilisa.`,
};

export type PitchSheetModel = PitchText & { lang: PitchLang; trade: PitchTrade; codeLine: string | null };

/**
 * The sheet's content for a trade and language (English asks get Amharic: the sheet is for owners at the counter),
 * with the business's referral code line when a valid code is given.
 */
export function pitchSheet(trade: PitchTrade, lang: string, code?: string | null): PitchSheetModel {
  const l: PitchLang = lang === "om" ? "om" : "am";
  const p = PITCH[trade][l];
  const c = code ? normalizeReferralCode(code) : null;
  return {
    ...p,
    groups: p.groups.map((g) => ({ title: g.title, items: [...g.items] })),
    price: p.price.replace("{price}", formatBirr(GALMEE_PRICES[trade].basic)),
    lang: l,
    trade,
    codeLine: c ? CODE_LINE[l](c) : null,
  };
}

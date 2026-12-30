# Progresi i BuildMaster

Përditësuar më 30 dhjetor 2026.

**Vendimi për versionin aktual** — Mund të përgatitet një build i brendshëm për testuesit. Publikimi në dyqane mbetet në pritje të provave në pajisje, konfigurimit të shpërndarjes dhe përfundimit të privatësisë.

## Në aplikacion

Gjashtë funksionet e versionit të provës janë në kod. Shih [aktivizimin dhe skenarët e testimit](PROVA-MOBILE.md). Migrimi i 30 dhjetorit dhe dy funksionet Edge kërkojnë instalim në mjedisin e provës.

- Draftet pa internet me fotografi, të enkriptuara në telefon dhe të ndara sipas llogarisë e projektit. Dërgimi është manual.
- Pasqyra financiare me grafikë për projektet e lejuara, pa demo. Arkivimi dhe rikthimi i projekteve të përfunduara nga administratori.
- Raportet PDF javore e mujore, regjistrimi i telefonit për njoftime dhe fshirja e llogarisë me konfirmim e transferim të pronësisë kur ka ekip aktiv.

- Hyrja, regjistrimi, rikthimi i fjalëkalimit dhe ruajtja e sesionit me Supabase
  Auth.
- Lista e projekteve me gjendje ngarkimi/gabimi, rifreskim, progres, status,
  buxhet dhe total shpenzimesh sipas rolit.
- Krijimi i kompanisë, pranimi i ftesës dhe caktimi i roleve të projektit.
- Ndryshimi i hollësive të projektit sipas rolit. Raportet ditore përfshijnë përshkrimin e punës, progresin, problemet dhe deri në pesë fotografi. Kur administratori e kërkon, autori shton vendndodhjen gjatë raportimit.
- Regjistër shpenzimesh me përfitues, arsye, kategori, tregues të shpenzimit
  të paplanifikuar, foto JPG të faturës dhe vendim miratimi/refuzimi.

## Kontrollet lokale

Më 30 dhjetor 2026, me Node 24.24.0, kaluan kontrolli i tipeve, lint-i, 47 nga 47 teste dhe paketimi Hermes për të dyja platformat. Expo Doctor kaloi 20 nga 20 kontrolle. Eksporti web dhe kontrolli me Deno i dy funksioneve të reja kaluan veçmas. Nuk është krijuar APK ose IPA e nënshkruar dhe nuk është kryer provë në telefon gjatë këtij kontrolli.

- `npm run check:mobile` kontrollon TypeScript, ESLint, testet e logjikës dhe migrimeve, si dhe eksportin Hermes për Android e iOS. Përdor Node 24 LTS. Testet simulojnë Auth dhe Storage. Nuk verifikojnë SMTP, sensorët ose databazën e publikuar.
- `npx expo-doctor` kontrollon përputhjen me SDK 58. Te `npm audit` mbeten pesë sinjalizime të nivelit mesatar në zinxhirët e varësive të `minimatch` dhe `uuid`. Rishiko versionet e Expo dhe `@expo/ngrok` para publikimit. Riparimi i detyruar i propozuar nga npm do ta kthente Expo në SDK 52.
- Ekrani i ekipit nuk kërkon më të dhëna financiare. Regjistri merr 20 zëra për faqe. Totali i zërave të ngarkuar dhe buxheti i mbetur llogariten në cent. Kur dy faqe përmbajnë të njëjtin zë, ruhet një kopje.

## Para provës me ekipin

1. Përdor dosjen me `src/app/kompania.tsx`. Nënprojekti tjetër është përjashtuar nga Git. Sigurohu që skedarët e rinj të aplikacionit, testet dhe migrimet të përfshihen kur të ruash versionin në Git.
2. Konfirmo identifikuesin `com.buildmaster.kantieri`, lidh projektin e duhur EAS dhe konfiguro kredencialet e nënshkrimit. Vendos `EXPO_PUBLIC_SUPABASE_URL` dhe `EXPO_PUBLIC_SUPABASE_ANON_KEY` në mjedisin e provës. Ruaj çelësat administrativë vetëm në server.
3. Verifiko konfigurimin e Auth, kthimin te `projektiim://hyrja`, dërgimin e emailit dhe funksionin `invite-member`. Për instalimin ekzistues ndiq [historikun e migrimeve](README.md#gjendja-e-integrimit-në-supabase). Mos e rizbato skriptin e vjetër të përditësimit.
4. Pas konfigurimit, krijo [APK-në e brendshme](https://docs.expo.dev/build-reference/apk/) me `npx eas-cli@latest build --platform android --profile preview`. Për iPhone, regjistro pajisjet e testimit dhe përgatit [build-in e brendshëm iOS](https://docs.expo.dev/build/internal-distribution/) me `npx eas-cli@latest build --platform ios --profile preview`.
5. Ndiq [provën me dy telefona](README.md#prova-me-dy-telefona). Kontrollo kthimin nga emaili me aplikacion të mbyllur dhe të hapur, kodet njëpërdorimëshe, GPS-in me dhe pa leje, fotot, faturat dhe heqjen e rolit. Provo edhe ndërprerjen e rrjetit gjatë ruajtjes. Rifresko para ridërgimit për të shmangur regjistrimet e dyfishta.

## Para publikimit

- Përfundo faqen e privatësisë me operatorin, kontaktin, afatet e ruajtjes, mënyrën e fshirjes dhe një adresë publike. Deklaro përdorimin e të dhënave në të dy dyqanet.
- Verifiko fshirjen brenda aplikacionit sipas [Apple](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion). Për [Google Play](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) publiko dhe verifiko edhe një rrugë funksionale në web. Rishiko historikun që ruhet dhe kompanitë e mbetura pa anëtarë.
- Verifiko në një mjedis prove izolimin mes dy kompanive dhe qasjen në foto pas heqjes së një punonjësi. Një lidhje e lëshuar më herët mund të mbetet e vlefshme deri në një orë.

## Pas provës së parë

- Riprovat e dërgimit të njoftimeve dhe kontrolli i dorëzimit.
- Filtrat e avancuar për historikun.
- Përkthimi i plotë dhe i qëndrueshëm i ndërfaqes.

## Kufizime të njohura të të dhënave

Shpenzimet e vjetra që ruhen vetëm si total në projekt ose në raportet ditore
nuk përmbajnë domosdoshmërisht përfitues dhe kategori. Ato mbeten pjesë e
totalit bazë; regjistri i ri ruan vetëm shpenzimet e regjistruara pas migrimit.
Mos i trajto vlerat demo si të dhëna reale.

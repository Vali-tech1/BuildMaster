# BuildMaster

**Raportet e kantierit, ekipi dhe shpenzimet e projektit**

Për gjendjen e versionit për Android dhe iOS, shih [kontrollet dhe prioritetet para publikimit](PROGRES.md). Për të kontrolluar lokalisht llojet, lint-in, testet dhe paketimin e të dy platformave përdor `npm run check:mobile`. Paketat Hermes krijohen te `dist/mobile-check`. Instalimi në telefon kërkon një build të veçantë.

**Versioni për provë i 30 dhjetorit 2026.** Shih [aktivizimin e gjashtë funksioneve dhe provën me dy telefona](PROVA-MOBILE.md). Në instalimin ekzistues migrimet deri më 23 dhjetor janë dokumentuar si të zbatuara. Migrimi i ri dhe funksionet Edge janë përgatitur lokalisht. Mos e ekzekuto përsëri `upgrade-existing.sql`.

BuildMaster është projekt universitar për një aplikacion mobil që ndihmon ekipet e projekteve ndërtimore të përcjellin punimet, të raportojnë aktivitetet ditore dhe të kenë pasqyrë më të qartë të shpenzimeve.

## Problemi dhe hulumtimi

Në tri intervista me një menaxher projekti, një përgjegjës kantieri dhe një pronar të kompanisë ndërtimore u përmendën vështirësi në përcjelljen e vazhdueshme të progresit, mungesë llogaridhënieje kur menaxheri nuk është në kantier, kohë e humbur në përgatitjen manuale të raporteve ditore dhe sfida në kontrollin e shpenzimeve të paplanifikuara. Intervistat theksuan gjithashtu dobinë e fotografive me raportet e punës dhe rëndësinë e transparencës financiare.

Këto janë gjetje nga tri intervistat, jo pretendime për të gjitha kompanitë ndërtimore. Përgjigjet e plota gjenden te [BISEDAT.md](./BISEDAT.md).

## Përdoruesit e synuar

- Menaxherët e projekteve ndërtimore
- Përgjegjësit e kantierit
- Pronarët e kompanive ndërtimore

## Prova me dy telefona

Për testim me ekipin, konfiguro një ofrues SMTP në Supabase Auth. Shërbimi standard ndan kufirin prej dy emaileve në orë mes regjistrimit dhe rikthimit për të gjithë projektin. Shih [kufijtë e Supabase](https://supabase.com/docs/guides/auth/rate-limits).

Nëse e ke regjistruar emailin më parë, përdor **Hyr**. Regjistrimi i përsëritur nuk ndryshon fjalëkalimin. Për ta ndryshuar, zgjidh **Ke harruar fjalëkalimin?**, hap lidhjen më të fundit në të njëjtën pajisje dhe shtyp **Ruaj fjalëkalimin** pasi ta kesh shkruar dy herë.

1. Krijo llogari me emër, email e fjalëkalim. Konfirmo emailin nëse kërkohet. Pas hyrjes së parë zgjidh **Krijo kompani**. Nëse ke kompani ekzistuese, te **Ekipi → Krijo ose bashkohu** mund të krijosh një tjetër ose të riemërtosh kompaninë që ke themeluar.
2. Te **Projektet → Shto projekt** shkruaj emrin e kantierit, lokacionin, progresin dhe buxhetin në euro. Shiriti blu numëron projektet sipas statusit të ruajtur. Statusi fillestar është **Planifikuar**. Përditësimi i progresit në raportin ditor nuk e ndryshon statusin. Administratori ose menaxheri i projektit mund ta ndryshojë te **Hollësitë → Ndrysho**. Vendndodhja në raport është e çaktivizuar fillimisht. Administratori mund ta kërkojë edhe më vonë te **Hollësitë**.
3. Te **Ekipi → + Punonjës** zgjidh projektin dhe rolin, plotëso emrin dhe emailin, pastaj **Kod personal → Krijo kod**. Për regjistrim pa caktim zgjidh **Vetëm kompani**. Kodi ka 5 karaktere me shkronja dhe numra dhe përdoret vetëm një herë. Me email vlen 7 ditë dhe kërkon llogarinë me atë adresë. Pa email vlen 15 minuta dhe mund ta përdorë kushdo që e ka. Ky opsion lejohet vetëm për anëtarë të thjeshtë ose punëtorë. Prek **Kopjo kodin** ose **Ndaj kodin** dhe dërgoja privatisht marrësit. Kodi shfaqet vetëm kur krijohet. Nëse e humb, anuloje te ftesat në pritje dhe krijo një tjetër.
4. Në telefonin e dytë, punonjësi hyn me llogarinë e vet. **Bashkohu me kod** shfaqet në krye të formularit. Nëse është tashmë në një kompani, hap **Ekipi → Krijo ose bashkohu**. Prek **Shkruaj kodin**. Kontrollo që kreu i ekranit të fshihet gjatë shkrimit, që fusha dhe **Prano ftesën** të duken mbi tastierë dhe që kreu të rikthehet kur mbyllet tastiera.
   - Për ta ngjitur, kopjo kodin ose mesazhin e ftesës në telefonin e punonjësit dhe prek **Ngjit kodin** pranë fushës. Nëse iPhone kërkon leje, zgjidh **Allow Paste**. Nëse fusha mbetet bosh, provo butonin e sistemit **Paste** poshtë mesazhit ose mbaje shtypur fushën dhe zgjidh **Paste**.
   - Kontrollo tekstin e ngjitur ose shkruaje kodin me dorë, pastaj prek **Prano ftesën**. Ngjitja nuk e dërgon kodin. Për kodet e shkurtra lejohen 5 prova për llogari në çdo interval prej 15 minutash.
5. Te **Ekipi → Stafi**, rifresko listën, zgjidh projektin dhe cakto ose ndrysho rolin e punonjësit. **Hiq nga projekti** ruan anëtarësinë në kompani. **Hiq nga kompania** heq edhe caktimet e projekteve dhe ruan historikun.
6. Nga telefoni i punonjësit hap **Raporti i ditës dhe historiku → Raport i ri**. Shkruaj punën e kryer, shto një foto nga kamera dhe një nga galeria. Kur kërkohet pika, provo fillimisht pa leje dhe pastaj me leje. Ruaj raportin. Në telefonin e drejtuesit rifresko projektin dhe verifiko autorin, fotot, datën, pikën dhe progresin.
7. Provo një shpenzim të paplanifikuar me faturë si kryepunëtor. Si pronar, te regjistri i shpenzimeve prek **Hap faturën** dhe kontrollo foton në ekran të plotë para vendimit. Nëse fotoja nuk hapet, prek **Provo përsëri**. Nëse shpenzimi nuk ka bashkëngjitje, shfaqet **Pa foto të faturës**. Si financë provo miratimin dhe refuzimin me arsye. Pastaj hiq qasjen e punonjësit dhe kontrollo me rifreskim që ai të mos e shohë më projektin.

## Kush sheh çfarë

| Roli | Qasja |
| --- | --- |
| Themelues | Administrator me të drejtë për të riemërtuar kompaninë dhe për të deleguar ose hequr administrimin. |
| Administrator | Menaxhon projektet, stafin dhe rolet. Sheh raportet, pikat dhe financat e kompanisë. Vendos kërkesën e GPS-it për çdo projekt. |
| Menaxher projekti | Ndryshon hollësitë, raporton dhe shqyrton shpenzimet në projektin e caktuar. |
| Kryepunëtor | Raporton dhe regjistron shpenzimet e veta. |
| Punëtor | Sheh dhe dërgon raporte në projektet e caktuara. |
| Financë | Sheh buxhetin dhe regjistrin, shton e shqyrton shpenzime. Pa qasje te raportet e kantierit. |
| Anëtar pa projekt | Sheh kompaninë dhe pret caktim. |

Administratorët e kompanisë kanë qasje në të gjitha projektet e saj. Për rolet e tjera, caktimi vlen veçmas për çdo projekt. Buxheti i mbetur përfshin shpenzimet historike, të miratuara dhe në pritje. Refuzimet përjashtohen. Përmbledhja e regjistrit përdor zërat e ngarkuar.

Raportet dhe shpenzimet ngarkohen nga 20 për faqe. Për të parë zërat e vjetër përdor **Shpenzime më të hershme**. **Rifresko regjistrin** kthehet në faqen e parë dhe përditëson edhe buxhetin te pasqyra financiare. Pas ndryshimeve nga një pajisje tjetër, rifresko për të marrë gjendjen e fundit.

## Gjendja e integrimit në Supabase

Më 30 dhjetor u shtua [migrimi për versionin mobil](supabase/migrations/20261230100000_mobile_pilot.sql), me arkivin, dërgimin unik të drafteve, njoftimet, transferimin e pronësisë dhe pastrimin e llogarisë. Përpara aktivizimit lexo [udhëzuesin e provës](PROVA-MOBILE.md). Për të hapur listën në skemën e 23 dhjetorit aplikacioni mund të lexojë projektet pa kolonën e arkivit.

Më 23 dhjetor 2026 u zbatuan dy migrime. Në një instalim tjetër që ka tashmë migrimin `20261219090000_site_operations.sql`, zbato migrimet që mungojnë në këtë rend.

1. [Korrigjimi i qasjes te fotot e faturave](supabase/migrations/20261223120000_fix_receipt_storage_access.sql) bën që rregulli `active_receipt_access` të lexojë identifikuesin e projektit nga rruga e skedarit në `storage.objects`. Fotot mbeten private.
2. [Kodet personale me 5 karaktere](supabase/migrations/20261223140000_short_employee_codes.sql) shtojnë funksionin `create_employee_code` dhe kufizimin e provave në server. Kodet e gjata ekzistuese dhe lidhjet e ftesave automatike me email vazhdojnë të funksionojnë deri në skadim.

Më 19 dhjetor u krijuan dy kompani të veçanta për dy pronarët ekzistues të projekteve. Secili ruajti qasjen si administrator. U verifikuan vlerat e 10 projekteve dhe të raportit ekzistues, si dhe lidhja e fotos me raportin. Shtatë projekte janë demo. Kompanitë e migruara kanë emrin fillestar **BuildMaster company**. Themeluesi mund ta ndryshojë te **Ekipi → Krijo ose bashkohu → Emri i kompanisë aktive** pa krijuar një kompani të re.

- Supabase Auth pranon hyrjen me email dhe kërkon konfirmimin e adresës. Funksioni `invite-member` është aktiv me kontroll të sesionit. Kthimi nga ftesa automatike përdor `projektiim://hyrja` me parametrin `invite_code` dhe kërkon aplikacionin e instaluar që njeh këtë adresë. Për Expo Go dhe llogari ekzistuese përdor kodin personal. Për konfirmim dhe rikthim në web lokal lejohen rrugët `/hyrja` në `localhost:8081`, `127.0.0.1:8081` dhe `127.0.0.1:8096`. Në Expo Go lidhja e kthimit varet nga adresa e serverit të zhvillimit.
- [Testi SQL](supabase/test-live-rollback.sql) kaloi në projektin real me dy llogari të përkohshme. Përfshin ftesën, rolet, kërkesën e GPS-it, përditësimin e progresit, shpenzimet dhe heqjen e qasjes. Ekzekutoje të plotë vetëm në mjedis të kontrolluar, pasi të verifikosh që krijimi i llogarive nuk aktivizon procese të jashtme. Përfundon me `ROLLBACK`. Nuk dërgon email ose fotografi. Dërgimin real të emailit, sensorët dhe ngarkimin e fotografive provoji veçmas.
- Migrimet e këtij projekti janë zbatuar si skripte SQL. Para përdorimit të parë të `supabase db push` krahaso skemën me historikun e CLI-së, që të mos aplikohen përsëri skriptet e vjetra.

## Aktivizimi në Supabase për instalime të tjera

Për instalimin që tashmë ka tabela projektesh dhe raportesh, [check-installation.sql](supabase/check-installation.sql) kontrollon me lexim skemën, lejet dhe numrin e regjistrimeve. Përpara përditësimit pritet të mungojnë tabelat e reja. Pas tij, listat e tabelave dhe funksioneve me probleme duhet të jenë bosh (`null`) dhe `private_jpeg_bucket` duhet të jetë `true`. Migrimi i përmbledhur i përsërit automatikisht këto kontrolle para konfirmimit. Ai ndalet nëse ndryshon numri i projekteve ose raporteve, ose nëse pronarët humbin të drejtat e administrimit.

**Vetëm për një instalim të vjetër me pronësi individuale që ende nuk ka kompani.** Verifiko projektin, kopjen rezervë, skemën dhe politikat ekzistuese të Storage. Në SQL Editor ekzekuto një herë të gjithë skedarin [supabase/upgrade-existing.sql](supabase/upgrade-existing.sql). Ai ekzekuton migrimet e kompanive, financave dhe raporteve të reja në një transaksion. Nëse një kontroll ndalon skriptin, verifiko skemën dhe përdor vetëm migrimet që mungojnë. Mos e anashkalo kontrollin. Përditëso edhe aplikacionin sepse ndryshon firma e funksionit të raportimit. Skripti krijon një kompani për çdo pronar me projekte ekzistuese dhe ruan pronarin si administrator. Riemërto kompaninë nga Ekipi.

**Projekt i ri bosh.** Përdor në rend kronologjik të gjithë skedarët te [supabase/migrations](supabase/migrations). Mos ekzekuto edhe skriptin e përmbledhur. Skedarët historikë `setup.sql` dhe `j6-hyrja-rls.sql` nuk janë procedura e instalimit të versionit aktual. Për prova të izoluara, `seed.sql` mund të shtojë projekte fiktive në një kompani DEMO kur ka saktësisht një përdorues.

**Llogaritë.** Aktivizo emailin në Supabase Auth. Te Authentication → URL Configuration lejo `projektiim://hyrja`, lidhjen e zhvillimit për Expo Go dhe adresën e hyrjes së web-it kur përdoret. Për ftesa me email lejo edhe kthimin te hyrja me parametrin `invite_code`. Mbaj të aktivizuar konfirmimin e emailit për ftesat e lidhura me adresë.

**Kodi personal** punon vetëm me migrimet. Për dërgim automatik të emailit te llogaritë e reja nevojitet edhe [invite-member](supabase/functions/invite-member/index.ts). Në projektin e saktë të lidhur me Supabase CLI përdor komandat më poshtë. Sigurohu që çelësi administrativ të mbetet vetëm në mjedisin server të funksionit.

```powershell
supabase secrets set APP_AUTH_REDIRECT_URL=projektiim://hyrja
supabase functions deploy invite-member
```

## Zhvillimi dhe verifikimi

Përdor Node 24 LTS, së paku 24.3. Puno nga dosja që përmban këtë README dhe `src/app/kompania.tsx`. Nëndosja me të njëjtin emër është një projekt tjetër. Vendos URL-në dhe çelësin publik sipas `.env.example` te `.env`. Mos vendos sekrete administrative në aplikacion.

```powershell
npm ci
npm run typecheck
npm run lint
npm test
npx expo-doctor
npm start -- --clear
```

Për telefon përdor Expo Go të përputhshëm në të njëjtin rrjet. Për web përdor `npm run web`. Pas ndryshimeve në migrimet e përfshira, `npm run db:prepare` rigjeneron skedarin SQL pa u lidhur me serverin. Testet përdorin PostgreSQL në memorie me simulim të skemave Auth dhe Storage. Ato kontrollojnë migrimet e reja dhe përditësimin nga versioni me raporte. Testi fizik i kamerës, GPS-it, emailit dhe ruajtjes në Supabase mbetet i veçantë.

Nëse rikthimi i sesionit zgjat mbi 10 sekonda, shfaqet **Provo përsëri**. Aplikacioni nuk e fshin sesionin kur kalon ky afat. Nëse lidhja me internetin punon, kontrollo në panelin e Supabase nëse projekti është aktiv. Pasi shërbimi i hyrjes të jetë gati, provo përsëri.

## Si punon raportimi

Expo Router mbron ekranet me sesionin e Supabase Auth. Kodi i të dhënave në `src/data` përdor funksione SQL dhe politika RLS për lejet. Aplikacioni përgatit deri në pesë JPG, deri në 8 MB secila. Fotot ruhen te `daily-report-photos`, ndërsa raporti, pika e kërkuar dhe progresi ruhen në një transaksion në PostgreSQL. Në rast dështimi aplikacioni tenton të pastrojë skedarët e papërdorur. Lidhjet e fotove vlejnë deri në një orë. Rifresko historikun për lidhje të reja. Heqja e një roli nuk anulon menjëherë një lidhje të lëshuar më parë.

Në historik, nëse lidhja e një fotoje mungon ose nuk hapet, aplikacioni provon ta shkarkojë foton nga hapësira private me sesionin aktual. Nëse dështon edhe kjo përpjekje, prek **Provo përsëri** te fotoja përkatëse. Nuk ka nevojë ta dërgosh raportin sërish.

GPS-i lexohet vetëm me veprimin e përdoruesit. Koordinatat ruhen në `report_locations` dhe shihen nga autori me qasje aktive dhe administratorët. Pika mund të jetë e përafërt dhe nuk vërteton praninë fizike në kantier. Aplikacioni nuk gjurmon në sfond. Draftet mund të përgatiten pa internet në telefon. Dërgimi i raportit kërkon lidhje dhe marrjen e pikës kur e kërkon projekti.

## Para pilotit dhe publikimit

- Provo rrjedhën me dy telefona, një kompani që pranon provën, pesë raporte reale dhe ekipin e testuesve. Të dhënat demo nuk përfshihen në këto rezultate.
- Faqja `/privatesia` është draft i hapshëm pa hyrje. Përcakto operatorin, kontaktin, procedurën e fshirjes dhe afatet e ruajtjes para publikimit në një URL publike.
- Konfirmo identifikuesin e propozuar `com.buildmaster.kantieri` para build-it të parë për dyqan. Konfiguro projektin Expo, kredencialet dhe dy variablat publike të Supabase në mjedisin e build-it. [eas.json](eas.json) ka profilin `preview` për APK të brendshëm dhe `production` për AAB. Eksporti lokal i paketave JavaScript nuk kryen nënshkrim apo publikim.
- Përmirësimet e ardhshme të përshkruara te [HARTA.md](HARTA.md) përfshijnë analiza periodike dhe asistencë për përshkrimet e punës.

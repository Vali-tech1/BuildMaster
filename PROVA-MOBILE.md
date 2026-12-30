# BuildMaster · Prova e gjashtë funksioneve

Versioni i datës 30 dhjetor 2026. Përdor një projekt Supabase prove dhe llogari fiktive. Testet në memorie nuk ndryshojnë serverin.

## Aktivizimi në mjedisin e provës

1. Konfirmo projektin e provës, kopjen rezervë dhe historikun e migrimeve. Në instalimin me të dyja migrimet e 23 dhjetorit, zbato vetëm [20261230100000_mobile_pilot.sql](supabase/migrations/20261230100000_mobile_pilot.sql), një herë në SQL Editor, brenda një transaksioni. Në instalim bosh përdor migrimet sipas rendit. Mos e ekzekuto `upgrade-existing.sql` mbi një instalim që tashmë ka kompani.
2. Kontrollo [check-installation.sql](supabase/check-installation.sql). Listat e problemeve për tabela, RLS dhe funksione duhet të dalin `null`. Kontrollo edhe që `private_jpeg_bucket` të jetë `true`. Ky kontroll nuk verifikon funksionet Edge apo kredencialet e njoftimeve.
3. Nga projekti i duhur i lidhur me Supabase CLI, publiko `supabase functions deploy delete-account` dhe `supabase functions deploy site-push --no-verify-jwt`. Vetëm funksioni i dytë përdor sekretin e webhook-ut në vend të JWT-së së përdoruesit. Çelësat e administrimit qëndrojnë në server.
4. Te sekretet e funksioneve vendos `SITE_PUSH_SECRET` me një vlerë të rastësishme, private. Krijo [Database Webhook](https://supabase.com/docs/guides/database/webhooks) vetëm për `INSERT` në `public.push_events`. Dërgo JSON me POST te `https://<project-ref>.supabase.co/functions/v1/site-push` me kokën HTTP `x-site-secret` me të njëjtën vlerë. Mos e përdor çelësin administrativ si sekret webhook-u. Kur mbrojtja shtesë e Expo Push është aktive, vendos edhe `EXPO_ACCESS_TOKEN` vetëm në server.
5. Lidh EAS, konfiguro dy variablat publike të Supabase, identifikuesit e aplikacionit dhe [kredencialet për Android dhe iOS](https://docs.expo.dev/push-notifications/push-notifications-setup/). Për Android konfiguro edhe skedarin e klientit Firebase të projektit përkatës. Rindërto profilin `preview` pas ndryshimeve të moduleve native. Për njoftime përdor aplikacionin e instaluar në telefon fizik.
6. Ekzekuto `npm run check:mobile` dhe `npx expo-doctor`. Për dy funksionet e reja përdor `deno check --node-modules-dir=manual --no-lock supabase/functions/site-push/index.ts supabase/functions/delete-account/index.ts`. Shih [PROGRES.md](PROGRES.md) për komandat e build-it.

## Skenari me dy telefona

Në telefonin A hyr si administrator. Në B hyr si kryepunëtor në të njëjtin projekt. Përdor një projekt prove të krijuar në aplikacion. Projektet e shënuara DEMO përjashtohen nga pasqyra e përbashkët.

| Prova | Veprimi | Rezultati i pritur |
| --- | --- | --- |
| Pa internet | Në B hap projektet me internet, pastaj aktivizo modalitetin e avionit. Te **Pa internet** zgjidh kantierin, plotëso raportin dhe shto foto. Prek **Ruaj draftin në telefon** dhe rihape. | Teksti dhe fotot rikthehen. Nuk dërgohet asgjë. Në këtë telefon ruhet një draft për projekt dhe llogari. |
| Rikthimi i lidhjes | Në B rikthe internetin. Te projekti hap **Raport i ri**, kontrollo draftin, shto GPS-in nëse kërkohet dhe ruaj. | Raporti shfaqet në A pas rifreskimit. Dërgimi i përsëritur me të njëjtin identifikues drafti nuk krijon rresht të dytë. |
| Njoftimet | Në A aktivizo **Llogaria → Aktivizo njoftimet** para dërgimit. Në B regjistro një raport dhe një shpenzim. Çaktivizo njoftimet në A dhe përsërit provën. | A merr njoftime të përgjithshme vetëm kur janë aktive. Autori nuk njoftohet për veprimin e vet. |
| PDF | Te **Raportet ditore → Eksporto raportin PDF**, zgjidh javën ose muajin, provo edhe periudhën e mëparshme. | Eksporti përfshin gjithë periudhën sipas lejeve, përshkrimet, autorët, progresin, problemet dhe numrin e fotove. Nuk përmban pikat GPS apo lidhjet e fotove. |
| Financat | Në A hap **Pasqyra financiare → Grafikët**. Krahaso buxhetin 100 € me një shpenzim në pritje prej 110 €. Refuzoje me arsye dhe rifresko. | Fillimisht shfaqet tejkalimi 10 €. Refuzimi e heq shumën. Në B nuk shfaqen buxhete pa leje financiare. |
| Arkivi | Në A cakto **Përfunduar**, ruaj dhe prek **Arkivo projektin** te hollësitë. Hape te **Arkivi** dhe riktheje. | Historiku mbetet i lexueshëm. Arkivi bllokon regjistrimet e reja dhe ndryshimin e projektit. Vendimet për shpenzimet ekzistuese mbeten të mundshme. |
| Fshirja | Në fund përdor vetëm një llogari të krijuar për fshirje. Provo fjalëkalim të gabuar, pastaj testin e themeluesit me ekip aktiv. Te **Ekipi → Stafi** transfero pronësinë te një administrator tjetër. Konfirmo fshirjen me fjalëkalim dhe `FSHI`. | Hyrja e re nuk funksionon më. Anëtarësitë, profili, pikat GPS të autorit dhe regjistrimet e telefonave hiqen. Ekipi ruan historikun financiar dhe raportet. |

## Kufijtë e versionit të provës

- Puna pa internet përdor sesionin e ruajtur dhe projektet e kompanisë së fundit të sinkronizuar. Pas skadimit të sesionit mund të nevojitet lidhja. Nuk ka dërgim automatik në sfond. Drafti nuk ruan GPS-in. Pastrimi te **Llogaria** heq të gjitha draftet e përdoruesit në atë telefon.
- Për raportet e ruajtura si draft, serveri parandalon dërgimin e dyfishtë. Për shpenzime dhe raporte pa draft kontrollo historikun pas ndërprerjes së lidhjes.
- Funksioni i njoftimeve kërkon anëtarësinë aktive në momentin e dërgimit dhe bën një përpjekje për ngjarje. Pranimi nga Expo nuk vërteton dorëzimin në pajisje. Para përdorimit në shkallë të gjerë duhen ndjekja e dëftesave të dorëzimit, riprovat dhe pastrimi i ngjarjeve të vjetra.
- Fshirja përdor [fshirjen e pakthyeshme logjike të Supabase Auth](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser). Raportet, fotot, faturat dhe identifikuesit e autorëve mbeten në historikun e kompanisë. Kompania e themeluesit të vetëm mund të mbetet pa përdorues me qasje. Para publikimit duhen vendime për ruajtjen ose fshirjen e kësaj përmbajtjeje dhe verifikimi i procedurës në web.

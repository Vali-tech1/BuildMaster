# Modeli i autentikimit, roleve dhe të dhënave

## Autentikimi

BuildMaster përdor Supabase Auth për regjistrim, hyrje, dalje, konfirmim të
emailit dhe rikthim të fjalëkalimit. Sesioni ruhet me AsyncStorage. Aplikacioni
përdor vetëm çelës publik Supabase; çelësi `service_role` përdoret vetëm nga
Edge Function në mjedisin e serverit.

## Kompanitë dhe projektet

Një përdorues mund të jetë anëtar i një ose më shumë kompanive. Kompania
parazgjedhje cakton ku krijohen projektet e reja dhe cila kompani shfaqet në
ekranin kryesor. Projektet ekzistuese lidhen me kompaninë e krijuar për pronarin
e mëparshëm. Qasja kontrollohet nga anëtarësia aktive e kompanisë dhe caktimi në
projekt.

## Rolet

- `owner_admin`: administron kompaninë dhe ka qasje në projektet e saj.
- `project_manager`: menaxhon projektet e caktuara dhe të dhënat financiare.
- `site_supervisor`: regjistron raportet ditore dhe shpenzimet që ka dërguar.
- `worker`: lexon raportet e projekteve ku është anëtar.
- `finance`: sheh dhe shqyrton shpenzimet e projekteve ku është caktuar.

Rregullat autoritative janë politikat RLS dhe funksionet SQL, jo gjendja e
butonave në aplikacion. Ndryshimet e roleve dhe anëtarësive duhet të testohen
me llogari të ndara.

## Tabelat dhe regjistrat

- `public.projects`: përmbledhja e projektit, progresi, buxheti dhe totali bazë
  i shpenzimeve.
- `public.daily_reports`: raportet ditore me autor, datë, progres, përshkrim,
  shpenzime përmbledhëse, probleme dhe rrugë fotografish.
- `public.project_expenses`: zëra të veçantë shpenzimesh me datë, shumë,
  kategori, përfitues, arsye, gjendje miratimi dhe autor.
- `public.project_expense_events`: histori e krijimit dhe vendimeve për
  shpenzimet.
- `public.organizations`, `organization_memberships`, `project_memberships`,
  `profiles` dhe `organization_invitations`: kompani, anëtarësi, role, profile
  dhe ftesa.

Totali financiar vazhdon të përfshijë shumën bazë ekzistuese të projektit dhe
zërat e rinj të regjistrit, përveç zërave të refuzuar. Shpenzimet e vjetra nuk
kanë përfitues dhe arsye të strukturuar; migrimi nuk i shpik këto të dhëna dhe
nuk i kthen automatikisht në rreshta të rinj.

## Zbatimi i migrimeve

Për instalimin ekzistues, kodi dhe migrimet në repository nuk provojnë vetvetiu
se databaza është në versionin e duhur. Kontrollo skemën dhe politikat aktuale,
krijo kopje rezervë dhe zbato vetëm migrimet që mungojnë. Migrimi i
shpenzimeve `20261214200000_project_expense_ledger.sql` varet nga migrimi i
kompanive `20261214190000_company_memberships.sql`.

Pas migrimeve, verifiko me llogari të ndara që përdoruesit shohin vetëm
projektet e tyre, financa sheh vetëm projektet ku është caktuar, mbikëqyrësi
mund të dërgojë shpenzim por nuk mund të shqyrtojë zërat e të tjerëve, dhe
punëtori nuk mund të lexojë financat. Mos përdor të dhëna reale derisa këto
kontrolle të jenë kryer.

## Kontrolli praktik para përdorimit

1. Krijo dy llogari testimi dhe dy kompani të veçanta.
2. Në kompaninë e parë cakto administrator, menaxher, mbikëqyrës, punëtor dhe
   financë; cakto secilin në projektin përkatës.
3. Konfirmo që një përdorues pa anëtarësi nuk mund të lexojë projektin, raportet,
   fotot ose shpenzimet.
4. Konfirmo që mbikëqyrësi mund të dërgojë raport dhe shpenzim, por sheh vetëm
   zërat financiarë që ka krijuar dhe nuk i miraton.
5. Konfirmo që menaxheri/financa mund t'i shqyrtojnë zërat, dhe refuzimi e
   përjashton shumën nga totali i projektit; kërkohet arsye për refuzimin.
6. Regjistro të njëjtin shpenzim përmes raportit dhe regjistrit vetëm një herë;
   formulari i raportit të ri nuk duhet të shtojë vlerë financiare.
7. Kontrollo që fatura lexohet nga financa/menaxheri dhe nga mbikëqyrësi që e
   dërgoi, por jo nga punëtori pa leje financiare.
8. Provo daljen, rikthimin e sesionit dhe përdorimin e aplikacionit në iOS dhe
   Android.

## Përdorimi i AI-t në javën 6

Çka pyetëm AI-n:
- Si të lidhim Supabase Auth (signUp, signInWithPassword, signOut, getSession).
- Si ta ndajmë _layout.tsx me Stack.Protected.
- Si të rregullojmë gabimet TypeScript dhe gabimin "Invalid API key".

Çka mbajtëm:
- Kodin e hyrjes pasi e lexuam diff-in.
- Policy-të RLS i shkruam vetë, pa AI.

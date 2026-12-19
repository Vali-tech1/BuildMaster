# Progresi i BuildMaster

Përditësuar më 14 dhjetor 2026.

## Në aplikacion

- Hyrja, regjistrimi, rikthimi i fjalëkalimit dhe ruajtja e sesionit me Supabase
  Auth.
- Lista e projekteve me gjendje ngarkimi/gabimi, rifreskim, progres, status,
  buxhet dhe total shpenzimesh sipas rolit.
- Krijimi i kompanisë, pranimi i ftesës dhe caktimi i roleve të projektit.
- Raporte ditore me përshkrim pune, progres, shpenzime përmbledhëse, probleme
  dhe deri në pesë fotografi.
- Regjistër shpenzimesh me përfitues, arsye, kategori, tregues të shpenzimit
  të paplanifikuar, foto JPG të faturës dhe vendim miratimi/refuzimi.

## Migrimet dhe konfigurimi

Migrimet për projektet, pronësinë dhe raportet ditore janë dokumentuar në
`supabase/migrations/`. Migrimi i kompanive/roleve
`20261214190000_company_memberships.sql` duhet verifikuar në databazën e
synuar. Migrimi i regjistrit financiar
`20261214200000_project_expense_ledger.sql` varet prej tij dhe po ashtu duhet
zbatuar para përdorimit të regjistrit. Kontrollo databazën dhe RLS para
zbatimit; mos i ekzekuto verbërisht migrimet në instalimin ekzistues.

## Ende për t'u plotësuar

- Ndryshimi i kontrolluar i të dhënave të projektit dhe arkivimi i projektit.
- Raportet e eksportueshme dhe filtrat e avancuar për historikun.
- Njoftimet për raporte të reja dhe shpenzime që presin shqyrtim.
- Përkthimi i plotë dhe i qëndrueshëm i ndërfaqes.
- Verifikimi praktik i të gjitha roleve në databazën e synuar dhe në pajisje iOS
  dhe Android.

## Kufizime të njohura të të dhënave

Shpenzimet e vjetra që ruhen vetëm si total në projekt ose në raportet ditore
nuk përmbajnë domosdoshmërisht përfitues dhe kategori. Ato mbeten pjesë e
totalit bazë; regjistri i ri ruan vetëm shpenzimet e regjistruara pas migrimit.
Mos i trajto vlerat demo si të dhëna reale.
